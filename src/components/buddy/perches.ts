// Where the little watcher can land: the floor, the buttons, the top of the live receipt. He goes
// somewhere new each time, picking among the places where he and his speech bubble hide the least.

export type Rect = { left: number; top: number; right: number; bottom: number };
/** Something he'd rather not cover, and how much he minds. */
export type Obstacle = Rect & { weight: number };
/** A spot for his feet. */
export type Spot = { x: number; y: number };
export type Perch = Spot & {
  /** The bubble is on his left. */
  flip: boolean;
  bubble: Rect;
};

export type Sizes = {
  view: { width: number; height: number };
  body: { width: number; height: number };
  bubble: { width: number; height: number };
  /** The tail's tip, from his feet: up, and sideways (toward the bubble). */
  tail: { up: number; out: number };
};

const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const area = (r: Rect) => (r.right - r.left) * (r.bottom - r.top);

/** The floor, either side of the reel. */
export function floorSpots({ view, body }: Sizes): Spot[] {
  const from = body.width / 2 + 10;
  const to = view.width - from;
  return [0, 0.2, 0.8, 1].map((f) => ({ x: from + (to - from) * f, y: view.height }));
}

/** On phones, in front of the reel: up and down both sides, never so low that he or his bubble covers the like button. */
export function phoneSpots({ view, body, tail }: Sizes, buttonTop: number): Spot[] {
  const lowest = buttonTop + tail.up - 10;
  const side = body.width / 2 + 10;
  return [view.height * 0.46, view.height * 0.66, lowest].flatMap((y) => [side, view.width - side].map((x) => ({ x, y: Math.min(y, lowest) })));
}

export function choosePerch(spots: Spot[], obstacles: Obstacle[], sizes: Sizes, last: Spot | null, random: () => number = Math.random): Perch {
  const { view, body, bubble, tail } = sizes;
  const screen: Rect = { left: 0, top: 0, right: view.width, bottom: view.height };
  const options = spots.flatMap((spot) =>
    [false, true].map((flip) => {
      const tipX = spot.x + (flip ? -tail.out : tail.out);
      // nudged back in when it would poke out of the screen
      const left = Math.min(Math.max(flip ? tipX - bubble.width : tipX, 14), view.width - bubble.width - 14);
      const bottom = spot.y - tail.up;
      const box: Rect = { left, right: left + bubble.width, top: bottom - bubble.height, bottom };
      const him: Rect = { left: spot.x - body.width / 2, right: spot.x + body.width / 2, top: spot.y - body.height, bottom: spot.y };
      const hidden = obstacles.reduce((sum, o) => sum + o.weight * (overlap(box, o) + overlap(him, o)), 0);
      const outside = area(box) - overlap(box, screen) + (area(him) - overlap(him, screen));
      const shifted = Math.abs(left - (flip ? tipX - bubble.width : tipX)) * bubble.height * 4; // else the tail leaves his mouth
      const same = last !== null && Math.hypot(last.x - spot.x, last.y - spot.y) < body.width;
      return { ...spot, flip, bubble: box, cost: hidden + outside * 6 + shifted + (same ? Infinity : 0) };
    }),
  );
  options.sort((a, b) => a.cost - b.cost);
  // anywhere nearly as good as the best spot, so he keeps moving around
  const room = area({ left: 0, top: 0, right: bubble.width, bottom: bubble.height });
  const good = options.filter((o) => o.cost <= options[0].cost + room * 0.35);
  const { x, y, flip, bubble: box } = good[Math.floor(random() * good.length)] ?? options[0];
  return { x, y, flip, bubble: box };
}
