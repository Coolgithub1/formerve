// Animal Crossing style "talking": one tiny voice blip per typed letter.
//
// Each letter maps to a fixed pitch (a pentatonic step around a small, chirpy, slightly gravelly
// old-man register) and a fixed vowel colour, so a word sounds the same every time it is said.
// The blips are rendered sample by sample in JS (additive harmonics shaped by vowel formants, a
// little half-period roughness for gravel, a consonant click or hiss in front) into tiny cached
// AudioBuffers, lazily, the first time each one is needed. Playing one is then a single buffer
// source and a single gain node, so it is fine at ~22 calls per second.
//
// `squeaky` swaps the old man for a second character with her own rendered blips: a glamorous little
// mouse of a voice, more than an octave up, each letter a quick upward chirp with no gravel in it.

import { type AC, clamp, gain, rand } from "./core";

export type BlipOptions = {
  /** Multiplies the pitch (default 1). */
  pitch?: number;
  /** Breathy, quieter, filtered-noise version of the blip. */
  whisper?: boolean;
  /** Bends the blip upward (use on the last few letters of a question). */
  question?: boolean;
  /** The lady's voice instead of the old man's: a high, clean squeaky-toy chirp. */
  squeaky?: boolean;
};

/** B3: the voice's home pitch. */
const BASE_HZ = 247;
/** Around E5: the squeaky voice's home pitch. */
const SQUEAKY_BASE_HZ = 640;
/** Her formants sit this much higher than his: a much smaller mouth. */
const SQUEAKY_FORMANTS = 1.35;
/** Semitone steps around the base (major pentatonic, a minor third below to a sixth above). */
const STEPS = [-3, 0, 2, 4, 7, 9] as const;

const VOWEL = 0;
const PLOSIVE = 1;
const FRICATIVE = 2;
const SOFT = 3; // nasals, liquids, glides, digits
type Kind = 0 | 1 | 2 | 3;

/** [F1, F2, F3] of a, e, i, o, u, nudged up a little for a small character. */
const COLOURS: readonly [number, number, number][] = [
  [820, 1250, 2700],
  [530, 1950, 2700],
  [360, 2350, 3050],
  [570, 950, 2600],
  [400, 1000, 2450],
];

/** Pitch step of each vowel (vowels sit a bit higher than consonants on average). */
const VOWEL_STEP: Record<string, number> = { a: 4, e: 3, i: 5, o: 2, u: 1 };
const PLOSIVES = "bcdgjkpqt";
const FRICATIVES = "fhsvxz";

type Voice = { kind: Kind; colour: number; step: number; upper: boolean };

const voiceCache = new Map<string, Voice | null>();

/** What a character sounds like, or null for spaces, punctuation and symbols (silent). */
function analyse(ch: string): Voice | null {
  const c = ch.charAt(0);
  const cached = voiceCache.get(c);
  if (cached !== undefined) return cached;
  let v: Voice | null = null;
  if (/[\p{L}\p{N}]/u.test(c)) {
    const lower = c.toLowerCase();
    const upper = lower !== c;
    const base = lower.normalize("NFD").charAt(0); // é → e
    const code = base.codePointAt(0) ?? 0;
    if (base in VOWEL_STEP) v = { kind: VOWEL, colour: "aeiou".indexOf(base), step: VOWEL_STEP[base], upper };
    else {
      const kind: Kind = PLOSIVES.includes(base) ? PLOSIVE : FRICATIVES.includes(base) ? FRICATIVE : SOFT;
      v = { kind, colour: (code * 3) % 5, step: (code * 7 + 2) % 5, upper };
    }
  }
  voiceCache.set(c, v);
  return v;
}

// ---------- rendering ----------

const TAU = Math.PI * 2;

/** RBJ band-pass (0 dB peak), run over a whole array. */
function bandpass(x: Float32Array, sr: number, f: number, q: number): Float32Array {
  const w = (TAU * Math.min(f, sr * 0.45)) / sr;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const a1 = (-2 * Math.cos(w)) / a0;
  const a2 = (1 - alpha) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] - b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

