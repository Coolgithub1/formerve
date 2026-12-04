// Simulated users: the main way to check the algorithm actually works.
// Run with: npm run simulate
//
// Each fake user has a hidden personality. They scroll until the stopping rule ends the quiz
// (every letter at the confidence target, min/max reels), liking clips with a probability that
// depends on how well the clip matches them (plus noise). At the end we compare the
// algorithm's estimate with the hidden truth, and check whether "89% sure" is really 89% right.
//
// Caveat: fake users follow a model close to the one the algorithm assumes, so these
// numbers are an upper bound. Real people are noisier; playtests are the real check.

import { TRAITS, type Clip, type Trait, type TraitVector } from "@/lib/types";
import { CONFIDENCE_TARGET, SETTLED_SD } from "@/lib/config";
import { applyReaction, emptyUserModel } from "@/lib/algorithm/userModel";
import { pickNextClip } from "@/lib/algorithm/recommender";
import { typeCode } from "@/lib/algorithm/personalityTypes";
import { letterConfidence, toDisplayScore } from "@/lib/algorithm/scoring";
import { stopReason, type StopRule } from "@/lib/algorithm/stopping";
import { dot } from "@/lib/algorithm/traits";
import placeholderClips from "../../data/clips.json";

const USERS = 400;
const SEED = 42;

// Fake users are deliberately a bit different from the algorithm's assumptions.
const TRUE_LIKE_SCALE = 2.5;
const LIKE_NOISE = 0.25;

// --- seeded randomness, so runs are comparable ---
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}

const clamp = (x: number) => Math.max(-1, Math.min(1, x));
const vector = (f: (t: Trait) => number) => Object.fromEntries(TRAITS.map((t) => [t, f(t)])) as TraitVector;

// --- fake data ---
function syntheticCatalog(size: number, random: () => number): Clip[] {
  return Array.from({ length: size }, (_, i) => {
    const pickTrait = () => TRAITS[Math.floor(random() * TRAITS.length)];
    const main = new Set([pickTrait(), pickTrait()]);
    const traits = vector((t) =>
      main.has(t) ? (random() < 0.5 ? -1 : 1) * (0.4 + 0.6 * random()) : (random() - 0.5) * 0.3,
    );
    return { id: `s${i}`, src: null, title: `Synthetic ${i}`, tags: [], traits };
  });
}

interface FakeUser {
  personality: TraitVector;
  bias: number;
}

function fakeUser(random: () => number): FakeUser {
  return { personality: vector(() => clamp(gaussian(random) * 0.5)), bias: gaussian(random) * 0.3 };
}

// Assumed watching behavior (not measured yet; playtests should check it):
// - torn users hesitate, so they watch more of the clip before deciding
// - users who clearly enjoy a clip often watch it through, sometimes twice, before liking
// - users who clearly dislike a clip mostly reject it within the first second or two
function fakeReact(user: FakeUser, clip: Clip, random: () => number) {
  const z = TRUE_LIKE_SCALE * (dot(clip.traits, user.personality) + user.bias) + gaussian(random) * LIKE_NOISE * 4;
  const p = 1 / (1 + Math.exp(-z));
  const liked = random() < p;
  const durationMs = 8000 + random() * 40000;
  const torn = 1 - Math.abs(2 * p - 1);
  let watchedMs = Math.max(150, 400 + 2500 * torn + gaussian(random) * 300);
  if (liked && random() < p * p) watchedMs = durationMs * (1 + random() * 1.5);
  else if (torn > 0.6) watchedMs = durationMs * random() * 0.9;
  return {
    decision: liked ? ("like" as const) : ("dislike" as const),
    reactionMs: Math.round(watchedMs),
    watchFraction: watchedMs / durationMs,
  };
}

/** The same reaction with its timing removed, so every reaction counts 1.0. */
const withoutTiming = <T extends { reactionMs: number; watchFraction?: number }>(r: T) => ({
  ...r,
  reactionMs: 3000,
  watchFraction: undefined,
});

// --- one strategy over many users ---
type Strategy = { name: string; probeRatio: number | "random"; ignoreTiming?: boolean };

/** The app's stopping rule, with the max capped by catalog size (as in src/lib/config.ts). */
const ruleFor = (catalog: Clip[], target = CONFIDENCE_TARGET, settledSd = SETTLED_SD): StopRule => ({
  target,
  settledSd,
  minReels: Math.min(12, catalog.length),
  maxReels: Math.min(60, catalog.length),
});

