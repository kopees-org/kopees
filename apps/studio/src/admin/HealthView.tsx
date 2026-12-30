import React from 'react';
import { formatCount } from '../results';
import type { Health, LogRow } from './adminData';
import { Card, Head, LogTable, Status, useAdmin } from './parts';

type State = 'ok' | 'bad' | 'off';
const STATES: Record<State, string> = { ok: 'Fine', bad: 'Needs a look', off: 'Off' };

function Check({ name, state, children }: { name: string; state: State; children: React.ReactNode }) {
  return (
    <li>
      <span className={`admin-state ${state}`}>
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d={state === 'ok' ? 'M2.5 7.5 5.5 10.5 11.5 4' : state === 'bad' ? 'M7 2.5v5.5M7 11.2v.1' : 'M3 7h8'} />
        </svg>
        {STATES[state]}
      </span>
      <div>
        <h3>{name}</h3>
        <p>{children}</p>
      </div>
    </li>
  );
}

const WAYS: Record<string, string> = { github: 'GitHub', google: 'Google', email: 'email codes' };
const list = new Intl.ListFormat('en', { type: 'conjunction' });

export function HealthView() {
  const health = useAdmin<Health>('health');
  const { data } = health;
  return (
    <>
      <Head title="Health">
        <button type="button" className="ghost-btn" disabled={health.loading} onClick={health.reload}>
          Check again
        </button>
      </Head>
      <Status of={health} />
      {data && (
        <>
          <Card title="Now">
            <ul className="admin-checks">
              <Check name="Account database" state={data.databaseMs > 1500 ? 'bad' : 'ok'}>
                Answered in {data.databaseMs} ms. Last migration: {data.migration ?? 'none'}.
              </Check>
              <Check name="Counting events" state={data.failedBatches === undefined ? 'off' : data.failedBatches === 0 ? 'ok' : 'bad'}>
                {data.failedBatches === undefined
                  ? 'This server counts events directly, without a queue.'
                  : data.failedBatches === null
                    ? 'The archive couldn’t be read.'
                    : data.failedBatches === 0
                      ? 'No batches are waiting.'
                      : `${formatCount(data.failedBatches)} batches couldn’t be counted. The server tries again every hour.`}
              </Check>
              <Check name="Sign-in codes" state={!data.setup.email ? 'off' : data.codes.sent >= data.codes.limit * 0.8 ? 'bad' : 'ok'}>
                {data.setup.email
                  ? `${formatCount(data.codes.sent)} sent in the last 24 hours, ${formatCount(data.codes.used)} used. At most ${formatCount(data.codes.limit)} go out a day.`
                  : 'This server sends no email.'}
              </Check>
              <Check name="Invites" state="ok">
                {formatCount(data.invites.sent)} made in the last 30 days, {formatCount(data.invites.accepted)} accepted.
              </Check>
              <Check name="Erasing deleted workspaces" state={data.deleted.overdue > 0 ? 'bad' : 'ok'}>
                {data.deleted.waiting === 0 ? 'None are waiting.' : `${data.deleted.waiting} waiting for their week to end.`}
                {data.deleted.overdue > 0 && ` ${data.deleted.overdue} should be gone by now.`}
              </Check>
            </ul>
          </Card>
          <Card title="What’s switched on">
            <ul className="admin-checks">
              <Check name="Sign-in" state="ok">
                With {list.format(data.setup.signIn.map((w) => WAYS[w] ?? w))}.
              </Check>
              <Check name="Payments" state={data.setup.payments === 'off' ? 'off' : 'ok'}>
                {data.setup.payments === 'live' ? 'Stripe, with real money.' : data.setup.payments === 'test' ? 'Stripe, in test mode.' : 'No paid plans.'}
              </Check>
              <Check name="AI agent" state={data.setup.aiModel ? 'ok' : 'off'}>
                {data.setup.aiModel ?? 'It needs ANTHROPIC_API_KEY.'}
              </Check>
              <Check name="Regions" state={data.setup.regions.length ? 'ok' : 'off'}>
                {data.setup.regions.length ? `New workspaces can choose ${list.format(data.setup.regions.map((r) => r.toUpperCase()))}.` : 'New workspaces can’t choose one.'}
              </Check>
            </ul>
          </Card>
        </>
      )}
    </>
  );
}

export function LogView() {
  const log = useAdmin<{ log: LogRow[] }>('log');
  return (
    <>
      <Head title="Admin log" />
      <p className="modal-sub">The last 50 changes made here. What was done to a workspace is erased with it.</p>
      <Status of={log} />
      {log.data && <LogTable log={log.data.log} workspaces />}
    </>
  );
}
