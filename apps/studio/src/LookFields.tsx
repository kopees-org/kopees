import React, { Suspense, createContext, lazy, useContext, useId, useState } from 'react';
import { STICKERS, STICKER_NAMES, type Block, type DecorItem, type NumberPicker, type ScreenDecor } from '@kopees/core';
import { ColorPickerTrigger, type ColorPickerTriggerProps } from './shell/ColorPicker';
import { FileLibrary } from './FileLibrary';
import { IconPlus, IconTrash } from './icons';
import { Sticker } from './StickerArt';
import { fileUrl } from './uploads';

const PictureIconField = lazy(() => import('./IconFields').then((m) => ({ default: m.PictureIconField })));
/** An icon's address as a picture, up to its color. */
const ICON_PICTURE = /^(.*\/v1\/icons\/.+\/)([0-9A-F]{6})\.png$/;

/** The flow's colors and the saved ones, for every color picker below. */
export const LookColors = createContext<Pick<ColorPickerTriggerProps, 'flowColors' | 'savedStyles' | 'onSaveStyle' | 'onDeleteStyle'>>({ flowColors: [], savedStyles: [] });

/** The inspector's fields for stickers, layouts, pickers and moving backgrounds. */

const wordsOf = (name: string) => name.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export function Choice<T extends string>({ label, value, options, onChange }: { label: React.ReactNode; value: T; options: Array<[T, string]>; onChange: (value: T) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
    </div>
  );
}

export function Amount({ label, value, min, max, step = 1, unit = '', onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (value: number) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label} (<span className="tabular">{value}{unit}</span>)</label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

export function NumberField({ label, value, step = 1, onChange }: { label: string; value: number; step?: number; onChange: (value: number) => void }) {
  return (
    <label className="fig-num-input">
      <span>{label}</span>
      <input
        type="number"
        aria-label={label}
        step={step}
        value={value}
        onChange={(e) => {
          const next = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(next)) onChange(next);
        }}
      />
    </label>
  );
}

