import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { DEMO_FLOW, FlowSchema } from '@kopees/core';
import { createApiApp } from './app.js';
import { FILE_LIMITS, MemoryFileStore, saveFile, type FileStore } from './files.js';
import { fontInfo } from './fontFile.js';
import { fontFile, mp4 as audioOrVideo } from './testFiles.js';
import { FolderFileStore } from './folderFiles.js';

const bytes = (...parts: Array<string | number[]>): Uint8Array<ArrayBuffer> =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((ch) => ch.charCodeAt(0)) : p)));
const png = (seed = 0) => bytes([0x89], 'PNG\r\n', [0x1a], '\n', [seed, 1, 2, 3]);
const text = (value: unknown) => new Uint8Array(new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value)));
const lottie = { v: '5.7', w: 100, h: 100, fr: 30, ip: 0, op: 60, layers: [{ ks: { o: { a: 0, k: 100, x: 'fetch("https://example.com")' } } }] };

/** A part of an MP4 file: its size, its name and what it holds. */
const part = (name: string, ...inside: Array<string | number[] | Uint8Array>): Uint8Array<ArrayBuffer> => {
  const body = bytes(...inside.map((p) => (typeof p === 'string' ? p : [...p])));
  const size = body.length + 8;
  return bytes([size >>> 24, (size >>> 16) & 255, (size >>> 8) & 255, size & 255], name, [...body]);
};
const zeros = (n: number) => new Array<number>(n).fill(0);
const track = (kind: string, format: string) =>
  part('trak', part('mdia', part('hdlr', zeros(8), kind), part('minf', part('stbl', part('stsd', zeros(8), part(format, zeros(4)))))));
const mp4 = ({ brand = 'isom', format = 'avc1' } = {}) =>
  bytes(
    [...part('ftyp', brand, zeros(4))],
    [...part('moov', track('vide', format), track('soun', 'mp4a'), part('udta', '+43.64-079.38/'))],
    [...part('mdat', 'pictures')],
  );

const folder = await mkdtemp(path.join(os.tmpdir(), 'kopees-files-'));
afterAll(() => rm(folder, { recursive: true, force: true }));

const auth = { 'X-API-Key': 'test_secret' };
type Uploaded = { file: { path: string; file: string; name: string } };

const stores: Array<[string, () => FileStore]> = [
  ['memory', () => new MemoryFileStore()],
  ['folder', () => new FolderFileStore(path.join(folder, crypto.randomUUID()))],
];

