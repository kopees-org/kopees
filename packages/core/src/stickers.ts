import type { IllustrationShape, ShapeColor } from './visuals.js';

/**
 * Drawn stickers, original to Kopees. Each is made of ovals, rounded rectangles, triangles and
 * lines in a 100 by 100 box, so the SDK draws them with plain views: no image files to host or load.
 *
 * Shapes marked `inner` lie inside the others and don't widen the white edge around the sticker.
 */
export type StickerShape = IllustrationShape & { inner?: boolean };

export const STICKER_BOX = 100;

type Turn = { rotate?: number; opacity?: number };
type Corners = number | [number, number, number, number];

const oval = (cx: number, cy: number, rx: number, ry: number, fill: ShapeColor, more: Turn = {}): StickerShape => ({ kind: 'oval', cx, cy, rx, ry, fill, ...more });
const box = (x: number, y: number, width: number, height: number, radius: Corners, fill: ShapeColor, more: Turn = {}): StickerShape => ({ kind: 'rect', x, y, width, height, radius, fill, ...more });
const tip = (x: number, y: number, length: number, base: number, rotate: number, fill: ShapeColor): StickerShape => ({ kind: 'triangle', x, y, length, base, rotate, fill });
const line = (points: Array<[number, number]>, color: ShapeColor, width: number, opacity?: number): StickerShape => ({ kind: 'line', points, color, width, opacity });
const loop = (cx: number, cy: number, rx: number, ry: number, stroke: ShapeColor, strokeWidth: number): StickerShape => ({ kind: 'oval', cx, cy, rx, ry, stroke, strokeWidth });
const inside = (...shapes: StickerShape[]): StickerShape[] => shapes.map((s) => ({ ...s, inner: true }));
/** Copies of a shape around a point, evenly turned. */
const around = (n: number, make: (degrees: number) => StickerShape, from = 0): StickerShape[] => Array.from({ length: n }, (_, i) => make(from + (i * 360) / n));
/** A point at a distance from the middle, by angle: 0 is up, 90 is right. */
const at = (degrees: number, distance: number, cx = 50, cy = 50): [number, number] => [
  Math.round((cx + Math.sin((degrees * Math.PI) / 180) * distance) * 100) / 100,
  Math.round((cy - Math.cos((degrees * Math.PI) / 180) * distance) * 100) / 100,
];

const INK = '#2A2433';
const eyes = (x1: number, x2: number, y: number, r = 3, color = INK): StickerShape[] => inside(oval(x1, y, r, r * 1.15, color), oval(x2, y, r, r * 1.15, color));
const smile = (cx: number, cy: number, w: number, color = INK, width = 3): StickerShape =>
  ({ ...line([[cx - w, cy], [cx - w * 0.55, cy + w * 0.55], [cx, cy + w * 0.75], [cx + w * 0.55, cy + w * 0.55], [cx + w, cy]], color, width), inner: true });

const heart = (color: string, shine: string, cx = 50, cy = 50, s = 1): StickerShape[] => [
  box(cx - 21 * s, cy - 18 * s, 42 * s, 42 * s, [4 * s, 4 * s, 7 * s, 4 * s], color, { rotate: 45 }),
  oval(cx - 15.5 * s, cy - 13 * s, 21 * s, 21 * s, color),
  oval(cx + 15.5 * s, cy - 13 * s, 21 * s, 21 * s, color),
  ...inside(oval(cx - 20 * s, cy - 19 * s, 7 * s, 4.5 * s, shine, { rotate: -38 })),
];
const star = (color: string, cx = 50, cy = 52, r = 44): StickerShape[] => [
  ...around(5, (d) => { const [x, y] = at(d, r, cx, cy); return tip(x, y, r, r * 0.65, d, color); }),
  oval(cx, cy, r * 0.36, r * 0.36, color),
];
const coin = (cx: number, cy: number, r: number): StickerShape[] => [
  oval(cx, cy + r * 0.12, r, r, '#D98A00'), oval(cx, cy, r, r, '#FFC83A'),
  ...inside(loop(cx, cy, r * 0.74, r * 0.74, '#E9A20C', r * 0.09), box(cx - r * 0.09, cy - r * 0.4, r * 0.18, r * 0.8, r * 0.09, '#B87503'), oval(cx - r * 0.5, cy - r * 0.55, r * 0.2, r * 0.1, '#FFF1BF', { rotate: -42 })),
];
const flower = (petal: string, middle: string, cx = 50, cy = 50, r = 44, n = 6): StickerShape[] => [
  ...around(n, (d) => { const [x, y] = at(d, r * 0.6, cx, cy); return oval(x, y, r * 0.28, r * 0.42, petal, { rotate: d }); }),
  ...inside(oval(cx, cy, r * 0.3, r * 0.3, middle)),
];
const leaf = (x: number, y: number, size: number, color: string, rotate: number): StickerShape => box(x, y, size, size, [0, size, 0, size], color, { rotate });

