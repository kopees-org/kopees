import { COMPLETE_TARGET, getScreenById, type AnswerMap, type FlowSessionState } from './engine.js';
import { SOUNDS } from './sounds.js';
import { SWIPE_DIRECTIONS, type Block, type Flow, type Interaction, type InteractionStep, type Screen, type SwipeDirection } from './schema.js';

/** An interaction is cut off here, so nobody waits longer for the next screen. */
export const MAX_INTERACTION_MS = 20_000;

/** The bezier curve of each easing. `spring` goes a little past its end and comes back. */
export const STEP_CURVES: Record<InteractionStep['easing'], readonly [number, number, number, number]> = {
  ease_out: [0.16, 1, 0.3, 1],
  ease_in_out: [0.45, 0, 0.55, 1],
  spring: [0.34, 1.56, 0.64, 1],
  linear: [0, 0, 1, 1],
};

export interface TimedStep {
  step: InteractionStep;
  /** `block:title`, `sticker:sun`, `layer:sun` or `cta`. */
  target: string;
  startMs: number;
  endMs: number;
}

export const stepTarget = (step: Pick<InteractionStep, 'kind' | 'id'>): string => (step.kind === 'cta' ? 'cta' : `${step.kind}:${step.id ?? ''}`);

/** When every step starts and ends. All SDKs and Studio use the same times. */
export function interactionTimeline(interaction: Interaction): { steps: TimedStep[]; totalMs: number } {
  const steps: TimedStep[] = [];
  let groupStart = 0;
  let groupEnd = 0;
  for (const step of interaction.steps) {
    if (!step.withPrevious) groupStart = groupEnd;
    const startMs = Math.min(MAX_INTERACTION_MS, groupStart + step.delayMs);
    const endMs = Math.min(MAX_INTERACTION_MS, startMs + step.durationMs);
    groupEnd = Math.max(groupEnd, endMs);
    steps.push({ step, target: stepTarget(step), startMs, endMs });
  }
  return { steps, totalMs: groupEnd };
}

/** How far something is from its own place, size, angle and opacity. */
export interface Pose {
  /** Percent of the screen's width and height. */
  x: number;
  y: number;
  scale: number;
  rotate: number;
  /** Percent. */
  opacity: number;
}
export const REST_POSE: Pose = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 100 };
const POSE_KEYS = ['x', 'y', 'scale', 'rotate', 'opacity'] as const;

/** How far a step has moved (0 to 1, a spring a little more) when this part of its time is over. */
export function stepProgress(easing: InteractionStep['easing'], part: number): number {
  if (part <= 0) return 0;
  if (part >= 1) return 1;
  const [x1, y1, x2, y2] = STEP_CURVES[easing];
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2;
    if (at(x1, x2, middle) < part) low = middle;
    else high = middle;
  }
  return at(y1, y2, (low + high) / 2);
}

/** Where a target is at a moment of the timeline. `from` is where it was when the interaction started. */
export function poseAt(steps: readonly TimedStep[], target: string, atMs: number, from: Pose = REST_POSE): Pose {
  const pose = { ...from };
  for (const key of POSE_KEYS) {
    const moves = steps.filter((s) => s.target === target && s.step[key] !== undefined && s.startMs <= atMs).sort((a, b) => a.startMs - b.startMs);
    moves.forEach(({ step, startMs, endMs }, i) => {
      // A later step takes over from wherever this one got to.
      const until = Math.min(atMs, moves[i + 1]?.startMs ?? atMs);
      const part = endMs > startMs ? (until - startMs) / (endMs - startMs) : 1;
      pose[key] += (step[key]! - pose[key]) * stepProgress(step.easing, part);
    });
  }
  // A spring may go past its end, but nothing is less than invisible.
  return { ...pose, scale: Math.max(0, pose.scale), opacity: Math.min(100, Math.max(0, pose.opacity)) };
}

/** What happens when the last step ends. The main button always goes on, so nobody gets stuck. */
export const interactionEnd = (interaction: Interaction): string => (interaction.on === 'cta' && interaction.then === 'none' ? 'next' : interaction.then);

/** The interaction a tap on an element or a sticker starts. */
export const interactionForTap = (screen: Screen, id: string): Interaction | undefined =>
  screen.interactions?.find((i) => i.on === 'tap' && i.tapId === id);

/** How long a finger stays down before it counts as a long press. */
export const HOLD_MS = 500;

/** The interaction a long press on an element or a sticker starts. */
export const interactionForHold = (screen: Screen, id: string): Interaction | undefined =>
  screen.interactions?.find((i) => i.on === 'hold' && i.tapId === id);

