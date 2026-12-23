import { describe, expect, it, vi } from 'vitest';
import { DEMO_FLOW, type AnalyticsEvent } from '@kopees/core';
import { consumeBatches, keepFailedBatches, retryDelaySeconds, toQueuedBatches, type QueuedBatch } from './eventPipeline.js';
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
      count: async (b: QueuedBatch) => (await repo.recordEvents(b.events, b.platform, b.receivedAt)).map((e) => e.campaignId ?? null),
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
