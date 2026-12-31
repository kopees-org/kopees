import { z } from 'zod';

/**
 * Current SDUI protocol version.
 * SDKs check this to gracefully fall back if a newer breaking schema is published.
 */
export const CURRENT_SCHEMA_VERSION = 1;

// ---------------------------------------------------------------------------
// Colors, Gradients & Effects (Figma-aligned)
// ---------------------------------------------------------------------------

const HexColorSchema = z
  .string()
  .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'Must be a valid hex color');

export const GradientStopSchema = z.object({
  id: z.string().min(1),
  color: HexColorSchema,
  position: z.number().min(0).max(100),
  opacity: z.number().min(0).max(100).default(100),
});

export type GradientStop = z.infer<typeof GradientStopSchema>;

export const BackgroundFillSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('solid'),
    color: HexColorSchema,
  }),
  z.object({
    kind: z.literal('linear'),
    angle: z.number().min(0).max(360).default(160),
    stops: z.array(GradientStopSchema).min(2).max(6),
  }),
  z.object({
    kind: z.literal('radial'),
    stops: z.array(GradientStopSchema).min(2).max(6),
  }),
]);

export type BackgroundFill = z.infer<typeof BackgroundFillSchema>;

/**
 * A sticker: the name of a built-in one (see `STICKERS`), an emoji, or a picture's https address.
 * A plain string, so an SDK that doesn't know a newer name yet skips it instead of refusing the flow.
 */
export const StickerSchema = z.string().min(1).max(600);

/** The letters used for headings, buttons and big numbers. All of them come with the phone. */
export const FontStyleSchema = z.enum(['system', 'rounded', 'serif', 'condensed', 'mono']);
export type FontStyle = z.infer<typeof FontStyleSchema>;

/**
 * A font: one of `FontStyleSchema`, which come with the phone, or the `family` of a file in the
 * flow's `fonts`. A plain string, so a font that can't be found shows the phone's own letters
 * instead of refusing the flow.
 */
export const FontFamilySchema = z.string().min(1).max(80);

/** A font file (TTF or OTF) that phones download with the flow. One file is one weight of a font. */
export const FontFileSchema = z.object({
  family: FontFamilySchema,
  weight: z.number().int().min(100).max(900).default(400),
  italic: z.boolean().default(false),
  url: z.string().url().max(600),
});
export type FontFile = z.infer<typeof FontFileSchema>;

/** How the letters of a text look. Whatever isn't set comes from the element and the theme. */
export const TextStyleSchema = z.object({
  family: FontFamilySchema.optional(),
  /** Used instead of `fontWeight` when set. Older SDKs only know `fontWeight`, so keep both close. */
  weight: z.number().int().min(100).max(900).optional(),
  italic: z.boolean().optional(),
  decoration: z.enum(['underline', 'line_through']).optional(),
  /** Space between letters, in percent of the text's size. */
  letterSpacing: z.number().min(-10).max(50).optional(),
  /** Changes how the letters show, not the text itself. */
  case: z.enum(['upper', 'lower', 'title']).optional(),
});
export type TextStyle = z.infer<typeof TextStyleSchema>;

/** How the button to the previous screen looks: the word, a chevron, or a chevron on a round button. */
export const BackStyleSchema = z.enum(['text', 'chevron', 'round']);
export type BackStyle = z.infer<typeof BackStyleSchema>;

export const EffectKindSchema = z.enum([
  'none',
  'drop_shadow',
  'inner_shadow',
  'glass',
  'background_blur',
]);

export type EffectKind = z.infer<typeof EffectKindSchema>;

export const ColorModeSchema = z.enum(['light', 'dark']);
export type ColorMode = z.infer<typeof ColorModeSchema>;

export const ThemeSchema = z.object({
  background: HexColorSchema.default('#1E2220'),
  backgroundFill: BackgroundFillSchema.optional(),
  surface: HexColorSchema.default('#2A2F2D'),
  surfaceActive: HexColorSchema.default('#24382D'),
  border: HexColorSchema.default('#3C4240'),
  primary: HexColorSchema.default('#2E7D4F'),
  primaryText: HexColorSchema.default('#FFFFFF'),
  textPrimary: HexColorSchema.default('#F5F7F6'),
  textSecondary: HexColorSchema.default('#A3ADA8'),
  accent: HexColorSchema.default('#4CAF73'),
  radius: z.number().min(0).max(32).default(14),
  cardEffect: EffectKindSchema.default('none'),
  font: FontStyleSchema.optional(),
  /** Used instead of `font` when set. Older SDKs only know `font`. */
  headingFont: FontFamilySchema.optional(),
  /** The letters of all other text. */
  bodyFont: FontFamilySchema.optional(),
  backStyle: BackStyleSchema.optional(),
});

export type Theme = z.infer<typeof ThemeSchema>;

export const FlowThemesSchema = z.object({
  light: ThemeSchema.optional(),
  dark: ThemeSchema.optional(),
});

export type FlowThemes = z.infer<typeof FlowThemesSchema>;

// ---------------------------------------------------------------------------
// Element Layout, Alignment, Dimensions & Per-Element / Screen Animations
// ---------------------------------------------------------------------------

export const ElementEntranceAnimationSchema = z.enum([
  'none',
  'fade',
  'slide_up',
  'slide_down',
  'slide_left',
  'slide_right',
  'scale_in',
  'pop',
  'blur_in',
]);
export type ElementEntranceAnimation = z.infer<typeof ElementEntranceAnimationSchema>;

export const ElementLoopAnimationSchema = z.enum([
  'none',
  'float',
  'pulse',
  'shimmer',
  'wiggle',
]);
export type ElementLoopAnimation = z.infer<typeof ElementLoopAnimationSchema>;

export const ElementTapEffectSchema = z.enum(['none', 'scale', 'bounce', 'glow']);
export type ElementTapEffect = z.infer<typeof ElementTapEffectSchema>;

export const ElementAnimationEasingSchema = z.enum([
  'ease_out',
  'spring',
  'ease_in_out',
  'linear',
]);
export type ElementAnimationEasing = z.infer<typeof ElementAnimationEasingSchema>;

export const ElementAnimationSchema = z.object({
  entrance: ElementEntranceAnimationSchema.default('none'),
  durationMs: z.number().int().min(80).max(2000).default(380),
  delayMs: z.number().int().min(0).max(3000).default(0),
  easing: ElementAnimationEasingSchema.default('ease_out'),
  loop: ElementLoopAnimationSchema.default('none'),
  tapEffect: ElementTapEffectSchema.default('none'),
});
export type ElementAnimation = z.infer<typeof ElementAnimationSchema>;

export const ELEMENT_OFFSET_X_LIMIT = 480;
export const ELEMENT_OFFSET_Y_LIMIT = 800;
export const ELEMENT_LAYER_LIMIT = 1000;

