/** Results worked out from answers, such as a BMI or a quiz score. The native SDKs copy this file step by step. */
import type { AnswerMap, AnswerValue } from './engine.js';
import { pickerValue } from './picker.js';
import type { Calculation, Condition, Flow, Screen } from './schema.js';

/** A result is used like an answer with this in front of its key: `{{calc.bmi | your BMI}}`. */
export const RESULT_PREFIX = 'calc.';
export const FORMULA_FUNCTIONS = ['min', 'max', 'round', 'abs'] as const;

/** Looks up a name in a formula. Undefined when there's no number for it (yet). */
type Lookup = (name: string) => number | undefined;

/** A number, or text a person typed as one ("72" or "72,5"). */
export function numberOf(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return /^[+-]?[0-9]{1,15}([.,][0-9]{1,15})?$/.test(text) ? Number(text.replace(',', '.')) : undefined;
}

class FormulaError extends Error {}

const TOKEN = /\s*(?:([0-9]+(?:\.[0-9]+)?)|([A-Za-z_][A-Za-z0-9_]*)|\[([^[\]]+)\]|([-+*/^(),]))/y;
type Token = { number: number } | { name: string } | { sign: string };

function tokensOf(formula: string): Token[] {
  const tokens: Token[] = [];
  const text = formula.trim();
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const at = TOKEN.lastIndex;
    const match = TOKEN.exec(text);
    if (!match) throw new FormulaError(`can't read “${text.slice(at).trim().slice(0, 12)}”`);
    const [, number, name, quoted, sign] = match;
    if (number) tokens.push({ number: Number(number) });
    else if (sign) tokens.push({ sign });
    else tokens.push({ name: (name ?? quoted ?? '').trim() });
  }
  return tokens;
}

/** Works out a formula. NaN when a name has no number. Throws a FormulaError when it isn't a formula. */
function run(formula: string, lookup: Lookup): number {
  const tokens = tokensOf(formula);
  let at = 0;
  const isSign = (sign: string) => {
    const token = tokens[at];
    return token !== undefined && 'sign' in token && token.sign === sign;
  };
  const take = (sign: string) => {
    if (!isSign(sign)) return false;
    at += 1;
    return true;
  };
  const need = (sign: string) => {
    if (!take(sign)) throw new FormulaError(`needs a “${sign}”`);
  };

  const sum = (): number => {
    let value = product();
    for (;;) {
      if (take('+')) value += product();
      else if (take('-')) value -= product();
      else return value;
    }
  };
  const product = (): number => {
    let value = signed();
    for (;;) {
      if (take('*')) value *= signed();
      else if (take('/')) value /= signed();
      else return value;
    }
  };
  const signed = (): number => (take('-') ? -signed() : power());
  const power = (): number => {
    const base = single();
    return take('^') ? base ** signed() : base;
  };
  const single = (): number => {
    if (take('(')) {
      const value = sum();
      need(')');
      return value;
    }
    const token = tokens[at];
    if (!token) throw new FormulaError('stops too early');
    if ('sign' in token) throw new FormulaError(`has a “${token.sign}” in the wrong place`);
    at += 1;
    if ('number' in token) return token.number;
    if (!isSign('(')) return lookup(token.name) ?? NaN;
    need('(');
    const values = [sum()];
    while (take(',')) values.push(sum());
    need(')');
    return call(token.name, values);
  };

  const value = sum();
  if (at < tokens.length) throw new FormulaError('has something left at the end');
  return value;
}

function call(name: string, values: number[]): number {
  const first = values[0] ?? NaN;
  if (name === 'min' || name === 'max') {
    if (values.some(Number.isNaN)) return NaN;
    return values.reduce((a, b) => ((name === 'min' ? b < a : b > a) ? b : a));
  }
  if (name !== 'round' && name !== 'abs') throw new FormulaError(`uses “${name}”, which isn't one of ${FORMULA_FUNCTIONS.join(', ')}`);
  if (values.length > 1) throw new FormulaError(`gives “${name}” more than one value`);
  return name === 'abs' ? Math.abs(first) : Math.floor(first + 0.5);
}

/** The number an answer counts for: its points, its own number, or 1 and 0 for a switch. */
function countsFor(answer: AnswerValue, points: Record<string, number> | undefined): number | undefined {
  if (answer === undefined || answer === null) return undefined;
  if (points) return [answer].flat().reduce<number>((total, id) => total + (points[String(id)] ?? 0), 0);
  if (typeof answer === 'boolean') return answer ? 1 : 0;
  return numberOf(answer);
}

/** The answers, with the number a picker shows for each one the person left as it was. */
export function withPickedNumbers(screen: Screen | undefined, answers: AnswerMap): AnswerMap {
  const picked: AnswerMap = {};
  for (const block of screen?.blocks ?? []) {
    if (block.type !== 'text_input' || !block.picker || typeof answers[block.answerKey] === 'number') continue;
    picked[block.answerKey] = pickerValue(block.picker, undefined);
  }
  return Object.keys(picked).length > 0 ? { ...answers, ...picked } : answers;
}

/**
 * The answers with the flow's results added, as `calc.<key>` and `calc.<key>.label`. A result is
 * left out while an answer it needs is missing. `screen` is the one a person is on, so its pickers count.
 */
