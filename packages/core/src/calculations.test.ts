import { describe, expect, it } from 'vitest';
import { calculationProblems, numberOf, readFormula, withResults } from './calculations.js';
import { advanceSession, createFlowSession, evaluateCondition, interpolateCopy, validateFlowGraph, type AnswerMap } from './engine.js';
import { FlowSchema, type FlowInput } from './schema.js';

const picker = (min: number, max: number, initial: number) => ({ style: 'ruler' as const, min, max, step: 1, initial, unit: '' });
const gap = { id: 'gap', type: 'spacer' as const };
const input: FlowInput = {
  id: 'f', placement: 'p', name: 'F', entryScreenId: 'body',
  calculations: [
    { key: 'bmi', formula: 'weight / (height / 100) ^ 2', labels: [{ below: 18.5, text: 'Light' }, { below: 25, text: 'Healthy' }, { text: 'Heavy' }] },
    { key: 'score', formula: 'mood + habits * 2 + news', decimals: 0, points: { mood: { good: 3, bad: -1 }, habits: { run: 1, swim: 2 } } },
    { key: 'both', formula: 'bmi + score', decimals: 2 },
  ],
  screens: [
    {
      id: 'body', name: 'Body',
      blocks: [
        { id: 'h', type: 'text_input', answerKey: 'height', picker: picker(120, 220, 170) },
        { id: 'w', type: 'text_input', answerKey: 'weight', picker: picker(40, 200, 70) },
      ],
      next: [{ when: { key: 'calc.bmi', below: 18.5 }, target: 'light' }, { when: { key: 'calc.bmi', atLeast: 18.5, below: 25 }, target: 'fine' }],
    },
    { id: 'heavy', name: 'Heavy', blocks: [gap] },
    { id: 'light', name: 'Light', blocks: [gap] },
    { id: 'fine', name: 'Fine', blocks: [
      { id: 'm', type: 'quiz_single', answerKey: 'mood', options: [{ id: 'good', label: 'G' }, { id: 'bad', label: 'B' }] },
      { id: 'q', type: 'quiz_multi', answerKey: 'habits', options: [{ id: 'run', label: 'R' }, { id: 'swim', label: 'S' }] },
      { id: 'n', type: 'switch', label: 'News', answerKey: 'news', defaultChecked: true },
    ] },
  ],
};
const flow = FlowSchema.parse(input);
const work = (formula: string, answers: AnswerMap = {}) => withResults({ ...flow, calculations: [{ key: 'x', formula, decimals: 4 }] }, answers)['calc.x'];

