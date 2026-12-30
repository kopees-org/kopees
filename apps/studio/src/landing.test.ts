import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import worker, { showsLanding, type Env } from '../worker/landing';

const ask = (path: string, cookie?: string) =>
  new Request(`https://app.example.com${path}`, cookie ? { headers: { Cookie: cookie } } : undefined);

const env = (site: () => Promise<Response>): Env => ({
  ASSETS: { fetch: async () => new Response('studio') },
  SITE: { fetch: site },
});
const open = async (request: Request, site = async () => new Response('landing')) =>
  (await worker.fetch(request, env(site))).text();

describe('app address', () => {
  it('shows the landing page to people who are not signed in', async () => {
    expect(await open(ask('/'))).toBe('landing');
    expect(await open(ask('/', 'other=1; xkopees_studio=1'))).toBe('landing');
  });

  it('opens Studio for people who are', async () => {
    expect(await open(ask('/', 'kopees_studio=1'))).toBe('studio');
    expect(await open(ask('/', 'a=b; kopees_studio=1; c=d'))).toBe('studio');
  });

  it.each(['/?signin=1', '/?signup=1', '/?invite=abc', '/?auth_error=cancelled', '/?page=connect'])('leaves %s to Studio', (path) => {
    expect(showsLanding(ask(path))).toBe(false);
  });

  it('opens Studio when the landing page has a problem', async () => {
    expect(await open(ask('/'), async () => new Response('no', { status: 500 }))).toBe('studio');
    expect(await open(ask('/'), vi.fn().mockRejectedValue(new Error('down')))).toBe('studio');
  });

  it('serves the landing page’s own files, all of them listed in the config', async () => {
    expect(await open(ask('/screens/a.webp', 'kopees_studio=1'))).toBe('landing');
    const config = readFileSync(new URL('../wrangler.kopees.toml', import.meta.url), 'utf8');
    const listed = /run_worker_first = (\[.*\])/.exec(config)![1]!;
    // Studio has the same icons.
    const shared = ['favicon.svg', 'apple-touch-icon.png'];
    for (const entry of readdirSync(new URL('../../site/public', import.meta.url), { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === '_headers' || shared.includes(entry.name)) continue;
      expect(listed).toContain(`"/${entry.name}${entry.isDirectory() ? '/*' : ''}"`);
    }
  });
});
