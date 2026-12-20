import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  SIGNED_OUT_EVENT,
  enableSessionAuth,
  fetchProviders,
  fetchSession,
  getStoredWorkspace,
  prefersKeyAuth,
  setPrefersKeyAuth,
  signOut,
  type SessionInfo,
} from './apiConfig';
import { preloadEditor, rememberEditor } from './editorChunk';
import { SignInScreen } from './SignInScreen';
import { WorkspaceSetup, type SetupDestination } from './WorkspaceSetup';
import './auth.css';

export type AuthContextValue =
  | { mode: 'key' }
  | {
      mode: 'session';
      user: SessionInfo['user'];
      workspaces: SessionInfo['workspaces'];
      workspaceId: string;
      switchWorkspace: (id: string) => void;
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
  | { status: 'signed_out'; providers: string[] }
  | { status: 'setup'; workspace: SessionInfo['workspaces'][number]; userName: string | null }
  | { status: 'ready'; value: AuthContextValue };

function authErrorFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('auth_error');
}

/**
 * Decides how Studio authenticates before it renders:
 * - the server offers no sign-in (self-hosting, local dev): workspace key, as before;
 * - signed in: session mode in the chosen workspace;
 * - otherwise: the sign-in screen, with a "use a workspace key" escape hatch.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<GateState>({ status: 'loading' });

  const load = useCallback(async () => {
    const providers = await fetchProviders();
    if (providers.length === 0 || prefersKeyAuth()) {
      preloadEditor();
      setState({ status: 'ready', value: { mode: 'key' } });
      return;
    }
    const session = await fetchSession();
    const workspaceId = session ? pickWorkspace(session, getStoredWorkspace()) : null;
    if (!session || !workspaceId) {
      setState({ status: 'signed_out', providers });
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
      switchWorkspace: (id) => {
        enableSessionAuth(id);
        // Studio's draft, history and live stream belong to one workspace: start fresh.
        window.location.reload();
      },
      signOut: async () => {
        await signOut();
        setState({ status: 'signed_out', providers });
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

  if (state.status === 'loading') {
    return (
      <div className="auth-splash" role="status" aria-live="polite">
        <span className="brand-mark" aria-hidden="true" />
        <span className="sr-only">Loading Kopees Studio…</span>
      </div>
    );
  }
  if (state.status === 'signed_out') {
    return (
      <SignInScreen
        providers={state.providers}
        error={authErrorFromUrl()}
        onUseKey={() => {
          setPrefersKeyAuth(true);
          preloadEditor();
          setState({ status: 'ready', value: { mode: 'key' } });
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
        onDone={(destination: SetupDestination) => {
          // Reload so Studio opens on the chosen page with the workspace's new name.
          window.location.assign(`/?page=${destination}`);
        }}
      />
    );
  }
  return <AuthContext.Provider value={state.value}>{children}</AuthContext.Provider>;
}
