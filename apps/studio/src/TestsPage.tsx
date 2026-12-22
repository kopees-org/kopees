import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from './apiConfig';
import { PLATFORM_LABEL, campaignsOn, commonScreens, moved, statusOf, takenBy, testablePlacements, verdictText, type AbTest, type TestPlatform } from './abTests';
import { toFlowCards, type FlowCard } from './homeCards';
import { HomeDialog } from './HomeDialogs';
import { IconPlus } from './icons';
import { request } from './request';
import { formatCount } from './results';
import { evenShares, platformShares } from './traffic';
import './styles/home-page.css';
import './styles/tests-page.css';

type Loaded = { status: 'loading' } | { status: 'error' } | { status: 'ok'; tests: AbTest[]; cards: FlowCard[] };

interface TestsPageProps {
  /** Saves edits that are still on their way, so the flows are up to date. */
  beforeLoad: () => Promise<void>;
  onOpenDraft: (draftId: string) => Promise<boolean>;
  /** Who sees which flow changed. */
  onChanged: () => void;
  onOpenHome: () => void;
}

/** A change to a campaign that waits for a yes, because live apps show it. */
type Pending = { kind: 'shares'; test: AbTest } | { kind: 'end'; test: AbTest; winner?: string } | { kind: 'pause' | 'resume'; test: AbTest } | { kind: 'move'; test: AbTest; ids: string[] };

/** Campaigns (DESIGN.md → Studio UX v2): published flows share the people a campaign is for, and the page says which does better. */
export function TestsPage({ beforeLoad, onOpenDraft, onChanged, onOpenHome }: TestsPageProps) {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [selected, setSelected] = useState<string | 'new' | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  const load = useCallback(async () => {
    try {
      await beforeLoad();
      const [tests, drafts] = await Promise.all([request('/v1/studio/tests', 'GET'), apiFetch('/v1/studio/drafts')]);
      if (!drafts.ok) throw new Error();
      setLoaded({ status: 'ok', tests: (tests as { tests: AbTest[] }).tests, cards: toFlowCards(await drafts.json()) });
    } catch {
      setLoaded({ status: 'error' });
    }
  }, [beforeLoad]);
  useEffect(() => void load(), [load]);

  const change = async (run: () => Promise<unknown>): Promise<string | null> => {
    try {
      const { test } = (await run()) as { test?: AbTest };
      if (test) setSelected(test.id);
    } catch (err) {
      return err instanceof Error ? err.message : 'Something went wrong. Try again.';
    }
    await load();
    onChanged();
    return null;
  };

  const tests = loaded.status === 'ok' ? loaded.tests : [];
  const cards = loaded.status === 'ok' ? loaded.cards : [];
  const current = selected === 'new' ? undefined : (tests.find((t) => t.id === selected) ?? tests[0]);
  const ended = tests.filter((t) => t.endedAt);
  const open = tests.filter((t) => !t.endedAt);

  return (
    <main id="studio-main" className="home-page">
      <aside className="home-sidebar">
        <h1>Campaigns</h1>
        <button type="button" className="ghost-btn" disabled={loaded.status !== 'ok'} onClick={() => setSelected('new')}>
          <IconPlus size={12} /> New campaign
        </button>
        <nav aria-label="Campaigns">
          {[...new Set(open.map((t) => t.placement))].sort().map((placement) => (
            <NavGroup key={placement} title={placement} placement tests={open.filter((t) => t.placement === placement)} current={current} onSelect={setSelected} />
          ))}
          {ended.length > 0 && <NavGroup title="Ended" tests={ended} current={current} onSelect={setSelected} />}
        </nav>
      </aside>
      <section className="home-main" aria-label={current?.name ?? 'New campaign'} aria-busy={loaded.status === 'loading'}>
        <div className="tests-body">
          {loaded.status === 'loading' && <p className="modal-sub">Loading campaigns…</p>}
          {loaded.status === 'error' && (
            <p className="home-dialog-error" role="alert">
              Couldn’t load the campaigns.{' '}
              <button type="button" className="ghost-btn" onClick={() => void load()}>
                Try again
              </button>
            </p>
          )}
          {loaded.status === 'ok' &&
            (current ? (
              <TestReport
                test={current}
                cards={cards}
                onRefresh={() => void load()}
                onOpenDraft={(id) => void onOpenDraft(id)}
                earlier={earlierThan(tests, current)}
                move={(by) => moved(campaignsOn(tests, current.placement).map((t) => t.id), current.id, by)}
                onMove={(ids) => setPending({ kind: 'move', test: current, ids })}
                onPause={() => setPending({ kind: current.paused ? 'resume' : 'pause', test: current })}
                onSplit={() => setPending({ kind: 'shares', test: current })}
                onEnd={(winner) => setPending({ kind: 'end', test: current, winner })}
              />
            ) : (
              <NewTest
                cards={cards}
                tests={tests}
                onOpenHome={onOpenHome}
                onStart={(body) => change(() => request('/v1/studio/tests', 'POST', body))}
              />
            ))}
        </div>
      </section>
      {pending?.kind === 'shares' ? (
        <SplitDialog
          test={pending.test}
          onSubmit={(shares) => change(() => request(`/v1/studio/tests/${encodeURIComponent(pending.test.id)}/shares`, 'PUT', { shares }))}
          onClose={() => setPending(null)}
        />
      ) : (
        pending && <ConfirmChange pending={pending} tests={tests} onSubmit={() => change(() => send(pending))} onClose={() => setPending(null)} />
      )}
    </main>
  );
}