export const ElementLayoutSchema = z.object({
  horizontalAlign: z.enum(['left', 'center', 'right']).default('center'),
  verticalAlign: z.enum(['flow', 'top', 'center', 'bottom']).default('flow'),
  offsetX: z.number().min(-ELEMENT_OFFSET_X_LIMIT).max(ELEMENT_OFFSET_X_LIMIT).default(0),
  offsetY: z.number().min(-ELEMENT_OFFSET_Y_LIMIT).max(ELEMENT_OFFSET_Y_LIMIT).default(0),
  widthMode: z.enum(['fill', 'hug', 'fixed']).default('fill'),
  widthPx: z.number().min(48).max(440).optional(),
  heightPx: z.number().min(20).max(520).optional(),
  paddingX: z.number().min(0).max(48).default(0),
  paddingY: z.number().min(0).max(48).default(0),
  opacity: z.number().min(0).max(100).default(100),
  /** Which element lies in front, in the same part of the screen. Higher is nearer. See `elementLayer`. */
  layer: z.number().int().min(-ELEMENT_LAYER_LIMIT).max(ELEMENT_LAYER_LIMIT).optional(),
  cornerRadius: z.number().min(0).max(40).optional(),
  effect: EffectKindSchema.default('none'),
  backgroundColor: HexColorSchema.optional(),
  borderColor: HexColorSchema.optional(),
  textColor: HexColorSchema.optional(),
  accentColor: HexColorSchema.optional(),
  animation: ElementAnimationSchema.optional(),
});

export type ElementLayout = z.infer<typeof ElementLayoutSchema>;

export const ElementLayoutOverrideSchema = z.object({
  horizontalAlign: z.enum(['left', 'center', 'right']).optional(),
  verticalAlign: z.enum(['flow', 'top', 'center', 'bottom']).optional(),
  offsetX: z.number().min(-ELEMENT_OFFSET_X_LIMIT).max(ELEMENT_OFFSET_X_LIMIT).optional(),
  offsetY: z.number().min(-ELEMENT_OFFSET_Y_LIMIT).max(ELEMENT_OFFSET_Y_LIMIT).optional(),
  widthMode: z.enum(['fill', 'hug', 'fixed']).optional(),
  widthPx: z.number().min(48).max(440).nullable().optional(),
  heightPx: z.number().min(20).max(520).nullable().optional(),
  paddingX: z.number().min(0).max(48).optional(),
  paddingY: z.number().min(0).max(48).optional(),
  opacity: z.number().min(0).max(100).optional(),
  layer: z.number().int().min(-ELEMENT_LAYER_LIMIT).max(ELEMENT_LAYER_LIMIT).nullable().optional(),
  cornerRadius: z.number().min(0).max(40).nullable().optional(),
  effect: EffectKindSchema.optional(),
  backgroundColor: HexColorSchema.nullable().optional(),
  borderColor: HexColorSchema.nullable().optional(),
  textColor: HexColorSchema.nullable().optional(),
  accentColor: HexColorSchema.nullable().optional(),
  animation: ElementAnimationSchema.nullable().optional(),
});

export type ElementLayoutOverride = z.infer<typeof ElementLayoutOverrideSchema>;

export const ScreenAnimationSchema = z.object({
  transition: z.enum(['slide_left', 'slide_up', 'fade', 'scale', 'none']).default('slide_left'),
  durationMs: z.number().int().min(80).max(1200).default(260),
  easing: z.enum(['ease_out', 'spring', 'linear']).default('ease_out'),
});

export type ScreenAnimation = z.infer<typeof ScreenAnimationSchema>;

export const CtaStyleSchema = z.object({
  horizontalAlign: z.enum(['left', 'center', 'right']).default('center'),
  offsetX: z.number().min(-ELEMENT_OFFSET_X_LIMIT).max(ELEMENT_OFFSET_X_LIMIT).default(0),
  offsetY: z.number().min(-ELEMENT_OFFSET_Y_LIMIT).max(ELEMENT_OFFSET_Y_LIMIT).default(0),
  widthMode: z.enum(['fill', 'hug', 'fixed']).default('fill'),
  widthPx: z.number().min(96).max(400).optional(),
  heightPx: z.number().min(40).max(76).default(52),
  cornerRadius: z.number().min(0).max(36).optional(),
  opacity: z.number().min(0).max(100).default(100),
  effect: EffectKindSchema.default('drop_shadow'),
  backgroundColor: HexColorSchema.optional(),
  textColor: HexColorSchema.optional(),
  textStyle: TextStyleSchema.optional(),
  animation: ElementAnimationSchema.optional(),
});

export type CtaStyle = z.infer<typeof CtaStyleSchema>;

export const CtaStyleOverrideSchema = z.object({
  horizontalAlign: z.enum(['left', 'center', 'right']).optional(),
  offsetX: z.number().min(-ELEMENT_OFFSET_X_LIMIT).max(ELEMENT_OFFSET_X_LIMIT).optional(),
  offsetY: z.number().min(-ELEMENT_OFFSET_Y_LIMIT).max(ELEMENT_OFFSET_Y_LIMIT).optional(),
  widthMode: z.enum(['fill', 'hug', 'fixed']).optional(),
  widthPx: z.number().min(96).max(400).nullable().optional(),
  heightPx: z.number().min(40).max(76).optional(),
  cornerRadius: z.number().min(0).max(36).nullable().optional(),
  opacity: z.number().min(0).max(100).optional(),
  effect: EffectKindSchema.optional(),
  backgroundColor: HexColorSchema.nullable().optional(),
  textColor: HexColorSchema.nullable().optional(),
  textStyle: TextStyleSchema.nullable().optional(),
  animation: ElementAnimationSchema.nullable().optional(),
});

export type CtaStyleOverride = z.infer<typeof CtaStyleOverrideSchema>;

// ---------------------------------------------------------------------------
// Rich Visual Media (3D Icons, Illustrations, Emoji, Cached URL, Device Asset, Lottie)
// ---------------------------------------------------------------------------

export const Icon3DNameSchema = z.enum([
  'rocket',
  'shield',
  'sparkle',
  'trophy',
  'bell',
  'brain',
  'flame',
  'heart',
  'compass',
  'crown',
  'chart',
  'lock',
]);

export const IllustrationNameSchema = z.enum([
  'focus_orbit',
  'growth_wave',
  'calm_meadow',
  'celebration_burst',
  'security_vault',
  'roadmap_steps',
]);

/** A short clip without sound. It plays inside the picture it belongs to, once it has loaded. */
export const MediaVideoSchema = z.object({
  /** An MP4 file. */
  url: z.string().url(),
  loop: z.boolean().default(true),
});

export type MediaVideo = z.infer<typeof MediaVideoSchema>;

export const VisualMediaSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('emoji'),
    value: z.string().min(1).max(12),
  }),
  z.object({
    kind: z.literal('icon3d'),
    name: Icon3DNameSchema,
    size: z.number().min(32).max(180).default(76),
  }),
  z.object({
    kind: z.literal('illustration'),
    name: IllustrationNameSchema,
    height: z.number().min(80).max(260).default(156),
  }),
  z.object({
    kind: z.literal('image_url'),
    url: z.string().url(),
    alt: z.string().max(160).default('Onboarding visual'),
    cacheWithNextImage: z.boolean().default(true),
    width: z.number().min(40).max(1200).default(240),
    height: z.number().min(40).max(1200).default(160),
    fit: z.enum(['cover', 'contain']).default('cover'),
    /** Plays in place of the picture. Older SDKs, and people who turned off motion, keep the picture. */
    video: MediaVideoSchema.optional(),
  }),
  z.object({
    kind: z.literal('device_asset'),
    assetKey: z.string().min(1).max(160),
    alt: z.string().max(160).default('Local app asset'),
    width: z.number().min(40).max(1200).default(220),
    height: z.number().min(40).max(1200).default(150),
  }),
  z.object({
    kind: z.literal('lottie_url'),
    url: z.string().url(),
    loop: z.boolean().default(true),
    speed: z.number().min(0.25).max(3).default(1),
    height: z.number().min(60).max(280).default(160),
    /** A picture shown until the animation is there, and in its place when it can't or shouldn't move. */
    stillUrl: z.string().url().optional(),
  }),
  z.object({
    kind: z.literal('lottie_asset'),
    assetKey: z.string().min(1).max(160),
    loop: z.boolean().default(true),
    speed: z.number().min(0.25).max(3).default(1),
    height: z.number().min(60).max(280).default(160),
    /** A picture shown until the animation is there, and in its place when it can't or shouldn't move. */
    stillUrl: z.string().url().optional(),
  }),
]);

