import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ALT_UNIT_LABELS,
  STICKERS,
  STICKER_BOX,
  driftOrder,
  formatPicked,
  grownShape,
  patternShapes,
  pickerStepOf,
  pickerSteps,
  pickerSticker,
  tiltCover,
  pickerValue,
  pickerValueAt,
  readableOn,
  stickerEdge,
  stickerKind,
  stickerPath,
  type Block,
  type DecorItem,
  type FontStyle,
  type IllustrationShape,
  type NumberPicker,
  type ScreenDecor,
  type StickerName,
  type StickerShape,
  type Theme,
} from '@kopees/core';

/** The phone's own letters. A computer has close relatives of most of them. */
export const FONT_STACKS: Record<FontStyle, string | undefined> = {
  system: undefined,
  rounded: "ui-rounded, 'SF Pro Rounded', 'Arial Rounded MT Bold', 'Nunito', system-ui, sans-serif",
  serif: "ui-serif, 'New York', Georgia, 'Times New Roman', serif",
  condensed: "'Avenir Next Condensed', 'Roboto Condensed', 'Arial Narrow', sans-serif",
  mono: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
};

const calmQuery = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null);

export function useReducedMotion(): boolean {
  const [calm, setCalm] = useState(() => calmQuery()?.matches ?? false);
  useEffect(() => {
    const query = calmQuery();
    const update = () => setCalm(query?.matches ?? false);
    query?.addEventListener?.('change', update);
    return () => query?.removeEventListener?.('change', update);
  }, []);
  return calm;
}

/** A color with some of what's behind it showing through. */
export const seeThrough = (hex: string, percent: number): string => `color-mix(in srgb, ${hex} ${percent}%, transparent)`;

/** One shape of a drawing as SVG. The SDK's `Shape` draws the same shapes with plain views. */
export function SvgShape({ shape, color = (c) => c ?? 'none' }: { shape: IllustrationShape; color?: (c: string | undefined) => string }) {
  if (shape.kind === 'line') {
    return <polyline points={shape.points.join(' ')} fill="none" stroke={color(shape.color)} strokeWidth={shape.width} strokeLinecap="round" strokeLinejoin="round" opacity={shape.opacity} />;
  }
  if (shape.kind === 'triangle') {
    const { x, y, length, base } = shape;
    return <polygon points={`${x},${y} ${x + base / 2},${y + length} ${x - base / 2},${y + length}`} transform={`rotate(${shape.rotate ?? 0} ${x} ${y})`} fill={color(shape.fill)} opacity={shape.opacity} />;
  }
  const look = { fill: color(shape.fill), stroke: color(shape.stroke), strokeWidth: shape.strokeWidth, opacity: shape.opacity };
  if (shape.kind === 'oval') {
    return <ellipse cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} transform={shape.rotate ? `rotate(${shape.rotate} ${shape.cx} ${shape.cy})` : undefined} {...look} />;
  }
  const { x, y, width: w, height: h } = shape;
  const transform = `rotate(${shape.rotate ?? 0} ${x + w / 2} ${y + h / 2})`;
  if (!Array.isArray(shape.radius)) return <rect x={x} y={y} width={w} height={h} rx={shape.radius} transform={transform} {...look} />;
  const most = Math.min(w, h) / 2;
  const [a, b, c, d] = shape.radius.map((r) => Math.min(r, most)) as [number, number, number, number];
  const path = `M${x + a} ${y}H${x + w - b}A${b} ${b} 0 0 1 ${x + w} ${y + b}V${y + h - c}A${c} ${c} 0 0 1 ${x + w - c} ${y + h}H${x + d}A${d} ${d} 0 0 1 ${x} ${y + h - d}V${y + a}A${a} ${a} 0 0 1 ${x + a} ${y}Z`;
  return <path d={path} transform={transform} {...look} />;
}

