import { calculationProblems, inRange, isRange, withPickedNumbers, withResults } from './calculations.js';
import { interactionProblems } from './interactions.js';
import { SPLIT_PLATFORMS, type Block, type Condition, type ExperimentVariant, type Flow, type PlacementConfig, type PlatformWeights, type Screen } from './schema.js';

export type AnswerValue = string | string[] | number | boolean | undefined;
export type AnswerMap = Record<string, AnswerValue>;

export interface FlowSessionState {
  currentScreenId: string;
  history: string[];
  answers: AnswerMap;
  attributes: Record<string, string | number | boolean>;
  completed: boolean;
}

export const COMPLETE_TARGET = '__complete__';

export interface OutgoingTransition {
  target: string;
  isConditional: boolean;
  isImplicitLinear: boolean;
  ruleIndex?: number;
  label?: string;
}

export interface FlowGraphIssue {
  code:
    | 'disconnected_screen'
    | 'reserved_key'
    | 'unreachable_screen'
    | 'no_completion_path'
    | 'dead_end_screen'
    | 'missing_target'
    | 'sample_reviews'
    | 'interaction'
    | 'calculation';
  screenId?: string;
  screenName?: string;
  message: string;
}

function conditionLabel({ key, op, value, atLeast, below }: Condition): string {
  if (atLeast !== undefined && below !== undefined) return `${key} ${atLeast} to below ${below}`;
  if (atLeast !== undefined) return `${key} from ${atLeast}`;
  if (below !== undefined) return `${key} below ${below}`;
  return `${key} ${op === 'eq' ? '=' : op} ${String(value ?? '')}`;
}

/**
 * Returns every effective outgoing transition for a screen, honoring explicit
 * `screen.next` rules and suppressing implicit linear fallback when `screen.disconnected` is true.
 */
export function getScreenOutgoingTransitions(flow: Flow, screen: Screen): OutgoingTransition[] {
  const result: OutgoingTransition[] = [];
  let hasDefaultRule = false;

  screen.next.forEach((rule, idx) => {
    const isConditional = Boolean(rule.when);
    if (!isConditional) hasDefaultRule = true;
    const label = rule.when ? conditionLabel(rule.when) : undefined;
    result.push({
      target: rule.target,
      isConditional,
      isImplicitLinear: false,
      ruleIndex: idx,
      label,
    });
  });

  if (!hasDefaultRule && !screen.disconnected) {
    const currentIndex = flow.screens.findIndex((s) => s.id === screen.id);
    const nextScreen = currentIndex >= 0 ? flow.screens[currentIndex + 1] : undefined;
    result.push({
      target: nextScreen ? nextScreen.id : COMPLETE_TARGET,
      isConditional: false,
      isImplicitLinear: true,
    });
  }

  return result;
}

/**
 * Validates flow connectivity & graph integrity before OTA publishing.
 * Returns an empty array when the flow is fully connected and publish-safe.
 */
