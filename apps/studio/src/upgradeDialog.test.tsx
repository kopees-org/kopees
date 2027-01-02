import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PLANS } from '../../api/src/billing/plans';
import { AgentPanel } from './agent/AgentPanel';
import { PLAN_LIMIT_EVENT, apiFetch, createInvite, type BillingStatus, type Plan, type PlanLimit, type WorkspaceMember } from './apiConfig';
import { rangeOptions } from './MetricChart';
import { offerMorePeople } from './PlanNotice';
import { UpgradeOptions, gains, limitText, plansWithMore } from './UpgradeDialog';

const billing = (over: Partial<BillingStatus> = {}): BillingStatus => ({
  enabled: true,
  testMode: false,
  seller: null,
  soldByStripe: false,
  plans: PLANS as unknown as Plan[],
  plan: 'free',
  subscription: null,
  canManage: true,
  hasInvoices: false,
  usage: { people: 0, aiReplies: 0, liveFlows: 0, campaigns: 0 },
  publishingPaused: false,
  ...over,
});
const pro = { plan: 'pro', interval: 'year', status: 'active', periodEnd: '2027-06-15T12:00:00Z', endsAt: null } as const;
const names = (status: BillingStatus, limit: PlanLimit) => plansWithMore(status, limit).map((p) => p.id);

afterEach(() => void vi.unstubAllGlobals());

describe('What the Upgrade dialog offers', () => {
  it('only plans that have more of what ran out', () => {
    expect(names(billing(), 'aiReplies')).toEqual(['pro', 'team']);
    expect(names(billing(), 'audiences')).toEqual(['pro', 'team']);
    expect(names(billing(), 'workspaces')).toEqual(['pro', 'team']);
    expect(names(billing({ plan: 'pro' }), 'aiReplies')).toEqual(['team']);
    expect(names(billing({ plan: 'pro' }), 'workspaces')).toEqual([]);
    expect(names(billing({ plan: 'team' }), 'aiReplies')).toEqual([]);
    expect(names(billing({ plan: null }), 'aiReplies')).toEqual([]);
  });

  it('starts with what ran out, and lists only what gets better', () => {
    const [free, proPlan, team] = PLANS as unknown as [Plan, Plan, Plan];
    expect(gains(proPlan, free.limits, 'members')[0]).toBe('3 members');
    expect(gains(team, proPlan.limits, 'aiReplies')).toEqual(['200 AI replies a month', '250,000 people a month', 'All your analytics', '15 members']);
  });

  it('says what ran out', () => {
    const { title, text } = limitText(billing(), 'aiReplies', new Date('2026-12-31T23:00:00Z'));
    expect(title).toBe('This workspace has used its 10 AI replies for this month');
    expect(text).toContain('new replies come on January 1');
    expect(limitText(billing(), 'members').title).toBe('Your plan is for one person');
    expect(limitText(billing({ plan: 'pro' }), 'members').title).toBe('Your plan is for 3 people');
    expect(limitText(billing({ usage: { ...billing().usage, people: 6000 }, publishingPaused: true }), 'people')).toMatchObject({
      title: 'Publishing is paused',
      text: expect.stringContaining('6,000 people'),
    });
  });

  const options = (status: BillingStatus, owners: WorkspaceMember[] | null = null) =>
    renderToStaticMarkup(
      <UpgradeOptions billing={status} limit="aiReplies" owners={owners} interval="month" onInterval={() => {}} busy={false} onChoose={() => {}} onManage={() => {}} />,
    );

  it('sells to an owner, and keeps how a subscription is paid', () => {
    expect(options(billing())).toMatch(/Upgrade to Pro.*Upgrade to Team/);
    expect(options(billing())).toContain('Yearly, 2 months free');
    const paying = options(billing({ plan: 'pro', subscription: pro }));
    expect(paying).toContain('<strong>$490</strong> a year');
    expect(paying).not.toContain('Yearly, 2 months free');
  });

  it('sends someone with an unpaid invoice to pay it, not to buy a second plan', () => {
    const html = options(billing({ subscription: { ...pro, status: 'unpaid' } }));
    expect(html).toContain('Pay the open invoice');
    expect(html).toContain('Manage plan</button>');
    expect(html).not.toContain('Upgrade to');
  });

  it('tells everyone else whom to ask', () => {
    const owner: WorkspaceMember = { userId: 'u1', email: 'ada@example.com', name: 'Ada', avatarUrl: null, role: 'owner', joinedAt: '' };
    const html = options(billing({ canManage: false }), [owner]);
    expect(html).toContain('Only an owner can upgrade');
    expect(html).toContain('<a href="mailto:ada@example.com">Ada</a>');
    expect(html).not.toContain('<button');
  });
});

