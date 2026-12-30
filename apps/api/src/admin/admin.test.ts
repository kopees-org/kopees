import { describe, expect, it, vi } from 'vitest';
import { InMemoryAgentUsageStore, SqlAgentUsageStore, utcDay, type AgentModel } from '../agent/index.js';
import { createApiApp } from '../app.js';
import { FakeStripe } from '../billing/fakeStripe.js';
import { SqlBillingStore, billingFromEnv } from '../billing/index.js';
import { openMigratedNodeSqlite } from '../db/nodeSqlite.js';
import { SqlAuthStore } from '../db/sqlAuthStore.js';
import { SqlKeyStore } from '../db/sqlKeyStore.js';
import { hashKey } from '../keys.js';
import { InMemoryFlowRepository } from '../store.js';
import { inMemoryWorkspaceRepo } from '../tenancy.js';
import { adminEmailFrom, createAdminApp, isAiPaused } from './index.js';

const STUDIO = 'http://studio.test';
const API = 'http://api.test';
const ADMIN = 'boss@example.com';

async function setup({ adminEmail = ADMIN, paidPlans = true }: { adminEmail?: string | null; paidPlans?: boolean } = {}) {
  const stripe = new FakeStripe();
  const db = await openMigratedNodeSqlite(':memory:');
  const auth = new SqlAuthStore(db);
  const keys = new SqlKeyStore(db);
  const store = new SqlBillingStore(db);
  const billing = paidPlans ? billingFromEnv({ STRIPE_SECRET_KEY: 'sk_test_1' }, store, stripe.fetch) : undefined;
  const people = vi.fn(async (_id: string, months: string[]) => months.map((_, i) => 40 - i * 10));
  const admin = adminEmail
    ? createAdminApp({ email: adminEmail, db, auth, keys, billing, studioUrl: STUDIO, people, setup: { signIn: ['github'], email: true, aiModel: 'none', regions: [] } })
    : undefined;
  const app = createApiApp({
    admin,
    agentPaused: () => isAiPaused(db),
    repo: new InMemoryFlowRepository(),
    openWorkspaceRepo: () => inMemoryWorkspaceRepo(),
    keys,
    studioApiKey: 'legacy',
    requireAuth: true,
    auth: { store: auth, providers: {}, baseUrl: API, studioUrl: STUDIO, adminEmail: adminEmailFrom(adminEmail ?? undefined) },
    agent: { model: { id: 'none' } as AgentModel, usage: new InMemoryAgentUsageStore(), dailyLimit: 5 },
    billing,
  });
  const person = async (email: string) => {
    const { user } = await auth.signIn({ provider: 'email', providerUserId: email, email, name: null, avatarUrl: null });
    await auth.createSession(user.id, await hashKey(email), new Date(Date.now() + 60_000).toISOString());
    const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const res = await app.request(`${API}${path}`, {
        method,
        headers: { Cookie: `kopees_session=${email}`, Origin: STUDIO, 'Content-Type': 'application/json', ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: res.status, body: (await res.json().catch(() => null)) as any, headers: res.headers };
    };
    const { workspaces } = (await call('GET', '/v1/auth/me')).body as { workspaces: Array<{ id: string; name: string }> };
    return { user, call, workspace: workspaces[0]! };
  };
  return { stripe, db, app, auth, keys, store, billing, people, person, boss: await person(ADMIN) };
}

const READS = ['overview', 'people', 'workspaces', 'users', 'revenue', 'payments', 'ai', 'health', 'log'];

describe('who gets into the admin', () => {
  it('answers the admin, and nobody else, on every address', async () => {
    const t = await setup();
    const ada = await t.person('ada@example.com');
    const id = ada.workspace.id;
    const { key, record } = await t.keys.createKey(t.boss.workspace.id, 'secret', null, 'test');
    const routes: Array<[string, string]> = [
      ...READS.map((r): [string, string] => ['GET', r]),
      ['GET', `workspaces/${id}`],
      ['PUT', `workspaces/${id}/grant`],
      ['DELETE', `workspaces/${id}/grant`],
      ['POST', `workspaces/${id}/sync-plan`],
      ['POST', `workspaces/${id}/restore`],
      ['POST', `workspaces/${t.boss.workspace.id}/keys/${record.id}/revoke`],
      ['POST', `users/${t.boss.user.id}/sign-out`],
      ['PUT', 'payments/in_1/refund'],
      ['DELETE', 'payments/in_1/refund'],
      ['PUT', 'ai'],
    ];
    const unknown = await ada.call('GET', '/v1/admin/nothing-here');
    for (const [method, path] of routes) {
      const url = `/v1/admin/${path}`;
      const body = method === 'GET' ? undefined : { paused: true, plan: 'team', until: '2099-01-01' };
      // The same answer as for an address that doesn't exist.
      const asAda = await ada.call(method, url, body);
      expect([path, asAda.status, asAda.body]).toEqual([path, 404, unknown.body]);
      const init = { method, headers: { Origin: STUDIO, 'Content-Type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) };
      expect((await t.app.request(API + url, init)).status).toBe(404);
      // Not even with a secret key of the admin's own workspace, or the server's key.
      for (const k of [key, 'legacy']) {
        expect((await t.app.request(API + url, { ...init, headers: { ...init.headers, 'X-API-Key': k } })).status).toBe(404);
      }
    }
    expect(await isAiPaused(t.db)).toBe(false);
    for (const path of READS) expect([path, (await t.boss.call('GET', `/v1/admin/${path}`)).status]).toEqual([path, 200]);
  });

  it('is not there without ADMIN_EMAIL', async () => {
    const t = await setup({ adminEmail: null });
    expect((await t.boss.call('GET', '/v1/admin/overview')).status).toBe(404);
    expect((await t.boss.call('GET', '/v1/auth/me')).body).not.toHaveProperty('admin');
    expect([adminEmailFrom(' '), adminEmailFrom(undefined), adminEmailFrom(' Boss@Example.com ')]).toEqual([null, null, ADMIN]);
  });

  it('tells only the admin that there is one', async () => {
    const t = await setup();
    expect((await t.boss.call('GET', '/v1/auth/me')).body.admin).toBe(true);
    expect((await (await t.person('ada@example.com')).call('GET', '/v1/auth/me')).body).not.toHaveProperty('admin');
  });

  it('stops at once when the session ends, and takes changes only from Studio', async () => {
    const t = await setup();
    for (const Origin of ['https://evil.test', '']) {
      expect((await t.boss.call('PUT', '/v1/admin/ai', { paused: true }, { Origin })).status).toBe(403);
    }
    expect((await t.boss.call('GET', '/v1/admin/overview', undefined, { Origin: 'https://evil.test' })).headers.get('Access-Control-Allow-Origin')).toBeNull();
    await t.boss.call('GET', '/v1/admin/overview');
    await t.auth.deleteSession(await hashKey(ADMIN));
    expect((await t.boss.call('GET', '/v1/admin/overview')).status).toBe(404);
  });
});

describe('what the admin shows', () => {
  it('counts people, workspaces, plans and AI use', async () => {
    const t = await setup();
    const ada = await t.person('ada@example.com');
    const bob = await t.person('bob@example.com');
    await t.store.addCustomer(ada.workspace.id, 'cus_a');
    await t.store.save('cus_a', { subscriptionId: 's', plan: 'pro', interval: 'month', status: 'active', periodEnd: null, endsAt: null }, 1);
    await t.store.addCustomer(bob.workspace.id, 'cus_b');
    await t.store.save('cus_b', { subscriptionId: 's', plan: 'team', interval: 'year', status: 'canceled', periodEnd: null, endsAt: null }, 1);
    const usage = new SqlAgentUsageStore(t.db);
    await usage.takeTurn(ada.workspace.id, utcDay(), 9);
    await usage.addTokens(ada.workspace.id, utcDay(), { inputTokens: 100, outputTokens: 7 });

    const { body } = await t.boss.call('GET', '/v1/admin/overview?days=7');
    expect(body).toMatchObject({ days: 7, totals: { users: 3, workspaces: 3, connected: 0 }, revenue: { monthly: 19, paying: 1 }, aiPaused: false });
    expect(body.signUps).toEqual([{ day: utcDay(), n: 3 }]);
    expect(body.ai).toEqual([{ day: utcDay(), replies: 1, inputTokens: 100, outputTokens: 7, workspaces: 1 }]);
    const ids = async (query: string) => (await t.boss.call('GET', `/v1/admin/workspaces?${query}`)).body.rows.map((w: { id: string }) => w.id);
    expect(await ids('q=ADA@')).toEqual([ada.workspace.id]);
    expect(await ids('filter=pro')).toEqual([ada.workspace.id]);
    expect(await ids('q=%25')).toEqual([]);
    expect((await ids('sort=ai'))[0]).toBe(ada.workspace.id);
    expect((await t.boss.call('GET', '/v1/admin/ai')).body.top).toMatchObject([{ id: ada.workspace.id, replies: 1 }]);
  });

  it('asks only connected workspaces for their number of people, and not again right away', async () => {
    const t = await setup();
    const ada = await t.person('ada@example.com');
    const { key } = await t.keys.createKey(ada.workspace.id, 'publishable', null, 'test');
    await t.keys.verify(key);
    const { body } = await t.boss.call('GET', '/v1/admin/people');
    expect(body).toMatchObject({ people: 40, before: 30, missing: 0, workspaces: [{ id: ada.workspace.id, people: 40, limit: 5000 }] });
    await t.boss.call('GET', '/v1/admin/people');
    expect(t.people).toHaveBeenCalledTimes(1);
  });

  it('never sends a hash, a chat or a flow', async () => {
    const t = await setup();
    const ada = await t.person('ada@example.com');
    const { key } = await t.keys.createKey(ada.workspace.id, 'secret', 'CI', 'test');
    const { body } = await t.boss.call('GET', `/v1/admin/workspaces/${ada.workspace.id}`);
    expect(Object.keys(body).sort()).toEqual(
      ['activeAt', 'ai', 'aiReplies', 'appSeenAt', 'createdAt', 'customerId', 'eraseAt', 'grant', 'id', 'keys', 'log', 'members', 'name', 'owner', 'paidPlans', 'plan', 'refunded', 'region', 'setup', 'stripeTest', 'subscription'].sort(),
    );
    expect(JSON.stringify(body)).not.toContain(await hashKey(key));
    expect(JSON.stringify(body)).not.toContain(key);
  });
});

describe('what the admin can change', () => {
  it('gives a plan until a date, never below what someone pays for', async () => {
    const t = await setup();
    const { workspace } = await t.person('ada@example.com');
    const grant = `/v1/admin/workspaces/${workspace.id}/grant`;
    const soon = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    for (const bad of [{ plan: 'free', until: soon }, { plan: 'pro', until: '2020-01-01' }, { plan: 'pro', until: '2099-01-01' }, { plan: 'pro' }]) {
      expect((await t.boss.call('PUT', grant, bad)).status).toBe(400);
    }
    expect((await t.boss.call('PUT', grant, { plan: 'pro', until: soon, note: 'Early tester' })).status).toBe(200);
    expect(await t.billing!.planOf(workspace.id)).toBe('pro');
    await t.store.addCustomer(workspace.id, 'cus_a');
    await t.store.save('cus_a', { subscriptionId: 's', plan: 'team', interval: 'month', status: 'active', periodEnd: null, endsAt: null }, 1);
    expect(await t.billing!.planOf(workspace.id)).toBe('team');
    expect((await t.boss.call('DELETE', grant)).status).toBe(200);
    expect((await t.boss.call('DELETE', grant)).status).toBe(404);
    // A grant that is over counts for nothing.
    await t.db.prepare("INSERT INTO plan_grants VALUES (?, 'team', '2020-01-01', '', '2020-01-01')").bind(t.boss.workspace.id).run();
    expect(await t.billing!.planOf(t.boss.workspace.id)).toBe('free');
  });

  it('marks a payment as refunded, with a note, and takes it out of the revenue until the next payment', async () => {
    const t = await setup();
    const { workspace } = await t.person('ada@example.com');
    await t.store.addCustomer(workspace.id, 'cus_a');
    t.stripe.subscribe('cus_a', 'pro');
    await t.billing!.sync('cus_a');
    const { id } = t.stripe.pay('cus_a');
    t.stripe.pay('cus_a', { id: 'in_free', amount_paid: 0 });
    t.stripe.pay('cus_of_something_else', { id: 'in_other' });
    const refund = `/v1/admin/payments/${id}/refund`;
    const payments = async () => (await t.boss.call('GET', '/v1/admin/payments')).body.payments;
    const revenue = async () => (await t.boss.call('GET', '/v1/admin/overview')).body.revenue;
    // Without tax, and only money that came from a workspace here.
    expect(await payments()).toMatchObject([{ id, amount: 1900, currency: 'usd', workspace: { id: workspace.id }, refund: null }]);
    expect(await revenue()).toEqual({ monthly: 19, paying: 1 });

    for (const bad of ['in_nope', 'in_free', 'in_other', 'cus_a']) {
      expect([bad, (await t.boss.call('PUT', `/v1/admin/payments/${bad}/refund`, {})).status]).toEqual([bad, 404]);
    }
    expect((await t.boss.call('PUT', refund, {})).status).toBe(200);
    expect((await t.boss.call('PUT', refund, { note: ' Test purchase ' })).status).toBe(200);
    expect((await payments())[0].refund).toMatchObject({ note: 'Test purchase' });
    expect(await revenue()).toEqual({ monthly: 0, paying: 0 });
    // Nothing was changed at Stripe, and the plan stays.
    expect(t.stripe.calls.filter((c) => c.method !== 'GET')).toEqual([]);
    expect(await t.billing!.planOf(workspace.id)).toBe('pro');

    // The next period is paid for again.
    const renewed = { subscriptionId: 'sub_1', plan: 'pro', interval: 'month', status: 'active', periodEnd: '2027-02-27T00:00:00.000Z', endsAt: null } as const;
    await t.store.save('cus_a', renewed, Date.now() + 1);
    expect(await revenue()).toEqual({ monthly: 19, paying: 1 });
    await t.store.save('cus_a', { ...renewed, periodEnd: '2027-01-27T00:00:00.000Z' }, Date.now() + 2);
    expect(await revenue()).toEqual({ monthly: 0, paying: 0 });

    expect((await t.boss.call('DELETE', refund)).status).toBe(200);
    expect((await t.boss.call('DELETE', refund)).status).toBe(404);
    expect(await revenue()).toEqual({ monthly: 19, paying: 1 });
    const { log } = (await t.boss.call('GET', '/v1/admin/log')).body as { log: Array<{ action: string }> };
    expect(log.map((l) => l.action)).toEqual(['payment.not_refunded', 'payment.refunded', 'payment.refunded']);
  });

  it('keeps an upgrade halfway a period from hiding the whole plan, reads long lists, and says when Stripe is down', async () => {
    const t = await setup();
    const { workspace } = await t.person('ada@example.com');
    await t.store.addCustomer(workspace.id, 'cus_a');
    t.stripe.subscribe('cus_a', 'team');
    await t.billing!.sync('cus_a');
    const upgrade = t.stripe.pay('cus_a', { billing_reason: 'subscription_update' });
    await t.boss.call('PUT', `/v1/admin/payments/${upgrade.id}/refund`, {});
    expect((await t.boss.call('GET', '/v1/admin/overview')).body.revenue).toEqual({ monthly: 49, paying: 1 });
    for (let i = 0; i < 120; i++) t.stripe.pay('cus_a');
    const long = (await t.boss.call('GET', '/v1/admin/payments')).body;
    expect([long.payments.length, long.more]).toEqual([121, false]);
    for (let i = 0; i < 400; i++) t.stripe.pay('cus_a');
    expect((await t.boss.call('GET', '/v1/admin/payments')).body.more).toBe(true);
    t.stripe.down = true;
    expect(await t.boss.call('GET', '/v1/admin/payments')).toMatchObject({ status: 502, body: { error: 'Stripe didn’t answer.' } });
    expect((await t.boss.call('GET', '/v1/admin/revenue')).status).toBe(200);
  });

  it('restores a deleted workspace, revokes keys and signs people out, and logs who did it', async () => {
    const t = await setup();
    const ada = await t.person('ada@example.com');
    const second = await t.auth.createWorkspace(ada.user.id, 'Second');
    if (second === 'limit') throw new Error('No room');
    const { key, record } = await t.keys.createKey(second.workspaceId, 'secret', null, 'test');
    await t.auth.closeWorkspace(ada.user.id, second.workspaceId, 'Second');
    const base = `/v1/admin/workspaces/${second.workspaceId}`;
    expect((await t.boss.call('GET', '/v1/admin/workspaces?filter=deleted&q=ada')).body.rows).toHaveLength(1);
    expect((await t.boss.call('POST', `${base}/restore`)).status).toBe(200);
    expect((await t.boss.call('POST', `${base}/restore`)).status).toBe(404);
    expect(await t.keys.verify(key)).not.toBeNull();
    expect((await t.boss.call('POST', `${base}/keys/${record.id}/revoke`)).status).toBe(200);
    expect(await t.keys.verify(key)).toBeNull();
    expect((await t.boss.call('POST', `/v1/admin/users/${ada.user.id}/sign-out`)).status).toBe(200);
    expect(await t.auth.getSession(await hashKey('ada@example.com'))).toBeNull();
    const { log } = (await t.boss.call('GET', '/v1/admin/log')).body as { log: Array<{ action: string; actor: string }> };
    expect(log.map((l) => l.action)).toEqual(['user.sign_out', 'key.revoke', 'workspace.restore']);
    expect(new Set(log.map((l) => l.actor))).toEqual(new Set([`admin:${t.boss.user.id}`]));
  });

  it('pauses the AI agent for everyone', async () => {
    const t = await setup();
    const ada = await t.person('ada@example.com');
    await t.boss.call('PUT', '/v1/admin/ai', { paused: true });
    expect(await ada.call('POST', '/v1/agent/chat', { message: 'Hi' })).toMatchObject({ status: 503, body: { code: 'agent_paused' } });
    await t.boss.call('PUT', '/v1/admin/ai', { paused: false });
    expect(await isAiPaused(t.db)).toBe(false);
  });

  it('gives no plans on a server without them', async () => {
    const t = await setup({ paidPlans: false });
    expect((await t.boss.call('PUT', `/v1/admin/workspaces/${t.boss.workspace.id}/grant`, { plan: 'pro', until: '2027-02-01' })).status).toBe(409);
    expect((await t.boss.call('GET', '/v1/admin/overview')).body.revenue).toBeNull();
  });
});
