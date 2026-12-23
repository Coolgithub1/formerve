// One-shot sound recipes. Each takes (ctx, out, t, …) and schedules its nodes to start at time `t`
// on `out`; it returns roughly how long the sound lasts (handy for offline rendering). They create
// fresh nodes per call, which the browser frees once the sources stop. Levels are set so that the
// loudest of them peaks around 0.5–0.8 before the master chain.

import {
  type AC,
  chain,
  clamp,
  filter,
  gain,
  hit,
  makeBuffer,
  noiseSource,
  osc,
  panner,
  pick,
  rand,
  startNoise,
} from "./core";

// ---------- wood ----------

/**
 * A wooden creak: friction "stick-slip" modeled as a sawtooth whose rate wanders (plus filtered
 * noise jitter on it, so the slips are uneven), rung through three wood-body resonances.
 */
function creak(
  ctx: AC,
  out: AudioNode,
  t: number,
  { dur, rate, body, level }: { dur: number; rate: number; body: number; level: number },
) {
  const n = 24;
  const src = osc(ctx, "sawtooth", rate);
  const rates = new Float32Array(n);
  let r = rate;
  for (let i = 0; i < n; i++) {
    r = clamp(r * 2 ** rand(-0.35, 0.35), rate * 0.5, rate * 1.8);
    rates[i] = r;
  }
  src.frequency.setValueCurveAtTime(rates, t, dur);

  const jitter = noiseSource(ctx, "white");
  // (white noise low-passed at 60 Hz is only ~0.03 rms, hence the big gain: about ±25% of the rate)
  jitter.connect(filter(ctx, "lowpass", 60)).connect(gain(ctx, rate * 8)).connect(src.frequency);

  // the creak swells and fades unevenly
  const amp = ctx.createGain();
  const shape = new Float32Array(n);
  for (let i = 0; i < n; i++) shape[i] = level * Math.sin((Math.PI * i) / (n - 1)) ** 0.6 * rand(0.45, 1);
  shape[0] = 0;
  shape[n - 1] = 0;
  amp.gain.setValueCurveAtTime(shape, t, dur);

  for (const [mul, q, g] of [
    [1, 7, 1],
    [2.37, 9, 0.6],
    [4.1, 10, 0.35],
  ]) {
    src.connect(filter(ctx, "bandpass", body * mul, q)).connect(gain(ctx, g)).connect(amp);
  }
  amp.connect(filter(ctx, "lowpass", 4000)).connect(out);
  src.start(t);
  src.stop(t + dur + 0.05);
  startNoise(jitter, t, t + dur + 0.05);
}

/** A heavy low thud (a bolt or a latch, a door settling). */
function thunk(ctx: AC, out: AudioNode, t: number, level: number) {
  const o = osc(ctx, "sine", 95);
  o.frequency.setValueAtTime(95, t);
  o.frequency.exponentialRampToValueAtTime(48, t + 0.25);
  const og = gain(ctx, 0);
  hit(og.gain, t, level, 0.004, 0.45);
  o.connect(og).connect(out);
  o.start(t);
  o.stop(t + 0.6);

  const n = noiseSource(ctx, "brown");
  const ng = gain(ctx, 0);
  hit(ng.gain, t, level * 0.8, 0.002, 0.1);
  chain(n, filter(ctx, "lowpass", 700), ng, out);
  startNoise(n, t, t + 0.3);
}

