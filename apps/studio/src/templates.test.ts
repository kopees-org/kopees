import { describe, expect, it } from 'vitest';
import {
  BlockSchema,
  DEMO_FLOW,
  FlowSchema,
} from '@kopees/core';
import { createBlockByKind, ELEMENT_CATALOG } from './AddElementModal';
import { createScreenFromTemplate, SCREEN_TEMPLATES } from './AddScreenModal';

describe('@kopees/studio templates & composable elements', () => {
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
});
