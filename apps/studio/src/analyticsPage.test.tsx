import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, type Flow } from '@kopees/core';
import { axisTicks, bucketsFor, changeLabel, compareAnswers, flowVersionsIn, toChart, toMarks, toSeries, versionsIn, withFlowVersions, type Breakdown, type ChartId, type DailyRow } from './analytics';
import { CampaignComparison } from './AnalyticsPage';
import { AudienceNumbers, EveryoneNumbers, FlowComparison, Funnels, Quizzes, publishedFlows } from './CampaignResults';
import type { AbTest } from './abTests';
import type { Campaign } from './campaigns';
import { ChartView } from './MetricChart';

const today = '2026-12-22';
const row = (day: string, users: number, patch: Partial<DailyRow> = {}): DailyRow => ({
  day, variantId: 'control', event: 'flow_started', screenId: '', platform: 'ios', users, ...patch,
});
const flows = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, name: id.toUpperCase() }));
const view = (chart: ChartId, rows: DailyRow[], breakdown: Breakdown = 'none') =>
  renderToStaticMarkup(
    <ChartView chart={chart} rows={rows} range={7} today={today} breakdown={breakdown} groups={[{ id: 'control', name: DEMO_FLOW.name }]} onOpenConnect={() => {}} />,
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
    // Since a publish 30 days ago: the first week is short.
    expect(bucketsFor(30, today)).toHaveLength(5);
    expect(bucketsFor(30, today)[0]).toEqual({ from: '2026-11-23', to: '2026-11-24' });
    expect(bucketsFor(1, today)).toEqual([{ from: today, to: today }]);
  });

  it('finds the flow version of older counts by day, unless both were live', () => {
    const versions = [{ variantId: 'control', version: 1, day: '2026-12-01' }, { variantId: 'control', version: 4, day: '2026-12-10' }];
    const older = ['2026-11-30', '2026-12-01', '2026-12-09', '2026-12-10', '2026-12-11'].map((day) => row(day, 1));
    const rows = withFlowVersions([...older, row('2026-12-11', 1, { flowVersion: 3 }), row('2026-12-11', 1, { flowVersion: 0 })], versions);
    expect(rows.map((r) => r.flowVersion)).toEqual([undefined, 1, 1, undefined, 4, 3, 0]);
    expect(flowVersionsIn(rows, [{ variantId: 'control' }]).map((v) => v.version)).toEqual([4, 3, 1]);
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
    // It moved to a campaign's Results tab.
    expect(toChart('funnel')).toBe('starts');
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
    expect(publishedFlows({ placements: [{ placement: 'p', variants: [{ id: 'x', flow: { broken: true } }, { id: 'y', flow: DEMO_FLOW }] }] }, 'p').map((f) => f.variantId)).toEqual(['y']);
    expect(publishedFlows({}, 'p')).toEqual([]);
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

  it('shows how long people wait for the first screen', () => {
    const loaded = (range: string, users: number) => row(today, users, { event: 'loaded_in', screenId: range });
    const html = view('load', [loaded('1000-1500', 10), loaded('100-150', 50), loaded('150-200', 40)]);
    expect(html).toContain('<strong>150 ms</strong>');
    expect(html).toContain('One in 20 waited 1.3 s or longer');
    expect(view('load', [row(today, 5)])).toContain('No times in this period');
  });

  it('compares campaigns, with a line for the busiest and a link to each one’s results', () => {
    const at = (placement: string, users: number, patch: Partial<DailyRow> = {}) => row(today, users, { placement, ...patch });
    const rows = [at('home', 10), at('home', 5, { event: 'flow_completed' }), at('tour', 40), at('home', 8, { day: '2026-12-10' })];
    // Both flows are called "control": lines follow the campaign, not the variant.
    const groups = [{ id: 'home', name: 'Home' }, { id: 'tour', name: 'Tour' }];
    expect(toSeries(rows, 'starts', 'campaign', bucketsFor(7, today), groups).map((s) => [s.label, s.total])).toEqual([['Home', 10], ['Tour', 40]]);
    const campaigns = groups.map(({ id, name }): Campaign => ({ placement: id, name, audiences: [], ended: [], flows: [], starts: 0, completions: 0 }));
    const html = renderToStaticMarkup(<CampaignComparison campaigns={campaigns} rows={rows} range={7} today={today} onNavigate={() => {}} />);
    expect(html.indexOf('>Tour<')).toBeLessThan(html.indexOf('>Home<'));
    expect(html).toContain('href="?page=campaigns&amp;campaign=home&amp;audience=everyone-else&amp;tab=results"');
    expect(html).toContain('<td>10</td><td>+25%</td><td>5</td><td>50%</td>');
  });
});

