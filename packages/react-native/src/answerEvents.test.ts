import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { answerEventProperties } from './answerEvents.js';

describe('what analytics gets for an answer', () => {
  it('gets choices, numbers and switches', () => {
    const seen = new Set<string>();
    expect(answerEventProperties('goal', 'sleep', undefined, seen)).toEqual({ key: 'goal', value: 'sleep' });
    expect(answerEventProperties('topics', ['a', 'b'], undefined, seen)).toEqual({ key: 'topics', value: ['a', 'b'] });
    expect(answerEventProperties('height', 172, undefined, seen)).toEqual({ key: 'height', value: 172 });
  });

  it('never gets typed text, only that a field was filled in, once', () => {
    const seen = new Set<string>();
    const sent = ['', 'A', 'Al', 'Ale', 'Alex', '', 'S'].map((text) => answerEventProperties('name', text, 'typed', seen));
    expect(sent.filter(Boolean)).toEqual([{ key: 'name', typed: true }]);
    expect(answerEventProperties('city', 'Dhaka', 'typed', seen)).toEqual({ key: 'city', typed: true });
  });

  it('waits until dragging stops', () => {
    expect(answerEventProperties('height', 171, 'moving', new Set())).toBeNull();
  });

  it('is told by the text field that its text is typed', () => {
    const source = readFileSync(new URL('./OnboardingFlow.tsx', import.meta.url), 'utf8');
    const changes = [...source.matchAll(/onChangeText=\{(.*)\}\n/g)].map((match) => match[1]);
    expect(changes).toEqual(["(val) => onSetAnswer(block.answerKey, val, 'typed')"]);
  });
});
