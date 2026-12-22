import React, { useEffect, useId, useState } from 'react';
import { createInvite, fetchInvites, revokeInvite, type InviteRole, type PendingInvite } from '../apiConfig';
import { IconCopy } from '../icons';

const ROLE_LABEL: Record<InviteRole, string> = { admin: 'Admin', member: 'Member' };

/** "expires in 3 days", or "expires today" in the last hours. */
export function inviteExpiry(expiresAt: string, now = Date.now()): string {
  const days = Math.round((Date.parse(expiresAt) - now) / 86_400_000);
  if (!Number.isFinite(days) || days < 1) return 'expires today';
  return `expires in ${days} day${days === 1 ? '' : 's'}`;
}

export type InviteNotice = { kind: 'sent'; email: string } | { kind: 'link'; email: string; link: string };

/** What happened to the invite just created: emailed, or a link to pass on. */
export function InviteResult({ notice, copied, onCopy }: { notice: InviteNotice; copied: boolean; onCopy: () => void }) {
  if (notice.kind === 'sent') return <p className="share-empty">Invite sent to {notice.email}.</p>;
  return (
    <div className="invite-link">
      <p className="share-empty">
        Send this link to {notice.email}. It works once, only for that address, and isn't shown again.
      </p>
      <button type="button" className="ghost-btn publish-copy" onClick={onCopy}>
        <IconCopy size={12} />
        <span aria-live="polite">{copied ? 'Copied' : 'Copy invite link'}</span>
      </button>
    </div>
  );
}

export function PendingInvites({
  invites,
  busyId,
  onRevoke,
  now,
}: {
  invites: PendingInvite[];
  busyId: string | null;
  onRevoke: (invite: PendingInvite) => void;
  now?: number;
}) {
  if (invites.length === 0) return null;
  return (
    <div className="share-members">
      <span className="account-group-label">Pending invites</span>
      <ul aria-label="Pending invites">
        {invites.map((invite) => (
          <li key={invite.id} className="share-member invite-row">
            <span className="share-member-who">
              <strong title={invite.email}>{invite.email}</strong>
              <span>
                {ROLE_LABEL[invite.role]}, {inviteExpiry(invite.expiresAt, now)}
              </span>
            </span>
            <button
              type="button"
              className="ghost-btn"
              aria-label={`Revoke the invite for ${invite.email}`}
              disabled={busyId === invite.id}
              onClick={() => onRevoke(invite)}
            >
              Revoke
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Invite form and pending invites, for the workspace's owners and admins (Share popover). */
export function InvitePeople({ workspaceId }: { workspaceId: string }) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InviteRole>('member');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<InviteNotice | null>(null);
  const [copied, setCopied] = useState(false);
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchInvites(workspaceId).then((result) => {
      if (cancelled) return;
      if (result.ok) setInvites(result.invites);
      else setError(result.error);
    });
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setError(null);
    setNotice(null);
    setCopied(false);
    const result = await createInvite(workspaceId, email.trim(), role);
    setSending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const { invite, link } = result;
    setEmail('');
    // A new invite replaces the address's earlier one.
    setInvites((list) => [invite, ...list.filter((i) => i.email !== invite.email)]);
    setNotice(link ? { kind: 'link', email: invite.email, link } : { kind: 'sent', email: invite.email });
  };

  const copy = async () => {
    if (notice?.kind !== 'link') return;
    try {
      await navigator.clipboard.writeText(notice.link);
      setCopied(true);
    } catch {
      setError("Couldn't copy the link. Allow clipboard access and try again.");
    }
  };

  const revoke = async (invite: PendingInvite) => {
    setBusyId(invite.id);
    setError(null);
    const result = await revokeInvite(workspaceId, invite.id);
    setBusyId(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setInvites((list) => list.filter((i) => i.id !== invite.id));
    // Its link is dead now, so stop offering it.
    setNotice((n) => (n?.email === invite.email ? null : n));
  };

  return (
    <>
      <form className="invite-form" onSubmit={(e) => void submit(e)}>
        <label className="account-group-label" htmlFor={`${id}-email`}>
          Invite by email
        </label>
        <div className="invite-fields">
          <input
            id={`${id}-email`}
            type="email"
            required
            maxLength={254}
            autoComplete="off"
            placeholder="name@company.com"
            value={email}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(e) => setEmail(e.target.value)}
          />
          <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as InviteRole)}>
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
          <button type="submit" className="ghost-btn invite-submit" disabled={sending}>
            {sending ? 'Inviting…' : 'Invite'}
          </button>
        </div>
        {error && (
          <p id={`${id}-error`} className="invite-error" role="alert">
            {error}
          </p>
        )}
        <div role="status">{notice && <InviteResult notice={notice} copied={copied} onCopy={() => void copy()} />}</div>
      </form>
      <PendingInvites invites={invites} busyId={busyId} onRevoke={(i) => void revoke(i)} />
    </>
  );
}
