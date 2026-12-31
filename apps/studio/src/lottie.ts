/** Plays Lottie animations in Studio, and draws a still picture of one. Loaded only when there is one. */
import lottie, { type AnimationItem } from 'lottie-web/build/player/lottie_light';

export interface LottieData {
  w: number;
  h: number;
  fr: number;
  ip: number;
  op: number;
  layers: unknown[];
}

/** The player changes what it's given, so each gets its own. */
export const play = (container: HTMLElement, data: LottieData, { loop = true, speed = 1, autoplay = true } = {}): AnimationItem => {
  const animation = lottie.loadAnimation({ container, renderer: 'svg', loop, autoplay, animationData: structuredClone(data) });
  animation.setSpeed(speed);
  return animation;
};

const SIDE = 720;

/** One moment of the animation as a picture, or null when nothing shows. Many start empty, so the middle comes first. */
export async function stillOf(data: LottieData, name: string): Promise<File | null> {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-9999px;top:0;width:200px;height:200px';
  document.body.append(box);
  const animation = play(box, data, { loop: false, autoplay: false });
  try {
    const canvas = document.createElement('canvas');
    const scale = SIDE / Math.max(data.w, data.h);
    canvas.width = Math.max(1, Math.round(data.w * scale));
    canvas.height = Math.max(1, Math.round(data.h * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    for (const part of [0.5, 0.75, 0.25, 0.95, 0]) {
      animation.goToAndStop((data.op - data.ip) * part, true);
      const svg = box.querySelector('svg')!.cloneNode(true) as SVGSVGElement;
      svg.setAttribute('width', String(canvas.width));
      svg.setAttribute('height', String(canvas.height));
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
      await image.decode();
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const { data: pixels } = context.getImageData(0, 0, canvas.width, canvas.height);
      if (!pixels.some((value, n) => n % 4 === 3 && value > 20)) continue;
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
      return blob && new File([blob], `${name.replace(/\.[a-z0-9]+$/i, '')} still.png`, { type: 'image/png' });
    }
    return null;
  } catch {
    // The animation still works without one.
    return null;
  } finally {
    animation.destroy();
    box.remove();
  }
}