/** Heavy old wooden door: latch, a long slow creak, then the low whoosh of light flooding in. */
export function doorCreak(ctx: AC, out: AudioNode, t: number): number {
  thunk(ctx, out, t, 0.7);
  creak(ctx, out, t + 0.08, { dur: 1.6, rate: 30, body: 260, level: 7 });
  creak(ctx, out, t + 0.3, { dur: 1.0, rate: 52, body: 540, level: 3 }); // the hinge, higher and thinner

  // the light flooding: rising, then settling, low noise with a sub swell under it
  const w = t + 0.3;
  const n = noiseSource(ctx, "brown");
  const lp = filter(ctx, "lowpass", 120, 0.9);
  lp.frequency.setValueAtTime(120, w);
  lp.frequency.exponentialRampToValueAtTime(1800, w + 1.0);
  lp.frequency.exponentialRampToValueAtTime(500, w + 2.0);
  const ng = gain(ctx, 0);
  ng.gain.setValueAtTime(0, w);
  ng.gain.linearRampToValueAtTime(0.55, w + 0.9);
  ng.gain.setTargetAtTime(0, w + 0.95, 0.35);
  chain(n, lp, ng, out);
  startNoise(n, w, w + 2.6);

  const sub = osc(ctx, "sine", 50);
  const sg = gain(ctx, 0);
  sg.gain.setValueAtTime(0, w);
  sg.gain.linearRampToValueAtTime(0.3, w + 0.9);
  sg.gain.setTargetAtTime(0, w + 0.95, 0.3);
  sub.connect(sg).connect(out);
  sub.start(w);
  sub.stop(w + 2.6);
  return 3;
}

/** A wooden stool taking someone's weight: a short creak and a smaller after-creak. */
export function stoolCreak(ctx: AC, out: AudioNode, t: number): number {
  creak(ctx, out, t, { dur: 0.45, rate: rand(60, 80), body: rand(560, 680), level: 5 });
  creak(ctx, out, t + rand(0.32, 0.4), { dur: 0.25, rate: rand(85, 100), body: rand(700, 800), level: 3 });
  return 0.8;
}

// ---------- air ----------

/** Rising filtered noise for a dramatic camera push (~`dur` s, peaking just before the end). */
export function whoosh(ctx: AC, out: AudioNode, t: number, dur = 1.5): number {
  const end = t + dur;
  const peakAt = t + dur * 0.85;
  const bp = filter(ctx, "bandpass", 250, 1.2);
  bp.frequency.setValueAtTime(250, t);
  bp.frequency.exponentialRampToValueAtTime(3500, peakAt);
  bp.frequency.exponentialRampToValueAtTime(1800, end + 0.3);
  const g = gain(ctx, 0);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.12, t + dur * 0.4);
  g.gain.linearRampToValueAtTime(0.7, peakAt);
  g.gain.setTargetAtTime(0, peakAt, 0.12);
  const p = panner(ctx, -0.35);
  p.pan.linearRampToValueAtTime(0.35, end);

  const n = noiseSource(ctx, "white");
  chain(n, bp, g, p, out);
  startNoise(n, t, end + 0.8);

  // body: low rumbling air under the hiss
  const b = noiseSource(ctx, "brown");
  const blp = filter(ctx, "lowpass", 200);
  blp.frequency.setValueAtTime(200, t);
  blp.frequency.exponentialRampToValueAtTime(900, peakAt);
  const bg = gain(ctx, 0);
  bg.gain.setValueAtTime(0, t);
  bg.gain.linearRampToValueAtTime(0.45, peakAt);
  bg.gain.setTargetAtTime(0, peakAt, 0.15);
  chain(b, blp, bg, out);
  startNoise(b, t, end + 0.8);
  return dur + 0.6;
}