export type VisualMedia = z.infer<typeof VisualMediaSchema>;
export type Icon3DName = z.infer<typeof Icon3DNameSchema>;
export type IllustrationName = z.infer<typeof IllustrationNameSchema>;

// ---------------------------------------------------------------------------
// Atomic Composable Elements (Independently Selectable, Movable & Stylable)
// ---------------------------------------------------------------------------

export const FontWeightSchema = z.enum(['400', '500', '600', '700', '800']);
export type FontWeight = z.infer<typeof FontWeightSchema>;

export const BlockSlotSchema = z.enum(['header', 'body', 'footer']);
export type BlockSlot = z.infer<typeof BlockSlotSchema>;

export const VectorIconNameSchema = z.enum([
  'theme_auto',
  'sun',
  'moon',
  'arrow_right',
  'arrow_left',
  'chevron_right',
  'chevron_left',
  'close',
  'check',
  'skip_forward',
  'bell',
  'sparkles',
  'star',
  'heart',
  'shield',
  'lock',
  'settings',
  'info',
  'help',
  'user',
  'home',
  'bolt',
  'flame',
  'globe',
  'eye',
  'share',
]);
export type VectorIconName = z.infer<typeof VectorIconNameSchema>;

/**
 * The https address of an icon's picture: one shape on a clear background, which shows in the
 * element's own color. Used instead of `icon`, which shows until the picture is there, when it
 * can't be loaded, and in SDKs that don't know this field.
 */
export const IconUrlSchema = z.string().url().max(600);

export const ElementActionSchema = z.enum([
  'none',
  'next',
  'back',
  'skip',
  'complete',
  'permission',
  'toggle_theme',
  'set_light_mode',
  'set_dark_mode',
  'open_url',
]);
export type ElementAction = z.infer<typeof ElementActionSchema>;

export const SwitchActionSchema = z.enum(['toggle_theme', 'set_answer', 'permission']);
export type SwitchAction = z.infer<typeof SwitchActionSchema>;

function modePair<T extends z.ZodRawShape>(shape: T) {
  const overrideSchema = z.object(shape);
  return z
    .object({
      light: overrideSchema.optional(),
      dark: overrideSchema.optional(),
    })
    .optional();
}

export const HeadingBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('heading'),
  slot: BlockSlotSchema.optional(),
  text: z.string().min(1).max(180),
  fontSize: z.number().min(16).max(44).default(26),
  /** Used instead of `fontSize` when set. Older SDKs only know `fontSize`, so keep both close. */
  displaySize: z.number().min(16).max(96).optional(),
  /** Words of `text` to mark, with `highlightColor` behind them. */
  highlight: z.string().max(80).optional(),
  highlightColor: HexColorSchema.optional(),
  fontWeight: FontWeightSchema.default('700'),
  align: z.enum(['left', 'center', 'right']).default('left'),
  textColor: HexColorSchema.optional(),
  lineHeight: z.number().min(1.0).max(1.8).default(1.2),
  textStyle: TextStyleSchema.optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    text: z.string().min(1).max(180).optional(),
    fontSize: z.number().min(16).max(44).optional(),
    displaySize: z.number().min(16).max(96).nullable().optional(),
    highlight: z.string().max(80).nullable().optional(),
    highlightColor: HexColorSchema.nullable().optional(),
    fontWeight: FontWeightSchema.optional(),
    align: z.enum(['left', 'center', 'right']).optional(),
    textColor: HexColorSchema.nullable().optional(),
    lineHeight: z.number().min(1.0).max(1.8).optional(),
    textStyle: TextStyleSchema.nullable().optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

export const SubtextBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('subtext'),
  slot: BlockSlotSchema.optional(),
  text: z.string().min(1).max(400),
  fontSize: z.number().min(11).max(24).default(15),
  fontWeight: FontWeightSchema.default('400'),
  align: z.enum(['left', 'center', 'right']).default('left'),
  textColor: HexColorSchema.optional(),
  lineHeight: z.number().min(1.1).max(2.0).default(1.48),
  textStyle: TextStyleSchema.optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    text: z.string().min(1).max(400).optional(),
    fontSize: z.number().min(11).max(24).optional(),
    fontWeight: FontWeightSchema.optional(),
    align: z.enum(['left', 'center', 'right']).optional(),
    textColor: HexColorSchema.nullable().optional(),
    lineHeight: z.number().min(1.1).max(2.0).optional(),
    textStyle: TextStyleSchema.nullable().optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

export const BadgeBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('badge'),
  slot: BlockSlotSchema.optional(),
  text: z.string().min(1).max(64),
  align: z.enum(['left', 'center', 'right']).default('center'),
  textColor: HexColorSchema.optional(),
  bgColor: HexColorSchema.optional(),
  borderColor: HexColorSchema.optional(),
  textStyle: TextStyleSchema.optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    text: z.string().min(1).max(64).optional(),
    align: z.enum(['left', 'center', 'right']).optional(),
    textColor: HexColorSchema.nullable().optional(),
    bgColor: HexColorSchema.nullable().optional(),
    borderColor: HexColorSchema.nullable().optional(),
    textStyle: TextStyleSchema.nullable().optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

export const MediaBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('media'),
  slot: BlockSlotSchema.optional(),
  media: VisualMediaSchema,
  align: z.enum(['left', 'center', 'right']).default('center'),
  fullBleed: z.boolean().optional(),
  /** Shown instead of `media`, which older SDKs show. */
  sticker: StickerSchema.optional(),
  stickerSize: z.number().min(32).max(420).optional(),
  /** Puts the picture on the screen of a drawn phone. */
  frame: z.enum(['none', 'phone']).optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    media: VisualMediaSchema.optional(),
    align: z.enum(['left', 'center', 'right']).optional(),
    fullBleed: z.boolean().nullable().optional(),
    sticker: StickerSchema.nullable().optional(),
    stickerSize: z.number().min(32).max(420).optional(),
    frame: z.enum(['none', 'phone']).optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

