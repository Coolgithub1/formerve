"use client";

import { useEffect, useRef } from "react";
import styles from "./film.module.css";

// The old silent-film look over the tower's fisheye: the exposure breathing unevenly, scratches,
// specks and the odd hair on the print for a frame or three, a burnt edge, a whisper of grain, and
// dust motes drifting through the room's light.
//
// Three small canvases (at most 512 px a side, scaled up: the softness is part of the look):
//   darken   (multiply) exposure dips, the burnt edge, dark grain, dark specks, hairs, scratches
//   lighten  (screen)   exposure peaks, light grain, white specks and scratches
//   motes    (normal)   the dust in the air
// The print's damage changes at the projector's rate (FILM_FPS); the motes, being in the room,
// move at up to 30 fps. Nothing runs while the tab is hidden, and with reduced motion it is just
// the edge and a still grain.
//
// Mount it inside the cam div, over the WebGL canvas, and with no stacking context between them
// (no opacity, filter, transform or z-index on a wrapper), or the blend modes have nothing to
// blend with.

/** The projector's rate: the print's flicker and damage, and gateWeave, step at this. */
export const FILM_FPS = 18;

/** The frame circle's radius, as a fraction of the cam's width (the shader's FRAME_RADIUS). */
const FRAME_RADIUS = 0.487;
/** Largest canvas side. */
const MAX_CANVAS = 512;
/** Canvas pixels per device pixel of the cam (before the cap). */
const CANVAS_SCALE = 0.5;

// ---------- tuning (all scaled by `intensity`) ----------
/** Exposure flicker: typical swing, as a fraction of brightness (pulses go a little past it). */
const FLICKER = 0.04;
/** The burnt edge: darkness at the rim (0..1) and where it starts (fraction of the radius). */
const BURN = 0.62;
const BURN_FROM = 0.58;
/** Grain strength (each canvas's grain tile is drawn at this alpha). */
const GRAIN = 0.1;
/** Chance per film frame of a short scratch (lives 1–3 frames) and of a running one. */
const SCRATCH_CHANCE = 0.09;
const RUNNING_SCRATCH_CHANCE = 0.006;
/** Mean specks per film frame, and the chance of a hair. */
const SPECKS_PER_FRAME = 0.45;
const HAIR_CHANCE = 0.012;
/** Dust motes in the air, and how bright the brightest is. */
const MOTES = 22;
const MOTE_ALPHA = 0.95;

/** A fixed pseudo-random number in [0, 1) for each n. */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Gate weave: the old projector's frame jitter, for adding to the camera's own transform. Mostly
 * vertical: a slow wander, a little per-frame chatter, and now and then a frame that slips and
 * settles. Steps at FILM_FPS and is a pure function of `t` (seconds), so it can be called from any
 * loop. Returns an offset in percent of the cam's width:
 *
 *   const w = gateWeave(t);
 *   x += (w.x * cam.clientWidth) / 100;
 *   y += (w.y * cam.clientWidth) / 100;
 */
export function gateWeave(t: number): { x: number; y: number } {
  const f = Math.floor(t * FILM_FPS);
  const ft = f / FILM_FPS;
  // the film wandering in the gate
  let y = 0.07 * Math.sin(ft * 2.1) + 0.04 * Math.sin(ft * 5.3 + 1.3);
  let x = 0.025 * Math.sin(ft * 1.7 + 0.5) + 0.015 * Math.sin(ft * 4.1 + 2.2);
  // per-frame chatter
  y += (hash(f) - 0.5) * 0.09;
  x += (hash(f + 0.37) - 0.5) * 0.03;
  // in about a third of every ~2.8 s, a frame slips: a hop, settling over three frames
  const span = 50;
  const w = Math.floor(f / span);
  if (hash(w * 3.1 + 0.5) < 0.35) {
    const k = f - (w * span + Math.floor(hash(w * 5.7 + 0.2) * (span - 6)));
    if (k >= 0 && k < 4) y += 0.32 * [1, 0.55, 0.2, 0.06][k] * (hash(w + 0.9) < 0.5 ? 1 : -1);
  }
  return { x, y };
}

