import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW } from '@kopees/core';
import { axisTicks, bucketsFor, changeLabel, toChart, toMarks, toSeries, versionsIn, type Breakdown, type ChartId, type DailyRow } from './analytics';
import { ChartView, toPlacements } from './AnalyticsPage';

const today = '2026-12-22';
const row = (day: string, users: number, patch: Partial<DailyRow> = {}): DailyRow => ({
  day, variantId: 'control', event: 'flow_started', screenId: '', platform: 'ios', users, ...patch,
});
const flows = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, name: id.toUpperCase() }));
const view = (chart: ChartId, rows: DailyRow[], breakdown: Breakdown = 'none') =>
  renderToStaticMarkup(
    <ChartView chart={chart} rows={rows} range={7} today={today} breakdown={breakdown} flows={[{ ...DEMO_FLOW, variantId: 'control' }]} onOpenConnect={() => {}} />,
  );

describe('analytics numbers', () => {
  it('uses whole weeks that end today', () => {
    expect(bucketsFor(7, today).map((b) => b.from).slice(0, 1)).toEqual(['2026-12-16']);
    for (const range of [7, 28, 91, 364] as const) {
      const buckets = bucketsFor(range, today);
      expect(buckets.at(-1)!.to).toBe(today);
      for (const [i, b] of buckets.entries()) if (i > 0) expect(Date.parse(b.from) - Date.parse(buckets[i - 1]!.to)).toBe(86_400_000);
    }
    expect(bucketsFor(91, today)).toHaveLength(13);
  });

  it('leaves a gap in the rate on days nobody started', () => {
    const rows = [row(today, 4), row(today, 3, { event: 'flow_completed' })];
    const [rate] = toSeries(rows, 'rate', 'none', bucketsFor(7, today), flows);
    expect(rate!.values.slice(-2)).toEqual([null, 75]);
    expect(toSeries(rows, 'starts', 'none', bucketsFor(7, today), flows)[0]!.values.slice(-2)).toEqual([0, 4]);
  });

  it('folds small flows together, and nobody gets lost', () => {
    const rows = flows.map((f, i) => row(today, 10 - i, { variantId: f.id })).concat(row(today, 1, { variantId: 'gone' }));
    const series = toSeries(rows, 'starts', 'flow', bucketsFor(7, today), flows);
    expect(series.map((s) => [s.label, s.slot, s.total])).toEqual([['A', 1, 10], ['B', 2, 9], ['C', 3, 8], ['D', 4, 7], ['Other flows', 0, 12]]);
  });

  it('gives the four newest app versions a line, and nobody gets lost', () => {
    const rows = ['2.9', '2.10', '2.1', '1.0', '2.2', '0.9'].map((appVersion, i) => row(today, i + 1, { appVersion })).concat(row(today, 7));
    expect(versionsIn(rows)).toEqual(['2.10', '2.9', '2.2', '2.1', '1.0', '0.9']);
    const series = toSeries(rows, 'starts', 'version', bucketsFor(7, today), flows);
    expect(series.map((s) => [s.label, s.slot, s.total])).toEqual([['2.10', 1, 2], ['2.9', 2, 1], ['2.2', 3, 5], ['2.1', 4, 3], ['Older or unknown', 0, 17]]);
    const labels = (own: DailyRow[]) => toSeries(own, 'starts', 'version', bucketsFor(7, today), flows).map((s) => s.label);
    expect(labels(rows.slice(0, 6)).at(-1)).toBe('Older versions');
    expect(labels([rows[0]!, rows[6]!])).toEqual(['2.9', 'Unknown']);
  });

  it('compares with the period before only when there is one', () => {
    expect(changeLabel(120, 100, 'starts')).toBe('+20%');
    expect(changeLabel(80, 100, 'starts')).toBe('−20%');
    expect(changeLabel(5, 0, 'starts')).toBeNull();
    expect(changeLabel(53.1, 50, 'rate')).toBe('+3.1 points');
    expect(changeLabel(50, null, 'rate')).toBeNull();
  });

  it('says what changed in each week or day', () => {
    const changes = [
      { day: '2026-12-21', kind: 'published', variantId: 'a', version: 3 },
      { day: today, kind: 'published', variantId: 'a', version: 4 },
      { day: today, kind: 'published', variantId: 'gone', version: 1 },
      { day: today, kind: 'split' },
      { day: today, kind: 'audiences' },
    ] as const;
    expect(toMarks([...changes], bucketsFor(7, today), flows).slice(-3)).toEqual([
      [],
      ['Published “A” (v3)'],
      ['Published “A” (v4)', 'Published “gone” (v1)', 'Changed the split for everyone else', 'Changed audiences'],
    ]);
    expect(toMarks([...changes], bucketsFor(91, today), flows).at(-1)![0]).toBe('Published “A” (v4)');
  });

  it('puts gridlines on round numbers that cover the data', () => {
    expect(axisTicks(0, 'people')).toEqual([0, 1]);
    for (const max of [1, 3, 7, 42, 999, 1000, 12345]) {
      const ticks = axisTicks(max, 'people');
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeLessThanOrEqual(6);
      expect(ticks.every(Number.isInteger)).toBe(true);
    }
    expect(axisTicks(85, 'seconds')).toEqual([0, 30, 60, 90]);
    expect(axisTicks(1800, 'seconds').at(-1)).toBe(1800);
    expect(toChart('toString')).toBe('starts');
  });
});

