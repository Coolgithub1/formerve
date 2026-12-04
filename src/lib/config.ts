// Tunable session + algorithm constants. See PLAN.md for the reasoning.

import clips from "../../data/clips.json";

/**
 * The quiz stops once every letter is at least this sure (see typeConfidence).
 * Check what a target really buys with `npm run simulate` (it reports accuracy and reels per target).
 */
export const CONFIDENCE_TARGET = 0.89;

/**
 * A letter also counts as settled once its estimate is this precise (standard deviation on the
 * −1..1 scale), even if it's near the middle: some people are genuinely in between, and more
 * reels wouldn't make them a clear E or I. Such letters show as "borderline" on the results page.
 */
export const SETTLED_SD = 0.2;

/** Never stop before this many reels, so a lucky early streak can't end the quiz. */
export const MIN_REELS = Math.min(12, clips.length);

/** Always stop here, confident or not (or sooner, when the catalog runs out). */
export const MAX_REELS = Math.min(60, clips.length);

/** Share of picks that probe uncertain traits (the rest match current likes). */
export const PROBE_RATIO = 0.7;

/** How many upcoming clips the player preloads. */
export const PRELOAD_COUNT = 2;
