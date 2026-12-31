import { DEMO_FLOW } from '@kopees/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from './apiConfig';
import { readFlowCards } from './homeCards';
import { request } from './request';

vi.mock('./apiConfig', async (original) => ({ ...(await original<typeof import('./apiConfig')>()), apiFetch: vi.fn() }));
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

  it('stops when the server takes too long, and says what that means for a change', async () => {
    fetchMock.mockRejectedValue(new DOMException('late', 'TimeoutError'));
    await expect(request('/x', 'GET')).rejects.toThrow('took too long to answer. Try again');
    await expect(request('/x', 'PUT', {})).rejects.toThrow('Reload to see if it worked');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reads the flows page by page, and shows a flow that moved only once', async () => {
    const draft = (id: number) => ({ draftId: `d${id}`, name: `Flow ${id}`, flow: DEMO_FLOW });
    const ids = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => draft(from + i));
    fetchMock.mockResolvedValueOnce(reply(200, { drafts: ids(0, 50), total: 70 })).mockResolvedValueOnce(reply(200, { drafts: ids(49, 70), total: 70 }));
    const soFar: number[] = [];
    const all = await readFlowCards((cards) => soFar.push(cards.length));
    expect([soFar, all.length]).toEqual([[50], 70]);
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(['/v1/studio/drafts?limit=50&offset=0', '/v1/studio/drafts?limit=50&offset=50']);
  });

  it('doesn’t repeat a refusal, or any write', async () => {
    fetchMock.mockResolvedValueOnce(reply(404, { error: 'Workspace not found' }));
    await expect(request('/x', 'GET')).rejects.toThrow('Workspace not found');
    fetchMock.mockResolvedValueOnce(reply(500));
    await expect(request('/x', 'PUT', {})).rejects.toThrow('The request failed (500).');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
