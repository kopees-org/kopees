import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DEMO_FLOW } from '@kopees/core';
import { OnboardingFlow } from '@kopees/react-native';
import { DebugPanel, type DemoFlow } from './src/DebugPanel';
import { customScreens } from './src/CustomWelcome';
import { createHapticHandler, createPermissionHandler, loadFont, playSound, renderLottie, renderVideo, watchMotion, type Logger } from './src/integrations';
import { DEFAULT_PLACEMENT, DEFAULT_TIMEOUT_MS, resolveApiUrl } from './src/config';
import { asyncStorageAdapter, loadSettings, randomUserId, saveSettings } from './src/storage';
import type { CompletionResult, DemoSettings, LogEntry } from './src/types';
import { colors } from './src/theme';

const DEFAULT_SETTINGS: DemoSettings = {
  target: 'hosted',
  customUrl: '',
  placement: DEFAULT_PLACEMENT,
  userId: randomUserId(),
  colorScheme: 'system',
  timeoutMs: DEFAULT_TIMEOUT_MS,
};

export default function App() {
  const [settings, setSettings] = useState<DemoSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<'panel' | 'flow'>('panel');
  /** The template being tried, or null for the placement's own flow. */
  const [template, setTemplate] = useState<DemoFlow | null>(null);
  const [runId, setRunId] = useState(0);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [lastResult, setLastResult] = useState<CompletionResult | null>(null);
  const logId = useRef(0);

  useEffect(() => {
    void loadSettings<DemoSettings>().then((saved) => {
      if (saved) setSettings((s) => ({ ...s, ...saved }));
      setReady(true);
    });
  }, []);

  useEffect(() => {
    if (ready) void saveSettings(settings);
  }, [ready, settings]);

  const log = useCallback<Logger>((kind, message) => {
    logId.current += 1;
    const entry: LogEntry = { id: logId.current, at: Date.now(), kind, message };
    setLogs((prev) => [entry, ...prev].slice(0, 200));
    if (__DEV__) console.log(`[kopees-demo] ${kind}: ${message}`);
  }, []);

  const onHaptic = useMemo(() => createHapticHandler(log), [log]);
  const onRequestPermission = useMemo(() => createPermissionHandler(log), [log]);
  const apiUrl = resolveApiUrl(settings.target, settings.customUrl);

  const exitFlow = useCallback(
    (reason: string) => {
      log('info', reason);
      setMode('panel');
    },
    [log],
  );

  useEffect(() => {
    if (mode !== 'flow') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      exitFlow('exited flow (Android back)');
      return true;
    });
    return () => sub.remove();
  }, [mode, exitFlow]);

  const launch = (picked: DemoFlow | null) => {
    log('info', picked ? `try template ${picked.appName}` : `launch ${settings.placement} @ ${apiUrl} as ${settings.userId}`);
    setTemplate(picked);
    setRunId((n) => n + 1);
    setMode('flow');
  };

  return (
    <SafeAreaProvider>
      <StatusBar style={mode === 'panel' ? 'light' : 'auto'} />
      {mode === 'panel' ? (
        <DebugPanel
          settings={settings}
          onChange={(patch) => setSettings((s) => ({ ...s, ...patch }))}
          onLaunch={() => launch(null)}
          onTryFlow={launch}
          log={log}
          logs={logs}
          onClearLogs={() => setLogs([])}
          lastResult={lastResult}
        />
      ) : (
        <View style={styles.flow}>
          <OnboardingFlow
            key={runId}
            // A template runs as the bundled flow, with nothing to load, so it never shows up in analytics.
            {...(template
              ? { apiUrl: resolveApiUrl('offline', ''), placement: `template_${template.key}`, fallback: template.flow, timeoutMs: 1 }
              : { apiUrl, placement: settings.placement, fallback: DEMO_FLOW, timeoutMs: settings.timeoutMs })}
            userId={settings.userId}
            colorScheme={settings.colorScheme}
            storage={asyncStorageAdapter}
            renderLottie={renderLottie}
            renderVideo={renderVideo}
            loadFont={loadFont}
            onPlaySound={playSound}
            watchMotion={watchMotion}
            customScreens={customScreens}
            onHaptic={onHaptic}
            onRequestPermission={onRequestPermission}
            onColorModeChange={(m) => log('info', `color mode: ${m}`)}
            onScreenTiming={({ screenId, readyMs, first, source }) =>
              log('info', `screen ${screenId}: ready in ${readyMs}ms${first ? ` (${source})` : ''}`)
            }
            userAttributes={{
              platform: Platform.OS,
              appVersion: Constants.expoConfig?.version ?? '0.0.0',
            }}
            onComplete={(result) => {
              setLastResult({ ...result, at: Date.now() });
              exitFlow(`completed ${result.flowId}/${result.variantId} with ${Object.keys(result.answers).length} answer(s)`);
            }}
            onDismiss={() => exitFlow('flow dismissed')}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Exit demo flow"
            onPress={() => exitFlow('exited flow (exit button)')}
            style={styles.exit}
            hitSlop={12}
          >
            <Text style={styles.exitText}>✕</Text>
          </Pressable>
        </View>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  flow: { flex: 1, backgroundColor: colors.canvas },
  // Parked on the left edge, mid-height, so it never covers the flow's header or CTA.
  exit: {
    position: 'absolute',
    left: 0,
    top: '46%',
    width: 26,
    height: 44,
    borderTopRightRadius: 12,
    borderBottomRightRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  exitText: { color: 'rgba(255,255,255,0.8)', fontSize: 13, fontWeight: '600' },
});
