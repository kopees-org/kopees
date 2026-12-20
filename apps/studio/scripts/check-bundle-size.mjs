#!/usr/bin/env node
/**
 * Fails when Studio's JavaScript grows past its budget (gzip, as browsers download it).
 * Run after `vite build`:  npm run size --workspace=@kopees/studio
 *
 * - initial: what index.html loads before anything renders (the sign-in screen).
 * - editor:  initial plus the lazily loaded editor chunk (App-*.js), i.e. what a
 *            signed-in user downloads before the editor appears.
 * Pages loaded on demand (Templates, MCP, the MCP engine) are listed but not budgeted.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const BUDGET_KB = { initial: 250, editor: 250 };

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const initialFiles = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
if (initialFiles.length === 0) throw new Error('No scripts found in dist/index.html: run vite build first');

const kb = (file) => gzipSync(readFileSync(join(dist, file)), { level: 9 }).length / 1024;
const allJs = readdirSync(join(dist, 'assets'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => `assets/${f}`);
const editorChunk = allJs.find((f) => /^assets\/App-[\w-]+\.js$/.test(f));
if (!editorChunk) throw new Error('No App-*.js chunk: is the editor still lazily loaded in src/main.tsx?');

const initial = initialFiles.reduce((sum, f) => sum + kb(f), 0);
const totals = { initial, editor: initial + kb(editorChunk) };

for (const file of allJs) console.log(`${kb(file).toFixed(1).padStart(7)} kB  ${file}`);
let failed = false;
for (const [name, total] of Object.entries(totals)) {
  const over = total > BUDGET_KB[name];
  failed ||= over;
  console.log(`${over ? '✗' : '✓'} ${name}: ${total.toFixed(1)} kB gzip (budget ${BUDGET_KB[name]} kB)`);
}
if (failed) {
  console.error('Over budget: load the new code on demand (React.lazy) or trim it. See docs/STUDIO_SKILLS.md.');
  process.exit(1);
}
