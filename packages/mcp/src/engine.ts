import {
  BackgroundFillSchema,
  BackStyleSchema,
  BlockSchema,
  COMPLETE_TARGET,
  ColorModeSchema,
  CtaStyleSchema,
  DEMO_FLOW,
  EffectKindSchema,
  ElementLayoutSchema,
  FlowSchema,
  FontStyleSchema,
  ScreenAnimationSchema,
  ScreenBackgroundMediaSchema,
  ScreenDecorSchema,
  STICKER_NAMES,
  TransitionRuleSchema,
  advanceSession,
  applyBlockDiffToMode,
  applyScreenDiffToMode,
  createFlowSession,
  inferThemeMode,
  isPhoneFont,
  usableFont,
  interpolateCopy,
  optionLabelsOf,
  INTERACTION_ENDS,
  INTERACTION_TARGETS,
  INTERACTION_TRIGGERS,
  SWIPE_DIRECTIONS,
  InteractionSchema,
  InteractionSoundSchema,
  InteractionStepSchema,
  SOUND_NAMES,
  interactionEnd,
  interactionProblems,
  calculationProblems,
  CalculationSchema,
  interactionTimeline,
  isScreenValid,
  resolveBlockForMode,
  resolveScreenForMode,
  updateFlowThemeForMode,
  withFontsOf,
  withHeadingFont,
  validateFlowGraph,
  type Block,
  type ColorMode,
  type Flow,
  type Screen,
  type StickyNote,
  type Theme,
  type VisualMedia,
  SPLIT_PLATFORMS,
  type SplitPlatform,
  withTilt,
  builtInLike,
} from '@kopees/core';
import { FONT_KINDS, LISTED_FONTS, listedFont, withFontFiles } from '@kopees/core/fonts';
import { z } from 'zod';
import {
  DEFAULT_CTA_STYLE,
  DEFAULT_ELEMENT_LAYOUT,
  ELEMENT_CATALOG_LIST,
  LEGACY_THEME_PRESET_IDS,
  MCP_THEME_PRESETS,
  SCREEN_TEMPLATE_LIST,
  assertSafeMediaUrl,
  buildFlowTemplate,
  createMcpBlockByKind,
  createMcpScreenFromTemplate,
  validateSafeMedia,
  type ElementBlockKind,
  type FlowTemplateKey,
  type ScreenTemplateKind,
  type ThemePresetId,
} from './catalog.js';
import { pictureParts } from './templateKit.js';
import { FLOW_TEMPLATE_KEYS } from './templates.js';
import type {
  AgentActivityEntry,
  CampaignsAdapter,
  FlowLibraryAdapter,
  McpToolCatalogItem,
  McpToolCategory,
  McpToolExecutionContext,
  McpToolExecutionResult,
  McpToolSafetyLevel,
  PlacementSummary,
  StudioViewState,
  VariantFunnelSummary,
  WorkspaceAdapter,
  WorkspaceSnapshot,
} from './types.js';
import { generateSdkSetup, SDK_CODE_PLATFORMS } from './sdkCode.js';

export * from './types.js';
export * from './catalog.js';

const HexColorInput = z
  .string()
  .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'Must be a valid hex color');

const ScreenTemplateEnum = z.enum([
  'blank',
  'hero',
  'media_showcase',
  'feature_list',
  'quiz_single',
  'quiz_multi',
  'text_input',
  'social_proof',
  'comparison',
  'loader',
  'permission',
  'paywall_handoff', // legacy, accepted but not advertised
]);

const ElementKindEnum = z.enum([
  'heading',
  'subtext',
  'badge',
  'media',
  'icon',
  'switch',
  'button',
  'spacer',
  'shape',
  'quiz_single',
  'quiz_multi',
  'text_input',
  'feature_list',
  'social_proof',
  'comparison',
  'loader',
  'permission',
  'paywall_handoff', // legacy, accepted but not advertised
]);

const ThemePresetEnum = z.enum([
  'midnight',
  'spotlight',
  'forest_slate',
  'soft_daylight',
  'graphite_studio',
  'emerald_aurora',
  ...(Object.keys(LEGACY_THEME_PRESET_IDS) as ['framer_dark', 'framer_spotlight']), // old names, accepted but not advertised
]);

const SharesInput = z.record(z.string(), z.number().int().min(0).max(100));
const FlowTemplateEnum = z.enum([
  'demo',
  'blank',
  ...FLOW_TEMPLATE_KEYS,
  // Older templates, accepted but not advertised.
  'saas_sprint',
  'wellness_ai',
  'creator_pro',
]);

/** The parts a background has, or could have because it's one of our own pictures. */
function partsOf(background: Screen['backgroundMedia'] | null) {
  if (background?.layers) return background.layers;
  return background?.media.kind === 'image_url' ? pictureParts(background.media.url) : undefined;
}

/** Gives a background made of our own pictures its parts as layers, so they can move. */
function fillLayers(screen: Screen) {
  for (const look of [screen, screen.modes?.light, screen.modes?.dark]) {
    const parts = partsOf(look?.backgroundMedia);
    if (look?.backgroundMedia && !look.backgroundMedia.layers && parts) look.backgroundMedia.layers = parts;
  }
}

function formatZodError(err: z.ZodError): string {
  return err.issues
    .map((issue) => `${issue.path.length ? issue.path.join('.') + ': ' : ''}${issue.message}`)
    .join('; ');
}

function validateFlowOrThrow(candidate: Flow): Flow {
  // Deep-scan media URLs for dangerous protocols before Zod validation (including Light/Dark mode overrides)
  for (const screen of candidate.screens) {
    validateSafeMedia(screen.backgroundMedia?.media);
    for (const look of [screen, screen.modes?.light, screen.modes?.dark]) look?.backgroundMedia?.layers?.forEach((layer) => assertSafeMediaUrl(layer.url));
    for (const mode of ['light', 'dark'] as const) {
      const sMode = screen.modes?.[mode];
      if (sMode?.backgroundMedia && sMode.backgroundMedia !== null) {
        validateSafeMedia(sMode.backgroundMedia.media);
      }
    }
    for (const { sound } of screen.interactions ?? []) if (sound?.source.includes(':')) assertSafeMediaUrl(sound.source);
    for (const block of screen.blocks) {
      if ('media' in block && block.media) {
        validateSafeMedia(block.media);
      }
      if ('imageUrl' in block && block.imageUrl) {
        assertSafeMediaUrl(block.imageUrl);
      }
      if ('iconUrl' in block && block.iconUrl) {
        assertSafeMediaUrl(block.iconUrl);
      }
      if ('url' in block && block.url) {
        assertSafeMediaUrl(block.url);
      }
      if (block.type === 'quiz_single' || block.type === 'quiz_multi') {
        for (const opt of block.options) {
          validateSafeMedia(opt.media);
        }
      }
      for (const mode of ['light', 'dark'] as const) {
        const bMode = block.modes?.[mode] as Record<string, unknown> | undefined;
        if (!bMode) continue;
        if (bMode.media && typeof bMode.media === 'object') {
          validateSafeMedia(bMode.media as VisualMedia);
        }
        if (typeof bMode.imageUrl === 'string') {
          assertSafeMediaUrl(bMode.imageUrl);
        }
        if (typeof bMode.iconUrl === 'string') {
          assertSafeMediaUrl(bMode.iconUrl);
        }
        if (typeof bMode.url === 'string') {
          assertSafeMediaUrl(bMode.url);
        }
        if (Array.isArray(bMode.options)) {
          for (const opt of bMode.options as Array<{ media?: VisualMedia }>) {
            validateSafeMedia(opt?.media);
          }
        }
      }
    }
  }

  const parsed = FlowSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new Error(`Flow validation failed: ${formatZodError(parsed.error)}`);
  }
  for (const file of parsed.data.fonts ?? []) assertSafeMediaUrl(file.url);
  return withFontFiles(parsed.data);
}

/** A font by the name the list has for it. Throws when phones couldn't show it. */
function requireFont(family: string, flow: Flow): string {
  if (flow.fonts?.some((file) => file.family === family.trim())) return family.trim();
  const name = usableFont(family);
  if (isPhoneFont(name.toLowerCase())) return name.toLowerCase();
  const listed = listedFont(name);
  if (!listed) throw new Error(`There is no font "${name}". Look for one with find_fonts, or use a phone font: ${FontStyleSchema.options.join(', ')}.`);
  return listed.family;
}

/** Checks the font in a `textStyle` that a tool got. */
function withKnownFont<T>(patch: T, flow: Flow): T {
  const style = (patch as { textStyle?: { family?: unknown } | null } | undefined)?.textStyle;
  if (typeof style?.family !== 'string') return patch;
  return { ...patch, textStyle: { ...style, family: requireFont(style.family, flow) } };
}

function requireScreen(flow: Flow, screenId: string): { screen: Screen; index: number } {
  const index = flow.screens.findIndex((s) => s.id === screenId);
  if (index < 0) {
    const validIds = flow.screens.map((s) => s.id).join(', ');
    throw new Error(`Screen "${screenId}" not found. Available screen IDs: ${validIds}`);
  }
  return { screen: flow.screens[index]!, index };
}

function requireBlock(screen: Screen, blockId: string): { block: Block; index: number } {
  const index = screen.blocks.findIndex((b) => b.id === blockId);
  if (index < 0) {
    const validIds = screen.blocks.map((b) => `${b.id} (${b.type})`).join(', ');
    throw new Error(
      `Layer/block "${blockId}" not found on screen "${screen.id}". Available layers: ${validIds}`,
    );
  }
  return { block: screen.blocks[index]!, index };
}

function computeUxWarnings(flow: Flow): string[] {
  const warnings: string[] = [];
  const visited = new Set<string>();
  const queue = [flow.entryScreenId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const screenIdx = flow.screens.findIndex((s) => s.id === id);
    if (screenIdx < 0) continue;
    const screen = flow.screens[screenIdx]!;
    if (screen.next.length > 0) {
      for (const rule of screen.next) {
        if (rule.target !== COMPLETE_TARGET) queue.push(rule.target);
      }
      if (!screen.next.some((r) => !r.when)) {
        const linearNext = flow.screens[screenIdx + 1];
        if (linearNext) queue.push(linearNext.id);
      }
    } else {
      const linearNext = flow.screens[screenIdx + 1];
      if (linearNext) queue.push(linearNext.id);
    }
  }

  for (const screen of flow.screens) {
    if (!visited.has(screen.id)) {
      warnings.push(`Screen "${screen.id}" (${screen.name}) is unreachable from entryScreenId "${flow.entryScreenId}".`);
    }
  }
  return warnings;
}

export interface McpToolDefinition<TShape extends z.ZodRawShape = z.ZodRawShape> {
  name: string;
  title: string;
  category: McpToolCategory;
  safetyLevel: McpToolSafetyLevel;
  description: string;
  inputSchema: z.ZodObject<TShape>;
  exampleArgs: Record<string, unknown>;
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
  handler: (
    args: z.infer<z.ZodObject<TShape>>,
    adapter: WorkspaceAdapter,
    actor: string,
    library?: FlowLibraryAdapter,
    apiUrl?: string,
  ) => Promise<{ summary: string; data: unknown; warnings?: string[] }>;
}

function defineTool<TShape extends z.ZodRawShape>(
  def: McpToolDefinition<TShape>,
): McpToolDefinition<z.ZodRawShape> {
  return def as unknown as McpToolDefinition<z.ZodRawShape>;
}

// ---------------------------------------------------------------------------
// Complete Safe Action Tool Suite (40 Tools across 8 Domains)
// ---------------------------------------------------------------------------

function requireLibrary(library: FlowLibraryAdapter | undefined): FlowLibraryAdapter {
  if (!library) throw new Error('This connection works on one flow. Connect to the Kopees API to use the flow library.');
  return library;
}

function requireCampaigns(library: FlowLibraryAdapter | undefined): CampaignsAdapter {
  const { campaigns } = requireLibrary(library);
  if (!campaigns) throw new Error('This server has no campaigns. Update the Kopees API.');
  return campaigns;
}

function requireYes(confirm: boolean): void {
  if (!confirm) throw new Error('Campaign change blocked by safety guardrail: pass confirm: true once the person agrees.');
}

const ConfirmInput = z.boolean().describe('Must be true. The person agreed to this exact change');

/** Tools about the library itself. The others take an optional `draftId` to pick a flow. */
export const LIBRARY_TOOL_NAMES: ReadonlySet<string> = new Set(['list_flows', 'create_flow', 'open_flow', 'archive_flow', 'set_flow_traffic', 'list_campaigns', 'start_campaign', 'update_campaign', 'end_campaign']);