/** First-difference white noise: bright, click-like. */
function hissNoise(n: number): Float32Array {
  const d = new Float32Array(n);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    d[i] = (w - last) * 0.5;
    last = w;
  }
  return d;
}

/** Smooth blip envelope: raised-cosine attack, gentle decay, raised-cosine fade to exactly zero. */
function envelope(s: number, start: number, end: number, attack: number, tau: number): number {
  if (s <= start || s >= end) return 0;
  const u = s - start;
  const a = u < attack ? 0.5 - 0.5 * Math.cos((Math.PI * u) / attack) : Math.exp(-(u - attack) / tau);
  const fade = 0.01;
  const r = end - s;
  return r < fade ? a * (0.5 - 0.5 * Math.cos((Math.PI * r) / fade)) : a;
}

/** Peak-normalizes `d` to `level` and wraps it in a mono AudioBuffer. */
function toBuffer(ctx: AC, d: Float32Array, level: number): AudioBuffer {
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  const k = peak > 0 ? level / peak : 0;
  const buf = ctx.createBuffer(1, d.length, ctx.sampleRate);
  const out = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) out[i] = d[i] * k;
  return buf;
}

const LEVEL: Record<Kind, number> = { 0: 0.9, 1: 0.78, 2: 0.72, 3: 0.72 };

/** Mixes a click (plosives) or a hiss between `lo` and `hi` Hz (fricatives) in front of the voicing. */
function addConsonant(d: Float32Array, sr: number, kind: Kind, onset: number, lo: number, hi: number) {
  if (kind !== PLOSIVE && kind !== FRICATIVE) return;
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  const plosive = kind === PLOSIVE;
  const len = Math.ceil((onset + (plosive ? 0.004 : 0.006)) * sr);
  let noise = hissNoise(len);
  if (!plosive) noise = bandpass(noise, sr, rand(lo, hi), 1.4);
  const lvl = peak * (plosive ? 0.55 : 0.9);
  for (let i = 0; i < len; i++) {
    const s = i / sr;
    const e = plosive
      ? Math.min(1, s / 0.0004) * Math.exp(-s / 0.0012)
      : Math.sin((Math.PI * i) / len) ** 2;
    d[i] += noise[i] * lvl * e;
  }
}

/** A voiced blip: harmonics of a slightly falling pitch, shaped by the colour's formants. */
function renderVoiced(ctx: AC, kind: Kind, colour: number, step: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const f0 = BASE_HZ * 2 ** (STEPS[step] / 12);
  const onset = kind === PLOSIVE ? 0.004 : kind === FRICATIVE ? 0.011 : 0;
  const dur = kind === VOWEL ? 0.058 : kind === SOFT ? 0.046 : 0.04;
  const end = onset + dur;
  const n = Math.ceil(end * sr) + 1;
  const [F1, F2, F3] = COLOURS[colour];
  // soft consonants are darker (nasal), vowels a touch brighter
  const g2 = kind === SOFT ? 0.3 : 0.6;
  const g3 = kind === SOFT ? 0.08 : kind === VOWEL ? 0.28 : 0.2;
  const tilt = kind === VOWEL ? 0.85 : 1.1;
  const res = (f: number, F: number, B: number) => 1 / Math.sqrt(1 + ((f - F) / (B / 2)) ** 2);
  const nh = Math.max(1, Math.floor(4800 / (f0 * 1.08)));
  const amps = new Float32Array(nh);
  for (let k = 1; k <= nh; k++) {
    const f = k * f0;
    amps[k - 1] = k ** -tilt * (res(f, F1, 170) + g2 * res(f, F2, 230) + g3 * res(f, F3, 320) + 0.03);
  }

  const d = new Float32Array(n);
  const attack = kind === SOFT ? 0.009 : 0.004;
  const tau = dur * 0.9;
  let ph = 0;
  let shimmer = 1;
  let shimmerTarget = 1;
  let lastCycle = 0;
  for (let i = 0; i < n; i++) {
    const s = i / sr;
    const env = envelope(s, onset, end, attack, tau);
    // "bwip": starts a little sharp, settles, sags slightly at the end
    const u = Math.max(0, s - onset);
    const f = f0 * (1 + 0.065 * Math.exp(-u / 0.01) - 0.035 * (u / dur) ** 2);
    ph += f / sr;
    if (Math.floor(ph) !== lastCycle) {
      lastCycle = Math.floor(ph);
      shimmerTarget = rand(0.82, 1);
    }
    shimmer += (shimmerTarget - shimmer) * 0.02;
    if (env === 0) continue;
    let v = 0;
    for (let k = 0; k < nh; k++) v += amps[k] * Math.sin(TAU * (k + 1) * ph);
    // gravel: alternate cycles a little louder/softer (a touch of vocal fry)
    v *= (1 + 0.2 * Math.sin(Math.PI * ph)) * shimmer;
    v += (Math.random() * 2 - 1) * 0.02; // breath
    d[i] = v * env;
  }

  addConsonant(d, sr, kind, onset, 4200, 5600);
  return toBuffer(ctx, d, LEVEL[kind]);
}

