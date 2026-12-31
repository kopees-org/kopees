/** The workspace's own files: preparing, uploading, listing and deleting them. */
import { API_BASE, PUBLIC_API_URL, apiFetch } from './apiConfig';

/** As in the API's FileStore, plus where the file is used. */
export interface WorkspaceFile {
  file: string;
  name: string;
  bytes: number;
  /** Its address on the API, without the server's name. */
  path: string;
  live: boolean;
  /** In the workspace's brand assets. */
  brand?: boolean;
  /** Names of the flows whose draft uses it. */
  usedIn: string[];
}

export const ACCEPTED_PICTURES = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml';
export const ACCEPTED_LOTTIE = 'application/json,.json,.lottie';
export const ACCEPTED_VIDEOS = 'video/*,.mp4,.mov,.mkv';

/** Sharp on the largest phones, without making anyone download more. */
const MAX_SIDE = 2048;

export type FileKind = 'picture' | 'video' | 'lottie' | 'sound' | 'font' | 'document';
const EXTENSIONS: Array<[FileKind, RegExp]> = [
  ['picture', /\.(png|jpe?g|jfif|webp|gif|svg|avif|hei[cf]|bmp|ico|tiff?)$/i],
  ['video', /\.(mp4|m4v|mov|webm|mkv|avi|ogv|3gp)$/i],
  ['lottie', /\.(json|lottie)$/i],
  ['sound', /\.(mp3|m4a|wav|aac|og[ga]|opus|flac|aiff?|caf)$/i],
  ['font', /\.(ttf|otf)$/i],
];
/** What a file most likely is, from its name. The server looks at its content. */
export const kindOf = (name: string): FileKind => EXTENSIONS.find(([, ends]) => ends.test(name))?.[0] ?? 'document';

const NEEDS: Array<[RegExp, string]> = [
  [/\.(woff2?|eot)$/i, 'is a font for websites. Phones need its TTF or OTF file.'],
  [/\.(docx?|pages|odt|rtf|pptx?|key|xlsx?|numbers)$/i, 'can’t be read here. Save it as a PDF.'],
  [/\.(psd|ai|eps|fig|sketch|xd|aep|riv|blend|glb|gltf|obj|usdz)$/i, 'can’t be shown by phones. Export it as a picture, a video or a Lottie animation.'],
];

/** The address apps load the file from. Flows need the whole address. */
export const fileUrl = (path: string): string => `${PUBLIC_API_URL}${path}`;

/** The address Studio shows it from: through its own server in development. */
export const previewUrl = (path: string): string => `${API_BASE}${path}`;

/** The size to draw a picture at: as wide as it was, with the picture's own shape, in what the format allows. */
export function fitPicture(natural: { width: number; height: number }, width: number): { width: number; height: number } {
  if (!natural.width || !natural.height) return { width, height: 150 };
  const ratio = natural.height / natural.width;
  const height = Math.min(300, Math.max(60, width * ratio));
  return { width: Math.round(Math.min(380, Math.max(60, height / ratio))), height: Math.round(height) };
}

async function isAnimated(file: Blob): Promise<boolean> {
  if (file.type === 'image/gif') return true;
  if (file.type !== 'image/webp') return false;
  return new TextDecoder('latin1').decode(await file.slice(0, 64).arrayBuffer()).includes('ANIM');
}

/**
 * Makes a picture ready for phones: no larger than they can show, and drawn anew, so the place
 * and camera saved in a photo stay behind. SVG becomes a picture, because phones can't draw it.
 */
