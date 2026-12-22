import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, type Flow } from '@kopees/core';
import { FlowCardView, HomePage } from './HomePage';
import { buildFlowCards, filterFlowCards, freePlacement, sameContent, toPublishedFlows } from './homeCards';

const flow = (patch: Partial<Flow>): Flow => ({ ...structuredClone(DEMO_FLOW), ...patch });
const demo = flow({ version: 3, updatedAt: '2026-12-20T00:00:00.000Z' });
const tour = flow({ placement: 'tour', name: 'Feature tour', version: 1, updatedAt: '2026-12-21T00:00:00.000Z' });
const paused = flow({ placement: 'tour', variantId: 'b', name: 'Tour B', version: 2, updatedAt: '2026-12-19T00:00:00.000Z' });
const body = {
  placements: [
    { placement: demo.placement, variants: [{ id: demo.variantId, weight: 100, flow: demo }] },
    { placement: 'tour', variants: [{ id: tour.variantId, weight: 100, flow: tour }, { id: 'b', weight: 0, flow: paused }] },
  ],
};
const published = toPublishedFlows(body);

describe('Home cards', () => {
  it('reads every variant and skips what it cannot parse', () => {
    expect(published.map((p) => [p.placement, p.variantId, p.variantCount])).toEqual([
      [demo.placement, demo.variantId, 1],
      ['tour', tour.variantId, 2],
      ['tour', 'b', 2],
    ]);
    expect(toPublishedFlows({ placements: [null, { placement: 'x', variants: [null, { id: 'a', flow: {} }] }] })).toEqual([]);
    expect(toPublishedFlows(null)).toEqual([]);
  });

  it('compares content, not the version stamp or key order', () => {
    const reordered = Object.fromEntries(Object.entries(demo).reverse()) as unknown as Flow;
    expect(sameContent(demo, { ...reordered, version: 9, updatedAt: '2027-01-01T00:00:00.000Z' })).toBe(true);
    expect(sameContent(demo, { ...demo, name: 'Renamed' })).toBe(false);
  });

  it('puts the draft first and shows its unpublished edits', () => {
    const cards = buildFlowCards(flow({ version: 3, name: 'Edited' }), published);
    expect(cards.map((c) => [c.flow.name, c.status, c.isDraft, c.unpublished])).toEqual([
      ['Edited', 'live', true, true],
      ['Feature tour', 'live', false, false],
      ['Tour B', 'paused', false, false],
    ]);
    expect(buildFlowCards(demo, published)[0]).toMatchObject({ isDraft: true, unpublished: false });
  });

  it('adds a card for a draft that was never published', () => {
    const cards = buildFlowCards(flow({ placement: 'fresh' }), published);
    expect(cards).toHaveLength(4);
    expect(cards[0]).toMatchObject({ status: 'draft', isDraft: true, unpublished: true, published: null });
    expect(filterFlowCards(cards, 'live')).toHaveLength(2);
    expect(filterFlowCards(cards, 'unpublished')).toHaveLength(1);
    expect(filterFlowCards(cards, 'all', ' TOUR ')).toHaveLength(2);
  });

  it('gives a new flow a placement nobody uses', () => {
    expect(freePlacement([])).toBe('onboarding');
    expect(freePlacement(['onboarding', 'onboarding_2'])).toBe('onboarding_3');
  });
});

describe('Home page', () => {
  it('names the card with one button and hides the preview from assistive tech', () => {
    const cards = buildFlowCards(demo, published);
    const render = (index: number, confirming = false) =>
      renderToStaticMarkup(
        <FlowCardView card={cards[index]!} now={Date.parse('2026-12-22T00:00:00.000Z')} confirming={confirming} onOpen={() => {}} onConfirm={() => {}} onCancel={() => {}} />,
      );
    expect(render(0)).toContain('In the editor');
    expect(render(0)).toMatch(/class="home-card-stage" aria-hidden="true" inert/);
    expect(render(1)).toContain('Live v1');
    expect(render(1)).toContain('Published 1 day ago');
    expect(render(2)).toContain('Paused v2');
    expect(render(2)).toContain('Variant b');
    expect(render(1)).not.toContain('alertdialog');
    expect(render(1, true)).toContain('Replace draft');
  });

  it('starts by loading, without claiming anything about the flows', () => {
    const noop = () => {};
    const html = renderToStaticMarkup(
      <HomePage draft={demo} onContinueEditing={noop} onOpenFlow={noop} onNewFlow={noop} onOpenTemplates={noop} onOpenConnect={noop} />,
    );
    expect(html).toContain('Loading flows…');
    expect(html).not.toContain('home-card-open');
  });
});
