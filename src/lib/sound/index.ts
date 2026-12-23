/**
 * ScrollMi sound: every sound is synthesized live with the Web Audio API, except the thumbs' voices,
 * which are recordings (public/voice, made with `npm run voice`). Lines nobody has recorded get blips.
 *
 *   import { sound } from "@/lib/sound";
 *
 * Unlocking
 *   sound.unlock()            Call inside a user gesture (click / pointerdown / keydown). Creates or
 *                             resumes the AudioContext. Safe to call any number of times. Every other
 *                             call made before the first unlock() is silently ignored (browsers block
 *                             audio until a gesture).
 *   sound.unlocked            true once unlock() has created the context.
 *
 * Mute (persisted in localStorage "scrollmi-muted"; prefers-reduced-motion does NOT mute)
 *   sound.muted               current state (read-only getter).
 *   sound.setMuted(m)         fades the master out/in; while muted, one-shots are skipped and
 *                             ambiences keep their place silently.
 *   sound.subscribe(fn)       for useSyncExternalStore; returns an unsubscribe function.
 *
 * Ambience (only one plays at a time; starting another crossfades)
 *   sound.startNight()        landing: wind, distant rumble, crickets, an owl now and then. Fades in.
 *   sound.startTower()        tower: room hum, wind on the glass, a quiet 22 Hz film-projector clatter.
 *                             Crossfades from the night (~2.5 s).
 *   sound.stopAll(fadeMs=800) fades out the ambience AND any one-shots still ringing.
 *
 * One-shots (fire and forget; each call makes fresh nodes, all cheap)
 *   sound.doorCreak()         latch thunk, long heavy wooden creak, low whoosh of light (~3 s).
 *   sound.stoolCreak()        short wooden creak + after-creak (~0.8 s).
 *   sound.whoosh(durS=1.5)    rising filtered noise for the dramatic zoom; peaks at ~85% of durS.
 *   sound.babble(emphasis=0)  ONE gibberish syllable (~0.1 s, random vowel and pitch, gruff low-mid
 *                             voice). emphasis 0..1 = louder, higher, slightly longer. Call per beat.
 *   sound.blip(ch, opts?)     ONE tiny Animal Crossing style voice blip (~35–65 ms) for ONE typed
 *                             character: call it for every character as text types out (~20–24/s is
 *                             fine; spaces and punctuation are silent). Each letter has a fixed pitch
 *                             and vowel colour (a chirpy, slightly gravelly little old man), so a word
 *                             sounds the same every time, plus a small random jitter.
 *                             opts: { pitch?: number   multiplies the pitch (default 1),
 *                                     question?: boolean  bends it upward (last few letters of a question),
 *                                     whisper?: boolean   breathy, quieter, filtered-noise version,
 *                                     squeaky?: boolean   the lady instead: a high, clean squeaky-toy
 *                                                         chirp (types well at ~26/s, i.e. 38 ms) }.
 *                             Pre-rendered per letter sound on first use: one buffer source + one gain
 *                             per call.
 *   sound.sting()             brassy "ta-daaa" (short stab, held major chord) + cymbal crash (~2 s).
 *   sound.rattle()            keys and rings jingling (~1.2 s).
 *   sound.clack()             one typewriter key. Pre-rendered buffer: fine at ~15 calls/s.
 *   sound.psst()              whispered "psst" (~0.6 s).
 *   sound.lampFlicker()       sputtering electrical buzz + crackle (~0.6 s).
 *   sound.click()             soft mechanical click for UI hotspots.
 *   sound.bonk()              handbag to the head: leathery thump, hollow "bonk", tiny squeak (~0.4 s).
 *   sound.boing()             cartoon spring: leaps up, then wobbles back down (~0.7 s).
 *   sound.squeak()            one surprised squeaky-toy "eep!" (~0.18 s).
 *
 * Voices
 *   sound.loadVoices(lines)   fetches the recordings of these lines (the ones that exist). Safe before
 *                             unlock(); they're decoded once there's a context.
 *   sound.voiceLength(line)   seconds its recording lasts, or undefined if there's none ready.
 *   sound.speak(line)         plays it, cutting off whatever was being said.
 *   sound.hush()              stops talking.
 *
 * All methods are pre-bound (safe to pass as callbacks: onClick={sound.click}) and SSR-safe (nothing
 * touches `window` at import time). In development the engine is also exposed as
 * `window.__scrollmiSound` after unlock, for poking at it from the console.
 */

