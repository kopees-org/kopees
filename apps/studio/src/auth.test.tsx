import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountMenu } from './AccountMenu';
import { AuthContext, inviteTokenFrom, pickWorkspace, type AuthContextValue } from './AuthGate';
import { InviteProblem } from './InviteProblem';
import { KeysTable, type ApiKeyRow } from './ApiKeys';
import { SignInScreen } from './SignInScreen';
import { apiFetch, enableSessionAuth, eventSourceInit, openWorkspaceNext, workspaceEventsUrl } from './apiConfig';

const session = {
  user: { id: 'usr_1', email: 'ada@example.com', name: 'Ada Lovelace', avatarUrl: null },
  workspaces: [
    { id: 'ws_a', name: "Ada's workspace", role: 'owner' as const },
    { id: 'ws_b', name: 'Acme', role: 'member' as const },
  ],
};

describe('Sign-in screen', () => {
  it('offers the configured providers and the workspace-key escape hatch', () => {
    const html = renderToStaticMarkup(<SignInScreen providers={['github', 'google']} error={null} onUseKey={() => {}} />);
    expect(html).toContain('Sign in to Kopees');
    expect(html).toContain('Continue with GitHub');
    expect(html).toContain('Continue with Google');
    expect(html).toContain('/v1/auth/github/start?return=');
    expect(html).toContain('Use a workspace key instead');
    expect(html).not.toContain('role="alert"');
  });

  it('explains sign-in errors', () => {
    const html = renderToStaticMarkup(<SignInScreen providers={['github']} error="email_unverified" onUseKey={() => {}} />);
    expect(html).toContain('no verified email address');
    expect(html).not.toContain('Continue with Google');
  });
});

describe('Invite links', () => {
  it('reads the token from the address', () => {
    expect(inviteTokenFrom('?page=connect&invite=abc')).toBe('abc');
    expect(inviteTokenFrom('?invite=')).toBeNull();
    expect(inviteTokenFrom('')).toBeNull();
  });

  it('asks an invited person to sign in with the invited address, not with a key', () => {
    const html = renderToStaticMarkup(<SignInScreen providers={['github']} error={null} invited onUseKey={() => {}} />);
    expect(html).toContain('Accept your invite');
    expect(html).toContain('the email address the invite was sent to');
    expect(html).not.toContain('Use a workspace key instead');
  });

  it('offers another account only when the address is the problem', () => {
    const render = (wrongAccount: boolean) =>
      renderToStaticMarkup(
        <InviteProblem message="Nope" wrongAccount={wrongAccount} email="ada@example.com" onSwitchAccount={() => {}} onContinue={() => {}} />,
      );
    expect(render(true)).toContain('Use another account');
    expect(render(false)).not.toContain('Use another account');
    expect(render(false)).toContain('Continue to Studio');
  });
});

describe('Workspace choice', () => {
  it('reopens the last workspace if the user still belongs to it', () => {
    expect(pickWorkspace(session, 'ws_b')).toBe('ws_b');
    expect(pickWorkspace(session, 'ws_gone')).toBe('ws_a');
    expect(pickWorkspace(session, null)).toBe('ws_a');
    expect(pickWorkspace({ ...session, workspaces: [] }, null)).toBeNull();
  });
});

describe('Account menu', () => {
  it('shows the signed-in user and current workspace', () => {
    const value: AuthContextValue = {
      mode: 'session',
      ...session,
      workspaceId: 'ws_b',
      switchWorkspace: () => {},
      refresh: async () => {},
      signOut: async () => {},
    };
    const html = renderToStaticMarkup(
      <AuthContext.Provider value={value}>
        <AccountMenu onOpenSettings={() => {}} />
      </AuthContext.Provider>,
    );
    expect(html).toContain('Acme');
    expect(html).toContain('AL'); // initials when there's no avatar
    expect(html).toContain('aria-haspopup="menu"');
  });

  it('works in workspace-key mode', () => {
    const html = renderToStaticMarkup(<AccountMenu onOpenSettings={() => {}} />);
    expect(html).toContain('Workspace settings');
  });
});

describe('Keys table', () => {
  const keys: ApiKeyRow[] = [
    { id: 'k1', kind: 'publishable', prefix: 'kp_pub_exampleid', name: 'iOS app', createdAt: '2026-12-01T00:00:00Z', lastUsedAt: null, revokedAt: null },
    { id: 'k2', kind: 'secret', prefix: 'kp_sec_exampleid', name: 'CI', createdAt: '2026-12-01T00:00:00Z', lastUsedAt: '2026-12-10T00:00:00Z', revokedAt: '2026-12-11T00:00:00Z' },
  ];
  const render = (confirmingId: string | null) =>
    renderToStaticMarkup(
      <KeysTable keys={keys} confirmingId={confirmingId} onAskRevoke={() => {}} onCancelRevoke={() => {}} onRevoke={() => {}} />,
    );

  it('lists keys by prefix only, with revoked ones marked', () => {
    const html = render(null);
    expect(html).toContain('kp_pub_exampleid…');
    expect(html).toContain('Publishable');
    expect(html).toContain('Never');
    expect(html).toContain('is-revoked');
    expect(html).toContain('Revoked');
    expect(html.match(/aria-label="Revoke/g)).toHaveLength(1); // revoked keys can't be revoked again
  });

  it('asks before revoking', () => {
    expect(render('k1')).toContain('Apps using it stop at once.');
  });
});

describe('Session mode requests', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps working in its own workspace after another one is picked, until Studio reloads', async () => {
    const sent: unknown[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      sent.push((init.headers as Record<string, string>)['X-Kopees-Workspace']);
      return new Response('{}', { status: 200 });
    });
    enableSessionAuth('ws_a');
    openWorkspaceNext('ws_b');
    await apiFetch('/v1/workspace', { method: 'PUT' });
    expect(sent).toEqual(['ws_a']);
  });

  it('sends the cookie and the chosen workspace, never a key', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response('{}', { status: 200 });
    });
    enableSessionAuth('ws_b');
    await apiFetch('/v1/studio/placements');
    expect(calls[0]?.init.credentials).toBe('include');
    expect(calls[0]?.init.headers).toEqual({ 'X-Kopees-Workspace': 'ws_b' });
    expect(workspaceEventsUrl()).toBe('/v1/workspace/events?workspace=ws_b');
    expect(eventSourceInit()).toEqual({ withCredentials: true });
  });
});
