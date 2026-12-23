import { describe, expect, it } from "vitest";
import { commentator, LINES, moodsOf, PHONE_LINES, type Scroll } from "@/components/buddy/lines";
import { seatAt, type Sizes } from "@/components/buddy/seats";
import { isScrollOn } from "@/hooks/useScrollOn";
import { fitText } from "@/components/tower/fitText";

const scroll = (side: "L" | "R", reactionMs = 4000, watchFraction = 0.4): Scroll => ({
  decision: side === "R" ? "like" : "dislike",
  reactionMs,
  watchFraction,
  position: 0,
});
const run = (sides: string, ms?: number) => [...sides].map((s) => scroll(s as "L" | "R", ms));

describe("the thumbs' comments", () => {
  it("notices how you scroll", () => {
    expect(moodsOf(run("R"))).toEqual(["first", "right"]);
    expect(moodsOf(run("LRL", 700))[0]).toBe("speeding");
    expect(moodsOf(run("LRLR"))[0]).toBe("zigzag");
    expect(moodsOf(run("LRRRR"))[0]).toBe("allRight");
    expect(moodsOf(run("RLLLL"))[0]).toBe("allLeft");
    expect(moodsOf(run("LLLR"))[0]).toBe("turned");
    expect(moodsOf([...run("LR"), scroll("R", 20000, 0.3)])[0]).toBe("slow");
    expect(moodsOf([...run("LR"), scroll("R", 9000, 2.1)])[0]).toBe("loops");
  });

  it("says something every time, without repeating itself or harping on one thing", () => {
    const say = commentator(() => 0);
    const scrolls: Scroll[] = [];
    const said: string[] = [];
    for (let i = 0; i < 40; i++) {
      scrolls.push(scroll("R", 500));
      said.push(say(scrolls).line);
    }
    expect(said.every(Boolean)).toBe(true);
    expect(said.some((l, i) => i > 0 && l === said[i - 1])).toBe(false);
    expect(new Set(said.slice(0, 8)).size).toBe(8);
  });

  it("comes from whoever's button it was", () => {
    const say = commentator(() => 0);
    const scrolls: Scroll[] = [];
    for (const s of "RLLLLLRRLRLRLRRRRR") {
      scrolls.push(scroll(s as "L" | "R"));
      expect(say(scrolls).who).toBe(s === "R" ? "good" : "bad");
    }
  });

  it("has something to say for every mood", () => {
    const both = ["first", "tenth", "speeding", "blink", "loops", "slow", "zigzag", "turned", "whole"] as const;
    for (const mood of [...both, "right", "allRight"] as const) expect(LINES.good[mood]?.length, mood).toBeGreaterThan(1);
    for (const mood of [...both, "left", "allLeft"] as const) expect(LINES.bad[mood]?.length, mood).toBeGreaterThan(1);
  });

  it("keeps every line readable in their bubbles", () => {
    for (const line of [LINES.good, LINES.bad, PHONE_LINES.good, PHONE_LINES.bad].flatMap((set) => Object.values(set).flat())) expect(fitText(line, 20).fontSize, line).toBeGreaterThan(8);
  });
});

describe("on a phone", () => {
  it("never talks about left and right", () => {
    const say = commentator(() => 0);
    const scrolls: Scroll[] = [];
    const sides = "RRRRRLLLLLRLRLRLRRLLRRRRLLLLRLRLRR";
    for (const s of sides) {
      scrolls.push(scroll(s as "L" | "R"));
      expect(say(scrolls, true).line).not.toMatch(/\b(left|right|zig|direction)\b/i);
    }
  });

  it("tells scrolling on from a tap, a wobble or a pull down", () => {
    expect(isScrollOn(200, 600, 800)).toBe(true); // slow but far
    expect(isScrollOn(60, 90, 800)).toBe(true); // a short flick
    expect(isScrollOn(60, 800, 800)).toBe(false);
    expect(isScrollOn(8, 5, 800)).toBe(false);
    expect(isScrollOn(-300, 200, 800)).toBe(false);
  });
});

describe("their speech bubbles", () => {
  const sizes = (width: number, height: number, h: number, bubble = h * 1.45): Sizes => ({
    view: { width, height },
    body: { width: h / 2, height: h },
    bubble: { width: bubble, height: bubble * 0.75 },
    tail: { up: h * 0.68, out: h * 0.13 },
  });

  it("keep off the reel on a wide screen", () => {
    const s = sizes(1440, 900, 170);
    const reel = { left: 420, right: 815, top: 90, bottom: 790, weight: 1 };
    const panel = { left: 990, right: 1278, top: 200, bottom: 700, weight: 0.5 };
    expect(seatAt({ x: 332, y: 420 }, [reel, panel], s).bubble.right).toBeLessThanOrEqual(reel.left);
    expect(seatAt({ x: 903, y: 420 }, [reel, panel], s).bubble.left).toBeGreaterThanOrEqual(reel.right);
  });

  it("stay on a phone's screen", () => {
    for (const [w, h] of [[320, 568], [360, 640], [390, 844], [430, 932]]) {
      const s = sizes(w, h, Math.min(124, h * 0.17), Math.min(180, w * 0.45));
      for (const x of [63, w / 2]) {
        const { bubble } = seatAt({ x, y: h - 60 }, [], s);
        expect(bubble.left).toBeGreaterThanOrEqual(0);
        expect(bubble.right).toBeLessThanOrEqual(w);
        expect(bubble.top).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
