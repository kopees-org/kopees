import { afterEach, describe, expect, it, vi } from 'vitest';
import { KopeesClient } from './client.js';

const setup = () => {
  const answers: Array<number | 'offline'> = [];
  const sent: string[][] = [];
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    const answer = answers.shift() ?? 202;
    if (answer === 'offline') throw new TypeError('Network request failed');
    if (answer === 202) sent.push((JSON.parse(init.body) as { events: Array<{ screenId: string }> }).events.map((e) => e.screenId));
    return new Response('{}', { status: answer });
  });
  const client = new KopeesClient({ baseUrl: 'http://api.test', userId: 'a' });
  // Straight to the queue, so each flush is the test's own.
  const track = (from: number, to: number) => {
    for (let i = from; i <= to; i++) client.track({ event: 'screen_viewed', flowId: 'f', variantId: 'v', placement: 'p', screenId: String(i) });
  };
  return { client, answers, sent, track };
};
const settle = () => new Promise((done) => setTimeout(done, 5));

afterEach(() => vi.unstubAllGlobals());

describe('a flow that starts', () => {
  const start = { event: 'flow_started', flowId: 'f', variantId: 'v', flowVersion: 7, placement: 'p' } as const;

  it('is sent at once, with its version', async () => {
    const fetch = vi.fn(async (_url: string, _init: { body: string }) => new Response(null, { status: 202 }));
    vi.stubGlobal('fetch', fetch);
    new KopeesClient({ baseUrl: 'http://api.test', userId: 'a' }).track(start);
    await settle();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toMatchObject({ events: [{ event: 'flow_started', flowVersion: 7 }] });
  });

  it('is sent with the next events when the phone was offline', async () => {
    const { client, answers, sent, track } = setup();
    answers.push('offline');
    client.track({ ...start, screenId: 'start' });
    await settle();
    track(1, 1);
    await client.flush();
    expect(sent).toEqual([['start', '1']]);
  });
});

describe('events that could not be sent', () => {
  it.each(['offline', 500, 429] as const)('are sent later, in order (%s)', async (problem) => {
    const { client, answers, sent, track } = setup();
    answers.push(problem);
    track(1, 3);
    await client.flush();
    expect(sent).toEqual([]);
    track(4, 4);
    await client.flush();
    expect(sent).toEqual([['1', '2', '3', '4']]);
    await client.flush();
    expect(sent).toHaveLength(1);
  });

  it('are dropped when the server refuses them', async () => {
    const { client, answers, sent, track } = setup();
    answers.push(400);
    track(1, 2);
    await client.flush();
    await client.flush();
    expect(sent).toEqual([]);
  });

  it('keep only the newest 200, and all go out once the phone is online', async () => {
    const { client, answers, sent, track } = setup();
    answers.push(...Array<'offline'>(1000).fill('offline'));
    for (let i = 1; i <= 230; i++) {
      track(i, i);
      await settle();
    }
    answers.length = 0;
    await client.flush();
    await settle();
    expect(sent.flat()).toEqual(Array.from({ length: 200 }, (_, i) => String(i + 31)));
  });
});
