"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { sound } from "@/lib/sound";
import { PHONE } from "@/hooks/useScrollOn";
import { SpeechBubble } from "@/components/tower/SpeechBubble";
import { HER_PACE, mouthAt, typeOut, type TypedText } from "@/components/tower/typing";
import type { Who } from "@/components/tower/script";
import { Watcher } from "./Watcher";
import { Lady } from "./Lady";
import { seatAt, type Obstacle, type Seat, type Sizes, type Spot } from "./seats";
import tomArt from "./art.json";
import ladyArt from "./lady.json";
import styles from "./buddy.module.css";

// One of the two thumbs, pocket-sized, sitting on their button: Tom on like, the lady on dislike (on
// phones, on the sign that says how to dislike). When it's their turn they leap off the seat, land
// back on it and babble their line. Only decoration: clicks go through them.

const HOP = 0.62; // seconds
const WEE = [0.14, 0.21, 0.28, 0.35]; // the little "wheee" on the way up
const STAY = 1.7; // how long the bubble stays once they're done
const ART = { good: tomArt, bad: ladyArt };
const DECISION = { good: "like", bad: "dislike" };

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const hump = (t: number, from: number, to: number) => (t <= from || t >= to ? 0 : Math.sin(Math.PI * ((t - from) / (to - from))));
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);

/** What they do next: leap, then say `line` (or just sit down, without one). A new `n` starts it. */
export type Turn = { n: number; line: string | null };

/** One leap and what they say when they land. */
type Act = {
  start: number;
  from: Spot;
  seat: Seat;
  /** A somersault. */
  flip: boolean;
  /** How high, in their own heights. */
  leap: number;
  text: TypedText | null;
  voiced: number;
  /** Their line, if it was recorded (otherwise they chirp it). */
  recorded: string | null;
  wees: number;
  shown: boolean;
};
type Bubble = { key: number; text: TypedText; seat: Seat; leaving: boolean };

/** How big they are, and where their seat is on the page right now. */
function find(who: Who): { sizes: Sizes; seat: Seat } | null {
  const shown = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 2);
  // on phones there's an invisible dislike button too, for screen readers; the sign comes after it
  const button = shown(`[data-seat="${DECISION[who]}"]`).at(-1);
  if (!button) return null;
  const art = ART[who];
  const view = { width: window.innerWidth, height: window.innerHeight };
  const phone = window.matchMedia(PHONE).matches;
  const height = Math.round(phone ? Math.min(124, view.height * 0.17) : Math.min(240, Math.max(92, Math.min(view.height * 0.19, view.width * 0.24))));
  const width = Math.round(phone ? Math.min(180, view.width * 0.45) : Math.min(310, Math.max(172, height * 1.45)));
  const sizes = {
    view,
    body: { width: height * art.aspect, height },
    bubble: { width, height: width * 0.75 },
    // on phones he sits right beside her, so her bubble goes over his head
    tail: { up: phone && who === "bad" ? height * 1.03 : height * (1 - art.mouth.y) - height * 0.02, out: height * 0.13 },
  };
  const obstacles: Obstacle[] = [
    ...shown('[data-keep-clear="reel"]').map((r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, weight: 1 })),
    ...shown('[data-keep-clear="panel"]').map((r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, weight: 0.5 })),
  ];
  return { sizes, seat: seatAt({ x: button.left + button.width / 2, y: button.top + 3 }, obstacles, sizes) };
}

