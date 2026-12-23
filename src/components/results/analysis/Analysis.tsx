"use client";

import { useEffect, useState, type ReactNode } from "react";
import { TRAITS, type PersonalityResult } from "@/lib/types";
import { biggestClues, medianMs, shiftLabel, shiftsOf, sureness, typeChances, type ReelEvidence } from "@/lib/algorithm/evidence";
import { loadEvidence } from "@/lib/ownEvidence";
import { LetterChart } from "./LetterChart";
import styles from "./analysis.module.css";

// The lab report beside the receipt. The receipt already prints the verdict and its percentages, so
// nothing here repeats them: this is how sure we are, how each letter settled, and which reels did it.

const CLUES = 5;

export const percent = (p: number) => `${Math.min(99, Math.round(p * 100))}%`; // never claims to be certain

function seconds(ms: number | null): string {
  if (ms === null) return "–";
  if (ms < 9950) return `${(ms / 1000).toFixed(1)}s`;
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

export function Analysis({ result, query }: { result: PersonalityResult; query: string }) {
  // read after mount: it lives in this tab's storage, which the prerendered page doesn't have
  const [reels, setReels] = useState<ReelEvidence[] | null>(null);
  useEffect(() => setReels(loadEvidence(query)), [query]);
  /** The reel being pointed at, on all four charts at once. */
  const [at, setAt] = useState<number | null>(null);

  const types = typeChances(result).slice(0, 4);
  const shakiest = TRAITS.map((t) => sureness(result.scores[t], result.ranges[t])).reduce((a, b) => Math.min(a, b));

  return (
    <div className="flex flex-col gap-9">
      <header>
        <h2 className="text-4xl leading-none">The analysis</h2>
        <p className="mt-2 text-lg leading-tight">The receipt says which way you lean. This is how sure we are, and why.</p>
        <dl className={styles.tiles}>
          <Tile label="Reels">{result.total}</Tile>
          <Tile label="Liked">{result.total ? Math.round((result.liked / result.total) * 100) : 0}%</Tile>
          {reels && <Tile label="Like in">{seconds(medianMs(reels, "like"))}</Tile>}
          {reels && <Tile label="Dislike in">{seconds(medianMs(reels, "dislike"))}</Tile>}
        </dl>
      </header>

      <Part title={reels ? "How each letter settled" : "How sure we are"}>
        {/* both texts share one spot, so the charts don't jump when a reel is pointed at */}
        <div className={styles.readout} aria-live="polite">
          <p data-hidden={at !== null}>
            {reels
              ? "Our estimate after every reel, left to right, with its likely range in grey. Underneath: how many reels pointed each way. Touch a chart to see any reel."
              : "The dot is our estimate and the line is its likely range. Crossing the middle means that letter could flip."}
          </p>
          {reels && at !== null && <p>{`Reel ${at + 1}: ${reels[at].decision}d “${reels[at].title}” after ${seconds(reels[at].reactionMs)}.`}</p>}
        </div>
        <div className={styles.charts}>
          {TRAITS.map((trait) => (
            <LetterChart key={trait} trait={trait} result={result} reels={reels} at={at} onPoint={setAt} />
          ))}
        </div>
      </Part>

      {reels && (
        <Part title="Biggest clues">
          <ol className={styles.clues}>
            {biggestClues(reels, CLUES).map((i) => (
              <li key={i}>
                <Reaction reel={reels[i]} />
                <span className="flex-1">{reels[i].title}</span>
                <span className="text-right whitespace-nowrap">
                  {shiftsOf(reels, i)
                    .slice(0, 2)
                    .map((s) => shiftLabel(s.trait, s.points))
                    .join(", ")}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-base leading-tight">The reels that moved a letter furthest, in points out of 100.</p>
        </Part>
      )}

      <Part title="Closest types">
        <ul className={styles.types}>
          {types.map(({ code, chance }) => (
            <li key={code}>
              <span>{code}</span>
              <span className={styles.chance}>
                <span style={{ width: `${(chance / types[0].chance) * 100}%` }} />
              </span>
              <span className="text-right">{percent(chance)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-base leading-tight">
          The chance that all four letters are right.{" "}
          {shakiest < 0.75 ? `Your least certain letter is only ${percent(shakiest)} sure, so another go could change it.` : "Every letter leans clearly, so another go should land close by."}
        </p>
      </Part>

      {result.gender && (
        <Part title="Side finding">
          <p className="text-lg leading-tight">
            {result.gender.score === 50
              ? "Your likes leaned neither guy nor girl."
              : `Your likes leaned ${result.gender.score > 50 ? "girl" : "guy"}, and we're ${percent(sureness(result.gender.score, result.gender.range))} sure of that. It isn't part of your type.`}
          </p>
        </Part>
      )}

      {reels && (
        <details className={styles.all}>
          <summary>See all {reels.length} reels</summary>
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th scope="col">No.</th>
                  <th scope="col">Reel</th>
                  <th scope="col">Time</th>
                  <th scope="col">Moved</th>
                </tr>
              </thead>
              <tbody>
                {reels.map((reel, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>
                      <Reaction reel={reel} /> {reel.title}
                    </td>
                    <td>{seconds(reel.reactionMs)}</td>
                    <td>
                      {shiftsOf(reels, i)
                        .map((s) => shiftLabel(s.trait, s.points))
                        .join(", ") || "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

function Tile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 border-b-2 border-ink pb-1 text-2xl leading-none">{title}</h3>
      {children}
    </section>
  );
}

function Reaction({ reel }: { reel: ReelEvidence }) {
  return (
    <span className={styles.reaction} data-liked={reel.decision === "like"} role="img" aria-label={reel.decision === "like" ? "Liked" : "Disliked"}>
      {reel.decision === "like" ? "♥" : "✕"}
    </span>
  );
}