describe('When it opens', () => {
  const listen = (answer: () => Response) => {
    const page = new EventTarget();
    const asked: PlanLimit[] = [];
    page.addEventListener(PLAN_LIMIT_EVENT, (e) => asked.push((e as CustomEvent<PlanLimit>).detail));
    vi.stubGlobal('window', page);
    vi.stubGlobal('fetch', vi.fn(async () => answer()));
    return asked;
  };

  it('whenever the server refuses something because of the plan, and the caller still gets the answer', async () => {
    const asked = listen(() => Response.json({ error: 'Full', code: 'plan_limit', planLimit: 'members' }, { status: 403 }));
    expect(await createInvite('ws', 'bob@example.com', 'member')).toMatchObject({ ok: false, error: 'Full' });
    expect(await (await apiFetch('/v1/studio/tests', { method: 'POST' })).json()).toMatchObject({ error: 'Full' });
    await vi.waitFor(() => expect(asked).toEqual(['members', 'members']));
  });

  it('not for other refusals', async () => {
    const asked = listen(() => Response.json({ error: 'Used today', code: 'agent_quota' }, { status: 429 }));
    await apiFetch('/v1/agent/chat', { method: 'POST' });
    await new Promise((done) => setTimeout(done, 10));
    expect(asked).toEqual([]);
  });

  it('once a month when the people are used up, for someone who can buy', () => {
    const saved = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) });
    const used = (people: number, over: Partial<BillingStatus> = {}) => billing({ usage: { ...billing().usage, people }, ...over });
    expect(offerMorePeople(used(4999), 'w', '2027-01')).toBe(false);
    expect(offerMorePeople(used(5000, { canManage: false }), 'w', '2027-01')).toBe(false);
    expect(offerMorePeople(used(5000), 'w', '2027-01')).toBe(true);
    expect(offerMorePeople(used(5000), 'w', '2027-01')).toBe(false);
    expect(offerMorePeople(used(5000), 'w', '2027-02')).toBe(true);
  });

  it('marks the periods that need a bigger plan', () => {
    expect(rangeOptions(30).filter(([, , locked]) => locked).map(([days]) => days)).toEqual(['91', '364']);
    expect(rangeOptions(null).some(([, , locked]) => locked)).toBe(false);
  });
});

describe('The agent without replies left', () => {
  const panel = (canUpgrade: boolean) =>
    renderToStaticMarkup(
      <AgentPanel
        status={{ enabled: true, period: 'month', limit: 10, used: 10, remaining: 0, canUpgrade }}
        live
        turns={{ beginTurn: async () => null, endTurn: () => {}, revertTurn: () => {} }}
        onTurnFinished={() => {}}
        canPublish
        publishing={false}
        onPublish={() => {}}
      />,
    );

  it('offers an upgrade and lets people keep writing', () => {
    expect(panel(true)).toContain('Upgrade</button>');
    expect(panel(true)).not.toMatch(/<textarea[^>]*disabled/);
  });

  it('on the biggest plan, says when new replies come', () => {
    expect(panel(false)).toContain('New ones come on the 1st');
    expect(panel(false)).not.toContain('Upgrade</button>');
    expect(panel(false)).toMatch(/<textarea[^>]*disabled/);
  });
});
