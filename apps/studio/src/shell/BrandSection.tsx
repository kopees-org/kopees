import React, { useEffect, useId, useRef, useState } from 'react';
import {
  BRAND_ROLES,
  NAME_CHARS,
  NOTE_CHARS,
  addBrandAsset,
  listBrandAssets,
  removeBrandAsset,
  saveBrandAsset,
  type BrandAsset,
  type BrandDetails,
  type BrandRole,
} from '../brandAssets';
import { IconEdit, IconPlus } from '../icons';
import { reasonOf } from '../request';
import { ACCEPTED_PICTURES, previewUrl } from '../uploads';
import { matchesQuery } from './panelLayout';

export interface BrandSectionProps {
  query: string;
  /** Adds the picture to the open screen. */
  onAddBrandAsset: (asset: BrandAsset) => void;
  /** Puts the picture behind the whole open screen. */
  onBrandBackground: (asset: BrandAsset) => void;
}

/** Every app has these, so they have a place before there is a picture. */
const SLOTS: BrandRole[] = ['logo', 'logo_dark', 'app_icon'];
/** Under a small picture, where "Logo on dark" doesn't fit. */
const shortLabel = (role: BrandRole) => (role === 'logo_dark' ? 'On dark' : labelOf(role));
const labelOf = (role: BrandRole) => BRAND_ROLES.find((r) => r.role === role)!.label;
const inOrder = (assets: BrandAsset[]) => BRAND_ROLES.flatMap(({ role }) => assets.filter((a) => a.role === role));

/** Kept between visits, so the pictures are there at once when the tab opens again. */
let lastAssets: BrandAsset[] | null = null;

/**
 * The app's logo, icons and pictures, for every flow. A click adds one to the screen.
 * Shows nothing on a server without uploads.
 */
export function BrandSection({ query, onAddBrandAsset, onBrandBackground }: BrandSectionProps) {
  const [assets, setAssets] = useState(lastAssets);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [removed, setRemoved] = useState<BrandAsset | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  /** The role of the place that was clicked. Without one, the file's name decides. */
  const role = useRef<BrandRole | undefined>(undefined);

  /** One change after the other: leaving a field to press Remove saves it first. */
  const lastChange = useRef<Promise<unknown>>(Promise.resolve());
  const inTurn = <T,>(run: () => Promise<T>): Promise<T> => {
    const next = lastChange.current.then(run);
    lastChange.current = next.catch(() => {});
    return next;
  };

  /** From the newest list, because uploads and edits can overlap. */
  const change = (next: (now: BrandAsset[]) => BrandAsset[]) => {
    lastAssets = inOrder(next(lastAssets ?? []));
    setAssets(lastAssets);
  };
  const keep = (asset: BrandAsset) => change((now) => (now.some((a) => a.file === asset.file) ? now.map((a) => (a.file === asset.file ? asset : a)) : [...now, asset]));

  useEffect(() => {
    let open = true;
    listBrandAssets().then(
      (next) => {
        if (!open) return;
        lastAssets = next;
        setAssets(next);
      },
      (err: unknown) => open && setMessage(`Couldn’t load your brand assets. ${reasonOf(err)}`),
    );
    return () => {
      open = false;
    };
  }, []);

  if (!assets) return message ? <p className="assets-empty" role="status">{message}</p> : null;

  const upload = async (files: File[], as?: BrandRole) => {
    if (busy || files.length === 0) return;
    setBusy(true);
    setRemoved(null);
    const problems: string[] = [];
    let last: BrandAsset | null = null;
    for (const [n, file] of files.entries()) {
      setMessage(files.length > 1 ? `Uploading ${n + 1} of ${files.length}…` : 'Uploading…');
      try {
        last = await addBrandAsset(file, as, lastAssets ?? []);
        keep(last);
      } catch (err) {
        const reason = reasonOf(err);
        problems.push(files.length > 1 && !reason.includes(file.name) ? `${file.name}: ${reason}` : reason);
      }
    }
    setMessage(problems.join(' '));
    // One picture: its name and role are right there to check.
    if (last && files.length === 1) setEditing(last.file);
    setBusy(false);
  };

  const pick = (as?: BrandRole) => {
    role.current = as;
    input.current?.click();
  };

  const save = async (asset: BrandAsset, details: BrandDetails) => {
    setMessage('');
    try {
      keep(await inTurn(() => saveBrandAsset(asset.file, details)));
    } catch (err) {
      setMessage(`Couldn’t save “${asset.name}”. ${reasonOf(err)}`);
    }
  };

  const remove = async (asset: BrandAsset) => {
    try {
      await inTurn(() => removeBrandAsset(asset.file));
      change((now) => now.filter((a) => a.file !== asset.file));
      setEditing(null);
      setRemoved(asset);
      setMessage(`Removed “${asset.name}”. Screens that use it keep it.`);
    } catch (err) {
      setMessage(reasonOf(err));
    }
  };

  const edit = (file: string | null) => {
    setMessage('');
    setEditing(file);
  };

  const shown = assets.filter((a) => matchesQuery(`${a.name} ${labelOf(a.role)} ${a.note} brand`, query));
  const inSlot = SLOTS.map((r) => assets.find((a) => a.role === r));
  const rest = query ? shown : assets.filter((a) => !inSlot.includes(a));
  const edited = shown.find((a) => a.file === editing);
  const tile = (asset: BrandAsset) => (
    <Tile key={asset.file} asset={asset} label={inSlot.includes(asset) && !query ? shortLabel(asset.role) : asset.name} open={asset.file === editing} onAdd={() => onAddBrandAsset(asset)} onEdit={() => edit(asset.file === editing ? null : asset.file)} />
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
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setOver(false);
        void upload([...e.dataTransfer.files]);
      }}
    >
      <h3 id="assets-brand-title" className="assets-section-title">
        Brand <span className="count-badge tabular">{shown.length}</span>
      </h3>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        aria-label="Brand pictures to upload"
        accept={`${ACCEPTED_PICTURES},image/x-icon,.ico`}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          void upload(files, role.current);
        }}
      />
      {!query && <p className="brand-hint">Your logo, icons and pictures, for every flow. Click one to add it to the screen. The AI agent uses them too.</p>}
      {query && shown.length === 0 && <p className="assets-empty">No brand assets match.</p>}

      <ul className="brand-grid" aria-label="Brand assets">
        {!query &&
          SLOTS.map((r, n) => {
            const asset = inSlot[n];
            return asset ? (
              tile(asset)
            ) : (
              <li key={r}>
                <button type="button" className="brand-empty" disabled={busy} aria-label={`Add ${labelOf(r)}`} onClick={() => pick(r)}>
                  <IconPlus size={14} />
                </button>
                <span className="brand-name" aria-hidden="true">{shortLabel(r)}</span>
              </li>
            );
          })}
        {rest.map(tile)}
        {!query && (
          <li>
            <button type="button" className="brand-empty" disabled={busy} aria-label="Add icons or images" onClick={() => pick()}>
              <IconPlus size={14} />
            </button>
            <span className="brand-name" aria-hidden="true">Icon, image</span>
          </li>
        )}
      </ul>

      {edited && (
        <Details key={edited.file} asset={edited} onSave={(details) => void save(edited, details)} onBackground={() => onBrandBackground(edited)} onRemove={() => void remove(edited)} onClose={() => edit(null)} />
      )}
      <p className="brand-status" role="status">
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
      </p>
    </section>
  );
}