type Scratch = { x: number; y0: number; y1: number; width: number; alpha: number; light: boolean; life: number; drift: number; phase: number };
/** A speck: a few overlapping ellipses [dx, dy, radius, squash, turn] (sizes in canvas units, see `u`). */
type Speck = { x: number; y: number; blobs: [number, number, number, number, number][]; alpha: number; light: boolean; life: number };
type Hair = { pts: number[]; width: number; alpha: number; life: number };
type Mote = { x: number; y: number; vx: number; vy: number; r: number; soft: boolean; alpha: number; phase: number; rate: number };

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** A random point inside the frame circle, at most `within` of its radius from the centre. */
function inCircle(within: number): [number, number] {
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * FRAME_RADIUS * within;
  return [0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)];
}

/** How much of the room's light a mote at (x, y) catches: most in the band of windows. */
function lightAt(x: number, y: number): number {
  const band = Math.exp(-(((y - 0.47) / 0.13) ** 2));
  const side = 0.5 + 0.5 * Math.abs(x - 0.5) * 2; // the windows face it from both sides
  return 0.35 + 0.65 * band * (0.75 + 0.25 * side);
}

/** A tile of grain, half of it: dark (alpha where the noise is below the middle) or light. */
function grainTile(size: number, light: boolean): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    // two uniforms summed: a softer, more film-like spread than one
    const n = Math.random() + Math.random() - 1;
    const v = light ? Math.max(0, n) : Math.max(0, -n);
    d[i * 4] = light ? 255 : 30;
    d[i * 4 + 1] = light ? 246 : 18;
    d[i * 4 + 2] = light ? 226 : 6;
    d[i * 4 + 3] = Math.round(255 * v);
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** A soft round sprite for a mote: `core` for a sharp speck of dust, else an out-of-focus disc. */
function moteSprite(core: boolean): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (core) {
    g.addColorStop(0, "rgba(255,248,232,1)");
    g.addColorStop(0.3, "rgba(255,244,222,0.8)");
    g.addColorStop(0.55, "rgba(255,238,210,0.25)");
    g.addColorStop(1, "rgba(255,236,205,0)");
  } else {
    g.addColorStop(0, "rgba(255,244,222,0.5)");
    g.addColorStop(0.55, "rgba(255,242,218,0.4)");
    g.addColorStop(0.8, "rgba(255,240,214,0.18)");
    g.addColorStop(1, "rgba(255,238,210,0)");
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return c;
}