export function withResults(flow: Flow, answers: AnswerMap, screen?: Screen): AnswerMap {
  if (!flow.calculations?.length) return answers;
  const given = withPickedNumbers(screen, answers);
  const all: AnswerMap = Object.fromEntries(Object.entries(answers).filter(([key]) => !key.startsWith(RESULT_PREFIX)));
  const switches = new Map<string, boolean>();
  for (const block of flow.screens.flatMap((s) => s.blocks)) {
    if (block.type === 'switch') switches.set(block.answerKey ?? block.id, block.defaultChecked);
  }
  const results = new Map<string, number>();
  for (const calculation of flow.calculations) {
    const lookup: Lookup = (name) => results.get(name) ?? countsFor(given[name] ?? switches.get(name), calculation.points?.[name]);
    let value: number;
    try {
      value = run(calculation.formula, lookup);
    } catch {
      continue;
    }
    const scale = 10 ** calculation.decimals;
    // Adding 0 turns -0 into 0.
    const rounded = Math.floor(value * scale + 0.5) / scale + 0;
    if (!Number.isFinite(rounded)) continue;
    results.set(calculation.key, rounded);
    all[RESULT_PREFIX + calculation.key] = rounded;
    const label = calculation.labels?.find((l) => l.below === undefined || rounded < l.below)?.text;
    if (label) all[`${RESULT_PREFIX}${calculation.key}.label`] = label;
  }
  return all;
}

/** Whether a rule asks for a range of numbers: from `atLeast` up to, but not including, `below`. */
export function isRange(condition: Condition): boolean {
  return condition.atLeast !== undefined || condition.below !== undefined;
}

export function inRange(condition: Condition, actual: unknown): boolean {
  const number = numberOf(actual);
  if (number === undefined) return false;
  return number >= (condition.atLeast ?? -Infinity) && number < (condition.below ?? Infinity);
}

/** The names a formula uses, or what's wrong with it. */
export function readFormula(formula: string): { names: string[]; problem?: string } {
  const names = new Set<string>();
  try {
    run(formula, (name) => {
      names.add(name);
      return 1;
    });
    return { names: [...names] };
  } catch (error) {
    if (!(error instanceof FormulaError)) throw error;
    return { names: [...names], problem: error.message };
  }
}

function sourcesOf(flow: Flow): Map<string, Set<string> | 'number'> {
  const sources = new Map<string, Set<string> | 'number'>();
  for (const block of flow.screens.flatMap((s) => s.blocks)) {
    if (block.type === 'quiz_single' || block.type === 'quiz_multi') {
      const known = sources.get(block.answerKey);
      sources.set(block.answerKey, new Set([...(known instanceof Set ? known : []), ...block.options.map((o) => o.id)]));
    } else if (block.type === 'text_input') sources.set(block.answerKey, 'number');
    else if (block.type === 'switch') sources.set(block.answerKey ?? block.id, 'number');
  }
  return sources;
}

/** What is wrong with a flow's calculations and the rules that use them, in words for Studio and the agent. */
export function calculationProblems(flow: Flow): Array<{ message: string; screenId?: string }> {
  const problems: Array<{ message: string; screenId?: string }> = [];
  const sources = sourcesOf(flow);
  const hasCustom = flow.screens.some((s) => s.blocks.some((b) => b.type === 'custom'));
  const done = new Set<string>();
  for (const { key, formula, points = {} } of flow.calculations ?? []) {
    const say = (what: string) => problems.push({ message: `The calculation “${key}” ${what}.` });
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) say('needs a name with only letters, numbers and underscores');
    if (done.has(key)) say('is there twice');
    else if (sources.has(key)) say('has the same name as an answer');
    const { names, problem } = readFormula(formula);
    if (problem) say(problem);
    for (const name of names) {
      const source = sources.get(name);
      if (done.has(name)) continue;
      if (name === key || flow.calculations?.some((c) => c.key === name)) say(`uses “${name}” before it is worked out`);
      else if (!source) {
        if (!hasCustom) say(`uses “${name}”, which no question asks for`);
      } else if (source !== 'number' && !points[name]) say(`needs points for the options of “${name}”`);
    }
    for (const [name, each] of Object.entries(points)) {
      const source = sources.get(name);
      if (!names.includes(name)) say(`has points for “${name}”, which its formula doesn't use`);
      if (!(source instanceof Set)) continue;
      const wrong = Object.keys(each).filter((id) => !source.has(id));
      if (wrong.length > 0) say(`has points for “${wrong.join('”, “')}”, which “${name}” doesn't have as an option`);
    }
    done.add(key);
  }
  for (const screen of flow.screens) {
    for (const { when } of screen.next) {
      if (!when) continue;
      if (when.atLeast !== undefined && when.below !== undefined && when.atLeast >= when.below) {
        problems.push({ screenId: screen.id, message: `A rule on “${screen.name}” asks for a number from ${when.atLeast} to below ${when.below}, which no number is.` });
      }
      if (!when.key.startsWith(RESULT_PREFIX)) continue;
      const key = when.key.slice(RESULT_PREFIX.length).replace(/\.label$/, '');
      if (!done.has(key)) problems.push({ screenId: screen.id, message: `A rule on “${screen.name}” uses the calculation “${key}”, which doesn't exist.` });
    }
  }
  return problems;
}
