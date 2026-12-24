import { describe, expect, it, vi } from 'vitest';
import { DEMO_FLOW, type AnalyticsEvent } from '@kopees/core';
import {
  consumeBatches,
  deleteArchivedEvents,
  expireArchive,
  keepFailedBatches,
  olderEventFiles,
  recountFailedBatches,
  retentionDays,
  retryDelaySeconds,
  workspaceOfKey,
  archiveKey,
  toQueuedBatches, type QueuedBatch } from './eventPipeline.js';
import { InMemoryFlowRepository } from './store.js';

const RECEIVED = Date.parse('2026-12-22T23:59:00Z');
const event = (userId: string, properties?: Record<string, string>): AnalyticsEvent => ({
  event: 'flow_started',
  userId,
  flowId: DEMO_FLOW.id,
  variantId: DEMO_FLOW.variantId,
  placement: DEMO_FLOW.placement,
  timestamp: RECEIVED,
  ...(properties && { properties }),
});
const batchOf = (batchId: string, users: string[], workspaceId = 'default'): QueuedBatch => ({
  batchId,
  workspaceId,
  platform: 'ios',
  receivedAt: RECEIVED,
  events: users.map((u) => event(u)),
});
const message = (body: QueuedBatch, attempts = 1) => ({ body, attempts, ack: vi.fn(), retry: vi.fn() });

function setup() {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const repo = new InMemoryFlowRepository();
  const files = new Map<string, string>();
  return {
    repo,
    files,
    starts: async () => (await repo.getFunnel(DEMO_FLOW.placement))[0]?.starts,
    lines: () => [...files.values()].flatMap((f) => f.trim().split('\n')).map((l) => JSON.parse(l) as Record<string, unknown>),
    steps: {
      count: async (b: QueuedBatch) => (await repo.recordEvents(b.events, b.platform, b.receivedAt, b.appVersion)).map((e) => e.campaignId ?? null),
      archive: async (key: string, body: string) => void files.set(key, body),
    },
  };
}

describe('toQueuedBatches', () => {
  const request = { workspaceId: 'default', platform: 'ios' as const, receivedAt: RECEIVED };

  it('keeps a normal request in one message', () => {
    expect(toQueuedBatches({ ...request, events: [event('a'), event('b')] })).toHaveLength(1);
  });

  it('splits a large request by size in bytes, keeping every event in order', () => {
    const events = Array.from({ length: 40 }, (_, i) => event(`u${i}`, { note: 'é'.repeat(3_000) }));
    const batches = toQueuedBatches({ ...request, events });
    expect(batches.length).toBeGreaterThan(1);
    for (const b of batches) expect(Buffer.byteLength(JSON.stringify(b))).toBeLessThan(128_000);
    expect(batches.flatMap((b) => b.events)).toEqual(events);
    expect(new Set(batches.map((b) => b.batchId)).size).toBe(batches.length);
  });
});