/** A whispered "psst": a breathy p-pop, a long hiss, a gap, a tiny t. */
export function psst(ctx: AC, out: AudioNode, t: number): number {
  const pan = rand(-0.2, 0.2);
  const p = panner(ctx, pan);
  p.connect(out);

  // p
  const pn = noiseSource(ctx, "white");
  const pg = gain(ctx, 0);
  hit(pg.gain, t, 0.5, 0.002, 0.04);
  chain(pn, filter(ctx, "lowpass", 900), pg, p);
  startNoise(pn, t, t + 0.12);

  // sss
  const s0 = t + 0.04;
  const sEnd = t + 0.42;
  const sn = noiseSource(ctx, "white");
  const sbp = filter(ctx, "bandpass", 5800, 1.3);
  sbp.frequency.setValueAtTime(5800, s0);
  sbp.frequency.linearRampToValueAtTime(7000, sEnd);
  const sg = gain(ctx, 0);
  sg.gain.setValueAtTime(0, s0);
  sg.gain.linearRampToValueAtTime(0.55, s0 + 0.09);
  sg.gain.linearRampToValueAtTime(0.45, sEnd - 0.06);
  sg.gain.linearRampToValueAtTime(0, sEnd);
  chain(sn, filter(ctx, "highpass", 3200), sbp, sg, p);
  startNoise(sn, s0, sEnd + 0.05);

  // t
  const t0 = t + 0.47;
  const tn = noiseSource(ctx, "white");
  const tg = gain(ctx, 0);
  hit(tg.gain, t0, 0.45, 0.001, 0.025);
  chain(tn, filter(ctx, "bandpass", 4200, 1.5), tg, p);
  startNoise(tn, t0, t0 + 0.08);
  return 0.6;
}

// ---------- cartoon ----------

/**
 * A squeezed rubber toy: a pitch that shoots up from `from` to `to` Hz, flutters there and droops as
 * the air runs out. Mostly triangle (soft), with a little filtered square for the reedy edge.
 */
function toySqueak(
  ctx: AC,
  out: AudioNode,
  t: number,
  { from, to, dur, level }: { from: number; to: number; dur: number; level: number },
) {
  const end = t + dur;
  const n = 48;
  const pitch = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const rise = 1 - Math.exp(-u / 0.13);
    const droop = 1 - 0.16 * Math.max(0, (u - 0.7) / 0.3) ** 2;
    pitch[i] = (from + (to - from) * rise) * droop * (1 + 0.025 * Math.sin(Math.PI * 2 * 34 * u * dur));
  }
  const g = gain(ctx, 0);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.008);
  g.gain.linearRampToValueAtTime(level * 0.8, t + dur * 0.65);
  g.gain.linearRampToValueAtTime(0, end);
  g.connect(out);
  for (const [type, lvl] of [
    ["triangle", 1],
    ["square", 0.16],
  ] as const) {
    const o = osc(ctx, type, from);
    o.frequency.setValueCurveAtTime(pitch, t, dur);
    chain(o, filter(ctx, "lowpass", 2600), gain(ctx, lvl), g);
    o.start(t);
    o.stop(end + 0.02);
  }

  // the puff of air through the squeaker
  const air = noiseSource(ctx, "white");
  const ag = gain(ctx, 0);
  hit(ag.gain, t, level * 0.12, 0.004, 0.05);
  chain(air, filter(ctx, "bandpass", 6000, 1), ag, out);
  startNoise(air, t, end);
}

/** One startled "eep!". */
export function squeak(ctx: AC, out: AudioNode, t: number): number {
  const k = rand(0.95, 1.06);
  toySqueak(ctx, out, t, { from: 720 * k, to: 1320 * k, dur: 0.18, level: 0.2 });
  return 0.2;
}

/** A handbag to the head: a soft leathery thump, a hollow comic "bonk", then a tiny squeak. */
export function bonk(ctx: AC, out: AudioNode, t: number): number {
  const k = rand(0.95, 1.05);

  // the weight of the bag
  const o = osc(ctx, "sine", 170);
  o.frequency.setValueAtTime(170, t);
  o.frequency.exponentialRampToValueAtTime(65, t + 0.12);
  const og = gain(ctx, 0);
  hit(og.gain, t, 0.42, 0.004, 0.16);
  o.connect(og).connect(out);
  o.start(t);
  o.stop(t + 0.32);

  // the slap of leather: dull noise, no crack on top
  const n = noiseSource(ctx, "pink");
  const ng = gain(ctx, 0);
  hit(ng.gain, t, 0.7, 0.003, 0.07);
  chain(n, filter(ctx, "bandpass", 750, 0.8), filter(ctx, "lowpass", 2200), ng, out);
  startNoise(n, t, t + 0.18);

  // the empty head: a coconut-ish knock, dropping into its note
  const b = t + 0.008;
  for (const [mul, lvl, decay] of [
    [1, 0.46, 0.2],
    [2.42, 0.14, 0.09],
    [4.1, 0.05, 0.04],
  ]) {
    const f = 390 * k * mul;
    const p = osc(ctx, "sine", f);
    p.frequency.setValueAtTime(f * 1.35, b);
    p.frequency.exponentialRampToValueAtTime(f, b + 0.03);
    const pg = gain(ctx, 0);
    hit(pg.gain, b, lvl, 0.002, decay);
    p.connect(pg).connect(out);
    p.start(b);
    p.stop(b + decay * 1.7);
  }

  toySqueak(ctx, out, t + 0.24, { from: 800 * k, to: 1250 * k, dur: 0.13, level: 0.11 });
  return 0.4;
}