/** Her voiced blip: a clean chirp that jumps up into its note, like squeezing a rubber mouse. */
function renderSqueaky(ctx: AC, kind: Kind, colour: number, step: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const f0 = SQUEAKY_BASE_HZ * 2 ** (STEPS[step] / 12);
  const onset = kind === PLOSIVE ? 0.003 : kind === FRICATIVE ? 0.009 : 0;
  const dur = kind === VOWEL ? 0.056 : kind === SOFT ? 0.045 : 0.04;
  const end = onset + dur;
  const n = Math.ceil(end * sr) + 1;
  const [F1, F2, F3] = COLOURS[colour].map((f) => f * SQUEAKY_FORMANTS);
  const g2 = kind === SOFT ? 0.4 : 0.9;
  const g3 = kind === SOFT ? 0.1 : 0.3;
  // her harmonics are far apart, so the formants are wide: narrow ones would fall between them
  const res = (f: number, F: number, B: number) => 1 / Math.sqrt(1 + ((f - F) / (B / 2)) ** 2);
  const nh = Math.max(1, Math.floor(9000 / (f0 * 1.05)));
  const amps = new Float32Array(nh);
  for (let k = 1; k <= nh; k++) {
    const f = k * f0;
    // the ear is sharpest at 3–5 kHz: scoop it out, so she is bright but never piercing
    const scoop = 1 - 0.65 * Math.exp(-(((f - 4000) / 1100) ** 2));
    amps[k - 1] = k ** -0.7 * (res(f, F1, 600) + g2 * res(f, F2, 700) + g3 * res(f, F3, 900) + 0.08) * scoop;
  }

  const d = new Float32Array(n);
  const attack = kind === SOFT ? 0.007 : 0.003;
  const tau = dur * 0.9;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const s = i / sr;
    const env = envelope(s, onset, end, attack, tau);
    // "eep": starts well under the note, springs up into it, keeps creeping up; a flutter on top
    const u = Math.max(0, s - onset);
    const f = f0 * (1 - 0.26 * Math.exp(-u / 0.009) + 0.05 * (u / dur) + 0.018 * Math.sin(TAU * 42 * u));
    ph += f / sr;
    if (env === 0) continue;
    let v = 0;
    for (let k = 0; k < nh; k++) v += amps[k] * Math.sin(TAU * (k + 1) * ph);
    d[i] = v * env;
  }
  addConsonant(d, sr, kind, onset, 5800, 7200);
  return toBuffer(ctx, d, LEVEL[kind]);
}