export const IconBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('icon'),
  slot: BlockSlotSchema.optional(),
  icon: VectorIconNameSchema.default('theme_auto'),
  iconUrl: IconUrlSchema.optional(),
  size: z.number().min(12).max(56).default(18),
  containerSize: z.number().min(28).max(84).default(36),
  variant: z.enum(['filled', 'tinted', 'outline', 'ghost']).default('tinted'),
  shape: z.enum(['circle', 'rounded', 'square']).default('circle'),
  align: z.enum(['left', 'center', 'right']).default('right'),
  label: z.string().max(40).optional(),
  showLabel: z.boolean().default(false),
  action: ElementActionSchema.default('toggle_theme'),
  permissionType: z.enum(['push', 'att', 'location']).optional(),
  url: z.string().url().optional(),
  iconColor: HexColorSchema.optional(),
  bgColor: HexColorSchema.optional(),
  borderColor: HexColorSchema.optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    icon: VectorIconNameSchema.optional(),
    iconUrl: IconUrlSchema.nullable().optional(),
    size: z.number().min(12).max(56).optional(),
    containerSize: z.number().min(28).max(84).optional(),
    variant: z.enum(['filled', 'tinted', 'outline', 'ghost']).optional(),
    shape: z.enum(['circle', 'rounded', 'square']).optional(),
    align: z.enum(['left', 'center', 'right']).optional(),
    label: z.string().max(40).nullable().optional(),
    showLabel: z.boolean().optional(),
    action: ElementActionSchema.optional(),
    permissionType: z.enum(['push', 'att', 'location']).nullable().optional(),
    url: z.string().url().nullable().optional(),
    iconColor: HexColorSchema.nullable().optional(),
    bgColor: HexColorSchema.nullable().optional(),
    borderColor: HexColorSchema.nullable().optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

export const SwitchBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('switch'),
  slot: BlockSlotSchema.optional(),
  label: z.string().min(1).max(80).default('Dark Mode'),
  subtitle: z.string().max(160).optional(),
  compact: z.boolean().default(false),
  action: SwitchActionSchema.default('toggle_theme'),
  answerKey: z.string().max(64).optional(),
  defaultChecked: z.boolean().default(false),
  permissionType: z.enum(['push', 'att', 'location']).optional(),
  align: z.enum(['left', 'center', 'right']).default('center'),
  activeTrackColor: HexColorSchema.optional(),
  inactiveTrackColor: HexColorSchema.optional(),
  thumbColor: HexColorSchema.optional(),
  textColor: HexColorSchema.optional(),
  bgColor: HexColorSchema.optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    label: z.string().min(1).max(80).optional(),
    subtitle: z.string().max(160).nullable().optional(),
    compact: z.boolean().optional(),
    action: SwitchActionSchema.optional(),
    answerKey: z.string().max(64).nullable().optional(),
    defaultChecked: z.boolean().optional(),
    permissionType: z.enum(['push', 'att', 'location']).nullable().optional(),
    align: z.enum(['left', 'center', 'right']).optional(),
    activeTrackColor: HexColorSchema.nullable().optional(),
    inactiveTrackColor: HexColorSchema.nullable().optional(),
    thumbColor: HexColorSchema.nullable().optional(),
    textColor: HexColorSchema.nullable().optional(),
    bgColor: HexColorSchema.nullable().optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

export const ButtonBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('button'),
  slot: BlockSlotSchema.optional(),
  label: z.string().min(1).max(60),
  variant: z.enum(['primary', 'secondary', 'ghost']).default('primary'),
  size: z.enum(['sm', 'md', 'lg']).optional(),
  icon: VectorIconNameSchema.optional(),
  iconUrl: IconUrlSchema.optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  action: ElementActionSchema.default('next'),
  permissionType: z.enum(['push', 'att', 'location']).optional(),
  url: z.string().url().optional(),
  bgColor: HexColorSchema.optional(),
  textColor: HexColorSchema.optional(),
  borderColor: HexColorSchema.optional(),
  textStyle: TextStyleSchema.optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    label: z.string().min(1).max(60).optional(),
    variant: z.enum(['primary', 'secondary', 'ghost']).optional(),
    size: z.enum(['sm', 'md', 'lg']).nullable().optional(),
    icon: VectorIconNameSchema.nullable().optional(),
    iconUrl: IconUrlSchema.nullable().optional(),
    align: z.enum(['left', 'center', 'right']).nullable().optional(),
    action: ElementActionSchema.optional(),
    permissionType: z.enum(['push', 'att', 'location']).nullable().optional(),
    url: z.string().url().nullable().optional(),
    bgColor: HexColorSchema.nullable().optional(),
    textColor: HexColorSchema.nullable().optional(),
    borderColor: HexColorSchema.nullable().optional(),
    textStyle: TextStyleSchema.nullable().optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

export const SHAPE_KINDS = ['rectangle', 'ellipse', 'triangle', 'diamond', 'hexagon', 'star', 'line', 'arrow'] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];

/** A simple shape, drawn inside a box of `width` by `height`. */
export const ShapeSchema = z.object({
  /** One of `SHAPE_KINDS`. A plain string, so an SDK that doesn't know a newer one skips it instead of refusing the flow. */
  kind: z.string().min(1).max(40),
  width: z.number().min(4).max(800).default(120),
  height: z.number().min(4).max(900).default(120),
  rotate: z.number().min(-180).max(180).default(0),
  /** Round corners of a rectangle. */
  radius: z.number().min(0).max(450).default(0),
  /** The inside, or the line itself. The theme's accent when not set. */
  color: HexColorSchema.optional(),
  /** Instead of `color`, on rectangles and ellipses. */
  gradient: BackgroundFillSchema.optional(),
  /** `false` leaves the inside empty, for an outline only. */
  filled: z.boolean().default(true),
  strokeColor: HexColorSchema.optional(),
  /** The outline, or how thick a line is. */
  strokeWidth: z.number().min(0).max(40).default(0),
});
export type Shape = z.infer<typeof ShapeSchema>;

export const SpacerBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('spacer'),
  slot: BlockSlotSchema.optional(),
  heightPx: z.number().min(4).max(120).default(16),
  showDivider: z.boolean().default(false),
  dividerColor: HexColorSchema.optional(),
  /**
   * Draws a shape instead of the empty space. It's here and not a block of its own because SDKs
   * refuse a flow with a block they don't know: older ones leave `heightPx` of space instead.
   */
  shape: ShapeSchema.optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    heightPx: z.number().min(4).max(120).optional(),
    showDivider: z.boolean().optional(),
    dividerColor: HexColorSchema.nullable().optional(),
    shape: ShapeSchema.nullable().optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

// ---------------------------------------------------------------------------
// Interactive & Rich Compound Blocks
// ---------------------------------------------------------------------------

export const QuizOptionSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(140),
  subtitle: z.string().max(180).optional(),
  emoji: z.string().max(8).optional(),
  media: VisualMediaSchema.optional(),
  /** Shown instead of the emoji. */
  sticker: StickerSchema.optional(),
});

/** `tiles` is a grid of big pictures, `chips` are small pills that wrap. */
export const QuizDisplaySchema = z.enum(['list', 'tiles', 'chips']);
export type QuizDisplay = z.infer<typeof QuizDisplaySchema>;

