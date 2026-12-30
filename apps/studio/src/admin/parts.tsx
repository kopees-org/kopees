import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { LoadingShapes } from '../LoadingShapes';
import { RANGES, type Range, type Series } from '../analytics';
import { HomeDialog } from '../HomeDialogs';
import { LineChart } from '../LineChart';
import { sparkline } from '../overview';
import { reasonOf, request } from '../request';
import { formatCount } from '../results';
import { PageTitle } from '../shell/PageTitle';
import { formatAge } from '../shell/PublishPopover';
import { isPlainClick } from '../shell/route';
import { actionLabel, adminHref, formatDate, overTime, runningTotal, type AdminRoute, type DayCount, type LogRow, type WorkspaceRow } from './adminData';

export const GoContext = createContext<(to: AdminRoute) => void>(() => {});

export function AdminLink({ to, className, children }: { to: AdminRoute; className?: string; children: React.ReactNode }) {
  const go = useContext(GoContext);
  return (
    <a
      href={adminHref(to)}
      className={className}
      onClick={(e) => {
        if (!isPlainClick(e)) return;
        e.preventDefault();
        go(to);
      }}
    >
      {children}
    </a>
  );
}

/** Loads an admin address, and again when it changes or `reload` is called. The last answer stays until the next. */
export function useAdmin<T>(path: string): { data: T | null; error: string | null; loading: boolean; reload: () => void } {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setState((s) => ({ ...s, error: null, loading: true }));
    request(`/v1/admin/${path}`, 'GET')
      .then((data) => active && setState({ data: data as T, error: null, loading: false }))
      .catch((err: unknown) => active && setState((s) => ({ ...s, error: reasonOf(err), loading: false })));
    return () => {
      active = false;
    };
  }, [path, attempt]);
  return { ...state, reload: useCallback(() => setAttempt((n) => n + 1), []) };
}

/** Makes a change. Returns what went wrong, or null. */
export const change = (method: string, path: string, body?: unknown): Promise<string | null> =>
  request(`/v1/admin/${path}`, method, body).then(
    () => null,
    (err: unknown) => reasonOf(err),
  );

export function Head({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="home-head">
      <PageTitle>{title}</PageTitle>
      {children}
    </header>
  );
}

/** Says that something loads or failed. Nothing once there is data. */
export function Status({ of }: { of: { data: unknown; error: string | null; reload: () => void } }) {
  if (of.error) {
    return (
      <div className="home-note" role="alert">
        <p>{of.error === 'Not found' ? 'This doesn’t exist, or you’re signed out. Reload the page to check.' : `Couldn’t load this. ${of.error}`}</p>
        <button type="button" className="ghost-btn" onClick={of.reload}>
          Try again
        </button>
      </div>
    );
  }
  return of.data ? null : <LoadingShapes label="Loading" shape="rows" />;
}

export function RangeSelect({ value, onChange }: { value: Range; onChange: (range: Range) => void }) {
  return (
    <div className="analytics-filters">
      <Pick label="Dates" value={String(value)} onChange={(v) => onChange(Number(v) as Range)} options={Object.entries(RANGES).map(([id, label]) => [id, `Last ${label}`])} />
    </div>
  );
}

