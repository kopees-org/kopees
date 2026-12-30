import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { DEMO_FLOW } from '@kopees/core';
import { KopeesClient, type LoadFlowResult } from '@kopees/react-native';
import type { Flow } from '@kopees/core';
import { FLOW_TEMPLATES, type FlowTemplate } from '@kopees/mcp/templates';
import featureCheck from './feature-check.json';
import { API_TARGETS, getDevHost, resolveApiUrl } from './config';
import { asyncStorageAdapter, clearFlowCache, randomUserId } from './storage';
import type { Logger } from './integrations';
import type { CompletionResult, DemoSettings, LogEntry } from './types';
import { colors, radius } from './theme';

export type DemoFlow = Pick<FlowTemplate, 'appName' | 'kind' | 'flow'> & { key: string };

interface Props {
  settings: DemoSettings;
  onChange: (patch: Partial<DemoSettings>) => void;
  onLaunch: () => void;
  onTryFlow: (flow: DemoFlow) => void;
  log: Logger;
  logs: LogEntry[];
  onClearLogs: () => void;
  lastResult: CompletionResult | null;
}

interface ProbeState {
  ms: number;
  result: LoadFlowResult;
}

/** One screen for each newer feature, from `scripts/feature-check.mjs`. */
const FEATURE_CHECK: DemoFlow = { key: 'check', appName: 'Feature check', kind: 'Every feature on one phone', flow: featureCheck as unknown as Flow };
const FLOWS: DemoFlow[] = [FEATURE_CHECK, ...FLOW_TEMPLATES];

