import {
  CURRENT_SCHEMA_VERSION,
  FlowSchema,
  type BackgroundFill,
  type BlockInput,
  type Flow,
  type ScreenInput,
  type Theme,
  type VisualMedia,
} from '@kopees/core';

/**
 * Starter flows for common kinds of apps. The app names are made up. Studio's Templates page and
 * the `load_flow_template` tool both read this list.
 *
 * Rules for a template: no photos or hosted files (so it works on any setup), no invented numbers
 * or customer quotes that someone could publish by mistake, a light and a dark look, and
 * `{{answers.x.label | fallback}}` where it can use an answer.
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

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;
type Part = WithoutId<BlockInput>;
type Align = 'left' | 'center';

interface Look {
  /** Background colors, top to bottom. */
  bg: string[];
  /** A glow behind the content instead of a straight gradient. */
  glow?: boolean;
  surface: string;
  picked: string;
  border: string;
  button: string;
  buttonText: string;
  text: string;
  muted: string;
  accent: string;
}

function toTheme(look: Look, radius: number, cards: Theme['cardEffect']): Theme {
  const stops = look.bg.map((color, i) => ({ id: `s${i + 1}`, color, position: Math.round((i / Math.max(1, look.bg.length - 1)) * 100), opacity: 100 }));
  const backgroundFill: BackgroundFill =
    look.bg.length === 1 ? { kind: 'solid', color: look.bg[0]! } : look.glow ? { kind: 'radial', stops } : { kind: 'linear', angle: 170, stops };
  return {
    background: look.bg[look.bg.length - 1]!,
    backgroundFill,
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
  };
}

const badge = (text: string, align: Align = 'left'): Part => ({ type: 'badge', text, align });
const title = (text: string, align: Align = 'left', fontSize = 28): Part => ({ type: 'heading', text, align, fontSize, fontWeight: '800', lineHeight: 1.16 });
const text = (value: string, align: Align = 'left'): Part => ({ type: 'subtext', text: value, align, fontSize: 16, lineHeight: 1.45 });
const art = (name: Extract<VisualMedia, { kind: 'illustration' }>['name'], height = 170, loop: 'none' | 'float' = 'none'): Part => ({
  type: 'media',
  media: { kind: 'illustration', name, height },
  align: 'center',
  layout: { animation: { entrance: 'scale_in', durationMs: 520, easing: 'spring', loop } },
});
const icon = (name: Extract<VisualMedia, { kind: 'icon3d' }>['name'], align: Align = 'center', size = 92): Part => ({
  type: 'media',
  media: { kind: 'icon3d', name, size },
  align,
  layout: { horizontalAlign: align, animation: { entrance: 'pop', durationMs: 480, easing: 'spring', loop: 'float' } },
});

type Option = [id: string, emoji: string, label: string, subtitle?: string];
const options = (list: Option[]) => list.map(([id, emoji, label, subtitle]) => ({ id, emoji, label, ...(subtitle ? { subtitle } : null) }));
const pickOne = (answerKey: string, list: Option[]): Part => ({ type: 'quiz_single', answerKey, required: true, autoAdvance: false, options: options(list) });
const pickMany = (answerKey: string, list: Option[], maxSelect?: number): Part => ({
  type: 'quiz_multi', answerKey, minSelect: 1, ...(maxSelect ? { maxSelect } : null), options: options(list),
});
const points = (list: Array<[icon: string, title: string, description: string]>): Part => ({
  type: 'feature_list', items: list.map(([emoji, heading, description], i) => ({ id: `item_${i + 1}`, icon: emoji, title: heading, description })),
});
const compare = (beforeLabel: string, afterLabel: string, rows: Array<[string, string, string]>): Part => ({
  type: 'comparison', beforeLabel, afterLabel, rows: rows.map(([metric, before, after], i) => ({ id: `row_${i + 1}`, metric, before, after })),
});
const working = (...steps: string[]): Part => ({ type: 'loader', steps, durationMs: 3000, autoAdvance: true });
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
  parts: Part[];
}

interface Draft extends Omit<FlowTemplate, 'flow'> {
  light: Look;
  dark: Look;
  /** The look the flow starts with. */
  starts?: 'light' | 'dark';
  radius: number;
  cards?: Theme['cardEffect'];
  steps: Step[];
}

