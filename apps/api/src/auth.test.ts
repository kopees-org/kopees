import { describe, expect, it } from 'vitest';
import { DEMO_FLOW } from '@kopees/core';
import { createApiApp } from './app.js';
import { InMemoryAuthStore, type AuthStore } from './auth.js';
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
        auth: new InMemoryAuthStore((name) => keys.createWorkspace(name)),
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
  async function makeApp(accounts: Parameters<typeof fakeProviders>[0]) {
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
    expect(await (await app.request(`${API}/v1/auth/providers`)).json()).toEqual({ providers: ['github', 'google'] });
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

  it('lists a workspace\'s members to its members only (Share popover)', async () => {
    const { app, auth } = await makeApp({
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

    // Add the second person as a member (invites land in U.7 follow-up; insert directly here).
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
    // The owner still can't read the second person's own workspace.
    expect((await members(owner, m.workspaces[0]!.id)).status).toBe(404);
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