/** The campaigns apps check before this one. */
function earlierThan(tests: AbTest[], test: AbTest): AbTest[] {
  const campaigns = campaignsOn(tests, test.placement);
  return campaigns.slice(0, Math.max(0, campaigns.indexOf(test)));
}

type Confirmed = Exclude<Pending, { kind: 'shares' }>;

function send(pending: Confirmed): Promise<unknown> {
  const { test } = pending;
  if (pending.kind === 'move') {
    return request(`/v1/studio/placements/${encodeURIComponent(test.placement)}/campaign-order`, 'PUT', { ids: pending.ids });
  }
  return request(`/v1/studio/tests/${encodeURIComponent(test.id)}/${pending.kind}`, 'POST', pending.kind === 'end' ? { winner: pending.winner } : {});
}

function NavGroup({
  title,
  placement = false,
  tests,
  current,
  onSelect,
}: {
  title: string;
  placement?: boolean;
  tests: AbTest[];
  current?: AbTest;
  onSelect: (id: string) => void;
}) {
  return (
    <section className="tests-nav-group" aria-label={title}>
      <h2 translate={placement ? 'no' : undefined}>{title}</h2>
      {tests.map((test) => {
        const status = statusOf(test);
        const place = campaignsOn(tests, test.placement).indexOf(test) + 1;
        return (
          <button key={test.id} type="button" className="home-nav" aria-current={current === test ? 'page' : undefined} onClick={() => onSelect(test.id)}>
            <span className="tests-nav-name">
              {place > 0 && `${place}. `}
              {test.name}
            </span>
            <span className={`home-status ${status === 'Running' ? 'live' : 'stopped'}`}>{status}</span>
          </button>
        );
      })}
    </section>
  );
}

