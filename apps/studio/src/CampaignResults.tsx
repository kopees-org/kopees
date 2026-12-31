import React, { useEffect, useMemo, useState } from 'react';
import { FlowSchema, type Flow } from '@kopees/core';
import type { AbTest } from './abTests';
import {
  CHARTS,
  PLATFORMS,
  addDays,
  compareAnswers,
  measure,
  onPlatform,
  toFunnel,
  versionsIn,
  type Breakdown,
  type ChangeRow,
  type ChartId,
  type DailyRow,
  type PlatformFilter,
  type Range,
} from './analytics';
import { EVERYONE_ELSE, type Campaign } from './campaigns';
import { formatValue } from './LineChart';
import { ChartView, Select, rangeOptions } from './MetricChart';
import { reasonOf, request } from './request';
import { biggestDrop, formatCount, isLinear } from './results';
import { hrefOf, isPlainClick } from './shell/route';
import './styles/analytics-page.css';

/** The published flows of one placement. Flows this Studio can't parse are skipped, not thrown. */
export function publishedFlows(body: unknown, placement: string): Flow[] {
  const list = (body as { placements?: Array<{ placement: string; variants: Array<{ id: string; flow: unknown }> }> } | null)?.placements ?? [];
  return (list.find((p) => p.placement === placement)?.variants ?? []).flatMap(({ id, flow }) => {
    const parsed = FlowSchema.safeParse(flow);
    return parsed.success ? [{ ...parsed.data, variantId: id }] : [];
  });
}

const flowsOf = async (placement: string) => publishedFlows(await request('/v1/studio/placements', 'GET'), placement);

type Loaded<T> = { data: T | null; failed: string | null; retry: () => void };

/** Loads when `load` changes. The old data stays until the new arrives. */
function useLoaded<T>(load: () => Promise<T>): Loaded<T> {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    load()
      .then((next) => {
        if (!active) return;
        setFailed(null);
        setData(next);
      })
      .catch((err) => active && setFailed(reasonOf(err)));
    return () => {
      active = false;
    };
  }, [load, attempt]);
  return { data, failed, retry: () => setAttempt((n) => n + 1) };
}

function LoadState({ failed, retry }: Pick<Loaded<unknown>, 'failed' | 'retry'>) {
  return failed ? (
    <p className="home-dialog-error" role="alert">
      Couldn’t load the numbers. {failed}{' '}
      <button type="button" className="ghost-btn" onClick={retry}>
        Try again
      </button>
    </p>
  ) : (
    <p className="modal-sub" role="status">
      Loading numbers…
    </p>
  );
}

interface CampaignData {
  range: Range;
  today: string;
  rows: DailyRow[];
  changes: ChangeRow[];
  historyDays: number | null;
  flows: Flow[];
}

/** Everyone in a campaign, over time: a chart, then its flows side by side. */
export function EveryoneResults({ campaign }: { campaign: Campaign }) {
  const [range, setRange] = useState<Range>(28);
  // `campaign` is a new object after Refresh, which loads the numbers again.
  const load = useMemo(
    () => async (): Promise<CampaignData | null> => {
      if (campaign.starts === 0) return null;
      const today = new Date().toISOString().slice(0, 10);
      // Twice the range: the period before is what the change compares with.
      const [body, flows] = await Promise.all([
        request(`/v1/studio/analytics/${encodeURIComponent(campaign.placement)}/daily?from=${addDays(today, 1 - 2 * range)}&to=${today}`, 'GET'),
        flowsOf(campaign.placement),
      ]);
      const { daily, changes = [], historyDays = null } = body as { daily: DailyRow[]; changes?: ChangeRow[]; historyDays?: number | null };
      return { range, today, rows: daily, changes, historyDays, flows };
    },
    [campaign, range],
  );
  const { data, failed, retry } = useLoaded(load);
  if (campaign.starts === 0) return <p className="home-note">No one has started a flow here yet. The numbers show up as soon as someone does.</p>;
  if (failed || !data) return <LoadState failed={failed} retry={retry} />;
  return <EveryoneNumbers data={data} range={range} onRange={setRange} />;
}

