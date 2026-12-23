import { TRAITS, type AxisEstimate, type Clip, type Decision, type Reaction, type Trait } from "@/lib/types";
import { applyReaction, emptyUserModel } from "./userModel";
import { estimateAxes, normalCdf } from "./scoring";
import { TYPE_CODES } from "./personalityTypes";
import { AXES } from "./traits";

// What the results page's analysis is made of: how the estimate moved with every reel, and how sure
// it ended up. The receipt says which way someone leans; this says why, and how far to trust it.

/** One reel of the session, and what was believed right after it. */
export interface ReelEvidence {
  title: string;
  decision: Decision;
  reactionMs: number;
  scores: Record<Trait, number>;
  ranges: Record<Trait, [number, number]>;
}

/** Where everyone starts: in the middle, with a wide range. */
export const START: Pick<AxisEstimate, "scores" | "ranges"> = estimateAxes(emptyUserModel());

/** Replays a session, noting the estimate after each reel. */
export function buildEvidence(reactions: Reaction[], clipsById: Map<string, Clip>): ReelEvidence[] {
  let model = emptyUserModel();
  const out: ReelEvidence[] = [];
  for (const r of [...reactions].sort((a, b) => a.position - b.position)) {
    const clip = clipsById.get(r.clipId);
    if (!clip) continue;
    model = applyReaction(model, clip, r);
    const { scores, ranges } = estimateAxes(model);
    out.push({ title: clip.title, decision: r.decision, reactionMs: r.reactionMs, scores, ranges });
  }
  return out;
}

/** How many points reel `i` moved a letter: positive = toward the second letter (E, N, F, P). */
export function shift(reels: ReelEvidence[], i: number, trait: Trait): number {
  return reels[i].scores[trait] - (i === 0 ? START : reels[i - 1]).scores[trait];
}

/** "F +9": which letter a move of `points` favoured, and by how much. */
export function shiftLabel(trait: Trait, points: number): string {
  return `${(points > 0 ? AXES[trait].high : AXES[trait].low).letter} +${Math.abs(points)}`;
}

/** The letters reel `i` moved, biggest move first. */
export function shiftsOf(reels: ReelEvidence[], i: number): { trait: Trait; points: number }[] {
  return TRAITS.map((trait) => ({ trait, points: shift(reels, i, trait) }))
    .filter((s) => s.points !== 0)
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
}

/** The reels (by index) that moved a single letter the most. */
export function biggestClues(reels: ReelEvidence[], count: number): number[] {
  const size = (i: number) => Math.abs(shiftsOf(reels, i)[0]?.points ?? 0);
  return reels
    .map((_, i) => i)
    .filter((i) => size(i) > 0)
    .sort((a, b) => size(b) - size(a) || a - b)
    .slice(0, count);
}

/** The usual time to decide, in ms; null when it never happened. */
export function medianMs(reels: ReelEvidence[], decision: Decision): number | null {
  const times = reels.filter((r) => r.decision === decision).map((r) => r.reactionMs).sort((a, b) => a - b);
  if (times.length === 0) return null;
  const mid = times.length >> 1;
  return times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2;
}

/**
 * How likely each side of a letter is, from its score and likely range (one standard deviation each
 * way, so this works from a shared link too). Returns the chance of the second letter (E, N, F, P).
 */
export function chanceOfHigh(score: number, [low, high]: [number, number]): number {
  const sd = Math.max(1, high - score, score - low); // a range cut off at 0 or 100 is whole on its other side
  return normalCdf((score - 50) / sd);
}

/** How sure we are of the letter that was given: 0.5 (a coin flip) to 1. */
export function sureness(score: number, range: [number, number]): number {
  const p = chanceOfHigh(score, range);
  return Math.max(p, 1 - p);
}

/** All 16 types by how well they fit, best first. The chances add up to 1. */
export function typeChances({ scores, ranges }: Pick<AxisEstimate, "scores" | "ranges">): { code: string; chance: number }[] {
  const high = TRAITS.map((t) => chanceOfHigh(scores[t], ranges[t]));
  return TYPE_CODES.map((code) => ({
    code,
    chance: TRAITS.reduce((p, t, i) => p * (code[i] === AXES[t].high.letter ? high[i] : 1 - high[i]), 1),
  })).sort((a, b) => b.chance - a.chance);
}
