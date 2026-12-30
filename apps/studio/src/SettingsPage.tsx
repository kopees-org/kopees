import React, { useCallback, useEffect, useState } from 'react';
import { REGION_LABELS } from './RegionChoice';
import { useAuth, type AuthContextValue } from './AuthGate';
import { BillingSettings } from './BillingSettings';
import { fetchAgentMemory, fetchAgentStatus, forgetAgentMemory, type AgentStatus } from './agent/agentClient';
import {
  API_REQUIRES_KEY,
  changeMemberRole,
  fetchDeletionPlan,
  fetchMembers,
  promptForWorkspaceKey,
  deletePerson,
  deleteRawEvents,
  type DeletedPerson,
  removeMember,
  restoreWorkspace,
  updateWorkspace,
  type AccountDeletionPlan,
  type WorkspaceMember,
} from './apiConfig';
import { DeleteAccountDialog, DeleteWorkspaceDialog, untilLabel } from './DeleteDialogs';
import { HomeDialog } from './HomeDialogs';
import { NewWorkspaceDialog } from './NewWorkspaceDialog';
import { PageTitle } from './shell/PageTitle';
import { InvitePeople } from './shell/InvitePeople';
import { Group, Row } from './SettingsRow';
import { SETTINGS_SECTIONS, assignableRoles, type SettingsSection } from './settingsSections';
import './styles/home-page.css';
import './styles/settings-page.css';

type Session = Extract<AuthContextValue, { mode: 'session' }>;
type Role = WorkspaceMember['role'];
const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', admin: 'Admin', member: 'Member' };

interface SettingsPageProps {
  section: SettingsSection;
}

const NoSignIn = ({ what }: { what: string }) => (
  <Row label="This server runs without sign-in" hint={`Everyone with the workspace key works in the same workspace, so ${what}.`} />
);

export function SettingsPage({ section }: SettingsPageProps) {
  const auth = useAuth();
  const session = auth.mode === 'session' ? auth : null;
  const workspace = session?.workspaces.find((w) => w.id === session.workspaceId);
  const owner = workspace?.role === 'owner';
  const plans = session?.paidPlans;
  // Where plans are sold, Billing shows what's used.
  const shown = section === 'usage' && plans ? 'billing' : section;
  return (
    <main id="studio-main" className="home-page">
      <section className="home-main" aria-labelledby="settings-title">
        <div className="settings-body">
          <PageTitle id="settings-title">{SETTINGS_SECTIONS[shown]}</PageTitle>
          {shown === 'account' && <Account session={session} />}
          {shown === 'general' && (
            <>
              {session && workspace && (
                <Group>
                  <WorkspaceName key={workspace.id} session={session} workspace={workspace} />
                  {workspace.region && (
                    <Row label="Data location" hint={`${REGION_LABELS[workspace.region].hint}. Names and emails of members are stored separately.`}>
                      <span>{REGION_LABELS[workspace.region].label}</span>
                    </Row>
                  )}
                </Group>
              )}
              <Group title="AI agent">
                <AgentMemory />
              </Group>
              {session && (
                <Group title="More workspaces">
                  <NewWorkspace />
                </Group>
              )}
              {session && workspace && (
                <Group title="Leave or delete">
                  <LeaveWorkspace session={session} name={workspace.name} />
                  <DeleteWorkspace session={session} name={workspace.name} allowed={owner} />
                </Group>
              )}
            </>
          )}
          {shown === 'members' &&
            (session && workspace ? (
              <Members key={workspace.id} session={session} role={workspace.role} />
            ) : (
              <Group>
                <NoSignIn what="there are no members to manage" />
              </Group>
            ))}
          {shown === 'billing' &&
            (plans ? (
              <BillingSettings key={session.workspaceId} />
            ) : (
              <Group>
                <Row label="No paid plans on this server" hint="Everything is included, without limits from a plan." />
              </Group>
            ))}
          {shown === 'usage' && <Usage />}
          {shown === 'privacy' && (
            <Group hint="An owner can delete what people did and answered in your flows. Totals in Analytics stay.">
              <DeletePerson allowed={!session || owner} />
              <DeleteRawEvents allowed={!session || owner} name={workspace?.name ?? null} />
            </Group>
          )}
        </div>
      </section>
    </main>
  );
}

