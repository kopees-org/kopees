import React, { Suspense, createContext, lazy, useCallback, useContext, useEffect, useState } from 'react';
import {
  SIGNED_OUT_EVENT,
  acceptInvite,
  enableSessionAuth,
  fetchProviders,
  fetchSession,
  getOpenWorkspace,
  getStoredWorkspace,
  openWorkspaceNext,
  prefersKeyAuth,
  setPrefersKeyAuth,
  signOut,
  type SessionInfo,
} from './apiConfig';
import { preloadEditor, rememberEditor } from './editorChunk';
import { InviteProblem } from './InviteProblem';
import { clearSignInFromUrl, showLandingAgain, skipLanding } from './landing';
import { SignInScreen } from './SignInScreen';
import { WorkspaceSetup, type SetupDestination } from './WorkspaceSetup';
import './auth.css';

/** Rarely needed, so it's not part of the first download. */
const NoWorkspace = lazy(() => import('./NoWorkspace').then((m) => ({ default: m.NoWorkspace })));

export type AuthContextValue =
  | { mode: 'key' }
  | {
      mode: 'session';
      user: SessionInfo['user'];
      workspaces: SessionInfo['workspaces'];
      workspaceId: string;
      /** The server sells plans (Settings → Billing). */
      paidPlans?: boolean;
      switchWorkspace: (id: string) => void;
      /** Loads the account again, after a name or role changed. */
      refresh: () => Promise<void>;
      signOut: () => Promise<void>;
    };

export const AuthContext = createContext<AuthContextValue>({ mode: 'key' });

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}

/** Picks the workspace to open: the one used last in this browser, if the user still belongs to it. */
export function pickWorkspace(session: SessionInfo, stored: string | null): string | null {
  return session.workspaces.find((w) => w.id === stored)?.id ?? session.workspaces[0]?.id ?? null;
}

type GateState =
  | { status: 'loading' }
  | { status: 'signed_out'; providers: string[]; invited: boolean }
  | { status: 'invite_problem'; message: string; wrongAccount: boolean; email: string; providers: string[] }
  | { status: 'no_workspace'; email: string; providers: string[] }
  | { status: 'setup'; workspace: SessionInfo['workspaces'][number]; userName: string | null }
  | { status: 'ready'; value: AuthContextValue };

function authErrorFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('auth_error');
}

/** The token of an invite link (`/?invite=…`), or null. */
export function inviteTokenFrom(search: string): string | null {
  return new URLSearchParams(search).get('invite')?.trim() || null;
}

/** Drops a used invite from the address bar, so it isn't copied, bookmarked or sent again. */
function clearInviteFromUrl(): void {
  const url = new URL(window.location.href);
  url.searchParams.delete('invite');
  url.searchParams.delete('auth_error');
  window.history.replaceState(window.history.state, '', url);
}

