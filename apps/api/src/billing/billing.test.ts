import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../app.js';
import { InMemoryAgentUsageStore, utcDay, type AgentModel } from '../agent/index.js';
import { OWNED_WORKSPACES_LIMIT } from '../auth.js';
import { hashKey } from '../keys.js';
import { DEMO_FLOW } from '@kopees/core';
import { InMemoryFlowRepository, type FlowRepository } from '../store.js';
import { inMemoryWorkspaceRepo } from '../tenancy.js';
import { openMigratedNodeSqlite } from '../db/nodeSqlite.js';
import { SqlAuthStore } from '../db/sqlAuthStore.js';
import { SqlKeyStore } from '../db/sqlKeyStore.js';
import { FakeStripe } from './fakeStripe.js';
import { InMemoryBillingStore, PLANS, PlanLimitError, SqlBillingStore, billingFromEnv, canUpgrade, planById, type PlanLimits, type BillingEnv, type BillingStore } from './index.js';
import { StripeClient, encodeForm, isSignedByStripe, signPayload } from './stripe.js';
import { setUpStripe } from '../stripeSetup.js';

const STUDIO = 'http://studio.test';
const API = 'http://api.test';
const SECRET = 'whsec_test';

afterEach(() => void vi.restoreAllMocks());

async function setup(env: Partial<BillingEnv> = {}) {
  const db = await openMigratedNodeSqlite(':memory:');
  const stripe = new FakeStripe();
  const store = new SqlBillingStore(db);
  const billing = billingFromEnv({ STRIPE_SECRET_KEY: 'sk_test_1', STRIPE_WEBHOOK_SECRET: SECRET, BILLING_SELLER: 'Kopees', ...env }, store, stripe.fetch);
  const auth = new SqlAuthStore(db);
  const usage = new InMemoryAgentUsageStore();
  /** Each workspace's flows, without the limits. */
  const repos = new Map<string, FlowRepository>();
  const app = createApiApp({
    repo: new InMemoryFlowRepository(),
    openWorkspaceRepo: async (id) => {
      const repo = await inMemoryWorkspaceRepo();
      repos.set(id, repo);
      return billing?.limited(id, repo) ?? repo;
    },
    keys: new SqlKeyStore(db),
    studioApiKey: 'legacy',
    requireAuth: true,
    auth: { store: auth, providers: {}, baseUrl: API, studioUrl: STUDIO },
    agent: { model: { id: 'none' } as AgentModel, usage, dailyLimit: 5 },
    billing,
  });
  const person = async (name: string, token = name) => {
    const email = `${name}@example.com`;
    const { user } = await auth.signIn({ provider: 'github', providerUserId: name, email, name, avatarUrl: null });
    await auth.createSession(user.id, await hashKey(token), new Date(Date.now() + 60_000).toISOString());
    const call = async (method: string, path: string, body?: unknown, workspace?: string) => {
      const res = await app.request(`${API}${path}`, {
        method,
        headers: {
          Cookie: `kopees_session=${token}`,
          Origin: STUDIO,
          'Content-Type': 'application/json',
          ...(workspace ? { 'X-Kopees-Workspace': workspace } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: res.status, body: (await res.json()) as any };
    };
    const { workspaces } = (await call('GET', '/v1/auth/me')).body as { workspaces: Array<{ id: string; name: string }> };
    return { user, email, call, workspace: workspaces[0]! };
  };
  const webhook = async (payload: string, signature?: string) =>
    app.request(`${API}/v1/billing/webhook`, { method: 'POST', body: payload, headers: { 'Stripe-Signature': signature ?? (await signPayload(payload, SECRET)) } });
  return { app, repos, stripe, store, billing: billing!, auth, usage, person, webhook, db };
}

describe('Stripe requests', () => {
  it('encodes nested values the way Stripe reads them', () => {
    expect(encodeForm({ a: 1, b: { c: true, d: undefined }, e: [{ f: 'x' }, 'y'] }).toString()).toBe('a=1&b%5Bc%5D=true&e%5B0%5D%5Bf%5D=x&e%5B1%5D=y');
  });

  it('accepts only recent requests that Stripe signed', async () => {
    const now = Date.now();
    const signed = await signPayload('{}', SECRET, now);
    expect(await isSignedByStripe('{}', signed, SECRET, now)).toBe(true);
    expect(await isSignedByStripe('{ }', signed, SECRET, now)).toBe(false);
    expect(await isSignedByStripe('{}', signed, 'whsec_other', now)).toBe(false);
    expect(await isSignedByStripe('{}', signed, SECRET, now + 301_000)).toBe(false);
    // While a secret is being replaced there are two signatures.
    expect(await isSignedByStripe('{}', signed.replace(',v1=', ',v1=0000,v1='), SECRET, now)).toBe(true);
    for (const bad of [undefined, '', 't=1', 'v1=x', `t=abc,v1=${'0'.repeat(64)}`]) expect(await isSignedByStripe('{}', bad, SECRET, now)).toBe(false);
  });
});

describe.each<[string, () => Promise<BillingStore>]>([
  ['in memory', async () => new InMemoryBillingStore()],
  [
    'SQL',
    async () => {
      const db = await openMigratedNodeSqlite(':memory:');
      await db.exec("INSERT INTO workspaces (id, name, slug) VALUES ('ws_1', 'A', 'a')");
      return new SqlBillingStore(db);
    },
  ],
])('Billing store: %s', (_name, create) => {
  it('keeps the first customer, and never lets an older answer win', async () => {
    const store = await create();
    await store.addCustomer('ws_1', 'cus_1');
    await store.addCustomer('ws_1', 'cus_2');
    expect(await store.byCustomer('cus_2')).toBeNull();
    const state = { subscriptionId: 'sub_1', plan: 'pro' as const, interval: 'year' as const, status: 'active', periodEnd: null, endsAt: null };
    await store.save('cus_1', state, 200);
    await store.save('cus_1', { ...state, status: 'canceled' }, 100);
    expect(await store.get('ws_1')).toMatchObject({ workspaceId: 'ws_1', customerId: 'cus_1', ...state });
  });
});

describe('Plans', () => {
  it('are off without a Stripe key: no plans, no limits, no payment pages', async () => {
    const { person, webhook, billing } = await setup({ STRIPE_SECRET_KEY: ' ' });
    expect(billing).toBeUndefined();
    const ada = await person('ada');
    expect((await ada.call('GET', '/v1/billing')).body).toEqual({ enabled: false });
    expect((await ada.call('POST', '/v1/billing/checkout', { plan: 'pro', interval: 'month' })).status).toBe(404);
    expect((await webhook('{}')).status).toBe(404);
    expect((await ada.call('GET', '/v1/agent/status')).body).toMatchObject({ period: 'day', limit: 5 });
    for (const name of ['b', 'c', 'd']) {
      expect((await ada.call('POST', `/v1/auth/workspaces/${ada.workspace.id}/invites`, { email: `${name}@example.com`, role: 'member' })).status).toBe(201);
      expect((await ada.call('POST', '/v1/auth/workspaces', { name })).status).toBe(201);
    }
  });

  it('start at Free, and a payment turns the plan on, however often Stripe says so', async () => {
    const { person, stripe, webhook } = await setup();
    const ada = await person('ada');
    expect((await ada.call('GET', '/v1/billing')).body).toMatchObject({ enabled: true, testMode: true, seller: 'Kopees', soldByStripe: false, plan: 'free', subscription: null, canManage: true, hasInvoices: false });

    const page = await ada.call('POST', '/v1/billing/checkout', { plan: 'pro', interval: 'year' });
    expect(page).toEqual({ status: 200, body: { url: 'https://checkout.stripe.test/cs_1' } });
    const sent = stripe.calls.find((c) => c.method === 'POST' && c.path === 'checkout/sessions')!.params;
    expect(Object.fromEntries(sent)).toEqual({
      mode: 'subscription',
      customer: 'cus_1',
      'line_items[0][price]': 'price_for_kopees_pro_year',
      'line_items[0][quantity]': '1',
      allow_promotion_codes: 'true',
      'adaptive_pricing[enabled]': 'false',
      success_url: `${STUDIO}/?page=settings&section=billing`,
      cancel_url: `${STUDIO}/?page=settings&section=billing`,
    });
    // Opening the page isn't paying.
    expect((await ada.call('GET', '/v1/billing')).body.plan).toBe('free');

    stripe.subscribe('cus_1', 'pro');
    for (let i = 0; i < 2; i++) expect((await webhook(stripe.event('cus_1', 'checkout.session.completed'))).status).toBe(200);
    expect((await ada.call('GET', '/v1/billing')).body).toMatchObject({
      plan: 'pro',
      subscription: { plan: 'pro', interval: 'month', status: 'active', periodEnd: '2027-01-27T00:00:00.000Z', endsAt: null },
    });
    expect(await ada.call('POST', '/v1/billing/checkout', { plan: 'team', interval: 'month' })).toMatchObject({ status: 409, body: { code: 'subscribed' } });
  });

  it('follow Stripe through a change, a failed payment, a cancellation and the end', async () => {
    const { person, stripe, webhook, store } = await setup();
    const ada = await person('ada');
    await ada.call('POST', '/v1/billing/checkout', { plan: 'pro', interval: 'month' });
    const sub = stripe.subscribe('cus_1', 'pro');
    const plan = async () => {
      await webhook(stripe.event('cus_1'));
      return (await ada.call('GET', '/v1/billing')).body;
    };
    expect((await plan()).plan).toBe('pro');
    sub.items.data[0]!.price.metadata.kopees_plan = 'team';
    expect((await plan()).plan).toBe('team');
    // Stripe is still trying to charge the card: nothing is taken away yet.
    sub.status = 'past_due';
    expect(await plan()).toMatchObject({ plan: 'team', subscription: { status: 'past_due' } });
    // It gave up, but the subscription can still be saved, so no second one is sold.
    sub.status = 'unpaid';
    expect(await plan()).toMatchObject({ plan: 'free', subscription: { status: 'unpaid' } });
    expect((await ada.call('POST', '/v1/billing/checkout', { plan: 'pro', interval: 'month' })).status).toBe(409);
    sub.status = 'active';
    sub.cancel_at_period_end = true;
    expect(await plan()).toMatchObject({ plan: 'team', subscription: { endsAt: '2027-01-27T00:00:00.000Z' } });
    sub.status = 'canceled';
    expect(await plan()).toMatchObject({ plan: 'free', subscription: null, hasInvoices: true });
    // A new one can start, with the same customer.
    expect((await ada.call('POST', '/v1/billing/checkout', { plan: 'pro', interval: 'month' })).status).toBe(200);
    stripe.subscribe('cus_1', 'pro');
    expect((await plan()).plan).toBe('pro');
    expect((await store.get(ada.workspace.id))!.subscriptionId).toBe('sub_2');
  });

  it('refuse events that Stripe did not sign, ignore strangers, and ask again after a failure', async () => {
    const { person, stripe, webhook } = await setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const ada = await person('ada');
    await ada.call('POST', '/v1/billing/checkout', { plan: 'pro', interval: 'month' });
    const sub = stripe.subscribe('cus_1', 'pro');
    expect((await webhook(stripe.event('cus_1'), 't=1,v1=forged')).status).toBe(400);
    expect((await webhook(stripe.event('cus_unknown'))).status).toBe(200);
    expect((await webhook(stripe.event('cus_1', 'invoice.paid'))).status).toBe(200);
    stripe.down = true;
    expect((await webhook(stripe.event('cus_1'))).status).toBe(500);
    stripe.down = false;
    expect((await ada.call('GET', '/v1/billing')).body.plan).toBe('free');
    await webhook(stripe.event('cus_1'));
    // A price that says nothing about its plan must not take the plan away.
    sub.items.data[0]!.price.metadata = {};
    expect((await webhook(stripe.event('cus_1'))).status).toBe(500);
    expect((await ada.call('GET', '/v1/billing')).body.plan).toBe('pro');
  });

  it('are up to date when someone comes back from Stripe, before any event arrives', async () => {
    const { person, stripe } = await setup();
    const ada = await person('ada');
    expect((await ada.call('POST', '/v1/billing/portal')).status).toBe(409);
    await ada.call('POST', '/v1/billing/checkout', { plan: 'team', interval: 'month' });
    stripe.subscribe('cus_1', 'team');
    expect((await ada.call('POST', '/v1/billing/refresh')).body).toMatchObject({ plan: 'team' });
    expect((await ada.call('POST', '/v1/billing/portal')).body).toEqual({ url: 'https://billing.stripe.test/bpc_kopees' });
  });

  it('leave only the newest payment page open, for one customer', async () => {
    const { person, stripe } = await setup();
    const ada = await person('ada');
    const open = (plan: string) => ada.call('POST', '/v1/billing/checkout', { plan, interval: 'month' });
    await Promise.all([open('pro'), open('team')]);
    await open('team');
    expect(new Set(stripe.sessions.map((s) => s.customer))).toEqual(new Set(['cus_1']));
    expect(stripe.sessions.filter((s) => s.status === 'open')).toHaveLength(1);
  });

  it('can only be changed by a signed-in owner, on Studio', async () => {
    const { app, person, auth, stripe } = await setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const [ada, bob] = [await person('ada'), await person('bob')];
    const pay = { plan: 'pro', interval: 'month' };
    expect((await bob.call('POST', '/v1/billing/checkout', pay, ada.workspace.id)).status).toBe(403);
    await auth.createInvite(ada.user.id, ada.workspace.id, { email: bob.email, role: 'admin', tokenHash: 'x' });
    await auth.acceptInvite(bob.user.id, 'x');
    // A new session, since the first one is cached without this workspace.
    const admin = await person('bob', 'bob2');
    for (const path of ['checkout', 'portal', 'refresh']) {
      expect((await admin.call('POST', `/v1/billing/${path}`, pay, ada.workspace.id)).status).toBe(403);
    }
    expect((await admin.call('GET', '/v1/billing', undefined, ada.workspace.id)).body).toMatchObject({ plan: 'free', canManage: false });
    for (const headers of [{ 'X-API-Key': 'legacy' }, { Cookie: 'kopees_session=ada', Origin: 'https://evil.test' }] as Array<Record<string, string>>) {
      expect((await app.request(`${API}/v1/billing/checkout`, { method: 'POST', headers, body: JSON.stringify(pay) })).status).toBe(403);
    }
    expect((await app.request(`${API}/v1/billing`)).status).toBe(401);
    for (const bad of [{ plan: 'free', interval: 'month' }, { plan: 'pro', interval: 'week' }, {}]) {
      expect((await ada.call('POST', '/v1/billing/checkout', bad)).status).toBe(400);
    }
    stripe.down = true;
    const failed = await ada.call('POST', '/v1/billing/checkout', pay);
    expect(failed.status).toBe(502);
    expect(failed.body.error).toContain('Nothing was charged');
  });

  it('send the tax settings the server chose', async () => {
    const sentWith = async (STRIPE_TAX: string) => {
      const { person, stripe } = await setup({ STRIPE_TAX });
      await (await person('ada')).call('POST', '/v1/billing/checkout', { plan: 'pro', interval: 'month' });
      return [...stripe.calls.at(-1)!.params.keys()].filter((k) => /tax|managed|customer_update|adaptive/.test(k));
    };
    expect(await sentWith('automatic')).toEqual(['adaptive_pricing[enabled]', 'automatic_tax[enabled]', 'tax_id_collection[enabled]', 'customer_update[address]', 'customer_update[name]']);
    const { person } = await setup({ STRIPE_TAX: 'managed' });
    expect((await (await person('ada')).call('GET', '/v1/billing')).body.soldByStripe).toBe(true);
    expect(await sentWith('managed')).toEqual(['managed_payments[enabled]']);
    expect(await sentWith('')).toEqual(['adaptive_pricing[enabled]']);
  });
});

describe('Plan limits', () => {
  it('count AI replies by the month', async () => {
    const { person, usage, stripe, billing } = await setup();
    const ada = await person('ada');
    const { aiReplies } = planById('free').limits;
    const today = utcDay();
    for (let i = 0; i < aiReplies!; i++) await usage.takeTurn(ada.workspace.id, today, 99);
    expect((await ada.call('GET', '/v1/agent/status')).body).toMatchObject({ period: 'month', limit: aiReplies, used: aiReplies, remaining: 0, canUpgrade: true });
    const refused = await ada.call('POST', '/v1/agent/chat', { message: 'hi' });
    expect(refused).toMatchObject({ status: 429, body: { code: 'agent_quota', planLimit: 'aiReplies', period: 'month', limit: aiReplies, error: expect.stringContaining('bigger plan') } });

    await ada.call('POST', '/v1/billing/checkout', { plan: 'pro', interval: 'month' });
    stripe.subscribe('cus_1', 'pro');
    await billing.refresh(ada.workspace.id);
    expect((await ada.call('GET', '/v1/agent/status')).body).toMatchObject({ limit: 60, used: aiReplies, remaining: 60 - aiReplies! });
  });

  it('count members with pending invites, and allow sending one again', async () => {
    const { person, stripe, billing } = await setup();
    const ada = await person('ada');
    const invite = (email: string) => ada.call('POST', `/v1/auth/workspaces/${ada.workspace.id}/invites`, { email, role: 'member' });
    expect(await invite('bob@example.com')).toMatchObject({ status: 403, body: { code: 'plan_limit', planLimit: 'members', error: expect.stringContaining('for one person.') } });
    await ada.call('POST', '/v1/billing/checkout', { plan: 'pro', interval: 'month' });
    stripe.subscribe('cus_1', 'pro');
    await billing.refresh(ada.workspace.id);
    expect((await invite('bob@example.com')).status).toBe(201);
    expect((await invite('cy@example.com')).status).toBe(201);
    expect(await invite('eve@example.com')).toMatchObject({ status: 403, body: { code: 'plan_limit', error: expect.stringContaining('for 3 people') } });
    expect((await invite('bob@example.com')).status).toBe(201);
    expect((await invite(ada.email)).status).toBe(409);
  });

  it('allow one free workspace each, also with requests at the same time', async () => {
    const { person, stripe, billing } = await setup();
    const ada = await person('ada');
    const add = (name: string) => ada.call('POST', '/v1/auth/workspaces', { name });
    expect(await add('Second')).toMatchObject({ status: 403, body: { code: 'plan_limit', planLimit: 'workspaces' } });
    await ada.call('POST', '/v1/billing/checkout', { plan: 'pro', interval: 'month' });
    stripe.subscribe('cus_1', 'pro');
    await billing.refresh(ada.workspace.id);
    const results = await Promise.all([add('Second'), add('Third'), add('Fourth')]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 403, 403]);
    expect(OWNED_WORKSPACES_LIMIT).toBeGreaterThan(2);
  });

  it("don't apply to the server's own workspace", async () => {
    const { app, billing } = await setup();
    expect(await billing.limitsOf('default')).toBeNull();
    const res = await app.request(`${API}/v1/billing`, { headers: { 'X-API-Key': 'legacy' } });
    expect(await res.json()).toMatchObject({ plan: null, canManage: false });
  });
});

describe('Deleting something that is still paid for', () => {
  it('waits until the plan is canceled', async () => {
    const { person, stripe, billing } = await setup();
    const ada = await person('ada');
    await ada.call('POST', '/v1/billing/checkout', { plan: 'pro', interval: 'month' });
    const sub = stripe.subscribe('cus_1', 'pro');
    await billing.refresh(ada.workspace.id);
    await ada.call('POST', '/v1/auth/workspaces', { name: 'Second' });
    const remove = () => ada.call('DELETE', `/v1/auth/workspaces/${ada.workspace.id}`, { confirm: ada.workspace.name });
    expect(await remove()).toMatchObject({ status: 409, body: { code: 'subscribed' } });
    expect(await ada.call('DELETE', '/v1/auth/account', { confirm: ada.email })).toMatchObject({ status: 409, body: { code: 'subscribed' } });
    sub.cancel_at = sub.items.data[0]!.current_period_end;
    await billing.refresh(ada.workspace.id);
    expect((await remove()).status).toBe(200);
  });
});

it('gives more on every bigger plan, and two months free by the year', () => {
  const size = (n: number | null) => n ?? Infinity;
  for (const [i, plan] of PLANS.entries()) {
    expect(plan.price.year).toBe(plan.price.month * 10);
    const before = PLANS[i - 1]?.limits;
    if (!before) continue;
    for (const key of ['people', 'aiReplies', 'liveFlows', 'campaigns', 'historyDays', 'members'] as const) {
      expect(size(plan.limits[key])).toBeGreaterThanOrEqual(size(before[key]));
    }
  }
});

it('offers a bigger plan only where one has more', () => {
  const [free, pro, team] = PLANS.map((p) => p.limits) as [PlanLimits, PlanLimits, PlanLimits];
  expect(Object.keys(free).filter((key) => !canUpgrade(key as keyof PlanLimits, free))).toEqual([]);
  expect(Object.keys(pro).filter((key) => canUpgrade(key as keyof PlanLimits, pro))).toEqual(['people', 'aiReplies', 'historyDays', 'members']);
  expect(Object.keys(team).filter((key) => canUpgrade(key as keyof PlanLimits, team))).toEqual([]);
  expect(new PlanLimitError('members', free, 'Full.').message).toContain('Settings → Billing');
  expect(new PlanLimitError('members', team, 'Full.').message).toBe('Full.');
});

describe('Limits on what is live', () => {
  const started = (placement: string, userId: string, variantId = 'a') => ({ event: 'flow_started' as const, flowId: 'f', placement, variantId, userId, timestamp: Date.now() });

  async function workspace() {
    const all = await setup();
    const ada = await all.person('ada');
    const { id } = ada.workspace;
    const call = (method: string, path: string, body?: unknown) => ada.call(method, path, body, id);
    const publish = (placement: string, variantId = 'a') => call('POST', `/v1/studio/placements/${placement}/publish`, { ...DEMO_FLOW, id: `flow_${variantId}`, placement, variantId });
    const split = (placement: string, shares: Record<string, number>, own = {}) => call('PUT', `/v1/studio/placements/${placement}/traffic`, { shares, ...own });
    const upgrade = async () => {
      await call('POST', '/v1/billing/checkout', { plan: 'pro', interval: 'month' });
      all.stripe.subscribe('cus_1', 'pro');
      await all.billing.refresh(id);
    };
    await call('GET', '/v1/billing');
    return { ...all, call, publish, split, upgrade, repo: all.repos.get(id)! };
  }
  const refused = (planLimit: string) => ({ status: 403, body: { code: 'plan_limit', planLimit } });

  it('has room for one campaign people use, and counts one without anybody only once it is used', async () => {
    const { publish, repo, call, upgrade } = await workspace();
    expect((await publish('typo')).status).toBe(200);
    // Nobody opened that one, so it isn't in the way.
    expect((await publish('welcome')).status).toBe(200);
    await repo.recordEvents([started('welcome', 'u1')]);
    expect(await publish('other')).toMatchObject(refused('campaigns'));
    expect(await repo.getPlacement('other')).toBeUndefined();
    // What is live can always be published again.
    expect((await publish('welcome')).status).toBe(200);
    expect((await call('GET', '/v1/billing')).body.usage).toMatchObject({ people: 1, liveFlows: 1, campaigns: 1 });
    await upgrade();
    expect((await publish('other')).status).toBe(200);
  });

  it('has room for two live flows, however they get people', async () => {
    const { publish, split, call } = await workspace();
    for (const id of ['a', 'b', 'c']) expect((await publish('welcome', id)).status).toBe(200);
    expect((await split('welcome', { a: 50, b: 50 })).status).toBe(200);
    expect(await split('welcome', { a: 40, b: 30, c: 30 })).toMatchObject(refused('liveFlows'));
    // Swapping one for another is fine.
    expect((await split('welcome', { a: 50, c: 50 })).status).toBe(200);
    const test = { name: 'T', placement: 'welcome', platform: 'all', goal: { type: 'completed' }, controlId: 'b', shares: { b: 100 } };
    expect(await call('POST', '/v1/studio/tests', test)).toMatchObject(refused('liveFlows'));
    expect((await call('GET', '/v1/studio/tests')).body.tests).toEqual([]);
  });

  it('keeps campaigns for everyone on Free, by either way of splitting platforms', async () => {
    const { publish, split, call, upgrade } = await workspace();
    for (const id of ['a', 'b']) await publish('welcome', id);
    const ios = { name: 'T', placement: 'welcome', platform: 'ios', goal: { type: 'completed' }, controlId: 'a', shares: { a: 50, b: 50 } };
    const own = { ios: { a: 100 }, android: { b: 100 } };
    expect(await call('POST', '/v1/studio/tests', ios)).toMatchObject(refused('audiences'));
    expect(await split('welcome', { a: 50, b: 50 }, own)).toMatchObject(refused('audiences'));
    expect((await split('welcome', { a: 50, b: 50 }, { ios: { a: 50, b: 50 }, android: { a: 50, b: 50 } })).status).toBe(200);
    expect((await call('POST', '/v1/studio/tests', { ...ios, platform: 'all' })).status).toBe(201);
    await upgrade();
    expect((await call('POST', '/v1/studio/tests', ios)).status).toBe(201);
    expect((await split('welcome', { a: 50, b: 50 }, own)).status).toBe(200);
  });

  it('lets everything run and change after moving to a smaller plan, but add nothing', async () => {
    const { publish, split, call, upgrade, stripe, billing, repo } = await workspace();
    await upgrade();
    for (const id of ['a', 'b', 'c', 'd']) await publish('welcome', id);
    await split('welcome', { a: 40, b: 30, c: 30 });
    const { test } = (await call('POST', '/v1/studio/tests', { name: 'T', placement: 'welcome', platform: 'ios', goal: { type: 'completed' }, controlId: 'a', shares: { a: 50, b: 50 } })).body;
    stripe.subscriptions[0]!.status = 'canceled';
    await billing.sync('cus_1');
    expect((await call('GET', '/v1/billing')).body.plan).toBe('free');
    expect((await publish('welcome', 'c')).status).toBe(200);
    expect((await split('welcome', { a: 20, b: 40, c: 40 })).status).toBe(200);
    expect(await split('welcome', { a: 20, b: 40, c: 20, d: 20 })).toMatchObject(refused('liveFlows'));
    expect((await call('PUT', `/v1/studio/tests/${test.id}/shares`, { shares: { a: 10, b: 90 } })).status).toBe(200);
    expect((await call('POST', `/v1/studio/tests/${test.id}/end`, {})).status).toBe(200);
    expect((await repo.getPlacement('welcome'))!.variants).toHaveLength(4);
  });

  it('pauses publishing only after two months over the people limit, and never serving', async () => {
    const { app, publish, call, repo, upgrade } = await workspace();
    await publish('welcome');
    const month = new Date().toISOString().slice(0, 7);
    let before = 0;
    vi.spyOn(repo, 'countPeople').mockImplementation(async (m) => (m === month ? 5_001 : before));
    expect((await publish('welcome')).status).toBe(200);
    expect((await call('GET', '/v1/billing')).body).toMatchObject({ publishingPaused: false, usage: { people: 5_001 } });
    before = 5_001;
    expect(await publish('welcome')).toMatchObject(refused('people'));
    expect((await call('GET', '/v1/billing')).body.publishingPaused).toBe(true);
    const key = (await call('POST', '/v1/keys', { kind: 'publishable', name: 'app' })).body as { key?: string; secret?: string };
    const served = await app.request(`${API}/v1/flows/welcome?userId=u`, { headers: { 'X-API-Key': (key.key ?? key.secret)! } });
    expect(served.status).toBe(200);
    await upgrade();
    expect((await publish('welcome')).status).toBe(200);
  });

  it('holds for AI agents too', async () => {
    const { publish, repo, call } = await workspace();
    await publish('welcome');
    await repo.recordEvents([started('welcome', 'u1')]);
    const result = await call('POST', '/v1/mcp/execute', { tool: 'publish_flow_ota', args: { confirm: true, placement: 'other' } });
    expect(JSON.stringify(result.body)).toContain('room for 1 live campaign');
    expect(await repo.getPlacement('other')).toBeUndefined();
  });

  it('shows analytics for the plan’s days, and the period before to compare with', async () => {
    const { publish, call, repo } = await workspace();
    await publish('welcome');
    const daily = vi.spyOn(repo, 'getDaily');
    const today = utcDay();
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
    const { body } = await call('GET', `/v1/studio/analytics/welcome/daily?from=${ago(300)}&to=${today}`);
    expect(body.historyDays).toBe(30);
    expect(daily).toHaveBeenLastCalledWith('welcome', ago(60), today);
  });
});

describe('npm run stripe:setup', () => {
  /** Stripe's products, prices and billing pages, with what a request sent for each. */
  function stripeAccount(objects: Array<Record<string, string>> = []) {
    const created: string[] = [];
    const shown = (o: Record<string, string>) => ({
      ...o,
      active: o.active !== 'false',
      unit_amount: Number(o.unit_amount),
      billing_scheme: 'per_unit',
      tax_behavior: o.tax_behavior ?? 'unspecified',
      recurring: o['recurring[interval]'] ? { interval: o['recurring[interval]'], interval_count: 1, usage_type: 'licensed' } : null,
      metadata: Object.fromEntries(Object.entries(o).flatMap(([k, v]) => (k.startsWith('metadata[') ? [[k.slice(9, -1), v]] : []))),
    });
    const fetchFn = async (input: string, init: RequestInit): Promise<Response> => {
      const url = new URL(input);
      const path = url.pathname.replace('/v1/', '');
      const kind = path.startsWith('billing_portal') ? 'billing_portal/configurations' : path.split('/')[0]!;
      if (init.method === 'POST') {
        const body = Object.fromEntries(new URLSearchParams(String(init.body ?? '')));
        for (const o of objects) if (body.lookup_key && o.lookup_key === body.lookup_key) o.lookup_key = '';
        let object = objects.find((o) => `${kind}/${o.id}` === path);
        if (!object) {
          object = { id: `new_${objects.length}`, kind };
          objects.push(object);
          created.push(body.lookup_key ?? body.id ?? kind);
        }
        return Response.json(shown(Object.assign(object, body)));
      }
      const wanted = { lookup_key: url.searchParams.get('lookup_keys[0]'), product: url.searchParams.get('product') };
      return Response.json({
        data: objects.filter((o) => o.kind === kind && (!wanted.lookup_key || o.lookup_key === wanted.lookup_key) && (!wanted.product || o.product === wanted.product)).map(shown),
      });
    };
    const portalProducts = () => {
      const portal = objects.find((o) => o.kind!.startsWith('billing_portal'))!;
      return [0, 1].map((i) => portal[`features[subscription_update][products][${i}][product]`]);
    };
    return { objects, created, portalProducts, run: () => setUpStripe(new StripeClient('sk_test_1', fetchFn), () => {}) };
  }

  it('creates each price once, and a new one when the price changed', async () => {
    const { objects, created, portalProducts, run } = stripeAccount();
    await run();
    expect(created.filter((c) => c.startsWith('kopees_'))).toEqual(['kopees_pro', 'kopees_pro_month', 'kopees_pro_year', 'kopees_team', 'kopees_team_month', 'kopees_team_year']);
    const before = created.length;
    await run();
    expect(created).toHaveLength(before);
    objects.find((o) => o.lookup_key === 'kopees_pro_month')!.unit_amount = '1500';
    await run();
    expect(created.slice(before)).toEqual(['kopees_pro_month']);
    expect(portalProducts()).toEqual(['kopees_pro', 'kopees_team']);
  });

  it('uses the products and prices someone made by hand', async () => {
    const byHand = (id: string, name: string, amount: string, over: Record<string, string> = {}): Array<Record<string, string>> => [
      { id, kind: 'products', name },
      { id: `price_${id}`, kind: 'prices', product: id, currency: 'usd', unit_amount: amount, 'recurring[interval]': 'month', ...over },
    ];
    const { objects, created, portalProducts, run } = stripeAccount([
      { id: 'prod_old', kind: 'products', name: 'Kopees Pro', active: 'false' },
      ...byHand('prod_a', 'Kopees Pro', '1900'),
      // In the wrong currency, so it can't be used.
      ...byHand('prod_b', 'kopees team ', '4900', { currency: 'cad' }),
      ...byHand('prod_other', 'Something else', '1900'),
    ]);
    for (let i = 0; i < 2; i++) await run();
    expect(created.filter((c) => c.startsWith('kopees_'))).toEqual(['kopees_pro_year', 'kopees_team_month', 'kopees_team_year']);
    expect(objects.find((o) => o.lookup_key === 'kopees_pro_month')).toMatchObject({ id: 'price_prod_a', tax_behavior: 'exclusive', 'metadata[kopees_plan]': 'pro' });
    expect(objects.find((o) => o.id === 'prod_a')).toMatchObject({ tax_code: 'txcd_10103001', 'metadata[kopees_plan]': 'pro' });
    expect(portalProducts()).toEqual(['prod_a', 'prod_b']);
  });
});
