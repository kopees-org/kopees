import Constants from 'expo-constants';
import { DEFAULT_API_URL } from '@kopees/react-native';

export type ApiTargetId = 'lan' | 'hosted' | 'custom' | 'offline';

export const API_PORT = 8787;
export const DEFAULT_PLACEMENT = 'main_onboarding';
export const DEFAULT_TIMEOUT_MS = 1500;

/**
 * The Mac's LAN IP, as Expo sees it. `hostUri` is "192.168.1.20:8081" when you scan the
 * dev-server QR code, so the phone can already reach that host; the API runs on the same machine.
 */
export function getDevHost(): string | null {
  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants as unknown as { expoGoConfig?: { debuggerHost?: string } }).expoGoConfig?.debuggerHost;
  if (!hostUri) return null;
  const host = hostUri.split(':')[0];
  // Tunnel hosts (*.exp.direct) don't forward the API port.
  if (!host || host.endsWith('.exp.direct')) return null;
  return host;
}

export function resolveApiUrl(target: ApiTargetId, customUrl: string): string {
  switch (target) {
    case 'lan': {
      const host = getDevHost();
      return host ? `http://${host}:${API_PORT}` : `http://localhost:${API_PORT}`;
    }
    case 'hosted':
      return DEFAULT_API_URL;
    case 'custom':
      return customUrl.trim().replace(/\/+$/, '') || DEFAULT_API_URL;
    case 'offline':
      // Reserved TEST-NET address (RFC 5737): never routable, so the SDK times out and falls back.
      return 'http://192.0.2.1:9';
  }
}

export const API_TARGETS: Array<{ id: ApiTargetId; label: string; hint: string }> = [
  { id: 'hosted', label: 'Hosted', hint: 'api.kopees.com: publish from app.kopees.com' },
  { id: 'lan', label: 'Local (LAN)', hint: 'npm run dev:api on this Mac' },
  { id: 'custom', label: 'Custom', hint: 'Any Kopees API URL' },
  { id: 'offline', label: 'Offline', hint: 'Force bundled DEMO_FLOW' },
];