export const STICKERS = {
  // Food
  avocado: [
    oval(50, 32, 19, 23, '#2F6B34'), oval(50, 62, 30, 31, '#2F6B34'),
    ...inside(oval(50, 33, 14.5, 18.5, '#D7EE8E'), oval(50, 62, 25, 26, '#D7EE8E'), oval(50, 62, 20, 21, '#EEF9BE'), oval(50, 65, 13.5, 13.5, '#8A4B22'), oval(45.5, 60, 4, 3, '#C98B57', { rotate: -35 })),
  ],
  egg: [
    oval(44, 46, 30, 27, '#FFFDF6'), oval(62, 58, 27, 24, '#FFFDF6'), oval(38, 62, 24, 20, '#FFFDF6'),
    ...inside(oval(52, 53, 15.5, 15.5, '#F59A0B'), oval(51, 51.5, 14, 14, '#FFC02E'), oval(46, 46, 4.5, 3, '#FFF0B8', { rotate: -35 })),
  ],
  strawberry: [
    box(24, 24, 52, 60, [24, 24, 30, 30], '#F0344E'), oval(50, 72, 19, 20, '#F0344E'),
    ...inside(...([[36, 44], [50, 40], [64, 44], [42, 57], [58, 57], [50, 70], [36, 67], [64, 67]] as const).map(([x, y]) => oval(x, y, 1.9, 2.9, '#FFE08A'))),
    ...around(5, (d) => { const [x, y] = at(d, 10, 50, 23); return oval(x, y, 5, 12, '#2FA84F', { rotate: d }); }, 90),
    line([[50, 22], [53, 9]], '#23853C', 5),
  ],
  carrot: [
    ...[-34, 0, 34].map((d) => { const [x, y] = at(d, 16, 62, 30); return oval(x, y, 6, 17, '#37A846', { rotate: d }); }),
    tip(26, 95, 68, 32, 205, '#FF7A1A'), oval(56, 34, 15.5, 13, '#FF7A1A', { rotate: 25 }),
    ...inside(line([[47, 46], [57, 50]], '#D95A05', 3), line([[45, 62], [38, 59]], '#D95A05', 3), line([[34, 70], [41, 74]], '#D95A05', 3)),
  ],
  toast: [
    box(17, 38, 66, 50, [8, 8, 12, 12], '#B8691F'), oval(32, 33, 18, 16, '#B8691F'), oval(68, 33, 18, 16, '#B8691F'), box(32, 17.5, 36, 30, 6, '#B8691F'),
    ...inside(box(23, 38, 54, 44, [4, 4, 8, 8], '#FFD995'), oval(35, 34, 13, 11.5, '#FFD995'), oval(65, 34, 13, 11.5, '#FFD995'), box(34, 23, 32, 24, 4, '#FFD995'), box(40, 47, 22, 18, 5, '#FFF3B0', { rotate: -10 })),
  ],
  orange: [
    oval(50, 50, 42, 42, '#FF8A00'),
    ...inside(oval(50, 50, 36, 36, '#FFE9C2'), ...around(8, (d) => { const [x, y] = at(d, 4); return tip(x, y, 28, 18, d + 180, '#FFA62B'); }), oval(50, 50, 3, 3, '#FFE9C2')),
  ],
  broccoli: [
    box(39, 50, 22, 40, [4, 4, 10, 10], '#9BCB5A'), line([[43, 66], [27, 50]], '#9BCB5A', 11), line([[57, 66], [73, 50]], '#9BCB5A', 11),
    oval(28, 42, 18, 17, '#2E9143'), oval(72, 42, 18, 17, '#2E9143'), oval(50, 28, 23, 20, '#37A64D'), oval(50, 46, 17, 13, '#37A64D'),
    ...inside(oval(43, 22, 4, 3, '#6CCB74'), oval(58, 31, 3.5, 2.6, '#6CCB74'), oval(26, 39, 3.5, 2.6, '#6CCB74'), oval(74, 37, 3.5, 2.6, '#6CCB74')),
  ],
  tomato: [
    oval(50, 56, 38, 33, '#EE3B2B'), ...inside(oval(33, 46, 8, 5, '#FF9385', { rotate: -35 })),
    ...around(5, (d) => { const [x, y] = at(d, 11, 50, 28); return oval(x, y, 4.5, 12, '#2F9B45', { rotate: d }); }), line([[50, 27], [52, 13]], '#23803A', 5),
  ],
  lemon: [
    oval(50, 50, 38, 28, '#FFD91F', { rotate: -24 }), oval(86, 34, 8, 6.5, '#FFD91F', { rotate: -24 }), oval(14, 66, 7, 6, '#FFD91F', { rotate: -24 }),
    ...inside(oval(38, 42, 12, 5, '#FFF3A3', { rotate: -28 })), leaf(62, 9, 22, '#3BA44B', 8),
  ],
  chili: [
    line([[24, 30], [34, 50], [50, 66], [72, 78], [88, 80]], '#E4252F', 17), ...inside(line([[31, 37], [40, 52], [54, 64]], '#FF7F7F', 4)),
    oval(23, 26, 12, 9, '#2F9B45', { rotate: -25 }), line([[20, 22], [13, 9]], '#23803A', 6),
  ],
  mushroom: [
    box(36, 46, 28, 44, [6, 6, 14, 14], '#FFF1DC'), box(10, 14, 80, 44, [40, 40, 14, 14], '#E5483D'),
    ...inside(oval(33, 33, 8.5, 7, '#FFF1DC'), oval(58, 26, 7, 5.5, '#FFF1DC'), oval(73, 43, 7.5, 6, '#FFF1DC'), box(36, 58, 28, 5, 0, '#E9CFA9')),
    ...eyes(44, 56, 70, 2.6), smile(50, 75, 4.5, INK, 2.4),
  ],
  pot: [
    oval(12, 52, 9, 6, '#24456B'), oval(88, 52, 9, 6, '#24456B'), box(16, 40, 68, 46, [6, 6, 20, 20], '#3C78C2'), box(13, 34, 74, 11, 5.5, '#24456B'), box(20, 25, 60, 12, [12, 12, 2, 2], '#5D98DF'), oval(50, 21, 7, 6, '#24456B'),
    ...inside(box(23, 52, 7, 22, 3.5, '#7DB2EF'), box(20, 45, 60, 3, 0, '#2F63A5')),
  ],
  bowl: [
    oval(36, 40, 15, 13, '#F0344E'), oval(58, 36, 14, 14, '#FFC02E'), oval(73, 44, 12, 11, '#3BA44B'), oval(24, 47, 10, 9, '#8BD450'), oval(50, 45, 12, 10, '#FF8A3D'),
    box(8, 48, 84, 40, [6, 6, 42, 42], '#FFFFFF'), ...inside(box(8, 48, 84, 8, 4, '#EADCF9'), box(17, 64, 66, 5, 2, '#7C5CE0'), box(24, 73, 52, 4, 2, '#CFC0F5')),
  ],
  // Sport
  dumbbell: [
    box(24, 44, 52, 12, 4, '#8C93A6'), box(6, 38, 9, 24, 4, '#1F2333'), box(85, 38, 9, 24, 4, '#1F2333'), box(12, 24, 15, 52, 6, '#FF4F2E'), box(73, 24, 15, 52, 6, '#FF4F2E'),
    ...inside(box(15, 30, 4, 32, 2, '#FFA593'), box(76, 30, 4, 32, 2, '#FFA593'), box(30, 46, 40, 3, 1.5, '#C5CAD8')),
  ],
  kettlebell: [
    { kind: 'rect', x: 31, y: 13, width: 38, height: 36, radius: 16, stroke: '#1F2333', strokeWidth: 9 }, oval(50, 62, 32, 29, '#2C3145'), box(32, 80, 36, 11, 4, '#1F2333'),
    ...inside(oval(50, 62, 15, 15, '#D6FF3D'), oval(35, 49, 6, 4, '#6B7390', { rotate: -38 }), line([[45, 62], [49, 66], [56, 57]], '#1F2333', 4)),
  ],
  timer: [
    box(43, 5, 14, 14, 4, '#1F2333'), line([[79, 24], [84, 19]], '#1F2333', 9), oval(50, 55, 37, 37, '#1F2333'),
    ...inside(oval(50, 55, 29, 29, '#FFFFFF'), ...around(12, (d) => { const [x, y] = at(d, 24, 50, 55); return oval(x, y, 1.6, 1.6, '#A6ACBC'); }), line([[50, 55], [50, 37]], '#FF4F2E', 5), line([[50, 55], [62, 61]], '#1F2333', 5), oval(50, 55, 4.5, 4.5, '#1F2333')),
  ],
  medal: [
    box(27, 4, 18, 42, 2, '#2F6BFF', { rotate: -18 }), box(55, 4, 18, 42, 2, '#FF4F2E', { rotate: 18 }), oval(50, 64, 29, 29, '#E29A00'),
    ...inside(oval(50, 64, 23.5, 23.5, '#FFCB3D'), ...star('#FFF4CC', 50, 65, 17)),
  ],
  bolt: [tip(65, 3, 58, 33, 24, '#FFC400'), tip(35, 97, 58, 33, 204, '#FFC400')],
  bottle: [
    box(38, 4, 24, 14, 5, '#1F2333'), box(28, 17, 44, 76, [14, 14, 13, 13], '#35B6FF'),
    ...inside(box(28, 40, 44, 20, 0, '#FFFFFF'), box(34, 25, 5, 60, 2.5, '#A4E0FF'), line([[44, 50], [49, 54], [58, 46]], '#1383C6', 4)),
  ],
  // Night
  moon: [
    oval(50, 50, 41, 41, '#FFDD7A'), ...inside(oval(38, 34, 7, 6, '#F2BE4B'), oval(66, 30, 4.5, 4, '#F2BE4B'), oval(70, 66, 7, 6, '#F2BE4B'), oval(33, 70, 4, 3.5, '#F2BE4B')),
    { ...line([[34, 51], [38, 54], [43, 51]], '#5B4320', 3), inner: true }, { ...line([[56, 51], [60, 54], [65, 51]], '#5B4320', 3), inner: true }, smile(50, 62, 6, '#5B4320'),
  ],
  cloud: [
    oval(30, 58, 21, 19, '#FFFFFF'), oval(51, 44, 25, 24, '#FFFFFF'), oval(73, 58, 20, 18, '#FFFFFF'), box(28, 55, 46, 22, 11, '#FFFFFF'),
    ...inside(oval(38, 62, 5, 3, '#FFC9DC'), oval(64, 62, 5, 3, '#FFC9DC')), ...eyes(43, 59, 56), smile(51, 61, 4.5),
  ],
  star: [...star('#FFC933'), ...inside(...star('#FFDC6B', 50, 52, 30)), ...eyes(44, 56, 50, 2.8), smile(50, 56, 4.5)],
  sparkle: [...around(4, (d) => { const [x, y] = at(d, 47); return tip(x, y, 47, 27, d, '#FFC933'); }), oval(50, 50, 16, 16, '#FFC933'), ...inside(oval(45, 44, 5, 5, '#FFF1B8'))],
  zzz: [
    line([[14, 58], [40, 58], [14, 90], [40, 90]], '#7C6CF2', 9), line([[45, 34], [66, 34], [45, 59], [66, 59]], '#9C8FF8', 8), line([[70, 12], [86, 12], [70, 31], [86, 31]], '#BDB3FC', 7),
  ],
  // Money
  coin: coin(50, 48, 40),
  coins: [...coin(34, 72, 25), ...coin(68, 68, 27), ...coin(50, 34, 29)],
  piggy: [
    box(26, 72, 12, 20, 5, '#E8699A'), box(62, 72, 12, 20, 5, '#E8699A'), tip(33, 14, 26, 24, -18, '#E8699A'), oval(48, 54, 37, 29, '#FF8DB6'), oval(82, 57, 12, 13, '#FF8DB6'),
    ...inside(oval(86, 57, 9, 11, '#F56C9D'), oval(84, 54, 1.8, 2.8, '#A32E5B'), oval(89, 54, 1.8, 2.8, '#A32E5B'), oval(68, 44, 3.3, 3.8, INK), box(36, 30, 22, 5, 2.5, '#A32E5B'), oval(28, 46, 8, 5, '#FFC2D8', { rotate: -40 })),
  ],
  banknote: [
    box(6, 26, 88, 50, 7, '#2FA568', { rotate: -8 }),
    ...inside({ kind: 'rect', x: 13, y: 33, width: 74, height: 36, radius: 4, stroke: '#A9E8C5', strokeWidth: 2.5, rotate: -8 }, oval(50, 51, 13, 13, '#A9E8C5'), box(48, 43, 4, 16, 2, '#1D7A49'), oval(25, 55, 3.5, 3.5, '#A9E8C5'), oval(75, 47, 3.5, 3.5, '#A9E8C5')),
  ],
  card: [
    box(6, 23, 88, 56, 10, '#5B4BF0', { rotate: 9 }), ...inside(box(10, 36, 86, 10, 0, '#2A1F9E', { rotate: 9 }), box(16, 55, 17, 12, 3, '#FFD25E', { rotate: 9 }), oval(72, 70, 8, 8, '#FF7A59'), oval(81, 71.5, 8, 8, '#FFC24B', { opacity: 0.9 })),
  ],
  jar: [
    box(20, 22, 60, 70, [16, 16, 18, 18], '#CDEFFF'), box(24, 9, 52, 15, 5, '#FF8A3D'),
    ...inside(...[[36, 78], [52, 80], [66, 77], [43, 67], [60, 66], [50, 55]].map(([x, y]) => oval(x!, y!, 9, 9, '#FFC83A')), ...[[36, 78], [52, 80], [66, 77], [43, 67], [60, 66], [50, 55]].map(([x, y]) => loop(x!, y!, 5.5, 5.5, '#E09A0A', 1.8)), box(26, 30, 6, 44, 3, '#FFFFFF')),
  ],
  chart: [
    box(8, 12, 84, 76, 12, '#FFFFFF'), ...inside(box(20, 56, 13, 20, 4, '#B9C6FF'), box(39, 44, 13, 32, 4, '#8096FF'), box(58, 30, 13, 46, 4, '#4C63F5'), line([[21, 42], [40, 33], [54, 22], [77, 20]], '#FF5C7A', 4.5)),
  ],
  // Learning
  speech: [tip(24, 95, 34, 26, 208, '#19B5FE'), box(6, 12, 88, 62, 24, '#19B5FE'), ...eyes(38, 62, 40, 4, '#FFFFFF'), smile(50, 50, 9, '#FFFFFF', 4)],
  speech_pink: [tip(77, 93, 32, 26, 152, '#FF5C9A'), box(6, 14, 88, 58, 24, '#FF5C9A'), ...inside(oval(32, 43, 6, 6, '#FFFFFF'), oval(50, 43, 6, 6, '#FFFFFF'), oval(68, 43, 6, 6, '#FFFFFF'))],
  globe: [
    oval(50, 50, 42, 42, '#2F9BFF'), ...inside(oval(34, 38, 16, 11, '#5BD66B', { rotate: -25 }), oval(45, 62, 10, 15, '#5BD66B', { rotate: -18 }), oval(71, 34, 11, 9, '#5BD66B', { rotate: 30 }), oval(74, 58, 9, 12, '#5BD66B', { rotate: 15 }), oval(31, 25, 8, 4, '#BFE2FF', { rotate: -38 })),
  ],
  book: [
    box(8, 20, 84, 66, 8, '#7A3FF2'), ...inside(box(13, 15, 36, 64, [5, 3, 3, 5], '#FFFFFF'), box(51, 15, 36, 64, [3, 5, 5, 3], '#F2ECFF'), ...[28, 38, 48, 58].map((y) => box(19, y, y === 58 ? 14 : 24, 3.5, 1.7, '#CDBDF7')), ...[28, 38, 48].map((y) => box(57, y, y === 48 ? 15 : 24, 3.5, 1.7, '#CDBDF7')), box(70, 10, 9, 30, [0, 0, 4, 4], '#FF5C7A')),
  ],
  fox: [
    tip(18, 6, 42, 36, -14, '#F2701D'), tip(82, 6, 42, 36, 14, '#F2701D'), oval(50, 53, 40, 33, '#FF8A34'), tip(50, 95, 48, 58, 180, '#FF8A34'),
    ...inside(tip(22, 17, 22, 17, -14, '#5A2A14'), tip(78, 17, 22, 17, 14, '#5A2A14'), oval(29, 66, 18, 13, '#FFF5EA', { rotate: 32 }), oval(71, 66, 18, 13, '#FFF5EA', { rotate: -32 }), oval(50, 82, 6.5, 5, INK)), ...eyes(35, 65, 53, 4.2),
  ],
  // Habits and nature
  flame: [
    box(20, 28, 58, 58, [6, 29, 29, 29], '#FF5A1F', { rotate: 45 }), oval(50, 62, 31, 29, '#FF5A1F'),
    ...inside(box(32, 47, 36, 36, [4, 18, 18, 18], '#FFC02E', { rotate: 45 })), ...eyes(42, 58, 66, 3.2), smile(50, 72, 5),
  ],
  sprout: [
    box(25, 62, 50, 30, [4, 4, 14, 14], '#E07A3F'), box(20, 55, 60, 12, 5, '#F39A5F'), line([[50, 56], [50, 34]], '#3E9B4F', 6), leaf(17, 10, 32, '#5CC96B', 90), leaf(51, 10, 32, '#3EAF55', 0),
    ...eyes(42, 58, 76, 2.8), smile(50, 81, 4.5),
  ],
  check: [
    ...around(4, (d) => box(16, 16, 68, 68, 12, '#1FB866', { rotate: d / 4 })), ...inside(line([[33, 51], [45, 63], [68, 38]], '#FFFFFF', 9)),
  ],
  daisy: flower('#FFFFFF', '#FFC02E', 50, 50, 44, 8),
  tulip: flower('#FF7FB2', '#FFE07A', 50, 50, 44, 6),
  leaf: [leaf(18, 18, 62, '#3FAE5A', 0), ...inside(line([[25, 25], [74, 74]], '#D5F5C8', 4), line([[44, 44], [45, 28]], '#D5F5C8', 3), line([[58, 58], [59, 40]], '#D5F5C8', 3), line([[44, 44], [30, 45]], '#D5F5C8', 3), line([[58, 58], [42, 60]], '#D5F5C8', 3))],
  sun: [...around(12, (d) => { const [x, y] = at(d, 47); return tip(x, y, 20, 17, d, '#FF9D1E'); }), oval(50, 50, 29, 29, '#FFC93C'), ...inside(oval(34, 57, 4.5, 3, '#FF9A6B'), oval(66, 57, 4.5, 3, '#FF9A6B')), ...eyes(41, 59, 48), smile(50, 54, 6)],
  calendar: [
    box(10, 16, 80, 74, 12, '#FFFFFF'), box(10, 16, 80, 24, [12, 12, 0, 0], '#FF4D5E'), box(27, 7, 8, 18, 4, INK), box(65, 7, 8, 18, 4, INK),
    ...inside(...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => box(19 + (i % 4) * 16.5, 48 + Math.floor(i / 4) * 17, 12, 12, 4, i < 5 ? '#29C08A' : '#E4E6EE'))),
  ],
  // People
  heart: heart('#FF3E6C', '#FFB3C7'),
  hearts: [...heart('#FF8FB4', '#FFD5E2', 66, 34, 0.62), ...heart('#FF3E6C', '#FFB3C7', 38, 64, 0.82)],
  envelope: [
    box(7, 24, 86, 58, 9, '#FFE3EC'), ...inside(line([[13, 77], [40, 54]], '#F3B3C8', 3), line([[87, 77], [60, 54]], '#F3B3C8', 3), tip(50, 62, 34, 76, 180, '#FFC4D6'), ...heart('#FF3E6C', '#FFB3C7', 50, 57, 0.36)),
  ],
  coffee: [
    loop(78, 57, 12, 12, '#FFFFFF', 7), box(16, 38, 60, 48, [6, 6, 24, 24], '#FFFFFF'), line([[34, 26], [38, 18], [33, 9]], '#C9B8AC', 5), line([[54, 26], [58, 18], [53, 9]], '#C9B8AC', 5),
    ...inside(box(16, 38, 60, 9, 4.5, '#8B5331'), ...heart('#FF6D8F', '#FFC4D2', 46, 66, 0.34)),
  ],
  smiley: [oval(50, 50, 41, 41, '#FFD02F'), ...inside(oval(28, 58, 6, 4, '#FF9A5A'), oval(72, 58, 6, 4, '#FF9A5A')), ...eyes(37, 63, 43, 4.6), smile(50, 57, 13, INK, 4.5)],
  bell: [
    oval(50, 84, 11, 9, '#D98A00'), box(22, 20, 56, 58, [28, 28, 6, 6], '#FFC533'), box(13, 70, 74, 13, 6.5, '#F2A814'), oval(50, 15, 7, 7, '#D98A00'),
    ...inside(box(31, 33, 7, 30, 3.5, '#FFE79A')), ...eyes(42, 58, 48), smile(50, 54, 5),
  ],
  trophy: [
    loop(25, 32, 14, 14, '#E9A20C', 7), loop(75, 32, 14, 14, '#E9A20C', 7), box(43, 56, 14, 22, 0, '#E9A20C'), box(24, 10, 52, 52, [5, 5, 26, 26], '#FFC83A'), box(26, 76, 48, 14, 5, '#3A3F55'),
    ...inside(...star('#FFF3C4', 50, 34, 15), box(31, 17, 5, 26, 2.5, '#FFEBA8')),
  ],
  house: [box(20, 42, 60, 46, 5, '#FFF3DF'), tip(50, 8, 40, 94, 0, '#FF6B4A'), box(66, 12, 11, 26, 2, '#B9432A'), ...inside(box(42, 58, 17, 30, [8, 8, 0, 0], '#3C78C2'), box(26, 53, 11, 11, 2, '#8FD3FF'), box(64, 53, 11, 11, 2, '#8FD3FF'), oval(55, 74, 1.6, 1.6, '#FFD84D'))],
  tree: [box(43, 58, 14, 34, 4, '#9A5B33'), oval(50, 30, 27, 25, '#37A64D'), oval(30, 48, 20, 17, '#2E9143'), oval(70, 48, 20, 17, '#2E9143'), oval(50, 50, 20, 16, '#37A64D'), ...inside(oval(40, 20, 6, 4, '#6CCB74', { rotate: -30 }))],
  phone_food: [
    box(23, 0, 54, 100, 10, '#15161A'),
    ...inside(box(26, 3, 48, 94, 8, '#3E2C22'), oval(50, 42, 21, 21, '#FFFFFF'), oval(50, 42, 17, 17, '#F1EFE9'), oval(44, 38, 9, 8, '#FFC02E'), oval(57, 38, 7, 9, '#3FAE5A'), oval(50, 50, 9, 6, '#F0344E'), oval(43, 37, 3, 2, '#FFF0B8'),
      line([[29, 28], [29, 20], [37, 20]], '#FFFFFF', 1.8), line([[71, 28], [71, 20], [63, 20]], '#FFFFFF', 1.8), line([[29, 57], [29, 65], [37, 65]], '#FFFFFF', 1.8), line([[71, 57], [71, 65], [63, 65]], '#FFFFFF', 1.8),
      box(30, 71, 40, 11, 4, '#FFFFFF'), oval(35.5, 76.5, 3, 3, '#C7F05A'), box(41, 73.5, 20, 2.4, 1.2, '#2A2433'), box(41, 77.6, 13, 2, 1, '#B9B6C2'), oval(50, 90, 4.6, 4.6, '#FFFFFF'), box(43, 6, 14, 4, 2, '#15161A')),
  ],
  // Paper
  pencil: [
    box(38, 14, 24, 56, 0, '#FFC02E', { rotate: 0 }), box(38, 5, 24, 13, [7, 7, 0, 0], '#FF7FA5'), tip(50, 95, 26, 24, 180, '#FFE2B8'),
    ...inside(box(38, 16, 24, 6, 0, '#B9C0CE'), box(46, 22, 8, 48, 0, '#FFD971'), tip(50, 95, 10, 9, 180, INK)),
  ],
  notebook: [
    box(18, 8, 66, 84, [6, 12, 12, 6], '#2E6F62'), ...inside(box(18, 8, 13, 84, [6, 0, 0, 6], '#1F4F46'), box(40, 24, 34, 22, 4, '#FFF6E3'), box(46, 31, 22, 3, 1.5, '#C9B48C'), box(46, 37, 14, 3, 1.5, '#C9B48C'), box(66, 8, 7, 84, 0, '#FFB84D')),
  ],
  photo: [
    box(13, 6, 74, 86, 5, '#FFFFFF'), ...inside(box(20, 13, 60, 55, 2, '#8FD3FF'), oval(66, 27, 7, 7, '#FFD84D'), box(20, 50, 60, 18, 0, '#3FAE5A'), oval(36, 52, 15, 11, '#3FAE5A'), oval(64, 54, 17, 10, '#2F8E48'), box(30, 77, 40, 4, 2, '#D6D3DD')),
  ],
  // Work
  cursor: [tip(20, 8, 74, 60, -38, '#2B2F3A'), line([[56, 58], [72, 86]], '#2B2F3A', 15), ...inside(tip(25, 17, 52, 38, -38, '#FFFFFF'), line([[54, 56], [70, 84]], '#FFFFFF', 7))],
  rocket: [
    tip(50, 99, 34, 20, 180, '#FF5A1F'), box(16, 50, 20, 30, [16, 2, 2, 10], '#4C63F5'), box(64, 50, 20, 30, [2, 16, 10, 2], '#4C63F5'), box(30, 6, 40, 70, [30, 30, 12, 12], '#FFFFFF'),
    ...inside(box(30, 62, 40, 14, [0, 0, 12, 12], '#D9DEFF'), oval(50, 38, 11, 11, '#4C63F5'), oval(50, 38, 7, 7, '#BFE6FF')),
  ],
  bulb: [
    oval(50, 40, 31, 31, '#FFD84D'), box(36, 60, 28, 14, 3, '#FFD84D'), box(37, 72, 26, 9, 4, '#8C93A6'), box(40, 81, 20, 8, 4, '#5E6578'),
    ...inside(line([[42, 60], [42, 45], [50, 51], [58, 45], [58, 60]], '#D98A00', 3.5), oval(33, 27, 8, 4.5, '#FFF6CF', { rotate: -42 })),
  ],
  window: [
    box(6, 14, 88, 72, 10, '#FFFFFF'), ...inside(box(6, 14, 88, 17, [10, 10, 0, 0], '#4C63F5'), oval(17, 22.5, 3, 3, '#FF8A8A'), oval(26, 22.5, 3, 3, '#FFD66B'), oval(35, 22.5, 3, 3, '#7BE0A0'), box(15, 40, 24, 36, 5, '#E6EAFF'), box(46, 40, 38, 8, 4, '#C7D0FF'), box(46, 54, 30, 6, 3, '#E6EAFF'), box(46, 66, 38, 10, 5, '#29C08A')),
  ],
  folder: [
    box(8, 18, 40, 20, 7, '#E79A1B'), box(8, 27, 84, 58, 9, '#E79A1B'), ...inside(box(16, 24, 66, 40, 4, '#FFFFFF')), box(8, 38, 84, 48, 9, '#FFC145'), ...inside(box(18, 70, 26, 5, 2.5, '#E79A1B')),
  ],
  puzzle: [box(14, 28, 58, 58, 8, '#8E5BFF'), oval(43, 23, 12, 12, '#8E5BFF'), oval(77, 57, 12, 12, '#8E5BFF'), ...inside(oval(14, 57, 10, 10, '#6D3BE0'), oval(26, 40, 5, 3, '#C9AEFF', { rotate: -40 }))],
  // A person for height rulers
  person: [
    box(36, 52, 12, 46, [2, 2, 6, 6], '#3A4DBB'), box(52, 52, 12, 46, [2, 2, 6, 6], '#3A4DBB'), line([[34, 34], [25, 56]], '#F4B58A', 8), line([[66, 34], [75, 56]], '#F4B58A', 8), box(31, 26, 38, 32, [15, 15, 5, 5], '#FF7A59'),
    oval(50, 13, 11, 11.5, '#F4B58A'), box(38, 0, 24, 11, [12, 12, 4, 4], '#4A2B1C'), ...eyes(46, 54, 14, 1.5), smile(50, 17.5, 2.6, INK, 1.6),
  ],
} as const satisfies Record<string, readonly StickerShape[]>;

