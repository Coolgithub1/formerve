"use client";

import { useEffect, useRef } from "react";
import { LAMP_LIGHT } from "./roomProps";
import { prefersReducedMotion } from "./useRoomDialog";
import styles from "./LampGlow.module.css";

// The oil lamp on the desk, lit: a warm glow over the room photo (screen-blended), unsteady like a
// low flame on a bad wick: it breathes, wavers, and now and then gutters for an instant. Each
// time `flicker` goes up (the lamp was clicked) it stutters right out and back for about a second.
// Mount it inside the room square (`.tower-cam`); it fills it and places itself in room pixels.

/** The stutter after a click: [seconds, brightness] holds, like a wick drowning and catching. */
const STUTTER: [number, number][] = [
  [0, 0.2],
  [0.05, 0.85],
  [0.1, 0.06],
  [0.2, 0.12],
  [0.25, 0.55],
  [0.29, 0.04],
  [0.48, 0],
  [0.62, 0.3],
  [0.67, 0.08],
  [0.74, 0.75],
  [0.8, 0.5],
  [0.88, 1.05],
  [1.0, 1],
];
const STUTTER_LEN = 1.05;
const STEADY = 0.86;

const pct = (n: number) => `${(n / 1024) * 100}%`;

export interface LampGlowProps {
  /** Bump this (0, 1, 2, …) to make the lamp stutter out and back; the first value is ignored. */
  flicker?: number;
  className?: string;
}

export function LampGlow({ flicker = 0, className }: LampGlowProps) {
  const coreRef = useRef<HTMLDivElement>(null);
  const haloRef = useRef<HTMLDivElement>(null);
  const washRef = useRef<HTMLDivElement>(null);
  const stutterAt = useRef<number | null>(null);
  const firstFlicker = useRef(flicker);

  useEffect(() => {
    if (flicker !== firstFlicker.current) stutterAt.current = performance.now();
  }, [flicker]);

  useEffect(() => {
    const reduced = prefersReducedMotion();
    const t0 = performance.now();
    let frame = 0;
    let level = STEADY;
    let last = t0;
    // the occasional gutter: when the next one comes, and how deep
    let gutterAt = 2 + Math.random() * 4;
    let gutterDepth = 0.5;

    const tick = (now: number) => {
      const t = (now - t0) / 1000;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let target: number;
      let rate = 30;

      const s = stutterAt.current === null ? -1 : (now - stutterAt.current) / 1000;
      if (s >= 0 && s < STUTTER_LEN) {
        if (reduced) {
          // no flashing: one soft dip and back
          target = STEADY * (1 - 0.6 * Math.sin(Math.PI * (s / STUTTER_LEN)));
          rate = 1000;
        } else {
          let i = 0;
          while (i + 1 < STUTTER.length && STUTTER[i + 1][0] <= s) i++;
          target = STUTTER[i][1];
          rate = 45;
        }
      } else if (reduced) {
        target = STEADY;
      } else {
        // breathing and wavering: a few unrelated sines and a little jitter
        target =
          STEADY +
          0.05 * Math.sin(t * 1.7) +
          0.04 * Math.sin(t * 5.3 + 1.1) +
          0.03 * Math.sin(t * 11.9 + 0.4) +
          0.035 * (Math.random() - 0.5);
        // a gutter: a quick drop, sometimes twice
        const g = t - gutterAt;
        if (g > 0) {
          if (g < 0.07 || (gutterDepth > 0.6 && g > 0.13 && g < 0.18)) target *= 1 - gutterDepth;
          else if (g > 0.3) {
            gutterAt = t + 1.5 + Math.random() * 5.5;
            gutterDepth = 0.25 + Math.random() * 0.55;
          }
        }
      }
      level += (target - level) * Math.min(1, 1 - Math.exp(-rate * dt));
      const l = Math.max(0, level);

      if (coreRef.current) {
        coreRef.current.style.opacity = Math.min(1, l * 1.05).toFixed(3);
        coreRef.current.style.transform = `translate(-50%, -50%) scale(${(0.9 + 0.12 * l).toFixed(3)}, ${(0.92 + 0.16 * l).toFixed(3)})`;
      }
      if (haloRef.current) haloRef.current.style.opacity = Math.min(1, l ** 1.4).toFixed(3);
      if (washRef.current) washRef.current.style.opacity = Math.min(1, l).toFixed(3);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const at = { left: pct(LAMP_LIGHT.x), top: pct(LAMP_LIGHT.y) };
  return (
    <div className={`${styles.glow} ${className ?? ""}`} aria-hidden>
      <div ref={washRef} className={styles.wash} style={{ ...at, width: pct(LAMP_LIGHT.r * 9) }} />
      <div ref={haloRef} className={styles.halo} style={{ ...at, width: pct(LAMP_LIGHT.r * 3) }} />
      <div ref={coreRef} className={styles.core} style={{ ...at, width: pct(LAMP_LIGHT.r * 0.6) }} />
    </div>
  );
}
