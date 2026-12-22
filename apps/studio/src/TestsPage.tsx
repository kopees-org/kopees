import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from './apiConfig';
import { PLATFORM_LABEL, commonScreens, testablePlacements, verdictText, type AbTest, type TestPlatform } from './abTests';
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

/** A/B tests (DESIGN.md → Studio UX v2): published flows share users, and the page says which does better. */
export function TestsPage({ beforeLoad, onOpenDraft, onChanged, onOpenHome }: TestsPageProps) {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [selected, setSelected] = useState<string | 'new' | null>(null);
  const [ending, setEnding] = useState<{ test: AbTest; winner?: string } | null>(null);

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
      const { test } = (await run()) as { test: AbTest };
      setSelected(test.id);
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
  const winnerName = ending?.test.variants.find((v) => v.id === ending.winner)?.name;

  return (
    <main id="studio-main" className="home-page">
      <aside className="home-sidebar">
        <h1>A/B tests</h1>
        <button type="button" className="ghost-btn" disabled={loaded.status !== 'ok'} onClick={() => setSelected('new')}>
          <IconPlus size={12} /> New test
        </button>
        <nav aria-label="Tests">
          {tests.map((test) => (
            <button
              key={test.id}
              type="button"
              className="home-nav"
              aria-current={current === test ? 'page' : undefined}
              onClick={() => setSelected(test.id)}
            >
              <span className="tests-nav-name">{test.name}</span>
              <span className={`home-status ${test.endedAt ? 'stopped' : 'live'}`}>{test.endedAt ? 'Ended' : 'Running'}</span>
            </button>
          ))}
        </nav>
      </aside>
      <section className="home-main" aria-label={current?.name ?? 'New test'} aria-busy={loaded.status === 'loading'}>
        <div className="tests-body">
          {loaded.status === 'loading' && <p className="modal-sub">Loading tests…</p>}
          {loaded.status === 'error' && (
            <p className="home-dialog-error" role="alert">
              Couldn’t load the tests.{' '}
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
                onEnd={(winner) => setEnding({ test: current, winner })}
              />
            ) : (
              <NewTest
                cards={cards}
                busyPlacements={tests.filter((t) => !t.endedAt).map((t) => t.placement)}
                onOpenHome={onOpenHome}
                onStart={(body) => change(() => request('/v1/studio/tests', 'POST', body))}
              />
            ))}
        </div>
      </section>
      {ending && (
        <HomeDialog
          title={winnerName ? `Make “${winnerName}” live?` : `End “${ending.test.name}”?`}
          submitLabel={winnerName ? 'Update live apps' : 'End test'}
          busyLabel="Ending…"
          onSubmit={() =>
            change(() => request(`/v1/studio/tests/${encodeURIComponent(ending.test.id)}/end`, 'POST', { winner: ending.winner }))
          }
          onClose={() => setEnding(null)}
        >
          <p className="modal-sub">
            {winnerName
              ? `The test ends, and ${ending.test.platform === 'all' ? 'everyone' : `everyone on ${PLATFORM_LABEL[ending.test.platform]}`} gets this flow.`
              : 'The test stops counting and keeps its results. People go back to the placement’s normal split.'}
          </p>
        </HomeDialog>
      )}
    </main>
  );
}

const date = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function TestReport({
  test,
  cards,
  onRefresh,
  onOpenDraft,
  onEnd,
}: {
  test: AbTest;
  cards: FlowCard[];
  onRefresh: () => void;
  onOpenDraft: (draftId: string) => void;
  onEnd: (winner?: string) => void;
}) {
  const verdict = verdictText(test);
  const running = !test.endedAt;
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
            {test.endedAt ? ` to ${date(test.endedAt)}` : ', still running'}
          </p>
        </div>
        {running && (
          <div className="tests-actions">
            <button type="button" className="ghost-btn" onClick={onRefresh}>
              Refresh
            </button>
            <button type="button" className="ghost-btn" onClick={() => onEnd()}>
              End test
            </button>
          </div>
        )}
      </header>
      <div className={`tests-verdict ${test.verdict.status}`} role="status">
        <strong>{verdict.title}</strong>
        <p>{verdict.detail}</p>
      </div>
      {test.endedBy === 'split_changed' && <p className="modal-sub">This test ended because someone changed who sees these flows.</p>}
      {winner && <p className="modal-sub">“{winner.name}” was made live when the test ended.</p>}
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
                    {v.changed && <span>Published again during the test, so its numbers mix versions</span>}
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
      <p className="modal-sub">Only people who start a flow while the test runs are counted, once per flow.</p>
    </>
  );
}

/** The flows a test can use, the ones with the most users first, so the live one is the default control. */
function publishedOn(cards: FlowCard[], placement: string): FlowCard[] {
  const users = ({ published }: FlowCard) => {
    const { ios, android } = platformShares(published!);
    return ios + android;
  };
  return cards.filter((c) => c.placement === placement && c.published && !c.archived).sort((a, b) => users(b) - users(a));
}

export function NewTest({
  cards,
  busyPlacements,
  onOpenHome,
  onStart,
}: {
  cards: FlowCard[];
  busyPlacements: string[];
  onOpenHome: () => void;
  onStart: (body: unknown) => Promise<string | null>;
}) {
  const testable = testablePlacements(cards);
  const placements = testable.filter((p) => !busyPlacements.includes(p));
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
        <h2>{testable.length > 0 ? 'A test is already running' : 'Publish two flows to test them'}</h2>
        <p className="modal-sub">
          {testable.length > 0
            ? 'Only one test can run on a placement at a time. End it to start another.'
            : 'An A/B test shows different people different flows and finds the one more of them finish. Duplicate a flow on Home, change the copy, and publish both.'}
        </p>
        {testable.length === 0 && (
          <button type="button" className="ghost-btn tests-start" onClick={onOpenHome}>
            Go to Home
          </button>
        )}
      </>
    );
  }

  const chosen = flows.filter((c) => c.variantId in shares);
  const total = Object.values(shares).reduce((a, b) => a + b, 0);
  const screens = commonScreens(chosen);
  const goalScreen = screens.find((s) => s.id === goal);
  const valid = name.trim() !== '' && chosen.length > 1 && total === 100 && chosen.every((c) => shares[c.variantId]! > 0);
  const leftOut = flows.length - chosen.length;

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
      <h2>New test</h2>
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
        Who’s in the test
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
      <button type="submit" className="primary-btn tests-start" disabled={!valid}>
        Start test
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
            {leftOut > 0 && `${leftOut === 1 ? 'The other flow gets' : `The other ${leftOut} flows get`} no users there. `}
            People see the published versions. Some may see a different flow than before.
          </p>
        </HomeDialog>
      )}
    </>
  );
}