describe('Analytics page', () => {
  it('shows the total, the change and every value in a table', () => {
    const html = view('starts', [row(today, 12), row('2026-12-10', 10)]);
    expect(html).toContain('<strong>12</strong>');
    expect(html).toContain('+20% from the 7 days before');
    expect(html).toContain('<th scope="row">Dec 22</th><td>12</td>');
    expect(html).not.toContain('chart-legend');
    expect(view('starts', [row(today, 12), row(today, 3, { platform: 'android' })], 'platform')).toContain('chart-legend');
  });

  it('says so when there is nothing to show', () => {
    expect(view('starts', [row('2026-12-10', 10)])).toContain('No one reached a flow in this period');
    expect(toPlacements({ placements: [{ placement: 'p', variants: [{ id: 'x', flow: { broken: true } }] }] })).toEqual([]);
  });

  it('shows the share of people who allowed notifications', () => {
    const answers = (allowed: number, denied: number) => [
      row(today, 50),
      row(today, allowed, { event: 'notifications_allowed' }),
      row(today, denied, { event: 'notifications_denied' }),
    ];
    const html = view('notifications', answers(3, 1));
    expect(html).toContain('<strong>75%</strong>');
    expect(html).toContain('<td>Not asked</td>');
    expect(html).not.toContain('onRequestPermission');
    expect(view('notifications', answers(0, 4))).toContain('onRequestPermission');
    expect(view('notifications', [row(today, 50)])).toContain('No one was asked');
  });

  it('shows the time half of the people needed', () => {
    const took = (range: string, users: number) => row(today, users, { event: 'completed_in', screenId: range });
    // Sorted by time, not by text: 10 people under 30 s, 20 between 60 and 90 s, 10 above half an hour.
    const html = view('time', [took('1800-', 10), took('60-90', 20), took('20-30', 10)]);
    expect(html).toContain('<strong>1m 15s</strong>');
    expect(html).toContain('<td>No times</td>');
    expect(view('time', [row(today, 5)])).toContain('No times in this period');
  });

  it('shows how often apps couldn’t get the latest flow', () => {
    const opened = (event: DailyRow['event'], users: number, variantId?: string) => row(today, users, { event, ...(variantId === undefined ? {} : { variantId }) });
    const html = view('fallback', [opened('opened_latest', 90), opened('opened_saved', 4), opened('opened_bundled', 3), opened('opened_bundled', 3, '')]);
    expect(html).toContain('<strong>10%</strong>');
    expect(html).toContain('4 saw a saved flow, and 6 saw the one bundled');
    expect(view('fallback', [row(today, 5)])).toContain('Nothing to show for this period');
  });

  it('shows what people picked in each quiz', () => {
    const quiz = DEMO_FLOW.screens.flatMap((s) => s.blocks).find((b) => b.type === 'quiz_single')!;
    const [first] = quiz.options;
    const html = view('answers', [
      row(today, 40, { event: 'answered', screenId: quiz.answerKey }),
      row(today, 30, { event: 'chose', screenId: `${quiz.answerKey}:${first!.id}` }),
    ]);
    expect(html).toContain('40 answered');
    expect(html).toContain('<strong>75%</strong> 30');
    expect(html).toContain('No answers in this period, and could pick more than one');
  });

  it('shows how long people wait for the first screen', () => {
    const loaded = (range: string, users: number) => row(today, users, { event: 'loaded_in', screenId: range });
    const html = view('load', [loaded('1000-1500', 10), loaded('100-150', 50), loaded('150-200', 40)]);
    expect(html).toContain('<strong>150 ms</strong>');
    expect(html).toContain('One in 20 waited 1.3 s or longer');
    expect(view('load', [row(today, 5)])).toContain('No times in this period');
  });

  it('draws the funnel of a flow', () => {
    const [first, second] = DEMO_FLOW.screens;
    const html = view('funnel', [
      row(today, 10),
      row(today, 10, { event: 'screen_viewed', screenId: first!.id }),
      row(today, 4, { event: 'screen_viewed', screenId: second!.id }),
    ]);
    expect(html).toContain('width:100%');
    expect(html).toContain('width:40%');
    expect(html).not.toContain('funnel-taps');
  });

  it('shows how many people skipped or went back on a screen', () => {
    const [first, second] = DEMO_FLOW.screens;
    const html = view('funnel', [
      row(today, 10),
      row(today, 1200, { event: 'skipped', screenId: first!.id }),
      row(today, 2, { event: 'skipped', screenId: second!.id }),
      row(today, 3, { event: 'went_back', screenId: second!.id }),
    ]);
    expect(html).toContain('>1,200 skipped<');
    expect(html).toContain('>2 skipped, 3 went back<');
  });
});