/** A built-in sticker, an emoji or a picture. Nothing for a name that isn't known. */
export const Sticker = memo(function Sticker({ sticker, size, outline = false }: { sticker: string; size: number; outline?: boolean }) {
  const kind = stickerKind(sticker, STICKERS);
  if (kind === 'none') return null;
  if (kind === 'emoji') {
    return (
      <span className="sticker-emoji" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.78 }}>
        {sticker}
      </span>
    );
  }
  if (kind === 'image') {
    return (
      <img
        src={sticker}
        alt=""
        width={size}
        height={size}
        draggable={false}
        className="sticker-image"
        style={{ width: size, height: size, borderRadius: size * 0.18, border: outline ? `${Math.max(2, size * 0.045)}px solid #FFFFFF` : undefined }}
      />
    );
  }
  const shapes: readonly StickerShape[] = STICKERS[sticker as StickerName];
  const edge = outline ? stickerEdge(shapes) : [];
  return (
    <svg className="sticker-svg" width={size} height={size} viewBox={`0 0 ${STICKER_BOX} ${STICKER_BOX}`} aria-hidden="true">
      {outline && (
        <>
          <g opacity={0.14} transform="translate(0 4.5)">
            {edge.map((s, i) => <SvgShape key={i} shape={grownShape(s, 4.5, '#000000')} />)}
          </g>
          {edge.map((s, i) => <SvgShape key={i} shape={grownShape(s, 4.5, '#FFFFFF')} />)}
        </>
      )}
      {shapes.map((s, i) => <SvgShape key={i} shape={s} />)}
    </svg>
  );
});

/** Moves something with the phone. The preview sets `--tilt-x` and `--tilt-y`. */
export function tiltStyle(tilt: number | undefined, width: number, covers = false): React.CSSProperties | undefined {
  if (!tilt) return undefined;
  const reach = `${(tilt / 100) * width}px`;
  return { transform: `translate(calc(var(--tilt-x, 0) * ${reach}), calc(var(--tilt-y, 0) * ${reach})) scale(${covers ? tiltCover(tilt) : 1})`, transition: 'transform 160ms ease-out' };
}

/** How much bigger or smaller an element is drawn than its own pixels say. The phone preview is scaled. */
const scaleOf = (el: HTMLElement): number => el.getBoundingClientRect().width / (el.offsetWidth || 1) || 1;

type Vars = React.CSSProperties & Record<`--${string}`, string | number>;

function MovingSticker({ item, index, decor, reach, width, live }: { item: DecorItem; index: number; decor: ScreenDecor; reach: number; width: number; live: boolean }) {
  const calm = useReducedMotion();
  const motion = item.motion ?? decor.motion;
  const still = calm || motion === 'still';
  const path = stickerPath(item, index, motion === 'still' ? 'float' : motion, decor.speed);
  const passing = !still && (motion === 'fall' || motion === 'rise');
  const [pulled, setPulled] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ x: number; y: number; scale: number } | null>(null);
  const playful = live && decor.playful;

  const ends = [-item.size * 1.5, reach + item.size * 0.5];
  const style: Vars = {
    left: `${item.x}%`,
    top: passing ? 0 : `${item.y}%`,
    marginLeft: -item.size / 2,
    marginTop: passing ? 0 : -item.size / 2,
    opacity: item.opacity / 100,
    '--time': `${path.duration}ms`,
    '--ahead': `${-path.phase * path.duration}ms`,
    '--from': `${motion === 'rise' ? ends[1] : ends[0]}px`,
    '--to': `${motion === 'rise' ? ends[0] : ends[1]}px`,
    '--sway': `${path.sway}px`,
    '--turn': `${path.turn}deg`,
    '--rest': `${item.rotate}deg`,
    '--late': `${90 + index * 55}ms`,
  };
  return (
    <div
      className={`decor-item ${playful ? 'is-playful' : ''} ${pulled ? 'is-pulled' : ''}`}
      style={{ ...style, translate: pulled ? `${pulled.x}px ${pulled.y}px` : undefined }}
      onPointerDown={(e) => {
        if (!playful) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        start.current = { x: e.clientX, y: e.clientY, scale: scaleOf(e.currentTarget) };
        setPulled({ x: 0, y: 0 });
      }}
      onPointerMove={(e) => {
        const from = start.current;
        if (from) setPulled({ x: (e.clientX - from.x) / from.scale, y: (e.clientY - from.y) / from.scale });
      }}
      onPointerUp={() => { start.current = null; setPulled(null); }}
      onPointerCancel={() => { start.current = null; setPulled(null); }}
    >
      <div data-moves={`sticker:${item.id}`}>
      <div style={tiltStyle(item.tilt, width)}>
      <div className={passing ? 'decor-pass' : still ? '' : 'decor-float'}>
        <div className={still ? 'decor-still' : 'decor-sway'}>
          <Sticker sticker={item.sticker} size={item.size} outline={decor.outline} />
        </div>
      </div>
      </div>
      </div>
    </div>
  );
}