async function preparePicture(file: File): Promise<Blob> {
  if (await isAnimated(file)) return file;
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
    const vector = file.type === 'image/svg+xml';
    const [width, height] = [image.naturalWidth || 1024, image.naturalHeight || 1024];
    const fit = MAX_SIDE / Math.max(width, height);
    const scale = vector ? fit : Math.min(1, fit);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const encode = (type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.88));
    const webp = await encode('image/webp');
    // Safari can't make WebP and answers with a PNG, which is far too large for a photo.
    const blob = webp?.type === 'image/webp' ? webp : file.type === 'image/jpeg' ? await encode('image/jpeg') : webp;
    if (!blob) throw new Error();
    return blob;
  } catch {
    // Of all browsers, only Safari opens the photos of an iPhone.
    throw new Error(`This browser can’t read “${file.name}”. ${/\.hei[cf]$/i.test(file.name) ? 'Add it with Safari, or save it as a JPEG.' : 'Save it as a PNG, JPEG or WebP picture.'}`);
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

/** The first frame of a video as a picture, so the video can take over without a jump. Fails when the browser can't play it. */
export async function firstFrame(src: string, name: string): Promise<File> {
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    await new Promise<void>((done, failed) => {
      const late = setTimeout(failed, 15_000);
      video.onloadeddata = () => {
        clearTimeout(late);
        done();
      };
      video.onerror = failed;
      video.src = src;
    });
    // Some browsers have nothing to draw until the video has moved once.
    await new Promise<void>((done) => {
      setTimeout(done, 5_000);
      video.onseeked = () => done();
      video.currentTime = 0.01;
    });
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')!.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
    if (!blob) throw new Error();
    return new File([blob], `${name.replace(/\.[a-z0-9]+$/i, '')} still.jpg`, { type: 'image/jpeg' });
  } catch {
    throw new Error(`Studio can’t play “${name}”. Save it as MP4 with H.264, or try another browser.`);
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}

export async function answerOf(res: Response): Promise<unknown> {
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? `The request failed (${res.status}).`);
  return data;
}

export const unreachable = (): never => {
  throw new Error('Couldn’t reach the server. Check your connection.');
};

export interface UploadOptions {
  /** Takes PDFs and texts too, for the AI agent to read. */
  documents?: boolean;
  /** Called while a file is converted first, with how much is done, from 0 to 1. */
  onWork?: (part: number) => void;
}

/** Makes a file ready for phones and stores it. `seconds` is how long a video or sound is, when it's known. */
export async function uploadFile(original: File, { documents = false, onWork }: UploadOptions = {}): Promise<WorkspaceFile & { seconds?: number }> {
  const needs = NEEDS.find(([ends]) => ends.test(original.name))?.[1];
  if (needs) throw new Error(`“${original.name}” ${needs}`);
  const kind = kindOf(original.name);
  let body: Blob = original;
  let name = original.name;
  let seconds: number | undefined;
  if (kind === 'picture' && original.type !== 'application/json') body = await preparePicture(original);
  else if (kind === 'video' || kind === 'sound') {
    const ready = await (await import('./convertMedia')).prepareMedia(original, onWork);
    [body, name, seconds] = [ready.file, ready.file.name, ready.seconds];
  }
  const res = await apiFetch(`/v1/files?name=${encodeURIComponent(name)}${documents ? '&documents=1' : ''}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body,
    // A big file on a slow connection.
    signal: AbortSignal.timeout(5 * 60_000),
  }).catch(unreachable);
  const { file: stored } = (await answerOf(res)) as { file: WorkspaceFile };
  return { ...stored, live: false, usedIn: [], ...(seconds !== undefined && { seconds }) };
}

/** The workspace's files, newest first, or null when this server has no place for them. */
export async function listFiles(): Promise<WorkspaceFile[] | null> {
  const res = await apiFetch('/v1/files').catch(unreachable);
  // 404: an API from before uploads.
  if (res.status === 501 || res.status === 404) return null;
  return ((await answerOf(res)) as { files: WorkspaceFile[] }).files;
}

export async function deleteFile(file: string): Promise<void> {
  const res = await apiFetch(`/v1/files/${file}`, { method: 'DELETE' }).catch(unreachable);
  if (!res.ok) await answerOf(res);
}