function Tile({ asset, label, open, onAdd, onEdit }: { asset: BrandAsset; label: string; open: boolean; onAdd: () => void; onEdit: () => void }) {
  return (
    <li>
      <button type="button" className={`brand-pick${asset.role === 'image' ? ' is-photo' : ''}`} aria-label={`Add ${asset.name} to the screen`} title={`${asset.name}: click to add it to the screen`} onClick={onAdd}>
        <img src={previewUrl(asset.path)} alt="" loading="lazy" decoding="async" draggable={false} />
      </button>
      <button type="button" className="brand-edit" aria-label={`Edit ${asset.name}`} aria-expanded={open} title="Name, use and note" onClick={onEdit}>
        <IconEdit size={12} />
      </button>
      <span className="brand-name" aria-hidden="true" title={asset.name}>
        {label}
      </span>
    </li>
  );
}

/** A picture's name, use and note. They're saved when a field is left. */
function Details({ asset, onSave, onBackground, onRemove, onClose }: { asset: BrandAsset; onSave: (details: BrandDetails) => void; onBackground: () => void; onRemove: () => void; onClose: () => void }) {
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
    <div className="brand-details" role="group" aria-label={`Details of ${asset.name}`}>
      <label htmlFor={`${id}-name`}>Name</label>
      <input id={`${id}-name`} value={name} maxLength={NAME_CHARS} autoComplete="off" onChange={(e) => setName(e.target.value)} onBlur={() => save({})} onKeyDown={onKeyDown} />
      <label htmlFor={`${id}-role`}>Use as</label>
      <select id={`${id}-role`} className="device-select" value={asset.role} onChange={(e) => save({ role: e.target.value as BrandRole })}>
        {BRAND_ROLES.map((r) => (
          <option key={r.role} value={r.role}>
            {r.label}
          </option>
        ))}
      </select>
      <label htmlFor={`${id}-note`}>Note</label>
      <input id={`${id}-note`} value={note} maxLength={NOTE_CHARS} autoComplete="off" placeholder="Such as: only on Welcome" onChange={(e) => setNote(e.target.value)} onBlur={() => save({})} onKeyDown={onKeyDown} />
      <div className="brand-actions">
        <button type="button" onClick={onBackground}>Set as background</button>
        <button type="button" className="danger" onClick={onRemove}>Remove</button>
        <button type="button" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}
