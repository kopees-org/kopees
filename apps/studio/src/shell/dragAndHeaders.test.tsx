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
  SNAP_SIBLING_CENTER_PX,
  SNAP_VERTICAL_CENTER_PX,
} from './dragSnap';

describe('U.6 drag snapping, safe-area clamping & GPU transforms', () => {
  const safeArea = { left: 8, top: 48, right: 385, bottom: 720 };
  const screenCenterX = 393 / 2; // 196.5

  it('snaps element horizontal centre to the screen vertical centre within 6px', () => {
    // baseRect left=100, width=100 -> un-offset centerX = 150
    // deltaX = +43 -> centerX = 193 (3.5px from 196.5 -> within 6px -> snaps to center)
    const snapped = computeDragPosition({
      origOffsetX: 0,
      origOffsetY: 0,
      rawDeltaX: 43,
      rawDeltaY: 20,
      baseRect: { left: 100, top: 200, width: 100, height: 40 },
      safeArea,
      screenCenterX,
      siblingCenterYs: [],
    });
    expect(snapped.snapVerticalCenterX).toBe(screenCenterX);
    expect(snapped.offsetX).toBe(47); // 100 + 47 + 50 = 197 (within 0.5px of 196.5)

    // 9px away (> 6px) must NOT snap
    const free = computeDragPosition({
      origOffsetX: 0,
      origOffsetY: 0,
      rawDeltaX: 43 - (SNAP_VERTICAL_CENTER_PX + 4),
      rawDeltaY: 20,
      baseRect: { left: 100, top: 200, width: 100, height: 40 },
      safeArea,
      screenCenterX,
      siblingCenterYs: [],
    });
    expect(free.snapVerticalCenterX).toBeNull();
  });

  it('snaps element vertical centre to closest sibling horizontal centre line within 5px', () => {
    // baseRect top=200, height=40 -> un-offset centerY = 220
    // deltaY = +97 -> centerY = 317 (3px from sibling center 320 -> snaps to 320)
    const snapped = computeDragPosition({
      origOffsetX: 0,
      origOffsetY: 0,
      rawDeltaX: 0,
      rawDeltaY: 97,
      baseRect: { left: 40, top: 200, width: 120, height: 40 },
      safeArea,
      screenCenterX,
      siblingCenterYs: [150, 320, 324],
    });
    expect(snapped.snapHorizontalCenterY).toBe(320);
    expect(snapped.offsetY).toBe(100); // 200 + 100 + 20 = 320

    // Beyond 5px must NOT snap
    const free = computeDragPosition({
      origOffsetX: 0,
      origOffsetY: 0,
      rawDeltaX: 0,
      rawDeltaY: 100 + SNAP_SIBLING_CENTER_PX + 2,
      baseRect: { left: 40, top: 200, width: 120, height: 40 },
      safeArea,
      screenCenterX,
      siblingCenterYs: [320],
    });
    expect(free.snapHorizontalCenterY).toBeNull();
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
      screenCenterX,
      siblingCenterYs: [],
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
      screenCenterX,
      siblingCenterYs: [],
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
      screenCenterX,
      siblingCenterYs: [],
    });
    expect(Number.isFinite(res.offsetX)).toBe(true);
    expect(res.offsetX).toBe(0);
    expect(res.offsetY).toBe(24);
  });

  it('builds GPU translate3d transforms with lift scale and pinned-centre support', () => {
    expect(buildElementTransform({ offsetX: 0, offsetY: 0 })).toBeUndefined();
    expect(buildElementTransform({ offsetX: 12, offsetY: -24 })).toBe('translate3d(12px, -24px, 0)');
    expect(buildElementTransform({ offsetX: 0, offsetY: 0, lifted: true })).toBe(
      'translate3d(0px, 0px, 0) scale(1.03)',
    );
    expect(
      buildElementTransform({ centerXPin: true, centerYPin: true, offsetX: 8, offsetY: 16, lifted: true }),
    ).toBe('translateX(-50%) translateY(-50%) translate3d(8px, 16px, 0) scale(1.03)');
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
        resetSignal={0}
        selection={heading ? { kind: 'block', blockId: heading.id } : { kind: 'frame' }}
        onSelectTarget={vi.fn()}
        onDragCommit={vi.fn()}
        onNudgeTarget={vi.fn()}
      />,
    );

    expect(editHtml).toContain('aria-label="Move Heading (arrow keys nudge)"');
    expect(editHtml).toContain('aria-label="Move Primary CTA (arrow keys nudge)"');
    expect(editHtml).toContain('drag-snap-guide is-vertical');
    expect(editHtml).toContain('drag-snap-guide is-horizontal');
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
    expect(previewHtml).not.toContain('drag-snap-guide');
  });

  it('renders play trigger, device width chip, and quick add button on FlowCanvas artboard headers', () => {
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
    expect(html).toContain('flowmap-device-chip');
    expect(html).toContain('393');
    expect(html).toContain('aria-label="Add element to Welcome Hero"');
  });
});
