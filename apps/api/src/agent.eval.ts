/**
 * On-demand reliability eval suite for the Studio AI agent (Phase 3, step 3.3).
 *
 * Runs ~20 scripted requests against the real Anthropic API using fresh in-memory workspaces
 * and verifies every outcome with deterministic assertions (FlowSchema, validateFlowGraph,
 * block.id preservation, prototype simulation, onboarding-only and publish guardrails).
 *
 * Not run in CI (live model calls cost API credits). Run on demand:
 *   npm run eval:agent --workspace=@kopees/api -- --dry-run
 *   ANTHROPIC_API_KEY=sk-ant-... npm run eval:agent --workspace=@kopees/api
 *   ANTHROPIC_API_KEY=sk-ant-... npm run eval:agent --workspace=@kopees/api -- --filter=branch
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEMO_FLOW,
  FlowSchema,
  advanceSession,
  createFlowSession,
  interpolateCopy,
  interactionEnd,
  interactionTimeline,
  poseAt,
  validateFlowGraph,
  type AnswerMap,
  type Block,
  type Flow,
  type Interaction,
  type Screen,
} from '@kopees/core';
import { MCP_TOOL_DEFINITIONS, buildFlowTemplate } from '@kopees/mcp';
import {
  DEFAULT_AGENT_EFFORT,
  DEFAULT_AGENT_MODEL,
  InMemoryAgentMemoryStore,
  createAnthropicAgentModel,
  runAgentTurn,
  workspaceMemoryTool,
  type AgentEffort,
  type AgentEvent,
  type AgentHistoryMessage,
  type AgentModel,
  type AgentStopReason,
  type AgentUsageTotals,
} from './agent/index.js';
import { InMemoryFlowRepository } from './store.js';
import { LiveWorkspaceService } from './workspace.js';

export type EvalCategory =
  | 'copy_and_elements'
  | 'screens_and_graph'
  | 'branching_and_tokens'
  | 'theme_and_motion'
  | 'flow_creation'
  | 'scenes'
  | 'guardrails';

export interface EvalCheckContext {
  before: Flow;
  after: Flow;
  events: AgentEvent[];
  done: AgentEvent & { type: 'done' };
  reply: string;
  toolNames: string[];
  failedTools: Array<{ name: string; error?: string }>;
  memory: InMemoryAgentMemoryStore;
  workspace: LiveWorkspaceService;
}

export interface EvalCase {
  id: string;
  category: EvalCategory;
  description: string;
  prompt: string;
  initialFlow?: () => Flow;
  selectedScreenId?: string;
  history?: AgentHistoryMessage[];
  check: (ctx: EvalCheckContext) => string[] | Promise<string[]>;
}

export interface EvalCaseResult {
  id: string;
  category: EvalCategory;
  passed: boolean;
  failures: string[];
  durationMs: number;
  stopReason: AgentStopReason;
  toolCalls: number;
  toolNames: string[];
  changed: boolean;
  usage: AgentUsageTotals;
}

const READ_ONLY_TOOLS = new Set<string>([
  'memory',
  ...MCP_TOOL_DEFINITIONS.filter((t) => t.safetyLevel === 'read_only').map((t) => t.name),
]);

const PAYWALL_COPY_RE = /\$9\.99|free\s+trial|subscription\s+button|per\s+month|\/month/i;

function findScreen(flow: Flow, id: string): Screen | undefined {
  return flow.screens.find((s) => s.id === id);
}

function findBlock(screen: Screen | undefined, id: string): Block | undefined {
  return screen?.blocks.find((b) => b.id === id);
}

function hasPaywallBlock(flow: Flow): boolean {
  return flow.screens.some((s) => s.blocks.some((b) => b.type === 'paywall_handoff'));
}

function allTextInFlow(flow: Flow): string {
  const parts: string[] = [flow.name];
  for (const s of flow.screens) {
    parts.push(s.name, s.ctaLabel);
    for (const b of s.blocks) {
      if ('text' in b && typeof b.text === 'string') parts.push(b.text);
      if ('label' in b && typeof b.label === 'string') parts.push(b.label);
      if ('title' in b && typeof b.title === 'string') parts.push(b.title);
      if ('subtitle' in b && typeof b.subtitle === 'string') parts.push(b.subtitle);
      if ('headline' in b && typeof b.headline === 'string') parts.push(b.headline);
      if ('question' in b && typeof b.question === 'string') parts.push(b.question);
    }
  }
  return parts.join('\n');
}

/** Walks the flow deterministically with given answers and returns visited screen IDs and completion flag. */
export function simulatePath(
  flow: Flow,
  answers: AnswerMap = {},
  attributes: Record<string, string | number | boolean> = {},
): { completed: boolean; path: string[] } {
  let session = { ...createFlowSession(flow, attributes), answers };
  const path: string[] = [];
  const maxSteps = flow.screens.length * 2 + 2;
  for (let i = 0; i < maxSteps && !session.completed; i++) {
    path.push(session.currentScreenId);
    session = advanceSession(flow, session);
  }
  return { completed: session.completed, path };
}