function toTemplate({ light, dark, starts = 'light', radius, cards = 'none', steps, ...about }: Draft): FlowTemplate {
  const themes = { light: toTheme(light, radius, cards), dark: toTheme(dark, radius, cards === 'drop_shadow' ? 'none' : cards) };
  const screens = steps.map((step, index): ScreenInput => {
    const moves = step.parts.some((p) => p.type === 'loader' || p.type === 'permission');
    return {
      id: step.id,
      name: step.name,
      showProgress: index > 0,
      showBack: index > 0 && !step.parts.some((p) => p.type === 'loader'),
      skipAllowed: step.skip ?? false,
      contentAlign: step.at ?? 'top',
      contentGap: 14,
      animation: { transition: step.motion ?? 'slide_left', durationMs: 280, easing: 'ease_out' },
      ctaLabel: step.cta ?? 'Continue',
      // Loaders move on by themselves, and permission blocks have their own buttons.
      hideCta: moves,
      blocks: step.parts.map((part, i) => ({ ...part, id: `${step.id}_${i + 1}` }) as BlockInput),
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
    description: 'A friendly start for food and calorie apps. Asks for a goal and habits, then shows a plan that uses the answers.',
    highlights: ['Goal quiz', 'Branch for muscle gain', 'Plan in their words'],
    radius: 20,
    cards: 'drop_shadow',
    light: { bg: ['#FFEBD6', '#FFF9F2', '#FFFFFF'], surface: '#FFFFFF', picked: '#FFEDDD', border: '#F0DFCF', button: '#B93A0B', buttonText: '#FFFFFF', text: '#2B1509', muted: '#74553F', accent: '#B93A0B' },
    dark: { bg: ['#2E1A0F', '#1A100A', '#120B07'], surface: '#291A11', picked: '#43240F', border: '#46301F', button: '#FF9B57', buttonText: '#2B1205', text: '#FFF3E8', muted: '#D2B197', accent: '#FF9B57' },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Get started', at: 'bottom', motion: 'fade', parts: [art('calm_meadow', 190), badge('EAT WELL, WITHOUT THE MATH'), title('Food that fits your day', 'left', 36), text('Tell us a little about how you eat. You get a simple plan, not a list of rules.')] },
      { id: 'goal', name: 'Main goal', parts: [title('What would you like to do?'), text('You can change this later.'), pickOne('goal', [['lighter', '🌿', 'Lose some weight', 'Slowly, with food you like'], ['steady', '⚖️', 'Keep my weight', 'Feel good and eat regularly'], ['stronger', '💪', 'Build muscle', 'More protein, enough energy'], ['aware', '👀', 'Learn what I eat', 'No target, just a clear picture']])], when: [['goal', 'stronger', 'protein']] , then: 'meals' },
      { id: 'protein', name: 'Protein tip', motion: 'slide_up', at: 'center', parts: [icon('flame', 'left'), title('Protein with every meal'), text('Building muscle is easier when protein is spread over the day. We’ll show it first in your diary.'), points([['🍳', 'Morning', 'Eggs, yogurt or tofu'], ['🥗', 'Midday', 'Beans, chicken or fish'], ['🍲', 'Evening', 'Lentils, meat or tempeh']])] },
      { id: 'meals', name: 'Meals a day', parts: [title('How many meals do you usually eat?'), text('Snacks don’t count.'), pickOne('meals', [['two', '🌗', 'Two meals'], ['three', '🍽️', 'Three meals'], ['more', '🍱', 'Four or more'], ['varies', '🎲', 'It’s different every day']])] },
      { id: 'hurdles', name: 'What gets in the way', parts: [title('What makes it hard?'), text('Pick all that fit.'), pickMany('hurdles', [['time', '⏰', 'No time to cook'], ['evening', '🌙', 'Snacking in the evening'], ['out', '🥡', 'Eating out a lot'], ['logging', '📝', 'Writing everything down']])] },
      { id: 'building', name: 'Building the plan', motion: 'scale', at: 'center', parts: [art('growth_wave', 150), title('Making your plan…', 'center', 26), working('Your goal: {{answers.goal.label | eat well}}', 'Your day: {{answers.meals.label | three meals}}', 'Picking first ideas')] },
      { id: 'reminders', name: 'Meal reminders', at: 'center', parts: [icon('bell'), title('A nudge at mealtimes?', 'center'), text('One quiet reminder per meal, so you don’t have to think about it.', 'center'), ask('push', 'Remind me')] },
      { id: 'ready', name: 'Plan ready', cta: 'Log my first meal', motion: 'slide_up', at: 'center', parts: [badge('YOUR PLAN IS READY'), title('{{answers.goal.label | Eat well}}, one meal at a time'), points([['📷', 'Start with your next meal', 'A photo or a few words is enough'], ['🎯', 'A target that moves with you', 'Adjusts after your first week'], ['🌱', 'Small steps', 'One idea a day, never ten']])] },
    ],
  },
  {
    key: 'fitness',
    appName: 'Liftlane',
    kind: 'Workout planner',
    category: 'Health',
    description: 'Bold and quick, for training apps. People who train at home get an extra question about their equipment.',
    highlights: ['Dark first', 'Home equipment branch', 'Weekly schedule'],
    starts: 'dark',
    radius: 12,
    light: { bg: ['#EEF6DD', '#FAFCF5'], surface: '#FFFFFF', picked: '#E4F2C6', border: '#D8E2C5', button: '#1C2A08', buttonText: '#FFFFFF', text: '#141C08', muted: '#556043', accent: '#476B0B' },
    dark: { bg: ['#1D2A0C', '#0E120A', '#090B07'], surface: '#171C11', picked: '#26350F', border: '#313A25', button: '#C5F252', buttonText: '#141C05', text: '#F6FAEC', muted: '#A9B498', accent: '#C5F252' },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Build my week', at: 'bottom', motion: 'fade', parts: [icon('flame', 'left', 104), title('Train with a plan. Not a guess.', 'left', 40), text('Four questions. Then your first workout is ready.')] },
      { id: 'level', name: 'Experience', parts: [title('How much have you trained?'), pickOne('level', [['new', '🌱', 'I’m just starting', 'We’ll show every move'], ['back', '🔁', 'Coming back after a break', 'Easy first week'], ['regular', '🏋️', 'I train regularly', 'Straight to the good part']])] },
      { id: 'days', name: 'Days a week', parts: [title('How many days a week?'), text('Pick what you can keep up, not what sounds best.'), pickOne('days', [['two', '2️⃣', 'Two days'], ['three', '3️⃣', 'Three days'], ['four', '4️⃣', 'Four days'], ['five', '5️⃣', 'Five days']])] },
      { id: 'place', name: 'Where they train', parts: [title('Where will you train?'), pickOne('place', [['gym', '🏟️', 'At the gym'], ['home', '🏠', 'At home'], ['outside', '🌳', 'Outside']])], when: [['place', 'home', 'gear']], then: 'building' },
      { id: 'gear', name: 'Home equipment', motion: 'slide_up', parts: [title('What do you have at home?'), text('Nothing is fine too.'), pickMany('gear', [['none', '🙌', 'Just me'], ['mat', '🧘', 'A mat'], ['bands', '🎗️', 'Resistance bands'], ['weights', '🏋️', 'Dumbbells or kettlebells'], ['bar', '🚪', 'A pull-up bar']])] },
      { id: 'building', name: 'Building the week', motion: 'scale', at: 'center', parts: [art('roadmap_steps', 160), title('Planning your week…', 'center', 26), working('{{answers.days.label | Three days}} a week', 'Workouts for: {{answers.place.label | the gym}}', 'Setting your first weights')] },
      { id: 'reminders', name: 'Workout reminders', at: 'center', parts: [icon('bell'), title('Don’t skip day one', 'center'), text('We remind you on training days only.', 'center'), ask('push', 'Turn on reminders')] },
      { id: 'ready', name: 'Week ready', cta: 'Start workout 1', motion: 'slide_up', at: 'center', parts: [badge('WEEK 1 IS SET'), title('{{answers.days.label | Three days}}. You’ve got this.', 'left', 32), points([['🔥', 'Warm up', 'Five minutes, every time'], ['🏋️', 'Work out', 'Clear sets, with rest timers'], ['📈', 'Move up', 'A little more when it feels easy']])] },
    ],
  },
  {
    key: 'sleep',
    appName: 'Lullmere',
    kind: 'Sleep and meditation',
    category: 'Health',
    description: 'Slow and quiet, for sleep, breathing and meditation apps. Soft fades and few words.',
    highlights: ['Night colors', 'Soft fades', 'Bedtime reminder'],
    starts: 'dark',
    radius: 24,
    cards: 'glass',
    light: { bg: ['#DDE1FB', '#F1F2FE', '#FBFBFF'], surface: '#FFFFFF', picked: '#E3E6FF', border: '#D3D7F1', button: '#3E3FA8', buttonText: '#FFFFFF', text: '#1B1C42', muted: '#585B87', accent: '#4B4DBF' },
    dark: { bg: ['#35397F', '#191B45', '#0C0D24'], glow: true, surface: '#22255A', picked: '#363B8A', border: '#3C4080', button: '#D5D8FF', buttonText: '#17193F', text: '#F3F3FF', muted: '#B9BCE6', accent: '#AEB4FF' },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Begin', at: 'center', motion: 'fade', parts: [art('calm_meadow', 200, 'float'), title('Let the day go', 'center', 36), text('Sounds, stories and slow breathing for a softer night.', 'center')] },
      { id: 'need', name: 'What they need', motion: 'fade', parts: [title('What would help most tonight?', 'center'), pickOne('need', [['asleep', '🌙', 'Falling asleep'], ['through', '🌌', 'Sleeping through the night'], ['calm', '🍃', 'Feeling less stressed'], ['focus', '🕯️', 'A quiet moment for myself']])] },
      { id: 'mind', name: 'What keeps them up', motion: 'fade', parts: [title('What keeps you awake?', 'center'), text('Choose as many as you like.', 'center'), pickMany('awake', [['thoughts', '💭', 'A busy mind'], ['phone', '📱', 'My phone'], ['noise', '🔊', 'Noise'], ['hours', '🕰️', 'Changing hours']])] },
      { id: 'bedtime', name: 'Bedtime', motion: 'fade', parts: [title('When do you like to go to bed?', 'center'), pickOne('bedtime', [['early', '🌆', 'Before 10'], ['ten', '🌃', 'Between 10 and 11'], ['eleven', '🌙', 'Between 11 and midnight'], ['late', '🦉', 'After midnight']])] },
      { id: 'breathe', name: 'Short breath', cta: 'That felt good', motion: 'fade', at: 'center', parts: [art('focus_orbit', 220, 'float'), title('Breathe in slowly', 'center', 30), text('Hold for a moment. Then let it all out.', 'center')] },
      { id: 'reminder', name: 'Wind-down reminder', motion: 'fade', at: 'center', parts: [icon('bell'), title('A soft reminder to wind down?', 'center'), text('Half an hour before bed. No sound, just a note.', 'center'), ask('push', 'Yes, please', 'Not now')] },
      { id: 'ready', name: 'First night ready', cta: 'Start tonight', motion: 'fade', at: 'center', parts: [badge('TONIGHT', 'center'), title('Your first evening is ready', 'center'), text('Made for: {{answers.need.label | a softer night}}', 'center'), points([['🌬️', 'Three slow breaths', 'To arrive'], ['📖', 'A quiet story', 'About fifteen minutes'], ['🌧️', 'Rain until morning', 'Fades out by itself']])] },
    ],
  },
  {
    key: 'finance',
    appName: 'Pennyfold',
    kind: 'Budgeting',
    category: 'Money',
    description: 'Calm and trustworthy, for budgeting and saving apps. Explains privacy before it asks for anything.',
    highlights: ['Privacy first', 'Before and after', 'Savings goal'],
    radius: 14,
    cards: 'drop_shadow',
    light: { bg: ['#E3F3EC', '#F8FBF9'], surface: '#FFFFFF', picked: '#DDF1E7', border: '#D3E2DB', button: '#0C5A41', buttonText: '#FFFFFF', text: '#0E2A20', muted: '#4C665B', accent: '#0C6B4C' },
    dark: { bg: ['#123528', '#0C1F18', '#08140F'], surface: '#13291F', picked: '#1B4433', border: '#274638', button: '#6FE0B0', buttonText: '#06231A', text: '#ECF9F3', muted: '#A2C3B5', accent: '#6FE0B0' },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Get started', at: 'center', motion: 'fade', parts: [art('growth_wave', 200), title('Know where your money goes', 'left', 34), text('See what comes in, what goes out, and what’s left for you.')] },
      { id: 'goal', name: 'Money goal', parts: [title('What are you here for?'), pickOne('goal', [['save', '🏖️', 'Save for something', 'A trip, a home, a rainy day'], ['spend', '🧾', 'Spend less', 'Find what adds up'], ['debt', '🪜', 'Pay off debt', 'One step at a time'], ['share', '🏡', 'Budget together', 'With a partner or family']])], when: [['goal', 'save', 'target']], then: 'today' },
      { id: 'target', name: 'What they save for', motion: 'slide_up', parts: [title('What are you saving for?'), text('A goal with a name is easier to keep.'), { type: 'text_input', answerKey: 'target', placeholder: 'A week by the sea', required: false }] },
      { id: 'today', name: 'How it goes today', parts: [title('How do you keep track now?'), pickOne('today', [['none', '🤷', 'I don’t, really'], ['bank', '🏦', 'I check my bank app'], ['sheet', '📊', 'A spreadsheet'], ['app', '📱', 'Another app']])] },
      { id: 'change', name: 'Before and after', motion: 'slide_up', at: 'center', parts: [title('A clearer month'), compare('Before', 'With Pennyfold', [['Bills', 'A surprise', 'On a calendar'], ['Spending', 'A long list', 'A few groups'], ['Savings', 'What’s left', 'Set aside first']])] },
      { id: 'privacy', name: 'Privacy', cta: 'Sounds good', at: 'center', parts: [art('security_vault', 190), title('Your numbers stay yours', 'center'), points([['🔒', 'You choose what to add', 'Start by hand, connect a bank later'], ['🚫', 'No ads', 'We don’t sell your data'], ['🗑️', 'Leave any time', 'Delete everything with one tap']])] },
      { id: 'alerts', name: 'Bill alerts', at: 'center', parts: [icon('bell'), title('Hear about bills in time', 'center'), text('We tell you a few days before money leaves your account.', 'center'), ask('push', 'Turn on alerts')] },
      { id: 'ready', name: 'Budget ready', cta: 'Open my budget', motion: 'slide_up', at: 'center', parts: [art('celebration_burst', 160), title('{{answers.target | Your first budget}}: let’s begin', 'center'), text('First up: {{answers.goal.label | a clear month}}', 'center')] },
    ],
  },
  {
    key: 'language',
    appName: 'Lingolark',
    kind: 'Language learning',
    category: 'Learning',
    description: 'Playful and bright, for language and other learning apps. Ends with a daily goal people pick themselves.',
    highlights: ['Playful color', 'Level check', 'Daily goal'],
    radius: 22,
    light: { bg: ['#CFEBFF', '#EFF8FF', '#FFFFFF'], surface: '#FFFFFF', picked: '#DCF0FF', border: '#CBE0F0', button: '#0B5FA5', buttonText: '#FFFFFF', text: '#0B2740', muted: '#48637A', accent: '#0A63AB' },
    dark: { bg: ['#0F3B61', '#0B2238', '#071523'], surface: '#122D47', picked: '#1A4A73', border: '#28496A', button: '#FFD54A', buttonText: '#2B2000', text: '#F1F8FF', muted: '#A9C5DC', accent: '#FFD54A' },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Let’s go', at: 'center', motion: 'fade', parts: [icon('compass', 'center', 120), title('Say hello to a new language', 'center', 34), text('Short lessons you can do while the kettle boils.', 'center')] },
      { id: 'language', name: 'Language', parts: [title('Which language?'), pickOne('language', [['es', '🇪🇸', 'Spanish'], ['fr', '🇫🇷', 'French'], ['ja', '🇯🇵', 'Japanese'], ['de', '🇩🇪', 'German'], ['it', '🇮🇹', 'Italian']])] },
      { id: 'reason', name: 'Reason', parts: [title('Why {{answers.language.label | this language}}?'), pickOne('reason', [['travel', '✈️', 'I’m going there'], ['people', '💬', 'To talk with people I love'], ['work', '💼', 'For work or school'], ['fun', '🧠', 'Because it’s fun']])] },
      { id: 'level', name: 'Level', parts: [title('How much do you know?'), pickOne('level', [['zero', '🐣', 'Nothing yet'], ['words', '🐤', 'A few words'], ['chat', '🦜', 'I can have a simple chat'], ['good', '🦅', 'Quite a lot']])], when: [['level', 'zero', 'first_word']], then: 'pace' },
      { id: 'first_word', name: 'Start from zero', cta: 'I can do that', motion: 'slide_up', at: 'center', parts: [art('roadmap_steps', 180), title('Zero is a great place to start', 'center'), text('You begin with words you can use today: hello, thank you, and one more coffee, please.', 'center')] },
      { id: 'pace', name: 'Daily goal', parts: [title('How long each day?'), text('A little every day beats a lot on Sunday.'), pickOne('pace', [['five', '☕', '5 minutes'], ['ten', '🚋', '10 minutes'], ['fifteen', '🎧', '15 minutes'], ['twenty', '🔥', '20 minutes']])] },
      { id: 'reminder', name: 'Practice reminder', at: 'center', parts: [icon('bell'), title('Shall we remind you to practice?', 'center'), text('Once a day, at a time you choose.', 'center'), ask('push', 'Remind me')] },
      { id: 'ready', name: 'First lesson ready', cta: 'Start lesson 1', motion: 'scale', at: 'center', parts: [art('celebration_burst', 180), title('{{answers.language.label | Your language}}, {{answers.pace.label | a little}} a day', 'center'), text('Your first lesson takes about three minutes.', 'center')] },
    ],
  },
  {
    key: 'habits',
    appName: 'Steadfern',
    kind: 'Habits and focus',
    category: 'Lifestyle',
    description: 'Simple and warm, for habit, focus and planner apps. Uses the person’s name and up to three habits.',
    highlights: ['Uses their name', 'Pick up to three', 'Morning or evening'],
    radius: 16,
    light: { bg: ['#D9F1EE', '#F4FBFA'], surface: '#FFFFFF', picked: '#D6F0EC', border: '#CBE1DE', button: '#0B5F5A', buttonText: '#FFFFFF', text: '#0A2A28', muted: '#47625F', accent: '#0B6E68' },
    dark: { bg: ['#0F3F3C', '#0A2423', '#071716'], surface: '#112F2D', picked: '#17504C', border: '#264D4A', button: '#5EE3D6', buttonText: '#04211F', text: '#EAFAF8', muted: '#9FC6C2', accent: '#5EE3D6' },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Start small', at: 'center', motion: 'fade', parts: [art('focus_orbit', 210, 'float'), title('Small things, done often', 'center', 34), text('Pick a few habits. We help you keep them.', 'center')] },
      { id: 'name', name: 'Name', parts: [title('What should we call you?'), text('Only you will see this.'), { type: 'text_input', answerKey: 'name', placeholder: 'Your first name', required: false }] },
      { id: 'habits', name: 'Habits', parts: [title('What would you like to do more, {{answers.name | friend}}?'), text('Up to three to begin with.'), pickMany('habits', [['move', '🚶', 'Move my body'], ['read', '📖', 'Read'], ['water', '💧', 'Drink water'], ['early', '🌙', 'Go to bed earlier'], ['tidy', '🧺', 'Tidy up'], ['quiet', '🧘', 'Sit quietly']], 3)] },
      { id: 'moment', name: 'Best moment', parts: [title('When is your best moment?'), pickOne('moment', [['morning', '🌅', 'In the morning'], ['noon', '☀️', 'During the day'], ['evening', '🌇', 'In the evening']])] },
      { id: 'how', name: 'How it works', cta: 'I like that', at: 'center', motion: 'slide_up', parts: [title('Three rules, that’s all'), points([['🌱', 'Make it tiny', 'Two minutes counts'], ['🔗', 'Tie it to something', 'After coffee, before the news'], ['🤝', 'Miss a day? Fine.', 'Just don’t miss two']])] },
      { id: 'reminder', name: 'Reminder', at: 'center', parts: [icon('bell'), title('One reminder a day', 'center'), text('We’ll send it {{answers.moment.label | at a good moment}}.', 'center'), ask('push', 'Sounds good')] },
      { id: 'ready', name: 'Ready', cta: 'Begin day 1', motion: 'slide_up', at: 'center', parts: [art('celebration_burst', 160), badge('DAY 1', 'center'), title('You’re all set, {{answers.name | friend}}', 'center'), text('Today: {{answers.habits.label | one small thing}}', 'center')] },
    ],
  },
  {
    key: 'recipes',
    appName: 'Spoonfable',
    kind: 'Recipes and meal plans',
    category: 'Food',
    description: 'Warm and homely, for recipe, grocery and meal-planning apps. Asks what to leave out before what to cook.',
    highlights: ['Diet and allergies', 'Household size', 'Weekly menu'],
    radius: 18,
    cards: 'drop_shadow',
    light: { bg: ['#FFE1DB', '#FFF6F2', '#FFFDFB'], surface: '#FFFFFF', picked: '#FFE7E1', border: '#F1D6CF', button: '#A92A20', buttonText: '#FFFFFF', text: '#33110D', muted: '#7A514A', accent: '#A92A20' },
    dark: { bg: ['#3D1713', '#210E0C', '#150908'], surface: '#331815', picked: '#54211C', border: '#53302B', button: '#FF9A8A', buttonText: '#330B06', text: '#FFF1EE', muted: '#D9ABA3', accent: '#FF9A8A' },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Let’s cook', at: 'bottom', motion: 'fade', parts: [art('celebration_burst', 190), title('What’s for dinner? Solved.', 'left', 40), text('A week of meals you’ll want to cook, and one shopping list.')] },
      { id: 'diet', name: 'Diet', parts: [title('Anything we should know?'), text('We never suggest what you don’t eat.'), pickMany('diet', [['all', '🍽️', 'I eat everything'], ['veg', '🥕', 'Vegetarian'], ['vegan', '🌱', 'Vegan'], ['gluten', '🌾', 'No gluten'], ['dairy', '🥛', 'No dairy'], ['nuts', '🥜', 'No nuts']])] },
      { id: 'people', name: 'Household', parts: [title('Who are you cooking for?'), pickOne('people', [['one', '🙋', 'Just me'], ['two', '👫', 'Two of us'], ['family', '👨‍👩‍👧', 'A family with kids'], ['many', '🎉', 'A full table']])] },
      { id: 'time', name: 'Time to cook', parts: [title('How long do you want to cook?'), text('On a normal weekday.'), pickOne('time', [['quick', '⚡', '15 minutes', 'Few steps, one pan'], ['normal', '⏲️', '30 minutes', 'A proper dinner'], ['slow', '🫕', 'I like to take my time', 'Stews, bakes and bread']])] },
      { id: 'taste', name: 'Taste', parts: [title('Pick a few favorites'), pickMany('taste', [['italian', '🍝', 'Italian'], ['mexican', '🌮', 'Mexican'], ['asian', '🍜', 'Noodles and rice'], ['indian', '🍛', 'Curries'], ['fresh', '🥗', 'Fresh and light'], ['comfort', '🥧', 'Comfort food']], 4)] },
      { id: 'building', name: 'Writing the menu', motion: 'scale', at: 'center', parts: [art('focus_orbit', 160), title('Writing your menu…', 'center', 26), working('Cooking for: {{answers.people.label | you}}', 'Weekday dinners: {{answers.time.label | 30 minutes}}', 'Making one shopping list')] },
      { id: 'ready', name: 'Menu ready', cta: 'See my menu', motion: 'slide_up', at: 'center', parts: [badge('THIS WEEK'), title('Five dinners, one list'), points([['🗓️', 'Swap any meal', 'Don’t feel like it? Pick another'], ['🛒', 'Shop once', 'Sorted by aisle'], ['👩‍🍳', 'Cook step by step', 'With timers built in']])] },
    ],
  },
  {
    key: 'dating',
    appName: 'Sparkmoor',
    kind: 'Dating',
    category: 'Lifestyle',
    description: 'Warm and respectful, for dating and friend-finding apps. Says how safety works before it asks for a location.',
    highlights: ['Uses their name', 'Safety first', 'Location prompt'],
    radius: 28,
    light: { bg: ['#FFD9E8', '#FFF1F6', '#FFFBFD'], surface: '#FFFFFF', picked: '#FFE1EC', border: '#F3D0DE', button: '#A3154F', buttonText: '#FFFFFF', text: '#37091D', muted: '#7B4A5F', accent: '#A3154F' },
    dark: { bg: ['#6A1743', '#310C2A', '#170714'], glow: true, surface: '#3C1433', picked: '#64204D', border: '#612C50', button: '#FF9CC2', buttonText: '#3B0720', text: '#FFF0F6', muted: '#E0B0C8', accent: '#FF9CC2' },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Meet someone', at: 'center', motion: 'fade', parts: [icon('heart', 'center', 116), title('Meet people, not profiles', 'center', 36), text('Fewer matches a day. Better conversations.', 'center')] },
      { id: 'name', name: 'First name', parts: [title('What’s your first name?'), text('This is how you’ll appear.'), { type: 'text_input', answerKey: 'name', placeholder: 'First name', required: true }] },
      { id: 'looking', name: 'Looking for', parts: [title('Hi {{answers.name | there}}! What are you looking for?'), pickOne('looking', [['long', '💞', 'Something serious'], ['open', '🌤️', 'Let’s see where it goes'], ['friends', '🫶', 'New friends'], ['unsure', '💭', 'I’m not sure yet']])] },
      { id: 'likes', name: 'Interests', parts: [title('What do you love doing?'), text('Pick up to five. They make good first messages.'), pickMany('likes', [['music', '🎶', 'Live music'], ['food', '🍜', 'Trying new food'], ['nature', '🥾', 'Long walks'], ['film', '🎬', 'Films'], ['games', '🎲', 'Board games'], ['art', '🎨', 'Making things'], ['pets', '🐕', 'Animals']], 5)] },
      { id: 'safety', name: 'Safety', cta: 'I agree', at: 'center', motion: 'slide_up', parts: [icon('shield', 'left'), title('Be kind. Stay safe.'), points([['🙂', 'Real people', 'Profiles are checked before they appear'], ['🚩', 'Easy to report', 'On every profile and message'], ['📍', 'Never your exact place', 'Others only see how far away you are']])] },
      { id: 'nearby', name: 'Location', at: 'center', parts: [icon('compass'), title('Find people near you', 'center'), text('We use your area only to show who’s close.', 'center'), ask('location', 'Share my area', 'Not now')] },
      { id: 'ready', name: 'Ready', cta: 'See today’s people', motion: 'scale', at: 'center', parts: [art('celebration_burst', 170), title('You’re in, {{answers.name | friend}}', 'center', 32), text('You’re here for: {{answers.looking.label | a good conversation}}', 'center')] },
    ],
  },
  {
    key: 'journal',
    appName: 'Pagefern',
    kind: 'Journaling and mood',
    category: 'Lifestyle',
    description: 'Paper-like and private, for journaling, mood and mental-health apps. Writing starts inside the onboarding.',
    highlights: ['First entry inside', 'Private by design', 'Gentle tone'],
    radius: 10,
    light: { bg: ['#F8F1E3', '#FDFAF3'], surface: '#FFFEFA', picked: '#EFE4FA', border: '#E5DAC6', button: '#4F2D7F', buttonText: '#FFFFFF', text: '#2A2036', muted: '#675B70', accent: '#5E389A' },
    dark: { bg: ['#2C2140', '#1B1528', '#120E1B'], surface: '#292039', picked: '#43305F', border: '#443757', button: '#D3B8FF', buttonText: '#26113F', text: '#F7F1FF', muted: '#C1B3D3', accent: '#D3B8FF' },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Open a new page', at: 'center', motion: 'fade', parts: [title('A quiet page for loud days', 'left', 40), text('Write a line or a whole chapter. Nobody else is reading.'), art('calm_meadow', 190)] },
      { id: 'mood', name: 'Mood', parts: [title('How are you, right now?'), pickOne('mood', [['good', '😊', 'Good'], ['okay', '🙂', 'Okay'], ['tired', '😴', 'Tired'], ['heavy', '🌧️', 'A bit heavy'], ['unsure', '🌫️', 'Hard to say']])], when: [['mood', 'heavy', 'gentle']], then: 'first_line' },
      { id: 'gentle', name: 'Kind words', cta: 'Thank you', motion: 'fade', at: 'center', parts: [icon('heart', 'left'), title('Thank you for telling us'), text('You don’t have to fix anything here. If it gets too much, please talk to someone you trust or a doctor.')] },
      { id: 'first_line', name: 'First line', cta: 'Keep it', skip: true, parts: [title('One line about today'), text('It becomes your first entry.'), { type: 'text_input', answerKey: 'first_line', placeholder: 'Today I noticed…', required: false }] },
      { id: 'why', name: 'Reason to write', parts: [title('What would you like from writing?'), pickMany('why', [['clear', '🧹', 'Clear my head'], ['remember', '📷', 'Remember small things'], ['patterns', '🔎', 'See patterns in my mood'], ['thanks', '🙏', 'Be more grateful']])] },
      { id: 'private', name: 'Privacy', cta: 'Good to know', at: 'center', motion: 'slide_up', parts: [art('security_vault', 190), title('Your words are yours', 'center'), text('Lock the app with your face or a code. Export or delete everything, whenever you want.', 'center')] },
      { id: 'reminder', name: 'Reminder', at: 'center', parts: [icon('bell'), title('A gentle nudge to write?', 'center'), text('We never show your words in a notification.', 'center'), ask('push', 'Yes, please', 'No, thank you')] },
      { id: 'ready', name: 'Ready', cta: 'Go to my journal', motion: 'fade', at: 'center', parts: [badge('PAGE ONE'), title('You’ve already started', 'left', 32), text('“{{answers.first_line | Today is a good day to begin.}}”'), points([['✍️', 'A question a day', 'If you don’t know what to write'], ['🌤️', 'Your month in moods', 'After the first week']])] },
    ],
  },
  {
    key: 'saas',
    appName: 'Crewlane',
    kind: 'Team software',
    category: 'Work',
    description: 'Fast and tidy, for work and team apps. Every step can be skipped, and solo users don’t see team questions.',
    highlights: ['Skippable', 'Solo or team branch', 'Workspace name'],
    radius: 10,
    light: { bg: ['#F4F5F9'], surface: '#FFFFFF', picked: '#E6EAFE', border: '#DADDE8', button: '#2F3FC4', buttonText: '#FFFFFF', text: '#12152B', muted: '#575C75', accent: '#2F3FC4' },
    dark: { bg: ['#0E1020'], surface: '#181B30', picked: '#262D5C', border: '#2C3050', button: '#FFFFFF', buttonText: '#0E1020', text: '#F4F5FF', muted: '#A7ACCB', accent: '#95A2FF' },
    steps: [
      { id: 'welcome', name: 'Welcome', cta: 'Set up my workspace', at: 'center', motion: 'fade', parts: [art('roadmap_steps', 190), title('Work that moves in one lane', 'left', 34), text('Plans, notes and tasks in one place. Set up takes a minute.')] },
      { id: 'role', name: 'Role', skip: true, parts: [title('What do you do?'), pickOne('role', [['product', '🧭', 'Product'], ['design', '🎨', 'Design'], ['build', '🛠️', 'Engineering'], ['grow', '📣', 'Marketing or sales'], ['run', '📋', 'Operations']])] },
      { id: 'size', name: 'Team size', skip: true, parts: [title('Who will use it?'), pickOne('size', [['solo', '🙋', 'Just me'], ['small', '👥', '2 to 10 people'], ['mid', '🏢', '11 to 50 people'], ['big', '🏙️', 'More than 50']])], when: [['size', 'solo', 'first']], then: 'workspace' },
      { id: 'workspace', name: 'Workspace name', skip: true, parts: [title('Name your workspace'), text('Your team’s or company’s name works well.'), { type: 'text_input', answerKey: 'workspace', placeholder: 'Northside Studio', required: false }] },
      { id: 'first', name: 'First job', skip: true, parts: [title('What will you do first?'), text('We’ll set up the right boards.'), pickMany('first', [['plan', '🗺️', 'Plan a project'], ['track', '✅', 'Track tasks'], ['notes', '📝', 'Share notes'], ['bugs', '🐞', 'Collect requests and bugs']])] },
      { id: 'building', name: 'Setting up', motion: 'scale', at: 'center', parts: [art('focus_orbit', 160), title('Setting up {{answers.workspace | your workspace}}…', 'center', 26), working('Adding boards for: {{answers.first.label | your first project}}', 'Making it work for: {{answers.role.label | your role}}', 'Opening the doors')] },
      { id: 'ready', name: 'Ready', cta: 'Open workspace', motion: 'slide_up', at: 'center', parts: [badge('READY'), title('{{answers.workspace | Your workspace}} is ready'), points([['➕', 'Add your first task', 'A title is enough'], ['✉️', 'Invite people', 'When you’re ready'], ['⌨️', 'Find anything', 'Search opens from every screen']])] },
    ],
  },
];

export const FLOW_TEMPLATES: FlowTemplate[] = DRAFTS.map(toTemplate);
