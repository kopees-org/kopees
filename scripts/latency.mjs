#!/usr/bin/env node
/**
 * Measures how fast a Kopees API answers from where this script runs, and where the time goes
 * (from the `Server-Timing` header: auth = key/session lookup, kv = edge flow cache,
 * do = the workspace's Durable Object, edge = total inside Cloudflare, with the data centre).
 *
 *   node scripts/latency.mjs [apiUrl] [--runs 15] [--placement main_onboarding] [--json]
 *
 * Optional environment variables add authenticated checks (never printed):
 *   KOPEES_PUBLISHABLE_KEY  flow fetch as an app with a publishable key (kp_pub_…)
 *   KOPEES_API_KEY          a private route with a secret or workspace key
 */

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const apiUrl = (args.find((a) => /^https?:\/\//.test(a)) ?? 'https://api.kopees.com').replace(/\/+$/, '');
const runs = Math.max(1, Number(flag('runs', '15')));
const placement = flag('placement', 'main_onboarding');
const asJson = args.includes('--json');

const checks = [
  { name: 'health', path: '/health' },
  { name: 'flow (no key)', path: `/v1/flows/${placement}` },
];
if (process.env.KOPEES_PUBLISHABLE_KEY) {
  checks.push({ name: 'flow (publishable key)', path: `/v1/flows/${placement}`, key: process.env.KOPEES_PUBLISHABLE_KEY });
}
if (process.env.KOPEES_API_KEY) {
  checks.push({ name: 'workspace (secret key)', path: '/v1/workspace', key: process.env.KOPEES_API_KEY });
}

function parseServerTiming(header) {
  const out = {};
  let colo = '';
  for (const part of (header ?? '').split(',')) {
    const [name, ...params] = part.trim().split(';');
    for (const p of params.map((x) => x.trim())) {
      if (p.startsWith('dur=')) out[name] = (out[name] ?? 0) + Number(p.slice(4));
      if (name === 'edge' && p.startsWith('desc=')) colo = p.slice(5).replace(/"/g, '');
    }
  }
  return { parts: out, colo };
}

const percentile = (values, p) => {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
};
const median = (values) => percentile(values, 50);

async function measure(check) {
  const totals = [];
  const parts = {};
  const statuses = new Set();
  let colo = '';
  for (let i = 0; i < runs; i++) {
    const url = `${apiUrl}${check.path}${check.path.includes('?') ? '&' : '?'}userId=latency-${i}`;
    const start = performance.now();
    const res = await fetch(url, { headers: check.key ? { 'X-API-Key': check.key } : {} });
    const ttfb = performance.now() - start;
    await res.arrayBuffer();
    statuses.add(res.status);
    totals.push(ttfb);
    const timing = parseServerTiming(res.headers.get('server-timing'));
    colo ||= timing.colo;
    for (const [name, ms] of Object.entries(timing.parts)) (parts[name] ??= []).push(ms);
  }
  return {
    check: check.name,
    status: [...statuses].join('/'),
    colo,
    p50: median(totals),
    p95: percentile(totals, 95),
    first: totals[0],
    server: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, median(v)])),
  };
}

const results = [];
for (const check of checks) results.push(await measure(check));

if (asJson) {
  console.log(JSON.stringify({ apiUrl, runs, at: new Date().toISOString(), results }, null, 2));
} else {
  const ms = (n) => (Number.isFinite(n) ? `${n.toFixed(0)} ms` : '–');
  console.log(`\n${apiUrl}  (${runs} runs each, Cloudflare data centre: ${results.find((r) => r.colo)?.colo || 'unknown'})\n`);
  console.log(['check'.padEnd(24), 'status', 'first'.padStart(8), 'p50'.padStart(8), 'p95'.padStart(8), '  server time (median)'].join(' '));
  for (const r of results) {
    const server = Object.entries(r.server)
      .map(([k, v]) => `${k} ${v.toFixed(0)}`)
      .join(' · ');
    console.log([r.check.padEnd(24), r.status.padEnd(6), ms(r.first).padStart(8), ms(r.p50).padStart(8), ms(r.p95).padStart(8), `  ${server}`].join(' '));
  }
  console.log('\nfirst = cold (caches empty in this data centre); server times come from Server-Timing.\n');
}
