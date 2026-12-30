import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AuthContext, type AuthContextValue } from '../AuthGate';
import { AdminApp } from './AdminApp';
import { VIEWS, adminHref, formatMoney, overTime, parseAdminRoute, problems, received, runningTotal, type Health, type Payment } from './adminData';
import { LogTable, PlanBadge } from './parts';
import { PaymentRow, nextFor } from './RevenueView';

const health = (over: Partial<Health> = {}): Health => ({
  codes: { sent: 3, used: 2, limit: 2000 },
  invites: { sent: 0, accepted: 0 },
  deleted: { waiting: 1, overdue: 0 },
  migration: '0021_admin.sql',
  databaseMs: 4,
  failedBatches: 0,
  setup: { signIn: ['email'], email: true, aiModel: null, regions: [], payments: 'live' },
  ...over,
});

describe('addresses', () => {
  it('finds the page again from its address', () => {
    for (const view of Object.keys(VIEWS) as Array<keyof typeof VIEWS>) expect(parseAdminRoute(adminHref({ view }))).toEqual({ view });
    expect(parseAdminRoute(adminHref({ view: 'workspaces', id: 'ws_1&x' }))).toEqual({ view: 'workspaces', id: 'ws_1&x' });
    expect(parseAdminRoute('?page=admin&view=nope&id=ws_1')).toEqual({ view: 'overview' });
  });
});

describe('numbers', () => {
  it('adds up days, and the same number of days before them', () => {
    const rows = [
      { day: '2026-12-30', n: 2 },
      { day: '2026-12-24', n: 1 },
      { day: '2026-12-23', n: 5 },
      { day: '2026-12-16', n: 9 },
    ];
    expect(overTime(rows, 7, '2026-12-30')).toMatchObject({ values: [1, 0, 0, 0, 0, 0, 2], total: 3, before: 5 });
  });

  it('counts back from today to get the total on every day', () => {
    expect(runningTotal([1, 0, 2], 10)).toEqual([8, 8, 10]);
  });
});

describe('what needs a look', () => {
  it('stays quiet while all is well', () => {
    expect(problems(health(), { aiPaused: false }, 0)).toEqual([]);
    // A server without an archive has nothing to read.
    expect(problems(health({ failedBatches: undefined }), { aiPaused: false }, 0)).toEqual([]);
  });

  it('names every problem', () => {
    const bad = health({ failedBatches: null, deleted: { waiting: 0, overdue: 1 }, codes: { sent: 1600, used: 1, limit: 2000 } });
    expect(problems(bad, { aiPaused: true }, 2)).toHaveLength(5);
    expect(problems(health({ failedBatches: 1 }), { aiPaused: false }, 0)[0]).toContain('1 batch of events couldn’t');
  });
});

describe('plans', () => {
  const pro = { plan: 'pro', interval: 'month', status: 'active', periodEnd: '2027-01-15T12:00:00Z', endsAt: null } as const;
  const badge = (over: object) => renderToStaticMarkup(<PlanBadge of={{ plan: 'pro', grant: null, subscription: pro, eraseAt: null, ...over }} />);

  it('says in words what is special about a plan', () => {
    expect(badge({})).not.toMatch(/Given|Canceled|failed/);
    expect(badge({ subscription: null, grant: { plan: 'pro', until: '2099-01-01', note: '' } })).toContain('Given');
    expect(badge({ subscription: { ...pro, endsAt: '2099-01-01T00:00:00Z' } })).toContain('Canceled');
    expect(badge({ subscription: { ...pro, status: 'past_due' } })).toContain('Payment failed');
  });

  it('says what happens next', () => {
    expect(nextFor(pro)).toBe('Renews Jan 15, 2027');
    expect(nextFor({ ...pro, endsAt: pro.periodEnd })).toBe('Ends Jan 15, 2027');
    expect(nextFor({ ...pro, status: 'canceled' })).toBe('Ended');
    expect(nextFor({ ...pro, status: 'past_due' })).toBe('Waits for a payment');
  });
});

describe('payments', () => {
  const payment = (over: Partial<Payment> = {}): Payment => ({ id: 'in_1', at: '2026-12-30T10:00:00Z', amount: 1900, currency: 'usd', workspace: { id: 'ws_1', name: 'Focus Labs' }, refund: null, ...over });

  it('adds up what came in, without refunds, for each currency', () => {
    expect(received([])).toBe('$0.00');
    expect(received([payment(), payment(), payment({ refund: { at: '2026-12-30', note: '' } }), payment({ amount: 3000, currency: 'jpy' })])).toBe('$38.00 + ¥3,000');
    expect(formatMoney(250_000, 'isk')).toBe('ISK\u00a02,500');
  });

  it('offers to mark a payment, and shows the note of a marked one', () => {
    const row = (p: Payment) => renderToStaticMarkup(<table><tbody><PaymentRow payment={p} testMode onDone={() => {}} /></tbody></table>);
    expect(row(payment())).toContain('Mark as refunded');
    expect(row(payment())).toContain('dashboard.stripe.com/test/invoices/in_1');
    const marked = row(payment({ refund: { at: '2026-12-30T12:00:00Z', note: 'Test purchase' } }));
    expect(marked).toContain('Test purchase');
    expect(marked).toContain('Undo');
    expect(marked).not.toContain('Mark as refunded');
  });
});

it('names what the admin did, and where', () => {
  const html = renderToStaticMarkup(
    <LogTable workspaces log={[{ at: '2026-12-30T10:00:00Z', actor: 'admin:u1', action: 'plan.grant', workspaceId: 'ws_1', workspaceName: 'Focus Labs', target: 'pro' }]} />,
  );
  expect(html).toContain('Gave a free plan');
  expect(html).toContain('view=workspaces&amp;id=ws_1');
});

it('has a link to every page', () => {
  const auth = { mode: 'session', user: { id: 'u1', email: 'boss@example.com', name: null, avatarUrl: null } } as unknown as AuthContextValue;
  (globalThis as { window?: unknown }).window ??= { location: { search: '' } };
  const html = renderToStaticMarkup(
    <AuthContext.Provider value={auth}>
      <AdminApp />
    </AuthContext.Provider>,
  );
  for (const name of Object.values(VIEWS)) expect(html).toContain(name);
  expect(html).toContain('Loading…');
});
