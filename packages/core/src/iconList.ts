/**
 * The icons people can pick in Studio and with the MCP tools: five open-source libraries. It's an
 * entry of its own, `@kopees/core/icons`, so apps don't carry the list. A flow only has the address
 * of each icon's picture, which the Kopees API draws (`GET /v1/icons/…`), because phones can't draw SVG.
 */
import { ICON_ROWS } from './iconRows.js';

export type IconLibraryId = keyof typeof ICON_ROWS;

export interface IconLibrary {
  id: IconLibraryId;
  name: string;
  license: string;
  url: string;
  /** The first one is what people see before they choose a style. */
  styles: ReadonlyArray<{ id: string; name: string }>;
}

/** All of them are free to use in apps. Hugeicons has more styles, but those are paid. */
export const ICON_LIBRARIES: readonly IconLibrary[] = [
  {
    id: 'phosphor', name: 'Phosphor', license: 'MIT', url: 'https://phosphoricons.com',
    styles: [{ id: 'regular', name: 'Regular' }, { id: 'thin', name: 'Thin' }, { id: 'light', name: 'Light' }, { id: 'bold', name: 'Bold' }, { id: 'fill', name: 'Filled' }, { id: 'duotone', name: 'Duotone' }],
  },
  {
    id: 'material', name: 'Material', license: 'Apache-2.0', url: 'https://fonts.google.com/icons',
    styles: [{ id: 'rounded', name: 'Rounded' }, { id: 'outlined', name: 'Outlined' }, { id: 'sharp', name: 'Sharp' }, { id: 'rounded-fill', name: 'Rounded, filled' }, { id: 'outlined-fill', name: 'Outlined, filled' }, { id: 'sharp-fill', name: 'Sharp, filled' }],
  },
  { id: 'hugeicons', name: 'Hugeicons', license: 'MIT', url: 'https://hugeicons.com', styles: [{ id: 'rounded', name: 'Rounded' }] },
  { id: 'tabler', name: 'Tabler', license: 'MIT', url: 'https://tabler.io/icons', styles: [{ id: 'outline', name: 'Line' }, { id: 'filled', name: 'Filled' }] },
  { id: 'lucide', name: 'Lucide', license: 'ISC', url: 'https://lucide.dev', styles: [{ id: 'line', name: 'Line' }] },
];

export const iconLibrary = (id: string): IconLibrary | undefined => ICON_LIBRARIES.find((l) => l.id === id);

/** One drawing: an icon of a library in one of its styles. */
export interface IconRef {
  library: IconLibraryId;
  style: string;
  name: string;
}

interface Row {
  name: string;
  /** The name's words, then the search words. */
  words: string;
  tags: string;
  filled: boolean;
}

const lists = new Map<IconLibraryId, Row[]>();
function rowsOf(library: IconLibraryId): Row[] {
  let rows = lists.get(library);
  if (!rows) {
    rows = ICON_ROWS[library].rows.trim().split('\n').map((line) => {
      const [start = '', tags = ''] = line.split('|');
      const filled = start.endsWith('*');
      const name = filled ? start.slice(0, -1) : start;
      return { name, words: ` ${name.replace(/[-_]/g, ' ')}`, tags: ` ${tags.replace(/,/g, ' ')}`, filled };
    });
    lists.set(library, rows);
  }
  return rows;
}

const hasStyle = (library: IconLibraryId, row: Row, style: string) => library !== 'tabler' || style !== 'filled' || row.filled;

/** Libraries name the same thing differently, so a search for one of these words finds the others too. */
const SAME = [
  ['heart', 'favorite', 'favourite', 'love', 'like'], ['bell', 'notification', 'notifications'], ['home', 'house'], ['user', 'person', 'profile', 'account'], ['users', 'people', 'group', 'team'],
  ['settings', 'gear', 'cog'], ['lightning', 'bolt', 'zap', 'flash', 'energy'], ['fire', 'flame', 'streak'], ['email', 'mail', 'envelope'], ['search', 'magnifying'], ['photo', 'image', 'picture'],
  ['trophy', 'award', 'champion', 'medal'], ['close', 'cancel', 'x'], ['check', 'tick', 'checkmark', 'done'], ['chat', 'message', 'bubble'], ['workout', 'gym', 'fitness', 'dumbbell', 'barbell'],
  ['food', 'meal', 'restaurant', 'fork'], ['idea', 'bulb', 'lightbulb'], ['world', 'globe', 'language'], ['sleep', 'bed', 'moon'], ['time', 'clock'], ['pet', 'paw', 'dog'], ['money', 'dollar', 'wallet', 'cash'],
];

