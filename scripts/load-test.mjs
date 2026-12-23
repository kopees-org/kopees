#!/usr/bin/env node
/**
 * Load-tests a Kopees API: fetching flows, and sending analytics events.
 *
 *   npm run build && npm run load-test [-- --seconds 10 --clients 50]
 *
 * Starts its own API with a temporary SQLite database. `--url http://localhost:8787` tests one
 * that's already running, only on this machine: never load-test a live service with this.
 * It reports numbers and fails on wrong answers, not on slow ones, since those depend on the machine.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { Agent, request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const seconds = Math.max(1, Number(flag('seconds', '10')));
const clients = Math.max(1, Number(flag('clients', '50')));
const PORT = 8798;
const EVENTS_PER_BATCH = 10;
const base = new URL(flag('url', `http://localhost:${PORT}`));
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
  console.error('This only tests an API on this machine.');
  process.exit(1);
}

const agent = new Agent({ keepAlive: true, maxSockets: clients });

function send(method, path, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = request(new URL(path, base), { method, agent, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c)).on('error', reject);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject).end(body);
  });
}

/** Keeps every client busy for `seconds`, one request at a time each. */
async function run(name, expected, makeRequest) {
  const times = [];
  const statuses = {};
  let sent = 0;
  const start = performance.now();
  const end = start + seconds * 1000;
  await Promise.all(
    Array.from({ length: clients }, async () => {
      while (performance.now() < end) {
        const n = (sent += 1);
        const began = performance.now();
        const status = await makeRequest(n).then((r) => r.status, () => 'no answer');
        times.push(performance.now() - began);
        statuses[status] = (statuses[status] ?? 0) + 1;
      }
    }),
  );
  const elapsed = (performance.now() - start) / 1000;
  times.sort((a, b) => a - b);
  const at = (p) => times[Math.min(times.length - 1, Math.floor(times.length * p))].toFixed(1);
  const ok = Object.keys(statuses).every((s) => Number(s) === expected);
  console.log(`${ok ? '✓' : '✗'} ${name}: ${Math.round(times.length / elapsed)} requests/s, p50 ${at(0.5)} ms, p95 ${at(0.95)} ms, p99 ${at(0.99)} ms`);
  if (!ok) console.log(`  answers: ${JSON.stringify(statuses)}`);
  return { ok, count: statuses[expected] ?? 0 };
}

let server;
let folder;
let failed = false;
try {
  if (!args.includes('--url')) {
    folder = mkdtempSync(join(tmpdir(), 'kopees-load-'));
    server = spawn('node', ['dist/server.js'], {
      cwd: join(dirname(fileURLToPath(import.meta.url)), '../apps/api'),
      env: { ...process.env, PORT: String(PORT), DATABASE_PATH: join(folder, 'load.db'), TRUST_PROXY: '1' },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
  }
  let first;
  for (let i = 0; i < 60 && !first; i += 1) {
    first = await send('GET', '/v1/flows/main_onboarding?userId=load').catch(() => null);
    if (!first) await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (first?.status !== 200) throw new Error(`The API at ${base.origin} didn't serve main_onboarding`);
  const parsed = JSON.parse(first.body);
  const flow = parsed.flow ?? parsed;

  // Every request looks like another person's phone, so per-address rate limits don't get in the way.
  const phone = (n) => ({ 'X-Forwarded-For': `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}` });
  const event = (userId) => ({ event: 'flow_started', flowId: flow.id, variantId: flow.variantId, placement: flow.placement, userId, timestamp: Date.now() });

  console.log(`${clients} clients for ${seconds} s each, against ${base.origin}`);
  const results = [
    await run('fetch a flow', 200, (n) => send('GET', `/v1/flows/main_onboarding?userId=u${n}`, { headers: phone(n) })),
    await run('fetch an unchanged flow', 304, (n) =>
      send('GET', '/v1/flows/main_onboarding?userId=load', { headers: { ...phone(n), 'If-None-Match': first.headers.etag } })),
  ];
  const sent = await run(`send ${EVENTS_PER_BATCH} events`, 202, (n) =>
    send('POST', '/v1/events', {
      headers: { ...phone(n), 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: Array.from({ length: EVENTS_PER_BATCH }, (_, i) => event(`p${n}-${i}`)) }),
    }));
  results.push(sent);
  failed = results.some((r) => !r.ok);

  // Every accepted event came from a new person, so all of them must be counted.
  if (server) {
    const report = await send('GET', '/v1/studio/analytics/main_onboarding', { headers: { 'X-API-Key': 'dev_studio_key' } });
    const counted = JSON.parse(report.body).variants?.reduce((sum, v) => sum + v.starts, 0);
    const expected = sent.count * EVENTS_PER_BATCH;
    const same = counted === expected;
    failed ||= !same;
    console.log(`${same ? '✓' : '✗'} counted ${counted} of ${expected} people`);
  }
} finally {
  agent.destroy();
  if (server) {
    server.kill();
    await new Promise((resolve) => server.once('exit', resolve));
  }
  if (folder) rmSync(folder, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