/** A whispered blip: breath noise through the colour's formants (hers are higher and airier). */
function renderWhisper(ctx: AC, kind: Kind, colour: number, squeaky: boolean): AudioBuffer {
  const sr = ctx.sampleRate;
  const onset = kind === PLOSIVE ? 0.003 : kind === FRICATIVE ? 0.014 : 0;
  const dur = kind === VOWEL ? 0.065 : 0.05;
  const end = onset + dur;
  const n = Math.ceil(end * sr) + 1;
  const [F1, F2, F3] = COLOURS[colour].map((f) => (squeaky ? f * SQUEAKY_FORMANTS : f));
  const airLevel = squeaky ? 0.6 : 0.25;
  const white = new Float32Array(n);
  for (let i = 0; i < n; i++) white[i] = Math.random() * 2 - 1;
  const b1 = bandpass(white, sr, F1, 4);
  const b2 = bandpass(white, sr, F2, 6);
  const b3 = bandpass(white, sr, F3, 7);
  const air = bandpass(white, sr, squeaky ? 7000 : 5200, 0.9);
  const d = new Float32Array(n);
  const attack = kind === SOFT ? 0.012 : 0.007;
  for (let i = 0; i < n; i++) {
    const s = i / sr;
    const env = envelope(s, onset, end, attack, dur);
    d[i] = (b1[i] + 0.8 * b2[i] + 0.35 * b3[i] + airLevel * air[i]) * env;
  }
  if (kind === PLOSIVE || kind === FRICATIVE) {
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
    const plosive = kind === PLOSIVE;
    const len = Math.ceil((onset + 0.005) * sr);
    const noise = plosive ? hissNoise(len) : bandpass(hissNoise(len), sr, squeaky ? 7200 : 5600, 1.2);
    for (let i = 0; i < len; i++) {
      const s = i / sr;
      const e = plosive ? Math.min(1, s / 0.0004) * Math.exp(-s / 0.0015) : Math.sin((Math.PI * i) / len) ** 2;
      d[i] += noise[i] * peak * (plosive ? 0.7 : 1.1) * e;
    }
  }
  return toBuffer(ctx, d, LEVEL[kind]);
}

const bankCache = new WeakMap<AC, Map<number, AudioBuffer>>();

function blipBuffer(ctx: AC, v: Voice, whisper: boolean, squeaky: boolean): AudioBuffer {
  let bank = bankCache.get(ctx);
  if (!bank) bankCache.set(ctx, (bank = new Map()));
  const key = ((((squeaky ? 2 : 0) + (whisper ? 1 : 0)) * 4 + v.kind) * 5 + v.colour) * 8 + (whisper ? 0 : v.step);
  let buf = bank.get(key);
  if (!buf) {
    if (whisper) buf = renderWhisper(ctx, v.kind, v.colour, squeaky);
    else buf = (squeaky ? renderSqueaky : renderVoiced)(ctx, v.kind, v.colour, v.step);
    bank.set(key, buf);
  }
  return buf;
}

/** True if `ch` makes a sound (letters and digits); spaces and punctuation are silent. */
export function isVoiced(ch: string): boolean {
  return analyse(ch) !== null;
}

/**
 * One voice blip for one typed character (~35–65 ms). Silent (returns 0) for spaces and
 * punctuation. Costs one buffer source and one gain node.
 */
export function blip(ctx: AC, out: AudioNode, t: number, ch: string, opts: BlipOptions = {}): number {
  const v = analyse(ch);
  if (!v) return 0;
  const whisper = opts.whisper === true;
  const squeaky = opts.squeaky === true;
  const buf = blipBuffer(ctx, v, whisper, squeaky);
  let rate = clamp(opts.pitch ?? 1, 0.25, 4) * 2 ** (rand(-0.35, 0.35) / 12);
  if (v.upper) rate *= squeaky ? 1.13 : 1.06; // she shouts in capitals: about two semitones up
  // whispers have no pitch; let the letter nudge the formants a little instead
  if (whisper) rate *= 2 ** ((STEPS[v.step] / 12) * 0.3);
  const len = buf.duration / rate;

  const src = ctx.createBufferSource();
  src.buffer = buf;
  if (opts.question) {
    src.playbackRate.setValueAtTime(rate * 1.04, t);
    src.playbackRate.linearRampToValueAtTime(rate * 1.22, t + len);
  } else src.playbackRate.value = rate;
  // the ear is keener up where she lives, so she is turned down to sit level with him
  const base = squeaky ? (whisper ? 0.27 : 0.22) : whisper ? 0.26 : 0.4;
  const level = base * rand(0.85, 1) * (v.upper ? 1.12 : 1);
  src.connect(gain(ctx, level)).connect(out);
  src.start(t);
  return len;
}