function Account({ session }: { session: Session | null }) {
  if (!session) {
    return (
      <Group>
        <NoSignIn what="there are no accounts" />
        {API_REQUIRES_KEY && (
          <Row label="Workspace key" hint="Kept in this browser.">
            <button type="button" className="ghost-btn" onClick={() => promptForWorkspaceKey('Enter your Kopees workspace key:')}>
              Change key
            </button>
          </Row>
        )}
      </Group>
    );
  }
  return (
    <>
      <Group hint="Your name and picture come from the Google or GitHub account you sign in with.">
        <Row label={session.user.name ?? session.user.email} hint={session.user.name ? session.user.email : undefined}>
          <button type="button" className="ghost-btn" onClick={() => void session.signOut()}>
            Sign out
          </button>
        </Row>
      </Group>
      <DeletedWorkspaces session={session} />
      <Group>
        <DeleteAccount email={session.user.email} />
      </Group>
    </>
  );
}

function DeletedWorkspaces({ session }: { session: Session }) {
  const [deleted, setDeleted] = useState<AccountDeletionPlan['restorable']>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void fetchDeletionPlan().then((plan) => plan.ok && setDeleted(plan.restorable));
  }, []);
  if (deleted.length === 0) return null;
  return (
    <Group title="Deleted workspaces">
      {deleted.map((w) => (
        <Row key={w.id} label={`“${w.name}” was deleted`} hint={`You can restore it with everything in it until ${untilLabel(w.eraseAt)}. Then it’s erased.`}>
          <button
            type="button"
            className="ghost-btn"
            aria-label={`Restore ${w.name}`}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setProblem(null);
              const result = await restoreWorkspace(w.id);
              if (result.ok) return session.switchWorkspace(w.id);
              setProblem(result.error);
              setBusy(false);
            }}
          >
            Restore
          </button>
        </Row>
      ))}
      {problem && (
        <p className="home-dialog-error" role="alert">
          {problem}
        </p>
      )}
    </Group>
  );
}

function DeleteAccount({ email }: { email: string }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <Row label="Delete your account" hint="Also deletes the workspaces that only you are in.">
        <button type="button" className="danger-btn" onClick={() => setConfirming(true)}>
          Delete account
        </button>
      </Row>
      {confirming && <DeleteAccountDialog email={email} onClose={() => setConfirming(false)} />}
    </>
  );
}

function WorkspaceName({ session, workspace }: { session: Session; workspace: Session['workspaces'][number] }) {
  const [name, setName] = useState(workspace.name);
  const [status, setStatus] = useState<{ kind: 'idle' | 'saving' | 'saved' } | { kind: 'error'; message: string }>({ kind: 'idle' });
  if (workspace.role === 'member') return <Row label={workspace.name} hint="Owners and admins can rename this workspace." />;
  const next = name.trim();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setStatus({ kind: 'saving' });
        const result = await updateWorkspace(workspace.id, { name: next });
        if (!result.ok) return setStatus({ kind: 'error', message: result.error });
        await session.refresh();
        setStatus({ kind: 'saved' });
      }}
    >
      <Row label="Workspace name" hint="Everyone in the workspace sees it.">
        <input
          aria-label="Workspace name"
          className="keys-input"
          maxLength={80}
          autoComplete="off"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setStatus({ kind: 'idle' });
          }}
        />
        <button type="submit" className="ghost-btn" disabled={!next || next === workspace.name || status.kind === 'saving'}>
          {status.kind === 'saving' ? 'Saving…' : 'Save'}
        </button>
      </Row>
      <p role="status" className="settings-status">
        {status.kind === 'saved' && 'Saved.'}
        {status.kind === 'error' && <span className="home-dialog-error">{status.message}</span>}
      </p>
    </form>
  );
}

