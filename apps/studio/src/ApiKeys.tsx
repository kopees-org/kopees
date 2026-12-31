import React, { useCallback, useEffect, useState } from 'react';
import { LoadingShapes } from './LoadingShapes';
import { apiFetch } from './apiConfig';
import { IconCheck, IconCopy } from './icons';
import { rememberKey } from './NewKey';

export interface ApiKeyRow {
  id: string;
  kind: 'secret' | 'publishable';
  prefix: string;
  name: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

type Load =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error'; message: string }
  | { status: 'ready'; keys: ApiKeyRow[] };

function shortDate(iso: string | null): string {
  if (!iso) return 'Never';
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** The keys table. Pure, so it can be tested without the network. */
export function KeysTable({
  keys,
  confirmingId,
  onAskRevoke,
  onCancelRevoke,
  onRevoke,
}: {
  keys: ApiKeyRow[];
  confirmingId: string | null;
  onAskRevoke: (id: string) => void;
  onCancelRevoke: () => void;
  onRevoke: (id: string) => void;
}) {
  if (keys.length === 0) return <p className="keys-empty">No keys yet.</p>;
  return (
    <table className="keys-table">
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Type</th>
          <th scope="col">Key</th>
          <th scope="col">Last used</th>
          <th scope="col">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {keys.map((k) => (
          <tr key={k.id} className={k.revokedAt ? 'is-revoked' : ''}>
            <td>{k.name ?? 'Untitled'}</td>
            <td>
              <span className={`keys-kind kind-${k.kind}`}>{k.kind === 'secret' ? 'Secret' : 'Publishable'}</span>
            </td>
            <td className="tabular" translate="no">
              {k.prefix}…
            </td>
            <td>{k.revokedAt ? `Revoked ${shortDate(k.revokedAt)}` : shortDate(k.lastUsedAt)}</td>
            <td className="keys-actions">
              {!k.revokedAt &&
                (confirmingId === k.id ? (
                  <span className="keys-confirm">
                    <span>Apps using it stop at once.</span>
                    <button type="button" className="danger-btn small" onClick={() => onRevoke(k.id)}>
                      Revoke
                    </button>
                    <button type="button" className="secondary-btn small" onClick={onCancelRevoke}>
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="secondary-btn small"
                    aria-label={`Revoke ${k.name ?? k.prefix}`}
                    onClick={() => onAskRevoke(k.id)}
                  >
                    Revoke
                  </button>
                ))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Create, list and revoke the workspace's API keys. */
export function KeysPanel() {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ApiKeyRow['kind']>('publishable');
  const [created, setCreated] = useState<{ key: string; kind: ApiKeyRow['kind'] } | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const res = await apiFetch('/v1/keys');
      if (res.status === 501) return setLoad({ status: 'unavailable' });
      if (!res.ok) return setLoad({ status: 'error', message: `Couldn’t load keys (HTTP ${res.status}).` });
      setLoad({ status: 'ready', keys: ((await res.json()) as { keys: ApiKeyRow[] }).keys });
    } catch {
      setLoad({ status: 'error', message: "Couldn’t reach Kopees. Check your connection and try again." });
    }
  }, []);

  useEffect(() => void refresh(), [refresh]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch('/v1/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, name: name.trim() || null }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { key: string };
      rememberKey(body.key);
      setCreated({ key: body.key, kind });
      setCopied(false);
      setName('');
      await refresh();
    } catch (err) {
      setLoad({ status: 'error', message: `Couldn’t create the key (${(err as Error).message}).` });
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    setConfirmingId(null);
    const res = await apiFetch(`/v1/keys/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok) setLoad({ status: 'error', message: `Couldn’t revoke the key (HTTP ${res.status}).` });
    await refresh();
  };

  return (
    <div className="keys-panel">
        <p className="modal-sub">
          <strong>Publishable</strong> keys go in your app: they can only read flows and send analytics.{' '}
          <strong>Secret</strong> keys can edit and publish, so keep them on servers and in CI.
        </p>

        {load.status === 'unavailable' ? (
          <p className="keys-empty">This server runs a single workspace with its workspace key, so it has no separate API keys.</p>
        ) : (
          <>
            <form className="keys-create" onSubmit={(e) => void create(e)}>
              <label className="sr-only" htmlFor="key-name">
                Key name
              </label>
              <input
                id="key-name"
                className="keys-input"
                placeholder="Name, e.g. iOS app"
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
              />
              <label className="sr-only" htmlFor="key-kind">
                Key type
              </label>
              <select id="key-kind" className="keys-input" value={kind} onChange={(e) => setKind(e.target.value as ApiKeyRow['kind'])}>
                <option value="publishable">Publishable</option>
                <option value="secret">Secret</option>
              </select>
              <button type="submit" className="connect-primary" disabled={busy}>
                Create key
              </button>
            </form>

            {created && (
              <div className="keys-created" role="status">
                <p>
                  Copy your new {created.kind} key now. The full key isn’t shown in this list later.
                </p>
                <div className="keys-created-row">
                  <code translate="no">{created.key}</code>
                  <button
                    type="button"
                    className="secondary-btn small"
                    onClick={() => void navigator.clipboard?.writeText(created.key).then(() => setCopied(true))}
                  >
                    {copied ? <IconCheck size={12} /> : <IconCopy size={12} />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            )}

            {load.status === 'loading' && <LoadingShapes label="Loading keys" shape="rows" />}
            {load.status === 'error' && (
              <p className="keys-error" role="alert">
                {load.message}
              </p>
            )}
            {load.status === 'ready' && (
              <KeysTable
                keys={load.keys}
                confirmingId={confirmingId}
                onAskRevoke={setConfirmingId}
                onCancelRevoke={() => setConfirmingId(null)}
                onRevoke={(id) => void revoke(id)}
              />
            )}
          </>
        )}
    </div>
  );
}
