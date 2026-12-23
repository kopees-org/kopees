import React, { useEffect, useRef, useState } from 'react';
import { axisTicks, type Bucket, type Series, type Unit } from './analytics';
import { formatCount } from './results';

const HEIGHT = 300;
const PAD = { top: 12, right: 16, bottom: 28, left: 56 };
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const formatBucket = ({ from, to }: Bucket) =>
  from === to ? shortDate.format(Date.parse(from)) : `${shortDate.format(Date.parse(from))} to ${shortDate.format(Date.parse(to))}`;
const formatTime = (seconds: number) =>
  seconds < 60 ? `${seconds}s` : seconds % 60 === 0 ? `${seconds / 60}m` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
const formatMs = (ms: number) => (ms < 1000 ? `${ms} ms` : `${Math.round(ms / 100) / 10} s`);

export const formatValue = (v: number | null, unit: Unit, none = 'No starts') =>
  v === null ? none : unit === 'percent' ? `${v}%` : unit === 'seconds' ? formatTime(v) : unit === 'ms' ? formatMs(v) : formatCount(v);

/** Splits a line where a value is missing, so a gap doesn't read as a drop to zero. */
function segments(points: Array<{ x: number; y: number } | null>): Array<Array<{ x: number; y: number }>> {
  const out: Array<Array<{ x: number; y: number }>> = [[]];
  for (const p of points) {
    if (p) out.at(-1)!.push(p);
    else if (out.at(-1)!.length > 0) out.push([]);
  }
  return out.filter((s) => s.length > 0);
}

/** Lines over time. Pointing at it, or the arrow keys, shows every line's value on that date. */
export function LineChart({
  label,
  buckets,
  series,
  unit,
  none,
  marks = [],
}: {
  label: string;
  buckets: Bucket[];
  series: Series[];
  unit: Unit;
  /** Says why a value is missing. */
  none?: string;
  /** What changed in each bucket. */
  marks?: string[][];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(760);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(Math.max(280, entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const ticks = axisTicks(Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0))), unit);
  const max = ticks.at(-1)!;
  const last = buckets.length - 1;
  const plotWidth = width - PAD.left - PAD.right;
  const x = (i: number) => PAD.left + (last === 0 ? plotWidth / 2 : (i / last) * plotWidth);
  const y = (v: number) => HEIGHT - PAD.bottom - (v / max) * (HEIGHT - PAD.top - PAD.bottom);
  const labelEvery = Math.max(1, Math.ceil(buckets.length / Math.max(2, Math.floor(plotWidth / 90))));
  const shown = active === null ? null : Math.min(active, last);

  return (
    <div
      ref={ref}
      className="chart"
      role="group"
      tabIndex={0}
      aria-label={`${label}. Use the left and right arrow keys to read each date.`}
      onPointerMove={(e) => {
        const at = (e.clientX - e.currentTarget.getBoundingClientRect().left - PAD.left) / plotWidth;
        setActive(Math.max(0, Math.min(last, Math.round(at * last))));
      }}
      onPointerLeave={() => setActive(null)}
      onBlur={() => setActive(null)}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const step = e.key === 'ArrowLeft' ? -1 : 1;
        setActive((i) => (i === null ? last : Math.max(0, Math.min(last, i + step))));
      }}
    >
      <svg width={width} height={HEIGHT} aria-hidden="true">
        {ticks.map((t) => (
          <g key={t}>
            <line className="chart-grid" x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} />
            <text className="chart-tick" x={PAD.left - 8} y={y(t) + 4} textAnchor="end">
              {formatValue(t, unit)}
            </text>
          </g>
        ))}
        {buckets.map(
          (b, i) =>
            (last - i) % labelEvery === 0 && (
              <text key={b.from} className="chart-tick" x={x(i)} y={HEIGHT - 8} textAnchor={i === last && last > 0 ? 'end' : 'middle'}>
                {shortDate.format(Date.parse(b.from))}
              </text>
            ),
        )}
        {marks.map(
          (texts, i) => texts.length > 0 && <line key={buckets[i]!.from} className="chart-mark" x1={x(i)} x2={x(i)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />,
        )}
        {shown !== null && <line className="chart-cursor" x1={x(shown)} x2={x(shown)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
        {series.map((s) => {
          const lines = segments(s.values.map((v, i) => (v === null ? null : { x: x(i), y: y(v) })));
          return (
            <g key={s.id} className={`chart-s${s.slot}`}>
              {lines.map((line) => (
                <React.Fragment key={line[0]!.x}>
                  {series.length === 1 && line.length > 1 && (
                    <polygon
                      className="chart-area"
                      points={[`${line[0]!.x},${y(0)}`, ...line.map((p) => `${p.x},${p.y}`), `${line.at(-1)!.x},${y(0)}`].join(' ')}
                    />
                  )}
                  <polyline className="chart-line" points={line.map((p) => `${p.x},${p.y}`).join(' ')} />
                  {line.length === 1 && <circle className="chart-dot" cx={line[0]!.x} cy={line[0]!.y} r={4} />}
                </React.Fragment>
              ))}
              {shown !== null && s.values[shown] != null && <circle className="chart-dot" cx={x(shown)} cy={y(s.values[shown]!)} r={4.5} />}
            </g>
          );
        })}
      </svg>
      {shown !== null && (
        <div
          className="chart-tip"
          role="status"
          style={x(shown) > width / 2 ? { right: width - x(shown) + 12 } : { left: x(shown) + 12 }}
        >
          <div>{formatBucket(buckets[shown]!)}</div>
          {series.map((s) => (
            <div key={s.id} className={`chart-tip-row chart-s${s.slot}`}>
              <span className="chart-key" aria-hidden="true" />
              <strong>{formatValue(s.values[shown] ?? null, unit, none)}</strong>
              <span>{s.label}</span>
            </div>
          ))}
          {marks[shown]?.map((text) => (
            <div key={text} className="chart-tip-mark">
              {text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
