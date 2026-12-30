/**
 * Writes the list of icons people can pick: whole libraries whose license (MIT, ISC or Apache)
 * lets apps use them for free. The list only has names and search words. The drawings come from
 * jsDelivr at the versions below, so an icon never changes its look. To add new icons, raise a
 * version and run `node scripts/icon-list.mjs`. Addresses hold their version, so old ones keep working.
 */
import { writeFileSync } from 'node:fs';

const PACKAGES = {
  phosphor: '@phosphor-icons/core@2.1.1',
  material: '@material-symbols/svg-400@0.51.0',
  hugeicons: '@hugeicons/core-free-icons@4.5.2',
  tabler: '@tabler/icons@3.64.0',
  lucide: 'lucide-static@1.96.0',
};
/** Search words kept for one icon, beyond those in its name. */
const MAX_TAGS = 7;

/** What onboarding flows show most, so the menu opens with these. */
const FIRST = (
  'heart favorite favourite bell notifications notification-01 star sparkle sparkles check check-circle circle-check check-circle checkmark-circle-02 tick-02 user person user-circle users group user-group house home home-01 ' +
  'gear settings settings-01 lock lock-key square-lock-01 shield shield-check shield-01 verified-user lightning bolt zap flash rocket rocket-launch rocket-01 trophy champion award medal crown target target-02 flag flag-01 gift ' +
  'calendar calendar-month calendar-03 clock schedule clock-01 alarm timer camera photo-camera camera-01 image photo image-01 chat chat-circle chat-bubble message message-01 message-circle envelope mail mail-01 phone call smartphone ' +
  'chart-bar bar-chart chart-line-up trending-up trending-up-down chart-histogram chart-column wallet credit-card shopping-cart shopping-cart-01 bag map-pin location-on location-01 globe globe-02 compass airplane flight airplane-01 plane ' +
  'book book-open menu-book book-open-01 graduation-cap school brain psychology lightbulb bulb idea-01 music-note music-notes music music-note-01 headphones play play-arrow video videocam barbell fitness-center dumbbell dumbbell-01 ' +
  'person-simple-run directions-run run apple restaurant bowl-food fork-knife coffee local-cafe coffee-01 drop water-drop droplet leaf eco leaf-01 plant sun sunny sun-01 moon dark-mode bedtime moon-02 bed fire local-fire-department flame ' +
  'smiley mood smile mood-smile hand-heart hand-waving paw-print pets paw tree cloud arrow-right arrow-forward arrow-right-01 arrow-left arrow-back caret-right chevron-right x close cancel-01 plus add add-01 magnifying-glass search search-01 ' +
  'eye visibility view share share-network download pencil edit pencil-edit-01 info question help thumbs-up thumb-up'
).split(' ');
const first = new Map(FIRST.map((name, i) => [name, i]));

async function get(url, tries = 4) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.text();
      throw new Error(`HTTP ${res.status}`);
    } catch (error) {
      if (attempt >= tries) throw new Error(`${url}: ${error.message}`);
      await new Promise((done) => setTimeout(done, 1000 * 2 ** attempt));
    }
  }
}
const file = (library, path) => get(`https://cdn.jsdelivr.net/npm/${PACKAGES[library]}/${path}`);
/** The names of the SVG files in a folder of a package. */
async function names(library, folder) {
  const { files } = JSON.parse(await get(`https://data.jsdelivr.com/v1/packages/npm/${PACKAGES[library]}?structure=flat`));
  const start = `/${folder}/`;
  return new Set(files.filter((f) => f.name.startsWith(start) && f.name.endsWith('.svg')).map((f) => f.name.slice(start.length, -4)));
}