describe('A campaign’s results', () => {
  const flow = (variantId: string, patch: Partial<Flow> = {}): Flow => ({ ...DEMO_FLOW, variantId, name: variantId.toUpperCase(), ...patch });
  const [first, second] = DEMO_FLOW.screens;
  const quiz = DEMO_FLOW.screens.flatMap((s) => s.blocks).find((b) => b.type === 'quiz_single')!;
  const started = (variantId: string, users: number) => row(today, users, { variantId });
  const html = renderToStaticMarkup;

  it('draws a funnel for each flow, next to each other', () => {
    const viewed = (variantId: string, screenId: string, users: number) => row(today, users, { variantId, event: 'screen_viewed', screenId });
    const rows = [started('a', 10), viewed('a', first!.id, 10), viewed('a', second!.id, 4), started('b', 20), viewed('b', second!.id, 15)];
    const out = html(<Funnels rows={rows} flows={[flow('a'), flow('b'), flow('unseen')]} />);
    expect(out).toContain('width:40%');
    expect(out).toContain('width:75%');
    expect(out).not.toContain('UNSEEN');
    expect(out).not.toContain('funnel-taps');
    expect(out).not.toContain('Show all');
  });

  it('starts with the three busiest flows', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const out = html(<Funnels rows={ids.map((id, i) => started(id, i + 1))} flows={ids.map((id) => flow(id))} />);
    expect([...out.matchAll(/<h4>(.)<\/h4>/g)].map((m) => m[1])).toEqual(['B', 'C', 'D']);
    expect(out).toContain('Show all 4 flows');
  });

  it('shows how many people skipped or went back on a screen', () => {
    const tapped = (event: DailyRow['event'], screenId: string, users: number) => row(today, users, { variantId: 'a', event, screenId });
    const out = html(<Funnels rows={[started('a', 10), tapped('skipped', first!.id, 1200), tapped('skipped', second!.id, 2), tapped('went_back', second!.id, 3)]} flows={[flow('a')]} />);
    expect(out).toContain('>1,200 skipped<');
    expect(out).toContain('>2 skipped, 3 went back<');
  });

  it('puts the same question of two flows in one table', () => {
    const [one, two] = quiz.options;
    const rows = ['a', 'b'].flatMap((variantId, i) => [
      started(variantId, 50),
      row(today, 40, { variantId, event: 'answered', screenId: quiz.answerKey }),
      row(today, i === 0 ? 30 : 10, { variantId, event: 'chose', screenId: `${quiz.answerKey}:${one!.id}` }),
    ]);
    const without = flow('b', { screens: DEMO_FLOW.screens.map((s) => ({ ...s, blocks: s.blocks.map((b) => (b.id === quiz.id && b.type === 'quiz_single' ? { ...b, options: b.options.filter((o) => o.id !== two!.id) } : b)) })) });
    const [asked] = compareAnswers(rows, [flow('a'), without]);
    expect(asked!.flows.map((f) => [f.name, f.answered])).toEqual([['A', 40], ['B', 40]]);
    expect(asked!.options[0]!.cells).toEqual([{ users: 30, share: 75 }, { users: 10, share: 25 }]);
    expect(asked!.options.find((o) => o.id === two!.id)!.cells).toEqual([{ users: 0, share: 0 }, null]);
    // The same key with other options is another question.
    const other = flow('b', { screens: [{ ...first!, blocks: [{ ...quiz, options: [{ ...one!, id: 'other' }] }] }] });
    expect(compareAnswers(rows, [flow('a', { screens: [{ ...first!, blocks: [quiz] }] }), other]).map((q) => q.flows.map((f) => f.name))).toEqual([['A'], ['B']]);
    const out = html(<Quizzes rows={rows} flows={[flow('a'), without]} />);
    expect(out).toContain('40 answered');
    expect(out).toContain('Not an option');
    expect(html(<Quizzes rows={[started('a', 1)]} flows={[flow('a', { screens: [] })]} />)).toContain('no quizzes');
  });

  it('compares flows, and only calls it fair in an audience', () => {
    const rows = [started('a', 10), row(today, 5, { variantId: 'a', event: 'flow_completed' }), started('b', 20)];
    const out = html(<FlowComparison rows={rows} flows={[flow('a'), flow('b')]} />);
    expect(out.indexOf('>B<')).toBeLessThan(out.indexOf('>A<'));
    expect(out).toContain('For a fair comparison, add an audience');
    expect(html(<FlowComparison rows={rows.slice(0, 2)} flows={[flow('a')]} />)).not.toContain('fair');
  });

  it('leaves the details out when the period is empty', () => {
    const data = (rows: DailyRow[]) => ({ dates: 7, range: 7, today, rows, changes: [], historyDays: null, flows: [flow('a')], versions: [{ variantId: 'a', version: 1, day: '2026-11-01' }, { variantId: 'a', version: 2, day: '2026-12-20' }] });
    const show = (rows: DailyRow[]) => html(<EveryoneNumbers placement="main" data={data(rows)} dates={7} onDates={() => {}} />);
    const one = show([started('a', 3)]);
    expect(one).toContain('Screen funnel');
    expect(one).toContain('Since version 2 (Dec 20)');
    expect(one).not.toContain('Flow version');
    expect(show([row(today, 3, { variantId: 'a', flowVersion: 2 }), row(today, 1, { variantId: 'a', flowVersion: 1 })])).toContain('Version 2 (Dec 20)');
    const empty = show([row('2026-12-10', 3, { variantId: 'a' })]);
    expect(empty).toContain('No one reached a flow in this period');
    expect(empty).not.toContain('Screen funnel');
  });

  it('shows an audience only its own flows, the compared one first', () => {
    const test = { placement: 'main', platform: 'all', variants: [{ id: 'b' }, { id: 'a' }] } as AbTest;
    const out = html(<AudienceNumbers test={test} rows={['a', 'b', 'c'].map((id) => started(id, 5))} flows={['a', 'b', 'c'].map((id) => flow(id))} versions={[]} onEveryone={() => {}} />);
    expect([...out.matchAll(/<h4>(.)<\/h4>/g)].map((m) => m[1])).toEqual(['B', 'A']);
    expect(out).toContain('Platform');
  });
});