export const MCP_TOOL_DEFINITIONS: McpToolDefinition[] = [
  // =========================================================================
  // 1. FLOW & WORKSPACE
  // =========================================================================
  defineTool({
    name: 'get_flow_overview',
    title: 'Get Flow Overview',
    category: 'flow',
    safetyLevel: 'read_only',
    description:
      'Read the active Kopees flow metadata, theme summary, ordered screen graph, validation status, undo depth, and live Studio view state.',
    inputSchema: z.object({}),
    exampleArgs: {},
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (_args, adapter) => {
      const snap = await adapter.getSnapshot();
      const validation = FlowSchema.safeParse(snap.flow);
      const warnings = validation.success ? computeUxWarnings(snap.flow) : [];
      return {
        summary: `Flow "${snap.flow.name}" (${snap.flow.screens.length} screens, v${snap.flow.version})`,
        warnings,
        data: {
          revision: snap.revision,
          ...(snap.draftId ? { draftId: snap.draftId } : {}),
          id: snap.flow.id,
          name: snap.flow.name,
          placement: snap.flow.placement,
          variantId: snap.flow.variantId,
          version: snap.flow.version,
          ...(snap.flow.calculations && { calculations: snap.flow.calculations }),
          entryScreenId: snap.flow.entryScreenId,
          valid: validation.success,
          warnings,
          theme: snap.flow.theme,
          studioState: snap.studioState,
          canUndo: snap.canUndo,
          canRedo: snap.canRedo,
          stickyNoteCount: snap.flow.notes?.length ?? 0,
          screens: snap.flow.screens.map((s, index) => ({
            index,
            id: s.id,
            name: s.name,
            layerCount: s.blocks.length,
            blockTypes: s.blocks.map((b) => b.type),
            ctaLabel: s.ctaLabel,
            hideCta: s.hideCta,
            transitions: s.next,
          })),
        },
      };
    },
  }),

  defineTool({
    name: 'list_flows',
    title: 'List Flows',
    category: 'flow',
    safetyLevel: 'read_only',
    description:
      "List the workspace's flows: draftId, name, placement, variantId, published version and share of users (weight), and which one is current. Pass a draftId to any other tool to work on that flow. Archived flows are left out unless includeArchived is true.",
    inputSchema: z.object({
      includeArchived: z.boolean().optional().default(false).describe('Also list archived flows'),
    }),
    exampleArgs: {},
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, _adapter, _actor, library) => {
      const flows = (await requireLibrary(library).list()).filter((f) => args.includeArchived || !f.archived);
      return { summary: `${flows.length} ${flows.length === 1 ? 'flow' : 'flows'} in the workspace`, data: { flows } };
    },
  }),

  defineTool({
    name: 'create_flow',
    title: 'Create Flow',
    category: 'flow',
    safetyLevel: 'safe_draft_edit',
    description:
      'Add a flow to the workspace with its own draft: blank, or a copy of another flow (copyOf). Other flows and what live apps show are unchanged. It becomes the current flow unless open is false.',
    inputSchema: z.object({
      name: z.string().trim().min(1).max(100).optional().describe('Human-readable flow name'),
      placement: z
        .string()
        .trim()
        .min(1)
        .max(64)
        .optional()
        .describe("SDK placement key. Defaults to the copied or current flow's, so the two can be compared"),
      copyOf: z.string().min(1).optional().describe('draftId of the flow to duplicate'),
      open: z.boolean().optional().default(true).describe('Make it the current flow in Studio and for later tool calls'),
    }),
    exampleArgs: { name: 'Short welcome', open: true },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args, _adapter, actor, library) => {
      const flow = await requireLibrary(library).create({ ...args, actor });
      return { summary: `Created "${flow.name}" on "${flow.placement}" (${flow.variantId})`, data: flow };
    },
  }),

  defineTool({
    name: 'open_flow',
    title: 'Open Flow',
    category: 'flow',
    safetyLevel: 'safe_draft_edit',
    description:
      'Make a flow current: Studio shows it, and tools called without a draftId work on it. Does not change what live apps show.',
    inputSchema: z.object({ draftId: z.string().min(1).describe('draftId from list_flows') }),
    exampleArgs: { draftId: 'main' },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, _adapter, actor, library) => {
      const flow = await requireLibrary(library).open(args.draftId, actor);
      return { summary: `Opened "${flow.name}"`, data: flow };
    },
  }),

  defineTool({
    name: 'archive_flow',
    title: 'Archive or Restore Flow',
    category: 'flow',
    safetyLevel: 'safe_draft_edit',
    description:
      "Hide a flow from the workspace's list, or bring it back with archived: false. Nothing is deleted. The current flow and flows that apps are showing can't be archived.",
    inputSchema: z.object({
      draftId: z.string().min(1).describe('draftId from list_flows'),
      archived: z.boolean().optional().default(true).describe('false restores the flow'),
    }),
    exampleArgs: { draftId: 'flow_1a2b3c4d5e6f' },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, _adapter, _actor, library) => {
      const flow = await requireLibrary(library).setArchived(args.draftId, args.archived);
      return { summary: `${args.archived ? 'Archived' : 'Restored'} "${flow.name}"`, data: flow };
    },
  }),

  defineTool({
    name: 'set_flow_traffic',
    title: 'Set Flow Traffic',
    category: 'flow',
    safetyLevel: 'guarded_publish',
    description:
      "Set who sees which published flow on a placement. Changes what live apps show, so it requires confirm: true: ask the person first. Shares are whole percentages by variantId that add up to 100; { control: 100 } makes one flow live for everyone, and flows left out get no users. Add ios or android to give that platform its own split. Each call replaces the placement's whole split.",
    inputSchema: z.object({
      confirm: z.boolean().describe('Must be true. The person agreed to this exact split'),
      placement: z.string().min(1).max(64).describe('SDK placement key'),
      shares: SharesInput.describe('Split for every platform without its own, for example { "control": 50, "flow_2": 50 }'),
      ios: SharesInput.optional().describe('Split for iOS only. Left out, iOS uses shares'),
      android: SharesInput.optional().describe('Split for Android only. Left out, Android uses shares'),
    }),
    exampleArgs: { confirm: true, placement: 'main_onboarding', shares: { control: 100 } },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async ({ confirm, placement, ...traffic }, _adapter, _actor, library) => {
      if (!confirm) throw new Error('Traffic change blocked by safety guardrail: pass confirm: true once the person agrees.');
      await requireLibrary(library).setTraffic(placement, traffic);
      return { summary: `Set the traffic split on "${placement}"`, data: { placement, ...traffic } };
    },
  }),

  defineTool({
    name: 'list_campaigns',
    title: 'List Campaigns',
    category: 'flow',
    safetyLevel: 'read_only',
    description:
      "List the workspace's campaigns (A/B tests) with their results. Studio groups them by placement and calls each one an audience. Open ones come first, in the order apps check them: a person gets the first running campaign on the placement that's for their platform, or else the placement's normal split. The first variant is the control. Don't name a winner while the verdict is collecting.",
    inputSchema: z.object({ placement: z.string().min(1).max(64).optional().describe('Only campaigns on this placement') }),
    exampleArgs: {},
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async ({ placement }, _adapter, _actor, library) => {
      const campaigns = (await requireCampaigns(library).list()).filter((c) => !placement || c.placement === placement);
      return { summary: `${campaigns.length} campaign${campaigns.length === 1 ? '' : 's'}`, data: { campaigns } };
    },
  }),

  defineTool({
    name: 'start_campaign',
    title: 'Start Campaign',
    category: 'flow',
    safetyLevel: 'guarded_publish',
    description:
      'Give the people on a placement, or one platform, their own flow or a split between several (an A/B test). Studio shows it as an audience of the placement\'s campaign. The flows must be published there. Changes what live apps show, so it requires confirm: true: ask the person first. It is checked after the campaigns already on the placement, so an earlier one for the same people keeps them: use update_campaign to move it.',
    inputSchema: z.object({
      confirm: ConfirmInput,
      name: z.string().trim().min(1).max(100),
      placement: z.string().min(1).max(64).describe('SDK placement key'),
      controlId: z.string().min(1).max(64).describe('variantId the others are compared with, usually the live flow'),
      shares: SharesInput.describe('Whole percentages by variantId that add up to 100, for example { "control": 50, "flow_2": 50 }'),
      platform: z.enum(['all', 'ios', 'android']).default('all').describe("Who it's for"),
      goalScreenId: z.string().min(1).max(64).optional().describe('Count people who reach this screen. Left out, people who finish the flow'),
    }),
    exampleArgs: { confirm: true, name: 'Short or long quiz', placement: 'main_onboarding', controlId: 'control', shares: { control: 50, flow_2: 50 } },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async ({ confirm, goalScreenId, ...input }, _adapter, _actor, library) => {
      requireYes(confirm);
      const goal = goalScreenId ? { type: 'screen' as const, screenId: goalScreenId } : { type: 'completed' as const };
      const campaign = await requireCampaigns(library).start({ ...input, goal });
      return { summary: `Started "${campaign.name}" on "${campaign.placement}"`, data: { campaign } };
    },
  }),

  defineTool({
    name: 'update_campaign',
    title: 'Update Campaign',
    category: 'flow',
    safetyLevel: 'guarded_publish',
    description:
      "Pause or resume a campaign, change its split, or move it in the placement's order. One change per call. Changes what live apps show, so it requires confirm: true: ask the person first. After a new split, people keep the flow they already have, and new people get the new split.",
    inputSchema: z.object({
      confirm: ConfirmInput,
      campaignId: z.string().min(1).max(64),
      paused: z.boolean().optional().describe('true pauses, false resumes'),
      shares: SharesInput.optional().describe('New whole percentages, adding up to 100. Include every flow the campaign has; 0 stops one. Other published flows of the placement can join'),
      position: z.number().int().min(1).optional().describe('New place in the order; 1 is checked first'),
    }),
    exampleArgs: { confirm: true, campaignId: 'test_1a2b3c', paused: true },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async ({ confirm, campaignId, paused, shares, position }, _adapter, _actor, library) => {
      requireYes(confirm);
      const campaigns = requireCampaigns(library);
      if ([paused, shares, position].filter((x) => x !== undefined).length !== 1) throw new Error('Pass exactly one of paused, shares or position');
      if (paused !== undefined) {
        const campaign = await campaigns.setPaused(campaignId, paused);
        return { summary: `${paused ? 'Paused' : 'Resumed'} "${campaign.name}"`, data: { campaign } };
      }
      if (shares) {
        const campaign = await campaigns.setShares(campaignId, shares);
        return { summary: `Changed the split of "${campaign.name}"`, data: { campaign } };
      }
      const all = await campaigns.list();
      const campaign = all.find((c) => c.id === campaignId && c.campaign && !c.endedAt);
      if (!campaign) throw new Error('No open campaign has this id');
      const ids = all.filter((c) => c.placement === campaign.placement && c.campaign && !c.endedAt && c.id !== campaignId).map((c) => c.id);
      ids.splice(position! - 1, 0, campaignId);
      await campaigns.reorder(campaign.placement, ids);
      return { summary: `Moved "${campaign.name}" to place ${ids.indexOf(campaignId) + 1}`, data: { placement: campaign.placement, order: ids } };
    },
  }),

  defineTool({
    name: 'end_campaign',
    title: 'End Campaign',
    category: 'flow',
    safetyLevel: 'guarded_publish',
    description:
      "End a campaign for good. It keeps its results, and its people get the next campaign that's for them, or the placement's normal split. With winner, that flow also gets the normal split for everyone the campaign was for. Changes what live apps show, so it requires confirm: true: ask the person first.",
    inputSchema: z.object({
      confirm: ConfirmInput,
      campaignId: z.string().min(1).max(64),
      winner: z.string().min(1).max(64).optional().describe('variantId to make live'),
    }),
    exampleArgs: { confirm: true, campaignId: 'test_1a2b3c' },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    handler: async ({ confirm, campaignId, winner }, _adapter, _actor, library) => {
      requireYes(confirm);
      const campaign = await requireCampaigns(library).end(campaignId, winner);
      return { summary: `Ended "${campaign.name}"${winner ? ` and made "${winner}" live` : ''}`, data: { campaign } };
    },
  }),

  defineTool({
    name: 'update_flow_metadata',
    title: 'Update Flow Metadata',
    category: 'flow',
    safetyLevel: 'safe_draft_edit',
    description:
      'Update top-level flow metadata such as name, placement key, variantId, or entryScreenId (validated against existing screens).',
    inputSchema: z.object({
      name: z.string().min(1).max(100).optional().describe('Human-readable flow name'),
      placement: z.string().min(1).max(64).optional().describe('SDK placement key (e.g. main_onboarding)'),
      variantId: z.string().min(1).max(64).optional().describe('A/B variant identifier (e.g. control, treatment_a)'),
      entryScreenId: z.string().min(1).optional().describe('ID of the first screen shown when onboarding starts'),
    }),
    exampleArgs: { name: 'FocusFlow Growth Onboarding' },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const nextFlow = validateFlowOrThrow({
        ...structuredClone(snap.flow),
        ...(args.name !== undefined ? { name: args.name } : {}),
        ...(args.placement !== undefined ? { placement: args.placement } : {}),
        ...(args.variantId !== undefined ? { variantId: args.variantId } : {}),
        ...(args.entryScreenId !== undefined ? { entryScreenId: args.entryScreenId } : {}),
      });
      const updated = await adapter.commitFlow(nextFlow, {
        summary: `Updated flow metadata (${nextFlow.name})`,
        actor,
      });
      return {
        summary: `Updated flow metadata for "${nextFlow.name}"`,
        data: {
          revision: updated.revision,
          name: nextFlow.name,
          placement: nextFlow.placement,
          variantId: nextFlow.variantId,
          entryScreenId: nextFlow.entryScreenId,
        },
      };
    },
  }),

  defineTool({
    name: 'load_flow_template',
    title: 'Load Flow Template',
    category: 'flow',
    safetyLevel: 'safe_draft_edit',
    description:
      'Replace the draft workspace with a complete onboarding flow, in light and dark: nutrition, fitness, sleep, finance, language, habits, recipes, dating, journal, saas. Or use demo, or blank. Fully undoable.',
    inputSchema: z.object({
      template: FlowTemplateEnum.describe('Curated flow template identifier'),
      openInStudio: z.boolean().optional().default(true).describe('Focus Studio on the template entry screen'),
    }),
    exampleArgs: { template: 'nutrition', openInStudio: true },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const { placement, variantId } = (await adapter.getSnapshot()).flow;
      // Only the content changes: the flow keeps its slot, so publishing can't replace another flow.
      const nextFlow = validateFlowOrThrow({
        ...buildFlowTemplate(args.template as FlowTemplateKey),
        placement,
        variantId,
      });
      const entry = nextFlow.screens.find((s) => s.id === nextFlow.entryScreenId) ?? nextFlow.screens[0]!;
      const updated = await adapter.commitFlow(nextFlow, {
        summary: `Loaded "${nextFlow.name}" template (${nextFlow.screens.length} screens)`,
        actor,
        studioPatch: args.openInStudio
          ? {
              selectedScreenId: entry.id,
              selection: entry.blocks[0] ? { kind: 'block', blockId: entry.blocks[0].id } : { kind: 'frame' },
            }
          : undefined,
      });
      return {
        summary: `Loaded template "${nextFlow.name}" with ${nextFlow.screens.length} screens`,
        data: {
          revision: updated.revision,
          flowId: nextFlow.id,
          name: nextFlow.name,
          screens: nextFlow.screens.map((s) => ({ id: s.id, name: s.name })),
        },
      };
    },
  }),

  defineTool({
    name: 'undo_last_change',
    title: 'Undo Last Change',
    category: 'flow',
    safetyLevel: 'safe_draft_edit',
    description: 'Safely revert the workspace flow to the previous snapshot in undo history.',
    inputSchema: z.object({}),
    exampleArgs: {},
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (_args, adapter, actor) => {
      const { changed, snapshot } = await adapter.undo(actor);
      return {
        summary: changed
          ? `Undid last change (now at revision ${snapshot.revision})`
          : 'Nothing to undo (already at oldest snapshot)',
        data: { changed, revision: snapshot.revision, canUndo: snapshot.canUndo, canRedo: snapshot.canRedo },
      };
    },
  }),

  defineTool({
    name: 'redo_last_change',
    title: 'Redo Last Change',
    category: 'flow',
    safetyLevel: 'safe_draft_edit',
    description: 'Re-apply a previously undone flow change from redo history.',
    inputSchema: z.object({}),
    exampleArgs: {},
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (_args, adapter, actor) => {
      const { changed, snapshot } = await adapter.redo(actor);
      return {
        summary: changed
          ? `Redid change (now at revision ${snapshot.revision})`
          : 'Nothing to redo',
        data: { changed, revision: snapshot.revision, canUndo: snapshot.canUndo, canRedo: snapshot.canRedo },
      };
    },
  }),

  defineTool({
    name: 'publish_flow_ota',
    title: 'Publish Flow OTA',
    category: 'flow',
    safetyLevel: 'guarded_publish',
    description:
      'Publish the validated active draft flow Over-The-Air to the Edge API for mobile SDK delivery. Guarded: requires confirm: true.',
    inputSchema: z.object({
      confirm: z
        .boolean()
        .describe('Explicit safety confirmation. Must be true to publish to the Edge API.'),
      placement: z
        .string()
        .min(1)
        .max(64)
        .optional()
        .describe('Optional override placement key; defaults to flow.placement'),
    }),
    exampleArgs: { confirm: true },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      if (!args.confirm) {
        throw new Error(
          'OTA Publish blocked by safety guardrail: pass confirm: true to explicitly publish the draft flow.',
        );
      }
      const snap = await adapter.getSnapshot();
      const validated = validateFlowOrThrow(snap.flow);
      const graphIssues = validateFlowGraph(validated);
      if (graphIssues.length > 0) {
        throw new Error(
          `OTA Publish blocked: flow has ${graphIssues.length} broken connection issue(s): ${graphIssues.map((i) => i.message).join(' ')}`,
        );
      }
      const targetPlacement = args.placement ?? validated.placement;
      const published = await adapter.publishOta(validated, targetPlacement, actor);
      return {
        summary: `Published v${published.publishedVersion} OTA to "${published.placement}" (${published.variantId})`,
        data: published,
      };
    },
  }),

  // =========================================================================
  // 2. SCREENS (LIST, INSPECT, ADD, EDIT, DUPLICATE, REORDER, REMOVE)
  // =========================================================================
  defineTool({
    name: 'list_screens',
    title: 'List Screens',
    category: 'screens',
    safetyLevel: 'read_only',
    description:
      'List all screens in the active onboarding flow along with their IDs, order, layer counts, branching status, and available screen templates.',
    inputSchema: z.object({
      includeTemplates: z.boolean().optional().default(false).describe('Include the 12 screen templates catalog'),
    }),
    exampleArgs: { includeTemplates: true },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter) => {
      const snap = await adapter.getSnapshot();
      return {
        summary: `Listed ${snap.flow.screens.length} screens in "${snap.flow.name}"`,
        data: {
          entryScreenId: snap.flow.entryScreenId,
          screens: snap.flow.screens.map((s, index) => ({
            index,
            id: s.id,
            name: s.name,
            isEntry: s.id === snap.flow.entryScreenId,
            layerCount: s.blocks.length,
            hasBranching: s.next.some((r) => Boolean(r.when)),
            next: s.next,
            ctaLabel: s.ctaLabel,
            hideCta: s.hideCta,
            canvasPos: s.canvasPos ?? null,
          })),
          ...(args.includeTemplates ? { availableTemplates: SCREEN_TEMPLATE_LIST } : {}),
        },
      };
    },
  }),

  defineTool({
    name: 'get_screen_details',
    title: 'Get Screen Details',
    category: 'screens',
    safetyLevel: 'read_only',
    description:
      'Get the complete JSON definition of a screen including every layer/block, layout settings, header toggles, background media, CTA style, animation, interactions, and branching rules. backgroundParts lists the parts of the background that an interaction can move as layers.',
    inputSchema: z.object({
      screenId: z.string().min(1).describe('ID of the screen to inspect (omit or pass entry screen ID)'),
    }),
    exampleArgs: { screenId: 'welcome' },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter) => {
      const snap = await adapter.getSnapshot();
      const { screen, index } = requireScreen(snap.flow, args.screenId);
      const parts = partsOf(screen.backgroundMedia) ?? partsOf(screen.modes?.light?.backgroundMedia) ?? partsOf(screen.modes?.dark?.backgroundMedia);
      return {
        summary: `Inspected screen "${screen.name}" (${screen.blocks.length} layers)`,
        data: { index, screen, ...(parts ? { backgroundParts: parts.map(({ id, name }) => ({ id, name })) } : null) },
      };
    },
  }),

  defineTool({
    name: 'add_screen',
    title: 'Add Screen',
    category: 'screens',
    safetyLevel: 'safe_draft_edit',
    description:
      'Create and insert a new composable screen from any of the templates (blank, hero, media_showcase, feature_list, quiz_single, quiz_multi, text_input, social_proof, comparison, loader, permission).',
    inputSchema: z.object({
      template: ScreenTemplateEnum.default('blank').describe('Screen template kind to instantiate'),
      id: z.string().min(1).max(64).optional().describe('Optional custom unique screen ID'),
      name: z.string().min(1).max(80).optional().describe('Optional display name for the screen'),
      insertAtIndex: z.number().int().min(0).optional().describe('0-based position in flow.screens; defaults to end'),
      ctaLabel: z.string().max(48).optional().describe('Optional CTA button label'),
      selectInStudio: z.boolean().optional().default(true).describe('Select the newly created screen in Studio'),
    }),
    exampleArgs: { template: 'comparison', name: 'Before vs After Results', selectInStudio: true },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      if (flowCopy.screens.length >= 30) {
        throw new Error('Safety limit reached: a flow may contain at most 30 screens.');
      }
      const newScreen = createMcpScreenFromTemplate(args.template as ScreenTemplateKind, {
        id: args.id,
        name: args.name,
      });
      if (args.ctaLabel !== undefined) {
        newScreen.ctaLabel = args.ctaLabel;
      }
      if (flowCopy.screens.some((s) => s.id === newScreen.id)) {
        throw new Error(`A screen with ID "${newScreen.id}" already exists. Choose a unique id.`);
      }
      const idx =
        args.insertAtIndex !== undefined
          ? Math.max(0, Math.min(flowCopy.screens.length, args.insertAtIndex))
          : flowCopy.screens.length;
      flowCopy.screens.splice(idx, 0, newScreen);

      const validated = validateFlowOrThrow(flowCopy);
      const updated = await adapter.commitFlow(validated, {
        summary: `Added "${newScreen.name}" (${args.template}) screen`,
        actor,
        studioPatch: args.selectInStudio
          ? {
              selectedScreenId: newScreen.id,
              selection: newScreen.blocks[0]
                ? { kind: 'block', blockId: newScreen.blocks[0].id }
                : { kind: 'frame' },
            }
          : undefined,
      });
      return {
        summary: `Added screen "${newScreen.name}" (id: ${newScreen.id}) at index ${idx}`,
        data: { revision: updated.revision, screen: newScreen, index: idx },
      };
    },
  }),

  defineTool({
    name: 'update_screen',
    title: 'Update Screen Design & Frame',
    category: 'screens',
    safetyLevel: 'safe_draft_edit',
    description:
      'Edit any screen-level Design properties: name, header toggles (showProgress, showBack, skipAllowed), contentAlign, contentGap, CTA label/visibility/style, per-screen backgroundFill and inkColor, decor (a pattern plus stickers that float, fall or rise), full-screen backgroundMedia, tilts (what follows the phone when people tilt it), or Flow Map canvasPos. Pass optional colorMode ("light" or "dark") to edit Light/Dark Mode values specifically.',
    inputSchema: z.object({
      screenId: z.string().min(1).describe('ID of the screen to edit'),
      colorMode: ColorModeSchema.optional().describe('Optional "light" or "dark" mode to edit mode-specific overrides'),
      name: z.string().min(1).max(80).optional(),
      showProgress: z.boolean().optional(),
      showBack: z.boolean().optional(),
      skipAllowed: z.boolean().optional(),
      contentAlign: z.enum(['top', 'center', 'bottom']).optional(),
      contentGap: z.number().min(0).max(40).optional(),
      ctaLabel: z.string().max(48).optional(),
      hideCta: z.boolean().optional(),
      ctaStyle: CtaStyleSchema.partial().optional().describe('Partial Footer CTA styling overrides'),
      backgroundFill: BackgroundFillSchema.nullable()
        .optional()
        .describe('Per-screen solid/linear/radial background fill override, or null to inherit theme'),
      backgroundMedia: ScreenBackgroundMediaSchema.nullable()
        .optional()
        .describe('Full-screen background photo/illustration/Lottie with scrim & blur, or null to clear'),
      inkColor: HexColorInput.nullable()
        .optional()
        .describe('Color of text that is not on a card, for a screen with its own backgroundFill. null inherits the theme'),
      decor: ScreenDecorSchema.nullable()
        .optional()
        .describe(`Pattern and stickers around the content; replaces the whole decor, null clears it. x and y are percents of the screen. A sticker is an emoji, an https image or one of: ${STICKER_NAMES.join(', ')}`),
      tilts: z
        .array(z.object({ kind: z.enum(['layer', 'sticker']), id: z.string().min(1).max(64), tilt: z.number().min(-20).max(20) }))
        .max(40)
        .optional()
        .describe('What follows the phone when people tilt it, and how far, in percent of the screen width; 0 stops it. A layer is one of backgroundParts in get_screen_details; a sticker is a decor item'),
      canvasPos: z.object({ x: z.number(), y: z.number() }).nullable().optional(),
    }),
    exampleArgs: {
      screenId: 'welcome',
      contentAlign: 'center',
      contentGap: 14,
      ctaLabel: 'Start Personalizing →',
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      const { screen: rawScreen, index } = requireScreen(flowCopy, args.screenId);

      const applyPatch = (target: Screen): Screen => {
        const next = structuredClone(target);
        if (args.name !== undefined) next.name = args.name;
        if (args.showProgress !== undefined) next.showProgress = args.showProgress;
        if (args.showBack !== undefined) next.showBack = args.showBack;
        if (args.skipAllowed !== undefined) next.skipAllowed = args.skipAllowed;
        if (args.contentAlign !== undefined) next.contentAlign = args.contentAlign;
        if (args.contentGap !== undefined) next.contentGap = args.contentGap;
        if (args.ctaLabel !== undefined) next.ctaLabel = args.ctaLabel;
        if (args.hideCta !== undefined) next.hideCta = args.hideCta;
        if (args.ctaStyle !== undefined) {
          next.ctaStyle = { ...(next.ctaStyle ?? DEFAULT_CTA_STYLE), ...withKnownFont(args.ctaStyle, snap.flow) };
        }
        if (args.backgroundFill !== undefined) {
          if (args.backgroundFill === null) delete next.backgroundFill;
          else next.backgroundFill = args.backgroundFill;
        }
        if (args.backgroundMedia !== undefined) {
          if (args.backgroundMedia === null) {
            delete next.backgroundMedia;
          } else {
            validateSafeMedia(args.backgroundMedia.media);
            next.backgroundMedia = args.backgroundMedia;
          }
        }
        if (args.inkColor !== undefined) {
          if (args.inkColor === null) delete next.inkColor;
          else next.inkColor = args.inkColor;
        }
        if (args.decor !== undefined) {
          if (args.decor === null) delete next.decor;
          else next.decor = args.decor;
        }
        if (args.canvasPos !== undefined) {
          if (args.canvasPos === null) delete next.canvasPos;
          else next.canvasPos = args.canvasPos;
        }
        return next;
      };

      let updatedScreen = args.colorMode
        ? (() => {
            const prevResolved = resolveScreenForMode(rawScreen, args.colorMode);
            const nextResolved = applyPatch(prevResolved);
            return applyScreenDiffToMode(rawScreen, prevResolved, nextResolved, args.colorMode);
          })()
        : applyPatch(rawScreen);

      if (args.tilts?.some((one) => one.kind === 'layer')) fillLayers(updatedScreen);
      const { modes } = updatedScreen;
      const looks = [updatedScreen, modes?.light, modes?.dark];
      const known = (kind: string) => new Set(looks.flatMap((look): Array<{ id: string }> => (kind === 'layer' ? look?.backgroundMedia?.layers : look?.decor?.items) ?? []).map((part) => part.id));
      for (const { kind, id, tilt } of args.tilts ?? []) {
        const ids = known(kind);
        if (!ids.has(id)) throw new Error(`There is no ${kind} "${id}" on screen "${updatedScreen.name}". ${ids.size ? `There are: ${[...ids].join(', ')}.` : 'It has none.'}`);
        updatedScreen = withTilt(updatedScreen, `${kind}:${id}`, tilt);
      }

      flowCopy.screens[index] = updatedScreen;

      const validated = validateFlowOrThrow(flowCopy);
      const modeTag = args.colorMode ? ` (${args.colorMode} mode)` : '';
      const updated = await adapter.commitFlow(validated, {
        summary: `Updated screen "${updatedScreen.name}"${modeTag}`,
        actor,
        studioPatch: {
          selectedScreenId: updatedScreen.id,
          ...(args.colorMode ? { previewColorMode: args.colorMode } : {}),
        },
      });
      return {
        summary: `Updated screen "${updatedScreen.name}" (${updatedScreen.id})${modeTag}`,
        data: { revision: updated.revision, screen: updatedScreen },
      };
    },
  }),

  defineTool({
    name: 'duplicate_screen',
    title: 'Duplicate Screen',
    category: 'screens',
    safetyLevel: 'safe_draft_edit',
    description: 'Duplicate an existing screen with fresh unique IDs right after the source screen.',
    inputSchema: z.object({
      screenId: z.string().min(1).describe('ID of the screen to duplicate'),
      newId: z.string().min(1).max(64).optional(),
      newName: z.string().min(1).max(80).optional(),
    }),
    exampleArgs: { screenId: 'welcome', newName: 'Welcome Variant B' },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      if (flowCopy.screens.length >= 30) {
        throw new Error('Safety limit reached: a flow may contain at most 30 screens.');
      }
      const { screen, index } = requireScreen(flowCopy, args.screenId);
      const suffix = Date.now().toString(36).slice(-4);
      const copy: Screen = {
        ...structuredClone(screen),
        id: args.newId ?? `${screen.id}_copy_${suffix}`,
        name: args.newName ?? `${screen.name} Copy`,
        next: [],
        blocks: screen.blocks.map((b, i) => ({ ...structuredClone(b), id: `${b.type}_${suffix}_${i}` })),
      };
      flowCopy.screens.splice(index + 1, 0, copy);
      const validated = validateFlowOrThrow(flowCopy);
      const updated = await adapter.commitFlow(validated, {
        summary: `Duplicated screen "${screen.name}" as "${copy.name}"`,
        actor,
        studioPatch: { selectedScreenId: copy.id, selection: { kind: 'frame' } },
      });
      return {
        summary: `Duplicated screen "${screen.name}" → "${copy.name}" (${copy.id})`,
        data: { revision: updated.revision, screen: copy },
      };
    },
  }),

  defineTool({
    name: 'reorder_screen',
    title: 'Reorder Screen',
    category: 'screens',
    safetyLevel: 'safe_draft_edit',
    description: 'Move a screen to a new 0-based index in the flow sequence.',
    inputSchema: z.object({
      screenId: z.string().min(1),
      targetIndex: z.number().int().min(0).describe('Destination 0-based index in flow.screens'),
    }),
    exampleArgs: { screenId: 'welcome', targetIndex: 0 },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      const { screen, index } = requireScreen(flowCopy, args.screenId);
      const clamped = Math.max(0, Math.min(flowCopy.screens.length - 1, args.targetIndex));
      const [moved] = flowCopy.screens.splice(index, 1);
      flowCopy.screens.splice(clamped, 0, moved!);
      const validated = validateFlowOrThrow(flowCopy);
      const updated = await adapter.commitFlow(validated, {
        summary: `Moved screen "${screen.name}" to index ${clamped}`,
        actor,
      });
      return {
        summary: `Reordered "${screen.name}" from index ${index} to ${clamped}`,
        data: { revision: updated.revision, order: validated.screens.map((s) => s.id) },
      };
    },
  }),

  defineTool({
    name: 'remove_screen',
    title: 'Remove Screen Safely',
    category: 'screens',
    safetyLevel: 'safe_draft_edit',
    description:
      'Safely remove a screen from the flow. Refuses to delete the last remaining screen, automatically cleans up dangling branch transitions pointing to it, and updates entryScreenId if needed. Undoable.',
    inputSchema: z.object({
      screenId: z.string().min(1).describe('ID of the screen to remove'),
    }),
    exampleArgs: { screenId: 'screen_to_remove' },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      if (flowCopy.screens.length <= 1) {
        throw new Error('Safety guardrail: cannot remove the last remaining screen in a flow.');
      }
      const { screen } = requireScreen(flowCopy, args.screenId);
      let cleanedTransitions = 0;
      const remaining = flowCopy.screens
        .filter((s) => s.id !== screen.id)
        .map((s) => {
          const before = s.next.length;
          const next = s.next.filter((r) => r.target !== screen.id);
          cleanedTransitions += before - next.length;
          return { ...s, next };
        });

      const nextEntry = flowCopy.entryScreenId === screen.id ? remaining[0]!.id : flowCopy.entryScreenId;
      const validated = validateFlowOrThrow({
        ...flowCopy,
        entryScreenId: nextEntry,
        screens: remaining,
      });
      const fallbackSelected =
        snap.studioState.selectedScreenId === screen.id ? remaining[0]!.id : snap.studioState.selectedScreenId;
      const updated = await adapter.commitFlow(validated, {
        summary: `Removed screen "${screen.name}"`,
        actor,
        studioPatch: { selectedScreenId: fallbackSelected, selection: { kind: 'frame' } },
      });
      return {
        summary: `Removed screen "${screen.name}" (cleaned ${cleanedTransitions} dangling transition(s))`,
        data: {
          revision: updated.revision,
          removedScreenId: screen.id,
          entryScreenId: nextEntry,
          cleanedTransitions,
          remainingCount: remaining.length,
        },
      };
    },
  }),

  // =========================================================================
  // 3. LAYERS & ELEMENTS (LIST, ADD, UPDATE, LAYOUT, REORDER, DUPLICATE, REMOVE)
  // =========================================================================
  defineTool({
    name: 'list_layers',
    title: 'List Screen Layers',
    category: 'layers',
    safetyLevel: 'read_only',
    description:
      'Inspect the Figma-style layer stack on a screen (Header, ordered Block layers with IDs/types/content, Footer CTA) and optionally list the composable element types.',
    inputSchema: z.object({
      screenId: z.string().min(1).describe('Screen ID whose layers to list'),
      includeElementCatalog: z.boolean().optional().default(false),
    }),
    exampleArgs: { screenId: 'welcome', includeElementCatalog: true },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter) => {
      const snap = await adapter.getSnapshot();
      const { screen } = requireScreen(snap.flow, args.screenId);
      return {
        summary: `Listed ${screen.blocks.length} block layers on "${screen.name}"`,
        data: {
          screenId: screen.id,
          screenName: screen.name,
          header: {
            showProgress: screen.showProgress,
            showBack: screen.showBack,
            skipAllowed: screen.skipAllowed,
          },
          layers: screen.blocks.map((b, index) => ({
            index,
            id: b.id,
            type: b.type,
            slot: b.slot ?? 'body',
            layout: b.layout ?? DEFAULT_ELEMENT_LAYOUT,
            preview:
              'text' in b
                ? b.text
                : 'label' in b
                  ? b.label
                  : 'title' in b
                    ? b.title
                    : 'question' in b
                      ? b.question
                      : b.type,
          })),
          cta: {
            visible: !screen.hideCta,
            label: screen.ctaLabel,
            style: screen.ctaStyle ?? DEFAULT_CTA_STYLE,
          },
          ...(args.includeElementCatalog ? { elementCatalog: ELEMENT_CATALOG_LIST } : {}),
        },
      };
    },
  }),

  defineTool({
    name: 'add_element',
    title: 'Add Composable Element',
    category: 'layers',
    safetyLevel: 'safe_draft_edit',
    description:
      'Add any composable element (heading, subtext, badge, media, icon, switch, button, spacer, shape, quiz_single, quiz_multi, text_input, feature_list, social_proof, comparison, loader, permission) onto any screen with optional custom properties & insertion index.',
    inputSchema: z.object({
      screenId: z.string().min(1).describe('Target screen ID'),
      kind: ElementKindEnum.describe('Element block type to add'),
      insertAtIndex: z.number().int().min(0).optional().describe('0-based index in screen.blocks; defaults to end'),
      props: z
        .record(z.unknown())
        .optional()
        .describe('Optional block fields to merge onto the created element (e.g. text, fontSize, align, media, options)'),
      selectInStudio: z.boolean().optional().default(true),
    }),
    exampleArgs: {
      screenId: 'welcome',
      kind: 'badge',
      insertAtIndex: 0,
      props: { text: 'POWERED BY MCP AGENT', align: 'center', textColor: '#FFFFFF', bgColor: '#0099FF' },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      const { screen } = requireScreen(flowCopy, args.screenId);
      if (screen.blocks.length >= 20) {
        throw new Error('Safety limit reached: a screen may have at most 20 layers.');
      }

      const base = createMcpBlockByKind(args.kind as ElementBlockKind);
      const props = withKnownFont(args.props ?? {}, snap.flow);
      const merged = {
        ...base,
        ...props,
        // A shape keeps its box and place when only some of them are given.
        ...(args.kind === 'shape' && base.type === 'spacer'
          ? { shape: { ...base.shape, ...(props.shape as object | undefined) }, layout: { ...base.layout, ...(props.layout as object | undefined) } }
          : {}),
        type: base.type, id: (args.props?.id as string) ?? base.id };
      const parsedBlock = BlockSchema.safeParse(merged);
      if (!parsedBlock.success) {
        throw new Error(`Invalid element props for "${args.kind}": ${formatZodError(parsedBlock.error)}`);
      }
      if (screen.blocks.some((b) => b.id === parsedBlock.data.id)) {
        throw new Error(`Duplicate layer ID "${parsedBlock.data.id}" on screen "${screen.id}".`);
      }

      const idx =
        args.insertAtIndex !== undefined
          ? Math.max(0, Math.min(screen.blocks.length, args.insertAtIndex))
          : screen.blocks.length;
      screen.blocks.splice(idx, 0, parsedBlock.data);

      const validated = validateFlowOrThrow(flowCopy);
      const updated = await adapter.commitFlow(validated, {
        summary: `Added "${args.kind}" layer to "${screen.name}"`,
        actor,
        studioPatch: args.selectInStudio
          ? { selectedScreenId: screen.id, selection: { kind: 'block', blockId: parsedBlock.data.id } }
          : undefined,
      });
      return {
        summary: `Added ${args.kind} layer (${parsedBlock.data.id}) at index ${idx} on "${screen.name}"`,
        data: { revision: updated.revision, screenId: screen.id, block: parsedBlock.data, index: idx },
      };
    },
  }),

  defineTool({
    name: 'update_element',
    title: 'Update Element Properties',
    category: 'layers',
    safetyLevel: 'safe_draft_edit',
    description:
      'Patch any properties on an existing element layer (text, typography, colors, media, quiz options, testimonials, feature items, comparison rows, loader steps, permission config, timeline, button variant/action, spacer settings). Pass optional colorMode ("light" or "dark") to edit Light/Dark Mode overrides specifically.',
    inputSchema: z.object({
      screenId: z.string().min(1),
      blockId: z.string().min(1).describe('ID of the block layer to update'),
      colorMode: ColorModeSchema.optional().describe('Optional "light" or "dark" mode to edit mode-specific overrides'),
      updates: z
        .record(z.unknown())
        .describe('Partial properties to merge into the block (validated strictly against BlockSchema)'),
    }),
    exampleArgs: {
      screenId: 'welcome',
      blockId: 'w_heading',
      updates: { text: 'Focus deeper, ship faster.', fontSize: 30, fontWeight: '800' },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      const { screen } = requireScreen(flowCopy, args.screenId);
      const { block, index } = requireBlock(screen, args.blockId);

      // Protect immutable identity fields
      const safeUpdates = { ...withKnownFont(args.updates, snap.flow) };
      delete safeUpdates.id;
      delete safeUpdates.type;

      let finalBlock: Block;
      if (args.colorMode) {
        const prevResolved = resolveBlockForMode(block, args.colorMode);
        const candidate: Record<string, unknown> = { ...prevResolved };
        for (const [k, v] of Object.entries(safeUpdates)) {
          if (v === null) delete candidate[k];
          else candidate[k] = v;
        }
        const parsedResolved = BlockSchema.safeParse(candidate);
        if (!parsedResolved.success) {
          throw new Error(
            `Invalid ${args.colorMode} update for block "${block.id}" (${block.type}): ${formatZodError(parsedResolved.error)}`,
          );
        }
        finalBlock = applyBlockDiffToMode(block, prevResolved, parsedResolved.data, args.colorMode);
      } else {
        const candidate = { ...block, ...safeUpdates };
        const parsed = BlockSchema.safeParse(candidate);
        if (!parsed.success) {
          throw new Error(`Invalid update for block "${block.id}" (${block.type}): ${formatZodError(parsed.error)}`);
        }
        finalBlock = parsed.data;
      }

      screen.blocks[index] = finalBlock;

      const validated = validateFlowOrThrow(flowCopy);
      const modeTag = args.colorMode ? ` (${args.colorMode} mode)` : '';
      const updated = await adapter.commitFlow(validated, {
        summary: `Updated "${block.type}" layer on "${screen.name}"${modeTag}`,
        actor,
        studioPatch: {
          selectedScreenId: screen.id,
          selection: { kind: 'block', blockId: block.id },
          ...(args.colorMode ? { previewColorMode: args.colorMode } : {}),
        },
      });
      return {
        summary: `Updated layer "${block.id}" (${block.type}) on "${screen.name}"${modeTag}`,
        data: { revision: updated.revision, block: finalBlock },
      };
    },
  }),

  defineTool({
    name: 'update_element_layout',
    title: 'Update Element Layout & Position',
    category: 'layers',
    safetyLevel: 'safe_draft_edit',
    description:
      'Update independent per-layer layout & motion controls: horizontalAlign, verticalAlign (flow/top/center/bottom), offsetX, offsetY, layer (which element lies in front: higher is nearer, below 0 is behind the rest), widthMode, widthPx, heightPx, paddingX, paddingY, opacity, cornerRadius, effect, element colors, per-element animation (entrance, durationMs, delayMs, easing, loop, tapEffect), or resetPosition. Pass optional colorMode ("light" or "dark") to target Light/Dark Mode.',
    inputSchema: z.object({
      screenId: z.string().min(1),
      blockId: z.string().min(1),
      colorMode: ColorModeSchema.optional().describe('Optional "light" or "dark" mode for mode-specific layout overrides'),
      layout: ElementLayoutSchema.partial().optional().describe('Layout properties to merge'),
      resetPosition: z.boolean().optional().describe('Reset offsetX, offsetY to 0 and verticalAlign to flow'),
    }),
    exampleArgs: {
      screenId: 'welcome',
      blockId: 'w_heading',
      layout: { horizontalAlign: 'center', opacity: 100, offsetY: 0 },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      const { screen } = requireScreen(flowCopy, args.screenId);
      const { block, index } = requireBlock(screen, args.blockId);

      const baseBlock = args.colorMode ? resolveBlockForMode(block, args.colorMode) : block;
      const baseLayout = { ...DEFAULT_ELEMENT_LAYOUT, ...(baseBlock.layout ?? {}) };
      const mergedLayout = {
        ...baseLayout,
        ...(args.layout ?? {}),
        ...(args.resetPosition ? { offsetX: 0, offsetY: 0, verticalAlign: 'flow' as const } : {}),
      };
      const parsedLayout = ElementLayoutSchema.parse(mergedLayout);
      screen.blocks[index] = args.colorMode
        ? applyBlockDiffToMode(block, baseBlock, { ...baseBlock, layout: parsedLayout }, args.colorMode)
        : { ...block, layout: parsedLayout };

      const validated = validateFlowOrThrow(flowCopy);
      const modeTag = args.colorMode ? ` (${args.colorMode} mode)` : '';
      const updated = await adapter.commitFlow(validated, {
        summary: `Adjusted layout on "${block.id}"${modeTag}`,
        actor,
        studioPatch: {
          selectedScreenId: screen.id,
          selection: { kind: 'block', blockId: block.id },
          ...(args.colorMode ? { previewColorMode: args.colorMode } : {}),
        },
      });
      return {
        summary: `Updated layout of layer "${block.id}"${modeTag}`,
        data: { revision: updated.revision, blockId: block.id, layout: parsedLayout },
      };
    },
  }),

  defineTool({
    name: 'reorder_layer',
    title: 'Reorder Layer',
    category: 'layers',
    safetyLevel: 'safe_draft_edit',
    description: 'Move a block layer up, down, or to an exact 0-based index within its screen.',
    inputSchema: z.object({
      screenId: z.string().min(1),
      blockId: z.string().min(1),
      targetIndex: z.number().int().min(0).optional().describe('Exact 0-based destination index'),
      direction: z.enum(['up', 'down']).optional().describe('Relative step if targetIndex is omitted'),
    }),
    exampleArgs: { screenId: 'welcome', blockId: 'w_subtext', direction: 'up' },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      const { screen } = requireScreen(flowCopy, args.screenId);
      const { block, index } = requireBlock(screen, args.blockId);

      const desired =
        args.targetIndex !== undefined
          ? args.targetIndex
          : args.direction === 'up'
            ? index - 1
            : args.direction === 'down'
              ? index + 1
              : index;
      const clamped = Math.max(0, Math.min(screen.blocks.length - 1, desired));
      const [item] = screen.blocks.splice(index, 1);
      screen.blocks.splice(clamped, 0, item!);

      const validated = validateFlowOrThrow(flowCopy);
      const updated = await adapter.commitFlow(validated, {
        summary: `Reordered layer "${block.id}" to index ${clamped}`,
        actor,
        studioPatch: { selectedScreenId: screen.id, selection: { kind: 'block', blockId: block.id } },
      });
      return {
        summary: `Moved layer "${block.id}" from index ${index} to ${clamped}`,
        data: { revision: updated.revision, layerOrder: screen.blocks.map((b) => b.id) },
      };
    },
  }),

  defineTool({
    name: 'duplicate_layer',
    title: 'Duplicate Layer',
    category: 'layers',
    safetyLevel: 'safe_draft_edit',
    description: 'Clone an existing block layer immediately below the original with a fresh unique ID.',
    inputSchema: z.object({
      screenId: z.string().min(1),
      blockId: z.string().min(1),
    }),
    exampleArgs: { screenId: 'welcome', blockId: 'w_badge' },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      const { screen } = requireScreen(flowCopy, args.screenId);
      if (screen.blocks.length >= 20) {
        throw new Error('Safety limit reached: a screen may have at most 20 layers.');
      }
      const { block, index } = requireBlock(screen, args.blockId);
      const copy: Block = {
        ...structuredClone(block),
        id: `${block.type}_${Date.now().toString(36).slice(-4)}_${Math.random().toString(36).slice(2, 4)}`,
      };
      screen.blocks.splice(index + 1, 0, copy);
      const validated = validateFlowOrThrow(flowCopy);
      const updated = await adapter.commitFlow(validated, {
        summary: `Duplicated layer "${block.id}"`,
        actor,
        studioPatch: { selectedScreenId: screen.id, selection: { kind: 'block', blockId: copy.id } },
      });
      return {
        summary: `Duplicated layer "${block.id}" → "${copy.id}"`,
        data: { revision: updated.revision, block: copy },
      };
    },
  }),

  defineTool({
    name: 'remove_layer',
    title: 'Remove Layer Safely',
    category: 'layers',
    safetyLevel: 'safe_draft_edit',
    description:
      'Safely remove a block layer from a screen. Refuses to delete the last remaining block layer so a screen is never left empty. Undoable.',
    inputSchema: z.object({
      screenId: z.string().min(1),
      blockId: z.string().min(1),
    }),
    exampleArgs: { screenId: 'welcome', blockId: 'w_badge' },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      const { screen } = requireScreen(flowCopy, args.screenId);
      if (screen.blocks.length <= 1) {
        throw new Error('Safety guardrail: cannot remove the last remaining block layer on a screen.');
      }
      const { block } = requireBlock(screen, args.blockId);
      screen.blocks = screen.blocks.filter((b) => b.id !== block.id);
      const validated = validateFlowOrThrow(flowCopy);
      const nextBlock = screen.blocks[0];
      const updated = await adapter.commitFlow(validated, {
        summary: `Removed "${block.type}" layer from "${screen.name}"`,
        actor,
        studioPatch: {
          selectedScreenId: screen.id,
          selection: nextBlock ? { kind: 'block', blockId: nextBlock.id } : { kind: 'frame' },
        },
      });
      return {
        summary: `Removed layer "${block.id}" (${block.type}) from "${screen.name}"`,
        data: { revision: updated.revision, remainingLayers: screen.blocks.map((b) => b.id) },
      };
    },
  }),

  // =========================================================================
  // 4. THEME & VISUAL DESIGN
  // =========================================================================
  defineTool({
    name: 'apply_theme_preset',
    title: 'Apply Theme Preset',
    category: 'theme',
    safetyLevel: 'safe_draft_edit',
    description:
      'Apply one of the 6 curated Kopees visual themes: midnight, spotlight, forest_slate, soft_daylight, graphite_studio, emerald_aurora. Optionally pass colorMode ("light" or "dark") to target Light or Dark Mode theme specifically.',
    inputSchema: z.object({
      preset: ThemePresetEnum.describe('Curated theme preset ID'),
      colorMode: ColorModeSchema.optional().describe('Optional "light" or "dark" theme slot to update'),
    }),
    exampleArgs: { preset: 'spotlight' },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const found = MCP_THEME_PRESETS.find((p) => p.id === (LEGACY_THEME_PRESET_IDS[args.preset] ?? args.preset));
      if (!found) throw new Error(`Unknown theme preset "${args.preset}"`);
      const targetMode: ColorMode | undefined = args.colorMode;
      const candidateFlow = targetMode
        ? updateFlowThemeForMode(structuredClone(snap.flow), targetMode, () =>
            structuredClone(found.theme),
          )
        : {
            ...structuredClone(snap.flow),
            theme: structuredClone(found.theme),
            ...(snap.flow.themes
              ? {
                  themes: {
                    ...structuredClone(snap.flow.themes),
                    [inferThemeMode(found.theme)]: structuredClone(found.theme),
                  },
                }
              : {}),
          };
      const nextFlow = validateFlowOrThrow(candidateFlow);
      const modeTag = targetMode ? ` (${targetMode} mode)` : '';
      const updated = await adapter.commitFlow(nextFlow, {
        summary: `Applied theme preset "${found.name}"${modeTag}`,
        actor,
        studioPatch: {
          inspectorTab: 'theme',
          ...(targetMode ? { previewColorMode: targetMode } : {}),
        },
      });
      return {
        summary: `Applied "${found.name}" theme preset${modeTag}`,
        data: {
          revision: updated.revision,
          preset: found.id,
          theme: targetMode ? nextFlow.themes?.[targetMode] ?? nextFlow.theme : nextFlow.theme,
        },
      };
    },
  }),

  defineTool({
    name: 'update_theme_tokens',
    title: 'Update Theme Tokens',
    category: 'theme',
    safetyLevel: 'safe_draft_edit',
    description:
      'Customize individual color tokens (background, surface, surfaceActive, border, primary, primaryText, textPrimary, textSecondary, accent), global corner radius (0–32px), headingFont (headings, buttons and big numbers) and bodyFont (all other text): a phone font (system, rounded, serif, condensed, mono) or one from find_fonts, the same in light and dark mode, backStyle (the back button: text, chevron, round), and cardEffect (none, drop_shadow, inner_shadow, glass, background_blur). Optionally pass colorMode ("light" or "dark") to update Light or Dark Mode theme.',
    inputSchema: z.object({
      colorMode: ColorModeSchema.optional().describe('Optional "light" or "dark" theme slot to update'),
      background: HexColorInput.optional(),
      surface: HexColorInput.optional(),
      surfaceActive: HexColorInput.optional(),
      border: HexColorInput.optional(),
      primary: HexColorInput.optional(),
      primaryText: HexColorInput.optional(),
      textPrimary: HexColorInput.optional(),
      textSecondary: HexColorInput.optional(),
      accent: HexColorInput.optional(),
      radius: z.number().min(0).max(32).optional(),
      cardEffect: EffectKindSchema.optional(),
      headingFont: z.string().min(1).max(80).optional().describe('Font of headings, buttons and big numbers, such as "Playfair Display". "system" goes back to the phone\'s own'),
      bodyFont: z.string().min(1).max(80).optional().describe('Font of all other text. "system" goes back to the phone\'s own'),
      font: FontStyleSchema.optional().describe('Older name for a phone font in headings and the main button. Prefer headingFont'),
      backStyle: BackStyleSchema.optional().describe('The back button: the word "Back", a chevron, or a chevron on a round button.'),
    }),
    exampleArgs: {
      primary: '#FFFFFF',
      primaryText: '#000000',
      accent: '#0099FF',
      radius: 18,
      cardEffect: 'glass',
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const { colorMode, ...tokenPatch } = args;
      const { headingFont, bodyFont, ...tokens } = tokenPatch;
      const heading = headingFont && requireFont(headingFont, snap.flow);
      const body = bodyFont && requireFont(bodyFont, snap.flow);
      const patchTheme = (base: Theme): Theme => {
        let nextTheme: Theme = { ...base, ...tokens };
        if (tokens.font) delete nextTheme.headingFont;
        if (heading) nextTheme = withHeadingFont(nextTheme, heading, listedFont(heading)?.kind);
        if (body === 'system') delete nextTheme.bodyFont;
        else if (body) nextTheme.bodyFont = body;
        if (
          tokenPatch.background &&
          (!nextTheme.backgroundFill || nextTheme.backgroundFill.kind === 'solid')
        ) {
          nextTheme.backgroundFill = { kind: 'solid', color: tokenPatch.background };
        }
        return nextTheme;
      };
      const candidateFlow = colorMode
        ? updateFlowThemeForMode(structuredClone(snap.flow), colorMode, patchTheme)
        : (() => {
            const nextTheme = patchTheme(structuredClone(snap.flow.theme));
            const baseMode = inferThemeMode(snap.flow.theme);
            return {
              ...structuredClone(snap.flow),
              theme: nextTheme,
              ...(snap.flow.themes
                ? { themes: { ...structuredClone(snap.flow.themes), [baseMode]: nextTheme } }
                : {}),
            };
          })();
      const patched = colorMode ? candidateFlow.themes?.[colorMode] ?? candidateFlow.theme : candidateFlow.theme;
      const nextFlow = validateFlowOrThrow(heading || body || tokens.font ? withFontsOf(candidateFlow, patched) : candidateFlow);
      const modeTag = colorMode ? ` (${colorMode} mode)` : '';
      const updated = await adapter.commitFlow(nextFlow, {
        summary: `Updated theme tokens (${Object.keys(tokenPatch).join(', ')})${modeTag}`,
        actor,
        studioPatch: {
          inspectorTab: 'theme',
          ...(colorMode ? { previewColorMode: colorMode } : {}),
        },
      });
      return {
        summary: `Updated ${Object.keys(tokenPatch).length} theme token(s)${modeTag}`,
        data: {
          revision: updated.revision,
          theme: colorMode ? nextFlow.themes?.[colorMode] ?? nextFlow.theme : nextFlow.theme,
        },
      };
    },
  }),

  defineTool({
    name: 'find_fonts',
    title: 'Find Fonts',
    category: 'theme',
    safetyLevel: 'read_only',
    description:
      'Search the 2,000 open-source fonts that flows can use, by name and kind (sans, serif, display, handwriting, mono). Names of licensed fonts, such as "Times New Roman" or "Arial", find a free font with the same letter widths. "SF Pro" is the phone font system: SF Pro on iPhone, Roboto on Android. Returns each family with its weights and whether it has italics. Use a family in update_theme_tokens (headingFont, bodyFont) or in the textStyle of a heading, subtext, badge, button or ctaStyle. Phones download the files with the flow. Files have Western European letters only, so other alphabets show in the phone\'s own font.',
    inputSchema: z.object({
      query: z.string().max(80).optional().describe('Part of the name, such as "grotesk"'),
      kind: z.enum(FONT_KINDS).optional(),
      weight: z.number().int().min(100).max(900).optional().describe('Only fonts that have this weight'),
      italic: z.boolean().optional().describe('true for only fonts with real italics'),
      limit: z.number().int().min(1).max(100).optional().default(30),
    }),
    exampleArgs: { query: 'grotesk', kind: 'sans' },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async ({ query, kind, weight, italic, limit }) => {
      // "Times New Roman" finds the free font that stands for it.
      const words = usableFont(query ?? '').toLowerCase();
      const found = LISTED_FONTS.filter(
        (f) => f.family.toLowerCase().includes(words) && (!kind || f.kind === kind) && (!weight || f.weights.includes(weight)) && (!italic || f.italic),
      );
      return {
        summary: `${found.length} ${found.length === 1 ? 'font' : 'fonts'}${found.length > limit ? `, the first ${limit} shown` : ''}`,
        data: { fonts: found.slice(0, limit), phoneFonts: FontStyleSchema.options },
      };
    },
  }),

  defineTool({
    name: 'find_icons',
    title: 'Find Icons',
    category: 'layers',
    safetyLevel: 'read_only',
    description:
      'Search 19,000 open-source icons from five libraries: phosphor (regular, thin, light, bold, fill, duotone), material (rounded, outlined, sharp, and each with -fill), hugeicons (rounded), tabler (outline, filled) and lucide (line). Search by what the icon shows, such as "heart" or "workout". For an icon or button element, set both iconUrl and icon from a result: older apps show icon. The icon has the element\'s own color (iconColor, or textColor on a button). To use an icon as a sticker or in media (image_url), pass color and use pictureUrl instead. Keep to one library and style in a flow.',
    inputSchema: z.object({
      query: z.string().max(80).optional().describe('What the icon shows, in one or two English words'),
      library: z.enum(['phosphor', 'material', 'hugeicons', 'tabler', 'lucide']).optional().default('phosphor'),
      style: z.string().max(40).optional().describe("One of the library's styles. Defaults to its first"),
      color: z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/).optional().describe('For pictureUrl: the color of the finished picture'),
      limit: z.number().int().min(1).max(60).optional().default(12),
    }),
    exampleArgs: { query: 'workout', library: 'phosphor', style: 'bold' },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async ({ query, library: id, style: wanted, color, limit }, _adapter, _actor, _library, apiUrl = 'https://api.kopees.com') => {
      // A long list, so only for a search: Studio loads this file too.
      const { findIcons, iconLibrary, iconPath } = await import('@kopees/core/icons');
      const library = iconLibrary(id)!;
      const style = wanted ?? library.styles[0]!.id;
      if (!library.styles.some((s) => s.id === style)) throw new Error(`${library.name} has no style "${style}". It has: ${library.styles.map((s) => s.id).join(', ')}.`);
      const found = findIcons({ library: library.id, style, query });
      const base = apiUrl.replace(/\/+$/, '');
      return {
        summary: `${found.length} ${found.length === 1 ? 'icon' : 'icons'} in ${library.name}${found.length > limit ? `, the first ${limit} shown` : ''}`,
        data: {
          library: library.id,
          style,
          styles: library.styles.map((s) => s.id),
          icons: found.slice(0, limit).map((name) => {
            const ref = { library: library.id, style, name };
            return { name, icon: builtInLike(name), iconUrl: `${base}${iconPath(ref)}`, ...(color && { pictureUrl: `${base}${iconPath(ref, color)}` }) };
          }),
        },
      };
    },
  }),

  defineTool({
    name: 'set_theme_background_fill',
    title: 'Set Theme Canvas Fill / Gradient',
    category: 'theme',
    safetyLevel: 'safe_draft_edit',
    description:
      'Configure the flow canvas fill as a solid hex color, linear gradient (angle + 2–6 stops), or radial spotlight gradient (2–6 stops). Optionally pass colorMode ("light" or "dark") to target Light or Dark Mode.',
    inputSchema: z.object({
      colorMode: ColorModeSchema.optional().describe('Optional "light" or "dark" theme slot to update'),
      fill: BackgroundFillSchema.describe('Solid, linear, or radial BackgroundFill definition'),
    }),
    exampleArgs: {
      fill: {
        kind: 'radial',
        stops: [
          { id: 's1', color: '#FF7A3D', position: 0, opacity: 80 },
          { id: 's2', color: '#FF5577', position: 42, opacity: 35 },
          { id: 's3', color: '#090909', position: 86, opacity: 100 },
        ],
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const applyFill = (base: Theme): Theme => ({
        ...base,
        background: args.fill.kind === 'solid' ? args.fill.color : args.fill.stops[0]?.color ?? base.background,
        backgroundFill: args.fill,
      });
      const candidateFlow = args.colorMode
        ? updateFlowThemeForMode(structuredClone(snap.flow), args.colorMode, applyFill)
        : (() => {
            const nextTheme = applyFill(structuredClone(snap.flow.theme));
            const baseMode = inferThemeMode(snap.flow.theme);
            return {
              ...structuredClone(snap.flow),
              theme: nextTheme,
              ...(snap.flow.themes
                ? { themes: { ...structuredClone(snap.flow.themes), [baseMode]: nextTheme } }
                : {}),
            };
          })();
      const nextFlow = validateFlowOrThrow(candidateFlow);
      const modeTag = args.colorMode ? ` (${args.colorMode} mode)` : '';
      const updated = await adapter.commitFlow(nextFlow, {
        summary: `Set ${args.fill.kind} canvas background fill${modeTag}`,
        actor,
        studioPatch: {
          inspectorTab: 'theme',
          ...(args.colorMode ? { previewColorMode: args.colorMode } : {}),
        },
      });
      return {
        summary: `Updated theme background fill to ${args.fill.kind}${modeTag}`,
        data: { revision: updated.revision, backgroundFill: args.fill },
      };
    },
  }),

  // =========================================================================
  // 5. PROTOTYPE, BRANCHING & INTERACTIVE SIMULATION
  // =========================================================================
  defineTool({
    name: 'set_screen_transitions',
    title: 'Set Screen Branching Rules',
    category: 'prototype',
    safetyLevel: 'safe_draft_edit',
    description:
      'Configure conditional branching rules and default next targets on a screen. Use target "__complete__" to finish the flow and hand control back to the app (onComplete). For numbers, give when {key, atLeast?, below?}: from atLeast up to, but not including, below. A calculation is the key "calc.<key>", and its words are "calc.<key>.label".',
    inputSchema: z.object({
      screenId: z.string().min(1),
      transitions: z
        .array(TransitionRuleSchema)
        .describe('Ordered list of transition rules evaluated top-to-bottom. Omit "when" for a default fallback rule.'),
    }),
    exampleArgs: {
      screenId: 'goal_quiz',
      transitions: [
        { when: { key: 'goal', op: 'eq', value: 'calm' }, target: 'calm_proof' },
        { target: 'personalize_name' },
      ],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      const { screen } = requireScreen(flowCopy, args.screenId);
      screen.next = args.transitions;
      const validated = validateFlowOrThrow(flowCopy);
      const updated = await adapter.commitFlow(validated, {
        summary: `Updated ${args.transitions.length} transition rule(s) on "${screen.name}"`,
        actor,
        studioPatch: { selectedScreenId: screen.id, inspectorTab: 'prototype' },
      });
      return {
        summary: `Updated branching rules on "${screen.name}" (${args.transitions.length} rule(s))`,
        data: { revision: updated.revision, screenId: screen.id, next: screen.next },
      };
    },
  }),

  defineTool({
    name: 'set_flow_calculations',
    title: 'Set Calculated Results',
    category: 'prototype',
    safetyLevel: 'safe_draft_edit',
    description:
      'Work out numbers from answers while people go through the flow: a BMI, a quiz score, savings per year. Replaces all calculations of the flow, so send the ones to keep too; an empty list removes them. Show a result in any text with {{calc.<key> | fallback}} and its words with {{calc.<key>.label | fallback}}, and branch on it with set_screen_transitions. A result is missing until every answer it needs is there, so ask those questions first and make them required.',
    inputSchema: z.object({
      calculations: z
        .array(
          CalculationSchema.extend({
            key: z.string().min(1).max(40).describe('Letters, numbers and underscores. Not the key of an answer'),
            formula: z.string().min(1).max(300).describe('Answer keys and earlier calculations with + - * / ^ ( ) and min, max, round, abs. Write a key with other characters in square brackets: [goal-weight]. A switch counts 1 or 0'),
            points: z.record(z.record(z.number())).optional().describe('Needed for quiz answers: answer key, then option id, then what it counts. Options left out count 0, and several picked ones add up'),
          }),
        )
        .max(20),
    }),
    exampleArgs: {
      calculations: [
        {
          key: 'calm_score',
          formula: 'goal * 10',
          decimals: 0,
          points: { goal: { calm: 1, study: 2, deep_work: 3 } },
          labels: [{ below: 15, text: 'Easy does it' }, { text: 'Full speed' }],
        },
      ],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      const before = new Set(calculationProblems(flowCopy).map((p) => p.message));
      if (args.calculations.length > 0) flowCopy.calculations = args.calculations;
      else delete flowCopy.calculations;
      const validated = validateFlowOrThrow(flowCopy);
      const problems = calculationProblems(validated).map((p) => p.message).filter((message) => !before.has(message));
      if (problems.length > 0) throw new Error(problems.join(' '));
      const updated = await adapter.commitFlow(validated, {
        summary: `Updated the calculated results (${args.calculations.length})`,
        actor,
        studioPatch: { inspectorTab: 'prototype' },
      });
      return {
        summary: `Set ${args.calculations.length} calculated result(s)`,
        data: { revision: updated.revision, calculations: validated.calculations ?? [] },
      };
    },
  }),

  defineTool({
    name: 'set_screen_animation',
    title: 'Set Screen Transition Animation',
    category: 'prototype',
    safetyLevel: 'safe_draft_edit',
    description:
      'Configure screen transition motion: transition (slide_left, slide_up, fade, scale, none), durationMs (80–1200), and easing (ease_out, spring, linear).',
    inputSchema: z.object({
      screenId: z.string().min(1),
      animation: ScreenAnimationSchema,
    }),
    exampleArgs: {
      screenId: 'welcome',
      animation: { transition: 'scale', durationMs: 320, easing: 'spring' },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      const { screen } = requireScreen(flowCopy, args.screenId);
      screen.animation = args.animation;
      const validated = validateFlowOrThrow(flowCopy);
      const updated = await adapter.commitFlow(validated, {
        summary: `Set "${args.animation.transition}" (${args.animation.durationMs}ms) animation on "${screen.name}"`,
        actor,
        studioPatch: { selectedScreenId: screen.id, inspectorTab: 'prototype' },
      });
      return {
        summary: `Updated transition animation on "${screen.name}"`,
        data: { revision: updated.revision, screenId: screen.id, animation: screen.animation },
      };
    },
  }),

  defineTool({
    name: 'set_screen_interactions',
    title: 'Set Tap Actions & Timelines',
    category: 'prototype',
    safetyLevel: 'safe_draft_edit',
    description:
      'Make things on a screen move after a tap, a long press, a swipe, a picked answer, a shake of the phone, with the main button, or when the screen opens, and then go somewhere. Replaces all interactions of the screen, so send the ones to keep too; an empty list removes them. Steps play one after another; withPrevious starts a step together with the one before it, and delayMs waits first. x and y are percent of the screen from the thing\'s own place (y 25 is a quarter of the screen down), scale 1 and opacity 100 are its own. A value stays until a later step changes it. To start hidden on "open", use a first step with durationMs 0 and opacity 0. A step of kind "layer" moves one part of the background: use an id from backgroundParts or backgroundMedia.layers in get_screen_details, and missing layers are filled in. A sound starts with the interaction; with on "open" and loop true it is the sound of the whole screen, such as rain.',
    inputSchema: z.object({
      screenId: z.string().min(1),
      interactions: z
        .array(
          InteractionSchema.extend({
            id: z.string().min(1).max(64).optional().describe('Left out: made for you'),
            on: z.enum(INTERACTION_TRIGGERS).default('tap').describe('tap or hold (a long press): on tapId. swipe: anywhere, in direction. answer: when someone answers the question tapId. cta: the main button, which goes on after the steps. open: by itself when the screen opens. shake: when people shake the phone'),
            tapId: z.string().max(64).optional().describe('Block id or decor sticker id to tap or hold. For answer: the quiz or switch block'),
            direction: z.enum(SWIPE_DIRECTIONS).optional().describe('For swipe'),
            value: z.string().max(200).optional().describe('For answer: the option id, or "true" or "false" for a switch. Left out: any answer'),
            steps: z
              .array(InteractionStepSchema.extend({ kind: z.enum(INTERACTION_TARGETS).describe('What moves. cta is the main button and has no id') }))
              .max(24)
              .default([]),
            sound: InteractionSoundSchema.extend({ source: z.string().min(1).max(600).describe(`One of ${SOUND_NAMES.join(', ')}, or the https address of an MP3 or M4A file`) }).optional(),
            then: z.enum(INTERACTION_ENDS).default('none').describe('What happens after the last step. screen opens screenId'),
          }),
        )
        .max(12),
    }),
    exampleArgs: {
      screenId: 'welcome',
      interactions: [
        {
          on: 'tap',
          tapId: 'welcome_title',
          steps: [
            { kind: 'block', id: 'welcome_media', y: 30, durationMs: 3000, easing: 'ease_in_out' },
            { kind: 'block', id: 'welcome_media', opacity: 0, durationMs: 1200, delayMs: 1800, withPrevious: true },
          ],
          then: 'next',
        },
      ],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      const { screen } = requireScreen(flowCopy, args.screenId);
      const taken = new Set(args.interactions.map((i) => i.id));
      const interactions = args.interactions.map((interaction, index) => {
        if (interaction.id) return { ...interaction, id: interaction.id };
        let number = index + 1;
        while (taken.has(`interaction_${number}`)) number++;
        taken.add(`interaction_${number}`);
        return { ...interaction, id: `interaction_${number}` };
      });
      if (interactions.length > 0) screen.interactions = interactions;
      else delete screen.interactions;
      if (interactions.some((i) => i.steps.some((s) => s.kind === 'layer'))) fillLayers(screen);
      const problems = interactionProblems(flowCopy, screen);
      if (problems.length > 0) throw new Error(problems.join(' '));
      const validated = validateFlowOrThrow(flowCopy);
      const updated = await adapter.commitFlow(validated, {
        summary: `Set ${interactions.length} interaction(s) on "${screen.name}"`,
        actor,
        studioPatch: { selectedScreenId: screen.id, inspectorTab: 'prototype' },
      });
      return {
        summary: `Set ${interactions.length} interaction(s) on "${screen.name}"`,
        data: {
          revision: updated.revision,
          screenId: screen.id,
          interactions: interactions.map((i) => {
            const { steps, totalMs } = interactionTimeline(i);
            return { id: i.id, on: i.on, tapId: i.tapId, then: interactionEnd(i), totalMs, sound: i.sound?.source, steps: steps.map((s) => ({ target: s.target, startMs: s.startMs, endMs: s.endMs })) };
          }),
        },
      };
    },
  }),

  defineTool({
    name: 'simulate_prototype_flow',
    title: 'Simulate Prototype Walkthrough',
    category: 'prototype',
    safetyLevel: 'read_only',
    description:
      'Run the deterministic Flow Engine end-to-end with sample user answers and attributes to verify branching paths, {{answers.*}} copy interpolation, and required-input validation.',
    inputSchema: z.object({
      answers: z
        .record(z.union([z.string(), z.array(z.string()), z.number(), z.boolean()]))
        .default({})
        .describe('Simulated quiz/input answers keyed by answerKey'),
      attributes: z
        .record(z.union([z.string(), z.number(), z.boolean()]))
        .default({})
        .describe('Simulated user attributes (e.g. utm_campaign, platform)'),
    }),
    exampleArgs: {
      answers: { goal: 'calm', name: 'Amina' },
      attributes: { utm_campaign: 'spring_launch' },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter) => {
      const snap = await adapter.getSnapshot();
      const flow = snap.flow;
      let session = createFlowSession(flow, args.attributes);
      session = { ...session, answers: { ...args.answers } };

      const steps: Array<{
        step: number;
        screenId: string;
        screenName: string;
        validWithAnswers: boolean;
        renderedHeadlines: string[];
      }> = [];

      const maxSteps = flow.screens.length * 2 + 1;
      for (let i = 0; i < maxSteps && !session.completed; i++) {
        const screen = flow.screens.find((s) => s.id === session.currentScreenId);
        if (!screen) break;
        const renderedHeadlines = screen.blocks
          .filter((b) => b.type === 'heading' || b.type === 'subtext' || b.type === 'hero')
          .map((b) => {
            const raw = b.type === 'hero' ? b.title : b.text;
            return interpolateCopy(raw, session.answers, session.attributes, optionLabelsOf(flow));
          });
        steps.push({
          step: i + 1,
          screenId: screen.id,
          screenName: screen.name,
          validWithAnswers: isScreenValid(screen, session.answers),
          renderedHeadlines,
        });
        session = advanceSession(flow, session);
      }

      return {
        summary: `Simulated ${steps.length} screen(s) → ${session.completed ? 'Finished' : 'Stopped'}`,
        data: {
          completed: session.completed,
          path: steps.map((s) => s.screenId),
          steps,
          answersUsed: args.answers,
          attributesUsed: args.attributes,
        },
      };
    },
  }),

  // =========================================================================
  // 6. FLOW MAP & STICKY NOTES
  // =========================================================================
  defineTool({
    name: 'add_sticky_note',
    title: 'Add Flow Map Sticky Note',
    category: 'flowmap',
    safetyLevel: 'safe_draft_edit',
    description:
      'Add a pastel annotation sticky note (yellow, green, blue, pink) onto the Flow Map canvas for design reviews or agent notes.',
    inputSchema: z.object({
      text: z.string().max(500).describe('Note content'),
      color: z.enum(['yellow', 'green', 'blue', 'pink']).default('yellow'),
      x: z.number().default(120),
      y: z.number().default(30),
      width: z.number().min(160).max(520).default(240),
      height: z.number().min(120).max(520).default(165),
    }),
    exampleArgs: {
      text: 'MCP Agent Note: Consider A/B testing Social Proof right after the Goal Quiz for +14% lift.',
      color: 'blue',
      x: 160,
      y: 28,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      const notes = flowCopy.notes ?? [];
      if (notes.length >= 40) {
        throw new Error('Safety limit reached: a flow may contain at most 40 sticky notes.');
      }
      const note: StickyNote = {
        id: `note_${Date.now().toString(36).slice(-5)}`,
        x: args.x,
        y: args.y,
        width: args.width,
        height: args.height,
        text: args.text,
        color: args.color,
      };
      flowCopy.notes = [...notes, note];
      const validated = validateFlowOrThrow(flowCopy);
      const updated = await adapter.commitFlow(validated, {
        summary: `Added ${args.color} sticky note to Flow Map`,
        actor,
      });
      return {
        summary: `Added ${args.color} sticky note (${note.id})`,
        data: { revision: updated.revision, note },
      };
    },
  }),

  defineTool({
    name: 'update_sticky_note',
    title: 'Update Sticky Note',
    category: 'flowmap',
    safetyLevel: 'safe_draft_edit',
    description: 'Edit an existing Flow Map sticky note text, color, position, or dimensions.',
    inputSchema: z.object({
      noteId: z.string().min(1),
      text: z.string().max(500).optional(),
      color: z.enum(['yellow', 'green', 'blue', 'pink']).optional(),
      x: z.number().optional(),
      y: z.number().optional(),
      width: z.number().min(160).max(520).optional(),
      height: z.number().min(120).max(520).optional(),
    }),
    exampleArgs: { noteId: 'note_1', color: 'green', text: 'Reviewed and approved for v2 launch.' },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      const notes = flowCopy.notes ?? [];
      const target = notes.find((n) => n.id === args.noteId);
      if (!target) throw new Error(`Sticky note "${args.noteId}" not found.`);
      if (args.text !== undefined) target.text = args.text;
      if (args.color !== undefined) target.color = args.color;
      if (args.x !== undefined) target.x = args.x;
      if (args.y !== undefined) target.y = args.y;
      if (args.width !== undefined) target.width = args.width;
      if (args.height !== undefined) target.height = args.height;
      const validated = validateFlowOrThrow(flowCopy);
      const updated = await adapter.commitFlow(validated, {
        summary: `Updated sticky note "${args.noteId}"`,
        actor,
      });
      return {
        summary: `Updated sticky note "${args.noteId}"`,
        data: { revision: updated.revision, note: target },
      };
    },
  }),

  defineTool({
    name: 'remove_sticky_note',
    title: 'Remove Sticky Note',
    category: 'flowmap',
    safetyLevel: 'safe_draft_edit',
    description: 'Delete a sticky note from the Flow Map canvas.',
    inputSchema: z.object({
      noteId: z.string().min(1),
    }),
    exampleArgs: { noteId: 'note_1' },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      const before = (flowCopy.notes ?? []).length;
      flowCopy.notes = (flowCopy.notes ?? []).filter((n) => n.id !== args.noteId);
      if (flowCopy.notes.length === before) {
        throw new Error(`Sticky note "${args.noteId}" not found.`);
      }
      const validated = validateFlowOrThrow(flowCopy);
      const updated = await adapter.commitFlow(validated, {
        summary: `Removed sticky note "${args.noteId}"`,
        actor,
      });
      return {
        summary: `Removed sticky note "${args.noteId}"`,
        data: { revision: updated.revision, remainingNotes: flowCopy.notes.length },
      };
    },
  }),

  defineTool({
    name: 'auto_layout_flow_map',
    title: 'Auto-Layout Flow Map',
    category: 'flowmap',
    safetyLevel: 'safe_draft_edit',
    description: 'Clear manual x/y overrides on all Flow Map screen nodes to restore crisp automatic branching layout.',
    inputSchema: z.object({}),
    exampleArgs: {},
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (_args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const flowCopy = structuredClone(snap.flow);
      flowCopy.screens = flowCopy.screens.map((s) => ({ ...s, canvasPos: undefined }));
      const validated = validateFlowOrThrow(flowCopy);
      const updated = await adapter.commitFlow(validated, {
        summary: 'Reset Flow Map to automatic layout',
        actor,
      });
      return {
        summary: 'Reset all Flow Map node coordinates to Auto-Layout',
        data: { revision: updated.revision, screensReset: validated.screens.length },
      };
    },
  }),

  // =========================================================================
  // 7. STUDIO UI & PREVIEW CONTROLS
  // =========================================================================
  defineTool({
    name: 'set_studio_view',
    title: 'Control Studio View & Preview',
    category: 'studio',
    safetyLevel: 'safe_draft_edit',
    description:
      'Safely steer the live Kopees Studio UI: switch pages (overview/home/templates/studio/tests/analytics/mcp/connect/settings, where home shows the Flows library, tests shows Campaigns and connect shows SDK setup and live app status), canvasView (single/map), interactive preview mode, active screen/layer, inspectorTab (design/prototype/theme/code), OS platform (ios/android), device preset, or Studio dark/light UI appearance.',
    inputSchema: z.object({
      page: z.enum(['overview', 'home', 'templates', 'studio', 'integrations', 'mcp', 'connect', 'keys', 'settings', 'tests', 'analytics']).optional(),
      canvasView: z.enum(['single', 'map']).optional(),
      interactive: z.boolean().optional(),
      selectedScreenId: z.string().min(1).optional(),
      selectedBlockId: z.string().min(1).optional().describe('Select a specific block layer on the active screen'),
      inspectorTab: z.enum(['design', 'prototype', 'theme', 'code']).optional(),
      platform: z.enum(['ios', 'android']).optional(),
      deviceId: z.string().min(1).optional(),
      studioTheme: z.enum(['dark', 'light']).optional(),
      previewColorMode: ColorModeSchema.optional().describe('Mobile device Light or Dark mode preview'),
    }),
    exampleArgs: {
      canvasView: 'map',
      inspectorTab: 'prototype',
      platform: 'ios',
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const snap = await adapter.getSnapshot();
      const patch: Partial<StudioViewState> = {};

      if (args.page !== undefined) patch.page = args.page;
      if (args.canvasView !== undefined) patch.canvasView = args.canvasView;
      if (args.interactive !== undefined) patch.interactive = args.interactive;
      if (args.inspectorTab !== undefined) patch.inspectorTab = args.inspectorTab;
      if (args.platform !== undefined) patch.platform = args.platform;
      if (args.deviceId !== undefined) patch.deviceId = args.deviceId;
      if (args.studioTheme !== undefined) patch.studioTheme = args.studioTheme;
      if (args.previewColorMode !== undefined) patch.previewColorMode = args.previewColorMode;

      const targetScreenId = args.selectedScreenId ?? snap.studioState.selectedScreenId;
      if (args.selectedScreenId !== undefined) {
        const { screen } = requireScreen(snap.flow, args.selectedScreenId);
        patch.selectedScreenId = screen.id;
      }
      if (args.selectedBlockId !== undefined) {
        const { screen } = requireScreen(snap.flow, targetScreenId);
        const { block } = requireBlock(screen, args.selectedBlockId);
        patch.selection = { kind: 'block', blockId: block.id };
      }

      const updated = await adapter.updateStudioState(patch, {
        summary: `Updated Studio view (${Object.keys(patch).join(', ')})`,
        actor,
      });
      return {
        summary: `Synced Studio view (${Object.keys(patch).join(', ') || 'no-op'})`,
        data: { revision: updated.revision, studioState: updated.studioState },
      };
    },
  }),

  // =========================================================================
  // 8. CODE, VALIDATION & ANALYTICS
  // =========================================================================
  defineTool({
    name: 'validate_flow',
    title: 'Validate Flow & Audit UX',
    category: 'code',
    safetyLevel: 'read_only',
    description:
      'Run strict Zod FlowSchema validation plus reachability and UX integrity checks against the current flow.',
    inputSchema: z.object({}),
    exampleArgs: {},
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (_args, adapter) => {
      const snap = await adapter.getSnapshot();
      const parsed = FlowSchema.safeParse(snap.flow);
      const warnings = parsed.success ? computeUxWarnings(snap.flow) : [];
      return {
        summary: parsed.success
          ? `Flow is valid (${warnings.length} UX warning(s))`
          : `Flow has ${parsed.error.issues.length} schema error(s)`,
        warnings,
        data: {
          valid: parsed.success,
          errors: parsed.success ? [] : parsed.error.issues,
          warnings,
          screenCount: snap.flow.screens.length,
          totalLayers: snap.flow.screens.reduce((sum, s) => sum + s.blocks.length, 0),
        },
      };
    },
  }),

  defineTool({
    name: 'generate_sdk_code',
    title: 'Generate SDK Setup & JSON Code',
    category: 'code',
    safetyLevel: 'read_only',
    description:
      'Generate setup code for the active flow in the app\'s own language: react_native (also Expo), ios (Swift, SwiftUI), android (Kotlin, Jetpack Compose) or flutter (Dart). `setup` has the install step, the command that saves the offline flow, the component and a link to the guide. Look at the project to pick the platform. json returns the flow; both returns React Native code and the flow. Pass publishableKey (kp_pub_…, from Connect app in Studio) for the hosted version. Never pass a secret workspace key.',
    inputSchema: z.object({
      format: z.enum(['both', ...SDK_CODE_PLATFORMS, 'json']).default('both'),
      apiUrl: z.string().url().optional().default('https://api.kopees.com'),
      publishableKey: z
        .string()
        .regex(/^kp_pub_[A-Za-z0-9_-]+$/, 'Use a publishable key (kp_pub_…). Other keys must not be in an app.')
        .optional(),
    }),
    exampleArgs: { format: 'react_native', apiUrl: 'https://api.kopees.com' },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter) => {
      assertSafeMediaUrl(args.apiUrl);
      const snap = await adapter.getSnapshot();
      const platform = args.format === 'both' ? 'react_native' : args.format === 'json' ? undefined : args.format;
      const setup = platform && generateSdkSetup(platform, snap.flow, args.apiUrl, args.publishableKey);
      const flowJson =
        args.format === 'both' || args.format === 'json'
          ? JSON.stringify(snap.flow, null, 2)
          : undefined;
      return {
        summary: `Generated ${args.format} integration code for "${snap.flow.placement}"`,
        data: {
          placement: snap.flow.placement,
          version: snap.flow.version,
          ...(setup ? { platform, setup } : {}),
          // Clients from before the other SDKs read this field.
          ...(setup && platform === 'react_native' ? { reactNativeCode: setup.code } : {}),
          ...(flowJson ? { flowJson } : {}),
        },
      };
    },
  }),

  defineTool({
    name: 'import_flow_json',
    title: 'Import Validated Flow JSON',
    category: 'code',
    safetyLevel: 'safe_draft_edit',
    description:
      'Safely import a complete SDUI Flow JSON object after strict Zod schema & URL safety validation. Replaces the current draft with full undo support.',
    inputSchema: z.object({
      flow: z.record(z.unknown()).describe('Complete Flow JSON object matching Kopees FlowSchema'),
    }),
    exampleArgs: {
      flow: {
        id: 'flow_imported_demo',
        placement: 'main_onboarding',
        name: 'Imported Minimal Flow',
        entryScreenId: 'start',
        screens: [
          {
            id: 'start',
            name: 'Welcome',
            blocks: [
              { id: 'h1', type: 'heading', text: 'Ship onboarding at agent speed' },
              { id: 's1', type: 'subtext', text: 'Imported and validated live through Kopees MCP.' },
            ],
          },
        ],
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter, actor) => {
      const validated = validateFlowOrThrow(args.flow as unknown as Flow);
      const entry = validated.screens.find((s) => s.id === validated.entryScreenId) ?? validated.screens[0]!;
      const updated = await adapter.commitFlow(validated, {
        summary: `Imported flow JSON "${validated.name}" (${validated.screens.length} screens)`,
        actor,
        studioPatch: {
          selectedScreenId: entry.id,
          selection: entry.blocks[0] ? { kind: 'block', blockId: entry.blocks[0].id } : { kind: 'frame' },
        },
      });
      return {
        summary: `Imported valid flow "${validated.name}" (${validated.screens.length} screens)`,
        data: { revision: updated.revision, id: validated.id, screenCount: validated.screens.length },
      };
    },
  }),

  defineTool({
    name: 'get_funnel_analytics',
    title: 'Get Funnel Analytics & Placements',
    category: 'code',
    safetyLevel: 'read_only',
    description:
      'Read live conversion funnel metrics (starts, completions, per-screen drop-off) for every flow published on a placement, live or stopped, and list published OTA placements.',
    inputSchema: z.object({
      placement: z.string().min(1).optional().describe('Placement key; defaults to the active flow placement'),
      platform: z.enum(SPLIT_PLATFORMS).optional().describe('Only people on this platform; defaults to everyone'),
    }),
    exampleArgs: { placement: 'main_onboarding' },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: async (args, adapter) => {
      const snap = await adapter.getSnapshot();
      const targetPlacement = args.placement ?? snap.flow.placement;
      const [variants, placements] = await Promise.all([
        adapter.getAnalytics(targetPlacement, args.platform),
        adapter.listPlacements(),
      ]);
      return {
        summary: `Loaded analytics for "${targetPlacement}" (${variants.length} variant(s), ${placements.length} placement(s))`,
        data: { placement: targetPlacement, variants, placements },
      };
    },
  }),
];

