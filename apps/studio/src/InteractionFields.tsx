import React from 'react';
import { COMPLETE_TARGET, InteractionSchema, InteractionStepSchema, SOUNDS, SOUND_NAMES, withTilt, type Flow, type Interaction, type InteractionSound, type InteractionStep, type Screen } from '@kopees/core';
import { useBrandAssets } from './brandAssets';
import { Amount, Check, Choice, NumberField } from './LookFields';
import { getDragAccessibleLabel } from './PhonePreview';
import { IconPlay, IconPlus, IconTrash } from './icons';
import { fileUrl } from './uploads';

const TRIGGERS: Array<[string, string]> = [['tap', 'Something is tapped'], ['hold', 'Something is pressed and held'], ['swipe', 'Someone swipes'], ['answer', 'An answer is picked'], ['shake', 'The phone is shaken'], ['cta', 'The main button is tapped'], ['open', 'The screen opens']];
const DIRECTIONS: Array<[string, string]> = [['up', 'Up'], ['down', 'Down'], ['left', 'Left'], ['right', 'Right']];
const ENDS: Array<[string, string]> = [
  ['none', 'Stay on this screen'], ['next', 'Go to the next screen'], ['screen', 'Open a screen…'], ['back', 'Go back'], ['skip', 'Skip'], ['complete', 'Finish the flow'],
];
const EASINGS: Array<[InteractionStep['easing'], string]> = [['ease_in_out', 'Smooth'], ['ease_out', 'Slow down'], ['spring', 'Bouncy'], ['linear', 'Steady']];

const shorten = (text: string) => (text.length > 28 ? `${text.slice(0, 27)}…` : text);

/** Everything on the screen that can be tapped or moved, with names people know. */
function partsOf(screen: Screen) {
  const looks = [screen, screen.modes?.light, screen.modes?.dark];
  const unique = <T extends { id: string }>(items: T[]) => [...new Map(items.map((i) => [i.id, i])).values()];
  const blocks = screen.blocks.map((b): [string, string] => {
    const words = 'text' in b && typeof b.text === 'string' ? b.text : 'label' in b && typeof b.label === 'string' ? b.label : '';
    return [`block:${b.id}`, words ? `${getDragAccessibleLabel(b)}: ${shorten(words)}` : getDragAccessibleLabel(b)];
  });
  const stickers = unique(looks.flatMap((s) => s?.decor?.items ?? [])).map((i, n): [string, string] => [`sticker:${i.id}`, `Sticker ${n + 1}${i.sticker.startsWith('http') ? '' : `: ${i.sticker.replace(/_/g, ' ')}`}`]);
  const layers = unique(looks.flatMap((s) => s?.backgroundMedia?.layers ?? [])).map((l): [string, string] => [`layer:${l.id}`, `Background: ${l.name ?? l.id}`]);
  const questions = screen.blocks.flatMap((b) => {
    if (b.type === 'text_input' || !('answerKey' in b) || !b.answerKey) return [];
    const options: Array<[string, string]> = 'options' in b ? b.options.map((o) => [o.id, shorten(o.label)]) : [['true', 'On'], ['false', 'Off']];
    return [{ id: b.id, name: blocks.find(([key]) => key === `block:${b.id}`)?.[1] ?? b.id, options }];
  });
  return { questions, tappable: [...blocks, ...stickers], movable: [...blocks, ...stickers, ...layers, ...(screen.hideCta ? [] : [['cta', 'Main button'] as [string, string]])] };
}

const MOVES = [
  { key: 'x', label: 'Move sideways', rest: 0, min: -120, max: 120, step: 1, unit: '%' },
  { key: 'y', label: 'Move down', rest: 0, min: -120, max: 120, step: 1, unit: '%' },
  { key: 'scale', label: 'Size', rest: 1, min: 0, max: 5, step: 0.05, unit: '×' },
  { key: 'rotate', label: 'Turn', rest: 0, min: -720, max: 720, step: 5, unit: '°' },
  { key: 'opacity', label: 'Opacity', rest: 100, min: 0, max: 100, step: 5, unit: '%' },
] as const;