/** A screen's pattern, or the stickers around its content. */
export const DecorLayer = memo(function DecorLayer({ decor, part, width, height, theme, live }: { decor: ScreenDecor; part: 'pattern' | 'stickers'; width: number; height: number; theme: Theme; live: boolean }) {
  const shapes = useMemo(
    () => (part === 'pattern' ? patternShapes(decor.pattern, width, height, decor.patternColor ?? theme.surface) : []),
    [part, decor.pattern, decor.patternColor, theme.surface, width, height],
  );
  if (part === 'pattern') {
    return (
      <svg className="decor-layer" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" style={{ opacity: decor.patternOpacity / 100 }}>
        {shapes.map((shape, i) => <SvgShape key={i} shape={shape} />)}
      </svg>
    );
  }
  const passes = (item: DecorItem) => ['fall', 'rise'].includes(item.motion ?? decor.motion);
  const draw = (item: DecorItem) => (
    <MovingSticker key={item.id} item={item} index={decor.items.indexOf(item)} decor={decor} reach={(height * decor.area) / 100} width={width} live={live} />
  );
  return (
    <div className={`decor-layer ${decor.playful ? 'is-front' : ''}`} aria-hidden="true">
      <div className="decor-passing" style={{ height: `${decor.area}%` }}>{decor.items.filter(passes).map(draw)}</div>
      {decor.items.filter((item) => !passes(item)).map(draw)}
    </div>
  );
});

/** A drawn phone around a picture. */
export function PhoneFrame({ on, children }: { on: boolean; children: React.ReactNode }) {
  if (!on) return <>{children}</>;
  return (
    <div className="phone-frame-art">
      <div className="phone-frame-art-screen">{children}</div>
      <span className="phone-frame-art-island" aria-hidden="true" />
    </div>
  );
}

type Layout = 'grid' | 'carousel' | 'marquee' | 'columns';
type Feature = Extract<Block, { type: 'feature_list' }>['items'][number];
type Review = Extract<Block, { type: 'social_proof' }>['testimonials'][number];

interface Look {
  theme: Theme;
  surface: string;
  border: string;
  text: string;
  radius: number;
  t: (text: string) => string;
}

/** Points per second, like the SDK. */
const DRIFT_SPEED = 13;

/** One endless row or column. The second copy follows the first, then it starts over unseen. */
function Drift({ axis, back, children }: { axis: 'x' | 'y'; back: boolean; children: React.ReactNode }) {
  const lane = useRef<HTMLDivElement>(null);
  const [seconds, setSeconds] = useState(30);
  useEffect(() => {
    const el = lane.current;
    const length = el ? (axis === 'x' ? el.offsetWidth : el.offsetHeight) : 0;
    if (length > 0) setSeconds(length / DRIFT_SPEED);
  }, [axis, children]);
  return (
    <div className={`drift drift-${axis}`} style={{ animationDuration: `${seconds}s`, animationDirection: back ? 'reverse' : 'normal' }}>
      <div ref={lane} className="drift-lane">{children}</div>
      <div className="drift-lane" aria-hidden="true">{children}</div>
    </div>
  );
}

