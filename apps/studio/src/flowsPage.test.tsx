import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW } from '@kopees/core';
import { FLOW_TEMPLATES } from '@kopees/mcp/templates';
import { publishTargets, type Campaign } from './campaigns';
import { FlowCardView, FlowsPage } from './FlowsPage';
import { TrafficDialog } from './HomeDialogs';
import { filterFlowCards, foldersOf, freshName, liveUses, toFlowCards } from './homeCards';
import { ResultsView } from './ResultsDialog';
import { addResults, biggestDrop, isLinear } from './results';
import { TemplatesPage } from './TemplatesPage';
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

const use = (placement: string, live: boolean) => ({ placement, variantId: 'control', live });

describe('Flow cards', () => {
  it('reads every flow, and skips what it cannot parse', () => {
    expect(cards.map((c) => c.draftId)).toEqual(['main', 'b', 'c', 'd', 'e', 'f']);
    expect(toFlowCards(null)).toEqual([]);
  });

  it('counts the campaigns where people get a flow', () => {
    expect(liveUses({ published: null, uses: [use('a', true), use('b', false), use('c', true)] })).toBe(2);
    // Older servers don't send `uses`.
    expect(cards.map(liveUses)).toEqual([1, 0, 1, 0, 0, 1]);
  });

  it('lists folders by name, and filters by one', () => {
    const sorted = cards.map((c, i) => ({ ...c, folder: [undefined, 'Brand 10', 'Brand 2', 'Brand 2', 'Old', null][i] }));
    expect(foldersOf(sorted)).toEqual(['Brand 2', 'Brand 10', 'Old']);
    const ids = (folder?: string | null, query = '') => filterFlowCards(sorted, 'all', query, folder).map((c) => c.draftId);
    expect(ids('Brand 2')).toEqual(['c', 'd']);
    expect(ids(null)).toEqual(['main', 'f']);
    expect(ids(undefined, 'brand 10')).toEqual(['b']);
  });

  it('filters, and keeps archived flows to their own list', () => {
    const ids = (...args: [Parameters<typeof filterFlowCards>[1], string?]) => filterFlowCards(cards, ...args).map((c) => c.draftId);
    expect(ids('all')).toEqual(['main', 'b', 'c', 'd', 'f']);
    expect(ids('used')).toEqual(['main', 'c', 'f']);
    expect(ids('unused')).toEqual(['b', 'd']);
    expect(ids('archived')).toEqual(['e']);
    expect(ids('all', ' TOUR ')).toEqual(['f']);
  });
});

describe('New flows from templates', () => {
  it('names each one so they can be told apart', () => {
    expect(freshName('Habits', [])).toBe('Habits');
    expect(freshName('Habits', ['habits '])).toBe('Habits 2');
    expect(freshName('Habits', ['Habits', 'Habits 2', 'Habits 4'])).toBe('Habits 3');
  });

  it('offers every template, whatever flow is open', () => {
    const none = async () => {};
    const html = renderToStaticMarkup(<TemplatesPage onUseTemplate={none} onStartBlank={none} onContinueEditing={() => {}} />);
    expect(html.match(/>Use Template</g)).toHaveLength(FLOW_TEMPLATES.length);
  });

  it('shows how to add a flow nobody gets to a campaign', () => {
    const html = (id: string) =>
      renderToStaticMarkup(<FlowCardView card={cards.find((c) => c.draftId === id)!} now={0} menu={[]} onAdd={() => {}} onOpen={() => {}} />);
    expect(html('d')).toContain('Add to a campaign: Idea');
    expect(html('main')).not.toContain('Add to a campaign');
    expect(html('e')).not.toContain('Add to a campaign');
  });
});

describe('Where a publish goes', () => {
  const campaign = (placement: string, flows: number): Campaign => ({
    placement, name: placement.toUpperCase(), audiences: [], ended: [], starts: 0, completions: 0,
    flows: Array.from({ length: flows }, (_, i) => ({ variantId: `v${i}`, name: '', ios: 0, android: 0, starts: 0, completions: 0 })),
  });

  it('names every campaign the flow is in', () => {
    const { campaigns, first } = publishTargets({ placement: 'a', uses: [use('a', true), use('b', false)] }, [campaign('a', 1), campaign('b', 1)]);
    expect(campaigns.map((c) => [c.name, c.live])).toEqual([['A', true], ['B', false]]);
    expect(first).toBe(false);
  });

  it('knows when a first publish goes to everyone', () => {
    expect(publishTargets({ placement: 'a', uses: [] }, [campaign('a', 0)]).first).toBe(true);
    expect(publishTargets({ placement: 'new' }, []).first).toBe(true);
    expect(publishTargets({ placement: 'a', uses: [] }, [campaign('a', 1)]).first).toBe(false);
  });
});