function NewWorkspace() {
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Row label="Create another workspace" hint="For another app or brand, with its own flows, results, keys and members.">
        <button type="button" className="ghost-btn" onClick={() => setCreating(true)}>
          New workspace
        </button>
      </Row>
      {creating && <NewWorkspaceDialog onClose={() => setCreating(false)} />}
    </>
  );
}

function AgentMemory() {
  const [count, setCount] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const load = useCallback(async () => setCount((await fetchAgentMemory()).length), []);
  useEffect(() => void load(), [load]);
  return (
    <>
      <Row
        label="What the AI agent remembers"
        hint={
          count === null
            ? 'Loading…'
            : count === 0
              ? 'Nothing. The agent keeps notes about your product here when they help.'
              : `${count} ${count === 1 ? 'note' : 'notes'} about this workspace. You can read them in the agent panel.`
        }
      >
        {count ? (
          <button type="button" className="ghost-btn" onClick={() => setConfirming(true)}>
            Clear
          </button>
        ) : null}
      </Row>
      {confirming && (
        <HomeDialog
          title="Clear the agent’s memory?"
          submitLabel="Clear memory"
          busyLabel="Clearing…"
          onSubmit={async () => {
            if (!(await forgetAgentMemory())) return 'Couldn’t clear the memory. Try again.';
            await load();
            return null;
          }}
          onClose={() => setConfirming(false)}
        >
          <p className="modal-sub">The agent forgets everything it noted about this workspace, for everyone in it. This can’t be undone.</p>
        </HomeDialog>
      )}
    </>
  );
}

function Members({ session, role }: { session: Session; role: Role }) {
  const { workspaceId, user } = session;
  const [members, setMembers] = useState<WorkspaceMember[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<WorkspaceMember | null>(null);

  const load = useCallback(async () => {
    const result = await fetchMembers(workspaceId);
    if (result.ok) setMembers(result.members);
    else setProblem(result.error);
  }, [workspaceId]);
  useEffect(() => void load(), [load]);

  const changeRole = async (member: WorkspaceMember, next: Role) => {
    setBusy(true);
    setProblem(null);
    const result = await changeMemberRole(workspaceId, member.userId, next);
    if (!result.ok) setProblem(result.error);
    await load();
    // What this page offers depends on your own role.
    if (result.ok && member.userId === user.id) await session.refresh();
    setBusy(false);
  };

  return (
    <>
      {role !== 'member' && (
        <Group>
          <div className="settings-invite">
            <InvitePeople workspaceId={workspaceId} />
          </div>
        </Group>
      )}
      {problem && (
        <p className="home-dialog-error" role="alert">
          {problem}
        </p>
      )}
      {!members && !problem && <p className="modal-sub">Loading members…</p>}
      {members && (
        <Group title={`${members.length} ${members.length === 1 ? 'person' : 'people'}`}>
          <MemberList members={members} me={user.id} role={role} busy={busy} onRole={changeRole} onRemove={setRemoving} />
        </Group>
      )}
      {removing && (
        <HomeDialog
          title={`Remove ${removing.name ?? removing.email}?`}
          submitLabel="Remove"
          busyLabel="Removing…"
          onSubmit={async () => {
            const result = await removeMember(workspaceId, removing.userId);
            if (!result.ok) return result.error;
            await load();
            return null;
          }}
          onClose={() => setRemoving(null)}
        >
          <p className="modal-sub">
            Within a minute they can’t open or change this workspace. API keys they made keep working, so revoke the ones they shouldn’t have.
          </p>
        </HomeDialog>
      )}
    </>
  );
}

export function MemberList({
  members,
  me,
  role,
  busy = false,
  onRole,
  onRemove,
}: {
  members: WorkspaceMember[];
  me: string;
  /** The viewer's role. */
  role: Role;
  busy?: boolean;
  onRole: (member: WorkspaceMember, role: Role) => void;
  onRemove: (member: WorkspaceMember) => void;
}) {
  return (
    <ul className="settings-members" aria-label="Members">
      {members.map((m) => {
        const who = m.name ?? m.email;
        const roles = assignableRoles(role, m.role);
        return (
          <li key={m.userId}>
            <Row label={m.userId === me ? `${who} (you)` : who} hint={m.name ? m.email : undefined}>
              {roles.length > 0 ? (
                <select
                  className="keys-input"
                  aria-label={`Role of ${who}`}
                  value={m.role}
                  disabled={busy}
                  onChange={(e) => onRole(m, e.target.value as Role)}
                >
                  {roles.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </option>
                  ))}
                </select>
              ) : (
                <span>{ROLE_LABEL[m.role]}</span>
              )}
              {roles.length > 0 && m.userId !== me && (
                <button type="button" className="ghost-btn" aria-label={`Remove ${who}`} disabled={busy} onClick={() => onRemove(m)}>
                  Remove
                </button>
              )}
            </Row>
          </li>
        );
      })}
    </ul>
  );
}

