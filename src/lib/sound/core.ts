// Building blocks shared by every synthesized sound: random helpers, looping noise, LFOs, and the
// master chain (compressor → tape saturation → a gentle top-end roll-off).
//
// Everything here takes a BaseAudioContext, so the same recipes render live (AudioContext) or
// offline (OfflineAudioContext, used to test and export the sounds).

export type AC = BaseAudioContext;

export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)];
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

// ---------- noise ----------

export type NoiseKind = "white" | "pink" | "brown";
const NOISE_SECONDS = 3;
const noiseCache = new WeakMap<AC, Partial<Record<NoiseKind, AudioBuffer>>>();

/** A 3 s stereo noise buffer that loops without a seam. Built once per context and cached. */
export function noiseBuffer(ctx: AC, kind: NoiseKind): AudioBuffer {
  let entry = noiseCache.get(ctx);
  if (!entry) noiseCache.set(ctx, (entry = {}));
  const cached = entry[kind];
  if (cached) return cached;

  const sr = ctx.sampleRate;
  const len = Math.floor(sr * NOISE_SECONDS);
  const fade = Math.floor(sr * 0.05);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    // generate a little extra, then crossfade that overrun into the start so the loop is seamless
    const raw = new Float32Array(len + fade);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === "white") raw[i] = w;
      else if (kind === "pink") {
        // Paul Kellet's pink-noise filter
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      } else {
        last = (last + 0.02 * w) / 1.02; // integrated (brown) noise, leaky so it can't drift away
        raw[i] = last * 3.5;
      }
    }
    const d = buf.getChannelData(ch);
    let peak = 0;
    for (let i = 0; i < len; i++) {
      d[i] = i < fade ? raw[i] * (i / fade) + raw[len + i] * (1 - i / fade) : raw[i];
      peak = Math.max(peak, Math.abs(d[i]));
    }
    for (let i = 0; i < len; i++) d[i] *= 0.9 / peak;
  }
  entry[kind] = buf;
  return buf;
}

/** A looping noise source, not yet started. Start it with `startNoise` to get a random offset. */
export function noiseSource(ctx: AC, kind: NoiseKind): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, kind);
  src.loop = true;
  return src;
}

/** Starts a noise source at a random point of its loop (so repeated sounds don't sound identical). */
export function startNoise(src: AudioBufferSourceNode, t: number, stopAt?: number) {
  src.start(t, rand(0, NOISE_SECONDS - 0.1));
  if (stopAt !== undefined) src.stop(stopAt);
}

// ---------- small node helpers ----------

export function gain(ctx: AC, value: number): GainNode {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

export function filter(ctx: AC, type: BiquadFilterType, frequency: number, Q = 0.707): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  f.Q.value = Q;
  return f;
}

export function osc(ctx: AC, type: OscillatorType, frequency: number): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = frequency;
  return o;
}

export function panner(ctx: AC, pan: number): StereoPannerNode {
  const p = ctx.createStereoPanner();
  p.pan.value = clamp(pan, -1, 1);
  return p;
}

/** Chains nodes left to right; returns the last one. */
export function chain(...nodes: AudioNode[]): AudioNode {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  return nodes[nodes.length - 1];
}

/** A slow sine wobble added to `param` (±depth around its own value). Started at `t`; returns the oscillator. */
export function lfo(ctx: AC, frequency: number, depth: number, param: AudioParam, t: number): OscillatorNode {
  const o = osc(ctx, "sine", frequency);
  const g = gain(ctx, depth);
  o.connect(g).connect(param);
  o.start(t);
  return o;
}

/** A quick percussive envelope: 0 → peak in `attack`, then an exponential-ish decay. */
export function hit(param: AudioParam, t: number, peak: number, attack: number, decay: number) {
  param.setValueAtTime(0, t);
  param.linearRampToValueAtTime(peak, t + attack);
  param.setTargetAtTime(0, t + attack, decay / 4);
}

/** Holds a param at its current value at `at` (where supported) and ramps it linearly to `to`. */
export function fadeParam(param: AudioParam, at: number, to: number, seconds: number) {
  if (typeof param.cancelAndHoldAtTime === "function") param.cancelAndHoldAtTime(at);
  else {
    param.cancelScheduledValues(at);
    param.setValueAtTime(param.value, at);
  }
  param.linearRampToValueAtTime(to, at + Math.max(0.01, seconds));
}

/** A mono buffer filled sample by sample (for tiny cached one-shots such as clacks and clicks). */
export function makeBuffer(ctx: AC, seconds: number, fill: (d: Float32Array, sr: number) => void): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * seconds)), ctx.sampleRate);
  const d = buf.getChannelData(0);
  fill(d, ctx.sampleRate);
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  if (peak > 0) for (let i = 0; i < d.length; i++) d[i] *= 0.9 / peak;
  return buf;
}

// ---------- master chain ----------

/**
 * Soft-clipping "tape" curve. The shaper is fed at 0.4× so ordinary levels pass almost linearly
 * (unity small-signal gain) and only loud peaks round off; it can never exceed ±0.95.
 */
function tapeCurve(): Float32Array<ArrayBuffer> {
  const n = 2048;
  const curve = new Float32Array(n);
  const k = 2.5;
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * 2 - 1;
    curve[i] = (Math.tanh(k * u) / Math.tanh(k)) * 0.95;
  }
  return curve;
}

/**
 * input → gentle compressor → tape saturation → top-end roll-off → output.
 * The saturator doubles as a safety limiter, so the output peak always stays below 1.
 */
export function createMaster(ctx: AC): { input: GainNode; output: GainNode } {
  const input = gain(ctx, 1);
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 14;
  comp.ratio.value = 2.5;
  comp.attack.value = 0.008;
  comp.release.value = 0.3;
  const drive = gain(ctx, 0.4);
  const tape = ctx.createWaveShaper();
  tape.curve = tapeCurve();
  tape.oversample = "2x";
  const tone = filter(ctx, "lowpass", 10500, 0.5);
  const output = gain(ctx, 0.9);
  chain(input, comp, drive, tape, tone, output);
  return { input, output };
}
