#!/usr/bin/env node
/**
 * Measures how fast the built Studio loads, with Lighthouse, and fails when a page is over its
 * budget. Starts its own API and Studio, so nothing else needs to run:
 *
 *   npm run build && npm run lighthouse [-- --runs 3]
 *
 * Lighthouse is downloaded with npx, not installed with the project. It needs Chrome: set
 * CHROME_PATH if it isn't found. Results depend on the machine, so the budgets leave room.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LIGHTHOUSE = 'lighthouse@13.9.1';
const API_PORT = 8797;
const STUDIO_PORT = 4179;
/** Studio is a desktop app, so this uses Lighthouse's desktop settings. */
const PAGES = [
  { name: 'Overview', path: '/' },
  { name: 'Editor', path: '/?page=studio' },
];
/** Milliseconds, except `cls`. A page passes when the median of its runs is within all of them. */
const BUDGET = { fcp: 1000, lcp: 2000, tbt: 200, cls: 0.1 };
const AUDITS = {
  fcp: 'first-contentful-paint',
  lcp: 'largest-contentful-paint',
  tbt: 'total-blocking-time',
  cls: 'cumulative-layout-shift',
};

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const at = process.argv.indexOf('--runs');
const runs = Math.max(1, (at > 0 && Number(process.argv[at + 1])) || 3);
const out = mkdtempSync(join(tmpdir(), 'kopees-lighthouse-'));
const vite = createRequire(join(root, 'apps/studio/package.json')).resolve('vite/package.json');
const servers = [];

function serve(command, args, cwd, env = {}) {
  const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'inherit'] });
  servers.push(child);
}

async function waitFor(url) {
  for (let i = 0; i < 60; i += 1) {
    if (await fetch(url).then((r) => r.ok, () => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${url} didn't start`);
}

function lighthouse(url, file) {
  const args = ['--yes', LIGHTHOUSE, url, '--preset=desktop', '--only-categories=performance', '--output=json', `--output-path=${file}`, '--quiet', '--chrome-flags=--headless=new --no-sandbox'];
  return new Promise((resolve, reject) => {
    spawn('npx', args, { cwd: out, stdio: ['ignore', 'ignore', 'inherit'] })
      .on('error', reject)
      .on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`Lighthouse failed for ${url}`))));
  });
}

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const show = (metric, value) => (metric === 'cls' ? value.toFixed(3) : `${Math.round(value)} ms`);

let failed = false;
try {
  serve('node', ['dist/server.js'], join(root, 'apps/api'), { PORT: String(API_PORT) });
  serve(
    'node',
    [join(dirname(vite), 'bin/vite.js'), 'preview', '--port', String(STUDIO_PORT), '--strictPort', '--host', '127.0.0.1'],
    join(root, 'apps/studio'),
    { KOPEES_API_PROXY: `http://localhost:${API_PORT}` },
  );
  await Promise.all([waitFor(`http://localhost:${API_PORT}/health`), waitFor(`http://127.0.0.1:${STUDIO_PORT}/`)]);

  for (const page of PAGES) {
    const results = [];
    // One at a time: runs side by side would slow each other down.
    for (let run = 0; run < runs; run += 1) {
      const file = join(out, `${page.name}-${run}.json`);
      await lighthouse(`http://127.0.0.1:${STUDIO_PORT}${page.path}`, file);
      const report = JSON.parse(readFileSync(file, 'utf8'));
      if (report.runtimeError) throw new Error(`${page.name}: ${report.runtimeError.message}`);
      results.push({ score: report.categories.performance.score, ...Object.fromEntries(Object.entries(AUDITS).map(([k, id]) => [k, report.audits[id].numericValue])) });
    }
    console.log(`${page.name}: score ${Math.round(median(results.map((r) => r.score)) * 100)}`);
    for (const [metric, limit] of Object.entries(BUDGET)) {
      const value = median(results.map((r) => r[metric]));
      const over = !(value <= limit);
      failed ||= over;
      console.log(`  ${over ? '✗' : '✓'} ${metric}: ${show(metric, value)} (budget ${show(metric, limit)})`);
    }
  }
} finally {
  for (const server of servers) server.kill();
  rmSync(out, { recursive: true, force: true });
}
if (failed) {
  console.error('Over budget. Run it again to rule out a slow machine, then look at what the page loads first.');
  process.exit(1);
}
