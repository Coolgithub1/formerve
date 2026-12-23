import { TRAITS, type AxisEstimate, type GenderEstimate, type PersonalityResult, type Reaction, type Trait, type UserModel } from "@/lib/types";
import { codeFromScores, typeByCode } from "./personalityTypes";

/** Maps a mean in [-1, 1] to a 0–100 display score. */
export function toDisplayScore(mean: number): number {
  return Math.round(((Math.max(-1, Math.min(1, mean)) + 1) / 2) * 100);
}

/** True when the likely range spans both letters, i.e. this letter could flip on a retake. */
export function isBorderline([low, high]: [number, number]): boolean {
  return low < 50 && high > 50;
}

/** Current per-axis scores and likely ranges; used live during the feed and in the final result. */
export function estimateAxes(model: UserModel): AxisEstimate {
  const scores = {} as Record<Trait, number>;
  const ranges = {} as Record<Trait, [number, number]>;
  for (const t of TRAITS) {
    const sd = Math.sqrt(model.variance[t]);
    scores[t] = toDisplayScore(model.mean[t]);
    ranges[t] = [toDisplayScore(model.mean[t] - sd), toDisplayScore(model.mean[t] + sd)];
  }
  return { scores, ranges, gender: estimateGender(model) };
}

/** Standard normal CDF, via the Abramowitz–Stegun erf approximation (error < 1.5e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/**
 * How sure the model is of each letter, from 0.5 (coin flip) to ~1: the probability, under the
 * model's Gaussian belief, that the true value is on the side the estimate leans toward.
 */
export function letterConfidence(model: UserModel): Record<Trait, number> {
  return Object.fromEntries(
    TRAITS.map((t) => [t, normalCdf(Math.abs(model.mean[t]) / Math.sqrt(model.variance[t]))]),
  ) as Record<Trait, number>;
}

/** Confidence in the whole type = its least certain letter. The quiz stops when this reaches the target. */
export function typeConfidence(model: UserModel): number {
  return Math.min(...Object.values(letterConfidence(model)));
}

/** Gender lean as 0–100 (0 = guy, 100 = girl) with a likely range, same scale as the axes. */
export function estimateGender(model: UserModel): GenderEstimate {
  const sd = Math.sqrt(model.genderVariance);
  return {
    score: toDisplayScore(model.genderMean),
    range: [toDisplayScore(model.genderMean - sd), toDisplayScore(model.genderMean + sd)],
  };
}

export function scorePersonality(model: UserModel, reactions: Reaction[]): PersonalityResult {
  const estimate = estimateAxes(model);
  return {
    ...estimate,
    type: typeByCode(codeFromScores(estimate.scores))!,
    liked: reactions.filter((r) => r.decision === "like").length,
    total: reactions.length,
  };
}
