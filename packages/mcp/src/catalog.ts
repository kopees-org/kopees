import {
  CURRENT_SCHEMA_VERSION,
  DEMO_FLOW,
  ElementLayoutSchema,
  ShapeSchema,
  type Block,
  type CtaStyle,
  type ElementLayout,
  type Flow,
  type Screen,
  type Theme,
  type VisualMedia,
} from '@kopees/core';
import { FLOW_TEMPLATES, type FlowTemplate } from './templates.js';

export const DEFAULT_ELEMENT_LAYOUT: ElementLayout = {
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

export const DEFAULT_CTA_STYLE: CtaStyle = {
  horizontalAlign: 'center',
  offsetX: 0,
  offsetY: 0,
  widthMode: 'fill',
  heightPx: 52,
  opacity: 100,
  effect: 'drop_shadow',
};

export type ThemePresetId =
  | 'midnight'
  | 'spotlight'
  | 'forest_slate'
  | 'soft_daylight'
  | 'graphite_studio'
  | 'emerald_aurora';

export interface ThemePresetDefinition {
  id: ThemePresetId;
  name: string;
  description: string;
  theme: Theme;
}

/** Names these themes had before. Tools still accept them. */
export const LEGACY_THEME_PRESET_IDS: Record<string, ThemePresetId> = {
  framer_dark: 'midnight',
  framer_spotlight: 'spotlight',
};

export const MCP_THEME_PRESETS: ThemePresetDefinition[] = [
  {
    id: 'midnight',
    name: 'Midnight',
    description: 'Pure #090909 dark canvas, white pill CTA, electric #0099FF accent.',
    theme: {
      background: '#090909',
      backgroundFill: { kind: 'solid', color: '#090909' },
      surface: '#141414',
      surfaceActive: '#1C1C1C',
      border: '#262626',
      primary: '#FFFFFF',
      primaryText: '#000000',
      textPrimary: '#FFFFFF',
      textSecondary: '#999999',
      accent: '#0099FF',
      radius: 20,
      cardEffect: 'none',
    },
  },
  {
    id: 'spotlight',
    name: 'Spotlight',
    description: 'Violet-to-magenta radial spotlight on obsidian dark with glass cards.',
    theme: {
      background: '#090909',
      backgroundFill: {
        kind: 'radial',
        stops: [
          { id: 's1', color: '#6A4CF5', position: 0, opacity: 78 },
          { id: 's2', color: '#D44DF0', position: 38, opacity: 32 },
          { id: 's3', color: '#090909', position: 82, opacity: 100 },
        ],
      },
      surface: '#141414',
      surfaceActive: '#1C1C1C',
      border: '#262626',
      primary: '#FFFFFF',
      primaryText: '#000000',
      textPrimary: '#FFFFFF',
      textSecondary: '#999999',
      accent: '#0099FF',
      radius: 20,
      cardEffect: 'glass',
    },
  },
  {
    id: 'forest_slate',
    name: 'Forest Slate',
    description: 'Calm charcoal-forest gradient with evergreen primary CTA.',
    theme: {
      background: '#1E2220',
      backgroundFill: {
        kind: 'linear',
        angle: 165,
        stops: [
          { id: 's1', color: '#1F2924', position: 0, opacity: 100 },
          { id: 's2', color: '#1B1D1C', position: 60, opacity: 100 },
          { id: 's3', color: '#171918', position: 100, opacity: 100 },
        ],
      },
      surface: '#2A2E2C',
      surfaceActive: '#23382C',
      border: '#3C423F',
      primary: '#2E7D4F',
      primaryText: '#FFFFFF',
      textPrimary: '#F5F7F6',
      textSecondary: '#A8B1AC',
      accent: '#54C07F',
      radius: 14,
      cardEffect: 'none',
    },
  },
  {
    id: 'soft_daylight',
    name: 'Soft Daylight',
    description: 'Clean airy light canvas with soft shadows and crisp dark typography.',
    theme: {
      background: '#F6F7F6',
      backgroundFill: {
        kind: 'linear',
        angle: 180,
        stops: [
          { id: 's1', color: '#FFFFFF', position: 0, opacity: 100 },
          { id: 's2', color: '#EEF2EF', position: 100, opacity: 100 },
        ],
      },
      surface: '#FFFFFF',
      surfaceActive: '#E6F2EB',
      border: '#DCE2DE',
      primary: '#236640',
      primaryText: '#FFFFFF',
      textPrimary: '#1A1F1C',
      textSecondary: '#5A635E',
      accent: '#2E7D4F',
      radius: 14,
      cardEffect: 'drop_shadow',
    },
  },
  {
    id: 'graphite_studio',
    name: 'Graphite Studio',
    description: 'Neutral matte graphite surfaces with balanced contrast.',
    theme: {
      background: '#222224',
      backgroundFill: { kind: 'solid', color: '#222224' },
      surface: '#2E2E31',
      surfaceActive: '#25382E',
      border: '#414146',
      primary: '#2E7D4F',
      primaryText: '#FFFFFF',
      textPrimary: '#FAFAFA',
      textSecondary: '#B3B3B8',
      accent: '#4CAF73',
      radius: 12,
      cardEffect: 'none',
    },
  },
  {
    id: 'emerald_aurora',
    name: 'Emerald Aurora',
    description: 'Deep botanical radial glow with frosted glass surface cards.',
    theme: {
      background: '#12211A',
      backgroundFill: {
        kind: 'radial',
        stops: [
          { id: 's1', color: '#23573B', position: 0, opacity: 100 },
          { id: 's2', color: '#14241C', position: 60, opacity: 100 },
          { id: 's3', color: '#111614', position: 100, opacity: 100 },
        ],
      },
      surface: '#1C2E25',
      surfaceActive: '#244535',
      border: '#2E473B',
      primary: '#34A863',
      primaryText: '#071F11',
      textPrimary: '#F3FAF6',
      textSecondary: '#9DB8AA',
      accent: '#6EE7A0',
      radius: 18,
      cardEffect: 'glass',
    },
  },
];

export type ScreenTemplateKind =
  | 'blank'
  | 'hero'
  | 'media_showcase'
  | 'feature_list'
  | 'quiz_single'
  | 'quiz_multi'
  | 'text_input'
  | 'social_proof'
  | 'comparison'
  | 'loader'
  | 'permission'
  // Legacy: still accepted so older agents and flows keep working, but not listed. Kopees is onboarding-only.
  | 'paywall_handoff';

export type ElementBlockKind =
  | 'heading'
  | 'subtext'
  | 'badge'
  | 'media'
  | 'icon'
  | 'switch'
  | 'button'
  | 'spacer'
  | 'shape'
  | 'quiz_single'
  | 'quiz_multi'
  | 'text_input'
  | 'feature_list'
  | 'social_proof'
  | 'comparison'
  | 'loader'
  | 'permission'
  | 'paywall_handoff';

export const SCREEN_TEMPLATE_LIST: Array<{
  kind: ScreenTemplateKind;
  title: string;
  category: string;
  description: string;
}> = [
  { kind: 'hero', title: 'Hero Welcome', category: 'Welcome & Visuals', description: 'Badge, 3D Icon, Heading, and Subtext layers.' },
  { kind: 'media_showcase', title: '3D / Lottie Showcase', category: 'Welcome & Visuals', description: 'Illustration or Lottie paired with badge, title, and subtext.' },
  { kind: 'blank', title: 'Blank Custom Canvas', category: 'Welcome & Visuals', description: 'Clean heading and subtext ready for custom composition.' },
  { kind: 'quiz_single', title: 'Single-Choice Quiz', category: 'Interactive & Quiz', description: 'Heading, subtext, and single-tap branching option cards.' },
  { kind: 'quiz_multi', title: 'Multi-Select Quiz', category: 'Interactive & Quiz', description: 'Heading, subtext, and multi-select checklist cards.' },
  { kind: 'text_input', title: 'Name / Text Input', category: 'Interactive & Quiz', description: 'Capture personalized text input for {{answers.*}} tokens.' },
  { kind: 'feature_list', title: 'Feature Checklist', category: 'Trust & Conversion', description: 'Editable heading, subtext, and benefit cards.' },
  { kind: 'social_proof', title: 'Social Proof & Reviews', category: 'Trust & Conversion', description: 'Star rating summary and testimonial cards.' },
  { kind: 'comparison', title: 'Before vs. After', category: 'Trust & Conversion', description: 'Side-by-side transformation metrics card.' },
  { kind: 'loader', title: 'Personalizing Loader', category: 'System & Handoff', description: 'Illustration, heading, and animated progress steps.' },
  { kind: 'permission', title: 'System Permission', category: 'System & Handoff', description: '3D Bell and native Push / ATT / Location prompt.' },
];

export const ELEMENT_CATALOG_LIST: Array<{
  kind: ElementBlockKind;
  title: string;
  category: string;
  description: string;
}> = [
  { kind: 'heading', title: 'Heading / Title', category: 'Typography & Layout', description: 'Movable title with fontSize, fontWeight, align, textColor, lineHeight and textStyle {family, weight 100-900, italic, decoration: underline or line_through, letterSpacing in percent, case: upper, lower or title}. displaySize (16-96) makes poster-sized words; highlight marks some of the words with highlightColor.' },
  { kind: 'subtext', title: 'Subtext / Body Copy', category: 'Typography & Layout', description: 'Supporting paragraph with {{answers.key}} interpolation. For a quiz answer, {{answers.key.label}} shows the words of the option instead of its id. Takes a textStyle like a heading.' },
  { kind: 'badge', title: 'Eyebrow Badge', category: 'Typography & Layout', description: 'Compact pill tag with custom textColor, bgColor and textStyle.' },
  { kind: 'spacer', title: 'Spacer / Divider', category: 'Typography & Layout', description: 'Vertical spacing gap or optional hairline divider.' },
  { kind: 'shape', title: 'Shape', category: 'Typography & Layout', description: 'Rectangle, ellipse, triangle, diamond, hexagon, star, line or arrow: props.shape {kind, width, height, rotate, radius, color, gradient, filled, strokeColor, strokeWidth}. Pinned to the top and moved with layout.offsetX / offsetY; layout.layer puts it in front of or behind other elements (below 0 is behind). It is saved as a spacer block with a shape.' },
  { kind: 'media', title: 'Visual Media', category: 'Visual Media & Actions', description: '3D icon, vector illustration, emoji, cached URL, device asset, or Lottie. sticker (with stickerSize) shows a drawn sticker instead; frame "phone" puts it on a drawn phone.' },
  { kind: 'icon', title: 'Icon / Icon Button', category: 'Visual Media & Actions', description: 'Crisp vector icon button for Header, Page, or Footer with theme toggle, skip, next, back, permission, or URL action.' },
  { kind: 'switch', title: 'Toggle Switch', category: 'Visual Media & Actions', description: 'Native iOS/Android toggle switch for Dark/Light Mode switching, preference capture, or permission opt-in.' },
  { kind: 'button', title: 'Button', category: 'Visual Media & Actions', description: 'Primary, secondary, or ghost button with next, back, skip, complete, toggle_theme, permission, or URL action. Takes a textStyle like a heading.' },
  { kind: 'quiz_single', title: 'Single-Choice Options', category: 'Interactive & Conversion', description: 'Radio option cards saved to answers for conditional branching. display: list, tiles (big stickers) or chips.' },
  { kind: 'quiz_multi', title: 'Multi-Select Options', category: 'Interactive & Conversion', description: 'Checkbox option cards with minSelect and maxSelect. display: list, tiles or chips.' },
  { kind: 'text_input', title: 'Text Input Field', category: 'Interactive & Conversion', description: 'Text capture stored under answerKey. picker asks for a number instead, such as height or weight: {style: ruler|tall_ruler|slider, min, max, step, initial, unit, altUnit: none|ft_in|lb, stickers, minLabel, maxLabel}.' },
  { kind: 'feature_list', title: 'Feature Checklist', category: 'Interactive & Conversion', description: 'Benefits with icon, sticker or photo, title, description, color. display: list, grid, carousel, marquee (drifts sideways) or columns (drifts up).' },
  { kind: 'social_proof', title: 'Ratings & Testimonials', category: 'Interactive & Conversion', description: 'App rating summary and member quotes. display: list, carousel, marquee or columns. Never invent quotes or ratings: set sample true for placeholders, which blocks publishing until real ones replace them.' },
  { kind: 'comparison', title: 'Before / After Card', category: 'Interactive & Conversion', description: 'Side-by-side comparison table rows.' },
  { kind: 'loader', title: 'Progress Checklist Loader', category: 'Interactive & Conversion', description: 'Timed animated step checklist with autoAdvance. display: steps, or percent to count up to 100.' },
  { kind: 'permission', title: 'Native OS Permission', category: 'Interactive & Conversion', description: 'Allow / Skip prompt for push, att, or location.' },
];

function shortId(): string {
  return `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5)}`;
}

export function createMcpBlockByKind(kind: ElementBlockKind, customId?: string): Block {
  const id = customId ?? `${kind}_${shortId()}`;
  switch (kind) {
    case 'heading':
      return {
        id,
        type: 'heading',
        text: 'New Headline',
        fontSize: 25,
        fontWeight: '700',
        align: 'left',
        lineHeight: 1.2,
      };
    case 'subtext':
      return {
        id,
        type: 'subtext',
        text: 'Add supporting subtext that clarifies the benefit or guides the user.',
        fontSize: 15,
        fontWeight: '400',
        align: 'left',
        lineHeight: 1.48,
      };
    case 'badge':
      return {
        id,
        type: 'badge',
        text: 'NEW FEATURE',
        align: 'center',
      };
    case 'media':
      return {
        id,
        type: 'media',
        media: { kind: 'icon3d', name: 'sparkle', size: 76 },
        align: 'center',
      };
    case 'icon':
      return {
        id,
        type: 'icon',
        icon: 'theme_auto',
        size: 18,
        containerSize: 36,
        variant: 'tinted',
        shape: 'circle',
        align: 'right',
        showLabel: false,
        action: 'toggle_theme',
      };
    case 'switch':
      return {
        id,
        type: 'switch',
        label: 'Dark Mode',
        subtitle: 'Switch between Light & Dark appearance',
        compact: false,
        action: 'toggle_theme',
        defaultChecked: false,
        align: 'center',
      };
    case 'button':
      return {
        id,
        type: 'button',
        label: 'Secondary Action',
        variant: 'secondary',
        action: 'next',
      };
    case 'spacer':
      return {
        id,
        type: 'spacer',
        heightPx: 20,
        showDivider: false,
      };
    case 'shape':
      return {
        id,
        type: 'spacer',
        heightPx: 4,
        showDivider: false,
        shape: ShapeSchema.parse({ kind: 'rectangle' }),
        layout: ElementLayoutSchema.parse({ verticalAlign: 'top' }),
      };
    case 'quiz_single':
      return {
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
    case 'quiz_multi':
      return {
        id,
        type: 'quiz_multi',
        answerKey: `tags_${id.slice(-4)}`,
        minSelect: 1,
        options: [
          { id: 'opt_1', label: 'First preference', emoji: '✨' },
          { id: 'opt_2', label: 'Second preference', emoji: '🎯' },
        ],
      };
    case 'text_input':
      return {
        id,
        type: 'text_input',
        answerKey: `input_${id.slice(-4)}`,
        placeholder: 'Type your answer…',
        required: false,
      };
    case 'feature_list':
      return {
        id,
        type: 'feature_list',
        items: [
          { id: 'i1', icon: '✦', title: 'Fast daily setup', description: 'Tailored in under 30 seconds.' },
          { id: 'i2', icon: '◎', title: 'Smart progress tracking', description: 'Stay motivated with clear streaks.' },
        ],
      };
    case 'social_proof':
      return {
        id,
        type: 'social_proof',
        rating: 4.9,
        ratingCountLabel: '8,400+ ratings',
        testimonials: [
          { author: 'Samira K.', role: 'Member', quote: 'Helped me stay consistent from day one.' },
        ],
      };
    case 'comparison':
      return {
        id,
        type: 'comparison',
        beforeLabel: 'Before',
        afterLabel: 'With App',
        rows: [
          { id: 'r1', metric: 'Daily focus time', before: '45m', after: '2h 30m' },
          { id: 'r2', metric: 'Consistency', before: '2 days/wk', after: '6 days/wk' },
        ],
      };
    case 'loader':
      return {
        id,
        type: 'loader',
        steps: ['Analyzing responses', 'Personalizing recommendations', 'Finishing setup'],
        durationMs: 2600,
        autoAdvance: true,
      };
    case 'permission':
      return {
        id,
        type: 'permission',
        permissionType: 'push',
        allowLabel: 'Enable Reminders',
        skipLabel: 'Not now',
      };
    case 'paywall_handoff':
      return {
        id,
        type: 'paywall_handoff',
        offeringKey: 'default_annual',
        timeline: [
          { id: 't1', day: 'Today', title: 'Full access unlocked', subtitle: 'Start immediately at $0.' },
          { id: 't2', day: 'Day 5', title: 'Trial reminder', subtitle: 'Get notified before renewal.' },
        ],
      };
  }
}

export function createMcpScreenFromTemplate(
  kind: ScreenTemplateKind,
  overrides?: { id?: string; name?: string },
): Screen {
  const s = shortId();
  const id = overrides?.id ?? `${kind}_${s}`;

  const blocksMap: Record<ScreenTemplateKind, Block[]> = {
    blank: [
      { id: `h_${s}`, type: 'heading', text: 'Your Custom Screen', fontSize: 26, fontWeight: '700', align: 'left', lineHeight: 1.2 },
      { id: `sub_${s}`, type: 'subtext', text: 'Compose any layers cleanly with Kopees.', fontSize: 15, fontWeight: '400', align: 'left', lineHeight: 1.48 },
    ],
    hero: [
      { id: `bg_${s}`, type: 'badge', text: 'WELCOME', align: 'center' },
      { id: `md_${s}`, type: 'media', media: { kind: 'icon3d', name: 'sparkle', size: 80 }, align: 'center' },
      { id: `h_${s}`, type: 'heading', text: 'Design habits that actually stick', fontSize: 26, fontWeight: '700', align: 'center', lineHeight: 1.2 },
      { id: `sub_${s}`, type: 'subtext', text: 'Take 30 seconds to personalize your daily experience.', fontSize: 15, fontWeight: '400', align: 'center', lineHeight: 1.48 },
    ],
    media_showcase: [
      { id: `md_${s}`, type: 'media', media: { kind: 'illustration', name: 'growth_wave', height: 150 }, align: 'center' },
      { id: `bg_${s}`, type: 'badge', text: 'SMART ENGINE', align: 'center' },
      { id: `h_${s}`, type: 'heading', text: 'See measurable progress in 7 days', fontSize: 25, fontWeight: '700', align: 'center', lineHeight: 1.2 },
      { id: `sub_${s}`, type: 'subtext', text: 'Visual storytelling powered by 3D icons, illustrations, or Lottie.', fontSize: 15, fontWeight: '400', align: 'center', lineHeight: 1.48 },
    ],
    feature_list: [
      { id: `h_${s}`, type: 'heading', text: 'Everything built for calm momentum', fontSize: 25, fontWeight: '700', align: 'left', lineHeight: 1.2 },
      { id: `sub_${s}`, type: 'subtext', text: 'Designed around what actually helps you finish.', fontSize: 15, fontWeight: '400', align: 'left', lineHeight: 1.45 },
      {
        id: `fl_${s}`,
        type: 'feature_list',
        items: [
          { id: 'f1', icon: '✦', title: 'Zero-friction daily rituals', description: 'Start any session in under 3 seconds.' },
          { id: 'f2', icon: '◎', title: 'Adaptive smart pacing', description: 'Automatically adjusts to your energy levels.' },
          { id: 'f3', icon: '↗', title: 'Clear weekly insights', description: 'See hours reclaimed without noisy charts.' },
        ],
      },
    ],
    quiz_single: [
      { id: `h_${s}`, type: 'heading', text: 'What brings you here today?', fontSize: 25, fontWeight: '700', align: 'left', lineHeight: 1.2 },
      { id: `sub_${s}`, type: 'subtext', text: 'Pick the closest match so we can personalize your plan.', fontSize: 15, fontWeight: '400', align: 'left', lineHeight: 1.45 },
      {
        id: `qs_${s}`,
        type: 'quiz_single',
        answerKey: `choice_${s}`,
        required: true,
        autoAdvance: false,
        options: [
          { id: 'opt_1', label: 'Build better daily habits', subtitle: 'Stay consistent without burnout', emoji: '🌿' },
          { id: 'opt_2', label: 'Get more done in less time', subtitle: 'Protect deep work hours', emoji: '🚀' },
          { id: 'opt_3', label: 'Feel calmer & less scattered', subtitle: 'Reduce digital noise', emoji: '🎯' },
        ],
      },
    ],
    quiz_multi: [
      { id: `h_${s}`, type: 'heading', text: 'Which areas matter most to you?', fontSize: 25, fontWeight: '700', align: 'left', lineHeight: 1.2 },
      { id: `sub_${s}`, type: 'subtext', text: 'Select all that apply.', fontSize: 15, fontWeight: '400', align: 'left', lineHeight: 1.45 },
      {
        id: `qm_${s}`,
        type: 'quiz_multi',
        answerKey: `topics_${s}`,
        minSelect: 1,
        options: [
          { id: 'morning', label: 'Morning focus ritual', emoji: '☀️' },
          { id: 'deep_work', label: 'Deep work sprints', emoji: '🎯' },
          { id: 'sleep', label: 'Evening wind-down', emoji: '🌙' },
          { id: 'tracking', label: 'Weekly progress streaks', emoji: '🔥' },
        ],
      },
    ],
    text_input: [
      { id: `h_${s}`, type: 'heading', text: 'What should we call you?', fontSize: 25, fontWeight: '700', align: 'left', lineHeight: 1.2 },
      { id: `sub_${s}`, type: 'subtext', text: 'We use this to personalize your greetings and reminders.', fontSize: 15, fontWeight: '400', align: 'left', lineHeight: 1.45 },
      { id: `ti_${s}`, type: 'text_input', answerKey: 'name', placeholder: 'First name…', required: false },
    ],
    social_proof: [
      { id: `h_${s}`, type: 'heading', text: 'Trusted by people who value their time', fontSize: 24, fontWeight: '700', align: 'left', lineHeight: 1.2 },
      {
        id: `sp_${s}`,
        type: 'social_proof',
        rating: 4.9,
        ratingCountLabel: '10,800+ ratings',
        testimonials: [
          { author: 'Elena V.', role: 'Founder', quote: 'Replaced three cluttered apps on my home screen.' },
          { author: 'Marcus T.', role: 'Engineer', quote: 'The onboarding nailed my schedule on day one.' },
        ],
      },
    ],
    comparison: [
      { id: `h_${s}`, type: 'heading', text: 'Your week, transformed', fontSize: 25, fontWeight: '700', align: 'left', lineHeight: 1.2 },
      {
        id: `cmp_${s}`,
        type: 'comparison',
        beforeLabel: 'Before',
        afterLabel: 'With App',
        rows: [
          { id: 'c1', metric: 'Deep focus per day', before: '45 min', after: '2h 40m' },
          { id: 'c2', metric: 'Phone pickups', before: '88 / day', after: '26 / day' },
          { id: 'c3', metric: 'End-of-day clarity', before: 'Drained', after: 'Calm & done' },
        ],
      },
    ],
    loader: [
      { id: `md_${s}`, type: 'media', media: { kind: 'illustration', name: 'focus_orbit', height: 128 }, align: 'center' },
      { id: `h_${s}`, type: 'heading', text: 'Building your custom plan…', fontSize: 23, fontWeight: '700', align: 'center', lineHeight: 1.22 },
      {
        id: `ld_${s}`,
        type: 'loader',
        steps: ['Analyzing your answers', 'Selecting optimal session cadence', 'Finalizing your starter plan'],
        durationMs: 2800,
        autoAdvance: true,
      },
    ],
    permission: [
      { id: `md_${s}`, type: 'media', media: { kind: 'icon3d', name: 'bell', size: 76 }, align: 'center' },
      { id: `h_${s}`, type: 'heading', text: 'Never miss your focus window', fontSize: 25, fontWeight: '700', align: 'center', lineHeight: 1.2 },
      { id: `sub_${s}`, type: 'subtext', text: 'Turn on gentle reminders. Zero marketing spam, ever.', fontSize: 15, fontWeight: '400', align: 'center', lineHeight: 1.48 },
      { id: `pm_${s}`, type: 'permission', permissionType: 'push', allowLabel: 'Enable Reminders', skipLabel: 'Maybe later' },
    ],
    paywall_handoff: [
      { id: `bg_${s}`, type: 'badge', text: '7-DAY FREE TRIAL', align: 'left' },
      { id: `h_${s}`, type: 'heading', text: 'How your free trial works', fontSize: 25, fontWeight: '700', align: 'left', lineHeight: 1.2 },
      {
        id: `pw_${s}`,
        type: 'paywall_handoff',
        offeringKey: 'default_annual',
        timeline: [
          { id: 't1', day: 'Today', title: 'Instant full access', subtitle: 'Start your personalized plan immediately.' },
          { id: 't2', day: 'Day 5', title: 'Trial reminder', subtitle: 'We alert you 48 hours before renewal.' },
          { id: 't3', day: 'Day 7', title: 'Trial ends', subtitle: 'Cancel anytime in one tap.' },
        ],
      },
    ],
  };

  const titleByKind = SCREEN_TEMPLATE_LIST.find((t) => t.kind === kind)?.title ?? 'New Screen';

  return {
    id,
    name: overrides?.name ?? titleByKind,
    showProgress: kind !== 'hero',
    showBack: true,
    skipAllowed: kind === 'text_input' || kind === 'permission',
    contentAlign: 'center',
    contentGap: 12,
    animation: { transition: 'slide_left', durationMs: 260, easing: 'ease_out' },
    ctaLabel: 'Continue',
    hideCta: kind === 'permission' || kind === 'loader',
    blocks: blocksMap[kind],
    next: [],
  };
}

/** The last screen of a starter flow: confirms the setup, then hands control back to the app. */
function createAllSetScreen(id: string, name: string, heading: string, subtext: string): Screen {
  const screen = createMcpScreenFromTemplate('hero', { id, name });
  screen.showProgress = true;
  screen.ctaLabel = 'Get started';
  screen.blocks = screen.blocks.map((block) => {
    if (block.type === 'badge') return { ...block, text: 'ALL SET' };
    if (block.type === 'heading') return { ...block, text: heading };
    if (block.type === 'subtext') return { ...block, text: subtext };
    if (block.type === 'media') return { ...block, media: { kind: 'illustration', name: 'celebration_burst', height: 140 } };
    return block;
  });
  return screen;
}

export type FlowTemplateKey =
  | 'demo'
  | 'blank'
  | FlowTemplate['key']
  // Older templates: still accepted, no longer listed.
  | 'saas_sprint'
  | 'wellness_ai'
  | 'creator_pro';

export function buildFlowTemplate(key: FlowTemplateKey): Flow {
  const template = FLOW_TEMPLATES.find((t) => t.key === key);
  if (template) return structuredClone(template.flow);
  if (key === 'demo') {
    return structuredClone(DEMO_FLOW);
  }
  if (key === 'blank') {
    const first = createMcpScreenFromTemplate('blank', { id: 'screen_1', name: 'Start Screen' });
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: `flow_custom_${shortId()}`,
      placement: 'main_onboarding',
      name: 'Untitled Onboarding Flow',
      version: 1,
      variantId: 'control',
      theme: structuredClone(MCP_THEME_PRESETS[0]!.theme),
      entryScreenId: first.id,
      screens: [first],
      notes: [],
    };
  }
  if (key === 'saas_sprint') {
    const s1 = createMcpScreenFromTemplate('hero', { id: 'welcome', name: 'Welcome' });
    const s2 = createMcpScreenFromTemplate('quiz_single', { id: 'role_quiz', name: 'Role Selection' });
    const s3 = createMcpScreenFromTemplate('feature_list', { id: 'value_prop', name: 'Key Benefits' });
    const s4 = createAllSetScreen('all_set', 'All Set', 'Your workspace is ready', 'We set things up for your role. Jump in and create your first project.');
    s1.next = [{ target: s2.id }];
    s2.next = [{ target: s3.id }];
    s3.next = [{ target: s4.id }];
    s4.next = [{ target: '__complete__' }];
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: `flow_saas_${shortId()}`,
      placement: 'saas_onboarding',
      name: 'SaaS Activation Sprint',
      version: 1,
      variantId: 'control',
      theme: structuredClone(MCP_THEME_PRESETS[0]!.theme),
      entryScreenId: s1.id,
      screens: [s1, s2, s3, s4],
      notes: [],
    };
  }
  if (key === 'wellness_ai') {
    const s1 = createMcpScreenFromTemplate('hero', { id: 'welcome', name: 'Calm Welcome' });
    const s2 = createMcpScreenFromTemplate('quiz_multi', { id: 'goals', name: 'Wellness Goals' });
    const s3 = createMcpScreenFromTemplate('loader', { id: 'personalize', name: 'Building Plan' });
    const s4 = createMcpScreenFromTemplate('permission', { id: 'reminders', name: 'Daily Reminders' });
    const s5 = createAllSetScreen('all_set', 'All Set', 'Your daily ritual is ready', 'Your first session is waiting. Small steps, every day.');
    s1.next = [{ target: s2.id }];
    s2.next = [{ target: s3.id }];
    s3.next = [{ target: s4.id }];
    s4.next = [{ target: s5.id }];
    s5.next = [{ target: '__complete__' }];
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: `flow_wellness_${shortId()}`,
      placement: 'wellness_onboarding',
      name: 'Wellness AI Rituals',
      version: 1,
      variantId: 'control',
      theme: structuredClone(MCP_THEME_PRESETS[5]!.theme),
      entryScreenId: s1.id,
      screens: [s1, s2, s3, s4, s5],
      notes: [],
    };
  }
  // creator_pro
  const s1 = createMcpScreenFromTemplate('media_showcase', { id: 'showcase', name: 'AI Studio Hook' });
  const s2 = createMcpScreenFromTemplate('comparison', { id: 'before_after', name: 'Before & After' });
  const s3 = createMcpScreenFromTemplate('social_proof', { id: 'reviews', name: 'Creator Proof' });
  const s4 = createAllSetScreen('all_set', 'All Set', 'Your studio is ready', 'Upload your first photo and see the difference in seconds.');
  s1.next = [{ target: s2.id }];
  s2.next = [{ target: s3.id }];
  s3.next = [{ target: s4.id }];
  s4.next = [{ target: '__complete__' }];
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: `flow_creator_${shortId()}`,
    placement: 'creator_onboarding',
    name: 'Creator Pro Spotlight',
    version: 1,
    variantId: 'control',
    theme: structuredClone(MCP_THEME_PRESETS[1]!.theme),
    entryScreenId: s1.id,
    screens: [s1, s2, s3, s4],
    notes: [],
  };
}

/**
 * Safety Guardrail: blocks dangerous URL schemes (javascript:, data:, file:, etc.)
 * and ensures only valid http/https URLs are stored in SDUI media payloads.
 */
export function assertSafeMediaUrl(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Invalid URL "${url}". Must be a valid https:// or http:// URL.`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(
      `Blocked unsafe URL protocol "${parsed.protocol}". Only https:// and http:// URLs are allowed.`,
    );
  }
}

export function validateSafeMedia(media: VisualMedia | undefined): void {
  if (!media) return;
  if (media.kind === 'image_url' || media.kind === 'lottie_url') {
    assertSafeMediaUrl(media.url);
  }
  if (media.kind === 'image_url' && media.video) assertSafeMediaUrl(media.video.url);
  if ((media.kind === 'lottie_url' || media.kind === 'lottie_asset') && media.stillUrl) {
    assertSafeMediaUrl(media.stillUrl);
  }
}
