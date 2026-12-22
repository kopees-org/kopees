import { apiFetch } from './apiConfig';

/** Calls the Studio API with a JSON body. Returns the response body, or throws with the reason. */
export async function request(path: string, method: string, body?: unknown): Promise<unknown> {
  const res = await apiFetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? `The request failed (${res.status}).`);
  return data;
}
