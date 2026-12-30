import React, { useEffect, useId, useRef, useState } from 'react';
import { sendSignInCode, signInUrl, verifySignInCode } from './apiConfig';
import { skipLanding } from './landing';
import './signIn.css';

const ERRORS: Record<string, string> = {
  cancelled: 'Sign-in was cancelled.',
  email_unverified: 'That account has no verified email address. Verify one with the provider, then try again.',
  invalid_state: 'That sign-in link expired. Please try again.',
  provider_error: "We couldn't reach the provider. Please try again.",
};

const PROVIDER_LABEL: Record<string, string> = { github: 'GitHub', google: 'Google' };

/** The landing page's screens (apps/site). Vite puts the ones used here in Studio's own build. */
const LOOKS = [
  {
    color: '#ffc83a',
    ink: '#1d1400',
    screens: [
      new URL('../../site/public/screens/nutrition-height.webp', import.meta.url).href,
      new URL('../../site/public/screens/nutrition-ready.webp', import.meta.url).href,
      new URL('../../site/public/screens/nutrition-welcome.webp', import.meta.url).href,
    ],
  },
  {
    color: '#6cc3ff',
    ink: '#06243d',
    screens: [
      new URL('../../site/public/screens/language-level.webp', import.meta.url).href,
      new URL('../../site/public/screens/language-ready.webp', import.meta.url).href,
      new URL('../../site/public/screens/language-welcome.webp', import.meta.url).href,
    ],
  },
  {
    color: '#d6ff3d',
    ink: '#0b0c0a',
    screens: [
      new URL('../../site/public/screens/fitness-days.webp', import.meta.url).href,
      new URL('../../site/public/screens/fitness-ready.webp', import.meta.url).href,
      new URL('../../site/public/screens/fitness-welcome.webp', import.meta.url).href,
    ],
  },
];
const LOGO = new URL('../../site/public/logo.svg', import.meta.url).href;
/** Another one each visit, and the same one until the page is loaded again. */
const LOOK = LOOKS[Math.floor(Math.random() * LOOKS.length)]!;

export const CODE_LENGTH = 6;
/** Codes work for 10 minutes (CODE_TTL_MS in apps/api/src/emailSignIn.ts). */
const CODE_MINUTES = 10;
const RESEND_AFTER_MS = 30_000;

/**
 * The address a code was just sent to. Phones often reload the page while someone looks in their
 * email app, and this brings them back to the code instead of the start.
 */
const SENT_KEY = 'kopees.codeSentTo';
function recentlySent(): string | null {
  try {
    const { email, at } = JSON.parse(sessionStorage.getItem(SENT_KEY) ?? '{}') as { email?: string; at?: number };
    return email && at && Date.now() - at < CODE_MINUTES * 60_000 ? email : null;
  } catch {
    return null;
  }
}
function rememberSent(email: string | null): void {
  try {
    if (email) sessionStorage.setItem(SENT_KEY, JSON.stringify({ email, at: Date.now() }));
    else sessionStorage.removeItem(SENT_KEY);
  } catch {
    // Without storage a reload starts over.
  }
}

/** The landing page's "Sign up" links open `/?signup=1`. */
const wantsAccount = () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('signup');

function GitHubMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

interface SignInScreenProps {
  providers: string[];
  /** The server can email sign-in codes. */
  emailCodes?: boolean;
  error: string | null;
  /** Opened from an invite link: signing in accepts it. */
  invited?: boolean;
  /** Signed in with a code. The other ways load the page again. */
  onSignedIn?: () => void;
  onUseKey: () => void;
}

/**
 * Sign-in and sign-up. They do the same thing, since the first sign-in creates the account, and
 * that's also why this page never says whether an address already has one.
 */
export function SignInScreen({ providers, emailCodes = false, error, invited = false, onSignedIn = () => {}, onUseKey }: SignInScreenProps) {
  const [signUp, setSignUp] = useState(wantsAccount);
  const [sentTo, setSentTo] = useState(() => (emailCodes ? recentlySent() : null));
  const [email, setEmail] = useState('');
  const showCode = (address: string | null) => {
    rememberSent(address);
    setSentTo(address);
  };

  const [title, sub] = invited
    ? ['Accept your invite', 'Use the email address the invite was sent to, and the shared workspace opens.']
    : signUp
      ? ['Create your account', 'Free to start, and no card needed.']
      : ['Welcome back', 'Sign in to Kopees.'];

  return (
    <main className="signin">
      <div className="signin-side">
        <img className="signin-logo" src={LOGO} alt="Kopees" width="130" height="30" />
        {sentTo ? (
          <CodeForm
            email={sentTo}
            onDone={() => {
              rememberSent(null);
              skipLanding();
              onSignedIn();
            }}
            onBack={() => {
              setEmail(sentTo);
              showCode(null);
            }}
          />
        ) : (
          <section className="signin-form" aria-labelledby="signin-title">
            <h1 id="signin-title">{title}</h1>
            <p className="signin-sub">{sub}</p>
            {error && (
              <p className="auth-error" role="alert">
                {ERRORS[error] ?? 'Sign-in failed. Please try again.'}
              </p>
            )}
            {emailCodes && <EmailForm initial={email} onSent={showCode} />}
            {emailCodes && providers.length > 0 && <p className="signin-or">or</p>}
            {providers.length > 0 && (
              <div className={`signin-providers${emailCodes ? ' is-second' : ''}`}>
                {providers.map((provider) => (
                  <a key={provider} href={signInUrl(provider)} onClick={skipLanding}>
                    {provider === 'github' ? <GitHubMark /> : provider === 'google' ? <GoogleMark /> : null}
                    {emailCodes ? (
                      <span>
                        <span className="sr-only">Continue with </span>
                        {PROVIDER_LABEL[provider] ?? provider}
                      </span>
                    ) : (
                      <span>{`Continue with ${PROVIDER_LABEL[provider] ?? provider}`}</span>
                    )}
                  </a>
                ))}
              </div>
            )}
            {!invited && (
              <p className="signin-swap">
                {signUp ? 'Already have an account?' : 'New to Kopees?'}{' '}
                <button type="button" onClick={() => setSignUp(!signUp)}>
                  {signUp ? 'Sign in' : 'Create an account'}
                </button>
              </p>
            )}
          </section>
        )}
        <footer className="signin-foot">
          {/* Only hosts with the landing page have these pages. */}
          {import.meta.env.VITE_LANDING === '1' && (
            <p>
              By continuing you agree to the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.
            </p>
          )}
          {!invited && (
            <button type="button" onClick={onUseKey}>
              Use a workspace key instead
            </button>
          )}
        </footer>
      </div>
      <div className="signin-stage" style={{ '--stage': LOOK.color, '--on-stage': LOOK.ink } as React.CSSProperties}>
        <p>Launch new onboarding without an app update</p>
        {LOOK.screens.map((src) => (
          <img key={src} src={src} alt="" width="626" height="1314" />
        ))}
      </div>
    </main>
  );
}