export const HeroBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('hero'),
  slot: BlockSlotSchema.optional(),
  badge: z.string().max(48).optional(),
  emoji: z.string().max(8).optional(),
  imageUrl: z.string().url().optional(),
  media: VisualMediaSchema.optional(),
  title: z.string().min(1).max(140),
  subtitle: z.string().max(320).optional(),
  align: z.enum(['left', 'center', 'right']).default('center'),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    badge: z.string().max(48).nullable().optional(),
    emoji: z.string().max(8).nullable().optional(),
    imageUrl: z.string().url().nullable().optional(),
    media: VisualMediaSchema.nullable().optional(),
    title: z.string().min(1).max(140).optional(),
    subtitle: z.string().max(320).nullable().optional(),
    align: z.enum(['left', 'center', 'right']).optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

export const QuizSingleBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('quiz_single'),
  slot: BlockSlotSchema.optional(),
  answerKey: z.string().min(1).max(64),
  question: z.string().max(160).optional(),
  subtitle: z.string().max(240).optional(),
  required: z.boolean().default(true),
  autoAdvance: z.boolean().default(false),
  options: z.array(QuizOptionSchema).min(2).max(8),
  display: QuizDisplaySchema.optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    question: z.string().max(160).nullable().optional(),
    subtitle: z.string().max(240).nullable().optional(),
    required: z.boolean().optional(),
    autoAdvance: z.boolean().optional(),
    options: z.array(QuizOptionSchema).min(2).max(8).optional(),
    display: QuizDisplaySchema.optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

export const QuizMultiBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('quiz_multi'),
  slot: BlockSlotSchema.optional(),
  answerKey: z.string().min(1).max(64),
  question: z.string().max(160).optional(),
  subtitle: z.string().max(240).optional(),
  minSelect: z.number().int().min(0).max(8).default(1),
  maxSelect: z.number().int().min(1).max(8).optional(),
  options: z.array(QuizOptionSchema).min(2).max(10),
  display: QuizDisplaySchema.optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    question: z.string().max(160).nullable().optional(),
    subtitle: z.string().max(240).nullable().optional(),
    minSelect: z.number().int().min(0).max(8).optional(),
    maxSelect: z.number().int().min(1).max(8).nullable().optional(),
    options: z.array(QuizOptionSchema).min(2).max(10).optional(),
    display: QuizDisplaySchema.optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

/** Asks for a number with something to drag instead of a keyboard. The answer is a number, in `unit`. */
export const NumberPickerSchema = z.object({
  /** `ruler` slides sideways, `tall_ruler` up and down, `slider` is a knob on a line. */
  style: z.enum(['ruler', 'tall_ruler', 'slider']).default('ruler'),
  min: z.number().min(-10000).max(100000).default(0),
  max: z.number().min(-10000).max(100000).default(100),
  step: z.number().min(0.1).max(10000).default(1),
  initial: z.number().min(-10000).max(100000).default(50),
  unit: z.string().max(12).default(''),
  /** A second unit people can switch to: feet and inches for cm, pounds for kg. The answer stays in `unit`. */
  altUnit: z.enum(['none', 'ft_in', 'lb']).default('none'),
  /** A slider shows one of these, from low to high. A tall ruler shows the first, growing with the number. */
  stickers: z.array(StickerSchema).max(8).optional(),
  minLabel: z.string().max(40).optional(),
  maxLabel: z.string().max(40).optional(),
});
export type NumberPicker = z.infer<typeof NumberPickerSchema>;

export const TextInputBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('text_input'),
  slot: BlockSlotSchema.optional(),
  answerKey: z.string().min(1).max(64),
  label: z.string().max(120).optional(),
  subtitle: z.string().max(220).optional(),
  placeholder: z.string().max(120).default('Type here…'),
  required: z.boolean().default(false),
  /** Asks for a number instead of text. Older SDKs show the text field. */
  picker: NumberPickerSchema.optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    label: z.string().max(120).nullable().optional(),
    subtitle: z.string().max(220).nullable().optional(),
    placeholder: z.string().max(120).optional(),
    required: z.boolean().optional(),
    picker: NumberPickerSchema.nullable().optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

const TestimonialItemSchema = z.object({
  author: z.string().min(1).max(64),
  quote: z.string().min(1).max(240),
  role: z.string().max(64).optional(),
  sticker: StickerSchema.optional(),
  color: HexColorSchema.optional(),
});

/**
 * How a set of cards is laid out. `marquee` drifts sideways and `columns` drifts up, both without
 * end. `carousel` is swiped one card at a time.
 */
export const ReviewDisplaySchema = z.enum(['list', 'carousel', 'marquee', 'columns']);
export type ReviewDisplay = z.infer<typeof ReviewDisplaySchema>;
export const FeatureDisplaySchema = z.enum(['list', 'grid', 'carousel', 'marquee', 'columns']);
export type FeatureDisplay = z.infer<typeof FeatureDisplaySchema>;

export const SocialProofBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('social_proof'),
  slot: BlockSlotSchema.optional(),
  rating: z.number().min(1).max(5).default(4.9),
  ratingCountLabel: z.string().max(64).default('12,400+ reviews'),
  headline: z.string().max(140).optional(),
  testimonials: z.array(TestimonialItemSchema).min(1).max(4),
  display: ReviewDisplaySchema.optional(),
  /** The rating and quotes are made-up examples. A flow with samples can't be published. */
  sample: z.boolean().optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    rating: z.number().min(1).max(5).optional(),
    ratingCountLabel: z.string().max(64).optional(),
    headline: z.string().max(140).nullable().optional(),
    testimonials: z.array(TestimonialItemSchema).min(1).max(4).optional(),
    display: ReviewDisplaySchema.optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

export const LoaderBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('loader'),
  slot: BlockSlotSchema.optional(),
  title: z.string().max(120).optional(),
  media: VisualMediaSchema.optional(),
  steps: z.array(z.string().min(1).max(120)).min(2).max(6),
  durationMs: z.number().int().min(1200).max(12000).default(3200),
  autoAdvance: z.boolean().default(true),
  /** `percent` counts up to 100 in big numbers above the steps. */
  display: z.enum(['steps', 'percent']).optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    title: z.string().max(120).nullable().optional(),
    media: VisualMediaSchema.nullable().optional(),
    steps: z.array(z.string().min(1).max(120)).min(2).max(6).optional(),
    durationMs: z.number().int().min(1200).max(12000).optional(),
    autoAdvance: z.boolean().optional(),
    display: z.enum(['steps', 'percent']).optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

export const PermissionBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('permission'),
  slot: BlockSlotSchema.optional(),
  permissionType: z.enum(['push', 'att', 'location']),
  emoji: z.string().max(8).optional(),
  media: VisualMediaSchema.optional(),
  title: z.string().max(140).optional(),
  description: z.string().max(320).optional(),
  allowLabel: z.string().min(1).max(48).default('Enable'),
  skipLabel: z.string().min(1).max(48).default('Not now'),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    permissionType: z.enum(['push', 'att', 'location']).optional(),
    emoji: z.string().max(8).nullable().optional(),
    media: VisualMediaSchema.nullable().optional(),
    title: z.string().max(140).nullable().optional(),
    description: z.string().max(320).nullable().optional(),
    allowLabel: z.string().min(1).max(48).optional(),
    skipLabel: z.string().min(1).max(48).optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