const TOOL_MAP = new Map<string, McpToolDefinition>(
  MCP_TOOL_DEFINITIONS.map((tool) => [tool.name, tool]),
);

export const MCP_TOOL_CATALOG: McpToolCatalogItem[] = MCP_TOOL_DEFINITIONS.map((t) => ({
  name: t.name,
  title: t.title,
  category: t.category,
  safetyLevel: t.safetyLevel,
  description: t.description,
  exampleArgs: t.exampleArgs,
  annotations: t.annotations,
}));

export function getMcpToolDefinition(name: string): McpToolDefinition | undefined {
  return TOOL_MAP.get(name);
}

/**
 * Central safe execution dispatcher used identically by:
 * - Official MCP Server (Stdio & Streamable HTTP)
 * - REST API /v1/mcp/execute
 * - Browser-local Studio MCP Playground
 */
export async function executeMcpTool(
  toolName: string,
  rawArgs: unknown,
  adapter: WorkspaceAdapter,
  context: McpToolExecutionContext = {},
): Promise<McpToolExecutionResult> {
  const draftId = (rawArgs as { draftId?: unknown } | null | undefined)?.draftId;
  if (draftId !== undefined && !LIBRARY_TOOL_NAMES.has(toolName)) {
    try {
      if (typeof draftId !== 'string') throw new Error('"draftId" must be a string from list_flows');
      adapter = await requireLibrary(context.library).draft(draftId);
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      const { revision } = await adapter.getSnapshot();
      return { ok: false, tool: toolName, summary: `Blocked ${toolName}: ${error}`, error, revision };
    }
  }
  const startedAt = Date.now();
  const actor = context.actor ?? 'mcp-agent';
  const tool = TOOL_MAP.get(toolName);

  if (!tool) {
    const snap = await adapter.getSnapshot();
    return {
      ok: false,
      tool: toolName,
      summary: `Unknown MCP tool "${toolName}"`,
      error: `Unknown MCP tool "${toolName}". Call tools/list to view the ${MCP_TOOL_DEFINITIONS.length} supported Kopees tools.`,
      revision: snap.revision,
    };
  }

  const parsedInput = tool.inputSchema.safeParse(rawArgs ?? {});
  if (!parsedInput.success) {
    const errMsg = `Invalid arguments for "${toolName}": ${formatZodError(parsedInput.error)}`;
    const snap = await adapter.getSnapshot();
    const entry: AgentActivityEntry = {
      id: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      timestamp: new Date().toISOString(),
      tool: tool.name,
      category: tool.category,
      safetyLevel: tool.safetyLevel,
      actor,
      summary: `Rejected invalid input for ${tool.name}`,
      ok: false,
      durationMs: Date.now() - startedAt,
      error: errMsg,
    };
    await adapter.recordActivity(entry);
    return {
      ok: false,
      tool: tool.name,
      summary: entry.summary,
      error: errMsg,
      revision: snap.revision,
      activityEntry: entry,
    };
  }

  try {
    const result = await tool.handler(parsedInput.data, adapter, actor, context.library, context.apiUrl);
    const latestSnap = await adapter.getSnapshot();
    const entry: AgentActivityEntry = {
      id: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      timestamp: new Date().toISOString(),
      tool: tool.name,
      category: tool.category,
      safetyLevel: tool.safetyLevel,
      actor,
      summary: result.summary,
      ok: true,
      durationMs: Date.now() - startedAt,
    };
    await adapter.recordActivity(entry);
    return {
      ok: true,
      tool: tool.name,
      summary: result.summary,
      data: result.data,
      warnings: result.warnings,
      revision: latestSnap.revision,
      flow: latestSnap.flow,
      studioState: latestSnap.studioState,
      activityEntry: entry,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const latestSnap = await adapter.getSnapshot();
    const entry: AgentActivityEntry = {
      id: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      timestamp: new Date().toISOString(),
      tool: tool.name,
      category: tool.category,
      safetyLevel: tool.safetyLevel,
      actor,
      summary: `Blocked/Failed ${tool.name}: ${errMsg.slice(0, 90)}`,
      ok: false,
      durationMs: Date.now() - startedAt,
      error: errMsg,
    };
    await adapter.recordActivity(entry);
    return {
      ok: false,
      tool: tool.name,
      summary: entry.summary,
      error: errMsg,
      revision: latestSnap.revision,
      activityEntry: entry,
    };
  }
}

// ---------------------------------------------------------------------------
// Default In-Memory WorkspaceAdapter (Browser & Node compatible)
// ---------------------------------------------------------------------------

export function createDefaultStudioState(flow: Flow): StudioViewState {
  const first = flow.screens.find((s) => s.id === flow.entryScreenId) ?? flow.screens[0];
  return {
    page: 'studio',
    canvasView: 'single',
    interactive: false,
    selectedScreenId: first?.id ?? flow.entryScreenId,
    selection: first?.blocks[0] ? { kind: 'block', blockId: first.blocks[0].id } : { kind: 'frame' },
    inspectorTab: 'design',
    platform: 'ios',
    deviceId: 'iphone-16',
    studioTheme: 'dark',
    previewColorMode: inferThemeMode(flow.theme),
  };
}

export class InMemoryWorkspaceAdapter implements WorkspaceAdapter {
  private past: Flow[] = [];
  private present: Flow;
  private future: Flow[] = [];
  private revision = 1;
  private studioState: StudioViewState;
  private activity: AgentActivityEntry[] = [];

  constructor(initialFlow: Flow = DEMO_FLOW) {
    this.present = structuredClone(initialFlow);
    this.studioState = createDefaultStudioState(this.present);
  }

  async getSnapshot(): Promise<WorkspaceSnapshot> {
    return {
      flow: structuredClone(this.present),
      revision: this.revision,
      studioState: structuredClone(this.studioState),
      canUndo: this.past.length > 0,
      canRedo: this.future.length > 0,
      historyDepth: this.past.length,
      activity: [...this.activity],
    };
  }

  async commitFlow(
    nextFlow: Flow,
    meta: { summary: string; actor?: string; studioPatch?: Partial<StudioViewState> },
  ): Promise<WorkspaceSnapshot> {
    this.past = [...this.past.slice(-49), structuredClone(this.present)];
    this.present = structuredClone(nextFlow);
    this.future = [];
    this.revision += 1;
    if (meta.studioPatch) {
      this.studioState = { ...this.studioState, ...meta.studioPatch };
    }
    return this.getSnapshot();
  }

  async updateStudioState(
    patch: Partial<StudioViewState>,
    _meta?: { summary?: string; actor?: string },
  ): Promise<WorkspaceSnapshot> {
    this.studioState = { ...this.studioState, ...patch };
    this.revision += 1;
    return this.getSnapshot();
  }

  async undo(_actor?: string): Promise<{ changed: boolean; snapshot: WorkspaceSnapshot }> {
    if (this.past.length === 0) {
      return { changed: false, snapshot: await this.getSnapshot() };
    }
    const previous = this.past[this.past.length - 1]!;
    this.future = [structuredClone(this.present), ...this.future];
    this.past = this.past.slice(0, -1);
    this.present = previous;
    this.revision += 1;
    return { changed: true, snapshot: await this.getSnapshot() };
  }

  async redo(_actor?: string): Promise<{ changed: boolean; snapshot: WorkspaceSnapshot }> {
    if (this.future.length === 0) {
      return { changed: false, snapshot: await this.getSnapshot() };
    }
    const next = this.future[0]!;
    this.past = [...this.past, structuredClone(this.present)];
    this.future = this.future.slice(1);
    this.present = next;
    this.revision += 1;
    return { changed: true, snapshot: await this.getSnapshot() };
  }

  async publishOta(flow: Flow, placement: string, _actor?: string) {
    const nextVersion = flow.version + 1;
    const updatedAt = new Date().toISOString();
    this.present = { ...structuredClone(flow), placement, version: nextVersion, updatedAt };
    this.revision += 1;
    return {
      publishedVersion: nextVersion,
      placement,
      variantId: flow.variantId,
      updatedAt,
    };
  }

  async getAnalytics(_placement: string, _platform?: SplitPlatform): Promise<VariantFunnelSummary[]> {
    return [
      {
        variantId: this.present.variantId,
        starts: 0,
        completions: 0,
        completionRate: 0,
        steps: this.present.screens.map((s) => ({
          screenId: s.id,
          views: 0,
          conversionFromStart: 0,
        })),
      },
    ];
  }

  async listPlacements(): Promise<PlacementSummary[]> {
    return [
      {
        placement: this.present.placement,
        variants: [
          {
            id: this.present.variantId,
            weight: 100,
            flowId: this.present.id,
            name: this.present.name,
            version: this.present.version,
            screenCount: this.present.screens.length,
            updatedAt: this.present.updatedAt,
          },
        ],
      },
    ];
  }

  async recordActivity(entry: AgentActivityEntry): Promise<void> {
    this.activity = [entry, ...this.activity].slice(0, 60);
  }
}