/** A cartoon spring: a jaw-harp twang that leaps up, then wobbles its way back down. */
export function boing(ctx: AC, out: AudioNode, t: number): number {
  const dur = 0.7;
  const k = rand(0.96, 1.05);
  const n = 200;
  const pitch = new Float32Array(n);
  const mouth = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const s = (dur * i) / (n - 1);
    const up = Math.min(1, s / 0.13);
    const fall = Math.max(0, s - 0.13) / (dur - 0.13);
    // the wobble starts once the spring is stretched, and slows and shrinks as it settles
    ph += (dur / (n - 1)) * (15 - 6 * fall);
    const wobble = fall > 0 ? Math.sin(Math.PI * 2 * ph) * (1 - 0.6 * fall) : 0;
    const sprung = 105 * (250 / 105) ** (0.5 - 0.5 * Math.cos(Math.PI * up));
    pitch[i] = k * sprung * (130 / 250) ** fall * (1 + 0.16 * wobble);
    // the "oi-oi-oi": the mouth opens and closes with the wobble
    mouth[i] = (480 + 1000 * up) * (1 - 0.45 * fall) * 2 ** (0.55 * wobble);
  }
  const g = gain(ctx, 0);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.6, t + 0.006);
  g.gain.linearRampToValueAtTime(0.5, t + 0.16);
  g.gain.setTargetAtTime(0.1, t + 0.16, 0.2);
  g.gain.setValueAtTime(0.1 + 0.4 * Math.exp(-0.42 / 0.2), t + 0.58);
  g.gain.linearRampToValueAtTime(0, t + dur);
  g.connect(filter(ctx, "lowpass", 3800)).connect(out);

  const reed = osc(ctx, "sawtooth", 105);
  reed.frequency.setValueCurveAtTime(pitch, t, dur);
  const bp = filter(ctx, "bandpass", 480, 5);
  bp.frequency.setValueCurveAtTime(mouth, t, dur);
  reed.connect(bp).connect(gain(ctx, 2)).connect(g);
  // the round body of the spring, so it still has a clear note under the twang
  const body = osc(ctx, "triangle", 210);
  const octave = pitch.map((f) => f * 2);
  body.frequency.setValueCurveAtTime(octave, t, dur);
  body.connect(gain(ctx, 0.45)).connect(g);
  for (const o of [reed, body]) {
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  return dur + 0.02;
}

// ---------- voice ----------

/** Rough [F1, F2] formants of a handful of vowels (a, e, i, o, u, æ, ə). */
const VOWELS: readonly [number, number][] = [
  [750, 1150],
  [550, 1750],
  [320, 2200],
  [580, 900],
  [350, 800],
  [660, 1650],
  [500, 1350],
];

/**
 * One syllable of gibberish (Animal Crossing style): a buzzy glottal source gliding between two
 * random vowels' formants, with a gruff sub-octave and sometimes a consonant tick in front.
 * `emphasis` 0..1 makes it louder, higher and a touch longer.
 */
