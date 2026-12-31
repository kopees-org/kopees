/** What a font file says about itself: its family, its weight, and whether it's italic. */
export interface FontInfo {
  family: string;
  weight: number;
  italic: boolean;
}

/** True for TTF and OTF, the font files that phones can load. */
export function fontType(b: Uint8Array): 'ttf' | 'otf' | null {
  const start = String.fromCharCode(...b.subarray(0, 4));
  if (start === 'OTTO') return 'otf';
  return start === '\0\x01\0\0' || start === 'true' ? 'ttf' : null;
}

/** Reads the `name` and `OS/2` tables, or gives null when the file is damaged. */
export function fontInfo(b: Uint8Array): FontInfo | null {
  if (!fontType(b)) return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tables = new Map<string, number>();
  try {
    for (let n = 0; n < view.getUint16(4); n++) {
      const at = 12 + n * 16;
      tables.set(String.fromCharCode(...b.subarray(at, at + 4)), view.getUint32(at + 8));
    }
    const names = tables.get('name');
    if (names === undefined || !tables.has('head') || !tables.has('cmap')) return null;

    let family = '';
    let best = 0;
    const texts = names + view.getUint16(names + 4);
    for (let n = 0; n < view.getUint16(names + 2); n++) {
      const at = names + 6 + n * 12;
      const [platform, language, id] = [view.getUint16(at), view.getUint16(at + 4), view.getUint16(at + 6)];
      // 16 is the whole family. 1 can be only a part of it, such as "Acme Light".
      if (id !== 16 && id !== 1) continue;
      const score = (id === 16 ? 4 : 0) + (platform === 3 ? 1 : 0) + (language === 0x409 || language === 0 ? 1 : 0) + 1;
      if (score <= best) continue;
      const from = texts + view.getUint16(at + 10);
      const bytes = b.subarray(from, from + view.getUint16(at + 8));
      // Old Mac names have one byte for each letter, all others two.
      let text = '';
      if (platform === 1) text = String.fromCharCode(...bytes);
      else for (let i = 0; i + 1 < bytes.length; i += 2) text += String.fromCharCode((bytes[i]! << 8) | bytes[i + 1]!);
      // eslint-disable-next-line no-control-regex
      text = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 80);
      if (text) [family, best] = [text, score];
    }
    if (!family) return null;

    const os2 = tables.get('OS/2');
    const weight = os2 === undefined ? 400 : view.getUint16(os2 + 4);
    // Some old files count weights from 1 to 9.
    const usual = Math.round(weight < 10 ? weight * 100 : weight);
    const italic = os2 === undefined ? (view.getUint16(tables.get('head')! + 44) & 2) !== 0 : (view.getUint16(os2 + 62) & 1) !== 0;
    return { family, weight: Math.min(900, Math.max(100, usual)), italic };
  } catch {
    // The file ends too early.
    return null;
  }
}
