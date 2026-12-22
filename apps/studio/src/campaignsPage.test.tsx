import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, type Flow } from '@kopees/core';
import { campaignsOn, commonScreens, moved, takenBy, verdictText, type AbTest, type TestVariant } from './abTests';
import { AudienceList, AudienceResults, AudienceSettings, EveryoneResults, FlowTiles } from './CampaignPage';
import { ConfirmChange, NewAudienceDialog, TakenNote, publishNote } from './CampaignDialogs';
import { CampaignList } from './CampaignsPage';
import { cardFor, completionRate, filterCampaigns, isPlacement, placementFor, variantIn, type Campaign } from './campaigns';
import type { FlowCard } from './homeCards';
import { hrefOf, isNewPlace, isNewStep, parseRoute } from './shell/route';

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
const flowOf = (variantId: string, share: number, starts = 0, completions = 0) => ({ variantId, name: variantId.toUpperCase(), ios: share, android: share, starts, completions });
const campaign = (patch: Partial<Campaign> = {}): Campaign => ({ placement: 'main', name: 'Main', audiences: [], ended: [], flows: [flowOf('a', 100)], starts: 0, completions: 0, ...patch });
const html = renderToStaticMarkup;
const noop = () => {};
const ok = async () => null;

describe('Verdict', () => {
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

  it('has nothing to compare with one flow, and doesn’t wait for stopped ones', () => {
    expect(verdictText(test({ variants: [variant('a', { share: 100 }), variant('b', { share: 0 })] })).title).toContain('nothing to compare');
    const variants = [variant('a', { starts: 1500 }), variant('b', { starts: 1500 }), variant('c', { share: 0, starts: 2 })];
    expect(verdictText(test({ variants })).detail).toContain('100 short');
  });
});

describe('Campaigns list', () => {
  const all = [campaign(), campaign({ placement: 'tour', name: 'Tour', flows: [] }), campaign({ placement: 'off', name: 'Off', flows: [flowOf('a', 0)] })];

  it('filters by what matters and finds names and placements', () => {
    expect(filterCampaigns(all, 'live').map((c) => c.placement)).toEqual(['main']);
    expect(filterCampaigns(all, 'empty').map((c) => c.placement)).toEqual(['tour']);
    expect(filterCampaigns(all, 'all', ' TOU').map((c) => c.placement)).toEqual(['tour']);
    // A paused audience shows nobody anything.
    const only = (paused: boolean) => campaign({ flows: [flowOf('a', 0)], audiences: [test({ paused })] });
    expect(filterCampaigns([only(true), only(false)], 'live')).toHaveLength(1);
  });

  it('links every campaign and says its status in words', () => {
    const out = html(<CampaignList campaigns={all} onOpen={noop} />);
    expect(out).toContain('href="?page=campaigns&amp;campaign=tour"');
    for (const text of ['>Live<', '>No flows<', '>Not live<']) expect(out).toContain(text);
    expect(html(<CampaignList campaigns={[]} onOpen={noop} />)).toContain('Decide who sees which flow');
  });

  it('counts a rate only once people started', () => {
    expect(completionRate({ starts: 0, completions: 0 })).toBeNull();
    expect(completionRate({ starts: 3, completions: 1 })).toBe(33.3);
    expect(completionRate({ starts: 1, completions: 4 })).toBe(100);
  });

  it('suggests a placement apps can ask for', () => {
    expect(placementFor('  Main onboarding! ')).toBe('main_onboarding');
    expect(placementFor('Écran d’accueil')).toBe('ecran_d_accueil');
    expect(placementFor('日本')).toBe('');
    expect(placementFor(`${'a'.repeat(63)} b`)).toBe('a'.repeat(63));
    expect(['a', 'a.b-c_1'].every(isPlacement)).toBe(true);
    expect(['', '_a', 'a b', 'a'.repeat(65)].some(isPlacement)).toBe(false);
  });
});