const FeatureItemSchema = z.object({
  id: z.string().min(1),
  icon: z.string().max(8).default('✦'),
  title: z.string().min(1).max(80),
  description: z.string().max(160).optional(),
  /** Shown instead of the icon. */
  sticker: StickerSchema.optional(),
  /** A photo's https address. It fills the top of the card, instead of the sticker or icon. A plain list doesn't show it. */
  photo: z.string().url().max(600).optional(),
  /** The card's own color. Its text turns dark or light to stay readable. */
  color: HexColorSchema.optional(),
});

export const FeatureListBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('feature_list'),
  slot: BlockSlotSchema.optional(),
  headline: z.string().max(140).optional(),
  subtitle: z.string().max(240).optional(),
  items: z.array(FeatureItemSchema).min(1).max(6),
  display: FeatureDisplaySchema.optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    headline: z.string().max(140).nullable().optional(),
    subtitle: z.string().max(240).nullable().optional(),
    items: z.array(FeatureItemSchema).min(1).max(6).optional(),
    display: FeatureDisplaySchema.optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

export const MediaShowcaseBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('media_showcase'),
  slot: BlockSlotSchema.optional(),
  media: VisualMediaSchema,
  captionBadge: z.string().max(48).optional(),
  title: z.string().max(140).optional(),
  description: z.string().max(280).optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    media: VisualMediaSchema.optional(),
    captionBadge: z.string().max(48).nullable().optional(),
    title: z.string().max(140).nullable().optional(),
    description: z.string().max(280).nullable().optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

const ComparisonRowSchema = z.object({
  id: z.string().min(1),
  metric: z.string().min(1).max(80),
  before: z.string().min(1).max(60),
  after: z.string().min(1).max(60),
});

export const ComparisonBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('comparison'),
  slot: BlockSlotSchema.optional(),
  headline: z.string().max(140).optional(),
  beforeLabel: z.string().min(1).max(40).default('Without App'),
  afterLabel: z.string().min(1).max(40).default('With App'),
  rows: z.array(ComparisonRowSchema).min(2).max(5),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    headline: z.string().max(140).nullable().optional(),
    beforeLabel: z.string().min(1).max(40).optional(),
    afterLabel: z.string().min(1).max(40).optional(),
    rows: z.array(ComparisonRowSchema).min(2).max(5).optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

const TimelineStepSchema = z.object({
  id: z.string().min(1),
  day: z.string().min(1).max(32),
  title: z.string().min(1).max(80),
  subtitle: z.string().max(140),
});

export const PaywallHandoffBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('paywall_handoff'),
  slot: BlockSlotSchema.optional(),
  badge: z.string().max(48).optional(),
  headline: z.string().max(140).optional(),
  media: VisualMediaSchema.optional(),
  timeline: z.array(TimelineStepSchema).min(2).max(4),
  offeringKey: z.string().max(64).default('default_annual'),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    badge: z.string().max(48).nullable().optional(),
    headline: z.string().max(140).nullable().optional(),
    media: VisualMediaSchema.nullable().optional(),
    timeline: z.array(TimelineStepSchema).min(2).max(4).optional(),
    offeringKey: z.string().max(64).optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

export const CustomScreenBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('custom'),
  slot: BlockSlotSchema.optional(),
  componentName: z.string().min(1).max(64),
  props: z.record(z.unknown()).optional(),
  layout: ElementLayoutSchema.optional(),
  modes: modePair({
    componentName: z.string().min(1).max(64).optional(),
    props: z.record(z.unknown()).nullable().optional(),
    layout: ElementLayoutOverrideSchema.optional(),
  }),
});

const _BlockSchema = z.discriminatedUnion('type', [
  // Atomic composable blocks
  HeadingBlockSchema,
  SubtextBlockSchema,
  BadgeBlockSchema,
  MediaBlockSchema,
  IconBlockSchema,
  SwitchBlockSchema,
  ButtonBlockSchema,
  SpacerBlockSchema,
  // Interactive & compound blocks
  HeroBlockSchema,
  QuizSingleBlockSchema,
  QuizMultiBlockSchema,
  TextInputBlockSchema,
  SocialProofBlockSchema,
  LoaderBlockSchema,
  PermissionBlockSchema,
  FeatureListBlockSchema,
  MediaShowcaseBlockSchema,
  ComparisonBlockSchema,
  PaywallHandoffBlockSchema,
  CustomScreenBlockSchema,
]);

export type Block = z.infer<typeof _BlockSchema>;
export type BlockInput = z.input<typeof _BlockSchema>;
export const BlockSchema: z.ZodType<Block, z.ZodTypeDef, BlockInput> = _BlockSchema;
export type QuizOption = z.infer<typeof QuizOptionSchema>;

// ---------------------------------------------------------------------------
// Conditional Routing
// ---------------------------------------------------------------------------

export const ConditionOperatorSchema = z.enum([
  'eq',
  'neq',
  'contains',
  'exists',
]);

export const ConditionSchema = z.object({
  key: z.string().min(1).max(64),
  op: ConditionOperatorSchema.default('eq'),
  value: z.union([z.string(), z.number(), z.boolean()]).optional(),
  /**
   * Asks for a number from `atLeast` up to, but not including, `below`, instead of `op` and `value`.
   * Older SDKs don't know these. They see an `eq` without a value, which no answer equals, so they go on to the next rule.
   */
  atLeast: z.number().optional(),
  below: z.number().optional(),
});

export const TransitionRuleSchema = z.object({
  when: ConditionSchema.optional(),
  target: z.string().min(1),
});

export type Condition = z.infer<typeof ConditionSchema>;
export type TransitionRule = z.infer<typeof TransitionRuleSchema>;

// ---------------------------------------------------------------------------
// Screen & Flow
// ---------------------------------------------------------------------------

export const StickyNoteSchema = z.object({
  id: z.string().min(1),
  x: z.number(),
  y: z.number(),
  width: z.number().min(160).max(520).default(220),
  height: z.number().min(120).max(520).default(165),
  text: z.string().max(500).default(''),
  color: z.enum(['yellow', 'green', 'blue', 'pink']).default('yellow'),
});

export type StickyNote = z.infer<typeof StickyNoteSchema>;

/** One picture of a layered background. It covers the screen like the background itself. */
/**
 * How far something moves when people tilt the phone, in percent of the screen's width. Parts that
 * are further away move less, and below 0 they move the other way.
 */
const TiltSchema = z.number().min(-20).max(20).optional();

export const BackgroundLayerSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().max(80).optional(),
  url: z.string().url(),
  tilt: TiltSchema,
});
export type BackgroundLayer = z.infer<typeof BackgroundLayerSchema>;

export const ScreenBackgroundMediaSchema = z.object({
  media: VisualMediaSchema,
  /**
   * The same picture in parts, from back to front, so an interaction can move one of them. All have
   * the size of `media`. They're drawn instead of it; older SDKs draw `media`.
   */
  layers: z.array(BackgroundLayerSchema).max(6).optional(),
  overlayOpacity: z.number().min(0).max(90).default(45),
  blurPx: z.number().min(0).max(24).default(0),
});

export type ScreenBackgroundMedia = z.infer<typeof ScreenBackgroundMediaSchema>;

