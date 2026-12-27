import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, type AnalyticsEvent } from '@kopees/core';
import { MemoryPeopleLedger, SqlitePeopleLedger, type SyncSql } from './peopleLedger.js';
import { InMemoryFlowRepository } from './store.js';

/** Durable Object SQL storage, on node:sqlite. */
function sqlOf(db: DatabaseSync): SyncSql {
  return {
    exec: (query, ...bindings) => {
      const rows = db.prepare(query).all(...bindings) as Array<Record<string, unknown>>;
      return { toArray: () => rows };
    },
  };
}

describe.each([
  ['memory', () => new MemoryPeopleLedger(100)],
  ['sqlite', () => new SqlitePeopleLedger(sqlOf(new DatabaseSync(':memory:')))],
])('PeopleLedger: %s', (_name, create) => {
  it('is new once per person and step', () => {
    const ledger = create();
    expect(ledger.add('start', 'a', '2026-12-01')).toBe(true);
    expect(ledger.add('start', 'a', '2026-12-02')).toBe(false);
    expect(ledger.add('start', 'b', '2026-12-02')).toBe(true);
    expect(ledger.add('end', 'a', '2026-12-02')).toBe(true);
  });

  it('forgets one person at every step', () => {
    const ledger = create();
    for (const step of ['start', 'end']) for (const user of ['a', 'b']) ledger.add(step, user, '2026-12-01');
    expect(ledger.remove('a')).toBe(true);
    expect(ledger.remove('a')).toBe(false);
    expect(['start', 'end'].map((step) => [ledger.add(step, 'a', '2026-12-01'), ledger.add(step, 'b', '2026-12-01')])).toEqual([[true, false], [true, false]]);
  });
});

describe('SqlitePeopleLedger', () => {
  it('remembers people after a restart', () => {
    const sql = sqlOf(new DatabaseSync(':memory:'));
    const first = new SqlitePeopleLedger(sql);
    expect(first.isEmpty()).toBe(true);
    first.add('start', 'a', '2026-12-01');
    const second = new SqlitePeopleLedger(sql);
    expect(second.isEmpty()).toBe(false);
    expect(second.add('start', 'a', '2026-12-01')).toBe(false);
  });

  it('forgets people after 90 days away, one step per call, and keeps people who return', () => {
    const db = new DatabaseSync(':memory:');
    const ledger = new SqlitePeopleLedger(sqlOf(db));
    for (const step of ['start', 'end']) {
      ledger.add(step, 'gone', '2026-01-01');
      ledger.add(step, 'returns', '2026-01-01');
      ledger.add(step, 'returns', '2026-03-20');
    }
    const left = () => db.prepare('SELECT user_id FROM people').all().map((r) => r.user_id);
    ledger.pruneNext('2026-04-15');
    expect(left().filter((u) => u === 'gone')).toHaveLength(1);
    ledger.pruneNext('2026-04-15');
    ledger.pruneNext('2026-04-15');
    expect(left()).toEqual(['returns', 'returns']);
    expect(ledger.add('start', 'gone', '2026-04-15')).toBe(true);
    expect(ledger.add('start', 'returns', '2026-04-15')).toBe(false);
  });

  it('counts someone once after far more than 50,000 other events', async () => {
    const people = new SqlitePeopleLedger(sqlOf(new DatabaseSync(':memory:')));
    const repo = new InMemoryFlowRepository(undefined, { people, keepEvents: false });
    const start = (userId: string): AnalyticsEvent => ({
      event: 'flow_started',
      userId,
      flowId: DEMO_FLOW.id,
      variantId: DEMO_FLOW.variantId,
      placement: DEMO_FLOW.placement,
      timestamp: Date.now(),
    });
    await repo.recordEvents([start('first')]);
    await repo.recordEvents(Array.from({ length: 110_000 }, (_, i) => start(`u${i}`)));
    await repo.recordEvents([start('first')]);
    expect((await repo.getFunnel(DEMO_FLOW.placement))[0]?.starts).toBe(110_001);
    expect(repo.exportState().events).toEqual([]);
  }, 30_000); // 110,000 people take over 5 seconds on a busy machine.
});
