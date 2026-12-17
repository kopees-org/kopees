import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, FlowSchema } from './index.js';

/**
 * Backward-compatibility guard (CLAUDE.md invariant #5).
 * Flows saved by earlier releases must keep parsing. See test/fixtures/flows/README.md.
 */
const fixturesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../test/fixtures/flows');
const fixtures = fs.readdirSync(fixturesDir).filter((f) => f.endsWith('.json'));

describe('@kopees/core backward compatibility', () => {
  it('has fixtures to check', () => {
    expect(fixtures.length).toBeGreaterThan(0);
  });

  it.each(fixtures)('%s still parses with the current FlowSchema', (file) => {
    const json: unknown = JSON.parse(fs.readFileSync(path.join(fixturesDir, file), 'utf8'));
    const result = FlowSchema.safeParse(json);
    if (!result.success) {
      throw new Error(
        `${file} no longer parses. A schema change broke flows that are already published.\n` +
          `Give new fields a .default(...) or make them .optional().\n` +
          JSON.stringify(result.error.issues.slice(0, 5), null, 2),
      );
    }
    expect(result.data.schemaVersion).toBeLessThanOrEqual(CURRENT_SCHEMA_VERSION);  });
});
