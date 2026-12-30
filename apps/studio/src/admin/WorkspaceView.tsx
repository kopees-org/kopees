import React, { useState } from 'react';
import { addDays } from '../analytics';
import { formatCount } from '../results';
import { formatDate, type Member, type WorkspaceDetail } from './adminData';
import { ActionButton, AdminLink, Ago, Card, DaysChart, Head, LogTable, PlanBadge, Status, change, useAdmin } from './parts';
import { nextFor } from './RevenueView';

type Detail = Omit<WorkspaceDetail, 'members'> & { members: Member[] };

const REGIONS = { eu: 'European Union', us: 'United States', apac: 'Asia-Pacific' } as const;

export function WorkspaceView({ id }: { id: string }) {
  const path = `workspaces/${encodeURIComponent(id)}`;
  const workspace = useAdmin<Detail>(path);
  const { data, reload } = workspace;
  if (!data) {
    return (
      <>
        <Back />
        <Head title="Workspace" />
        <Status of={workspace} />
      </>
    );
  }
  const today = new Date().toISOString().slice(0, 10);
  const { setup, subscription } = data;
  return (
    <>
      <Back />
      <Head title={data.name}>
        <PlanBadge of={data} />
      </Head>
      {workspace.error && <Status of={workspace} />}
      {data.eraseAt && (
        <section className="admin-switch paused">
          <div>
            <h2>Deleted</h2>
            <p className="modal-sub">Its flows, results and keys are erased on {new Date(data.eraseAt).toLocaleString()}.</p>
          </div>
          <ActionButton label="Restore" title={`Restore “${data.name}”?`} submit="Restore" run={() => change('POST', `${path}/restore`)} onDone={reload}>
            <p className="modal-sub">Everyone who was in it can open it again, and its API keys work again. Only do this when its owner asks.</p>
          </ActionButton>
        </section>
      )}
      <dl className="admin-facts">
        <Fact name="Owner">{data.owner ?? 'None'}</Fact>
        <Fact name="Data region">{data.region ? REGIONS[data.region] : 'Automatic'}</Fact>
        <Fact name="Created"><Ago iso={data.createdAt} /></Fact>
        <Fact name="Active"><Ago iso={data.activeAt} /></Fact>
        <Fact name="App last seen"><Ago iso={data.appSeenAt} /></Fact>
        <Fact name="AI replies this month">{formatCount(data.aiReplies)}</Fact>
        <Fact name="App">{setup?.appName || 'Not told'}</Fact>
        <Fact name="Built with">{setup?.platforms?.join(', ') || 'Not told'}</Fact>
        <Fact name="Id"><code translate="no">{data.id}</code></Fact>
      </dl>
      {data.paidPlans && (
        <Card
          title="Plan"
          action={
            <div className="admin-actions">
              {data.customerId && (
                <>
                  <a className="ghost-btn" href={`https://dashboard.stripe.com/${data.stripeTest ? 'test/' : ''}customers/${encodeURIComponent(data.customerId)}`} target="_blank" rel="noreferrer">
                    Open in Stripe
                  </a>
                  <ActionButton label="Check with Stripe" title="Read the plan from Stripe again?" submit="Check now" busy="Asking Stripe…" run={() => change('POST', `${path}/sync-plan`)} onDone={reload}>
                    <p className="modal-sub">For when someone paid but doesn’t have their plan. It changes nothing at Stripe.</p>
                  </ActionButton>
                </>
              )}
              {data.grant ? (
                <ActionButton label="End free plan" title="End the free plan now?" submit="End it" danger run={() => change('DELETE', `${path}/grant`)} onDone={reload}>
                  <p className="modal-sub">The workspace goes back to what it pays for. What’s live stays live, but the smaller plan’s limits apply to new changes.</p>
                </ActionButton>
              ) : (
                !data.eraseAt && <GrantButton path={path} name={data.name} onDone={reload} />
              )}
            </div>
          }
        >
          <p className="admin-line">
            {subscription
              ? `Subscribed to ${subscription.plan === 'pro' ? 'Pro' : 'Team'}, ${subscription.interval === 'year' ? 'yearly' : 'monthly'}. ${nextFor({ subscription, monthly: ['active', 'trialing', 'past_due'].includes(subscription.status) ? 1 : 0 })}.`
              : 'No subscription.'}
            {data.grant && ` Given ${data.grant.plan === 'pro' ? 'Pro' : 'Team'} for free until ${formatDate(data.grant.until, 'UTC')}${data.grant.note ? `: ${data.grant.note}` : ''}.`}
          </p>
        </Card>
      )}
      <div className="admin-columns">
        <Card title="Members">
          <table className="admin-table">
            <tbody>
              {data.members.map((m) => (
                <tr key={m.userId}>
                  <th scope="row">
                    {m.name ?? m.email}
                    {m.name && <small>{m.email}</small>}
                  </th>
                  <td className="admin-role">{m.role}</td>
                  <td className="admin-dim">Joined <Ago iso={m.joinedAt} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Recent changes">
          <LogTable log={data.log.slice(0, 8)} />
        </Card>
      </div>
      <Card title="API keys" about="Keys are stored scrambled, so only their first characters can be shown.">
        {data.keys.length === 0 ? (
          <p className="modal-sub">It has none.</p>
        ) : (
          <div className="admin-scroll">
            <table className="admin-table wide">
              <thead>
                <tr>
                  <th scope="col">Key</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Last used</th>
                  <th scope="col">Created</th>
                  <th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data.keys.map((k) => (
                  <tr key={k.id}>
                    <th scope="row">
                      <code translate="no">{k.prefix}…</code>
                      {k.name && <small>{k.name}</small>}
                    </th>
                    <td>{k.kind === 'secret' ? 'Secret' : 'Publishable, in apps'}</td>
                    <td><Ago iso={k.lastUsedAt} /></td>
                    <td><Ago iso={k.createdAt} /></td>
                    <td className="num">
                      {k.revokedAt ? (
                        <span className="admin-dim">Revoked</span>
                      ) : (
                        <ActionButton
                          label="Revoke"
                          title={`Revoke ${k.prefix}…?`}
                          submit="Revoke key"
                          danger
                          run={() => change('POST', `${path}/keys/${encodeURIComponent(k.id)}/revoke`)}
                          onDone={reload}
                        >
                          <p className="modal-sub">
                            It stops working everywhere within two minutes, and can’t be turned back on.{' '}
                            {k.kind === 'publishable'
                              ? 'Apps with this key stop getting new flows. They show the flow they saved, or the one built into them, until an update has another key.'
                              : 'Scripts and AI tools that use it lose access.'}
                          </p>
                        </ActionButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {data.ai.length > 0 && <DaysChart title="AI replies" range={28} today={today} lines={[{ label: 'Replies', rows: data.ai }]} />}
    </>
  );
}

const Back = () => (
  <AdminLink to={{ view: 'workspaces' }} className="campaign-back">
    ← All workspaces
  </AdminLink>
);

const Fact = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

function GrantButton({ path, name, onDone }: { path: string; name: string; onDone: () => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [plan, setPlan] = useState('pro');
  const [until, setUntil] = useState(() => addDays(today, 90));
  const [note, setNote] = useState('');
  return (
    <ActionButton label="Give a free plan" title={`Give “${name}” a free plan`} submit="Give plan" disabled={!until} run={() => change('PUT', `${path}/grant`, { plan, until, note })} onDone={onDone}>
      <p className="modal-sub">It gets the plan’s limits right away, without paying. After the date it goes back to what it pays for, and what’s live stays live.</p>
      <label className="home-field">
        <span>Plan</span>
        <select value={plan} onChange={(e) => setPlan(e.target.value)}>
          <option value="pro">Pro</option>
          <option value="team">Team</option>
        </select>
      </label>
      <label className="home-field">
        <span>Last day (UTC)</span>
        <input type="date" required min={today} max={addDays(today, 729)} value={until} onChange={(e) => setUntil(e.target.value)} />
      </label>
      <label className="home-field">
        <span>Note, only for you</span>
        <input value={note} maxLength={200} autoComplete="off" placeholder="Early tester" onChange={(e) => setNote(e.target.value)} />
      </label>
    </ActionButton>
  );
}
