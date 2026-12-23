/**
 * Analytics ingestion on Cloudflare: the edge puts each batch on a queue, and a consumer
 * counts it in the workspace's Durable Object and archives the raw events to R2.
 *
 * A queue can deliver a message twice. Counting is safe to repeat (each person counts once
 * per step), and archived lines carry a `batchId` so a reader can drop repeats.
 */
import type { AnalyticsEvent } from '@kopees/core';
import { dayOf, type FunnelPlatform } from './funnel.js';

/** One queue message: events from one request (or part of one, when it's large). */
export interface QueuedBatch {
  batchId: string;
  workspaceId: string;
  platform: FunnelPlatform;
  /** Server time when the request arrived, so a late delivery still counts on the right day. */
  receivedAt: number;
  events: AnalyticsEvent[];
}

/** Queue messages can hold 128 KB. This leaves room for the other fields. */
export const MAX_MESSAGE_BYTES = 100_000;

/** Splits a request into messages that fit on the queue, keeping the order of events. */
export function toQueuedBatches(
  request: Omit<QueuedBatch, 'batchId'>,
  newId: () => string = () => crypto.randomUUID(),
  maxBytes = MAX_MESSAGE_BYTES,
): QueuedBatch[] {
  const encoder = new TextEncoder();
  const groups: AnalyticsEvent[][] = [];
  let size = Infinity;
  for (const event of request.events) {
    const bytes = encoder.encode(JSON.stringify(event)).length + 1;
    if (size + bytes > maxBytes) {
      groups.push([]);
      size = 0;
    }
    groups.at(-1)!.push(event);
    size += bytes;
  }
  return groups.map((events) => ({ ...request, batchId: newId(), events }));
}

/** The parts of a Cloudflare queue message the consumer uses. */
export interface QueueMessage {
  readonly body: QueuedBatch;
  readonly attempts: number;
  ack(): void;
  retry(options?: { delaySeconds?: number }): void;
}

export interface PipelineSteps {
  /** Counts a batch. Returns the campaign each event was credited to, in order. */
  count(batch: QueuedBatch): Promise<Array<string | null>>;
  /** Saves one NDJSON file to the archive. */
  archive(key: string, body: string): Promise<void>;
}

/** 10 s, 20 s, 40 s … up to an hour, so a long outage isn't used up by quick retries. */
export function retryDelaySeconds(attempts: number): number {
  return Math.min(3600, 10 * 2 ** Math.max(0, attempts - 1));
}

/** `events/<workspace>/<day>/…`: one folder per workspace, so its events can be deleted together. */
export function archiveKey(folder: string, workspaceId: string, day: string, id: string): string {
  return `${folder}/${encodeURIComponent(workspaceId)}/${day}/${id}.ndjson`;
}

function toLines(batch: QueuedBatch, campaigns?: Array<string | null>): string {
  const { batchId, platform, receivedAt } = batch;
  return batch.events
    .map((event, i) => {
      const line = campaigns ? { ...event, campaignId: campaigns[i] ?? null } : event;
      return `${JSON.stringify({ ...line, platform, receivedAt, batchId })}\n`;
    })
    .join('');
}

/**
 * Counts and archives a delivery. A message is done only when both worked; the others are
 * retried on their own, so one bad batch doesn't hold up the rest.
 */
export async function consumeBatches(messages: readonly QueueMessage[], steps: PipelineSteps): Promise<void> {
  const counted = await Promise.all(
    messages.map(async (message) => {
      try {
        return { message, lines: toLines(message.body, await steps.count(message.body)) };
      } catch (err) {
        console.error('Counting an event batch failed', message.body?.batchId, err);
        message.retry({ delaySeconds: retryDelaySeconds(message.attempts) });
        return null;
      }
    }),
  );

  const files = new Map<string, Array<NonNullable<(typeof counted)[number]>>>();
  for (const item of counted) {
    if (!item) continue;
    const { workspaceId, receivedAt } = item.message.body;
    const folder = JSON.stringify([workspaceId, dayOf(receivedAt)]);
    files.set(folder, [...(files.get(folder) ?? []), item]);
  }
  await Promise.all(
    [...files.values()].map(async (items) => {
      const { workspaceId, receivedAt, batchId } = items[0]!.message.body;
      const key = archiveKey('events', workspaceId, dayOf(receivedAt), `${receivedAt}-${batchId}`);
      try {
        await steps.archive(key, items.map((i) => i.lines).join(''));
        for (const { message } of items) message.ack();
      } catch (err) {
        console.error('Archiving events failed', key, err);
        for (const { message } of items) message.retry({ delaySeconds: retryDelaySeconds(message.attempts) });
      }
    }),
  );
}

/**
 * Batches that failed every retry. Queues delete old messages, so these are kept in R2 under
 * `failed-events/`, where they can be looked at and counted later.
 */
export async function keepFailedBatches(messages: readonly QueueMessage[], archive: PipelineSteps['archive']): Promise<void> {
  await Promise.all(
    messages.map(async (message) => {
      try {
        const { workspaceId, receivedAt, batchId } = message.body;
        await archive(archiveKey('failed-events', workspaceId, dayOf(receivedAt), batchId), toLines(message.body));
        message.ack();
      } catch (err) {
        console.error('Keeping a failed event batch failed', err);
        message.retry({ delaySeconds: retryDelaySeconds(message.attempts) });
      }
    }),
  );
}