describe('results', () => {
  const steps = (...views: number[]) => views.map((v, i) => ({ screenId: `s${i}`, views: v, conversionFromStart: v }));

  it('adds up a flow’s campaigns', () => {
    const one = { variantId: 'a', starts: 10, completions: 5, completionRate: 50, steps: steps(10, 5) };
    expect(addResults([])).toBeNull();
    expect(addResults([one])).toBe(one);
    const both = addResults([one, { ...one, variantId: 'b', starts: 30, completions: 7, steps: steps(30, 15) }])!;
    expect([both.starts, both.completions, both.completionRate]).toEqual([40, 12, 30]);
    expect(both.steps).toEqual([{ screenId: 's0', views: 40, conversionFromStart: 100 }, { screenId: 's1', views: 20, conversionFromStart: 50 }]);
  });

  it('finds the screen most people leave on', () => {
    expect(biggestDrop(steps(100, 90, 40, 35))).toEqual({ screenId: 's1', lost: 50 });
    expect(biggestDrop(steps(10, 10))).toBeNull();
    expect(biggestDrop([])).toBeNull();
  });

  it('names that screen only when everyone sees the same ones in order', () => {
    const [a, b, c] = DEMO_FLOW.screens.map((s) => ({ ...s, next: [], disconnected: false }));
    const linear = { ...DEMO_FLOW, entryScreenId: a!.id, screens: [a!, b!, c!] };
    const branching = {
      ...linear,
      screens: [{ ...a!, next: [{ target: c!.id, when: { key: 'goal', op: 'eq' as const, value: 'x' } }] }, b!, c!],
    };
    expect([isLinear(linear), isLinear(branching)]).toEqual([true, false]);
    const results = { variantId: 'a', starts: 9, completions: 1, completionRate: 11, steps: steps(9, 2, 1).map((s, i) => ({ ...s, screenId: linear.screens[i]!.id })) };
    const html = (flow: typeof DEMO_FLOW, unpublishedChanges = false) => renderToStaticMarkup(<ResultsView card={{ flow, unpublishedChanges }} results={results} />);
    expect(html(linear)).toContain('Most people leave here (7)');
    expect(html(linear, true)).not.toContain('Most people leave here');
    expect(html(branching)).not.toContain('Most people leave here');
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

describe('Flows page', () => {
  const noop = () => {};
  const view = (id: string, patch = {}) =>
    renderToStaticMarkup(
      <FlowCardView card={{ ...cards.find((c) => c.draftId === id)!, ...patch }} now={Date.parse('2026-12-22T00:00:00.000Z')} menu={[{ label: 'Rename', onSelect: noop }]} onOpen={noop} />,
    );

  it('says one thing about who gets a flow', () => {
    expect(view('main', { uses: [use('a', true), use('b', true)] })).toContain('In 2 campaigns');
    expect(view('main')).toContain('Unpublished changes');
    expect(view('main')).toContain('Edited 2 days ago');
    expect(view('b')).toContain('Not in use');
    // Never published: it has no changes to publish on top.
    expect(view('d')).not.toContain('Unpublished changes');
  });

  it('links to the editor, and names the menu', () => {
    expect(view('main')).toContain('href="?page=studio&amp;flow=main"');
    expect(view('main')).toMatch(/aria-label="More for Main"[^>]*aria-haspopup="menu"/);
    expect(view('main')).toMatch(/class="flow-thumb" aria-hidden="true" inert/);
    expect(view('e')).not.toContain('home-card-open');
  });

  it('starts by loading, without claiming anything about the flows', () => {
    const html = renderToStaticMarkup(
      <FlowsPage openDraftId={null} beforeLoad={async () => {}} onContinueEditing={noop} onOpenDraft={async () => true} onOpenTemplates={noop} onAddToCampaign={noop} onChanged={noop} />,
    );
    expect(html).toContain('Loading flows…');
    expect(html).not.toContain('home-card-open');
  });
});
