import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthGate';
import { API_REQUIRES_KEY, promptForWorkspaceKey } from './apiConfig';
import { IconCheck, IconPlus } from './icons';
import { LazyBoundary } from './shell/LazyBoundary';
import type { Route } from './shell/route';

// Loaded when it's opened: most visits never create a workspace.
const NewWorkspaceDialog = lazy(() => import('./NewWorkspaceDialog').then((m) => ({ default: m.NewWorkspaceDialog })));

function initials(name: string | null, email: string): string {
  const source = name?.trim() || email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

interface AccountMenuProps {
  onNavigate: (to: Route) => void;
  /** The sidebar has a menu for each: the workspaces, and the person. The editor has one for both. */
  variant?: 'all' | 'workspace' | 'account';
  /** Only the picture. */
  compact?: boolean;
}

/**
 * Who is signed in, the workspace switcher, settings and sign-out. In workspace-key mode
 * (self-hosting, local dev) it offers settings and changing the key.
 */
export function AccountMenu({ onNavigate, variant = 'all', compact = false }: AccountMenuProps) {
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
      if (e.key !== 'Escape') return;
      setOpen(false);
      rootRef.current?.querySelector('button')?.focus();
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
  const person = session ? (session.user.name ?? session.user.email) : null;
  const label = !session
    ? 'Workspace settings'
    : variant === 'workspace'
      ? `Workspace: ${current?.name ?? ''}`
      : `Account: ${person}${variant === 'all' ? `, workspace ${current?.name ?? ''}` : ''}`;
  const text = variant === 'account' ? (person ?? 'Workspace key') : (current?.name ?? (variant === 'workspace' ? 'Kopees' : null));

  // Without sign-in there is one workspace, so there is nothing to switch.
  if (variant === 'workspace' && !session) {
    return (
      <div className="account-trigger account-static">
        <span className="brand-mark" aria-hidden="true" />
        {compact ? <span className="sr-only">Kopees</span> : <span className="account-ws">Kopees</span>}
      </div>
    );
  }

  return (
    <div className="account-menu" ref={rootRef}>
      <button
        type="button"
        className="account-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        // Where the name is on the button, it is the button's name.
        aria-label={variant === 'all' || compact ? label : undefined}
        title={label}
        onClick={() => setOpen((v) => !v)}
      >
        {variant === 'workspace' ? (
          <span className="brand-mark" aria-hidden="true" />
        ) : session?.user.avatarUrl ? (
          <img src={session.user.avatarUrl} alt="" width={22} height={22} className="account-avatar" />
        ) : (
          <span className="account-avatar account-initials" aria-hidden="true">
            {session ? initials(session.user.name, session.user.email) : 'K'}
          </span>
        )}
        {text && !compact && <span className="account-ws">{text}</span>}
        {variant !== 'all' && !compact && (
          <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true">
            <path d="M2.5 4.5 5 2l2.5 2.5M2.5 7.5 5 10l2.5-2.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>

      {open && (
        <div className="account-popover" role="menu" aria-label="Account">
          {session && (
            <>
              {variant !== 'workspace' && (
                <div className="account-who">
                  <strong>{person}</strong>
                  <span>{session.user.email}</span>
                </div>
              )}
              {variant !== 'account' && (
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
              )}
            </>
          )}
          {variant !== 'workspace' && (
          <div className="account-group">
            <button
              type="button"
              role="menuitem"
              className="account-item"
              onClick={() => {
                setOpen(false);
                onNavigate({ page: 'settings', section: 'account' });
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
                onNavigate({ page: 'keys' });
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
            {session?.admin && (
              <a role="menuitem" className="account-item" href="/?page=admin">
                <span className="account-check" aria-hidden="true" />
                <span className="account-item-label">Server admin</span>
              </a>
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
          )}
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