/** Says what apps will do after the change, before it's made. */
export function ConfirmChange({ pending, tests, onSubmit, onClose }: { pending: Confirmed; tests: AbTest[]; onSubmit: () => Promise<string | null>; onClose: () => void }) {
  const { kind, test } = pending;
  const people = test.platform === 'all' ? 'everyone' : `everyone on ${PLATFORM_LABEL[test.platform]}`;
  const winner = kind === 'end' ? test.variants.find((v) => v.id === pending.winner) : undefined;
  const title = winner
    ? `Make “${winner.name}” live?`
    : kind === 'end'
      ? `End “${test.name}”?`
      : kind === 'pause'
        ? `Pause “${test.name}”?`
        : kind === 'resume'
          ? `Resume “${test.name}”?`
          : 'Change the order?';
  return (
    <HomeDialog title={title} submitLabel="Update live apps" busyLabel="Updating…" onSubmit={onSubmit} onClose={onClose}>
      {kind === 'move' ? (
        <>
          <p className="modal-sub">
            Apps that ask for <strong translate="no">{test.placement}</strong> will check the campaigns in this order. People get the first one that’s for
            them, so some may see a different flow.
          </p>
          <ol className="tests-confirm">
            {pending.ids.map((id) => {
              const t = tests.find((x) => x.id === id);
              return (
                <li key={id}>
                  {t?.name} · {t && PLATFORM_LABEL[t.platform]}
                  {t?.paused && ' · Paused'}
                </li>
              );
            })}
          </ol>
        </>
      ) : (
        <p className="modal-sub">
          {winner
            ? `The campaign ends, and “${winner.name}” becomes the normal flow on this placement for ${people}. People in another campaign keep that campaign’s flows.`
            : kind === 'end'
              ? test.campaign
                ? 'The campaign stops counting and keeps its results. Its people get the next campaign that’s for them, or the placement’s normal split.'
                : 'The test stops counting and keeps its results. Apps keep the same split until you change it.'
              : kind === 'pause'
                ? 'Its people get the next campaign that’s for them, or the placement’s normal split. It keeps its results and its place in the order.'
                : `It takes back its place in the order, and gives ${people} who isn’t in an earlier campaign one of its flows.`}
        </p>
      )}
    </HomeDialog>
  );
}

