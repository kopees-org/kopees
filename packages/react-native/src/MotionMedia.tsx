import React, { createContext, useContext, useEffect, useState } from 'react';
import { Image, StyleSheet, View, type ImageStyle, type StyleProp } from 'react-native';
import type { MediaVideo } from '@kopees/core';
import { ReduceMotionContext } from './motion.js';

export interface VideoRenderProps {
  source: { uri: string };
  loop: boolean;
  /** How the video fills its frame, like the picture it replaces. */
  fit: 'cover' | 'contain';
  /** Call it when the first frame is there. Until then, people see the picture. */
  onReady: () => void;
}

/** The app's video player, or undefined when it has none. */
export const VideoContext = createContext<((props: VideoRenderProps) => React.ReactNode) | undefined>(undefined);

/**
 * The video of a picture, over it. `settled` is true once the picture is there: only then the video
 * starts to load, so it never takes bandwidth from what people see first.
 */
export function VideoLayer({ video, settled, fit, radius = 0 }: { video: MediaVideo | undefined; settled: boolean; fit: 'cover' | 'contain'; radius?: number }) {
  const renderVideo = useContext(VideoContext);
  const reduceMotion = useContext(ReduceMotionContext);
  const [ready, setReady] = useState('');
  if (!video || !settled || !renderVideo || reduceMotion) return null;
  return (
    <View
      key={video.url}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { overflow: 'hidden', borderRadius: radius, opacity: ready === video.url ? 1 : 0 }]}
    >
      {renderVideo({ source: { uri: video.url }, loop: video.loop, fit, onReady: () => setReady(video.url) })}
    </View>
  );
}

/** An animation, with its still picture until the file can be loaded, and in its place when nothing should move. */
export function Animation({ url, stillUrl, height, children }: {
  /** Null for an animation inside the app. */
  url: string | null;
  stillUrl: string | undefined;
  height: number;
  /** The app's player. Null when there is none. */
  children: React.ReactNode;
}) {
  const reduceMotion = useContext(ReduceMotionContext);
  const [loaded, setLoaded] = useState('');
  const waits = stillUrl !== undefined && url !== null && children !== null && !reduceMotion;
  useEffect(() => {
    if (!waits || loaded === url) return;
    let active = true;
    // Players don't say when a file fails, so ask for it first.
    fetch(url)
      .then(async (res) => {
        await res.text();
        if (active && res.ok) setLoaded(url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [waits, url, loaded]);

  if (stillUrl && (reduceMotion || children === null || (waits && loaded !== url))) {
    const style: StyleProp<ImageStyle> = { width: '100%', height };
    return <Image source={{ uri: stillUrl }} resizeMode="contain" style={style} />;
  }
  return <>{children}</>;
}
