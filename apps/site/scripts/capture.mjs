#!/usr/bin/env node
/**
 * Takes the landing page's phone pictures from the real templates. Run it again after a template
 * or the phone renderer changes:
 *
 *   npm run dev --workspace=@kopees/site                          (leave it running)
 *   CHROME_PATH=/path/to/chrome npm run capture --workspace=@kopees/site
 *
 * Needs Chrome and `cwebp` (brew install webp).
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STAGE_APPS } from '../src/apps.ts';

const SITE = process.env.SITE_URL ?? 'http://localhost:5174';
const out = join(import.meta.dirname, '../public/screens');
const temp = mkdtempSync(join(tmpdir(), 'kopees-capture-'));
const PORT = 9333;
const [WIDTH, HEIGHT] = [417, 876];
const AT_ONCE = 4;

if (!process.env.CHROME_PATH) throw new Error('Set CHROME_PATH to a Chrome or Chromium binary');
mkdirSync(out, { recursive: true });
const chrome = spawn(process.env.CHROME_PATH, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${temp}/profile`, '--hide-scrollbars'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function shoot(name, path) {
  const tab = await (await fetch(`http://localhost:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((done) => (socket.onopen = done));
  let id = 0;
  const waiting = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    const done = waiting.get(message.id);
    if (typeof done === 'function') done(message.result);
  };
  const send = (method, params = {}) => new Promise((done) => {
    waiting.set(++id, done);
    socket.send(JSON.stringify({ id, method, params }));
  });
  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1.5, mobile: false });
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await send('Page.navigate', { url: SITE + path });
  await sleep(4500); // Fonts, photos and the screen's entrance.
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  const png = join(temp, `${name}.png`);
  writeFileSync(png, Buffer.from(data, 'base64'));
  execFileSync('cwebp', ['-quiet', '-q', '80', '-alpha_q', '90', png, '-o', join(out, `${name}.webp`)]);
  await fetch(`http://localhost:${PORT}/json/close/${tab.id}`);
}

try {
  for (let i = 0; i < 40; i++) if (await fetch(`http://localhost:${PORT}/json/version`).then(() => true, () => sleep(250))) break;
  const jobs = STAGE_APPS.flatMap(({ key, around }) => ['welcome', ...around].map((screen) => [`${key}-${screen}`, `/play.html?app=${key}&screen=${screen}`]));
  while (jobs.length > 0) await Promise.all(jobs.splice(0, AT_ONCE).map(([name, path]) => shoot(name, path)));
  console.log('Saved to', out);
} finally {
  chrome.kill();
  await sleep(500);
  rmSync(temp, { recursive: true, force: true });
}