function CardSet<T>({ items, layout, dots, card }: { items: T[]; layout: Layout; dots: string; card: (item: T, key: number, layout: Layout) => React.ReactNode }) {
  const calm = useReducedMotion();
  const [page, setPage] = useState(0);
  const shown: Layout = !calm ? layout : layout === 'marquee' ? 'carousel' : layout === 'columns' ? 'grid' : layout;

  if (shown === 'carousel') {
    return (
      <div className="cards-carousel">
        <div
          className="cards-track"
          onScroll={(e) => {
            const first = e.currentTarget.firstElementChild as HTMLElement | null;
            if (first) setPage(Math.round(e.currentTarget.scrollLeft / (first.offsetWidth + 12)));
          }}
        >
          {items.map((item, i) => card(item, i, shown))}
        </div>
        <div className="cards-dots" aria-hidden="true">
          {items.map((_, i) => <span key={i} className={i === page ? 'is-on' : ''} style={{ backgroundColor: dots }} />)}
        </div>
      </div>
    );
  }
  if (shown === 'grid') return <div className={`cards-grid ${items.length % 2 === 1 ? 'is-odd' : ''}`}>{items.map((item, i) => card(item, i, shown))}</div>;
  if (shown === 'marquee') {
    return (
      <div className="cards-marquee">
        {Array.from({ length: items.length > 3 ? 2 : 1 }, (_, row) => (
          <Drift key={row} axis="x" back={row === 1}>{driftOrder(items, row, 4).map((item, i) => card(item, i, shown))}</Drift>
        ))}
      </div>
    );
  }
  return (
    <div className="cards-columns">
      {[0, 1].map((column) => (
        <Drift key={column} axis="y" back={column === 1}>{driftOrder(items, column, 4).map((item, i) => card(item, i, shown))}</Drift>
      ))}
    </div>
  );
}

const cardLook = (look: Look, color: string | undefined): React.CSSProperties => ({
  borderRadius: look.radius + 6,
  backgroundColor: color ?? look.surface,
  border: color ? 'none' : `1px solid ${look.border}`,
  color: color ? readableOn(color) : look.text,
});

export function FeatureCards({ items, layout, look, dots }: { items: Feature[]; layout: Layout; look: Look; dots: string }) {
  return (
    <CardSet
      items={items}
      layout={layout}
      dots={dots}
      card={(item, key, shown) => {
        const wide = shown === 'grid' && items.length % 2 === 1 && key === 0;
        return (
          <div key={key} className={`art-card is-${shown} ${item.photo ? 'has-photo' : ''} ${wide ? 'is-wide' : ''}`} style={cardLook(look, item.color)}>
            {item.photo ? <img className="art-card-photo" src={item.photo} alt="" style={{ backgroundColor: look.border }} /> : <span className="art-card-pic">
              <Sticker sticker={item.sticker ?? item.icon} size={shown === 'carousel' ? 190 : shown === 'marquee' ? 72 : wide ? 92 : 78} outline={Boolean(item.color)} />
            </span>}
            <div>
              <div className="art-card-title">{look.t(item.title)}</div>
              {item.description && <div className="art-card-text" style={{ color: item.color ? undefined : look.theme.textSecondary }}>{look.t(item.description)}</div>}
            </div>
          </div>
        );
      }}
    />
  );
}

const AVATAR_COLORS = ['#FFD66B', '#FF9DBB', '#9BE3C0', '#A9C5FF'];

