import React from 'react';
import { backgroundFillCss, hasGradient, shapePieces, type Shape, type Theme } from '@kopees/core';
import { SvgShape } from './StickerArt';

const solid = (hex: string) => (hex.length === 9 ? hex.slice(0, 7) : hex);

/** A shape of the flow in its own box, turned around its middle. The SDK's `ShapeView` draws the same. */
export function ShapeArt({ shape, theme }: { shape: Shape; theme: Pick<Theme, 'primary' | 'accent'> }) {
  const { width, height, kind } = shape;
  const box: React.CSSProperties = { display: 'block', width, height, flexShrink: 0, boxSizing: 'border-box', transform: shape.rotate ? `rotate(${shape.rotate}deg)` : undefined };
  if (hasGradient(shape)) {
    const line = Math.min(shape.strokeWidth, width / 2, height / 2);
    return (
      <div
        style={{
          ...box,
          borderRadius: kind === 'ellipse' ? '50%' : Math.min(shape.radius, width / 2, height / 2),
          background: `${backgroundFillCss(shape.gradient!)} border-box`,
          border: line > 0 ? `${line}px solid ${solid(shape.strokeColor ?? shape.color ?? theme.accent)}` : undefined,
        }}
      />
    );
  }
  const color = (c: string | undefined) => (c === 'primary' ? theme.primary : c === 'accent' || c === 'blend' ? theme.accent : c ?? 'none');
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ ...box, overflow: 'visible' }} aria-hidden="true">
      {shapePieces(shape).map((piece, i) => (
        <SvgShape key={i} shape={piece} color={color} />
      ))}
    </svg>
  );
}

const TINY: Record<string, string> = {
  rectangle: 'M3 3h10v10H3Z',
  ellipse: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11Z',
  line: 'M3 13 13 3',
  arrow: 'M3 13 13 3M6.5 3H13v6.5',
  triangle: 'M8 3 14 13H2Z',
  diamond: 'M8 2 14 8 8 14 2 8Z',
  hexagon: 'M4.8 2.5h6.4L14.4 8l-3.2 5.5H4.8L1.6 8Z',
  star: 'M8 2.2 9.7 6l4.1.4-3.1 2.7.9 4L8 11l-3.6 2.1.9-4L2.2 6.4 6.3 6Z',
};

/** A shape in menus and lists. */
export const ShapeIcon = ({ kind, size = 15 }: { kind: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
    <path d={TINY[kind] ?? TINY.rectangle} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