function Usage() {
  const [agent, setAgent] = useState<AgentStatus | null | 'loading'>('loading');
  useEffect(() => {
    let active = true;
    void fetchAgentStatus()
      .catch(() => null)
      .then((status) => active && setAgent(status));
    return () => {
      active = false;
    };
  }, []);
  return (
    <Group>
      <AgentUsage status={agent} />
    </Group>
  );
}

export function AgentUsage({ status }: { status: AgentStatus | null | 'loading' }) {
  const monthly = status !== 'loading' && status?.period === 'month';
  const label = `AI agent replies ${monthly ? 'this month' : 'today'}`;
  if (status === 'loading') return <Row label={label} hint="Loading…" />;
  if (!status) return <Row label={label} hint="Couldn’t load the usage. Open this page again to retry." />;
  if (!status.enabled) return <Row label={label} hint="The AI agent is off on this server." />;
  const { used = 0, limit = 0 } = status;
  return (
    <Row label={label} hint={`Shared by everyone in the workspace. ${monthly ? 'The count starts over on the first of the month.' : 'The count starts over at midnight UTC.'}`}>
      <meter min={0} max={limit} value={used} aria-label={label} />
      <span className="settings-number">
        {used} of {limit}
      </span>
    </Row>
  );
}

/** What happened, without repeating the id. */
export function deletedPersonMessage({ found, pendingUntil }: DeletedPerson, locale?: string): string {
  const until = pendingUntil && new Date(pendingUntil).toLocaleDateString(locale, { month: 'long', day: 'numeric' });
  if (!found) {
    const none = 'Nothing recent was stored under this id. Check that it’s exactly the id your app sends, including capital letters.';
    return until ? `${none} If older events have it, they’re gone by ${until}.` : none;
  }
  return until ? `Deleted. Copies in the archive are gone by ${until}.` : 'Deleted.';
}