export function ReviewCards({ items, layout, look, dots, stars }: { items: Review[]; layout: Exclude<Layout, 'grid'>; look: Look; dots: string; stars: string }) {
  return (
    <CardSet
      items={items}
      layout={layout}
      dots={dots}
      card={(item, key, shown) => {
        const big = shown === 'carousel';
        const quiet = item.color ? undefined : look.theme.textSecondary;
        return (
          <div key={key} className={`review-card is-${shown}`} style={cardLook(look, item.color)}>
            <span className="review-stars" role="img" aria-label="5 stars" style={{ color: item.color ? undefined : stars }}>★★★★★</span>
            <p>“{look.t(item.quote)}”</p>
            <div className="review-person">
              <span className="review-avatar" aria-hidden="true" style={{ backgroundColor: item.color ? '#FFFFFF' : AVATAR_COLORS[items.indexOf(item) % AVATAR_COLORS.length] }}>
                {item.sticker ? <Sticker sticker={item.sticker} size={big ? 34 : 24} /> : item.author.slice(0, 1)}
              </span>
              <span>
                <strong>{item.author}</strong>
                {item.role && <small style={{ color: quiet }}>{item.role}</small>}
              </span>
            </div>
          </div>
        );
      }}
    />
  );
}

const TICK = 10;
const TALL = 350;
const KNOB = 38;