export function EveryoneNumbers({ data, range, onRange }: { data: CampaignData; range: Range; onRange: (range: Range) => void }) {
  const [metric, setMetric] = useState<ChartId>('starts');
  const [platform, setPlatform] = useState<PlatformFilter>('all');
  const [version, setVersion] = useState('');
  const [breakdown, setBreakdown] = useState<Breakdown>('flow');
  const versions = versionsIn(data.rows);
  // Another range may not have the picked version.
  const appVersion = versions.includes(version) ? version : '';
  const shownBy = breakdown === 'version' && versions.length === 0 ? 'flow' : breakdown;
  const rows = onPlatform(data.rows, platform).filter((r) => !appVersion || r.appVersion === appVersion);
  const now = rows.filter((r) => r.day >= addDays(data.today, 1 - data.range));
  return (
    <div className="analytics-body results-body">
      <div className="analytics-filters">
        <Select label="Dates" value={String(range)} onChange={(v) => onRange(Number(v) as Range)} options={rangeOptions(data.historyDays)} />
        <Select label="Platform" value={platform} onChange={(v) => setPlatform(v as PlatformFilter)} options={Object.entries(PLATFORMS)} />
        {versions.length > 0 && <Select label="App version" value={appVersion} onChange={setVersion} options={[['', 'All versions'], ...versions.map((v) => [v, v] as const)]} />}
      </div>
      {/* While new numbers load, the old ones stay, faded. */}
      <div className="analytics-chart results-sections" aria-busy={data.range !== range}>
        <section className="results-section" aria-labelledby="results-metric">
          <h3 id="results-metric">Over time</h3>
          <div className="analytics-filters">
            <Select label="Number" value={metric} onChange={(v) => setMetric(v as ChartId)} options={Object.entries(CHARTS).map(([id, { label }]) => [id, label] as const)} />
            <Select
              label="Break down by"
              value={shownBy}
              onChange={(v) => setBreakdown(v as Breakdown)}
              options={[['flow', 'Flow'], ['none', 'Nothing'], ['platform', 'Platform'], ...(versions.length > 0 ? [['version', 'App version'] as const] : [])]}
            />
          </div>
          <p className="modal-sub">{CHARTS[metric].about}</p>
          <ChartView chart={metric} rows={rows} changes={data.changes} range={data.range} today={data.today} breakdown={shownBy} groups={data.flows.map((f) => ({ id: f.variantId, name: f.name }))} />
        </section>
        {now.length > 0 && (
          <>
            <FlowComparison rows={now} flows={data.flows} />
            <Funnels rows={now} flows={data.flows} />
            <Quizzes rows={now} flows={data.flows} />
          </>
        )}
      </div>
      <p className="modal-sub">
        Each person counts once per flow, on the day they first got there. Days are in UTC, and today isn’t over yet.
        {platform !== 'all' && ' People counted before Kopees recorded platforms are only under Everyone.'}
        {appVersion && ' People count under the version of your app they had that day.'}
      </p>
    </div>
  );
}

/** Funnel and quiz answers of the people one audience gave a flow, since it started. */
export function AudienceDetails({ test, onEveryone }: { test: AbTest; onEveryone: () => void }) {
  // `test` is a new object after Refresh, which loads the numbers again.
  const load = useMemo(
    () => async () => {
      const [body, flows] = await Promise.all([request(`/v1/studio/tests/${encodeURIComponent(test.id)}/counts`, 'GET'), flowsOf(test.placement)]);
      return { rows: (body as { counts: Array<Omit<DailyRow, 'day'>> }).counts.map((c) => ({ ...c, day: '' })), flows };
    },
    [test],
  );
  const { data, failed, retry } = useLoaded(load);
  if (!test.campaign) return <p className="modal-sub">This test is from before campaigns, so it has no screen funnel or quiz answers of its own.</p>;
  if (failed || !data) return <LoadState failed={failed} retry={retry} />;
  return <AudienceNumbers test={test} rows={data.rows} flows={data.flows} onEveryone={onEveryone} />;
}