export function Sitter({ who, turn, hushed, quiet, layout }: { who: Who; turn: Turn | null; /** The other one is talking. */ hushed: boolean; quiet: boolean; /** Changes when things on the page move. */ layout: unknown }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const mustacheRef = useRef<HTMLDivElement>(null);
  const mouthRef = useRef<HTMLImageElement>(null);
  const sizesRef = useRef<Sizes | null>(null);
  const actRef = useRef<Act | null>(null);
  const seatedRef = useRef(false);
  const frameRef = useRef(0);
  const quietRef = useRef(quiet);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const hers = who === "bad";

  useEffect(() => {
    quietRef.current = quiet;
  }, [quiet]);

  /** Puts them down at `at`. */
  const pose = useCallback((at: Spot, turned = 0, sx = 1, sy = 1) => {
    const el = bodyRef.current;
    const sizes = sizesRef.current;
    if (!el || !sizes) return;
    const { width, height } = sizes.body;
    el.style.width = `${width}px`;
    el.style.height = `${height}px`;
    el.style.visibility = "visible";
    // turns about the middle, squashes against the seat
    el.style.transform = `translate(${at.x - width / 2}px, ${at.y - height}px) translateY(${-height / 2}px) rotate(${turned}deg) translateY(${height / 2}px) scale(${sx}, ${sy})`;
  }, []);

  /** His mustache: a turn of the whole thing, and its tips flapping up. */
  const twirl = useCallback((turned: number, flap: number, lift = 0) => {
    const el = mustacheRef.current;
    if (!el) return;
    el.style.transform = `translateY(${-lift * 100}%) rotate(${turned}deg)`;
    const [left, right] = el.children as unknown as HTMLElement[];
    left.style.transform = `rotate(${flap}deg)`;
    right.style.transform = `rotate(${-flap}deg)`;
  }, []);

  /** Her mouth, from shut (0) to open (1). */
  const open = useCallback((much: number) => {
    const el = mouthRef.current;
    if (!el) return;
    el.style.opacity = `${clamp01((much - 0.1) * 2.5)}`;
    el.style.transform = `scaleY(${0.85 + 0.4 * much})`;
  }, []);

  /** Sits still, wherever the seat is now. */
  const settle = useCallback(() => {
    cancelAnimationFrame(frameRef.current);
    if (actRef.current?.recorded) sound.hush();
    actRef.current = null;
    setBubble(null);
    const found = seatedRef.current && find(who);
    if (!found) return;
    sizesRef.current = found.sizes;
    pose(found.seat);
    twirl(0, 0);
    open(0);
  }, [who, pose, twirl, open]);

  const tick = useCallback(() => {
    const act = actRef.current;
    const sizes = sizesRef.current;
    if (!act || !sizes) return;
    const t = (performance.now() - act.start) / 1000;
    const { from, seat, text } = act;
    const { height } = sizes.body;
    const talk = t - HOP;

    if (talk < 0) {
      // crouch, leap, land
      const crouch = hump(t, 0, HOP * 0.2);
      const air = clamp01((t / HOP - 0.13) / 0.87);
      const e = air * 0.75 + easeInOut(air) * 0.25;
      const arc = height * act.leap * 4 * air * (1 - air);
      const side = hers ? -1 : 1;
      const turned = act.flip ? side * 360 * easeInOut(air) : side * 12 * Math.sin(Math.PI * 2 * air);
      const stretch = hump(air, 0, 1);
      pose({ x: from.x + (seat.x - from.x) * e, y: from.y + (seat.y - from.y) * e - arc }, turned, 1 + 0.16 * crouch - 0.07 * stretch, 1 - 0.2 * crouch + 0.09 * stretch);
      // his goes like a propeller; hers falls open
      twirl(side * 360 * easeInOut(air), 16 * stretch);
      open(stretch);
      while (act.wees < WEE.length && t >= WEE[act.wees]) {
        if (!quietRef.current) sound.blip(act.wees ? "e" : "w", { pitch: 1.15 + 0.16 * act.wees, squeaky: hers });
        act.wees++;
      }
    } else {
      if (!act.shown) {
        act.shown = true;
        if (!quietRef.current) sound.click();
        if (act.recorded && !quietRef.current) sound.speak(act.recorded);
        if (text) setBubble({ key: act.start, text, seat, leaving: false });
      }
      const beats = text?.beats ?? [];
      const duration = text?.duration ?? 0.4;
      // a squash as they land, then a bounce on each word
      const squash = hump(talk, 0, 0.2) - 0.45 * hump(talk, 0.2, 0.36);
      const beat = beats.reduce((sum, b) => sum + hump(talk, b, b + 0.24), 0);
      const talking = text && talk < duration ? 1 : 0;
      pose({ x: seat.x, y: seat.y - height * 0.045 * Math.min(1, beat) }, talking * 2.6 * Math.sin(talk * 13), 1 + 0.2 * squash, 1 - 0.22 * squash + 0.02 * beat);
      // the tips flap with the words; a last flourish when he's done
      const flourish = talk - duration - 0.12;
      const spin = easeInOut(clamp01(flourish / 0.45)) * 360;
      twirl(talking * 5 * Math.sin(talk * 27) + (spin < 360 ? spin : 0), 24 * Math.min(1, beat) + 14 * hump(flourish, 0, 0.5), 0.1 * Math.min(1, beat));
      open(text ? mouthAt(talk, text.letters) : 0);
      while (text && act.voiced < text.letters.length && talk >= text.letters[act.voiced].at) {
        const { ch, question } = text.letters[act.voiced++];
        if (!quietRef.current && !act.recorded) sound.blip(ch, { question, squeaky: hers });
      }
      if (talk > duration + STAY) {
        pose(seat);
        twirl(0, 0);
        open(0);
        actRef.current = null;
        setBubble((b) => b && { ...b, leaving: true });
        return;
      }
    }
    frameRef.current = requestAnimationFrame(tick);
  }, [hers, pose, twirl, open]);

  const doneRef = useRef(0);
  useEffect(() => {
    if (!turn || turn.n === doneRef.current) return;
    const found = find(who);
    if (!found) return;
    doneRef.current = turn.n;
    const { sizes, seat } = found;
    sizesRef.current = sizes;
    const voice = turn.line === null ? undefined : sound.voiceLength(turn.line);
    const text = turn.line === null ? null : typeOut(turn.line, { pace: hers ? HER_PACE : 1, voice });
    if (actRef.current?.recorded) sound.hush();
    cancelAnimationFrame(frameRef.current);
    setBubble(null);
    const first = !seatedRef.current;
    seatedRef.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // no leaping about, just something to say
      pose(seat);
      if (text) setBubble({ key: performance.now(), text, seat, leaving: false });
      return;
    }
    // the first time, they drop in from above
    const from = first ? { x: seat.x, y: -20 } : seat;
    actRef.current = { start: performance.now(), from, seat, flip: !first && turn.n % 3 === 0, leap: first ? 0 : window.matchMedia(PHONE).matches ? 0.8 : 0.55, text, voiced: 0, recorded: voice === undefined ? null : turn.line, wees: 0, shown: false };
    frameRef.current = requestAnimationFrame(tick);
  }, [turn, who, hers, pose, tick]);

  // one at a time: while the other one talks, this one sits and listens
  useEffect(() => {
    if (hushed) settle();
  }, [hushed, settle]);

  // when the page moves under them, so do they
  useEffect(() => {
    window.addEventListener("resize", settle);
    return () => window.removeEventListener("resize", settle);
  }, [settle]);
  const layoutRef = useRef(layout);
  useLayoutEffect(() => {
    if (layoutRef.current === layout) return;
    layoutRef.current = layout;
    settle();
  }, [layout, settle]);

  useEffect(() => () => cancelAnimationFrame(frameRef.current), []);

  return (
    <>
      <div ref={bodyRef} className={styles.body} style={{ visibility: "hidden" }}>
        {hers ? <Lady mouth={mouthRef} /> : <Watcher mustache={mustacheRef} />}
      </div>
      {bubble && (
        <div
          key={bubble.key}
          className={styles.bubble}
          style={{
            left: bubble.seat.bubble.left,
            top: bubble.seat.bubble.top,
            width: bubble.seat.bubble.right - bubble.seat.bubble.left,
            height: bubble.seat.bubble.bottom - bubble.seat.bubble.top,
          }}
        >
          <SpeechBubble
            tokens={bubble.text.tokens}
            tip={{ x: bubble.seat.flip ? 1 - 18 / 400 : 18 / 400, y: 292 / 300 }}
            width={1}
            fontSize={bubble.text.fontSize}
            leaving={bubble.leaving}
            flip={bubble.seat.flip}
          />
        </div>
      )}
    </>
  );
}