/** Keeps an unknown value from a newer version choosable, so opening the panel never changes it. */
const withCurrent = (options: Array<[string, string]>, value: string): Array<[string, string]> => (options.some(([key]) => key === value) ? options : [...options, [value, `Missing: ${value}`]]);

function StepFields({ step, index, parts, onChange, onRemove }: { step: InteractionStep; index: number; parts: Array<[string, string]>; onChange: (step: InteractionStep) => void; onRemove: () => void }) {
  const target = step.kind === 'cta' ? 'cta' : `${step.kind}:${step.id ?? ''}`;
  const missing = MOVES.filter(({ key }) => step[key] === undefined);
  return (
    <div className="rule-card" role="group" aria-label={`Step ${index + 1}`}>
      <div className="rule-card-header">
        <span className="rule-badge">Step {index + 1}</span>
        <button type="button" className="icon-btn danger" aria-label={`Remove step ${index + 1}`} onClick={onRemove}><IconTrash size={13} /></button>
      </div>
      <Choice
        label="What moves"
        value={target}
        options={withCurrent(parts, target)}
        onChange={(value) => {
          const [kind = 'block', ...id] = value.split(':');
          onChange({ ...step, kind, id: kind === 'cta' ? undefined : id.join(':') });
        }}
      />
      {MOVES.filter(({ key }) => step[key] !== undefined).map(({ key, label, rest: _rest, ...range }) => (
        <div key={key} className="interaction-move">
          <Amount label={label} value={step[key]!} {...range} onChange={(value) => onChange({ ...step, [key]: value })} />
          <button type="button" className="icon-btn" aria-label={`Leave out ${label.toLowerCase()}`} onClick={() => onChange({ ...step, [key]: undefined })}><IconTrash size={11} /></button>
        </div>
      ))}
      {missing.length > 0 && (
        <div className="interaction-adds">
          {missing.map(({ key, label, rest }) => (
            <button key={key} type="button" className="ghost-sm-btn" onClick={() => onChange({ ...step, [key]: rest })}><IconPlus size={10} /> {label}</button>
          ))}
        </div>
      )}
      <div className="interaction-times">
        <NumberField label="Lasts (ms)" step={100} value={step.durationMs} onChange={(ms) => onChange({ ...step, durationMs: Math.min(10_000, Math.max(0, Math.round(ms))) })} />
        <NumberField label="Waits (ms)" step={100} value={step.delayMs} onChange={(ms) => onChange({ ...step, delayMs: Math.min(10_000, Math.max(0, Math.round(ms))) })} />
      </div>
      <Choice label="Pace" value={step.easing} options={EASINGS} onChange={(easing) => onChange({ ...step, easing })} />
      {index > 0 && <Check label="Together with the step before" checked={step.withPrevious} onChange={(withPrevious) => onChange({ ...step, withPrevious })} />}
    </div>
  );
}

const OWN_SOUND = 'https://';
const SOUND_CHOICES: Array<[string, string]> = [['', 'None'], ...SOUND_NAMES.map((name): [string, string] => [name, SOUNDS[name].label]), [OWN_SOUND, 'Own file…']];

