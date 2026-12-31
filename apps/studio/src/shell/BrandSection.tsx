import React, { useId, useRef, useState } from 'react';
import type { FontFile } from '@kopees/core';
import {
  BRAND_ROLES,
  NAME_CHARS,
  NOTE_CHARS,
  PICTURE_USES,
  addBrandAsset,
  assetKind,
  canPlace,
  currentAssets,
  picturePath,
  removeBrandAsset,
  saveBrandAsset,
  setAssets,
  useBrandAssets,
  type BrandAsset,
  type BrandDetails,
  type BrandRole,
} from '../brandAssets';
import { cssFamily, weightName } from '../flowFonts';
import { IconEdit, IconFolder, IconNote, IconPlus } from '../icons';
import { LottiePicture } from '../LottiePicture';
import { reasonOf } from '../request';
import { droppedFiles, openFile, withoutHidden } from '../unpack';
import { previewUrl } from '../uploads';
import { matchesQuery } from './panelLayout';

export interface BrandSectionProps {
  query: string;
  /** Adds a picture, a video or an animation to the open screen. */
  onAddBrandAsset: (asset: BrandAsset) => void;
  /** Puts a picture or a video behind the whole open screen. */
  onBrandBackground: (asset: BrandAsset) => void;
  /** Plays a sound when the open screen opens. */
  onOpeningSound: (asset: BrandAsset) => void;
  /** Sets the flow's headings, or all its text, in a font. */
  onUseFont: (font: Pick<FontFile, 'family'>, texts: 'headings' | 'all') => void;
}

const labelOf = (role: BrandRole) => BRAND_ROLES.find((r) => r.role === role)!.label;

/** What the list can be narrowed down to. */
const GROUPS: Array<{ label: string; roles: BrandRole[] }> = [
  { label: 'Pictures', roles: PICTURE_USES.map((r) => r.role) },
  { label: 'Videos', roles: ['video'] },
  { label: 'Animations', roles: ['animation'] },
  { label: 'Sounds', roles: ['sound'] },
  { label: 'Fonts', roles: ['font'] },
  { label: 'Documents', roles: ['document'] },
];

/** 4.2 as "4 s", 75 as "1:15". */
const lengthOf = (seconds: number) => (seconds < 60 ? `${Math.max(1, Math.round(seconds))} s` : `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`);

/**
 * The team's own files, for every flow: any kind, as many at once as they like. A click adds a
 * picture, a video or an animation to the screen, and opens the others.
 * Shows nothing on a server without uploads.
 */