export function validateFlowGraph(flow: Flow): FlowGraphIssue[] {
  const issues: FlowGraphIssue[] = [];
  const screenById = new Map(flow.screens.map((s) => [s.id, s]));
  const entryScreen = screenById.get(flow.entryScreenId);

  if (!entryScreen) {
    issues.push({
      code: 'missing_target',
      message: `Entry screen "${flow.entryScreenId}" does not exist in this flow.`,
    });
    return issues;
  }

  const outgoingMap = new Map<string, string[]>();
  const reverseMap = new Map<string, Set<string>>();
  const disconnectedIds = new Set<string>();

  for (const screen of flow.screens) {
    const transitions = getScreenOutgoingTransitions(flow, screen);
    const hasDefaultRule = screen.next.some((r) => !r.when);
    const validTargets: string[] = [];

    if (screen.disconnected && !hasDefaultRule) {
      disconnectedIds.add(screen.id);
      issues.push({
        code: 'disconnected_screen',
        screenId: screen.id,
        screenName: screen.name,
        message: `“${screen.name}” has a broken outgoing connection. Connect its output port to another screen or to Finish.`,
      });
    }

    for (const tr of transitions) {
      if (tr.target !== COMPLETE_TARGET && !screenById.has(tr.target)) {
        issues.push({
          code: 'missing_target',
          screenId: screen.id,
          screenName: screen.name,
          message: `“${screen.name}” points to missing screen "${tr.target}".`,
        });
        continue;
      }
      validTargets.push(tr.target);
      let rev = reverseMap.get(tr.target);
      if (!rev) {
        rev = new Set<string>();
        reverseMap.set(tr.target, rev);
      }
      rev.add(screen.id);
    }

    // A screen can also be opened by an interaction. Whether its target exists is checked below.
    for (const i of screen.interactions ?? []) {
      const target = i.then === 'complete' ? COMPLETE_TARGET : i.then === 'screen' ? i.screenId : undefined;
      if (!target || (target !== COMPLETE_TARGET && !screenById.has(target))) continue;
      validTargets.push(target);
      reverseMap.set(target, (reverseMap.get(target) ?? new Set<string>()).add(screen.id));
    }

    outgoingMap.set(screen.id, validTargets);
  }

  for (const screen of flow.screens) {
    if (!screen.blocks.some((b) => b.type === 'social_proof' && b.sample)) continue;
    issues.push({
      code: 'sample_reviews',
      screenId: screen.id,
      screenName: screen.name,
      message: `“${screen.name}” still has the template’s made-up reviews. Put in real ones and mark them as real, or remove the screen.`,
    });
  }

  for (const screen of flow.screens) {
    for (const message of interactionProblems(flow, screen)) issues.push({ code: 'interaction', screenId: screen.id, screenName: screen.name, message });
  }

  // Older SDKs can't handle an answer key that every JavaScript object already has.
  for (const screen of flow.screens) {
    for (const block of screen.blocks) {
      const key = 'answerKey' in block ? block.answerKey : undefined;
      if (!key || !(key in Object.prototype)) continue;
      issues.push({
        code: 'reserved_key',
        screenId: screen.id,
        screenName: screen.name,
        message: `“${screen.name}” saves an answer as “${key}”, a word that JavaScript uses itself. Choose another answer key.`,
      });
    }
  }

  for (const { screenId, message } of calculationProblems(flow)) {
    issues.push({ code: 'calculation', message, ...(screenId && { screenId, screenName: screenById.get(screenId)?.name }) });
  }

  // Forward BFS from entryScreenId -> detect unreachable / orphan screens
  const reachable = new Set<string>();
  const fQueue = [flow.entryScreenId];
  while (fQueue.length > 0) {
    const id = fQueue.shift()!;
    if (reachable.has(id)) continue;
    reachable.add(id);
    for (const nextId of outgoingMap.get(id) ?? []) {
      if (nextId !== COMPLETE_TARGET && !reachable.has(nextId)) {
        fQueue.push(nextId);
      }
    }
  }

  for (const screen of flow.screens) {
    if (!reachable.has(screen.id)) {
      issues.push({
        code: 'unreachable_screen',
        screenId: screen.id,
        screenName: screen.name,
        message: `“${screen.name}” is not connected to the flow and can never be reached from “${entryScreen.name}”.`,
      });
    }
  }

  // Reverse BFS from COMPLETE_TARGET -> verify paths can reach completion
  const canComplete = new Set<string>();
  const rQueue: string[] = Array.from(reverseMap.get(COMPLETE_TARGET) ?? []);
  while (rQueue.length > 0) {
    const id = rQueue.shift()!;
    if (canComplete.has(id)) continue;
    canComplete.add(id);
    for (const prevId of reverseMap.get(id) ?? []) {
      if (!canComplete.has(prevId)) {
        rQueue.push(prevId);
      }
    }
  }

  if (!canComplete.has(flow.entryScreenId)) {
    issues.push({
      code: 'no_completion_path',
      screenId: entryScreen.id,
      screenName: entryScreen.name,
      message: `No path from “${entryScreen.name}” reaches Finish. Connect your last screen to Finish.`,
    });
  } else {
    for (const screen of flow.screens) {
      if (reachable.has(screen.id) && !canComplete.has(screen.id) && !disconnectedIds.has(screen.id)) {
        issues.push({
          code: 'dead_end_screen',
          screenId: screen.id,
          screenName: screen.name,
          message: `“${screen.name}” leads to a cycle or broken branch that never reaches Finish.`,
        });
      }
    }
  }

  return issues;
}

