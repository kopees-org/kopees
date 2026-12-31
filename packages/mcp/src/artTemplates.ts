import type { InteractionInput } from '@kopees/core';
import { artUrl, ask, chips, counting, lead, number, photoCards, pickOne, reviews, title, type Draft, type Part, type Scene } from './templateKit.js';

/**
 * Starter flows led by one strong picture instead of stickers: 3D, glass, depth, classical,
 * aesthetic and modern. They follow the rules in `templateKit.ts`. The pictures are our own, and
 * have a day and a night version.
 */

type Style = { align?: 'left' | 'center'; weight?: '400' | '600' | '800'; color?: string; nightColor?: string };

const words = (text: string, size: number, { align = 'left', weight = '600', color, nightColor }: Style = {}): Part => ({
  type: 'heading', text, align, fontSize: Math.min(44, size), ...(size > 44 ? { displaySize: size } : null), fontWeight: weight, lineHeight: size > 60 ? 1 : 1.08,
  ...(color ? { textColor: color, modes: { dark: { textColor: nightColor ?? color } } } : null),
  layout: { animation: { entrance: 'fade', durationMs: 700, delayMs: 80 } },
});
/** A 3D object on its own. Older SDKs show a drawn icon instead. */
const object = (file: string, size: number): Part => ({
  type: 'media', media: { kind: 'icon3d', name: 'sparkle', size: 92 }, sticker: artUrl(file), stickerSize: size, align: 'center',
  layout: { animation: { entrance: 'fade', durationMs: 700 } },
});
const objects = (answerKey: string, list: Array<[id: string, file: string, label: string]>): Part => ({
  type: 'quiz_single', display: 'tiles', answerKey, required: true, autoAdvance: false,
  options: list.map(([id, file, label]) => ({ id, sticker: artUrl(file), emoji: '•', label })),
});
const numerals = (list: Array<[mark: string, title: string, description: string]>): Part => ({
  type: 'feature_list', items: list.map(([icon, heading, description], i) => ({ id: `item_${i + 1}`, icon, title: heading, description })),
});
const plainChips = (answerKey: string, list: Array<[id: string, label: string]>, maxSelect?: number): Part => {
  const part = chips(answerKey, [], maxSelect);
  return { ...part, options: list.map(([id, label]) => ({ id, label })) } as Part;
};
const plainList = (answerKey: string, list: Array<[id: string, label: string, subtitle?: string]>, many = false): Part =>
  many
    ? { type: 'quiz_multi', answerKey, minSelect: 1, options: list.map(([id, label, subtitle]) => ({ id, label, ...(subtitle ? { subtitle } : null) })) }
    : { type: 'quiz_single', answerKey, required: true, autoAdvance: false, options: list.map(([id, label, subtitle]) => ({ id, label, ...(subtitle ? { subtitle } : null) })) };
const gap = (heightPx: number): Part => ({ type: 'spacer', heightPx });

/** A mountain ridge in front of the words above it: what makes the title stand inside the picture. */
const RIDGE_HEIGHT = 380;
const ridge = (offsetY: number): Part => {
  const picture = (file: string) => ({ kind: 'image_url' as const, url: artUrl(file), alt: '', cacheWithNextImage: false, width: 440, height: RIDGE_HEIGHT, fit: 'cover' as const });
  return {
    type: 'media', fullBleed: true, media: picture('ridge.webp'), modes: { dark: { media: picture('ridge-night.webp') } },
    layout: { offsetY, animation: { entrance: 'slide_up', durationMs: 1400 } },
  };
};

const scene = (name: string, light: Omit<Scene, 'file'>, dark: Omit<Scene, 'file'>) => ({ light: { file: `${name}.webp`, ...light }, dark: { file: `${name}-night.webp`, ...dark } });
const ROOM = scene('room', { bg: '#D9AE80', ink: '#33160D' }, { bg: '#261310', ink: '#FFE9D6' });
const GLASS = scene('glass', { bg: '#D3CBDF', ink: '#1B1242' }, { bg: '#0B0D18', ink: '#F6F4FF' });
const VALLEY = scene('valley', { bg: '#7A4F4C', ink: '#FFFFFF', button: '#FFD9B0', buttonText: '#2A1A2B' }, { bg: '#1A2136', ink: '#FFFFFF', button: '#DDE5FF', buttonText: '#10162A' });
/** The sun sets behind the hills, then the next screen opens. By a tap on the title or the main button. */
const SUNSET: InteractionInput[] = (['tap', 'cta'] as const).map((on) => ({
  id: `sunset_${on}`,
  on,
  ...(on === 'tap' ? { tapId: 'welcome_2' } : null),
  steps: [{ kind: 'layer', id: 'sun', y: 14, durationMs: on === 'tap' ? 4000 : 1100, easing: on === 'tap' ? 'linear' : 'ease_in_out' }],
  then: 'next',
}));
const TEMPLE = scene('temple', { bg: '#D9CBAC', ink: '#26231C' }, { bg: '#4A4E57', ink: '#FFFFFF' });
const SILK = scene('silk', { bg: '#D9AEB2', ink: '#331A37' }, { bg: '#57294A', ink: '#FFF0F6' });

