import React, { useEffect, useId, useRef, useState } from 'react';
import type { SplitPlatform } from '@kopees/core';
import type { FlowCard } from './homeCards';
import { addResults, biggestDrop, fetchResults, formatCount, isLinear, type FlowResults } from './results';

const PLATFORMS: Array<{ id: SplitPlatform | undefined; label: string }> = [
  { id: undefined, label: 'Everyone' },
  { id: 'ios', label: 'iOS' },
  { id: 'android', label: 'Android' },
];

/** How one flow did: who started, who finished, and how many reached each screen. */
export function ResultsDialog({ card, onClose }: { card: FlowCard; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [platform, setPlatform] = useState<SplitPlatform | undefined>();
  const [results, setResults] = useState<FlowResults | 'loading' | 'error'>('loading');
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  useEffect(() => {
    let active = true;
    setResults('loading');
    const places = card.uses?.length ? card.uses : [card];
    Promise.all(places.map(async ({ placement, variantId }) => (await fetchResults(placement, platform)).find((r) => r.variantId === variantId)))
      .then((all) => active && setResults(addResults(all.filter((r) => r !== undefined)) ?? 'error'))
      .catch(() => active && setResults('error'));
    return () => {
      active = false;
    };
  }, [card, platform]);

  return (
    <dialog ref={ref} className="modal-panel home-dialog" aria-labelledby={titleId} onClose={onClose}>
      <div className="home-dialog-body">
        <h2 id={titleId}>Results: {card.name}</h2>
        <div role="group" aria-label="Platform" className="home-results-platforms">
          {PLATFORMS.map(({ id, label }) => (
            <button key={label} type="button" className="home-nav" aria-pressed={platform === id} onClick={() => setPlatform(id)}>
              {label}
            </button>
          ))}
        </div>
        <div aria-live="polite" aria-busy={results === 'loading'}>
          {results === 'loading' && <p className="modal-sub">Loading results…</p>}
          {results === 'error' && <p className="home-dialog-error">Couldn’t load the results. Close this and try again.</p>}
          {typeof results === 'object' && <ResultsView card={card} results={results} />}
        </div>
        <p className="modal-sub">
          Each person counts once per step, since the flow was first published. The numbers stay when it stops being live.
          {(card.uses?.length ?? 0) > 1 && ` They’re added up over ${card.uses!.length} campaigns, so someone in two of them counts twice.`}
          {platform && ' People counted before Kopees recorded platforms are only under Everyone.'}
        </p>
        <div className="home-dialog-actions">
          <button type="button" className="ghost-btn" onClick={() => ref.current?.close()}>
            Close
          </button>
        </div>
      </div>
    </dialog>
  );
}

export function ResultsView({ card, results }: { card: Pick<FlowCard, 'flow' | 'unpublishedChanges'>; results: FlowResults }) {
  if (results.starts === 0) return <p className="modal-sub">No one has started this flow yet.</p>;
  const names = new Map(card.flow.screens.map((s) => [s.id, s.name]));
  // The numbers belong to the published flow; with unpublished changes the draft's order may differ.
  const drop = !card.unpublishedChanges && isLinear(card.flow) ? biggestDrop(results.steps) : null;
  return (
    <>
      <dl className="home-results-totals">
        <div>
          <dt>Started</dt>
          <dd>{formatCount(results.starts)}</dd>
        </div>
        <div>
          <dt>Completed</dt>
          <dd>{formatCount(results.completions)}</dd>
        </div>
        <div>
          <dt>Completion</dt>
          <dd>{results.completionRate}%</dd>
        </div>
      </dl>
      <div className="home-traffic-scroll">
        <table className="home-traffic home-results">
          <thead>
            <tr>
              <th scope="col">Screen</th>
              <th scope="col">People</th>
              <th scope="col">Of starters</th>
            </tr>
          </thead>
          <tbody>
            {results.steps.map((step) => (
              <tr key={step.screenId} className={drop?.screenId === step.screenId ? 'drop' : undefined}>
                <th scope="row">
                  {names.get(step.screenId) ?? step.screenId}
                  <span className="home-results-bar" aria-hidden="true">
                    <span style={{ width: `${step.conversionFromStart}%` }} />
                  </span>
                  {drop?.screenId === step.screenId && <span>Most people leave here ({formatCount(drop.lost)})</span>}
                </th>
                <td>{formatCount(step.views)}</td>
                <td>{step.conversionFromStart}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