function evaluate(catalog: Clip[], strategy: Strategy, rule: StopRule = ruleFor(catalog)) {
  const random = mulberry32(SEED);
  let absErrorPoints = 0;
  let letterHits = 0;
  let typeHits = 0;
  let likes = 0;
  let shown = 0;
  let confidentStops = 0;
  let confidentLetters = 0;
  let confidentLetterHits = 0;
  const pairs: [number, number][] = [];

  for (let u = 0; u < USERS; u++) {
    const user = fakeUser(random);
    let model = emptyUserModel();
    let reason: string | null = null;

    for (let position = 0; ; position++) {
      reason = stopReason(position, model, rule);
      if (reason) break;
      const clip =
        strategy.probeRatio === "random"
          ? pickNextClip(catalog, model, { probeRatio: 1, topN: catalog.length, random })
          : pickNextClip(catalog, model, { probeRatio: strategy.probeRatio, random });
      if (!clip) break;
      const raw = fakeReact(user, clip, random);
      const reaction = strategy.ignoreTiming ? withoutTiming(raw) : raw;
      shown++;
      if (reaction.decision === "like") likes++;
      model = applyReaction(model, clip, { clipId: clip.id, position, ...reaction });
    }

    for (const t of TRAITS) {
      absErrorPoints += Math.abs(toDisplayScore(model.mean[t]) - toDisplayScore(user.personality[t]));
      pairs.push([model.mean[t], user.personality[t]]);
    }
    const ours = typeCode(model.mean);
    const truth = typeCode(user.personality);
    letterHits += [...ours].filter((letter, i) => letter === truth[i]).length;
    if (ours === truth) typeHits++;

    // Calibration: when the quiz stopped because it was confident, how often were those letters right?
    if (reason === "confident") {
      confidentStops++;
      const conf = letterConfidence(model);
      TRAITS.forEach((t, i) => {
        if (conf[t] >= rule.target) {
          confidentLetters++;
          if (ours[i] === truth[i]) confidentLetterHits++;
        }
      });
    }
  }

  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return {
    strategy: strategy.name,
    "avg reels": +(shown / USERS).toFixed(1),
    "stopped confident": pct(confidentStops / USERS),
    "letters right": pct(letterHits / (USERS * TRAITS.length)),
    "all 4 right": pct(typeHits / USERS),
    "letters right when confident": confidentLetters ? pct(confidentLetterHits / confidentLetters) : "—",
    "avg error (0-100 pts)": +(absErrorPoints / (USERS * TRAITS.length)).toFixed(1),
    "like rate": pct(likes / shown),
  };
}

function correlation(pairs: [number, number][]): number {
  const n = pairs.length;
  const mx = pairs.reduce((s, [x]) => s + x, 0) / n;
  const my = pairs.reduce((s, [, y]) => s + y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const [x, y] of pairs) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}

const STRATEGIES: Strategy[] = [
  { name: "random clips", probeRatio: "random" },
  { name: "100% engage", probeRatio: 0 },
  { name: "70% probe (current)", probeRatio: 0.7 },
  { name: "100% probe", probeRatio: 1 },
  { name: "70% probe, timing ignored", probeRatio: 0.7, ignoreTiming: true },
];

const catalogs: [string, Clip[]][] = [
  ["Synthetic catalog (1,000 clips)", syntheticCatalog(1000, mulberry32(SEED + 1))],
  ["Synthetic catalog (200 clips)", syntheticCatalog(200, mulberry32(SEED + 1))],
  [`Real catalog, data/clips.json (${placeholderClips.length} clips)`, placeholderClips as Clip[]],
];

const TARGETS = [0.8, 0.85, CONFIDENCE_TARGET, 0.95];
const current: Strategy = { name: "70% probe (current)", probeRatio: 0.7 };

console.log(`${USERS} simulated users. Stops when every letter reaches the target (min 12 reels, max 60).\n`);
for (const [name, catalog] of catalogs) {
  console.log(`${name}: picking strategies, target ${CONFIDENCE_TARGET}`);
  console.table(STRATEGIES.map((s) => evaluate(catalog, s)));
  console.log(`${name}: confidence targets`);
  console.table(TARGETS.map((target) => ({ target, ...evaluate(catalog, current, ruleFor(catalog, target)) })));
  console.log(`${name}: "settled in the middle" precision (target ${CONFIDENCE_TARGET})`);
  console.table(
    [0, 0.15, 0.2, 0.25].map((sd) => ({
      "settled sd": sd === 0 ? "off (confidence only)" : sd,
      ...evaluate(catalog, current, ruleFor(catalog, CONFIDENCE_TARGET, sd)),
    })),
  );
}
