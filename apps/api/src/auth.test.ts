import type { Region } from './regions.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_FLOW } from '@kopees/core';
import { createApiApp } from './app.js';
import { InMemoryAuthStore, OWNED_WORKSPACES_LIMIT, type AuthStore } from './auth.js';
import { INVITE_DAILY_LIMIT, inviteEmail } from './invites.js';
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
        auth: new InMemoryAuthStore((name, region) => keys.createWorkspace(name, 'test', region)),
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
    expect(await (await app.request(`${API}/v1/auth/providers`)).json()).toEqual({ providers: ['github', 'google'], regions: [] });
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
});

describe('Invite email', () => {
  const base = { to: 'a@example.com', role: 'member' as const, link: 'https://studio.test/?invite=abc' };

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