export function DebugPanel({ settings, onChange, onLaunch, onTryFlow, log, logs, onClearLogs, lastResult }: Props) {
  const insets = useSafeAreaInsets();
  const apiUrl = resolveApiUrl(settings.target, settings.customUrl);
  const [health, setHealth] = useState<{ ok: boolean; text: string } | null>(null);
  const [probe, setProbe] = useState<ProbeState | null>(null);
  const [busy, setBusy] = useState<'health' | 'probe' | null>(null);

  const checkHealth = async () => {
    setBusy('health');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(`${apiUrl}/health`, { signal: controller.signal });
      const text = (await res.text()).slice(0, 160);
      setHealth({ ok: res.ok, text: `${res.status} ${text}` });
      log(res.ok ? 'ok' : 'warn', `health ${res.status} @ ${apiUrl}`);
    } catch (err) {
      setHealth({ ok: false, text: String(err) });
      log('error', `health failed @ ${apiUrl}: ${String(err)}`);
    } finally {
      clearTimeout(timer);
      setBusy(null);
    }
  };

  const probeFlow = async () => {
    setBusy('probe');
    const started = Date.now();
    const client = new KopeesClient({
      baseUrl: apiUrl,
      userId: settings.userId,
      timeoutMs: settings.timeoutMs,
      storage: asyncStorageAdapter,
    });
    const result = await client.loadFlow(settings.placement, DEMO_FLOW);
    const ms = Date.now() - started;
    setProbe({ ms, result });
    log(result.source === 'network' ? 'ok' : 'warn', `probe: ${result.source} ${result.flow.id}/${result.flow.variantId} in ${ms}ms`);
    setBusy(null);
  };

  const clearCache = async () => {
    const n = await clearFlowCache();
    setProbe(null);
    log('info', `cleared ${n} cached flow(s)`);
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32, paddingHorizontal: 18, gap: 14 }}
      keyboardShouldPersistTaps="handled"
    >
      <View>
        <Text style={styles.eyebrow}>KOPEES SDK · DEVICE LAB</Text>
        <Text style={styles.h1}>Onboarding demo</Text>
        <Text style={styles.muted}>
          {Platform.OS} {String(Platform.Version)} · Expo host {getDevHost() ?? 'n/a'}
        </Text>
      </View>

      <Pressable accessibilityRole="button" style={styles.primary} onPress={onLaunch}>
        <Text style={styles.primaryText}>Launch onboarding</Text>
      </Pressable>

      <Section title="Templates">
        <Text style={styles.muted}>Try one on this phone. Nothing is published or counted.</Text>
        {FLOWS.map((t) => (
          <Pressable
            key={t.key}
            accessibilityRole="button"
            accessibilityLabel={`Try ${t.appName}, ${t.kind}`}
            onPress={() => onTryFlow(t)}
            style={({ pressed }) => [styles.template, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.templateName}>{t.appName}</Text>
            <Text style={styles.muted}>{t.kind}</Text>
          </Pressable>
        ))}
      </Section>

      <Section title="API target">
        <View style={styles.segmentWrap}>
          {API_TARGETS.map((t) => (
            <Chip key={t.id} label={t.label} active={settings.target === t.id} onPress={() => onChange({ target: t.id })} />
          ))}
        </View>
        <Text style={styles.muted}>{API_TARGETS.find((t) => t.id === settings.target)?.hint}</Text>
        {settings.target === 'custom' && (
          <Field
            label="Custom URL"
            value={settings.customUrl}
            onChangeText={(customUrl) => onChange({ customUrl })}
            placeholder="https://api.kopees.com"
            keyboardType="url"
          />
        )}
        <Text style={styles.mono}>{apiUrl}</Text>
        <View style={styles.row}>
          <Secondary label={busy === 'health' ? 'Checking…' : 'Health check'} onPress={checkHealth} />
          <Secondary label={busy === 'probe' ? 'Probing…' : 'Probe flow'} onPress={probeFlow} />
          <Secondary label="Clear cache" onPress={clearCache} />
        </View>
        {health && <Text style={[styles.mono, { color: health.ok ? colors.success : colors.danger }]}>{health.text}</Text>}
        {probe && (
          <View style={styles.kv}>
            <KV k="source" v={probe.result.source} color={probe.result.source === 'network' ? colors.success : colors.warning} />
            <KV k="flow" v={`${probe.result.flow.id} (${probe.result.flow.variantId})`} />
            <KV k="name" v={probe.result.flow.name} />
            <KV k="screens" v={String(probe.result.flow.screens.length)} />
            <KV k="schema" v={`v${probe.result.flow.schemaVersion}`} />
            <KV k="latency" v={`${probe.ms}ms`} />
          </View>
        )}
      </Section>

      <Section title="Session">
        <Field label="Placement" value={settings.placement} onChangeText={(placement) => onChange({ placement })} />
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>User ID (A/B bucket key)</Text>
            <Text style={styles.mono}>{settings.userId}</Text>
          </View>
          <Secondary label="New user ID" onPress={() => onChange({ userId: randomUserId() })} />
        </View>
        <Text style={styles.label}>Color scheme</Text>
        <View style={styles.segmentWrap}>
          {(['system', 'light', 'dark'] as const).map((c) => (
            <Chip key={c} label={c} active={settings.colorScheme === c} onPress={() => onChange({ colorScheme: c })} />
          ))}
        </View>
        <Text style={styles.label}>Network timeout</Text>
        <View style={styles.segmentWrap}>
          {[700, 1500, 3000, 8000].map((ms) => (
            <Chip key={ms} label={`${ms}ms`} active={settings.timeoutMs === ms} onPress={() => onChange({ timeoutMs: ms })} />
          ))}
        </View>
      </Section>

      {lastResult && (
        <Section title="Last completion">
          <KV k="flow" v={`${lastResult.flowId} (${lastResult.variantId})`} />
          <Text style={styles.code}>{JSON.stringify(lastResult.answers, null, 2)}</Text>
          <Secondary
            label="Copy answers JSON"
            onPress={() => {
              void Clipboard.setStringAsync(JSON.stringify(lastResult, null, 2));
              log('info', 'answers copied to clipboard');
            }}
          />
        </Section>
      )}

      <Section title={`Event log (${logs.length})`} action={{ label: 'Clear', onPress: onClearLogs }}>
        {logs.length === 0 ? (
          <Text style={styles.muted}>Haptics, permissions, probes and completion events appear here.</Text>
        ) : (
          logs.slice(0, 80).map((e) => (
            <Text key={e.id} style={[styles.logLine, { color: LOG_COLORS[e.kind] }]}>
              {new Date(e.at).toLocaleTimeString()}  {e.message}
            </Text>
          ))
        )}
      </Section>
    </ScrollView>
  );
}

