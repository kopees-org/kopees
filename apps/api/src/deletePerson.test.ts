import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { PeopleToDelete, SECOND_PASS_MS, withoutPeople, type RewritableFiles } from './deletePerson.js';
import type { SyncSql } from './peopleLedger.js';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-23T12:00:00Z');
const file = (...users: string[]) => users.map((userId) => `${JSON.stringify({ event: 'flow_started', userId })}\n`).join('');

function sqlOf(db: DatabaseSync): SyncSql {
  return {
    exec: (query, ...bindings) => {
      const rows = db.prepare(query).all(...bindings) as Array<Record<string, unknown>>;
      return { toArray: () => rows };
    },
  };
}

function bucket(files: Map<string, string>) {
  const fail = new Set<string>();
  const io: RewritableFiles = {
    async list(prefix, after, limit) {
      const keys = [...files.keys()].filter((k) => k.startsWith(prefix) && k > after).sort();
      return { keys: keys.slice(0, limit), more: keys.length > limit };
    },
    async read(key) {
      if (fail.has(key)) throw new Error('R2 is down');
      const body = files.get(key);
      return body === undefined ? null : { body, etag: body };
    },
    async replace(key, body, etag) {
      if (files.get(key) === etag) files.set(key, body);
    },
    async remove(key) {
      files.delete(key);
    },
  };
  return { io, fail };
}

/** Runs steps until there is nothing to do at `now`. */
async function run(people: PeopleToDelete, io: RewritableFiles, now: number): Promise<number> {
  let steps = 0;
  for (let next = people.nextAt(now); next !== null && next <= now; next = people.nextAt(now)) {
    await people.step(io, 'ws', now);
    if ((steps += 1) > 100) throw new Error('It never finishes');
  }
  return steps;
}

describe('withoutPeople', () => {
  it('drops whole events of exactly these people, and says when there is nothing to do', () => {
    expect(withoutPeople(file('a', 'b', 'A', 'a'), new Set(['a']))).toBe(file('b', 'A'));
    expect(withoutPeople(file('b'), new Set(['a']))).toBeNull();
    expect(withoutPeople(file('a'), new Set(['a']))).toBe('');
    // The id as an answer isn't the person, and a broken line is kept.
    const other = `${JSON.stringify({ userId: 'b', properties: { answer: 'a' } })}\nnot json\n`;
    expect(withoutPeople(other, new Set(['a']))).toBeNull();
  });
});

describe('PeopleToDelete', () => {
  it('cleans every folder of this workspace, over many steps, and leaves other workspaces alone', async () => {
    const files = new Map<string, string>([
      ['events/ws/2026-12-01/only', file('a')],
      ['failed-events/ws/2026-12-22/x', file('a', 'b')],
      ['uncounted-events/ws/2026-12-02/x', file('b', 'a')],
      ['events/ws2/2026-12-01/x', file('a')],
      ...Array.from({ length: 250 }, (_, i) => [`events/ws/2026-12-02/${String(i).padStart(3, '0')}`, file('a', 'b')] as [string, string]),
    ]);
    const people = new PeopleToDelete(sqlOf(new DatabaseSync(':memory:')));
    people.add('a', NOW);
    expect(await run(people, bucket(files).io, NOW)).toBe(5);
    expect([...files].filter(([key, body]) => key.includes('/ws/') && body.includes('"a"'))).toEqual([]);
    expect(files.has('events/ws/2026-12-01/only')).toBe(false);
    expect(files.size).toBe(253);
    expect(files.get('events/ws2/2026-12-01/x')).toBe(file('a'));
  });

  it('looks once more after a week, also after a restart, and then forgets the id', async () => {
    const db = new DatabaseSync(':memory:');
    const files = new Map<string, string>();
    const { io } = bucket(files);
    const first = new PeopleToDelete(sqlOf(db));
    first.add('a', NOW);
    await run(first, io, NOW);
    files.set('events/ws/2026-12-23/late', file('a', 'b'));

    const people = new PeopleToDelete(sqlOf(db));
    expect(people.nextAt(NOW + DAY)).toBe(NOW + SECOND_PASS_MS);
    expect(await run(people, io, NOW + DAY)).toBe(0);
    // Until then, what arrived before the request is dropped; what comes later is new.
    expect([people.covers('a', NOW), people.covers('a', NOW + 1), people.covers('b', NOW)]).toEqual([true, false, false]);

    await run(people, io, NOW + SECOND_PASS_MS);
    expect(files.get('events/ws/2026-12-23/late')).toBe(file('b'));
    expect(people.nextAt(NOW + SECOND_PASS_MS)).toBeNull();
    expect(people.covers('a', NOW)).toBe(false);
    expect(db.prepare('SELECT * FROM people_to_delete').all()).toEqual([]);
  });

  it('goes on where it stopped when a file fails', async () => {
    const db = new DatabaseSync(':memory:');
    const files = new Map([['events/ws/2026-12-01/1', file('a', 'b')], ['events/ws/2026-12-01/2', file('a', 'b')]]);
    const { io, fail } = bucket(files);
    fail.add('events/ws/2026-12-01/2');
    const people = new PeopleToDelete(sqlOf(db));
    people.add('a', NOW);
    await expect(run(people, io, NOW)).rejects.toThrow('R2 is down');
    fail.clear();
    await run(new PeopleToDelete(sqlOf(db)), io, NOW);
    expect([...files.values()]).toEqual([file('b'), file('b')]);
  });

  it('gives someone added during a pass, or added again, two full passes of their own', async () => {
    const files = new Map([['events/ws/2026-12-01/1', file('a', 'b', 'c')]]);
    const { io } = bucket(files);
    const people = new PeopleToDelete(sqlOf(new DatabaseSync(':memory:')));
    people.add('a', NOW);
    await people.step(io, 'ws', NOW);
    people.add('b', NOW + 1);
    files.set('events/ws/2026-12-01/2', file('a', 'c'));
    people.add('a', NOW + 1);
    await run(people, io, NOW + 1);
    expect([...files.values()]).toEqual([file('c'), file('c')]);
    expect(people.nextAt(NOW + 1)).toBe(NOW + 1 + SECOND_PASS_MS);
  });

  it('does not bring back a file that was deleted meanwhile', async () => {
    const files = new Map([['failed-events/ws/2026-12-01/1', file('a', 'b')]]);
    const { io } = bucket(files);
    const people = new PeopleToDelete(sqlOf(new DatabaseSync(':memory:')));
    people.add('a', NOW);
    await run(people, { ...io, read: async (key) => { const found = await io.read(key); files.delete(key); return found; } }, NOW);
    expect(files.size).toBe(0);
  });
});
