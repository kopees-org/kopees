import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { backgroundFillCss, type BackgroundFill, type GradientStop } from '@kopees/core';
import { IconEyedropper, IconPlus, IconTrash } from '../icons';
import type { ColorAsset } from './flowAssets';
import {
  combineHexAlpha,
  formatHexColor,
  hsvToRgb,
  normalizeHexInput,
  parseHexColor,
  splitHexAlpha,
  type Hsva,
  type SavedColorStyle,
} from './colorMath';

interface BrowserEyeDropper {
  open(): Promise<{ sRGBHex: string }>;
}

declare global {
  interface Window {
    EyeDropper?: new () => BrowserEyeDropper;
  }
}

export interface ColorPickerPanelProps {
  /** Current hex value (#RRGGBB or #RRGGBBAA). Used when editing a solid color or stop. */
  value: string;
  onChange: (hex: string) => void;
  /** Optional external alpha (0..100), used when alpha is stored separately (e.g. gradient stop opacity). */
  alpha?: number;
  onAlphaChange?: (alpha: number) => void;
  /** Whether to allow editing alpha (default true). */
  allowAlpha?: boolean;
  /** Optional full BackgroundFill editing (shows Solid / Linear / Radial tabs inside the popover). */
  fill?: BackgroundFill;
  onFillChange?: (fill: BackgroundFill) => void;
  /** Fallback dark/light secondary color when converting a solid fill into a gradient. */
  gradientFallbackHex?: string;
  /** Flow theme colors shown as quick-pick style swatches. */
  flowColors: ColorAsset[];
  /** User-saved color styles persisted in browser storage. */
  savedStyles: SavedColorStyle[];
  onSaveStyle?: (name: string, color: string) => void;
  onDeleteStyle?: (id: string) => void;
  onClose?: () => void;
  ariaLabel?: string;
}