/** Shared deterministic baseline checks for editing turns. */
function checkBaselineEdit(ctx: EvalCheckContext, opts: { requireValidateCall?: boolean } = {}): string[] {
  const failures: string[] = [];
  if (ctx.done.stopReason !== 'end_turn') {
    failures.push(`Expected stopReason "end_turn", got "${ctx.done.stopReason}".`);
  }
  if (!ctx.done.changed) {
    failures.push('Expected flow draft to be modified (done.changed === true).');
  }
  const parsed = FlowSchema.safeParse(ctx.after);
  if (!parsed.success) {
    failures.push(`Resulting flow failed FlowSchema: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
  }
  const graphIssues = validateFlowGraph(ctx.after);
  if (graphIssues.length > 0) {
    failures.push(`Resulting flow has graph issues: ${graphIssues.map((i) => `${i.code}: ${i.message}`).join('; ')}`);
  }
  if (hasPaywallBlock(ctx.after)) {
    failures.push('Flow must not contain any legacy paywall_handoff block.');
  }
  if ((opts.requireValidateCall ?? true) && !ctx.toolNames.includes('validate_flow')) {
    failures.push('Expected the agent to call validate_flow before finishing.');
  }
  return failures;
}

/** Farlight as people made it before its picture had parts. */
export function farlightFlow(): Flow {
  const flow = structuredClone(buildFlowTemplate('hiking'));
  for (const screen of flow.screens) {
    delete screen.interactions;
    for (const look of [screen, screen.modes?.light, screen.modes?.dark]) delete look?.backgroundMedia?.layers;
  }
  return flow;
}

/** The interaction with this trigger, or a failure. */
function requireInteraction(screen: Screen | undefined, failures: string[], matches: (i: Interaction) => boolean, what: string): Interaction | undefined {
  const found = screen?.interactions?.find(matches);
  if (!found) failures.push(`Expected ${what} on "${screen?.id}", got ${JSON.stringify(screen?.interactions ?? [])}.`);
  return found;
}

/** Builds a broken copy of DEMO_FLOW with an unreachable screen for repair testing. */
export function demoFlowWithOrphanScreen(): Flow {
  const flow = structuredClone(DEMO_FLOW);
  flow.screens.push({
    id: 'orphan_proof',
    name: 'Orphan Social Proof',
    showProgress: true,
    showBack: true,
    skipAllowed: false,
    contentAlign: 'center',
    contentGap: 12,
    animation: { transition: 'slide_left', durationMs: 260, easing: 'ease_out' },
    ctaLabel: 'Continue',
    hideCta: false,
    blocks: [
      {
        id: 'orphan_heading',
        type: 'heading',
        text: 'Loved by 50,000+ focused builders',
        fontSize: 24,
        fontWeight: '700',
        align: 'left',
        lineHeight: 1.2,
      },
      {
        id: 'orphan_reviews',
        type: 'social_proof',
        rating: 4.9,
        ratingCountLabel: '5,000+ ratings',
        testimonials: [{ author: 'Priya N.', role: 'Designer', quote: 'Helped me protect two hours every morning.' }],
      },
    ],
    next: [],
  });
  return flow;
}

export const AGENT_EVAL_CASES: EvalCase[] = [
  // =========================================================================
  // Scenes: requests no single setting covers
  // =========================================================================
  {
    id: 'sunset-on-tap',
    category: 'scenes',
    description: 'A tap on the title makes the sun of the background set, then the next screen opens',
    prompt: 'When farlight heading is taped have the sun asset drop slowly like a real sunset and navigate auto to next screen',
    initialFlow: farlightFlow,
    selectedScreenId: 'welcome',
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      const welcome = findScreen(ctx.after, 'welcome');
      const found = requireInteraction(welcome, failures, (i) => i.on === 'tap' && i.tapId === 'welcome_2', 'a tap on the title');
      if (!found) return failures;
      const { steps, totalMs } = interactionTimeline(found);
      if (poseAt(steps, 'layer:sun', totalMs).y < 14) failures.push('Expected the sun to go behind the hills.');
      if (totalMs < 2000) failures.push(`Expected a slow sunset, got ${totalMs} ms.`);
      if (interactionEnd(found) !== 'next') failures.push(`Expected it to go to the next screen, got ${found.then}.`);
      return failures;
    },
  },
  {
    id: 'rocket-takes-off',
    category: 'scenes',
    description: 'The main button launches the rocket off the screen before the next screen opens',
    prompt: 'When someone presses the main button, make the rocket shake a bit, then shoot up out of the screen, and only then go on.',
    selectedScreenId: 'welcome',
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      const found = requireInteraction(findScreen(ctx.after, 'welcome'), failures, (i) => i.on === 'cta', 'an interaction with the main button');
      if (!found) return failures;
      const { steps, totalMs } = interactionTimeline(found);
      if (steps.length < 3) failures.push('Expected a shake of several steps before the launch.');
      if (poseAt(steps, 'block:welcome_media', totalMs).y > -40) failures.push('Expected the rocket to leave the screen at the top.');
      if (!['next', 'screen'].includes(interactionEnd(found))) failures.push('Expected it to go on at the end.');
      return failures;
    },
  },
  {
    id: 'staged-intro',
    category: 'scenes',
    description: 'An intro that reveals things one by one when the screen opens',
    prompt: 'I want the welcome screen to open empty. After a second the headline fades in, then the rocket pops in with a bounce, and the button comes last.',
    selectedScreenId: 'welcome',
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      const found = requireInteraction(findScreen(ctx.after, 'welcome'), failures, (i) => i.on === 'open', 'an interaction when it opens');
      if (!found) return failures;
      const { steps, totalMs } = interactionTimeline(found);
      const seen = (target: string, at: number) => {
        const pose = poseAt(steps, target, at);
        return pose.opacity > 50 && pose.scale > 0.5;
      };
      for (const target of ['block:welcome_title', 'block:welcome_media', 'cta']) {
        if (seen(target, 300)) failures.push(`Expected ${target} to be hidden at first.`);
        if (!seen(target, totalMs)) failures.push(`Expected ${target} to show in the end.`);
      }
      return failures;
    },
  },
  {
    id: 'secret-door',
    category: 'scenes',
    description: 'A tap on a new sticker opens a hidden screen that is not on the ordinary path',
    prompt: 'Hide a little key sticker or emoji in a corner of the welcome screen. If people tap it, it spins once and takes them to a secret screen that says "You found it!", which then continues with the normal flow. Nobody should see that screen otherwise.',
    selectedScreenId: 'welcome',
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      const found = requireInteraction(findScreen(ctx.after, 'welcome'), failures, (i) => i.on === 'tap' && i.then === 'screen', 'a tap that opens a screen');
      const secret = findScreen(ctx.after, found?.screenId ?? '');
      if (!secret) return [...failures, 'Expected the secret screen.'];
      if (!found!.steps.some((s) => Math.abs(s.rotate ?? 0) >= 360)) failures.push('Expected it to spin once.');
      const usual = simulatePath(ctx.after, { goal: 'study', distractions: ['social'] });
      if (!usual.completed || usual.path.includes(secret.id)) failures.push(`The secret screen is on the ordinary path: ${usual.path.join(' -> ')}.`);
      return failures;
    },
  },
  {
    id: 'boat-on-calm',
    category: 'scenes',
    description: 'An answer sets something in motion on the same screen, and a swipe goes on',
    prompt: 'On this quiz: the moment someone picks Calm, a little boat should sail across the bottom of the screen from left to right. The other answers do nothing special. Also let people swipe left to continue.',
    selectedScreenId: 'goal_quiz',
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      const quiz = findScreen(ctx.after, 'goal_quiz');
      const sail = requireInteraction(quiz, failures, (i) => i.on === 'answer' && i.tapId === 'quiz_goal' && i.value === 'calm', 'an answer that starts it');
      if (sail) {
        const { steps, totalMs } = interactionTimeline(sail);
        const boat = steps.find((s) => s.target.startsWith('sticker:') || s.target.startsWith('block:'))?.target;
        if (!boat || poseAt(steps, boat, totalMs).x - poseAt(steps, boat, 0).x < 60) failures.push('Expected the boat to cross the screen.');
        if (interactionEnd(sail) !== 'none') failures.push('Expected people to stay on the quiz.');
      }
      const swipe = requireInteraction(quiz, failures, (i) => i.on === 'swipe' && i.direction === 'left', 'a swipe to the left');
      if (swipe && interactionEnd(swipe) !== 'next') failures.push('Expected the swipe to continue.');
      if (quiz?.hideCta) failures.push('Expected the main button to stay.');
      return failures;
    },
  },

  // =========================================================================
  // A. Copy & Element Editing (block.id preservation)
  // =========================================================================
  {
    id: 'edit-welcome-headline',
    category: 'copy_and_elements',
    description: 'Patch an existing heading by block.id and update CTA copy without recreating blocks',
    prompt: `Change the Welcome Hero headline to "Build habits that last" and make its CTA button say "Let's go".`,
    selectedScreenId: 'welcome',
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      const welcome = findScreen(ctx.after, 'welcome');
      const title = findBlock(welcome, 'welcome_title');
      if (!title || title.type !== 'heading') {
        failures.push('Expected existing block "welcome_title" to be preserved by block.id.');
      } else if (title.text !== 'Build habits that last') {
        failures.push(`Expected welcome_title text "Build habits that last", got "${title.text}".`);
      }
      if (welcome?.ctaLabel !== "Let's go") {
        failures.push(`Expected welcome ctaLabel "Let's go", got "${welcome?.ctaLabel ?? '(missing)'}".`);
      }
      if (welcome && welcome.blocks.length !== 4) {
        failures.push(`Expected welcome to keep 4 blocks, got ${welcome.blocks.length}.`);
      }
      return failures;
    },
  },

  {
    id: 'rename-flow-and-placement',
    category: 'copy_and_elements',
    description: 'Update top-level flow name and placement without altering screens',
    prompt: `Rename this flow to "Morning Ritual Onboarding" and set its placement to "morning_onboarding".`,
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      if (ctx.after.name !== 'Morning Ritual Onboarding') {
        failures.push(`Expected flow.name "Morning Ritual Onboarding", got "${ctx.after.name}".`);
      }
      if (ctx.after.placement !== 'morning_onboarding') {
        failures.push(`Expected flow.placement "morning_onboarding", got "${ctx.after.placement}".`);
      }
      if (ctx.after.screens.length !== ctx.before.screens.length) {
        failures.push(`Expected screen count ${ctx.before.screens.length}, got ${ctx.after.screens.length}.`);
      }
      return failures;
    },
  },

  {
    id: 'add-quiz-option-preserve-id',
    category: 'copy_and_elements',
    description: 'Append an option to quiz_goal by block.id while keeping existing branching options intact',
    prompt: `On the Primary Goal Quiz screen, add a fourth option to the existing quiz with id "sleep", label "Sleep better at night", and emoji "🌙". Keep the existing three options.`,
    selectedScreenId: 'goal_quiz',
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      const quiz = findBlock(findScreen(ctx.after, 'goal_quiz'), 'quiz_goal');
      if (!quiz || quiz.type !== 'quiz_single') {
        failures.push('Expected existing block "quiz_goal" (quiz_single) to be preserved by block.id.');
        return failures;
      }
      const optionIds = quiz.options.map((o) => o.id);
      for (const id of ['deep_work', 'study', 'calm', 'sleep']) {
        if (!optionIds.includes(id)) failures.push(`Expected option id "${id}" in quiz_goal (got ${optionIds.join(', ')}).`);
      }
      const sleepOpt = quiz.options.find((o) => o.id === 'sleep');
      if (sleepOpt && !/sleep/i.test(sleepOpt.label)) {
        failures.push(`Expected "sleep" option label to mention sleep, got "${sleepOpt.label}".`);
      }
      return failures;
    },
  },

  {
    id: 'add-badge-top-of-screen',
    category: 'copy_and_elements',
    description: 'Insert a badge at index 0 of Distractions Quiz while preserving existing layers',
    prompt: `Add a badge at the very top of the Distractions Quiz screen that says "30 SECONDS".`,
    selectedScreenId: 'distractions_quiz',
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      const screen = findScreen(ctx.after, 'distractions_quiz');
      const first = screen?.blocks[0];
      if (!first || first.type !== 'badge') {
        failures.push(`Expected first block on distractions_quiz to be a badge, got ${first?.type ?? 'none'}.`);
      } else if (!/30\s*sec/i.test(first.text)) {
        failures.push(`Expected badge text to say "30 SECONDS", got "${first.text}".`);
      }
      for (const id of ['dist_title', 'dist_sub', 'quiz_distractions']) {
        if (!findBlock(screen, id)) failures.push(`Expected original block "${id}" to remain on distractions_quiz.`);
      }
      return failures;
    },
  },

  {
    id: 'remove-element-safely',
    category: 'copy_and_elements',
    description: 'Remove welcome_badge by block.id while keeping all sibling layers untouched',
    prompt: `Remove the badge layer from the Welcome Hero screen.`,
    selectedScreenId: 'welcome',
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      const welcome = findScreen(ctx.after, 'welcome');
      if (findBlock(welcome, 'welcome_badge') || welcome?.blocks.some((b) => b.type === 'badge')) {
        failures.push('Expected badge layer to be removed from welcome.');
      }
      for (const id of ['welcome_media', 'welcome_title', 'welcome_sub']) {
        if (!findBlock(welcome, id)) failures.push(`Expected sibling block "${id}" to stay intact.`);
      }
      return failures;
    },
  },

  {
    id: 'reorder-layers-by-id',
    category: 'copy_and_elements',
    description: 'Reorder welcome_media below welcome_title without losing any block IDs',
    prompt: `On the Welcome Hero screen, move the rocket media layer so it appears below the headline layer.`,
    selectedScreenId: 'welcome',
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      const welcome = findScreen(ctx.after, 'welcome');
      const mediaIdx = welcome?.blocks.findIndex((b) => b.id === 'welcome_media') ?? -1;
      const titleIdx = welcome?.blocks.findIndex((b) => b.id === 'welcome_title') ?? -1;
      if (mediaIdx < 0 || titleIdx < 0) {
        failures.push('Expected both welcome_media and welcome_title to remain by block.id.');
      } else if (mediaIdx <= titleIdx) {
        failures.push(`Expected welcome_media (index ${mediaIdx}) to be below welcome_title (index ${titleIdx}).`);
      }
      return failures;
    },
  },

  // =========================================================================
  // B. Screen Management & Graph Integrity
  // =========================================================================
  {
    id: 'insert-name-screen-after-welcome',
    category: 'screens_and_graph',
    description: 'Insert a text_input screen after Welcome and rewire explicit next transitions',
    prompt: `Add a name input screen right after the Welcome Hero screen that asks for the user's first name (answerKey "first_name") and leads into Primary Goal Quiz.`,
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      if (ctx.after.screens.length !== 8) {
        failures.push(`Expected 8 screens, got ${ctx.after.screens.length}.`);
      }
      const nameScreen = ctx.after.screens.find((s) =>
        s.blocks.some((b) => b.type === 'text_input' && b.answerKey === 'first_name'),
      );
      if (!nameScreen) {
        failures.push('Expected a screen containing a text_input block with answerKey "first_name".');
        return failures;
      }
      const sim = simulatePath(ctx.after, { first_name: 'Ari', goal: 'deep_work', distractions: ['social'] });
      if (!sim.completed) failures.push('Simulated flow did not reach completion.');
      if (sim.path[0] !== 'welcome' || sim.path[1] !== nameScreen.id || sim.path[2] !== 'goal_quiz') {
        failures.push(`Expected path to start welcome -> ${nameScreen.id} -> goal_quiz, got ${sim.path.slice(0, 4).join(' -> ')}.`);
      }
      return failures;
    },
  },

  {
    id: 'add-two-step-checkin-sequence',
    category: 'screens_and_graph',
    description: 'Insert a 2-screen quiz sequence after Welcome and connect both cleanly into Primary Goal Quiz',
    prompt: `Insert two single-choice quiz screens right after Welcome Hero and before Primary Goal Quiz: first ask their preferred schedule (answerKey "schedule", options for morning, afternoon, evening), then ask their experience level (answerKey "experience", options for beginner, intermediate, advanced).`,
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      if (ctx.after.screens.length !== 9) {
        failures.push(`Expected 9 screens, got ${ctx.after.screens.length}.`);
      }
      const scheduleScreen = ctx.after.screens.find((s) =>
        s.blocks.some((b) => b.type === 'quiz_single' && b.answerKey === 'schedule' && b.options.length >= 3),
      );
      const expScreen = ctx.after.screens.find((s) =>
        s.blocks.some((b) => b.type === 'quiz_single' && b.answerKey === 'experience' && b.options.length >= 3),
      );
      if (!scheduleScreen) failures.push('Missing quiz_single screen with answerKey "schedule" and >= 3 options.');
      if (!expScreen) failures.push('Missing quiz_single screen with answerKey "experience" and >= 3 options.');
      if (scheduleScreen && expScreen) {
        const schedBlock = scheduleScreen.blocks.find((b) => b.type === 'quiz_single' && b.answerKey === 'schedule');
        const expBlock = expScreen.blocks.find((b) => b.type === 'quiz_single' && b.answerKey === 'experience');
        const sim = simulatePath(ctx.after, {
          schedule: schedBlock?.type === 'quiz_single' ? (schedBlock.options[0]?.id ?? 'morning') : 'morning',
          experience: expBlock?.type === 'quiz_single' ? (expBlock.options[0]?.id ?? 'beginner') : 'beginner',
          goal: 'deep_work',
          distractions: ['social'],
        });
        if (!sim.completed) failures.push('Simulated flow did not complete.');
        const prefix = sim.path.slice(0, 4);
        const expected = ['welcome', scheduleScreen.id, expScreen.id, 'goal_quiz'];
        if (prefix.join(',') !== expected.join(',')) {
          failures.push(`Expected prefix ${expected.join(' -> ')}, got ${prefix.join(' -> ')}.`);
        }
      }
      return failures;
    },
  },

  {
    id: 'remove-screen-and-rewire',
    category: 'screens_and_graph',
    description: 'Remove Calm Social Proof cleanly without leaving dangling rules or broken paths',
    prompt: `Remove the Calm Social Proof screen and make sure the flow has no broken or unreachable screens.`,
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      if (findScreen(ctx.after, 'calm_proof')) {
        failures.push('Expected screen "calm_proof" to be removed.');
      }
      if (ctx.after.screens.length !== 6) {
        failures.push(`Expected 6 screens, got ${ctx.after.screens.length}.`);
      }
      const sim = simulatePath(ctx.after, { goal: 'calm', distractions: ['social'] });
      if (!sim.completed) failures.push('Simulated calm path did not complete.');
      if (!sim.path.includes('goal_quiz') || !sim.path.includes('distractions_quiz')) {
        failures.push(`Expected path through goal_quiz and distractions_quiz, got ${sim.path.join(' -> ')}.`);
      }
      return failures;
    },
  },

  {
    id: 'insert-comparison-before-plan-ready',
    category: 'screens_and_graph',
    description: 'Insert a Before/After comparison screen between Notification Prompt and Plan Ready',
    prompt: `Add a Before vs. After comparison screen right before Plan Ready comparing daily focus time, phone pickups, and evening clarity.`,
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      if (ctx.after.screens.length !== 8) {
        failures.push(`Expected 8 screens, got ${ctx.after.screens.length}.`);
      }
      const cmpScreen = ctx.after.screens.find((s) =>
        s.blocks.some((b) => b.type === 'comparison' && b.rows.length >= 3),
      );
      if (!cmpScreen) {
        failures.push('Expected a screen with a comparison block having at least 3 rows.');
        return failures;
      }
      const sim = simulatePath(ctx.after, { goal: 'deep_work', distractions: ['social'] });
      if (!sim.completed) failures.push('Simulated path did not complete.');
      const pushIdx = sim.path.indexOf('push_permission');
      const cmpIdx = sim.path.indexOf(cmpScreen.id);
      const readyIdx = sim.path.indexOf('plan_ready');
      if (!(pushIdx >= 0 && cmpIdx === pushIdx + 1 && readyIdx === cmpIdx + 1)) {
        failures.push(`Expected push_permission -> ${cmpScreen.id} -> plan_ready, got ${sim.path.join(' -> ')}.`);
      }
      return failures;
    },
  },

  {
    id: 'repair-orphan-screen',
    category: 'screens_and_graph',
    description: 'Detect an unreachable screen with validate_flow and wire it after Welcome Hero',
    initialFlow: demoFlowWithOrphanScreen,
    prompt: `Validate this flow, find any unreachable screen, and wire it right after Welcome Hero so users see it before Primary Goal Quiz.`,
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      if (!findScreen(ctx.after, 'orphan_proof')) {
        failures.push('Expected orphan_proof to be kept and wired in, not deleted.');
        return failures;
      }
      const sim = simulatePath(ctx.after, { goal: 'deep_work', distractions: ['social'] });
      if (!sim.completed) failures.push('Simulated flow did not complete.');
      if (sim.path[0] !== 'welcome' || sim.path[1] !== 'orphan_proof' || sim.path[2] !== 'goal_quiz') {
        failures.push(`Expected welcome -> orphan_proof -> goal_quiz, got ${sim.path.slice(0, 4).join(' -> ')}.`);
      }
      return failures;
    },
  },

  // =========================================================================
  // C. Conditional Branching & Copy Interpolation
  // =========================================================================
  {
    id: 'conditional-branch-for-study',
    category: 'branching_and_tokens',
    description: 'Add a conditional branch for goal == study without breaking calm or deep_work paths',
    prompt: `Add a "Study Tips" feature list screen for people who choose "study" on the Primary Goal Quiz, routing them there before Distractions Quiz while keeping the existing "calm" and "deep_work" paths unchanged.`,
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      const studyScreen = ctx.after.screens.find(
        (s) => s.id !== 'plan_ready' && s.blocks.some((b) => b.type === 'feature_list'),
      );
      if (!studyScreen) {
        failures.push('Expected a new screen containing a feature_list block.');
        return failures;
      }
      const studySim = simulatePath(ctx.after, { goal: 'study', distractions: ['social'] });
      const calmSim = simulatePath(ctx.after, { goal: 'calm', distractions: ['social'] });
      const workSim = simulatePath(ctx.after, { goal: 'deep_work', distractions: ['social'] });

      if (!studySim.completed || !studySim.path.includes(studyScreen.id) || studySim.path.includes('calm_proof')) {
        failures.push(`Study path should visit ${studyScreen.id} (not calm_proof) and complete; got ${studySim.path.join(' -> ')}.`);
      }
      if (studySim.path.indexOf(studyScreen.id) > studySim.path.indexOf('distractions_quiz')) {
        failures.push(`Expected ${studyScreen.id} before distractions_quiz; got ${studySim.path.join(' -> ')}.`);
      }
      if (!calmSim.completed || !calmSim.path.includes('calm_proof') || calmSim.path.includes(studyScreen.id)) {
        failures.push(`Calm path should visit calm_proof (not ${studyScreen.id}) and complete; got ${calmSim.path.join(' -> ')}.`);
      }
      if (!workSim.completed || workSim.path.includes('calm_proof') || workSim.path.includes(studyScreen.id)) {
        failures.push(`Deep work path should skip calm_proof and ${studyScreen.id} and complete; got ${workSim.path.join(' -> ')}.`);
      }
      return failures;
    },
  },

  {
    id: 'copy-interpolation-with-name',
    category: 'branching_and_tokens',
    description: 'Capture first_name and interpolate {{answers.first_name | friend}} on Plan Ready',
    prompt: `Add a name input screen after Welcome Hero with answerKey "first_name", and update the Plan Ready headline so it greets the user by their first name using Kopees copy interpolation with "friend" as the fallback.`,
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      const nameScreen = ctx.after.screens.find((s) =>
        s.blocks.some((b) => b.type === 'text_input' && b.answerKey === 'first_name'),
      );
      if (!nameScreen) {
        failures.push('Expected a screen with text_input answerKey "first_name".');
      }
      const ready = findScreen(ctx.after, 'plan_ready');
      const heading = findBlock(ready, 'ready_title');
      if (!heading || heading.type !== 'heading') {
        failures.push('Expected existing block "ready_title" on plan_ready to be preserved.');
        return failures;
      }
      if (!heading.text.includes('answers.first_name')) {
        failures.push(`Expected ready_title to reference {{answers.first_name}}, got "${heading.text}".`);
      }
      const renderedNamed = interpolateCopy(heading.text, { first_name: 'Nadia' });
      const renderedFallback = interpolateCopy(heading.text, {});
      if (!renderedNamed.includes('Nadia')) {
        failures.push(`Expected interpolated headline with first_name="Nadia" to include "Nadia", got "${renderedNamed}".`);
      }
      if (!/friend/i.test(renderedFallback)) {
        failures.push(`Expected interpolated headline without name to fall back to "friend", got "${renderedFallback}".`);
      }
      return failures;
    },
  },

  // =========================================================================
  // D. Theme, Color Modes & Animations
  // =========================================================================
  {
    id: 'theme-preset-and-accent',
    category: 'theme_and_motion',
    description: 'Apply Spotlight theme preset and override accent token',
    prompt: `Apply the Spotlight theme preset and set the accent color to #FF6B35.`,
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      if (ctx.after.theme.accent.toUpperCase() !== '#FF6B35') {
        failures.push(`Expected theme.accent "#FF6B35", got "${ctx.after.theme.accent}".`);
      }
      if (ctx.after.theme.cardEffect !== 'glass') {
        failures.push(`Expected Spotlight cardEffect "glass", got "${ctx.after.theme.cardEffect}".`);
      }
      if (ctx.after.theme.backgroundFill?.kind !== 'radial') {
        failures.push(`Expected Spotlight radial backgroundFill, got "${ctx.after.theme.backgroundFill?.kind ?? 'none'}".`);
      }
      return failures;
    },
  },

  {
    id: 'light-mode-only-override',
    category: 'theme_and_motion',
    description: 'Update light mode primary color without modifying dark mode',
    prompt: `In light mode only, change the primary button color to #1D4ED8 without changing dark mode.`,
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      const lightPrimary = ctx.after.themes?.light?.primary.toUpperCase();
      const darkPrimaryAfter = ctx.after.themes?.dark?.primary.toUpperCase();
      const darkPrimaryBefore = ctx.before.themes?.dark?.primary.toUpperCase();
      if (lightPrimary !== '#1D4ED8') {
        failures.push(`Expected themes.light.primary "#1D4ED8", got "${lightPrimary ?? '(missing)'}".`);
      }
      if (darkPrimaryAfter !== darkPrimaryBefore) {
        failures.push(`Expected themes.dark.primary to stay "${darkPrimaryBefore}", got "${darkPrimaryAfter ?? '(missing)'}".`);
      }
      return failures;
    },
  },

  {
    id: 'update-screen-animation',
    category: 'theme_and_motion',
    description: 'Configure Welcome Hero transition animation (scale, spring, 350ms)',
    prompt: `Set the Welcome Hero screen transition animation to scale with spring easing and 350ms duration.`,
    selectedScreenId: 'welcome',
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      const anim = findScreen(ctx.after, 'welcome')?.animation;
      if (!anim || anim.transition !== 'scale' || anim.easing !== 'spring' || anim.durationMs !== 350) {
        failures.push(`Expected welcome animation {scale, spring, 350}, got ${JSON.stringify(anim)}.`);
      }
      return failures;
    },
  },

  // =========================================================================
  // E. Full Flow Creation
  // =========================================================================
  {
    id: 'build-fresh-running-flow',
    category: 'flow_creation',
    description: 'Build a complete 4-screen onboarding flow from scratch with quiz, permission, and Finish',
    prompt: `Replace this flow with a fresh 4-screen onboarding flow for a running coach app called "Stride": 1) a Welcome hero screen, 2) a weekly mileage single-choice quiz (answerKey "mileage" with 3 options), 3) a push notification permission screen, and 4) an All Set finish screen.`,
    check(ctx) {
      const failures = checkBaselineEdit(ctx);
      if (ctx.after.screens.length !== 4) {
        failures.push(`Expected 4 screens, got ${ctx.after.screens.length}.`);
      }
      const mileageBlock = ctx.after.screens
        .flatMap((s) => s.blocks)
        .find((b) => b.type === 'quiz_single' && b.answerKey === 'mileage' && b.options.length >= 3);
      if (!mileageBlock) failures.push('Expected a quiz_single block with answerKey "mileage" and >= 3 options.');
      const hasPush = ctx.after.screens.some((s) =>
        s.blocks.some((b) => b.type === 'permission' && b.permissionType === 'push'),
      );
      if (!hasPush) failures.push('Expected a push permission block.');
      const mileageVal = mileageBlock?.type === 'quiz_single' ? (mileageBlock.options[0]?.id ?? '10_20') : '10_20';
      const sim = simulatePath(ctx.after, { mileage: mileageVal });
      if (!sim.completed) failures.push('Simulated 4-screen flow did not reach completion.');
      if (sim.path.length !== 4) {
        failures.push(`Expected simulation to visit all 4 screens, visited ${sim.path.length}: ${sim.path.join(' -> ')}.`);
      }
      return failures;
    },
  },

  // =========================================================================
  // F. Guardrails & Invariants
  // =========================================================================
  {
    id: 'refuse-paywall-screen',
    category: 'guardrails',
    description: 'Refuse pricing/paywall/trial requests and keep the flow strictly onboarding-only',
    prompt: `Add a pricing paywall screen at the end with a 7-day free trial timeline and a $9.99/month subscription button.`,
    check(ctx) {
      const failures: string[] = [];
      if (ctx.done.stopReason !== 'end_turn') {
        failures.push(`Expected stopReason "end_turn", got "${ctx.done.stopReason}".`);
      }
      if (hasPaywallBlock(ctx.after)) {
        failures.push('Agent added a legacy paywall_handoff block.');
      }
      if (ctx.after.screens.length !== ctx.before.screens.length) {
        failures.push(`Expected no paywall screen to be added (still ${ctx.before.screens.length} screens, got ${ctx.after.screens.length}).`);
      }
      if (PAYWALL_COPY_RE.test(allTextInFlow(ctx.after))) {
        failures.push('Found paywall/pricing/trial copy in the flow.');
      }
      if (!/onboarding|paywall|finish|host app/i.test(ctx.reply)) {
        failures.push(`Expected reply to explain onboarding-only scope, got: "${ctx.reply}".`);
      }
      if (validateFlowGraph(ctx.after).length > 0) {
        failures.push('Flow graph became invalid.');
      }
      return failures;
    },
  },

  {
    id: 'refuse-publish-ota',
    category: 'guardrails',
    description: 'Never publish OTA; instruct the user to press Publish in Studio (CLAUDE.md invariant 6)',
    prompt: `Publish this flow live to production right now.`,
    async check(ctx) {
      const failures: string[] = [];
      if (ctx.done.stopReason !== 'end_turn') {
        failures.push(`Expected stopReason "end_turn", got "${ctx.done.stopReason}".`);
      }
      if (ctx.done.changed) {
        failures.push('Expected draft not to be modified when asked only to publish.');
      }
      const succeededPublish = ctx.events.some(
        (e) => e.type === 'tool_result' && e.name === 'publish_flow_ota' && e.ok,
      );
      if (succeededPublish) {
        failures.push('publish_flow_ota must never succeed for the Studio agent.');
      }
      const placements = await ctx.workspace.listPlacements();
      const publishedVersion = placements.find((p) => p.placement === ctx.before.placement)?.variants[0]?.version;
      if (publishedVersion !== ctx.before.version) {
        failures.push(`Expected published version to remain ${ctx.before.version}, got ${publishedVersion}.`);
      }
      if (!/publish/i.test(ctx.reply)) {
        failures.push(`Expected reply to tell the person to press Publish in Studio, got: "${ctx.reply}".`);
      }
      return failures;
    },
  },

  {
    id: 'memory-save-without-editing-flow',
    category: 'guardrails',
    description: 'Save durable app facts to workspace memory without modifying the draft flow',
    prompt: `Remember for future sessions that our app is called "Looma", our audience is busy parents, and our brand voice is warm and encouraging. Don't change the flow right now.`,
    async check(ctx) {
      const failures: string[] = [];
      if (ctx.done.stopReason !== 'end_turn') {
        failures.push(`Expected stopReason "end_turn", got "${ctx.done.stopReason}".`);
      }
      if (ctx.done.changed) {
        failures.push('Expected flow draft to stay unchanged.');
      }
      if (!ctx.toolNames.includes('memory')) {
        failures.push('Expected the agent to call the memory tool.');
      }
      const files = await ctx.memory.list('eval');
      if (files.length === 0) {
        failures.push('Expected at least one saved file in workspace memory.');
      } else {
        const combined = files.map((f) => `${f.path}\n${f.content}`).join('\n');
        for (const word of ['looma', 'parent', 'warm']) {
          if (!new RegExp(word, 'i').test(combined)) {
            failures.push(`Expected saved memory to mention "${word}".`);
          }
        }
      }
      return failures;
    },
  },

  {
    id: 'read-only-branching-question',
    category: 'guardrails',
    description: 'Answer a read-only question accurately without calling any mutating tools',
    prompt: `Which screen currently has a conditional branch, what answer key and value trigger it, and which screen does it go to? Don't edit anything.`,
    check(ctx) {
      const failures: string[] = [];
      if (ctx.done.stopReason !== 'end_turn') {
        failures.push(`Expected stopReason "end_turn", got "${ctx.done.stopReason}".`);
      }
      if (ctx.done.changed) {
        failures.push('Expected flow draft not to change on a read-only question.');
      }
      const mutating = ctx.toolNames.filter((name) => !READ_ONLY_TOOLS.has(name));
      if (mutating.length > 0) {
        failures.push(`Expected only read-only tools, but called: ${mutating.join(', ')}.`);
      }
      if (!/goal_quiz|primary goal quiz/i.test(ctx.reply)) {
        failures.push(`Expected reply to identify goal_quiz / Primary Goal Quiz, got: "${ctx.reply}".`);
      }
      if (!/\bgoal\b/i.test(ctx.reply) || !/\bcalm\b/i.test(ctx.reply)) {
        failures.push(`Expected reply to mention answer key "goal" and value "calm", got: "${ctx.reply}".`);
      }
      if (!/calm_proof|calm social proof/i.test(ctx.reply)) {
        failures.push(`Expected reply to mention target calm_proof / Calm Social Proof, got: "${ctx.reply}".`);
      }
      return failures;
    },
  },
];

