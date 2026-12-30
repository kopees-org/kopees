import React, { useEffect, useState } from 'react';
import type { FontFile, TextStyle } from '@kopees/core';
import { nearestWeight, useFontList, weightName, weightsOf } from './flowFonts';
import { FontPicker } from './FontPicker';
import { NumberField } from './LookFields';

export interface TextStyleFieldsProps {
  value: TextStyle | undefined;
  /** The weight without one in `value`. */
  weight: number;
  /** The font the theme gives this text. */
  usual: string;
  files: readonly FontFile[] | undefined;
  inFlow: readonly string[];
  /** What belongs next to the weight, such as the size. */
  children?: React.ReactNode;
  fontTag?: React.ReactNode;
  weightTag?: React.ReactNode;
  /** Both in one step, so undo takes back both. */
  onChange: (style: TextStyle | undefined, weight: number) => void;
}

const CASES = [
  [undefined, '–', 'As typed'],
  ['upper', 'AG', 'Capitals'],
  ['title', 'Ag', 'Capitalize every word'],
  ['lower', 'ag', 'Small letters'],
] as const;

/** Font, weight, italic, lines, case and space between letters: the same for every text in a flow. */
export function TextStyleFields({ value, weight, usual, files, inFlow, children, fontTag, weightTag, onChange }: TextStyleFieldsProps) {
  const family = value?.family ?? usual;
  useFontList(true);
  const weights = weightsOf(family, files);
  const now = nearestWeight(weights, value?.weight ?? weight);

  const change = (next: Partial<TextStyle>, nextWeight = value?.weight ?? weight) => {
    const { weight: _own, ...style } = { ...value, ...next };
    const kept = Object.entries(style).filter(([, v]) => v !== undefined && v !== false && v !== 0);
    onChange(kept.length > 0 ? Object.fromEntries(kept) : undefined, nextWeight);
  };
  const toggle = (on: boolean, label: string, mark: React.ReactNode, press: () => void) => (
    <button key={label} type="button" className={`align-btn ${on ? 'active' : ''}`} aria-label={label} title={label} aria-pressed={on} onClick={press}>
      {mark}
    </button>
  );
  const line = (kind: NonNullable<TextStyle['decoration']>) => () => change({ decoration: value?.decoration === kind ? undefined : kind });

  return (
    <>
      <div className="field">
        <span className="color-field-label">Font Family {fontTag}</span>
        <FontPicker
          label="Font"
          value={value?.family}
          usual={usual}
          inFlow={inFlow}
          onPick={(next) => change({ family: next }, nearestWeight(weightsOf(next ?? usual, files), value?.weight ?? weight))}
        />
      </div>
      <div className="fig-grid-2">
        <div className="field">
          <span className="color-field-label">Weight {weightTag}</span>
          <select aria-label="Font weight" value={now} onChange={(e) => change({}, Number(e.target.value))}>
            {weights.map((w) => <option key={w} value={w}>{weightName(w)}</option>)}
          </select>
        </div>
        {children}
      </div>
      <div className="align-bar">
        <div className="align-group" role="group" aria-label="Text style">
          {toggle(value?.italic === true, 'Italic', <i className="text-mark">I</i>, () => change({ italic: !value?.italic }))}
          {toggle(value?.decoration === 'underline', 'Underline', <u className="text-mark">U</u>, line('underline'))}
          {toggle(value?.decoration === 'line_through', 'Strikethrough', <s className="text-mark">S</s>, line('line_through'))}
        </div>
        <div className="align-group is-four" role="group" aria-label="Capitals">
          {CASES.map(([key, mark, label]) => toggle(value?.case === key, label, <span className="text-mark">{mark}</span>, () => change({ case: key })))}
        </div>
      </div>
      <NumberField
        label="Letter spacing %"
        step={0.5}
        value={value?.letterSpacing ?? 0}
        onChange={(v) => change({ letterSpacing: Math.max(-10, Math.min(50, v)) })}
      />
    </>
  );
}

const SIZES = [11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 36, 40, 44, 52, 60, 72, 84, 96];

/** A text's size: typed, or picked from the usual ones. A number still being typed waits until it's a size. */
export function SizeInput({ value, max, onChange }: { value: number; max: number; onChange: (size: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <>
      <input
        type="number"
        aria-label="Font size in pixels"
        list="text-sizes"
        min={11}
        max={max}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const next = Math.round(Number(e.target.value));
          if (next >= 11 && next <= max) onChange(next);
        }}
        onBlur={() => setText(String(value))}
      />
      <datalist id="text-sizes">{SIZES.filter((s) => s <= max).map((s) => <option key={s} value={s} />)}</datalist>
    </>
  );
}