function TextField({ label, value, placeholder, maxLength, onChange }: { label: React.ReactNode; value: string; placeholder?: string; maxLength?: number; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} autoComplete="off" placeholder={placeholder} maxLength={maxLength} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="checkbox-chip">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function ColorField({ label, value, fallback, onChange }: { label: React.ReactNode; value: string | undefined; fallback: string; onChange: (hex: string | undefined) => void }) {
  return (
    <div className="color-field">
      <span className="color-field-label">
        {label}{' '}
        {value && <button type="button" className="ghost-sm-btn" onClick={() => onChange(undefined)}>Reset</button>}
      </span>
      <div className="color-control">
        <ColorPickerTrigger {...useContext(LookColors)} value={value ?? fallback} onChange={onChange} ariaLabel={typeof label === 'string' ? label : 'Color'} />
      </div>
    </div>
  );
}

/** Choose a built-in sticker or an uploaded picture, or type an emoji or a picture's https address. */
export function StickerField({ label, value, onChange }: { label: string; value: string | undefined; onChange: (sticker: string | undefined) => void }) {
  const [open, setOpen] = useState(false);
  const { flowColors } = useContext(LookColors);
  const icon = ICON_PICTURE.exec(value ?? '');
  const drawn = value !== undefined && Object.prototype.hasOwnProperty.call(STICKERS, value);
  return (
    <div className="look-fields" style={{ gap: 6 }}>
      <div className="sticker-field">
        <button type="button" className="sticker-now" aria-label={`Choose ${label}`} aria-expanded={open} onClick={() => setOpen(!open)}>
          {value ? <Sticker sticker={value} size={24} /> : <IconPlus size={12} />}
        </button>
        <input
          aria-label={`${label}: emoji or picture address`}
          autoComplete="off"
          spellCheck={false}
          maxLength={600}
          placeholder="Emoji or https:// picture…"
          value={drawn ? '' : (value ?? '')}
          onChange={(e) => onChange(e.target.value || undefined)}
        />
        {value && (
          <button type="button" className="icon-btn danger" aria-label={`Remove ${label}`} onClick={() => onChange(undefined)}>
            <IconTrash size={12} />
          </button>
        )}
      </div>
      {open && (
        <div className="sticker-sheet" role="group" aria-label={label}>
          {STICKER_NAMES.map((name) => (
            <button key={name} type="button" aria-label={wordsOf(name)} title={wordsOf(name)} aria-pressed={value === name} onClick={() => { onChange(name); setOpen(false); }}>
              <Sticker sticker={name} size={28} />
            </button>
          ))}
        </div>
      )}
      {icon && <ColorField label="Icon color" value={undefined} fallback={`#${icon[2]}`} onChange={(hex) => hex && onChange(`${icon[1]}${hex.slice(1, 7).toUpperCase()}.png`)} />}
      {open && fileUrl('').startsWith('https://') && (
        <Suspense fallback={<div className="font-trigger" />}>
          <PictureIconField value={value} color={flowColors.find((c) => c.token === 'primary')?.value ?? '#3B82F6'} onChange={(url) => { onChange(url); setOpen(false); }} />
        </Suspense>
      )}
      {/* A sticker can only be an https picture, so a server on plain http has no uploads here. */}
      {open && fileUrl('').startsWith('https://') && (
        <FileLibrary kind="picture" current={value ?? ''} onPick={(url) => { onChange(url); setOpen(false); }} />
      )}
    </div>
  );
}

/** An uploaded photo, or a photo's address. An address is only kept once it's complete. */
export function PhotoField({ label, value, onChange }: { label: string; value: string | undefined; onChange: (photo: string | undefined) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="look-fields" style={{ gap: 6 }}>
      <div className="sticker-field">
        <button type="button" className="sticker-now photo-now" aria-label={`Choose ${label}`} aria-expanded={open} onClick={() => setOpen(!open)}>
          {value ? <img src={value} alt="" /> : <IconPlus size={12} />}
        </button>
        <input
          key={value ?? ''}
          type="url"
          aria-label={`${label}: address`}
          autoComplete="off"
          spellCheck={false}
          maxLength={600}
          placeholder="Photo: https://…"
          defaultValue={value ?? ''}
          onBlur={(e) => {
            const photo = e.target.value.trim() || undefined;
            if (photo !== value && (!photo || /^https:\/\/[^\s/]+\.\S+$/.test(photo))) onChange(photo);
          }}
        />
        {value && (
          <button type="button" className="icon-btn danger" aria-label={`Remove ${label}`} onClick={() => onChange(undefined)}>
            <IconTrash size={12} />
          </button>
        )}
      </div>
      {open && <FileLibrary kind="picture" current={value ?? ''} onPick={(url) => { onChange(url); setOpen(false); }} />}
    </div>
  );
}

const PICKER_START: NumberPicker = { style: 'ruler', min: 0, max: 100, step: 1, initial: 50, unit: '', altUnit: 'none' };

/** What a person measures most often, ready to use. */
const PICKER_PRESETS: Array<[string, NumberPicker]> = [
  ['Height', { style: 'tall_ruler', min: 120, max: 220, step: 1, initial: 170, unit: 'cm', altUnit: 'ft_in', stickers: ['person'] }],
  ['Weight', { style: 'ruler', min: 35, max: 200, step: 0.5, initial: 70, unit: 'kg', altUnit: 'lb' }],
  ['Age', { style: 'ruler', min: 13, max: 100, step: 1, initial: 30, unit: 'years', altUnit: 'none' }],
  ['Days a week', { style: 'slider', min: 1, max: 7, step: 1, initial: 3, unit: 'days', altUnit: 'none', stickers: ['sprout', 'bolt', 'flame'] }],
];

function PickerFields({ picker, onChange }: { picker: NumberPicker; onChange: (picker: NumberPicker) => void }) {
  const set = (part: Partial<NumberPicker>) => onChange({ ...picker, ...part });
  const stickers = picker.stickers ?? [];
  const most = picker.style === 'slider' ? 8 : 1;
  return (
    <>
      <div className="quick-emoji-strip" role="group" aria-label="Ready-made pickers">
        {PICKER_PRESETS.map(([name, preset]) => (
          <button key={name} type="button" className="ghost-sm-btn" onClick={() => onChange(preset)}>{name}</button>
        ))}
      </div>
      <Choice label="Style" value={picker.style} options={[['ruler', 'Ruler'], ['tall_ruler', 'Tall ruler'], ['slider', 'Slider']]} onChange={(style) => set({ style })} />
      <div className="fig-grid-2">
        <NumberField label="From" value={picker.min} onChange={(min) => set({ min })} />
        <NumberField label="To" value={picker.max} onChange={(max) => set({ max })} />
        <NumberField label="Step" step={0.1} value={picker.step} onChange={(step) => step >= 0.1 && set({ step })} />
        <NumberField label="Starts at" value={picker.initial} onChange={(initial) => set({ initial })} />
      </div>
      <div className="fig-grid-2">
        <TextField label="Unit" value={picker.unit} maxLength={12} placeholder="kg…" onChange={(unit) => set({ unit })} />
        <Choice label="Second unit" value={picker.altUnit} options={[['none', 'None'], ['ft_in', 'Feet (from cm)'], ['lb', 'Pounds (from kg)']]} onChange={(altUnit) => set({ altUnit })} />
      </div>
      {picker.style === 'slider' && (
        <div className="fig-grid-2">
          <TextField label="Low end says" value={picker.minLabel ?? ''} maxLength={40} onChange={(v) => set({ minLabel: v || undefined })} />
          <TextField label="High end says" value={picker.maxLabel ?? ''} maxLength={40} onChange={(v) => set({ maxLabel: v || undefined })} />
        </div>
      )}
      <div className="sublist">
        <div className="sublist-header">
          <span>{picker.style === 'slider' ? 'Stickers, low to high' : 'Sticker'}</span>
          {stickers.length < most && (
            <button type="button" className="ghost-sm-btn" onClick={() => set({ stickers: [...stickers, 'star'] })}><IconPlus size={12} /> Add</button>
          )}
        </div>
        {stickers.map((sticker, i) => (
          <StickerField
            key={i}
            label={`Picker sticker ${i + 1}`}
            value={sticker}
            onChange={(next) => {
              const list = next ? stickers.map((s, k) => (k === i ? next : s)) : stickers.filter((_, k) => k !== i);
              set({ stickers: list.length > 0 ? list : undefined });
            }}
          />
        ))}
      </div>
    </>
  );
}

const CARD_LAYOUTS = { list: 'List', grid: 'Grid', carousel: 'Swipe cards', marquee: 'Drifting sideways', columns: 'Drifting up' } as const;

type Edit = (updater: (block: Block) => Block) => void;

/** The newer looks of an element, below its own fields. Nothing for elements that have none. */
export function BlockLookFields({ block, onEdit, tag }: { block: Block; onEdit: Edit; tag: (field: string) => React.ReactNode }) {
  const patch = (part: Record<string, unknown>) => onEdit((b) => (b.type === block.type ? ({ ...b, ...part } as Block) : b));

  switch (block.type) {
    case 'heading':
      return (
        <div className="look-fields">
          <TextField label={<>Marked words {tag('highlight')}</>} value={block.highlight ?? ''} maxLength={80} placeholder="Some of the headline’s words…" onChange={(v) => patch({ highlight: v || undefined })} />
          {block.highlight && <ColorField label="Marker color" value={block.highlightColor} fallback="#FFD84D" onChange={(highlightColor) => patch({ highlightColor })} />}
        </div>
      );

    case 'media':
      return (
        <div className="look-fields">
          <div className="sublist-header"><span>Sticker instead of the asset {tag('sticker')}</span></div>
          <StickerField label="Sticker" value={block.sticker} onChange={(sticker) => patch({ sticker })} />
          {block.sticker && <Amount label="Sticker size" value={block.stickerSize ?? 200} min={32} max={420} unit=" px" onChange={(stickerSize) => patch({ stickerSize })} />}
          <Check label="Show on a drawn phone" checked={block.frame === 'phone'} onChange={(on) => patch({ frame: on ? 'phone' : 'none' })} />
        </div>
      );

    case 'quiz_single':
    case 'quiz_multi':
      return (
        <div className="look-fields">
          <Choice label={<>Layout {tag('display')}</>} value={block.display ?? 'list'} options={[['list', 'List'], ['tiles', 'Picture tiles'], ['chips', 'Small pills']]} onChange={(display) => patch({ display })} />
          <div className="sublist">
            <div className="sublist-header"><span>Stickers instead of emoji</span></div>
            {block.options.map((option, i) => (
              <StickerField
                key={option.id}
                label={`Sticker for ${option.label || `option ${i + 1}`}`}
                value={option.sticker}
                onChange={(sticker) => onEdit((b) => (b.type === 'quiz_single' || b.type === 'quiz_multi' ? { ...b, options: b.options.map((o) => (o.id === option.id ? { ...o, sticker } : o)) } : b))}
              />
            ))}
          </div>
        </div>
      );

    case 'text_input':
      return (
        <div className="look-fields">
          <Check label="Ask for a number with a ruler or slider" checked={Boolean(block.picker)} onChange={(on) => patch({ picker: on ? PICKER_START : undefined })} />
          {block.picker && <PickerFields picker={block.picker} onChange={(picker) => patch({ picker })} />}
        </div>
      );

    case 'social_proof':
      return (
        <div className="look-fields">
          {block.sample && (
            <div className="sample-note" role="note">
              <span>These are example reviews. Replace the rating and the quotes with real ones from your customers. The flow can’t be published before that.</span>
              <button type="button" className="ghost-sm-btn" onClick={() => patch({ sample: undefined })}>These are real now</button>
            </div>
          )}
          <Choice
            label={<>Layout {tag('display')}</>}
            value={block.display ?? 'list'}
            options={(['list', 'carousel', 'marquee', 'columns'] as const).map((key) => [key, CARD_LAYOUTS[key]])}
            onChange={(display) => patch({ display })}
          />
          {block.testimonials.map((item, i) => {
            const set = (part: Partial<typeof item>) =>
              onEdit((b) => (b.type === 'social_proof' ? { ...b, testimonials: b.testimonials.map((one, k) => (k === i ? { ...one, ...part } : one)) } : b));
            return (
              <div key={i} className="option-card-editor">
                <StickerField label={`Picture for ${item.author || `review ${i + 1}`}`} value={item.sticker} onChange={(sticker) => set({ sticker })} />
                <ColorField label={`Card color ${i + 1}`} value={item.color} fallback="#FFFFFF" onChange={(color) => set({ color })} />
              </div>
            );
          })}
        </div>
      );

    case 'feature_list':
      return (
        <div className="look-fields">
          <Choice
            label={<>Layout {tag('display')}</>}
            value={block.display ?? 'list'}
            options={(['list', 'grid', 'carousel', 'marquee', 'columns'] as const).map((key) => [key, CARD_LAYOUTS[key]])}
            onChange={(display) => patch({ display })}
          />
          {block.items.map((item, i) => {
            const set = (part: Partial<typeof item>) =>
              onEdit((b) => (b.type === 'feature_list' ? { ...b, items: b.items.map((one) => (one.id === item.id ? { ...one, ...part } : one)) } : b));
            return (
              <div key={item.id} className="option-card-editor">
                <StickerField label={`Sticker for ${item.title || `item ${i + 1}`}`} value={item.sticker} onChange={(sticker) => set({ sticker })} />
                <PhotoField label={`Photo for ${item.title || `item ${i + 1}`}`} value={item.photo} onChange={(photo) => set({ photo })} />
                <ColorField label={`Card color ${i + 1}`} value={item.color} fallback="#FFFFFF" onChange={(color) => set({ color })} />
              </div>
            );
          })}
        </div>
      );

    case 'loader':
      return (
        <div className="look-fields">
          <Choice label={<>Shows {tag('display')}</>} value={block.display ?? 'steps'} options={[['steps', 'Steps with check marks'], ['percent', 'Counting to 100%']]} onChange={(display) => patch({ display })} />
        </div>
      );

    default:
      return null;
  }
}

const DECOR_START: ScreenDecor = { pattern: 'none', patternOpacity: 100, motion: 'float', speed: 1, area: 100, outline: true, playful: false, items: [] };

const MOTIONS = [['still', 'Still'], ['float', 'Floating'], ['fall', 'Falling'], ['rise', 'Rising']] as const;

/** Stickers and patterns behind a screen's content. */
export function DecorFields({ decor, inkColor, textColor, surface, onChange, onInkChange, tag }: {
  decor: ScreenDecor | undefined;
  inkColor: string | undefined;
  textColor: string;
  surface: string;
  onChange: (decor: ScreenDecor | undefined) => void;
  onInkChange: (hex: string | undefined) => void;
  tag: (field: string) => React.ReactNode;
}) {
  const now = decor ?? DECOR_START;
  const set = (part: Partial<ScreenDecor>) => {
    const next = { ...now, ...part };
    onChange(next.pattern === 'none' && next.items.length === 0 ? undefined : next);
  };
  const setItem = (id: string, part: Partial<DecorItem>) => set({ items: now.items.map((item) => (item.id === id ? { ...item, ...part } : item)) });
  const add = () => {
    const n = now.items.length;
    const taken = new Set(now.items.map((item) => item.id));
    let k = n + 1;
    while (taken.has(`s${k}`)) k += 1;
    // Each new one lands somewhere else, so they don't pile up.
    set({ items: [...now.items, { id: `s${k}`, sticker: 'star', x: 15 + ((n * 37) % 71), y: 12 + ((n * 23) % 66), size: 80, rotate: (n % 3) * 12 - 12, opacity: 100 }] });
  };

  return (
    <div className="look-fields">
      <div className="sublist-header"><span>Background pattern {tag('decor')}</span></div>
      <Choice
        label="Pattern"
        value={now.pattern}
        options={[['none', 'None'], ['sunburst', 'Sunburst'], ['stripes', 'Stripes'], ['checker', 'Checkerboard'], ['grid', 'Grid lines'], ['dots', 'Dots'], ['blobs', 'Soft circles'], ['rings', 'Rings'], ['hills', 'Hills'], ['arch', 'Arch']]}
        onChange={(pattern) => set({ pattern })}
      />
      {now.pattern !== 'none' && (
        <>
          <ColorField label="Pattern color" value={now.patternColor} fallback={surface} onChange={(patternColor) => set({ patternColor })} />
          <Amount label="Pattern strength" value={now.patternOpacity} min={0} max={100} unit="%" onChange={(patternOpacity) => set({ patternOpacity })} />
        </>
      )}
      <ColorField label={<>Text on the screen {tag('inkColor')}</>} value={inkColor} fallback={textColor} onChange={onInkChange} />

      <div className="sublist">
        <div className="sublist-header">
          <span>Stickers ({now.items.length})</span>
          {now.items.length < 24 && <button type="button" className="ghost-sm-btn" onClick={add}><IconPlus size={12} /> Add sticker</button>}
        </div>
        {now.items.length > 0 && (
          <>
            <Choice label="They are" value={now.motion} options={MOTIONS.map(([key, name]) => [key, name])} onChange={(motion) => set({ motion })} />
            {now.motion !== 'still' && <Amount label="Speed" value={now.speed} min={0.25} max={4} step={0.25} unit="×" onChange={(speed) => set({ speed })} />}
            {(now.motion === 'fall' || now.motion === 'rise') && <Amount label="How far down they go" value={now.area} min={10} max={100} unit="%" onChange={(area) => set({ area })} />}
            <Check label="White edge" checked={now.outline} onChange={(outline) => set({ outline })} />
            <Check label="People can drag them around" checked={now.playful} onChange={(playful) => set({ playful })} />
          </>
        )}
        {now.items.map((item, i) => (
          <div key={item.id} className="option-card-editor">
            <StickerField label={`Sticker ${i + 1}`} value={item.sticker} onChange={(sticker) => (sticker ? setItem(item.id, { sticker }) : set({ items: now.items.filter((one) => one.id !== item.id) }))} />
            <div className="fig-grid-2">
              <Amount label="Across" value={item.x} min={-20} max={120} unit="%" onChange={(x) => setItem(item.id, { x })} />
              <Amount label="Down" value={item.y} min={-20} max={120} unit="%" onChange={(y) => setItem(item.id, { y })} />
              <Amount label="Size" value={item.size} min={12} max={480} unit=" px" onChange={(size) => setItem(item.id, { size })} />
              <Amount label="Turn" value={item.rotate} min={-180} max={180} unit="°" onChange={(rotate) => setItem(item.id, { rotate })} />
            </div>
            <Choice
              label="Moves"
              value={item.motion ?? 'same'}
              options={[['same', 'Like the others'], ...MOTIONS.map(([key, name]): [string, string] => [key, name])]}
              onChange={(motion) => setItem(item.id, { motion: motion === 'same' ? undefined : (motion as DecorItem['motion']) })}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
