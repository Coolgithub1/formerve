import { describe, expect, it } from "vitest";
import { biggestClues, buildEvidence, medianMs, shift, shiftLabel, sureness, typeChances } from "@/lib/algorithm/evidence";
import { estimateAxes, letterConfidence } from "@/lib/algorithm/scoring";
import { buildUserModel } from "@/lib/algorithm/userModel";
import { TRAITS } from "@/lib/types";
import { clip, reaction } from "./helpers";

const clips = [clip("party", { extraversion: 0.9 }), clip("quiet", { extraversion: -0.7 }), clip("hug", { feeling: 0.5 }), clip("plan", { perceiving: -0.8, intuition: 0.2 })];
const byId = new Map(clips.map((c) => [c.id, c]));
const reactions = [reaction("party", "like", 0, 900), reaction("quiet", "dislike", 1, 4000), reaction("hug", "like", 2, 2000), reaction("plan", "dislike", 3, 6000)];
const reels = buildEvidence(reactions, byId);

describe("the analysis", () => {
  it("ends exactly where the result does", () => {
    const { scores, ranges } = estimateAxes(buildUserModel(reactions, byId));
    expect(reels).toHaveLength(4);
    expect(reels[3]).toMatchObject({ title: "plan", decision: "dislike", scores, ranges });
  });

  it("credits each reel with the letters it moved", () => {
    expect(shift(reels, 0, "extraversion")).toBeGreaterThan(0);
    expect(shift(reels, 1, "extraversion")).toBeGreaterThan(0); // disliking a quiet reel also says E
    expect(shift(reels, 2, "extraversion")).toBe(0);
    for (const t of TRAITS) expect(50 + reels.reduce((sum, _, i) => sum + shift(reels, i, t), 0)).toBe(reels[3].scores[t]);
    expect(biggestClues(reels, 2)).toHaveLength(2);
    expect(shiftLabel("feeling", 9)).toBe("F +9");
    expect(shiftLabel("perceiving", -4)).toBe("J +4");
  });

  it("times likes and dislikes apart", () => {
    expect(medianMs(reels, "like")).toBe(1450);
    expect(medianMs(reels, "dislike")).toBe(5000);
    expect(medianMs([], "like")).toBeNull();
  });

  it("is as sure from the rounded link as the model is", () => {
    const model = buildUserModel(reactions, byId);
    const { scores, ranges } = estimateAxes(model);
    const real = letterConfidence(model);
    for (const t of TRAITS) expect(Math.abs(sureness(scores[t], ranges[t]) - real[t])).toBeLessThan(0.02);
    expect(sureness(98, [88, 100])).toBeGreaterThan(0.99); // the range is cut off at 100
    expect(sureness(50, [50, 50])).toBeCloseTo(0.5);
  });

  it("shares certainty out over all 16 types, the given one first", () => {
    const all = typeChances({
      scores: { extraversion: 55, intuition: 48, feeling: 66, perceiving: 19 },
      ranges: { extraversion: [36, 73], intuition: [30, 67], feeling: [43, 89], perceiving: [1, 37] },
    });
    expect(all).toHaveLength(16);
    expect(all.reduce((sum, t) => sum + t.chance, 0)).toBeCloseTo(1);
    expect(all[0].code).toBe("ESFJ");
  });
});
