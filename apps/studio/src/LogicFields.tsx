import React, { useId, useState } from 'react';
import { COMPLETE_TARGET, RESULT_PREFIX, calculationProblems, isRange, readFormula, type Calculation, type Condition, type Flow, type Screen, type TransitionRule } from '@kopees/core';
import { Choice, NumberField } from './LookFields';
import { IconPlus, IconTrash } from './icons';

export { InteractionFields, TiltFields } from './InteractionFields';

const OPERATORS: Array<[string, string]> = [['eq', 'equals'], ['neq', 'not equals'], ['contains', 'contains'], ['exists', 'exists'], ['range', 'in range']];

type Question = { key: string; options?: Array<{ id: string; label: string }> };

/** Every answer in the flow, once. Quiz questions have their options. */
function questionsOf(flow: Flow): Question[] {
  const questions = new Map<string, Question>();
  for (const block of flow.screens.flatMap((s) => s.blocks)) {
    if (block.type === 'quiz_single' || block.type === 'quiz_multi') {
      const known = questions.get(block.answerKey)?.options ?? [];
      questions.set(block.answerKey, { key: block.answerKey, options: [...known, ...block.options.filter((o) => !known.some((k) => k.id === o.id))] });
    } else if (block.type === 'text_input') questions.set(block.answerKey, { key: block.answerKey });
    else if (block.type === 'switch' && block.action !== 'toggle_theme') questions.set(block.answerKey ?? block.id, { key: block.answerKey ?? block.id });
  }
  return [...questions.values()];
}

/** A number that can also be left empty. */
function Limit({ label, value, onChange }: { label: string; value: number | undefined; onChange: (value: number | undefined) => void }) {
  return (
    <label className="fig-num-input">
      <span>{label}</span>
      <input
        type="number"
        step="any"
        aria-label={label}
        placeholder="any"
        value={value ?? ''}
        onChange={(e) => {
          if (!e.target.validity.badInput) onChange(e.target.value === '' ? undefined : Number(e.target.value));
        }}
      />
    </label>
  );
}

/** Words that can't be saved empty: the last ones stay until new ones are typed. */
function Words({ id, label, value, maxLength = 120, describedBy, onChange }: { id?: string; label?: string; value: string; maxLength?: number; describedBy?: string; onChange: (value: string) => void }) {
  const [empty, setEmpty] = useState(false);
  return (
    <input
      id={id}
      aria-label={label}
      aria-describedby={describedBy}
      autoComplete="off"
      spellCheck={!describedBy}
      maxLength={maxLength}
      value={empty ? '' : value}
      onChange={(e) => {
        setEmpty(e.target.value === '');
        if (e.target.value) onChange(e.target.value);
      }}
      onBlur={() => setEmpty(false)}
    />
  );
}

