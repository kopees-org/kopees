import React, { useContext } from 'react';
import type { Shape, Theme } from '@kopees/core';
import { FillPickerTrigger } from './shell/ColorPicker';
import { isLine, SHAPE_TOOLS } from './shell/shapeTools';
import { Amount, Check, Choice, ColorField, LookColors, NumberField } from './LookFields';

/** The inspector's fields for a shape. */
export function ShapeFields({ shape, theme, tag, onChange }: { shape: Shape; theme: Theme; tag: React.ReactNode; onChange: (change: Partial<Shape>) => void }) {
  const colors = useContext(LookColors);
  const line = isLine(shape.kind);
  const number = (lo: number, hi: number, set: (v: number) => Partial<Shape>) => (v: number) => onChange(set(Math.max(lo, Math.min(hi, Math.round(v)))));
  const known = SHAPE_TOOLS.some((t) => t.kind === shape.kind);
  const gradients = shape.kind === 'rectangle' || shape.kind === 'ellipse';
  return (
    <>
      <Choice
        label={<>Shape {tag}</>}
        value={shape.kind}
        options={[...(known ? [] : [[shape.kind, shape.kind] as [string, string]]), ...SHAPE_TOOLS.map((t): [string, string] => [t.kind, t.label])]}
        onChange={(kind) => {
          // A line's box is as thin as its arrow head, other shapes need some height, and the other way around.
          const thin = isLine(kind);
          onChange({ kind, ...(thin && !line ? { height: kind === 'arrow' ? 24 : 12, strokeWidth: 3 } : !thin && line ? { height: Math.min(900, shape.width), strokeWidth: 0, rotate: 0 } : {}) });
        }}
      />
      <div className="fig-grid-2">
        <NumberField label={line ? 'Length' : 'W'} value={shape.width} onChange={number(4, 800, (width) => ({ width }))} />
        {line ? (
          <NumberField label="Weight" value={shape.strokeWidth || 3} onChange={number(1, 40, (strokeWidth) => ({ strokeWidth, height: Math.max(shape.height, strokeWidth * (shape.kind === 'arrow' ? 6 : 1), 4) }))} />
        ) : (
          <NumberField label="H" value={shape.height} onChange={number(4, 900, (height) => ({ height }))} />
        )}
        <NumberField label="Turn °" value={shape.rotate} onChange={number(-180, 180, (rotate) => ({ rotate }))} />
        {shape.kind === 'rectangle' && <NumberField label="Corners" value={shape.radius} onChange={number(0, 450, (radius) => ({ radius }))} />}
      </div>
      {!line && <Check label="Filled" checked={shape.filled} onChange={(filled) => onChange({ filled, ...(!filled && shape.strokeWidth === 0 ? { strokeWidth: 3 } : {}) })} />}
      {(line || shape.filled) &&
        (gradients ? (
          <div className="field">
            <span className="color-field-label">
              Fill{' '}
              {(shape.color || shape.gradient) && (
                <button type="button" className="ghost-sm-btn" onClick={() => onChange({ color: undefined, gradient: undefined })}>
                  Reset
                </button>
              )}
            </span>
            <FillPickerTrigger
              fill={shape.gradient ?? { kind: 'solid', color: shape.color ?? theme.accent }}
              onFillChange={(fill) => onChange(fill.kind === 'solid' ? { color: fill.color, gradient: undefined } : { gradient: fill })}
              ariaLabel="Shape fill"
              {...colors}
            />
          </div>
        ) : (
          <ColorField label="Color" value={shape.color} fallback={theme.accent} onChange={(color) => onChange({ color })} />
        ))}
      {!line && (
        <>
          <Amount label="Outline" value={shape.strokeWidth} min={0} max={40} unit=" px" onChange={(strokeWidth) => onChange({ strokeWidth, ...(strokeWidth === 0 ? { filled: true } : {}) })} />
          {shape.strokeWidth > 0 && <ColorField label="Outline color" value={shape.strokeColor} fallback={shape.color ?? theme.accent} onChange={(strokeColor) => onChange({ strokeColor })} />}
        </>
      )}
    </>
  );
}
