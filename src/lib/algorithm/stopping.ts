import { TRAITS, type UserModel } from "@/lib/types";
import { CONFIDENCE_TARGET, MAX_REELS, MIN_REELS, SETTLED_SD } from "@/lib/config";
import { letterConfidence } from "./scoring";
import { PRIOR_VARIANCE } from "./userModel";

export type StopReason = "confident" | "max-reels";

export interface StopRule {
  /** A letter is settled once it is at least this sure... */
  target: number;
  /** ...or once its estimate is this precise (standard deviation), i.e. they're truly in the middle. */
  settledSd: number;
  minReels: number;
  maxReels: number;
}

export const DEFAULT_STOP_RULE: StopRule = {
  target: CONFIDENCE_TARGET,
  settledSd: SETTLED_SD,
  minReels: MIN_REELS,
  maxReels: MAX_REELS,
};

/**
 * A letter is settled when we're sure of it, or when we're sure the person sits near the middle
 * (more reels wouldn't change it; the results page flags it as borderline).
 */
export function settledLetters(model: UserModel, rule: StopRule = DEFAULT_STOP_RULE): boolean[] {
  const conf = letterConfidence(model);
  return TRAITS.map((t) => conf[t] >= rule.target || Math.sqrt(model.variance[t]) <= rule.settledSd);
}

export interface StopProgress {
  /** 0–1: average of each letter's progress toward settled (by confidence or by precision). */
  fraction: number;
  /** How many of the four letters are settled. */
  settled: number;
}

/** For the progress bar: how close each letter is to settled, averaged, plus how many already are. */
export function stopProgress(model: UserModel, rule: StopRule = DEFAULT_STOP_RULE): StopProgress {
  const conf = letterConfidence(model);
  const settled = settledLetters(model, rule);
  const priorSd = Math.sqrt(PRIOR_VARIANCE);
  const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
  const perLetter = TRAITS.map((t, i) => {
    if (settled[i]) return 1;
    const byConfidence = (conf[t] - 0.5) / (rule.target - 0.5);
    const byPrecision = (priorSd - Math.sqrt(model.variance[t])) / (priorSd - rule.settledSd);
    return clamp01(Math.max(byConfidence, byPrecision));
  });
  return { fraction: perLetter.reduce((a, b) => a + b, 0) / TRAITS.length, settled: settled.filter(Boolean).length };
}

/**
 * Whether the quiz should end after `reelsSeen` reactions: once every letter is settled
 * (but not before minReels), or at maxReels regardless. null = keep going.
 */
export function stopReason(reelsSeen: number, model: UserModel, rule: StopRule = DEFAULT_STOP_RULE): StopReason | null {
  if (reelsSeen >= rule.maxReels) return "max-reels";
  if (reelsSeen >= rule.minReels && settledLetters(model, rule).every(Boolean)) return "confident";
  return null;
}
