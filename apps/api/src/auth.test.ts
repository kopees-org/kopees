import type { Region } from './regions.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_FLOW } from '@kopees/core';
import { createApiApp } from './app.js';
import { InMemoryAuthStore, OWNED_WORKSPACES_LIMIT, type AuthStore } from './auth.js';
import { ACCOUNT_ERASE_DELAY_MS, RESTORE_WINDOW_MS, eraseDueWorkspaces } from './erase.js';
import { INVITE_DAILY_LIMIT, inviteEmail } from './invites.js';
import { CODES_PER_DAY, CODES_PER_DAY_TOTAL, CODES_PER_HOUR, codeEmail, inboxOf, parseCode, randomCode } from './emailSignIn.js';
import { mailerFromEnv, type Mailer, type MailMessage } from './mailer.js';
import { InMemoryKeyStore, type KeyStore } from './keys.js';
import { InMemoryFlowRepository } from './store.js';
import { inMemoryWorkspaceRepo } from './tenancy.js';
import { openMigratedNodeSqlite } from './db/nodeSqlite.js';
import { SqlAuthStore } from './db/sqlAuthStore.js';
import { SqlKeyStore } from './db/sqlKeyStore.js';
import { SqlFlowRepository } from './db/sqlRepository.js';
import type { SqlDatabase } from './db/sql.js';

const STUDIO = 'http://studio.test';
const API = 'http://api.test';

interface FakeAccount {
  id: string;
  email: string;
  verified?: boolean;
  name?: string;
}

/** Stands in for GitHub's and Google's OAuth endpoints. */
function fakeProviders(accounts: { github?: FakeAccount; google?: FakeAccount }) {
  const calls: Array<{ url: string; body: string }> = [];
  const fetchFn = async (url: string, init: RequestInit = {}) => {
    calls.push({ url, body: String(init.body ?? '') });
    const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });
    const gh = accounts.github;
    const go = accounts.google;
    if (url === 'https://github.com/login/oauth/access_token') return json({ access_token: 'gh_token' });
    if (url === 'https://api.github.com/user') return json({ id: Number(gh!.id), login: 'octo', name: gh!.name ?? null, avatar_url: null });
    if (url === 'https://api.github.com/user/emails') return json([{ email: gh!.email, primary: true, verified: gh!.verified ?? true }]);
    if (url === 'https://oauth2.googleapis.com/token') return json({ access_token: 'go_token' });
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
      return json({ sub: go!.id, email: go!.email, email_verified: go!.verified ?? true, name: go!.name });
    }
    return new Response('unexpected', { status: 500 });
  };
  return { fetchFn, calls };
}

const setups: Array<[string, () => Promise<{ keys: KeyStore; auth: AuthStore; repoFor: (id: string) => Promise<any>; defaultRepo: any }>]> = [
  [
    'SQL',
    async () => {
      const db = await openMigratedNodeSqlite(':memory:');
      return {
        keys: new SqlKeyStore(db),
        auth: new SqlAuthStore(db),
        repoFor: (id) => SqlFlowRepository.open(db, id),
        defaultRepo: await SqlFlowRepository.open(db, 'default', { seedDemo: true }),
      };
    },
  ],
  [
    'in memory',
    async () => {
      const keys = new InMemoryKeyStore();
      return {
        keys,
        auth: new InMemoryAuthStore((name, region) => keys.createWorkspace(name, 'test', region), (id, open) => keys.setOpen(id, open)),
        repoFor: inMemoryWorkspaceRepo,
        defaultRepo: new InMemoryFlowRepository(),
      };
    },
  ],
];

/** Minimal cookie jar: keeps name=value pairs from Set-Cookie. */
class Jar {
  private cookies = new Map<string, string>();
  take(res: Response) {
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const [name, ...rest] = pair!.split('=');
      const value = rest.join('=');
      if (/Max-Age=0/i.test(line) || value === '') this.cookies.delete(name!.trim());
      else this.cookies.set(name!.trim(), value);
    }
  }
  header(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  has(name: string) {
    return this.cookies.has(name);
  }
}

