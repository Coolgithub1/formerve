// Looping ambiences. Each is built from continuous sources (noise, LFOs, a looped buffer) plus
// occasional events (crickets, an owl) that are scheduled ahead in small windows: the engine calls
// `schedule(until)` every half second with "now + 2 s". An offline render can just call it once
// with the end of the render.

import {
  type AC,
  chain,
  fadeParam,
  filter,
  gain,
  lfo,
  noiseSource,
  osc,
  panner,
  rand,
  startNoise,
} from "./core";

export interface Ambience {
  /** Schedules the ambience's occasional events up to time `until`. */
  schedule(until: number): void;
  /** Fades the ambience out from `at` over `fade` seconds, then stops it. */
  stop(at: number, fade: number): void;
}

/** Common plumbing: a bus that fades in, a list of sources to stop, and the stop logic. */
function ambienceBus(ctx: AC, out: AudioNode, t: number, fadeIn: number, level: number) {
  const bus = gain(ctx, 0);
  bus.gain.setValueAtTime(0, t);
  bus.gain.linearRampToValueAtTime(level, t + Math.max(0.01, fadeIn));
  bus.connect(out);
  const sources: AudioScheduledSourceNode[] = [];
  let stopped = false;
  return {
    bus,
    sources,
    get stopped() {
      return stopped;
    },
    stop(at: number, fade: number) {
      if (stopped) return;
      stopped = true;
      fadeParam(bus.gain, at, 0, fade);
      const end = at + Math.max(0.01, fade) + 0.05;
      for (const s of sources) {
        try {
          s.stop(end);
        } catch {
          /* already stopped */
        }
      }
      // let the fade finish before unhooking the bus (live contexts only; offline ones just end)
      if (typeof window !== "undefined" && ctx instanceof AudioContext)
        setTimeout(() => bus.disconnect(), (end - ctx.currentTime) * 1000 + 200);
    },
  };
}

/**
 * A gusting wind: noise through a bandpass whose centre and level drift with slow LFOs.
 * Returns the sources it started.
 */
function wind(
  ctx: AC,
  out: AudioNode,
  t: number,
  o: { kind: "pink" | "brown" | "white"; freq: number; sweep: number; q: number; level: number; gust: number; rate: number },
): AudioScheduledSourceNode[] {
  const n = noiseSource(ctx, o.kind);
  const bp = filter(ctx, "bandpass", o.freq, o.q);
  const g = gain(ctx, o.level);
  chain(n, bp, g, out);
  startNoise(n, t);
  return [n, lfo(ctx, o.rate, o.sweep, bp.frequency, t), lfo(ctx, o.rate * 2.3, o.gust, g.gain, t)];
}

// ---------- night (landing) ----------

/** A cricket's chirp: 3–4 quick pulses of a high sine. */
function chirp(ctx: AC, out: AudioNode, t: number, freq: number, pan: number, level: number) {
  const o = osc(ctx, "sine", freq);
  const g = gain(ctx, 0);
  const pulses = Math.random() < 0.5 ? 3 : 4;
  for (let k = 0; k < pulses; k++) {
    const s = t + k * 0.028;
    g.gain.setValueAtTime(0, s);
    g.gain.linearRampToValueAtTime(level, s + 0.004);
    g.gain.linearRampToValueAtTime(0, s + 0.018);
  }
  o.connect(g).connect(panner(ctx, pan)).connect(out);
  o.start(t);
  o.stop(t + pulses * 0.028 + 0.03);
}

/** One owl "hoo": a low sine sagging in pitch, soft attack, far away. */
function hoot(ctx: AC, out: AudioNode, t: number, dur: number, level: number, pan: number) {
  const o = osc(ctx, "sine", 390);
  o.frequency.setValueAtTime(395, t);
  o.frequency.exponentialRampToValueAtTime(345, t + dur);
  const h = osc(ctx, "sine", 790);
  h.frequency.setValueAtTime(790, t);
  h.frequency.exponentialRampToValueAtTime(690, t + dur);
  const g = gain(ctx, 0);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.06);
  g.gain.setValueAtTime(level, t + dur - 0.08);
  g.gain.linearRampToValueAtTime(0, t + dur + 0.04);
  o.connect(g);
  h.connect(gain(ctx, 0.12)).connect(g);
  g.connect(filter(ctx, "lowpass", 1000)).connect(panner(ctx, pan)).connect(out);
  for (const x of [o, h]) {
    x.start(t);
    x.stop(t + dur + 0.1);
  }
}

