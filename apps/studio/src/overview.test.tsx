import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DailyRow } from './analytics';
import type { Campaign } from './campaigns';
import type { FlowCard } from './homeCards';
import { Checklist, LiveCampaigns, StatTile } from './OverviewPage';
import { setupSteps, sparkline, summarize } from './overview';

const TODAY = '2026-12-23';
const row = (day: string, event: DailyRow['event'], users: number, platform: DailyRow['platform'] = 'ios'): DailyRow => ({ day, event, users, platform, variantId: 'a', screenId: '' });
const campaign = (placement: string, share = 100, starts = 0): Campaign => ({
  placement, name: placement, audiences: [], ended: [], starts, completions: 0, flows: [{ variantId: 'a', name: 'A', ios: share, android: share, starts, completions: 0 }],
});

describe('Overview numbers', () => {
  const rows = new Map([
    ['one', [row('2026-12-23', 'flow_started', 30), row('2026-12-23', 'flow_completed', 15), row('2026-12-10', 'flow_started', 20), row('2026-12-10', 'flow_completed', 4)]],
    ['two', [row('2026-12-20', 'flow_started', 10, 'android')]],
  ]);
  const campaigns = [campaign('two'), campaign('one'), campaign('off', 0)];

  it('adds up every placement, and compares with the period before', () => {
    const { tiles } = summarize(rows, campaigns, 7, TODAY, 'all');
    expect(tiles.map((t) => [t.metric, t.value, t.change])).toEqual([
      ['starts', 40, '+100%'],
      ['completed', 15, '+275%'],
      ['rate', 37.5, '+17.5 points'],
    ]);
    expect(tiles[0]!.points).toEqual([0, 0, 0, 10, 0, 0, 30]);
    // No starts is a gap, not a rate of zero.
    expect(tiles[2]!.points).toEqual([null, null, null, 0, null, null, 50]);
  });

  it('lists live campaigns by starts, on the chosen platform', () => {
    expect(summarize(rows, campaigns, 7, TODAY, 'all').campaigns.map((c) => [c.campaign.placement, c.starts, c.rate])).toEqual([['one', 30, 50], ['two', 10, 0]]);
    expect(summarize(rows, campaigns, 7, TODAY, 'android').campaigns.map((c) => c.starts)).toEqual([10, 0]);
  });

  it('fills the box without blowing up small changes', () => {
    expect(sparkline([50, 100], 100, 40).path).toBe('M0 40L100 0');
    expect(sparkline([98, 100], 100, 40).path).toBe('M0 21.6L100 18.4');
  });

  it('draws gaps as gaps', () => {
    expect(sparkline([0, 10], 100, 40)).toEqual({ path: 'M0 40L100 0', end: { x: 100, y: 0 } });
    expect(sparkline([5, null, 5], 100, 40).path).toBe('M0 20M100 20');
    expect(sparkline([null, null], 100, 40)).toEqual({ path: '', end: null });
  });
});

describe('Overview page', () => {
  const card = { archived: false, published: null } as FlowCard;

  it('asks for what is missing, and goes away once it is all done', () => {
    const done = (...args: Parameters<typeof setupSteps>) => setupSteps(...args)?.map((s) => s.done) ?? null;
    expect(done([], [], false)).toEqual([false, false, false]);
    expect(done([card], [campaign('a', 0)], false)).toEqual([true, false, false]);
    expect(done([card], [campaign('a')], false)).toEqual([true, true, false]);
    expect(done([card], [campaign('a')], true)).toBeNull();
    // Unknown yet: no flash of a checklist. And people started, so an app is connected.
    expect(done([card], [campaign('a')], null)).toBeNull();
    expect(done([card], [campaign('a', 100, 3)], false)).toBeNull();
  });

  it('has one main button, on the next step', () => {
    const html = renderToStaticMarkup(<Checklist steps={[{ id: 'flow', done: true }, { id: 'campaign', done: false }, { id: 'connect', done: false }]} onNavigate={() => {}} />);
    expect(html).toContain('1 of 3 done');
    expect(html.match(/primary-btn/g)).toHaveLength(1);
    expect(html).toMatch(/class="primary-btn">Open Campaigns/);
  });

  it('links each number to its chart, and each campaign to its page', () => {
    const tile = renderToStaticMarkup(<StatTile tile={{ metric: 'rate', value: null, change: null, points: [null] }} range={7} onNavigate={() => {}} />);
    expect(tile).toContain('href="?page=analytics&amp;chart=rate"');
    expect(tile).toContain('No starts in this period');
    expect(renderToStaticMarkup(<LiveCampaigns campaigns={[{ campaign: campaign('tour'), starts: 0, completed: 0, rate: null }]} onNavigate={() => {}} />)).toContain('campaign=tour');
  });
});
