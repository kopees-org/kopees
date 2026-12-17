/**
 * Where Kopees Studio talks to the Edge API.
 *
 * - Local dev: VITE_API_URL is unset, so requests stay same-origin and the Vite dev
 *   server proxies /v1, /mcp and /health to http://localhost:8787 (no key required).
 * - Production (app.kopees.com): built with VITE_API_URL=https://api.kopees.com. Private
 *   routes need the workspace key, which the user enters once and is kept in localStorage.
 */
const env = (import.meta as { env?: Record<string, string | boolean | undefined> }).env ?? {};

const configuredBase = typeof env.VITE_API_URL === 'string' ? env.VITE_API_URL.trim() : '';

/** Prefix for fetch() calls: '' keeps them same-origin (dev proxy). */
export const API_BASE = configuredBase.replace(/\/+$/, '');

/** Absolute API URL shown to people (MCP setup snippets, SDK code, CLI args). */
export const PUBLIC_API_URL = API_BASE || 'http://localhost:8787';

export const MCP_HTTP_URL = `${PUBLIC_API_URL}/mcp`;

/** True when Studio points at a hosted API, which always requires the workspace key. */
export const API_REQUIRES_KEY = API_BASE !== '';

const KEY_STORAGE = 'kopees.workspaceKey';
const DEV_KEY = 'dev_studio_key';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function getWorkspaceKey(): string {
  return storage()?.getItem(KEY_STORAGE) ?? (API_REQUIRES_KEY ? '' : DEV_KEY);
}

export function setWorkspaceKey(key: string | null): void {
  const s = storage();
  if (!s) return;
  if (key) s.setItem(KEY_STORAGE, key);
  else s.removeItem(KEY_STORAGE);
}

/** Asks for the workspace key (hosted API only). Returns '' if the user cancels. */
export function promptForWorkspaceKey(reason = 'Enter your Kopees workspace key to sync and publish:'): string {
  if (!API_REQUIRES_KEY || typeof window === 'undefined' || typeof window.prompt !== 'function') {
    return getWorkspaceKey();
  }
  const entered = window.prompt(reason)?.trim() ?? '';
  if (entered) setWorkspaceKey(entered);
  return entered;
}

/** Returns a key, asking once if a hosted API has none stored yet. */
export function ensureWorkspaceKey(): string {
  return getWorkspaceKey() || promptForWorkspaceKey();
}

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

/**
 * fetch() against the Edge API with the workspace key attached. On 401 it asks for
 * the key again (once) and retries, so a wrong or rotated key can be corrected in place.
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const send = (key: string) =>
    fetch(apiUrl(path), {
      ...init,
      headers: { ...(init.headers as Record<string, string> | undefined), 'X-API-Key': key },
    });

  const res = await send(ensureWorkspaceKey());
  if (res.status !== 401 || !API_REQUIRES_KEY) return res;

  setWorkspaceKey(null);
  const retryKey = promptForWorkspaceKey('That workspace key was rejected. Enter your Kopees workspace key:');
  return retryKey ? send(retryKey) : res;
}

/** SSE stream URL. EventSource cannot send headers, so the key goes in the query string. */
export function workspaceEventsUrl(): string | null {
  const key = ensureWorkspaceKey();
  if (API_REQUIRES_KEY && !key) return null;
  return apiUrl(`/v1/workspace/events${API_REQUIRES_KEY ? `?key=${encodeURIComponent(key)}` : ''}`);
}
