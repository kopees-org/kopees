import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AuthContext, type AuthContextValue } from '../AuthGate';
import { PublishPopover, formatAge, summarizePublish, toPlacementSummaries, type PlacementSummary, type PublishPopoverProps } from './PublishPopover';
import { InviteResult, PendingInvites, inviteExpiry } from './InvitePeople';
import { SharePopover } from './SharePopover';

const NOW = Date.parse('2026-12-22T12:00:00.000Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;

const PLACEMENTS: PlacementSummary[] = [
  {
    placement: 'main_onboarding',
    variants: [
      { id: 'control', weight: 50, version: 7, updatedAt: ago(3 * HOUR) },
      { id: 'b', weight: 50, version: 2, updatedAt: ago(2 * 24 * HOUR) },
    ],
  },
  { placement: 'other', variants: [{ id: 'control', weight: 100, version: 1, updatedAt: ago(MIN) }] },
];

describe('formatAge', () => {
  it('reads like a person would say it', () => {
    expect(formatAge(ago(10_000), NOW)).toBe('just now');
    expect(formatAge(ago(5 * MIN), NOW)).toBe('5 min ago');
    expect(formatAge(ago(3 * HOUR), NOW)).toBe('3 h ago');
    expect(formatAge(ago(24 * HOUR), NOW)).toBe('1 day ago');
    expect(formatAge(ago(3 * 24 * HOUR), NOW)).toBe('3 days ago');
    expect(formatAge(undefined, NOW)).toBeNull();
    expect(formatAge('nope', NOW)).toBeNull();
  });
});

describe('toPlacementSummaries', () => {
  it('reads the real GET /v1/studio/placements shape (variants carry the whole flow)', () => {
    const body = {
      placements: [
        {
          placement: 'main_onboarding',
          variants: [
            { id: 'control', weight: 100, flow: { version: 2, updatedAt: '2026-12-22T06:26:44.734Z', screens: [] } },
            { id: 'broken', weight: 0, flow: {} },
          ],
        },
        { placement: 42, variants: [] },
      ],
    };
    expect(toPlacementSummaries(body)).toEqual([
      { placement: 'main_onboarding', variants: [{ id: 'control', weight: 100, version: 2, updatedAt: '2026-12-22T06:26:44.734Z' }] },
    ]);
    expect(toPlacementSummaries(null)).toEqual([]);
    expect(toPlacementSummaries({ placements: 'nope' })).toEqual([]);
  });
});

describe('summarizePublish', () => {
  const installs = [
    { placement: 'main_onboarding', lastSeenAt: ago(MIN) },
    { placement: 'main_onboarding', lastSeenAt: ago(20 * HOUR) },
    { placement: 'main_onboarding', lastSeenAt: ago(30 * HOUR) }, // older than a day
    { placement: 'other', lastSeenAt: ago(MIN) },
  ];

  it('finds the live version of the edited variant and the next one', () => {
    const s = summarizePublish({ placement: 'main_onboarding', variantId: 'b', placements: PLACEMENTS, installs, now: NOW });
    expect(s).toEqual({ liveVersion: 2, liveAge: '2 days ago', nextVersion: 3, share: '50%', variantCount: 2, recentInstalls: 2 });
  });

  it('starts at v1 for a placement or variant that was never published', () => {
    expect(summarizePublish({ placement: 'new_flow', variantId: 'control', placements: PLACEMENTS, installs, now: NOW })).toMatchObject({
      liveVersion: null,
      nextVersion: 1,
      variantCount: 0,
      recentInstalls: 0,
    });
    expect(summarizePublish({ placement: 'other', variantId: 'c', placements: PLACEMENTS, installs: [], now: NOW }).nextVersion).toBe(1);
    expect(summarizePublish({ placement: 'other', variantId: 'c', placements: null, installs: [], now: NOW }).liveVersion).toBeNull();
  });
});

const baseProps: PublishPopoverProps = {
  placement: 'main_onboarding',
  variantId: 'control',
  placements: PLACEMENTS,
  installs: [{ placement: 'main_onboarding', lastSeenAt: ago(MIN) }],
  issueCount: 0,
  publishing: false,
  flowUrl: 'http://localhost:8787/v1/flows/main_onboarding',
  onOpen: () => {},
  onPublish: async () => true,
  onShowIssues: () => {},
  now: () => NOW,
};

describe('Publish popover', () => {
  it('is a closed dialog trigger by default: one click never publishes', () => {
    const html = renderToStaticMarkup(<PublishPopover {...baseProps} />);
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('role="dialog"');
    expect(html).toContain('>Publish<');
  });

  it('shows what is live, who it reaches, the A/B note and a numbered confirm', () => {
    const html = renderToStaticMarkup(<PublishPopover {...baseProps} initialOpen />);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-label="Publish main_onboarding"');
    expect(html).toContain('v7 · 3 h ago');
    expect(html).toContain('1 app install seen in the last 24 h');
    expect(html).toContain('Publishes this flow (<strong>control</strong>) only, out of 2');
    expect(html).toContain('Copy flow URL');
    expect(html).toContain('Publish v8');
    expect(html).toContain('placement-pill-dot');
    expect(html).not.toContain('publish-warning');
    // Onboarding-only scope: no paywall wording.
    expect(html.toLowerCase()).not.toMatch(/paywall|price|trial|subscri/);
  });

  it('blocks the confirm and links to the issues when the flow is invalid', () => {
    const html = renderToStaticMarkup(<PublishPopover {...baseProps} issueCount={3} initialOpen />);
    expect(html).toContain('3 issues block publishing');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Publish v8<\/button>/);
  });

  it('says so when nothing is live yet', () => {
    const html = renderToStaticMarkup(<PublishPopover {...baseProps} placement="fresh" placements={[]} installs={[]} initialOpen />);
    expect(html).toContain('Not published yet');
    expect(html).toContain('No app has fetched it in the last 24 h');
    expect(html).toContain('Publish v1');
    expect(html).not.toContain('placement-pill-dot');
  });
});

