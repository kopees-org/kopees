import type { Interaction, InteractionSound } from './schema.js';

/** The built-in sounds, made by `scripts/make-sounds.mjs`. The first ones are short; the last ones can go on without a seam. */
export const SOUNDS = {
  tap: { label: 'Tap' },
  pop: { label: 'Pop' },
  tick: { label: 'Tick' },
  whoosh: { label: 'Whoosh' },
  chime: { label: 'Chime' },
  success: { label: 'Success' },
  sparkle: { label: 'Sparkle' },
  bell: { label: 'Bell' },
  drum: { label: 'Drum' },
  rain: { label: 'Rain', loop: true },
  waves: { label: 'Waves', loop: true },
  wind: { label: 'Wind', loop: true },
  heartbeat: { label: 'Heartbeat', loop: true },
} as const satisfies Record<string, { label: string; loop?: true }>;
export type SoundName = keyof typeof SOUNDS;
export const SOUND_NAMES = Object.keys(SOUNDS) as SoundName[];

/** Where a sound is: its own https address, or that of a built-in one. Undefined for anything else. */
export function soundUrl(source: string): string | undefined {
  if (/^https:\/\//.test(source)) return source;
  // Not checked against the list: an older SDK can play a sound that was added later.
  return /^[a-z][a-z0-9_]*$/.test(source) ? `https://cdn.jsdelivr.net/gh/kopees-org/kopees@main/packages/core/sounds/${source}.m4a` : undefined;
}

/** Every sound of some interactions, once, to load before they are needed. */
export const soundsOf = (interactions: readonly Pick<Interaction, 'sound'>[] | undefined): InteractionSound[] => {
  const sounds = (interactions ?? []).flatMap((i) => (i.sound ? [i.sound] : []));
  return sounds.filter((sound, index) => sounds.findIndex((other) => other.source === sound.source) === index);
};