const POPOVER_W = 248;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function ColorPickerPanel({
  value,
  onChange,
  alpha: externalAlpha,
  onAlphaChange,
  allowAlpha = true,
  fill,
  onFillChange,
  gradientFallbackHex = '#141715',
  flowColors,
  savedStyles,
  onSaveStyle,
  onDeleteStyle,
  onClose,
  ariaLabel = 'Color picker',
}: ColorPickerPanelProps) {
  const isFillMode = Boolean(fill && onFillChange);
  const [activeStopIdx, setActiveStopIdx] = useState(0);

  // Determine the active hex & alpha being edited by the HSV controls.
  const activeStop: GradientStop | undefined =
    fill && fill.kind !== 'solid'
      ? fill.stops[Math.min(activeStopIdx, fill.stops.length - 1)]
      : undefined;

  const effectiveHex = activeStop
    ? activeStop.color
    : fill?.kind === 'solid'
      ? fill.color
      : value;

  const usesSeparateAlpha = Boolean(activeStop || (externalAlpha !== undefined && onAlphaChange));
  const initialSplit = splitHexAlpha(effectiveHex);
  const effectiveAlpha = activeStop
    ? activeStop.opacity
    : externalAlpha !== undefined
      ? externalAlpha
      : initialSplit.alpha;

  // Keep hue stable while dragging near white/black where RGB -> HSV loses hue.
  const [hsva, setHsva] = useState<Hsva>(() => {
    const parsed = parseHexColor(effectiveHex);
    return { ...parsed, a: effectiveAlpha };
  });
  const [hexDraft, setHexDraft] = useState<string>(initialSplit.rgbHex);
  const [addingStyle, setAddingStyle] = useState(false);
  const [styleName, setStyleName] = useState('');
  const [eyeDropperBusy, setEyeDropperBusy] = useState(false);

  const lastEmittedRef = useRef<string>('');
  const svRef = useRef<HTMLDivElement>(null);

  // Sync internal HSV when the external color prop changes (e.g. clicking another swatch or stop).
  useEffect(() => {
    const sig = `${effectiveHex}|${effectiveAlpha}`;
    if (sig === lastEmittedRef.current) return;
    const parsed = parseHexColor(effectiveHex);
    setHsva((prev) => ({
      h: parsed.s === 0 ? prev.h : parsed.h,
      s: parsed.s,
      v: parsed.v,
      a: effectiveAlpha,
    }));
    setHexDraft(splitHexAlpha(effectiveHex).rgbHex);
  }, [effectiveHex, effectiveAlpha]);

  const emitColor = useCallback(
    (next: Hsva) => {
      const clamped: Hsva = {
        h: ((next.h % 360) + 360) % 360,
        s: clamp(next.s, 0, 100),
        v: clamp(next.v, 0, 100),
        a: allowAlpha ? clamp(Math.round(next.a), 0, 100) : 100,
      };
      setHsva(clamped);
      const rgbHex = formatHexColor(clamped, { includeAlpha: false });
      setHexDraft(rgbHex);

      if (fill && onFillChange) {
        if (fill.kind === 'solid') {
          const outHex = formatHexColor(clamped, { includeAlpha: allowAlpha });
          lastEmittedRef.current = `${outHex}|${clamped.a}`;
          onFillChange({ kind: 'solid', color: outHex });
        } else {
          const idx = Math.min(activeStopIdx, fill.stops.length - 1);
          lastEmittedRef.current = `${rgbHex}|${clamped.a}`;
          onFillChange({
            ...fill,
            stops: fill.stops.map((st, i) =>
              i === idx ? { ...st, color: rgbHex, opacity: clamped.a } : st,
            ),
          });
        }
        return;
      }

      if (usesSeparateAlpha && onAlphaChange) {
        lastEmittedRef.current = `${rgbHex}|${clamped.a}`;
        onChange(rgbHex);
        onAlphaChange(clamped.a);
      } else {
        const outHex = formatHexColor(clamped, { includeAlpha: allowAlpha });
        lastEmittedRef.current = `${outHex}|${clamped.a}`;
        onChange(outHex);
      }
    },
    [allowAlpha, fill, onFillChange, activeStopIdx, usesSeparateAlpha, onAlphaChange, onChange],
  );

  const applySwatchHex = useCallback(
    (hex: string) => {
      const parsed = parseHexColor(hex);
      const nextAlpha = allowAlpha ? parsed.a : 100;
      emitColor({ ...parsed, a: nextAlpha });
    },
    [allowAlpha, emitColor],
  );

  const updateSvFromPointer = (clientX: number, clientY: number) => {
    const el = svRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const s = clamp(((clientX - rect.left) / rect.width) * 100, 0, 100);
    const v = clamp((1 - (clientY - rect.top) / rect.height) * 100, 0, 100);
    emitColor({ ...hsva, s, v });
  };

  const commitHexDraft = (raw: string) => {
    const norm = normalizeHexInput(raw);
    if (!norm) {
      setHexDraft(splitHexAlpha(effectiveHex).rgbHex);
      return;
    }
    const parsed = parseHexColor(norm);
    const alpha = norm.length === 9 && allowAlpha ? parsed.a : hsva.a;
    emitColor({ ...parsed, a: alpha });
  };

  const handleEyeDropper = async () => {
    if (typeof window === 'undefined' || !window.EyeDropper || eyeDropperBusy) return;
    setEyeDropperBusy(true);
    try {
      const result = await new window.EyeDropper().open();
      if (result?.sRGBHex) applySwatchHex(result.sRGBHex);
    } catch {
      // User pressed Escape to cancel the eyedropper.
    } finally {
      setEyeDropperBusy(false);
    }
  };

  const switchFillKind = (kind: BackgroundFill['kind']) => {
    if (!fill || !onFillChange) return;
    const currentHex = formatHexColor(hsva, { includeAlpha: false });
    if (kind === 'solid') {
      setActiveStopIdx(0);
      onFillChange({ kind: 'solid', color: currentHex });
    } else if (kind === 'linear') {
      const stops: GradientStop[] =
        fill.kind === 'solid'
          ? [
              { id: 's1', color: currentHex, position: 0, opacity: 100 },
              { id: 's2', color: gradientFallbackHex, position: 100, opacity: 100 },
            ]
          : fill.stops;
      setActiveStopIdx(0);
      onFillChange({
        kind: 'linear',
        angle: fill.kind === 'linear' ? fill.angle : 165,
        stops,
      });
    } else {
      const stops: GradientStop[] =
        fill.kind === 'solid'
          ? [
              { id: 's1', color: currentHex, position: 0, opacity: 100 },
              { id: 's2', color: gradientFallbackHex, position: 100, opacity: 100 },
            ]
          : fill.stops;
      setActiveStopIdx(0);
      onFillChange({ kind: 'radial', stops });
    }
  };

  const hueColor = formatHexColor({ h: hsva.h, s: 100, v: 100, a: 100 }, { includeAlpha: false });
  const { r, g, b } = hsvToRgb(hsva.h, hsva.s, hsva.v);
  const opaqueRgbCss = `rgb(${r}, ${g}, ${b})`;
  const currentCombinedHex = combineHexAlpha(formatHexColor(hsva, { includeAlpha: false }), hsva.a);
  const hasEyeDropper = typeof window !== 'undefined' && typeof window.EyeDropper === 'function';

  return (
    <div
      className="cp-popover"
      role="dialog"
      aria-label={ariaLabel}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose?.();
        }
      }}
    >
      {/* Solid / Linear / Radial tabs when editing a BackgroundFill */}
      {isFillMode && fill && onFillChange && (
        <div className="cp-fill-section">
          <div className="segmented cp-mode-tabs" role="tablist" aria-label="Fill type">
            {(
              [
                ['solid', 'Solid'],
                ['linear', 'Linear'],
                ['radial', 'Radial'],
              ] as const
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                role="tab"
                aria-selected={fill.kind === kind}
                className={fill.kind === kind ? 'active' : ''}
                onClick={() => switchFillKind(kind)}
              >
                {label}
              </button>
            ))}
          </div>

          {fill.kind !== 'solid' && (
            <div className="cp-gradient-controls">
              <div
                className="cp-gradient-bar"
                style={{ background: backgroundFillCss(fill) }}
                aria-hidden="true"
              />
              <div className="cp-stop-pills" role="group" aria-label="Gradient stops">
                {fill.stops.map((stop, idx) => {
                  const selected = idx === Math.min(activeStopIdx, fill.stops.length - 1);
                  return (
                    <button
                      key={stop.id}
                      type="button"
                      className={`cp-stop-pill ${selected ? 'is-selected' : ''}`}
                      aria-pressed={selected}
                      aria-label={`Select stop ${idx + 1} at ${stop.position}%`}
                      onClick={() => setActiveStopIdx(idx)}
                    >
                      <span className="cp-mini-swatch" style={{ background: stop.color }} aria-hidden="true" />
                      <span className="tabular">{stop.position}%</span>
                    </button>
                  );
                })}
                {fill.stops.length < 6 && (
                  <button
                    type="button"
                    className="cp-stop-add"
                    aria-label="Add gradient stop"
                    title="Add stop"
                    onClick={() => {
                      const nextStop: GradientStop = {
                        id: `st_${Date.now().toString(36).slice(-4)}`,
                        color: formatHexColor(hsva, { includeAlpha: false }),
                        position: 50,
                        opacity: 100,
                      };
                      const nextStops = [...fill.stops, nextStop];
                      onFillChange({ ...fill, stops: nextStops });
                      setActiveStopIdx(nextStops.length - 1);
                    }}
                  >
                    <IconPlus size={11} />
                  </button>
                )}
              </div>

              {activeStop && (
                <div className="cp-stop-meta">
                  <label className="cp-mini-num">
                    <span>Pos</span>
                    <input
                      type="number"
                      aria-label="Selected stop position percent"
                      min={0}
                      max={100}
                      value={activeStop.position}
                      onChange={(e) => {
                        const position = clamp(Number(e.target.value) || 0, 0, 100);
                        const idx = Math.min(activeStopIdx, fill.stops.length - 1);
                        onFillChange({
                          ...fill,
                          stops: fill.stops.map((st, i) => (i === idx ? { ...st, position } : st)),
                        });
                      }}
                    />
                    <span>%</span>
                  </label>
                  {fill.kind === 'linear' && (
                    <label className="cp-mini-num">
                      <span>Angle</span>
                      <input
                        type="number"
                        aria-label="Gradient angle degrees"
                        min={0}
                        max={360}
                        value={fill.angle}
                        onChange={(e) =>
                          onFillChange({
                            ...fill,
                            angle: clamp(Number(e.target.value) || 0, 0, 360),
                          })
                        }
                      />
                      <span>°</span>
                    </label>
                  )}
                  {fill.stops.length > 2 && (
                    <button
                      type="button"
                      className="mini-icon-btn danger"
                      aria-label="Remove selected stop"
                      title="Remove stop"
                      onClick={() => {
                        const idx = Math.min(activeStopIdx, fill.stops.length - 1);
                        const nextStops = fill.stops.filter((_, i) => i !== idx);
                        setActiveStopIdx(Math.max(0, idx - 1));
                        onFillChange({ ...fill, stops: nextStops });
                      }}
                    >
                      <IconTrash size={11} />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Saturation / Brightness 2D Canvas */}
      <div
        ref={svRef}
        className="cp-sv-square"
        style={{ backgroundColor: hueColor }}
        role="slider"
        tabIndex={0}
        aria-label="Color saturation and brightness"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(hsva.s)}
        aria-valuetext={`Saturation ${Math.round(hsva.s)}%, brightness ${Math.round(hsva.v)}%`}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          updateSvFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.buttons !== 1) return;
          updateSvFromPointer(e.clientX, e.clientY);
        }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 10 : 2;
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            emitColor({ ...hsva, s: hsva.s + step });
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            emitColor({ ...hsva, s: hsva.s - step });
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            emitColor({ ...hsva, v: hsva.v + step });
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            emitColor({ ...hsva, v: hsva.v - step });
          }
        }}
      >
        <div className="cp-sv-white" aria-hidden="true" />
        <div className="cp-sv-black" aria-hidden="true" />
        <span
          className="cp-sv-thumb"
          aria-hidden="true"
          style={{
            left: `${hsva.s}%`,
            top: `${100 - hsva.v}%`,
            backgroundColor: opaqueRgbCss,
          }}
        />
      </div>

      {/* Hue + Alpha sliders + Eyedropper */}
      <div className="cp-sliders-row">
        <button
          type="button"
          className="cp-eyedropper-btn"
          aria-label="Pick color from screen"
          title={hasEyeDropper ? 'Pick color from screen' : 'Eyedropper requires Chrome or Edge'}
          disabled={!hasEyeDropper || eyeDropperBusy}
          onClick={() => void handleEyeDropper()}
        >
          <IconEyedropper size={14} />
        </button>

        <div className="cp-sliders-col">
          <input
            type="range"
            className="cp-hue-slider"
            aria-label="Hue"
            min={0}
            max={359}
            value={Math.round(hsva.h) % 360}
            onChange={(e) => emitColor({ ...hsva, h: Number(e.target.value) })}
          />
          {allowAlpha && (
            <div className="cp-alpha-track">
              <div
                className="cp-alpha-grad"
                aria-hidden="true"
                style={{
                  background: `linear-gradient(90deg, rgba(${r}, ${g}, ${b}, 0) 0%, ${opaqueRgbCss} 100%)`,
                }}
              />
              <input
                type="range"
                className="cp-alpha-slider"
                aria-label="Opacity percentage"
                min={0}
                max={100}
                value={hsva.a}
                onChange={(e) => emitColor({ ...hsva, a: Number(e.target.value) })}
              />
            </div>
          )}
        </div>
      </div>

      {/* HEX + Alpha Inputs */}
      <div className="cp-inputs-row">
        <label className="cp-hex-field">
          <span className="cp-field-tag">HEX</span>
          <input
            aria-label="Hex color code"
            autoComplete="off"
            spellCheck={false}
            value={hexDraft}
            onChange={(e) => {
              const nextRaw = e.target.value;
              setHexDraft(nextRaw);
              const cleaned = nextRaw.trim().replace(/^#/, '');
              if (/^[0-9a-fA-F]{6}$/.test(cleaned) || /^[0-9a-fA-F]{8}$/.test(cleaned)) {
                const parsed = parseHexColor(nextRaw);
                const alpha = cleaned.length === 8 && allowAlpha ? parsed.a : hsva.a;
                emitColor({ ...parsed, a: alpha });
              }
            }}
            onBlur={() => commitHexDraft(hexDraft)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitHexDraft(hexDraft);
              }
            }}
          />
        </label>

        {allowAlpha && (
          <label className="cp-alpha-field">
            <input
              type="number"
              aria-label="Alpha percentage"
              className="tabular"
              min={0}
              max={100}
              value={hsva.a}
              onChange={(e) => emitColor({ ...hsva, a: Number(e.target.value) || 0 })}
            />
            <span className="cp-field-tag">%</span>
          </label>
        )}
      </div>

      {/* Flow Colors & Saved Color Styles */}
      <div className="cp-styles-section">
        <div className="cp-styles-head">
          <span className="cp-styles-title">Color styles</span>
          {onSaveStyle && !addingStyle && (
            <button
              type="button"
              className="ghost-sm-btn"
              onClick={() => {
                setAddingStyle(true);
                setStyleName('');
              }}
            >
              <IconPlus size={11} /> New color style
            </button>
          )}
        </div>

        {addingStyle && onSaveStyle && (
          <form
            className="cp-new-style-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!styleName.trim()) return;
              onSaveStyle(styleName.trim(), currentCombinedHex);
              setAddingStyle(false);
              setStyleName('');
            }}
          >
            <input
              aria-label="New color style name"
              autoComplete="off"
              autoFocus
              placeholder="Style name…"
              value={styleName}
              onChange={(e) => setStyleName(e.target.value)}
            />
            <button type="submit" className="ghost-sm-btn" disabled={!styleName.trim()}>
              Save
            </button>
            <button type="button" className="ghost-sm-btn" onClick={() => setAddingStyle(false)}>
              Cancel
            </button>
          </form>
        )}

        {flowColors.length > 0 && (
          <div className="cp-swatch-grid" role="group" aria-label="Flow colors">
            {flowColors.map((asset) => {
              const active = normalizeHexInput(asset.value) === normalizeHexInput(currentCombinedHex);
              return (
                <button
                  key={asset.token}
                  type="button"
                  className={`cp-swatch-chip ${active ? 'is-active' : ''}`}
                  title={`${asset.label} (${asset.value})`}
                  aria-label={`Use ${asset.label} ${asset.value}`}
                  onClick={() => applySwatchHex(asset.value)}
                >
                  <span className="cp-swatch-fill" style={{ background: asset.value }} aria-hidden="true" />
                </button>
              );
            })}
          </div>
        )}

        {savedStyles.length > 0 && (
          <ul className="cp-saved-list" aria-label="Saved color styles">
            {savedStyles.map((style) => {
              const active = normalizeHexInput(style.color) === normalizeHexInput(currentCombinedHex);
              return (
                <li key={style.id} className={`cp-saved-row ${active ? 'is-active' : ''}`}>
                  <button
                    type="button"
                    className="cp-saved-pick"
                    aria-label={`Apply color style ${style.name} (${style.color})`}
                    onClick={() => applySwatchHex(style.color)}
                  >
                    <span className="cp-mini-swatch" style={{ background: style.color }} aria-hidden="true" />
                    <span className="cp-saved-name">{style.name}</span>
                    <span className="cp-saved-hex tabular" translate="no">
                      {style.color}
                    </span>
                  </button>
                  {onDeleteStyle && (
                    <button
                      type="button"
                      className="cp-saved-remove"
                      aria-label={`Delete color style ${style.name}`}
                      onClick={() => onDeleteStyle(style.id)}
                    >
                      ×
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

export interface ColorPickerTriggerProps
  extends Omit<ColorPickerPanelProps, 'onClose' | 'fill' | 'onFillChange'> {
  id?: string;
  /** Show the hex text next to the swatch (default true). */
  showHex?: boolean;
  /** Compact mode for dense rows like gradient stops. */
  compact?: boolean;
}

/** Puts a popover next to its button, and closes it with Escape or a press outside. */
export function useAnchoredPopover(open: boolean, onClose: () => void, { width = POPOVER_W, height = 380 } = {}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const margin = 10;
    let left = rect.right - width;
    if (left < margin) left = margin;
    if (left + width > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - width - margin);
    }
    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - margin) {
      top = Math.max(margin, rect.top - height - 6);
    }
    setPos({ top: Math.round(top), left: Math.round(left) });
  }, [open, width, height]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  return { triggerRef, popoverRef, pos };
}

/** Compact swatch button that opens the Color Picker v2 popover. Replaces native <input type="color">. */
export function ColorPickerTrigger({
  id,
  showHex = true,
  compact = false,
  value,
  alpha,
  ariaLabel,
  ...panelProps
}: ColorPickerTriggerProps) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { triggerRef, popoverRef, pos } = useAnchoredPopover(open, close);
  const { rgbHex, alpha: hexAlpha } = splitHexAlpha(value);
  const displayAlpha = alpha !== undefined ? alpha : hexAlpha;
  const shown = displayAlpha < 100 ? `${rgbHex} ${displayAlpha}%` : rgbHex;

  return (
    <>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        className={`cp-trigger ${compact ? 'is-compact' : ''} ${open ? 'is-open' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${ariaLabel ?? 'Pick color'}, ${shown}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="cp-trigger-checker" aria-hidden="true">
          <span
            className="cp-trigger-swatch"
            style={{ background: alpha !== undefined ? combineHexAlpha(rgbHex, alpha) : value }}
          />
        </span>
        {showHex && (
          <span className="cp-trigger-hex tabular" translate="no">
            {rgbHex}
          </span>
        )}
        {showHex && displayAlpha < 100 && (
          <span className="cp-trigger-alpha tabular">{displayAlpha}%</span>
        )}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div ref={popoverRef} className="cp-portal" style={{ top: pos.top, left: pos.left }}>
            <ColorPickerPanel
              value={value}
              alpha={alpha}
              ariaLabel={ariaLabel}
              onClose={() => {
                close();
                triggerRef.current?.focus();
              }}
              {...panelProps}
            />
          </div>,
          document.body,
        )}
    </>
  );
}

export interface FillPickerTriggerProps {
  id?: string;
  fill: BackgroundFill;
  onFillChange: (fill: BackgroundFill) => void;
  gradientFallbackHex?: string;
  flowColors: ColorAsset[];
  savedStyles: SavedColorStyle[];
  onSaveStyle?: (name: string, color: string) => void;
  onDeleteStyle?: (id: string) => void;
  ariaLabel?: string;
}

/** Full-width fill trigger (Solid, Linear, Radial) opening the Color Picker v2 popover with mode tabs. */
export function FillPickerTrigger({
  id,
  fill,
  onFillChange,
  gradientFallbackHex,
  flowColors,
  savedStyles,
  onSaveStyle,
  onDeleteStyle,
  ariaLabel = 'Edit fill color or gradient',
}: FillPickerTriggerProps) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { triggerRef, popoverRef, pos } = useAnchoredPopover(open, close);

  const label =
    fill.kind === 'solid'
      ? `Solid · ${splitHexAlpha(fill.color).rgbHex}`
      : fill.kind === 'linear'
        ? `Linear · ${fill.angle}° (${fill.stops.length} stops)`
        : `Radial · ${fill.stops.length} stops`;

  return (
    <>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        className={`cp-fill-trigger ${open ? 'is-open' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${ariaLabel}, ${label}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="cp-trigger-checker" aria-hidden="true">
          <span className="cp-trigger-swatch" style={{ background: backgroundFillCss(fill) }} />
        </span>
        <span className="cp-fill-label tabular" translate="no">
          {label}
        </span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div ref={popoverRef} className="cp-portal" style={{ top: pos.top, left: pos.left }}>
            <ColorPickerPanel
              value={fill.kind === 'solid' ? fill.color : fill.stops[0]?.color ?? '#090909'}
              onChange={(hex) => {
                if (fill.kind === 'solid') onFillChange({ kind: 'solid', color: hex });
              }}
              fill={fill}
              onFillChange={onFillChange}
              gradientFallbackHex={gradientFallbackHex}
              flowColors={flowColors}
              savedStyles={savedStyles}
              onSaveStyle={onSaveStyle}
              onDeleteStyle={onDeleteStyle}
              ariaLabel={ariaLabel}
              onClose={() => {
                close();
                triggerRef.current?.focus();
              }}
            />
          </div>,
          document.body,
        )}
    </>
  );
}
