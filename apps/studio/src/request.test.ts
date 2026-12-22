import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from './apiConfig';
import { request } from './request';

vi.mock('./apiConfig', () => ({ apiFetch: vi.fn() }));
const fetchMock = vi.mocked(apiFetch);
const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

describe('Studio API requests', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    fetchMock.mockReset();
  });

  it('tries a read again when the server is away for a moment', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(reply(503)).mockResolvedValueOnce(reply(200, { ok: 1 }));
    const result = request('/x', 'GET');
    await vi.runAllTimersAsync();
    expect(await result).toEqual({ ok: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('gives up with a reason', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const result = expect(request('/x', 'GET')).rejects.toThrow('Couldn’t reach the server');
    await vi.runAllTimersAsync();
    await result;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('doesn’t repeat a refusal, or any write', async () => {
    fetchMock.mockResolvedValueOnce(reply(404, { error: 'Workspace not found' }));
    await expect(request('/x', 'GET')).rejects.toThrow('Workspace not found');
    fetchMock.mockResolvedValueOnce(reply(500));
    await expect(request('/x', 'PUT', {})).rejects.toThrow('The request failed (500).');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
