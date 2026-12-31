import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEMO_FLOW, ELEMENT_OFFSET_X_LIMIT, ELEMENT_OFFSET_Y_LIMIT } from '@kopees/core';
import { getDevicePreset } from '../devices';
import { FlowCanvas } from '../FlowCanvas';
import { PhonePreview } from '../PhonePreview';
import { DeviceFrameHeader } from './DeviceFrameHeader';
import {
  buildElementTransform,
  computeDragPosition,
  createDragPositionBus,
  selectionMatchesTarget,
  SNAP_PX,
  type DragComputeInput,
} from './dragSnap';

describe('U.6 drag snapping, safe-area clamping & GPU transforms', () => {
  const safeArea = { left: 8, top: 48, right: 385, bottom: 720 };
  const screen = { width: 393, height: 852 };

  /** A 120 × 40 element at (40, 200), moved by (dx, dy). */
  const drag = (dx: number, dy: number, more: Partial<DragComputeInput> = {}) =>
    computeDragPosition({
      origOffsetX: 0,
      origOffsetY: 0,
      rawDeltaX: dx,
      rawDeltaY: dy,
      baseRect: { left: 40, top: 200, width: 120, height: 40 },
      safeArea,
      screen,
      marginX: 22,
      siblings: [],
      ...more,
    });
  const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });

  it('snaps to the middle of the screen and to its margins', () => {
    const middle = drag(94, 13); // centre at 194, the middle is 196.5
    expect(middle.offsetX).toBe(97);
    expect(middle.guidesX).toEqual([196.5]);
    expect(drag(-15, 13)).toMatchObject({ offsetX: -18, guidesX: [22] });
    expect(drag(214, 13)).toMatchObject({ offsetX: 211, guidesX: [371] });
    expect(drag(94 - SNAP_PX, 13).guidesX).toEqual([]);
    // Its own lines show in both directions, except where a guide already does.
    expect(middle).toMatchObject({ ownX: [137, 257], guidesY: [], ownY: [213, 233, 253] });
  });

  it('snaps to edges and middles of other elements, and shows every line it is on', () => {
    const same = box(210, 300, 120, 40);
    expect(drag(0, 97, { siblings: [same] })).toMatchObject({ offsetY: 100, guidesY: [300, 320, 340] });
    // Taller: only one line can match. The nearest wins.
    const tall = box(210, 300, 120, 100);
    expect(drag(0, 102, { siblings: [tall] })).toMatchObject({ offsetY: 100, guidesY: [300] });
    expect(drag(0, 131, { siblings: [tall] })).toMatchObject({ offsetY: 130, guidesY: [350] });
    expect(drag(0, 158, { siblings: [tall] })).toMatchObject({ offsetY: 160, guidesY: [400] });
    // Under it, edge to edge.
    expect(drag(0, 202, { siblings: [tall] })).toMatchObject({ offsetY: 200, guidesY: [400] });
  });

  it('snaps from the same distance on the user’s screen at every zoom', () => {
    const siblings = [box(210, 300, 120, 100)];
    expect(drag(0, 107, { siblings }).guidesY).toEqual([]);
    expect(drag(0, 107, { siblings, scale: 0.5 })).toMatchObject({ offsetY: 100, guidesY: [300] });
  });

  it('snaps to equal gaps and measures them', () => {
    const between = drag(0, 12, { siblings: [box(40, 110, 120, 40), box(40, 310, 120, 40)] });
    expect(between.offsetY).toBe(10);
    expect(between.gaps).toEqual([
      { axis: 'y', from: 150, to: 210, at: 100 },
      { axis: 'y', from: 250, to: 310, at: 100 },
    ]);
    // The same distance as the two above it.
    const next = drag(0, 22, { siblings: [box(40, 100, 120, 40), box(40, 160, 120, 40)] });
    expect(next.offsetY).toBe(20);
    expect(next.gaps.map((g) => g.to - g.from)).toEqual([20, 20]);
    // Elements beside it don't count.
    expect(drag(0, 12, { siblings: [box(210, 110, 120, 40), box(210, 310, 120, 40)] }).gaps).toEqual([]);
  });

  it('uses the grid only when no line is near, and nothing at all while ⌘ is held', () => {
    expect(drag(60, 62.6, { grid: true })).toMatchObject({ offsetX: 61, offsetY: 64, guidesX: [], guidesY: [] });
    expect(drag(94, 13, { grid: true }).offsetX).toBe(97);
    expect(drag(94, 13, { grid: true, snap: false })).toMatchObject({ offsetX: 94, offsetY: 13, guidesX: [], gaps: [] });
  });

  it('keeps a straight line while Shift is held', () => {
    expect(drag(94, 30, { straight: true })).toMatchObject({ offsetX: 97, offsetY: 0 });
    expect(drag(30, 94, { straight: true, origOffsetX: 5 })).toMatchObject({ offsetX: 5, offsetY: 94 });
  });

  it('clamps elements inside the safe area across full phone travel without overlapping status bar or footer', () => {
    // Drag far above status bar
    const topClamped = computeDragPosition({
      origOffsetX: 0,
      origOffsetY: 0,
      rawDeltaX: -400,
      rawDeltaY: -600,
      baseRect: { left: 100, top: 220, width: 120, height: 48 },
      safeArea,
      screen,
      marginX: 22,
      siblings: [],
    });
    expect(100 + topClamped.offsetX).toBeGreaterThanOrEqual(safeArea.left);
    expect(220 + topClamped.offsetY).toBeGreaterThanOrEqual(safeArea.top);

    // Drag far below footer (requires > 180px offsetY to reach bottom of phone safe area)
    const bottomClamped = computeDragPosition({
      origOffsetX: 0,
      origOffsetY: 0,
      rawDeltaX: 500,
      rawDeltaY: 900,
      baseRect: { left: 100, top: 120, width: 120, height: 48 },
      safeArea,
      screen,
      marginX: 22,
      siblings: [],
    });
    expect(bottomClamped.offsetY).toBe(552); // 120 + 552 + 48 === 720 (safeArea.bottom)
    expect(bottomClamped.offsetY).toBeLessThanOrEqual(ELEMENT_OFFSET_Y_LIMIT);
    expect(100 + bottomClamped.offsetX + 120).toBeLessThanOrEqual(safeArea.right);
    expect(bottomClamped.offsetX).toBeLessThanOrEqual(ELEMENT_OFFSET_X_LIMIT);
  });

  it('handles full-bleed elements wider than safe area without inverted bounds', () => {
    const res = computeDragPosition({
      origOffsetX: 0,
      origOffsetY: 0,
      rawDeltaX: 0,
      rawDeltaY: 24,
      baseRect: { left: 0, top: 100, width: 393, height: 120 },
      safeArea,
      screen,
      marginX: 22,
      siblings: [],
    });
    expect(Number.isFinite(res.offsetX)).toBe(true);
    expect(res.offsetX).toBe(0);
    expect(res.offsetY).toBe(24);
  });

  it('builds GPU translate3d transforms at real size, with pinned-centre support', () => {
    expect(buildElementTransform({ offsetX: 0, offsetY: 0 })).toBeUndefined();
    expect(buildElementTransform({ offsetX: 12, offsetY: -24 })).toBe('translate3d(12px, -24px, 0)');
    expect(buildElementTransform({ offsetX: 0, offsetY: 0, centerXPin: true })).toBe('translateX(-50%)');
    expect(
      buildElementTransform({ centerXPin: true, centerYPin: true, offsetX: 8, offsetY: 16 }),
    ).toBe('translateX(-50%) translateY(-50%) translate3d(8px, 16px, 0)');
  });

  it('publishes live drag coordinates on DragPositionBus and matches selection targets', () => {
    const bus = createDragPositionBus();
    const seen: Array<{ x: number; y: number } | null> = [];
    const unsub = bus.subscribe((pos) => seen.push(pos ? { x: pos.offsetX, y: pos.offsetY } : null));

    bus.emit({ screenId: 'welcome', target: { kind: 'block', blockId: 'b1' }, offsetX: 14, offsetY: -22 });
    expect(bus.getSnapshot()?.offsetX).toBe(14);
    bus.emit(null);
    unsub();
    bus.emit({ screenId: 'welcome', target: { kind: 'cta' }, offsetX: 5, offsetY: 5 });

    expect(seen).toEqual([{ x: 14, y: -22 }, null]);
    expect(selectionMatchesTarget({ kind: 'block', blockId: 'b1' }, { kind: 'block', blockId: 'b1' })).toBe(true);
    expect(selectionMatchesTarget({ kind: 'block', blockId: 'b1' }, { kind: 'block', blockId: 'b2' })).toBe(false);
    expect(selectionMatchesTarget({ kind: 'cta' }, { kind: 'cta' })).toBe(true);
  });
});