const LOG_COLORS: Record<LogEntry['kind'], string> = {
  info: colors.inkMuted,
  ok: colors.success,
  warn: colors.warning,
  error: colors.danger,
};

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={styles.card}>
      <View style={styles.sectionHead}>
        <Text style={styles.h2}>{title}</Text>
        {action && (
          <Pressable accessibilityRole="button" onPress={action.onPress} hitSlop={10}>
            <Text style={styles.link}>{action.label}</Text>
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function Secondary({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.7 }]}>
      <Text style={styles.secondaryText}>{label}</Text>
    </Pressable>
  );
}

function Field(props: { label: string; value: string; onChangeText: (v: string) => void; placeholder?: string; keyboardType?: 'default' | 'url' }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput
        accessibilityLabel={props.label}
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        placeholderTextColor={colors.inkMuted}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={props.keyboardType ?? 'default'}
        style={styles.input}
      />
    </View>
  );
}

function KV({ k, v, color }: { k: string; v: string; color?: string }) {
  return (
    <View style={styles.kvRow}>
      <Text style={styles.kvKey}>{k}</Text>
      <Text style={[styles.kvVal, color ? { color } : null]} numberOfLines={2}>
        {v}
      </Text>
    </View>
  );
}

const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  eyebrow: { color: colors.accent, fontSize: 11, fontWeight: '600', letterSpacing: 1.2, marginBottom: 6 },
  h1: { color: colors.ink, fontSize: 34, fontWeight: '600', letterSpacing: -1.4 },
  h2: { color: colors.ink, fontSize: 16, fontWeight: '600', letterSpacing: -0.3 },
  muted: { color: colors.inkMuted, fontSize: 13 },
  label: { color: colors.inkMuted, fontSize: 12, fontWeight: '500' },
  link: { color: colors.accent, fontSize: 13, fontWeight: '500' },
  mono: { color: colors.ink, fontFamily: mono, fontSize: 12 },
  code: { color: colors.ink, fontFamily: mono, fontSize: 11, backgroundColor: colors.canvas, borderRadius: radius.md, padding: 10 },
  logLine: { fontFamily: mono, fontSize: 11 },
  card: { backgroundColor: colors.surface1, borderRadius: radius.xl, padding: 16, gap: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  segmentWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  primary: { backgroundColor: colors.ink, borderRadius: radius.pill, paddingVertical: 16, alignItems: 'center' },
  primaryText: { color: '#000', fontSize: 16, fontWeight: '600', letterSpacing: -0.2 },
  secondary: { backgroundColor: colors.surface2, borderRadius: radius.pill, paddingVertical: 9, paddingHorizontal: 14 },
  secondaryText: { color: colors.ink, fontSize: 13, fontWeight: '500' },
  template: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: colors.surface2 },
  templateName: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  chip: { borderRadius: radius.pill, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: colors.canvas },
  chipActive: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.accent },
  chipText: { color: colors.inkMuted, fontSize: 13, fontWeight: '500', textTransform: 'capitalize' },
  chipTextActive: { color: colors.ink },
  input: { backgroundColor: colors.canvas, color: colors.ink, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, borderWidth: 1, borderColor: colors.hairline },
  kv: { gap: 4, backgroundColor: colors.canvas, borderRadius: radius.md, padding: 10 },
  kvRow: { flexDirection: 'row', gap: 10 },
  kvKey: { color: colors.inkMuted, fontSize: 12, width: 64, fontFamily: mono },
  kvVal: { color: colors.ink, fontSize: 12, flex: 1, fontFamily: mono },
});
