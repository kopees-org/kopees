import { describe, expect, it } from 'vitest';
import {
  BlockSchema,
  DEMO_FLOW,
  FlowSchema,
  inferThemeMode,
  resolveFlowForMode,
  validateFlowGraph,
} from '@kopees/core';
import { createBlockByKind, ELEMENT_CATALOG } from './AddElementModal';
import { createScreenFromTemplate, SCREEN_TEMPLATES } from './AddScreenModal';
import { APP_ONBOARDING_TEMPLATES } from './appTemplates';

describe('@kopees/studio templates & composable elements', () => {
  it('every real-world app onboarding template (Cal AI, ReciMe, Headway, PhotoRoom, Linear, FocusFlow) validates cleanly in both Light and Dark modes', () => {
    expect(APP_ONBOARDING_TEMPLATES.length).toBeGreaterThanOrEqual(6);
    for (const appTpl of APP_ONBOARDING_TEMPLATES) {
      const parsed = FlowSchema.safeParse(appTpl.flow);
      expect(parsed.success, `App template "${appTpl.appName}" failed validation`).toBe(true);

      const lightResolved = resolveFlowForMode(appTpl.flow, 'light');
      const darkResolved = resolveFlowForMode(appTpl.flow, 'dark');
      expect(FlowSchema.safeParse(lightResolved).success).toBe(true);
      expect(FlowSchema.safeParse(darkResolved).success).toBe(true);
      expect(inferThemeMode(lightResolved.theme), `${appTpl.appName} light theme should be light`).toBe('light');
      expect(inferThemeMode(darkResolved.theme), `${appTpl.appName} dark theme should be dark`).toBe('dark');
      expect(validateFlowGraph(appTpl.flow), `${appTpl.appName} has broken flow links`).toEqual([]);
    }
  });
  it('every screen template generates a valid multi-layer FlowSchema screen', () => {
    for (const tpl of SCREEN_TEMPLATES) {
      const screen = createScreenFromTemplate(tpl.kind);
      const parsed = FlowSchema.safeParse({
        ...DEMO_FLOW,
        entryScreenId: screen.id,
        screens: [screen],
      });
      expect(parsed.success, `Template "${tpl.kind}" failed validation`).toBe(true);
    }
  });

  it('every composable element creator produces a valid BlockSchema block', () => {
    for (const item of ELEMENT_CATALOG) {
      const block = createBlockByKind(item.kind);
      const parsed = BlockSchema.safeParse(block);
      expect(parsed.success, `Element "${item.kind}" failed validation`).toBe(true);
    }
  });

  it('supports composing multiple elements onto any templated screen', () => {
    const screen = createScreenFromTemplate('quiz_single');
    const composed = {
      ...screen,
      blocks: [
        createBlockByKind('badge'),
        createBlockByKind('media'),
        ...screen.blocks,
        createBlockByKind('spacer'),
        createBlockByKind('button'),
      ],
    };
    const parsed = FlowSchema.safeParse({
      ...DEMO_FLOW,
      entryScreenId: composed.id,
      screens: [composed],
    });
    expect(parsed.success).toBe(true);
    expect(composed.blocks.length).toBeGreaterThanOrEqual(7);
  });
});

describe('onboarding-only scope', () => {
  it('does not offer the legacy trial timeline in the Add menus', () => {
    expect(ELEMENT_CATALOG.map((e) => e.kind)).not.toContain('paywall_handoff');
    expect(SCREEN_TEMPLATES.map((t) => t.kind)).not.toContain('paywall_handoff');
  });

  it('ships app templates without paywall or trial screens', () => {
    for (const template of APP_ONBOARDING_TEMPLATES) {
      expect(JSON.stringify(template.flow), template.id).not.toMatch(/paywall|free trial/i);
      expect(validateFlowGraph(template.flow), template.id).toEqual([]);
    }
  });
});
