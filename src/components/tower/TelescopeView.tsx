"use client";

import { useEffect, useId, useRef } from "react";
import { assetUrl } from "@/lib/assetUrl";
import { PHOTO } from "@/components/landing/panopticonPhoto";
import { prefersReducedMotion, useRoomDialog } from "./useRoomDialog";
import styles from "./TelescopeView.module.css";

// Looking through the watcher's telescope: a round eyepiece in the dark, the far gallery of cells
// across the yard (a crop of the landing photo), drifting a little in an unsteady hand. In one
// cell's dark doorway an eye is looking about. After a moment it notices you: its pupil snaps to
// the centre, the telescope creeps in on it, and it stares back. A click anywhere or Escape
// lowers the telescope.

/** How many of the landing photo's pixels span the eyepiece at first. */
const VIEW_W = 210;
/** The cell whose doorway the eye looks out of (landing-photo pixels): third arch of the middle
 * gallery, right of the tower. The eye sits in the dark above the balcony rail. */
const EYE = { x: 867.5, y: 305, width: 32 };
/** Where the eyepiece points at first (the eye a little left of and above centre), and once the
 * eye has noticed you (on it, closer). */
const START = { x: 893, y: 318, zoom: 1 };
const LOCKED = { x: EYE.x, y: EYE.y + 3, zoom: 1.45 };

/** Seconds from opening. */
const NOTICE_AT = 1.5;
const CLOSE_IN = 1.1; // how long the creep onto the eye takes

/** The eye's drawing is 100 × 60 units; corners of the lids and the curves' control heights. */
const CORNER_L = { x: -38, y: 3 };
const CORNER_R = { x: 38, y: -1 };
const LOWER_CTRL = 15;
const UPPER_OPEN = -19;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);

/** The open eye's outline for an openness 0 (shut) … 1 (wide). */
function almond(open: number) {
  const up = mix(LOWER_CTRL, UPPER_OPEN, open);
  return `M${CORNER_L.x} ${CORNER_L.y} C-18 ${up} 18 ${up} ${CORNER_R.x} ${CORNER_R.y} C18 ${LOWER_CTRL} -18 ${LOWER_CTRL} ${CORNER_L.x} ${CORNER_L.y}Z`;
}
function upperLid(open: number) {
  const up = mix(LOWER_CTRL, UPPER_OPEN, open);
  return `M${CORNER_L.x - 3} ${CORNER_L.y + 1} C-18 ${up} 18 ${up} ${CORNER_R.x + 3} ${CORNER_R.y}`;
}
function crease(open: number) {
  const up = mix(LOWER_CTRL - 6, UPPER_OPEN - 9, open);
  return `M${CORNER_L.x + 2} ${CORNER_L.y - 7} C-16 ${up} 16 ${up} ${CORNER_R.x - 1} ${CORNER_R.y - 8}`;
}

/** Fibres of the iris: deterministic radial strokes. */
const STRANDS = Array.from({ length: 40 }, (_, i) => {
  const a = (i / 40) * Math.PI * 2 + Math.sin(i * 7.3) * 0.06;
  const r0 = 5.8 + (Math.sin(i * 3.1) + 1) * 0.8;
  const r1 = 11 + (Math.sin(i * 5.7) + 1) * 1.6;
  return { x1: Math.cos(a) * r0, y1: Math.sin(a) * r0, x2: Math.cos(a) * r1, y2: Math.sin(a) * r1, light: i % 3 !== 0 };
});

export interface TelescopeViewProps {
  open: boolean;
  onClose: () => void;
  /** Fired once per opening, the moment the eye notices the viewer (for a sound). */
  onEyeNotice?: () => void;
}

