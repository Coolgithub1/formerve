"use client";

import { useEffect, useState } from "react";
import { TRAITS, type GenderEstimate, type PersonalityResult } from "@/lib/types";
import { AXES, dominantPole } from "@/lib/algorithm/traits";
import { isBorderline } from "@/lib/algorithm/scoring";
import { StatRow } from "@/components/receipt/StatRow";

// The receipt's score rows again, with what doesn't fit on it: a bracket for the likely range, and
// a note on letters that could flip. The ink runs in from an empty bar.
export function TraitChart({ result }: { result: PersonalityResult }) {
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setRevealed(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <ul className="flex flex-col gap-6 text-lg">
      {TRAITS.map((trait, i) => {
        const axis = AXES[trait];
        const score = result.scores[trait];
        const pole = dominantPole(trait, score);
        return (
          <li key={trait}>
            <StatRow
              label={pole.label}
              value={
                <>
                  {isBorderline(result.ranges[trait]) && <Note>Could flip</Note>}
                  {pole.percent}%
                </>
              }
              low={axis.low.letter}
              high={axis.high.letter}
              score={revealed ? score : null}
              range={result.ranges[trait]}
              delayMs={i * 90}
            />
          </li>
        );
      })}
      {result.gender && <GenderScale gender={result.gender} revealed={revealed} />}
    </ul>
  );
}

function Note({ children }: { children: string }) {
  return <span className="mr-3 border border-ink px-1.5 text-[0.7em]">{children}</span>;
}

// Shown under the four letters but not part of the type: which way the likes leaned, guy to girl.
function GenderScale({ gender, revealed }: { gender: GenderEstimate; revealed: boolean }) {
  const { score, range } = gender;
  const label = score === 50 ? "No lean" : score > 50 ? "Leans girl" : "Leans guy";
  return (
    <li>
      <StatRow
        label={label}
        value={
          <>
            {isBorderline(range) && <Note>Not sure</Note>}
            {Math.max(score, 100 - score)}%
          </>
        }
        low="Guy"
        high="Girl"
        score={revealed ? score : null}
        range={range}
        delayMs={360}
      />
      <p className="mt-4 text-base leading-tight">Guessed from which kinds of reels you liked. Not part of your four letters.</p>
    </li>
  );
}