describe.each(setups)('Sign-in and sessions: %s', (_name, create) => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function makeApp(accounts: Parameters<typeof fakeProviders>[0], mailer?: Mailer, regions?: Region[]) {
    const s = await create();
    const providers = fakeProviders(accounts);
    const app = createApiApp({
      repo: s.defaultRepo,
      openWorkspaceRepo: s.repoFor,
      keys: s.keys,
      studioApiKey: 'legacy',
      requireAuth: true,
      auth: {
        store: s.auth,
        providers: { github: { clientId: 'gh_id', clientSecret: 'gh_secret' }, google: { clientId: 'go_id', clientSecret: 'go_secret' } },
        baseUrl: API,
        studioUrl: STUDIO,
        fetch: providers.fetchFn,
        mailer,
        regions,
      },
    });
    return { app, calls: providers.calls, ...s };
  }

  /** Runs start → provider → callback like a browser would. */
  async function signIn(app: ReturnType<typeof createApiApp>, provider: 'github' | 'google', jar = new Jar(), ret = '/?page=connect') {
    const start = await app.request(`${API}/v1/auth/${provider}/start?return=${encodeURIComponent(ret)}`);
    expect(start.status).toBe(302);
    jar.take(start);
    const state = new URL(start.headers.get('Location')!).searchParams.get('state')!;
    const callback = await app.request(`${API}/v1/auth/${provider}/callback?code=abc&state=${state}`, {
      headers: { Cookie: jar.header() },
    });
    jar.take(callback);
    return { start, callback, jar };
  }

  it('lists configured providers', async () => {
    const { app } = await makeApp({});
    expect(await (await app.request(`${API}/v1/auth/providers`)).json()).toEqual({ providers: ['github', 'google'], email: false, regions: [] });
  });

  it('signs in with GitHub, creates a personal workspace and returns to Studio', async () => {
    const { app } = await makeApp({ github: { id: '42', email: 'Ada@Example.com', name: 'Ada' } });
    const { start, callback, jar } = await signIn(app, 'github');

    const authorize = new URL(start.headers.get('Location')!);
    expect(authorize.origin + authorize.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(authorize.searchParams.get('redirect_uri')).toBe(`${API}/v1/auth/github/callback`);

    expect(callback.status).toBe(302);
    expect(callback.headers.get('Location')).toBe(`${STUDIO}/?page=connect`);
    const cookie = callback.headers.getSetCookie().find((c) => c.startsWith('kopees_session='))!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);

    const me = (await (await app.request(`${API}/v1/auth/me`, { headers: { Cookie: jar.header() } })).json()) as {
      user: { email: string; name: string };
      workspaces: Array<{ id: string; name: string; role: string }>;
    };
    expect(me.user).toMatchObject({ email: 'ada@example.com', name: 'Ada' });
    expect(me.workspaces).toHaveLength(1);
    expect(me.workspaces[0]).toMatchObject({ name: "Ada's workspace", role: 'owner' });
  });

  it('sends people back when GitHub doesn’t answer in time, or its answer is cut off', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { auth } = await create();
    const hangs = (_url: string, init: RequestInit = {}) => new Promise<Response>((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)));
    const cutOff = async () => new Response('{"access_to');
    for (const answer of [hangs, cutOff]) {
      const app = createApiApp({
        requireAuth: true,
        auth: { store: auth, providers: { github: { clientId: 'gh_id', clientSecret: 'gh_secret' } }, baseUrl: API, studioUrl: STUDIO, fetch: answer, providerTimeoutMs: 5 },
      });
      const jar = new Jar();
      const start = await app.request(`${API}/v1/auth/github/start`);
      jar.take(start);
      const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
      const back = await app.request(`${API}/v1/auth/github/callback?code=c&state=${state}`, { headers: { Cookie: jar.header() } });
      expect([back.status, back.headers.get('location')]).toEqual([302, `${STUDIO}/?auth_error=provider_error`]);
    }
  });

  it('lets a session act on its own workspace, with a cross-site write guard', async () => {
    const { app } = await makeApp({ github: { id: '7', email: 'ben@example.com', name: 'Ben' } });
    const { jar } = await signIn(app, 'github');
    const cookie = jar.header();

    // Reads work; the new workspace starts empty.
    const list = await app.request(`${API}/v1/studio/placements`, { headers: { Cookie: cookie } });
    expect(list.status).toBe(200);
    expect(((await list.json()) as { placements: unknown[] }).placements).toEqual([]);

    const publish = (headers: Record<string, string>) =>
      app.request(`${API}/v1/studio/placements/welcome/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie, ...headers },
        body: JSON.stringify({ ...DEMO_FLOW, placement: 'welcome' }),
      });
    expect((await publish({})).status).toBe(403); // no Origin
    expect((await publish({ Origin: 'https://evil.test' })).status).toBe(403);
    expect((await publish({ Origin: STUDIO })).status).toBe(200);
    // Studio learns who published it. Apps don't.
    const placements = () => app.request(`${API}/v1/studio/placements`, { headers: { Cookie: cookie } });
    const { user } = (await (await app.request(`${API}/v1/auth/me`, { headers: { Cookie: cookie } })).json()) as { user: { id: string } };
    expect(((await (await placements()).json()) as { publishers: unknown }).publishers).toEqual([
      { placement: 'welcome', variantId: 'control', type: 'person', userId: user.id },
    ]);
    // An MCP client picks its own name, so it can't pass for a person.
    const viaMcp = await app.request(`${API}/v1/mcp/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: STUDIO },
      body: JSON.stringify({ tool: 'publish_flow_ota', args: { confirm: true, placement: 'welcome' }, actor: `user:${user.id}` }),
    });
    expect(viaMcp.status).toBe(200);
    const { publishers } = (await (await placements()).json()) as { publishers: Array<{ type: string }> };
    expect(publishers.map((p) => p.type)).toEqual(['person', 'mcp']);

    // Only this user's workspace: the default workspace's demo flow isn't visible.
    expect((await app.request(`${API}/v1/studio/placements`, { headers: { Cookie: cookie } })).status).toBe(200);
    expect((await app.request(`${API}/v1/workspace`, { headers: { Cookie: cookie, 'X-Kopees-Workspace': 'default' } })).status).toBe(403);

    // CORS lets Studio send the cookie.
    const preflight = await app.request(`${API}/v1/studio/placements`, {
      method: 'OPTIONS',
      headers: { Origin: STUDIO, 'Access-Control-Request-Method': 'GET' },
    });
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe(STUDIO);
    expect(preflight.headers.get('Access-Control-Allow-Credentials')).toBe('true');
  });

  it('runs first-run setup: rename the workspace, save the app details, mark it done', async () => {
    const { app } = await makeApp({
      github: { id: '9', email: 'cy@example.com', name: 'Cy' },
      google: { id: 'g-10', email: 'dee@example.com', name: 'Dee' },
    });
    const { jar } = await signIn(app, 'github');
    const cookie = jar.header();
    const me = async (c = cookie) =>
      (await (await app.request(`${API}/v1/auth/me`, { headers: { Cookie: c } })).json()) as {
        workspaces: Array<{ id: string; name: string; onboarded: boolean }>;
      };
    const ws = (await me()).workspaces[0]!;
    expect(ws.onboarded).toBe(false);

    const patch = (body: unknown, headers: Record<string, string> = { Origin: STUDIO }, id = ws.id) =>
      app.request(`${API}/v1/auth/workspaces/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie, ...headers },
        body: JSON.stringify(body),
      });

    // Guards: no session, cross-site, bad input, someone else's workspace.
    expect((await app.request(`${API}/v1/auth/workspaces/${ws.id}`, { method: 'PATCH', headers: { Origin: STUDIO } })).status).toBe(401);
    expect((await patch({ name: 'X' }, { Origin: 'https://evil.test' })).status).toBe(403);
    expect((await patch({ name: '' })).status).toBe(400);
    expect((await patch({ setup: { appName: 'Focus', platforms: ['symbian'] } })).status).toBe(400);
    expect((await patch({ onboarded: false })).status).toBe(400);
    const other = await signIn(app, 'google');
    const otherWs = (await me(other.jar.header())).workspaces[0]!;
    expect((await patch({ name: 'Mine now' }, { Origin: STUDIO }, otherWs.id)).status).toBe(404);

    const res = await patch({
      name: '  Focus Labs  ',
      setup: { appName: 'Focus', platforms: ['expo', 'ios', 'expo'], useCase: 'onboarding' },
      onboarded: true,
    });
    expect(res.status).toBe(200);
    const after = (await me()).workspaces[0]!;
    expect(after).toMatchObject({ id: ws.id, name: 'Focus Labs', onboarded: true });
    expect((await me(other.jar.header())).workspaces[0]).toMatchObject({ name: "Dee's workspace", onboarded: false });

    // CORS allows PATCH from Studio.
    const preflight = await app.request(`${API}/v1/auth/workspaces/${ws.id}`, {
      method: 'OPTIONS',
      headers: { Origin: STUDIO, 'Access-Control-Request-Method': 'PATCH' },
    });
    expect(preflight.headers.get('Access-Control-Allow-Methods')).toContain('PATCH');
  });

  it('creates more workspaces: nothing live, owned by their creator, up to a limit', async () => {
    const accounts = { github: { id: '1', email: 'ada@example.com', name: 'Ada' } };
    const { app } = await makeApp(accounts);
    const ada = (await signIn(app, 'github')).jar;
    accounts.github = { id: '2', email: 'bob@example.com', name: 'Bob' };
    const bob = (await signIn(app, 'github')).jar;
    const add = (body: unknown, headers: Record<string, string> = { Cookie: ada.header(), Origin: STUDIO }) =>
      app.request(`${API}/v1/auth/workspaces`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const mine = async (jar: Jar) =>
      ((await (await app.request(`${API}/v1/auth/me`, { headers: { Cookie: jar.header() } })).json()) as { workspaces: Array<{ id: string; name: string }> }).workspaces;

    await mine(ada); // Cached before the new workspace exists.
    const res = await add({ name: '  Focus  ' });
    expect(res.status).toBe(201);
    const { workspace } = (await res.json()) as { workspace: { id: string } };
    expect(workspace).toMatchObject({ name: 'Focus', role: 'owner', onboarded: false });
    expect((await mine(ada)).map((w) => w.name)).toEqual(["Ada's workspace", 'Focus']);
    expect((await mine(bob)).map((w) => w.name)).toEqual(["Bob's workspace"]);

    const flows = (jar: Jar) =>
      app.request(`${API}/v1/studio/placements`, { headers: { Cookie: jar.header(), 'X-Kopees-Workspace': workspace.id } });
    expect(((await (await flows(ada)).json()) as { placements: unknown[] }).placements).toEqual([]);
    expect((await flows(bob)).status).toBeGreaterThanOrEqual(400);

    expect((await add({ name: ' ' })).status).toBe(400);
    expect((await add({ name: 'x' }, {})).status).toBe(401);
    expect((await add({ name: 'x' }, { Cookie: ada.header() })).status).toBe(403);
    expect((await add({ name: 'x' }, { Cookie: ada.header(), Origin: 'https://evil.test' })).status).toBe(403);

    const more = await Promise.all(Array.from({ length: OWNED_WORKSPACES_LIMIT }, (_, n) => add({ name: `Brand ${n}` })));
    expect(more.filter((r) => r.status === 201)).toHaveLength(OWNED_WORKSPACES_LIMIT - 2);
    expect(await mine(ada)).toHaveLength(OWNED_WORKSPACES_LIMIT);
  });

  it('keeps two users apart', async () => {
    const { app } = await makeApp({ github: { id: '1', email: 'a@example.com' }, google: { id: 'g2', email: 'b@example.com' } });
    const a = (await signIn(app, 'github')).jar.header();
    const b = (await signIn(app, 'google')).jar.header();
    const publish = await app.request(`${API}/v1/studio/placements/secret_flow/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: a, Origin: STUDIO },
      body: JSON.stringify({ ...DEMO_FLOW, placement: 'secret_flow' }),
    });
    expect(publish.status).toBe(200);
    const listB = (await (await app.request(`${API}/v1/studio/placements`, { headers: { Cookie: b } })).json()) as { placements: unknown[] };
    expect(listB.placements).toEqual([]);
    const meA = (await (await app.request(`${API}/v1/auth/me`, { headers: { Cookie: a } })).json()) as { workspaces: Array<{ id: string }> };
    const asB = await app.request(`${API}/v1/workspace`, { headers: { Cookie: b, 'X-Kopees-Workspace': meA.workspaces[0]!.id } });
    expect(asB.status).toBe(403);
  });

  it('lets an owner choose where data is stored, once', async () => {
    const { app, keys } = await makeApp({ github: { id: '71', email: 'eu@example.com', name: 'Olu' } }, undefined, ['eu', 'apac']);
    const Cookie = (await signIn(app, 'github')).jar.header();
    const send = async (method: string, path: string, body?: unknown) => {
      const res = await app.request(`${API}/v1/auth/${path}`, {
        method,
        headers: { Cookie, Origin: STUDIO, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, body: (await res.json()) as Record<string, any> };
    };
    const mine = async () => (await send('GET', 'me')).body.workspaces as Array<Record<string, unknown>>;

    expect((await send('GET', 'providers')).body.regions).toEqual(['eu', 'apac']);
    const first = (await mine())[0]!;
    expect(first.region).toBeNull();

    // First-run setup: the empty workspace is replaced by one in the region.
    expect((await send('PATCH', `workspaces/${first.id}`, { region: 'mars' })).status).toBe(400);
    expect((await send('PATCH', `workspaces/${first.id}`, { region: 'us' })).status).toBe(400); // not offered here
    const setup = await send('PATCH', `workspaces/${first.id}`, { region: 'eu', name: 'Focus', onboarded: true });
    expect(setup.body.workspaceId).toMatch(/^ws_eu_/);
    expect(await mine()).toEqual([{ id: setup.body.workspaceId, name: 'Focus', role: 'owner', onboarded: true, region: 'eu' }]);

    const again = await send('PATCH', `workspaces/${setup.body.workspaceId}`, { region: 'apac' });
    expect([again.status, again.body.code]).toEqual([409, 'region_fixed']);
    expect((await send('PATCH', `workspaces/${first.id}`, { name: 'Old' })).status).toBe(404);

    // A new workspace gets it right away, and its keys work.
    const made = await send('POST', 'workspaces', { name: 'Asia', region: 'apac' });
    expect(made.body.workspace).toMatchObject({ region: 'apac', id: expect.stringMatching(/^ws_apac_/) });
    expect((await keys.verify((await keys.createKey(made.body.workspace.id, 'secret', null, 'test')).key))?.workspaceId).toBe(made.body.workspace.id);
    expect((await send('POST', 'workspaces', { name: 'No', region: 'us' })).status).toBe(400);
    expect((await send('POST', 'workspaces', { name: 'Plain' })).body.workspace.region).toBeNull();
  });

  it('lists a workspace\'s members to its members only (Share popover)', async () => {
    const { app, auth, keys } = await makeApp({
      github: { id: '11', email: 'owner@example.com', name: 'Olu' },
      google: { id: 'g-12', email: 'mate@example.com', name: 'Mia' },
    });
    const owner = (await signIn(app, 'github')).jar.header();
    const mate = (await signIn(app, 'google')).jar.header();
    const me = async (cookie: string) =>
      (await (await app.request(`${API}/v1/auth/me`, { headers: { Cookie: cookie } })).json()) as {
        user: { id: string };
        workspaces: Array<{ id: string }>;
      };
    const [o, m] = [await me(owner), await me(mate)];
    const wsId = o.workspaces[0]!.id;
    const members = (cookie: string, id = wsId) => app.request(`${API}/v1/auth/workspaces/${id}/members`, { headers: { Cookie: cookie } });

    expect((await app.request(`${API}/v1/auth/workspaces/${wsId}/members`)).status).toBe(401);
    // Not a member yet: the workspace is invisible.
    expect((await members(mate)).status).toBe(404);

    // Add the second person as a member (directly: invites have their own tests below).
    if (auth instanceof InMemoryAuthStore) auth.addMember(m.user.id, wsId, 'member');
    else await (auth as unknown as { db: SqlDatabase }).db
      .prepare("INSERT INTO memberships (workspace_id, user_id, role, created_at) VALUES (?, ?, 'member', '2999-01-01T00:00:00.000Z')")
      .bind(wsId, m.user.id)
      .run();

    for (const cookie of [owner, mate]) {
      const res = await members(cookie);
      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      const body = (await res.json()) as { members: Array<Record<string, unknown>> };
      expect(body.members.map((x) => [x.email, x.role])).toEqual([
        ['owner@example.com', 'owner'],
        ['mate@example.com', 'member'],
      ]);
      expect(Object.keys(body.members[0]!).sort()).toEqual(['avatarUrl', 'email', 'joinedAt', 'name', 'role', 'userId']);
    }

    // Only the owner can delete raw events. A key made in Studio can't; the server's own key can.
    const wipe = async (headers: Record<string, string>) => {
      const res = await app.request(`${API}/v1/studio/raw-events`, { method: 'DELETE', headers: { Origin: STUDIO, ...headers } });
      return [res.status, res.status === 204 ? null : ((await res.json()) as { error: string }).error];
    };
    const onlyOwner = [403, 'Only an owner signed in to Studio can delete raw events'];
    const { key } = await keys.createKey(wsId, 'secret', null, 'test');
    expect(await wipe({ Cookie: owner, 'X-Kopees-Workspace': wsId })).toEqual([204, null]);
    // Signed in again: sessions are cached for a moment, from before they joined.
    const joined = (await signIn(app, 'google')).jar.header();
    expect(await wipe({ Cookie: joined, 'X-Kopees-Workspace': wsId })).toEqual(onlyOwner);
    expect(await wipe({ 'X-API-Key': key })).toEqual(onlyOwner);
    expect(await wipe({ 'X-API-Key': 'legacy' })).toEqual([204, null]);
    expect((await wipe({}))[0]).toBe(401);

    // The same goes for deleting one person's data.
    const forget = async (headers: Record<string, string>, body: unknown = { userId: 'someone' }) =>
      (await app.request(`${API}/v1/studio/people`, { method: 'DELETE', headers: { Origin: STUDIO, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })).status;
    expect(await forget({ Cookie: owner, 'X-Kopees-Workspace': wsId })).toBe(200);
    expect(await forget({ Cookie: joined, 'X-Kopees-Workspace': wsId })).toBe(403);
    expect(await forget({ 'X-API-Key': key })).toBe(403);
    expect(await forget({ 'X-API-Key': 'legacy' })).toBe(200);
    expect(await forget({})).toBe(401);
    for (const body of [{}, { userId: '' }, { userId: 'a'.repeat(129) }, { userId: 'a', all: true }]) expect(await forget({ 'X-API-Key': 'legacy' }, body)).toBe(400);

    // The owner still can't read the second person's own workspace.
    expect((await members(owner, m.workspaces[0]!.id)).status).toBe(404);
  });

  /** An owner (Olu) and a second person (Mia) signed in, plus helpers for the invite routes. */
  async function inviteSetup(mailer?: Mailer) {
    // No Origin or IP in tests, so every request shares one rate-limit bucket: keep calls modest.
    const made = await makeApp(
      { github: { id: '21', email: 'owner@example.com', name: 'Olu' }, google: { id: 'g-22', email: 'mate@example.com', name: 'Mia' } },
      mailer,
    );
    const { app } = made;
    const owner = (await signIn(app, 'github')).jar.header();
    const mate = (await signIn(app, 'google')).jar.header();
    const send = (method: string, path: string, cookie: string, body?: unknown, origin: string | null = STUDIO) =>
      app.request(`${API}/v1/auth${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', Cookie: cookie, ...(origin ? { Origin: origin } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    const workspacesOf = async (cookie: string) =>
      ((await (await send('GET', '/me', cookie)).json()) as { workspaces: Array<{ id: string; name: string; role: string }> }).workspaces;
    const wsId = (await workspacesOf(owner))[0]!.id;
    const invites = `/workspaces/${wsId}/invites`;
    const invite = async (body: unknown = { email: 'mate@example.com', role: 'member' }, cookie = owner) => {
      const res = await send('POST', invites, cookie, body);
      expect(res.status).toBe(201);
      const json = (await res.json()) as { invite: { id: string; email: string; role: string }; sent: boolean; link?: string };
      return { ...json, token: json.link ? new URL(json.link).searchParams.get('invite')! : '' };
    };
    const accept = (token: unknown, cookie = mate) => send('POST', '/invites/accept', cookie, { token });
    const pending = async (cookie = owner) =>
      ((await (await send('GET', invites, cookie)).json()) as { invites: Array<Record<string, unknown>> }).invites;
    return { ...made, owner, mate, wsId, invites, send, invite, accept, pending, workspacesOf };
  }

  it('changes roles and removes people, and always keeps an owner', async () => {
    const t = await inviteSetup();
    await t.accept((await t.invite()).token);
    const list = async (cookie = t.owner) =>
      ((await (await t.send('GET', `/workspaces/${t.wsId}/members`, cookie)).json()) as { members: Array<{ userId: string; role: string }> }).members;
    const [olu, mia] = (await list()).map((m) => m.userId) as [string, string];
    const role = async (id: string, next: string, cookie = t.owner) =>
      (await t.send('PATCH', `/workspaces/${t.wsId}/members/${id}`, cookie, { role: next })).status;
    const remove = async (id: string, cookie = t.owner, ws = t.wsId) => (await t.send('DELETE', `/workspaces/${ws}/members/${id}`, cookie)).status;

    // A member manages nobody; a member of nothing sees nothing; writes come from Studio only.
    expect([await role(mia, 'admin', t.mate), await remove(olu, t.mate)]).toEqual([403, 403]);
    expect(await role(mia, 'boss')).toBe(400);
    expect((await t.send('DELETE', `/workspaces/${t.wsId}/members/${mia}`, t.owner, undefined, 'https://evil.example')).status).toBe(403);
    // The last owner can't step down or leave.
    expect([await role(olu, 'member'), await remove(olu)]).toEqual([409, 409]);
    // Admins can't touch owners or make one.
    expect(await role(mia, 'admin')).toBe(200);
    expect([await role(mia, 'owner', t.mate), await remove(olu, t.mate)]).toEqual([403, 403]);
    // With a second owner, the first can hand over.
    expect([await role(mia, 'owner'), await role(olu, 'member')]).toEqual([200, 200]);
    expect((await list()).map((m) => [m.userId, m.role])).toEqual([[mia, 'owner'], [olu, 'member']]);
    // It's Olu's only workspace, so Olu can't leave it, but an owner can remove Olu.
    expect(await remove(olu, t.owner)).toBe(409);
    expect([await remove(olu, t.mate), await remove(olu, t.mate)]).toEqual([200, 404]);
    expect((await list(t.mate)).map((m) => m.userId)).toEqual([mia]);
  });

  /** Olu (owner) has a second workspace, `side`, with a key. Mia is a member of it. */
  async function deletionSetup() {
    const t = await inviteSetup();
    const created = (await (await t.send('POST', '/workspaces', t.owner, { name: 'Side' })).json()) as { workspace: { id: string } };
    const side = created.workspace.id;
    const { link } = (await (await t.send('POST', `/workspaces/${side}/invites`, t.owner, { email: 'mate@example.com', role: 'member' })).json()) as { link: string };
    const sideInvite = new URL(link).searchParams.get('invite')!;
    expect((await t.accept(sideInvite)).status).toBe(200);
    const { key } = await t.keys.createKey(side, 'secret', null, 'test');
    const withKey = async () => (await t.app.request(`${API}/v1/studio/placements`, { headers: { 'X-API-Key': key } })).status;
    const ids = async (cookie = t.owner) => (await t.workspacesOf(cookie)).map((w) => w.id);
    const remove = (confirm: unknown, cookie = t.owner, id = side, origin: string | null = STUDIO) =>
      t.send('DELETE', `/workspaces/${id}`, cookie, { confirm }, origin);
    const restore = (cookie = t.owner) => t.send('POST', `/workspaces/${side}/restore`, cookie, {});
    const account = async (cookie = t.owner) =>
      (await (await t.send('GET', '/account', cookie)).json()) as Record<'deletes' | 'needsOwner' | 'restorable', Array<{ id: string; name: string }>>;
    const eraseAt = (now: number, data: (id: string) => Promise<void> = async () => {}) => eraseDueWorkspaces(t.auth, data, now);
    return { ...t, side, sideInvite, key, withKey, ids, remove, restore, account, eraseAt };
  }

  it('deletes a workspace only for an owner who types its name, from Studio', async () => {
    const t = await deletionSetup();
    expect((await t.remove('Side', t.owner, t.side, null)).status).toBe(403);
    expect((await t.remove('Side', t.owner, t.side, 'https://evil.example')).status).toBe(403);
    expect((await t.remove('Side', t.mate)).status).toBe(403);
    expect((await t.remove('Side', '')).status).toBe(401);
    for (const wrong of ['side', '', undefined, 7]) expect((await t.remove(wrong)).status).toBe(400);
    expect((await t.remove('Side', t.owner, 'ws_missing')).status).toBe(404);
    // A key can't do it, not even a secret one.
    const byKey = await t.app.request(`${API}/v1/auth/workspaces/${t.side}`, {
      method: 'DELETE',
      headers: { 'X-API-Key': t.key, Origin: STUDIO, 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: 'Side' }),
    });
    expect(byKey.status).toBe(401);
    expect(new Set(await t.ids())).toEqual(new Set([t.wsId, t.side]));
    expect(await t.withKey()).toBe(200);
  });

  it('closes a deleted workspace for everyone at once, and restores all of it', async () => {
    const t = await deletionSetup();
    expect(await t.withKey()).toBe(200);
    expect((await t.remove(' Side ')).status).toBe(200);
    expect(await t.withKey()).toBe(401);
    expect(await t.ids()).toEqual([t.wsId]);
    expect(await t.ids(t.mate)).not.toContain(t.side);
    // Nothing of it can be read, changed or joined.
    const send = (method: string, path: string, body?: unknown) => t.send(method, `/workspaces/${t.side}${path}`, t.owner, body);
    expect((await send('GET', '/members')).status).toBe(404);
    expect((await send('GET', '/invites')).status).toBe(404);
    expect((await send('PATCH', '', { name: 'Mine' })).status).toBe(404);
    expect((await send('POST', '/invites', { email: 'x@example.com', role: 'member' })).status).toBe(404);
    expect((await t.accept(t.sideInvite)).status).toBe(404);
    expect((await t.remove('Side')).status).toBe(404);

    // Only someone who owned it sees it, and can bring it back.
    expect((await t.account()).restorable).toMatchObject([{ id: t.side, name: 'Side' }]);
    expect((await t.account(t.mate)).restorable).toEqual([]);
    expect((await t.restore(t.mate)).status).toBe(404);
    expect((await t.restore()).status).toBe(200);
    expect((await t.restore()).status).toBe(404);
    expect(await t.ids()).toEqual(expect.arrayContaining([t.wsId, t.side]));
    // Other people's sessions are cached for 30 seconds.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31_000 });
    expect((await t.workspacesOf(t.mate)).find((w) => w.id === t.side)).toMatchObject({ role: 'member' });
    expect(await t.auth.dueWorkspaces('9999', 10)).toEqual([]);
    expect(await t.keys.verify(t.key)).toMatchObject({ workspaceId: t.side });
  });

  it("doesn't accept an invite to a deleted workspace", async () => {
    const t = await deletionSetup();
    const { token } = await t.invite();
    expect((await t.remove("Olu's workspace", t.owner, t.wsId)).status).toBe(200);
    expect((await t.accept(token)).status).toBe(404);
    expect(await t.ids(t.mate)).not.toContain(t.wsId);
  });

  it('keeps your only workspace', async () => {
    const t = await deletionSetup();
    expect((await t.remove('Side')).status).toBe(200);
    const last = await t.remove("Olu's workspace", t.owner, t.wsId);
    expect([last.status, ((await last.json()) as { code: string }).code]).toEqual([409, 'only_workspace']);
  });

  it('erases a deleted workspace after a week, and tries again when that fails', async () => {
    const t = await deletionSetup();
    await t.remove('Side');
    const early = Date.now() + RESTORE_WINDOW_MS - 60_000;
    const late = Date.now() + RESTORE_WINDOW_MS + 60_000;
    expect(await t.eraseAt(early)).toEqual({ erased: 0, failed: 0 });

    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await t.eraseAt(late, async () => Promise.reject(new Error('storage is down')))).toEqual({ erased: 0, failed: 1 });
    const seen: string[] = [];
    expect(await t.eraseAt(late, async (id) => void seen.push(id))).toEqual({ erased: 1, failed: 0 });
    expect(seen).toEqual([t.side]);
    expect(await t.eraseAt(late)).toEqual({ erased: 0, failed: 0 });
    expect((await t.restore()).status).toBe(404);
    expect((await t.account()).restorable).toEqual([]);
    expect(await t.ids()).toEqual([t.wsId]);
  });

  it("can't restore a workspace once its time is up, even before it's erased", async () => {
    const t = await deletionSetup();
    await t.remove('Side');
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + RESTORE_WINDOW_MS + 1 });
    expect((await t.restore()).status).toBe(404);
  });

  it('never erases an open workspace', async () => {
    const t = await deletionSetup();
    await t.auth.eraseWorkspace(t.side);
    expect(await t.ids()).toContain(t.side);
  });

  it('deletes an account with the workspaces only that person is in', async () => {
    const t = await deletionSetup();
    // Both workspaces can be from the same millisecond, so their order says nothing.
    const own = (await t.ids(t.mate)).find((id) => id !== t.side)!;
    expect((await t.account(t.mate)).deletes.map((w) => w.id)).toEqual([own]);
    const remove = (confirm: string, origin: string | null = STUDIO) => t.send('DELETE', '/account', t.mate, { confirm }, origin);
    expect((await remove('mate@example.com', 'https://evil.example')).status).toBe(403);
    expect((await remove('olu@example.com')).status).toBe(400);

    const done = await remove('Mate@example.com');
    expect(done.status).toBe(200);
    expect(done.headers.get('Set-Cookie')).toMatch(/Max-Age=0/);
    expect((await t.send('GET', '/me', t.mate)).status).toBe(401);
    const members = (await (await t.send('GET', `/workspaces/${t.side}/members`, t.owner)).json()) as { members: Array<{ email: string }> };
    expect(members.members.map((m) => m.email)).not.toContain('mate@example.com');
    // Theirs is erased soon; the shared one stays.
    expect(await t.auth.dueWorkspaces(new Date().toISOString(), 10)).toEqual([]);
    expect(await t.auth.dueWorkspaces(new Date(Date.now() + ACCOUNT_ERASE_DELAY_MS + 1000).toISOString(), 10)).toEqual([own]);

    // Signing in again starts over with a new account.
    const again = (await signIn(t.app, 'google')).jar.header();
    expect(await t.ids(again)).toHaveLength(1);
    expect(await t.ids(again)).not.toContain(own);
  });

  it('asks for another owner before an account with a shared workspace goes', async () => {
    const t = await deletionSetup();
    const email = ((await (await t.send('GET', '/me', t.owner)).json()) as { user: { email: string } }).user.email;
    const remove = () => t.send('DELETE', '/account', t.owner, { confirm: email });
    const blocked = await remove();
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toMatchObject({ code: 'last_owner', workspaces: [{ id: t.side, name: 'Side' }] });
    // Nothing happened, not even to the workspace only they are in.
    expect(new Set(await t.ids())).toEqual(new Set([t.wsId, t.side]));
    expect(await t.auth.dueWorkspaces('9999', 10)).toEqual([]);

    // Deleting the shared one is the other way out. Then nobody can restore it.
    await t.remove('Side');
    expect((await remove()).status).toBe(200);
    expect(await t.auth.dueWorkspaces('9999', 10)).toHaveLength(2);
  });

  it('lets someone with another workspace leave', async () => {
    const t = await inviteSetup();
    const { token } = await t.invite();
    await t.accept(token);
    const me = (await (await t.send('GET', '/me', t.mate)).json()) as { user: { id: string } };
    expect((await t.send('DELETE', `/workspaces/${t.wsId}/members/${me.user.id}`, t.mate)).status).toBe(200);
    expect((await t.workspacesOf(t.mate)).map((w) => w.id)).not.toContain(t.wsId);
    // The old invite link doesn't let them back in.
    expect((await t.accept(token)).status).toBe(404);
  });

  it('invites by link without a mailer, and accepting adds the membership once', async () => {
    const t = await inviteSetup();
    const created = await t.invite({ email: ' Mate@Example.com ', role: 'admin' });
    expect(created.sent).toBe(false);
    expect(created.link!.startsWith(`${STUDIO}/?invite=`)).toBe(true);
    expect(created.invite).toMatchObject({ email: 'mate@example.com', role: 'admin' });

    const list = await t.pending();
    expect(list).toHaveLength(1);
    expect(Object.keys(list[0]!).sort()).toEqual(['createdAt', 'email', 'expiresAt', 'id', 'role']);

    const accepted = await t.accept(created.token);
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toEqual({ workspaceId: t.wsId, workspaceName: "Olu's workspace" });
    // Usable at once (the cached session is refreshed), with the invited role.
    expect((await t.workspacesOf(t.mate)).find((w) => w.id === t.wsId)?.role).toBe('admin');
    const asMate = await t.app.request(`${API}/v1/workspace`, { headers: { Cookie: t.mate, 'X-Kopees-Workspace': t.wsId } });
    expect(asMate.status).toBe(200);
    expect(await t.pending()).toEqual([]);

    // Repeating it is harmless for the same person; nobody else can use it.
    expect((await t.accept(created.token)).status).toBe(200);
    expect((await t.workspacesOf(t.mate)).filter((w) => w.id === t.wsId)).toHaveLength(1);
    expect((await t.accept(created.token, t.owner)).status).toBe(403);
    expect((await t.send('POST', t.invites, t.owner, { email: 'mate@example.com' })).status).toBe(409);
  });

  it('refuses invites for another address, revoked, replaced, expired or unknown ones', async () => {
    const t = await inviteSetup();
    const other = await t.invite({ email: 'someone@example.com' });
    const wrong = await t.accept(other.token);
    expect(wrong.status).toBe(403);
    const body = (await wrong.json()) as { code: string; error: string };
    expect(body.code).toBe('wrong_email');
    expect(body.error).not.toContain('someone@example.com');

    const first = await t.invite();
    const second = await t.invite(); // replaces the first
    expect((await t.pending()).map((i) => i.id)).toEqual([second.invite.id, other.invite.id]);
    expect((await t.accept(first.token)).status).toBe(404);
    expect((await t.send('DELETE', `${t.invites}/${second.invite.id}`, t.owner)).status).toBe(200);
    expect((await t.send('DELETE', `${t.invites}/${second.invite.id}`, t.owner)).status).toBe(404);
    expect((await t.accept(second.token)).status).toBe(404);
    expect((await t.accept('nope')).status).toBe(404);
    expect((await t.accept(undefined)).status).toBe(404);

    const late = await t.invite();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 7 * 24 * 60 * 60_000 + 1000 });
    expect((await t.accept(late.token)).status).toBe(410);
    expect(await t.pending()).toEqual([]);
    expect((await t.workspacesOf(t.mate)).some((w) => w.id === t.wsId)).toBe(false);
  });

  it('lets only owners and admins of that workspace manage invites', async () => {
    const t = await inviteSetup();
    const { invite, token } = await t.invite();
    const all = (cookie: string, origin?: string | null) => [
      t.send('POST', t.invites, cookie, { email: 'x@example.com' }, origin),
      t.send('DELETE', `${t.invites}/${invite.id}`, cookie, undefined, origin),
    ];
    const statuses = async (calls: Array<Response | Promise<Response>>) => (await Promise.all(calls)).map((r) => r.status);

    expect(await statuses([...all(''), t.send('GET', t.invites, ''), t.accept(token, '')])).toEqual([401, 401, 401, 401]);
    expect(await statuses([...all(t.owner, null), ...all(t.owner, 'https://evil.test')])).toEqual([403, 403, 403, 403]);
    expect((await t.send('POST', '/invites/accept', t.mate, { token }, 'https://evil.test')).status).toBe(403);
    // Outsiders can't tell the workspace exists; plain members are refused.
    expect(await statuses([...all(t.mate), t.send('GET', t.invites, t.mate)])).toEqual([404, 404, 404]);
    expect((await t.accept(token)).status).toBe(200);
    expect(await statuses([...all(t.mate), t.send('GET', t.invites, t.mate)])).toEqual([403, 403, 403]);

    // An invite of one workspace can't be revoked through another.
    const theirs = (await t.workspacesOf(t.mate)).find((w) => w.id !== t.wsId)!;
    const kept = await t.invite({ email: 'kept@example.com' });
    expect((await t.send('DELETE', `/workspaces/${theirs.id}/invites/${kept.invite.id}`, t.mate)).status).toBe(404);
    expect(await t.pending()).toHaveLength(1);
  });

  it('validates invites and never offers the owner role', async () => {
    const t = await inviteSetup();
    for (const bad of [null, [], {}, { email: 'nope' }, { email: 'a@b' }, { email: 'a@b.c, d@e.f' }, { email: 'x@example.com', role: 'owner' }]) {
      expect((await t.send('POST', t.invites, t.owner, bad)).status).toBe(400);
    }
  });

  it('emails the invite when a mailer is set, and falls back to the link when sending fails', async () => {
    const outbox: MailMessage[] = [];
    let failing = false;
    const t = await inviteSetup({
      send: async (message) => {
        if (failing) throw Object.assign(new Error('to mate@example.com refused'), { code: 'E_RECIPIENT_NOT_ALLOWED' });
        outbox.push(message);
      },
    });
    const sent = await t.invite();
    expect(sent.sent).toBe(true);
    expect(sent.link).toBeUndefined();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ to: 'mate@example.com', subject: "Olu invited you to Olu's workspace on Kopees" });
    const token = new URL(outbox[0]!.text.match(/https?:\/\/\S+/)![0]).searchParams.get('invite')!;

    failing = true;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fallback = await t.invite({ email: 'other@example.com' });
    expect(fallback.sent).toBe(false);
    expect(fallback.link).toContain('?invite=');
    expect(log.mock.calls.flat().join(' ')).toContain('E_RECIPIENT_NOT_ALLOWED');
    expect(log.mock.calls.flat().join(' ')).not.toContain('example.com');

    expect((await t.accept(token)).status).toBe(200);
  });

  it('caps the invites a workspace can create in a day', async () => {
    const s = await create();
    const { user } = await s.auth.signIn({ provider: 'github', providerUserId: '31', email: 'cap@example.com', name: 'Cap', avatarUrl: null });
    await s.auth.createSession(user.id, 'hash', new Date(Date.now() + 60_000).toISOString());
    const wsId = (await s.auth.getSession('hash'))!.memberships[0]!.workspaceId;
    const add = (n: number) => s.auth.createInvite(user.id, wsId, { email: `p${n}@example.com`, role: 'member', tokenHash: `t${n}` });
    for (let n = 0; n < INVITE_DAILY_LIMIT; n++) expect(typeof (await add(n))).toBe('object');
    expect(await add(999)).toBe('limit');
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 24 * 60 * 60_000 + 1000 });
    expect(typeof (await add(1000))).toBe('object');
  });

  it('signs the same verified email in to the same user from either provider', async () => {
    const { app } = await makeApp({ github: { id: '9', email: 'cy@example.com' }, google: { id: 'g9', email: 'cy@example.com' } });
    const viaGithub = (await signIn(app, 'github')).jar.header();
    const viaGoogle = (await signIn(app, 'google')).jar.header();
    const me = async (cookie: string) =>
      (await (await app.request(`${API}/v1/auth/me`, { headers: { Cookie: cookie } })).json()) as { user: { id: string }; workspaces: unknown[] };
    const [x, y] = [await me(viaGithub), await me(viaGoogle)];
    expect(x.user.id).toBe(y.user.id);
    expect(y.workspaces).toHaveLength(1);
  });

  it('uses PKCE with Google', async () => {
    const { app, calls } = await makeApp({ google: { id: 'g1', email: 'd@example.com' } });
    const { start } = await signIn(app, 'google');
    const challenge = new URL(start.headers.get('Location')!).searchParams.get('code_challenge')!;
    const verifier = new URLSearchParams(calls.find((c) => c.url.includes('oauth2.googleapis.com/token'))!.body).get('code_verifier')!;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const expected = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(challenge).toBe(expected);
  });

  it('rejects a forged state, unverified emails and open redirects', async () => {
    const { app } = await makeApp({ github: { id: '5', email: 'e@example.com', verified: false } });
    const jar = new Jar();
    const start = await app.request(`${API}/v1/auth/github/start?return=//evil.test/x`);
    jar.take(start);
    const forged = await app.request(`${API}/v1/auth/github/callback?code=abc&state=not-the-state`, { headers: { Cookie: jar.header() } });
    expect(forged.headers.get('Location')).toBe(`${STUDIO}/?auth_error=invalid_state`);
    expect(forged.headers.getSetCookie().some((c) => c.startsWith('kopees_session='))).toBe(false);

    const { callback } = await signIn(app, 'github', new Jar(), '//evil.test/x');
    expect(callback.headers.get('Location')).toBe(`${STUDIO}/?auth_error=email_unverified`);

    const { app: ok } = await makeApp({ github: { id: '6', email: 'f@example.com' } });
    const redirected = await signIn(ok, 'github', new Jar(), '//evil.test/x');
    expect(redirected.callback.headers.get('Location')).toBe(`${STUDIO}/`);
  });

  it('signs out', async () => {
    const { app } = await makeApp({ github: { id: '8', email: 'g@example.com' } });
    const { jar } = await signIn(app, 'github');
    const cookie = jar.header();
    expect((await app.request(`${API}/v1/auth/me`, { headers: { Cookie: cookie } })).status).toBe(200);
    const out = await app.request(`${API}/v1/auth/logout`, { method: 'POST', headers: { Cookie: cookie, Origin: STUDIO } });
    expect(out.status).toBe(200);
    expect((await app.request(`${API}/v1/auth/me`, { headers: { Cookie: cookie } })).status).toBe(401);
    expect((await app.request(`${API}/v1/workspace`, { headers: { Cookie: cookie } })).status).toBe(401);
  });

  it('answers 404 for a provider that is not configured', async () => {
    const s = await create();
    const app = createApiApp({
      repo: s.defaultRepo,
      keys: s.keys,
      auth: { store: s.auth, providers: { github: { clientId: 'x', clientSecret: 'y' } }, baseUrl: API, studioUrl: STUDIO },
    });
    expect((await app.request(`${API}/v1/auth/google/start`)).status).toBe(404);
  });

  /** Asks for codes and uses them, in one browser. */
  async function emailSetup(accounts: Parameters<typeof fakeProviders>[0] = {}) {
    const outbox: MailMessage[] = [];
    let failing = false;
    const t = await makeApp(accounts, {
      send: async (message) => {
        if (failing) throw Object.assign(new Error(`${message.to} refused`), { code: 'E_RECIPIENT_SUPPRESSED' });
        outbox.push(message);
      },
    });
    const post = async (path: string, body: unknown, jar: Jar, headers: Record<string, string> = {}) => {
      const res = await t.app.request(`${API}/v1/auth/email/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: STUDIO, Cookie: jar.header(), ...headers },
        body: JSON.stringify(body),
      });
      jar.take(res);
      return res;
    };
    let ip = 0;
    return {
      ...t,
      outbox,
      fail: () => (failing = true),
      // A new IP address each time, so only the limits per inbox count.
      ask: (email: string, jar = new Jar(), headers: Record<string, string> = {}) =>
        post('start', { email }, jar, { 'CF-Connecting-IP': `10.0.0.${++ip}`, ...headers }),
      verify: (code: string, jar: Jar, headers?: Record<string, string>) => post('verify', { code }, jar, headers),
      lastCode: () => outbox.at(-1)!.text.match(/\d{6}/)![0],
      me: async (jar: Jar) =>
        (await (await t.app.request(`${API}/v1/auth/me`, { headers: { Cookie: jar.header() } })).json()) as {
          user: { id: string; email: string };
          workspaces: Array<{ name: string; role: string }>;
        },
    };
  }
  const wrongFor = (code: string) => (code === '000000' ? '000001' : '000000');

  it('signs in with a code by email, once, and creates the account the first time', async () => {
    const t = await emailSetup();
    const jar = new Jar();
    const asked = await t.ask(' Ada@Example.com ', jar);
    expect(await asked.json()).toEqual({ sent: true });
    expect(asked.headers.getSetCookie()[0]).toMatch(/HttpOnly/);
    expect(t.outbox[0]!.to).toBe('ada@example.com');
    const copy = Object.assign(new Jar(), { header: ((h) => () => h)(jar.header()) });

    const code = t.lastCode();
    const res = await t.verify(`${code.slice(0, 3)} ${code.slice(3)}`, jar);
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie().find((c) => c.startsWith('kopees_session='))).toMatch(/HttpOnly.*SameSite=Lax/);
    expect(jar.has('kopees_code')).toBe(false);
    const me = await t.me(jar);
    expect(me.user.email).toBe('ada@example.com');
    expect(me.workspaces).toMatchObject([{ name: "ada's workspace", role: 'owner' }]);

    // The same code and cookie again.
    expect((await t.verify(code, copy)).status).toBe(410);
  });

  it('opens the same account with an email code, GitHub or Google, in any order', async () => {
    const t = await emailSetup({ github: { id: '7', email: 'ada@example.com' }, google: { id: '8', email: 'new@example.com' } });
    const github = await t.me((await signIn(t.app, 'github')).jar);
    const jar = new Jar();
    for (const _again of [1, 2]) {
      await t.ask('ada@example.com', jar);
      await t.verify(t.lastCode(), jar);
      expect((await t.me(jar)).user.id).toBe(github.user.id);
    }
    const first = new Jar();
    await t.ask('new@example.com', first);
    await t.verify(t.lastCode(), first);
    expect((await t.me((await signIn(t.app, 'google')).jar)).user.id).toBe((await t.me(first)).user.id);
  });

  it('answers the same whether or not the address has an account', async () => {
    const t = await emailSetup({ github: { id: '7', email: 'ada@example.com' } });
    await signIn(t.app, 'github');
    const [known, unknown] = [await t.ask('ada@example.com'), await t.ask('nobody@example.com')];
    expect(known.status).toBe(unknown.status);
    expect(await known.text()).toBe(await unknown.text());
    const [a, b] = t.outbox.map(({ subject, text, html }) => (subject + text + html).replaceAll(/\d{6}/g, 'CODE'));
    expect(a).toBe(b);
  });

  it('stops a code after 5 wrong tries, after 10 minutes and in another browser', async () => {
    const t = await emailSetup();
    const jar = new Jar();
    await t.ask('ada@example.com', jar);
    const code = t.lastCode();
    const kept = jar.header();
    const other = new Jar();
    await t.ask('eve@example.com', other);
    expect((await t.verify(code === t.lastCode() ? wrongFor(code) : code, other)).status).toBe(400);
    expect((await t.verify(code, new Jar())).status).toBe(410);

    const same = Object.assign(new Jar(), { header: () => kept });
    for (let n = 0; n < 4; n++) expect((await t.verify(wrongFor(code), same)).status).toBe(400);
    expect((await t.verify(wrongFor(code), same)).status).toBe(410);
    expect((await t.verify(code, same)).status).toBe(410);

    await t.ask('ada@example.com', jar);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 60_000 + 1 });
    expect((await t.verify(t.lastCode(), jar)).status).toBe(410);
  });

  it('counts tries made at the same moment', async () => {
    const t = await emailSetup();
    const jar = new Jar();
    await t.ask('ada@example.com', jar);
    const kept = Object.assign(new Jar(), { header: ((h) => () => h)(jar.header()) });
    const tries = await Promise.all(Array.from({ length: 12 }, () => t.verify(wrongFor(t.lastCode()), kept)));
    expect(tries.filter((r) => r.status === 400)).toHaveLength(4);
    expect((await t.verify(t.lastCode(), kept)).status).toBe(410);
  });

  it('limits the codes one inbox gets, also through +tags, and the requests from one address', async () => {
    const t = await emailSetup();
    for (let n = 0; n < CODES_PER_HOUR; n++) expect((await t.ask(`ada+${n}@example.com`)).status).toBe(200);
    expect((await t.ask('ada@example.com')).status).toBe(429);
    expect((await t.ask('ben@example.com')).status).toBe(200);
    const start = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now: start });
    for (let hour = 1; hour < CODES_PER_DAY / CODES_PER_HOUR; hour++) {
      vi.setSystemTime(start + hour * 61 * 60_000);
      for (let n = 0; n < CODES_PER_HOUR; n++) expect((await t.ask('ada@example.com')).status).toBe(200);
    }
    vi.setSystemTime(start + 10 * 60 * 60_000);
    expect((await t.ask('ada@example.com')).status).toBe(429);
    vi.setSystemTime(start + 25 * 60 * 60_000);
    expect((await t.ask('ada@example.com')).status).toBe(200);

    const oneIp = { 'CF-Connecting-IP': '10.9.9.9' };
    for (let n = 0; n < 5; n++) expect((await t.ask(`p${n}@example.com`, new Jar(), oneIp)).status).toBe(200);
    expect((await t.ask('p6@example.com', new Jar(), oneIp)).status).toBe(429);
  });

  it('stops sending when the whole server sent too many', async () => {
    const s = await create();
    const save = (n: number) => s.auth.createSignInCode({ email: `p${n}@example.com`, idHash: `i${n}`, codeHash: 'c' });
    for (let n = 0; n < CODES_PER_DAY_TOTAL; n++) await save(n);
    expect(await save(-1)).toBe('server_limit');
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 24 * 60 * 60_000 + 1000 });
    expect(await save(-2)).toBe('ok');
  });

  it('refuses codes from other sites, bad addresses and servers without a mailer', async () => {
    const t = await emailSetup();
    const jar = new Jar();
    expect((await t.ask('ada@example.com', jar, { Origin: 'https://evil.example' })).status).toBe(403);
    for (const bad of ['', 'ada', 'a@b', 'a@example.com\r\nBcc: b@example.com', 'a@example.com,b@example.com']) {
      expect((await t.ask(bad)).status).toBe(400);
    }
    expect(t.outbox).toHaveLength(0);
    await t.ask('ada@example.com', jar);
    expect((await t.verify(t.lastCode(), jar, { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await t.verify('12345', jar)).status).toBe(400);
    expect((await t.verify(t.lastCode(), jar)).status).toBe(200);

    const { app } = await makeApp({});
    const off = await app.request(`${API}/v1/auth/email/start`, { method: 'POST', headers: { Origin: STUDIO }, body: '{"email":"ada@example.com"}' });
    expect(off.status).toBe(404);
  });

  it('says so when the email could not be sent, without logging the address', async () => {
    const t = await emailSetup();
    t.fail();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const jar = new Jar();
    expect((await t.ask('ada@example.com', jar)).status).toBe(502);
    expect(jar.has('kopees_code')).toBe(false);
    expect(log.mock.calls.flat().join(' ')).toContain('E_RECIPIENT_SUPPRESSED');
    expect(log.mock.calls.flat().join(' ')).not.toContain('ada@');
  });
});

describe('Sign-in codes', () => {
  it('are six random digits, read however they are typed', () => {
    const codes = Array.from({ length: 200 }, randomCode);
    expect(codes.every((c) => /^\d{6}$/.test(c))).toBe(true);
    expect(new Set(codes).size).toBeGreaterThan(190);
    expect(parseCode({ code: ' 012-345 ' })).toBe('012345');
    for (const bad of ['01234', '0123456', 'abcdef', 12345, null]) expect(parseCode({ code: bad })).toBeNull();
  });

  it('count one inbox once', () => {
    expect(inboxOf('ada+x@example.com')).toBe('ada@example.com');
    expect(inboxOf('a.da@example.com')).toBe('a.da@example.com');
    expect(inboxOf('A.d.a+x@googlemail.com'.toLowerCase())).toBe('ada@gmail.com');
  });

  it('come in an email without links', () => {
    const mail = codeEmail('ada@example.com', '012345', 'https://studio.test/');
    expect(mail.subject).toBe('012345 is your Kopees code');
    expect(mail.text).toContain('012345');
    expect(mail.html).toContain('<img src="https://studio.test/email-logo.png"');
    expect(mail.html).toContain('alt="Kopees"');
    // The logo is the only address in it.
    expect((mail.text + mail.html).replace('https://studio.test/email-logo.png', '')).not.toMatch(/https?:|<a /);
  });
});

describe('Invite email', () => {
  const base = { to: 'a@example.com', role: 'member' as const, link: 'https://studio.test/?invite=abc', studioUrl: 'https://studio.test' };

  it('escapes names and drops ones that would read as links', () => {
    const mail = inviteEmail({ ...base, inviterName: 'Ada <b>', workspaceName: 'Focus & Co' });
    expect(mail.html).toContain('Ada &lt;b&gt; invited you to join Focus &amp; Co');
    expect(mail.html).not.toContain('<b>');
    const spam = inviteEmail({ ...base, inviterName: 'Win\r\nBcc: x', workspaceName: 'Claim at evil.example/win' });
    expect(spam.subject).toBe('Win Bcc: x invited you to their workspace on Kopees');
    expect(spam.text + spam.html).not.toContain('evil.example');
  });
});

describe('mailerFromEnv', () => {
  it('needs both the binding and a sender address', async () => {
    const send = vi.fn(async (_message: unknown) => ({ messageId: '1' }));
    expect(mailerFromEnv({})).toBeUndefined();
    expect(mailerFromEnv({ EMAIL: { send } })).toBeUndefined();
    await mailerFromEnv({ EMAIL: { send }, EMAIL_FROM: 'team@example.com' })!.send({ to: 'a@example.com', subject: 's', text: 't', html: 'h' });
    expect(send).toHaveBeenCalledWith({ to: 'a@example.com', subject: 's', text: 't', html: 'h', from: { email: 'team@example.com', name: 'Kopees' } });
  });
});

describe('What deleting leaves behind (SQL)', () => {
  it('nothing in any table, for a workspace or a person', async () => {
    const db = await openMigratedNodeSqlite(':memory:');
    const auth = new SqlAuthStore(db);
    const profile = (n: number, email: string) => ({ provider: 'github' as const, providerUserId: String(n), email, name: email, avatarUrl: null });
    const olu = (await auth.signIn(profile(1, 'olu@example.com'))).user;
    const mia = (await auth.signIn(profile(2, 'mia@example.com'))).user;
    const side = await auth.createWorkspace(olu.id, 'Side');
    if (side === 'limit') throw new Error('unexpected');
    const id = side.workspaceId;
    await new SqlKeyStore(db).createKey(id, 'secret', null, 'test');
    await auth.createInvite(olu.id, id, { email: 'mia@example.com', role: 'member', tokenHash: 'h' });
    await auth.acceptInvite(mia.id, 'h');
    await auth.createSignInCode({ email: 'mia@example.com', idHash: 'i', codeHash: 'c' });
    await auth.createSession(mia.id, 's', new Date(Date.now() + 60_000).toISOString());
    const repo = await SqlFlowRepository.open(db, id);
    await repo.saveFlow('welcome', { ...DEMO_FLOW, placement: 'welcome' });
    await repo.recordEvents([{ event: 'flow_started', userId: 'p', flowId: DEMO_FLOW.id, variantId: DEMO_FLOW.variantId, placement: 'welcome', timestamp: Date.now() }]);
    await db.prepare("INSERT INTO agent_memory (workspace_id, path, content, updated_at) VALUES (?, 'a', 'note', 'now')").bind(id).run();
    await db.prepare("INSERT INTO brand_assets (workspace_id, file, role, name, note, added_at) VALUES (?, 'a.png', 'logo', 'Logo', '', 'now')").bind(id).run();
    await db.prepare("INSERT INTO agent_chats (workspace_id, id, draft_id, title, turns_json, turn_count, created_at, updated_at) VALUES (?, 'c', 'd', 't', '[]', 0, 'now', 'now')").bind(id).run();
    await db.prepare("INSERT INTO agent_usage (workspace_id, day, turns) VALUES (?, '2026-12-23', 1)").bind(id).run();

    /** Every row in the database that mentions `text`, as `table`. */
    const mentions = async (text: string) => {
      const { results: tables } = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>();
      const found: string[] = [];
      for (const { name } of tables) {
        const { results } = await db.prepare(`SELECT * FROM "${name}"`).all<Record<string, unknown>>();
        if (results.some((row) => JSON.stringify(row).includes(text))) found.push(name);
      }
      return found;
    };
    expect((await mentions(id)).length).toBeGreaterThan(8);

    expect(await auth.closeWorkspace(olu.id, id, 'Side')).toHaveProperty('eraseAt');
    await auth.eraseWorkspace(id);
    expect(await mentions(id)).toEqual([]);

    expect(await auth.deleteAccount(mia.id, 'mia@example.com')).toHaveProperty('closed');
    for (const own of await auth.dueWorkspaces('9999', 10)) await auth.eraseWorkspace(own);
    expect(await mentions('mia@example.com')).toEqual([]);
    expect(await mentions(mia.id)).toEqual([]);
    expect(await mentions('olu@example.com')).toContain('users');
  });

  it("the server's own workspace can't be deleted, not even with the only account in it", async () => {
    const db = await openMigratedNodeSqlite(':memory:');
    const auth = new SqlAuthStore(db);
    const { user } = await auth.signIn({ provider: 'github', providerUserId: '1', email: 'olu@example.com', name: null, avatarUrl: null });
    await db.prepare("INSERT INTO memberships (workspace_id, user_id, role) VALUES ('default', ?, 'owner')").bind(user.id).run();
    expect(await auth.closeWorkspace(user.id, 'default', 'Default workspace')).toBe('protected');
    expect((await auth.accountDeletionPlan(user.id)).deletes.map((w) => w.id)).not.toContain('default');
    await auth.deleteAccount(user.id, 'olu@example.com');
    expect(await auth.dueWorkspaces('9999', 10)).not.toContain('default');
  });
});
