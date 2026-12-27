import React, { useCallback, useEffect, useState } from 'react';
import { FlowSchema, type Flow } from '@kopees/core';
import {
  CHARTS,
  PLATFORMS,
  RANGES,
  addDays,
  bucketsFor,
  changeLabel,
  measure,
  onPlatform,
  sum,
  toAnswers,
  toFunnel,
  timeUnder,
  toMarks,
  toSeries,
  unitOf,
  versionsIn,
  type Breakdown,
  type ChangeRow,
  type ChartId,
  type DailyRow,
  type PlatformFilter,
  type Range,
} from './analytics';
import { LineChart, formatBucket, formatValue } from './LineChart';
import { request } from './request';
import { PageTitle } from './shell/PageTitle';
import { biggestDrop, formatCount, isLinear } from './results';
import './styles/home-page.css';
import './styles/analytics-page.css';

interface Placement {
  placement: string;
  /** Published flows, in published order. */
  flows: Flow[];
}

/** Reads the placements response. Flows this Studio can't parse are skipped, not thrown. */
export function toPlacements(body: unknown): Placement[] {
  const list = (body as { placements?: Array<{ placement: string; variants: Array<{ id: string; flow: unknown }> }> } | null)?.placements ?? [];
  return list
    .map(({ placement, variants }) => ({
      placement,
      flows: variants.flatMap(({ id, flow }) => {
        const parsed = FlowSchema.safeParse(flow);
        return parsed.success ? [{ ...parsed.data, variantId: id }] : [];
      }),
    }))
    .filter((p) => p.flows.length > 0);
}

type Data = { key: string; rows: DailyRow[]; changes: ChangeRow[]; today: string; historyDays: number | null };

