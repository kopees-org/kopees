import React, { useState } from 'react';
import { RANGES, addDays, type Range } from '../analytics';
import { formatCount } from '../results';
import { formatCompact, type Ai } from './adminData';
import { ActionButton, AdminLink, Card, DaysChart, Head, RangeSelect, Status, Tile, change, useAdmin } from './parts';

export function AiView() {
  const [range, setRange] = useState<Range>(28);
  const ai = useAdmin<Ai>(`ai?days=${range}`);
  const { data } = ai;
  const recent = data?.daily.filter((d) => d.day >= addDays(data.today, 1 - data.days)) ?? [];
  const sum = (key: 'replies' | 'inputTokens' | 'outputTokens') => recent.reduce((n, d) => n + d[key], 0);
  return (
    <>
      <Head title="AI agent">
        <RangeSelect value={range} onChange={setRange} />
      </Head>
      <Status of={ai} />
      {data && (
        <>
          <section className={`admin-switch${data.paused ? ' paused' : ''}`}>
            <div>
              <h2>{data.paused ? 'Paused for everyone' : data.model ? 'On' : 'Off on this server'}</h2>
              <p className="modal-sub">
                {data.paused
                  ? 'Nobody can send the agent a message. Everything else in Studio works.'
                  : data.model
                    ? `Uses ${data.model}. Pause it if costs jump or something is wrong.`
                    : 'It needs ANTHROPIC_API_KEY.'}
              </p>
            </div>
            {(data.model || data.paused) && (
              <ActionButton
                label={data.paused ? 'Turn back on' : 'Pause for everyone'}
                title={data.paused ? 'Turn the AI agent back on?' : 'Pause the AI agent for everyone?'}
                submit={data.paused ? 'Turn on' : 'Pause'}
                danger={!data.paused}
                run={() => change('PUT', 'ai', { paused: !data.paused })}
                onDone={ai.reload}
              >
                <p className="modal-sub">
                  {data.paused
                    ? 'People can send it messages again, up to their plan’s limit.'
                    : 'New messages get “The AI agent is paused for now”, in every workspace, paying ones too. Replies that already started finish. Live apps aren’t affected.'}
                </p>
              </ActionButton>
            )}
          </section>
          <div className="tiles" aria-busy={ai.loading}>
            <Tile title="Replies" value={formatCount(sum('replies'))} note={`Last ${RANGES[data.days]}`} />
            <Tile title="Tokens read" value={formatCompact(sum('inputTokens'))} note="Includes what came from the cache, which costs less" />
            <Tile title="Tokens written" value={formatCompact(sum('outputTokens'))} note="The most expensive part of a reply" />
          </div>
          <DaysChart title="Replies" range={data.days} today={data.today} lines={[{ label: 'Replies', rows: data.daily.map((d) => ({ day: d.day, n: d.replies })) }]} />
          <DaysChart title="Tokens written" range={data.days} today={data.today} lines={[{ label: 'Tokens written', rows: data.daily.map((d) => ({ day: d.day, n: d.outputTokens })) }]} />
          <Card
            title="Who uses it most"
            action={
              <a className="ghost-btn" href="https://platform.claude.com/usage" target="_blank" rel="noreferrer">
                Exact costs at Anthropic
              </a>
            }
          >
            {data.top.length === 0 ? (
              <p className="modal-sub">Nobody used it in these days.</p>
            ) : (
              <table className="admin-table">
                <thead>
                  <tr>
                    <th scope="col">Workspace</th>
                    <th scope="col" className="num">Replies</th>
                    <th scope="col" className="num">Tokens read</th>
                    <th scope="col" className="num">Tokens written</th>
                  </tr>
                </thead>
                <tbody>
                  {data.top.map((w) => (
                    <tr key={w.id}>
                      <th scope="row">{w.id === 'default' ? 'The server’s own workspace' : <AdminLink to={{ view: 'workspaces', id: w.id }}>{w.name}</AdminLink>}</th>
                      <td className="num">{formatCount(w.replies)}</td>
                      <td className="num">{formatCompact(w.inputTokens)}</td>
                      <td className="num">{formatCompact(w.outputTokens)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
    </>
  );
}
