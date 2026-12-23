"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { sound } from "@/lib/sound";
import { PHONE } from "@/hooks/useScrollOn";
import { SpeechBubble } from "@/components/tower/SpeechBubble";
import { typeOut, type TypedText } from "@/components/tower/typing";
import { Watcher } from "./Watcher";
import { commentator, type Scroll } from "./lines";
import { choosePerch, floorSpots, phoneSpots, type Obstacle, type Perch, type Sizes, type Spot } from "./perches";
import art from "./art.json";
import styles from "./buddy.module.css";

// The watcher from the tower, pocket-sized, keeping you company while you scroll. Every like or
// dislike sends him hopping somewhere new, mustache twirling, babbling a comment on how you did it.
// He is only decoration: clicks go through him, and he keeps off the reel where there's room. On
// phones the reel is the whole screen, so he's bigger and leaps about right in front of it.

const HOP = 0.62; // seconds
const WEE = [0.14, 0.21, 0.28, 0.35]; // the little "wheee" on the way up
const STAY = 1.7; // how long the bubble stays once he's done
const GREETING = "Go on, then. Give it a flick!";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const hump = (t: number, from: number, to: number) => (t <= from || t >= to ? 0 : Math.sin(Math.PI * ((t - from) / (to - from))));
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);

/** One hop and what he says when he lands. */
type Act = {
  start: number;
  from: Spot;
  perch: Perch;
  /** A somersault instead of a lean. */
  flip: boolean;
  /** How high he goes, in his own heights. */
  leap: number;
  text: TypedText;
  voiced: number;
  wees: number;
  shown: boolean;
};
type Bubble = { key: number; text: TypedText; perch: Perch; leaving: boolean };

function measure(): Sizes {
  const view = { width: window.innerWidth, height: window.innerHeight };
  const phone = window.matchMedia(PHONE).matches;
  const height = Math.round(phone ? Math.min(150, view.height * 0.2, view.width * 0.38) : Math.min(240, Math.max(92, Math.min(view.height * 0.19, view.width * 0.24))));
  const width = height * art.aspect;
  const bubbleWidth = Math.round(phone ? Math.min(180, view.width * 0.45) : Math.min(310, Math.max(172, height * 1.45)));
  return {
    view,
    body: { width, height },
    bubble: { width: bubbleWidth, height: bubbleWidth * 0.75 },
    tail: { up: height * (1 - art.mouth.y) - height * 0.02, out: height * 0.13 },
  };
}

/** What's on the page: things to stand on and things to keep clear of. */
function survey(sizes: Sizes): { spots: Spot[]; obstacles: Obstacle[] } {
  const shown = (selector: string) =>
    [...document.querySelectorAll<HTMLElement>(selector)].map((el) => ({ el, r: el.getBoundingClientRect() })).filter(({ r }) => r.width > 2);
  const perches = shown("[data-perch]");
  const phone = window.matchMedia(PHONE).matches;
  const spots = phone ? phoneSpots(sizes, Math.min(sizes.view.height, ...perches.map(({ r }) => r.top))) : floorSpots(sizes);
  for (const { el, r } of perches)
    if (el.dataset.perch === "panel") spots.push({ x: r.left + r.width * 0.25, y: r.top + 4 }, { x: r.left + r.width * 0.75, y: r.top + 4 });
    else spots.push({ x: r.left + r.width / 2, y: r.top + 3 });
  const obstacles = [
    ...shown("[data-keep-clear]").map(({ r }) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, weight: 1 })),
    ...perches.map(({ el, r }) => ({ left: r.left, top: r.top + 6, right: r.right, bottom: r.bottom, weight: el.dataset.perch === "button" ? 8 : 0.5 })),
  ];
  return { spots, obstacles };
}

