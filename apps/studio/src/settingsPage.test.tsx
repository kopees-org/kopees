import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AuthContext, type AuthContextValue } from './AuthGate';
import { PLANS } from '../../api/src/billing/plans';
import type { BillingStatus, Plan, WorkspaceMember } from './apiConfig';
import { PLAN_ROWS, PlanTable, peopleNotice, planSummary, priceNote, usageRows } from './BillingSettings';
import { AccountPlan, deleteWorkspaceWarning, untilLabel } from './DeleteDialogs';
import { AgentUsage, MemberList, SettingsPage, deletedPersonMessage } from './SettingsPage';
import { assignableRoles, toSettingsSection, type SettingsSection } from './settingsSections';

const session = (role: 'owner' | 'admin' | 'member', workspaces = 1): AuthContextValue => ({
  mode: 'session',
  user: { id: 'u1', email: 'olu@example.com', name: 'Olu', avatarUrl: null },
  workspaces: [
    { id: 'ws_1', name: 'Focus Labs', role },
    { id: 'ws_2', name: 'Side project', role: 'owner' as const },
  ].slice(0, workspaces),
  workspaceId: 'ws_1',
  switchWorkspace: () => {},
  refresh: async () => {},
  signOut: async () => {},
});
const page = (section: SettingsSection, value: AuthContextValue = { mode: 'key' }) =>
  renderToStaticMarkup(
    <AuthContext.Provider value={value}>
      <SettingsPage section={section} />
    </AuthContext.Provider>,
  );

describe('Settings', () => {
  it('opens the section in the link, and the first one for anything else', () => {
    expect(toSettingsSection('members')).toBe('members');
    expect(toSettingsSection('danger')).toBe('privacy'); // Its older name.
    for (const bad of [null, '', 'nope', 'toString']) expect(toSettingsSection(bad)).toBe('account');
    expect(page('usage')).toMatch(/<h1[^>]*>Usage<\/h1>/);
  });

  it('works on a server without sign-in', () => {
    for (const section of ['account', 'members'] as const) expect(page(section)).toContain('runs without sign-in');
    expect(page('general')).not.toContain('Workspace name');
  });

  it('lets owners and admins rename the workspace', () => {
    expect(page('general', session('admin'))).toContain('aria-label="Workspace name"');
    expect(page('general', session('member'))).not.toContain('aria-label="Workspace name"');
  });

  it('offers leaving only when there is another workspace to open', () => {
    expect(page('general', session('member', 2))).toContain('>Leave</button>');
    expect(page('general', session('member', 1))).not.toContain('>Leave</button>');
  });

  it('lets only an owner delete the workspace, and never the only one', () => {
    expect(page('general', session('owner', 2))).toContain('>Delete workspace</button>');
    expect(page('general', session('admin', 2))).not.toContain('>Delete workspace</button>');
    expect(page('general', session('owner', 1))).not.toContain('>Delete workspace</button>');
    expect(page('general', session('owner', 1))).toContain('This is your only workspace');
  });

  it('offers deleting the account only when there is one', () => {
    expect(page('account', session('member'))).toContain('>Delete account</button>');
    expect(page('account')).not.toContain('Delete account');
  });

  it('says what deleting does to live apps', () => {
    expect(deleteWorkspaceWarning(2)).toMatch(/^2 campaigns are live\. /);
    expect(deleteWorkspaceWarning(1)).toMatch(/^1 campaign is live\. /);
    for (const none of [0, null]) expect(deleteWorkspaceWarning(none)).toMatch(/^Its API keys stop working/);
    expect(untilLabel('2026-12-30T11:19:48Z', 'en-US', 'UTC')).toMatch(/December 30.*11:19/);
  });

  it('lists what goes with an account, or what has to happen first', () => {
    const plan = (over: object) => renderToStaticMarkup(<AccountPlan plan={{ deletes: [], needsOwner: [], restorable: [], ...over }} />);
    const [a, b] = [{ id: 'a', name: 'Focus' }, { id: 'b', name: 'Side' }];
    expect(plan({ deletes: [a, b] })).toContain('“Focus” and “Side”, so they’re erased too');
    expect(plan({})).not.toContain('erased too');
    const blocked = plan({ deletes: [a], needsOwner: [b] });
    expect(blocked).toContain('only owner of “Side”');
    expect(blocked).not.toContain('erased too');
  });

  it('says where the data is stored when the workspace has a region', () => {
    const value = session('member') as Extract<AuthContextValue, { mode: 'session' }>;
    expect(page('general', value)).not.toContain('Data location');
    const inEu = { ...value, workspaces: value.workspaces.map((w) => ({ ...w, region: 'eu' as const })) };
    expect(page('general', inEu)).toContain('Always stored in the EU');
  });

  it('lets only an owner delete raw events, or anyone with the key of a server without sign-in', () => {
    expect(page('privacy', session('owner'))).toContain('>Delete events</button>');
    expect(page('privacy', session('admin'))).not.toContain('>Delete events</button>');
    expect(page('privacy')).toContain('>Delete events</button>');
  });

  it('lets the same people delete one person’s data, and says what is left', () => {
    expect(page('privacy', session('owner'))).toContain('>Delete a person</button>');
    expect(page('privacy', session('admin'))).not.toContain('>Delete a person</button>');
    expect(page('privacy')).toContain('>Delete a person</button>');
    expect(deletedPersonMessage({ found: true, pendingUntil: null })).toBe('Deleted.');
    expect(deletedPersonMessage({ found: true, pendingUntil: '2027-01-01T12:00:00Z' }, 'en-US')).toBe('Deleted. Copies in the archive are gone by January 1.');
    expect(deletedPersonMessage({ found: false, pendingUntil: null })).toContain('exactly the id your app sends');
  });

  it('shows the agent’s daily quota', () => {
    const html = renderToStaticMarkup(<AgentUsage status={{ enabled: true, used: 12, period: 'day', limit: 50 }} />);
    expect(html).toContain('12 of 50');
    expect(renderToStaticMarkup(<AgentUsage status={{ enabled: false }} />)).toContain('off on this server');
  });
});

