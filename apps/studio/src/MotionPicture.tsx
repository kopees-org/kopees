import React, { createContext, useContext, useState } from 'react';
import type { MediaVideo } from '@kopees/core';
import { useReducedMotion } from './StickerArt';

/** True in thumbnails: a page of them must not load a video each. */
export const StillContext = createContext(false);

/** A picture with a video in it, as on a phone: the video loads after the picture, and shows once it plays. */
export function MotionPicture({ picture, video, className, style }: {
  /** The picture. `onSettled` is called when it has loaded, or can't be. */
  picture: (onSettled: () => void) => React.ReactNode;
  video: MediaVideo | undefined;
  className?: string;
  style?: React.CSSProperties;
}) {
  const calm = useReducedMotion();
  const still = useContext(StillContext);
  const [settled, setSettled] = useState(false);
  const [playing, setPlaying] = useState('');
  return (
    <>
      {picture(() => setSettled(true))}
      {video && settled && !calm && !still && (
        <video
          key={video.url}
          src={video.url}
          className={`media-video ${className ?? ''}`}
          style={{ ...style, opacity: playing === video.url ? 1 : 0 }}
          autoPlay
          muted
          playsInline
          loop={video.loop}
          aria-hidden="true"
          onPlaying={() => setPlaying(video.url)}
        />
      )}
    </>
  );
}
