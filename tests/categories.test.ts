import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CATEGORIES, expandCategories, weightsFromCategories } from "@/lib/algorithm/categories";

describe("data/categories.json", () => {
  it("lists every category code that data/TAGGING.md defines, and no others", () => {
    const md = readFileSync(path.resolve(__dirname, "../data/TAGGING.md"), "utf8");
    const mdCodes = new Set([...md.matchAll(/^\| `([A-Z]+)` \|/gm)].map((m) => m[1]));
    expect(new Set(CATEGORIES.map((c) => c.code))).toEqual(mdCodes);
  });

  it("keeps every cap within the strongest tier (0.9)", () => {
    for (const c of CATEGORIES) {
      for (const w of [...Object.values(c.weights), c.gender ?? 0]) expect(Math.abs(w), c.code).toBeLessThanOrEqual(0.9);
    }
  });

  it("only points implied categories at real codes", () => {
    const codes = new Set(CATEGORIES.map((c) => c.code));
    for (const c of CATEGORIES) for (const i of c.implies ?? []) expect(codes, c.code).toContain(i);
  });

  it("adds up to about 1,000 reels across the quotas", () => {
    const total = CATEGORIES.reduce((s, c) => s + c.quota, 0);
    expect(total).toBe(1000);
  });
});

describe("weightsFromCategories", () => {
  it("gives a strong fit the full cap and a partial fit half", () => {
    expect(weightsFromCategories([{ code: "ART", fit: "strong" }]).traits.intuition).toBe(0.9);
    expect(weightsFromCategories([{ code: "ART", fit: "partial" }]).traits.intuition).toBe(0.5); // 0.45 rounds to .5
    expect(weightsFromCategories([{ code: "CALM", fit: "partial" }]).traits.extraversion).toBe(-0.3);
  });

  it("takes each axis from the category with the strongest claim", () => {
    // cleaning clip: ORDER owns J, ROUTINE owns S, CLEAN owns gender
    const w = weightsFromCategories([
      { code: "ORDER", fit: "strong" },
      { code: "ROUTINE", fit: "strong" },
      { code: "CLEAN", fit: "strong" },
    ]);
    expect(w.traits).toEqual({ extraversion: 0, intuition: -0.3, feeling: 0, perceiving: -0.6 });
    expect(w.gender).toBe(0.6);
  });

  it("brings implied categories along (KIND adds the SENTIMENT gender signal)", () => {
    expect(expandCategories([{ code: "KIND", fit: "strong" }]).map((c) => c.code)).toEqual(["KIND", "SENTIMENT"]);
    expect(weightsFromCategories([{ code: "KIND", fit: "strong" }]).gender).toBe(0.3);
  });

  it("matches a hand-tagged clip: the bungee jump (p11) is THRILL at its caps", () => {
    const w = weightsFromCategories([{ code: "THRILL", fit: "strong" }]);
    expect(w.traits).toEqual({ extraversion: 0.4, intuition: 0.2, feeling: 0, perceiving: 0.5 });
    expect(w.gender).toBe(-0.4);
  });

  it("rejects unknown codes", () => {
    expect(() => weightsFromCategories([{ code: "NOPE", fit: "strong" }])).toThrow();
  });
});
