// Makes the built-in sounds in packages/core/sounds. They are worked out here, so they are free to use.
// Needs macOS (afconvert). Run: node scripts/make-sounds.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const RATE = 44_100;
const out = new URL('../packages/core/sounds/', import.meta.url).pathname;
const { sin, cos, exp, PI, max, min, abs } = Math;

/** The same noise every time. */
function noise(seed) {
  let x = seed;
  return () => {
    x = (Math.imul(x, 1_103_515_245) + 12_345) & 0x7fffffff;
    return x / 0x3fffffff - 1;
  };
}

/** A sound of some seconds. `at` gets the time, and starts with fresh filters for every sound. */
const make = (seconds, at) => Float64Array.from({ length: Math.round(seconds * RATE) }, (_, i) => at(i / RATE, i));
const tone = (t, hz) => sin(2 * PI * hz * t);
/** Rises in `rise` seconds and falls away with `fall`. */
const hit = (t, fall, rise = 0.004) => (t < 0 ? 0 : min(1, t / rise) * exp(-t / fall));
/** Keeps what is lower than `hz`. */
function low(seed = 0) {
  let y = seed;
  return (x, hz) => (y += (1 - exp((-2 * PI * hz) / RATE)) * (x - y));
}
/** A struck bell or glass: tones that aren't quite in tune with each other. */
const struck = (t, hz, fall) =>
  hit(t, fall) * tone(t, hz) + 0.5 * hit(t, fall * 0.55) * tone(t, hz * 2.756) + 0.22 * hit(t, fall * 0.3) * tone(t, hz * 5.404);
/** Soft notes one after another. */
const notes = (t, list, gap, fall) => list.reduce((sum, hz, n) => sum + hit(t - n * gap, fall, 0.006) * (tone(t - n * gap, hz) + 0.25 * tone(t - n * gap, hz * 2)), 0);

/** Lays the end over the start, so it goes on without a seam. */
function seamless(samples, seconds) {
  const over = Math.round(seconds * RATE);
  const length = samples.length - over;
  return samples.slice(0, length).map((x, i) => (i < over ? x * sin((PI / 2) * (i / over)) + samples[length + i] * cos((PI / 2) * (i / over)) : x));
}

const sounds = {
  tap: () => { const n = noise(3), f = low(); return make(0.09, (t) => hit(t, 0.012, 0.001) * (0.7 * tone(t, 1100) + 0.5 * f(n(), 3000))); },
  pop: () => { let phase = 0; return make(0.16, (t) => { phase += (2 * PI * (260 + 900 * exp(-t / 0.03))) / RATE; return hit(t, 0.035, 0.002) * sin(phase); }); },
  tick: () => { const n = noise(5), f = low(); return make(0.05, (t) => hit(t, 0.005, 0.0005) * (0.8 * tone(t, 2400) + 0.6 * f(n(), 6000))); },
  whoosh: () => { const n = noise(7), a = low(), b = low(); return make(0.8, (t) => { const up = sin(PI * min(1, t / 0.8)) ** 2; const x = a(n(), 400 + 3600 * up); return up * (x - b(x, 250)); }); },
  chime: () => make(1.8, (t) => struck(t, 1046.5, 0.5) + 0.7 * struck(t - 0.12, 1568, 0.5)),
  success: () => make(1.4, (t) => notes(t, [523.25, 659.25, 783.99, 1046.5], 0.1, 0.32)),
  sparkle: () => make(1.6, (t) => notes(t, [2093, 2637, 3136, 2794, 3520, 4186], 0.07, 0.22) * 0.8),
  bell: () => make(3, (t) => struck(t, 440, 1.1) + 0.35 * hit(t, 1.6) * tone(t, 221)),
  drum: () => { let phase = 0; const n = noise(9), f = low(); return make(0.6, (t) => { phase += (2 * PI * (55 + 110 * exp(-t / 0.04))) / RATE; return hit(t, 0.14, 0.002) * sin(phase) + 0.3 * hit(t, 0.02, 0.001) * f(n(), 1800); }); },
  rain: () => {
    const n = noise(11), drop = noise(13), a = low(), b = low(), c = low();
    let ring = 0;
    return seamless(make(12, () => {
      if (abs(drop()) > 0.9996) ring = drop() * 1.4;
      ring *= 0.985;
      const x = n();
      return 0.5 * (a(x, 7000) - b(x, 900)) + 0.4 * c(ring * n(), 5000);
    }), 2);
  },
  waves: () => {
    const n = noise(17), a = low(), b = low();
    // Two waves of 8 seconds: it starts and ends when the water is calm.
    return make(16, (t) => { const part = (t % 8) / 8; const swell = part < 0.35 ? sin((PI / 2) * (part / 0.35)) ** 2 : cos((PI / 2) * ((part - 0.35) / 0.65)) ** 2; const x = n(); return (0.06 + swell) * (a(x, 350 + 2600 * swell) + 0.6 * b(x, 180)); });
  },
  wind: () => {
    const n = noise(19), a = low(), b = low(), c = low();
    return seamless(make(14, (t) => { const gust = 0.5 + 0.3 * sin((2 * PI * t) / 6) + 0.2 * sin((2 * PI * t) / 4); const x = a(b(n(), 300 + 700 * gust), 300 + 700 * gust); return (0.3 + gust) * (x - c(x, 120)); }), 2);
  },
  heartbeat: () => { const beat = (t) => (t < 0 ? 0 : hit(t, 0.07, 0.008) * (tone(t, 52) + 0.4 * tone(t, 88))); return make(4, (t) => { const s = t % 1; return beat(s - 0.05) + 0.7 * beat(s - 0.32); }); },
};

/** Loud enough to hear, and the background sounds softer. */
const QUIET = { rain: 0.35, waves: 0.5, wind: 0.45 };

function wav(samples, peak) {
  const loudest = samples.reduce((most, x) => max(most, abs(x)), 0);
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + samples.length * 2, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((x, i) => data.writeInt16LE(Math.round((x / loudest) * peak * 32_767), 44 + i * 2));
  return data;
}

mkdirSync(out, { recursive: true });
const temporary = mkdtempSync(join(tmpdir(), 'kopees-sounds-'));
for (const [name, build] of Object.entries(sounds)) {
  const file = join(temporary, `${name}.wav`);
  const samples = build();
  // No click where a short sound is cut off.
  const fade = 0.01 * RATE;
  if (!['rain', 'waves', 'wind', 'heartbeat'].includes(name)) for (let i = 0; i < fade; i++) samples[samples.length - 1 - i] *= i / fade;
  writeFileSync(file, wav(samples, QUIET[name] ?? 0.7));
  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '96000', file, join(out, `${name}.m4a`)]);
}
rmSync(temporary, { recursive: true });