/** What else fits a word, after the icons it names itself. */
const ALSO: Record<string, string[]> = {
  workout: ['run', 'running', 'bicycle', 'bike', 'swimming', 'yoga', 'heartbeat', 'sneaker', 'activity', 'exercise', 'jump', 'treadmill'],
  health: ['heartbeat', 'heart', 'pill', 'stethoscope', 'apple', 'activity'],
  calm: ['leaf', 'flower', 'moon', 'yoga', 'peace', 'spa'],
  meditation: ['yoga', 'flower', 'leaf', 'spa', 'lotus'],
  study: ['book', 'books', 'graduation', 'pencil', 'student', 'school'],
  success: ['trophy', 'check', 'confetti', 'medal', 'star'],
  love: ['heart', 'hearts'],
  progress: ['chart', 'trend', 'trending', 'target'],
};
for (const word of ['fitness', 'exercise', 'gym', 'sport']) ALSO[word] = ALSO.workout!;

export interface IconSearch {
  library: IconLibraryId;
  style?: string;
  query?: string;
}

/** The names of a library's icons that fit, best first. All of them, the best known first, without a query. */
export function findIcons({ library, style, query = '' }: IconSearch): string[] {
  const rows = style === undefined ? rowsOf(library) : rowsOf(library).filter((row) => hasStyle(library, row, style));
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (words.length === 0) return rows.map((row) => row.name);
  const alike = words.map((word) => SAME.find((group) => group.includes(word)) ?? []);
  const whole = ` ${words.join(' ')}`;
  const scored: Array<[score: number, name: string]> = [];
  for (const { name, words: own, tags } of rows) {
    let score = own === whole ? 0 : own.startsWith(`${whole} `) ? 1 : 2;
    for (const [i, word] of words.entries()) {
      // From the start of a word, so "art" doesn't find every "heart".
      if (`${own} `.includes(` ${word} `)) continue;
      const other = alike[i]!.find((same) => `${own} `.includes(` ${same} `));
      if (other) score += own === ` ${other}` ? -1.5 : 0.5;
      else if (own.includes(` ${word}`)) score += 0.5;
      else if (tags.includes(` ${word}`)) score += `${tags} `.includes(` ${word} `) ? 1 : 2;
      else if (ALSO[word]?.some((also) => `${own} `.includes(` ${also} `))) score += 3;
      else {
        score = Infinity;
        break;
      }
    }
    if (score < Infinity) scored.push([score, name]);
  }
  // Equal ones keep the list's own order.
  return scored.sort(([a], [b]) => a - b).map(([, name]) => name);
}

/** The icon, when the list has it in that style. */
export function listedIcon(ref: { library: string; style: string; name: string }): IconRef | undefined {
  const library = iconLibrary(ref.library);
  if (!library || !library.styles.some((s) => s.id === ref.style)) return undefined;
  const row = rowsOf(library.id).find((r) => r.name === ref.name);
  return row && hasStyle(library.id, row, ref.style) ? { library: library.id, style: ref.style, name: ref.name } : undefined;
}

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------

const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const NAME = /^[a-z0-9]+([-_][a-z0-9]+)*$/;
const COLOR = /^[0-9A-F]{6}$/;
const splitSource = (library: IconLibraryId): [name: string, version: string] => {
  const { source } = ICON_ROWS[library];
  const at = source.lastIndexOf('@');
  return [source.slice(0, at), source.slice(at + 1)];
};

/** An icon at the version of its library that its address was made with. */
export interface IconAddress extends IconRef {
  version: string;
  /** Six hex digits, or undefined for a shape that takes the element's color. */
  color?: string;
}

/**
 * The path of an icon's picture on the API. Without a color it's a shape for `iconUrl`, which shows
 * in the color of its element. With one (`#RRGGBB`) it's a finished picture, for media and stickers.
 */
export function iconPath({ library, style, name }: IconRef, color?: string): string {
  const hex = color?.replace('#', '').toUpperCase();
  const full = hex?.length === 3 ? [...hex].map((c) => c + c).join('') : hex?.slice(0, 6);
  return `/v1/icons/${library}@${splitSource(library)[1]}/${style}/${name}/${full ?? 'shape'}.png`;
}