export const DecorItemSchema = z.object({
  id: z.string().min(1).max(64),
  sticker: StickerSchema,
  /** Where its middle is, in percent of the screen's width and height. */
  x: z.number().min(-20).max(120).default(50),
  y: z.number().min(-20).max(120).default(50),
  size: z.number().min(12).max(480).default(72),
  rotate: z.number().min(-180).max(180).default(0),
  opacity: z.number().min(0).max(100).default(100),
  /** Its own way to move, such as a bowl that stays while the food falls. */
  motion: z.enum(['still', 'float', 'fall', 'rise']).optional(),
  tilt: TiltSchema,
});
export type DecorItem = z.infer<typeof DecorItemSchema>;

export const DecorPatternSchema = z.enum(['none', 'sunburst', 'dots', 'grid', 'checker', 'blobs', 'rings', 'hills', 'arch', 'stripes']);
export type DecorPattern = z.infer<typeof DecorPatternSchema>;
export const DecorMotionSchema = z.enum(['still', 'float', 'fall', 'rise']);
export type DecorMotion = z.infer<typeof DecorMotionSchema>;

/** Stickers and a drawn pattern around a screen's content. Older SDKs leave them out. */
export const ScreenDecorSchema = z.object({
  pattern: DecorPatternSchema.default('none'),
  patternColor: HexColorSchema.optional(),
  patternOpacity: z.number().min(0).max(100).default(100),
  motion: DecorMotionSchema.default('float'),
  /** 1 is calm. 2 is twice as fast. */
  speed: z.number().min(0.25).max(4).default(1),
  /** How far down stickers fall or rise, in percent of the screen's height. Keeps them away from text below. */
  area: z.number().min(10).max(100).default(100),
  /** The white edge of a cut-out sticker. */
  outline: z.boolean().default(true),
  /** People can drag the stickers around. They spring back. Puts them in front of the content. */
  playful: z.boolean().default(false),
  items: z.array(DecorItemSchema).max(24).default([]),
});
export type ScreenDecor = z.infer<typeof ScreenDecorSchema>;

export const ScreenModeOverrideSchema = z.object({
  showProgress: z.boolean().optional(),
  showBack: z.boolean().optional(),
  skipAllowed: z.boolean().optional(),
  contentAlign: z.enum(['top', 'center', 'bottom']).optional(),
  contentGap: z.number().min(0).max(40).optional(),
  backgroundFill: BackgroundFillSchema.nullable().optional(),
  backgroundMedia: ScreenBackgroundMediaSchema.nullable().optional(),
  decor: ScreenDecorSchema.nullable().optional(),
  inkColor: HexColorSchema.nullable().optional(),
  ctaLabel: z.string().max(48).optional(),
  ctaStyle: CtaStyleOverrideSchema.optional(),
  hideCta: z.boolean().optional(),
});

export type ScreenModeOverride = z.infer<typeof ScreenModeOverrideSchema>;

export const ScreenModeOverridesSchema = z.object({
  light: ScreenModeOverrideSchema.optional(),
  dark: ScreenModeOverrideSchema.optional(),
});

export type ScreenModeOverrides = z.infer<typeof ScreenModeOverridesSchema>;

/** What can move: an element, a sticker of the decoration, a part of the background, or the main button. */
export const INTERACTION_TARGETS = ['block', 'sticker', 'layer', 'cta'] as const;
export type InteractionTargetKind = (typeof INTERACTION_TARGETS)[number];

export const InteractionStepSchema = z.object({
  /** One of `INTERACTION_TARGETS`. A plain string, so an SDK that doesn't know a newer one skips the step. */
  kind: z.string().min(1).max(40),
  /** The id of the element, sticker or layer. The main button has none. */
  id: z.string().max(64).optional(),
  /** Where it goes, from its own place, in percent of the screen's width and height. */
  x: z.number().min(-200).max(200).optional(),
  y: z.number().min(-200).max(200).optional(),
  /** 1 is its own size. */
  scale: z.number().min(0).max(10).optional(),
  /** Degrees from its own angle. */
  rotate: z.number().min(-1440).max(1440).optional(),
  /** In percent of its own opacity. */
  opacity: z.number().min(0).max(100).optional(),
  durationMs: z.number().int().min(0).max(10_000).default(400),
  delayMs: z.number().int().min(0).max(10_000).default(0),
  easing: ElementAnimationEasingSchema.default('ease_in_out'),
  /** Together with the step before it, instead of after it. */
  withPrevious: z.boolean().default(false),
});
export type InteractionStep = z.infer<typeof InteractionStepSchema>;

/** A sound that plays when an interaction starts. */
export const InteractionSoundSchema = z.object({
  /** A built-in one (see `SOUNDS`), or the https address of an MP3 or M4A file. */
  source: z.string().min(1).max(600),
  /** In percent of the phone's own volume. */
  volume: z.number().min(0).max(100).default(100),
  delayMs: z.number().int().min(0).max(10_000).default(0),
  /** Goes on until people leave the screen, such as rain. Otherwise it plays once, to its end. */
  loop: z.boolean().default(false),
});
export type InteractionSound = z.infer<typeof InteractionSoundSchema>;

/**
 * What starts an interaction: a tap or a long press on an element or a sticker, a tap on the main
 * button, the screen opening, a swipe anywhere on the screen, an answer to a question, or shaking the phone.
 */
export const INTERACTION_TRIGGERS = ['tap', 'hold', 'cta', 'open', 'swipe', 'answer', 'shake'] as const;
export const SWIPE_DIRECTIONS = ['up', 'down', 'left', 'right'] as const;
export type SwipeDirection = (typeof SWIPE_DIRECTIONS)[number];
/** What happens when the last step ends. */
export const INTERACTION_ENDS = ['none', 'next', 'back', 'skip', 'complete', 'screen'] as const;

/** Movements one after another, and where to go when they end. Older SDKs leave them out. */
export const InteractionSchema = z.object({
  id: z.string().min(1).max(64),
  /** One of `INTERACTION_TRIGGERS`. An SDK that doesn't know a newer one skips the interaction. */
  on: z.string().min(1).max(40).default('tap'),
  /** The element or sticker to tap or hold, or the question that is answered. */
  tapId: z.string().max(64).optional(),
  /** Which way to swipe. One of `SWIPE_DIRECTIONS`. */
  direction: z.string().max(40).optional(),
  /** The id of the option to pick, or `true` or `false` for a switch. Any answer when not set. */
  value: z.string().max(200).optional(),
  /** What screen readers say for a sticker that can be tapped. */
  label: z.string().max(120).optional(),
  steps: z.array(InteractionStepSchema).max(24).default([]),
  sound: InteractionSoundSchema.optional(),
  /** One of `INTERACTION_ENDS`. After a tap on the main button, `none` also goes on to the next screen. */
  then: z.string().min(1).max(40).default('none'),
  /** The screen to open when `then` is `screen`. */
  screenId: z.string().max(64).optional(),
});
export type Interaction = z.infer<typeof InteractionSchema>;
export type InteractionInput = z.input<typeof InteractionSchema>;