describe.each(stores)('uploads (%s)', (_name, create) => {
  const setUp = () => {
    const files = create();
    const app = createApiApp({ studioApiKey: 'test_secret', requireAuth: true, files });
    const upload = (body: Uint8Array<ArrayBuffer>, name = 'hero.png') =>
      app.request(`/v1/files?name=${encodeURIComponent(name)}`, { method: 'POST', headers: auth, body });
    return { files, app, upload };
  };

  it('stores a picture that phones can load without a key', async () => {
    const { app, upload } = setUp();
    const res = await upload(png(), 'Héro ✨.png');
    expect(res.status).toBe(201);
    const { file } = (await res.json()) as Uploaded;
    expect(file.name).toBe('Héro ✨.png');

    const got = await app.request(file.path);
    expect(got.status).toBe(200);
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(png());
    expect(Object.fromEntries(got.headers)).toMatchObject({
      'content-type': 'image/png',
      'cache-control': 'public, max-age=31536000, immutable',
      'cross-origin-resource-policy': 'cross-origin',
      'x-content-type-options': 'nosniff',
      'access-control-allow-origin': '*',
    });
    expect((await app.request(file.path, { headers: { 'If-None-Match': got.headers.get('ETag')! } })).status).toBe(304);
  });

  it('stores the same file once', async () => {
    const { app, upload } = setUp();
    await upload(png(), 'one.png');
    await upload(png(), 'two.png');
    const { files } = (await (await app.request('/v1/files', { headers: auth })).json()) as { files: Array<{ name: string }> };
    expect(files.map((f) => f.name)).toEqual(['one.png']);
  });

  it('knows a file by its content, and takes the scripts out of animations', async () => {
    const { app, upload } = setUp();
    for (const body of [text('<svg onload="alert(1)"/>'), text('<html></html>'), text({ layers: [] }), text(''), text('null')]) {
      expect((await upload(body, 'picture.png')).status).toBe(400);
    }
    const { file } = (await (await upload(text(lottie), 'wave.json')).json()) as Uploaded;
    const stored = await (await app.request(file.path)).text();
    expect(stored).not.toContain('fetch');
    expect(JSON.parse(stored)).toMatchObject({ w: 100, layers: [{ ks: { o: { k: 100 } } }] });
  });

  it('stores a video without its sound and the place it was filmed', async () => {
    const { app, upload } = setUp();
    const { file } = (await (await upload(mp4(), 'run.mp4')).json()) as Uploaded;
    const got = await app.request(file.path);
    expect(got.headers.get('content-type')).toBe('video/mp4');
    const stored = String.fromCharCode(...new Uint8Array(await got.arrayBuffer()));
    // Nothing moves, or the video would look for its pictures in the wrong place.
    expect(stored.length).toBe(mp4().length);
    expect(stored).toContain('avc1');
    expect(stored).not.toContain('udta');
    expect(stored.match(/trak/g)).toHaveLength(1);
    expect(stored.match(/free/g)).toHaveLength(2);
    expect(stored).not.toContain('+43.64');
  });

  it('refuses videos that some phones can’t play', async () => {
    const { upload } = setUp();
    const cut = mp4();
    for (const body of [mp4({ format: 'hvc1' }), mp4({ brand: 'qt  ' }), mp4({ brand: 'heic' }), cut.slice(0, 60), part('ftyp', 'isom', zeros(4))]) {
      expect((await upload(body, 'run.mp4')).status).toBe(400);
    }
  });

  it('sends a part of a file, which Apple’s players need', async () => {
    const { app, upload } = setUp();
    const { file } = (await (await upload(mp4(), 'run.mp4')).json()) as Uploaded;
    const all = new Uint8Array(await (await app.request(file.path)).arrayBuffer());
    const ask = async (range: string) => {
      const res = await app.request(file.path, { headers: { Range: range } });
      return { status: res.status, range: res.headers.get('content-range'), body: new Uint8Array(await res.arrayBuffer()) };
    };
    const last = all.length - 1;
    expect(await ask('bytes=0-1')).toEqual({ status: 206, range: `bytes 0-1/${all.length}`, body: all.slice(0, 2) });
    expect(await ask('bytes=8-')).toEqual({ status: 206, range: `bytes 8-${last}/${all.length}`, body: all.slice(8) });
    expect(await ask('bytes=-4')).toEqual({ status: 206, range: `bytes ${last - 3}-${last}/${all.length}`, body: all.slice(-4) });
    expect(await ask(`bytes=${all.length}-`)).toMatchObject({ status: 416, range: `bytes */${all.length}` });
    expect(await ask('pages=1-2')).toMatchObject({ status: 200, body: all });
  });

  it('refuses files that are too large', async () => {
    const { upload } = setUp();
    const large = new Uint8Array(FILE_LIMITS.pictureBytes + 1);
    large.set(png());
    expect((await upload(large)).status).toBe(413);
    expect((await upload(new Uint8Array(FILE_LIMITS.lottieBytes + 1).fill(32), 'a.json')).status).toBe(413);
  });

  it('says which flows use a file, and keeps one that is live', async () => {
    const { app, upload } = setUp();
    const used = ((await (await upload(png(1), 'used.png')).json()) as Uploaded).file;
    const spare = ((await (await upload(png(2), 'spare.png')).json()) as Uploaded).file;
    const flow = structuredClone(DEMO_FLOW);
    const media = { kind: 'image_url' as const, url: `https://api.example.com${used.path}`, alt: '', cacheWithNextImage: true, width: 240, height: 150, fit: 'cover' as const };
    flow.screens[0]!.backgroundMedia = { media, overlayOpacity: 0, blurPx: 0 };
    const published = await app.request('/v1/studio/placements/main_onboarding/publish', {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify(FlowSchema.parse(flow)),
    });
    expect(published.status).toBe(200);

    const { files } = (await (await app.request('/v1/files', { headers: auth })).json()) as { files: Array<{ name: string; live: boolean }> };
    expect(Object.fromEntries(files.map((f) => [f.name, f.live]))).toEqual({ 'used.png': true, 'spare.png': false });

    const remove = (file: string) => app.request(`/v1/files/${file}`, { method: 'DELETE', headers: auth });
    expect((await remove(used.file)).status).toBe(409);
    expect((await remove(spare.file)).status).toBe(204);
    expect((await app.request(spare.path)).status).toBe(404);
    expect((await app.request(used.path)).status).toBe(200);
  });

  it('keeps workspaces apart, and removes everything of one', async () => {
    const { files, app } = setUp();
    const a = await saveFile(files, 'ws_a', png(), 'a.png');
    await saveFile(files, 'ws_b', png(), 'b.png');
    await files.removeAll('ws_a');
    expect((await app.request(`/v1/files/ws_a/${a.file}`)).status).toBe(404);
    expect((await app.request(`/v1/files/ws_b/${a.file}`)).status).toBe(200);
    expect(await files.list('ws_a')).toEqual([]);
  });

  it('limits what a workspace stores', async () => {
    const { files } = setUp();
    const list = async () => [{ file: 'x', name: 'x', bytes: FILE_LIMITS.totalBytes, uploadedAt: '' }];
    const full: FileStore = Object.assign(Object.create(files) as FileStore, { list });
    await expect(saveFile(full, 'ws_a', png(), 'a.png')).rejects.toMatchObject({ status: 409 });
  });
});