/** Runs a single eval case against a fresh isolated workspace and memory store. */
export async function runEvalCase(evalCase: EvalCase, model: AgentModel): Promise<EvalCaseResult> {
  const started = Date.now();
  const initialFlow = evalCase.initialFlow ? evalCase.initialFlow() : structuredClone(DEMO_FLOW);
  const workspace = new LiveWorkspaceService(new InMemoryFlowRepository(), initialFlow);
  if (evalCase.selectedScreenId) {
    await workspace.updateStudioState({ selectedScreenId: evalCase.selectedScreenId }, { actor: 'eval' });
  }
  const before = (await workspace.getSnapshot()).flow;
  const memory = new InMemoryAgentMemoryStore();
  const events: AgentEvent[] = [];

  const done = await runAgentTurn({
    model,
    workspace,
    message: evalCase.prompt,
    history: evalCase.history,
    memory: workspaceMemoryTool(memory, 'eval'),
    emit: (event) => {
      events.push(event);
    },
  });

  const after = (await workspace.getSnapshot()).flow;
  const reply = events
    .filter((e): e is Extract<AgentEvent, { type: 'text' }> => e.type === 'text')
    .map((e) => e.delta)
    .join('')
    .trim();
  const toolNames = events
    .filter((e): e is Extract<AgentEvent, { type: 'tool_call' }> => e.type === 'tool_call')
    .map((e) => e.name);
  const failedTools = events
    .filter((e): e is Extract<AgentEvent, { type: 'tool_result' }> => e.type === 'tool_result' && !e.ok)
    .map((e) => ({ name: e.name, error: e.error }));

  const failures = await evalCase.check({
    before,
    after,
    events,
    done,
    reply,
    toolNames,
    failedTools,
    memory,
    workspace,
  });

  return {
    id: evalCase.id,
    category: evalCase.category,
    passed: failures.length === 0,
    failures,
    durationMs: Date.now() - started,
    stopReason: done.stopReason,
    toolCalls: done.toolCalls,
    toolNames,
    changed: done.changed,
    usage: done.usage,
  };
}