describe('Member list', () => {
  const members = (['owner', 'admin', 'member'] as const).map(
    (role): WorkspaceMember => ({ userId: role, email: `${role}@example.com`, name: null, avatarUrl: null, role, joinedAt: '' }),
  );
  const list = (role: 'owner' | 'admin' | 'member') =>
    renderToStaticMarkup(<MemberList members={members} me={role} role={role} onRole={() => {}} onRemove={() => {}} />);
  const removable = (html: string) => [...html.matchAll(/aria-label="Remove (\w+)@/g)].map((m) => m[1]);

  it('offers each viewer only what the API allows', () => {
    expect(assignableRoles('admin', 'member')).toEqual(['admin', 'member']);
    expect(assignableRoles('admin', 'owner')).toEqual([]);
    expect(removable(list('owner'))).toEqual(['admin', 'member']);
    expect(removable(list('admin'))).toEqual(['member']);
    expect(removable(list('member'))).toEqual([]);
    expect(list('member')).not.toContain('<select');
  });
});

describe('Billing', () => {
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

  it('exists only where plans are sold', () => {
    expect(page('billing', session('owner'))).toContain('No paid plans on this server');
    expect(page('billing', { ...session('owner'), paidPlans: true } as AuthContextValue)).toContain('Loading your plan');
  });

  it('says what the workspace pays, and what happens next', () => {
    expect(planSummary(billing()).hint).toContain('No card needed');
    expect(planSummary(billing({ plan: 'pro', subscription: pro }))).toEqual({ hint: '$190 a year, before tax. Renews on June 15, 2027.', problem: false });
    expect(planSummary(billing({ plan: 'pro', subscription: { ...pro, endsAt: pro.periodEnd } })).hint).toContain('until June 15, 2027');
    expect(planSummary(billing({ plan: 'pro', subscription: { ...pro, status: 'past_due' } })).problem).toBe(true);
    expect(planSummary(billing({ plan: 'free', subscription: { ...pro, status: 'unpaid' } })).hint).toContain('Your flows stay live');
    // Plans the server's admin gave.
    const given = { plan: 'team', givenUntil: '2027-03-01' } as const;
    expect(planSummary(billing(given))).toEqual({ hint: 'You have Team for free until March 1, 2027. Nothing is deleted after that.', problem: false });
    expect(planSummary(billing({ ...given, subscription: pro })).hint).toMatch(/^\$190 a year, before tax\. Renews on June 15, 2027\. You have Team for free/);
    expect(planSummary(billing({ ...given, subscription: { ...pro, status: 'unpaid' } })).problem).toBe(true);
  });

  it('says whom people pay, and when the amount can be in their own currency', () => {
    expect(priceNote(billing({ seller: 'Ada Example' }))).toContain('You pay Ada Example through Stripe.');
    expect(priceNote(billing({ seller: 'Ada Example', soldByStripe: true }))).toContain('Ada Example sells through Link, by Stripe, which adds the tax');
    expect(priceNote(billing())).not.toContain('own currency');
  });

  it('shows what is used of the limits, and warns before people run out', () => {
    const used = (people: number, over: Partial<BillingStatus> = {}) => billing({ usage: { people, aiReplies: 3, liveFlows: 1, campaigns: 1 }, ...over });
    expect(usageRows(used(1200)).map((r) => [r.used, r.limit])).toEqual([[1200, 5000], [3, 10], [1, 2], [1, 1]]);
    // Pro has no limit on flows and campaigns.
    expect(usageRows(used(1200, { plan: 'pro' }))).toHaveLength(2);
    expect(usageRows(used(1200, { plan: null }))).toEqual([]);
    expect(peopleNotice(used(3999))).toBeNull();
    expect(peopleNotice(used(4000))).toContain('4,000 people opened your flows this month. Your plan is for 5,000.');
    expect(peopleNotice(used(5001))).toContain('If next month goes over too, publishing pauses');
    expect(peopleNotice(used(5001, { publishingPaused: true }))).toContain('publishing is paused. Your live flows keep working.');
  });

  it('offers the paid plans only to someone who can buy them', () => {
    const table = (onChoose?: () => void) => renderToStaticMarkup(<PlanTable billing={billing()} interval="year" busy={false} onChoose={onChoose} />);
    expect(table(() => {}).match(/aria-label="Choose \w+"/g)).toEqual(['aria-label="Choose Pro"', 'aria-label="Choose Team"']);
    expect(table()).not.toContain('<button');
    expect(table()).toContain('$490');
  });

  it('marks the whole column of the plan the workspace is on', () => {
    const table = renderToStaticMarkup(<PlanTable billing={billing({ plan: 'pro' })} interval="month" busy={false} />);
    expect(table.match(/Your plan/g)).toHaveLength(1);
    expect(table.match(/class="is-current"/g)).toHaveLength(PLAN_ROWS.length + 1);
  });
});
