import {
  CURRENT_SCHEMA_VERSION,
  FlowSchema,
  type BackgroundLayer,
  type BlockInput,
  type InteractionInput,
  type DecorItem,
  type Flow,
  type NumberPicker,
  type ScreenDecor,
  type ScreenInput,
  type Theme,
} from '@kopees/core';

/**
 * Starter flows for common kinds of apps. The app names are made up. Studio's Templates page and
 * the `load_flow_template` tool both read this list.
 *
 * Rules for a template: no hosted files except the free photos in `PHOTOS` and our own pictures in
 * `packages/mcp/art`, and a color or shape behind every picture, so the screen still works without one. No invented numbers
 * that someone could publish by mistake, a light and a dark look, and
 * `{{answers.x.label | fallback}}` where it can use an answer. Reviews are marked as samples, which
 * can't be published. Each has its own colors, letters and ways of asking: not one layout, recolored.
 */
export const FLOW_TEMPLATE_KEYS = [
  'nutrition',
  'fitness',
  'sleep',
  'finance',
  'language',
  'habits',
  'recipes',
  'dating',
  'journal',
  'saas',
  'smart_home',
  'music',
  'hiking',
  'reading',
  'skincare',
  'news',
] as const;

export type FlowTemplateCategory = 'Health' | 'Food' | 'Money' | 'Learning' | 'Lifestyle' | 'Work';

export interface FlowTemplate {
  key: (typeof FLOW_TEMPLATE_KEYS)[number];
  /** The made-up app's name. */
  appName: string;
  /** What kind of app it's for, such as "Nutrition tracker". */
  kind: string;
  category: FlowTemplateCategory;
  description: string;
  highlights: string[];
  flow: Flow;
}

/**
 * Photos from Unsplash, free for commercial use without permission or credit
 * (https://unsplash.com/license). They load from Unsplash's own servers: swap in your own before a
 * flow goes live. No recognizable people or brands.
 */
const PHOTOS = {
  eggToast: '1525351484163-7529414344d8',
  salmonBowl: '1546069901-ba9599a7e63c',
  tomatoSoup: '1547592166-23ac45744acd',
  pasta: '1551183053-bf91a1d81141',
  tacos: '1565299585323-38d6b0865b47',
  noodles: '1569718212165-3a8278d5f624',
  pastaSalad: '1473093295043-cdd812d0e601',
  curry: '1455619452474-d2be8b1e70cd',
  road: '1500530855697-b586d89ba3ee',
  dumbbells: '1534438327276-14e5300c3a48',
  nightSky: '1519681393784-d120267933ba',
  sea: '1507525428034-b723cf961d3e',
  field: '1470252649378-9c29740c9fa8',
  forest: '1441974231531-c6227db76b6e',
  river: '1506744038136-46273834b3fb',
  snow: '1455156218388-5e61b526818b',
  madrid: '1539037116277-4db20889f2d4',
  paris: '1511739001486-6bfe10ce785f',
  venice: '1523906834658-6e24ef2386f9',
  kyoto: '1493976040374-85c8e12f0c0e',
  berlin: '1560969184-10fe8719e047',
  porto: '1555881400-74d7acaacd8b',
  coffees: '1509042239860-f550ce710b93',
  cityEvening: '1543783207-ec64e4d95325',
  towers: '1449157291145-7efd050a4d0e',
} as const;
type Photo = keyof typeof PHOTOS;
export const photoUrl = (name: Photo, width: number, height: number) => `https://images.unsplash.com/photo-${PHOTOS[name]}?auto=format&fit=crop&w=${width}&h=${height}&q=70`;

/**
 * Pictures made for Kopees, under the same license as this package (`scripts/template-art` draws
 * them). jsDelivr serves them from the repository, so a file that a template uses, or once
 * used, must keep its name: flows made from it still show it.
 */
export const artUrl = (file: string) => `https://cdn.jsdelivr.net/gh/kopees-org/kopees@main/packages/mcp/art/${file}`;

type PictureParts = Array<[id: string, name: string, file: string]>;
/** Our own pictures that also exist in parts, from back to front, so an interaction can move one of them. */
const VALLEY_PARTS: PictureParts = [['sky', 'Sky', 'valley-sky.webp'], ['sun', 'Sun', 'valley-sun.webp'], ['hills', 'Hills', 'valley-hills.webp']];
const VALLEY_NIGHT_PARTS: PictureParts = [['sky', 'Sky', 'valley-sky-night.webp'], ['sun', 'Moon', 'valley-sun-night.webp'], ['hills', 'Hills', 'valley-hills-night.webp']];
const PICTURE_PARTS: Record<string, PictureParts> = {
  'valley.webp': VALLEY_PARTS,
  'valley-night.webp': VALLEY_NIGHT_PARTS,
  // Flows made before the pictures were WebP.
  'valley.jpg': VALLEY_PARTS,
  'valley-night.jpg': VALLEY_NIGHT_PARTS,
};

