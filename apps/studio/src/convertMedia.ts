/**
 * Makes videos and sounds that every phone can play, in the browser: H.264 in an MP4, and AAC in an
 * M4A, small enough to load fast. Loaded only when someone adds a video or a sound.
 */
import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, canEncodeAudio, type ConversionOptions } from 'mediabunny';
import { kindOf } from './uploads';

/** What the server takes, and what a conversion aims for: a little less, because a file rarely ends up at exactly the size asked for. */
const MOST_BYTES = 5 * 1024 * 1024;
const AIM_BITS = 4.2 * 1024 * 1024 * 8;

/** In bits a second. Below the lowest a video or sound isn't worth showing. */
const VIDEO = { lowest: 300_000, highest: 2_500_000 };
const SOUND = { lowest: 48_000, highest: 128_000 };

export interface Prepared {
  file: File;
  seconds?: number;
}

const renamed = (file: File, extension: string) => file.name.replace(/\.[a-z0-9]+$/i, '') + extension;

/** How many bits a second fit, or an error that says how long it can be. */
function bitrateFor(seconds: number, { lowest, highest }: { lowest: number; highest: number }, name: string): number {
  const fits = AIM_BITS / Math.max(seconds, 1);
  if (fits < lowest) throw new Error(`“${name}” is too long. It can be up to ${Math.floor(AIM_BITS / lowest / 10) * 10} seconds.`);
  return Math.round(Math.min(highest, fits));
}

/** Gets how much is done, from 0 to 1. */
export type OnWork = (part: number) => void;

async function convert(input: Input, options: Omit<ConversionOptions, 'input' | 'output'>, onWork: OnWork | undefined): Promise<ArrayBuffer | null> {
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  // Without the notes: they can hold the place a phone filmed at.
  const conversion = await Conversion.init({ input, output, tags: {}, showWarnings: false, ...options });
  if (!conversion.isValid) return null;
  conversion.onProgress = (part) => onWork?.(part);
  await conversion.execute();
  return target.buffer;
}

/** `onWork` is called when it has to be converted, which takes a moment. */
export async function prepareMedia(file: File, onWork?: OnWork): Promise<Prepared> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    if (!(await input.canRead().catch(() => false))) {
      // The server says what's wrong with these.
      if (/\.(mp4|m4v|mp3|m4a)$/i.test(file.name)) return { file };
      throw new Error(`Studio can’t read “${file.name}”. Save it as ${kindOf(file.name) === 'sound' ? 'MP3' : 'MP4 with H.264'}.`);
    }
    const [video, sound] = [await input.getPrimaryVideoTrack(), await input.getPrimaryAudioTrack()];
    const seconds = Math.round((await input.computeDuration()) * 10) / 10;
    const start = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const [box, brand] = [String.fromCharCode(...start.subarray(4, 8)), String.fromCharCode(...start.subarray(8, 12))];
    const isMp4 = box === 'ftyp' && brand !== 'qt  ';
    const small = file.size <= MOST_BYTES;

    if (video) {
      const plays = (await video.getCodec()) === 'avc';
      if (plays && isMp4 && small) return { file, seconds };
      onWork?.(0);
      let body: ArrayBuffer | null;
      // The same pictures in another wrapper, as with most videos from an iPhone's screen.
      if (plays && small) body = await convert(input, { video: { codec: 'avc' }, audio: { discard: true } }, onWork);
      else {
        const bitrate = bitrateFor(seconds, VIDEO, file.name);
        const [width, height] = [await video.getDisplayWidth(), await video.getDisplayHeight()];
        const scale = Math.min(1, (bitrate > 1_200_000 ? 1280 : bitrate > 600_000 ? 960 : 640) / Math.max(width, height));
        const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
        body = await convert(input, { video: { codec: 'avc', width: even(width), height: even(height), fit: 'fill', frameRate: 30, bitrate, forceTranscode: true }, audio: { discard: true } }, onWork);
      }
      if (!body) throw new Error(`This browser can’t convert “${file.name}”. Save it as MP4 with H.264, up to 5 MB, or try Chrome.`);
      return { file: new File([body], renamed(file, '.mp4'), { type: 'video/mp4' }), seconds };
    }

    if (sound) {
      const codec = await sound.getCodec();
      if (small && (codec === 'mp3' ? start[0] === 0x49 || start[0] === 0xff : codec === 'aac' && isMp4)) return { file, seconds };
      onWork?.(0);
      const bitrate = bitrateFor(seconds, SOUND, file.name);
      const body = (await canEncodeAudio('aac', { bitrate })) ? await convert(input, { audio: { codec: 'aac', bitrate, forceTranscode: true }, video: { discard: true } }, onWork) : null;
      if (!body) throw new Error(`This browser can’t convert “${file.name}”. Save it as MP3, up to 5 MB, or try Chrome.`);
      return { file: new File([body], renamed(file, '.m4a'), { type: 'audio/mp4' }), seconds };
    }
    return { file };
  } finally {
    input.dispose();
  }
}
