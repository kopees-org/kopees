import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, FlowSchema, type Flow } from '@kopees/core';
import { flowOutput } from './flowOutput';
import { CalculationFields, InteractionFields, RuleFields } from './LogicFields';

const noop = () => undefined;
const flow: Flow = FlowSchema.parse({
  ...DEMO_FLOW,
  calculations: [{ key: 'score', formula: 'goal * 10', decimals: 0, points: { goal: { calm: 2 } }, labels: [{ below: 15, text: 'Easy' }, { text: 'Full speed' }] }],
});
const quiz = flow.screens.find((s) => s.id === 'goal_quiz')!;

describe('calculated results in the inspector', () => {
  it('shows the formula, points for each option and the words', () => {
    const html = renderToStaticMarkup(<CalculationFields flow={flow} onChange={noop} />);
    expect(html).toContain('value="goal * 10"');
    expect(html).toContain('Points for goal');
    expect(html).toContain('value="Full speed"');
    expect(html).not.toContain('role="alert"');
  });
  it('says what is wrong with a formula', () => {
    const html = renderToStaticMarkup(<CalculationFields flow={{ ...flow, calculations: [{ key: 'x', formula: 'nobody +', decimals: 1 }] }} onChange={noop} />);
    expect(html).toMatch(/role="alert"[^>]*>The calculation “x” stops too early/);
  });
  it('offers results and ranges in rules', () => {
    const screen = { ...quiz, next: [{ when: { key: 'calc.score', op: 'eq' as const, atLeast: 5, below: 20 }, target: '__complete__' }] };
    const html = renderToStaticMarkup(<RuleFields flow={flow} screen={screen} onChange={noop} />);
    expect(html).toContain('<option value="calc.score.label">');
    expect(html).toMatch(/aria-label="From"[^>]*value="5"/);
    expect(html).toMatch(/aria-label="Below"[^>]*value="20"/);
  });
  it('lists them in what the app gets', () => {
    const fields = flowOutput(flow).fields.filter((f) => f.key.startsWith('calc.'));
    expect(fields.map((f) => [f.key, f.kinds[0], f.always])).toEqual([['calc.score', 'number', false], ['calc.score.label', 'choice', false]]);
    expect(flowOutput(flow).example.answers['calc.score']).toBeTypeOf('number');
  });
});

describe('sounds in the inspector', () => {
  const withSound = (source: string) => FlowSchema.parse({ ...flow, screens: [{ ...quiz, interactions: [{ id: 'a', on: 'open', sound: { source, volume: 30 } }] }, ...flow.screens.filter((s) => s.id !== quiz.id)] });
  const drawn = (source: string) => {
    const next = withSound(source);
    return renderToStaticMarkup(<InteractionFields flow={next} screen={next.screens[0]!} onChange={noop} onPlay={noop} />);
  };
  it('offers built-in ones, and can play one', () => {
    expect(drawn('rain')).toContain('Heartbeat');
    expect(drawn('rain')).toContain('Play');
    expect(drawn('rain')).not.toContain('type="url"');
  });
  it('keeps the address of an own file', () => {
    expect(drawn('https://example.com/a.mp3')).toMatch(/type="url"[^>]*value="https:\/\/example.com\/a.mp3"/);
  });
});