/** The parts of one of our pictures, or undefined for a picture that has none. */
export function pictureParts(url: string | undefined): BackgroundLayer[] | undefined {
  const file = url?.startsWith(artUrl('')) ? url.slice(artUrl('').length) : '';
  return PICTURE_PARTS[file]?.map(([id, name, part]) => ({ id, name, url: artUrl(part) }));
}

/** A picture behind a whole screen in one color mode, and the colors that go with it. */
export interface Scene {
  file: string;
  /** Shown until the picture has loaded. Close to the color behind the words. */
  bg: string;
  ink: string;
  /** The main button's colors, where the look's own would get lost on the picture. */
  button?: string;
  buttonText?: string;
}

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;
export type Part = WithoutId<BlockInput>;
type Align = 'left' | 'center';

/** A screen's own background and the colors that go with it. */
export interface Paint {
  bg: string;
  ink: string;
  /** The color of the pattern behind it, if the screen has one. */
  pattern?: string;
  button?: string;
  buttonText?: string;
}

export interface Look {
  bg: string;
  surface: string;
  picked: string;
  border: string;
  button: string;
  buttonText: string;
  text: string;
  muted: string;
  accent: string;
}

function toTheme(look: Look, radius: number, cards: Theme['cardEffect'], font: Theme['font'], backStyle: Theme['backStyle']): Theme {
  return {
    background: look.bg,
    backgroundFill: { kind: 'solid', color: look.bg },
    surface: look.surface,
    surfaceActive: look.picked,
    border: look.border,
    primary: look.button,
    primaryText: look.buttonText,
    textPrimary: look.text,
    textSecondary: look.muted,
    accent: look.accent,
    radius,
    cardEffect: cards,
    ...(font ? { font } : null),
    ...(backStyle ? { backStyle } : null),
  };
}

export const title = (text: string, align: Align = 'left', fontSize = 28): Part => ({ type: 'heading', text, align, fontSize, fontWeight: '800', lineHeight: 1.16 });

type Option = [id: string, emoji: string, label: string, subtitle?: string];
const options = (list: Option[]) => list.map(([id, emoji, label, subtitle]) => ({ id, emoji, label, ...(subtitle ? { subtitle } : null) }));
export const pickOne = (answerKey: string, list: Option[]): Part => ({ type: 'quiz_single', answerKey, required: true, autoAdvance: false, options: options(list) });
const pickMany = (answerKey: string, list: Option[], maxSelect?: number): Part => ({
  type: 'quiz_multi', answerKey, minSelect: 1, ...(maxSelect ? { maxSelect } : null), options: options(list),
});

