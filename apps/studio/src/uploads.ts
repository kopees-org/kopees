/** The workspace's own pictures and animations: preparing, uploading, listing and deleting them. */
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
export const ACCEPTED_LOTTIE = 'application/json,.json';
export const ACCEPTED_VIDEOS = 'video/mp4,.mp4';

/** Sharp on the largest phones, without making anyone download more. */
const MAX_SIDE = 2048;

export type FileKind = 'picture' | 'video' | 'lottie';
export const kindOf = (name: string): FileKind => (/\.json$/i.test(name) ? 'lottie' : /\.(mp4|m4v|mov)$/i.test(name) ? 'video' : 'picture');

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
    throw new Error(`Studio can’t read “${file.name}”. Try a PNG, JPEG or WebP picture.`);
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
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')!.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
    if (!blob) throw new Error();
    return new File([blob], `${name.replace(/\.[a-z0-9]+$/i, '')} still.jpg`, { type: 'image/jpeg' });
  } catch {
    throw new Error(`Studio can’t play “${name}”. Save it as MP4 with H.264.`);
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

export async function uploadFile(file: File): Promise<WorkspaceFile> {
  const body = file.type === 'application/json' || kindOf(file.name) !== 'picture' ? file : await preparePicture(file);
  const res = await apiFetch(`/v1/files?name=${encodeURIComponent(file.name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body,
    // A big file on a slow connection.
    signal: AbortSignal.timeout(5 * 60_000),
  }).catch(unreachable);
  const { file: stored } = (await answerOf(res)) as { file: WorkspaceFile };
  return { ...stored, live: false, usedIn: [] };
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