export function babble(ctx: AC, out: AudioNode, t: number, emphasis = 0): number {
  const e = clamp(emphasis, 0, 1);
  const f0 = 112 * 2 ** (rand(-3, 6) / 12) * (1 + 0.32 * e);
  const dur = rand(0.075, 0.12) + 0.05 * e;
  const end = t + dur;
  const [a1, a2] = pick(VOWELS);
  const [b1, b2] = pick(VOWELS);
  const peak = 0.35 + 0.3 * e;

  const src = osc(ctx, "sawtooth", f0);
  src.frequency.setValueAtTime(f0 * 1.08, t);
  src.frequency.exponentialRampToValueAtTime(f0 * 0.92, end);
  const sub = osc(ctx, "square", f0 / 2);
  sub.frequency.setValueAtTime(f0 * 0.54, t);
  sub.frequency.exponentialRampToValueAtTime(f0 * 0.46, end);
  const subG = gain(ctx, 0.22);
  sub.connect(subG);

  const env = gain(ctx, 0);
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(peak, t + 0.012);
  env.gain.setTargetAtTime(0, t + dur * 0.55, dur * 0.18);

  const formants: [number, number, number, number][] = [
    [a1, b1, 4, 1],
    [a2, b2, 6, 0.6],
  ];
  for (const [from, to, q, g] of formants) {
    const bp = filter(ctx, "bandpass", from, q);
    bp.frequency.setValueAtTime(from, t);
    bp.frequency.linearRampToValueAtTime(to, end);
    const fg = gain(ctx, g * 4);
    src.connect(bp);
    subG.connect(bp);
    bp.connect(fg).connect(env);
  }
  // a little of the raw buzz keeps it gruff
  src.connect(gain(ctx, 0.12)).connect(env);
  env.connect(filter(ctx, "lowpass", 3200)).connect(out);
  src.start(t);
  sub.start(t);
  src.stop(end + 0.15);
  sub.stop(end + 0.15);

  if (Math.random() < 0.45) {
    const n = noiseSource(ctx, "white");
    const ng = gain(ctx, 0);
    hit(ng.gain, t, peak * 0.35, 0.001, 0.018);
    chain(n, filter(ctx, "highpass", 2200), ng, out);
    startNoise(n, t, t + 0.05);
  }
  return dur + 0.15;
}

// ---------- brass ----------

/** One brass note: three detuned saws, a pitch scoop up into the note, a "blat" filter envelope, late vibrato. */
function brassNote(ctx: AC, out: AudioNode, t: number, freq: number, dur: number, level: number) {
  const end = t + dur;
  const amp = gain(ctx, 0);
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(level, t + 0.025);
  amp.gain.linearRampToValueAtTime(level * 0.75, t + 0.2);
  amp.gain.setValueAtTime(level * 0.75, end);
  amp.gain.linearRampToValueAtTime(0, end + 0.22);

  const lp = filter(ctx, "lowpass", freq * 1.5, 2);
  lp.frequency.setValueAtTime(freq * 1.5, t);
  lp.frequency.linearRampToValueAtTime(Math.min(9000, freq * 9), t + 0.04);
  lp.frequency.setTargetAtTime(Math.min(6000, freq * 4), t + 0.05, 0.12);
  lp.frequency.setTargetAtTime(freq * 1.5, end, 0.08);

  const vib = osc(ctx, "sine", 5.6);
  const vibDepth = gain(ctx, 0);
  vibDepth.gain.setValueAtTime(0, t);
  vibDepth.gain.linearRampToValueAtTime(0, t + 0.3);
  vibDepth.gain.linearRampToValueAtTime(14, t + 0.7); // cents
  vib.connect(vibDepth);
  vib.start(t);
  vib.stop(end + 0.3);

  for (const cents of [-9, 0, 11]) {
    const o = osc(ctx, "sawtooth", freq);
    o.detune.setValueAtTime(cents - 45, t); // scoop up into pitch
    o.detune.linearRampToValueAtTime(cents, t + 0.06);
    vibDepth.connect(o.detune);
    o.connect(lp);
    o.start(t);
    o.stop(end + 0.3);
  }
  lp.connect(amp).connect(out);
}

