/**
 * Deleting workspaces and accounts.
 *
 * Deleting a workspace closes it: nobody can open it and its keys stop working. It can be
 * restored for a week. After that `eraseDueWorkspaces`, which runs every hour, erases it.
 */
const DAY_MS = 24 * 60 * 60_000;

/** How long an owner can change their mind. */
export const RESTORE_WINDOW_MS = 7 * DAY_MS;

/**
 * Workspaces deleted together with an account can't be restored, but they wait this long, so
 * events that were already on their way don't arrive after everything is erased.
 */
export const ACCOUNT_ERASE_DELAY_MS = 10 * 60_000;

/** Workspaces erased in one run; the next run goes on. */
const ERASE_LIMIT = 20;

export type CloseWorkspaceResult =
  | { eraseAt: string }
  | 'wrong_name'
  /** Studio needs a workspace to open. */
  | 'only_workspace'
  | 'protected'
  | 'forbidden'
  | 'not_found';

export type RestoreWorkspaceResult = 'ok' | 'limit' | 'not_found';

export interface NamedWorkspace {
  id: string;
  name: string;
}

/** What Studio shows before someone deletes their account, and what they can still restore. */
export interface AccountDeletionPlan {
  /** Workspaces where they're the only member: deleted with the account. */
  deletes: NamedWorkspace[];
  /** Workspaces with other members but no other owner. They block deleting the account. */
  needsOwner: NamedWorkspace[];
  /** Deleted workspaces they can restore, until `eraseAt`. */
  restorable: Array<NamedWorkspace & { eraseAt: string }>;
}

export type DeleteAccountResult =
  /** The workspaces closed with it. */
  | { closed: string[] }
  | { needsOwner: NamedWorkspace[] }
  | 'wrong_email'
  | 'not_found';

export interface ErasableWorkspaces {
  /** Closed workspaces whose time is up, oldest first. */
  dueWorkspaces(now: string, limit: number): Promise<string[]>;
  /** Deletes a closed workspace's rows for good. Does nothing to an open one. */
  eraseWorkspace(workspaceId: string): Promise<void>;
}

/**
 * Erases every workspace whose time is up. `eraseData` removes what's kept outside the
 * account database. The account's rows go last, so a run that stops halfway is repeated by
 * the next one; both steps are safe to repeat.
 */
export async function eraseDueWorkspaces(
  store: ErasableWorkspaces,
  eraseData: (workspaceId: string) => Promise<void>,
  now = Date.now(),
): Promise<{ erased: number; failed: number }> {
  const result = { erased: 0, failed: 0 };
  for (const id of await store.dueWorkspaces(new Date(now).toISOString(), ERASE_LIMIT)) {
    try {
      await eraseData(id);
      await store.eraseWorkspace(id);
      result.erased += 1;
    } catch (err) {
      // One workspace that can't be erased doesn't hold up the others.
      result.failed += 1;
      console.error('Erasing a workspace failed', id, err);
    }
  }
  return result;
}
