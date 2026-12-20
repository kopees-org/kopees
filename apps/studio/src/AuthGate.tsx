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
import { SignInScreen } from './SignInScreen';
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
      setState({ status: 'ready', value: { mode: 'key' } });
      return;
    }
    const session = await fetchSession();
    const workspaceId = session ? pickWorkspace(session, getStoredWorkspace()) : null;
    if (!session || !workspaceId) {
      setState({ status: 'signed_out', providers });
      return;
    }
    enableSessionAuth(workspaceId);
    setState({
      status: 'ready',
      value: {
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
      },
    });
  }, []);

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
          setState({ status: 'ready', value: { mode: 'key' } });
        }}
      />
    );
  }
  return <AuthContext.Provider value={state.value}>{children}</AuthContext.Provider>;
}
