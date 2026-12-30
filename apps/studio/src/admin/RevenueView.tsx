import React, { useState } from 'react';
import { formatCount } from '../results';
import { FAILED_PAYMENT, formatDate, formatDollars, formatMoney, received, type Payment, type Payments, type Revenue, type WorkspaceRow } from './adminData';
import { ActionButton, AdminLink, Card, Head, PlanBadge, Status, Tile, change, useAdmin } from './parts';

export function RevenueView() {
  const revenue = useAdmin<Revenue>('revenue');
  const { data } = revenue;
  const paying = data?.customers.filter((w) => w.monthly > 0) ?? [];
  const ending = data?.customers.filter((w) => w.subscription?.endsAt && RUNNING.has(w.subscription.status)) ?? [];
  const failed = data?.customers.filter((w) => w.subscription && FAILED_PAYMENT.has(w.subscription.status)) ?? [];
  const count = (plan: string, interval: string) => paying.filter((w) => w.subscription?.plan === plan && w.subscription.interval === interval).length;
  return (
    <>
      <Head title="Revenue">
        {data?.enabled && (
          <a className="ghost-btn" href={`https://dashboard.stripe.com/${data.testMode ? 'test/' : ''}subscriptions`} target="_blank" rel="noreferrer">
            Open Stripe
          </a>
        )}
      </Head>
      <Status of={revenue} />
      {data && !data.enabled && <p className="home-note">This server has no paid plans.</p>}
      {data?.enabled && (
        <>
          {data.testMode && <p className="home-note">Stripe is in test mode, so none of this is real money.</p>}
          <div className="tiles">
            <Tile title="Monthly revenue" value={formatDollars(data.monthly)} note="At list prices. A yearly plan counts as a twelfth" />
            <Tile title="Paying workspaces" value={formatCount(data.paying)} note={`${paying.filter((w) => w.subscription?.plan === 'pro').length} Pro, ${paying.filter((w) => w.subscription?.plan === 'team').length} Team`} />
            <Tile title="Canceled, still running" value={formatCount(ending.length)} note={`${formatDollars(ending.reduce((n, w) => n + w.monthly, 0))} a month will stop`} />
            <Tile title="Failed payments" value={formatCount(failed.length)} note={failed.length ? 'Stripe tries again for a while' : 'Nothing to do'} />
          </div>
          <p className="modal-sub">A plan whose payment you marked as refunded isn’t counted until its next payment. Discounts, tax and fees aren’t in these numbers.</p>
          <PaymentsCard testMode={data.testMode} onChange={revenue.reload} />
          <div className="admin-columns">
            <Card title="Plans">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th scope="col">Plan</th>
                    <th scope="col" className="num">Monthly</th>
                    <th scope="col" className="num">Yearly</th>
                  </tr>
                </thead>
                <tbody>
                  {(['pro', 'team'] as const).map((plan) => (
                    <tr key={plan}>
                      <th scope="row">{plan === 'pro' ? 'Pro' : 'Team'}</th>
                      <td className="num">{count(plan, 'month')}</td>
                      <td className="num">{count(plan, 'year')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <Card title="Given for free">
              {data.customers.some((w) => w.grant) ? (
                <table className="admin-table">
                  <tbody>
                    {data.customers.filter((w) => w.grant).map((w) => (
                      <tr key={w.id}>
                        <th scope="row"><AdminLink to={{ view: 'workspaces', id: w.id }}>{w.name}</AdminLink></th>
                        <td>{w.grant!.plan === 'pro' ? 'Pro' : 'Team'}</td>
                        <td>until {formatDate(w.grant!.until, 'UTC')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="modal-sub">Nobody has a free plan. You can give one on a workspace’s page.</p>
              )}
            </Card>
          </div>
          <Card title="Customers" about="Everyone who has or had a subscription.">
            {data.customers.some((w) => w.subscription) ? (
              <div className="admin-scroll">
                <table className="admin-table wide">
                  <thead>
                    <tr>
                      <th scope="col">Workspace</th>
                      <th scope="col">Plan now</th>
                      <th scope="col">Subscription</th>
                      <th scope="col">Next</th>
                      <th scope="col" className="num">A month</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.customers.filter((w) => w.subscription).map((w) => {
                      const s = w.subscription!;
                      return (
                        <tr key={w.id}>
                          <th scope="row">
                            <AdminLink to={{ view: 'workspaces', id: w.id }}>{w.name}</AdminLink>
                            <small>{w.owner ?? 'No owner'}</small>
                          </th>
                          <td><PlanBadge of={w} /></td>
                          <td>{s.plan === 'pro' ? 'Pro' : 'Team'}, {s.interval === 'year' ? 'yearly' : 'monthly'}</td>
                          <td>{nextFor(s)}</td>
                          <td className="num">{w.refunded && RUNNING.has(s.status) ? 'Refunded' : formatDollars(w.monthly)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="modal-sub">No subscriptions yet.</p>
            )}
          </Card>
        </>
      )}
    </>
  );
}

const RUNNING = new Set(['active', 'trialing', 'past_due']);

/** What happens to a subscription next. */
export function nextFor({ status, endsAt, periodEnd }: NonNullable<WorkspaceRow['subscription']>): string {
  if (FAILED_PAYMENT.has(status)) return 'Waits for a payment';
  if (!RUNNING.has(status)) return 'Ended';
  if (endsAt) return `Ends ${formatDate(endsAt)}`;
  return periodEnd ? `Renews ${formatDate(periodEnd)}` : 'Running';
}

const SHOWN = 10;

function PaymentsCard({ testMode, onChange }: { testMode: boolean; onChange: () => void }) {
  const answer = useAdmin<Payments>('payments');
  const [all, setAll] = useState(false);
  const { data } = answer;
  const refunded = data?.payments.filter((p) => p.refund).length ?? 0;
  const done = () => {
    answer.reload();
    onChange();
  };
  return (
    <Card title="Payments" about="From Stripe, for the last 12 months. Without tax, before Stripe’s fee.">
      <Status of={answer} />
      {data?.payments.length === 0 && <p className="modal-sub">No payments yet.</p>}
      {data && data.payments.length > 0 && (
        <>
          <p className="admin-line">
            {received(data.payments)} received{refunded > 0 && `, without ${refunded === 1 ? '1 refunded payment' : `${refunded} refunded payments`}`}
            {data.more && '. Only the newest payments are counted, because there are too many to read at once'}.
          </p>
          <div className="admin-scroll">
            <table className="admin-table wide">
              <thead>
                <tr>
                  <th scope="col">Workspace</th>
                  <th scope="col">Paid</th>
                  <th scope="col" className="num">Amount</th>
                  <th scope="col">Refund</th>
                  <th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data.payments.slice(0, all ? undefined : SHOWN).map((p) => (
                  <PaymentRow key={p.id} payment={p} testMode={testMode} onDone={done} />
                ))}
              </tbody>
            </table>
          </div>
          {!all && data.payments.length > SHOWN && (
            <button type="button" className="ghost-btn admin-more" onClick={() => setAll(true)}>
              Show all {formatCount(data.payments.length)}
            </button>
          )}
        </>
      )}
    </Card>
  );
}

export function PaymentRow({ payment, testMode, onDone }: { payment: Payment; testMode: boolean; onDone: () => void }) {
  const { id, workspace, refund } = payment;
  const amount = formatMoney(payment.amount, payment.currency);
  const path = `payments/${encodeURIComponent(id)}/refund`;
  const [note, setNote] = useState(refund?.note ?? '');
  const noteField = (
    <label className="home-field">
      <span>Note, only for you (optional)</span>
      <input value={note} maxLength={200} autoComplete="off" placeholder="Bought by mistake" onChange={(e) => setNote(e.target.value)} />
    </label>
  );
  return (
    <tr>
      <th scope="row"><AdminLink to={{ view: 'workspaces', id: workspace.id }}>{workspace.name}</AdminLink></th>
      <td>{formatDate(payment.at)}</td>
      <td className={`num${refund ? ' admin-refunded' : ''}`}>{amount}</td>
      <td>
        {refund ? (
          <>
            Marked {formatDate(refund.at)}
            {refund.note && <small>{refund.note}</small>}
          </>
        ) : (
          <span className="admin-dim">None</span>
        )}
      </td>
      <td>
        <div className="admin-actions end">
          <a className="ghost-btn" href={`https://dashboard.stripe.com/${testMode ? 'test/' : ''}invoices/${encodeURIComponent(id)}`} target="_blank" rel="noreferrer">
            Open in Stripe
          </a>
          {refund ? (
            <>
              <ActionButton label="Edit note" title="Note about this refund" submit="Save note" run={() => change('PUT', path, { note })} onDone={onDone}>
                {noteField}
              </ActionButton>
              <ActionButton label="Undo" title={`Count ${amount} from “${workspace.name}” again?`} submit="Count it again" run={() => change('DELETE', path)} onDone={onDone}>
                <p className="modal-sub">The refunded mark and its note go away, and the payment counts as revenue again.</p>
              </ActionButton>
            </>
          ) : (
            <ActionButton label="Mark as refunded" title={`Mark ${amount} from “${workspace.name}” as refunded?`} submit="Mark as refunded" run={() => change('PUT', path, { note })} onDone={onDone}>
              <p className="modal-sub">
                The payment no longer counts as revenue here. This sends no money back and the plan keeps running: refund and cancel in Stripe.
              </p>
              {noteField}
            </ActionButton>
          )}
        </div>
      </td>
    </tr>
  );
}
