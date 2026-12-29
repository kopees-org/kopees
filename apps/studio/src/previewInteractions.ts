import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { HOLD_MS, REST_POSE, interactionTimeline, poseAt, type Interaction, type Pose, type Screen } from '@kopees/core';
import { useReducedMotion } from './StickerArt';

/** Like the SDKs: with "reduce motion" on, things fade to how they end. */
const REDUCED_MS = 220;
/** How long the end of a trial run stays before everything goes back. */
const LOOK_MS = 900;

/** Asks the preview to play one interaction while editing. A new `run` plays it again. */
export interface PlayRequest {
  id: string;
  run: number;
}

/** Moves the parts of the phone marked with `data-moves`. React never sets these styles itself. */
function show(root: HTMLElement | null, target: string, pose: Pose | null, size: { width: number; height: number }): void {
  for (const el of root?.querySelectorAll<HTMLElement>(`[data-moves="${CSS.escape(target)}"]`) ?? []) {
    el.style.translate = pose ? `${(pose.x / 100) * size.width}px ${(pose.y / 100) * size.height}px` : '';
    el.style.scale = pose ? String(pose.scale) : '';
    el.style.rotate = pose ? `${pose.rotate}deg` : '';
    el.style.opacity = pose ? String(pose.opacity / 100) : '';
  }
}

/** Further than this, a finger moves and doesn't hold. */
const STILL_PX = 10;

/** What to add to something that a long press works on. The click that ends the press does nothing. */
export function useHold(action: (() => void) | undefined) {
  const latest = useRef(action);
  latest.current = action;
  const press = useRef({ timer: 0, x: 0, y: 0, held: false });
  useEffect(() => () => window.clearTimeout(press.current.timer), []);
  const props = useMemo(() => {
    const stop = () => window.clearTimeout(press.current.timer);
    return {
      onPointerDown: (e: React.PointerEvent) => {
        stop();
        const timer = window.setTimeout(() => {
          press.current.held = true;
          latest.current?.();
        }, HOLD_MS);
        press.current = { timer, x: e.clientX, y: e.clientY, held: false };
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > STILL_PX) stop();
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      onPointerLeave: stop,
      onClickCapture: (e: React.MouseEvent) => {
        if (!press.current.held) return;
        press.current.held = false;
        e.preventDefault();
        e.stopPropagation();
      },
    };
  }, []);
  return action ? props : null;
}

/** Plays a screen's interactions in the preview, with the times and curves the SDKs use. */
export function usePreviewInteractions({ root, screen, size, live, request, onEnd }: {
  root: React.RefObject<HTMLElement | null>;
  screen: Screen | undefined;
  size: { width: number; height: number };
  live: boolean;
  request?: PlayRequest;
  onEnd: (interaction: Interaction) => void;
}): (interaction: Interaction) => boolean {
  const calm = useReducedMotion();
  const latest = useRef({ onEnd, calm, size });
  latest.current = { onEnd, calm, size };
  const poses = useRef(new Map<string, Pose>());
  const running = useRef<{ interaction: Interaction; stop: () => void; finish: () => void } | null>(null);
  const last = useRef<string | null>(null);

  const reset = useCallback(() => {
    running.current?.stop();
    running.current = null;
    last.current = null;
    for (const target of poses.current.keys()) show(root.current, target, null, latest.current.size);
    poses.current.clear();
  }, [root]);

  const play = useCallback((interaction: Interaction, done: (interaction: Interaction) => void = (i) => latest.current.onEnd(i)): boolean => {
    if (running.current && running.current.interaction.on !== 'open') return false;
    running.current?.stop();
    running.current?.finish();
    const { steps, totalMs } = interactionTimeline(interaction);
    const targets = [...new Set(steps.map((s) => s.target))];
    const again = last.current === interaction.id;
    last.current = interaction.id;
    const from = new Map(targets.map((target) => [target, again ? REST_POSE : (poses.current.get(target) ?? REST_POSE)]));
    const draw = (ms: number) => {
      for (const target of targets) {
        const pose = poseAt(steps, target, ms, from.get(target));
        poses.current.set(target, pose);
        show(root.current, target, pose, latest.current.size);
      }
    };
    const reduced = latest.current.calm;
    const lasts = reduced ? Math.min(REDUCED_MS, totalMs) : totalMs;
    const startedAt = performance.now();
    let frame = 0;
    const tick = () => {
      const ms = performance.now() - startedAt;
      if (ms < lasts) {
        if (!reduced) draw(ms);
        frame = requestAnimationFrame(tick);
        return;
      }
      draw(totalMs);
      running.current = null;
      done(interaction);
    };
    draw(reduced ? totalMs : 0);
    frame = requestAnimationFrame(tick);
    running.current = { interaction, stop: () => cancelAnimationFrame(frame), finish: () => draw(totalMs) };
    return true;
  }, [root]);

  // Before the paint, so something that starts out of sight never shows for a frame.
  useLayoutEffect(() => {
    if (!live) return;
    const opening = screen?.interactions?.find((i) => i.on === 'open');
    if (opening) play(opening);
    return reset;
  }, [live, screen?.id, play, reset]);

  useEffect(() => {
    if (live || !request) return;
    const interaction = screen?.interactions?.find((i) => i.id === request.id);
    if (!interaction) return;
    let timer = 0;
    reset();
    play(interaction, () => {
      timer = window.setTimeout(reset, LOOK_MS);
    });
    return () => {
      window.clearTimeout(timer);
      reset();
    };
  }, [live, request, screen?.id, play, reset]);

  return play;
}
