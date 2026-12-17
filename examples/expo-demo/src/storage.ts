import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StorageAdapter } from '@kopees/react-native';

/** Persistent SDK cache so ETag / offline behaviour survives app restarts. */
export const asyncStorageAdapter: StorageAdapter = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
};

const SDK_CACHE_PREFIX = '@kopees:flow:';
const SETTINGS_KEY = '@kopees-demo:settings';

export async function clearFlowCache(): Promise<number> {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(SDK_CACHE_PREFIX));
  if (keys.length > 0) await AsyncStorage.multiRemove(keys);
  return keys.length;
}

export async function loadSettings<T>(): Promise<Partial<T> | null> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    return raw ? (JSON.parse(raw) as Partial<T>) : null;
  } catch {
    return null;
  }
}

export async function saveSettings<T>(settings: T): Promise<void> {
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Settings are a convenience; ignore storage failures.
  }
}

export function randomUserId(): string {
  return `demo_${Math.random().toString(36).slice(2, 10)}`;
}
