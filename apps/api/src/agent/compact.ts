import { validateFlowGraph, type Block, type Flow, type FlowGraphIssue, type Screen } from '@kopees/core';
import type { McpToolExecutionResult } from '@kopees/mcp';

/** Maximum characters of one tool result passed back to the model; longer results are cut with a hint. */
export const MAX_TOOL_RESULT_CHARS = 12_000;

const LAYOUT_DEFAULTS: Record<string, unknown> = {
  horizontalAlign: 'center',
  verticalAlign: 'flow',
  offsetX: 0,
  offsetY: 0,
  widthMode: 'fill',
  paddingX: 0,
  paddingY: 0,
  opacity: 100,
  effect: 'none',
};

const CTA_STYLE_DEFAULTS: Record<string, unknown> = {
  horizontalAlign: 'center',
  offsetX: 0,
  offsetY: 0,
  widthMode: 'fill',
  heightPx: 52,
  opacity: 100,
  effect: 'drop_shadow',
};

const SCREEN_ANIMATION_DEFAULTS: Record<string, unknown> = {
  transition: 'slide_left',
  durationMs: 260,
  easing: 'ease_out',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function stripDefaults(value: unknown, defaults: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, unknown> = {};
  let count = 0;
  for (const [key, entry] of Object.entries(value)) {
    if (entry === undefined || entry === defaults[key]) continue;
    out[key] = entry;
    count += 1;
  }
  return count > 0 ? out : undefined;
}

function trimText(value: unknown, max = 120): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function blockPreview(block: Block): string | undefined {
  if ('text' in block) return trimText(block.text, 100);
  if ('label' in block) return trimText(block.label, 100);
  if ('title' in block) return trimText(block.title, 100);
  if ('question' in block) return trimText(block.question, 100);
  if ('headline' in block) return trimText(block.headline, 100);
  return undefined;
}

/** Strips default layout/slot/empty-modes fields from a block while preserving every meaningful property. */
export function compactBlock(block: Block): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(block)) {
    if (value === undefined) continue;
    if (key === 'slot' && value === 'body') continue;
    if (key === 'layout') {
      const compact = stripDefaults(value, LAYOUT_DEFAULTS);
      if (compact) out.layout = compact;
      continue;
    }
    if (key === 'modes' && isRecord(value) && !value.light && !value.dark) continue;
    out[key] = value;
  }
  return out;
}

function summarizeBlock(block: Block): Record<string, unknown> {
  const summary: Record<string, unknown> = { id: block.id, type: block.type };
  if (block.slot && block.slot !== 'body') summary.slot = block.slot;
  if ('answerKey' in block && typeof block.answerKey === 'string') summary.answerKey = block.answerKey;
  const preview = blockPreview(block);
  if (preview) summary.preview = preview;
  return summary;
}

function compactScreen(screen: Screen): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: screen.id,
    name: screen.name,
    showProgress: screen.showProgress,
    showBack: screen.showBack,
    contentAlign: screen.contentAlign,
    contentGap: screen.contentGap,
    ctaLabel: screen.ctaLabel,
  };
  if (screen.skipAllowed) out.skipAllowed = true;
  if (screen.hideCta) out.hideCta = true;
  if (screen.disconnected) out.disconnected = true;
  const animation = stripDefaults(screen.animation, SCREEN_ANIMATION_DEFAULTS);
  if (animation) out.animation = animation;
  const ctaStyle = stripDefaults(screen.ctaStyle, CTA_STYLE_DEFAULTS);
  if (ctaStyle) out.ctaStyle = ctaStyle;
  if (screen.backgroundFill) out.backgroundFill = screen.backgroundFill;
  if (screen.backgroundMedia) out.backgroundMedia = screen.backgroundMedia;
  // Without these, the agent can't know about stickers, or words it can't read on its own background.
  if (screen.inkColor) out.inkColor = screen.inkColor;
  if (screen.decor) out.decor = screen.decor;
  if (screen.interactions?.length) out.interactions = screen.interactions;
  if (screen.modes && (screen.modes.light || screen.modes.dark)) out.modes = screen.modes;
  out.blocks = screen.blocks.map(compactBlock);
  out.next = screen.next;
  return out;
}

function compactTheme(theme: unknown): unknown {
  if (!isRecord(theme)) return theme;
  const out = { ...theme };
  if (isRecord(out.backgroundFill) && out.backgroundFill.kind === 'solid' && out.backgroundFill.color === out.background) {
    delete out.backgroundFill;
  }
  return out;
}