const _ScreenSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  showProgress: z.boolean().default(true),
  showBack: z.boolean().default(true),
  skipAllowed: z.boolean().default(false),
  contentAlign: z.enum(['top', 'center', 'bottom']).default('center'),
  contentGap: z.number().min(0).max(40).default(12),
  backgroundFill: BackgroundFillSchema.optional(),
  backgroundMedia: ScreenBackgroundMediaSchema.optional(),
  decor: ScreenDecorSchema.optional(),
  /** Color of the text that isn't on a card, for screens with their own background color. */
  inkColor: HexColorSchema.optional(),
  canvasPos: z.object({ x: z.number(), y: z.number() }).optional(),
  animation: ScreenAnimationSchema.default({}),
  blocks: z.array(BlockSchema).min(1).max(20),
  ctaLabel: z.string().max(48).default('Continue'),
  ctaStyle: CtaStyleSchema.optional(),
  hideCta: z.boolean().default(false),
  disconnected: z.boolean().optional(),
  modes: ScreenModeOverridesSchema.optional(),
  next: z.array(TransitionRuleSchema).default([]),
  interactions: z.array(InteractionSchema).max(12).optional(),
});

export type Screen = z.infer<typeof _ScreenSchema>;
export type ScreenInput = z.input<typeof _ScreenSchema>;
export const ScreenSchema: z.ZodType<Screen, z.ZodTypeDef, ScreenInput> = _ScreenSchema;

/**
 * A number worked out from answers, such as a BMI or a quiz score. Copy and rules use it as
 * `calc.<key>`. Whether the formula makes sense is checked by `calculationProblems`, not here.
 */
export const CalculationSchema = z.object({
  key: z.string().min(1).max(40),
  /** Answer keys and earlier calculations with + - * / ^ ( ) and min, max, round, abs: `weight / (height / 100) ^ 2`. */
  formula: z.string().min(1).max(300),
  decimals: z.number().int().min(0).max(4).default(1),
  /** What each option of a question counts for, by answer key and option id. Several picked options add up. */
  points: z.record(z.record(z.number())).optional(),
  /** Words for the result, from low to high: the first whose `below` is above it. Leave `below` out for the rest. */
  labels: z.array(z.object({ below: z.number().optional(), text: z.string().min(1).max(120) })).max(12).optional(),
});
export type Calculation = z.infer<typeof CalculationSchema>;

const _FlowSchema = z
  .object({
    schemaVersion: z.number().int().min(1).default(CURRENT_SCHEMA_VERSION),
    id: z.string().min(1).max(64),
    placement: z.string().min(1).max(64),
    name: z.string().min(1).max(100),
    version: z.number().int().min(1).default(1),
    variantId: z.string().min(1).max(64).default('control'),
    theme: ThemeSchema.default({}),
    themes: FlowThemesSchema.optional(),
    /** The files of the fonts this flow uses. `withFontFiles` fills in those of the font list. */
    fonts: z.array(FontFileSchema).max(60).optional(),
    entryScreenId: z.string().min(1),
    calculations: z.array(CalculationSchema).max(20).optional(),
    screens: z.array(ScreenSchema).min(1).max(30),
    notes: z.array(StickyNoteSchema).max(40).optional(),
    updatedAt: z.string().datetime().optional(),
  })
  .superRefine((flow, ctx) => {
    const screenIds = new Set<string>();
    for (const screen of flow.screens) {
      if (screenIds.has(screen.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate screen id "${screen.id}"`,
          path: ['screens'],
        });
      }
      screenIds.add(screen.id);
    }

    if (!screenIds.has(flow.entryScreenId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `entryScreenId "${flow.entryScreenId}" does not exist in screens`,
        path: ['entryScreenId'],
      });
    }

    for (const screen of flow.screens) {
      for (const rule of screen.next) {
        if (rule.target !== '__complete__' && !screenIds.has(rule.target)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Transition target "${rule.target}" on screen "${screen.id}" does not exist`,
            path: ['screens'],
          });
        }
      }
    }
  });

export type Flow = z.infer<typeof _FlowSchema>;
export type FlowInput = z.input<typeof _FlowSchema>;
export const FlowSchema: z.ZodType<Flow, z.ZodTypeDef, FlowInput> = _FlowSchema;

// ---------------------------------------------------------------------------
// Experiments & Analytics Events
// ---------------------------------------------------------------------------

/** Platforms that can have their own traffic split. */
export const SPLIT_PLATFORMS = ['ios', 'android'] as const;
export type SplitPlatform = (typeof SPLIT_PLATFORMS)[number];
export type PlatformWeights = Partial<Record<SplitPlatform, number>>;

export interface ExperimentVariant {
  id: string;
  /** Share of users (0 to 100) on platforms without their own split. */
  weight: number;
  /** Shares on platforms with their own split (see `variantsForPlatform`). */
  platformWeights?: PlatformWeights;
  flow: Flow;
}

export interface ExperimentVariantInput {
  id: string;
  weight: number;
  platformWeights?: PlatformWeights;
  flow: FlowInput;
}

export const ExperimentVariantSchema: z.ZodType<
  ExperimentVariant,
  z.ZodTypeDef,
  ExperimentVariantInput
> = z.object({
  id: z.string().min(1).max(64),
  weight: z.number().min(0).max(100),
  platformWeights: z
    .object({ ios: z.number().min(0).max(100).optional(), android: z.number().min(0).max(100).optional() })
    .optional(),
  flow: FlowSchema,
});

/** What serving a running campaign takes: who it's for, and each flow's share of them. */
export interface CampaignRule {
  id: string;
  /** Everyone, or people on one platform. */
  audience: 'all' | SplitPlatform;
  /** Shares by variant id. */
  shares: Record<string, number>;
}

export const CampaignRuleSchema = z.object({
  id: z.string().min(1).max(64),
  audience: z.enum(['all', ...SPLIT_PLATFORMS]),
  shares: z.record(z.string().min(1).max(64), z.number().min(0).max(100)),
});

export interface PlacementConfig {
  placement: string;
  variants: ExperimentVariant[];
  /** Running campaigns in order: a person gets the first one that's for them (see `chooseVariant`). */
  campaigns?: CampaignRule[];
}

export interface PlacementConfigInput {
  placement: string;
  variants: ExperimentVariantInput[];
  campaigns?: CampaignRule[];
}

export const PlacementConfigSchema: z.ZodType<
  PlacementConfig,
  z.ZodTypeDef,
  PlacementConfigInput
> = z.object({
  placement: z.string().min(1).max(64),
  variants: z.array(ExperimentVariantSchema).min(1).max(200),
  campaigns: z.array(CampaignRuleSchema).max(50).optional(),
});

export const AnalyticsEventSchema = z.object({
  event: z.enum([
    'flow_started',
    'screen_viewed',
    'answer_selected',
    'permission_responded',
    'flow_completed',
    'flow_dismissed',
  ]),
  flowId: z.string().min(1),
  variantId: z.string().min(1),
  placement: z.string().min(1),
  screenId: z.string().optional(),
  /** The campaign that gave the person this flow; null when none did. Left out by older SDKs. */
  campaignId: z.string().min(1).max(64).nullable().optional(),
  /** The version of the flow the person saw. Left out by older SDKs. */
  flowVersion: z.number().int().positive().optional(),
  userId: z.string().min(1).max(128),
  timestamp: z.number().int().positive(),
  properties: z.record(z.unknown()).optional(),
});

export const AnalyticsBatchSchema = z.object({
  events: z.array(AnalyticsEventSchema).min(1).max(100),
});

export type AnalyticsEvent = z.infer<typeof AnalyticsEventSchema>;
export type AnalyticsBatch = z.infer<typeof AnalyticsBatchSchema>;
