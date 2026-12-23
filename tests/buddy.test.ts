import { describe, expect, it } from "vitest";
import { commentator, LINES, moodsOf, PHONE_LINES, type Scroll } from "@/components/buddy/lines";
import { choosePerch, floorSpots, phoneSpots, type Sizes } from "@/components/buddy/perches";
import { isScrollOn } from "@/hooks/useScrollOn";
import { fitText } from "@/components/tower/fitText";

const scroll = (side: "L" | "R", reactionMs = 4000, watchFraction = 0.4): Scroll => ({
  decision: side === "R" ? "like" : "dislike",
  reactionMs,
  watchFraction,
  position: 0,
});
const run = (sides: string, ms?: number) => [...sides].map((s) => scroll(s as "L" | "R", ms));

describe("the watcher's comments", () => {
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
      said.push(say(scrolls));
    }
    expect(said.every(Boolean)).toBe(true);
    expect(said.some((l, i) => i > 0 && l === said[i - 1])).toBe(false);
    expect(new Set(said.slice(0, 8)).size).toBe(8);
  });

  it("keeps every line readable in his bubble", () => {
    for (const line of [...Object.values(LINES), ...Object.values(PHONE_LINES)].flat()) expect(fitText(line, 20).fontSize, line).toBeGreaterThan(8);
  });
});

describe("on a phone", () => {
  it("never talks about left and right", () => {
    const say = commentator(() => 0);
    const scrolls: Scroll[] = [];
    const sides = "RRRRRLLLLLRLRLRLRRLLRRRRLLLLRLRLRR";
    for (const s of sides) {
      scrolls.push(scroll(s as "L" | "R"));
      expect(say(scrolls, true)).not.toMatch(/\b(left|right|zig|direction)\b/i);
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

describe("where he lands", () => {
  const sizes = (width: number, height: number, h: number): Sizes => ({
    view: { width, height },
    body: { width: h / 2, height: h },
    bubble: { width: h * 1.45, height: h * 1.09 },
    tail: { up: h * 0.71, out: h * 0.13 },
  });

  it("keeps off the reel on a wide screen, always moves, and stays on screen", () => {
    const s = sizes(1440, 900, 170);
    const reel = { left: 420, right: 815, top: 90, bottom: 790, weight: 1 };
    let last = null;
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const p = choosePerch(floorSpots(s), [reel], s, last);
      expect(p.bubble.left >= reel.right || p.bubble.right <= reel.left).toBe(true);
      expect(p.bubble.left).toBeGreaterThanOrEqual(0);
      expect(p.bubble.right).toBeLessThanOrEqual(1440);
      if (last) expect(Math.hypot(last.x - p.x, last.y - p.y)).toBeGreaterThan(50);
      seen.add(p.x);
      last = p;
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });

  it("leaps in front of a phone's reel without covering the like button or its hint", () => {
    for (const [w, h] of [[320, 568], [360, 640], [390, 844], [430, 932]]) {
      const body = Math.min(150, h * 0.2, w * 0.38);
      const bubble = Math.min(180, w * 0.45);
      const s: Sizes = { view: { width: w, height: h }, body: { width: body * 0.49, height: body }, bubble: { width: bubble, height: bubble * 0.75 }, tail: { up: body * 0.7, out: body * 0.13 } };
      const heart = { left: w / 2 - 40, right: w / 2 + 40, top: h - 126, bottom: h - 46, weight: 8 };
      let last = null;
      for (let i = 0; i < 40; i++) {
        const p = choosePerch([...phoneSpots(s, heart.top), { x: w / 2, y: heart.top + 3 }], [heart], s, last);
        expect(p.bubble.bottom).toBeLessThanOrEqual(heart.top + 3);
        expect(p.bubble.top).toBeGreaterThanOrEqual(0);
        if (p.y > heart.top + 3) expect(Math.abs(p.x - w / 2)).toBeGreaterThan(40 + s.body.width / 2);
        if (last) expect(p).not.toMatchObject({ x: last.x, y: last.y });
        last = p;
      }
    }
  });

  it("still finds somewhere on a phone", () => {
    const s = sizes(375, 812, 92);
    const p = choosePerch(floorSpots(s), [{ left: 46, right: 329, top: 60, bottom: 563, weight: 1 }], s, null);
    expect(p.bubble.left).toBeGreaterThanOrEqual(0);
    expect(p.bubble.right).toBeLessThanOrEqual(375);
  });
});
