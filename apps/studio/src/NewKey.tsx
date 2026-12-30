import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from './apiConfig';
import type { ApiKeyRow } from './ApiKeys';
import { CodeBlock } from './CodeBlock';

type KeyKind = ApiKeyRow['kind'];

export type KeyState =
  | { status: 'loading' }
  /** The server runs one workspace and has no separate keys. */
  | { status: 'unavailable' }
  /** `keys` work now, newest first. The server only knows how each one starts. */
  | { status: 'ready'; keys: ApiKeyRow[] }
  /** The full key, just made or remembered by this browser. */
  | { status: 'known'; key: string; isNew: boolean }
  | { status: 'error'; message: string };

const REMEMBERED_KEY = 'kopees.publishableKeys';
const REMEMBERED_MAX = 20;

/** Full publishable keys made in this browser, newest first. */
function rememberedKeys(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(REMEMBERED_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((key): key is string => typeof key === 'string' && key.startsWith('kp_pub_')) : [];
  } catch {
    return [];
  }
}

/**
 * Keeps a publishable key in this browser, so setup code still has it after a refresh. That's safe
 * for these keys only: they ship inside apps. A secret key is never kept.
 */
export function rememberKey(key: string): void {
  if (!key.startsWith('kp_pub_')) return;
  try {
    localStorage.setItem(REMEMBERED_KEY, JSON.stringify([key, ...rememberedKeys().filter((k) => k !== key)].slice(0, REMEMBERED_MAX)));
  } catch {
    // Private windows can refuse it. The page then says that a key exists.
  }
}

/** What to show for the workspace's keys. A remembered key counts only while the workspace lists it as working. */
export function keyStateFrom(all: ApiKeyRow[], kind: KeyKind): KeyState {
  const keys = all.filter((k) => k.kind === kind && !k.revokedAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const key = kind === 'publishable' ? rememberedKeys().find((full) => keys.some((k) => full.startsWith(k.prefix))) : undefined;
  return key ? { status: 'known', key, isNew: false } : { status: 'ready', keys };
}

/** The keys of this kind that work now, and a way to make one. */
export function useNewKey(kind: KeyKind, name: string) {
  const [keyState, setKeyState] = useState<KeyState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    void apiFetch('/v1/keys')
      .then(async (res) => {
        if (!active) return;
        if (res.status === 501) return setKeyState({ status: 'unavailable' });
        if (!res.ok) return setKeyState({ status: 'error', message: `Couldn’t load the keys (HTTP ${res.status}).` });
        const body = (await res.json()) as { keys: ApiKeyRow[] };
        if (active) setKeyState(keyStateFrom(body.keys, kind));
      })
      .catch(() => active && setKeyState({ status: 'error', message: 'Couldn’t reach the server.' }));
    return () => {
      active = false;
    };
  }, [kind]);

  const createKey = useCallback(async () => {
    try {
      const res = await apiFetch('/v1/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, name }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { key } = (await res.json()) as { key: string };
      rememberKey(key);
      setKeyState({ status: 'known', key, isNew: true });
    } catch (err) {
      setKeyState({ status: 'error', message: `Couldn’t create the key (${(err as Error).message}).` });
    }
  }, [kind, name]);

  return { keyState, createKey };
}

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/** The "get a key" step of a setup guide. */
export function KeyStep({ state, kind, onCreate, none, children }: { state: KeyState; kind: KeyKind; onCreate: () => Promise<void>; none: string; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  if (state.status === 'loading') return <p className="connect-note">Checking your keys…</p>;
  if (state.status === 'unavailable') return <p className="connect-note">{none}</p>;

  const create = (label: string, className: string) => (
    <button
      type="button"
      className={className}
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void onCreate().finally(() => setBusy(false));
      }}
    >
      {label}
    </button>
  );

  if (state.status === 'known') {
    return (
      <>
        <p className="connect-note connect-note-strong" role="status">
          {kind === 'secret'
            ? 'Copy this key now. It’s already in the code below, and it won’t be shown again.'
            : state.isNew
              ? 'Your key is ready, and already in the code on this page. Save a copy: only this browser can show it again.'
              : 'You have a key, and it’s already in the code on this page.'}
        </p>
        <CodeBlock code={state.key} label="Copy key" />
        {!state.isNew && create('Create another key', 'connect-refresh')}
      </>
    );
  }

  const existing = state.status === 'ready' ? state.keys : [];
  const newest = existing[0];
  if (newest) {
    return (
      <>
        <div className="connect-key" role="status">
          <strong>{existing.length === 1 ? `You already have a ${kind} key` : `You already have ${existing.length} ${kind} keys`}</strong>
          <ul>
            {existing.slice(0, 3).map((k) => (
              <li key={k.id}>
                <code translate="no">{k.prefix}…</code>
                <span>
                  {k.name ?? 'Untitled'} · made {day(k.createdAt)}
                </span>
              </li>
            ))}
          </ul>
          {existing.length > 3 && <p className="connect-note">See all of them under API keys.</p>}
        </div>
        <p className="connect-note">
          The full key is shown only once, when it’s made. If you saved it, put it in the code below. If not, create another one: the {existing.length === 1 ? 'key you have keeps' : 'keys you have keep'} working.
        </p>
        {create('Create another key', 'secondary-btn')}
      </>
    );
  }
  return (
    <>
      <p className="connect-note">{children}</p>
      {state.status === 'error' && (
        <p className="connect-note connect-note-error" role="alert">
          {state.message}
        </p>
      )}
      {create(`Create ${kind} key`, 'connect-primary')}
    </>
  );
}
