import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, type Flow } from '@kopees/core';
import { campaignsOn, commonScreens, moved, takenBy, testablePlacements, verdictText, type AbTest, type TestVariant } from './abTests';
import type { FlowCard } from './homeCards';
import { NewTest, SplitDialog, TestReport } from './TestsPage';

const card = (variantId: string, patch: Partial<FlowCard> = {}, flow: Partial<Flow> = {}): FlowCard => ({
  draftId: `d_${variantId}`,
  name: variantId.toUpperCase(),
  placement: 'main',
  variantId,
  screenCount: 1,
  current: false,
  archived: false,
  updatedAt: null,
  published: { version: 1, weight: 0 },
  unpublishedChanges: false,
  status: 'stopped',
  flow: { ...DEMO_FLOW, ...flow },
  ...patch,
});
const variant = (id: string, patch: Partial<TestVariant> = {}): TestVariant => ({
  id, name: id.toUpperCase(), share: 50, starts: 0, reached: 0, rate: 0, chance: null, changed: false, ...patch,
});
const test = (patch: Partial<AbTest> = {}): AbTest => ({
  id: 't', name: 'Short or long', placement: 'main', platform: 'all', goal: { type: 'completed' },
  variants: [variant('a'), variant('b')], startedAt: '2026-12-22T00:00:00Z', endedAt: null, endedBy: null, winner: null, campaign: true, paused: false,
  verdict: { status: 'collecting', variantId: null }, neededPerFlow: 1600, ...patch,
});
const report = (t: AbTest, earlier: AbTest[] = [], ids = [t.id]) =>
  renderToStaticMarkup(
    <TestReport test={t} cards={[card('a'), card('b')]} earlier={earlier} move={(by) => moved(ids, t.id, by)} onRefresh={() => {}} onOpenDraft={() => {}} onMove={() => {}} onPause={() => {}} onSplit={() => {}} onEnd={() => {}} />,
  );
const form = (cards: FlowCard[], tests: AbTest[] = []) =>
  renderToStaticMarkup(<NewTest cards={cards} tests={tests} onOpenHome={() => {}} onStart={async () => null} />);

describe('A/B test verdict', () => {
  it('doesn’t name a leader too early', () => {
    const variants = [variant('a', { starts: 1500, rate: 10 }), variant('b', { starts: 200, rate: 90, chance: 100 })];
    const { title, detail } = verdictText(test({ variants }));
    expect(title).toBe('Too early to tell');
    expect(detail).toContain('1,400 short');
    expect(verdictText(test({ variants, endedAt: '2026-12-23T00:00:00Z' })).title).toContain('Ended before');
  });

  it('says what won and by how much', () => {
    const variants = [variant('a', { starts: 2000, rate: 50 }), variant('b', { starts: 2000, rate: 54.1, chance: 100 })];
    const won = verdictText(test({ variants, verdict: { status: 'winner', variantId: 'b' } }));
    expect(won.title).toBe('B wins');
    expect(won.detail).toContain('4.1 points');
    // Never certain.
    expect(won.detail).toContain('99% chance');
    expect(verdictText(test({ variants, verdict: { status: 'winner', variantId: 'a' } })).title).toBe('A is still the best');
  });
});

describe('Campaigns page', () => {
  it('offers actions only while a test runs', () => {
    expect(report(test())).toContain('aria-label="Make live: B"');
    const ended = report(test({ endedAt: '2026-12-23T00:00:00Z', endedBy: 'split_changed' }));
    expect(ended).not.toContain('Make live');
    expect(ended).not.toMatch(/Pause|>\s*End\s*</);
    expect(ended).toContain('someone changed who sees these flows');
  });

  it('needs two published flows on a placement', () => {
    const two = [card('a'), card('b'), card('c', { placement: 'other' }), card('d', { published: null }), card('e', { archived: true })];
    expect(testablePlacements(two)).toEqual(['main']);
    expect(form([card('a')])).toContain('Publish two flows');
    // Campaigns can share a placement. The form says when an earlier one gets the same people.
    expect(form(two)).not.toContain('checked first');
    expect(form(two, [test()])).toContain('Nobody will get this campaign at first');
    expect(form(two, [test({ platform: 'ios' })])).toContain('iOS people don’t get this campaign');
    const html = form([card('a'), card('b'), card('c')]);
    expect(html.match(/type="checkbox"/g)).toHaveLength(3);
    expect(html).toContain('100%');
    // The live flow is the control unless someone picks another.
    const live = form([card('a'), card('b', { published: { version: 1, weight: 100 } })]);
    expect(live).toMatch(/aria-label="B \(b\) is the control"[^>]* checked=""/);
  });

  it('pauses, resumes and moves campaigns, but not tests from before them', () => {
    const alone = report(test());
    expect(alone).toContain('Pause');
    expect(alone).not.toContain('Move up');
    expect(report(test({ paused: true }))).toContain('Resume');
    const second = report(test(), [test({ id: 'x', name: 'First' })], ['x', 't']);
    expect(second).toMatch(/<button[^>]*disabled=""[^>]*>\s*Move down/);
    expect(second).toContain('Nobody gets this campaign now: “First” is checked first');
    expect(report(test({ campaign: undefined }), [], ['x', 't', 'y'])).not.toMatch(/Pause|Move|Change split/);
  });

  it('says that a new split is for new people', () => {
    const html = renderToStaticMarkup(<SplitDialog test={test()} onSubmit={async () => null} onClose={() => {}} />);
    expect(html).toContain('People keep the flow they already have');
    expect(html).toContain('100%');
  });

  it('knows the order and who an earlier campaign gets', () => {
    expect(moved(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moved(['a', 'b', 'c'], 'c', 1)).toBeNull();
    expect(moved(['a'], 'x', -1)).toBeNull();
    const [ios, android, paused] = [test({ platform: 'ios' }), test({ platform: 'android' }), test({ paused: true })];
    expect(takenBy([ios, paused], 'android')).toEqual({ some: [], all: false });
    expect(takenBy([ios, android], 'all')).toEqual({ some: [ios, android], all: false });
    expect(takenBy([ios], 'ios').all).toBe(true);
    const open = [test({ id: '1' }), test({ id: '2', paused: true }), test({ id: '3', endedAt: 'x' }), test({ id: '4', campaign: undefined }), test({ id: '5', placement: 'other' })];
    expect(campaignsOn(open, 'main').map((t) => t.id)).toEqual(['1', '2']);
  });

  it('offers only goal screens every flow has', () => {
    const [entry, second, ...rest] = DEMO_FLOW.screens;
    const all = commonScreens([card('a'), card('b')]).map((s) => s.id);
    expect(all).not.toContain(entry!.id);
    expect(all).toContain(second!.id);
    expect(commonScreens([card('a'), card('b', {}, { screens: [entry!, ...rest] })]).map((s) => s.id)).not.toContain(second!.id);
  });
});
