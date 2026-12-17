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
    expect(html).toContain('broken link');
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
    expect(html).toContain('Cannot Publish — Flow Is Broken');
    expect(html).toContain('Disconnected');
    expect(html).toContain('Unreachable');
    expect(html).toContain('Welcome Hero');
    expect(html).toContain('Locate →');
    expect(html).toContain('Fix in Flow Map');
  });
});