import { type Ambience, nightAmbience, towerAmbience } from "./ambience";
import { createMaster, fadeParam, gain } from "./core";
import { assetUrl } from "@/lib/assetUrl";
import VOICES from "../../../public/voice/voices.json";
import * as fx from "./effects";
import { type BlipOptions, blip as blipFx, isVoiced } from "./voice";

const STORAGE_KEY = "scrollmi-muted";
/** Overall level of the ambience against the one-shots. */
const AMBIENCE_LEVEL = 0.55;
/** Master level when unmuted. */
const MASTER_LEVEL = 1;

type Recipe = (ctx: BaseAudioContext, out: AudioNode, t: number) => unknown;

function readStoredMute(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterIn: GainNode | null = null; // input of the master chain (compressor → tape → tone)
  private volume: GainNode | null = null; // master volume (mute fades this)
  private sfx: GainNode | null = null; // one-shots (replaced by stopAll so ringing sounds can fade)
  private ambBus: GainNode | null = null;
  private amb: { kind: "night" | "tower"; a: Ambience } | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private suspendTimer: ReturnType<typeof setTimeout> | null = null;
  private voiceFiles = new Map<string, ArrayBuffer>(); // fetched, waiting for a context to decode them
  private voices = new Map<string, AudioBuffer | null>(); // by line; null until it's ready
  private speaking: { source: AudioBufferSourceNode; level: GainNode } | null = null;
  private _muted: boolean | null = null;
  private listeners = new Set<() => void>();

  get muted(): boolean {
    if (this._muted === null) this._muted = readStoredMute();
    return this._muted;
  }

  get unlocked(): boolean {
    return this.ctx !== null;
  }

  // ---------- context ----------

  unlock = (): void => {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor({ latencyHint: "interactive" });
      } catch {
        return;
      }
      const ctx = this.ctx;
      const master = createMaster(ctx);
      this.masterIn = master.input;
      this.volume = gain(ctx, this.muted ? 0 : MASTER_LEVEL);
      master.output.connect(this.volume).connect(ctx.destination);
      this.sfx = gain(ctx, 1);
      this.sfx.connect(master.input);
      this.ambBus = gain(ctx, AMBIENCE_LEVEL);
      this.ambBus.connect(master.input);

      // ambience events are scheduled a couple of seconds ahead, a little at a time
      this.timer = setInterval(() => {
        if (this.ctx && this.amb) this.amb.a.schedule(this.ctx.currentTime + 2);
      }, 500);
      // pause everything while the tab is hidden
      document.addEventListener("visibilitychange", () => {
        if (!this.ctx) return;
        if (document.hidden) void this.ctx.suspend().catch(() => {});
        else if (!this.muted) void this.ctx.resume().catch(() => {});
      });
      if (process.env.NODE_ENV !== "production")
        (window as unknown as { __scrollmiSound?: SoundEngine }).__scrollmiSound = this;
      this.decodeVoices();
    }
    if (this.muted) {
      if (this.ctx.state === "running") void this.ctx.suspend().catch(() => {});
    } else if (this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
  };

  // ---------- mute ----------

  setMuted = (m: boolean): void => {
    if (m === this.muted) return;
    this._muted = m;
    try {
      window.localStorage.setItem(STORAGE_KEY, m ? "1" : "0");
    } catch {
      /* private mode etc. */
    }
    const ctx = this.ctx;
    if (ctx && this.volume) {
      if (this.suspendTimer) clearTimeout(this.suspendTimer);
      if (m) {
        this.hush(); // or it would pick up mid-word when the sound comes back
        fadeParam(this.volume.gain, ctx.currentTime, 0, 0.15);
        // then stop the clock entirely, so nothing burns CPU while muted
        this.suspendTimer = setTimeout(() => {
          if (this.muted) void ctx.suspend().catch(() => {});
        }, 250);
      } else {
        void ctx.resume().catch(() => {});
        fadeParam(this.volume.gain, ctx.currentTime, MASTER_LEVEL, 0.3);
      }
    }
    this.listeners.forEach((fn) => fn());
  };

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  // ---------- ambience ----------

  private startAmbience(kind: "night" | "tower", fadeIn: number, crossfade: number) {
    const ctx = this.ctx;
    if (!ctx || !this.ambBus) return;
    if (this.amb?.kind === kind) return;
    const now = ctx.currentTime;
    this.amb?.a.stop(now, crossfade);
    const a = (kind === "night" ? nightAmbience : towerAmbience)(ctx, this.ambBus, now + 0.02, fadeIn);
    a.schedule(now + 2);
    this.amb = { kind, a };
  }

  startNight = (): void => this.startAmbience("night", 3, 2.5);
  startTower = (): void => this.startAmbience("tower", 3, 2.5);

  stopAll = (fadeMs = 800): void => {
    const ctx = this.ctx;
    if (!ctx || !this.sfx) return;
    const now = ctx.currentTime;
    const fade = Math.max(0.01, fadeMs / 1000);
    this.amb?.a.stop(now, fade);
    this.amb = null;
    // fade the one-shot bus out and swap in a fresh one for whatever plays next
    const old = this.sfx;
    fadeParam(old.gain, now, 0, fade);
    setTimeout(() => old.disconnect(), fadeMs + 200);
    this.sfx = gain(ctx, 1);
    this.sfx.connect(this.masterIn!);
  };

  // ---------- one-shots ----------

  private play(recipe: Recipe) {
    const ctx = this.ctx;
    if (!ctx || !this.sfx || this.muted) return;
    try {
      recipe(ctx, this.sfx, ctx.currentTime + 0.005);
    } catch (e) {
      if (process.env.NODE_ENV !== "production") console.warn("[sound]", e);
    }
  }

  // ---------- voices ----------

  loadVoices = (lines: string[]): void => {
    for (const line of lines) {
      const file = (VOICES as Record<string, string>)[line];
      if (!file || this.voices.has(line)) continue;
      this.voices.set(line, null);
      fetch(assetUrl(`/voice/${file}`))
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status}`))))
        .then((data) => {
          this.voiceFiles.set(line, data);
          this.decodeVoices();
        })
        .catch(() => this.voices.delete(line)); // it gets blips instead
    }
  };

  private decodeVoices() {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const [line, data] of this.voiceFiles) {
      this.voiceFiles.delete(line);
      ctx.decodeAudioData(data).then(
        (buffer) => this.voices.set(line, buffer),
        () => this.voices.delete(line),
      );
    }
  }

  voiceLength = (line: string): number | undefined => this.voices.get(line)?.duration;

  speak = (line: string): void => {
    this.hush();
    const buffer = this.voices.get(line);
    if (!buffer) return;
    this.play((ctx, out, t) => {
      const source = ctx.createBufferSource();
      const level = ctx.createGain();
      source.buffer = buffer;
      source.connect(level).connect(out);
      source.start(t);
      this.speaking = { source, level };
    });
  };

  hush = (): void => {
    if (!this.ctx || !this.speaking) return;
    const { source, level } = this.speaking;
    this.speaking = null;
    fadeParam(level.gain, this.ctx.currentTime, 0, 0.06);
    source.stop(this.ctx.currentTime + 0.08);
  };

  doorCreak = (): void => this.play(fx.doorCreak);
  stoolCreak = (): void => this.play(fx.stoolCreak);
  whoosh = (durS = 1.5): void => this.play((c, o, t) => fx.whoosh(c, o, t, durS));
  babble = (emphasis = 0): void => this.play((c, o, t) => fx.babble(c, o, t, emphasis));
  blip = (ch: string, opts?: BlipOptions): void => {
    if (isVoiced(ch)) this.play((c, o, t) => blipFx(c, o, t, ch, opts));
  };
  sting = (): void => this.play(fx.sting);
  rattle = (): void => this.play(fx.rattle);
  clack = (): void => this.play(fx.clack);
  psst = (): void => this.play(fx.psst);
  lampFlicker = (): void => this.play(fx.lampFlicker);
  click = (): void => this.play(fx.click);
  bonk = (): void => this.play(fx.bonk);
  boing = (): void => this.play(fx.boing);
  squeak = (): void => this.play(fx.squeak);
}

export const sound = new SoundEngine();
export type { SoundEngine };
export type { BlipOptions };