/** A splashy cymbal: 808-style inharmonic squares plus hiss, high-passed, with a long decay. */
function cymbal(ctx: AC, out: AudioNode, t: number, level: number, decay = 1.6) {
  const g = gain(ctx, 0);
  hit(g.gain, t, level, 0.003, decay);
  const hp = filter(ctx, "highpass", 5500);
  const bp = filter(ctx, "bandpass", 9000, 0.5);
  hp.connect(bp).connect(g).connect(out);
  for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) {
    const o = osc(ctx, "square", f * 1.6);
    o.connect(gain(ctx, 0.18)).connect(hp);
    o.start(t);
    o.stop(t + decay + 0.5);
  }
  const n = noiseSource(ctx, "white");
  n.connect(gain(ctx, 0.6)).connect(hp);
  startNoise(n, t, t + decay + 0.5);
}

/** "Ta-daaa!": a short F-major stab, then a held B♭-major chord with a cymbal crash. */
export function sting(ctx: AC, out: AudioNode, t: number): number {
  const bus = gain(ctx, 1);
  bus.connect(out);
  for (const f of [174.61, 220, 261.63, 349.23]) brassNote(ctx, bus, t, f, 0.11, 0.07);
  const d = t + 0.2;
  for (const f of [116.54, 233.08, 293.66, 349.23, 466.16]) brassNote(ctx, bus, d, f, 1.1, 0.065);
  cymbal(ctx, bus, d, 0.35);
  return 2.2;
}

// ---------- metal ----------

/** Keys and rings jingling: a burst of tiny two-partial metallic pings, densest at the start. */
export function rattle(ctx: AC, out: AudioNode, t: number): number {
  const count = 36;
  for (let i = 0; i < count; i++) {
    const at = t + 0.9 * Math.random() ** 1.7;
    const ring = Math.random() < 0.25; // rings: lower, longer
    const f = ring ? rand(1300, 2000) : rand(2400, 5600);
    const decay = ring ? rand(0.18, 0.35) : rand(0.04, 0.16);
    const level = rand(0.05, 0.13) * (1 - 0.5 * ((at - t) / 0.9));
    const g = gain(ctx, 0);
    hit(g.gain, at, level, 0.001, decay);
    const p = panner(ctx, rand(-0.6, 0.6));
    g.connect(p).connect(out);
    for (const [mul, lvl] of [
      [1, 1],
      [2.76, 0.5],
    ]) {
      const o = osc(ctx, "sine", f * mul);
      o.connect(gain(ctx, lvl)).connect(g);
      o.start(at);
      o.stop(at + decay * 1.5 + 0.05);
    }
  }
  // a little chinking noise under the pings
  const n = noiseSource(ctx, "white");
  const ng = gain(ctx, 0);
  hit(ng.gain, t, 0.12, 0.005, 0.6);
  chain(n, filter(ctx, "bandpass", 4500, 1.5), ng, out);
  startNoise(n, t, t + 1);
  return 1.3;
}

// ---------- mechanical ----------

const clackCache = new WeakMap<AC, AudioBuffer[]>();
/** A few pre-rendered typewriter clacks (strike + typebar on the platen), made once per context. */
function clackBuffers(ctx: AC): AudioBuffer[] {
  let bufs = clackCache.get(ctx);
  if (bufs) return bufs;
  bufs = Array.from({ length: 5 }, () => {
    const k = rand(0.9, 1.1);
    const second = rand(0.008, 0.011);
    return makeBuffer(ctx, 0.08, (d, sr) => {
      const TAU = Math.PI * 2;
      for (let i = 0; i < d.length; i++) {
        const s = i / sr;
        let v =
          (Math.random() * 2 - 1) * 0.8 * Math.exp(-s / 0.0005) +
          0.45 * Math.sin(TAU * 1900 * k * s) * Math.exp(-s / 0.006) +
          0.25 * Math.sin(TAU * 3300 * k * s) * Math.exp(-s / 0.003) +
          0.35 * Math.sin(TAU * 430 * k * s) * Math.exp(-s / 0.014);
        const s2 = s - second;
        if (s2 > 0)
          v +=
            (Math.random() * 2 - 1) * 0.5 * Math.exp(-s2 / 0.0007) +
            0.3 * Math.sin(TAU * 2600 * k * s2) * Math.exp(-s2 / 0.004);
        d[i] = v;
      }
    });
  });
  clackCache.set(ctx, bufs);
  return bufs;
}