describe('formulas', () => {
  it('follow the usual order', () => {
    expect(work('1 + 2 * 3')).toBe(7);
    expect(work('(1 + 2) * 3')).toBe(9);
    expect(work('10 - 3 - 2')).toBe(5);
    expect(work('100 / 10 / 2')).toBe(5);
    expect(work('2 ^ 3 ^ 2')).toBe(512);
    expect(work('-2 ^ 2')).toBe(-4);
    expect(work('2 ^ -1')).toBe(0.5);
    expect(work('2 * -3')).toBe(-6);
    expect(work('min(4, 2, 3) + max(1, 5) + round(2.5) + abs(-1)')).toBe(11);
    expect(work('1 / 3')).toBe(0.3333);
  });
  it('take typed numbers and odd names', () => {
    expect(work('[goal-weight] - now', { 'goal-weight': ' 72,5 ', now: '70' })).toBe(2.5);
    expect(['12abc', '', '1e5', '1,000.5', '٣'].map(numberOf)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
  it('give nothing without an answer, or when it is no number', () => {
    expect(work('a + 1')).toBeUndefined();
    expect(work('max(a, 1)')).toBeUndefined();
    expect(work('1 / 0')).toBeUndefined();
    expect(work('(0 - 1) ^ 0.5')).toBeUndefined();
    expect(work('a', { a: 'many' })).toBeUndefined();
    expect(Object.is(work('0 * -1'), 0)).toBe(true);
  });
  it('say what is wrong', () => {
    expect(readFormula('1 +').problem).toMatch(/stops too early/);
    expect(readFormula('1 2').problem).toMatch(/left at the end/);
    expect(readFormula('(1').problem).toMatch(/needs a “\)”/);
    expect(readFormula('a ? b : c').problem).toMatch(/can't read/);
    expect(readFormula('sqrt(2)').problem).toMatch(/sqrt/);
    expect(readFormula('a * [b c]').names).toEqual(['a', 'b c']);
  });
});

describe('results', () => {
  it('count what pickers show, options with points and untouched switches', () => {
    const body = flow.screens[0]!;
    expect(withResults(flow, {}, body)).toEqual({ 'calc.bmi': 24.2, 'calc.bmi.label': 'Healthy' });
    const all = withResults(flow, { height: 170, weight: 90, mood: 'bad', habits: ['run', 'swim'] });
    expect(all).toMatchObject({ 'calc.bmi': 31.1, 'calc.bmi.label': 'Heavy', 'calc.score': 6, 'calc.both': 37.1 });
  });
  it('go away again when an answer does', () => {
    expect(withResults(flow, { 'calc.bmi': 20, 'calc.bmi.label': 'Old' })).toEqual({});
  });
  it('fill copy, choose the next screen and reach the app', () => {
    const answers = withResults(flow, { height: 180, weight: 60 });
    expect(interpolateCopy('{{calc.bmi | –}} {{calc.bmi.label}} {{calc.score | later}}', answers)).toBe('18.5 Healthy later');
    const go = (weight: number) => advanceSession(flow, { ...createFlowSession(flow), answers: { height: 180, weight } });
    expect([50, 60, 95].map((weight) => go(weight).currentScreenId)).toEqual(['light', 'fine', 'heavy']);
    expect(go(60).answers['calc.bmi']).toBe(18.5);
  });
});

describe('number ranges', () => {
  it('take the lower limit and leave out the upper one', () => {
    const is = (age: unknown, when: object) => evaluateCondition({ key: 'age', op: 'eq', ...when }, { age } as AnswerMap);
    expect([17, 18, 24.9, 25, '20', 'x', undefined].map((age) => is(age, { atLeast: 18, below: 25 }))).toEqual([false, true, true, false, true, false, false]);
    expect(is(99, { atLeast: 65 })).toBe(true);
    expect(is(-1, { below: 0 })).toBe(true);
  });
});

describe('a flow without calculations', () => {
  it('still parses, and its answers stay as they are', () => {
    const { calculations: _, ...old } = input;
    const parsed = FlowSchema.parse(old);
    expect(parsed.calculations).toBeUndefined();
    expect(withResults(parsed, { weight: '70' })).toEqual({ weight: '70' });
  });
});

describe('calculationProblems', () => {
  it('finds nothing in a good flow', () => {
    expect(calculationProblems(flow)).toEqual([]);
  });
  it('names each mistake', () => {
    const bad = FlowSchema.parse({
      ...input,
      calculations: [
        { key: 'a', formula: 'b + nobody + mood' }, { key: 'b', formula: '1 +' }, { key: 'b', formula: '1' }, { key: 'height', formula: '2' },
        { key: 'c', formula: 'mood', points: { mood: { great: 1 }, habits: { run: 1 } } }, { key: 'my-score', formula: '1' },
      ],
    });
    const text = validateFlowGraph(bad).filter((i) => i.code === 'calculation').map((i) => i.message).join('\n');
    for (const part of ['“b” before', '“nobody”, which no question', 'points for the options of “mood”', 'stops too early', 'is there twice', 'same name as an answer', '“great”', "“habits”, which its formula doesn't use", 'only letters', 'calculation “bmi”, which']) expect(text).toContain(part);
  });
});
