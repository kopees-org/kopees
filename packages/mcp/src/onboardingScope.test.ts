import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, FlowSchema, validateFlowGraph } from '@kopees/core';
import { buildFlowTemplate, ELEMENT_CATALOG_LIST, SCREEN_TEMPLATE_LIST, type FlowTemplateKey } from './catalog.js';

// Kopees is onboarding only: nothing new should offer or ship the legacy trial timeline block.
describe('onboarding-only scope', () => {
  it('does not advertise the legacy paywall_handoff block', () => {
    expect(SCREEN_TEMPLATE_LIST.map((t) => t.kind)).not.toContain('paywall_handoff');
    expect(ELEMENT_CATALOG_LIST.map((t) => t.kind)).not.toContain('paywall_handoff');
  });

  const keys: FlowTemplateKey[] = ['demo', 'blank', 'saas_sprint', 'wellness_ai', 'creator_pro'];
  it.each(keys)('starter flow %s is valid and has no paywall content', (key) => {
    const flow = buildFlowTemplate(key);
    expect(FlowSchema.safeParse(flow).success).toBe(true);
    expect(validateFlowGraph(flow)).toEqual([]);
    expect(JSON.stringify(flow)).not.toMatch(/paywall|free trial/i);
  });

  it('keeps the demo flow free of paywall content', () => {
    expect(JSON.stringify(DEMO_FLOW)).not.toMatch(/paywall|free trial/i);
  });
});