/** Which way a finger went, or undefined when it was too short or too slanted to be a swipe. In points. */
export function swipeDirection(dx: number, dy: number): SwipeDirection | undefined {
  const [far, near] = [Math.max(Math.abs(dx), Math.abs(dy)), Math.min(Math.abs(dx), Math.abs(dy))];
  if (far < 48 || far < near * 1.5) return undefined;
  if (far === Math.abs(dx)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}

export const interactionForSwipe = (screen: Screen, direction: SwipeDirection | undefined): Interaction | undefined =>
  screen.interactions?.find((i) => i.on === 'swipe' && i.direction === direction && !!direction);

const picks = (answer: AnswerMap[string] | undefined, value: string): boolean =>
  Array.isArray(answer) ? answer.includes(value) : answer !== undefined && String(answer) === value;

/** The answer's key of a question people pick an answer to. Typed text and numbers change with every key, so they start nothing. */
const pickedKey = (screen: Screen, id: string | undefined): string | undefined => {
  const block = screen.blocks.find((b) => b.id === id);
  return block && block.type !== 'text_input' && 'answerKey' in block ? block.answerKey : undefined;
};

/** The interaction that a changed answer starts. With `value`, only when that option was just picked. */
export function interactionForAnswer(screen: Screen, before: AnswerMap, after: AnswerMap): Interaction | undefined {
  return screen.interactions?.find((i) => {
    const key = i.on === 'answer' ? pickedKey(screen, i.tapId) : undefined;
    if (!key || after[key] === undefined) return false;
    if (i.value !== undefined) return picks(after[key], i.value) && !picks(before[key], i.value);
    return JSON.stringify(after[key]) !== JSON.stringify(before[key]);
  });
}

/** Elements that only show something. */
const SHOWS_ONLY: ReadonlySet<string> = new Set(['heading', 'subtext', 'badge', 'media', 'spacer']);

/** True when a tap on this element is meant for what lies behind it, such as a title behind a picture. */
export const letsTapsThrough = (screen: Screen, block: Pick<Block, 'id' | 'type'>): boolean =>
  SHOWS_ONLY.has(block.type) && !interactionForTap(screen, block.id) && !interactionForHold(screen, block.id) && !!screen.interactions?.some((i) => i.on === 'tap' || i.on === 'hold');

/** The interaction a tap on the main button starts, before the next screen opens. */
export const interactionForCta = (screen: Screen): Interaction | undefined => screen.interactions?.find((i) => i.on === 'cta');

/** The interaction that starts by itself when the screen opens. */
export const interactionOnOpen = (screen: Screen): Interaction | undefined => screen.interactions?.find((i) => i.on === 'open');

/** Opens a screen by name, as an interaction can. An unknown one changes nothing. */
export function openScreenSession(flow: Flow, state: FlowSessionState, screenId: string): FlowSessionState {
  if (state.completed) return state;
  if (screenId === COMPLETE_TARGET) return { ...state, completed: true };
  if (!getScreenById(flow, screenId) || screenId === state.currentScreenId) return state;
  // As in advanceSession: a circle of screens ends at some point.
  if (state.history.length >= flow.screens.length * 2) return { ...state, completed: true };
  return { ...state, currentScreenId: screenId, history: [...state.history, screenId] };
}

/** Everything on a screen that an interaction can name, in both color modes. */
export function interactionIds(screen: Screen): { block: Set<string>; sticker: Set<string>; layer: Set<string> } {
  const looks = [screen, screen.modes?.light, screen.modes?.dark];
  return {
    block: new Set(screen.blocks.map((b) => b.id)),
    sticker: new Set(looks.flatMap((s) => s?.decor?.items.map((i) => i.id) ?? [])),
    layer: new Set(looks.flatMap((s) => s?.backgroundMedia?.layers?.map((l) => l.id) ?? [])),
  };
}

/** True when a person can leave the screen without its interactions, as in an app with an older SDK. */
export function hasOrdinaryWayOn(screen: Screen): boolean {
  if (!screen.hideCta) return true;
  return screen.blocks.some((b) => {
    if (b.type === 'button' || b.type === 'icon') return ['next', 'skip', 'complete'].includes(b.action);
    if (b.type === 'quiz_single' || b.type === 'loader') return b.autoAdvance;
    return b.type === 'permission' || b.type === 'custom';
  });
}

/** What is wrong with a screen's interactions, in words for Studio and the agent. */
export function interactionProblems(flow: Flow, screen: Screen): string[] {
  const ids = interactionIds(screen);
  const problems: string[] = [];
  for (const i of screen.interactions ?? []) {
    if ((i.on === 'tap' || i.on === 'hold') && !(i.tapId && (ids.block.has(i.tapId) || ids.sticker.has(i.tapId)))) {
      problems.push(`“${screen.name}” has an interaction on “${i.tapId ?? ''}”, which isn't on the screen.`);
    }
    if (i.on === 'swipe' && !SWIPE_DIRECTIONS.some((d) => d === i.direction)) problems.push(`An interaction on “${screen.name}” starts with a swipe, but doesn't say which way.`);
    if (i.on === 'answer') {
      const block = screen.blocks.find((b) => b.id === i.tapId);
      if (!pickedKey(screen, i.tapId)) problems.push(`“${screen.name}” has an interaction on answers to “${i.tapId ?? ''}”, which isn't a question with options or a switch on the screen.`);
      else if (block && i.value !== undefined && 'options' in block && !block.options.some((o) => o.id === i.value)) problems.push(`“${screen.name}” has an interaction on the option “${i.value}”, which the question doesn't have.`);
    }
    for (const step of i.steps) {
      const known = step.kind in ids ? ids[step.kind as keyof typeof ids] : null;
      if (known && !known.has(step.id ?? '')) problems.push(`An interaction on “${screen.name}” moves “${step.id ?? ''}”, which isn't on the screen.`);
    }
    if (i.sound && !/^https:\/\//.test(i.sound.source) && !Object.hasOwn(SOUNDS, i.sound.source)) {
      problems.push(`An interaction on “${screen.name}” plays “${i.sound.source}”, which is neither a built-in sound nor an https address.`);
    }
    if (i.then === 'screen' && i.screenId !== COMPLETE_TARGET && !flow.screens.some((s) => s.id === i.screenId)) {
      problems.push(`An interaction on “${screen.name}” opens the missing screen "${i.screenId ?? ''}".`);
    }
  }
  const leaves = screen.interactions?.some((i) => !['none', 'back'].includes(i.then));
  if (leaves && !hasOrdinaryWayOn(screen)) {
    problems.push(`“${screen.name}” can only be left through an interaction. Apps with an older SDK don't have it, so also show the main button or another button that goes on.`);
  }
  return problems;
}