/** A typewriter key. Cheap: one buffer source and one gain per call (fine at ~15/s). */
export function clack(ctx: AC, out: AudioNode, t: number): number {
  const src = ctx.createBufferSource();
  src.buffer = pick(clackBuffers(ctx));
  src.playbackRate.value = rand(0.92, 1.08);
  src.connect(gain(ctx, rand(0.28, 0.38))).connect(out);
  src.start(t);
  return 0.1;
}

const clickCache = new WeakMap<AC, AudioBuffer>();
/** A soft mechanical click: press, then a lighter release. */
export function click(ctx: AC, out: AudioNode, t: number): number {
  let buf = clickCache.get(ctx);
  if (!buf) {
    buf = makeBuffer(ctx, 0.1, (d, sr) => {
      const TAU = Math.PI * 2;
      const tick = (s: number, f: number, a: number) =>
        s < 0
          ? 0
          : a *
            ((Math.random() * 2 - 1) * 0.4 * Math.exp(-s / 0.0006) +
              0.3 * Math.sin(TAU * f * s) * Math.exp(-s / 0.003) +
              0.25 * Math.sin(TAU * f * 0.38 * s) * Math.exp(-s / 0.008));
      for (let i = 0; i < d.length; i++) {
        const s = i / sr;
        d[i] = tick(s, 2400, 1) + tick(s - 0.05, 3000, 0.45);
      }
    });
    clickCache.set(ctx, buf);
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rand(0.95, 1.05);
  chain(src, filter(ctx, "lowpass", 5000), gain(ctx, 0.3), out);
  src.start(t);
  return 0.12;
}

/** An old lamp misbehaving: a mains buzz that sputters on and off, with fizz and crackles. */
export function lampFlicker(ctx: AC, out: AudioNode, t: number): number {
  const dur = rand(0.5, 0.7);
  const gate = gain(ctx, 0);
  // the sputter: random on/off segments, slightly smoothed so they don't click
  let s = t;
  gate.gain.setValueAtTime(0, t);
  while (s < t + dur) {
    const on = Math.random() < 0.6;
    gate.gain.setTargetAtTime(on ? rand(0.4, 1) : 0, s, 0.003);
    s += rand(0.02, 0.07);
  }
  gate.gain.setTargetAtTime(0, s, 0.01);

  const buzz = osc(ctx, "sawtooth", 120);
  const hum = osc(ctx, "square", 240);
  const fizz = noiseSource(ctx, "white");
  const bp = filter(ctx, "bandpass", 1800, 0.7);
  buzz.connect(gain(ctx, 0.5)).connect(bp);
  hum.connect(gain(ctx, 0.12)).connect(bp);
  bp.connect(filter(ctx, "highpass", 300)).connect(gate);
  fizz.connect(filter(ctx, "highpass", 4000)).connect(gain(ctx, 0.15)).connect(gate);
  gate.connect(gain(ctx, 0.45)).connect(out);
  buzz.start(t);
  hum.start(t);
  buzz.stop(s + 0.1);
  hum.stop(s + 0.1);
  startNoise(fizz, t, s + 0.1);

  // crackles
  for (let i = 0; i < 5; i++) {
    const at = t + rand(0, dur);
    const n = noiseSource(ctx, "white");
    const g = gain(ctx, 0);
    hit(g.gain, at, rand(0.1, 0.25), 0.0005, 0.006);
    chain(n, filter(ctx, "highpass", 2500), g, out);
    startNoise(n, at, at + 0.03);
  }
  return s - t + 0.15;
}
