import type { ApiTargetId } from './config';

export interface DemoSettings {
  target: ApiTargetId;
  customUrl: string;
  placement: string;
  userId: string;
  colorScheme: 'system' | 'light' | 'dark';
  timeoutMs: number;
}

export interface LogEntry {
  id: number;
  at: number;
  kind: 'info' | 'ok' | 'warn' | 'error';
  message: string;
}

export interface CompletionResult {
  at: number;
  flowId: string;
  variantId: string;
  answers: Record<string, unknown>;
}
