import React from 'react';

interface InviteProblemProps {
  message: string;
  /** Signed in with an address the invite wasn't made for. */
  wrongAccount: boolean;
  email: string;
  onSwitchAccount: () => void;
  onContinue: () => void;
}

/** Shown when an invite link can't be accepted, with a way forward either way. */
export function InviteProblem({ message, wrongAccount, email, onSwitchAccount, onContinue }: InviteProblemProps) {
  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="invite-title">
        <span className="brand-mark auth-mark" aria-hidden="true" />
        <h1 id="invite-title">Couldn't accept the invite</h1>
        <p className="auth-sub" role="alert">
          {message}
        </p>
        <div className="auth-providers">
          {wrongAccount && (
            <button type="button" className="auth-provider" onClick={onSwitchAccount}>
              Use another account
            </button>
          )}
          <button type="button" className="auth-provider" onClick={onContinue}>
            Continue to Studio
          </button>
        </div>
        <p className="auth-fine">You're signed in as {email}.</p>
      </section>
    </main>
  );
}