export function NumberPickerPreview({ picker, answer, label, colors, onChange }: {
  picker: NumberPicker;
  answer: unknown;
  label: string;
  colors: { text: string; muted: string; accent: string; track: string };
  onChange: (value: number) => void;
}) {
  const [alt, setAlt] = useState(false);
  const from = useRef<{ x: number; y: number; step: number; scale: number } | null>(null);
  const value = pickerValue(picker, answer);
  const steps = pickerSteps(picker);
  const step = pickerStepOf(picker, value);
  const { number, unit } = formatPicked(picker, value, alt);
  const tall = picker.style === 'tall_ruler';
  const slider = picker.style === 'slider';
  const sticker = pickerSticker(tall ? { ...picker, stickers: picker.stickers?.slice(0, 1) } : picker, value);
  const to = (next: number) => onChange(pickerValueAt(picker, next));

  const readout = (
    <div className={`picker-readout ${tall ? 'is-tall' : ''}`} style={{ color: colors.text }}>
      <strong>{number}</strong>
      {unit && <span style={{ color: colors.muted }}>{unit}</span>}
    </div>
  );

  const shown = Array.from({ length: 61 }, (_, i) => step - 30 + i).filter((i) => i >= 0 && i <= steps);
  const control = (
    <div
      className={`picker-control ${slider ? 'is-slider' : tall ? 'is-tall' : 'is-ruler'}`}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation={tall ? 'vertical' : 'horizontal'}
      aria-valuemin={pickerValueAt(picker, 0)}
      aria-valuemax={pickerValueAt(picker, steps)}
      aria-valuenow={value}
      aria-valuetext={`${number} ${unit}`.trim()}
      style={tall ? { height: TALL } : undefined}
      onKeyDown={(e) => {
        const change = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10, Home: -steps, End: steps }[e.key];
        if (change === undefined) return;
        e.preventDefault();
        to(step + change);
      }}
      onPointerDown={(e) => {
        const el = e.currentTarget;
        el.setPointerCapture?.(e.pointerId);
        const scale = scaleOf(el);
        let at = step;
        if (slider) {
          at = Math.round(((e.clientX - el.getBoundingClientRect().left) / scale - KNOB / 2) / Math.max(1, el.offsetWidth - KNOB) * steps);
          to(at);
        }
        from.current = { x: e.clientX, y: e.clientY, step: at, scale };
      }}
      onPointerMove={(e) => {
        const start = from.current;
        if (!start) return;
        const dx = (e.clientX - start.x) / start.scale;
        const dy = (e.clientY - start.y) / start.scale;
        to(start.step + (slider ? (dx / Math.max(1, e.currentTarget.offsetWidth - KNOB)) * steps : tall ? dy / TICK : -dx / TICK));
      }}
      onPointerUp={() => { from.current = null; }}
      onPointerCancel={() => { from.current = null; }}
    >
      {slider ? (
        <>
          <span className="picker-track" style={{ backgroundColor: colors.track }} />
          <span className="picker-track" style={{ backgroundColor: colors.accent, right: 'auto', width: `calc(${KNOB / 2}px + (100% - ${KNOB}px) * ${step / steps})` }} />
          <span className="picker-knob" style={{ borderColor: colors.accent, left: `calc((100% - ${KNOB}px) * ${step / steps})` }} />
        </>
      ) : (
        <>
          {shown.map((i) => {
            const major = i % 10 === 0;
            const long = major ? 46 : i % 5 === 0 ? 32 : 20;
            const away = (i - step) * TICK;
            return (
              <span key={i} className="picker-mark" style={tall ? { top: `calc(50% - ${away + 1}px)`, right: 0 } : { left: `calc(50% + ${away - 1}px)`, top: 0 }}>
                <i style={{ ...(tall ? { width: long, height: 2 } : { width: 2, height: long }), backgroundColor: colors.text, opacity: major ? 0.9 : 0.35 }} />
                {major && <b style={{ color: colors.text }}>{pickerValueAt(picker, i)}</b>}
              </span>
            );
          })}
          <span className="picker-needle" style={{ backgroundColor: colors.accent }} />
        </>
      )}
    </div>
  );

  return (
    <div className="picker">
      {picker.altUnit !== 'none' && (
        <div className="picker-units" role="radiogroup" aria-label="Unit" style={{ backgroundColor: colors.track }}>
          {[picker.unit, ALT_UNIT_LABELS[picker.altUnit]].map((name, i) => {
            const on = alt === (i === 1);
            return (
              <button key={name} type="button" role="radio" aria-checked={on} onClick={() => setAlt(i === 1)} style={on ? { backgroundColor: colors.accent, color: readableOn(colors.accent) } : { color: colors.text }}>
                {name}
              </button>
            );
          })}
        </div>
      )}
      {tall ? (
        <div className="picker-tall">
          <div className="picker-person" style={{ height: TALL }}>
            {readout}
            {sticker && <Sticker sticker={sticker} size={150 + (step / steps) * 110} outline />}
          </div>
          {control}
        </div>
      ) : (
        <>
          {sticker && <div className="picker-sticker"><Sticker sticker={sticker} size={132} outline /></div>}
          {readout}
          {control}
        </>
      )}
      {(picker.minLabel || picker.maxLabel) && (
        <div className="picker-ends" style={{ color: colors.muted }}>
          <span>{picker.minLabel}</span>
          <span>{picker.maxLabel}</span>
        </div>
      )}
    </div>
  );
}

/** Counts up to 100 in big numbers, slower near the end. */
export function PercentLoader({ durationMs, step, title, accent, track, text, muted }: { durationMs: number; step: string; title?: string; accent: string; track: string; text: string; muted: string }) {
  const [percent, setPercent] = useState(0);
  useEffect(() => {
    const from = Date.now();
    const timer = setInterval(() => {
      const done = Math.min(1, (Date.now() - from) / (durationMs * 0.94));
      setPercent(Math.round((1 - (1 - done) ** 1.7) * 100));
      if (done === 1) clearInterval(timer);
    }, 50);
    return () => clearInterval(timer);
  }, [durationMs]);
  return (
    <div className="percent-loader" style={{ color: text }}>
      <strong>{percent}%</strong>
      <span className="percent-track" style={{ backgroundColor: track }}>
        <span style={{ width: `${percent}%`, backgroundColor: accent }} />
      </span>
      {title && <h2 className="blk-title">{title}</h2>}
      <p className="blk-subtitle" style={{ color: muted }}>{step}</p>
    </div>
  );
}