/**
 * Deterministic 32-bit FNV-1a hash used for zero-drift A/B bucketing
 * across Edge API, React Native SDK, and Web Studio.
 */
export function hashToBucket(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % 100;
}

/**
 * The variants with their share of users on `platform` as `weight`. A platform has its own
 * split once any variant sets one; otherwise (and for unknown platforms) the shared one applies.
 */
export function variantsForPlatform<T extends { weight: number; platformWeights?: PlatformWeights }>(
  variants: T[],
  platform: string | undefined,
): T[] {
  const own = SPLIT_PLATFORMS.find((p) => p === platform);
  if (!own || variants.every((v) => v.platformWeights?.[own] === undefined)) return variants;
  return variants.map((v) => ({ ...v, weight: v.platformWeights?.[own] ?? 0 }));
}

export function selectWeightedVariant<T extends { id: string; weight: number }>(
  variants: T[],
  userId: string,
  salt: string,
): T {
  if (variants.length === 0) {
    throw new Error('Cannot select variant from an empty list');
  }
  if (variants.length === 1) {
    return variants[0]!;
  }

  const totalWeight = variants.reduce((sum, v) => sum + Math.max(0, v.weight), 0);
  if (totalWeight <= 0) {
    return variants[0]!;
  }

  const bucket = (hashToBucket(`${salt}:${userId}`) / 100) * totalWeight;
  let cumulative = 0;
  for (const variant of variants) {
    cumulative += Math.max(0, variant.weight);
    if (bucket < cumulative) {
      return variant;
    }
  }
  return variants[variants.length - 1]!;
}

/**
 * The flow a person gets on a placement: from the first running campaign that's for their
 * platform, or else from the placement's own split. Each campaign shuffles people anew, so
 * being in B of one says nothing about the next.
 *
 * `has` says whether the person already got a flow from a campaign (null: from the split).
 * They keep it while it still gets users there, so a new split only applies to new people.
 */
export function chooseVariant(
  config: PlacementConfig,
  userId: string,
  platform: string | undefined,
  has: (variantId: string, campaignId: string | null) => boolean = () => false,
): { variant: ExperimentVariant; campaignId: string | null } {
  for (const { id, audience, shares } of config.campaigns ?? []) {
    if (audience !== 'all' && audience !== platform) continue;
    const variants = config.variants.filter((v) => (shares[v.id] ?? 0) > 0).map((v) => ({ id: v.id, weight: shares[v.id]!, variant: v }));
    if (variants.length > 0) {
      const kept = variants.find((v) => has(v.id, id));
      return { variant: (kept ?? selectWeightedVariant(variants, userId, id)).variant, campaignId: id };
    }
  }
  const split = variantsForPlatform(config.variants, platform);
  const kept = split.find((v) => v.weight > 0 && has(v.id, null));
  return { variant: kept ?? selectWeightedVariant(split, userId, config.placement), campaignId: null };
}

/** The words people saw for each quiz option: answer key, then option id. */
export type OptionLabels = Record<string, Record<string, string>>;