describe('consumeBatches', () => {
  it('counts on the day the events arrived, and archives one file per workspace and day', async () => {
    const { repo, files, steps, lines } = setup();
    const messages = [message(batchOf('1', ['a', 'b'])), message(batchOf('2', ['c'])), message(batchOf('3', ['z'], 'ws/other'))];
    await consumeBatches(messages, steps);
    for (const m of messages) expect(m.ack).toHaveBeenCalledOnce();
    expect([...files.keys()]).toEqual([`events/default/2026-12-22/${RECEIVED}-1.ndjson`, `events/ws%2Fother/2026-12-22/${RECEIVED}-3.ndjson`]);
    expect(lines()[0]).toMatchObject({ userId: 'a', platform: 'ios', receivedAt: RECEIVED, batchId: '1', campaignId: null });
    expect((await repo.getDaily(DEMO_FLOW.placement, '2026-12-22', '2026-12-22'))[0]?.users).toBe(4);
  });

  it('a delivery that arrives twice counts nobody twice', async () => {
    const { steps, starts } = setup();
    await consumeBatches([message(batchOf('1', ['a', 'b']))], steps);
    await consumeBatches([message(batchOf('1', ['a', 'b']), 2)], steps);
    expect(await starts()).toBe(2);
  });

  it('drops a late batch of an erased workspace, and keeps the others', async () => {
    const { files, steps } = setup();
    const late = message(batchOf('1', ['a'], 'ws_gone'));
    const other = message(batchOf('2', ['b']));
    await consumeBatches([late, other], { ...steps, count: async (b) => (b.workspaceId === 'ws_gone' ? null : steps.count(b)) });
    for (const m of [late, other]) expect([m.ack.mock.calls.length, m.retry.mock.calls.length]).toEqual([1, 0]);
    expect([...files.keys()]).toEqual([`events/default/2026-12-22/${RECEIVED}-2.ndjson`]);
  });

  it("leaves a deleted person's events out of the archive, and writes no empty file", async () => {
    const archive = vi.fn(async (_key: string, _body: string) => {});
    const messages = [batchOf('one', ['gone', 'stays']), batchOf('two', ['gone'])].map((body) => ({ body, attempts: 1, ack: vi.fn(), retry: vi.fn() }));
    await consumeBatches(messages, { archive, count: async (b) => b.events.map((e) => e.userId !== 'gone' && 'campaign') });
    expect(archive).toHaveBeenCalledTimes(1);
    const lines = archive.mock.calls[0]![1].trim().split('\n').map((l) => JSON.parse(l) as { userId: string; campaignId: string });
    expect(lines.map((l) => [l.userId, l.campaignId])).toEqual([['stays', 'campaign']]);
    for (const m of messages) expect(m.ack).toHaveBeenCalledTimes(1);
  });

  it('retries only the batch that failed', async () => {
    const { steps, starts, lines } = setup();
    const [good, bad] = [message(batchOf('good', ['a'])), message(batchOf('bad', ['b']), 3)];
    const count = async (b: QueuedBatch) => {
      if (b.batchId === 'bad') throw new Error('no');
      return steps.count(b);
    };
    await consumeBatches([good, bad], { ...steps, count });
    expect(good.ack).toHaveBeenCalledOnce();
    expect(bad.ack).not.toHaveBeenCalled();
    expect(bad.retry).toHaveBeenCalledWith({ delaySeconds: 40 });
    expect(await starts()).toBe(1);
    expect(lines()).toHaveLength(1);
  });

  it('retries when the archive is down, and then the numbers are still right', async () => {
    const { steps, starts, lines } = setup();
    const m = message(batchOf('1', ['a']));
    await consumeBatches([m], { ...steps, archive: async () => Promise.reject(new Error('down')) });
    expect(m.ack).not.toHaveBeenCalled();
    expect(m.retry).toHaveBeenCalledOnce();
    await consumeBatches([m], steps);
    expect(m.ack).toHaveBeenCalledOnce();
    expect(await starts()).toBe(1);
    expect(lines()).toHaveLength(1);
  });

  it('waits longer after each failure, up to an hour', () => {
    expect([1, 2, 5, 20].map(retryDelaySeconds)).toEqual([10, 20, 160, 3600]);
  });
});

describe('keepFailedBatches', () => {
  it('saves the events apart from the archive, and retries when that fails', async () => {
    const { steps, files, lines } = setup();
    const m = message(batchOf('1', ['a']));
    await keepFailedBatches([m], async () => Promise.reject(new Error('down')));
    expect(m.retry).toHaveBeenCalledOnce();
    await keepFailedBatches([m], steps.archive);
    expect(m.ack).toHaveBeenCalledOnce();
    expect([...files.keys()]).toEqual(['failed-events/default/2026-12-22/1.ndjson']);
    expect(lines()[0]).toMatchObject({ userId: 'a', batchId: '1' });
  });
});

