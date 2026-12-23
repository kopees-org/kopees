import {
  CURRENT_SCHEMA_VERSION,
  FlowSchema,
  type BlockInput,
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
 * Rules for a template: no hosted files except the free photos in `PHOTOS`, and a color or shape
 * behind every photo, so the screen still works without one. No invented numbers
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
} as const;
type Photo = keyof typeof PHOTOS;
const photoUrl = (name: Photo, width: number, height: number) => `https://images.unsplash.com/photo-${PHOTOS[name]}?auto=format&fit=crop&w=${width}&h=${height}&q=70`;

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;
type Part = WithoutId<BlockInput>;
type Align = 'left' | 'center';

/** A screen's own background and the colors that go with it. */
interface Paint {
  bg: string;
  ink: string;
  /** The color of the pattern behind it, if the screen has one. */
  pattern?: string;
  button?: string;
  buttonText?: string;
}

interface Look {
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

const title = (text: string, align: Align = 'left', fontSize = 28): Part => ({ type: 'heading', text, align, fontSize, fontWeight: '800', lineHeight: 1.16 });

type Option = [id: string, emoji: string, label: string, subtitle?: string];
const options = (list: Option[]) => list.map(([id, emoji, label, subtitle]) => ({ id, emoji, label, ...(subtitle ? { subtitle } : null) }));
const pickOne = (answerKey: string, list: Option[]): Part => ({ type: 'quiz_single', answerKey, required: true, autoAdvance: false, options: options(list) });
const pickMany = (answerKey: string, list: Option[], maxSelect?: number): Part => ({
  type: 'quiz_multi', answerKey, minSelect: 1, ...(maxSelect ? { maxSelect } : null), options: options(list),
});

/** Very big words. Older SDKs show them at 44. */
const poster = (value: string, size: number, { align = 'left', mark, markColor }: { align?: Align; mark?: string; markColor?: string } = {}): Part => ({
  type: 'heading', text: value, align, fontSize: Math.min(44, size), displaySize: size, fontWeight: '800', lineHeight: 1.04, ...(mark ? { highlight: mark, highlightColor: markColor } : null),
  layout: { animation: { entrance: 'fade', durationMs: 600, delayMs: 80 } },
});
const lead = (value: string, align: Align = 'left'): Part => ({ type: 'subtext', text: value, align, fontSize: 18, fontWeight: '500', lineHeight: 1.4 });
const big = (sticker: string, stickerSize: number, loop: 'none' | 'float' | 'wiggle' | 'pulse' = 'none'): Part => ({
  // Older SDKs show the media instead.
  type: 'media', media: { kind: 'icon3d', name: 'sparkle', size: 92 }, sticker, stickerSize, align: 'center',
  layout: { animation: { entrance: 'pop', durationMs: 520, easing: 'spring', loop } },
});
type Card = [sticker: string, title: string, description: string | undefined, color?: string];
const cards = (display: 'grid' | 'carousel' | 'marquee' | 'columns', list: Card[]): Part => ({
  type: 'feature_list', display, items: list.map(([sticker, heading, description, color], i) => ({ id: `item_${i + 1}`, icon: '✦', sticker, title: heading, ...(description ? { description } : null), ...(color ? { color } : null) })),
});
/** Cards with a photo. The sticker shows in SDKs without photo cards. */
const photoCards = (display: 'carousel' | 'marquee' | 'columns', list: Array<[photo: Photo, sticker: string, title: string, description: string, color: string]>): Part => ({
  type: 'feature_list', display,
  items: list.map(([photo, sticker, heading, description, color], i) => ({ id: `item_${i + 1}`, icon: '✦', sticker, photo: photoUrl(photo, display === 'carousel' ? 900 : 480, display === 'carousel' ? 700 : 340), title: heading, description, color })),
});
type Pick = [id: string, art: string, label: string, subtitle?: string];
const picks = (list: Pick[]) => list.map(([id, sticker, label, subtitle]) => ({ id, sticker, emoji: /^\w+$/.test(sticker) ? '•' : sticker, label, ...(subtitle ? { subtitle } : null) }));
const tiles = (answerKey: string, list: Pick[]): Part => ({ type: 'quiz_single', display: 'tiles', answerKey, required: true, autoAdvance: false, options: picks(list) });
const tilesMany = (answerKey: string, list: Pick[], maxSelect: number): Part => ({ type: 'quiz_multi', display: 'tiles', answerKey, minSelect: 1, maxSelect, options: picks(list) });
const chips = (answerKey: string, list: Option[], maxSelect?: number): Part => ({ ...pickMany(answerKey, list, maxSelect), display: 'chips' }) as Part;
const number = (answerKey: string, question: string, picker: Partial<NumberPicker>): Part => ({ type: 'text_input', answerKey, placeholder: question, required: false, picker });
const reviews = (display: 'carousel' | 'marquee' | 'columns', headline: string, quotes: Array<[sticker: string, author: string, role: string, quote: string, color?: string]>): Part => ({
  type: 'social_proof', display, headline, sample: true, rating: 4.9, ratingCountLabel: 'Your app store rating',
  testimonials: quotes.map(([sticker, author, role, quote, color]) => ({ sticker, author, role, quote, ...(color ? { color } : null) })),
});
const counting = (...steps: string[]): Part => ({ type: 'loader', display: 'percent', steps, durationMs: 3800, autoAdvance: true });

/** Stickers as [name, x, y, size, turn], in percent of the screen. */
type Spot = [sticker: string, x: number, y: number, size: number, rotate?: number, motion?: DecorItem['motion']];
const around = (motion: ScreenDecor['motion'], spots: Spot[], more: Partial<Omit<ScreenDecor, 'items' | 'motion'>> = {}): Partial<ScreenDecor> => ({
  motion, ...more, items: spots.map(([sticker, x, y, size, rotate = 0, own], i) => ({ id: `s${i + 1}`, sticker, x, y, size, rotate, opacity: 100, ...(own ? { motion: own } : null) })),
});

const ask = (permissionType: 'push' | 'location', allowLabel: string, skipLabel = 'Maybe later'): Part => ({ type: 'permission', permissionType, allowLabel, skipLabel });

interface Step {
  id: string;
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
  decor?: Partial<ScreenDecor>;
  gap?: number;
  parts: Part[];
}

interface Draft extends Omit<FlowTemplate, 'flow'> {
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

function toTemplate({ light, dark, starts = 'light', radius, cards = 'none', font, back, paints = {}, pill, cta = 'Continue', steps, ...about }: Draft): FlowTemplate {
  const themes = { light: toTheme(light, radius, cards, font, back), dark: toTheme(dark, radius, cards === 'drop_shadow' ? 'none' : cards, font, back) };
  /** The button's colors on a screen with its own background. Photos are dark, so they get the dark look's button. */
  const buttonOn = (step: Step, mode: 'light' | 'dark') => {
    const paint = step.paint ? paints[step.paint]?.[mode] : undefined;
    if (step.photo) return { backgroundColor: dark.button, textColor: dark.buttonText };
    return paint?.button ? { backgroundColor: paint.button, textColor: paint.buttonText } : undefined;
  };
  const painted = (step: Step, mode: 'light' | 'dark') => {
    const paint = step.paint ? paints[step.paint]?.[mode] : undefined;
    const button = { ...(pill === undefined ? null : { cornerRadius: pill, heightPx: 58, effect: 'none' as const }), ...buttonOn(step, mode) };
    return {
      ...(paint ? { backgroundFill: { kind: 'solid' as const, color: paint.bg }, inkColor: paint.ink } : null),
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
      ...(step.paint ? { modes: { [other]: painted(step, other) } } : null),
      animation: { transition: step.motion ?? 'slide_left', durationMs: 420, easing: 'ease_out' },
      ctaLabel: step.cta ?? cta,
      // Loaders move on by themselves, and permission blocks have their own buttons.
      hideCta: moves,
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

const DRAFTS: Draft[] = [
  {
    key: 'nutrition',
    appName: 'Mealmoss',
    kind: 'Nutrition tracker',
    category: 'Health',
    description: 'Food rains into a bowl, then rulers for height and weight. Loud, friendly color blocks that make a food diary feel like fun.',
    highlights: ['Falling food', 'Height and weight rulers', 'Extra screen for muscle gain'],
    back: 'round',
    radius: 22,
    font: 'rounded',
    pill: 29,
    light: { bg: '#FFF7E8', surface: '#FFFFFF', picked: '#E8F8C4', border: '#EFE3CC', button: '#1C2B0A', buttonText: '#FFFFFF', text: '#1C2B0A', muted: '#5A6547', accent: '#B83A10' },
    dark: { bg: '#141A0C', surface: '#222B16', picked: '#36491A', border: '#36422A', button: '#C7F05A', buttonText: '#1C2B0A', text: '#F6FBE9', muted: '#B4C09F', accent: '#FFB08F' },
    paints: {
      lime: { light: { bg: '#C7F05A', ink: '#1C2B0A', pattern: '#D8FA7E' }, dark: { bg: '#24380D', ink: '#EFFFD0', pattern: '#2D4611' } },
      sun: { light: { bg: '#FFD84D', ink: '#2E2300', pattern: '#FFE37A' }, dark: { bg: '#3A2D05', ink: '#FFF1BF', pattern: '#483809' } },
      sky: { light: { bg: '#A9DDFF', ink: '#06283D', pattern: '#C4E8FF' }, dark: { bg: '#0C2C42', ink: '#DDF2FF', pattern: '#113852' } },
      peach: { light: { bg: '#FF8F6B', ink: '#2F0D02', pattern: '#FFA283' }, dark: { bg: '#4A1C0C', ink: '#FFE3D8', pattern: '#5A2613' } },
    },
    steps: [
      {
        id: 'welcome', name: 'Welcome', cta: 'Fill my bowl', at: 'bottom', motion: 'fade', paint: 'lime', gap: 12,
        decor: around('fall', [
          ['avocado', 18, 4, 88], ['strawberry', 50, 22, 74], ['egg', 80, 40, 92], ['carrot', 34, 58, 84], ['tomato', 66, 76, 72], ['orange', 14, 88, 78], ['broccoli', 86, 96, 82], ['lemon', 48, 90, 66],
          ['bowl', 50, 52, 300, 0, 'still'],
        ], { pattern: 'sunburst', area: 50, speed: 0.7 }),
        parts: [poster('Eat well. Skip the math.', 54, { mark: 'Skip the math.', markColor: '#FFFFFF' }), lead('A food diary that takes seconds and never tells you off.')],
      },
      {
        id: 'snap', name: 'How it works', cta: 'Looks easy', paint: 'sun', at: 'top', gap: 16,
        decor: around('still', [['phone_food', 50, 66, 390, -7], ['sparkle', 17, 45, 58, 10, 'float'], ['sparkle', 85, 80, 46, -10, 'float'], ['egg', 86, 50, 78, 14], ['toast', 13, 74, 82, -12]], { pattern: 'rings' }),
        parts: [poster('Snap it. Eat it. Done.', 46, { align: 'center' }), lead('One photo is a whole diary entry.', 'center')],
      },
      {
        id: 'goal', name: 'Main goal', gap: 18,
        parts: [title('What are you hungry for?', 'left', 34), tiles('goal', [['lighter', 'carrot', 'Feel lighter', 'Lose weight slowly'], ['steady', 'avocado', 'Stay steady', 'Keep my weight'], ['stronger', 'egg', 'Get stronger', 'Build muscle'], ['aware', 'bowl', 'Just look', 'See what I eat']])],
        when: [['goal', 'stronger', 'protein']], then: 'height',
      },
      {
        id: 'protein', name: 'Protein ideas', cta: 'Got it', paint: 'peach', motion: 'slide_up', at: 'center', gap: 20,
        parts: [title('Muscle likes a little protein all day', 'center', 32), photoCards('carousel', [['eggToast', 'egg', 'Morning', 'Eggs, yogurt or tofu on toast.', '#FFE37A'], ['salmonBowl', 'bowl', 'Midday', 'Beans, chicken or fish in a bowl.', '#D8FA7E'], ['tomatoSoup', 'pot', 'Evening', 'A thick soup with lentils or beans.', '#C4E8FF']])],
      },
      {
        id: 'height', name: 'Height', paint: 'sky', gap: 18, decor: { pattern: 'hills' },
        parts: [title('How tall are you?', 'center', 34), number('height', 'Height', { style: 'tall_ruler', min: 120, max: 220, step: 1, initial: 168, unit: 'cm', altUnit: 'ft_in', stickers: ['person'] })],
      },
      {
        id: 'weight', name: 'Weight', paint: 'peach', gap: 26, at: 'center', decor: around('still', [['tomato', 15, 17, 74, -14], ['lemon', 86, 14, 70, 12], ['mushroom', 84, 82, 78, 10], ['chili', 14, 80, 78, -8]], { pattern: 'blobs' }),
        parts: [title('And your weight today?', 'center', 34), lead('Only you see this.', 'center'), number('weight', 'Weight', { style: 'ruler', min: 35, max: 200, step: 0.5, initial: 70, unit: 'kg', altUnit: 'lb' })],
      },
      {
        id: 'hurdles', name: 'What gets in the way', gap: 18, decor: around('still', [['toast', 82, 74, 132, 14], ['strawberry', 26, 78, 104, -14]]),
        parts: [title('What usually gets in the way?', 'left', 34), chips('hurdles', [['time', '⏰', 'No time to cook'], ['evening', '🌙', 'Evening snacks'], ['out', '🥡', 'Eating out'], ['logging', '📝', 'Writing it all down'], ['sweet', '🍩', 'Sweet tooth'], ['portions', '🍽️', 'Big portions']])],
      },
      {
        id: 'loved', name: 'Reviews', cta: 'I’m in', paint: 'sun', gap: 18, at: 'center',
        parts: [reviews('columns', 'Loved at the table', [['strawberry', 'Sample: Mia', 'Your customer', 'I finally stopped counting and started noticing what I eat.'], ['avocado', 'Sample: Jonas', 'Your customer', 'Takes me three seconds at lunch.', '#C7F05A'], ['toast', 'Sample: Priya', 'Your customer', 'The first food app that didn’t make me feel bad about toast.', '#FF8F6B'], ['egg', 'Sample: Leo', 'Your customer', 'My whole family uses it now.']])],
      },
      {
        id: 'building', name: 'Making the plan', motion: 'scale', at: 'center', paint: 'lime',
        decor: around('rise', [['carrot', 12, 10, 72], ['egg', 88, 24, 78], ['tomato', 22, 40, 62], ['broccoli', 80, 58, 76], ['orange', 10, 72, 66], ['strawberry', 90, 88, 66]], { pattern: 'sunburst', speed: 0.8 }),
        parts: [counting('Your goal: {{answers.goal.label | eat well}}', 'Washing the vegetables', 'Setting the table')],
      },
      { id: 'reminders', name: 'Meal reminders', at: 'center', paint: 'sky', decor: { pattern: 'blobs' }, parts: [big('bell', 190, 'wiggle'), title('A nudge at mealtimes?', 'center', 34), lead('One quiet reminder per meal. Nothing else.', 'center'), ask('push', 'Remind me')] },
      {
        id: 'ready', name: 'Plan ready', cta: 'Log my first meal', motion: 'slide_up', at: 'center', gap: 18,
        parts: [title('Your table is set', 'left', 40), cards('grid', [['bowl', '{{answers.goal.label | Eat well}}', 'Your goal. We build every tip around it.', '#C7F05A'], ['phone_food', 'Snap a meal', 'A photo is enough.', '#FFD84D'], ['sprout', 'Small steps', 'One idea a day.', '#A9DDFF']])],
      },
    ],
  },
  {
    key: 'fitness',
    appName: 'Liftlane',
    kind: 'Workout planner',
    category: 'Health',
    description: 'Poster-sized words, acid lime and stickers you can throw around. People who train at home get an extra question about their equipment.',
    highlights: ['Stickers you can drag', 'Drifting workout cards', 'Home equipment branch'],
    starts: 'dark',
    back: 'chevron',
    radius: 14,
    font: 'condensed',
    cta: 'NEXT',
    pill: 12,
    light: { bg: '#F4F4EF', surface: '#FFFFFF', picked: '#EAFFB0', border: '#DADACF', button: '#0D0F0A', buttonText: '#D6FF3D', text: '#0D0F0A', muted: '#565A4E', accent: '#C2320F' },
    dark: { bg: '#0B0C0A', surface: '#1A1C18', picked: '#33400F', border: '#30332B', button: '#D6FF3D', buttonText: '#0D0F0A', text: '#FAFBF5', muted: '#AEB3A3', accent: '#D6FF3D' },
    paints: {
      acid: { light: { bg: '#D6FF3D', ink: '#0D0F0A', pattern: '#C8F22A', button: '#0D0F0A', buttonText: '#D6FF3D' }, dark: { bg: '#D6FF3D', ink: '#0D0F0A', pattern: '#C8F22A', button: '#0D0F0A', buttonText: '#D6FF3D' } },
      heat: { light: { bg: '#FF5A36', ink: '#180502', pattern: '#FF6E4D', button: '#180502', buttonText: '#FFFFFF' }, dark: { bg: '#FF5A36', ink: '#180502', pattern: '#FF6E4D', button: '#180502', buttonText: '#FFFFFF' } },
    },
    steps: [
      {
        id: 'welcome', name: 'Welcome', cta: 'BUILD MY WEEK', at: 'bottom', motion: 'fade', paint: 'acid', gap: 8,
        decor: around('still', [['dumbbell', 52, 27, 300, -24], ['bolt', 88, 40, 84, 12, 'float'], ['timer', 15, 41, 88, -12], ['medal', 84, 13, 88, 10], ['bottle', 15, 14, 84, -10]], { pattern: 'stripes', playful: true }),
        parts: [poster('NO MORE GUESS WORK.', 82), lead('Go on, throw the stickers around. Then let’s lift.')],
      },
      {
        id: 'moves', name: 'What you get', cta: 'SHOW ME MINE', at: 'center', gap: 22,
        parts: [poster('A NEW MIX EVERY WEEK', 54), cards('marquee', [['dumbbell', 'Push', 'Chest and arms', '#D6FF3D'], ['kettlebell', 'Swing', 'Hips and back', '#FF8A6E'], ['timer', 'Intervals', 'Short and sharp', '#A9DDFF'], ['bolt', 'Power', 'Jump and sprint', '#FFFFFF'], ['bottle', 'Recover', 'Slow and easy', '#CDBBFF'], ['flame', 'Finisher', 'Last one, promise', '#FFD84D']]), lead('Every session is picked for you, so you just turn up.')],
      },
      {
        id: 'goal', name: 'Goal', gap: 18,
        parts: [poster('WHAT ARE WE TRAINING FOR?', 44), tiles('goal', [['strong', 'dumbbell', 'Get strong'], ['muscle', 'kettlebell', 'Build muscle'], ['energy', 'bolt', 'More energy'], ['event', 'medal', 'Finish a race']])],
      },
      {
        id: 'weight', name: 'Body weight', paint: 'heat', at: 'center', gap: 28, decor: { pattern: 'stripes' },
        parts: [poster('WEIGH IN', 72, { align: 'center' }), lead('Sets your starting loads. Drag the ruler.', 'center'), number('weight', 'Body weight', { style: 'ruler', min: 40, max: 180, step: 0.5, initial: 75, unit: 'kg', altUnit: 'lb' })],
      },
      {
        id: 'days', name: 'Days a week', paint: 'acid', at: 'center', gap: 20, decor: { pattern: 'stripes' },
        parts: [poster('DAYS A WEEK?', 60, { align: 'center' }), number('days', 'Training days a week', { style: 'slider', min: 1, max: 6, step: 1, initial: 3, unit: 'days', stickers: ['sprout', 'bottle', 'dumbbell', 'kettlebell', 'bolt', 'flame'], minLabel: 'Easy does it', maxLabel: 'All in' })],
      },
      {
        id: 'place', name: 'Where', gap: 18,
        parts: [poster('WHERE DO YOU TRAIN?', 44), tiles('place', [['gym', 'dumbbell', 'At a gym'], ['home', 'house', 'At home'], ['outside', 'tree', 'Outside'], ['mix', 'globe', 'All over']])],
        when: [['place', 'home', 'gear']], then: 'loved',
      },
      { id: 'gear', name: 'Home equipment', motion: 'slide_up', gap: 18, decor: around('still', [['kettlebell', 74, 72, 190, 14], ['dumbbell', 26, 80, 140, -18]]), parts: [poster('WHAT’S LYING AROUND?', 44), chips('gear', [['none', '🙌', 'Just me'], ['bands', '🎗️', 'Bands'], ['dumbbells', '🏋️', 'Dumbbells'], ['kettlebell', '🔔', 'Kettlebell'], ['bar', '🚪', 'Pull-up bar'], ['mat', '🧘', 'A mat']])] },
      {
        id: 'loved', name: 'Reviews', cta: 'I’M IN', paint: 'heat', at: 'center', gap: 18,
        parts: [reviews('carousel', 'THEY STARTED TOO', [['bolt', 'Sample: Dana', 'Your customer', 'I stopped wandering around the gym. I just open it and go.', '#D6FF3D'], ['medal', 'Sample: Marcus', 'Your customer', 'My first race, after years of saying next year.', '#FFFFFF'], ['flame', 'Sample: Aiko', 'Your customer', 'Three days a week and I haven’t skipped one yet.', '#FFD84D']])],
      },
      { id: 'building', name: 'Building the week', at: 'center', motion: 'scale', decor: around('rise', [['bolt', 12, 12, 66], ['bolt', 88, 40, 80], ['bolt', 24, 70, 54], ['bolt', 78, 90, 62]], { speed: 1.1 }), parts: [counting('Goal: {{answers.goal.label | get strong}}', 'Place: {{answers.place.label | anywhere}}', 'Loading the bar')] },
      { id: 'reminders', name: 'Workout reminders', at: 'bottom', photo: ['road', 58, '#2A2326'], parts: [poster('DON’T LET ME SKIP', 72), lead('We’ll nudge you before each workout.'), ask('push', 'NUDGE ME')] },
      {
        id: 'ready', name: 'Week ready', cta: 'START WORKOUT ONE', motion: 'slide_up', at: 'bottom', photo: ['dumbbells', 55, '#191A1A'], gap: 18,
        parts: [poster('YOUR WEEK IS LOADED', 56), cards('grid', [['dumbbell', '{{answers.goal.label | Get strong}}', '{{answers.days | 3}} days a week, picked for you.', '#D6FF3D'], ['timer', 'Rest days', 'Already in the plan.', '#A9DDFF'], ['trophy', 'First win', 'One short workout.', '#FFD84D']])],
      },
    ],
  },
  {
    key: 'sleep',
    appName: 'Lullmere',
    kind: 'Sleep and calm',
    category: 'Health',
    description: 'Goes from night to morning: a sleepy moon at the start, a sunrise at the end. Soft serif letters and slow clouds.',
    highlights: ['Night turns to morning', 'Hours of sleep slider', 'Extra screen for a busy mind'],
    starts: 'dark',
    back: 'round',
    radius: 24,
    font: 'serif',
    pill: 29,
    light: { bg: '#F1EDFF', surface: '#FFFFFF', picked: '#E2DAFF', border: '#D9D1F2', button: '#35297F', buttonText: '#FFFFFF', text: '#1D1746', muted: '#5C5683', accent: '#5A45C2' },
    dark: { bg: '#14113A', surface: '#231F56', picked: '#3C3585', border: '#3A3573', button: '#FFE08A', buttonText: '#1D1746', text: '#F6F2FF', muted: '#BDB5E6', accent: '#FFE08A' },
    paints: {
      night: { light: { bg: '#231C63', ink: '#F6F2FF', pattern: '#352C85', button: '#FFE08A', buttonText: '#1D1746' }, dark: { bg: '#120F36', ink: '#F6F2FF', pattern: '#25205F', button: '#FFE08A', buttonText: '#1D1746' } },
      dusk: { light: { bg: '#C9BBFF', ink: '#1D1746', pattern: '#D9CEFF' }, dark: { bg: '#3A2F8F', ink: '#F6F2FF', pattern: '#463AA6' } },
      dawn: { light: { bg: '#FFC48A', ink: '#3A1705', pattern: '#FFDD9E', button: '#3A1705', buttonText: '#FFFFFF' }, dark: { bg: '#FFB67A', ink: '#3A1705', pattern: '#FFD08C', button: '#3A1705', buttonText: '#FFFFFF' } },
    },
    steps: [
      {
        id: 'welcome', name: 'Welcome', cta: 'Dim the lights', at: 'bottom', motion: 'fade', paint: 'night', gap: 14,
        decor: around('still', [['moon', 50, 29, 250, -8], ['zzz', 80, 15, 104, 8, 'float'], ['cloud', 22, 42, 150, 0, 'float'], ['cloud', 80, 45, 116, 0, 'float'], ['star', 17, 15, 54, -12], ['sparkle', 40, 9, 30], ['sparkle', 90, 32, 26]], { pattern: 'hills', speed: 0.6 }),
        parts: [poster('Tonight, let the day go.', 50, { align: 'center' }), lead('Slow stories and quiet sounds, made for heavy eyelids.', 'center')],
      },
      { id: 'trouble', name: 'What keeps you up', gap: 20, parts: [title('What keeps you up?', 'left', 36), tiles('trouble', [['thoughts', 'speech', 'A busy mind'], ['noise', 'bell', 'Noise'], ['screen', 'window', 'My screens'], ['wake', 'timer', 'Waking at night']])], when: [['trouble', 'thoughts', 'breathe']], then: 'hours' },
      { id: 'breathe', name: 'Breathing pause', cta: 'I feel lighter', at: 'center', motion: 'fade', paint: 'dusk', gap: 20, decor: { pattern: 'rings' }, parts: [big('cloud', 230, 'pulse'), title('Breathe with the cloud', 'center', 36), lead('In as it grows, out as it shrinks. Three times is enough.', 'center')] },
      {
        id: 'hours', name: 'Hours of sleep', at: 'center', gap: 24, paint: 'night', decor: { pattern: 'hills', ...around('still', [['sparkle', 14, 17, 28], ['sparkle', 86, 13, 34], ['sparkle', 80, 82, 24]], { speed: 0.5 }) },
        parts: [title('How long do you sleep now?', 'center', 34), number('hours', 'Hours of sleep', { style: 'slider', min: 3, max: 10, step: 0.5, initial: 6.5, unit: 'hours', stickers: ['coffee', 'zzz', 'moon', 'cloud', 'sun'], minLabel: 'Barely', maxLabel: 'Like a bear' })],
      },
      {
        id: 'sounds', name: 'Sounds', cta: 'I want these', at: 'center', gap: 24,
        parts: [title('Fall asleep to something kind', 'center', 36), photoCards('marquee', [['sea', '🌊', 'Low tide', 'Waves far away', '#A6E9E0'], ['field', '🦗', 'Summer field', 'Crickets, no wind', '#FFD9A8'], ['forest', '🌲', 'Deep forest', 'Birds, then none', '#D6EFA5'], ['river', '🏞️', 'Slow river', 'Water over stones', '#FFCDBF'], ['snow', '❄️', 'First snow', 'Almost nothing', '#C9DDF7'], ['nightSky', '✨', 'Mountain night', 'One owl, far off', '#D9CEFF']])],
      },
      { id: 'loved', name: 'Reviews', cta: 'Good night', at: 'center', paint: 'dusk', gap: 18, decor: { pattern: 'blobs' }, parts: [reviews('carousel', 'Sleeping at last', [['moon', 'Sample: Noor', 'Your customer', 'I have never heard the end of a story. That’s the point.', '#FFE08A'], ['cloud', 'Sample: Tom', 'Your customer', 'My phone finally helps me put my phone down.', '#FFFFFF'], ['star', 'Sample: Elif', 'Your customer', 'Even the kids ask for the slow river.', '#A6E9E0']])] },
      { id: 'reminders', name: 'Bedtime reminder', at: 'bottom', photo: ['nightSky', 45, '#141B33'], parts: [title('A soft bell at bedtime?', 'center', 34), lead('One quiet reminder to start winding down.', 'center'), ask('push', 'Ring softly', 'I’ll remember')] },
      { id: 'ready', name: 'Good morning', cta: 'Start tonight', at: 'bottom', motion: 'fade', paint: 'dawn', gap: 14, decor: around('still', [['sun', 50, 34, 290], ['cloud', 16, 50, 150, 0, 'float'], ['cloud', 86, 47, 130, 0, 'float']], { pattern: 'sunburst', speed: 0.6 }), parts: [poster('Tomorrow starts tonight.', 48, { align: 'center' }), lead('Your first wind-down is ready. We start with: {{answers.trouble.label | a calmer evening}}.', 'center')] },
    ],
  },
  {
    key: 'finance',
    appName: 'Pennyfold',
    kind: 'Budgeting',
    category: 'Money',
    description: 'Coins drop into a jar on ledger paper. Typewriter numbers and a slider that turns a coin into a full piggy bank.',
    highlights: ['Coins fall into a jar', 'Saving slider', 'Extra screen for debt'],
    back: 'chevron',
    radius: 10,
    font: 'mono',
    pill: 10,
    light: { bg: '#F7F6F0', surface: '#FFFFFF', picked: '#D5F3E1', border: '#DBD9CC', button: '#06402B', buttonText: '#FFFFFF', text: '#0B2219', muted: '#52635A', accent: '#0A6B47' },
    dark: { bg: '#0A1812', surface: '#13271E', picked: '#1D4A35', border: '#264336', button: '#5DEBA6', buttonText: '#04200F', text: '#EEFBF4', muted: '#A2C2B2', accent: '#5DEBA6' },
    paints: {
      ledger: { light: { bg: '#F7F6F0', ink: '#0B2219', pattern: '#E1DFD0' }, dark: { bg: '#0A1812', ink: '#EEFBF4', pattern: '#173024' } },
      mint: { light: { bg: '#8FE9BC', ink: '#04301E', pattern: '#A5F0CA' }, dark: { bg: '#0B3D2A', ink: '#DFFBEC', pattern: '#0F4A33' } },
      pine: { light: { bg: '#06402B', ink: '#E5FBEF', pattern: '#0A4D35', button: '#FFD257', buttonText: '#04200F' }, dark: { bg: '#06402B', ink: '#E5FBEF', pattern: '#0A4D35', button: '#FFD257', buttonText: '#04200F' } },
    },
    steps: [
      {
        id: 'welcome', name: 'Welcome', cta: 'Open the jar', at: 'bottom', motion: 'fade', paint: 'mint', gap: 12,
        decor: around('fall', [['coin', 30, 10, 64], ['coin', 62, 34, 78], ['coin', 44, 58, 58], ['banknote', 72, 78, 96], ['coin', 54, 92, 70], ['jar', 50, 40, 300, 0, 'still']], { pattern: 'grid', area: 46, speed: 0.7 }),
        parts: [poster('Know where it goes.', 44), lead('Every coin gets a job. You keep the boss’s chair.')],
      },
      { id: 'goal', name: 'Goal', gap: 14, paint: 'ledger', decor: { pattern: 'grid' }, parts: [title('What’s the money for?', 'left', 30), pickOne('goal', [['cushion', '🛟', 'A rainy-day cushion'], ['trip', '🏝️', 'A big trip'], ['home', '🏡', 'A place of my own'], ['debt', '⛓️', 'Getting out of debt']])], when: [['goal', 'debt', 'debt']], then: 'amount' },
      { id: 'debt', name: 'Debt plan', cta: 'That’s doable', at: 'center', motion: 'slide_up', paint: 'pine', gap: 20, parts: [title('One debt at a time', 'left', 34), cards('grid', [['chart', 'List them all', 'Smallest first. Seeing it helps.', '#FFFFFF'], ['check', 'Clear one', 'Then tick it off, loudly.', '#8FE9BC'], ['sprout', 'Roll it on', 'Put that money on the next.', '#FFD257']])] },
      {
        id: 'amount', name: 'Monthly amount', at: 'center', gap: 22, paint: 'ledger', decor: { pattern: 'grid' },
        parts: [title('What could you set aside each month?', 'center', 28), number('amount', 'Amount to set aside each month', { style: 'slider', min: 0, max: 1000, step: 10, initial: 120, unit: 'a month', stickers: ['coin', 'coins', 'jar', 'banknote', 'piggy'], minLabel: 'A coffee', maxLabel: 'A lot' })],
      },
      { id: 'leaks', name: 'Where it leaks', gap: 18, parts: [title('Where does it slip away?', 'left', 30), chips('leaks', [['food', '🥡', 'Takeaway'], ['subs', '📺', 'Apps I forgot'], ['shop', '🛍️', 'Late-night shopping'], ['bills', '💡', 'Bills'], ['kids', '🧸', 'The kids'], ['fun', '🎟️', 'Going out'], ['mystery', '🕳️', 'No idea']])], decor: around('still', [['card', 72, 74, 190, 8], ['banknote', 24, 82, 130, -10]]) },
      { id: 'loved', name: 'Reviews', cta: 'Count me in', at: 'center', paint: 'mint', gap: 18, decor: { pattern: 'grid' }, parts: [reviews('marquee', 'Pockets that listen', [['piggy', 'Sample: Rosa', 'Your customer', 'I found out what I spend on lunch. I now own a lunchbox.', '#FFFFFF'], ['coins', 'Sample: Ben', 'Your customer', 'We stopped arguing about money. We argue about curtains.', '#FFD257'], ['jar', 'Sample: Amara', 'Your customer', 'The jar filled up before I noticed.', '#FFFFFF'], ['chart', 'Sample: Theo', 'Your customer', 'It’s the only chart I like looking at.', '#D9CEFF']])] },
      { id: 'building', name: 'Making the budget', at: 'center', motion: 'scale', paint: 'pine', decor: around('fall', [['coin', 12, 8, 54], ['coin', 86, 30, 66], ['coin', 28, 54, 46], ['coin', 74, 78, 58], ['coin', 50, 96, 50]], { speed: 0.8 }), parts: [counting('Goal: {{answers.goal.label | a cushion}}', 'Setting aside {{answers.amount | a little}} a month', 'Balancing the books')] },
      { id: 'ready', name: 'Budget ready', cta: 'See my plan', at: 'center', motion: 'slide_up', gap: 18, paint: 'ledger', decor: { pattern: 'grid' }, parts: [big('piggy', 170), title('Your first plan is ready', 'center', 32), cards('grid', [['jar', '{{answers.amount | A little}} a month', 'For: {{answers.goal.label | a rainy day}}', '#8FE9BC'], ['calendar', 'Weekly check', 'Two minutes', '#FFD257'], ['check', 'No blame', 'Ever', '#D9CEFF']])] },
    ],
  },
  {
    key: 'language',
    appName: 'Lingolark',
    kind: 'Language learning',
    category: 'Learning',
    description: 'A fox you can poke, greetings that drift past and a chess-board sky. Made to feel like a game from the first tap.',
    highlights: ['Mascot people can drag', 'Drifting greetings', 'Minutes a day slider'],
    back: 'round',
    radius: 20,
    font: 'rounded',
    pill: 18,
    cards: 'none',
    light: { bg: '#FFFFFF', surface: '#EFF7FF', picked: '#D3EBFF', border: '#C9DFF3', button: '#0B5FA5', buttonText: '#FFFFFF', text: '#0B2740', muted: '#48637A', accent: '#0A63AB' },
    dark: { bg: '#0B2238', surface: '#143350', picked: '#1D527E', border: '#2B5078', button: '#FFD54A', buttonText: '#2B2000', text: '#F1F8FF', muted: '#AFCAE0', accent: '#FFD54A' },
    paints: {
      sky: { light: { bg: '#5CC4FF', ink: '#04263F', pattern: '#74CEFF', button: '#04263F', buttonText: '#FFFFFF' }, dark: { bg: '#0F4C7A', ink: '#EAF6FF', pattern: '#13568A', button: '#FFD54A', buttonText: '#2B2000' } },
      corn: { light: { bg: '#FFD54A', ink: '#2B2000', pattern: '#FFDE70', button: '#2B2000', buttonText: '#FFD54A' }, dark: { bg: '#FFD54A', ink: '#2B2000', pattern: '#FFDE70', button: '#2B2000', buttonText: '#FFD54A' } },
      grass: { light: { bg: '#7DDB8A', ink: '#07300F', pattern: '#92E39D', button: '#07300F', buttonText: '#FFFFFF' }, dark: { bg: '#17562A', ink: '#E6FBE9', pattern: '#1D6332', button: '#FFD54A', buttonText: '#2B2000' } },
    },
    steps: [
      {
        id: 'welcome', name: 'Welcome', cta: 'Hello, Fox', at: 'bottom', motion: 'fade', paint: 'sky', gap: 10,
        decor: around('still', [['fox', 50, 34, 270], ['speech', 82, 13, 104, 8, 'float'], ['speech_pink', 17, 16, 92, -8, 'float'], ['globe', 13, 47, 74], ['star', 88, 48, 66, 12]], { pattern: 'checker', playful: true }),
        parts: [poster('Talk like you live there.', 52, { align: 'center' }), lead('Short lessons with a very chatty fox. Go on, poke it.', 'center')],
      },
      { id: 'greetings', name: 'Greetings', cta: 'I want to answer', at: 'center', gap: 24, paint: 'corn', parts: [poster('One word opens the door.', 42, { align: 'center' }), photoCards('marquee', [['madrid', '👋', '¡Hola!', 'Spanish', '#FFFFFF'], ['paris', '🥐', 'Bonjour', 'French', '#A9DDFF'], ['venice', '🍋', 'Ciao', 'Italian', '#B8F0C0'], ['kyoto', '🌸', 'こんにちは', 'Japanese', '#FFC4DA'], ['berlin', '🥨', 'Hallo', 'German', '#FFFFFF'], ['porto', '☀️', 'Olá', 'Portuguese', '#D9CEFF']])] },
      { id: 'language', name: 'Language', gap: 18, parts: [title('Who will you talk to first?', 'left', 32), tiles('language', [['es', '🇪🇸', 'Spanish'], ['fr', '🇫🇷', 'French'], ['ja', '🇯🇵', 'Japanese'], ['it', '🇮🇹', 'Italian']])] },
      { id: 'level', name: 'Level', gap: 14, parts: [title('How much {{answers.language.label | of it}} do you know?', 'left', 30), pickOne('level', [['zero', '🐣', 'Nothing yet'], ['words', '🐤', 'A few words'], ['chat', '🦜', 'I can have a simple chat'], ['good', '🦅', 'Quite a lot']])], when: [['level', 'zero', 'first_word']], then: 'pace' },
      { id: 'first_word', name: 'Start from zero', cta: 'I can do that', motion: 'slide_up', at: 'center', paint: 'grass', gap: 20, decor: { pattern: 'blobs' }, parts: [title('Zero is a great place to start', 'center', 34), cards('carousel', [['speech', 'Today: hello', 'You already know how to wave.', '#FFFFFF'], ['coffee', 'Tomorrow: one coffee', 'Please and thank you included.', '#FFD54A'], ['smiley', 'Friday: small talk', 'The weather works everywhere.', '#A9DDFF']])] },
      { id: 'pace', name: 'Daily goal', at: 'center', gap: 22, paint: 'sky', decor: { pattern: 'checker' }, parts: [title('How long each day?', 'center', 34), number('pace', 'Minutes a day', { style: 'slider', min: 5, max: 30, step: 5, initial: 10, unit: 'minutes', stickers: ['coffee', 'book', 'bolt', 'rocket'], minLabel: 'One coffee', maxLabel: 'Full rocket' })] },
      { id: 'loved', name: 'Reviews', cta: 'My turn', at: 'center', paint: 'corn', gap: 18, parts: [reviews('columns', 'They talk back now', [['fox', 'Sample: Hana', 'Your customer', 'I ordered lunch and got lunch.'], ['globe', 'Sample: Marc', 'Your customer', 'My grandmother cried. Good crying.', '#A9DDFF'], ['book', 'Sample: Ivy', 'Your customer', 'Ten minutes on the bus is all it takes.', '#B8F0C0'], ['speech_pink', 'Sample: Omar', 'Your customer', 'The fox is judging me, kindly.']])] },
      { id: 'reminder', name: 'Practice reminder', at: 'center', gap: 16, parts: [big('fox', 190, 'wiggle'), title('Can Fox call you to practice?', 'center', 32), lead('Once a day, at a time you choose.', 'center'), ask('push', 'Yes, call me')] },
      { id: 'ready', name: 'First lesson ready', cta: 'Start lesson 1', motion: 'scale', at: 'bottom', paint: 'grass', gap: 10, decor: around('fall', [['star', 16, 8, 54], ['star', 80, 26, 66], ['heart', 34, 48, 46], ['star', 60, 66, 50], ['heart', 88, 84, 52], ['fox', 50, 40, 240, 0, 'still']], { pattern: 'sunburst', area: 58, speed: 0.7 }), parts: [poster('{{answers.language.label | Lesson one}}, here you come.', 46, { align: 'center' }), lead('{{answers.pace | 10}} minutes a day. The first lesson takes three.', 'center')] },
    ],
  },
  {
    key: 'habits',
    appName: 'Steadfern',
    kind: 'Habits and focus',
    category: 'Lifestyle',
    description: 'Clay, leaves and a potted sprout that keeps growing. People pick up to three habits and how many minutes each gets.',
    highlights: ['Uses their name', 'Growing plant slider', 'Pick up to three'],
    radius: 26,
    pill: 29,
    light: { bg: '#FBF3EA', surface: '#FFFFFF', picked: '#DDEFD6', border: '#EADCCB', button: '#23452E', buttonText: '#FFFFFF', text: '#24301F', muted: '#5F6654', accent: '#A53F16' },
    dark: { bg: '#1A1F17', surface: '#283024', picked: '#32492E', border: '#3D4937', button: '#F3A27C', buttonText: '#2E1005', text: '#F6F5EA', muted: '#B9C2AC', accent: '#F3A27C' },
    paints: {
      clay: { light: { bg: '#EB8258', ink: '#2B0E03', pattern: '#F09A75' }, dark: { bg: '#5C2810', ink: '#FFE9DE', pattern: '#6E3318' } },
      moss: { light: { bg: '#B7D7A3', ink: '#142A12', pattern: '#C8E2B8' }, dark: { bg: '#24432A', ink: '#E9F7E1', pattern: '#2D5134' } },
    },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Plant the first one', at: 'top', motion: 'fade', paint: 'clay', gap: 12, decor: around('still', [['sprout', 50, 68, 310], ['leaf', 14, 47, 82, -30, 'float'], ['leaf', 87, 52, 70, 40, 'float'], ['daisy', 13, 80, 78], ['tulip', 88, 81, 84, 12]], { pattern: 'arch' }), parts: [poster('Tiny things, every day.', 56), lead('Water a habit for two minutes. Watch what happens.')] },
      { id: 'name', name: 'Name', gap: 16, at: 'center', decor: around('still', [['daisy', 82, 16, 96, 12], ['leaf', 16, 78, 90, -20]]), parts: [title('Who’s the gardener?', 'left', 36), lead('Only you will see this.'), { type: 'text_input', answerKey: 'name', placeholder: 'Your first name', required: false }] },
      { id: 'habits', name: 'Habits', gap: 16, parts: [title('Pick up to three, {{answers.name | friend}}', 'left', 32), tilesMany('habits', [['move', 'sun', 'Get outside'], ['read', 'book', 'Read'], ['water', 'bottle', 'Drink water'], ['early', 'moon', 'Sleep earlier'], ['write', 'pencil', 'Write a line'], ['quiet', 'coffee', 'Sit quietly']], 3)] },
      { id: 'minutes', name: 'Minutes a day', at: 'center', gap: 24, paint: 'moss', decor: { pattern: 'rings' }, parts: [title('How big a pot?', 'center', 36), number('minutes', 'Minutes a day', { style: 'ruler', min: 5, max: 60, step: 1, initial: 15, unit: 'min a day', stickers: ['sprout'] })] },
      { id: 'how', name: 'How it works', cta: 'I like these rules', at: 'center', motion: 'slide_up', gap: 20, parts: [title('Three rules, that’s all', 'left', 34), cards('grid', [['sprout', 'Make it tiny', 'Two minutes counts. Really.', '#B7D7A3'], ['coffee', 'Tie it down', 'After coffee, before the news.', '#FFD9A8'], ['heart', 'Missed a day?', 'Just don’t miss two.', '#F6B79C']])] },
      { id: 'moment', name: 'Best moment', gap: 16, parts: [title('When do you have a quiet moment?', 'left', 32), pickOne('moment', [['morning', '🌅', 'In the morning'], ['noon', '☀️', 'During the day'], ['evening', '🌇', 'In the evening']])], decor: around('still', [['sun', 74, 78, 190], ['cloud', 26, 84, 140, 0, 'float']]) },
      { id: 'loved', name: 'Reviews', cta: 'Mine next', at: 'center', paint: 'clay', gap: 18, parts: [reviews('carousel', 'Slow growers', [['tulip', 'Sample: Greta', 'Your customer', 'Two minutes of stretching became my favorite part of the day.', '#F9D77E'], ['leaf', 'Sample: Sam', 'Your customer', 'I missed a day and nothing yelled at me.', '#B7D7A3'], ['book', 'Sample: Lina', 'Your customer', 'I read a whole book, one page at a time.', '#FFD9A8']])] },
      { id: 'reminder', name: 'Reminder', at: 'center', paint: 'moss', decor: { pattern: 'blobs' }, parts: [big('bell', 170), title('One reminder a day', 'center', 34), lead('We’ll send it {{answers.moment.label | at a good moment}}.', 'center'), ask('push', 'Sounds good')] },
      { id: 'ready', name: 'Ready', cta: 'Begin day 1', motion: 'slide_up', at: 'top', paint: 'clay', gap: 12, decor: around('still', [['sprout', 50, 71, 250], ['sprout', 17, 76, 130, -6], ['sprout', 84, 75, 150, 6], ['leaf', 24, 50, 60, 20], ['sun', 82, 46, 90]], { pattern: 'arch' }), parts: [poster('It’s in the soil, {{answers.name | friend}}.', 50), lead('Today: {{answers.habits.label | one small thing}}, for {{answers.minutes | 15}} minutes.')] },
    ],
  },
  {
    key: 'recipes',
    appName: 'Spoonfable',
    kind: 'Recipes and meal plans',
    category: 'Food',
    description: 'A checkered tablecloth, dishes that drift by and a table that fills up as you add people. Warm and a little nostalgic.',
    highlights: ['Dishes panning upward', 'Table size slider', 'Cooking time ruler'],
    radius: 16,
    font: 'serif',
    pill: 12,
    light: { bg: '#FFF8EC', surface: '#FFFFFF', picked: '#FFE3D6', border: '#F0DFC8', button: '#A92A20', buttonText: '#FFFFFF', text: '#33110D', muted: '#7A514A', accent: '#A92A20' },
    dark: { bg: '#210E0C', surface: '#371B17', picked: '#5B261F', border: '#573630', button: '#FFB199', buttonText: '#330B06', text: '#FFF1EE', muted: '#D9ABA3', accent: '#FFB199' },
    paints: {
      cloth: { light: { bg: '#FFF3E3', ink: '#33110D', pattern: '#FFD9CF' }, dark: { bg: '#2C100D', ink: '#FFF1EE', pattern: '#431A15' } },
      sauce: { light: { bg: '#C5301F', ink: '#FFF6EC', pattern: '#B72A1A', button: '#FFF3E3', buttonText: '#7A150B' }, dark: { bg: '#8F2015', ink: '#FFF6EC', pattern: '#7F1B11', button: '#FFF3E3', buttonText: '#7A150B' } },
      butter: { light: { bg: '#FFDE8A', ink: '#3A2400', pattern: '#FFE7A8' }, dark: { bg: '#4A3208', ink: '#FFF0C9', pattern: '#583D0E' } },
    },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Tie my apron', at: 'bottom', motion: 'fade', paint: 'sauce', gap: 14, decor: around('still', [['pot', 50, 31, 280, -4], ['tomato', 14, 17, 88, -14], ['mushroom', 86, 15, 88, 12], ['chili', 13, 44, 86], ['carrot', 87, 45, 92, 14]], { pattern: 'checker' }), parts: [poster('What’s for dinner? Solved.', 54), lead('A week of meals you’ll want to cook, and one shopping list.')] },
      { id: 'dishes', name: 'Dishes', cta: 'I’m hungry now', at: 'center', gap: 18, paint: 'butter', parts: [title('A table full of ideas', 'center', 36), photoCards('columns', [['pasta', '🍝', 'Mushroom pasta', 'One pan', '#FFFFFF'], ['tacos', '🌮', 'Chickpea tacos', 'With lime', '#FFB59E'], ['tomatoSoup', '🍲', 'Tomato soup', 'Even better tomorrow', '#FFFFFF'], ['pastaSalad', '🥗', 'Pesto bow ties', 'With tomatoes', '#CDEBB0'], ['noodles', '🍜', 'Shrimp noodles', 'Very slurpable', '#FFC4DA'], ['curry', '🍛', 'Red curry', 'For Sundays', '#FFFFFF']])] },
      { id: 'diet', name: 'Diet', gap: 16, parts: [title('Anything off the menu?', 'left', 34), lead('We never suggest what you don’t eat.'), chips('diet', [['all', '🍽️', 'I eat everything'], ['veg', '🥕', 'Vegetarian'], ['vegan', '🌱', 'Vegan'], ['gluten', '🌾', 'No gluten'], ['dairy', '🥛', 'No dairy'], ['nuts', '🥜', 'No nuts'], ['pork', '🐖', 'No pork']])], decor: around('still', [['broccoli', 24, 78, 140, -10], ['toast', 76, 76, 130, 12]]) },
      { id: 'people', name: 'Household', at: 'center', gap: 22, paint: 'cloth', decor: { pattern: 'checker' }, parts: [title('How many at the table?', 'center', 34), number('people', 'People at the table', { style: 'slider', min: 1, max: 8, step: 1, initial: 2, unit: '', stickers: ['egg', 'toast', 'bowl', 'pot'], minLabel: 'Just me', maxLabel: 'The whole street' })] },
      { id: 'time', name: 'Time to cook', at: 'center', gap: 26, paint: 'butter', parts: [title('How long do you like to cook?', 'center', 34), number('time', 'Minutes to cook', { style: 'ruler', min: 10, max: 120, step: 5, initial: 45, unit: 'minutes', stickers: ['timer'] })] },
      { id: 'loved', name: 'Reviews', cta: 'Set the table', at: 'center', paint: 'sauce', gap: 18, parts: [reviews('carousel', 'Clean plates', [['pot', 'Sample: Nadia', 'Your customer', 'My kids asked for lentils. Twice.', '#FFDE8A'], ['toast', 'Sample: Paul', 'Your customer', 'I used to own three spices. Now I have opinions.', '#FFFFFF'], ['tomato', 'Sample: Chiara', 'Your customer', 'One list, one trip, dinner all week.', '#CDEBB0']])] },
      { id: 'building', name: 'Writing the menu', motion: 'scale', at: 'center', paint: 'cloth', decor: around('fall', [['mushroom', 14, 12, 66], ['tomato', 84, 30, 62], ['chili', 26, 56, 70], ['carrot', 74, 76, 70], ['lemon', 48, 94, 60]], { pattern: 'checker', speed: 0.8 }), parts: [counting('Setting {{answers.people | 2}} places', '{{answers.time | 45}} minutes on the clock', 'Writing one shopping list')] },
      { id: 'ready', name: 'Menu ready', cta: 'See my menu', motion: 'slide_up', at: 'center', gap: 18, parts: [title('Dinner’s on us. Well, on you.', 'left', 36), cards('grid', [['calendar', 'Five dinners', 'For {{answers.people | 2}}, about {{answers.time | 45}} minutes each.', '#FFDE8A'], ['bowl', 'Swap any meal', 'Not feeling it? Next.', '#FFB59E'], ['check', 'One list', 'Sorted by aisle.', '#CDEBB0']])] },
    ],
  },
  {
    key: 'dating',
    appName: 'Sparkmoor',
    kind: 'Dating',
    category: 'Lifestyle',
    description: 'Hot pink, rising hearts and flirty one-liners drifting by. Talks about safety before it asks for a location.',
    highlights: ['Rising hearts', 'Age ruler', 'Safety before location'],
    starts: 'dark',
    back: 'round',
    radius: 28,
    pill: 29,
    light: { bg: '#FFF0F5', surface: '#FFFFFF', picked: '#FFD6E5', border: '#F5CEDD', button: '#A3154F', buttonText: '#FFFFFF', text: '#37091D', muted: '#7B4A5F', accent: '#A3154F' },
    dark: { bg: '#24081A', surface: '#3D142E', picked: '#6B1F4B', border: '#602A4B', button: '#FF8DB8', buttonText: '#3B0720', text: '#FFF0F6', muted: '#E0B0C8', accent: '#FF9CC2' },
    paints: {
      hot: { light: { bg: '#FF5C93', ink: '#2E0014', pattern: '#FF74A4', button: '#2E0014', buttonText: '#FFFFFF' }, dark: { bg: '#FF5C93', ink: '#2E0014', pattern: '#FF74A4', button: '#2E0014', buttonText: '#FFFFFF' } },
      plum: { light: { bg: '#5A1247', ink: '#FFE9F3', pattern: '#6B1A56', button: '#FFC2D9', buttonText: '#3B0720' }, dark: { bg: '#4A0E3A', ink: '#FFE9F3', pattern: '#5A1547', button: '#FFC2D9', buttonText: '#3B0720' } },
      peach: { light: { bg: '#FFC3A8', ink: '#3B1205', pattern: '#FFD1BC', button: '#3B1205', buttonText: '#FFFFFF' }, dark: { bg: '#FFB394', ink: '#3B1205', pattern: '#FFC2A8', button: '#3B1205', buttonText: '#FFFFFF' } },
    },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Meet someone', at: 'bottom', motion: 'fade', paint: 'hot', gap: 10, decor: around('rise', [['heart', 14, 10, 58], ['heart', 84, 34, 74], ['heart', 28, 62, 48], ['heart', 70, 84, 60], ['speech_pink', 33, 20, 180, -8, 'float'], ['speech', 66, 38, 190, 8, 'still']], { pattern: 'blobs', area: 50, speed: 0.7 }), parts: [poster('Say something real.', 66), lead('Fewer matches a day. Much better conversations.')] },
      { id: 'lines', name: 'Openers', cta: 'I can beat that', at: 'center', gap: 24, paint: 'plum', parts: [poster('Nobody falls for “hey”.', 46), cards('marquee', [['🍕', 'Pineapple?', 'Choose carefully', '#FFD66B'], ['🎶', 'Your shower song', 'We won’t tell', '#FF9DBB'], ['🐕', 'Dog or no deal', 'It’s fine, I also like cats', '#A9DDFF'], ['🌮', 'Tacos at midnight', 'Always yes', '#CDEBB0'], ['📚', 'Last good book', 'Manuals count', '#D9CEFF'], ['🏔️', 'Beach or hills', 'Correct answer: snacks', '#FFC3A8']]), lead('Every profile starts a conversation for you.')] },
      { id: 'name', name: 'First name', gap: 16, at: 'center', parts: [big('envelope', 170), title('What’s your first name?', 'center', 34), { type: 'text_input', answerKey: 'name', placeholder: 'First name', required: true }] },
      { id: 'age', name: 'Age', at: 'center', gap: 26, paint: 'peach', decor: { pattern: 'blobs' }, parts: [title('How old are you, {{answers.name | friend}}?', 'center', 34), lead('You have to be 18 or older.', 'center'), number('age', 'Age', { style: 'ruler', min: 18, max: 99, step: 1, initial: 28, unit: 'years' })] },
      { id: 'looking', name: 'Looking for', gap: 18, parts: [title('What are you hoping for?', 'left', 34), tiles('looking', [['long', 'hearts', 'Something serious'], ['open', 'sun', 'Let’s see'], ['friends', 'smiley', 'New friends'], ['unsure', 'cloud', 'Not sure yet']])] },
      { id: 'likes', name: 'Interests', gap: 18, parts: [title('What lights you up?', 'left', 34), lead('Pick up to five. They make good first messages.'), chips('likes', [['music', '🎶', 'Live music'], ['food', '🍜', 'New food'], ['nature', '🥾', 'Long walks'], ['film', '🎬', 'Films'], ['games', '🎲', 'Board games'], ['art', '🎨', 'Making things'], ['pets', '🐕', 'Animals'], ['dance', '🪩', 'Dancing'], ['books', '📚', 'Books']], 5)] },
      { id: 'safety', name: 'Safety', cta: 'I’ll be kind', at: 'center', motion: 'slide_up', paint: 'plum', gap: 20, parts: [title('Be kind. Stay safe.', 'left', 38), cards('grid', [['check', 'Real people', 'Profiles are checked before they appear.', '#FFFFFF'], ['bell', 'Easy to report', 'On every profile.', '#FFC3A8'], ['globe', 'Never exact', 'Only how far away.', '#A9DDFF']])] },
      { id: 'nearby', name: 'Location', at: 'bottom', photo: ['cityEvening', 62, '#1C2633'], parts: [title('Who’s around the corner?', 'left', 40), lead('We use your area only to show who’s close.'), ask('location', 'Share my area', 'Not now')] },
      { id: 'ready', name: 'Ready', cta: 'See today’s people', motion: 'scale', at: 'bottom', paint: 'hot', gap: 10, decor: around('rise', [['heart', 12, 12, 62], ['heart', 86, 32, 70], ['heart', 26, 56, 50], ['heart', 76, 78, 58], ['hearts', 50, 32, 260, -6, 'still']], { pattern: 'sunburst', area: 54, speed: 0.7 }), parts: [poster('You’re in, {{answers.name | friend}}.', 58), lead('Here for: {{answers.looking.label | a good conversation}}')] },
    ],
  },
  {
    key: 'journal',
    appName: 'Pagefern',
    kind: 'Journaling and mood',
    category: 'Lifestyle',
    description: 'Looks like a scrapbook: dotted paper, taped photos and marked words. The first entry is written inside the onboarding.',
    highlights: ['Scrapbook you can move', 'First entry inside', 'Kind screen for a heavy day'],
    radius: 8,
    font: 'serif',
    pill: 8,
    light: { bg: '#FBF6EA', surface: '#FFFEFA', picked: '#EFE4FA', border: '#E5DAC6', button: '#3B2A55', buttonText: '#FFFFFF', text: '#2A2036', muted: '#675B70', accent: '#5E389A' },
    dark: { bg: '#1B1528', surface: '#292039', picked: '#43305F', border: '#443757', button: '#D3B8FF', buttonText: '#26113F', text: '#F7F1FF', muted: '#C1B3D3', accent: '#D3B8FF' },
    paints: {
      paper: { light: { bg: '#FBF6EA', ink: '#2A2036', pattern: '#E0D5BC' }, dark: { bg: '#1B1528', ink: '#F7F1FF', pattern: '#3A2F52' } },
      lilac: { light: { bg: '#D9C6FF', ink: '#281543', pattern: '#C9B2F7' }, dark: { bg: '#3A2660', ink: '#F4ECFF', pattern: '#4A3476' } },
      fern: { light: { bg: '#CFE3C0', ink: '#18301A', pattern: '#BDD6AB' }, dark: { bg: '#23402A', ink: '#EAF6E3', pattern: '#2F5038' } },
    },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Open a new page', at: 'bottom', motion: 'fade', paint: 'paper', gap: 12, decor: around('still', [[photoUrl('sea', 440, 440), 32, 20, 200, -10], [photoUrl('coffees', 440, 440), 72, 33, 180, 9], ['notebook', 26, 45, 150, 7], ['pencil', 82, 50, 130, 24], ['daisy', 58, 12, 70], ['leaf', 90, 17, 74, 30], ['tulip', 55, 48, 90, -4]], { pattern: 'dots', playful: true }), parts: [poster('A quiet page for loud days.', 48, { mark: 'quiet page', markColor: '#FFE27A' }), lead('Write a line or a whole chapter. Nobody else is reading.')] },
      { id: 'mood', name: 'Mood', gap: 18, paint: 'paper', decor: { pattern: 'dots' }, parts: [title('How are you, right now?', 'left', 36), tiles('mood', [['good', '😊', 'Good'], ['okay', '🙂', 'Okay'], ['tired', '😴', 'Tired'], ['heavy', '🌧️', 'A bit heavy']])], when: [['mood', 'heavy', 'gentle']], then: 'first_line' },
      { id: 'gentle', name: 'Kind words', cta: 'Thank you', motion: 'fade', at: 'center', paint: 'lilac', gap: 18, parts: [big('cloud', 200), title('Thank you for telling us', 'center', 36), lead('You don’t have to fix anything here. If it gets too much, please talk to someone you trust or a doctor.', 'center')] },
      { id: 'first_line', name: 'First line', cta: 'Keep it', skip: true, gap: 18, paint: 'paper', decor: around('still', [['pencil', 80, 62, 170, 28], ['daisy', 18, 80, 90, -12]], { pattern: 'dots' }), parts: [poster('Today I noticed…', 44, { mark: 'noticed', markColor: '#CBE8B4' }), lead('Finish the line. It becomes your first entry.'), { type: 'text_input', answerKey: 'first_line', placeholder: 'the light in the kitchen', required: false }] },
      { id: 'prompts', name: 'Questions', cta: 'Ask me one', at: 'center', gap: 22, paint: 'fern', parts: [title('Never an empty page', 'center', 38), cards('carousel', [['sun', 'What made you laugh?', 'Even a little. Even at yourself.', '#FFE27A'], ['envelope', 'A letter you won’t send', 'Say it here instead.', '#FFFFFF'], ['photo', 'Describe one photo', 'What’s just outside of it?', '#D9C6FF'], ['leaf', 'What can wait?', 'Write it down and let it.', '#FFC9B0']])] },
      { id: 'why', name: 'Reason to write', gap: 18, paint: 'paper', decor: { pattern: 'dots' }, parts: [title('What would you like from it?', 'left', 34), chips('why', [['clear', '🧹', 'Clear my head'], ['remember', '📷', 'Memories'], ['patterns', '🔎', 'Patterns'], ['thanks', '🙏', 'Gratitude'], ['sleep', '🌙', 'Calm evenings'], ['fun', '✏️', 'For fun']])] },
      { id: 'private', name: 'Privacy', cta: 'Good to know', at: 'center', motion: 'slide_up', paint: 'lilac', gap: 18, parts: [big('notebook', 210), title('Your words are yours', 'center', 38), lead('Lock the app with your face or a code. Export or delete everything, whenever you want.', 'center')] },
      { id: 'reminder', name: 'Reminder', at: 'center', paint: 'fern', parts: [big('bell', 160), title('A gentle nudge to write?', 'center', 34), lead('We never show your words in a notification.', 'center'), ask('push', 'Yes, please', 'No, thank you')] },
      { id: 'ready', name: 'Ready', cta: 'Go to my journal', motion: 'fade', at: 'center', gap: 18, paint: 'paper', decor: around('still', [['daisy', 86, 17, 90, 14], ['tulip', 15, 84, 100, -14], ['leaf', 84, 84, 90, 20]], { pattern: 'dots' }), parts: [poster('Page one is written.', 46, { mark: 'Page one', markColor: '#FFE27A' }), lead('“Today I noticed {{answers.first_line | that I started}}.”'), cards('grid', [['pencil', 'A question a day', 'When you’re stuck.', '#D9C6FF'], ['calendar', 'Month in moods', 'After a week.', '#CFE3C0']])] },
    ],
  },
  {
    key: 'saas',
    appName: 'Crewlane',
    kind: 'Team software',
    category: 'Work',
    description: 'A blueprint with floating windows and a wandering cursor. Quick to finish: most steps can be skipped and solo users see fewer.',
    highlights: ['Floating windows', 'Solo or team branch', 'Bento summary'],
    back: 'chevron',
    radius: 14,
    pill: 12,
    light: { bg: '#F6F7FC', surface: '#FFFFFF', picked: '#E1E6FF', border: '#D8DCEC', button: '#2438D6', buttonText: '#FFFFFF', text: '#10142E', muted: '#555B78', accent: '#2438D6' },
    dark: { bg: '#0C0F22', surface: '#181D3A', picked: '#28316E', border: '#2D3560', button: '#FFFFFF', buttonText: '#0C0F22', text: '#F4F5FF', muted: '#A9AFD0', accent: '#9AA7FF' },
    paints: {
      blue: { light: { bg: '#2B41E8', ink: '#FFFFFF', pattern: '#3D52EE', button: '#FFFFFF', buttonText: '#1425A8' }, dark: { bg: '#1E30BE', ink: '#FFFFFF', pattern: '#2A3DCB', button: '#FFFFFF', buttonText: '#1425A8' } },
      grid: { light: { bg: '#F6F7FC', ink: '#10142E', pattern: '#E2E6F5' }, dark: { bg: '#0C0F22', ink: '#F4F5FF', pattern: '#1A2042' } },
      lime: { light: { bg: '#D3F36B', ink: '#1B2600', pattern: '#DDF788', button: '#1B2600', buttonText: '#D3F36B' }, dark: { bg: '#D3F36B', ink: '#1B2600', pattern: '#DDF788', button: '#1B2600', buttonText: '#D3F36B' } },
    },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Set up my workspace', at: 'bottom', motion: 'fade', paint: 'blue', gap: 10, decor: around('still', [['window', 46, 25, 270, -5], ['chart', 80, 43, 130, 9], ['folder', 17, 45, 116, -8], ['cursor', 72, 18, 84, 0, 'float'], ['check', 17, 13, 66, 10], ['speech', 89, 20, 66, 8]], { pattern: 'grid' }), parts: [poster('Work in one lane.', 64), lead('Plans, notes and tasks in one place. Setup takes a minute.')] },
      { id: 'tour', name: 'What’s inside', cta: 'Looks useful', at: 'center', gap: 22, paint: 'grid', decor: { pattern: 'grid' }, parts: [title('Fewer tabs. More done.', 'left', 38), cards('marquee', [['window', 'Boards', 'See who does what', '#C7D0FF'], ['notebook', 'Notes', 'Next to the work', '#D3F36B'], ['chart', 'Reports', 'Written for you', '#FFD9A8'], ['calendar', 'Timelines', 'That move with you', '#FFC4DA'], ['speech', 'Threads', 'On the task itself', '#A9DDFF'], ['puzzle', 'Add-ons', 'For your other tools', '#D9CEFF']])] },
      { id: 'role', name: 'Role', skip: true, gap: 18, parts: [title('What’s your thing?', 'left', 34), tiles('role', [['design', 'pencil', 'Design'], ['build', 'puzzle', 'Engineering'], ['grow', 'rocket', 'Marketing or sales'], ['run', 'calendar', 'Operations']])] },
      { id: 'size', name: 'Team size', skip: true, gap: 14, parts: [title('Who’s coming along?', 'left', 34), pickOne('size', [['solo', '🙋', 'Just me'], ['small', '👥', 'A small team'], ['mid', '🏢', 'A few teams'], ['big', '🏙️', 'The whole company']])], when: [['size', 'solo', 'first']], then: 'people' },
      { id: 'people', name: 'How many people', skip: true, at: 'center', gap: 22, paint: 'blue', decor: { pattern: 'grid' }, parts: [title('How many seats do we set out?', 'center', 32), number('people', 'People in the team', { style: 'slider', min: 2, max: 100, step: 1, initial: 8, unit: 'people', stickers: ['person', 'folder', 'window', 'rocket'], minLabel: 'A duo', maxLabel: 'A crowd' })] },
      { id: 'workspace', name: 'Workspace name', skip: true, gap: 16, at: 'center', parts: [big('window', 180), title('Name your workspace', 'center', 34), { type: 'text_input', answerKey: 'workspace', placeholder: 'Northside Studio', required: false }] },
      { id: 'first', name: 'First job', skip: true, gap: 18, parts: [title('What will you do first?', 'left', 34), lead('We’ll set up the right boards.'), chips('first', [['plan', '🗺️', 'Plan a project'], ['track', '✅', 'Track tasks'], ['notes', '📝', 'Share notes'], ['bugs', '🐞', 'Collect requests'], ['launch', '🚀', 'Ship a launch'], ['hire', '🤝', 'Hire someone']])], decor: around('still', [['folder', 26, 78, 140, -8], ['cursor', 78, 74, 110, 6]]) },
      { id: 'loved', name: 'Reviews', cta: 'Join them', at: 'center', gap: 18, paint: 'lime', parts: [reviews('marquee', 'Teams that found their lane', [['chart', 'Sample: Ines', 'Your customer', 'Our Monday meeting became a Monday message.', '#FFFFFF'], ['puzzle', 'Sample: Kofi', 'Your customer', 'Nobody asks “where is that file” anymore.', '#C7D0FF'], ['rocket', 'Sample: Maya', 'Your customer', 'We shipped on the day we said we would.', '#FFFFFF'], ['window', 'Sample: Jon', 'Your customer', 'I closed eleven tabs and felt taller.', '#FFC4DA']])] },
      { id: 'building', name: 'Setting up', motion: 'scale', at: 'center', paint: 'blue', decor: around('rise', [['window', 14, 14, 84], ['folder', 86, 36, 76], ['check', 24, 64, 58], ['chart', 80, 86, 78]], { pattern: 'grid', speed: 0.8 }), parts: [counting('Naming it {{answers.workspace | your workspace}}', 'Adding boards for: {{answers.first.label | your first project}}', 'Opening the doors')] },
      { id: 'ready', name: 'Ready', cta: 'Open workspace', motion: 'slide_up', at: 'center', gap: 18, paint: 'grid', decor: { pattern: 'grid' }, parts: [title('{{answers.workspace | Your workspace}} is open', 'left', 38), cards('grid', [['window', 'Your first board', '{{answers.first.label | Plan a project}}, ready to fill.', '#C7D0FF'], ['envelope', 'Invite people', 'When you’re ready.', '#D3F36B'], ['bolt', 'Find anything', 'From every screen.', '#FFD9A8']])] },
    ],
  },
];

export const FLOW_TEMPLATES: FlowTemplate[] = DRAFTS.map(toTemplate);