describe('Share popover', () => {
  it('explains the single shared workspace when the server has no sign-in', () => {
    const html = renderToStaticMarkup(<SharePopover initialOpen />);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('runs without sign-in');
    expect(html).toContain('Copy Studio link');
  });

  it('names the workspace and loads its members when signed in', () => {
    const value: AuthContextValue = {
      mode: 'session',
      user: { id: 'usr_1', email: 'olu@example.com', name: 'Olu', avatarUrl: null },
      workspaces: [{ id: 'ws_1', name: 'Focus Labs', role: 'owner' }],
      workspaceId: 'ws_1',
      switchWorkspace: () => {},
      refresh: async () => {},
      signOut: async () => {},
    };
    const html = renderToStaticMarkup(
      <AuthContext.Provider value={value}>
        <SharePopover initialOpen />
      </AuthContext.Provider>,
    );
    expect(html).toContain('Focus Labs');
    expect(html).toContain('People in this workspace');
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain('runs without sign-in');
  });

  it('is closed by default', () => {
    const html = renderToStaticMarkup(<SharePopover />);
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('role="dialog"');
  });
});

describe('Invites in the Share popover', () => {
  const as = (role: 'owner' | 'admin' | 'member') =>
    renderToStaticMarkup(
      <AuthContext.Provider
        value={{
          mode: 'session',
          user: { id: 'usr_1', email: 'olu@example.com', name: 'Olu', avatarUrl: null },
          workspaces: [{ id: 'ws_1', name: 'Focus Labs', role }],
          workspaceId: 'ws_1',
          switchWorkspace: () => {},
          refresh: async () => {},
          signOut: async () => {},
        }}
      >
        <SharePopover initialOpen />
      </AuthContext.Provider>,
    );

  it('offers the form to owners and admins only', () => {
    for (const role of ['owner', 'admin'] as const) {
      const html = as(role);
      expect(html).toContain('Invite by email');
      expect(html).toContain('type="email"');
      expect(html).toContain('aria-label="Role"');
      expect(html).not.toContain('>Owner</option>');
    }
    expect(as('member')).not.toContain('Invite by email');
    expect(renderToStaticMarkup(<SharePopover initialOpen />)).not.toContain('Invite by email');
  });

  it('says "sent", or offers the link when the server has no mailer', () => {
    const sent = renderToStaticMarkup(<InviteResult notice={{ kind: 'sent', email: 'mia@example.com' }} copied={false} onCopy={() => {}} />);
    expect(sent).toContain('Invite sent to mia@example.com');
    expect(sent).not.toContain('Copy invite link');
    const link = renderToStaticMarkup(
      <InviteResult notice={{ kind: 'link', email: 'mia@example.com', link: 'https://s.test/?invite=x' }} copied={false} onCopy={() => {}} />,
    );
    expect(link).toContain('Copy invite link');
    expect(link).not.toContain('Invite sent');
  });

  it('lists pending invites with a named Revoke button', () => {
    const invite = { id: 'inv_1', email: 'mia@example.com', role: 'admin' as const, createdAt: ago(0), expiresAt: ago(-3 * 24 * HOUR - MIN) };
    const html = renderToStaticMarkup(<PendingInvites invites={[invite]} busyId={null} onRevoke={() => {}} now={NOW} />);
    expect(html).toContain('Admin, expires in 3 days');
    expect(html).toContain('aria-label="Revoke the invite for mia@example.com"');
    expect(renderToStaticMarkup(<PendingInvites invites={[]} busyId={null} onRevoke={() => {}} />)).toBe('');
    expect(inviteExpiry(ago(-HOUR), NOW)).toBe('expires today');
    expect(inviteExpiry(ago(-24 * HOUR), NOW)).toBe('expires in 1 day');
  });
});
