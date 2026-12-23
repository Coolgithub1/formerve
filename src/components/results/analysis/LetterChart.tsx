"use client";

import type { KeyboardEvent, PointerEvent } from "react";
import type { PersonalityResult, Trait } from "@/lib/types";
import { AXES, dominantPole } from "@/lib/algorithm/traits";
import { shift, START, sureness, type ReelEvidence } from "@/lib/algorithm/evidence";
import { percent } from "./Analysis";
import styles from "./analysis.module.css";

interface Props {
  trait: Trait;
  result: PersonalityResult;
  /** null when all we have is the shared link: then just the final estimate and its range. */
  reels: ReelEvidence[] | null;
  at: number | null;
  onPoint: (reel: number | null) => void;
}

/** One letter: our estimate after every reel, between its two letters, with the likely range in grey. */
export function LetterChart({ trait, result, reels, at, onPoint }: Props) {
  const { low, high } = AXES[trait];
  const score = result.scores[trait];
  const pole = dominantPole(trait, score);
  const sure = percent(sureness(score, result.ranges[trait]));
  const summary = `${pole.label} ${pole.percent}%, ${sure} sure`;
  const head = (
    <div className={styles.chartHead}>
      <span>
        {low.letter} or {high.letter}?
      </span>
      <span>{sure} sure</span>
    </div>
  );

  if (!reels) {
    const [from, to] = result.ranges[trait];
    return (
      <div>
        {head}
        <div className={styles.interval} role="img" aria-label={summary}>
          <span data-won={pole.letter === low.letter}>{low.letter}</span>
          <div>
            <i className={styles.whisker} style={{ left: `${from}%`, right: `${100 - to}%` }} />
            <i className={styles.dot} style={{ left: `${score}%`, top: "50%" }} />
          </div>
          <span data-won={pole.letter === high.letter}>{high.letter}</span>
        </div>
      </div>
    );
  }

  // the start, then one point per reel; E, N, F and P are up
  const points = [START, ...reels];
  const n = reels.length;
  const x = (i: number) => (i / n) * 100;
  const line = points.map((p, i) => `${x(i)},${100 - p.scores[trait]}`).join(" ");
  const band = [
    ...points.map((p, i) => `${x(i)},${100 - p.ranges[trait][1]}`),
    ...points.map((p, i) => `${x(i)},${100 - p.ranges[trait][0]}`).reverse(),
  ].join(" ");
  const shown = at === null ? n : at + 1;
  const moves = reels.map((_, i) => shift(reels, i, trait));
  const forHigh = moves.filter((m) => m > 0).length;
  const forLow = moves.filter((m) => m < 0).length;

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onPoint(Math.min(n, Math.max(1, Math.round(((e.clientX - r.left) / r.width) * n))) - 1);
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    onPoint(Math.min(n - 1, Math.max(0, (at ?? n - 1) + step)));
  };

  return (
    <div>
      {head}
      <div className={styles.chart}>
        <div className={styles.axis} aria-hidden>
          <span data-won={pole.letter === high.letter}>{high.letter}</span>
          <span data-won={pole.letter === low.letter}>{low.letter}</span>
        </div>
        <div
          className={styles.plot}
          role="slider"
          tabIndex={0}
          aria-label={`${low.letter} or ${high.letter}, reel by reel. ${summary}`}
          aria-valuemin={1}
          aria-valuemax={n}
          aria-valuenow={shown}
          aria-valuetext={`Reel ${shown}: ${dominantPole(trait, points[shown].scores[trait]).label} ${dominantPole(trait, points[shown].scores[trait]).percent}%`}
          onPointerMove={point}
          onPointerDown={point}
          onPointerLeave={(e) => e.pointerType === "mouse" && onPoint(null)} // a finger lifting off keeps its reel
          onKeyDown={key}
          onBlur={() => onPoint(null)}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <polygon points={band} className={styles.band} />
            <line x1="0" x2="100" y1="50" y2="50" className={styles.middle} />
            {at !== null && <line x1={x(shown)} x2={x(shown)} y1="0" y2="100" className={styles.cross} />}
            <polyline points={line} className={styles.line} />
          </svg>
          <i className={styles.dot} style={{ left: `${x(shown)}%`, top: `${100 - points[shown].scores[trait]}%` }} />
        </div>
      </div>
      <p className={styles.tally}>
        {at === null
          ? `${forHigh} for ${high.letter}, ${forLow} for ${low.letter}`
          : `${dominantPole(trait, points[shown].scores[trait]).label} ${dominantPole(trait, points[shown].scores[trait]).percent}%`}
      </p>
    </div>
  );
}
