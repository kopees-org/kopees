/**
 * Writes the list of fonts people can pick: every Google font with Latin letters whose license (OFL
 * or Apache) lets apps use it for free. Phones download the files from Fontsource's CDN, at a fixed
 * version, so a published flow never changes its look. Run it to add new fonts: `node scripts/font-list.mjs`.
 */
import { writeFileSync } from 'node:fs';

const API = 'https://api.fontsource.org/v1/fonts';
const LICENSES = ['OFL-1.1', 'Apache-2.0'];
const CATEGORIES = ['sans-serif', 'serif', 'display', 'handwriting', 'monospace'];

async function get(url, tries = 4) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
      throw new Error(`HTTP ${res.status}`);
    } catch (error) {
      if (attempt >= tries) throw new Error(`${url}: ${error.message}`);
      await new Promise((done) => setTimeout(done, 1000 * 2 ** attempt));
    }
  }
}

const all = (await get(API)).filter(
  (f) => f.type === 'google' && LICENSES.includes(f.license) && CATEGORIES.includes(f.category) && f.subsets.includes('latin') && f.styles.includes('normal') && !f.family.startsWith('jsMath'),
);
all.sort((a, b) => (a.family < b.family ? -1 : 1));

const rows = new Array(all.length);
let next = 0;
await Promise.all(
  Array.from({ length: 10 }, async () => {
    while (next < all.length) {
      const at = next++;
      const { id, family, category, weights, styles } = all[at];
      const { npmVersion } = await get(`${API}/${id}`);
      const usual = family.toLowerCase().replaceAll(' ', '-');
      const row = [family, CATEGORIES.indexOf(category), weights.filter((w) => w % 100 === 0 && w <= 900).map((w) => w / 100).join(''), styles.includes('italic') ? 1 : 0, npmVersion];
      if (!/^\d+\.\d+\.\d+$/.test(npmVersion) || !row[2]) continue;
      rows[at] = id === usual ? row : [...row, id];
    }
  }),
);

const text = rows.filter(Boolean).map((row) => `  ${JSON.stringify(row)},`).join('\n');
writeFileSync(
  new URL('../packages/core/src/fontRows.ts', import.meta.url),
  `// Written by scripts/font-list.mjs. Don't edit.\n\n/** Family, kind, weights (in hundreds), whether it has italics, version, and its id when that isn't the family's name. */\nexport const FONT_ROWS: ReadonlyArray<readonly [string, number, string, number, string, string?]> = [\n${text}\n];\n`,
);
console.log(`${rows.filter(Boolean).length} fonts`);