/** Collects the option labels of every quiz in a flow, for `{{answers.<key>.label}}`. */
export function optionLabelsOf(flow: Flow): OptionLabels {
  // Without a prototype, so a key such as `constructor` is only a key.
  const labels: OptionLabels = Object.create(null);
  for (const block of flow.screens.flatMap((s) => s.blocks)) {
    if (block.type !== 'quiz_single' && block.type !== 'quiz_multi') continue;
    const known = (labels[block.answerKey] ??= Object.create(null) as Record<string, string>);
    for (const option of block.options) known[option.id] = option.label;
  }
  return labels;
}

/** Replaces every `{{path | fallback}}` in one pass over the text. A regular expression takes far longer on a long run of `{`. */
function replaceTokens(text: string, valueOf: (path: string, fallback: string) => string): string {
  let result = '';
  let from = 0;
  for (let brace = text.indexOf('}'); brace !== -1; brace = text.indexOf('}', brace + 1)) {
    if (brace < from || text[brace + 1] !== '}') continue;
    // A token holds no `}`, so it starts after the last one.
    const start = Math.max(from, text.lastIndexOf('}', brace - 1) + 1);
    const part = text.slice(start, brace);
    let open = part.indexOf('{{');
    // Its path isn't empty.
    while (open !== -1 && part[open + 2] === '|') open = part.indexOf('{{', open + 2);
    const inside = open === -1 ? '' : part.slice(open + 2);
    if (!inside) continue;
    const bar = inside.indexOf('|');
    // `{{path |}}` isn't a token.
    if (bar === inside.length - 1) continue;
    const path = bar === -1 ? inside : inside.slice(0, bar);
    const fallback = bar === -1 ? '' : inside.slice(bar + 1);
    result += text.slice(from, start + open) + valueOf(path.trim(), fallback.trim());
    from = brace + 2;
  }
  return result + text.slice(from);
}

/**
 * Safely interpolates template tokens such as:
 *   "Welcome, {{answers.name | friend}}!"
 *   "Your plan: {{answers.goal.label | better focus}}" (a quiz option's words, not its id)
 *   "Your BMI is {{calc.bmi | ready soon}}: {{calc.bmi.label}}" (with answers from `withResults`)
 *   "Campaign: {{attr.utm_campaign | organic}}"
 */
export function interpolateCopy(
  template: string,
  answers: AnswerMap,
  attributes: Record<string, string | number | boolean> = {},
  labels: OptionLabels = {},
): string {
  return replaceTokens(template, (path, defaultVal) => {
    let resolved: unknown;
    if (path.startsWith('answers.')) {
      const key = path.slice('answers.'.length);
      resolved = answers[key];
      if (resolved === undefined && key.endsWith('.label')) {
        const question = key.slice(0, -'.label'.length);
        const words = [answers[question] ?? []].flat().flatMap((id) => labels[question]?.[String(id)] ?? []);
        resolved = words.join(', ');
      }
    } else if (path.startsWith('attr.')) {
      resolved = attributes[path.slice('attr.'.length)];
    } else {
      resolved = answers[path] ?? attributes[path];
    }

    if (resolved === undefined || resolved === null || resolved === '') {
      return defaultVal;
    }
    if (Array.isArray(resolved)) {
      return resolved.length > 0 ? resolved.join(', ') : defaultVal;
    }
    return String(resolved);
  });
}

export function evaluateCondition(
  condition: Condition,
  answers: AnswerMap,
  attributes: Record<string, string | number | boolean> = {},
): boolean {
  const actual = condition.key.startsWith('attr.')
    ? attributes[condition.key.slice('attr.'.length)]
    : answers[condition.key];

  if (isRange(condition)) return inRange(condition, actual);
  switch (condition.op) {
    case 'exists':
      if (Array.isArray(actual)) return actual.length > 0;
      return actual !== undefined && actual !== null && actual !== '';
    case 'eq':
      return actual === condition.value;
    case 'neq':
      return actual !== condition.value;
    case 'contains':
      if (Array.isArray(actual)) {
        return condition.value !== undefined && actual.includes(String(condition.value));
      }
      if (typeof actual === 'string' && condition.value !== undefined) {
        return actual.includes(String(condition.value));
      }
      return false;
    default:
      return false;
  }
}

