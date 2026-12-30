/**
 * A flow for the demo apps with everything that is hard to judge on a computer: video, icons, fonts,
 * touch, sounds, shaking, tilting and results. Each screen says what to do and what should happen.
 */
import { withFontFiles } from '../packages/core/dist/fontList.js';
import { iconPath } from '../packages/core/dist/iconList.js';
import * as core from '../packages/core/dist/index.js';

const art = (name) => `https://cdn.jsdelivr.net/gh/kopees-org/kopees@main/packages/mcp/art/${name}`;

const heading = (text, more = {}) => ({ id: 'title', type: 'heading', text, ...more });
const what = (text) => ({ id: 'what', type: 'subtext', text });
const show = (library, style, name = 'bell') => ({
  id: library,
  type: 'icon',
  icon: 'sparkles',
  iconUrl: `https://api.kopees.com${iconPath({ library, style, name })}`,
  size: 34,
  containerSize: 58,
  align: 'center',
  action: 'none',
});
/** Jumps up and lands again. */
const jump = (kind, id) => [
  { kind, id, y: -12, scale: 1.25, durationMs: 260, easing: 'ease_out' },
  { kind, id, y: 0, scale: 1, durationMs: 420, easing: 'spring' },
];

export const featureCheck = withFontFiles(
  core.FlowSchema.parse({
    id: 'feature_check',
    placement: 'feature_check',
    name: 'Feature check',
    entryScreenId: 'video',
    theme: { ...core.DEMO_FLOW.theme, headingFont: 'Playfair Display', bodyFont: 'Inter' },
    screens: [
      {
        id: 'video',
        name: 'Video',
        blocks: [
          heading('1. Video'),
          {
            id: 'clip',
            type: 'media',
            media: {
              kind: 'image_url',
              url: art('valley.jpg'),
              alt: 'A bee on a flower',
              width: 320,
              height: 190,
              video: { url: 'https://flutter.github.io/assets-for-api-docs/assets/videos/bee.mp4', loop: true },
            },
          },
          what('You see hills first, then a bee that moves, without sound. If the hills stay, the video did not load.'),
        ],
      },
      {
        id: 'icons',
        name: 'Icons and fonts',
        contentGap: 8,
        blocks: [
          heading('2. Icons and fonts', { textStyle: { family: 'Playfair Display', weight: 700, italic: true } }),
          what('Five different bells. Sparkles instead of a bell mean that an icon did not load. The title is slanted and has serifs.'),
          show('phosphor', 'bold'),
          show('material', 'rounded', 'notifications'),
          show('hugeicons', 'rounded'),
          show('tabler', 'filled'),
          show('lucide', 'line'),
        ],
      },
      {
        id: 'touch',
        name: 'Touch and sound',
        contentAlign: 'top',
        blocks: [
          heading('3. Touch and sound'),
          what('Turn the sound on. Tap the avocado: it jumps with a pop. Hold the fox: it spins with a chime. Swipe up: both fly up with a whoosh.'),
        ],
        decor: {
          items: [
            { id: 'avocado', sticker: 'avocado', x: 28, y: 62, size: 110 },
            { id: 'fox', sticker: '🦊', x: 72, y: 62, size: 110 },
          ],
        },
        interactions: [
          { id: 'pop', on: 'tap', tapId: 'avocado', label: 'Avocado, jumps', steps: jump('sticker', 'avocado'), sound: { source: 'pop' } },
          {
            id: 'spin',
            on: 'hold',
            tapId: 'fox',
            label: 'Fox, spins when held',
            steps: [{ kind: 'sticker', id: 'fox', rotate: 360, durationMs: 900 }, { kind: 'sticker', id: 'fox', rotate: 0, durationMs: 0 }],
            sound: { source: 'chime' },
          },
          {
            id: 'fly',
            on: 'swipe',
            direction: 'up',
            steps: [
              { kind: 'sticker', id: 'avocado', y: -18, durationMs: 400, easing: 'ease_out' },
              { kind: 'sticker', id: 'fox', y: -18, durationMs: 400, easing: 'ease_out', withPrevious: true },
              { kind: 'sticker', id: 'avocado', y: 0, durationMs: 700, easing: 'spring' },
              { kind: 'sticker', id: 'fox', y: 0, durationMs: 700, easing: 'spring', withPrevious: true },
            ],
            sound: { source: 'whoosh' },
          },
        ],
      },
      {
        id: 'motion',
        name: 'Shake and tilt',
        contentAlign: 'top',
        inkColor: '#FFFFFF',
        backgroundMedia: {
          media: { kind: 'image_url', url: art('valley.jpg'), alt: '' },
          layers: [
            { id: 'sky', url: art('valley-sky.jpg'), tilt: 1 },
            { id: 'sun', url: art('valley-sun.webp'), tilt: 4 },
            { id: 'hills', url: art('valley-hills.webp'), tilt: 8 },
          ],
          overlayOpacity: 0,
        },
        blocks: [
          { id: 'top', type: 'spacer', heightPx: 110 },
          heading('4. Tilt and shake', { textColor: '#FFFFFF' }),
          { ...what('Tilt the phone: sun and hills move apart. Shake it: a bell rings and the sun jumps.'), textColor: '#FFFFFF' },
        ],
        interactions: [{ id: 'shaken', on: 'shake', steps: jump('layer', 'sun'), sound: { source: 'bell' } }],
      },
      {
        id: 'rain',
        name: 'Long sound',
        blocks: [
          { id: 'cloud', type: 'media', media: { kind: 'emoji', value: '🌧️' } },
          heading('5. Rain'),
          what('It rains for as long as this screen is open. The sound has to stop when you go on, and when you leave the app.'),
        ],
        interactions: [{ id: 'raining', on: 'open', sound: { source: 'rain', volume: 60, loop: true } }],
      },
      {
        id: 'quiz',
        name: 'Quiz',
        blocks: [
          heading('6. Results'),
          {
            id: 'bird',
            type: 'quiz_single',
            answerKey: 'bird',
            question: 'Which bird can not fly?',
            options: [
              { id: 'penguin', label: 'Penguin' },
              { id: 'swift', label: 'Swift' },
            ],
          },
          { id: 'score', type: 'subtext', text: 'Your score: {{calc.score | not there yet}}. Penguin gives 100 with a success sound, Swift gives 0.' },
        ],
        interactions: [{ id: 'right', on: 'answer', tapId: 'bird', value: 'penguin', steps: jump('block', 'score'), sound: { source: 'success' } }],
      },
      {
        id: 'done',
        name: 'Done',
        blocks: [heading('That was all'), what('You scored {{calc.score | nothing}}. After the button, the list shows calc.score with your answers.')],
        ctaLabel: 'Finish',
      },
    ],
    calculations: [{ key: 'score', formula: 'bird', decimals: 0, points: { bird: { penguin: 100, swift: 0 } } }],
  }),
);