/** Analytics (DESIGN.md → Studio UX v2): one big chart; the sidebar picks which. */
export function AnalyticsPage({
  chart,
  placement: preferred,
  onOpenConnect,
}: {
  chart: ChartId;
  /** The open flow's placement: shown first when it has published flows. */
  placement: string;
  onOpenConnect: () => void;
}) {
  const [placements, setPlacements] = useState<Placement[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [range, setRange] = useState<Range>(28);
  const [platform, setPlatform] = useState<PlatformFilter>('all');
  const [version, setVersion] = useState('');
  const [breakdown, setBreakdown] = useState<Breakdown>('none');
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    request('/v1/studio/placements', 'GET')
      .then((body) => setPlacements(toPlacements(body)))
      .catch(() => setFailed(true));
  }, [attempt]);

  const current = placements?.find((p) => p.placement === (picked ?? preferred)) ?? placements?.[0];
  const name = current?.placement;
  const key = JSON.stringify([name, range]);
  useEffect(() => {
    if (!name) return;
    let active = true;
    const today = new Date().toISOString().slice(0, 10);
    // Twice the range: the period before is what the change compares with.
    request(`/v1/studio/analytics/${encodeURIComponent(name)}/daily?from=${addDays(today, 1 - 2 * range)}&to=${today}`, 'GET')
      .then((body) => {
        const { daily, changes = [], historyDays = null } = body as { daily: DailyRow[]; changes?: ChangeRow[]; historyDays?: number | null };
        if (active) setData({ key, rows: daily, changes, today, historyDays });
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [name, range, key, attempt]);

  const versions = versionsIn(data?.rows ?? []);
  // Another placement or range may not have the picked version.
  const appVersion = versions.includes(version) ? version : '';
  const shownBy = breakdown === 'version' && versions.length === 0 ? 'none' : breakdown;
  const rows = onPlatform(data?.rows ?? [], platform).filter((r) => !appVersion || r.appVersion === appVersion);

  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);

  return (
    <main id="studio-main" className="home-page">
      <section className="home-main" aria-labelledby="analytics-title">
        <div className="analytics-body">
          <header>
            <PageTitle id="analytics-title">{CHARTS[chart].label}</PageTitle>
            <p className="modal-sub">{CHARTS[chart].about}</p>
          </header>
          {failed ? (
            <p className="home-dialog-error" role="alert">
              Couldn’t load the numbers.{' '}
              <button type="button" className="ghost-btn" onClick={retry}>
                Try again
              </button>
            </p>
          ) : placements && !current ? (
            <p className="modal-sub">Nothing is published yet. Numbers appear here once apps show a published flow.</p>
          ) : !current || !data ? (
            <p className="modal-sub" role="status">
              Loading numbers…
            </p>
          ) : (
            <>
              <div className="analytics-filters">
                <Select label="Dates" value={String(range)} onChange={(v) => setRange(Number(v) as Range)} options={rangeOptions(data.historyDays)} />
                {placements!.length > 1 && (
                  <Select label="Placement" value={current.placement} onChange={setPicked} options={placements!.map((p) => [p.placement, p.placement])} />
                )}
                <Select label="Platform" value={platform} onChange={(v) => setPlatform(v as PlatformFilter)} options={Object.entries(PLATFORMS)} />
                {versions.length > 0 && <Select label="App version" value={appVersion} onChange={setVersion} options={[['', 'All versions'], ...versions.map((v) => [v, v] as const)]} />}
                {chart !== 'funnel' && chart !== 'answers' && (
                  <Select
                    label="Break down by"
                    value={shownBy}
                    onChange={(v) => setBreakdown(v as Breakdown)}
                    options={[['none', 'Nothing'], ['flow', 'Flow'], ['platform', 'Platform'], ...(versions.length > 0 ? [['version', 'App version'] as const] : [])]}
                  />
                )}
              </div>
              {/* While new numbers load, the old chart stays, faded. */}
              <div className="analytics-chart" aria-busy={data.key !== key}>
                <ChartView
                  chart={chart}
                  rows={rows}
                  changes={data.changes}
                  range={data.key === key ? range : ((JSON.parse(data.key) as [string, Range])[1])}
                  today={data.today}
                  breakdown={shownBy}
                  flows={current.flows}
                  onOpenConnect={onOpenConnect}
                />
              </div>
              <p className="modal-sub">
                Each person counts once per flow, on the day they first got there. Days are in UTC, and today isn’t over yet.
                {platform !== 'all' && ' People counted before Kopees recorded platforms are only under Everyone.'}
                {(appVersion || shownBy === 'version') && ' People count under the version of your app they had that day.'}
              </p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

/** The periods to choose from. Ones the plan doesn't show stay in the list, so people know they exist. */
export function rangeOptions(historyDays: number | null): SelectOption[] {
  return Object.entries(RANGES).map(([days, label]) =>
    historyDays !== null && Number(days) > historyDays ? [days, `Last ${label} (bigger plan)`, true] : [days, `Last ${label}`],
  );
}

type SelectOption = readonly [value: string, text: string, disabled?: boolean];

export function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: SelectOption[] }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, text, disabled]) => (
          <option key={v} value={v} disabled={disabled}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ChartView({
  chart,
  rows,
  changes = [],
  range,
  today,
  breakdown,
  flows,
  onOpenConnect,
}: {
  chart: ChartId;
  /** This period and the one before it. */
  rows: DailyRow[];
  changes?: ChangeRow[];
  range: Range;
  today: string;
  breakdown: Breakdown;
  flows: Flow[];
  onOpenConnect: () => void;
}) {
  const start = addDays(today, 1 - range);
  const now = rows.filter((r) => r.day >= start);
  if (now.length === 0) {
    return (
      <div className="analytics-empty">
        <p>No one reached a flow in this period.</p>
        <button type="button" className="ghost-btn" onClick={onOpenConnect}>
          Check the app connection
        </button>
      </div>
    );
  }
  if (chart === 'funnel') return <Funnel rows={now} flows={flows} />;
  if (chart === 'answers') return <Answers rows={now} flows={flows} />;

  const unit = unitOf(chart);
  const none = chart === 'notifications' ? 'Not asked' : chart === 'time' || chart === 'load' ? 'No times' : chart === 'fallback' ? 'No data' : undefined;
  const buckets = bucketsFor(range, today);
  const names = flows.map((f) => ({ id: f.variantId, name: f.name }));
  const series = toSeries(now, chart, breakdown, buckets, names);
  const marks = toMarks(changes, buckets, names);
  const marked = marks.some((texts) => texts.length > 0);
  const total = measure(now, chart);
  if (chart === 'time' && total === null) {
    return (
      <div className="analytics-empty">
        <p>No times in this period. Apps send them from version 0.8 of the Kopees SDK, when someone finishes a flow.</p>
      </div>
    );
  }
  if (chart === 'load' && total === null) {
    return (
      <div className="analytics-empty">
        <p>No times in this period. Apps send them from version 0.5 of the Kopees SDK, when someone opens a flow.</p>
      </div>
    );
  }
  if (chart === 'fallback' && total === null) {
    return (
      <div className="analytics-empty">
        <p>Nothing to show for this period. Apps send this from version 0.9 of the Kopees SDK, when someone opens a flow.</p>
      </div>
    );
  }
  if (chart === 'notifications' && total === null) {
    return (
      <div className="analytics-empty">
        <p>No one was asked in this period. To ask people, add the “Native OS Permission” element to a flow and set it to push.</p>
      </div>
    );
  }
  const change = changeLabel(total, measure(rows.filter((r) => r.day < start), chart), chart);
  return (
    <>
      <p className="analytics-total">
        <strong>{formatValue(total, unit, none)}</strong>
        {change && <span>{change === 'Same as before' ? change : `${change} from the ${RANGES[range]} before`}</span>}
      </p>
      {series.length > 1 && (
        <ul className="chart-legend" aria-label="Lines">
          {series.map((s) => (
            <li key={s.id} className={`chart-s${s.slot}`}>
              <span className="chart-key" aria-hidden="true" />
              {s.label} <span>{formatValue(s.total, unit, none)}</span>
            </li>
          ))}
        </ul>
      )}
      <LineChart label={CHARTS[chart].label} buckets={buckets} series={series} unit={unit} none={none} marks={marks} />
      {marked && <p className="modal-sub">A dotted line marks a {range > 28 ? 'week' : 'day'} when someone published a flow or changed who sees it.</p>}
      {chart === 'load' && (
        <p className="modal-sub">
          One in 20 waited {formatValue(timeUnder(0.95, now, 'loaded_in'), unit)} or longer. After 700 ms, unless your app sets another limit, a saved or bundled flow is shown instead.
        </p>
      )}
      {chart === 'fallback' && (
        <p className="modal-sub">
          {formatCount(sum(now, 'opened_saved'))} saw a saved flow, and {formatCount(sum(now, 'opened_bundled'))} saw the one bundled with the app. Phones that stay offline until the app closes can’t report it.
        </p>
      )}
      {chart === 'notifications' && total === 0 && (
        <p className="modal-sub">
          If this looks wrong, check that your app passes <code>onRequestPermission</code>. Without it, every answer counts as no.
        </p>
      )}
      <details className="analytics-table">
        <summary>Show as a table</summary>
        <div className="analytics-scroll">
          <table className="home-traffic">
            <thead>
              <tr>
                <th scope="col">{range > 28 ? 'Week' : 'Day'}</th>
                {series.map((s) => (
                  <th key={s.id} scope="col">
                    {s.label}
                  </th>
                ))}
                {marked && <th scope="col">Changes</th>}
              </tr>
            </thead>
            <tbody>
              {buckets
                .map((b, i) => (
                  <tr key={b.from}>
                    <th scope="row">{formatBucket(b)}</th>
                    {series.map((s) => (
                      <td key={s.id}>{formatValue(s.values[i] ?? null, unit, none)}</td>
                    ))}
                    {marked && <td>{marks[i]!.join(', ')}</td>}
                  </tr>
                ))
                .reverse()}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

/** One flow at a time, the one with the most starts first, and the select to pick another. */
function useOneFlow(rows: DailyRow[], flows: Flow[]) {
  const [picked, setPicked] = useState<string | null>(null);
  const startsOf = (f: Flow) => toFunnel(rows, f).starts;
  const flow = flows.find((f) => f.variantId === picked) ?? [...flows].sort((a, b) => startsOf(b) - startsOf(a))[0]!;
  const select = flows.length > 1 && (
    <div className="analytics-filters">
      <Select label="Flow" value={flow.variantId} onChange={setPicked} options={flows.map((f) => [f.variantId, `${f.name} (${f.variantId})`])} />
    </div>
  );
  return { flow, select };
}

function Answers({ rows, flows }: { rows: DailyRow[]; flows: Flow[] }) {
  const { flow, select } = useOneFlow(rows, flows);
  const quizzes = toAnswers(rows, flow);
  return (
    <>
      {select}
      {quizzes.length === 0 && (
        <div className="analytics-empty">
          <p>This flow has no quizzes. Add a single choice or multiple choice quiz to ask people something.</p>
        </div>
      )}
      {quizzes.map((quiz) => (
        <section key={quiz.id} className="quiz-answers" aria-labelledby={`quiz-${quiz.id}`}>
          <h2 id={`quiz-${quiz.id}`}>{quiz.question}</h2>
          <p className="modal-sub">
            {quiz.answered === 0 ? 'No answers in this period' : `${formatCount(quiz.answered)} answered`}
            {quiz.multiple && ', and could pick more than one'}
          </p>
          <ul className="funnel">
            {quiz.options.map((option) => (
              <li key={option.id}>
                <span className="funnel-name">{option.label}</span>
                <span className="funnel-track" aria-hidden="true">
                  <span style={{ width: `${option.share}%` }} />
                </span>
                <span className="funnel-value">
                  <strong>{option.share}%</strong> {formatCount(option.users)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {quizzes.length > 0 && <p className="modal-sub">Someone who changes their answer counts for both.</p>}
    </>
  );
}

function Funnel({ rows, flows }: { rows: DailyRow[]; flows: Flow[] }) {
  const { flow, select } = useOneFlow(rows, flows);
  const { starts, completed, steps } = toFunnel(rows, flow);
  const drop = isLinear(flow) ? biggestDrop(steps) : null;
  return (
    <>
      {select}
      <p className="analytics-total">
        <strong>{formatCount(starts)}</strong>
        <span>started, {formatCount(completed)} finished</span>
      </p>
      <ol className="funnel">
        {steps.map((step, i) => (
          <li key={step.screenId} className={drop?.screenId === step.screenId ? 'drop' : undefined}>
            <span className="funnel-name">{flow.screens[i]!.name}</span>
            <span className="funnel-track" aria-hidden="true">
              <span style={{ width: `${step.conversionFromStart}%` }} />
            </span>
            <span className="funnel-value">
              <strong>{step.conversionFromStart}%</strong> {formatCount(step.views)}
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
      {!isLinear(flow) && <p className="modal-sub">This flow has branches, so not everyone sees every screen.</p>}
      <p className="modal-sub">Skips and back taps are counted in apps with version 0.9 or newer of the Kopees SDK.</p>
    </>
  );
}