function SoundFields({ sound, onChange }: { sound: InteractionSound | undefined; onChange: (sound: InteractionSound | undefined) => void }) {
  const mine = (useBrandAssets() ?? []).filter((a) => a.role === 'sound').map((a): [string, string] => [fileUrl(a.path), a.name]);
  const isMine = mine.some(([source]) => source === sound?.source);
  const isOwn = !isMine && !!sound?.source.startsWith(OWN_SOUND);
  return (
    <>
      <Choice
        label="Sound"
        value={isOwn ? OWN_SOUND : (sound?.source ?? '')}
        options={withCurrent([...SOUND_CHOICES.slice(0, 1), ...mine, ...SOUND_CHOICES.slice(1)], isOwn ? OWN_SOUND : (sound?.source ?? ''))}
        onChange={(source) => onChange(source ? { volume: 100, delayMs: 0, ...sound, source, loop: SOUND_NAMES.some((name) => name === source && 'loop' in SOUNDS[name]) } : undefined)}
      />
      {sound && (
        <>
          {isOwn && (
            <label className="field">
              Address of an MP3 or M4A file
              <input type="url" autoComplete="off" spellCheck={false} placeholder="https://…" maxLength={600} value={sound.source} onChange={(e) => onChange({ ...sound, source: e.target.value.startsWith(OWN_SOUND) ? e.target.value : OWN_SOUND })} />
            </label>
          )}
          <Amount label="Volume" value={sound.volume} min={0} max={100} step={5} unit="%" onChange={(volume) => onChange({ ...sound, volume })} />
          <NumberField label="Waits (ms)" step={100} value={sound.delayMs} onChange={(ms) => onChange({ ...sound, delayMs: Math.min(10_000, Math.max(0, Math.round(ms))) })} />
          <Check label="Repeat until people leave the screen" checked={sound.loop} onChange={(loop) => onChange({ ...sound, loop })} />
        </>
      )}
    </>
  );
}

/** How far each sticker and background layer follows the phone. */
export function TiltFields({ screen, onUpdate }: { screen: Screen; onUpdate: (updater: (screen: Screen) => Screen) => void }) {
  const { movable } = partsOf(screen);
  const amounts = new Map([
    ...(screen.backgroundMedia?.layers ?? []).map((l): [string, number] => [`layer:${l.id}`, l.tilt ?? 0]),
    ...(screen.decor?.items ?? []).map((i): [string, number] => [`sticker:${i.id}`, i.tilt ?? 0]),
  ]);
  const parts = movable.filter(([key]) => amounts.has(key));
  if (parts.length === 0) return null;
  return (
    <fieldset className="calc-points tilt-fields">
      <legend>Moves when the phone is tilted</legend>
      {parts.map(([key, name]) => <Amount key={key} label={name} value={amounts.get(key)!} min={-20} max={20} step={1} unit="%" onChange={(tilt) => onUpdate((s) => withTilt(s, key, tilt))} />)}
    </fieldset>
  );
}

