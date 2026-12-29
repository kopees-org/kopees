import {
  COMPLETE_TARGET,
  getScreenOutgoingTransitions,
  interpolateCopy,
  pickerValue,
  readFormula,
  resolveScreenForMode,
  withResults,
  type AnswerMap,
  type Block,
  type Flow,
  type Screen,
} from '@kopees/core';
import { sdkSetup, type Sdk } from './sdkSetup';

/** What an app gets back from a flow: every answer it can hold, worked out from the flow itself. */
export type AnswerKind = 'choice' | 'choices' | 'text' | 'number' | 'boolean';

export interface AnswerField {
  key: string;
  /** More than one only when questions of different kinds share a key. */
  kinds: AnswerKind[];
  /** The question, or the element's label, as people see it. */
  question?: string;
  options: Array<{ id: string; label: string }>;
  range?: { min: number; max: number; step: number; unit: string };
  /** What a switch shows until someone touches it. Its key is missing until then. */
  untouched?: boolean;
  /** The formula of a result the flow works out, instead of a question. */
  formula?: string;
  /** Nobody can finish the flow without it. */
  always: boolean;
  example: string | string[] | number | boolean;
  askedOn: Array<{ screenId: string; screenName: string; blockId: string }>;
}

export interface FlowOutput {
  fields: AnswerField[];
  /** What the app gets, with every answer filled in. */
  example: FlowResult;
  /** The app's own screens in this flow. They can add answers Studio doesn't know about. */
  ownScreens: string[];
  asksPermission: boolean;
}

export interface FlowResult {
  answers: AnswerMap;
  flowId: string;
  variantId: string;
}

const MODES = ['light', 'dark'] as const;

/** A block as people in light mode and in dark mode get it. A question can differ between the two. */
const versionsOf = (screen: Screen, blockId: string): Block[] =>
  MODES.flatMap((mode) => resolveScreenForMode(screen, mode).blocks.filter((b) => b.id === blockId));

/** The key and kind of the answer a block saves, if it saves one. */
function answerOf(block: Block): { key: string; kind: AnswerKind } | null {
  switch (block.type) {
    case 'quiz_single':
      return { key: block.answerKey, kind: 'choice' };
    case 'quiz_multi':
      return { key: block.answerKey, kind: 'choices' };
    case 'text_input':
      return { key: block.answerKey, kind: block.picker ? 'number' : 'text' };
    case 'switch':
      return block.action === 'toggle_theme' ? null : { key: block.answerKey ?? block.id, kind: 'boolean' };
    default:
      return null;
  }
}

/** Where a screen can lead. Targets that don't exist end the flow, as in the engine. */
function targetsOf(flow: Flow, screen: Screen): string[] {
  const known = new Set(flow.screens.map((s) => s.id));
  const targets = getScreenOutgoingTransitions(flow, screen).map((t) => (known.has(t.target) ? t.target : COMPLETE_TARGET));
  return targets.length > 0 ? targets : [COMPLETE_TARGET];
}

const hasAction = (block: Block, ...actions: string[]) => (block.type === 'button' || block.type === 'icon') && actions.includes(block.action);

/** Whether tapping something on this screen moves on without checking that `key` was answered. */
function canSkipPast(screen: Screen, key: string): boolean {
  return (
    screen.skipAllowed ||
    screen.blocks.some(
      (b) =>
        hasAction(b, 'next', 'skip', 'permission') ||
        b.type === 'permission' ||
        b.type === 'custom' ||
        (b.type === 'loader' && b.autoAdvance) ||
        (b.type === 'switch' && b.action === 'permission') ||
        (b.type === 'quiz_single' && b.autoAdvance && b.answerKey !== key),
    )
  );
}

/** Whether everyone who leaves this screen for the next one has answered `key`. */
function guarantees(screen: Screen, key: string): boolean {
  return MODES.every((mode) => {
    const shown = resolveScreenForMode(screen, mode);
    const asking = shown.blocks.filter((b) => answerOf(b)?.key === key);
    // A picker left alone still answers with the number it shows.
    if (asking.some((b) => b.type === 'text_input' && b.picker)) return true;
    const required = asking.some(
      (b) => ((b.type === 'quiz_single' || b.type === 'text_input') && b.required) || (b.type === 'quiz_multi' && b.minSelect > 0),
    );
    return required && !canSkipPast(shown, key);
  });
}

