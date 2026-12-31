import React, { useContext, useEffect, useRef, useState } from 'react';
import { StillContext } from './MotionPicture';
import { useReducedMotion } from './StickerArt';

/** An animation as on a phone: `children`, its still picture, shows until it plays, and in its place when nothing should move. */
export function LottiePicture({ url, loop = true, speed = 1, height, children }: { url: string; loop?: boolean; speed?: number; height: number | string; children: React.ReactNode }) {
  const calm = useReducedMotion();
  const still = useContext(StillContext);
  const box = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState('');
  const moves = !calm && !still;

  useEffect(() => {
    if (!moves) return;
    let stop = () => {};
    let open = true;
    void Promise.all([import('./lottie'), fetch(url).then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status))))) as Promise<import('./lottie').LottieData>])
      .then(([{ play }, data]) => {
        if (!open || !box.current) return;
        const animation = play(box.current, data, { loop, speed });
        stop = () => animation.destroy();
        setPlaying(url);
      })
      // The still picture stays.
      .catch(() => {});
    return () => {
      open = false;
      stop();
      setPlaying('');
    };
  }, [url, loop, speed, moves]);

  return (
    <div style={{ position: 'relative', width: '100%', height }} aria-hidden="true">
      {playing !== url && children}
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
    </div>
  );
}