/** The inspector's fields for what happens on a tap, on the main button and when a screen opens. */
export function InteractionFields({ flow, screen, tapId, onChange, onPlay }: {
  flow: Flow;
  screen: Screen;
  /** The selected element: a new interaction starts with a tap on it. */
  tapId?: string;
  onChange: (interactions: Interaction[] | undefined) => void;
  onPlay?: (id: string) => void;
}) {
  const interactions = screen.interactions ?? [];
  const { questions, tappable, movable } = partsOf(screen);
  const save = (next: Interaction[]) => onChange(next.length > 0 ? next : undefined);
  const change = (id: string, next: Interaction) => save(interactions.map((i) => (i.id === id ? next : i)));
  const firstPart = tapId ? `block:${tapId}` : tappable[0]?.[0];
  /** The same interaction with another start, without what only the old start needs. */
  const startsWith = (i: Interaction, on: string): Interaction => ({
    ...i,
    on,
    tapId: on === 'answer' ? questions[0]?.id : on === 'tap' || on === 'hold' ? (i.on === 'tap' || i.on === 'hold' ? i.tapId : firstPart?.split(':').slice(1).join(':')) : undefined,
    direction: on === 'swipe' ? 'up' : undefined,
    value: undefined,
  });
  const add = () => {
    let n = interactions.length + 1;
    while (interactions.some((i) => i.id === `interaction_${n}`)) n++;
    const [kind = 'cta', ...id] = (firstPart ?? 'cta').split(':');
    save([...interactions, InteractionSchema.parse({
      id: `interaction_${n}`,
      on: firstPart ? 'tap' : 'cta',
      tapId: firstPart ? id.join(':') : undefined,
      steps: [{ kind, id: firstPart ? id.join(':') : undefined, scale: 1.1, easing: 'spring' }],
    })]);
  };

  return (
    <div className="field-stack">
      {interactions.map((i, n) => (
        <div key={i.id} className="interaction" role="group" aria-label={`Interaction ${n + 1}`}>
          <div className="rule-card-header">
            <span className="rule-badge">Interaction {n + 1}</span>
            <span>
              {onPlay && (i.steps.length > 0 || i.sound) && <button type="button" className="ghost-sm-btn" onClick={() => onPlay(i.id)}><IconPlay size={11} /> Play</button>}
              <button type="button" className="icon-btn danger" aria-label={`Remove interaction ${n + 1}`} onClick={() => save(interactions.filter((other) => other.id !== i.id))}><IconTrash size={13} /></button>
            </span>
          </div>
          <Choice label="When" value={i.on} options={withCurrent(TRIGGERS.filter(([key]) => key !== 'answer' || questions.length > 0), i.on)} onChange={(on) => change(i.id, startsWith(i, on))} />
          {i.on === 'swipe' && <Choice label="Which way" value={i.direction ?? ''} options={withCurrent(DIRECTIONS, i.direction ?? '')} onChange={(direction) => change(i.id, { ...i, direction })} />}
          {i.on === 'answer' && (
            <>
              <Choice label="Question" value={i.tapId ?? ''} options={withCurrent(questions.map((q) => [q.id, q.name]), i.tapId ?? '')} onChange={(id) => change(i.id, { ...i, tapId: id, value: undefined })} />
              <Choice label="Answer" value={i.value ?? ''} options={withCurrent([['', 'Any answer'], ...(questions.find((q) => q.id === i.tapId)?.options ?? [])], i.value ?? '')} onChange={(value) => change(i.id, { ...i, value: value || undefined })} />
            </>
          )}
          {(i.on === 'tap' || i.on === 'hold') && (
            <Choice label={i.on === 'tap' ? 'What is tapped' : 'What is held'} value={i.tapId ?? ''} options={withCurrent(tappable.map(([key, name]) => [key.split(':').slice(1).join(':'), name]), i.tapId ?? '')} onChange={(id) => change(i.id, { ...i, tapId: id })} />
          )}
          {i.steps.map((step, s) => (
            <StepFields
              key={s}
              step={step}
              index={s}
              parts={movable}
              onChange={(next) => change(i.id, { ...i, steps: i.steps.map((old, at) => (at === s ? next : old)) })}
              onRemove={() => change(i.id, { ...i, steps: i.steps.filter((_, at) => at !== s) })}
            />
          ))}
          {i.steps.length < 24 && (
            <button
              type="button"
              className="ghost-sm-btn"
              onClick={() => {
                const before = i.steps.at(-1);
                change(i.id, { ...i, steps: [...i.steps, InteractionStepSchema.parse({ kind: before?.kind ?? 'cta', id: before?.id, opacity: 0 })] });
              }}
            >
              <IconPlus size={11} /> Add step
            </button>
          )}
          <SoundFields sound={i.sound} onChange={(sound) => change(i.id, { ...i, sound })} />
          <Choice label="Then" value={i.then} options={withCurrent(i.on === 'cta' ? ENDS.filter(([key]) => key !== 'none').concat([['none', 'Continue as usual']]) : ENDS, i.then)} onChange={(then) => change(i.id, { ...i, then, screenId: then === 'screen' ? (i.screenId ?? flow.screens.find((s) => s.id !== screen.id)?.id) : undefined })} />
          {i.then === 'screen' && (
            <Choice label="Screen" value={i.screenId ?? ''} options={withCurrent([...flow.screens.filter((s) => s.id !== screen.id).map((s): [string, string] => [s.id, s.name]), [COMPLETE_TARGET, 'Finish']], i.screenId ?? '')} onChange={(screenId) => change(i.id, { ...i, screenId })} />
          )}
        </div>
      ))}
      {interactions.length < 12 && <button type="button" className="ghost-sm-btn" onClick={add}><IconPlus size={12} /> Add interaction</button>}
    </div>
  );
}