/** Graph connectivity issues (unreachable, disconnected, missing target, dead-end cycle) for validate_flow. */
export function flowGraphIssues(result: McpToolExecutionResult): FlowGraphIssue[] {
  if (!result.ok || result.tool !== 'validate_flow' || !result.flow) return [];
  if (!isRecord(result.data) || result.data.valid !== true) return [];
  return validateFlowGraph(result.flow);
}

function compactData(tool: string, raw: unknown, flow: Flow | undefined, graphIssues: FlowGraphIssue[]): unknown {
  if (!isRecord(raw)) return raw;

  switch (tool) {
    case 'get_flow_overview': {
      const studio = isRecord(raw.studioState) ? raw.studioState : undefined;
      const screens = Array.isArray(raw.screens)
        ? raw.screens.map((s) => {
            if (!isRecord(s)) return s;
            const entry: Record<string, unknown> = {
              id: s.id,
              name: s.name,
              blocks: s.blockTypes,
              ctaLabel: s.ctaLabel,
            };
            if (s.hideCta) entry.hideCta = true;
            if (Array.isArray(s.transitions) && s.transitions.length > 0) entry.next = s.transitions;
            return entry;
          })
        : raw.screens;
      return {
        id: raw.id,
        name: raw.name,
        placement: raw.placement,
        variantId: raw.variantId,
        version: raw.version,
        entryScreenId: raw.entryScreenId,
        valid: raw.valid,
        theme: compactTheme(raw.theme),
        ...(studio?.selectedScreenId ? { selectedScreenId: studio.selectedScreenId } : {}),
        ...(studio?.previewColorMode ? { previewColorMode: studio.previewColorMode } : {}),
        ...(typeof raw.stickyNoteCount === 'number' && raw.stickyNoteCount > 0 ? { stickyNoteCount: raw.stickyNoteCount } : {}),
        screens,
      };
    }

    case 'list_screens': {
      const screens = Array.isArray(raw.screens)
        ? raw.screens.map((s) => {
            if (!isRecord(s)) return s;
            const entry: Record<string, unknown> = {
              id: s.id,
              name: s.name,
              layerCount: s.layerCount,
              ctaLabel: s.ctaLabel,
            };
            if (s.hideCta) entry.hideCta = true;
            if (Array.isArray(s.next) && s.next.length > 0) entry.next = s.next;
            return entry;
          })
        : raw.screens;
      const templates = Array.isArray(raw.availableTemplates)
        ? raw.availableTemplates.map((t) => (isRecord(t) ? { kind: t.kind, title: t.title } : t))
        : undefined;
      return {
        entryScreenId: raw.entryScreenId,
        screens,
        ...(templates ? { availableTemplates: templates } : {}),
      };
    }

    case 'get_screen_details': {
      const screen = raw.screen as Screen | undefined;
      return {
        index: raw.index,
        screen: screen ? compactScreen(screen) : raw.screen,
        ...(raw.backgroundParts ? { backgroundParts: raw.backgroundParts } : null),
      };
    }

    case 'list_layers': {
      const layers = Array.isArray(raw.layers)
        ? raw.layers.map((layer) => {
            if (!isRecord(layer)) return layer;
            const entry: Record<string, unknown> = { id: layer.id, type: layer.type };
            if (layer.slot && layer.slot !== 'body') entry.slot = layer.slot;
            const preview = trimText(layer.preview, 120);
            if (preview) entry.preview = preview;
            const layout = stripDefaults(layer.layout, LAYOUT_DEFAULTS);
            if (layout) entry.layout = layout;
            return entry;
          })
        : raw.layers;
      const ctaRaw = isRecord(raw.cta) ? raw.cta : undefined;
      const ctaStyle = ctaRaw ? stripDefaults(ctaRaw.style, CTA_STYLE_DEFAULTS) : undefined;
      const catalog = Array.isArray(raw.elementCatalog)
        ? raw.elementCatalog.map((c) => (isRecord(c) ? { kind: c.kind, title: c.title } : c))
        : undefined;
      return {
        screenId: raw.screenId,
        screenName: raw.screenName,
        header: raw.header,
        layers,
        ...(ctaRaw
          ? { cta: { visible: ctaRaw.visible, label: ctaRaw.label, ...(ctaStyle ? { style: ctaStyle } : {}) } }
          : {}),
        ...(catalog ? { elementCatalog: catalog } : {}),
      };
    }

    case 'add_screen':
    case 'duplicate_screen': {
      const screen = raw.screen as Screen | undefined;
      if (!screen) break;
      return {
        ...(raw.index !== undefined ? { index: raw.index } : {}),
        id: screen.id,
        name: screen.name,
        ctaLabel: screen.ctaLabel,
        ...(screen.hideCta ? { hideCta: true } : {}),
        blocks: screen.blocks.map(summarizeBlock),
      };
    }

    case 'update_screen': {
      const screen = raw.screen as Screen | undefined;
      if (!screen) break;
      return {
        id: screen.id,
        name: screen.name,
        ctaLabel: screen.ctaLabel,
        ...(screen.hideCta ? { hideCta: true } : {}),
        contentAlign: screen.contentAlign,
        showProgress: screen.showProgress,
        showBack: screen.showBack,
        ...(screen.skipAllowed ? { skipAllowed: true } : {}),
        next: screen.next,
      };
    }

    case 'add_element':
    case 'update_element':
    case 'duplicate_layer': {
      const block = raw.block as Block | undefined;
      if (!block) break;
      return {
        ...(raw.screenId ? { screenId: raw.screenId } : {}),
        ...(raw.index !== undefined ? { index: raw.index } : {}),
        block: compactBlock(block),
      };
    }

    case 'update_element_layout': {
      return {
        blockId: raw.blockId,
        layout: stripDefaults(raw.layout, LAYOUT_DEFAULTS) ?? {},
      };
    }

    case 'apply_theme_preset':
    case 'update_theme_tokens': {
      const { revision: _rev, theme, ...rest } = raw;
      return { ...rest, theme: compactTheme(theme) };
    }

    case 'validate_flow': {
      const schemaValid = raw.valid === true;
      const errors = Array.isArray(raw.errors) ? raw.errors : [];
      const issues = graphIssues.map((issue) => ({
        code: issue.code,
        ...(issue.screenId ? { screenId: issue.screenId } : {}),
        message: issue.message,
      }));
      return {
        schemaValid,
        publishReady: schemaValid && issues.length === 0,
        ...(errors.length > 0 ? { errors } : {}),
        ...(issues.length > 0 ? { graphIssues: issues } : {}),
        screenCount: raw.screenCount ?? flow?.screens.length,
        totalLayers: raw.totalLayers,
      };
    }

    case 'generate_sdk_code': {
      const out: Record<string, unknown> = { placement: raw.placement, version: raw.version };
      if (raw.setup) out.setup = raw.setup;
      if (typeof raw.flowJson === 'string') {
        out.flowJson =
          raw.flowJson.length <= 6_000
            ? raw.flowJson
            : `${raw.flowJson.slice(0, 6_000)}… [cut at 6000 characters: use get_screen_details to inspect individual screens]`;
      }
      return out;
    }

    default:
      break;
  }

  const { revision: _rev, ...rest } = raw;
  return rest;
}

