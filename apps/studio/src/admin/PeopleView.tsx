import React, { useDeferredValue, useState } from 'react';
import { useAuth } from '../AuthGate';
import type { UserRow } from './adminData';
import { ActionButton, Ago, Head, Status, change, useAdmin } from './parts';
import { Pages } from './WorkspacesView';

const WAYS: Record<string, string> = { github: 'GitHub', google: 'Google', email: 'Email code' };

/** People with a Studio account. Never the people who use customers' apps. */
export function PeopleView() {
  const auth = useAuth();
  const me = auth.mode === 'session' ? auth.user.id : null;
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const list = useAdmin<{ rows: UserRow[]; more: boolean }>(`users?${new URLSearchParams({ q: useDeferredValue(q.trim()), offset: String(offset) })}`);
  return (
    <>
      <Head title="People">
        <input
          type="search"
          aria-label="Search people"
          placeholder="Name or email"
          value={q}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setQ(e.target.value);
            setOffset(0);
          }}
        />
      </Head>
      <p className="modal-sub">Everyone with a Studio account, newest first.</p>
      <Status of={list} />
      {list.data && (
        <div className="admin-scroll" aria-busy={list.loading}>
          <table className="admin-table wide">
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">Signs in with</th>
                <th scope="col" className="num">Workspaces</th>
                <th scope="col">Last sign-in</th>
                <th scope="col">Joined</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {list.data.rows.map((u) => (
                <tr key={u.id}>
                  <th scope="row">
                    {u.name ?? u.email}
                    {u.name && <small>{u.email}</small>}
                  </th>
                  <td>{u.providers.map((p) => WAYS[p] ?? p).join(', ')}</td>
                  <td className="num">{u.workspaces}</td>
                  <td><Ago iso={u.signedInAt} none="Signed out" /></td>
                  <td><Ago iso={u.createdAt} /></td>
                  <td className="num">
                    {u.sessions > 0 && u.id !== me && (
                      <ActionButton
                        label="Sign out"
                        title={`Sign ${u.name ?? u.email} out everywhere?`}
                        submit="Sign out everywhere"
                        run={() => change('POST', `users/${encodeURIComponent(u.id)}/sign-out`)}
                        onDone={list.reload}
                      >
                        <p className="modal-sub">
                          Every browser they use Studio in ({u.sessions}) asks them to sign in again, within a minute. Edits that are saved stay. API keys keep working.
                        </p>
                      </ActionButton>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.data.rows.length === 0 && <p className="admin-none">Nobody matches.</p>}
        </div>
      )}
      <Pages offset={offset} more={list.data?.more ?? false} onChange={setOffset} />
    </>
  );
}