export function createFlowSession(
  flow: Flow,
  attributes: Record<string, string | number | boolean> = {},
): FlowSessionState {
  return {
    currentScreenId: flow.entryScreenId,
    history: [flow.entryScreenId],
    answers: {},
    attributes,
    completed: false,
  };
}

export function getScreenById(flow: Flow, screenId: string): Screen | undefined {
  return flow.screens.find((s) => s.id === screenId);
}

export function isBlockValid(block: Block, answers: AnswerMap): boolean {
  if (block.type === 'quiz_single') {
    if (!block.required) return true;
    const value = answers[block.answerKey];
    return typeof value === 'string' && value.length > 0;
  }
  if (block.type === 'quiz_multi') {
    const value = answers[block.answerKey];
    const count = Array.isArray(value) ? value.length : 0;
    if (count < block.minSelect) return false;
    if (block.maxSelect !== undefined && count > block.maxSelect) return false;
    return true;
  }
  if (block.type === 'text_input') {
    // A picker always points at a number.
    if (!block.required || block.picker) return true;
    const value = answers[block.answerKey];
    return typeof value === 'string' && value.trim().length > 0;
  }
  return true;
}

export function isScreenValid(screen: Screen, answers: AnswerMap): boolean {
  return screen.blocks.every((block) => isBlockValid(block, answers));
}

export function resolveNextScreenId(
  flow: Flow,
  currentScreen: Screen,
  answers: AnswerMap,
  attributes: Record<string, string | number | boolean> = {},
): string {
  // 1. Evaluate explicit conditional rules in order
  for (const rule of currentScreen.next) {
    if (!rule.when || evaluateCondition(rule.when, answers, attributes)) {
      return rule.target;
    }
  }

  // 2. If explicitly disconnected in Flow Map, do not implicitly fall back linearly
  if (currentScreen.disconnected) {
    return COMPLETE_TARGET;
  }

  // 3. Fall back to linear sequence in flow.screens
  const currentIndex = flow.screens.findIndex((s) => s.id === currentScreen.id);
  const nextScreen = flow.screens[currentIndex + 1];
  return nextScreen ? nextScreen.id : COMPLETE_TARGET;
}

export function advanceSession(flow: Flow, before: FlowSessionState): FlowSessionState {
  if (before.completed) return before;

  const currentScreen = getScreenById(flow, before.currentScreenId);
  if (!currentScreen) {
    return { ...before, completed: true };
  }
  const state = { ...before, answers: withResults(flow, withPickedNumbers(currentScreen, before.answers)) };

  const target = resolveNextScreenId(flow, currentScreen, state.answers, state.attributes);
  if (target === COMPLETE_TARGET || !getScreenById(flow, target)) {
    return { ...state, completed: true };
  }

  // Guard against accidental cycles in custom rules
  if (state.history.length >= flow.screens.length * 2) {
    return { ...state, completed: true };
  }

  return {
    ...state,
    currentScreenId: target,
    history: [...state.history, target],
  };
}

export function goBackSession(state: FlowSessionState): FlowSessionState {
  if (state.history.length <= 1) return state;
  const nextHistory = state.history.slice(0, -1);
  const prevScreenId = nextHistory[nextHistory.length - 1]!;
  return {
    ...state,
    currentScreenId: prevScreenId,
    history: nextHistory,
    completed: false,
  };
}

export function getFlowProgress(flow: Flow, state: FlowSessionState): number {
  if (state.completed) return 1;
  const index = flow.screens.findIndex((s) => s.id === state.currentScreenId);
  if (index < 0 || flow.screens.length === 0) return 0;
  return Math.min(1, (index + 1) / flow.screens.length);
}