/** Reads an icon's address, or the path of one. Undefined for any other address. */
export function readIconAddress(url: string): IconAddress | undefined {
  const [, id = '', version = '', style = '', name = '', color = ''] = /\/v1\/icons\/([a-z]+)@([0-9.]+)\/([a-z-]+)\/([a-z0-9_-]+)\/(shape|[0-9A-F]{6})\.png$/.exec(url) ?? [];
  const library = iconLibrary(id);
  if (!library || !VERSION.test(version) || !NAME.test(name) || name.length > 80 || !library.styles.some((s) => s.id === style)) return undefined;
  return { library: library.id, version, style, name, ...(COLOR.test(color) && { color }) };
}

/** `heart-01` as people read it: `Heart 01`. */
export const iconTitle = (name: string): string => name.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());

// ---------------------------------------------------------------------------
// Drawings
// ---------------------------------------------------------------------------

/** Where the drawing of an icon comes from. Read the answer with `iconSvg`. */
export function iconSourceUrl(ref: IconRef & { version?: string }): string {
  const { library, style, name } = ref;
  const [source, current] = splitSource(library);
  const paths: Record<IconLibraryId, () => string> = {
    phosphor: () => `assets/${style}/${name}${style === 'regular' ? '' : `-${style}`}.svg`,
    material: () => `${style.replace('-fill', '')}/${name}${style.endsWith('-fill') ? '-fill' : ''}.svg`,
    hugeicons: () => `dist/esm/${name.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('')}Icon.js`,
    tabler: () => `icons/${style}/${name}.svg`,
    lucide: () => `icons/${name}.svg`,
  };
  return `https://cdn.jsdelivr.net/npm/${source}@${ref.version ?? current}/${paths[library]()}`;
}

const TAGS = new Set(['path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'g']);
const ATTRIBUTES = new Set([
  'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'points', 'transform', 'opacity', 'fill', 'fill-rule', 'fill-opacity', 'clip-rule',
  'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-dasharray',
]);
/** Only shapes and how they're painted: what comes from elsewhere can't bring a script or an address along. */
function cleanAttributes(pairs: Iterable<readonly [string, string]>): string {
  let out = '';
  for (const [name, value] of pairs) if (ATTRIBUTES.has(name) && /^[\w\s.,#()+-]*$/.test(value) && !/url/i.test(value)) out += ` ${name}="${value}"`;
  return out;
}

/** The file from `iconSourceUrl` as an SVG in one color (`#RRGGBB`), or undefined when it isn't an icon. */
export function iconSvg(library: IconLibraryId, file: string, color: string): string | undefined {
  let box = '0 0 24 24';
  let paint = '';
  let body = '';
  if (library === 'hugeicons') {
    // A script with a list of shapes, such as `["path", { d: "M2 8", strokeWidth: "1.5" }]`. It's read as text, never run.
    paint = ' fill="none"';
    for (const [, tag = '', list = ''] of file.matchAll(/\["([a-z]+)", \{([^{}]*)\}\]/g)) {
      if (!TAGS.has(tag)) continue;
      const pairs = [...list.matchAll(/(?:^|[\s,])(\w+): "([^"]*)"/g)].map(([, name = '', value = '']) => [name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), value] as const);
      body += `<${tag}${cleanAttributes(pairs)}/>`;
    }
  } else {
    const svg = /<svg\b([^>]*)>([\s\S]*)<\/svg>/.exec(file);
    if (!svg) return undefined;
    const read = (text: string) => [...text.matchAll(/(?:^|\s)([\w-]+)="([^"]*)"/g)].map(([, name = '', value = '']) => [name, value] as const);
    const own = read(svg[1]!);
    const viewBox = own.find(([name]) => name === 'viewBox')?.[1];
    if (viewBox && /^[\d\s.-]+$/.test(viewBox)) box = viewBox;
    paint = cleanAttributes(own.filter(([name]) => name !== 'width' && name !== 'height'));
    if (!paint.includes(' fill=')) paint += ' fill="currentColor"';
    for (const [, close, tag = '', list = '', end] of svg[2]!.matchAll(/<(\/?)([a-z]+)\b([^>]*?)(\/?)>/g)) {
      if (!TAGS.has(tag)) continue;
      body += close ? `</${tag}>` : `<${tag}${cleanAttributes(read(list))}${end ? '/>' : '>'}`;
    }
  }
  if (!body) return undefined;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}"${paint}>${body}</svg>`.replaceAll('currentColor', color);
}
