import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TYPE_CODES } from "@/lib/algorithm/personalityTypes";
import { TRAITS } from "@/lib/types";
import { AXES, dominantPole } from "@/lib/algorithm/traits";
import { receiptFor } from "@/components/results/receipts";
import { printStats } from "@/components/results/receiptPrint";
import font from "@/components/results/receiptGlyphs.json";

const scoresOf = (value: number) => ({ extraversion: value, intuition: value, feeling: value, perceiving: value });
const paths = font.paths as Record<string, string>;

/** What a block says, read back from its character outlines. */
function read(value: number) {
  const byOutline = new Map(Object.entries(paths).map(([ch, d]) => [d, ch]));
  return printStats(scoresOf(value), 1755).filter((s) => s.matrix).map((s) => byOutline.get(s.d)).join("");
}

describe("thumb receipts", () => {
  it("has a receipt and its picture for all 16 types", () => {
    for (const code of TYPE_CODES) {
      const receipt = receiptFor(code);
      expect(receipt, code).not.toBeNull();
      expect(existsSync(`public${receipt!.src}`), code).toBe(true);
    }
    expect(receiptFor("ABCD")).toBeNull();
  });

  it("can print every score from 0 to 100, with the winning side and its percentage", () => {
    for (let score = 0; score <= 100; score++) {
      const expected = TRAITS.map((t) => {
        const pole = dominantPole(t, score);
        return `${pole.label.toUpperCase()}${pole.percent}%${AXES[t].low.letter}${AXES[t].high.letter}`;
      }).join("");
      expect(read(score)).toBe(expected);
    }
  });

  it("fills each bar toward the letter that won, as far as the percentage", () => {
    const ends = (score: number) => {
      const fill = printStats(scoresOf(score), 1755).filter((s) => !s.matrix)[2]; // line, frame, fill
      const xs = [...fill.d.matchAll(/[ML](-?[\d.]+) /g)].map((m) => Number(m[1]));
      return [(Math.min(...xs) - 135) / 898, (Math.max(...xs) - 135) / 898];
    };
    expect(ends(64)[0]).toBeCloseTo(0);
    expect(ends(64)[1]).toBeCloseTo(0.64);
    expect(ends(30)[0]).toBeCloseTo(0.3); // 70% introverted: from the right, 70% of the way to I
    expect(ends(30)[1]).toBeCloseTo(1);
  });
});