function reachable(flow: Flow): Set<string> {
  const byId = new Map(flow.screens.map((s) => [s.id, s]));
  const seen = new Set<string>();
  const queue = [flow.entryScreenId];
  while (queue.length > 0) {
    const screen = byId.get(queue.pop()!);
    if (!screen || seen.has(screen.id)) continue;
    seen.add(screen.id);
    queue.push(...targetsOf(flow, screen));
  }
  return seen;
}

/** Whether some way through the flow ends without an answer for `key`. */
function canFinishWithout(flow: Flow, key: string): boolean {
  const byId = new Map(flow.screens.map((s) => [s.id, s]));
  const seen = new Set<string>();
  const queue = [flow.entryScreenId];
  while (queue.length > 0) {
    const id = queue.pop()!;
    const screen = byId.get(id);
    if (!screen) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    // "Finish now" ends the flow as it stands.
    if (MODES.some((mode) => resolveScreenForMode(screen, mode).blocks.some((b) => hasAction(b, 'complete')))) return true;
    if (!guarantees(screen, key)) queue.push(...targetsOf(flow, screen));
  }
  return false;
}

function exampleText(key: string): string {
  if (/e-?mail/i.test(key)) return 'alex@example.com';
  if (/name/i.test(key)) return 'Alex';
  return 'What they typed';
}

function exampleOf(block: Block): AnswerField['example'] {
  switch (block.type) {
    case 'quiz_single':
      return block.options[0]!.id;
    case 'quiz_multi': {
      const count = Math.max(1, block.minSelect, Math.min(2, block.maxSelect ?? 2));
      return block.options.slice(0, count).map((o) => o.id);
    }
    case 'text_input':
      return block.picker ? pickerValue(block.picker, undefined) : exampleText(block.answerKey);
    default:
      return true;
  }
}

function questionOf(block: Block, screen: Screen): string | undefined {
  const own =
    block.type === 'quiz_single' || block.type === 'quiz_multi' ? block.question : block.type === 'text_input' || block.type === 'switch' ? block.label : undefined;
  const heading = screen.blocks.find((b) => b.type === 'heading');
  const text = own?.trim() ? own : heading?.type === 'heading' ? heading.text : '';
  // "Nice to meet you, {{answers.name | friend}}" reads as it does before anyone answers.
  return interpolateCopy(text, {}).trim() || undefined;
}

