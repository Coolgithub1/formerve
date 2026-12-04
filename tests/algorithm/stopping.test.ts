import { describe, expect, it } from "vitest";
import { letterConfidence, typeConfidence } from "@/lib/algorithm/scoring";
import { settledLetters, stopProgress, stopReason, type StopRule } from "@/lib/algorithm/stopping";
import { emptyUserModel } from "@/lib/algorithm/userModel";
import type { UserModel } from "@/lib/types";

const rule: StopRule = { target: 0.89, settledSd: 0.2, minReels: 12, maxReels: 60 };

/** A model with the same mean and standard deviation on every axis. */
function model(mean: number, sd: number): UserModel {
  const m = emptyUserModel();
  return {
    ...m,
    mean: { extraversion: mean, intuition: mean, feeling: mean, perceiving: mean },
    variance: { extraversion: sd ** 2, intuition: sd ** 2, feeling: sd ** 2, perceiving: sd ** 2 },
  };
}

describe("letterConfidence", () => {
  it("is a coin flip with no evidence", () => {
    expect(letterConfidence(emptyUserModel()).extraversion).toBeCloseTo(0.5);
  });

  it("rises as the estimate leans further from the middle", () => {
    expect(letterConfidence(model(0.3, 0.3)).feeling).toBeCloseTo(0.841, 2); // 1 standard deviation
    expect(letterConfidence(model(0.6, 0.3)).feeling).toBeCloseTo(0.977, 2); // 2 standard deviations
  });

  it("treats leaning either way the same", () => {
    expect(letterConfidence(model(-0.4, 0.3)).intuition).toBeCloseTo(letterConfidence(model(0.4, 0.3)).intuition);
  });

  it("rates the whole type by its least certain letter", () => {
    const m = model(0.6, 0.3);
    m.mean.perceiving = 0.05;
    expect(typeConfidence(m)).toBeCloseTo(letterConfidence(m).perceiving);
  });
});

describe("stopReason", () => {
  it("keeps going while letters are unsure", () => {
    expect(stopReason(20, model(0.2, 0.3), rule)).toBeNull();
  });

  it("stops once every letter reaches the target", () => {
    expect(stopReason(20, model(0.5, 0.3), rule)).toBe("confident"); // ~95% sure
  });

  it("never stops before the minimum, however confident", () => {
    expect(stopReason(5, model(0.9, 0.1), rule)).toBeNull();
  });

  it("always stops at the maximum", () => {
    expect(stopReason(60, model(0, 0.5), rule)).toBe("max-reels");
  });

  it("reports progress that moves even while one letter is still a coin flip", () => {
    const empty = stopProgress(emptyUserModel(), rule);
    expect(empty.settled).toBe(0);
    expect(empty.fraction).toBeCloseTo(0);
    const m = model(0.6, 0.3); // three letters ~98% sure...
    m.mean.feeling = 0;
    m.variance.feeling = 0.3; // ...one untouched
    const p = stopProgress(m, rule);
    expect(p.settled).toBe(3);
    expect(p.fraction).toBeCloseTo(0.75);
  });

  it("counts a letter as settled when the person is precisely in the middle", () => {
    const m = model(0.6, 0.15);
    m.mean.feeling = 0.02; // a coin flip, but a very precise one
    expect(settledLetters(m, rule)).toEqual([true, true, true, true]);
    expect(stopReason(20, m, rule)).toBe("confident");
  });
});
