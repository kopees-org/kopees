/**
 * What moves on the landing page, with Motion (motion.dev, the library that used to be called
 * Framer Motion). main.ts loads it after the page is up, and never for people who asked their
 * device for less motion. The page has to be complete without this file.
 */
import { animate, inView, scroll, stagger } from 'motion';

const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const settle = { type: 'spring', stiffness: 110, damping: 20 } as const;

/** Runs once, the first time a good part of the element is in the window. */
function whenSeen(selector: string, run: (element: Element) => void, amount = 0.35): void {
  const stop = inView(selector, (element) => { run(element); stop(); }, { amount });
}

function words(): void {
  const text = document.querySelector<HTMLElement>('#why')!;
  const spans = text.textContent!.trim().split(/\s+/).map((word) => Object.assign(document.createElement('span'), { textContent: word }));
  text.replaceChildren(...spans.flatMap((span) => [span, ' ']));
  scroll(
    (progress: number) => spans.forEach((span, i) => { span.style.opacity = String(Math.min(1, Math.max(0.28, progress * (spans.length + 6) - i))); }),
    { target: text, offset: ['start 0.85', 'end 0.5'] },
  );
}

export function move(): void {
  words();

  // Headings outside the first screen come up a little. They're readable from the start.
  for (const heading of all('section:not(.hero) h2')) {
    if (heading.getBoundingClientRect().top < innerHeight) continue;
    whenSeen(`#${(heading.id ||= `h-${crypto.randomUUID()}`)}`, () => void animate(heading, { y: [36, 0] }, settle), 0);
  }

  scroll(animate('.shot', { scale: [0.88, 1] }, { ease: 'linear' }), { target: document.querySelector('.shot')!, offset: ['start end', 'start 0.25'] });

  whenSeen('.rail', () => void animate('.rail li', { x: [140, 0] }, { ...settle, delay: stagger(0.05) }), 0.15);
  whenSeen('#funnel', () => void animate('#funnel i', { scaleX: [0, 1] }, { duration: 0.8, ease: [0.2, 0.8, 0.2, 1], delay: stagger(0.09) }));

  // The new screen makes room for itself between the two that were there.
  whenSeen('#agent-demo', () => {
    animate([
      ['.ask', { y: [24, 0], opacity: [0, 1] }, { duration: 0.4 }],
      ['.trio .new', { flexBasis: ['0%', '31%'], opacity: [0, 1], scale: [0.6, 1] }, { duration: 0.8, ease: [0.2, 0.8, 0.2, 1], at: 0.9 }],
      ['.told', { y: [24, 0], opacity: [0, 1] }, { duration: 0.4, at: 1.7 }],
    ]);
  });

  whenSeen('.steps', () => void animate('.steps li', { y: [60, 0] }, { ...settle, delay: stagger(0.12) }));

  const end = document.querySelector<HTMLElement>('.end')!;
  const [top, bottom] = all('.wall div');
  scroll(animate(top!, { x: [0, -260] }, { ease: 'linear' }), { target: end, offset: ['start end', 'end start'] });
  scroll(animate(bottom!, { x: [-200, 60] }, { ease: 'linear' }), { target: end, offset: ['start end', 'end start'] });
}