/**
 * Decides how Studio authenticates before it renders:
 * - the server offers no sign-in (self-hosting, local dev): workspace key, as before;
 * - signed in: session mode in the chosen workspace;
 * - opened from an invite link: sign in first, then join that workspace and open it;
 * - signed in, but in no workspace: create or restore one;
 * - otherwise: the sign-in screen, with a "use a workspace key" escape hatch.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<GateState>({ status: 'loading' });

  const load = useCallback(async () => {
    const providers = await fetchProviders();
    const invite = inviteTokenFrom(window.location.search);
    // An invite needs an account, so it wins over a remembered workspace key.
    if (providers.length === 0 || (prefersKeyAuth() && !invite)) {
      if (providers.length > 0) skipLanding();
      preloadEditor();
      setState({ status: 'ready', value: { mode: 'key' } });
      return;
    }
    let session = await fetchSession();
    if (session) {
      skipLanding();
      clearSignInFromUrl();
    } else {
      showLandingAgain();
    }
    if (session && invite) {
      const joined = await acceptInvite(invite);
      if (!joined.ok) {
        setState({
          status: 'invite_problem',
          message: joined.error,
          wrongAccount: joined.code === 'wrong_email',
          email: session.user.email,
          providers,
        });
        return;
      }
      clearInviteFromUrl();
      setPrefersKeyAuth(false);
      enableSessionAuth(joined.workspaceId);
      session = await fetchSession();
    }
    // A page that is already open stays in its workspace, whatever another tab opened since.
    const workspaceId = session ? pickWorkspace(session, getOpenWorkspace() ?? getStoredWorkspace()) : null;
    if (session && !workspaceId) {
      setState({ status: 'no_workspace', email: session.user.email, providers });
      return;
    }
    if (!session || !workspaceId) {
      setState({ status: 'signed_out', providers, invited: invite !== null });
      return;
    }
    // The editor (or setup, then the editor) is next: fetch it while the rest resolves.
    preloadEditor();
    enableSessionAuth(workspaceId);
    const value: AuthContextValue = {
      mode: 'session',
      user: session.user,
      workspaces: session.workspaces,
      workspaceId,
      paidPlans: session.paidPlans,
      switchWorkspace: (id) => {
        openWorkspaceNext(id);
        // Studio's draft, history and live stream belong to one workspace: start fresh.
        window.location.reload();
      },
      refresh: load,
      signOut: async () => {
        await signOut();
        showLandingAgain();
        setState({ status: 'signed_out', providers, invited: false });
      },
    };
    // First sign-in: owners and admins set up the workspace before the editor opens.
    const workspace = session.workspaces.find((w) => w.id === workspaceId);
    if (workspace && workspace.onboarded === false && workspace.role !== 'member') {
      setState({ status: 'setup', workspace, userName: session.user.name });
      return;
    }
    setState({ status: 'ready', value });
  }, []);

  useEffect(() => {
    if (state.status === 'ready') rememberEditor();
  }, [state.status]);

  useEffect(() => {
    void load();
    const onSignedOut = () => void load();
    window.addEventListener(SIGNED_OUT_EVENT, onSignedOut);
    return () => window.removeEventListener(SIGNED_OUT_EVENT, onSignedOut);
  }, [load]);

  const splash = (
    <div className="auth-splash" role="status" aria-live="polite">
      <span className="brand-mark" aria-hidden="true" />
      <span className="sr-only">Loading Kopees Studio…</span>
    </div>
  );
  if (state.status === 'loading') return splash;
  if (state.status === 'no_workspace') {
    const { providers, email } = state;
    return (
      <Suspense fallback={splash}>
        <NoWorkspace email={email} onSignOut={() => void signOut().finally(() => {
          showLandingAgain();
          setState({ status: 'signed_out', providers, invited: false });
        })} />
      </Suspense>
    );
  }
  if (state.status === 'signed_out') {
    return (
      <SignInScreen
        providers={state.providers}
        error={authErrorFromUrl()}
        invited={state.invited}
        onUseKey={() => {
          setPrefersKeyAuth(true);
          skipLanding();
          preloadEditor();
          setState({ status: 'ready', value: { mode: 'key' } });
        }}
      />
    );
  }
  if (state.status === 'invite_problem') {
    const { providers } = state;
    return (
      <InviteProblem
        message={state.message}
        wrongAccount={state.wrongAccount}
        email={state.email}
        onSwitchAccount={() => void signOut().finally(() => setState({ status: 'signed_out', providers, invited: true }))}
        onContinue={() => {
          clearInviteFromUrl();
          setState({ status: 'loading' });
          void load();
        }}
      />
    );
  }
  if (state.status === 'setup') {
    return (
      <WorkspaceSetup
        workspaceId={state.workspace.id}
        initialName={state.workspace.name}
        userName={state.userName}
        named={new URLSearchParams(window.location.search).get('setup') === 'app'}
        onDone={(destination: SetupDestination) => {
          // Reload so Studio opens on the chosen page with the workspace's new name.
          window.location.assign(`/?page=${destination}`);
        }}
      />
    );
  }
  return <AuthContext.Provider value={state.value}>{children}</AuthContext.Provider>;
}
