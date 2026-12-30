import React, { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import LottieView from 'lottie-react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Font from 'expo-font';
import * as Haptics from 'expo-haptics';
import { Accelerometer } from 'expo-sensors';
import { VideoView, useVideoPlayer } from 'expo-video';
import type { LottieRenderProps, PermissionResult, VideoRenderProps } from '@kopees/react-native';

export type Logger = (kind: 'info' | 'ok' | 'warn' | 'error', message: string) => void;

/** The SDK has no native deps: the host app injects Lottie, video, sounds, motion, fonts, haptics and permissions. */
export function renderLottie({ source, loop, speed, height }: LottieRenderProps) {
  return (
    <LottieView
      source={source as React.ComponentProps<typeof LottieView>['source']}
      autoPlay
      loop={loop}
      speed={speed}
      style={{ width: '100%', height }}
    />
  );
}

function Video({ source, loop, fit, onReady }: VideoRenderProps) {
  // Without the cache, each loop loads the file again.
  const player = useVideoPlayer({ ...source, useCaching: true }, (p) => {
    p.loop = loop;
    p.muted = true;
    // Music the person is listening to goes on.
    p.audioMixingMode = 'mixWithOthers';
    p.play();
  });
  // Android pauses it when people leave the app, and doesn't start it again.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && player.play());
    return () => subscription.remove();
  }, [player]);
  return (
    <VideoView
      player={player}
      nativeControls={false}
      contentFit={fit}
      surfaceType="textureView"
      onFirstFrameRender={onReady}
      style={{ width: '100%', height: '100%' }}
    />
  );
}

export const renderVideo = (props: VideoRenderProps) => <Video {...props} />;

/** The fonts of a flow. Expo keeps the files on the phone. */
export const loadFont = (name: string, url: string) => Font.loadAsync({ [name]: url });

/** Quiet when the phone is on silent, and music the person is listening to goes on. */
const QUIET = { playsInSilentMode: false, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false } as const;

export function playSound({ url, volume, loop }: { url: string; volume: number; loop: boolean }) {
  let player: AudioPlayer | undefined;
  let stopped = false;
  const start = () => {
    if (stopped) return;
    const now = createAudioPlayer(url);
    player = now;
    now.volume = volume;
    now.loop = loop;
    now.addListener('playbackStatusUpdate', (status) => {
      if (status.didJustFinish && !loop) now.remove();
    });
    now.play();
  };
  // Each time, because `expo-video` turns silent mode off for the whole app when a video plays.
  setAudioModeAsync(QUIET).catch(() => undefined).then(start).catch(() => undefined);
  return () => {
    stopped = true;
    // `remove` alone lets it play on.
    player?.pause();
    player?.remove();
  };
}

/** For flows that react to shaking and tilting. The SDK only listens on those screens. */
export function watchMotion(listener: (reading: { x: number; y: number; z: number }) => void) {
  Accelerometer.setUpdateInterval(20);
  const subscription = Accelerometer.addListener(listener);
  return () => subscription.remove();
}

export function createHapticHandler(log: Logger) {
  return (kind: 'selection' | 'impact') => {
    log('info', `haptic: ${kind}`);
    const run = kind === 'selection' ? Haptics.selectionAsync() : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    run.catch(() => undefined);
  };
}

/**
 * Permission modules are imported lazily so a module that Expo Go doesn't fully support on a
 * platform (e.g. remote push on Android) can never crash the app at startup.
 */
export function createPermissionHandler(log: Logger) {
  return async (type: 'push' | 'att' | 'location'): Promise<PermissionResult> => {
    log('info', `permission requested: ${type}`);
    try {
      let granted = false;
      if (type === 'push') {
        const Notifications = await import('expo-notifications');
        const res = await Notifications.requestPermissionsAsync();
        granted = res.granted;
      } else if (type === 'location') {
        const Location = await import('expo-location');
        const res = await Location.requestForegroundPermissionsAsync();
        granted = res.granted;
      } else {
        if (Platform.OS !== 'ios') {
          log('warn', 'ATT is iOS-only; treating as granted');
          return 'granted';
        }
        const ATT = await import('expo-tracking-transparency');
        const res = await ATT.requestTrackingPermissionsAsync();
        granted = res.granted;
      }
      const result: PermissionResult = granted ? 'granted' : 'denied';
      log(granted ? 'ok' : 'warn', `permission ${type}: ${result}`);
      return result;
    } catch (err) {
      log('error', `permission ${type} unavailable here (${String(err)}); returning denied`);
      return 'denied';
    }
  };
}