export function flowOutput(flow: Flow): FlowOutput {
  const shown = reachable(flow);
  const fields = new Map<string, AnswerField>();
  const ownScreens = new Set<string>();
  let asksPermission = false;

  for (const screen of flow.screens.filter((s) => shown.has(s.id))) {
    for (const { id } of screen.blocks) {
      for (const block of versionsOf(screen, id)) {
        if (block.type === 'custom') ownScreens.add(block.componentName);
        if (block.type === 'permission' || hasAction(block, 'permission') || (block.type === 'switch' && block.action === 'permission')) asksPermission = true;
        const answer = answerOf(block);
        if (!answer) continue;

        let field = fields.get(answer.key);
        if (!field) {
          field = { key: answer.key, kinds: [], question: questionOf(block, screen), options: [], always: false, example: exampleOf(block), askedOn: [] };
          fields.set(answer.key, field);
        }
        if (!field.kinds.includes(answer.kind)) field.kinds.push(answer.kind);
        if (!field.askedOn.some((a) => a.blockId === id && a.screenId === screen.id)) {
          field.askedOn.push({ screenId: screen.id, screenName: screen.name, blockId: id });
        }
        if (block.type === 'quiz_single' || block.type === 'quiz_multi') {
          for (const { id: optionId, label } of block.options) {
            if (!field.options.some((o) => o.id === optionId)) field.options.push({ id: optionId, label });
          }
        }
        if (block.type === 'text_input' && block.picker) {
          const { min, max, step, unit } = block.picker;
          const known = field.range;
          field.range = known
            ? { min: Math.min(known.min, min), max: Math.max(known.max, max), step: Math.min(known.step, step), unit: known.unit }
            : { min: Math.min(min, max), max: Math.max(min, max), step, unit };
        }
        if (block.type === 'switch') field.untouched ??= block.defaultChecked;
      }
    }
  }

  const list = [...fields.values()].map((field) => ({ ...field, always: !canFinishWithout(flow, field.key) }));
  const answers = withResults(flow, Object.fromEntries(list.map((f) => [f.key, f.example])));
  for (const { key, formula, labels } of flow.calculations ?? []) {
    const names = readFormula(formula).names;
    const from = names.length > 0 ? `Worked out from ${names.join(', ')}` : 'Worked out by the flow';
    const own = `calc.${key}`;
    if (answers[own] === undefined) continue;
    list.push({ key: own, kinds: ['number'], question: from, formula, options: [], always: false, example: answers[own], askedOn: [] });
    const words = answers[`${own}.label`];
    if (words === undefined || !labels) continue;
    const options = [...new Set(labels.map((l) => l.text))].map((text) => ({ id: text, label: text }));
    list.push({ key: `${own}.label`, kinds: ['choice'], question: `The words for ${own}`, options, formula, always: false, example: words, askedOn: [] });
  }
  return {
    fields: list,
    example: { answers, flowId: flow.id, variantId: flow.variantId },
    ownScreens: [...ownScreens],
    asksPermission,
  };
}

/** JSON with each list of ids on one line, which is easier to scan. */
export const resultJson = (result: FlowResult): string =>
  JSON.stringify(result, null, 2).replace(/\[\n([^\]{}]*?)\n\s*\]/g, (_, items: string) => `[${items.split('\n').map((i) => i.trim()).join(' ')}]`);

const KIND_LABEL: Record<AnswerKind, string> = { choice: 'text', choices: 'list of texts', text: 'text', number: 'number', boolean: 'true or false' };

export const typeLabel = (field: AnswerField): string => [...new Set(field.kinds.map((k) => KIND_LABEL[k]))].join(' or ');

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** What a value can be, in words: the option ids, a range, or how a switch starts. */
export function valuesLabel(field: AnswerField): string {
  const parts: string[] = [];
  if (field.options.length > 0) parts.push(field.options.map((o) => o.id).join(', '));
  if (field.range) parts.push(`${field.range.min} to ${field.range.max}${field.range.unit ? ` ${field.range.unit}` : ''}`);
  if (field.kinds.includes('text')) parts.push('What they typed');
  if (field.untouched !== undefined) parts.push(`Missing until it's touched. It starts ${field.untouched ? 'on' : 'off'}`);
  return parts.join('. ');
}

// ── Code ─────────────────────────────────────────────────────────────────────

/** Words that can't name a variable in at least one of the languages. */
const RESERVED = new Set(
  'abstract as assert async await break case catch class const continue default defer deinit do dynamic else enum export extends extension external factory false final finally for fun func get guard if implements import in init inout interface internal is late let library mixin new nil null object on operator package part private protocol public repeat required rethrow return self set static struct subscript super switch sync this throw throws true try typealias typeof val var void when where while with yield result'.split(' '),
);

/** A variable name for each key: `sleep-goal` becomes `sleepGoal`. */
function variableNames(fields: AnswerField[]): Map<string, string> {
  const taken = new Set<string>();
  return new Map(
    fields.map(({ key }) => {
      const words = key.split(/[^A-Za-z0-9]+/).filter(Boolean);
      const joined = words.map((w, i) => (i === 0 ? w[0]!.toLowerCase() : w[0]!.toUpperCase()) + w.slice(1)).join('');
      const base = !joined || /^\d/.test(joined) || RESERVED.has(joined) ? `answer${joined.charAt(0).toUpperCase()}${joined.slice(1)}` : joined;
      let name = base;
      for (let n = 2; taken.has(name); n++) name = `${base}${n}`;
      taken.add(name);
      return [key, name];
    }),
  );
}