/**
 * Formats an MCP tool result for the model: strips redundant defaults and echoed subtrees,
 * adds FlowGraph publish-readiness issues to validate_flow, and caps oversized results.
 */
export function compactToolResult(result: McpToolExecutionResult): string {
  if (!result.ok) {
    const payload = JSON.stringify({ ok: false, error: result.error, revision: result.revision });
    return payload.length <= MAX_TOOL_RESULT_CHARS
      ? payload
      : `${payload.slice(0, MAX_TOOL_RESULT_CHARS)}… [cut at ${MAX_TOOL_RESULT_CHARS} characters]`;
  }

  const graphIssues = flowGraphIssues(result);
  const data = compactData(result.tool, result.data, result.flow, graphIssues);
  // validate_flow already surfaces structured graphIssues (including unreachable screens) inside data.
  const warnings = result.tool === 'validate_flow' ? undefined : result.warnings?.length ? result.warnings : undefined;
  const summary =
    result.tool === 'validate_flow' && graphIssues.length > 0
      ? `Flow has ${graphIssues.length} graph issue(s)`
      : result.summary;

  const text = JSON.stringify({
    ok: true,
    summary,
    revision: result.revision,
    ...(warnings ? { warnings } : {}),
    ...(data !== undefined ? { data } : {}),
  });
  if (text.length <= MAX_TOOL_RESULT_CHARS) return text;
  return `${text.slice(0, MAX_TOOL_RESULT_CHARS)}… [cut at ${MAX_TOOL_RESULT_CHARS} characters: call a narrower tool, such as get_screen_details, for the rest]`;
}