export function AudienceNumbers({ test, rows, flows, onEveryone }: { test: AbTest; rows: DailyRow[]; flows: Flow[]; onEveryone: () => void }) {
  // In the audience's own order, so the flow the others are compared with comes first.
  const own = test.variants.flatMap((v) => flows.find((f) => f.variantId === v.id) ?? []);
  if (rows.length === 0 || own.length === 0) return null;
  return (
    <div className="analytics-body results-body results-sections">
      <Funnels rows={rows} flows={own} />
      <Quizzes rows={rows} flows={own} />
      <p className="modal-sub">
        These count since the audience started. For a chart over time, open{' '}
        <a
          href={hrefOf({ page: 'tests', campaign: test.placement, audience: EVERYONE_ELSE, tab: 'results' })}
          onClick={(e) => {
            if (!isPlainClick(e)) return;
            e.preventDefault();
            onEveryone();
          }}
        >
          everyone in this campaign
        </a>
        .
      </p>
    </div>
  );
}

const startsOf = (rows: DailyRow[], flow: Flow) => measure(rows.filter((r) => r.variantId === flow.variantId), 'starts') ?? 0;

/** One row per flow, the one with the most starts first. */
export function FlowComparison({ rows, flows }: { rows: DailyRow[]; flows: Flow[] }) {
  const lines = flows
    .map((flow) => ({ flow, own: rows.filter((r) => r.variantId === flow.variantId) }))
    .filter(({ own }) => own.length > 0)
    .sort((a, b) => startsOf(b.own, b.flow) - startsOf(a.own, a.flow));
  if (lines.length === 0) return null;
  return (
    <section className="results-section" aria-labelledby="results-flows">
      <h3 id="results-flows">{lines.length > 1 ? 'Flows compared' : 'Flow'}</h3>
      <div className="campaign-scroll">
        <table className="campaign-table results">
          <thead>
            <tr>
              <th scope="col">Flow</th>
              <th scope="col">Started</th>
              <th scope="col">Completed</th>
              <th scope="col">Rate</th>
              <th scope="col">Typical time</th>
              <th scope="col">Notifications</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(({ flow, own }) => (
              <tr key={flow.variantId}>
                <th scope="row">{flow.name}</th>
                <td>{formatCount(measure(own, 'starts') ?? 0)}</td>
                <td>{formatCount(measure(own, 'completed') ?? 0)}</td>
                <td>{formatValue(measure(own, 'rate'), 'percent', '–')}</td>
                <td>{formatValue(measure(own, 'time'), 'seconds', '–')}</td>
                <td>{formatValue(measure(own, 'notifications'), 'percent', '–')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {lines.length > 1 && (
        <p className="modal-sub">These flows may not have started together or been shown to the same kind of people. For a fair comparison, add an audience with the flows you want to compare.</p>
      )}
    </section>
  );
}

/** Funnels next to each other before the rest wait behind a button. */
const SHOWN = 3;

/** A funnel per flow, next to each other. */
export function Funnels({ rows, flows }: { rows: DailyRow[]; flows: Flow[] }) {
  const [all, setAll] = useState(false);
  const active = flows.filter((f) => startsOf(rows, f) > 0);
  // The busiest ones, in the order they came.
  const top = [...active].sort((a, b) => startsOf(rows, b) - startsOf(rows, a)).slice(0, SHOWN);
  const shown = all ? active : active.filter((f) => top.includes(f));
  if (active.length === 0) return null;
  return (
    <section className="results-section" aria-labelledby="results-funnel">
      <h3 id="results-funnel">Screen funnel</h3>
      <p className="modal-sub">How many people reached each screen, out of everyone who started.</p>
      <div className="funnels">
        {shown.map((flow) => (
          <FlowFunnel key={flow.variantId} rows={rows} flow={flow} />
        ))}
      </div>
      {active.length > SHOWN && (
        <button type="button" className="ghost-btn results-more" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer flows' : `Show all ${active.length} flows`}
        </button>
      )}
      <p className="modal-sub">Skips and back taps are counted in apps with version 0.9 or newer of the Kopees SDK.</p>
    </section>
  );
}

function FlowFunnel({ rows, flow }: { rows: DailyRow[]; flow: Flow }) {
  const { starts, completed, steps } = toFunnel(rows, flow);
  const linear = isLinear(flow);
  const drop = linear ? biggestDrop(steps) : null;
  return (
    <article className="funnel-card">
      <h4>{flow.name}</h4>
      <p className="modal-sub">
        {formatCount(starts)} started, {formatCount(completed)} finished
      </p>
      <ol className="funnel">
        {steps.map((step, i) => (
          <li key={step.screenId} className={drop?.screenId === step.screenId ? 'drop' : undefined}>
            <span className="funnel-name">{flow.screens[i]!.name}</span>
            <span className="funnel-value">
              <strong>{step.conversionFromStart}%</strong> {formatCount(step.views)}
            </span>
            <span className="funnel-track" aria-hidden="true">
              <span style={{ width: `${step.conversionFromStart}%` }} />
            </span>
            {(step.skipped > 0 || step.wentBack > 0) && (
              <span className="funnel-taps">
                {[step.skipped > 0 && `${formatCount(step.skipped)} skipped`, step.wentBack > 0 && `${formatCount(step.wentBack)} went back`].filter(Boolean).join(', ')}
              </span>
            )}
            {drop?.screenId === step.screenId && <span className="funnel-note">Most people leave here ({formatCount(drop.lost)})</span>}
          </li>
        ))}
      </ol>
      {!linear && <p className="modal-sub">This flow has branches, so not everyone sees every screen.</p>}
    </article>
  );
}

/** What people picked, one table per question and one column per flow that asks it. */
export function Quizzes({ rows, flows }: { rows: DailyRow[]; flows: Flow[] }) {
  const quizzes = compareAnswers(rows, flows.filter((f) => startsOf(rows, f) > 0));
  return (
    <section className="results-section" aria-labelledby="results-quizzes">
      <h3 id="results-quizzes">Quiz answers</h3>
      {quizzes.length === 0 && <p className="modal-sub">These flows have no quizzes. Add a single choice or multiple choice quiz to ask people something.</p>}
      {quizzes.map((quiz) => (
        <div key={quiz.id} className="campaign-scroll">
          <table className="campaign-table results quiz-table">
            <caption>
              {quiz.question}
              {quiz.multiple && <small>People could pick more than one</small>}
            </caption>
            <thead>
              <tr>
                <th scope="col">Answer</th>
                {quiz.flows.map((f) => (
                  <th key={f.id} scope="col">
                    {f.name}
                    <small>{f.answered === 0 ? 'No answers yet' : `${formatCount(f.answered)} answered`}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {quiz.options.map((option) => (
                <tr key={option.id}>
                  <th scope="row">{option.label}</th>
                  {option.cells.map((cell, i) => (
                    <td key={quiz.flows[i]!.id}>
                      {cell ? (
                        <>
                          <strong>{cell.share}%</strong> {formatCount(cell.users)}
                          <span className="funnel-track" aria-hidden="true">
                            <span style={{ width: `${cell.share}%` }} />
                          </span>
                        </>
                      ) : (
                        'Not an option'
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {quizzes.length > 0 && <p className="modal-sub">Percentages are of the people who answered. Someone who changes their answer counts for both.</p>}
    </section>
  );
}
