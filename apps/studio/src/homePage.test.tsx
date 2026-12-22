import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW } from '@kopees/core';
import { FlowCardView, HomePage } from './HomePage';
import { TrafficDialog } from './HomeDialogs';
import { filterFlowCards, toFlowCards, trafficRows } from './homeCards';
import { evenShares, shareLabel, toTraffic, trafficTotal } from './traffic';

const draft = (patch: object) => ({
  draftId: 'main',
  name: 'Main',
  placement: 'main_onboarding',
  variantId: 'control',
  screenCount: 1,
  current: false,
  archived: false,
  updatedAt: null,
  published: { version: 3, weight: 100, updatedAt: '2026-12-20T00:00:00.000Z' },
  unpublishedChanges: false,
  flow: DEMO_FLOW,
  ...patch,
});
const cards = toFlowCards({
  drafts: [
    draft({ current: true, unpublishedChanges: true }),
    draft({ draftId: 'b', name: 'Short', variantId: 'flow_2', published: { version: 1, weight: 0 } }),
    draft({ draftId: 'c', name: 'iPhone only', variantId: 'flow_3', published: { version: 1, weight: 0, platformWeights: { ios: 40, android: 0 } } }),
    draft({ draftId: 'd', name: 'Idea', variantId: 'flow_4', published: null, unpublishedChanges: true }),
    draft({ draftId: 'e', name: 'Old', variantId: 'flow_5', published: { version: 9, weight: 0 }, archived: true }),
    draft({ draftId: 'f', name: 'Tour', placement: 'tour' }),
    draft({ draftId: 'broken', flow: {} }),
    null,
  ],
});

describe('Home cards', () => {
  it('reads every flow, and skips what it cannot parse', () => {
    expect(cards.map((c) => [c.draftId, c.status])).toEqual([
      ['main', 'live'],
      ['b', 'stopped'],
      ['c', 'live'],
      ['d', 'draft'],
      ['e', 'stopped'],
      ['f', 'live'],
    ]);
    expect(toFlowCards(null)).toEqual([]);
  });

  it('filters, and keeps archived flows to their own list', () => {
    const ids = (...args: [Parameters<typeof filterFlowCards>[1], string?]) => filterFlowCards(cards, ...args).map((c) => c.draftId);
    expect(ids('all')).toEqual(['main', 'b', 'c', 'd', 'f']);
    expect(ids('live')).toEqual(['main', 'c', 'f']);
    expect(ids('unpublished')).toEqual(['main', 'd']);
    expect(ids('archived')).toEqual(['e']);
    expect(ids('all', ' TOUR ')).toEqual(['f']);
  });

  it('offers a split between the published flows of one placement', () => {
    expect(trafficRows(cards, 'main_onboarding').map((r) => [r.variantId, r.ios, r.android])).toEqual([
      ['control', 100, 100],
      ['flow_3', 40, 0],
      ['flow_2', 0, 0],
    ]);
  });
});

describe('traffic', () => {
  it('reads shares like a person would', () => {
    expect(shareLabel({ weight: 100 })).toBe('100%');
    expect(shareLabel({ weight: 0 })).toBe('No users');
    expect(shareLabel({ weight: 100, platformWeights: { ios: 25 } })).toBe('iOS 25% · Android 100%');
  });

  it('splits evenly into whole percentages that add up to 100', () => {
    expect(evenShares(3)).toEqual([34, 33, 33]);
    for (const n of [1, 2, 7, 12, 100]) expect(evenShares(n).reduce((a, b) => a + b)).toBe(100);
  });

  it('sends one split, or one per platform', () => {
    const rows = [
      { variantId: 'a', name: 'A', ios: 25, android: 0 },
      { variantId: 'b', name: 'B', ios: 75, android: 100 },
    ];
    expect(trafficTotal(rows, 'android')).toBe(100);
    expect(toTraffic(rows, false)).toEqual({ shares: { a: 25, b: 75 } });
    expect(toTraffic(rows, true)).toEqual({ shares: { a: 25, b: 75 }, ios: { a: 25, b: 75 }, android: { a: 0, b: 100 } });
  });

  it('labels every percentage, and blocks saving until they add up to 100', () => {
    const noop = async () => null;
    const render = (android: number) =>
      renderToStaticMarkup(
        <TrafficDialog
          placement="main_onboarding"
          rows={[
            { variantId: 'control', name: 'Main', ios: 50, android },
            { variantId: 'flow_2', name: 'Short', ios: 50, android: 10 },
          ]}
          onSave={noop}
          onClose={() => {}}
        />,
      );
    expect(render(90)).toContain('aria-label="Main (control), Android, percent"');
    expect(render(90)).toMatch(/type="submit" class="primary-btn">Update live apps/);
    expect(render(80)).toContain('add 10');
    expect(render(80)).toMatch(/type="submit" class="primary-btn" disabled=""/);
  });
});

describe('Home page', () => {
  const card = (id: string, isOpen = false) =>
    renderToStaticMarkup(
      <FlowCardView
        card={cards.find((c) => c.draftId === id)!}
        now={Date.parse('2026-12-22T00:00:00.000Z')}
        isOpen={isOpen}
        canSplit
        onOpen={() => {}}
        onAction={() => {}}
      />,
    );

  it('says who sees each flow, and hides the preview from assistive tech', () => {
    expect(card('main', true)).toContain('Live · 100%');
    expect(card('main', true)).toContain('In the editor · Unpublished changes');
    expect(card('main', true)).toContain('v3 published 2 days ago');
    expect(card('main')).toMatch(/class="home-card-stage" aria-hidden="true" inert/);
    expect(card('c')).toContain('Live · iOS 40% · Android 0%');
    expect(card('d')).toContain('Not published');
  });

  it('offers only the actions that would work', () => {
    const actions = (html: string) => [...html.matchAll(/class="home-card-action"[^>]*>([^<]+)</g)].map((m) => m[1]);
    expect(actions(card('main', true))).toEqual(['Split users', 'Rename', 'Duplicate']);
    expect(actions(card('b'))).toEqual(['Make live', 'Split users', 'Rename', 'Duplicate', 'Archive']);
    expect(actions(card('d'))).toEqual(['Rename', 'Duplicate', 'Archive']);
    expect(actions(card('e'))).toEqual(['Restore']);
    expect(card('e')).not.toContain('home-card-open');
  });

  it('starts by loading, without claiming anything about the flows', () => {
    const noop = () => {};
    const html = renderToStaticMarkup(
      <HomePage
        openDraftId={null}
        beforeLoad={async () => {}}
        onContinueEditing={noop}
        onOpenDraft={async () => true}
        onChanged={noop}
        onOpenTemplates={noop}
        onOpenConnect={noop}
      />,
    );
    expect(html).toContain('Loading flows…');
    expect(html).not.toContain('home-card-open');
  });
});
