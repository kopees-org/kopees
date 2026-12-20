/**
 * `Server-Timing` for the API (https://www.w3.org/TR/server-timing/): where a request spent
 * its time, readable in browser dev tools and by `scripts/latency.mjs`. Durations only, no data.
 */
export class ServerTiming {
  private readonly entries: string[] = [];

  constructor(private readonly now: () => number = () => performance.now()) {}

  /** Runs `fn` and records how long it took under `name`. */
  async measure<T>(name: string, fn: () => Promise<T> | T): Promise<T> {
    const start = this.now();
    try {
      return await fn();
    } finally {
      this.add(name, this.now() - start);
    }
  }

  add(name: string, durationMs: number, description?: string): void {
    const token = name.replace(/[^A-Za-z0-9_-]/g, '');
    if (!token) return;
    const desc = description ? `;desc="${description.replace(/["\\]/g, '')}"` : '';
    this.entries.push(`${token};dur=${Math.max(0, durationMs).toFixed(1)}${desc}`);
  }

  /** Adds the header to a response, copying it first if its headers are immutable. */
  apply(response: Response): Response {
    if (this.entries.length === 0) return response;
    const value = this.entries.join(', ');
    try {
      response.headers.append('Server-Timing', value);
      return response;
    } catch {
      const copy = new Response(response.body, response);
      copy.headers.append('Server-Timing', value);
      return copy;
    }
  }
}

/** Parses a `Server-Timing` header into `{ name: ms }` (used by the latency script and tests). */
export function parseServerTiming(header: string | null): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of (header ?? '').split(',')) {
    const [name, ...params] = part.trim().split(';');
    const dur = params.map((p) => p.trim()).find((p) => p.startsWith('dur='));
    if (name && dur) out[name] = Number(dur.slice(4));
  }
  return out;
}
