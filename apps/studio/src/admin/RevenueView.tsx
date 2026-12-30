import React from 'react';
import { formatCount } from '../results';
import { FAILED_PAYMENT, formatDate, formatDollars, type Revenue } from './adminData';
import { AdminLink, Card, Head, PlanBadge, Status, Tile, useAdmin } from './parts';

export function RevenueView() {
  const revenue = useAdmin<Revenue>('revenue');
  const { data } = revenue;
  const paying = data?.customers.filter((w) => w.monthly > 0) ?? [];
  const ending = paying.filter((w) => w.subscription?.endsAt);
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
          <p className="modal-sub">Discounts, tax, fees and refunds aren’t in these numbers. Stripe has the exact money.</p>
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
                          <td>{nextFor(w)}</td>
                          <td className="num">{formatDollars(w.monthly)}</td>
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

/** What happens to a subscription next. */
export function nextFor({ subscription, monthly }: Pick<Revenue['customers'][number], 'subscription' | 'monthly'>): string {
  if (!subscription) return '';
  if (FAILED_PAYMENT.has(subscription.status)) return 'Waits for a payment';
  if (monthly === 0) return 'Ended';
  if (subscription.endsAt) return `Ends ${formatDate(subscription.endsAt)}`;
  return subscription.periodEnd ? `Renews ${formatDate(subscription.periodEnd)}` : 'Running';
}