describe('recountFailedBatches', () => {
  const NOW = RECEIVED + 3_600_000;
  const filesOf = (files: Map<string, string>) => ({
    list: async (prefix: string, limit: number) => [...files.keys()].filter((k) => k.startsWith(prefix)).sort().slice(0, limit),
    read: async (key: string) => files.get(key) ?? null,
    write: async (key: string, body: string) => void files.set(key, body),
    remove: async (key: string) => void files.delete(key),
  });

  it('counts a kept batch once it works, on the day it arrived, and archives it', async () => {
    const { repo, steps, files, lines, starts } = setup();
    const batch = { ...batchOf('1', ['a', 'b']), appVersion: '2.3.1' };
    await keepFailedBatches([message(batch)], steps.archive);
    const seen: QueuedBatch[] = [];
    const count = async (b: QueuedBatch) => {
      seen.push(b);
      return steps.count(b);
    };
    expect(await recountFailedBatches(filesOf(files), count, NOW)).toEqual({ counted: 1, failed: 0 });
    expect(seen).toEqual([batch]);
    expect(await starts()).toBe(2);
    expect((await repo.getDaily(DEMO_FLOW.placement, '2026-12-22', '2026-12-22'))[0]?.users).toBe(2);
    expect([...files.keys()]).toEqual([`events/default/2026-12-22/${RECEIVED}-1.ndjson`]);
    expect(lines()[0]).toMatchObject({ userId: 'a', campaignId: null, appVersion: '2.3.1' });
  });

  it("deletes an erased workspace's batch without archiving it", async () => {
    const { steps, files } = setup();
    await keepFailedBatches([message(batchOf('1', ['a']))], steps.archive);
    expect(await recountFailedBatches(filesOf(files), async () => null, NOW)).toEqual({ counted: 0, failed: 0 });
    expect(files.size).toBe(0);
  });

  it('keeps a batch that still fails for a week, then sets it aside, and counts the others', async () => {
    const { steps, files, starts } = setup();
    await keepFailedBatches([message(batchOf('bad', ['a'])), message(batchOf('good', ['b'], 'ws/other'))], steps.archive);
    const count = async (b: QueuedBatch) => {
      if (b.batchId === 'bad') throw new Error('no');
      return steps.count(b);
    };
    expect(await recountFailedBatches(filesOf(files), count, NOW)).toEqual({ counted: 1, failed: 1 });
    expect(await starts()).toBe(1);
    expect(files.has('failed-events/default/2026-12-22/bad.ndjson')).toBe(true);
    await recountFailedBatches(filesOf(files), count, NOW + 9 * 86_400_000);
    expect([...files.keys()].filter((k) => k.includes('bad'))).toEqual(['uncounted-events/default/2026-12-22/bad.ndjson']);
  });

  it('keeps the file when the archive is down', async () => {
    const { steps, files, starts } = setup();
    await keepFailedBatches([message(batchOf('1', ['a']))], steps.archive);
    const down = { ...filesOf(files), write: async () => Promise.reject(new Error('down')) };
    await recountFailedBatches(down, steps.count, NOW);
    expect([...files.keys()]).toEqual(['failed-events/default/2026-12-22/1.ndjson']);
    await recountFailedBatches(filesOf(files), steps.count, NOW);
    expect(await starts()).toBe(1);
  });
});

describe('olderEventFiles', () => {
  it('makes one file per day, and the same files when repeated', () => {
    const rows = [
      { id: 7, body: JSON.stringify(event('a')) },
      { id: 8, body: JSON.stringify({ ...event('b'), timestamp: RECEIVED + 86_400_000 }) },
      { id: 9, body: JSON.stringify({ ...event('c'), timestamp: 8.7e15 }) },
    ];
    const now = RECEIVED + 2 * 86_400_000;
    const files = olderEventFiles('default', rows, now);
    expect([...files.keys()]).toEqual(['2026-12-22', '2026-12-23', '2026-12-24'].map((d) => `events/default/${d}/older-7.ndjson`));
    expect(JSON.parse([...files.values()][0]!)).toMatchObject({ userId: 'a', platform: null, batchId: 'older-7' });
    expect(olderEventFiles('default', rows, now)).toEqual(files);
  });
});

describe('archive keys', () => {
  it('lead back to their workspace', () => {
    for (const id of ['default', 'ws_eu_a1', 'odd/id %']) expect(workspaceOfKey(archiveKey('events', id, '2026-12-23', 'x'))).toBe(id);
  });
});

describe('deleting archived events', () => {
  const NOW = Date.parse('2026-12-22T12:00:00Z');
  function archive(...keys: string[]) {
    const files = new Set(keys);
    return {
      files,
      folders: async (prefix: string) => [
        ...new Set([...files].filter((k) => k.startsWith(prefix)).map((k) => prefix + k.slice(prefix.length).split('/')[0] + '/')),
      ],
      removeAll: async (prefix: string) => {
        for (const k of [...files]) if (k.startsWith(prefix)) files.delete(k);
      },
    };
  }

  it('deletes one workspace everywhere, and no other, even one with a similar id', async () => {
    const a = archive('events/ws_1/2026-12-01/a', 'failed-events/ws_1/2026-12-01/b', 'uncounted-events/ws_1/2026-12-01/c', 'events/ws_10/2026-12-01/d');
    await deleteArchivedEvents(a, 'ws_1');
    expect([...a.files]).toEqual(['events/ws_10/2026-12-01/d']);
  });

  it('deletes only days older than the limit', async () => {
    const a = archive('events/ws_1/2026-11-21/a', 'events/ws_1/2026-11-22/b', 'events/ws_1/2026-12-22/c', 'uncounted-events/ws_2/2026-01-01/d');
    expect(await expireArchive(a, 30, NOW)).toBe(2);
    expect([...a.files]).toEqual(['events/ws_1/2026-11-22/b', 'events/ws_1/2026-12-22/c']);
  });

  it('refuses a retention that would delete too much by mistake', () => {
    expect(retentionDays(undefined)).toBeUndefined();
    expect(retentionDays(' ')).toBeUndefined();
    expect(retentionDays('90')).toBe(90);
    for (const bad of ['0', '-5', '1.5', 'ninety']) expect(() => retentionDays(bad)).toThrow('EVENT_RETENTION_DAYS');
  });
});