function EmailForm({ initial, onSent }: { initial: string; onSent: (email: string) => void }) {
  const id = useId();
  const [email, setEmail] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const address = email.trim();
    const sent = await sendSignInCode(address);
    setBusy(false);
    if (sent.ok) onSent(address);
    else setProblem(sent.error);
  };

  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <label htmlFor={id}>Email</label>
      <input
        id={id}
        type="email"
        name="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="you@company.com"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        aria-invalid={problem !== null}
        aria-describedby={problem ? `${id}-problem` : undefined}
      />
      {problem && (
        <p className="auth-error" id={`${id}-problem`} role="alert">
          {problem}
        </p>
      )}
      <button type="submit" className="signin-main" disabled={busy}>
        {busy ? 'Sending…' : 'Email me a code'}
      </button>
    </form>
  );
}

export function CodeForm({ email, onDone, onBack }: { email: string; onDone: () => void; onBack: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [canResend, setCanResend] = useState(false);
  const [sends, setSends] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    setCanResend(false);
    const timer = window.setTimeout(() => setCanResend(true), RESEND_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [sends]);

  const check = async (digits: string) => {
    if (busy) return;
    if (digits.length < CODE_LENGTH) {
      setProblem(`Enter all ${CODE_LENGTH} digits`);
      return;
    }
    setBusy(true);
    setProblem(null);
    setNote('');
    const result = await verifySignInCode(digits);
    if (result.ok) {
      onDone();
      return;
    }
    setBusy(false);
    setProblem(result.error);
    if (result.code === 'expired_code') setCanResend(true);
    setCode('');
    input.current?.focus();
  };

  const resend = async () => {
    setProblem(null);
    setNote('');
    const sent = await sendSignInCode(email);
    if (!sent.ok) {
      setProblem(sent.error);
      return;
    }
    rememberSent(email);
    setCode('');
    setNote('We sent a new code. The old one no longer works.');
    setSends((n) => n + 1);
    input.current?.focus();
  };

  return (
    <section className="signin-form" aria-labelledby="signin-title">
      <h1 id="signin-title">Check your email</h1>
      <p className="signin-sub" id="signin-code-help">
        We sent a {CODE_LENGTH}-digit code to <b>{email}</b>. It works for {CODE_MINUTES} minutes.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void check(code);
        }}
      >
        {/* One field, so pasting and a phone's code suggestion work. The boxes only draw it. */}
        <div className="signin-code">
          <input
            ref={input}
            type="text"
            inputMode="numeric"
            name="code"
            autoComplete="one-time-code"
            aria-label={`${CODE_LENGTH}-digit code`}
            aria-describedby="signin-code-help"
            aria-invalid={problem !== null}
            value={code}
            readOnly={busy}
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH);
              setCode(digits);
              if (digits.length === CODE_LENGTH && digits !== code) void check(digits);
            }}
          />
          {Array.from({ length: CODE_LENGTH }, (_, i) => (
            <span key={i} aria-hidden="true" className={i === Math.min(code.length, CODE_LENGTH - 1) ? 'is-next' : undefined}>
              {code[i]}
            </span>
          ))}
        </div>
        {problem && (
          <p className="auth-error" role="alert">
            {problem}
          </p>
        )}
        <button type="submit" className="signin-main" disabled={busy}>
          {busy ? 'Signing in…' : 'Continue'}
        </button>
      </form>
      <p className="signin-swap" role="status">
        {note}
      </p>
      <p className="signin-swap">
        No email yet? Look in your spam folder
        {canResend && (
          <>
            , or{' '}
            <button type="button" onClick={() => void resend()}>
              send a new code
            </button>
          </>
        )}
        .
      </p>
      <p className="signin-swap">
        <button type="button" onClick={onBack}>
          Use another email address
        </button>
      </p>
    </section>
  );
}