/** Very big words. Older SDKs show them at 44. */
export const poster = (value: string, size: number, { align = 'left', mark, markColor }: { align?: Align; mark?: string; markColor?: string } = {}): Part => ({
  type: 'heading', text: value, align, fontSize: Math.min(44, size), displaySize: size, fontWeight: '800', lineHeight: 1.04, ...(mark ? { highlight: mark, highlightColor: markColor } : null),
  layout: { animation: { entrance: 'fade', durationMs: 600, delayMs: 80 } },
});
export const lead = (value: string, align: Align = 'left'): Part => ({ type: 'subtext', text: value, align, fontSize: 18, fontWeight: '500', lineHeight: 1.4 });
export const big = (sticker: string, stickerSize: number, loop: 'none' | 'float' | 'wiggle' | 'pulse' = 'none'): Part => ({
  // Older SDKs show the media instead.
  type: 'media', media: { kind: 'icon3d', name: 'sparkle', size: 92 }, sticker, stickerSize, align: 'center',
  layout: { animation: { entrance: 'pop', durationMs: 520, easing: 'spring', loop } },
});
type Card = [sticker: string, title: string, description: string | undefined, color?: string];
export const cards = (display: 'grid' | 'carousel' | 'marquee' | 'columns', list: Card[]): Part => ({
  type: 'feature_list', display, items: list.map(([sticker, heading, description, color], i) => ({ id: `item_${i + 1}`, icon: '✦', sticker, title: heading, ...(description ? { description } : null), ...(color ? { color } : null) })),
});
/** Cards with a photo. The sticker shows in SDKs without photo cards. */
export const photoCards = (display: 'carousel' | 'marquee' | 'columns', list: Array<[photo: Photo, sticker: string, title: string, description: string, color: string]>): Part => ({
  type: 'feature_list', display,
  items: list.map(([photo, sticker, heading, description, color], i) => ({ id: `item_${i + 1}`, icon: '✦', sticker, photo: photoUrl(photo, display === 'carousel' ? 900 : 480, display === 'carousel' ? 700 : 340), title: heading, description, color })),
});
export type Pick = [id: string, art: string, label: string, subtitle?: string];
export const picks = (list: Pick[]) => list.map(([id, sticker, label, subtitle]) => ({ id, sticker, emoji: /^\w+$/.test(sticker) ? '•' : sticker, label, ...(subtitle ? { subtitle } : null) }));
export const tiles = (answerKey: string, list: Pick[]): Part => ({ type: 'quiz_single', display: 'tiles', answerKey, required: true, autoAdvance: false, options: picks(list) });
export const tilesMany = (answerKey: string, list: Pick[], maxSelect: number): Part => ({ type: 'quiz_multi', display: 'tiles', answerKey, minSelect: 1, maxSelect, options: picks(list) });
export const chips = (answerKey: string, list: Option[], maxSelect?: number): Part => ({ ...pickMany(answerKey, list, maxSelect), display: 'chips' }) as Part;
export const number = (answerKey: string, question: string, picker: Partial<NumberPicker>): Part => ({ type: 'text_input', answerKey, placeholder: question, required: false, picker });
export const reviews = (display: 'carousel' | 'marquee' | 'columns', headline: string, quotes: Array<[sticker: string, author: string, role: string, quote: string, color?: string]>): Part => ({
  type: 'social_proof', display, headline, sample: true, rating: 4.9, ratingCountLabel: 'Your app store rating',
  testimonials: quotes.map(([sticker, author, role, quote, color]) => ({ sticker, author, role, quote, ...(color ? { color } : null) })),
});
export const counting = (...steps: string[]): Part => ({ type: 'loader', display: 'percent', steps, durationMs: 3800, autoAdvance: true });

/** Stickers as [name, x, y, size, turn], in percent of the screen. */
type Spot = [sticker: string, x: number, y: number, size: number, rotate?: number, motion?: DecorItem['motion']];
export const around = (motion: ScreenDecor['motion'], spots: Spot[], more: Partial<Omit<ScreenDecor, 'items' | 'motion'>> = {}): Partial<ScreenDecor> => ({
  motion, ...more, items: spots.map(([sticker, x, y, size, rotate = 0, own], i) => ({ id: `s${i + 1}`, sticker, x, y, size, rotate, opacity: 100, ...(own ? { motion: own } : null) })),
});

export const ask = (permissionType: 'push' | 'location', allowLabel: string, skipLabel = 'Maybe later'): Part => ({ type: 'permission', permissionType, allowLabel, skipLabel });

export interface Step {
  id: string;
  /** Things that move. The scene is then drawn from its parts. */
  interactions?: InteractionInput[];
  name: string;
  cta?: string;
  /** Where the content sits. Questions start at the top, so the title doesn't move between them. */
  at?: 'top' | 'center' | 'bottom';
  motion?: 'slide_left' | 'slide_up' | 'fade' | 'scale';
  skip?: boolean;
  /** Extra rules before the default next step: [answer key, answer, step]. */
  when?: Array<[key: string, value: string, target: string, op?: 'eq' | 'contains']>;
  /** The default next step, if it isn't the one after this. */
  then?: string;
  /** One of the template's paints. Without one, the screen has the theme's background. */
  paint?: string;
  /** A photo behind the whole screen, how dark its shade is, and the color until it has loaded. */
  photo?: [name: Photo, shade: number, color: string];
  /** One of our own pictures behind the whole screen, for each color mode. */
  scene?: { light: Scene; dark: Scene; blur?: number; /** How dark the shade over it is, for screens with small words on it. */ shade?: number };
  decor?: Partial<ScreenDecor>;
  gap?: number;
  parts: Part[];
}

export interface Draft extends Omit<FlowTemplate, 'flow'> {
  light: Look;
  dark: Look;
  /** The look the flow starts with. */
  starts?: 'light' | 'dark';
  radius: number;
  cards?: Theme['cardEffect'];
  font?: Theme['font'];
  back?: Theme['backStyle'];
  paints?: Record<string, { light: Paint; dark: Paint }>;
  /** What the main button says when a step has no words of its own. */
  cta?: string;
  /** Corners of the main button. */
  pill?: number;
  steps: Step[];
}

