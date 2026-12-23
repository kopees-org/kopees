import React, { useEffect, useState } from 'react';
import { fetchDeletionPlan, openWorkspaceNext, restoreWorkspace, type AccountDeletionPlan } from './apiConfig';
import { DeleteAccountDialog } from './DeleteDialogs';
import { NewWorkspaceDialog } from './NewWorkspaceDialog';

/** Signed in, but in no workspace: someone removed them, or deleted the only one they were in. */
export function NoWorkspace({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  const [open, setOpen] = useState<'new' | 'delete' | null>(null);
  const [restorable, setRestorable] = useState<AccountDeletionPlan['restorable']>([]);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    void fetchDeletionPlan().then((plan) => plan.ok && setRestorable(plan.restorable));
  }, []);
  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="no-workspace-title">
        <span className="brand-mark auth-mark" aria-hidden="true" />
        <h1 id="no-workspace-title">You’re not in a workspace</h1>
        <p className="auth-sub">The one you were in was deleted, or you were removed from it. Create your own, or ask for an invite.</p>
        {problem && (
          <p className="auth-sub" role="alert">
            {problem}
          </p>
        )}
        <div className="auth-providers">
          <button type="button" className="auth-provider" onClick={() => setOpen('new')}>
            New workspace
          </button>
          {restorable.map((w) => (
            <button
              key={w.id}
              type="button"
              className="auth-provider"
              onClick={async () => {
                const result = await restoreWorkspace(w.id);
                if (!result.ok) return setProblem(result.error);
                openWorkspaceNext(w.id);
                window.location.assign('/');
              }}
            >
              Restore “{w.name}”
            </button>
          ))}
          <button type="button" className="auth-provider" onClick={onSignOut}>
            Sign out
          </button>
          <button type="button" className="auth-provider" onClick={() => setOpen('delete')}>
            Delete account
          </button>
        </div>
        <p className="auth-fine">You’re signed in as {email}.</p>
      </section>
      {open === 'new' && <NewWorkspaceDialog onClose={() => setOpen(null)} />}
      {open === 'delete' && <DeleteAccountDialog email={email} onClose={() => setOpen(null)} />}
    </main>
  );
}
