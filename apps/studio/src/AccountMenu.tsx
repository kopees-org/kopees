import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthGate';
import { API_REQUIRES_KEY, promptForWorkspaceKey } from './apiConfig';
import { IconCheck, IconPlus } from './icons';
import type { SettingsSection } from './settingsSections';
import { LazyBoundary } from './shell/LazyBoundary';

// Loaded when it's opened: most visits never create a workspace.
const NewWorkspaceDialog = lazy(() => import('./NewWorkspaceDialog').then((m) => ({ default: m.NewWorkspaceDialog })));

function initials(name: string | null, email: string): string {
  const source = name?.trim() || email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

/**
 * Top-right account menu: who is signed in, the workspace switcher, settings and sign-out.
 * In workspace-key mode (self-hosting, local dev) it offers settings and changing the key.
 */
export function AccountMenu({ onOpenSettings }: { onOpenSettings: (section?: SettingsSection) => void }) {
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const session = auth.mode === 'session' ? auth : null;
  const current = session?.workspaces.find((w) => w.id === session.workspaceId);
  const label = session ? `Account: ${session.user.name ?? session.user.email}, workspace ${current?.name ?? ''}` : 'Workspace settings';

  return (
    <div className="account-menu" ref={rootRef}>
      <button
        type="button"
        className="account-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((v) => !v)}
      >
        {session?.user.avatarUrl ? (
          <img src={session.user.avatarUrl} alt="" width={22} height={22} className="account-avatar" />
        ) : (
          <span className="account-avatar account-initials" aria-hidden="true">
            {session ? initials(session.user.name, session.user.email) : 'K'}
          </span>
        )}
        {current && <span className="account-ws">{current.name}</span>}
      </button>

      {open && (
        <div className="account-popover" role="menu" aria-label="Account">
          {session && (
            <>
              <div className="account-who">
                <strong>{session.user.name ?? session.user.email}</strong>
                <span>{session.user.email}</span>
              </div>
              <div className="account-group" role="group" aria-label="Workspaces">
                <span className="account-group-label">Workspaces</span>
                {session.workspaces.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={w.id === session.workspaceId}
                    className="account-item"
                    onClick={() => {
                      setOpen(false);
                      if (w.id !== session.workspaceId) session.switchWorkspace(w.id);
                    }}
                  >
                    <span className="account-check" aria-hidden="true">
                      {w.id === session.workspaceId && <IconCheck size={12} />}
                    </span>
                    <span className="account-item-label">{w.name}</span>
                    <span className="account-role">{w.role}</span>
                  </button>
                ))}
                <button
                  type="button"
                  role="menuitem"
                  className="account-item"
                  onClick={() => {
                    setOpen(false);
                    setCreating(true);
                  }}
                >
                  <span className="account-check" aria-hidden="true">
                    <IconPlus size={12} />
                  </span>
                  <span className="account-item-label">New workspace…</span>
                </button>
              </div>
            </>
          )}
          <div className="account-group">
            <button
              type="button"
              role="menuitem"
              className="account-item"
              onClick={() => {
                setOpen(false);
                onOpenSettings();
              }}
            >
              <span className="account-check" aria-hidden="true" />
              <span className="account-item-label">Settings</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="account-item"
              onClick={() => {
                setOpen(false);
                onOpenSettings('keys');
              }}
            >
              <span className="account-check" aria-hidden="true" />
              <span className="account-item-label">API keys</span>
            </button>
            {!session && API_REQUIRES_KEY && (
              <button
                type="button"
                role="menuitem"
                className="account-item"
                onClick={() => {
                  setOpen(false);
                  promptForWorkspaceKey('Enter your Kopees workspace key:');
                }}
              >
                <span className="account-check" aria-hidden="true" />
                <span className="account-item-label">Change workspace key…</span>
              </button>
            )}
            {session && (
              <button
                type="button"
                role="menuitem"
                className="account-item"
                onClick={() => {
                  setOpen(false);
                  void session.signOut();
                }}
              >
                <span className="account-check" aria-hidden="true" />
                <span className="account-item-label">Sign out</span>
              </button>
            )}
          </div>
        </div>
      )}
      {creating && (
        <LazyBoundary label="New workspace">
          <Suspense fallback={null}>
            <NewWorkspaceDialog onClose={() => setCreating(false)} />
          </Suspense>
        </LazyBoundary>
      )}
    </div>
  );
}