export function ScrollBuddy({
  scrolls,
  ready,
  quiet,
  layout,
}: {
  /** Every like and dislike so far; a new one sets him off. */
  scrolls: Scroll[];
  /** The first reel is up: he drops in. */
  ready: boolean;
  /** No babble (the sound is off). */
  quiet: boolean;
  /** Changes when things on the page move, so he isn't left standing on air. */
  layout: unknown;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const mustacheRef = useRef<HTMLDivElement>(null);
  const sizesRef = useRef<Sizes | null>(null);
  const actRef = useRef<Act | null>(null);
  const atRef = useRef<Spot | null>(null);
  const frameRef = useRef(0);
  const hopsRef = useRef(0);
  const sayRef = useRef<ReturnType<typeof commentator> | null>(null);
  const quietRef = useRef(quiet);
  const [bubble, setBubble] = useState<Bubble | null>(null);

  useEffect(() => {
    quietRef.current = quiet;
  }, [quiet]);

  /** Puts him down with his feet at `at`. */
  const pose = useCallback((at: Spot, turn = 0, sx = 1, sy = 1) => {
    const el = bodyRef.current;
    const sizes = sizesRef.current;
    if (!el || !sizes) return;
    const { width, height } = sizes.body;
    atRef.current = at;
    el.style.width = `${width}px`;
    el.style.height = `${height}px`;
    el.style.visibility = "visible";
    // turns about his middle, squashes against the floor
    el.style.transform = `translate(${at.x - width / 2}px, ${at.y - height}px) translateY(${-height / 2}px) rotate(${turn}deg) translateY(${height / 2}px) scale(${sx}, ${sy})`;
  }, []);

  /** His mustache: a turn of the whole thing, and its tips flapping up. */
  const twirl = useCallback((turn: number, flap: number, lift = 0) => {
    const el = mustacheRef.current;
    if (!el) return;
    el.style.transform = `translateY(${-lift * 100}%) rotate(${turn}deg)`;
    const [left, right] = el.children as unknown as HTMLElement[];
    left.style.transform = `rotate(${flap}deg)`;
    right.style.transform = `rotate(${-flap}deg)`;
  }, []);

  const tick = useCallback(() => {
    const act = actRef.current;
    const sizes = sizesRef.current;
    if (!act || !sizes) return;
    const t = (performance.now() - act.start) / 1000;
    const { from, perch, text } = act;
    const { height } = sizes.body;
    const talk = t - HOP;

    if (talk < 0) {
      // crouch, leap, land
      const crouch = hump(t, 0, HOP * 0.2);
      const air = clamp01((t / HOP - 0.13) / 0.87);
      const e = air * 0.75 + easeInOut(air) * 0.25;
      const far = Math.hypot(perch.x - from.x, perch.y - from.y);
      const arc = (height * act.leap + far * 0.13) * 4 * air * (1 - air);
      const side = Math.sign(perch.x - from.x) || 1;
      const turn = act.flip ? side * 360 * easeInOut(air) : side * 16 * Math.sin(Math.PI * 2 * air);
      const stretch = hump(air, 0, 1);
      pose({ x: from.x + (perch.x - from.x) * e, y: from.y + (perch.y - from.y) * e - arc }, turn, 1 + 0.16 * crouch - 0.07 * stretch, 1 - 0.2 * crouch + 0.09 * stretch);
      // like a propeller
      twirl(side * 360 * easeInOut(air), 16 * stretch);
      while (act.wees < WEE.length && t >= WEE[act.wees]) {
        if (!quietRef.current) sound.blip(act.wees ? "e" : "w", { pitch: 1.15 + 0.16 * act.wees });
        act.wees++;
      }
    } else {
      if (!act.shown) {
        act.shown = true;
        if (!quietRef.current) sound.click();
        setBubble({ key: act.start, text, perch, leaving: false });
      }
      // a squash as he lands, then a bounce on each word
      const squash = hump(talk, 0, 0.2) - 0.45 * hump(talk, 0.2, 0.36);
      const beat = text.beats.reduce((sum, b) => sum + hump(talk, b, b + 0.24), 0);
      const talking = talk < text.duration ? 1 : 0;
      pose({ x: perch.x, y: perch.y - height * 0.045 * Math.min(1, beat) }, talking * 2.6 * Math.sin(talk * 13), 1 + 0.2 * squash, 1 - 0.22 * squash + 0.02 * beat);
      // the tips flap with the words; a last flourish when he's done
      const flourish = talk - text.duration - 0.12;
      const spin = easeInOut(clamp01(flourish / 0.45)) * 360;
      twirl(talking * 5 * Math.sin(talk * 27) + (spin < 360 ? spin : 0), 24 * Math.min(1, beat) + 14 * hump(flourish, 0, 0.5), 0.1 * Math.min(1, beat));
      while (act.voiced < text.letters.length && talk >= text.letters[act.voiced].at) {
        const { ch, question } = text.letters[act.voiced++];
        if (!quietRef.current) sound.blip(ch, { question });
      }
      if (talk > text.duration + STAY) {
        pose(perch);
        twirl(0, 0);
        actRef.current = null;
        setBubble((b) => b && { ...b, leaving: true });
        return;
      }
    }
    frameRef.current = requestAnimationFrame(tick);
  }, [pose, twirl]);

  const hop = useCallback(
    (line: string, from?: Spot) => {
      const sizes = (sizesRef.current = measure());
      const { spots, obstacles } = survey(sizes);
      const start = from ?? atRef.current ?? { x: sizes.view.width / 2, y: -20 };
      const perch = choosePerch(spots, obstacles, sizes, atRef.current);
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const text = typeOut(line);
      cancelAnimationFrame(frameRef.current);
      hopsRef.current++;
      setBubble(null);
      if (still) {
        // no hopping about: he's just somewhere else, with something to say
        const now = performance.now();
        pose(perch);
        setBubble({ key: now, text, perch, leaving: false });
        actRef.current = null;
        return;
      }
      actRef.current = { start: performance.now(), from: start, perch, flip: hopsRef.current % 4 === 0, leap: window.matchMedia(PHONE).matches ? 1.9 : 0.75, text, voiced: 0, wees: 0, shown: false };
      frameRef.current = requestAnimationFrame(tick);
    },
    [pose, tick],
  );

  // he drops in from above with the first reel
  const greetedRef = useRef(false);
  useEffect(() => {
    if (!ready || greetedRef.current) return;
    greetedRef.current = true;
    hop(GREETING);
  }, [ready, hop]);

  // and is off again at every scroll
  const heardRef = useRef(0);
  useEffect(() => {
    if (scrolls.length > heardRef.current) hop((sayRef.current ??= commentator())(scrolls, window.matchMedia(PHONE).matches));
    heardRef.current = scrolls.length;
  }, [scrolls, hop]);

  // when the page moves under him, he finds his feet again
  const settle = useCallback(() => {
    if (!atRef.current) return;
    cancelAnimationFrame(frameRef.current);
    actRef.current = null;
    setBubble(null);
    const sizes = (sizesRef.current = measure());
    const { spots, obstacles } = survey(sizes);
    pose(choosePerch(spots, obstacles, sizes, null));
    twirl(0, 0);
  }, [pose, twirl]);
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

  useEffect(
    () => () => {
      cancelAnimationFrame(frameRef.current);
    },
    [],
  );

  return (
    <div className={styles.stage} aria-hidden>
      <div ref={bodyRef} className={styles.body} style={{ visibility: "hidden" }}>
        <Watcher mustache={mustacheRef} />
      </div>
      {bubble && (
        <div
          key={bubble.key}
          className={styles.bubble}
          style={{
            left: bubble.perch.bubble.left,
            top: bubble.perch.bubble.top,
            width: bubble.perch.bubble.right - bubble.perch.bubble.left,
            height: bubble.perch.bubble.bottom - bubble.perch.bubble.top,
          }}
        >
          <SpeechBubble
            tokens={bubble.text.tokens}
            tip={{ x: bubble.perch.flip ? 1 - 18 / 400 : 18 / 400, y: 292 / 300 }}
            width={1}
            fontSize={bubble.text.fontSize}
            leaving={bubble.leaving}
            flip={bubble.perch.flip}
          />
        </div>
      )}
    </div>
  );
}