export function Pick({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: ReadonlyArray<readonly [string, string]> }) {
  return (
    <label>
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** One number, what to know about it, and its shape over time if there is one. */
export function Tile({ title, value, note, points, to }: { title: string; value: string; note: string; points?: number[]; to?: AdminRoute }) {
  const line = points && sparkline(points, 240, 44);
  return (
    <article className="tile chart-s1">
      <h2>{to ? <AdminLink to={to} className="tile-open">{title}</AdminLink> : title}</h2>
      <p className="tile-value">{value}</p>
      <p className="tile-change">{note}</p>
      {line && (
        <svg viewBox="-4 -4 248 52" aria-hidden="true">
          <path d={line.path} className="tile-line" />
          {line.end && <circle cx={line.end.x} cy={line.end.y} r="4" className="tile-end" />}
        </svg>
      )}
    </article>
  );
}

interface ChartLine {
  label: string;
  rows: DayCount[];
  /** Draws the running total instead, which is this number today. */
  endsAt?: number;
}

/** Counts per day or week as lines, with a legend for two or more and every value in a table. */
export function DaysChart({ title, about, lines, range, today }: { title: string; about?: string; lines: ChartLine[]; range: Range; today: string }) {
  const all = lines.map(({ endsAt, ...l }) => {
    const counted = overTime(l.rows, range, today);
    return { ...l, ...counted, values: endsAt === undefined ? counted.values : runningTotal(counted.values, endsAt) };
  });
  const { buckets } = all[0]!;
  const series: Series[] = all.map((l, i) => ({ id: l.label, label: l.label, slot: i + 1, values: l.values, total: l.total }));
  return (
    <section className="admin-card analytics-body">
      <div>
        <h2>{title}</h2>
        {about && <p className="modal-sub">{about}</p>}
      </div>
      {series.length > 1 && (
        <ul className="chart-legend">
          {series.map((s) => (
            <li key={s.id} className={`chart-s${s.slot}`}>
              <span className="chart-key" aria-hidden="true" />
              {s.label}
              <span>{formatCount(s.total ?? 0)}</span>
            </li>
          ))}
        </ul>
      )}
      <LineChart label={title} buckets={buckets} series={series} unit="people" />
      <details className="analytics-table">
        <summary>Show as a table</summary>
        <div className="analytics-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">{range > 28 ? 'Week from' : 'Day'}</th>
                {series.map((s) => (
                  <th key={s.id} scope="col" className="num">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {buckets.map((b, i) => (
                <tr key={b.from}>
                  <th scope="row">{formatDate(b.from, 'UTC')}</th>
                  {series.map((s) => (
                    <td key={s.id} className="num">
                      {formatCount(s.values[i] ?? 0)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

export function Card({ title, about, action, children }: { title: string; about?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="admin-card">
      <header>
        <div>
          <h2>{title}</h2>
          {about && <p className="modal-sub">{about}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

const PLAN_NAMES = { free: 'Free', pro: 'Pro', team: 'Team' } as const;

export function PlanBadge({ of }: { of: Pick<WorkspaceRow, 'plan' | 'grant' | 'subscription' | 'eraseAt'> }) {
  const { plan, grant, subscription, eraseAt } = of;
  const note = eraseAt
    ? 'Deleted'
    : subscription && ['past_due', 'unpaid', 'incomplete'].includes(subscription.status)
      ? 'Payment failed'
      : subscription?.endsAt && Date.parse(subscription.endsAt) > Date.now()
        ? 'Canceled'
        : grant?.plan === plan
          ? 'Given'
          : null;
  return (
    <span className="admin-plan">
      <span className={`admin-badge ${plan}`}>{PLAN_NAMES[plan]}</span>
      {note && <span className={note === 'Payment failed' || note === 'Deleted' ? 'bad' : undefined}>{note}</span>}
    </span>
  );
}

export function Ago({ iso, none = 'Never' }: { iso: string | null; none?: string }) {
  if (!iso) return <span className="admin-dim">{none}</span>;
  // A day without a time means some time that day.
  const text = iso.length === 10 ? formatDate(iso, 'UTC') : formatAge(iso, Date.now());
  return (
    <time dateTime={iso} title={iso.length === 10 ? undefined : new Date(iso).toLocaleString()}>
      {text}
    </time>
  );
}

/** A button that says what will happen, and asks before it does. */
export function ActionButton({
  label,
  title,
  submit,
  busy = 'Working…',
  danger = false,
  disabled = false,
  run,
  onDone,
  children,
}: {
  label: string;
  title: string;
  submit: string;
  busy?: string;
  danger?: boolean;
  /** The form isn't filled in yet. */
  disabled?: boolean;
  run: () => Promise<string | null>;
  onDone: () => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`ghost-btn${danger ? ' admin-danger' : ''}`} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && (
        <HomeDialog
          title={title}
          submitLabel={submit}
          busyLabel={busy}
          disabled={disabled}
          onSubmit={async () => {
            const problem = await run();
            if (!problem) onDone();
            return problem;
          }}
          onClose={() => setOpen(false)}
        >
          {children}
        </HomeDialog>
      )}
    </>
  );
}

export function LogTable({ log, workspaces = false }: { log: LogRow[]; workspaces?: boolean }) {
  if (log.length === 0) return <p className="modal-sub">Nothing yet.</p>;
  return (
    <div className="admin-scroll">
      <table className="admin-table">
        <thead>
          <tr>
            <th scope="col">What</th>
            <th scope="col">{workspaces ? 'Where' : 'Who'}</th>
            <th scope="col">When</th>
          </tr>
        </thead>
        <tbody>
          {log.map((l, i) => (
            <tr key={i}>
              <td>{actionLabel(l.action)}</td>
              <td>
                {!workspaces ? (
                  l.actor.startsWith('admin:') ? 'Admin' : l.actor.startsWith('user:') ? 'Member' : 'Key or server'
                ) : l.workspaceId === 'default' ? (
                  <span className="admin-dim">Whole server</span>
                ) : (
                  <AdminLink to={{ view: 'workspaces', id: l.workspaceId }}>{l.workspaceName}</AdminLink>
                )}
              </td>
              <td>
                <Ago iso={l.at} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