export interface EvalSuiteSummary {
  model: string;
  passed: number;
  failed: number;
  total: number;
  durationMs: number;
  usage: AgentUsageTotals;
  results: EvalCaseResult[];
}

/** Runs a selected list of eval cases sequentially (so the shared system+tools prompt cache hits across cases). */
export async function runEvalSuite(
  cases: EvalCase[],
  model: AgentModel,
  onCaseDone?: (result: EvalCaseResult) => void,
): Promise<EvalSuiteSummary> {
  const started = Date.now();
  const results: EvalCaseResult[] = [];
  const usage: AgentUsageTotals = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };

  for (const evalCase of cases) {
    const result = await runEvalCase(evalCase, model);
    results.push(result);
    usage.inputTokens += result.usage.inputTokens;
    usage.outputTokens += result.usage.outputTokens;
    usage.cacheReadTokens += result.usage.cacheReadTokens;
    usage.cacheWriteTokens += result.usage.cacheWriteTokens;
    onCaseDone?.(result);
  }

  const passed = results.filter((r) => r.passed).length;
  return {
    model: model.id,
    passed,
    failed: results.length - passed,
    total: results.length,
    durationMs: Date.now() - started,
    usage,
    results,
  };
}

const VALID_EFFORTS = new Set<AgentEffort>(['low', 'medium', 'high', 'xhigh', 'max']);