describe('uploads', () => {
  it('needs a secret key to upload, list and delete', async () => {
    const app = createApiApp({ studioApiKey: 'test_secret', requireAuth: true, files: new MemoryFileStore() });
    expect((await app.request('/v1/files', { method: 'POST', body: png() })).status).toBe(401);
    expect((await app.request('/v1/files')).status).toBe(401);
    expect((await app.request(`/v1/files/${'a'.repeat(32)}.png`, { method: 'DELETE' })).status).toBe(401);
  });

  it('never reads outside its folder', async () => {
    const app = createApiApp({ studioApiKey: 'test_secret', files: new FolderFileStore(folder) });
    for (const address of ['..%2F..%2Fetc/passwd', '../../etc/passwd', '%2e%2e/secret.png', `ws_a/..%2F${'a'.repeat(32)}.png`]) {
      expect((await app.request(`/v1/files/${address}`)).status).not.toBe(200);
    }
    expect(await readdir(folder)).toBeDefined();
  });

  it('answers 501 when the server has no place for files', async () => {
    const app = createApiApp({ studioApiKey: 'test_secret' });
    expect((await app.request('/v1/files', { headers: auth })).status).toBe(501);
  });
});

describe('sounds, fonts and documents', () => {
  const save = (body: Uint8Array<ArrayBuffer>, documents = false) => saveFile(new MemoryFileStore(), 'w', body, 'x', { documents }).then((f) => f.file.split('.')[1]);

  it('takes the sounds and fonts that phones can use', async () => {
    expect(await save(audioOrVideo('soun', 'mp4a', 'M4A '))).toBe('m4a');
    expect(await save(new Uint8Array([0x49, 0x44, 0x33, 4]))).toBe('mp3');
    expect(await save(new Uint8Array([0xff, 0xfb, 0x90, 0x64]))).toBe('mp3');
    expect(await save(fontFile('Acme', 400))).toBe('ttf');
    // Apple Lossless, and a font without a name.
    await expect(save(audioOrVideo('soun', 'alac', 'M4A '))).rejects.toThrow('MP3');
    await expect(save(fontFile('', 400))).rejects.toThrow('font');
    await expect(save(new Uint8Array(text('wOF2 and more')))).rejects.toThrow('TTF or OTF');
  });

  it('takes documents only where they’re welcome, and never hands them out', async () => {
    const pdf = new Uint8Array(text('%PDF-1.7 and more'));
    for (const body of [pdf, new Uint8Array(text('# Our voice'))]) await expect(save(body)).rejects.toThrow('Use a picture');
    expect(await save(pdf, true)).toBe('pdf');
    expect(await save(new Uint8Array(text('{"colors":["#fff"]}')), true)).toBe('txt');
    // A program, and nothing at all.
    for (const body of [new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0]), new Uint8Array()]) await expect(save(body, true)).rejects.toThrow('a PDF or a text');

    const files = new MemoryFileStore();
    const app = createApiApp({ studioApiKey: 'test_secret', requireAuth: true, files });
    const res = await app.request('/v1/files?name=guide.pdf&documents=1', { method: 'POST', headers: auth, body: pdf });
    expect(res.status).toBe(201);
    const { file } = (await res.json()) as Uploaded;
    expect((await app.request(file.path)).status).toBe(404);
  });
});

it('reads a font’s name, weight and slant', () => {
  expect(fontInfo(fontFile('Acme Sans', 650, true))).toEqual({ family: 'Acme Sans', weight: 650, italic: true });
  // Some old fonts count weights from 1 to 9.
  expect(fontInfo(fontFile('Acme', 7))?.weight).toBe(700);
  expect(fontInfo(fontFile('Acme', 400).slice(0, 90))).toBeNull();
});
