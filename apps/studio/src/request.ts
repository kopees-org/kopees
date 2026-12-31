import { apiFetch, tookTooLong } from './apiConfig';

/** Waits before trying a read again, in ms: a deploy or a dropped connection is usually over by then. */
const RETRY_AFTER = [400, 1200];

const tooLong = (reads: boolean): string =>
  reads ? 'The server took too long to answer. Try again.' : 'The server took too long to answer. Reload to see if it worked before you try again.';

/**
 * Calls the Studio API with a JSON body. Returns the response body, or throws with the reason.
 * Reads are tried again when the server can't be reached or fails, but not when it took too long.
 * Writes never are.
 */
export async function request(path: string, method: string, body?: unknown): Promise<unknown> {
  const reads = method === 'GET';
  for (let attempt = 0; ; attempt++) {
    const wait = reads ? RETRY_AFTER[attempt] : undefined;
    const res = await apiFetch(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(reads ? {} : { body: JSON.stringify(body ?? {}) }),
    }).catch((err: unknown) => {
      if (tookTooLong(err)) throw new Error(tooLong(reads));
      return null;
    });
    if (wait !== undefined && (!res || res.status >= 500)) {
      await new Promise((done) => setTimeout(done, wait));
      continue;
    }
    if (!res) throw new Error('Couldn’t reach the server. Check your connection.');
    const data = (await res.json().catch((err: unknown) => {
      if (tookTooLong(err)) throw new Error(tooLong(reads));
      return {};
    })) as { error?: string };
    if (!res.ok) throw new Error(data.error ?? `The request failed (${res.status}).`);
    return data;
  }
}

/** Why something failed, to show after what failed. */
export const reasonOf = (err: unknown): string => (err instanceof Error && err.message ? err.message : 'Something went wrong.');
