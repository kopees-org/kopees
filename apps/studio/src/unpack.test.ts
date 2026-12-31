import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { openFile, withoutHidden } from './unpack';

/** A zip as computers make it, with every other file compressed. */
function zip(files: Record<string, string>, flags = 0): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  Object.entries(files).forEach(([path, text], n) => {
    const packed = n % 2 ? Buffer.from(text) : deflateRawSync(Buffer.from(text));
    const name = Buffer.from(path);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(flags, 8);
    entry.writeUInt16LE(n % 2 ? 0 : 8, 10);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    list.push(entry, name);
    parts.push(local, name, packed);
    at += local.length + name.length + packed.length;
  });
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, ...list, end]));
}

describe('opening what people add', () => {
  it('takes the files out of a zip, without what computers add', async () => {
    const files = await openFile(new File([zip({ 'kit/logo.svg': '<svg/>', 'kit/voice.md': 'Warm', 'kit/.DS_Store': 'x', '__MACOSX/kit/._logo.svg': 'x' })], 'kit.zip'));
    expect(await Promise.all(files.map(async (f) => [f.name, f.type, await f.text()]))).toEqual([['logo.svg', 'image/svg+xml', '<svg/>'], ['voice.md', '', 'Warm']]);
  });

  it('says why a zip can’t be opened', async () => {
    await expect(openFile(new File(['not a zip at all, only text'], 'a.zip'))).rejects.toThrow('damaged');
    await expect(openFile(new File([zip({ 'a.txt': 'x' }, 1)], 'a.zip'))).rejects.toThrow('password');
    await expect(openFile(new File([zip({})], 'a.zip'))).rejects.toThrow('nothing');
  });

  it('leaves every other file as it is', async () => {
    const file = new File(['x'], 'a.png');
    expect(await openFile(file)).toEqual([file]);
    expect(withoutHidden([file, new File(['x'], '.DS_Store')])).toEqual([file]);
  });

  it('takes the animations out of a .lottie file', async () => {
    const animation = '{"w":1,"h":1,"layers":[]}';
    const files = await openFile(new File([zip({ 'manifest.json': '{}', 'animations/one.json': animation, 'a/two.json': animation })], 'wave.lottie'));
    expect(files.map((f) => f.name)).toEqual(['wave 1.json', 'wave 2.json']);
    expect(await files[0]!.text()).toBe(animation);
  });
});