export function TelescopeView({ open, onClose, onEyeNotice }: TelescopeViewProps) {
  const { stage, focusRef } = useRoomDialog(open, onClose, 450);
  const id = useId().replace(/:/g, "");
  const sceneRef = useRef<HTMLDivElement>(null);
  const clipRef = useRef<SVGPathElement>(null);
  const lidRef = useRef<SVGPathElement>(null);
  const creaseRef = useRef<SVGPathElement>(null);
  const shadowRef = useRef<SVGPathElement>(null);
  const irisRef = useRef<SVGGElement>(null);
  const pupilRef = useRef<SVGCircleElement>(null);
  const noticeRef = useRef(onEyeNotice);
  noticeRef.current = onEyeNotice;

  // runs once the overlay is mounted (the render that opens it still has it unmounted)
  const live = open && stage === "open";
  useEffect(() => {
    if (!live) return;
    const scene = sceneRef.current;
    if (!scene) return;
    const reduced = prefersReducedMotion();
    const t0 = performance.now();
    let last = t0;
    let frame = 0;
    let noticed = false;

    // the eye: where it looks (in drawing units), where it is about to look, and its blinks
    let gaze = { x: 10, y: -2 };
    let aim = { x: 10, y: -2 };
    let nextDart = 0.35;
    let blinkAt = 0.75; // seconds from opening
    let pupil = 5.6;

    const blinkOpenness = (t: number) => {
      const s = t - blinkAt;
      if (s < 0) return 1;
      if (s < 0.075) return 1 - s / 0.075; // lids drop fast
      if (s < 0.09) return 0;
      if (s < 0.25) return easeInOutCubic((s - 0.09) / 0.16); // and lift slower
      return 1;
    };

    const tick = (now: number) => {
      const t = (now - t0) / 1000;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      if (!noticed && t >= NOTICE_AT) {
        noticed = true;
        noticeRef.current?.();
        // a slow, deliberate blink once it has you
        blinkAt = NOTICE_AT + 1.05;
      }

      // gaze: darting about until it notices you, then fixed on you with a faint tremor
      if (reduced) {
        gaze = { x: 0, y: 0 };
      } else if (!noticed) {
        if (t > nextDart) {
          const side = Math.random() < 0.5 ? -1 : 1;
          aim = { x: side * (7 + Math.random() * 12), y: -5 + Math.random() * 8 };
          nextDart = t + 0.3 + Math.random() * 0.55;
        }
      } else {
        aim = { x: 0.35 * Math.sin(t * 13), y: 0.25 * Math.sin(t * 17 + 1) };
      }
      const rate = noticed && t < NOTICE_AT + 0.2 ? 40 : 26; // the snap onto you is quickest
      const k = reduced ? 1 : 1 - Math.exp(-rate * dt);
      gaze = { x: gaze.x + (aim.x - gaze.x) * k, y: gaze.y + (aim.y - gaze.y) * k };

      // blinks: one early, one after it notices you, then every few seconds
      if (t > blinkAt + 0.3) blinkAt = t + 2.8 + Math.random() * 3.2;
      const lid = reduced ? 1 : blinkOpenness(t);
      // looking down drops the upper lid a touch; staring at you widens it
      const widen = noticed ? clamp01((t - NOTICE_AT) / 0.25) * 0.24 : 0;
      const openness = Math.min(1.25, lid * (0.92 + widen + gaze.y * 0.012));

      // the pupil: it tightens as it fixes on you, then slowly opens wide
      const pTarget = !noticed ? 5.6 : t < NOTICE_AT + 0.35 ? 4.3 : 6.8;
      pupil += (pTarget - pupil) * (reduced ? 1 : 1 - Math.exp(-(noticed && t < NOTICE_AT + 0.35 ? 14 : 1.6) * dt));

      clipRef.current?.setAttribute("d", almond(openness));
      lidRef.current?.setAttribute("d", upperLid(openness));
      shadowRef.current?.setAttribute("d", upperLid(openness));
      creaseRef.current?.setAttribute("d", crease(openness));
      irisRef.current?.setAttribute("transform", `translate(${gaze.x.toFixed(2)} ${(gaze.y + (1 - openness) * 4).toFixed(2)})`);
      pupilRef.current?.setAttribute("r", pupil.toFixed(2));

      // the telescope: a creep onto the eye once it notices you, and an unsteady hand throughout
      const e = reduced ? 1 : noticed ? easeInOutCubic(clamp01((t - NOTICE_AT - 0.15) / CLOSE_IN)) : 0;
      const cx = mix(START.x, LOCKED.x, e);
      const cy = mix(START.y, LOCKED.y, e);
      const zoom = mix(START.zoom, LOCKED.zoom, e);
      const steady = noticed ? 0.5 : 1; // the watcher holds his breath
      const s = scene.parentElement ? scene.parentElement.clientWidth / 100 : 6;
      const dx = reduced ? 0 : steady * (0.9 * Math.sin(t * 0.71) + 0.45 * Math.sin(t * 1.93 + 1.1) + 0.15 * Math.sin(t * 4.7 + 0.3)) * s;
      const dy = reduced ? 0 : steady * (0.7 * Math.sin(t * 0.63 + 2) + 0.4 * Math.sin(t * 2.21 + 0.4) + 0.15 * Math.sin(t * 5.3 + 1.6)) * s;
      const rot = reduced ? 0 : steady * (0.5 * Math.sin(t * 0.47 + 0.6) + 0.2 * Math.sin(t * 1.37 + 2));
      scene.style.transform =
        `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) rotate(${rot.toFixed(3)}deg) scale(${zoom.toFixed(4)}) ` +
        `translate(${(-(cx / PHOTO.width) * 100).toFixed(3)}%, ${(-(cy / PHOTO.height) * 100).toFixed(3)}%)`;

      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [live]);

  if (stage === "closed") return null;

  const pct = (n: number, of: number) => `${(n / of) * 100}%`;
  const eyeH = EYE.width * 0.6;

  return (
    <div
      className={styles.overlay}
      data-stage={stage}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-desc`}
      onClick={onClose}
    >
      <h2 id={`${id}-title`} className={styles.hidden}>
        Through the telescope
      </h2>
      <p id={`${id}-desc`} className={styles.hidden}>
        Across the yard, a row of cells. In the dark of one doorway an eye is looking about; then it
        finds you, and stares straight back.
      </p>

      <div className={styles.eyepiece} aria-hidden>
        <div className={styles.brass} />
        <div className={styles.knurl} />
        <div className={styles.lens}>
          <div
            ref={sceneRef}
            className={styles.scene}
            style={{
              width: pct(PHOTO.width, VIEW_W),
              height: pct(PHOTO.height, VIEW_W),
              transform: `translate(${-(START.x / PHOTO.width) * 100}%, ${-(START.y / PHOTO.height) * 100}%)`,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={assetUrl("/landing/panopticon.jpg")} alt="" className={styles.photo} draggable={false} />
            <svg
              className={styles.eye}
              viewBox="-50 -30 100 60"
              style={{
                left: pct(EYE.x - EYE.width / 2, PHOTO.width),
                top: pct(EYE.y - eyeH / 2, PHOTO.height),
                width: pct(EYE.width, PHOTO.width),
                height: pct(eyeH, PHOTO.height),
              }}
            >
              <defs>
                <radialGradient id={`${id}-skin`} cx="0" cy="-2" r="48" gradientUnits="userSpaceOnUse">
                  <stop offset="0" stopColor="#5e4b39" />
                  <stop offset="0.4" stopColor="#3d3024" stopOpacity="0.92" />
                  <stop offset="0.75" stopColor="#1f1812" stopOpacity="0.55" />
                  <stop offset="1" stopColor="#120e0a" stopOpacity="0" />
                </radialGradient>
                <radialGradient id={`${id}-white`} cx="0" cy="2" r="40" gradientUnits="userSpaceOnUse">
                  <stop offset="0" stopColor="#b8a98b" />
                  <stop offset="0.55" stopColor="#94836a" />
                  <stop offset="1" stopColor="#4a3c2c" />
                </radialGradient>
                <radialGradient id={`${id}-iris`} cx="0" cy="0" r="14.5" gradientUnits="userSpaceOnUse">
                  <stop offset="0" stopColor="#2b1d12" />
                  <stop offset="0.45" stopColor="#6c4e2f" />
                  <stop offset="0.8" stopColor="#8a6a43" />
                  <stop offset="1" stopColor="#2d2014" />
                </radialGradient>
                <linearGradient id={`${id}-wet`} x1="0" y1="5" x2="0" y2="12" gradientUnits="userSpaceOnUse">
                  <stop offset="0" stopColor="#fff6e0" stopOpacity="0" />
                  <stop offset="1" stopColor="#fff6e0" stopOpacity="0.55" />
                </linearGradient>
                <clipPath id={`${id}-almond`}>
                  <path ref={clipRef} d={almond(0.92)} />
                </clipPath>
                <filter id={`${id}-soft`} x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="0.95" />
                </filter>
                <filter id={`${id}-shade`} x="-20%" y="-50%" width="140%" height="200%">
                  <feGaussianBlur stdDeviation="2.4" />
                </filter>
              </defs>

              <g filter={`url(#${id}-soft)`}>
                {/* the face around it, sinking into the dark of the cell */}
                <ellipse cx="0" cy="-1" rx="50" ry="30" fill={`url(#${id}-skin)`} />
                <path ref={creaseRef} d={crease(0.92)} fill="none" stroke="#21170f" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" />
                {/* under-eye hollow */}
                <path d="M-30 13 C-14 21 14 21 30 11" fill="none" stroke="#21170f" strokeOpacity="0.35" strokeWidth="2.2" strokeLinecap="round" />

                <g clipPath={`url(#${id}-almond)`}>
                  <rect x="-50" y="-30" width="100" height="60" fill={`url(#${id}-white)`} />
                  {/* a few veins in the corners */}
                  <path d="M-36 3 C-30 1 -26 4 -21 2 M-34 5 C-29 7 -25 6 -22 8 M35 0 C30 -2 27 1 22 -1" fill="none" stroke="#8a4b33" strokeOpacity="0.35" strokeWidth="0.5" />
                  <g ref={irisRef} transform="translate(10 -2)">
                    <circle r="14.5" fill={`url(#${id}-iris)`} />
                    {STRANDS.map((s, i) => (
                      <line
                        key={i}
                        x1={s.x1}
                        y1={s.y1}
                        x2={s.x2}
                        y2={s.y2}
                        stroke={s.light ? "#c7a676" : "#1c120a"}
                        strokeOpacity={s.light ? 0.32 : 0.45}
                        strokeWidth="0.55"
                      />
                    ))}
                    <circle r="7.6" fill="none" stroke="#2a1b0f" strokeOpacity="0.5" strokeWidth="1" />
                    <circle r="14" fill="none" stroke="#1a110a" strokeWidth="1.6" />
                    <circle ref={pupilRef} r="5.6" fill="#0a0604" />
                    {/* the window's light caught on the wet cornea */}
                    <ellipse cx="-4.2" cy="-4.6" rx="2.5" ry="1.8" fill="#fffaf0" opacity="0.9" />
                    <ellipse cx="4.6" cy="4.2" rx="1" ry="0.7" fill="#fffaf0" opacity="0.45" />
                  </g>
                  {/* the upper lid's shadow on the eyeball */}
                  <path ref={shadowRef} d={upperLid(0.92)} fill="none" stroke="#1a110a" strokeOpacity="0.6" strokeWidth="9" filter={`url(#${id}-shade)`} />
                  {/* tears along the lower rim */}
                  <path d="M-38 1 C-18 9 18 9 38 -3 L38 20 L-38 20Z" fill={`url(#${id}-wet)`} />
                </g>

                <path ref={lidRef} d={upperLid(0.92)} fill="none" stroke="#140d07" strokeWidth="2.4" strokeLinecap="round" />
                <path d="M-35 5 C-18 15 18 15 35 1" fill="none" stroke="#f1e3c4" strokeOpacity="0.4" strokeWidth="0.9" />
              </g>
            </svg>
          </div>
          <div className={styles.fringe} />
          <div className={styles.grain} />
          <div className={styles.vignette} />
        </div>
      </div>

      <button ref={(el) => void (focusRef.current = el)} type="button" className={styles.close}>
        Lower the telescope
      </button>
    </div>
  );
}
