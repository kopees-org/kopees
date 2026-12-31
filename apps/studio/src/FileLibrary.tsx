import React, { useEffect, useRef, useState } from 'react';
import { IconPlus, IconTrash } from './icons';
import { reasonOf } from './request';
import { openFile } from './unpack';
import {
  ACCEPTED_LOTTIE,
  ACCEPTED_PICTURES,
  ACCEPTED_VIDEOS,
  deleteFile,
  fileUrl,
  kindOf,
  listFiles,
  previewUrl,
  uploadFile,
  type WorkspaceFile,
} from './uploads';

interface FileLibraryProps {
  kind: 'picture' | 'video' | 'lottie';
  /** The address in use, to mark its file. */
  current: string;
  /** `natural` is a picture's own size, when it's known. A mistake thrown here is shown to the person. */
  onPick: (url: string, name: string, natural: { width: number; height: number } | null) => void | Promise<void>;
}

const WORDS = {
  picture: { accepts: ACCEPTED_PICTURES, one: 'picture', a: 'a picture', tab: 'Image', hint: 'PNG, JPEG, WebP, GIF or SVG, up to 5 MB.' },
  video: { accepts: ACCEPTED_VIDEOS, one: 'video', a: 'a video', tab: 'Video', hint: 'MP4, MOV or WebM. Large ones are made smaller, to 5 MB at most. It plays without sound. A clip of a few seconds loads quickest.' },
  lottie: { accepts: ACCEPTED_LOTTIE, one: 'animation', a: 'an animation', tab: 'Lottie', hint: 'Lottie (.json or .lottie), up to 1 MB.' },
} as const;
const OTHERS = { sound: 'a sound', font: 'a font', document: 'a document' } as const;

/** Kept between visits, so the files are there at once when the panel opens again. */
let lastFiles: WorkspaceFile[] | null = null;

export function naturalSize(src: string): Promise<{ width: number; height: number } | null> {
  const image = new Image();
  image.src = src;
  return image.decode().then(
    () => ({ width: image.naturalWidth, height: image.naturalHeight }),
    () => null,
  );
}

/** Upload a file, or pick one the workspace already has. Shows nothing on a server without uploads. */
export function FileLibrary({ kind, current, onPick }: FileLibraryProps) {
  const [files, setFiles] = useState(lastFiles);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const keep = (next: WorkspaceFile[] | null) => {
    lastFiles = next;
    setFiles(next);
  };

  useEffect(() => {
    let open = true;
    listFiles().then(
      (next) => open && keep(next),
      (err: unknown) => open && setMessage(`Couldn’t load your files. ${reasonOf(err)}`),
    );
    return () => {
      open = false;
    };
  }, []);

  if (!files) return message ? <p className="helper-copy" role="status">{message}</p> : null;

  const pictures = kind === 'picture';
  const words = WORDS[kind];
  const shown = files.filter((f) => kindOf(f.file) === kind);

  const pick = async (file: WorkspaceFile) => {
    await onPick(fileUrl(file.path), file.name, pictures ? await naturalSize(previewUrl(file.path)) : null);
  };

  const upload = async (file: File | undefined) => {
    if (!file || busy) return;
    const other = kindOf(file.name);
    if (other !== kind) {
      setMessage(other in WORDS ? `That’s ${WORDS[other as keyof typeof WORDS].a}. Add it under ${WORDS[other as keyof typeof WORDS].tab}.` : `That’s ${OTHERS[other as keyof typeof OTHERS]}. Add it in the left panel, under Assets.`);
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const [first] = await openFile(file);
      const stored = await uploadFile(first!);
      // The same picture uploaded again is the file that was there.
      if (!files.some((f) => f.file === stored.file)) keep([stored, ...files]);
      await pick(stored);
    } catch (err) {
      setMessage(reasonOf(err));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const reuse = async (file: WorkspaceFile) => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    await pick(file).catch((err: unknown) => setMessage(reasonOf(err)));
    setBusy(false);
  };

  const remove = async (file: WorkspaceFile) => {
    setDeleting(null);
    try {
      await deleteFile(file.file);
      keep(files.filter((f) => f.file !== file.file));
      setMessage(`Deleted “${file.name}”.`);
    } catch (err) {
      setMessage(reasonOf(err));
    }
  };

  const asked = shown.find((f) => f.file === deleting);

  return (
    <div
      className={`file-library ${over ? 'over' : ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setOver(false);
        void upload(e.dataTransfer.files[0]);
      }}
    >
      <input
        ref={input}
        type="file"
        hidden
        aria-label={`${words.one[0]!.toUpperCase()}${words.one.slice(1)} to upload`}
        accept={words.accepts}
        onChange={(e) => void upload(e.target.files?.[0])}
      />
      <button type="button" className="file-upload" disabled={busy} onClick={() => input.current?.click()}>
        <IconPlus /> {busy ? 'Working…' : `Upload ${words.a}`}
      </button>

      {shown.length > 0 && (
        <ul className={pictures ? 'file-grid' : 'file-rows'} aria-label={`Your ${words.one}s`}>
          {shown.map((f) => (
            <li key={f.file}>
              <button
                type="button"
                className="file-pick"
                aria-pressed={current.endsWith(f.path)}
                aria-label={`Use ${f.name}`}
                title={f.name}
                onClick={() => void reuse(f)}
              >
                {pictures ? <img src={previewUrl(f.path)} alt="" loading="lazy" decoding="async" /> : <span translate="no">{f.name}</span>}
              </button>
              <button type="button" className="file-delete" aria-label={`Delete ${f.name}`} title="Delete" onClick={() => { setMessage(''); setDeleting(f.file); }}>
                <IconTrash size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {asked && (
        <div className="file-confirm" role="alertdialog" aria-label={`Delete ${asked.name}?`}>
          <p>
            Delete “{asked.name}” for good?
            {asked.brand && ' It’s one of your assets.'}
            {asked.usedIn.length > 0 && ` These flows use it and will show a gap: ${asked.usedIn.join(', ')}.`}
          </p>
          <div>
            <button type="button" autoFocus onClick={() => setDeleting(null)}>Keep</button>
            <button type="button" className="danger" onClick={() => void remove(asked)}>Delete</button>
          </div>
        </div>
      )}
      <p className="helper-copy" role="status">
        {message || words.hint} {!message && 'Anyone with a file’s address can open it.'}
      </p>
    </div>
  );
}