export function BrandSection({ query, onAddBrandAsset, onBrandBackground, onOpeningSound, onUseFont }: BrandSectionProps) {
  const [message, setMessage] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const assets = useBrandAssets((err) => setMessage(`Couldn’t load your assets. ${reasonOf(err)}`));
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState<BrandAsset | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  /** One change after the other: leaving a field to press Remove saves it first. */
  const lastChange = useRef<Promise<unknown>>(Promise.resolve());
  const inTurn = <T,>(run: () => Promise<T>): Promise<T> => {
    const next = lastChange.current.then(run);
    lastChange.current = next.catch(() => {});
    return next;
  };

  /** Into the newest list, because uploads and edits can overlap. */
  const keep = (asset: BrandAsset) => {
    const now = currentAssets();
    setAssets(now.some((a) => a.file === asset.file) ? now.map((a) => (a.file === asset.file ? asset : a)) : [...now, asset]);
  };

  if (!assets) return message ? <p className="assets-empty" role="status">{message}</p> : null;

  const upload = async (picked: File[] | Promise<File[]>) => {
    if (busy) return;
    setBusy(true);
    setRemoved(null);
    setMessage('Reading…');
    setProblems([]);
    const problems: string[] = [];
    const failed = (file: File, err: unknown) => {
      const reason = reasonOf(err);
      problems.push(reason.includes(file.name) ? reason : `${file.name}: ${reason}`);
    };
    const files: File[] = [];
    for (const file of await Promise.resolve(picked).catch(() => [])) {
      try {
        files.push(...(await openFile(file)));
      } catch (err) {
        failed(file, err);
      }
    }
    let last: BrandAsset | null = null;
    const added = new Set<string>();
    for (const [n, file] of files.entries()) {
      const count = files.length > 1 ? ` ${n + 1} of ${files.length}` : '';
      setMessage(`Adding${count}…`);
      try {
        last = await addBrandAsset(file, currentAssets(), (part) => setMessage(`Converting “${file.name}”, ${Math.round(part * 100)}%${count && ` (${count.trim()})`}`));
        keep(last);
        added.add(last.file);
      } catch (err) {
        failed(file, err);
      }
    }
    setMessage(files.length > 1 && added.size > 0 ? `Added ${added.size}.` : '');
    // A folder can have many files that can't be used. The first few say enough.
    const more = problems.length - 5;
    setProblems([...problems.slice(0, 5), ...(more > 0 ? [`${more} more couldn’t be added.`] : [])]);
    // One file: its name and note are right there to check.
    if (last && files.length === 1) setEditing(last.file);
    if (added.size > 0) setGroup(null);
    setBusy(false);
  };

  const save = async (asset: BrandAsset, details: BrandDetails) => {
    setMessage('');
    try {
      keep(await inTurn(() => saveBrandAsset(asset.file, { ...asset.details, ...details })));
    } catch (err) {
      setMessage(`Couldn’t save “${asset.name}”. ${reasonOf(err)}`);
    }
  };

  const remove = async (asset: BrandAsset) => {
    try {
      await inTurn(() => removeBrandAsset(asset.file));
      setAssets(currentAssets().filter((a) => a.file !== asset.file));
      setEditing(null);
      setRemoved(asset);
      setMessage(`Removed “${asset.name}”. Screens that use it keep it.`);
    } catch (err) {
      setMessage(reasonOf(err));
    }
  };

  const edit = (file: string | null) => {
    setMessage('');
    setProblems([]);
    setEditing(file);
  };

  const groups = GROUPS.map((g) => ({ ...g, count: assets.filter((a) => g.roles.includes(a.role)).length })).filter((g) => g.count > 0);
  const chosen = groups.length > 1 ? groups.find((g) => g.label === group) : undefined;
  const shown = assets.filter((a) => (!chosen || chosen.roles.includes(a.role)) && matchesQuery(`${a.name} ${labelOf(a.role)} ${a.note} ${a.details?.font?.family ?? ''} brand`, query));
  const edited = shown.find((a) => a.file === editing);
  const picker = (props: React.InputHTMLAttributes<HTMLInputElement>, ref: React.RefObject<HTMLInputElement | null>) => (
    <input
      ref={ref}
      type="file"
      hidden
      multiple
      onChange={(e) => {
        const files = withoutHidden([...(e.target.files ?? [])]);
        e.target.value = '';
        if (files.length > 0) void upload(files);
      }}
      {...props}
    />
  );

  return (
    <section
      className={`brand-section${over ? ' is-over' : ''}`}
      aria-labelledby="assets-brand-title"
      aria-busy={busy}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(false);
        void upload(droppedFiles(e.dataTransfer));
      }}
    >
      <h3 id="assets-brand-title" className="assets-section-title">
        Your assets <span className="count-badge tabular">{shown.length}</span>
      </h3>
      {picker({ 'aria-label': 'Files to upload' }, filesInput)}
      {picker({ 'aria-label': 'Folder to upload', ...({ webkitdirectory: '' } as object) }, folderInput)}
      {!query && (
        <div className="brand-add">
          <button type="button" className="brand-add-files" disabled={busy} onClick={() => filesInput.current?.click()}>
            <span><IconPlus size={13} /> Add files</span>
            <small>Pictures, videos, animations, sounds, fonts, documents or a zip. Drop as many as you like.</small>
          </button>
          <button type="button" className="brand-add-folder" disabled={busy} aria-label="Add a folder" title="Add a folder" onClick={() => folderInput.current?.click()}>
            <IconFolder size={15} />
          </button>
        </div>
      )}
      <div className="brand-status" role="status">
        {message}
        {removed && message && (
          <button
            type="button"
            onClick={() => {
              const asset = removed;
              setRemoved(null);
              void save(asset, asset);
            }}
          >
            Undo
          </button>
        )}
        {problems.length > 0 && (
          <ul>
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        )}
      </div>
      {!query && assets.length === 0 && <p className="brand-hint">Every flow can use them, and the AI agent builds screens with them.</p>}
      {query && shown.length === 0 && <p className="assets-empty">No assets of yours match.</p>}

      {!query && groups.length > 1 && (
        <div className="brand-groups" role="group" aria-label="Show">
          <button type="button" aria-pressed={!chosen} onClick={() => setGroup(null)}>All</button>
          {groups.map((g) => (
            <button key={g.label} type="button" aria-pressed={g === chosen} onClick={() => setGroup(g.label)}>
              {g.label} <span className="tabular">{g.count}</span>
            </button>
          ))}
        </div>
      )}
      {edited && (
        <Details
          key={edited.file}
          asset={edited}
          onSave={(details) => void save(edited, details)}
          onAdd={() => onAddBrandAsset(edited)}
          onBackground={() => onBrandBackground(edited)}
          onOpeningSound={() => {
            onOpeningSound(edited);
            setMessage(`“${edited.name}” plays when this screen opens. Change it under Interactions.`);
          }}
          onUseFont={(texts) => onUseFont(edited.details!.font!, texts)}
          onRemove={() => void remove(edited)}
          onClose={() => edit(null)}
        />
      )}
      {shown.length > 0 && (
        <ul className="brand-grid" aria-label="Your assets">
          {shown.map((asset) => (
            <Tile key={asset.file} asset={asset} open={asset.file === editing} onAdd={() => onAddBrandAsset(asset)} onEdit={() => edit(asset.file === editing ? null : asset.file)} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** What stands for a file without a picture. */
function Mark({ asset }: { asset: BrandAsset }) {
  const font = asset.details?.font;
  if (font) return <span className="brand-letters" style={{ fontFamily: cssFamily(font.family), fontWeight: font.weight, fontStyle: font.italic ? 'italic' : 'normal' }}>Aa</span>;
  return <span className="brand-kind">{asset.role === 'sound' ? <IconNote size={26} /> : asset.role === 'document' ? (asset.file.endsWith('.pdf') ? 'PDF' : 'Text') : labelOf(asset.role)}</span>;
}

function Tile({ asset, open, onAdd, onEdit }: { asset: BrandAsset; open: boolean; onAdd: () => void; onEdit: () => void }) {
  const picture = picturePath(asset);
  const places = canPlace(asset);
  const { seconds } = asset.details ?? {};
  const fills = asset.role === 'image' || asset.role === 'video';
  return (
    <li>
      <button
        type="button"
        className={`brand-pick${fills ? ' is-photo' : ''}${picture ? '' : ' is-mark'}`}
        aria-label={places ? `Add ${asset.name} to the screen` : `Open ${asset.name}`}
        aria-expanded={places ? undefined : open}
        title={places ? `${asset.name}: click to add it to the screen` : asset.name}
        onClick={places ? onAdd : onEdit}
      >
        {picture ? <img src={previewUrl(picture)} alt="" loading="lazy" decoding="async" draggable={false} /> : <Mark asset={asset} />}
      </button>
      {(asset.role === 'video' || asset.role === 'animation' || asset.role === 'sound') && (
        <span className="brand-badge tabular" aria-hidden="true">
          {asset.role !== 'sound' && '▶'} {seconds !== undefined && lengthOf(seconds)}
        </span>
      )}
      <button type="button" className="brand-edit" aria-label={`Edit ${asset.name}`} aria-expanded={open} title="Name, use and note" onClick={onEdit}>
        <IconEdit size={12} />
      </button>
      <span className="brand-name" aria-hidden="true" title={asset.name}>
        {asset.name}
      </span>
    </li>
  );
}

/** The file itself, playing. Pictures are large enough in the list, and documents open nowhere but with the AI agent. */
function Player({ asset }: { asset: BrandAsset }) {
  const src = previewUrl(asset.path);
  const still = picturePath(asset);
  const font = asset.details?.font;
  if (asset.role === 'video') return <video className="brand-player" src={src} poster={still ? previewUrl(still) : undefined} controls muted loop playsInline preload="metadata" />;
  if (asset.role === 'sound') return <audio className="brand-player" src={src} controls preload="metadata" />;
  if (asset.role === 'animation') {
    return (
      <div className="brand-player is-animation">
        <LottiePicture url={src} height={140}>{still && <img src={previewUrl(still)} alt="" />}</LottiePicture>
      </div>
    );
  }
  if (font) {
    return (
      <p className="brand-player is-font" style={{ fontFamily: cssFamily(font.family), fontWeight: font.weight, fontStyle: font.italic ? 'italic' : 'normal' }}>
        Make it yours
        <small>{font.family}, {weightName(font.weight)}{font.italic ? ' italic' : ''}</small>
      </p>
    );
  }
  if (asset.role === 'document') return <p className="brand-player is-note">The AI agent reads this when it builds screens. It isn’t shown in the app.</p>;
  return null;
}

interface DetailsProps {
  asset: BrandAsset;
  onSave: (details: BrandDetails) => void;
  onAdd: () => void;
  onBackground: () => void;
  onOpeningSound: () => void;
  onUseFont: (texts: 'headings' | 'all') => void;
  onRemove: () => void;
  onClose: () => void;
}

/** The list can be long, and its details open above it. */
const showWhole = (box: HTMLElement | null) => box?.scrollIntoView({ block: 'nearest' });

/** A file's name, use and note, and what can be done with it. They're saved when a field is left. */
function Details({ asset, onSave, onAdd, onBackground, onOpeningSound, onUseFont, onRemove, onClose }: DetailsProps) {
  const kind = assetKind(asset);
  const id = useId();
  const [name, setName] = useState(asset.name);
  const [note, setNote] = useState(asset.note);

  const save = (changed: Partial<BrandDetails>) => {
    const next = { role: asset.role, name: name.trim() || asset.name, note: note.trim(), ...changed };
    setName(next.name);
    if (next.role === asset.role && next.name === asset.name && next.note === asset.note) return;
    onSave(next);
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') e.currentTarget.blur();
  };

  return (
    <div ref={showWhole} className="brand-details" role="group" aria-label={`Details of ${asset.name}`}>
      <Player asset={asset} />
      <label htmlFor={`${id}-name`}>Name</label>
      <input id={`${id}-name`} value={name} maxLength={NAME_CHARS} autoComplete="off" onChange={(e) => setName(e.target.value)} onBlur={() => save({})} onKeyDown={onKeyDown} />
      {kind === 'picture' && (
        <>
          <label htmlFor={`${id}-role`}>Use as</label>
          <select id={`${id}-role`} className="device-select" value={asset.role} onChange={(e) => save({ role: e.target.value as BrandRole })}>
            {PICTURE_USES.map((r) => (
              <option key={r.role} value={r.role}>
                {r.label}
              </option>
            ))}
          </select>
        </>
      )}
      <label htmlFor={`${id}-note`}>Note</label>
      <input id={`${id}-note`} value={note} maxLength={NOTE_CHARS} autoComplete="off" placeholder="For the AI agent: when to use it" onChange={(e) => setNote(e.target.value)} onBlur={() => save({})} onKeyDown={onKeyDown} />
      <div className="brand-actions">
        {canPlace(asset) && <button type="button" onClick={onAdd}>Add to screen</button>}
        {canPlace(asset) && kind !== 'lottie' && <button type="button" onClick={onBackground}>Set as background</button>}
        {kind === 'sound' && <button type="button" onClick={onOpeningSound}>Play when this screen opens</button>}
        {asset.details?.font && <button type="button" onClick={() => onUseFont('headings')}>Use for headings</button>}
        {asset.details?.font && <button type="button" onClick={() => onUseFont('all')}>Use for all text</button>}
        <button type="button" className="danger" onClick={onRemove}>Remove</button>
        <button type="button" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}
