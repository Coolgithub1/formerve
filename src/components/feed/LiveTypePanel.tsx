"use client";

import type { ReactNode } from "react";
import { TRAITS, type Trait } from "@/lib/types";
import { AXES, dominantPole } from "@/lib/algorithm/traits";
import { StatRow } from "@/components/receipt/StatRow";
import { Strip } from "@/components/receipt/Strip";
import type { LiveEstimate } from "@/hooks/useFeedSession";

interface Props {
  live: LiveEstimate | null;
  /** Changes on every new reel, so the change tags replay their animation. */
  position: number;
  onHide: () => void;
  /** Width classes; defaults to the narrow side-panel width. */
  className?: string;
}

/** Letter the axis moved toward and by how many points, e.g. { letter: "E", points: 8 }. */
function axisChange(live: LiveEstimate, trait: Trait) {
  if (!live.previous) return null;
  const delta = live.estimate.scores[trait] - live.previous.scores[trait];
  if (delta === 0) return null;
  return { letter: delta > 0 ? AXES[trait].high.letter : AXES[trait].low.letter, points: Math.abs(delta) };
}

// Your receipt, still printing: it sits beside the reel and updates after every like/dislike, with the
// type so far, one bar per axis, and a tag showing which way the last reaction pushed each axis.
export function LiveTypePanel({ live, position, onHide, className }: Props) {
  // "?" until an axis has moved off the midpoint, so we don't claim letters we have no evidence for.
  const code = live
    ? TRAITS.map((t) => {
        const score = live.estimate.scores[t];
        return score === 50 ? "?" : score > 50 ? AXES[t].high.letter : AXES[t].low.letter;
      }).join("")
    : null;
  const started = Boolean(live?.previous);

  return (
    <aside className={className ?? "w-72"} data-keep-clear="panel">
      <Strip>
        <p className="text-center text-xl leading-[1.05]">
          Your profile is
          <br />
          being generated…
        </p>
        <p className="mt-2 text-center text-5xl leading-none">{started && code ? code : "????"}</p>

        <ul className="mt-4 flex flex-col gap-3">
          {TRAITS.map((trait) => {
            const axis = AXES[trait];
            const score = live?.estimate.scores[trait] ?? 50;
            const change = live && axisChange(live, trait);
            const pole = dominantPole(trait, score);
            return (
              <li key={trait}>
                <StatRow
                  label={score === 50 ? axis.name : pole.label}
                  value={<Change key={position} change={change && `${change.letter} +${change.points}`}>{score === 50 ? "??" : `${pole.percent}%`}</Change>}
                  low={axis.low.letter}
                  high={axis.high.letter}
                  score={score === 50 ? null : score}
                />
              </li>
            );
          })}
          <GenderRow live={live} position={position} />
        </ul>

        <p className="mt-4 min-h-10 text-center text-base leading-tight">
          {live?.lastReaction ? (
            <>
              {live.lastReaction.decision === "like" ? "Liked" : "Disliked"} &ldquo;{live.lastReaction.title}&rdquo;
            </>
          ) : (
            "Like or dislike reels to start building your type."
          )}
        </p>
        <button type="button" onClick={onHide} className="mx-auto mt-2 block cursor-pointer text-base underline hover:no-underline">
          Hide
        </button>
      </Strip>
    </aside>
  );
}

/** A percentage, with the last reaction's push stamped before it for a moment. */
function Change({ change, children }: { change: string | null; children: ReactNode }) {
  return (
    <>
      {change && <span className="live-change mr-2 bg-ink px-1 text-[0.75em] text-sheet">{change}</span>}
      {children}
    </>
  );
}

// Separate from the four letters: which way the viewer's likes lean, guy (left) to girl (right).
function GenderRow({ live, position }: { live: LiveEstimate | null; position: number }) {
  const score = live?.estimate.gender?.score ?? 50;
  const prev = live?.previous?.gender?.score;
  const delta = prev === undefined ? 0 : score - prev;
  return (
    <li>
      <StatRow
        label="Gender lean"
        value={
          <Change key={position} change={delta === 0 ? null : `${delta > 0 ? "Girl" : "Guy"} +${Math.abs(delta)}`}>
            {score === 50 ? "??" : `${Math.max(score, 100 - score)}%`}
          </Change>
        }
        low="Guy"
        high="Girl"
        score={score === 50 ? null : score}
      />
    </li>
  );
}
