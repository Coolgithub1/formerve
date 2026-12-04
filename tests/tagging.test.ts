import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import clipsData from "../data/clips.json";
import { CATEGORY_CODES, weightsFromCategories } from "@/lib/algorithm/categories";
import type { Clip } from "@/lib/types";

const clips = clipsData as Clip[];

// Hand-tagged clips keep their reasoning in data/TAGGING.md section 4; auto-tagged clips carry
// their categories (and the tagger's reason) in clips.json, and their weights are derived from
// those categories. Either way, the weights can't drift from the recorded reasoning.
const handTagged = clips.filter((c) => !c.categories);
const autoTagged = clips.filter((c) => c.categories);

const md = readFileSync(path.resolve(__dirname, "../data/TAGGING.md"), "utf8");
const num = (s: string) => Number(s.trim().replace("−", "-"));

const guideRows = new Map<string, number[]>();
for (const line of md.split("\n")) {
  const m = line.match(/^\| (p\d\d) \|[^|]*\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|/);
  if (m) guideRows.set(m[1], [m[2], m[3], m[4], m[5], m[6]].map(num));
}

describe("hand-tagged clips and data/TAGGING.md", () => {
  it("has a reasoning row for every hand-tagged clip, and none extra", () => {
    expect([...guideRows.keys()].sort()).toEqual(handTagged.map((c) => c.id).sort());
  });

  it("lists the same weights as clips.json", () => {
    for (const clip of handTagged) {
      const t = clip.traits;
      expect(guideRows.get(clip.id), clip.id).toEqual([t.extraversion, t.intuition, t.feeling, t.perceiving, clip.gender ?? 0]);
    }
  });
});

describe("auto-tagged clips", () => {
  it("use only known category codes, with a reason", () => {
    for (const clip of autoTagged) {
      expect(clip.categories!.length, clip.id).toBeGreaterThan(0);
      for (const c of clip.categories!) expect(CATEGORY_CODES, clip.id).toContain(c.code);
      expect(clip.reason, clip.id).toBeTruthy();
    }
  });

  it("have exactly the weights their categories give", () => {
    for (const clip of autoTagged) {
      const { traits, gender } = weightsFromCategories(clip.categories!);
      expect({ traits: clip.traits, gender: clip.gender ?? 0 }, clip.id).toEqual({ traits, gender });
    }
  });
});

describe("every clip", () => {
  it("never exceeds the strongest tier's cap of 0.9", () => {
    for (const clip of clips) {
      for (const w of [...Object.values(clip.traits), clip.gender ?? 0]) expect(Math.abs(w)).toBeLessThanOrEqual(0.9);
    }
  });

  it("has a video and poster on disk when hosted with the site", () => {
    for (const clip of clips) {
      if (!clip.src?.startsWith("/")) continue; // placeholders and CDN-hosted clips
      expect(existsSync(path.resolve(__dirname, "../public" + clip.src)), clip.src).toBe(true);
      if (clip.poster?.startsWith("/")) expect(existsSync(path.resolve(__dirname, "../public" + clip.poster)), clip.poster).toBe(true);
    }
  });
});
