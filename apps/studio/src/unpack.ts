/** Opens what people drop: folders, zip files and .lottie files, so everything inside can be added at once. */

/** Enough for a whole brand kit. A zip can claim to hold far more than the computer has room for. */
const ZIP_LIMITS = { files: 500, bytes: 500 * 1024 * 1024 } as const;

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', json: 'application/json' };
const extensionOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';

/** What computers add by themselves, such as `.DS_Store` and `__MACOSX/`. */
const isHidden = (path: string) => path.split('/').some((part) => part.startsWith('.') || part === '__MACOSX' || /^(thumbs\.db|desktop\.ini)$/i.test(part));

/** The files in a zip. Throws when it can't be read. */
export async function unzip(zip: Blob): Promise<Array<{ path: string; file: File }>> {
  const bytes = new Uint8Array(await zip.arrayBuffer());
  const view = new DataView(bytes.buffer);
  // The list of files is at the end, after which only a short comment can follow.
  let end = bytes.length - 22;
  while (end >= 0 && end > bytes.length - 66_000 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0 || view.getUint32(end, true) !== 0x06054b50) throw new Error('This zip file is damaged.');

  const found: Array<{ path: string; file: File }> = [];
  let room: number = ZIP_LIMITS.bytes;
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('This zip file is damaged.');
    const [flags, method, packed, nameLength] = [view.getUint16(at + 8, true), view.getUint16(at + 10, true), view.getUint32(at + 20, true), view.getUint16(at + 28, true)];
    const local = view.getUint32(at + 42, true);
    const path = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (path.endsWith('/') || isHidden(path)) continue;
    if (flags & 1) throw new Error('This zip file has a password. Unzip it first.');
    if (found.length === ZIP_LIMITS.files) throw new Error(`This zip file has more than ${ZIP_LIMITS.files} files. Add it in parts.`);
    const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const body = bytes.subarray(from, from + packed);
    const parts: BlobPart[] = [];
    const add = (part: Uint8Array<ArrayBuffer>) => {
      room -= part.length;
      if (room < 0) throw new Error('This zip file is too large. Add it in parts.');
      parts.push(part);
    };
    if (method === 0) add(body);
    else if (method === 8) {
      const reader = new Blob([body]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      for (let next = await reader.read(); !next.done; next = await reader.read()) add(next.value);
    } else throw new Error('Studio can’t open this kind of zip file. Unzip it first.');
    const name = path.split('/').pop()!;
    found.push({ path, file: new File(parts, name, { type: TYPES[extensionOf(name)] ?? '' }) });
  }
  return found;
}

const dataUri = (file: File) =>
  new Promise<string>((done, failed) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.onerror = () => failed(reader.error);
    reader.readAsDataURL(file);
  });

/** The animations in a .lottie file as plain Lottie, with their pictures inside, which is what phones play. */
async function openDotLottie(file: File): Promise<File[]> {
  const inside = await unzip(file);
  const animations = inside.filter((f) => /^(a|animations)\/.+\.json$/.test(f.path));
  if (animations.length === 0) throw new Error('There is no animation in this file.');
  const base = file.name.replace(/\.lottie$/i, '');
  return Promise.all(
    animations.map(async (animation, n) => {
      const lottie = JSON.parse(await animation.file.text()) as { assets?: Array<{ p?: unknown; u?: unknown; e?: unknown }> };
      for (const asset of lottie.assets ?? []) {
        if (typeof asset.p !== 'string' || asset.p.startsWith('data:')) continue;
        const picture = inside.find((f) => /^(i|images)\//.test(f.path) && f.path.endsWith(`/${asset.p as string}`));
        if (picture) Object.assign(asset, { p: await dataUri(picture.file), u: '', e: 1 });
      }
      return new File([JSON.stringify(lottie)], `${base}${animations.length > 1 ? ` ${n + 1}` : ''}.json`, { type: 'application/json' });
    }),
  );
}

/** The files to add for one that was picked: itself, or everything in it. */
export async function openFile(file: File): Promise<File[]> {
  const extension = extensionOf(file.name);
  if (extension === 'lottie') return openDotLottie(file);
  if (extension !== 'zip') return [file];
  const files: File[] = [];
  for (const { file: inside } of await unzip(file)) {
    if (extensionOf(inside.name) === 'lottie') files.push(...(await openDotLottie(inside)));
    // A zip in a zip stays closed, and says so when it's added.
    else files.push(inside);
  }
  if (files.length === 0) throw new Error('There is nothing in this zip file.');
  return files;
}

async function filesIn(entry: FileSystemEntry): Promise<File[]> {
  if (isHidden(entry.name)) return [];
  if (entry.isFile) return [await new Promise<File>((done, failed) => (entry as FileSystemFileEntry).file(done, failed))];
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const entries: FileSystemEntry[] = [];
  // A folder answers in parts, and with an empty one at its end.
  for (;;) {
    const part = await new Promise<FileSystemEntry[]>((done, failed) => reader.readEntries(done, failed));
    if (part.length === 0) break;
    entries.push(...part);
  }
  return (await Promise.all(entries.map(filesIn))).flat();
}

/** Everything that was dropped, folders included. Call it right in the drop event: the list is gone after it. */
export function droppedFiles(data: DataTransfer): Promise<File[]> {
  const entries = [...data.items].map((item) => (item.kind === 'file' ? item.webkitGetAsEntry() : null)).filter((e) => e !== null);
  if (entries.length === 0) return Promise.resolve([...data.files]);
  return Promise.all(entries.map(filesIn)).then((files) => files.flat());
}

/** The files of a picked folder that a person put there. */
export const withoutHidden = (files: File[]): File[] => files.filter((f) => !isHidden(f.webkitRelativePath || f.name));
