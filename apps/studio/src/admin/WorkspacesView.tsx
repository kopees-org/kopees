import React, { useDeferredValue, useState } from 'react';
import { formatCount } from '../results';
import type { WorkspaceRow } from './adminData';
import { AdminLink, Ago, Head, Pick, PlanBadge, Status, useAdmin } from './parts';

const FILTERS = [
  ['all', 'All open'],
  ['free', 'Free'],
  ['pro', 'Pro'],
  ['team', 'Team'],
  ['granted', 'Given a plan'],
  ['problem', 'Payment failed'],
  ['deleted', 'Deleted'],
] as const;
const SORTS = [
  ['newest', 'Newest first'],
  ['active', 'Last active first'],
  ['ai', 'Most AI replies first'],
] as const;
const REGIONS = { eu: 'EU', us: 'US', apac: 'Asia-Pacific' } as const;
const PAGE = 50;

export function WorkspacesView() {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const [offset, setOffset] = useState(0);
  const search = useDeferredValue(q.trim());
  const list = useAdmin<{ rows: WorkspaceRow[]; more: boolean }>(`workspaces?${new URLSearchParams({ q: search, filter, sort, offset: String(offset) })}`);
  const from = (set: (v: string) => void) => (v: string) => {
    set(v);
    setOffset(0);
  };
  return (
    <>
      <Head title="Workspaces">
        <input type="search" aria-label="Search workspaces" placeholder="Name, email or id" value={q} autoComplete="off" spellCheck={false} onChange={(e) => from(setQ)(e.target.value)} />
        <div className="analytics-filters">
          <Pick label="Show" value={filter} onChange={from(setFilter)} options={FILTERS} />
          <Pick label="Order" value={sort} onChange={from(setSort)} options={SORTS} />
        </div>
      </Head>
      <Status of={list} />
      {list.data && (
        <div className="admin-scroll" aria-busy={list.loading}>
          <table className="admin-table wide">
            <thead>
              <tr>
                <th scope="col">Workspace</th>
                <th scope="col">Plan</th>
                <th scope="col">Region</th>
                <th scope="col" className="num">Members</th>
                <th scope="col" className="num">AI replies this month</th>
                <th scope="col">App last seen</th>
                <th scope="col">Active</th>
                <th scope="col">Created</th>
              </tr>
            </thead>
            <tbody>
              {list.data.rows.map((w) => (
                <tr key={w.id}>
                  <th scope="row">
                    <AdminLink to={{ view: 'workspaces', id: w.id }}>{w.name}</AdminLink>
                    <small>{w.owner ?? 'No owner'}</small>
                  </th>
                  <td><PlanBadge of={w} /></td>
                  <td>{w.region ? REGIONS[w.region] : <span className="admin-dim">Automatic</span>}</td>
                  <td className="num">{w.members}</td>
                  <td className="num">{formatCount(w.aiReplies)}</td>
                  <td><Ago iso={w.appSeenAt} /></td>
                  <td><Ago iso={w.activeAt} /></td>
                  <td><Ago iso={w.createdAt} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.data.rows.length === 0 && <p className="admin-none">No workspaces match.</p>}
        </div>
      )}
      <Pages offset={offset} more={list.data?.more ?? false} onChange={setOffset} />
    </>
  );
}

export function Pages({ offset, more, onChange }: { offset: number; more: boolean; onChange: (offset: number) => void }) {
  if (offset === 0 && !more) return null;
  return (
    <nav className="admin-pages" aria-label="Pages">
      <button type="button" className="ghost-btn" disabled={offset === 0} onClick={() => onChange(offset - PAGE)}>Previous</button>
      <span>From {offset + 1}</span>
      <button type="button" className="ghost-btn" disabled={!more} onClick={() => onChange(offset + PAGE)}>Next</button>
    </nav>
  );
}