/** Where the flow goes after this screen, by answers and results. */
export function RuleFields({ flow, screen, onChange }: { flow: Flow; screen: Screen; onChange: (next: TransitionRule[]) => void }) {
  const keysId = useId();
  if (screen.next.length === 0) {
    return <div className="empty-card">Advances linearly to the next screen. Add a branch to route users conditionally.</div>;
  }
  const change = (index: number, rule: TransitionRule) => onChange(screen.next.map((r, i) => (i === index ? rule : r)));
  const keys = [...questionsOf(flow).map((q) => q.key), ...(flow.calculations ?? []).flatMap(({ key, labels }) => [RESULT_PREFIX + key, ...(labels?.length ? [`${RESULT_PREFIX}${key}.label`] : [])])];
  return (
    <>
      <datalist id={keysId}>{keys.map((key) => <option key={key} value={key} />)}</datalist>
      {screen.next.map((rule, idx) => {
        const { when } = rule;
        const range = when !== undefined && isRange(when);
        const setWhen = (next: Condition) => change(idx, { ...rule, when: next });
        return (
          <div key={idx} className="rule-card">
            <div className="rule-card-header">
              <span className="rule-badge">{when ? `Condition ${idx + 1}` : 'Default Next'}</span>
              <button type="button" className="icon-btn danger" aria-label={`Remove rule ${idx + 1}`} onClick={() => onChange(screen.next.filter((_, i) => i !== idx))}>
                <IconTrash size={13} />
              </button>
            </div>

            {when && (
              <div className="rule-cond-grid">
                <input aria-label={`Rule ${idx + 1} key`} autoComplete="off" spellCheck={false} list={keysId} placeholder="goal…" value={when.key} onChange={(e) => setWhen({ ...when, key: e.target.value })} />
                <select
                  aria-label={`Rule ${idx + 1} operator`}
                  value={range ? 'range' : when.op}
                  onChange={(e) => {
                    const op = e.target.value;
                    setWhen(op === 'range' ? { key: when.key, op: 'eq', atLeast: 0 } : { key: when.key, op: op as Condition['op'], value: when.value ?? '' });
                  }}
                >
                  {OPERATORS.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                </select>
                {!range && when.op !== 'exists' && (
                  <input aria-label={`Rule ${idx + 1} value`} autoComplete="off" spellCheck={false} placeholder="calm…" value={String(when.value ?? '')} onChange={(e) => setWhen({ ...when, value: e.target.value })} />
                )}
              </div>
            )}
            {when && range && (
              <div className="interaction-times">
                {/* A rule without either limit would turn into another kind of rule, so one always stays. */}
                <Limit label="From" value={when.atLeast} onChange={(atLeast) => (atLeast ?? when.below) !== undefined && setWhen({ ...when, atLeast })} />
                <Limit label="Below" value={when.below} onChange={(below) => (below ?? when.atLeast) !== undefined && setWhen({ ...when, below })} />
              </div>
            )}

            <Choice
              label="Navigate To"
              value={rule.target}
              options={[...flow.screens.filter((t) => t.id !== screen.id).map((t): [string, string] => [t.id, t.name]), [COMPLETE_TARGET, 'Finish']]}
              onChange={(target) => change(idx, { ...rule, target })}
            />
          </div>
        );
      })}
    </>
  );
}

function CalculationCard({ calculation, questions, others, onChange, onRemove }: { calculation: Calculation; questions: Question[]; others: string[]; onChange: (next: Calculation) => void; onRemove: () => void }) {
  const id = useId();
  const { key, formula, points = {}, labels = [] } = calculation;
  const { names } = readFormula(formula);
  const scored = questions.filter((q) => q.options && names.includes(q.key));
  const setLabel = (index: number, next: (typeof labels)[number]) => onChange({ ...calculation, labels: labels.map((l, i) => (i === index ? next : l)) });
  return (
    <div className="rule-card" role="group" aria-label={`Result ${key}`}>
      <div className="rule-card-header">
        <span className="rule-badge" translate="no">{`{{${RESULT_PREFIX}${key}}}`}</span>
        <button type="button" className="icon-btn danger" aria-label={`Remove result ${key}`} onClick={onRemove}><IconTrash size={13} /></button>
      </div>
      <div className="field">
        <label htmlFor={`${id}-key`}>Name</label>
        <Words id={`${id}-key`} value={key} maxLength={40} onChange={(text) => onChange({ ...calculation, key: text.replace(/[^A-Za-z0-9_]/g, '_') })} />
      </div>
      <div className="field">
        <label htmlFor={`${id}-formula`}>Formula</label>
        <Words id={`${id}-formula`} value={formula} maxLength={300} describedBy={`${id}-help`} onChange={(text) => onChange({ ...calculation, formula: text })} />
        <p id={`${id}-help`} className="calc-hint">Answers you can use: {[...questions.map((q) => (/^[A-Za-z_]\w*$/.test(q.key) ? q.key : `[${q.key}]`)), ...others].join(', ') || 'none yet'}</p>
      </div>
      <NumberField label="Decimals" value={calculation.decimals} onChange={(n) => onChange({ ...calculation, decimals: Math.min(4, Math.max(0, Math.round(n))) })} />
      {scored.map((q) => (
        <fieldset key={q.key} className="calc-points">
          <legend>Points for {q.key}</legend>
          {q.options!.map((o) => (
            <NumberField key={o.id} label={o.label} value={points[q.key]?.[o.id] ?? 0} onChange={(n) => onChange({ ...calculation, points: { ...points, [q.key]: { ...points[q.key], [o.id]: n } } })} />
          ))}
        </fieldset>
      ))}
      {labels.length > 0 && (
        <fieldset className="calc-points">
          <legend>Words, from low to high</legend>
          {labels.map((label, index) => (
            <div key={index} className="calc-label">
              <Limit label="Below" value={label.below} onChange={(below) => setLabel(index, { ...label, below })} />
              <div className="field"><Words label={`Words ${index + 1}`} value={label.text} onChange={(text) => setLabel(index, { ...label, text })} /></div>
              <button type="button" className="icon-btn danger" aria-label={`Remove words ${index + 1}`} onClick={() => onChange({ ...calculation, labels: labels.length > 1 ? labels.filter((_, i) => i !== index) : undefined })}><IconTrash size={11} /></button>
            </div>
          ))}
        </fieldset>
      )}
      {labels.length < 12 && (
        <button type="button" className="ghost-sm-btn" onClick={() => onChange({ ...calculation, labels: [...labels, { text: 'Your result' }] })}><IconPlus size={10} /> Words for a range</button>
      )}
    </div>
  );
}

/** Numbers the flow works out from answers, for every screen of the flow. */
export function CalculationFields({ flow, onChange }: { flow: Flow; onChange: (calculations: Calculation[] | undefined) => void }) {
  const calculations = flow.calculations ?? [];
  const questions = questionsOf(flow);
  const save = (next: Calculation[]) => onChange(next.length > 0 ? next : undefined);
  const problems = calculationProblems(flow).filter((p) => !p.screenId);
  const add = () => {
    let n = calculations.length + 1;
    const taken = (key: string) => calculations.some((c) => c.key === key) || questions.some((q) => q.key === key);
    while (taken(`result_${n}`)) n++;
    const first = questions.find((q) => /^[A-Za-z_]\w*$/.test(q.key));
    save([...calculations, {
      key: `result_${n}`,
      formula: first?.key ?? '0',
      decimals: 1,
      ...(first?.options && { points: { [first.key]: Object.fromEntries(first.options.map((o, i) => [o.id, i + 1])) } }),
    }]);
  };
  return (
    <div className="field-stack">
      {calculations.length === 0 && <div className="empty-card">Work out a number from answers, such as a quiz score, and show it in any text or branch on it.</div>}
      {calculations.map((calculation, index) => (
        <CalculationCard
          key={index}
          calculation={calculation}
          questions={questions}
          others={calculations.slice(0, index).map((c) => c.key)}
          onChange={(next) => save(calculations.map((c, i) => (i === index ? next : c)))}
          onRemove={() => save(calculations.filter((_, i) => i !== index))}
        />
      ))}
      {problems.map((p) => <p key={p.message} role="alert" className="calc-problem">{p.message}</p>)}
      {calculations.length < 20 && <button type="button" className="ghost-sm-btn" onClick={add}><IconPlus size={12} /> Add result</button>}
    </div>
  );
}