export const ART_DRAFTS: Draft[] = [
  {
    key: 'smart_home',
    appName: 'Lumenhall',
    kind: 'Smart home',
    category: 'Lifestyle',
    description: 'A sculpted 3D room that is lit by day, and by its own lamp at night. Answers are objects you want to pick up.',
    highlights: ['3D room, day and night', '3D objects as answers', 'Warmth slider'],
    back: 'round',
    radius: 26,
    pill: 29,
    light: { bg: '#EBC39B', surface: '#F8E0C8', picked: '#FFF3E4', border: '#D9A97E', button: '#3B1A10', buttonText: '#FFEFE0', text: '#33160D', muted: '#6B3B27', accent: '#8A3216' },
    dark: { bg: '#1D0F0D', surface: '#33201B', picked: '#54301F', border: '#57382D', button: '#FFC58F', buttonText: '#2B120A', text: '#FFEFE2', muted: '#D9B49C', accent: '#FFB27A' },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Set up my home', at: 'bottom', motion: 'fade', scene: ROOM, gap: 10, parts: [words('Your home, in a better light', 44), lead('Lamps, sound and heat in one calm place.')] },
      { id: 'first', name: 'First device', gap: 20, parts: [words('What should we set up first?', 36), objects('first', [['light', 'lamp.webp', 'Light'], ['sound', 'speaker.webp', 'Sound'], ['heat', 'dial.webp', 'Heat'], ['blinds', 'blinds.webp', 'Blinds']])], when: [['first', 'light', 'warmth']], then: 'rooms' },
      { id: 'warmth', name: 'Warmth', at: 'center', gap: 16, parts: [object('lamp.webp', 250), words('How warm do you like your evenings?', 34, { align: 'center' }), number('warmth', 'Warmth', { style: 'slider', min: 1, max: 10, step: 1, initial: 3, minLabel: 'Candle', maxLabel: 'Daylight' })] },
      { id: 'rooms', name: 'Rooms', gap: 20, parts: [words('Which rooms do you use most?', 36), plainChips('rooms', [['living', 'Living room'], ['kitchen', 'Kitchen'], ['bedroom', 'Bedroom'], ['office', 'Home office'], ['hall', 'Hallway'], ['bath', 'Bathroom'], ['kids', 'Kids’ room']])] },
      { id: 'evening', name: 'Evening', cta: 'Sounds right', at: 'center', gap: 16, motion: 'slide_up', parts: [object('blinds.webp', 210), words('One tap for the whole evening', 36, { align: 'center' }), numerals([['1', 'Lights go low', 'Slowly, so you hardly notice.'], ['2', 'Blinds come down', 'Room by room.'], ['3', 'Heat eases off', 'And it’s back before you wake.']])] },
      { id: 'nearby', name: 'Location', at: 'center', gap: 16, parts: [object('dial.webp', 220), words('Warm when you walk in', 36, { align: 'center' }), lead('We use your location only to see when you’re on your way home.', 'center'), ask('location', 'Use my location')] },
      { id: 'building', name: 'Setting up', motion: 'fade', at: 'bottom', scene: ROOM, parts: [counting('Starting with {{answers.first.label | your home}}', 'Naming the rooms', 'Dimming the lamps')] },
      { id: 'ready', name: 'Ready', cta: 'Go home', motion: 'fade', at: 'bottom', scene: ROOM, gap: 10, parts: [words('Come on in. The light’s on.', 44), lead('{{answers.first.label | Your first device}} is ready to connect.')] },
    ],
  },
  {
    key: 'music',
    appName: 'Halcyra',
    kind: 'Music and sound',
    category: 'Lifestyle',
    description: 'Thick glass rings that bend colored light. Very dark by default, frosted lilac by day, with see-through cards.',
    highlights: ['Glass that bends light', 'See-through cards', 'Dark first'],
    back: 'round',
    radius: 24,
    pill: 29,
    cards: 'glass',
    starts: 'dark',
    light: { bg: '#ECE8F5', surface: '#FBFAFF', picked: '#DCD2FA', border: '#CFC5E8', button: '#24154F', buttonText: '#FFFFFF', text: '#1B1242', muted: '#574E7C', accent: '#5432B8' },
    dark: { bg: '#080A18', surface: '#1B1A3A', picked: '#38297F', border: '#3B3770', button: '#F3F0FF', buttonText: '#120C33', text: '#F6F4FF', muted: '#B9B4E0', accent: '#B9A6FF' },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Start listening', at: 'bottom', motion: 'fade', scene: GLASS, gap: 10, parts: [words('Sound you can almost touch', 44), lead('Music shaped around the moment you’re in.')] },
      { id: 'when', name: 'When', gap: 20, scene: { ...GLASS, blur: 22 }, parts: [words('When do you listen most?', 36), plainList('when', [['work', 'Deep work', 'Few words, steady pace'], ['move', 'On the move', 'Trains, walks, long drives'], ['home', 'At home', 'Something in the background'], ['night', 'Late at night', 'Low, slow and warm']])] },
      { id: 'sounds', name: 'Sounds', gap: 20, scene: { ...GLASS, blur: 22 }, parts: [words('Pick the sounds you love', 36), plainChips('sounds', [['piano', 'Piano'], ['synth', 'Warm synths'], ['strings', 'Strings'], ['voice', 'Soft voices'], ['drums', 'Slow drums'], ['guitar', 'Guitar'], ['rain', 'Rain'], ['jazz', 'Late jazz']], 5)] },
      { id: 'energy', name: 'Energy', at: 'center', gap: 24, parts: [words('How much energy right now?', 38, { align: 'center' }), number('energy', 'Energy', { style: 'slider', min: 1, max: 10, step: 1, initial: 4, minLabel: 'Drift', maxLabel: 'Drive' })] },
      { id: 'loved', name: 'Reviews', cta: 'Let me hear it', at: 'center', gap: 18, parts: [reviews('carousel', 'What listeners say', [['🎧', 'Sample: Noor', 'Your customer', 'It’s the first thing I put on in the morning.'], ['🌙', 'Sample: Emil', 'Your customer', 'I fell asleep before the second song.'], ['🎹', 'Sample: Ada', 'Your customer', 'It found music I’d never have looked for.']])] },
      { id: 'tuning', name: 'Tuning', motion: 'fade', at: 'bottom', scene: GLASS, parts: [counting('Setting it up for {{answers.when.label | you}}', 'Balancing the low end', 'Lining up the first hour')] },
      { id: 'ready', name: 'Ready', cta: 'Press play', motion: 'fade', at: 'bottom', scene: GLASS, gap: 10, parts: [words('Headphones on.', 44), lead('Your first mix is ready: {{answers.when.label | made for right now}}.')] },
    ],
  },
  {
    key: 'hiking',
    appName: 'Farlight',
    kind: 'Hiking and trails',
    category: 'Health',
    description: 'Layers of mountains with real depth: the title stands behind a ridge. Golden evening by day, moonlight in dark mode.',
    highlights: ['Title behind a mountain', 'Tap for a sunset', 'Golden hour and moonlight', 'Distance ruler'],
    back: 'chevron',
    radius: 18,
    pill: 18,
    light: { bg: '#F6E4DA', surface: '#FFF6F0', picked: '#F7D3BE', border: '#E3C3B4', button: '#2C2142', buttonText: '#FFF1E4', text: '#2A1A2B', muted: '#69505F', accent: '#8F3A2C' },
    dark: { bg: '#10162A', surface: '#1E2741', picked: '#34436C', border: '#36426A', button: '#DDE5FF', buttonText: '#10162A', text: '#F2F4FF', muted: '#B3BEDD', accent: '#A9BEFF' },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Find my first trail', at: 'top', motion: 'fade', scene: VALLEY, gap: 0, interactions: SUNSET, parts: [gap(108), words('FARLIGHT', 64, { align: 'center', weight: '800', color: '#FFFFFF' }), ridge(-164), { type: 'subtext', text: 'Quiet trails at their best hour.', align: 'center', fontSize: 20, fontWeight: '600', textColor: '#FFFFFF', layout: { offsetY: 2 } }] },
      { id: 'walk', name: 'A good walk', gap: 20, scene: { ...VALLEY, blur: 12, shade: 25 }, parts: [words('What makes a good walk?', 38, { weight: '800' }), plainChips('walk', [['view', 'A big view'], ['water', 'Water nearby'], ['forest', 'Deep forest'], ['alone', 'Nobody around'], ['climb', 'A real climb'], ['dog', 'Good for dogs']])] },
      { id: 'distance', name: 'Distance', at: 'center', gap: 26, parts: [words('How far feels good?', 38, { align: 'center', weight: '800' }), number('distance', 'Distance', { style: 'ruler', min: 1, max: 40, step: 1, initial: 12, unit: 'km' })] },
      { id: 'level', name: 'Experience', gap: 18, parts: [words('How do you feel about hills?', 36, { weight: '800' }), plainList('level', [['flat', 'I like it flat', 'Paths, rivers and forests'], ['some', 'A few are fine', 'If there’s a view at the top'], ['steep', 'The steeper, the better', 'Ridges, rocks and early starts']])], when: [['level', 'steep', 'safety']], then: 'places' },
      { id: 'safety', name: 'Up high', cta: 'Understood', at: 'center', gap: 16, motion: 'slide_up', parts: [words('Before you go high', 38, { weight: '800' }), numerals([['1', 'Check the weather', 'It turns faster up there.'], ['2', 'Tell someone your route', 'And when you’ll be back.'], ['3', 'Turn around in time', 'The mountain will still be there.']])] },
      { id: 'places', name: 'Places', cta: 'Beautiful', at: 'center', gap: 20, parts: [title('Somewhere like this?', 'left', 38), photoCards('carousel', [['forest', '🌲', 'Old forest', 'Soft ground and tall trees.', '#CFE0C3'], ['river', '🏞️', 'River valley', 'Easy going, big views.', '#C9DCEB'], ['field', '🌾', 'Open fields', 'For slow mornings.', '#F3DDAF']])] },
      { id: 'light', name: 'Evening note', at: 'top', scene: { ...VALLEY, shade: 45 }, gap: 12, parts: [gap(108), words('Leave in time for the light', 40, { align: 'center', weight: '800' }), lead('One note when the evening looks clear.', 'center'), gap(12), ask('push', 'Tell me when')] },
      { id: 'ready', name: 'Ready', cta: 'Show me the map', motion: 'fade', at: 'top', scene: VALLEY, gap: 0, parts: [gap(108), words('GO SEE', 72, { align: 'center', weight: '800', color: '#FFFFFF' }), ridge(-160), { type: 'subtext', text: 'Your first trail is picked out.', align: 'center', fontSize: 20, fontWeight: '600', textColor: '#FFFFFF', layout: { offsetY: 2 } }] },
    ],
  },
  {
    key: 'reading',
    appName: 'Marblepage',
    kind: 'Classic books',
    category: 'Learning',
    description: 'Marble columns in late sun, book letters, Roman numerals and square corners. Quiet and formal.',
    highlights: ['Marble temple, sun and moon', 'Objects as answers', 'Roman numerals'],
    back: 'chevron',
    radius: 4,
    pill: 4,
    font: 'serif',
    light: { bg: '#E9DDC5', surface: '#F5EDDC', picked: '#DDE4D2', border: '#C9B78F', button: '#1E3A31', buttonText: '#F5EBD6', text: '#26231C', muted: '#5C533D', accent: '#6B4A12' },
    dark: { bg: '#171B22', surface: '#242A33', picked: '#33443F', border: '#4A5160', button: '#E3C98E', buttonText: '#1D1A12', text: '#F4EFE4', muted: '#BDB8AA', accent: '#E3C98E' },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Enter', at: 'bottom', motion: 'fade', scene: TEMPLE, gap: 8, parts: [words('Old books, unhurried', 42, { align: 'center', weight: '400' }), lead('The great works, a few pages at a time.', 'center')] },
      { id: 'draws', name: 'Interest', gap: 20, parts: [words('What draws you in?', 38, { align: 'center', weight: '400' }), { type: 'spacer', heightPx: 8, showDivider: true, dividerColor: '#A98B4E' }, objects('draws', [['thought', 'column.webp', 'Philosophy'], ['myth', 'urn.webp', 'Myth'], ['novel', 'books.webp', 'Novels'], ['history', 'hourglass.webp', 'History']])] },
      { id: 'read', name: 'Reading habit', gap: 18, parts: [words('How do you read now?', 38, { align: 'center', weight: '400' }), plainList('read', [['daily', 'Every day', 'It’s part of the evening'], ['some', 'Now and then', 'When there’s time'], ['stopped', 'I used to', 'And I’d like it back']])], when: [['read', 'stopped', 'back']], then: 'time' },
      { id: 'back', name: 'Welcome back', cta: 'I’d like that', at: 'center', motion: 'fade', gap: 14, parts: [object('hourglass.webp', 230), words('Then we start small', 38, { align: 'center', weight: '400' }), lead('A short passage a day is enough to finish more than you’d think.', 'center')] },
      { id: 'time', name: 'Minutes', at: 'center', gap: 26, parts: [words('How long is your evening page?', 38, { align: 'center', weight: '400' }), number('time', 'Minutes', { style: 'ruler', min: 5, max: 60, step: 1, initial: 20, unit: 'min' })] },
      { id: 'evening', name: 'An evening', cta: 'Begin', at: 'center', gap: 14, parts: [object('books.webp', 200), words('What an evening holds', 38, { align: 'center', weight: '400' }), numerals([['I', 'A passage', 'Short enough to finish.'], ['II', 'A note', 'What the hard words meant then.'], ['III', 'A question', 'One thought to keep for tomorrow.']])] },
      { id: 'reminder', name: 'Reminder', at: 'center', gap: 14, parts: [object('urn.webp', 230), words('Shall we ring the bell?', 38, { align: 'center', weight: '400' }), lead('One quiet reminder, at the hour you choose.', 'center'), ask('push', 'Yes, please', 'No, thank you')] },
      { id: 'ready', name: 'Ready', cta: 'Open the first page', motion: 'fade', at: 'bottom', scene: TEMPLE, gap: 8, parts: [words('Your shelf is ready', 42, { align: 'center', weight: '400' }), lead('We begin with {{answers.draws.label | a classic}}.', 'center')] },
    ],
  },
  {
    key: 'skincare',
    appName: 'Dewlily',
    kind: 'Skincare and rituals',
    category: 'Health',
    description: 'Folds of silk and pearls in soft pink and lilac, with thin book letters and slow fades.',
    highlights: ['Silk and pearls', 'Slow fades', 'Extra screen for sensitive skin'],
    back: 'chevron',
    radius: 28,
    pill: 29,
    font: 'serif',
    cards: 'glass',
    light: { bg: '#F7E6E8', surface: '#FFF8F7', picked: '#E9DCF7', border: '#EBCDD2', button: '#5B3A5E', buttonText: '#FFF5F6', text: '#4A2C4D', muted: '#7A5673', accent: '#8F4470' },
    dark: { bg: '#24142B', surface: '#38223F', picked: '#57345F', border: '#5A3D62', button: '#F6D3E2', buttonText: '#3A1838', text: '#FFF0F6', muted: '#D8B8D0', accent: '#F4B7D3' },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Begin softly', at: 'bottom', motion: 'fade', scene: SILK, gap: 10, parts: [words('Skin that feels like morning', 46, { align: 'center', weight: '400' }), lead('A small ritual, made for your skin.', 'center')] },
      { id: 'feel', name: 'Skin today', gap: 20, motion: 'fade', scene: { ...SILK, blur: 20 }, parts: [words('How does your skin feel today?', 38, { weight: '400' }), plainChips('feel', [['dry', 'A little dry'], ['calm', 'Calm'], ['tight', 'Tight'], ['shiny', 'Shiny'], ['tired', 'Tired'], ['tender', 'Tender']])] },
      { id: 'sensitive', name: 'Sensitive skin', gap: 20, motion: 'fade', parts: [words('Does new skincare ever sting?', 38, { weight: '400' }), pickOne('sensitive', [['no', '🤍', 'Hardly ever'], ['some', '🌸', 'Sometimes'], ['often', '🪷', 'Quite often']])], when: [['sensitive', 'often', 'gentle']], then: 'time' },
      { id: 'gentle', name: 'Gentle start', cta: 'Thank you', at: 'center', gap: 16, motion: 'fade', scene: { ...SILK, blur: 20 }, parts: [words('We’ll go gently', 42, { align: 'center', weight: '400' }), lead('One new thing at a time. If something keeps hurting, please ask a doctor.', 'center')] },
      { id: 'time', name: 'Quiet moment', at: 'center', gap: 26, motion: 'fade', parts: [words('How long is your quiet moment?', 38, { align: 'center', weight: '400' }), number('time', 'Minutes', { style: 'ruler', min: 1, max: 30, step: 1, initial: 12, unit: 'min' })] },
      { id: 'when', name: 'Time of day', gap: 18, motion: 'fade', parts: [words('When is it yours?', 38, { weight: '400' }), plainList('when', [['morning', 'Morning', 'Before the day starts'], ['evening', 'Evening', 'To let it go'], ['both', 'Both', 'A beginning and an end']])] },
      { id: 'reminder', name: 'Reminder', at: 'bottom', gap: 12, motion: 'fade', scene: SILK, parts: [words('A soft little reminder?', 40, { align: 'center', weight: '400' }), ask('push', 'Yes, gently')] },
      { id: 'ready', name: 'Ready', cta: 'Start my ritual', at: 'bottom', motion: 'fade', scene: SILK, gap: 10, parts: [words('Breathe in. You’re ready.', 44, { align: 'center', weight: '400' }), lead('Your ritual: {{answers.when.label | whenever you like}}.', 'center')] },
    ],
  },
  {
    key: 'news',
    appName: 'Tenfold',
    kind: 'Daily news',
    category: 'Learning',
    description: 'Poster-size type, one hot orange, black lines and no rounded corners. A black-and-white photo is the only picture.',
    highlights: ['Poster-size type', 'One strong color', 'Square corners'],
    back: 'chevron',
    radius: 0,
    pill: 0,
    font: 'condensed',
    light: { bg: '#F4F4F1', surface: '#FFFFFF', picked: '#FFE1DA', border: '#111111', button: '#111111', buttonText: '#FFFFFF', text: '#111111', muted: '#55554F', accent: '#B32408' },
    dark: { bg: '#0E0E0D', surface: '#1B1B19', picked: '#4A1A0E', border: '#F4F4F1', button: '#F4F4F1', buttonText: '#0E0E0D', text: '#F4F4F1', muted: '#B9B9B2', accent: '#FF8A70' },
    paints: {
      hot: { light: { bg: '#FF4A26', ink: '#111111', button: '#111111', buttonText: '#FFFFFF' }, dark: { bg: '#FF4A26', ink: '#111111', button: '#111111', buttonText: '#FFFFFF' } },
      black: { light: { bg: '#111111', ink: '#FFFFFF', button: '#FF4A26', buttonText: '#111111' }, dark: { bg: '#F4F4F1', ink: '#111111', button: '#FF4A26', buttonText: '#111111' } },
    },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Read today', at: 'bottom', motion: 'fade', paint: 'hot', gap: 16, parts: [words('NEWS. THEN YOU’RE DONE.', 90, { weight: '800' }), lead('Ten stories each morning. No feed.')] },
      { id: 'topics', name: 'Topics', gap: 20, parts: [words('PICK YOUR PAGES', 60, { weight: '800' }), plainList('topics', [['world', 'World'], ['science', 'Science'], ['design', 'Design'], ['business', 'Business'], ['culture', 'Culture']], true)] },
      { id: 'promise', name: 'What to expect', cta: 'Good', at: 'bottom', paint: 'black', gap: 14, parts: [words('NO ALERTS. NO ADS IN DISGUISE. NO ENDLESS SCROLL.', 60, { weight: '800' })] },
      { id: 'depth', name: 'Depth', gap: 20, parts: [words('HOW DEEP?', 72, { weight: '800' }), plainList('depth', [['brief', 'The short version', 'A few lines for each story'], ['story', 'The whole story', 'Why it matters, who it touches'], ['both', 'Let me choose', 'Short first, more if I want it']])] },
      { id: 'minutes', name: 'Minutes', at: 'center', gap: 26, parts: [words('MINUTES A DAY', 60, { weight: '800' }), number('minutes', 'Minutes', { style: 'ruler', min: 3, max: 45, step: 1, initial: 15, unit: 'min' })] },
      { id: 'morning', name: 'Morning', at: 'bottom', photo: ['towers', 60, '#2B2B2A'], gap: 14, parts: [words('READY WHEN YOU WAKE', 72, { weight: '800' }), ask('push', 'Send my edition', 'I’ll come by myself')] },
      { id: 'ready', name: 'Ready', cta: 'Open today’s edition', at: 'bottom', motion: 'fade', paint: 'hot', gap: 16, parts: [words('PAGE ONE IS WAITING.', 90, { weight: '800' }), lead('{{answers.depth.label | The short version}}, every morning.')] },
    ],
  },
];