/** `Notification01` becomes `notification-01`. */
const dashed = (pascal) =>
  pascal
    .replace(/([a-z])([A-Z0-9])/g, '$1-$2')
    .replace(/([0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .replace(/([A-Z])([0-9])/g, '$1-$2')
    .toLowerCase();
/** The way back, as in `packages/core/src/iconList.ts`. */
const pascal = (name) => name.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('');

async function phosphor() {
  const all = await names('phosphor', 'assets/regular');
  const tags = new Map();
  for (const [, name, list] of (await file('phosphor', 'dist/index.mjs')).matchAll(/name: "([a-z0-9-]+)",[\s\S]*?tags: \[([\s\S]*?)\]/g)) {
    tags.set(name, [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
  }
  return [...all].map((name) => ({ name, tags: tags.get(name) ?? [] }));
}

async function material() {
  const all = await names('material', 'outlined');
  const text = await get('https://fonts.google.com/metadata/icons?incomplete=1&key=material_symbols');
  const known = new Map(JSON.parse(text.slice(text.indexOf('{'))).icons.map((icon) => [icon.name, icon]));
  return [...all]
    .filter((name) => !name.endsWith('-fill'))
    .map((name) => ({ name, tags: known.get(name)?.tags ?? [], liked: known.get(name)?.popularity ?? 0 }))
    .sort((a, b) => b.liked - a.liked);
}

async function hugeicons() {
  const text = await file('hugeicons', 'dist/esm/index.js');
  const all = new Map([...text.matchAll(/^const (\w+)Icon = \[/gm)].map((m) => [m[1], []]));
  // Other names of the same icon are good search words, such as `Heart` for `Favourite`.
  for (const [, icon, other] of text.matchAll(/\b(\w+)Icon as (\w+)/g)) {
    if (!/(FreeIcons|Icon)$/.test(other)) all.get(icon)?.push(dashed(other).replace(/-/g, ' '));
  }
  return [...all]
    .map(([name, tags]) => ({ name: dashed(name), file: name, tags }))
    .filter(({ name, file }) => {
      if (pascal(name) !== file) console.warn(`hugeicons: left out ${file}, whose name can't be read back`);
      return pascal(name) === file;
    });
}

async function tabler() {
  const all = Object.values(JSON.parse(await file('tabler', 'icons.json')));
  return all.filter((icon) => icon.styles.outline).map((icon) => ({ name: icon.name, tags: icon.tags.map(String), filled: Boolean(icon.styles.filled) }));
}

async function lucide() {
  const all = await names('lucide', 'icons');
  return Object.entries(JSON.parse(await file('lucide', 'tags.json')))
    .filter(([name]) => all.has(name))
    .map(([name, tags]) => ({ name, tags }));
}

function row({ name, tags, filled }) {
  const has = new Set(name.split(/[-_]/));
  const words = new Set();
  for (const tag of tags) {
    const clean = tag.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!clean || clean === 'new' || clean.length > 24 || clean.split(' ').every((w) => has.has(w))) continue;
    if (words.size < MAX_TAGS) words.add(clean);
  }
  return `${name}${filled ? '*' : ''}${words.size > 0 ? `|${[...words].join(',')}` : ''}`;
}

const libraries = { phosphor: await phosphor(), material: await material(), hugeicons: await hugeicons(), tabler: await tabler(), lucide: await lucide() };
let out = "// Written by scripts/icon-list.mjs. Don't edit.\n\n/** The npm package and version the drawings come from, then one line for each icon: its name, `*` when it has a filled style too, and search words. */\nexport const ICON_ROWS = {\n";
for (const [library, icons] of Object.entries(libraries)) {
  const place = ({ name }) => first.get(name.replace(/_/g, '-')) ?? Infinity;
  const sorted = icons.map((icon, i) => [icon, i]).sort(([a, i], [b, j]) => (place(a) === place(b) ? i - j : place(a) - place(b))).map(([icon]) => icon);
  const lines = sorted.map(row);
  const bad = lines.find((line) => !/^[a-z0-9_-]+\*?(\|[a-z0-9 ,]+)?$/.test(line));
  if (bad) throw new Error(`${library}: can't write "${bad}"`);
  out += `  ${library}: {\n    source: ${JSON.stringify(PACKAGES[library])},\n    rows: \`\n${lines.join('\n')}\n\`,\n  },\n`;
  console.log(`${library}: ${icons.length} icons, ${lines.slice(0, 12).map((l) => l.split('|')[0]).join(' ')}`);
}
writeFileSync(new URL('../packages/core/src/iconRows.ts', import.meta.url), `${out}} as const;\n`);