function DeletePerson({ allowed }: { allowed: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [userId, setUserId] = useState('');
  const [result, setResult] = useState<DeletedPerson | null>(null);
  const id = userId.trim();
  return (
    <>
      <Row
        label="Delete one person’s data"
        hint={allowed ? 'When someone who uses your app asks you to delete what you know about them.' : 'Only an owner can delete a person’s data.'}
      >
        {allowed && (
          <button
            type="button"
            className="danger-btn"
            onClick={() => {
              setUserId('');
              setResult(null);
              setConfirming(true);
            }}
          >
            Delete a person
          </button>
        )}
      </Row>
      <p role="status" className="settings-status">
        {result && deletedPersonMessage(result)}
      </p>
      {confirming && (
        <HomeDialog
          title="Delete one person’s data?"
          submitLabel="Delete data"
          busyLabel="Deleting…"
          disabled={!id}
          onSubmit={async () => {
            const deleted = await deletePerson(id);
            if (!deleted.ok) return deleted.error;
            setResult(deleted);
            return null;
          }}
          onClose={() => setConfirming(false)}
        >
          <label className="home-field">
            <span>
              User id, the <code>userId</code> your app gives Kopees
            </span>
            <input value={userId} maxLength={128} autoFocus autoComplete="off" spellCheck={false} onChange={(e) => setUserId(e.target.value)} />
          </label>
          <p className="modal-sub">
            This deletes what they did and answered in your flows, and can’t be undone. The totals in Analytics stay. If they use your app again, new events
            are stored, so delete them in your app first.
          </p>
        </HomeDialog>
      )}
    </>
  );
}

function DeleteRawEvents({ allowed, name }: { allowed: boolean; name: string | null }) {
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <>
      <Row
        label="Delete raw events"
        hint={
          allowed
            ? 'What each person did in your flows, for everyone at once.'
            : 'Only an owner can delete the events apps sent.'
        }
      >
        {allowed && (
          <button type="button" className="danger-btn" onClick={() => setConfirming(true)}>
            Delete events
          </button>
        )}
      </Row>
      <p role="status" className="settings-status">
        {done && 'Raw events deleted.'}
      </p>
      {confirming && (
        <HomeDialog
          title={name ? `Delete the raw events of “${name}”?` : 'Delete all raw events?'}
          submitLabel="Delete events"
          busyLabel="Deleting…"
          onSubmit={async () => {
            const result = await deleteRawEvents();
            if (!result.ok) return result.error;
            setDone(true);
            return null;
          }}
          onClose={() => setConfirming(false)}
        >
          <p className="modal-sub">
            This can’t be undone. Your flows and the totals in Analytics stay. People who come back count once more, and events sent in the last few
            minutes may still arrive.
          </p>
        </HomeDialog>
      )}
    </>
  );
}

function LeaveWorkspace({ session, name }: { session: Session; name: string }) {
  const [confirming, setConfirming] = useState(false);
  const other = session.workspaces.find((w) => w.id !== session.workspaceId);
  return (
    <>
      <Row
        label="Leave this workspace"
        hint={
          other
            ? 'You lose access to its flows, results and keys. Someone has to invite you to come back.'
            : 'This is your only workspace, so you can’t leave it.'
        }
      >
        {other && (
          <button type="button" className="danger-btn" onClick={() => setConfirming(true)}>
            Leave
          </button>
        )}
      </Row>
      {confirming && other && (
        <HomeDialog
          title={`Leave “${name}”?`}
          submitLabel="Leave workspace"
          busyLabel="Leaving…"
          onSubmit={async () => {
            const result = await removeMember(session.workspaceId, session.user.id);
            if (!result.ok) return result.error;
            session.switchWorkspace(other.id);
            return null;
          }}
          onClose={() => setConfirming(false)}
        >
          <p className="modal-sub">Studio opens “{other.name}” next.</p>
        </HomeDialog>
      )}
    </>
  );
}

function DeleteWorkspace({ session, name, allowed }: { session: Session; name: string; allowed: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const other = session.workspaces.find((w) => w.id !== session.workspaceId);
  const hint = !allowed
    ? 'Only an owner can delete it.'
    : other
      ? 'Stops its flows in live apps. You can restore it for 7 days.'
      : 'This is your only workspace. Create another one first, or delete your account.';
  return (
    <>
      <Row label="Delete this workspace" hint={hint}>
        {allowed && other && (
          <button type="button" className="danger-btn" onClick={() => setConfirming(true)}>
            Delete workspace
          </button>
        )}
      </Row>
      {confirming && other && (
        <DeleteWorkspaceDialog
          id={session.workspaceId}
          name={name}
          onDeleted={() => session.switchWorkspace(other.id)}
          onClose={() => setConfirming(false)}
        />
      )}
    </>
  );
}
