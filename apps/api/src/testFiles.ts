/** Small files for tests: as little as each format needs. */
const ascii = (s: string) => [...s].map((ch) => ch.charCodeAt(0));
const u16 = (n: number) => [(n >>> 8) & 255, n & 255];
const u32 = (n: number) => [...u16(n >>> 16), ...u16(n)];
const box = (name: string, ...content: number[]) => [...u32(content.length + 8), ...ascii(name), ...content];

/** An MP4 with one track: `vide` or `soun`, in the given format. */
export const mp4 = (kind: string, format: string, brand = 'isom'): Uint8Array<ArrayBuffer> =>
  new Uint8Array([
    ...box('ftyp', ...ascii(brand), 0, 0, 0, 0),
    ...box('moov', ...box('trak', ...box('mdia', ...box('hdlr', 0, 0, 0, 0, 0, 0, 0, 0, ...ascii(kind)), ...box('minf', ...box('stbl', ...box('stsd', 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 16, ...ascii(format), 0, 0, 0, 0)))))),
  ]);

export const lottie: Uint8Array<ArrayBuffer> = new Uint8Array(ascii('{"w":1,"h":1,"fr":30,"op":1,"layers":[]}'));

/** A TTF with a name and a weight, and no letters. */
export function fontFile(family: string, weight: number, italic = false): Uint8Array<ArrayBuffer> {
  const name = [...family].flatMap((ch) => u16(ch.charCodeAt(0)));
  const tables: Array<[string, number[]]> = [
    ['OS/2', [0, 4, 0, 0, ...u16(weight), ...new Array<number>(56).fill(0), ...u16(italic ? 1 : 0)]],
    ['cmap', [0, 0, 0, 0]],
    ['head', new Array<number>(54).fill(0)],
    ['name', [0, 0, 0, 1, 0, 18, 0, 3, 0, 1, 4, 9, 0, 1, ...u16(name.length), 0, 0, ...name]],
  ];
  let at = 12 + tables.length * 16;
  const list = tables.flatMap(([tag, body]) => {
    const entry = [...ascii(tag), 0, 0, 0, 0, ...u32(at), ...u32(body.length)];
    at += body.length;
    return entry;
  });
  return new Uint8Array([0, 1, 0, 0, ...u16(tables.length), 0, 0, 0, 0, 0, 0, ...list, ...tables.flatMap(([, body]) => body)]);
}