export type StickerName = keyof typeof STICKERS;
export const STICKER_NAMES = Object.keys(STICKERS) as StickerName[];

/** A shape made wider on all sides, for the white edge around a sticker. */
export function grownShape(shape: IllustrationShape, by: number, color: ShapeColor): IllustrationShape {
  if (shape.kind === 'line') return { ...shape, width: shape.width + by * 2, color, opacity: 1 };
  if (shape.kind === 'triangle') {
    const half = Math.atan(shape.base / 2 / shape.length);
    // A thin tip would grow into a long needle.
    const ahead = Math.min(by * 2.4, by / Math.sin(half));
    const length = shape.length + ahead + by;
    const turn = ((shape.rotate ?? 0) * Math.PI) / 180;
    return { ...shape, x: shape.x + Math.sin(turn) * ahead, y: shape.y - Math.cos(turn) * ahead, length, base: 2 * (ahead * Math.tan(half) + (shape.length + by) * Math.tan(half) + by), fill: color, opacity: 1 };
  }
  const filled = { opacity: 1, fill: shape.fill && color, stroke: shape.stroke && color, strokeWidth: shape.stroke ? (shape.strokeWidth ?? 0) + by * 2 : 0 };
  // A ring grows through its line, not its size.
  const grow = shape.stroke ? 0 : by;
  if (shape.kind === 'oval') return { ...shape, ...filled, rx: shape.rx + grow, ry: shape.ry + grow };
  const radius = Array.isArray(shape.radius) ? (shape.radius.map((r) => r + grow) as [number, number, number, number]) : shape.radius + grow;
  return { ...shape, ...filled, x: shape.x - grow, y: shape.y - grow, width: shape.width + grow * 2, height: shape.height + grow * 2, radius };
}

/** The shapes that make up a sticker's outline. */
export const stickerEdge = (shapes: readonly StickerShape[]): StickerShape[] => shapes.filter((s) => !s.inner);
