import React, { useState } from 'react';
import { RANGES, changeLabel, type Range } from '../analytics';
import { formatCount } from '../results';
import { FAILED_PAYMENT, formatDollars, overTime, problems, type Health, type Overview, type People, type Revenue } from './adminData';
import { AdminLink, Card, DaysChart, Head, PlanBadge, RangeSelect, Status, Tile, useAdmin } from './parts';

const PROVIDERS: Record<string, string> = { github: 'GitHub', google: 'Google', email: 'Email code' };

export function OverviewView() {
  const [range, setRange] = useState<Range>(28);
  const overview = useAdmin<Overview>(`overview?days=${range}`);
  const people = useAdmin<People>('people');
  const health = useAdmin<Health>('health');
  const revenue = useAdmin<Revenue>('revenue');
  const { data } = overview;

  const failedPayments = revenue.data?.customers.filter((w) => w.subscription && FAILED_PAYMENT.has(w.subscription.status)).length ?? 0;
  const alerts = data && health.data ? problems(health.data, data, failedPayments) : [];
  const since = (rows: Array<{ day: string; n: number }>) => {
    const { total, before, values } = overTime(rows, data!.days, data!.today);
    const moved = changeLabel(total, before, 'starts');
    const note = !moved ? `Last ${RANGES[data!.days]}` : moved === 'Same as before' ? moved : `${moved} from the ${RANGES[data!.days]} before`;
    return { value: formatCount(total), note, points: values };
  };

  return (
    <>
      <Head title="Overview">
        <RangeSelect value={range} onChange={setRange} />
      </Head>
      <Status of={overview} />
      {alerts.length > 0 && (
        <section className="admin-alerts" aria-label="Needs a look">
          <h2>Needs a look</h2>
          <ul>
            {alerts.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </section>
      )}
      {data && (
        <>
          <div className="tiles" aria-busy={overview.loading}>
            <Tile title="Sign-ups" to={{ view: 'people' }} {...since(data.signUps)} />
            <Tile title="New workspaces" to={{ view: 'workspaces' }} {...since(data.workspaces)} />
            <Tile title="AI replies" to={{ view: 'ai' }} {...since(data.ai.map((d) => ({ day: d.day, n: d.replies })))} />
          </div>
          <div className="tiles">
            {data.revenue && (
              <Tile
                title="Monthly revenue"
                to={{ view: 'revenue' }}
                value={formatDollars(data.revenue.monthly)}
                note={`${data.revenue.paying} paying, at list prices`}
              />
            )}
            <Tile title="Active workspaces" value={formatCount(data.totals.active)} note={`Last 7 days, of ${formatCount(data.totals.workspaces)}`} to={{ view: 'workspaces' }} />
            <Tile title="Apps connected" value={formatCount(data.totals.connected)} note="Workspaces whose app asked for a flow in 7 days" />
            <Tile
              title="People who saw a flow"
              value={people.data ? formatCount(people.data.people) : people.error ? 'Unknown' : '…'}
              note={people.data ? `This month. ${formatCount(people.data.before)} in all of last month` : people.error ? 'Couldn’t be counted' : 'Counting…'}
            />
          </div>
          <DaysChart
            title="Accounts in total"
            about="Days are in UTC, and today isn’t over yet. Accounts that were deleted since don’t count."
            range={data.days}
            today={data.today}
            lines={[{ label: 'Accounts', rows: data.signUps, endsAt: data.totals.users }]}
          />
          <div className="admin-columns">
            <Card
              title="Most people this month"
              about={people.data && people.data.missing > 0 ? `${people.data.missing} workspaces couldn’t be asked, so the totals are too low.` : 'Workspaces close to their limit may want a bigger plan.'}
            >
              <Status of={people} />
              {people.data?.workspaces.length === 0 && <p className="modal-sub">No app has shown a flow since last month.</p>}
              {people.data && people.data.workspaces.length > 0 && (
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th scope="col">Workspace</th>
                      <th scope="col">Plan</th>
                      <th scope="col" className="num">
                        People
                      </th>
                      <th scope="col" className="num">
                        Of its limit
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {people.data.workspaces.slice(0, 8).map((w) => {
                      const share = w.limit ? Math.round((w.people / w.limit) * 100) : null;
                      return (
                        <tr key={w.id}>
                          <th scope="row">
                            <AdminLink to={{ view: 'workspaces', id: w.id }}>{w.name}</AdminLink>
                          </th>
                          <td>
                            <PlanBadge of={{ plan: w.plan, grant: null, subscription: null, eraseAt: null }} />
                          </td>
                          <td className="num">{formatCount(w.people)}</td>
                          <td className={`num${share !== null && share >= 80 ? ' bad' : ''}`}>{share === null ? 'No limit' : w.people > 0 && share === 0 ? 'Under 1%' : `${share}%`}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </Card>
            <Card title="How people sign in" about={`${formatCount(data.totals.users)} accounts. Someone can use more than one way.`}>
              <ul className="admin-bars">
                {data.ways.map((w) => (
                  <li key={w.provider}>
                    <span>{PROVIDERS[w.provider] ?? w.provider}</span>
                    <span className="admin-bar" aria-hidden="true">
                      <span style={{ width: `${(w.n / Math.max(1, data.totals.users)) * 100}%` }} />
                    </span>
                    <strong>{formatCount(w.n)}</strong>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