export function toTemplate({ light, dark, starts = 'light', radius, cards = 'none', font, back, paints = {}, pill, cta = 'Continue', steps, ...about }: Draft): FlowTemplate {
  const themes = { light: toTheme(light, radius, cards, font, back), dark: toTheme(dark, radius, cards === 'drop_shadow' ? 'none' : cards, font, back) };
  /** The button's colors on a screen with its own background. Photos are dark, so they get the dark look's button. */
  const buttonOn = (step: Step, mode: 'light' | 'dark') => {
    const paint = step.paint ? paints[step.paint]?.[mode] : undefined;
    if (step.photo) return { backgroundColor: dark.button, textColor: dark.buttonText };
    const scene = step.scene?.[mode];
    if (scene?.button) return { backgroundColor: scene.button, textColor: scene.buttonText };
    return paint?.button ? { backgroundColor: paint.button, textColor: paint.buttonText } : undefined;
  };
  const painted = (step: Step, mode: 'light' | 'dark') => {
    const paint = step.paint ? paints[step.paint]?.[mode] : undefined;
    const button = { ...(pill === undefined ? null : { cornerRadius: pill, heightPx: 58, effect: 'none' as const }), ...buttonOn(step, mode) };
    return {
      ...(paint ? { backgroundFill: { kind: 'solid' as const, color: paint.bg }, inkColor: paint.ink } : null),
      ...(step.scene ? {
        backgroundFill: { kind: 'solid' as const, color: step.scene[mode].bg },
        backgroundMedia: { media: { kind: 'image_url' as const, url: artUrl(step.scene[mode].file), alt: '', cacheWithNextImage: false }, ...(step.interactions ? { layers: pictureParts(artUrl(step.scene[mode].file)) } : null), overlayOpacity: step.scene.shade ?? 0, blurPx: step.scene.blur ?? 0 },
        inkColor: step.scene[mode].ink,
      } : null),
      ...(step.photo ? { backgroundFill: { kind: 'solid' as const, color: step.photo[2] }, inkColor: '#FFFFFF' } : null),
      ...(step.decor ? { decor: { ...step.decor, ...(paint?.pattern ? { patternColor: paint.pattern } : null) } } : null),
      ...(Object.keys(button).length > 0 ? { ctaStyle: button } : null),
    };
  };
  const other = starts === 'light' ? 'dark' : 'light';
  const screens = steps.map((step, index): ScreenInput => {
    const moves = step.parts.some((p) => p.type === 'loader' || p.type === 'permission');
    return {
      id: step.id,
      name: step.name,
      showProgress: index > 0,
      showBack: index > 0 && !step.parts.some((p) => p.type === 'loader'),
      skipAllowed: step.skip ?? false,
      contentAlign: step.at ?? 'top',
      contentGap: step.gap ?? 14,
      ...painted(step, starts),
      ...(step.photo ? { backgroundMedia: { media: { kind: 'image_url', url: photoUrl(step.photo[0], 1080, 2100), alt: '', cacheWithNextImage: false }, overlayOpacity: step.photo[1] } } : null),
      ...(step.paint || step.scene ? { modes: { [other]: painted(step, other) } } : null),
      animation: { transition: step.motion ?? 'slide_left', durationMs: 420, easing: 'ease_out' },
      ctaLabel: step.cta ?? cta,
      // Loaders move on by themselves, and permission blocks have their own buttons.
      hideCta: moves,
      ...(step.interactions ? { interactions: step.interactions } : null),
      blocks: step.parts.map((part, i) => {
        const block = { ...part, id: `${step.id}_${i + 1}` } as BlockInput;
        const own = (mode: 'light' | 'dark') => buttonOn(step, mode);
        // This block has its own button, which needs the paint's colors too.
        if (block.type !== 'permission' || !own(starts)) return block;
        return { ...block, layout: own(starts), modes: { [other]: { layout: own(other) } } };
      }),
      next: [
        ...(step.when ?? []).map(([key, value, target, op = 'eq']) => ({ when: { key, op, value }, target })),
        { target: step.then ?? steps[index + 1]?.id ?? '__complete__' },
      ],
    };
  });
  return {
    ...about,
    flow: FlowSchema.parse({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: `tpl_${about.key}`,
      placement: `${about.key}_onboarding`,
      name: `${about.appName}: ${about.kind}`,
      theme: themes[starts],
      themes,
      entryScreenId: steps[0]!.id,
      screens,
    }),
  };
}

