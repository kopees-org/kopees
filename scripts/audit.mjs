#!/usr/bin/env node
/**
 * Fails when a package we use has a known high or critical security problem (`npm run audit`).
 * A problem that can't be fixed yet is accepted below, with the reason and a date to look again.
 */
import { spawnSync } from 'node:child_process';

const ACCEPTED = {
  'GHSA-mrhx-c7xc-m3w5': {
    until: '2027-03-31',
    reason:
      'zod: huge lists use a lot of memory. Only fixed in zod 4, a breaking change for the flow schema. ' +
      'The API limits lists before validating them (apps/api/src/jsonLimits.ts).',
  },
};

const { stdout } = spawnSync('npm', ['audit', '--json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const report = JSON.parse(stdout);
if (!report.vulnerabilities) throw new Error(`npm audit failed: ${report.message ?? stdout.slice(0, 300)}`);

const found = new Map();
for (const { via } of Object.values(report.vulnerabilities)) {
  for (const problem of via) {
    if (typeof problem === 'object' && ['high', 'critical'].includes(problem.severity)) found.set(problem.url.split('/').pop(), problem);
  }
}

let failed = false;
const today = new Date().toISOString().slice(0, 10);
for (const [id, problem] of found) {
  const accepted = ACCEPTED[id];
  const ok = accepted && today <= accepted.until;
  failed ||= !ok;
  console.log(`${ok ? '-' : '✗'} ${problem.name} (${problem.severity}): ${problem.title}\n  ${problem.url}`);
  if (accepted) console.log(`  Accepted until ${accepted.until}. ${accepted.reason}`);
}
for (const id of Object.keys(ACCEPTED)) if (!found.has(id)) console.log(`- ${id} is gone: remove it from ACCEPTED in scripts/audit.mjs`);
if (failed) {
  console.error('Update the package, or accept the problem in scripts/audit.mjs with a reason.');
  process.exit(1);
}
console.log('✓ No new high or critical problems');