const quoted = (text: string) => JSON.stringify(text);
/** Kotlin and Dart read `$` in text as a variable. */
const quotedDollar = (text: string) =>
  `"${text.replace(/[\\"$]/g, '\\$&').replace(/[\u0000-\u001f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)}"`;

function tsType(field: AnswerField): string {
  const ids = field.options.map((o) => quoted(o.id)).join(' | ') || 'string';
  const types: Record<AnswerKind, string> = { choice: ids, choices: field.options.length > 1 ? `Array<${ids}>` : `${ids}[]`, text: 'string', number: 'number', boolean: 'boolean' };
  return field.kinds.map((k) => types[k]).join(' | ');
}

/** The comment above an answer: the question, and what a type can't say. */
function noteOf(field: AnswerField): string {
  const question = field.question ? oneLine(field.question) : '';
  const values = field.range || field.untouched !== undefined ? valuesLabel(field) : '';
  return [question, values].filter(Boolean).join(' · ');
}

function reactNativeCode(fields: AnswerField[]): string {
  const props = fields.flatMap((f) => {
    const note = noteOf(f).replace(/\*\//g, '* /');
    return [note && `  /** ${note} */`, `  ${/^[A-Za-z_$][\w$]*$/.test(f.key) ? f.key : quoted(f.key)}${f.always ? '' : '?'}: ${tsType(f)};`].filter(Boolean);
  });
  return ['type OnboardingAnswers = {', ...props, '};', '', '// In <OnboardingFlow>:', 'onComplete={(result) => {', '  const answers = result.answers as OnboardingAnswers;', '  saveAnswers(answers);', '}}'].join('\n');
}

/** One line per answer, with the question and its values above it. */
function readerLines(fields: AnswerField[], indent: string, line: (field: AnswerField, name: string) => string): string[] {
  const names = variableNames(fields);
  return fields.flatMap((f) => {
    const note = [noteOf(f), f.options.length > 0 && `One of: ${f.options.map((o) => oneLine(o.id)).join(', ')}`].filter(Boolean).join(' · ');
    return [...(note ? [`${indent}// ${f.kinds.includes('choices') ? note.replace('One of: ', 'Any of: ') : note}`] : []), indent + line(f, names.get(f.key)!)];
  });
}

/** The code that reads every answer in `onComplete`, for one SDK. Keys may be missing, so nothing here can crash. */
export function answersCode(sdk: Sdk, { fields }: Pick<FlowOutput, 'fields'>): string {
  if (sdk === 'react-native') return reactNativeCode(fields);
  // Questions of different kinds under one key: the app has to look at the value itself.
  const only = (f: AnswerField) => (f.kinds.length === 1 ? f.kinds[0]! : null);
  if (sdk === 'flutter') {
    const read: Record<AnswerKind, string> = {
      choice: 'final String value => value',
      text: 'final String value => value',
      choices: 'final List<Object?> value => value.whereType<String>().toList()',
      number: 'final num value => value',
      boolean: 'final bool value => value',
    };
    const lines = readerLines(fields, '  ', (f, name) => {
      const kind = only(f);
      const value = `result.answers[${quotedDollar(f.key)}]`;
      return kind ? `final ${name} = switch (${value}) { ${read[kind]}, _ => null };` : `final ${name} = ${value};`;
    });
    return ['onComplete: (result) {', ...lines, '},'].join('\n');
  }
  const ios = sdk === 'ios';
  const read: Record<AnswerKind, string> = { choice: '?.string', text: '?.string', choices: '?.strings', number: '?.number', boolean: ios ? '?.bool' : '?.boolean' };
  const lines = readerLines(fields, '    ', (f, name) => {
    const kind = only(f);
    return `${ios ? 'let' : 'val'} ${name} = result.answers[${ios ? quoted(f.key) : quotedDollar(f.key)}]${kind ? read[kind] : ''}`;
  });
  return [ios ? '{ result in' : 'onComplete = { result ->', ...lines, ios ? '}' : '},'].join('\n');
}

// ── For an AI agent ──────────────────────────────────────────────────────────

const SDK_NAMES: Record<Sdk, string> = { 'react-native': 'React Native', ios: 'iOS (Swift)', android: 'Android (Kotlin)', flutter: 'Flutter (Dart)' };
const CODE_LANGUAGE: Record<Sdk, string> = { 'react-native': 'tsx', ios: 'swift', android: 'kotlin', flutter: 'dart' };

const cell = (text: string) => oneLine(text).replace(/[\\|]/g, '\\$&');
const fenced = (language: string, code: string) => ['```' + language, code, '```'].join('\n');

/** Everything a coding agent needs to connect an app to this flow, as one Markdown text to paste. */
export function agentBrief(flow: Flow, output: FlowOutput, target: { sdk: Sdk; apiUrl: string; placement: string; key: string | null }): string {
  const { fields } = output;
  const setup = sdkSetup(target.sdk, target);
  const rows = fields.map((f) =>
    [
      `\`${cell(f.key)}\``,
      typeLabel(f),
      f.always ? 'always' : 'may be missing',
      cell(f.askedOn.map((a) => a.screenName).join(', ')),
      cell([f.question, f.options.map((o) => `\`${o.id}\` (${o.label})`).join(', '), f.options.length === 0 && valuesLabel(f)].filter(Boolean).join(' · ')),
    ].join(' | '),
  );
  const notes = [
    'Quiz answers are option ids, not the words people saw.',
    'The flow can change without an app release. Read every answer as optional, and accept keys and option ids that are not listed here.',
    'Closing onboarding early calls `onDismiss`, if the app passes it, and gives no answers.',
    fields.some((f) => f.kinds.includes('text')) && 'Kopees never receives typed text. The app only gets it here, so save it if you need it.',
    fields.some((f) => f.askedOn.length > 1) && 'When several questions share a key, the last answer wins.',
    output.asksPermission && 'Whether someone allowed a system permission is not in the answers. Ask the system for it.',
    output.ownScreens.length > 0 && `The app's own screens (${output.ownScreens.join(', ')}) can add more answers.`,
  ].filter((note) => note !== false);

  return [
    `# Kopees onboarding: ${oneLine(flow.name)}`,
    `Connect this app to the onboarding flow below, and save what people answer. This describes the flow in Kopees Studio as of version ${flow.version}. Apps get changes to it once they are published.`,
    '## What the app gets',
    'When someone finishes the flow, the SDK calls `onComplete` with this result. The example has every answer filled in.',
    fenced('json', resultJson(output.example)),
    '`flowId` and `variantId` say which flow the person saw. They can differ between people in an A/B test.',
    '## Answers',
    fields.length > 0
      ? ['| Key | Type | In the result | Asked on | Question and values |', '| --- | --- | --- | --- | --- |', ...rows.map((r) => `| ${r} |`)].join('\n')
      : 'This flow asks nothing, so `answers` is empty.',
    '## Good to know',
    notes.map((note) => `- ${note}`).join('\n'),
    `## Set up: ${SDK_NAMES[target.sdk]}`,
    ['1. Install:', '', fenced('', setup.install.code), ...(setup.install.note ? ['', setup.install.note] : [])].join('\n'),
    ...(setup.offline ? [['2. Save the live flow in the app:', '', fenced('bash', setup.offline.code), '', setup.offline.note].join('\n')] : []),
    [`${setup.offline ? 3 : 2}. Show the flow:`, '', fenced(CODE_LANGUAGE[target.sdk], setup.render.code)].join('\n'),
    ...(fields.length > 0 ? [[`${setup.offline ? 4 : 3}. Read the answers:`, '', fenced(CODE_LANGUAGE[target.sdk], answersCode(target.sdk, output))].join('\n')] : []),
    ...(target.key ? ['The publishable key is under Connect app in Kopees Studio.'] : []),
  ].join('\n\n') + '\n';
}
