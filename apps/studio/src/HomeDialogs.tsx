import React, { useEffect, useId, useRef, useState } from 'react';
import { evenShares, toTraffic, trafficTotal, type TrafficRow } from './traffic';

/** Runs a request and returns what went wrong, or null when it worked. */
export type Submit = () => Promise<string | null>;

interface HomeDialogProps {
  title: string;
  submitLabel: string;
  busyLabel: string;
  disabled?: boolean;
  onSubmit: Submit;
  onClose: () => void;
  children: React.ReactNode;
}

/** A modal form. The native dialog keeps focus inside, closes on Escape and gives focus back. */
export function HomeDialog({ title, submitLabel, busyLabel, disabled = false, onSubmit, onClose, children }: HomeDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  return (
    <dialog ref={ref} className="modal-panel home-dialog" aria-labelledby={titleId} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || disabled) return;
          setBusy(true);
          setError(null);
          const problem = await onSubmit();
          setBusy(false);
          if (problem) setError(problem);
          else ref.current?.close();
        }}
      >
        <h2 id={titleId}>{title}</h2>
        {children}
        {error && (
          <p className="home-dialog-error" role="alert">
            {error}
          </p>
        )}
        <div className="home-dialog-actions">
          <button type="button" className="ghost-btn" onClick={() => ref.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="primary-btn" disabled={busy || disabled}>
            {busy ? busyLabel : submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}

/** Who sees which flow on a placement. Saving changes live apps, so the button says so (invariant 6). */
export function TrafficDialog({
  title = 'Split users between flows',
  placement,
  intro,
  note = 'People keep the flow they have while it still gets users. New people get the new split. Audiences keep their own split.',
  rows: initialRows,
  perPlatform = true,
  onSave,
  onClose,
}: {
  title?: string;
  placement: string;
  /** Who this is about. By default, everyone on the placement. */
  intro?: React.ReactNode;
  note?: string;
  rows: TrafficRow[];
  /** Offer one split for iOS and another for Android. */
  perPlatform?: boolean;
  onSave: (traffic: ReturnType<typeof toTraffic>) => Promise<string | null>;
  onClose: () => void;
}) {
  const [rows, setRows] = useState(initialRows);
  const [separate, setSeparate] = useState(() => initialRows.some((r) => r.ios !== r.android));
  const platforms = separate ? (['ios', 'android'] as const) : (['ios'] as const);
  const label = { ios: separate ? 'iOS' : 'Users', android: 'Android' };
  const valid = platforms.every((p) => trafficTotal(rows, p) === 100);

  const setShare = (variantId: string, platform: 'ios' | 'android', value: number) => {
    const share = Math.max(0, Math.min(100, Math.round(value) || 0));
    setRows((all) => all.map((r) => (r.variantId === variantId ? { ...r, [platform]: share } : r)));
  };
  const splitEvenly = () => {
    const shares = evenShares(rows.length);
    setRows((all) => all.map((r, i) => ({ ...r, ios: shares[i]!, android: shares[i]! })));
  };

  return (
    <HomeDialog
      title={title}
      submitLabel="Update live apps"
      busyLabel="Updating…"
      disabled={!valid}
      onSubmit={() => onSave(toTraffic(rows, separate))}
      onClose={onClose}
    >
      <p className="modal-sub">
        {intro ?? (
          <>
            Apps that ask for <strong translate="no">{placement}</strong> show each person one of these flows. Flows at 0% get no users.
          </>
        )}
      </p>
      <div className="home-traffic-tools">
        {perPlatform && <label>
          <input
            type="checkbox"
            checked={separate}
            onChange={(e) => {
              setSeparate(e.target.checked);
              // Start Android from the shared split instead of old numbers nobody saw.
              setRows((all) => all.map((r) => ({ ...r, android: r.ios })));
            }}
          />
          Separate splits for iOS and Android
        </label>}
        <button type="button" className="ghost-btn" onClick={splitEvenly}>
          Split evenly
        </button>
      </div>
      <div className="home-traffic-scroll">
        <table className="home-traffic">
          <thead>
            <tr>
              <th scope="col">Flow</th>
              {platforms.map((p) => (
                <th key={p} scope="col">
                  {label[p]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.variantId}>
                <th scope="row">
                  {row.name}
                  {rows.some((r) => r !== row && r.name === row.name) && <> <span translate="no">{row.variantId}</span></>}
                </th>
                {platforms.map((p) => (
                  <td key={p}>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      aria-label={`${row.name} (${row.variantId}), ${label[p]}, percent`}
                      value={row[p]}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setShare(row.variantId, p, e.target.valueAsNumber)}
                    />
                    %
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr aria-live="polite">
              <th scope="row">Total</th>
              {platforms.map((p) => {
                const total = trafficTotal(rows, p);
                return (
                  <td key={p} className={total === 100 ? undefined : 'off'}>
                    {total}%{total !== 100 && <span> {total < 100 ? `add ${100 - total}` : `remove ${total - 100}`}</span>}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="modal-sub">{note}</p>
    </HomeDialog>
  );
}
