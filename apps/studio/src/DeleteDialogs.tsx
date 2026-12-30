import React, { useEffect, useState } from 'react';
import { deleteAccount, deleteWorkspace, fetchDeletionPlan, type AccountDeletionPlan } from './apiConfig';
import { isLive, type Campaign } from './campaigns';
import { HomeDialog } from './HomeDialogs';
import { request } from './request';
import './styles/home-page.css';

/** The last moment something can be restored, such as "December 30, 4:12 PM". */
export const untilLabel = (iso: string, locale?: string, timeZone?: string): string =>
  new Date(iso).toLocaleString(locale, { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone });

export const listNames = (items: Array<{ name: string }>): string =>
  new Intl.ListFormat('en', { type: 'conjunction' }).format(items.map((w) => `“${w.name}”`));

function TypeToConfirm({ label, expected, value, onChange }: { label: string; expected: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="home-field">
      <span>
        Type <strong translate="no">{expected}</strong> to confirm
      </span>
      <input aria-label={label} value={value} autoFocus autoComplete="off" spellCheck={false} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** `live`: campaigns showing a flow now, or null while that's unknown. */
export function deleteWorkspaceWarning(live: number | null): string {
  const apps = 'Its API keys stop working within a minute or two. Apps that use them then show the flow they saved, or the one built into them.';
  if (!live) return apps;
  return `${live === 1 ? '1 campaign is live' : `${live} campaigns are live`}. ${apps}`;
}

export function DeleteWorkspaceDialog({ id, name, onDeleted, onClose }: { id: string; name: string; onDeleted: () => void; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const [live, setLive] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    request('/v1/studio/campaigns', 'GET')
      .then((res) => active && setLive((res as { campaigns: Campaign[] }).campaigns.filter(isLive).length))
      .catch(() => {}); // The warning works without the number.
    return () => {
      active = false;
    };
  }, []);
  return (
    <HomeDialog
      title={`Delete “${name}”?`}
      submitLabel="Delete workspace"
      busyLabel="Deleting…"
      disabled={typed.trim() !== name.trim()}
      onSubmit={async () => {
        const result = await deleteWorkspace(id, typed);
        if (!result.ok) return result.error;
        onDeleted();
        return null;
      }}
      onClose={onClose}
    >
      <p className="modal-sub">{deleteWorkspaceWarning(live)}</p>
      <p className="modal-sub">
        It closes for everyone in it. For 7 days an owner can restore it in Settings → Your account. After that its flows, results and keys are erased for good.
      </p>
      <TypeToConfirm label="Workspace name" expected={name} value={typed} onChange={setTyped} />
    </HomeDialog>
  );
}

/** What the account dialog says before someone confirms. */
export function AccountPlan({ plan }: { plan: AccountDeletionPlan }) {
  if (plan.needsOwner.length > 0) {
    return (
      <p className="home-dialog-error" role="alert">
        You’re the only owner of {listNames(plan.needsOwner)}, and other people are in {plan.needsOwner.length === 1 ? 'it' : 'them'}. First make someone
        else an owner in Settings → Members, or delete {plan.needsOwner.length === 1 ? 'that workspace' : 'those workspaces'}.
      </p>
    );
  }
  return (
    <>
      <p className="modal-sub">Your name, email and sign-in are deleted right away. This can’t be undone.</p>
      {plan.deletes.length > 0 && (
        <p className="modal-sub">
          You’re the only person in {listNames(plan.deletes)}, so {plan.deletes.length === 1 ? 'it’s' : 'they’re'} erased too, with all flows, results and
          keys. Apps that use {plan.deletes.length === 1 ? 'it' : 'them'} then show the flow they saved, or the one built into them.
        </p>
      )}
      {plan.restorable.length > 0 && <p className="modal-sub">You also can’t restore {listNames(plan.restorable)} anymore.</p>}
    </>
  );
}

export function DeleteAccountDialog({ email, onClose }: { email: string; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const [plan, setPlan] = useState<AccountDeletionPlan | { error: string } | null>(null);
  useEffect(() => {
    let active = true;
    void fetchDeletionPlan().then((result) => active && setPlan(result.ok ? result : { error: result.error }));
    return () => {
      active = false;
    };
  }, []);
  const ready = plan !== null && !('error' in plan) && plan.needsOwner.length === 0;
  return (
    <HomeDialog
      title="Delete your account?"
      submitLabel="Delete account"
      busyLabel="Deleting…"
      disabled={!ready || typed.trim().toLowerCase() !== email.toLowerCase()}
      onSubmit={async () => {
        const result = await deleteAccount(typed);
        if (!result.ok) return result.error;
        window.location.assign('/');
        return null;
      }}
      onClose={onClose}
    >
      {plan === null && (
        <p className="modal-sub" role="status">
          Checking your workspaces…
        </p>
      )}
      {plan && 'error' in plan && (
        <p className="home-dialog-error" role="alert">
          {plan.error}
        </p>
      )}
      {plan && !('error' in plan) && <AccountPlan plan={plan} />}
      {ready && <TypeToConfirm label="Your email" expected={email} value={typed} onChange={setTyped} />}
    </HomeDialog>
  );
}
