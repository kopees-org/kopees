import { describe, expect, it } from 'vitest';
import { DEMO_FLOW } from './demoFlow.js';
import { createFlowSession, validateFlowGraph } from './engine.js';
import { MAX_INTERACTION_MS, REST_POSE, interactionEnd, interactionForAnswer, interactionForSwipe, interactionForTap, interactionProblems, interactionTimeline, letsTapsThrough, openScreenSession, poseAt, swipeDirection } from './interactions.js';
import { FlowSchema, InteractionSchema, type Flow, type InteractionInput } from './schema.js';

const first = DEMO_FLOW.screens[0]!;
const title = first.blocks.find((b) => b.type === 'heading')!.id;
const withInteraction = (interaction: InteractionInput, screen: Record<string, unknown> = {}): Flow =>
  FlowSchema.parse({ ...DEMO_FLOW, screens: DEMO_FLOW.screens.map((s) => (s.id === first.id ? { ...s, ...screen, interactions: [interaction] } : s)) });
const problems = (flow: Flow) => validateFlowGraph(flow).filter((i) => i.code === 'interaction');

describe('interactions', () => {
  it('are optional, so flows from before them stay as they were', () => {
    expect(FlowSchema.parse(DEMO_FLOW).screens.every((s) => s.interactions === undefined)).toBe(true);
  });

  it('keep a flow valid when a newer kind is in it', () => {
    const flow = withInteraction({ id: 'i', on: 'shake_phone', then: 'confetti', steps: [{ kind: 'camera', x: 5 }] });
    expect(flow.screens[0]!.interactions![0]!.on).toBe('shake_phone');
    expect(problems(flow)).toEqual([]);
  });

  it('run steps one after another, or together', () => {
    const { steps, totalMs } = interactionTimeline(
      InteractionSchema.parse({
        id: 'i',
        steps: [
          { kind: 'layer', id: 'sun', y: 40, durationMs: 3000 },
          { kind: 'cta', opacity: 0, durationMs: 500, delayMs: 200, withPrevious: true },
          { kind: 'block', id: 'title', opacity: 0, durationMs: 400, delayMs: 100 },
        ],
      }),
    );
    expect(steps.map((s) => [s.target, s.startMs, s.endMs])).toEqual([['layer:sun', 0, 3000], ['cta', 200, 700], ['block:title', 3100, 3500]]);
    expect(totalMs).toBe(3500);
  });

  it('move things from where they are', () => {
    const { steps } = interactionTimeline(
      InteractionSchema.parse({
        id: 'i',
        steps: [
          { kind: 'layer', id: 'sun', y: 40, durationMs: 1000, easing: 'linear' },
          { kind: 'layer', id: 'sun', y: 0, opacity: 0, durationMs: 1000, easing: 'linear' },
        ],
      }),
    );
    expect(poseAt(steps, 'layer:sun', 0)).toEqual(REST_POSE);
    expect(poseAt(steps, 'layer:sun', 500).y).toBeCloseTo(20, 3);
    expect(poseAt(steps, 'layer:sun', 1500)).toMatchObject({ y: expect.closeTo(20, 3), opacity: expect.closeTo(50, 3) });
    expect(poseAt(steps, 'layer:sun', 9000)).toEqual({ ...REST_POSE, opacity: 0 });
    expect(poseAt(steps, 'cta', 500)).toEqual(REST_POSE);
  });

  it('let a later step take over from one that still runs', () => {
    const { steps } = interactionTimeline(
      InteractionSchema.parse({
        id: 'i',
        steps: [
          { kind: 'cta', x: 100, durationMs: 1000, easing: 'linear' },
          { kind: 'cta', x: 0, durationMs: 1000, delayMs: 500, easing: 'linear', withPrevious: true },
        ],
      }),
    );
    expect(poseAt(steps, 'cta', 500).x).toBeCloseTo(50, 3);
    expect(poseAt(steps, 'cta', 1000).x).toBeCloseTo(25, 3);
  });

  it('go on after the main button, whatever they say', () => {
    expect(interactionEnd(InteractionSchema.parse({ id: 'i', on: 'cta' }))).toBe('next');
    expect(interactionEnd(InteractionSchema.parse({ id: 'i', on: 'tap' }))).toBe('none');
  });

  it('never keep people waiting for long', () => {
    const steps = Array.from({ length: 5 }, () => ({ kind: 'cta', durationMs: 10_000 }));
    expect(interactionTimeline(InteractionSchema.parse({ id: 'i', steps })).totalMs).toBe(MAX_INTERACTION_MS);
  });

  it('are found by what is tapped', () => {
    const flow = withInteraction({ id: 'i', tapId: title, then: 'next' });
    expect(interactionForTap(flow.screens[0]!, title)?.id).toBe('i');
    expect(interactionForTap(flow.screens[0]!, 'other')).toBeUndefined();
    expect(problems(flow)).toEqual([]);
  });

  it('are checked before publishing', () => {
    expect(problems(withInteraction({ id: 'i', tapId: 'gone' }))).toHaveLength(1);
    expect(problems(withInteraction({ id: 'i', tapId: title, steps: [{ kind: 'layer', id: 'sun' }] }))).toHaveLength(1);
    expect(problems(withInteraction({ id: 'i', tapId: title, then: 'screen', screenId: 'gone' }))).toHaveLength(1);
    expect(problems(withInteraction({ id: 'i', tapId: title, then: 'next' }, { hideCta: true }))[0]!.message).toMatch(/older SDK/);
  });

  it('can open any screen, and never a missing one', () => {
    const start = createFlowSession(DEMO_FLOW);
    const last = DEMO_FLOW.screens.at(-1)!.id;
    expect(openScreenSession(DEMO_FLOW, start, last)).toMatchObject({ currentScreenId: last, history: [first.id, last] });
    expect(openScreenSession(DEMO_FLOW, start, 'gone')).toBe(start);
    expect(openScreenSession(DEMO_FLOW, start, '__complete__').completed).toBe(true);
  });

  it('lets a tap through what only shows something, when the screen has something to tap', () => {
    const screen = structuredClone(DEMO_FLOW.screens[0]!);
    const [badge, media] = screen.blocks;
    expect(letsTapsThrough(screen, media!)).toBe(false);
    screen.interactions = [InteractionSchema.parse({ id: 'i', tapId: badge!.id })];
    expect([letsTapsThrough(screen, badge!), letsTapsThrough(screen, media!), letsTapsThrough(screen, { id: 'q', type: 'quiz_single' })]).toEqual([false, true, false]);
  });

  it('tells a swipe from a tap and a slanted scroll', () => {
    expect([swipeDirection(80, 10), swipeDirection(-80, 10), swipeDirection(5, -60), swipeDirection(5, 60)]).toEqual(['right', 'left', 'up', 'down']);
    expect([swipeDirection(20, 0), swipeDirection(60, 55)]).toEqual([undefined, undefined]);
    const screen = { ...DEMO_FLOW.screens[0]!, interactions: [InteractionSchema.parse({ id: 'i', on: 'swipe', direction: 'up' })] };
    expect([interactionForSwipe(screen, 'up')?.id, interactionForSwipe(screen, 'down'), interactionForSwipe(screen, undefined)]).toEqual(['i', undefined, undefined]);
  });

  it('starts when an option is picked, once, also among several', () => {
    const quiz = DEMO_FLOW.screens.find((s) => s.id === 'goal_quiz')!;
    const calm = { ...quiz, interactions: [InteractionSchema.parse({ id: 'i', on: 'answer', tapId: 'quiz_goal', value: 'calm' })] };
    const key = (quiz.blocks.find((b) => b.id === 'quiz_goal') as { answerKey: string }).answerKey;
    expect(interactionForAnswer(calm, {}, { [key]: 'calm' })?.id).toBe('i');
    expect(interactionForAnswer(calm, {}, { [key]: 'study' })).toBeUndefined();
    expect(interactionForAnswer(calm, { [key]: 'calm' }, { [key]: 'calm', other: 1 })).toBeUndefined();
    expect(interactionForAnswer(calm, { [key]: ['study'] }, { [key]: ['study', 'calm'] })?.id).toBe('i');
    const any = { ...quiz, interactions: [InteractionSchema.parse({ id: 'i', on: 'answer', tapId: 'quiz_goal' })] };
    expect([interactionForAnswer(any, {}, { [key]: 'study' })?.id, interactionForAnswer(any, { [key]: 'study' }, {})]).toEqual(['i', undefined]);

    const wrong = (input: Partial<InteractionInput>) => interactionProblems(DEMO_FLOW, { ...quiz, interactions: [InteractionSchema.parse({ id: 'i', ...input })] }).length;
    expect([wrong({ on: 'answer', tapId: 'quiz_goal', value: 'calm' }), wrong({ on: 'answer', tapId: 'quiz_goal', value: 'nope' }), wrong({ on: 'answer', tapId: 'nope' }), wrong({ on: 'swipe' })]).toEqual([0, 1, 1, 1]);
  });
});
