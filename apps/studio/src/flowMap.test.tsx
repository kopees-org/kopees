import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, validateFlowGraph } from '@kopees/core';
import { getDevicePreset } from './devices';
import { FlowCanvas } from './FlowCanvas';
import { PublishErrorModal } from './PublishErrorModal';

describe('@kopees/studio Flow Map editing & Publish Error Dialog', () => {
  it('renders Select/Pan tools, Duplicate buttons, connection ports, edge insert/break buttons, and broken node indicators in FlowCanvas', () => {
    const brokenFlow = structuredClone(DEMO_FLOW);
    brokenFlow.screens[0]!.next = [];
    brokenFlow.screens[0]!.disconnected = true;
    const issues = validateFlowGraph(brokenFlow);
    expect(issues.length).toBeGreaterThan(0);

    const noop = () => {};
    const html = renderToStaticMarkup(
      <FlowCanvas
        flow={brokenFlow}
        device={getDevicePreset('iphone-16')}
        colorMode="dark"
        selectedScreenId={brokenFlow.entryScreenId}
        graphIssues={issues}
        onSelectScreen={noop}
        onOpenSingleView={noop}
        onMoveNodesStart={noop}
        onMoveScreenNodes={noop}
        onResetLayout={noop}
        onDuplicateScreen={noop}
        onInsertScreenOnEdge={noop}
        onBreakEdge={noop}
        onConnectEdge={noop}
        onShowIssues={noop}
        onAddNote={noop}
        onUpdateNote={noop}
        onMoveNoteStart={noop}
        onMoveNote={noop}
        onResizeNote={noop}
        onDeleteNote={noop}
      />,
    );

    // Marquee Select vs Pan tool toggles
    expect(html).toContain('Select');
    expect(html).toContain('Pan');
    // Screen duplicate button & output connect ports
    expect(html).toContain('Duplicate Welcome Hero');
    expect(html).toContain('Connect Welcome Hero to another screen');
    // Hover edge controls (+ insert screen & break connection)
    expect(html).toContain('Insert new screen on this connection');
    expect(html).toContain('Break this connection');
    // Broken flow warnings visible directly on nodes & HUD
    expect(html).toContain('Disconnected · Drag port');
    expect(html).toContain('Unreachable · Connect into flow');
    expect(html).toContain(`${issues.length} issues`);
    expect(html).not.toContain('roken link');
  });

  it('renders the platform-themed PublishErrorModal with actionable issue list when flow is broken', () => {
    const brokenFlow = structuredClone(DEMO_FLOW);
    brokenFlow.screens[0]!.next = [];
    brokenFlow.screens[0]!.disconnected = true;
    const issues = validateFlowGraph(brokenFlow);

    const noop = () => {};
    const html = renderToStaticMarkup(
      <PublishErrorModal
        open={true}
        graphIssues={issues}
        schemaErrors={[]}
        isFlowMapOpen={false}
        onClose={noop}
        onOpenFlowMap={noop}
        onFocusScreen={noop}
      />,
    );

    expect(html).toContain('role="alertdialog"');
    expect(html).toContain('This flow can’t be published yet');
    expect(html).toContain('Disconnected');
    expect(html).toContain('Unreachable');
    expect(html).toContain('Welcome Hero');
    expect(html).toContain('Locate →');
    expect(html).toContain('Fix in Flow Map');
  });

  it('says that example reviews are the problem, not a connection', () => {
    const flow = structuredClone(DEMO_FLOW);
    flow.screens[0]!.blocks.push({
      id: 'reviews',
      type: 'social_proof',
      rating: 5,
      ratingCountLabel: 'Example',
      testimonials: [{ author: 'A', quote: 'B' }],
      sample: true,
    });
    const issues = validateFlowGraph(flow);
    expect(issues.map((i) => i.code)).toEqual(['sample_reviews']);

    const noop = () => {};
    const map = renderToStaticMarkup(
      <FlowCanvas
        flow={flow}
        device={getDevicePreset('iphone-16')}
        colorMode="dark"
        selectedScreenId={flow.entryScreenId}
        graphIssues={issues}
        onSelectScreen={noop}
        onOpenSingleView={noop}
        onMoveNodesStart={noop}
        onMoveScreenNodes={noop}
        onResetLayout={noop}
        onDuplicateScreen={noop}
        onInsertScreenOnEdge={noop}
        onBreakEdge={noop}
        onConnectEdge={noop}
        onShowIssues={noop}
        onAddNote={noop}
        onUpdateNote={noop}
        onMoveNoteStart={noop}
        onMoveNote={noop}
        onResizeNote={noop}
        onDeleteNote={noop}
      />,
    );
    expect(map).toContain('1 issue<');
    expect(map).toContain('Example reviews · Replace them');
    expect(map).not.toContain('roken link');

    const dialog = renderToStaticMarkup(
      <PublishErrorModal open graphIssues={issues} schemaErrors={[]} isFlowMapOpen={false} onClose={noop} onOpenFlowMap={noop} onFocusScreen={noop} />,
    );
    expect(dialog).toContain('Fix 1 issue first.');
    expect(dialog).not.toContain('Fix in Flow Map');
  });
});
