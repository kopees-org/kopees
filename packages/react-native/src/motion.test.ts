import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Block } from '@kopees/core';
import { sameAnswersFor } from './blockAnswers.js';
import { EASING_CURVES, screenStart } from './motion.js';

describe('screenStart', () => {
  it('starts off to the side, or in place with "reduce motion" on', () => {
    expect(screenStart('slide_left', false)).toMatchObject({ opacity: 0, translateX: 28 });
    expect(screenStart('scale', false)).toMatchObject({ scale: 0.94 });
    for (const transition of ['slide_left', 'slide_up', 'scale', 'fade'] as const) {
      expect(screenStart(transition, true)).toEqual({ opacity: 0, translateX: 0, translateY: 0, scale: 1 });
    }
    expect(screenStart('none', false)).toBeNull();
  });

  it('uses the curves of Studio’s preview', () => {
    const preview = readFileSync(new URL('../../../apps/studio/src/PhonePreview.tsx', import.meta.url), 'utf8');
    expect(preview).toContain(`cubic-bezier(${EASING_CURVES.ease_out.join(', ')})`);
    expect(preview).toContain(`cubic-bezier(${EASING_CURVES.ease_in_out.join(', ')})`);
  });
});

describe('sameAnswersFor', () => {
  const block = (extra: object) => ({ id: 'x', type: 'heading', text: 'Hi', ...extra }) as unknown as Block;
  const before = { goal: 'a', name: 'Ana' };
  const after = { goal: 'b', name: 'Ana' };

  it('redraws a block only for answers it shows', () => {
    expect(sameAnswersFor(block({}), before, after)).toBe(true);
    expect(sameAnswersFor(block({ type: 'quiz_single', answerKey: 'goal' }), before, after)).toBe(false);
    expect(sameAnswersFor(block({ type: 'text_input', answerKey: 'name' }), before, after)).toBe(true);
    expect(sameAnswersFor(block({ text: 'Hi {{answers.name}}' }), before, after)).toBe(false);
    expect(sameAnswersFor(block({ type: 'custom' }), before, after)).toBe(false);
    // A switch without a key keeps its answer under its id.
    expect(sameAnswersFor(block({ type: 'switch' }), {}, { x: true })).toBe(false);
  });
});
