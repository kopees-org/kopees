import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from './apiConfig';
import { CodeBlock } from './CodeBlock';

type KeyKind = 'secret' | 'publishable';

export type KeyState =
  | { status: 'loading' }
  /** The server runs one workspace and has no separate keys. */
  | { status: 'unavailable' }
  | { status: 'ready'; active: number }
  | { status: 'created'; key: string }
  | { status: 'error'; message: string };

/** How many keys of this kind work now, and a way to make one. A new key is only known until the page closes. */
export function useNewKey(kind: KeyKind, name: string) {
  const [keyState, setKeyState] = useState<KeyState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    void apiFetch('/v1/keys')
      .then(async (res) => {
        if (!active) return;
        if (res.status === 501) return setKeyState({ status: 'unavailable' });
        if (!res.ok) return setKeyState({ status: 'error', message: `Couldn’t load the keys (HTTP ${res.status}).` });
        const body = (await res.json()) as { keys: Array<{ kind: string; revokedAt: string | null }> };
        if (active) setKeyState({ status: 'ready', active: body.keys.filter((k) => k.kind === kind && !k.revokedAt).length });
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
      setKeyState({ status: 'created', key: ((await res.json()) as { key: string }).key });
    } catch (err) {
      setKeyState({ status: 'error', message: `Couldn’t create the key (${(err as Error).message}).` });
    }
  }, [kind, name]);

  return { keyState, createKey };
}

/** The "get a key" step of a setup guide. */
export function KeyStep({ state, onCreate, action, none, children }: { state: KeyState; onCreate: () => Promise<void>; action: string; none: string; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  if (state.status === 'loading') return <p className="connect-note">Checking your keys…</p>;
  if (state.status === 'unavailable') return <p className="connect-note">{none}</p>;
  if (state.status === 'created') {
    return (
      <>
        <p className="connect-note connect-note-strong" role="status">
          Copy this key now. It’s already in the code below, and it won’t be shown again.
        </p>
        <CodeBlock code={state.key} label="Copy key" />
      </>
    );
  }
  return (
    <>
      <p className="connect-note">
        {children}
        {state.status === 'ready' && state.active > 0 && ' If you saved the key you made before, use that one.'}
      </p>
      {state.status === 'error' && (
        <p className="connect-note connect-note-error" role="alert">
          {state.message}
        </p>
      )}
      <button
        type="button"
        className="connect-primary"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void onCreate().finally(() => setBusy(false));
        }}
      >
        {action}
      </button>
    </>
  );
}
