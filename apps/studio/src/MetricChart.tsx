import React from 'react';
import {
  CHARTS,
  RANGES,
  addDays,
  bucketsFor,
  changeLabel,
  measure,
  periodLabel,
  sum,
  timeUnder,
  toMarks,
  toSeries,
  unitOf,
  type Breakdown,
  type ChangeRow,
  type ChartId,
  type DailyRow,
} from './analytics';
import { askToUpgrade } from './apiConfig';
import { LineChart, formatBucket, formatValue } from './LineChart';
import { formatCount } from './results';
import './styles/analytics-page.css';

/** The periods to choose from. Ones the plan doesn't show stay in the list, and offer an upgrade. */
export function rangeOptions(historyDays: number | null): SelectOption[] {
  return Object.entries(RANGES).map(([days, label]) =>
    historyDays !== null && Number(days) > historyDays ? [days, `Last ${label} (bigger plan)`, true] : [days, `Last ${label}`],
  );
}

type SelectOption = readonly [value: string, text: string, needsUpgrade?: boolean];

export function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: SelectOption[] }) {
  const choose = (picked: string) => (options.find(([v]) => v === picked)?.[2] ? askToUpgrade('historyDays') : onChange(picked));
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => choose(e.target.value)}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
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
  groups,
  onOpenConnect,
}: {
  chart: ChartId;
  /** This period and the one before it. */
  rows: DailyRow[];
  changes?: ChangeRow[];
  /** Days, ending today. */
  range: number;
  today: string;
  breakdown: Breakdown;
  /** The flows by variant, or the campaigns by placement: what a line can stand for. */
  groups: Array<{ id: string; name: string }>;
  /** Leads to the app connection when there's nothing to show. */
  onOpenConnect?: () => void;
}) {
  const start = addDays(today, 1 - range);
  const now = rows.filter((r) => r.day >= start);
  if (now.length === 0) {
    return (
      <div className="analytics-empty">
        <p>No one reached a flow in this period.</p>
        {onOpenConnect && (
          <button type="button" className="ghost-btn" onClick={onOpenConnect}>
            Check the app connection
          </button>
        )}
      </div>
    );
  }

  const unit = unitOf(chart);
  const none = chart === 'notifications' ? 'Not asked' : chart === 'time' || chart === 'load' ? 'No times' : chart === 'fallback' ? 'No data' : undefined;
  const buckets = bucketsFor(range, today);
  const series = toSeries(now, chart, breakdown, buckets, groups);
  const marks = toMarks(changes, buckets, groups);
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
        {change && <span>{change === 'Same as before' ? change : `${change} from the ${periodLabel(range)} before`}</span>}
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
