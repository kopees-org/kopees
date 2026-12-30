import type { Block, BlockSlot, Icon3DName, IllustrationName, Shape, VectorIconName } from '@kopees/core';
import { ICON_3D_CATALOG, ILLUSTRATION_CATALOG } from './VisualAssets';
import { VECTOR_ICON_CATALOG } from './VectorIcons';
import { PLAIN_LAYOUT } from './shell/layerOrder';
import { newShape, SHAPE_TOOLS, shapeBlock, shapeLabel } from './shell/shapeTools';

export type ElementBlockKind =
  | 'heading'
  | 'subtext'
  | 'badge'
  | 'media'
  | 'icon'
  | 'button'
  | 'switch'
  | 'spacer'
  | 'quiz_single'
  | 'quiz_multi'
  | 'text_input'
  | 'feature_list'
  | 'social_proof'
  | 'comparison'
  | 'loader'
  | 'permission'
  // Legacy: existing blocks still render and edit; not offered in the Add Element menu.
  | 'paywall_handoff';

export type ElementPlacementPreset =
  | 'header'
  | 'body_flow'
  | 'body_top'
  | 'body_center'
  | 'body_bottom'
  | 'footer';

export interface PlacementPresetMeta {
  id: ElementPlacementPreset;
  label: string;
  shortLabel: string;
  slot: BlockSlot;
  hint: string;
}

export const PLACEMENT_PRESETS: PlacementPresetMeta[] = [
  {
    id: 'header',
    label: 'Header Bar',
    shortLabel: 'Header',
    slot: 'header',
    hint: 'Top bar alongside Back, Progress & Skip',
  },
  {
    id: 'body_flow',
    label: 'Page Content',
    shortLabel: 'Page Flow',
    slot: 'body',
    hint: 'Stacks naturally inside main page content',
  },
  {
    id: 'body_top',
    label: 'Page Top',
    shortLabel: 'Top',
    slot: 'body',
    hint: 'Pinned to the top edge of the page',
  },
  {
    id: 'body_center',
    label: 'Page Center',
    shortLabel: 'Center',
    slot: 'body',
    hint: 'Centered vertically on the page',
  },
  {
    id: 'body_bottom',
    label: 'Page Bottom',
    shortLabel: 'Bottom',
    slot: 'body',
    hint: 'Pinned above the footer region',
  },
  {
    id: 'footer',
    label: 'Footer Dock',
    shortLabel: 'Footer',
    slot: 'footer',
    hint: 'Bottom action area with or instead of CTA',
  },
];

export type ElementQuickPresetId =
  | 'theme_icon'
  | 'theme_switch'
  | 'skip_button'
  | 'next_icon'
  | 'back_icon'
  | 'next_button';

interface QuickPresetDef {
  id: ElementQuickPresetId;
  title: string;
  recommendedPlacement: ElementPlacementPreset;
}

export const ELEMENT_QUICK_PRESETS: QuickPresetDef[] = [
  {
    id: 'theme_icon',
    title: 'Theme Toggle Icon',
    recommendedPlacement: 'header',
  },
  {
    id: 'theme_switch',
    title: 'Dark / Light Switch',
    recommendedPlacement: 'header',
  },
  {
    id: 'skip_button',
    title: 'Skip Button',
    recommendedPlacement: 'header',
  },
  {
    id: 'next_icon',
    title: 'Next Icon Button',
    recommendedPlacement: 'footer',
  },
  {
    id: 'back_icon',
    title: 'Back Icon Button',
    recommendedPlacement: 'header',
  },
  {
    id: 'next_button',
    title: 'Next / Continue Button',
    recommendedPlacement: 'footer',
  },
];

/** Groups of the Insert panel. */
export type InsertCategory = 'Shapes' | 'Text' | 'Buttons' | 'Icons' | 'Media' | 'Questions' | 'Social' | 'Utility';

interface ElementDef {
  kind: ElementBlockKind;
  category: InsertCategory;
  title: string;
  description: string;
}