/** Landing: soft wind over the yard, a low distant rumble, two crickets, and an owl now and then. */
export function nightAmbience(ctx: AC, out: AudioNode, t: number, fadeIn = 3): Ambience {
  const a = ambienceBus(ctx, out, t, fadeIn, 1);
  const { bus, sources } = a;

  sources.push(
    ...wind(ctx, bus, t, { kind: "brown", freq: 420, sweep: 180, q: 0.8, level: 0.32, gust: 0.14, rate: 0.05 }),
    // a thin whistle riding the gusts
    ...wind(ctx, bus, t, { kind: "pink", freq: 1150, sweep: 300, q: 6, level: 0.05, gust: 0.035, rate: 0.08 }),
  );
  const rumble = noiseSource(ctx, "brown");
  chain(rumble, filter(ctx, "lowpass", 110), gain(ctx, 0.25), bus);
  startNoise(rumble, t);
  sources.push(rumble);

  // distant things are muffled
  const far = filter(ctx, "lowpass", 5200);
  far.connect(bus);
  const crickets = [
    { freq: rand(4200, 4500), pan: -0.55, period: rand(0.75, 0.95), level: 0.012, next: t + rand(1, 3) },
    { freq: rand(4600, 4900), pan: 0.6, period: rand(1.0, 1.3), level: 0.008, next: t + rand(2, 5) },
  ];
  let nextOwl = t + rand(9, 16);

  return {
    schedule(until) {
      if (a.stopped) return;
      for (const c of crickets) {
        while (c.next < until) {
          // crickets chirp in runs, then pause
          if (Math.random() < 0.08) c.next += rand(2, 5);
          else chirp(ctx, far, c.next, c.freq, c.pan, c.level * rand(0.7, 1));
          c.next += c.period * rand(0.95, 1.05);
        }
      }
      while (nextOwl < until) {
        const pan = rand(-0.8, 0.8);
        hoot(ctx, far, nextOwl, 0.5, 0.035, pan);
        hoot(ctx, far, nextOwl + 0.85, 0.16, 0.03, pan);
        hoot(ctx, far, nextOwl + 1.1, 0.45, 0.032, pan);
        nextOwl += rand(22, 40);
      }
    },
    stop: a.stop,
  };
}

// ---------- tower ----------

const projectorCache = new WeakMap<AC, AudioBuffer>();
/**
 * Two seconds of an old film projector's shutter and claw: 44 ticks (22 Hz), alternating heavier
 * and lighter, each with its own small jitter, in a buffer that loops seamlessly.
 */
function projectorBuffer(ctx: AC): AudioBuffer {
  const cached = projectorCache.get(ctx);
  if (cached) return cached;
  const sr = ctx.sampleRate;
  const len = Math.round(sr * 2);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const TAU = Math.PI * 2;
  const ticks = 44;
  const tickLen = Math.round(sr * 0.02);
  for (let k = 0; k < ticks; k++) {
    const start = Math.round(((k * 2) / ticks + rand(0, 0.0012)) * sr);
    const amp = (k % 2 ? 0.55 : 1) * rand(0.75, 1.1);
    const f = rand(1900, 2500);
    for (let j = 0; j < tickLen; j++) {
      const s = j / sr;
      const v =
        (Math.random() * 2 - 1) * 0.7 * Math.exp(-s / 0.0008) +
        0.5 * Math.sin(TAU * f * s) * Math.exp(-s / 0.004) +
        0.3 * Math.sin(TAU * 700 * s) * Math.exp(-s / 0.006);
      d[(start + j) % len] += amp * v; // wraps around, so the loop has no seam
    }
  }
  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < len; i++) d[i] *= 0.9 / peak;
  projectorCache.set(ctx, buf);
  return buf;
}

/** Tower: a low electric room hum, wind pressing on the lantern glass, and a quiet film projector. */
export function towerAmbience(ctx: AC, out: AudioNode, t: number, fadeIn = 3): Ambience {
  const a = ambienceBus(ctx, out, t, fadeIn, 1);
  const { bus, sources } = a;

  // room hum: mains fundamental and two harmonics, breathing very slightly
  const hum = gain(ctx, 1);
  chain(hum, filter(ctx, "lowpass", 400), bus);
  for (const [f, g] of [
    [60, 0.05],
    [120, 0.025],
    [180, 0.008],
  ]) {
    const o = osc(ctx, "sine", f);
    o.connect(gain(ctx, g)).connect(hum);
    o.start(t);
    sources.push(o);
  }
  sources.push(lfo(ctx, 0.2, 0.15, hum.gain, t));

  // wind against the glass: a broad gusting layer and a narrow whistle at the panes
  sources.push(
    ...wind(ctx, bus, t, { kind: "pink", freq: 650, sweep: 250, q: 0.9, level: 0.22, gust: 0.1, rate: 0.05 }),
    ...wind(ctx, bus, t, { kind: "white", freq: 1450, sweep: 200, q: 14, level: 0.07, gust: 0.05, rate: 0.07 }),
  );

  // the projector: shutter ticks, a fluttering reel, a motor whine under them
  const proj = ctx.createBufferSource();
  proj.buffer = projectorBuffer(ctx);
  proj.loop = true;
  const projGain = gain(ctx, 0.07);
  chain(proj, filter(ctx, "highpass", 400), filter(ctx, "lowpass", 5000), projGain, panner(ctx, 0.25), bus);
  proj.start(t);
  sources.push(proj, lfo(ctx, 0.9, 0.015, projGain.gain, t));
  const motor = osc(ctx, "triangle", 98);
  chain(motor, filter(ctx, "lowpass", 300), gain(ctx, 0.03), panner(ctx, 0.25), bus);
  motor.start(t);
  sources.push(motor, lfo(ctx, 0.9, 1.5, motor.frequency, t));

  return { schedule() {}, stop: a.stop };
}