describe('Campaign page', () => {
  it('finds a flow used on another placement', () => {
    const shared = card('control', { placement: 'home', uses: [{ placement: 'home', variantId: 'control', live: true }, { placement: 'main', variantId: 'b', live: false }] });
    expect(cardFor([card('a'), shared], 'main', 'b')).toBe(shared);
    expect(cardFor([card('a'), shared], 'main', 'control')).toBeUndefined();
    const main = campaign({ flows: [flowOf('a', 100), flowOf('b', 0)] });
    expect(variantIn(main, shared)).toBe('b');
    expect(variantIn(main, card('c'))).toBeUndefined();
    expect(variantIn(main, card('a', { published: null }))).toBeUndefined();
  });

  it('numbers the audiences, pins everyone else last, and marks one', () => {
    const [one, two] = [test({ id: '1', name: 'One', platform: 'ios' }), test({ id: '2', name: 'Two', paused: true })];
    const list = (current: AbTest | null) => html(<AudienceList campaign={campaign({ audiences: [one, two] })} current={current} onShow={noop} onMove={noop} />);
    const out = list(one);
    expect(out.indexOf('One')).toBeLessThan(out.indexOf('Two'));
    expect(out.indexOf('Two')).toBeLessThan(out.indexOf('Everyone else'));
    expect(out).toContain('iOS · 2 flows · Running');
    expect(out).toContain('Paused');
    expect(out.match(/aria-current="true"/g)).toHaveLength(1);
    // The first can only go down, and everyone else can't move.
    expect(out).toMatch(/aria-label="Move “One” up"[^>]*aria-disabled="true"/);
    expect(out).not.toMatch(/aria-label="Move “One” down"[^>]*aria-disabled="true"/);
    expect(list(null)).not.toContain('aria-label="Move');
  });

  it('keeps an audience’s stopped flows, and only names the others for everyone else', () => {
    const rows = [{ variantId: 'a', name: 'A', ios: 100, android: 100 }, { variantId: 'b', name: 'B', ios: 0, android: 0 }];
    const tiles = (t: AbTest | null) => html(<FlowTiles rows={rows} campaign={campaign()} cards={[card('a', { unpublishedChanges: true }), card('b')]} test={t} onOpenDraft={async () => true} />);
    expect(tiles(test())).toContain('Stopped');
    expect(tiles(null)).not.toContain('Stopped');
    expect(tiles(null)).toContain('with nobody here: B');
    expect(tiles(null)).toContain('People see version 1');
  });

  it('offers actions only while an audience runs', () => {
    const results = (t: AbTest) => html(<AudienceResults test={t} cards={[card('a'), card('b')]} onMakeLive={noop} />);
    const settings = (t: AbTest) => html(<AudienceSettings test={t} cards={[card('a')]} onRename={ok} onPause={noop} onEnd={noop} />);
    const ended = test({ endedAt: '2026-12-23T00:00:00Z', endedBy: 'split_changed' });
    expect(results(test())).toContain('aria-label="Make live: B"');
    expect(results(ended)).not.toContain('Make live');
    expect(results(ended)).toContain('someone changed who sees these flows');
    expect(settings(test())).toContain('Pause');
    expect(settings(test({ paused: true }))).toContain('Resume');
    expect(settings(ended)).not.toMatch(/Pause|End audience/);
    // Tests from before campaigns can only be ended.
    expect(settings(test({ campaign: undefined }))).not.toContain('Pause');
  });

  it('gives everyone else numbers, not a verdict', () => {
    const out = html(<EveryoneResults campaign={campaign({ flows: [flowOf('a', 100, 10, 5)], starts: 10, completions: 5 })} />);
    expect(out).toContain('50%');
    expect(out).toContain('isn’t a fair comparison');
    expect(html(<EveryoneResults campaign={campaign()} />)).toContain('No one has started');
  });

  it('offers every flow for a new audience, the live one first', () => {
    const main = campaign({ flows: [flowOf('a', 10), flowOf('b', 90)], audiences: [test({ platform: 'ios' })] });
    const out = html(<NewAudienceDialog campaign={main} cards={[card('a'), card('b'), card('c', { published: null }), card('d', { archived: true })]} onCreate={ok} onClose={noop} />);
    expect(out.match(/type="checkbox"/g)).toHaveLength(3);
    expect(out).toMatch(/checked=""[^>]*\/><span>B</);
    expect(out).toContain('New to this campaign');
    expect(out).toContain('Update live apps');
    // iOS is preselected, and an earlier audience has those people.
    expect(out).toContain('Nobody will get this audience at first');
  });

  it('says what adding a flow does to it', () => {
    expect(publishNote(card('a'))).toBe('');
    expect(publishNote(card('a', { published: null }))).toContain('publishes it');
    expect(publishNote(card('a', { unpublishedChanges: true }))).toContain('version 1');
  });

  it('says who is taken by an earlier audience, and confirms a new order', () => {
    const first = test({ id: 'x', name: 'First' });
    expect(html(<TakenNote earlier={[first]} platform="ios" />)).toContain('Nobody gets this audience now: “First” is checked first');
    expect(html(<TakenNote earlier={[test({ platform: 'ios' })]} platform="all" />)).toContain('iOS people don’t get this audience');
    const out = html(<ConfirmChange pending={{ kind: 'move', test: first, ids: ['t', 'x'] }} audiences={[first, test()]} onSubmit={ok} onClose={noop} />);
    expect(out.indexOf('Short or long')).toBeLessThan(out.indexOf('First'));
    expect(out).toContain('Update live apps');
  });

  it('knows the order and who an earlier audience gets', () => {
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

describe('Campaign addresses', () => {
  it('open a campaign, an audience and a tab', () => {
    const route = { page: 'tests', campaign: 'main', audience: 't', tab: 'results' } as const;
    expect(parseRoute(hrefOf(route))).toEqual(route);
    expect(parseRoute('?page=campaigns&campaign=main&tab=design')).toEqual({ page: 'tests', campaign: 'main' });
    expect(parseRoute('?page=campaigns&audience=t')).toEqual({ page: 'tests' });
  });

  it('make audiences a Back step, but not tabs', () => {
    const at = '?page=campaigns&campaign=main&audience=a';
    expect(isNewStep(at, { page: 'tests', campaign: 'main', audience: 'b' })).toBe(true);
    expect(isNewStep(at, { page: 'tests', campaign: 'main', audience: 'a', tab: 'results' })).toBe(false);
    // The title takes the focus for another campaign, not for another audience.
    expect(isNewPlace(parseRoute(at), { page: 'tests', campaign: 'main', audience: 'b' })).toBe(false);
    expect(isNewPlace(parseRoute(at), { page: 'tests', campaign: 'other' })).toBe(true);
  });
});
