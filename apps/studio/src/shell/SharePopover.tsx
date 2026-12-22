import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../AuthGate';
import { fetchMembers, type WorkspaceMember } from '../apiConfig';
import { IconCopy } from '../icons';
import { InvitePeople } from './InvitePeople';

const ROLE_LABEL: Record<WorkspaceMember['role'], string> = { owner: 'Owner', admin: 'Admin', member: 'Member' };

function initials(name: string | null, email: string): string {
  const parts = (name?.trim() || email).split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

type MembersState = { status: 'loading' } | { status: 'ok'; members: WorkspaceMember[] } | { status: 'error'; message: string };

/**
 * Share popover (DESIGN.md → Studio UX v2 → Popovers): who is in this workspace, and a link
 * to the flow. Owners and admins also invite people by email and see pending invites.
 * Without sign-in (self-hosting with a workspace key) there is no member list to show.
 */
export function SharePopover({ initialOpen = false }: { initialOpen?: boolean } = {}) {
  const auth = useAuth();
  const [open, setOpen] = useState(initialOpen);
  const [copied, setCopied] = useState(false);
  const [members, setMembers] = useState<MembersState>({ status: 'loading' });
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const copyRef = useRef<HTMLButtonElement>(null);

  const session = auth.mode === 'session' ? auth : null;
  const workspaceId = session?.workspaceId ?? null;
  const workspace = session?.workspaces.find((w) => w.id === workspaceId);
  const workspaceName = workspace?.name ?? null;
  const canInvite = workspace !== undefined && workspace.role !== 'member';

  const close = (refocus: boolean) => {
    setOpen(false);
    setCopied(false);
    if (refocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    copyRef.current?.focus();
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(true);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !workspaceId) return;
    let cancelled = false;
    setMembers({ status: 'loading' });
    void fetchMembers(workspaceId).then((result) => {
      if (cancelled) return;
      setMembers(result.ok ? { status: 'ok', members: result.members } : { status: 'error', message: result.error });
    });
    return () => {
      cancelled = true;
    };
  }, [open, workspaceId]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="share-popover-root" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="ghost-btn share-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? close(false) : setOpen(true))}
      >
        Share
      </button>

      {open && (
        <div className="shell-popover share-popover" role="dialog" aria-label="Share">
          <div className="publish-popover-head">
            <span className="publish-popover-title">Share</span>
            {workspaceName && <span className="share-ws">{workspaceName}</span>}
          </div>

          {workspaceId && canInvite && <InvitePeople key={workspaceId} workspaceId={workspaceId} />}

          {session ? (
            <div className="share-members" aria-busy={members.status === 'loading'}>
              <span className="account-group-label">People in this workspace</span>
              {members.status === 'loading' && <p className="share-empty">Loading…</p>}
              {members.status === 'error' && (
                <p className="share-empty" role="alert">
                  {members.message}
                </p>
              )}
              {members.status === 'ok' && (
                <ul aria-label="Members">
                  {members.members.map((m) => {
                    const you = m.userId === session.user.id;
                    return (
                      <li key={m.userId} className="share-member">
                        {m.avatarUrl ? (
                          <img src={m.avatarUrl} alt="" width={24} height={24} className="account-avatar" />
                        ) : (
                          <span className="account-avatar account-initials" aria-hidden="true">
                            {initials(m.name, m.email)}
                          </span>
                        )}
                        <span className="share-member-who">
                          <strong>
                            {m.name ?? m.email}
                            {you && <span className="share-you"> (you)</span>}
                          </strong>
                          {m.name && <span>{m.email}</span>}
                        </span>
                        <span className="share-role">{ROLE_LABEL[m.role]}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            <p className="share-empty">
              This server runs without sign-in. Everyone with the workspace key works in this same workspace.
            </p>
          )}

          <div className="publish-actions">
            <button ref={copyRef} type="button" className="ghost-btn publish-copy" onClick={() => void copyLink()}>
              <IconCopy size={12} />
              <span aria-live="polite">{copied ? 'Copied' : 'Copy Studio link'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