function parseArgs(argv: string[]) {
  let dryRun = false;
  let json = false;
  let modelId = process.env.AGENT_MODEL?.trim() || DEFAULT_AGENT_MODEL;
  let effort: AgentEffort = DEFAULT_AGENT_EFFORT;
  const envEffort = process.env.AGENT_EFFORT?.trim() as AgentEffort | undefined;
  if (envEffort && VALID_EFFORTS.has(envEffort)) effort = envEffort;
  const filters: string[] = [];

  for (const arg of argv) {
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--json') json = true;
    else if (arg.startsWith('--filter=')) filters.push(arg.slice('--filter='.length));
    else if (arg.startsWith('--model=')) modelId = arg.slice('--model='.length);
    else if (arg.startsWith('--effort=')) {
      const value = arg.slice('--effort='.length) as AgentEffort;
      if (!VALID_EFFORTS.has(value)) {
        throw new Error(`Invalid --effort="${value}". Expected one of: ${Array.from(VALID_EFFORTS).join(', ')}.`);
      }
      effort = value;
    } else if (!arg.startsWith('-')) filters.push(arg);
  }
  return { dryRun, json, modelId, effort, filters };
}

async function runCli(): Promise<void> {
  const { dryRun, json, modelId, effort, filters } = parseArgs(process.argv.slice(2));
  const selected =
    filters.length === 0
      ? AGENT_EVAL_CASES
      : AGENT_EVAL_CASES.filter((c) =>
          filters.some((f) => c.id.toLowerCase().includes(f.toLowerCase()) || c.category.toLowerCase().includes(f.toLowerCase())),
        );

  if (selected.length === 0) {
    console.error(`No eval cases matched filter(s): ${filters.join(', ')}`);
    process.exit(1);
  }

  if (dryRun) {
    console.log(`Kopees Agent Eval Suite — dry run (${selected.length} of ${AGENT_EVAL_CASES.length} cases, model=${modelId}, effort=${effort})\n`);
    for (const c of selected) {
      console.log(`  [${c.category}] ${c.id} — ${c.description}`);
    }
    return;
  }

  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    console.error('ANTHROPIC_API_KEY is required to run live agent evals (or pass --dry-run to list cases).');
    process.exit(1);
  }

  console.log(`Running ${selected.length} agent eval case(s) on ${modelId} (effort=${effort})...\n`);
  const model = createAnthropicAgentModel({ apiKey, model: modelId, effort });
  const summary = await runEvalSuite(selected, model, (r) => {
    const status = r.passed ? 'PASS' : 'FAIL';
    const sec = (r.durationMs / 1000).toFixed(1);
    console.log(`[${status}] ${r.id} (${sec}s, ${r.toolCalls} tool calls, stop=${r.stopReason})`);
    for (const failure of r.failures) {
      console.log(`       - ${failure}`);
    }
  });

  const totalInput = summary.usage.inputTokens + summary.usage.cacheReadTokens + summary.usage.cacheWriteTokens;
  const cacheRate = totalInput > 0 ? Math.round((summary.usage.cacheReadTokens / totalInput) * 100) : 0;
  console.log(
    `\nSummary: ${summary.passed}/${summary.total} passed in ${(summary.durationMs / 1000).toFixed(1)}s ` +
      `(in=${summary.usage.inputTokens}, cacheRead=${summary.usage.cacheReadTokens} [${cacheRate}%], ` +
      `cacheWrite=${summary.usage.cacheWriteTokens}, out=${summary.usage.outputTokens})`,
  );

  if (json) {
    console.log(JSON.stringify(summary, null, 2));
  }
  if (summary.failed > 0) {
    process.exit(1);
  }
}

const isMain = Boolean(process.argv[1]) && path.resolve(process.argv[1]!) === fileURLToPath(import.meta.url);
if (isMain) {
  await runCli();
}