export const ELEMENT_CATALOG: ElementDef[] = [
  {
    kind: 'icon',
    category: 'Icons',
    title: 'Icon Button',
    description: 'Actionable vector icon for theme toggle, skip, next, back, close, or custom links.',
  },
  {
    kind: 'button',
    category: 'Buttons',
    title: 'Button',
    description: 'Primary, secondary, or ghost button for Next, Skip, Back, Theme Switch, or URLs.',
  },
  {
    kind: 'switch',
    category: 'Buttons',
    title: 'Switch',
    description: 'Interactive switch for Dark/Light Mode, boolean preferences, or OS permissions.',
  },
  {
    kind: 'media',
    category: 'Media',
    title: 'Visual Media (3D · Art · Lottie)',
    description: 'Add a glossy 3D icon, vector art, emoji, cached image URL, device asset, or Lottie.',
  },
  {
    kind: 'heading',
    category: 'Text',
    title: 'Heading',
    description: 'Independently movable & stylable title with custom size, weight, and alignment.',
  },
  {
    kind: 'subtext',
    category: 'Text',
    title: 'Paragraph',
    description: 'Supporting paragraph or caption with {{answers.key}} copy interpolation.',
  },
  {
    kind: 'badge',
    category: 'Text',
    title: 'Badge',
    description: 'Compact pill tag for social proof, status, or trial callouts.',
  },
  {
    kind: 'spacer',
    category: 'Utility',
    title: 'Space',
    description: 'Fine-tune vertical rhythm or insert a hairline separator between elements.',
  },
  {
    kind: 'quiz_single',
    category: 'Questions',
    title: 'Pick one',
    description: 'Selectable option cards saved to session answers for conditional routing.',
  },
  {
    kind: 'quiz_multi',
    category: 'Questions',
    title: 'Pick several',
    description: 'Checkbox cards allowing users to pick multiple goals or preferences.',
  },
  {
    kind: 'text_input',
    category: 'Questions',
    title: 'Text field',
    description: 'Capture a name or email, or a number such as height or weight on a ruler or slider.',
  },
  {
    kind: 'feature_list',
    category: 'Social',
    title: 'Feature list',
    description: 'Benefits with icons or stickers, as rows, a grid, or cards that slide past.',
  },
  {
    kind: 'social_proof',
    category: 'Social',
    title: 'Reviews',
    description: 'Star rating with quote cards, as a list or sliding past.',
  },
  {
    kind: 'comparison',
    category: 'Social',
    title: 'Before and after',
    description: 'Highlight key outcome improvements with your app.',
  },
  {
    kind: 'loader',
    category: 'Utility',
    title: 'Loading steps',
    description: 'Timed animated steps that build anticipation while the plan gets ready.',
  },
  {
    kind: 'permission',
    category: 'Utility',
    title: 'Permission',
    description: 'Allow / Not Now action pair for Push, iOS ATT, or Location.',
  },
];

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36).slice(-4)}_${Math.random().toString(36).slice(2, 4)}`;
}

export function applyPlacementToBlock(block: Block, placement: ElementPlacementPreset): Block {
  const layoutBase = { ...PLAIN_LAYOUT, ...(block.layout ?? {}) };

  if (placement === 'header') {
    if (block.type === 'icon') {
      return {
        ...block,
        slot: 'header',
        containerSize: Math.min(block.containerSize, 34),
        size: Math.min(block.size, 17),
        align: block.align ?? 'right',
        layout: { ...layoutBase, widthMode: 'hug', verticalAlign: 'flow', horizontalAlign: block.align ?? 'right' },
      };
    }
    if (block.type === 'switch') {
      return {
        ...block,
        slot: 'header',
        compact: true,
        align: block.align ?? 'right',
        layout: { ...layoutBase, widthMode: 'hug', verticalAlign: 'flow', horizontalAlign: block.align ?? 'right' },
      };
    }
    if (block.type === 'button') {
      return {
        ...block,
        slot: 'header',
        size: 'sm',
        variant: block.variant === 'primary' ? 'secondary' : block.variant,
        align: block.align ?? 'right',
        layout: { ...layoutBase, widthMode: 'hug', verticalAlign: 'flow', horizontalAlign: block.align ?? 'right' },
      };
    }
    if (block.type === 'heading') {
      return {
        ...block,
        slot: 'header',
        fontSize: Math.min(block.fontSize, 16),
        align: 'center',
        layout: { ...layoutBase, widthMode: 'hug', verticalAlign: 'flow', horizontalAlign: 'center' },
      };
    }
    if (block.type === 'badge') {
      return {
        ...block,
        slot: 'header',
        align: 'center',
        layout: { ...layoutBase, widthMode: 'hug', verticalAlign: 'flow', horizontalAlign: 'center' },
      };
    }
    return {
      ...block,
      slot: 'header',
      layout: { ...layoutBase, widthMode: 'hug', verticalAlign: 'flow', horizontalAlign: 'center' },
    };
  }

  if (placement === 'footer') {
    const hugInFooter = block.type === 'icon';
    return {
      ...block,
      slot: 'footer',
      layout: {
        ...layoutBase,
        verticalAlign: 'flow',
        widthMode: hugInFooter ? 'hug' : layoutBase.widthMode,
      },
    };
  }

  if (placement === 'body_top' || placement === 'body_center' || placement === 'body_bottom') {
    const verticalAlign =
      placement === 'body_top' ? 'top' : placement === 'body_bottom' ? 'bottom' : 'center';
    const isIntrinsicHug = block.type === 'icon' || block.type === 'badge';
    return {
      ...block,
      slot: 'body',
      layout: {
        ...layoutBase,
        verticalAlign,
        horizontalAlign: 'center',
        widthMode: isIntrinsicHug ? 'hug' : layoutBase.widthMode,
      },
    };
  }

  // body_flow
  return {
    ...block,
    slot: 'body',
    layout: block.layout
      ? { ...layoutBase, verticalAlign: 'flow' }
      : undefined,
  };
}

export function createBlockByKind(
  kind: ElementBlockKind,
  placement: ElementPlacementPreset = 'body_flow',
): Block {
  const id = makeId(kind);
  let block: Block;

  switch (kind) {
    case 'heading':
      block = {
        id,
        type: 'heading',
        text: 'New Headline',
        fontSize: 25,
        fontWeight: '700',
        align: 'left',
        lineHeight: 1.2,
      };
      break;
    case 'subtext':
      block = {
        id,
        type: 'subtext',
        text: 'Add supporting subtext that clarifies the benefit or guides the user.',
        fontSize: 15,
        fontWeight: '400',
        align: 'left',
        lineHeight: 1.48,
      };
      break;
    case 'badge':
      block = {
        id,
        type: 'badge',
        text: 'NEW FEATURE',
        align: 'center',
      };
      break;
    case 'media':
      block = {
        id,
        type: 'media',
        media: { kind: 'icon3d', name: 'sparkle', size: 76 },
        align: 'center',
      };
      break;
    case 'icon':
      block = {
        id,
        type: 'icon',
        icon: 'theme_auto',
        size: 18,
        containerSize: 36,
        variant: 'tinted',
        shape: 'circle',
        align: placement === 'header' ? 'right' : 'center',
        showLabel: false,
        action: 'toggle_theme',
        layout: {
          ...PLAIN_LAYOUT,
          widthMode: 'hug',
          horizontalAlign: placement === 'header' ? 'right' : 'center',
        },
      };
      break;
    case 'switch':
      block = {
        id,
        type: 'switch',
        label: 'Dark Mode',
        subtitle: placement === 'header' ? undefined : 'Switch between Light and Dark appearance',
        compact: placement === 'header',
        action: 'toggle_theme',
        defaultChecked: false,
        align: placement === 'header' ? 'right' : 'center',
      };
      break;
    case 'button':
      block = {
        id,
        type: 'button',
        label: placement === 'header' ? 'Skip' : 'Continue',
        variant: placement === 'header' ? 'ghost' : 'secondary',
        size: placement === 'header' ? 'sm' : 'md',
        align: placement === 'header' ? 'right' : 'center',
        action: placement === 'header' ? 'skip' : 'next',
      };
      break;
    case 'spacer':
      block = {
        id,
        type: 'spacer',
        heightPx: 20,
        showDivider: false,
      };
      break;
    case 'quiz_single':
      block = {
        id,
        type: 'quiz_single',
        answerKey: `answer_${id.slice(-4)}`,
        required: true,
        autoAdvance: false,
        options: [
          { id: 'opt_1', label: 'Option A', subtitle: 'Short helper text', emoji: '🌿' },
          { id: 'opt_2', label: 'Option B', subtitle: 'Short helper text', emoji: '🚀' },
        ],
      };
      break;
    case 'quiz_multi':
      block = {
        id,
        type: 'quiz_multi',
        answerKey: `tags_${id.slice(-4)}`,
        minSelect: 1,
        options: [
          { id: 'opt_1', label: 'First preference', emoji: '✨' },
          { id: 'opt_2', label: 'Second preference', emoji: '🎯' },
        ],
      };
      break;
    case 'text_input':
      block = {
        id,
        type: 'text_input',
        answerKey: `input_${id.slice(-4)}`,
        placeholder: 'Type your answer…',
        required: false,
      };
      break;
    case 'feature_list':
      block = {
        id,
        type: 'feature_list',
        items: [
          { id: 'i1', icon: '✦', title: 'Fast daily setup', description: 'Tailored in under 30 seconds.' },
          { id: 'i2', icon: '◎', title: 'Smart progress tracking', description: 'Stay motivated with clear streaks.' },
        ],
      };
      break;
    case 'social_proof':
      block = {
        id,
        type: 'social_proof',
        rating: 4.9,
        ratingCountLabel: '8,400+ ratings',
        testimonials: [
          { author: 'Samira K.', role: 'Member', quote: 'Helped me stay consistent from day one.' },
        ],
      };
      break;
    case 'comparison':
      block = {
        id,
        type: 'comparison',
        beforeLabel: 'Before',
        afterLabel: 'With App',
        rows: [
          { id: 'r1', metric: 'Daily focus time', before: '45m', after: '2h 30m' },
          { id: 'r2', metric: 'Consistency', before: '2 days/wk', after: '6 days/wk' },
        ],
      };
      break;
    case 'loader':
      block = {
        id,
        type: 'loader',
        steps: ['Analyzing responses', 'Personalizing recommendations', 'Finishing setup'],
        durationMs: 2600,
        autoAdvance: true,
      };
      break;
    case 'permission':
      block = {
        id,
        type: 'permission',
        permissionType: 'push',
        allowLabel: 'Enable Reminders',
        skipLabel: 'Not now',
      };
      break;
    case 'paywall_handoff':
      block = {
        id,
        type: 'paywall_handoff',
        offeringKey: 'default_annual',
        timeline: [
          { id: 't1', day: 'Today', title: 'Full access unlocked', subtitle: 'Start immediately at $0.' },
          { id: 't2', day: 'Day 5', title: 'Trial reminder', subtitle: 'Get notified before renewal.' },
        ],
      };
      break;
  }

  return applyPlacementToBlock(block, placement);
}

export function createPresetBlock(
  preset: ElementQuickPresetId,
  placement: ElementPlacementPreset,
): Block {
  switch (preset) {
    case 'theme_icon':
      return applyPlacementToBlock(
        {
          id: makeId('icon'),
          type: 'icon',
          icon: 'theme_auto',
          size: 17,
          containerSize: 34,
          variant: 'tinted',
          shape: 'circle',
          align: placement === 'header' ? 'right' : 'center',
          label: 'Theme',
          showLabel: false,
          action: 'toggle_theme',
        },
        placement,
      );
    case 'theme_switch':
      return applyPlacementToBlock(
        {
          id: makeId('switch'),
          type: 'switch',
          label: 'Dark Mode',
          subtitle: placement === 'header' ? undefined : 'Toggle between Light & Dark appearance',
          compact: placement === 'header',
          action: 'toggle_theme',
          defaultChecked: false,
          align: placement === 'header' ? 'right' : 'center',
        },
        placement,
      );
    case 'skip_button':
      return applyPlacementToBlock(
        {
          id: makeId('button'),
          type: 'button',
          label: 'Skip',
          variant: 'ghost',
          size: placement === 'header' ? 'sm' : 'md',
          icon: 'skip_forward',
          align: placement === 'header' ? 'right' : 'center',
          action: 'skip',
        },
        placement,
      );
    case 'next_icon':
      return applyPlacementToBlock(
        {
          id: makeId('icon'),
          type: 'icon',
          icon: 'arrow_right',
          size: 18,
          containerSize: placement === 'header' ? 34 : 44,
          variant: 'filled',
          shape: 'circle',
          align: 'right',
          label: 'Next',
          showLabel: false,
          action: 'next',
        },
        placement,
      );
    case 'back_icon':
      return applyPlacementToBlock(
        {
          id: makeId('icon'),
          type: 'icon',
          icon: 'arrow_left',
          size: 18,
          containerSize: 34,
          variant: 'tinted',
          shape: 'circle',
          align: 'left',
          label: 'Back',
          showLabel: false,
          action: 'back',
        },
        placement,
      );
    case 'next_button':
      return applyPlacementToBlock(
        {
          id: makeId('button'),
          type: 'button',
          label: 'Next',
          variant: 'primary',
          size: placement === 'header' ? 'sm' : 'md',
          icon: 'arrow_right',
          align: 'center',
          action: 'next',
        },
        placement,
      );
  }
}

export function getPlacementLabel(placement: ElementPlacementPreset): string {
  return PLACEMENT_PRESETS.find((p) => p.id === placement)?.label ?? 'Page Content';
}

export function getBlockDisplayName(block: Block): string {
  switch (block.type) {
    case 'heading':
      return `Heading · ${block.text.slice(0, 22)}`;
    case 'subtext':
      return `Subtext · ${block.text.slice(0, 22)}`;
    case 'badge':
      return `Badge · ${block.text.slice(0, 18)}`;
    case 'media':
      return `Media · ${block.media.kind}`;
    case 'icon': {
      const actionTag =
        block.action === 'toggle_theme'
          ? 'Theme'
          : block.action === 'set_light_mode'
            ? 'Light'
            : block.action === 'set_dark_mode'
              ? 'Dark'
              : block.action !== 'none'
                ? block.action
                : (/\/([a-z0-9_-]+)\/shape\.png$/.exec(block.iconUrl ?? '')?.[1]?.replace(/[-_]+/g, ' ') ?? block.icon);
      return `Icon · ${block.label || actionTag}`;
    }
    case 'switch':
      return `Switch · ${block.label.slice(0, 20)}`;
    case 'button':
      return `Button · ${block.label}`;
    case 'spacer':
      return block.shape ? shapeLabel(block.shape.kind) : block.showDivider ? 'Divider Line' : `Spacer (${block.heightPx}px)`;
    case 'quiz_single':
      return `Single Quiz (${block.options.length})`;
    case 'quiz_multi':
      return `Multi Quiz (${block.options.length})`;
    case 'text_input':
      return `Text Input · ${block.answerKey}`;
    case 'social_proof':
      return `Social Proof (${block.testimonials.length})`;
    case 'feature_list':
      return `Feature List (${block.items.length})`;
    case 'comparison':
      return `Comparison (${block.rows.length})`;
    case 'loader':
      return `Loader (${block.steps.length} steps)`;
    case 'permission':
      return `Permission · ${block.permissionType}`;
    case 'paywall_handoff':
      return `Trial timeline · legacy (${block.timeline.length})`;
    case 'hero':
      return `Hero · ${block.title.slice(0, 18)}`;
    case 'media_showcase':
      return `Showcase · ${block.media.kind}`;
    case 'custom':
      return `Custom · ${block.componentName}`;
  }
}

export interface InsertItem {
  id: string;
  label: string;
  category: InsertCategory;
  /** More words that find it. */
  keywords: string;
  /** Set on shapes: they're placed freely and drawn with a tool, too. */
  shape?: Shape;
  /** Goes where it's most useful, whatever place is chosen. */
  placement?: ElementPlacementPreset;
  create: (placement: ElementPlacementPreset) => Block;
}

export const INSERT_CATEGORIES: InsertCategory[] = ['Shapes', 'Text', 'Buttons', 'Icons', 'Media', 'Questions', 'Social', 'Utility'];

const mediaBlock = (media: Extract<Block, { type: 'media' }>['media'], placement: ElementPlacementPreset): Block =>
  applyPlacementToBlock({ id: makeId('media'), type: 'media', media, align: 'center' } as Block, placement);

const SHAPE_WORDS: Record<string, string> = { ellipse: 'oval round dot', rectangle: 'square box card', line: 'divider rule stroke', arrow: 'pointer', star: 'rating', diamond: 'rhombus' };

/** Everything the Insert panel offers. */
export const INSERT_ITEMS: InsertItem[] = [
  ...SHAPE_TOOLS.map(({ kind, label }): InsertItem => {
    const shape = newShape(kind);
    return { id: `shape-${kind}`, label, category: 'Shapes', keywords: `shape ${kind} ${SHAPE_WORDS[kind] ?? ''}`, shape, create: () => shapeBlock(shape) };
  }),
  ...ELEMENT_CATALOG.filter((e) => e.kind !== 'icon' && e.kind !== 'media').map(
    (e): InsertItem => ({ id: e.kind, label: e.title, category: e.category, keywords: `${e.kind} ${e.description}`, create: (p) => createBlockByKind(e.kind, p) }),
  ),
  {
    id: 'divider',
    label: 'Divider',
    category: 'Utility',
    keywords: 'line rule separator hairline',
    create: (p) => applyPlacementToBlock({ id: makeId('spacer'), type: 'spacer', heightPx: 20, showDivider: true }, p),
  },
  ...ELEMENT_QUICK_PRESETS.map(
    (q): InsertItem => ({ id: q.id, label: q.title, category: 'Buttons', keywords: 'button action control', placement: q.recommendedPlacement, create: (p) => createPresetBlock(q.id, p) }),
  ),
  ...VECTOR_ICON_CATALOG.map(({ name, label }: { name: VectorIconName; label: string }): InsertItem => ({
    id: `icon-${name}`,
    label: label.replace(/ \(.*/, ''),
    category: 'Icons',
    keywords: `icon ${name.replace(/_/g, ' ')}`,
    create: (p) =>
      applyPlacementToBlock(
        { id: makeId('icon'), type: 'icon', icon: name, size: 28, containerSize: 48, variant: 'tinted', shape: 'circle', align: 'center', showLabel: false, action: name === 'theme_auto' ? 'toggle_theme' : 'none', layout: { ...PLAIN_LAYOUT, widthMode: 'hug' } },
        p,
      ),
  })),
  ...ICON_3D_CATALOG.map(({ name, label }: { name: Icon3DName; label: string }): InsertItem => ({
    id: `icon3d-${name}`,
    label,
    category: 'Media',
    keywords: `3d icon picture ${name}`,
    create: (p) => mediaBlock({ kind: 'icon3d', name, size: 96 }, p),
  })),
  ...ILLUSTRATION_CATALOG.map(({ name, label }: { name: IllustrationName; label: string }): InsertItem => ({
    id: `art-${name}`,
    label,
    category: 'Media',
    keywords: `illustration drawing picture art ${name.replace(/_/g, ' ')}`,
    create: (p) => mediaBlock({ kind: 'illustration', name, height: 180 }, p),
  })),
];

/** Items with every word of the query in their name, category or keywords. */
export function findInsertItems(query: string): InsertItem[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return INSERT_ITEMS.filter((i) => {
    const text = `${i.label} ${i.category} ${i.keywords}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
