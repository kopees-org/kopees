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
  /** The app's own version. Missing when it isn't sent, and in batches from before it was kept. */
  appVersion?: string;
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

/** The campaign an event was credited to, if any, or false when its person was deleted and it must not be kept. */
export type CountedEvent = string | null | false;

export interface PipelineSteps {
  /** Counts a batch. Returns what became of each event, in order, or null when the workspace was erased. */
  count(batch: QueuedBatch): Promise<CountedEvent[] | null>;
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

/** The workspace an `archiveKey` belongs to. */
export function workspaceOfKey(key: string): string {
  return decodeURIComponent(key.split('/')[1] ?? '');
}

function toLines(batch: QueuedBatch, campaigns?: CountedEvent[]): string {
  const { batchId, platform, appVersion, receivedAt } = batch;
  return batch.events
    .map((event, i) => {
      const campaignId = campaigns?.[i];
      if (campaignId === false) return '';
      const line = campaigns ? { ...event, campaignId: campaignId ?? null } : event;
      return `${JSON.stringify({ ...line, platform, appVersion, receivedAt, batchId })}\n`;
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
        const campaigns = await steps.count(message.body);
        if (!campaigns) {
          message.ack(); // Its workspace was erased, so nothing of this may be kept.
          return null;
        }
        const lines = toLines(message.body, campaigns);
        if (!lines) {
          message.ack();
          return null;
        }
        return { message, lines };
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

/** The parts of an R2 bucket `recountFailedBatches` uses. */
export interface ArchiveFiles {
  /** Keys that start with `prefix`, at most `limit`, in alphabetical order. */
  list(prefix: string, limit: number): Promise<string[]>;
  read(key: string): Promise<string | null>;
  write: PipelineSteps['archive'];
  remove(key: string): Promise<void>;
}

/** Failed batches tried in one run. */
const RECOUNT_LIMIT = 100;
/** After this a batch is set aside, so batches that can never be counted don't block newer ones. */
export const RECOUNT_DAYS = 7;

/** Reads back a file `keepFailedBatches` wrote. Each file is one batch. */
function parseFailedBatch(key: string, body: string): QueuedBatch {
  const workspaceId = decodeURIComponent(key.split('/')[1]!);
  const lines = body.trim().split('\n').map((line) => JSON.parse(line) as AnalyticsEvent & Omit<QueuedBatch, 'events' | 'workspaceId'>);
  const { batchId, platform, appVersion, receivedAt } = lines[0]!;
  const events = lines.map(({ batchId: _b, platform: _p, appVersion: _v, receivedAt: _r, ...event }) => event);
  return { batchId, workspaceId, platform, ...(appVersion ? { appVersion } : {}), receivedAt, events };
}

/**
 * Counts the batches in `failed-events/` again and moves the ones that work to the archive.
 * Runs on a schedule. A batch that still fails after a week goes to `uncounted-events/`, for a
 * person to look at. The old file is removed last, so stopping halfway loses nothing.
 */
export async function recountFailedBatches(
  files: ArchiveFiles,
  count: PipelineSteps['count'],
  now = Date.now(),
): Promise<{ counted: number; failed: number }> {
  const result = { counted: 0, failed: 0 };
  for (const key of await files.list('failed-events/', RECOUNT_LIMIT)) {
    const body = await files.read(key);
    if (body === null) continue;
    try {
      const batch = parseFailedBatch(key, body);
      const campaigns = await count(batch);
      if (!campaigns) {
        await files.remove(key);
        continue;
      }
      const lines = toLines(batch, campaigns);
      if (lines) await files.write(archiveKey('events', batch.workspaceId, dayOf(batch.receivedAt), `${batch.receivedAt}-${batch.batchId}`), lines);
      await files.remove(key);
      result.counted += 1;
    } catch (err) {
      result.failed += 1;
      console.error('Counting a failed batch again failed', key, err);
      if (key.split('/')[2]! >= dayOf(now - RECOUNT_DAYS * 86_400_000)) continue;
      await files.write(key.replace(/^failed-events/, 'uncounted-events'), body);
      await files.remove(key);
    }
  }
  return result;
}

/**
 * Archive files for raw events a Durable Object stored before it had an archive. They were
 * already counted. Their platform and arrival time weren't kept, so files go by the phone's
 * clock. The same rows always give the same names, so repeating a move overwrites the files.
 */
export function olderEventFiles(
  workspaceId: string,
  rows: Array<{ id: number; body: string }>,
  now = Date.now(),
): Map<string, string> {
  const files = new Map<string, string>();
  for (const { id, body } of rows) {
    const event = JSON.parse(body) as AnalyticsEvent;
    const at = Number.isFinite(event.timestamp) ? Math.min(Math.max(event.timestamp, 0), now) : now;
    const key = archiveKey('events', workspaceId, dayOf(at), `older-${rows[0]!.id}`);
    const line = { ...event, campaignId: event.campaignId ?? null, platform: null, receivedAt: null, batchId: `older-${id}` };
    files.set(key, `${files.get(key) ?? ''}${JSON.stringify(line)}\n`);
  }
  return files;
}

/** The parts of an R2 bucket used to delete events. */
export interface ArchiveFolders {
  /** Folders directly inside `prefix`, as full prefixes ending in `/`. */
  folders(prefix: string): Promise<string[]>;
  /** Deletes every file whose key starts with `prefix`. */
  removeAll(prefix: string): Promise<void>;
}

export const EVENT_FOLDERS = ['events', 'failed-events', 'uncounted-events'];

/** Deletes everything the archive holds about one workspace. */
export async function deleteArchivedEvents(archive: ArchiveFolders, workspaceId: string): Promise<void> {
  for (const folder of EVENT_FOLDERS) await archive.removeAll(`${folder}/${encodeURIComponent(workspaceId)}/`);
}

/** Days from `EVENT_RETENTION_DAYS`: a whole number of at least 1, or undefined when it isn't set. */
export function retentionDays(value: string | undefined): number | undefined {
  if (!value?.trim()) return undefined;
  const days = Number(value);
  if (!Number.isInteger(days) || days < 1) throw new Error('EVENT_RETENTION_DAYS must be a whole number of days, 1 or more');
  return days;
}

/** Day folders deleted in one run; the next run goes on. */
const EXPIRE_LIMIT = 200;

/** Deletes archived days older than `days`. Returns how many. */
export async function expireArchive(archive: ArchiveFolders, days: number, now = Date.now()): Promise<number> {
  const oldest = dayOf(now - days * 86_400_000);
  let expired = 0;
  for (const folder of EVENT_FOLDERS) {
    for (const workspace of await archive.folders(`${folder}/`)) {
      for (const day of await archive.folders(workspace)) {
        if (day.split('/')[2]! >= oldest) continue;
        if (expired >= EXPIRE_LIMIT) return expired;
        await archive.removeAll(day);
        expired += 1;
      }
    }
  }
  return expired;
}