/** A new split between the campaign's flows. Every flow keeps at least 1%, so nobody loses theirs. */
export function SplitDialog({ test, onSubmit, onClose }: { test: AbTest; onSubmit: (shares: Record<string, number>) => Promise<string | null>; onClose: () => void }) {
  const [shares, setShares] = useState(() => Object.fromEntries(test.variants.map((v) => [v.id, v.share])));
  const total = Object.values(shares).reduce((a, b) => a + b, 0);
  const valid = total === 100 && Object.values(shares).every((s) => s > 0);
  return (
    <HomeDialog
      title={`Change the split of “${test.name}”`}
      submitLabel="Update live apps"
      busyLabel="Updating…"
      disabled={!valid}
      onSubmit={() => onSubmit(shares)}
      onClose={onClose}
    >
      <table className="home-traffic">
        <thead>
          <tr>
            <th scope="col">Flow</th>
            <th scope="col">New people</th>
          </tr>
        </thead>
        <tbody>
          {test.variants.map((v) => (
            <tr key={v.id}>
              <th scope="row">
                {v.name} <span translate="no">{v.id}</span>
              </th>
              <td>
                <input
                  type="number"
                  min={1}
                  max={99}
                  step={1}
                  aria-label={`${v.name} (${v.id}), percent of new people`}
                  value={shares[v.id]}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    const share = Math.max(0, Math.min(100, Math.round(e.target.valueAsNumber) || 0));
                    setShares((all) => ({ ...all, [v.id]: share }));
                  }}
                />
                %
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr aria-live="polite">
            <th scope="row">Total</th>
            <td className={total === 100 ? undefined : 'off'}>{total}%</td>
          </tr>
        </tfoot>
      </table>
      <p className="modal-sub">People keep the flow they already have. New people get the new split.</p>
    </HomeDialog>
  );
}

/** Tells people whose phones never reach this campaign, because an earlier one gets them. */
function TakenNote({ earlier, platform, isNew = false }: { earlier: AbTest[]; platform: TestPlatform; isNew?: boolean }) {
  const { some, all } = takenBy(earlier, platform);
  if (some.length === 0) return null;
  const names = some.map((t) => `“${t.name}”`).join(', ');
  return (
    <p className="tests-note" role="note">
      {all
        ? `${isNew ? 'Nobody will get this campaign at first' : 'Nobody gets this campaign now'}: ${names} ${some.length === 1 ? 'is' : 'are'} checked first and ${some.length === 1 ? 'gets' : 'get'} the same people. ${isNew ? 'You can move this one up after it starts.' : 'Move this one up to change that.'}`
        : `${names} ${some.length === 1 ? 'is' : 'are'} checked first, so ${[...new Set(some.map((t) => PLATFORM_LABEL[t.platform]))].join(' and ')} people don’t get this campaign.`}
    </p>
  );
}

const date = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function TestReport({
  test,
  cards,
  earlier,
  move,
  onRefresh,
  onOpenDraft,
  onMove,
  onPause,
  onSplit,
  onEnd,
}: {
  test: AbTest;
  cards: FlowCard[];
  /** Campaigns apps check before this one. */
  earlier: AbTest[];
  /** The placement's order with this one moved, or null when it can't move that way. */
  move: (by: -1 | 1) => string[] | null;
  onRefresh: () => void;
  onOpenDraft: (draftId: string) => void;
  onMove: (ids: string[]) => void;
  onPause: () => void;
  onSplit: () => void;
  onEnd: (winner?: string) => void;
}) {
  const verdict = verdictText(test);
  const running = !test.endedAt;
  const up = running ? move(-1) : null;
  const down = running ? move(1) : null;
  const draftOf = (variantId: string) => cards.find((c) => c.placement === test.placement && c.variantId === variantId);
  const { goal } = test;
  const goalName =
    goal.type === 'completed'
      ? 'Finished the flow'
      : `Reached “${draftOf(test.variants[0]!.id)?.flow.screens.find((s) => s.id === goal.screenId)?.name ?? goal.screenId}”`;
  const winner = test.variants.find((v) => v.id === test.winner);
  return (
    <>
      <header className="tests-head">
        <div>
          <h2>{test.name}</h2>
          <p className="modal-sub">
            <span translate="no">{test.placement}</span> · {PLATFORM_LABEL[test.platform]} · {date(test.startedAt)}
            {test.endedAt ? ` to ${date(test.endedAt)}` : test.paused ? ', paused' : ', still running'}
          </p>
        </div>
        {running && (
          <div className="tests-actions">
            <button type="button" className="ghost-btn" onClick={onRefresh}>
              Refresh
            </button>
            {test.campaign && (up || down) && (
              <>
                <button type="button" className="ghost-btn" disabled={!up} onClick={() => up && onMove(up)}>
                  Move up
                </button>
                <button type="button" className="ghost-btn" disabled={!down} onClick={() => down && onMove(down)}>
                  Move down
                </button>
              </>
            )}
            {test.campaign && (
              <button type="button" className="ghost-btn" onClick={onSplit}>
                Change split
              </button>
            )}
            {test.campaign && (
              <button type="button" className="ghost-btn" onClick={onPause}>
                {test.paused ? 'Resume' : 'Pause'}
              </button>
            )}
            <button type="button" className="ghost-btn" onClick={() => onEnd()}>
              End
            </button>
          </div>
        )}
      </header>
      {running && !test.paused && <TakenNote earlier={earlier} platform={test.platform} />}
      <div className={`tests-verdict ${test.verdict.status}`} role="status">
        <strong>{verdict.title}</strong>
        <p>{verdict.detail}</p>
      </div>
      {test.endedBy === 'split_changed' && <p className="modal-sub">This test ended because someone changed who sees these flows.</p>}
      {winner && <p className="modal-sub">“{winner.name}” was made live when the campaign ended.</p>}
      <div className="tests-scroll">
        <table className="home-traffic home-results">
          <thead>
            <tr>
              <th scope="col">Flow</th>
              <th scope="col">Users</th>
              <th scope="col">Started</th>
              <th scope="col">{goalName}</th>
              <th scope="col">Rate</th>
              <th scope="col">Beats control</th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {test.variants.map((v, i) => {
              const draft = draftOf(v.id);
              return (
                <tr key={v.id}>
                  <th scope="row">
                    {v.name} <span translate="no">{v.id}</span>
                    {i === 0 && <span> · Control</span>}
                    <span className="home-results-bar" aria-hidden="true">
                      <span style={{ width: `${v.rate}%` }} />
                    </span>
                    {v.changed && <span>Published again since it started, so its numbers mix versions</span>}
                  </th>
                  <td>{v.share}%</td>
                  <td>{formatCount(v.starts)}</td>
                  <td>{formatCount(v.reached)}</td>
                  <td>{v.starts > 0 ? `${v.rate}%` : 'None yet'}</td>
                  <td>{i === 0 ? '' : v.chance === null ? 'None yet' : `${Math.min(99, Math.max(1, v.chance))}% chance`}</td>
                  <td className="tests-row-actions">
                    {draft && !draft.archived && (
                      <button type="button" className="home-card-action" aria-label={`Edit: ${v.name}`} onClick={() => onOpenDraft(draft.draftId)}>
                        Edit
                      </button>
                    )}
                    {running && (
                      <button type="button" className="home-card-action" aria-label={`Make live: ${v.name}`} onClick={() => onEnd(v.id)}>
                        Make live
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="modal-sub">Only people this campaign gave a flow are counted, once per flow.</p>
    </>
  );
}

/** The flows a campaign can use, the ones with the most users first, so the live one is the default control. */
function publishedOn(cards: FlowCard[], placement: string): FlowCard[] {
  const users = ({ published }: FlowCard) => {
    const { ios, android } = platformShares(published!);
    return ios + android;
  };
  return cards.filter((c) => c.placement === placement && c.published && !c.archived).sort((a, b) => users(b) - users(a));
}

export function NewTest({
  cards,
  tests,
  onOpenHome,
  onStart,
}: {
  cards: FlowCard[];
  tests: AbTest[];
  onOpenHome: () => void;
  onStart: (body: unknown) => Promise<string | null>;
}) {
  const placements = testablePlacements(cards);
  const [name, setName] = useState('');
  const [placement, setPlacement] = useState(placements[0] ?? '');
  const flows = publishedOn(cards, placement);
  const even = (ids: string[]) => Object.fromEntries(evenShares(ids.length).map((share, i) => [ids[i]!, share]));
  const firstTwo = (p: string) => even(publishedOn(cards, p).slice(0, 2).map((c) => c.variantId));
  const [shares, setShares] = useState<Record<string, number>>(() => firstTwo(placement));
  const [control, setControl] = useState(() => Object.keys(shares)[0] ?? '');
  const [platform, setPlatform] = useState<TestPlatform>('all');
  const [goal, setGoal] = useState('');
  const [confirming, setConfirming] = useState(false);

  if (placements.length === 0) {
    return (
      <>
        <h2>Publish two flows to start a campaign</h2>
        <p className="modal-sub">
          A campaign shows different people different flows and finds the one more of them finish. Duplicate a flow on Home, change the copy, and publish both.
        </p>
        <button type="button" className="ghost-btn tests-start" onClick={onOpenHome}>
          Go to Home
        </button>
      </>
    );
  }

  const chosen = flows.filter((c) => c.variantId in shares);
  const total = Object.values(shares).reduce((a, b) => a + b, 0);
  const screens = commonScreens(chosen);
  const goalScreen = screens.find((s) => s.id === goal);
  const valid = name.trim() !== '' && chosen.length > 1 && total === 100 && chosen.every((c) => shares[c.variantId]! > 0);
  const others = campaignsOn(tests, placement);

  const pick = (p: string) => {
    const next = firstTwo(p);
    setPlacement(p);
    setShares(next);
    setControl(Object.keys(next)[0] ?? '');
  };
  const toggle = (id: string) => {
    const ids = flows.map((c) => c.variantId).filter((v) => (v === id ? !(v in shares) : v in shares));
    setShares(even(ids));
    if (!ids.includes(control)) setControl(ids[0] ?? '');
  };

  return (
    <>
    <form
      className="tests-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) setConfirming(true);
      }}
    >
      <h2>New campaign</h2>
      <label>
        Name
        <input value={name} maxLength={100} autoComplete="off" placeholder="Short or long quiz" onChange={(e) => setName(e.target.value)} />
      </label>
      {placements.length > 1 && (
        <label>
          Placement
          <select value={placement} onChange={(e) => pick(e.target.value)}>
            {placements.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
      )}
      <fieldset>
        <legend>Flows</legend>
        <table className="home-traffic">
          <thead>
            <tr>
              <th scope="col">Flow</th>
              <th scope="col">Control</th>
              <th scope="col">Users</th>
            </tr>
          </thead>
          <tbody>
            {flows.map((c) => {
              const on = c.variantId in shares;
              return (
                <tr key={c.variantId}>
                  <th scope="row">
                    <label className="tests-check">
                      <input type="checkbox" checked={on} onChange={() => toggle(c.variantId)} />
                      <span>
                        {c.name} <span translate="no">{c.variantId}</span>
                      </span>
                    </label>
                  </th>
                  <td>
                    <input
                      type="radio"
                      name="control"
                      aria-label={`${c.name} (${c.variantId}) is the control`}
                      checked={control === c.variantId}
                      disabled={!on}
                      onChange={() => setControl(c.variantId)}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      step={1}
                      disabled={!on}
                      aria-label={`${c.name} (${c.variantId}), percent of users`}
                      value={shares[c.variantId] ?? 0}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        const share = Math.max(0, Math.min(100, Math.round(e.target.valueAsNumber) || 0));
                        setShares((all) => ({ ...all, [c.variantId]: share }));
                      }}
                    />
                    %
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr aria-live="polite">
              <th scope="row">Total</th>
              <td />
              <td className={total === 100 ? undefined : 'off'}>{total}%</td>
            </tr>
          </tfoot>
        </table>
        <p className="modal-sub">The control is the flow the others are compared with, usually the one that’s live now.</p>
      </fieldset>
      <label>
        Who it’s for
        <select value={platform} onChange={(e) => setPlatform(e.target.value as TestPlatform)}>
          {(Object.keys(PLATFORM_LABEL) as TestPlatform[]).map((p) => (
            <option key={p} value={p}>
              {p === 'all' ? 'Everyone' : `Only ${PLATFORM_LABEL[p]}`}
            </option>
          ))}
        </select>
      </label>
      <label>
        Goal
        <select value={goalScreen ? goal : ''} onChange={(e) => setGoal(e.target.value)}>
          <option value="">Finish the flow</option>
          {screens.map((s) => (
            <option key={s.id} value={s.id}>
              Reach “{s.name}”
            </option>
          ))}
        </select>
      </label>
      <TakenNote earlier={others} platform={platform} isNew />
      <button type="submit" className="primary-btn tests-start" disabled={!valid}>
        Start campaign
      </button>
    </form>
    {/* Outside the form: its own submit must not reach this one. */}
      {confirming && (
        <HomeDialog
          title={`Start “${name.trim()}”?`}
          submitLabel="Update live apps"
          busyLabel="Starting…"
          onSubmit={() =>
            onStart({
              name: name.trim(),
              placement,
              platform,
              goal: goalScreen ? { type: 'screen', screenId: goalScreen.id } : { type: 'completed' },
              controlId: control,
              shares,
            })
          }
          onClose={() => setConfirming(false)}
        >
          <p className="modal-sub">
            {platform === 'all' ? 'Apps' : `${PLATFORM_LABEL[platform]} apps`} that ask for <strong translate="no">{placement}</strong> will show:
          </p>
          <ul className="tests-confirm">
            {chosen.map((c) => (
              <li key={c.variantId}>
                {c.name}: {shares[c.variantId]}%
              </li>
            ))}
          </ul>
          <p className="modal-sub">
            {others.length > 0 && 'It’s checked after the campaigns already there. '}
            The placement’s normal split stays for everyone else.{' '}
            People see the published versions. Some may see a different flow than before.
          </p>
        </HomeDialog>
      )}
    </>
  );
}
