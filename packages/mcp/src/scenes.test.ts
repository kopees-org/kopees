import {
  advanceSession,
  createFlowSession,
  followsTilt,
  interactionEnd,
  interactionForAnswer,
  interactionForCta,
  interactionForHold,
  interactionForShake,
  interactionForSwipe,
  interactionForTap,
  interactionOnOpen,
  interactionTimeline,
  openScreenSession,
  poseAt,
  validateFlowGraph,
  type AnswerMap,
  type Flow,
  type Interaction,
  type Pose,
} from '@kopees/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryWorkspaceAdapter, executeMcpTool } from './index.js';
import { artUrl } from './templateKit.js';

/**
 * Unusual things people ask the Studio agent for, built with nothing but its tools. No single tool
 * or setting covers one of them. They show that the parts are enough, not that a model picks them.
 */
describe('unusual requests, built from parts', () => {
  let adapter: InMemoryWorkspaceAdapter;
  beforeEach(() => {
    adapter = new InMemoryWorkspaceAdapter();
  });

  async function use(tool: string, args: Record<string, unknown>): Promise<Record<string, any>> {
    const result = await executeMcpTool(tool, args, adapter);
    expect(result.error, `${tool} ${JSON.stringify(args).slice(0, 200)}`).toBeUndefined();
    return result.data as Record<string, any>;
  }
  const flowNow = async (): Promise<Flow> => {
    const { flow } = await adapter.getSnapshot();
    expect(validateFlowGraph(flow)).toEqual([]);
    return flow;
  };
  const screenNow = async (id: string) => (await flowNow()).screens.find((s) => s.id === id)!;
  const add = async (screenId: string, kind: string, updates: Record<string, unknown>, layout: Record<string, unknown> = {}): Promise<string> => {
    const { block } = await use('add_element', { screenId, kind });
    await use('update_element', { screenId, blockId: block.id, updates });
    if (Object.keys(layout).length > 0) await use('update_element_layout', { screenId, blockId: block.id, layout });
    return block.id as string;
  };
  const at = (interaction: Interaction | undefined, target: string, ms: number): Pose => poseAt(interactionTimeline(interaction!).steps, target, ms);
  const length = (interaction: Interaction | undefined) => interactionTimeline(interaction!).totalMs;
  const path = (flow: Flow, answers: AnswerMap = {}) => {
    let state = { ...createFlowSession(flow), answers };
    while (!state.completed) state = advanceSession(flow, state);
    return state.history;
  };
  const cover = (color: string, width = 440) => ({ shape: { kind: 'rectangle', width, height: 900, color } });

  it('"rain on a calm screen, and a chime when they pick an answer"', async () => {
    await use('set_screen_interactions', {
      screenId: 'goal_quiz',
      interactions: [
        { on: 'open', sound: { source: 'rain', volume: 30, loop: true } },
        { on: 'answer', tapId: 'quiz_goal', value: 'calm', sound: { source: 'chime' } },
      ],
    });
    const screen = await screenNow('goal_quiz');
    expect(interactionOnOpen(screen)?.sound).toEqual({ source: 'rain', volume: 30, loop: true, delayMs: 0 });
    expect(interactionForAnswer(screen, {}, { goal: 'calm' })?.sound?.source).toBe('chime');
    const wrong = await executeMcpTool('set_screen_interactions', { screenId: 'goal_quiz', interactions: [{ on: 'open', sound: { source: 'dubstep' } }] }, adapter);
    expect(wrong.error).toContain('dubstep');
  });

  it('"shake the phone to break the egg, and let the sky move when they tilt it"', async () => {
    await use('update_screen', { screenId: 'welcome', decor: { items: [{ id: 'egg', sticker: '🥚', x: 50, y: 40, tilt: 6 }] } });
    await use('set_screen_interactions', {
      screenId: 'welcome',
      interactions: [{ on: 'shake', sound: { source: 'pop' }, steps: [{ kind: 'sticker', id: 'egg', scale: 0, durationMs: 300 }], then: 'next' }],
    });
    const screen = await screenNow('welcome');
    expect(followsTilt(screen)).toBe(true);
    expect(at(interactionForShake(screen), 'sticker:egg', 300).scale).toBe(0);
  });

  it('"give the mountains depth when I tilt the phone"', async () => {
    await use('update_screen', { screenId: 'welcome', backgroundMedia: { media: { kind: 'image_url', url: artUrl('valley.jpg'), alt: '' } } });
    const { backgroundParts } = await use('get_screen_details', { screenId: 'welcome' });
    const [far, near] = [backgroundParts[0].id, backgroundParts.at(-1).id];
    await use('update_screen', { screenId: 'welcome', tilts: [{ kind: 'layer', id: far, tilt: 1 }, { kind: 'layer', id: near, tilt: 6 }] });
    const { layers } = (await screenNow('welcome')).backgroundMedia!;
    expect(layers!.map((l) => l.tilt).filter(Boolean)).toEqual([1, 6]);
    const wrong = await executeMcpTool('update_screen', { screenId: 'welcome', tilts: [{ kind: 'sticker', id: 'nope', tilt: 3 }] }, adapter);
    expect(wrong.error).toContain('no sticker "nope"');
  });

  it('"tap the moon and day turns into night"', async () => {
    await use('update_screen', { screenId: 'welcome', decor: { items: [{ id: 'moon', sticker: '🌙', x: 80, y: 12 }, { id: 'sun', sticker: '☀️', x: 20, y: 12 }] } });
    const night = await add('welcome', 'shape', cover('#0B1030'), { layer: -10, verticalAlign: 'top' });
    await use('set_screen_interactions', {
      screenId: 'welcome',
      interactions: [
        { on: 'open', steps: [{ kind: 'block', id: night, opacity: 0, durationMs: 0 }] },
        { on: 'tap', tapId: 'moon', label: 'Make it night', steps: [{ kind: 'block', id: night, opacity: 100, durationMs: 1500 }, { kind: 'sticker', id: 'sun', y: 60, opacity: 0, durationMs: 1500, withPrevious: true }] },
      ],
    });
    const screen = await screenNow('welcome');
    expect(at(interactionOnOpen(screen), `block:${night}`, 0).opacity).toBe(0);
    const tap = interactionForTap(screen, 'moon');
    expect(at(tap, `block:${night}`, 1500).opacity).toBe(100);
    expect(at(tap, 'sticker:sun', 1500).opacity).toBe(0);
  });

  it('"count down 3, 2, 1 and start by itself"', async () => {
    const numbers = await Promise.resolve(['3', '2', '1']).then(async (all) => {
      const ids: string[] = [];
      for (const text of all) ids.push(await add('welcome', 'heading', { text, displaySize: 96 }));
      return ids;
    });
    await use('set_screen_interactions', {
      screenId: 'welcome',
      interactions: [{
        on: 'open',
        steps: [
          ...numbers.map((id, i) => ({ kind: 'block', id, opacity: 0, durationMs: 0, withPrevious: i > 0 })),
          ...numbers.flatMap((id) => [{ kind: 'block', id, opacity: 100, scale: 1.4, durationMs: 200, easing: 'spring' }, { kind: 'block', id, opacity: 0, delayMs: 600, durationMs: 200 }]),
        ],
        then: 'next',
      }],
    });
    const open = interactionOnOpen(await screenNow('welcome'));
    expect(length(open)).toBe(3000);
    expect(numbers.map((id) => at(open, `block:${id}`, 1500).opacity)).toEqual([0, 100, 0]);
    expect(interactionEnd(open!)).toBe('next');
  });

  it('"open the screen like theater curtains"', async () => {
    const left = await add('welcome', 'shape', cover('#7A1022', 220), { layer: 50, verticalAlign: 'top', offsetX: -110 });
    const right = await add('welcome', 'shape', cover('#7A1022', 220), { layer: 50, verticalAlign: 'top', offsetX: 110 });
    await use('set_screen_interactions', {
      screenId: 'welcome',
      interactions: [{ on: 'open', steps: [{ kind: 'block', id: left, x: -60, durationMs: 1800, delayMs: 300 }, { kind: 'block', id: right, x: 60, durationMs: 1800, delayMs: 300, withPrevious: true }] }],
    });
    const open = interactionOnOpen(await screenNow('welcome'));
    expect([at(open, `block:${left}`, 200).x, at(open, `block:${left}`, 2100).x, at(open, `block:${right}`, 2100).x]).toEqual([0, -60, 60]);
  });

  it('"tap the egg three times to hatch it"', async () => {
    const egg = async (screenId: string, sticker: string, target: string) => {
      await use('update_screen', { screenId, decor: { items: [{ id: 'egg', sticker, x: 50, y: 35, size: 160 }] } });
      const wobble = [-12, 12, -8, 0].map((rotate) => ({ kind: 'sticker', id: 'egg', rotate, durationMs: 90 }));
      await use('set_screen_interactions', { screenId, interactions: [{ on: 'tap', tapId: 'egg', label: 'Tap the egg', steps: wobble, then: 'screen', screenId: target }] });
    };
    const { screen: second } = await use('duplicate_screen', { screenId: 'welcome' });
    const { screen: third } = await use('duplicate_screen', { screenId: second.id });
    for (const { id } of [second, third]) await use('set_screen_animation', { screenId: id, animation: { transition: 'none' } });
    await egg('welcome', '🥚', second.id);
    await egg(second.id, '🥚', third.id);
    await egg(third.id, '🐣', 'goal_quiz');
    const flow = await flowNow();
    let state = createFlowSession(flow);
    for (let i = 0; i < 3; i++) {
      const tapped = interactionForTap(flow.screens.find((s) => s.id === state.currentScreenId)!, 'egg')!;
      state = openScreenSession(flow, state, tapped.screenId!);
    }
    expect(state.history).toEqual(['welcome', second.id, third.id, 'goal_quiz']);
  });

  it('"tap the gift and confetti bursts out of it"', async () => {
    const pieces = Array.from({ length: 10 }, (_, i) => ({ id: `piece_${i}`, sticker: ['🎉', '⭐', '💛'][i % 3], x: 50, y: 40, size: 28 }));
    await use('update_screen', { screenId: 'plan_ready', decor: { items: [...pieces, { id: 'gift', sticker: '🎁', x: 50, y: 40, size: 120 }] } });
    await use('set_screen_interactions', {
      screenId: 'plan_ready',
      interactions: [{
        on: 'tap', tapId: 'gift', label: 'Open your gift',
        steps: [
          { kind: 'sticker', id: 'gift', scale: 1.3, durationMs: 180, easing: 'spring' },
          ...pieces.map(({ id }, i) => ({ kind: 'sticker', id, x: Math.round(Math.cos(i * 0.628) * 60), y: Math.round(Math.sin(i * 0.628) * 40), rotate: 360, opacity: 0, durationMs: 1400, easing: 'ease_out', withPrevious: i > 0 })),
        ],
      }],
    });
    const tap = interactionForTap(await screenNow('plan_ready'), 'gift');
    const ends = pieces.map(({ id }) => at(tap, `sticker:${id}`, length(tap)));
    expect(new Set(ends.map((p) => `${p.x},${p.y}`)).size).toBe(10);
    expect(ends.every((p) => p.opacity === 0)).toBe(true);
  });

  it('"a paper plane flies a curve across the screen and carries the title away"', async () => {
    await use('update_screen', { screenId: 'welcome', decor: { items: [{ id: 'plane', sticker: '✈️', x: 0, y: 60 }] } });
    await use('set_screen_interactions', {
      screenId: 'welcome',
      interactions: [{
        on: 'cta',
        steps: [
          { kind: 'sticker', id: 'plane', x: 50, y: -20, rotate: -20, durationMs: 700, easing: 'linear' },
          { kind: 'sticker', id: 'plane', x: 120, y: -60, rotate: -35, durationMs: 700, easing: 'linear' },
          { kind: 'block', id: 'welcome_title', x: 90, y: -40, durationMs: 700, easing: 'linear', withPrevious: true },
        ],
      }],
    });
    const cta = interactionForCta(await screenNow('welcome'));
    expect(at(cta, 'sticker:plane', 700)).toMatchObject({ x: 50, y: -20 });
    expect(at(cta, 'block:welcome_title', 700).x).toBe(0);
    expect(at(cta, 'block:welcome_title', 1400).x).toBe(90);
    expect(interactionEnd(cta!)).toBe('next');
  });

  it('"type the welcome text word by word"', async () => {
    const words: string[] = [];
    for (const text of ['Breathe.', 'Focus.', 'Begin.']) words.push(await add('welcome', 'heading', { text }));
    await use('set_screen_interactions', {
      screenId: 'welcome',
      interactions: [{ on: 'open', steps: [...words.map((id, i) => ({ kind: 'block', id, opacity: 0, durationMs: 0, withPrevious: i > 0 })), ...words.map((id) => ({ kind: 'block', id, opacity: 100, delayMs: 300, durationMs: 200 }))] }],
    });
    const open = interactionOnOpen(await screenNow('welcome'));
    expect([400, 900, 1400, 1500].map((ms) => words.filter((id) => at(open, `block:${id}`, ms).opacity > 0).length)).toEqual([1, 2, 3, 3]);
  });

  it('"a hidden key takes people to a secret screen nobody sees otherwise"', async () => {
    const { screen: secret } = await use('add_screen', { template: 'hero', name: 'Secret' });
    await use('set_screen_transitions', { screenId: secret.id, transitions: [{ target: 'goal_quiz' }] });
    await use('update_screen', { screenId: 'welcome', decor: { items: [{ id: 'key', sticker: '🗝️', x: 92, y: 90, size: 28 }] } });
    await use('set_screen_interactions', { screenId: 'welcome', interactions: [{ on: 'tap', tapId: 'key', label: 'A key', steps: [{ kind: 'sticker', id: 'key', rotate: 360, durationMs: 600 }], then: 'screen', screenId: secret.id }] });
    const flow = await flowNow();
    expect(path(flow, { goal: 'study' })).not.toContain(secret.id);
    const found = openScreenSession(flow, createFlowSession(flow), secret.id);
    expect(advanceSession(flow, found).currentScreenId).toBe('goal_quiz');
  });

  it('"the picture reacts to what they picked"', async () => {
    // One screen for each answer, with its own scene that plays by itself.
    const { screen: calm } = await use('add_screen', { template: 'hero', name: 'Calm sea' });
    await use('update_screen', { screenId: calm.id, decor: { items: [{ id: 'boat', sticker: '⛵', x: 10, y: 70 }] } });
    await use('set_screen_interactions', { screenId: calm.id, interactions: [{ on: 'open', steps: [{ kind: 'sticker', id: 'boat', x: 80, durationMs: 4000 }], then: 'next' }] });
    await use('set_screen_transitions', { screenId: 'goal_quiz', transitions: [{ when: { key: 'goal', op: 'eq', value: 'calm' }, target: calm.id }, { target: 'distractions_quiz' }] });
    await use('set_screen_transitions', { screenId: calm.id, transitions: [{ target: 'calm_proof' }] });
    const flow = await flowNow();
    expect(path(flow, { goal: 'calm' })).toContain(calm.id);
    expect(path(flow, { goal: 'study' })).not.toContain(calm.id);
  });

  it('"swipe up to lift the curtain"', async () => {
    const curtain = await add('welcome', 'shape', cover('#7A1020'), { layer: 20, verticalAlign: 'top' });
    await use('set_screen_interactions', { screenId: 'welcome', interactions: [{ on: 'swipe', direction: 'up', steps: [{ kind: 'block', id: curtain, y: -110, durationMs: 900 }] }] });
    const screen = await screenNow('welcome');
    expect(interactionForSwipe(screen, 'down')).toBeUndefined();
    expect(at(interactionForSwipe(screen, 'up'), `block:${curtain}`, 900).y).toBe(-110);
  });

  it('"hold the button to charge the rocket, then it launches"', async () => {
    const steps = [{ kind: 'block', id: 'welcome_media', scale: 0.8, durationMs: 700 }, { kind: 'block', id: 'welcome_media', y: -100, scale: 1.2, durationMs: 600 }];
    await use('set_screen_interactions', { screenId: 'welcome', interactions: [{ on: 'hold', tapId: 'welcome_media', steps, then: 'next' }] });
    const hold = interactionForHold(await screenNow('welcome'), 'welcome_media');
    expect([at(hold, 'block:welcome_media', 700).scale, at(hold, 'block:welcome_media', 1300).y]).toEqual([0.8, -100]);
  });

  it('"the moment they pick Calm, a boat sails by on the same screen"', async () => {
    await use('update_screen', { screenId: 'goal_quiz', decor: { items: [{ id: 'boat', sticker: '⛵', x: -10, y: 85 }] } });
    const sail = { on: 'answer', tapId: 'quiz_goal', value: 'calm', steps: [{ kind: 'sticker', id: 'boat', x: 120, durationMs: 3000 }] };
    await use('set_screen_interactions', { screenId: 'goal_quiz', interactions: [sail] });
    const quiz = await screenNow('goal_quiz');
    expect(interactionForAnswer(quiz, {}, { goal: 'study' })).toBeUndefined();
    expect(at(interactionForAnswer(quiz, {}, { goal: 'calm' }), 'sticker:boat', 3000).x).toBe(120);
    const wrong = await executeMcpTool('set_screen_interactions', { screenId: 'goal_quiz', interactions: [{ ...sail, value: 'sleep' }] }, adapter);
    expect(wrong.error).toMatch(/sleep/);
  });
});
