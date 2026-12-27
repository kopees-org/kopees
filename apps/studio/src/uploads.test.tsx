import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from './apiConfig';
import { MediaPicker } from './MediaPicker';
import { deleteFile, fileUrl, fitPicture, listFiles, uploadFile } from './uploads';

vi.mock('./apiConfig', () => ({ API_BASE: '', PUBLIC_API_URL: 'https://api.example.com', apiFetch: vi.fn() }));
const fetchMock = vi.mocked(apiFetch);
afterEach(() => fetchMock.mockReset());

describe('uploads', () => {
  it('keeps a picture’s shape within the sizes a flow allows', () => {
    expect(fitPicture({ width: 1600, height: 1000 }, 240)).toEqual({ width: 240, height: 150 });
    // Tall: 300 is the most, so it gets narrower.
    expect(fitPicture({ width: 1000, height: 2000 }, 240)).toEqual({ width: 150, height: 300 });
    // Wide: 60 is the least, so it gets wider.
    expect(fitPicture({ width: 2000, height: 400 }, 240)).toEqual({ width: 300, height: 60 });
    expect(fitPicture({ width: 0, height: 0 }, 240)).toEqual({ width: 240, height: 150 });
  });

  it('gives flows a whole address', () => {
    expect(fileUrl('/v1/files/default/a.webp')).toBe('https://api.example.com/v1/files/default/a.webp');
  });

  it('hides uploads on a server without them', async () => {
    for (const status of [501, 404]) {
      fetchMock.mockResolvedValueOnce(new Response('{}', { status }));
      expect(await listFiles()).toBeNull();
    }
  });

  it('sends an animation as it is, and passes on the server’s reason', async () => {
    const file = new File(['{}'], 'wave one.json', { type: 'application/json' });
    fetchMock.mockResolvedValueOnce(Response.json({ file: { file: 'a.json', path: '/p' } }, { status: 201 }));
    expect(await uploadFile(file)).toMatchObject({ file: 'a.json', live: false });
    expect(fetchMock.mock.calls[0]).toEqual(['/v1/files?name=wave%20one.json', expect.objectContaining({ method: 'POST', body: file })]);

    fetchMock.mockResolvedValueOnce(Response.json({ error: 'A live flow uses this file.' }, { status: 409 }));
    await expect(deleteFile('a.json')).rejects.toThrow('A live flow uses this file.');
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    await expect(deleteFile('a.json')).rejects.toThrow('Couldn’t reach the server');
  });

  it('sends a video as it is', async () => {
    const file = new File(['x'], 'Run.MP4', { type: 'video/mp4' });
    fetchMock.mockResolvedValueOnce(Response.json({ file: { file: 'a.mp4', path: '/p' } }, { status: 201 }));
    await uploadFile(file);
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ body: file });
  });

  it('opens a picture with a video under Video, with its still picture', () => {
    const html = renderToStaticMarkup(
      <MediaPicker
        value={{ kind: 'image_url', url: 'https://example.com/a.png', alt: '', cacheWithNextImage: false, width: 240, height: 150, fit: 'cover', video: { url: 'https://example.com/a.mp4', loop: true } }}
        onChange={() => {}}
        primaryColor="#000"
        accentColor="#fff"
      />,
    );
    expect(html).toContain('https://example.com/a.mp4');
    expect(html).toContain('https://example.com/a.png');
    expect(html).toMatch(/aria-selected="true"[^>]*>Video</);
  });

  it('still takes an address in the picker', () => {
    const html = renderToStaticMarkup(
      <MediaPicker
        value={{ kind: 'image_url', url: 'https://example.com/a.png', alt: '', cacheWithNextImage: false, width: 240, height: 150, fit: 'cover' }}
        onChange={() => {}}
        primaryColor="#000"
        accentColor="#fff"
      />,
    );
    expect(html).toContain('Image URL');
    expect(html).toContain('https://example.com/a.png');
  });
});