export function FilmOverlay({ intensity = 1, className }: { intensity?: number; className?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const darkRef = useRef<HTMLCanvasElement>(null);
  const lightRef = useRef<HTMLCanvasElement>(null);
  const motesRef = useRef<HTMLCanvasElement>(null);
  const intensityRef = useRef(intensity);
  const redrawRef = useRef<() => void>(() => {});

  useEffect(() => {
    intensityRef.current = Math.min(1, Math.max(0, intensity));
    redrawRef.current();
  }, [intensity]);

  useEffect(() => {
    const root = rootRef.current;
    const dark = darkRef.current;
    const light = lightRef.current;
    const motesCanvas = motesRef.current;
    if (!root || !dark || !light || !motesCanvas) return;
    const dctx = dark.getContext("2d");
    const lctx = light.getContext("2d");
    const mctx = motesCanvas.getContext("2d");
    if (!dctx || !lctx || !mctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const darkGrain = dctx.createPattern(grainTile(160, false), "repeat")!;
    const lightGrain = lctx.createPattern(grainTile(160, true), "repeat")!;
    const sharp = moteSprite(true);
    const soft = moteSprite(false);

    let S = 0;
    const resize = () => {
      const size = Math.max(64, Math.min(MAX_CANVAS, Math.round(root.clientWidth * CANVAS_SCALE * Math.min(2, window.devicePixelRatio || 1))));
      if (size === S) return;
      S = size;
      for (const c of [dark, light, motesCanvas]) c.width = c.height = S;
    };
    resize();

    // ---------- the print: flicker and damage, a film frame at a time ----------
    let noise = 0; // the flicker's quick part, a smoothed random walk
    let pulse = 0; // and a sudden flare or dip, decaying
    let lamp = { x: 0, y: 0 }; // the lamp's hot spot, wandering a little
    let grainAt = { x: 0, y: 0 };
    let scratches: Scratch[] = [];
    let specks: Speck[] = [];
    let hairs: Hair[] = [];
    let flicker = 0;

    const stepFilm = (t: number) => {
      const I = intensityRef.current;
      noise = 0.5 * noise + 0.5 * (Math.random() * 2 - 1);
      if (Math.random() < 0.035) pulse = (Math.random() < 0.6 ? 1 : -1) * rand(0.8, 1.4);
      pulse *= 0.55;
      const slow = 0.35 * Math.sin(t * 0.9) + 0.2 * Math.sin(t * 2.3 + 1.1);
      flicker = FLICKER * I * Math.max(-1.6, Math.min(1.6, 0.7 * noise + slow + pulse));
      lamp = { x: lamp.x * 0.8 + rand(-0.004, 0.004), y: lamp.y * 0.8 + rand(-0.004, 0.004) };
      grainAt = { x: Math.random(), y: Math.random() };

      // what was on the print last frame moves on, or stays a frame or two
      scratches = scratches.filter((s) => --s.life > 0);
      specks = specks.filter((s) => --s.life > 0);
      hairs = hairs.filter((h) => --h.life > 0);
      for (const s of scratches) s.x += s.drift + rand(-0.0008, 0.0008);

      if (Math.random() < SCRATCH_CHANCE * I) {
        const long = Math.random() < 0.6;
        const y0 = long ? 0 : rand(0, 0.6);
        scratches.push({
          x: inCircle(0.92)[0],
          y0,
          y1: long ? 1 : y0 + rand(0.15, 0.4),
          width: rand(0.5, 1.2),
          alpha: rand(0.25, 0.6),
          light: Math.random() < 0.6,
          life: 1 + Math.floor(Math.random() * 3),
          drift: 0,
          phase: Math.random() * 10,
        });
      }
      if (Math.random() < RUNNING_SCRATCH_CHANCE * I) {
        // a scratch down the length of the reel: it stays, wandering a little sideways
        scratches.push({
          x: inCircle(0.8)[0],
          y0: 0,
          y1: 1,
          width: rand(0.4, 0.8),
          alpha: rand(0.18, 0.35),
          light: Math.random() < 0.7,
          life: 20 + Math.floor(Math.random() * 60),
          drift: rand(-0.0006, 0.0006),
          phase: Math.random() * 10,
        });
      }
      // specks: a Poisson count, mostly dirt on the print (dark), some on the negative (white)
      let n = 0;
      for (let p = Math.exp(-SPECKS_PER_FRAME * I), q = Math.random(); q > p; q *= Math.random()) n++;
      for (let i = 0; i < n; i++) {
        const [x, y] = inCircle(0.95);
        const big = Math.random() < 0.12;
        const base = big ? rand(2, 3.6) : rand(0.9, 1.8);
        const blobs: [number, number, number, number, number][] = [];
        for (let b = 0, m = 1 + Math.floor(Math.random() * 3); b < m; b++)
          blobs.push([rand(-0.7, 0.7) * base, rand(-0.7, 0.7) * base, base * rand(0.45, 1), rand(0.55, 1), Math.random() * Math.PI]);
        specks.push({ x, y, blobs, alpha: big ? rand(0.3, 0.55) : rand(0.45, 0.85), light: Math.random() < 0.28, life: Math.random() < 0.75 ? 1 : 2 });
      }
      if (Math.random() < HAIR_CHANCE * I) {
        // a hair: a few points along a lazy curve, drawn as a smooth line
        const [x, y] = inCircle(0.85);
        const len = rand(0.05, 0.13);
        const steps = 9;
        let a = Math.random() * Math.PI * 2;
        let bend = rand(-0.4, 0.4);
        const pts = [x, y];
        for (let i = 1; i <= steps; i++) {
          a += bend;
          bend = 0.7 * bend + rand(-0.45, 0.45);
          pts.push(pts[pts.length - 2] + (Math.cos(a) * len) / steps, pts[pts.length - 1] + (Math.sin(a) * len) / steps);
        }
        hairs.push({ pts, width: rand(0.45, 0.8), alpha: rand(0.55, 0.85), life: 1 + Math.floor(Math.random() * 4) });
      }
    };

    const drawFilm = (still: boolean) => {
      const I = intensityRef.current;
      const R = FRAME_RADIUS * S;
      const c = S / 2;
      const u = S / 300; // sizes below are for a 300 px canvas
      dctx.clearRect(0, 0, S, S);
      lctx.clearRect(0, 0, S, S);
      if (I <= 0) return;

      // exposure
      if (flicker < 0) {
        dctx.fillStyle = `rgba(28,16,6,${(-flicker).toFixed(4)})`;
        dctx.fillRect(0, 0, S, S);
      } else if (flicker > 0) {
        lctx.fillStyle = `rgba(255,240,214,${(flicker * 0.7).toFixed(4)})`;
        lctx.fillRect(0, 0, S, S);
      }

      // the burnt edge: a warm brown ring, its centre where the lamp's hot spot has wandered
      const lx = c + lamp.x * S;
      const ly = c + lamp.y * S;
      const burn = dctx.createRadialGradient(lx, ly, R * BURN_FROM, c, c, R * 1.01);
      burn.addColorStop(0, "rgba(60,36,14,0)");
      burn.addColorStop(0.45, `rgba(60,36,14,${(0.12 * BURN * I).toFixed(3)})`);
      burn.addColorStop(0.8, `rgba(40,22,8,${(0.5 * BURN * I).toFixed(3)})`);
      burn.addColorStop(1, `rgba(16,8,2,${(BURN * I).toFixed(3)})`);
      dctx.fillStyle = burn;
      dctx.fillRect(0, 0, S, S);

      // grain, at a fresh offset each frame
      const gx = grainAt.x * 160;
      const gy = grainAt.y * 160;
      for (const [ctx, pattern] of [
        [dctx, darkGrain],
        [lctx, lightGrain],
      ] as const) {
        ctx.save();
        ctx.globalAlpha = GRAIN * I;
        ctx.translate(-gx, -gy);
        ctx.fillStyle = pattern;
        ctx.fillRect(gx, gy, S, S);
        ctx.restore();
      }
      if (still) return;

      // scratches: thin, a little wavy, fading along their length
      for (const s of scratches) {
        const ctx = s.light ? lctx : dctx;
        const x = s.x * S;
        const y0 = s.y0 * S;
        const y1 = s.y1 * S;
        const a = s.alpha * I * rand(0.6, 1);
        const g = ctx.createLinearGradient(0, y0, 0, y1);
        const col = s.light ? "255,248,232" : "26,15,5";
        g.addColorStop(0, `rgba(${col},0)`);
        g.addColorStop(0.15, `rgba(${col},${a.toFixed(3)})`);
        g.addColorStop(0.6, `rgba(${col},${(a * 0.7).toFixed(3)})`);
        g.addColorStop(1, `rgba(${col},0)`);
        ctx.strokeStyle = g;
        ctx.lineWidth = s.width * u;
        ctx.beginPath();
        for (let y = y0; y <= y1; y += 12 * u) {
          const wx = x + u * (0.5 * Math.sin((y / u) * 0.031 + s.phase) + 0.25 * Math.sin((y / u) * 0.11 + s.phase * 2));
          if (y === y0) ctx.moveTo(wx, y);
          else ctx.lineTo(wx, y);
        }
        ctx.stroke();
      }

      for (const s of specks) {
        const ctx = s.light ? lctx : dctx;
        ctx.fillStyle = s.light ? `rgba(255,248,232,${(s.alpha * I * 0.8).toFixed(3)})` : `rgba(20,11,4,${(s.alpha * I).toFixed(3)})`;
        ctx.beginPath();
        for (const [ox, oy, r, squash, turn] of s.blobs) {
          const bx = s.x * S + ox * u;
          const by = s.y * S + oy * u;
          ctx.moveTo(bx + r * u * Math.cos(turn), by + r * u * Math.sin(turn));
          ctx.ellipse(bx, by, r * u, r * u * squash, turn, 0, Math.PI * 2);
        }
        ctx.fill();
      }

      dctx.lineCap = "round";
      for (const h of hairs) {
        dctx.strokeStyle = `rgba(18,10,3,${(h.alpha * I).toFixed(3)})`;
        dctx.lineWidth = h.width * u;
        dctx.beginPath();
        const p = h.pts.map((v) => v * S + rand(-0.15, 0.15) * u);
        dctx.moveTo(p[0], p[1]);
        for (let i = 2; i < p.length - 2; i += 2) dctx.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
        dctx.lineTo(p[p.length - 2], p[p.length - 1]);
        dctx.stroke();
      }
    };

    // ---------- the dust in the air ----------
    const spawnMote = (anywhere: boolean): Mote => {
      const softOne = Math.random() < 0.28; // near the lens: big, faint, out of focus
      let x: number;
      let y: number;
      if (anywhere) [x, y] = inCircle(1);
      else {
        // drift in from the left or below, the way the air moves
        const a = rand(Math.PI * 0.55, Math.PI * 1.15);
        x = 0.5 + Math.cos(a) * FRAME_RADIUS * 1.02;
        y = 0.5 + Math.sin(a) * FRAME_RADIUS * 1.02 * -1;
      }
      return {
        x,
        y,
        vx: rand(-0.004, 0.006),
        vy: rand(-0.005, 0.002),
        r: softOne ? rand(0.02, 0.04) : rand(0.0055, 0.011),
        soft: softOne,
        alpha: softOne ? rand(0.16, 0.28) : rand(0.55, 1),
        phase: Math.random() * Math.PI * 2,
        rate: rand(0.6, 1.8),
      };
    };
    const motes: Mote[] = Array.from({ length: MOTES }, () => spawnMote(true));

    const stepMotes = (dt: number, t: number) => {
      // a slow breath of air across the room, plus each mote's own wandering
      const windX = 0.0035 + 0.003 * Math.sin(t * 0.13);
      const windY = -0.002 + 0.0015 * Math.sin(t * 0.17 + 1);
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        const k = m.soft ? 0.6 : 1; // the near ones seem to move slower in the blur
        m.vx += rand(-1, 1) * 0.01 * dt;
        m.vy += rand(-1, 1) * 0.01 * dt;
        m.vx *= 1 - 0.4 * dt;
        m.vy *= 1 - 0.4 * dt;
        m.x += (m.vx + windX) * k * dt;
        m.y += (m.vy + windY) * k * dt;
        if (Math.hypot(m.x - 0.5, m.y - 0.5) > FRAME_RADIUS + m.r + 0.01) motes[i] = spawnMote(false);
      }
    };

    const drawMotes = (t: number) => {
      const I = intensityRef.current;
      mctx.clearRect(0, 0, S, S);
      if (I <= 0) return;
      for (const m of motes) {
        // tumbling, a mote catches the light in glints
        const glint = Math.max(0, Math.sin(m.phase + t * m.rate));
        const tw = m.soft ? 0.7 + 0.3 * glint : 0.4 + 0.6 * glint * glint * glint;
        const a = MOTE_ALPHA * I * m.alpha * tw * lightAt(m.x, m.y);
        if (a < 0.01) continue;
        const r = m.r * S * (m.soft ? 1 : 1 + 0.4 * glint);
        mctx.globalAlpha = Math.min(1, a);
        mctx.drawImage(m.soft ? soft : sharp, m.x * S - r, m.y * S - r, r * 2, r * 2);
      }
      mctx.globalAlpha = 1;
    };

    // ---------- the loop ----------
    let raf = 0;
    let lastFilm = -1;
    let lastMotes = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const t = now / 1000;
      const f = Math.floor(t * FILM_FPS);
      if (f !== lastFilm) {
        lastFilm = f;
        stepFilm(t);
        drawFilm(false);
      }
      if (now - lastMotes >= 32) {
        stepMotes(Math.min(0.1, (now - lastMotes) / 1000), t);
        lastMotes = now;
        drawMotes(t);
      }
    };
    const start = () => {
      if (raf || document.hidden) return;
      lastMotes = performance.now();
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const onVisibility = () => (document.hidden ? stop() : start());

    const drawStill = () => {
      flicker = 0;
      lamp = { x: 0, y: 0 };
      grainAt = { x: 0.3, y: 0.6 };
      drawFilm(true);
      mctx.clearRect(0, 0, S, S);
    };
    const observer = new ResizeObserver(() => {
      resize();
      if (reduced) drawStill();
    });
    observer.observe(root);

    if (reduced) {
      drawStill();
      redrawRef.current = drawStill;
    } else {
      redrawRef.current = () => {}; // the loop picks the new intensity up next frame
      document.addEventListener("visibilitychange", onVisibility);
      start();
    }

    return () => {
      stop();
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      redrawRef.current = () => {};
    };
  }, []);

  return (
    <div ref={rootRef} className={`${styles.film} ${className ?? ""}`} aria-hidden>
      <canvas ref={darkRef} className={`${styles.layer} ${styles.darken}`} />
      <canvas ref={lightRef} className={`${styles.layer} ${styles.lighten}`} />
      <canvas ref={motesRef} className={`${styles.layer} ${styles.motes}`} />
    </div>
  );
}
