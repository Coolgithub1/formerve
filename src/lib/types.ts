/**
 * The four letter axes, in type-code order. Each value is in [-1, 1]:
 * negative = the first letter of the pair (I, S, T, J), positive = the second (E, N, F, P).
 */
export const TRAITS = ["extraversion", "intuition", "feeling", "perceiving"] as const;

export type Trait = (typeof TRAITS)[number];

/** One value per axis, each in [-1, 1]. */
export type TraitVector = Record<Trait, number>;

export interface Clip {
  id: string;
  /** Path under /public or a CDN URL. null = placeholder (rendered as a colored card). */
  src: string | null;
  poster?: string;
  title: string;
  tags: string[];
  /** How strongly liking this clip signals each axis. */
  traits: TraitVector;
  /**
   * How strongly liking this clip signals the viewer's gender, in [-1, 1]:
   * negative = guy-leaning audience, positive = girl-leaning. Tracked apart from the
   * four letters and never part of the type code. Missing = 0. See data/TAGGING.md.
   */
  gender?: number;
  /** "contain" for clips that aren't 9:16 (landscape/square), so their on-screen text isn't cropped. */
  fit?: "cover" | "contain";
  /**
   * Set on auto-tagged clips: the categories the tagger chose. Their traits and gender are then
   * computed from these (src/lib/algorithm/categories.ts) and a test checks they match.
   * Hand-tagged clips leave this out and keep their reasoning in data/TAGGING.md section 4.
   */
  categories?: ClipCategory[];
  /** Auto-tagged clips: one-line reasoning from the tagger, for review. */
  reason?: string;
  /** Where the clip came from (e.g. its TikTok URL), for credits and permission records. */
  source?: string;
}

export interface ClipCategory {
  /** A code from data/categories.json, e.g. "CUTE". */
  code: string;
  /** "strong" = what the clip is mainly about (full cap); "partial" = a secondary element (half). */
  fit: "strong" | "partial";
}

export type Decision = "like" | "dislike";

export interface Reaction {
  clipId: string;
  decision: Decision;
  /** Time from the reel appearing to the decision. */
  reactionMs: number;
  /**
   * How much of the clip was actually watched before deciding, in plays: 0.5 = half, 1 = all of it
   * once, 2 = watched it twice (the clip loops). Only counts time the tab was visible. Missing when
   * the clip has no video (placeholders) or its length is unknown.
   */
  watchFraction?: number;
  /** 0-based index within the session. */
  position: number;
}

export interface UserModel {
  mean: TraitVector;
  /** Uncertainty per axis; high = we know little. */
  variance: TraitVector;
  /** General tendency to like things, so "likes everything" users don't skew their axes. */
  bias: number;
  biasVariance: number;
  /** Gender lean estimate in [-1, 1] (negative = guy, positive = girl) and its uncertainty. */
  genderMean: number;
  genderVariance: number;
  seenClipIds: Set<string>;
}

export interface PersonalityType {
  /** Four-letter code, e.g. "INFP". */
  code: string;
  name: string;
  description: string;
  /** Gradient used on the results page. */
  colors: [string, string];
}

export interface AxisEstimate {
  /** 0–100 per axis: 0 = fully the first letter (I/S/T/J), 100 = fully the second (E/N/F/P). */
  scores: Record<Trait, number>;
  /** Likely range per axis (0–100), from how unsure the model still is. */
  ranges: Record<Trait, [number, number]>;
  /** 0–100 gender lean (0 = guy, 100 = girl) and its likely range. Optional so older share links still open. */
  gender?: GenderEstimate;
}

export interface GenderEstimate {
  score: number;
  range: [number, number];
}

export interface PersonalityResult extends AxisEstimate {
  type: PersonalityType;
  liked: number;
  total: number;
}
