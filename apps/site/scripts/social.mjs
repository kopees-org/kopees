#!/usr/bin/env node
/**
 * Draws the picture of each blog post (1200 by 630), from `card`, `color` and `screens` at the top of the post.
 * PNG for link previews, and a much smaller WebP for the blog. Needs Chrome and `cwebp` (brew install webp).
 *
 *   CHROME_PATH=/path/to/chrome npm run social --workspace=@kopees/site
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readPosts } from './blog.mjs';

if (!process.env.CHROME_PATH) throw new Error('Set CHROME_PATH to a Chrome or Chromium binary');
const site = join(import.meta.dirname, '..');
const url = (path) => pathToFileURL(path).href;
const font = join(dirname(createRequire(import.meta.url).resolve('@fontsource-variable/mona-sans/wght.css')), 'files/mona-sans-latin-wght-normal.woff2');
const temp = mkdtempSync(join(tmpdir(), 'kopees-social-'));
mkdirSync(join(site, 'public/social'), { recursive: true });

try {
  for (const { slug, title, card, color, screens } of readPosts({ drafts: true })) {
    const phones = screens.map((name) => `<img class="phone" src="${url(join(site, 'public/screens', `${name}.webp`))}">`).join('');
    const page = join(temp, `${slug}.html`);
    writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>
      @font-face { font-family: Mona; src: url(${url(font)}); font-weight: 200 900; }
      body { margin: 0; width: 1200px; height: 630px; position: relative; overflow: hidden; background: ${color}; }
      .logo { position: absolute; left: 64px; top: 60px; height: 42px; filter: brightness(0); }
      h1 { position: absolute; left: 64px; bottom: 60px; width: 610px; margin: 0; font: 560 76px/0.98 Mona; letter-spacing: -0.045em; color: #090909; text-wrap: balance; }
      .phone { position: absolute; width: 300px; filter: drop-shadow(0 18px 24px rgb(0 0 0 / 0.24)); }
      .phone:nth-of-type(2) { left: 710px; top: 150px; rotate: -6deg; }
      .phone:nth-of-type(3) { left: 875px; top: 64px; rotate: 4deg; }
    </style><img class="logo" src="${url(join(site, 'public/logo.svg'))}">${phones}<h1>${card ?? title}</h1>`);
    execFileSync(process.env.CHROME_PATH, ['--headless', '--no-sandbox', '--hide-scrollbars', '--allow-file-access-from-files', '--window-size=1200,630', '--virtual-time-budget=3000', `--screenshot=${join(site, 'public/social', `${slug}.png`)}`, url(page)], { stdio: 'ignore' });
    execFileSync('cwebp', ['-quiet', '-q', '82', '-m', '6', join(site, 'public/social', `${slug}.png`), '-o', join(site, 'public/social', `${slug}.webp`)]);
    console.log(`public/social/${slug}.png`);
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
