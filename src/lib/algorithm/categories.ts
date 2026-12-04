import { TRAITS, type ClipCategory, type Trait, type TraitVector } from "@/lib/types";
import data from "../../../data/categories.json";

export interface CategoryDef {
  code: string;
  name: string;
  /** Research-based cap per axis (see data/TAGGING.md). Missing axes = no signal. */
  weights: Partial<Record<Trait, number>>;
  gender?: number;
  /** Categories that always come along, e.g. KIND brings the SENTIMENT gender signal. */
  implies?: string[];
  /** Target count for a ~1,000-reel catalog (data/COLLECTING.md). */
  quota: number;
}

export const CATEGORIES: CategoryDef[] = data.categories as CategoryDef[];
const BY_CODE = new Map(CATEGORIES.map((c) => [c.code, c]));

export const CATEGORY_CODES = CATEGORIES.map((c) => c.code);

/** A partial fit gets this share of the category's cap. */
const PARTIAL_SHARE = 0.5;

const round1 = (x: number) => Math.round(x * 10) / 10 || 0;

/** Adds implied categories (at the same fit) and drops duplicates, keeping the stronger fit. */
export function expandCategories(categories: ClipCategory[]): ClipCategory[] {
  const out = new Map<string, ClipCategory>();
  const add = (c: ClipCategory) => {
    const prev = out.get(c.code);
    if (!prev || (prev.fit === "partial" && c.fit === "strong")) out.set(c.code, c);
  };
  for (const c of categories) {
    if (!BY_CODE.has(c.code)) throw new Error(`Unknown category ${c.code}`);
    add(c);
    for (const implied of BY_CODE.get(c.code)!.implies ?? []) add({ code: implied, fit: c.fit });
  }
  return [...out.values()];
}

/**
 * Weights for a clip from its categories, following the TAGGING.md rules: each axis (and gender)
 * takes its value from the category with the strongest claim on it; a strong fit gets the cap,
 * a partial fit half. Never exceeds any category's cap.
 */
export function weightsFromCategories(categories: ClipCategory[]): { traits: TraitVector; gender: number } {
  const expanded = expandCategories(categories);
  const pick = (values: number[]) => values.reduce((best, v) => (Math.abs(v) > Math.abs(best) ? v : best), 0);
  const scale = (c: ClipCategory) => (c.fit === "strong" ? 1 : PARTIAL_SHARE);

  const traits = Object.fromEntries(
    TRAITS.map((t) => [t, round1(pick(expanded.map((c) => (BY_CODE.get(c.code)!.weights[t] ?? 0) * scale(c))))]),
  ) as TraitVector;
  const gender = round1(pick(expanded.map((c) => (BY_CODE.get(c.code)!.gender ?? 0) * scale(c))));
  return { traits, gender };
}
