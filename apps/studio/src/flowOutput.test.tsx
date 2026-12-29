import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, FlowSchema, type Flow } from '@kopees/core';
import { FLOW_TEMPLATES } from '@kopees/mcp/templates';
import { FlowOutputPanel } from './FlowOutputPanel';
import { agentBrief, answersCode, flowOutput, resultJson } from './flowOutput';
import { createPreviewRunStore } from './previewRun';
import { SDKS } from './sdkSetup';

const goal = {
  id: 'q', type: 'quiz_single', answerKey: 'goal', question: 'Your goal?',
  options: [{ id: 'sleep', label: 'Sleep better' }, { id: 'focus', label: 'Focus' }],
};
const topics = { ...goal, id: 'm', type: 'quiz_multi', answerKey: 'topics', minSelect: 1 };
const name = { id: 'n', type: 'text_input', answerKey: 'first-name', label: 'Your name' };
const height = { id: 'h', type: 'text_input', answerKey: 'height', picker: { min: 120, max: 220, initial: 172, unit: 'cm' } };
const news = { id: 'news_switch', type: 'switch', label: 'News', action: 'set_answer', defaultChecked: true };

const flowOf = (...screens: Array<{ id: string; blocks?: unknown[] } & Record<string, unknown>>): Flow =>
  FlowSchema.parse({
    ...DEMO_FLOW, id: 'flow_1', variantId: 'control', entryScreenId: screens[0]!.id,
    screens: screens.map((s) => ({ name: s.id, blocks: [{ id: 'gap', type: 'spacer' }], next: [], ...s })),
  });
const always = (flow: Flow) => Object.fromEntries(flowOutput(flow).fields.map((f) => [f.key, f.always]));

describe('what an app gets from a flow', () => {
  it('has every answer, with its kind and an example', () => {
    const output = flowOutput(flowOf({ id: 'a', blocks: [goal, topics] }, { id: 'b', blocks: [name, height, news] }));
    expect(output.example).toEqual({
      answers: { goal: 'sleep', topics: ['sleep', 'focus'], 'first-name': 'Alex', height: 172, news_switch: true },
      flowId: 'flow_1',
      variantId: 'control',
    });
    expect(output.fields.map((f) => f.kinds)).toEqual([['choice'], ['choices'], ['text'], ['number'], ['boolean']]);
  });

  it('leaves out light and dark switches, and screens nobody reaches', () => {
    const theme = { id: 't', type: 'switch', label: 'Dark', action: 'toggle_theme' };
    const flow = flowOf({ id: 'a', blocks: [theme], next: [{ target: 'c' }] }, { id: 'lost', blocks: [goal] }, { id: 'c' });
    expect(flowOutput(flow).fields).toEqual([]);
  });

  it('knows which answers can be missing', () => {
    expect(always(flowOf({ id: 'a', blocks: [goal, name, height, news] }))).toEqual({ goal: true, 'first-name': false, height: true, news_switch: false });
    expect(always(flowOf({ id: 'a', blocks: [goal], skipAllowed: true }))).toEqual({ goal: false });
    // A picker still answers when its screen is skipped, but not when a button ends the flow.
    expect(always(flowOf({ id: 'a', blocks: [height], skipAllowed: true }))).toEqual({ height: true });
    const finish = { id: 'f', type: 'button', label: 'Done', action: 'complete' };
    expect(always(flowOf({ id: 'a', blocks: [height, finish] }))).toEqual({ height: false });
    // Only some people get to the second question.
    const branch = flowOf({ id: 'a', blocks: [goal], next: [{ when: { key: 'goal', op: 'eq', value: 'focus' }, target: 'c' }] }, { id: 'b', blocks: [topics] }, { id: 'c' });
    expect(always(branch)).toEqual({ goal: true, topics: false });
  });

  it('joins questions that share a key', () => {
    const [field] = flowOutput(flowOf({ id: 'a', blocks: [goal] }, { id: 'b', blocks: [{ ...name, answerKey: 'goal' }] })).fields;
    expect(field).toMatchObject({ kinds: ['choice', 'text'], askedOn: [{ screenId: 'a' }, { screenId: 'b' }] });
  });

  it('works for every template', () => {
    for (const { flow } of FLOW_TEMPLATES) expect(flowOutput(flow).fields.length).toBeGreaterThan(0);
  });
});

describe('code and text to copy', () => {
  it('writes the same data as plain JSON, also with brackets and quotes in the text', () => {
    const result = { answers: { a: ['x', 'y'], b: 'one [two]\n"three"', c: [], d: ['[', ']'], e: 3 }, flowId: 'f', variantId: 'v' };
    expect(JSON.parse(resultJson(result))).toEqual(result);
    expect(resultJson(result)).toContain('"a": ["x", "y"]');
  });

  const output = flowOutput(flowOf({ id: 'a', blocks: [goal, topics, name, height, news, { ...name, id: 'c', answerKey: 'class' }, { ...name, id: 'd', answerKey: 'us$' }] }));

  it('reads every answer in each SDK', () => {
    const ts = answersCode('react-native', output);
    expect(ts).toContain('goal: "sleep" | "focus";');
    expect(ts).toContain('topics: Array<"sleep" | "focus">;');
    expect(ts).toContain('"first-name"?: string;');
    expect(answersCode('ios', output)).toContain('let topics = result.answers["topics"]?.strings');
    expect(answersCode('android', output)).toContain('val newsSwitch = result.answers["news_switch"]?.boolean');
    expect(answersCode('android', output)).toContain('val us = result.answers["us\\$"]?.string');
    expect(answersCode('flutter', output)).toContain('final answerClass = switch (result.answers["class"]) { final String value => value, _ => null };');
  });

  it('keeps backslashes, quotes and pipes in keys and questions intact', () => {
    const odd = flowOutput(flowOf({ id: 'a', blocks: [{ ...name, answerKey: 'a\\$"\n', label: 'This \\| that' }] }));
    for (const sdk of ['android', 'flutter'] as const) expect(answersCode(sdk, odd)).toContain('["a\\\\\\$\\"\\u000a"]');
    expect(agentBrief(DEMO_FLOW, odd, { sdk: 'ios', apiUrl: 'https://a.example', placement: 'p', key: null })).toContain('This \\\\\\| that');
  });

  it('gives an agent the result, the answers and the setup', () => {
    for (const sdk of SDKS) {
      const brief = agentBrief(DEMO_FLOW, output, { sdk, apiUrl: 'https://api.example.com', placement: 'welcome', key: null });
      for (const part of ['"first-name": "Alex"', '`sleep` (Sleep better)', 'welcome', 'https://api.example.com', answersCode(sdk, output)]) expect(brief).toContain(part);
      expect(brief).not.toMatch(/undefined|null,|kp_pub/);
    }
  });
});

describe('Output panel', () => {
  const store = createPreviewRunStore();
  const html = (flow: Flow) =>
    renderToStaticMarkup(<FlowOutputPanel flow={flow} placement="welcome" previewRun={store} onPreview={() => {}} onSelectBlock={() => {}} onClose={() => {}} />);

  it('shows an example, then what the preview really gave', () => {
    const flow = flowOf({ id: 'a', blocks: [goal] });
    expect(html(flow)).toContain('Example result');
    store.set({ answers: { goal: 'focus' }, completed: true });
    expect(html(flow)).toContain('&quot;goal&quot;: &quot;focus&quot;');
    expect(html(flow)).toContain('Finished');
    store.set(null);
    expect(html(flow)).toContain('Example result');
  });

  it('says so when a flow asks nothing', () => {
    expect(html(flowOf({ id: 'a' }))).toContain('ask anything yet');
  });
});
