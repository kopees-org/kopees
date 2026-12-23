import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AuthContext, type AuthContextValue } from './AuthGate';
import type { WorkspaceMember } from './apiConfig';
import { AgentUsage, MemberList, SettingsPage } from './SettingsPage';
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
      <SettingsPage section={section} installs={[]} />
    </AuthContext.Provider>,
  );

describe('Settings', () => {
  it('opens the section in the link, and the first one for anything else', () => {
    expect(toSettingsSection('keys')).toBe('keys');
    for (const bad of [null, '', 'nope', 'toString']) expect(toSettingsSection(bad)).toBe('account');
    expect(page('usage')).toMatch(/<h1[^>]*>Usage<\/h1>/);
  });

  it('works on a server without sign-in', () => {
    for (const section of ['account', 'members', 'danger'] as const) expect(page(section)).toContain('runs without sign-in');
    expect(page('general')).not.toContain('Workspace name');
  });

  it('lets owners and admins rename the workspace', () => {
    expect(page('general', session('admin'))).toContain('aria-label="Workspace name"');
    expect(page('general', session('member'))).not.toContain('aria-label="Workspace name"');
  });

  it('offers leaving only when there is another workspace to open', () => {
    expect(page('danger', session('member', 2))).toContain('>Leave</button>');
    expect(page('danger', session('member', 1))).not.toContain('>Leave</button>');
  });

  it('says where the data is stored when the workspace has a region', () => {
    const value = session('member') as Extract<AuthContextValue, { mode: 'session' }>;
    expect(page('general', value)).not.toContain('Data location');
    const inEu = { ...value, workspaces: value.workspaces.map((w) => ({ ...w, region: 'eu' as const })) };
    expect(page('general', inEu)).toContain('Always stored in the EU');
  });

  it('lets only an owner delete raw events, or anyone with the key of a server without sign-in', () => {
    expect(page('danger', session('owner'))).toContain('>Delete events</button>');
    expect(page('danger', session('admin'))).not.toContain('>Delete events</button>');
    expect(page('danger')).toContain('>Delete events</button>');
  });

  it('shows the agent’s daily quota', () => {
    const html = renderToStaticMarkup(<AgentUsage status={{ enabled: true, usedToday: 12, dailyLimit: 50 }} />);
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