describe('U.6 Device frame headers & accessible PhonePreview drag controls', () => {
  it('renders DeviceFrameHeader with preview trigger, screen title, device width spec, and add element button', () => {
    const device = getDevicePreset('iphone-16');
    const html = renderToStaticMarkup(
      <DeviceFrameHeader
        screenName="Welcome Hero"
        device={device}
        widthPx={350}
        interactive={false}
        frameSelected={true}
        onTogglePreview={vi.fn()}
        onSelectFrame={vi.fn()}
        onAddElement={vi.fn()}
      />,
    );

    expect(html).toContain('aria-label="Preview Welcome Hero"');
    expect(html).toContain('Welcome Hero');
    expect(html).toContain('iPhone 16 · 393');
    expect(html).toContain('aria-label="Add element to Welcome Hero"');
    expect(html).toContain('is-selected');
  });

  it('renders accessible move buttons, snap guides, readout, and translate3d offsets in PhonePreview Edit mode', () => {
    const flow = structuredClone(DEMO_FLOW);
    const firstScreen = flow.screens[0]!;
    const heading = firstScreen.blocks.find((b) => b.type === 'heading');
    if (heading) {
      heading.layout = {
        horizontalAlign: 'center',
        verticalAlign: 'flow',
        offsetX: 18,
        offsetY: -240,
        widthMode: 'fill',
        paddingX: 0,
        paddingY: 0,
        opacity: 100,
        effect: 'none',
      };
    }

    const editHtml = renderToStaticMarkup(
      <PhonePreview
        flow={flow}
        device={getDevicePreset('iphone-16')}
        scale={0.84}
        selectedScreenId={firstScreen.id}
        interactive={false}
        showGrid
        resetSignal={0}
        selection={heading ? { kind: 'block', blockId: heading.id } : { kind: 'frame' }}
        onSelectTarget={vi.fn()}
        onDragCommit={vi.fn()}
        onNudgeTarget={vi.fn()}
      />,
    );

    expect(editHtml).toContain('aria-label="Move Heading (arrow keys nudge)"');
    expect(editHtml).toContain('aria-label="Move Primary CTA (arrow keys nudge)"');
    expect(editHtml).toContain('drag-guides');
    expect(editHtml).toContain('drag-grid');
    expect(editHtml).toContain('drag-coord-readout');
    expect(editHtml).toContain('translate3d(18px, -240px, 0)');

    const previewHtml = renderToStaticMarkup(
      <PhonePreview
        flow={flow}
        device={getDevicePreset('iphone-16')}
        scale={0.84}
        selectedScreenId={firstScreen.id}
        interactive={true}
        resetSignal={0}
        onSelectTarget={vi.fn()}
      />,
    );
    expect(previewHtml).not.toContain('zone-move-btn');
    expect(previewHtml).not.toMatch(/drag-guides|drag-grid/);
  });

  it('renders play trigger and quick add button on FlowCanvas artboards, each as wide as its phone', () => {
    const noop = () => {};
    const html = renderToStaticMarkup(
      <FlowCanvas
        flow={DEMO_FLOW}
        device={getDevicePreset('iphone-16')}
        colorMode="dark"
        selectedScreenId={DEMO_FLOW.entryScreenId}
        graphIssues={[]}
        onSelectScreen={noop}
        onOpenSingleView={noop}
        onPreviewScreen={noop}
        onAddElementToScreen={noop}
        onMoveNodesStart={noop}
        onMoveScreenNodes={noop}
        onResetLayout={noop}
        onDuplicateScreen={noop}
        onInsertScreenOnEdge={noop}
        onBreakEdge={noop}
        onConnectEdge={noop}
        onAddNote={noop}
        onUpdateNote={noop}
        onMoveNoteStart={noop}
        onMoveNote={noop}
        onResizeNote={noop}
        onDeleteNote={noop}
      />,
    );

    expect(html).toContain('aria-label="Preview Welcome Hero"');
    // The phone at 56% with its bezel (234), and 6 for the card on each side.
    const widths = [...html.matchAll(/class="flowmap-node [^"]*" style="[^"]*width:(\d+)px/g)].map((m) => m[1]);
    expect(widths).toEqual(DEMO_FLOW.screens.map(() => '246'));
    expect(html).toContain('aria-label="Add element to Welcome Hero"');
  });
});
