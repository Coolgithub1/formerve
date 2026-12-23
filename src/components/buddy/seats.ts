// Where the speech bubble goes when a thumb sits on their button: to whichever side hides the least.

export type Rect = { left: number; top: number; right: number; bottom: number };
/** Something they'd rather not cover, and how much they mind. */
export type Obstacle = Rect & { weight: number };
/** Where they sit. */
export type Spot = { x: number; y: number };
export type Seat = Spot & {
  /** The bubble is on their left. */
  flip: boolean;
  bubble: Rect;
};

export type Sizes = {
  view: { width: number; height: number };
  body: { width: number; height: number };
  bubble: { width: number; height: number };
  /** The tail's tip, from where they sit: up, and sideways (toward the bubble). */
  tail: { up: number; out: number };
};

const EDGE = 8;
const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

export function seatAt(spot: Spot, obstacles: Obstacle[], { view, bubble, tail }: Sizes): Seat {
  const sides = [false, true].map((flip) => {
    const tipX = spot.x + (flip ? -tail.out : tail.out);
    const wanted = flip ? tipX - bubble.width : tipX;
    // nudged back in when it would poke out of the screen
    const left = Math.min(Math.max(wanted, EDGE), view.width - bubble.width - EDGE);
    const bottom = Math.max(spot.y - tail.up, bubble.height + EDGE);
    const box: Rect = { left, right: left + bubble.width, top: bottom - bubble.height, bottom };
    const hidden = obstacles.reduce((sum, o) => sum + o.weight * overlap(box, o), 0);
    // nudged, the tail leaves the mouth
    return { flip, bubble: box, cost: hidden + Math.abs(left - wanted) * bubble.height * 4 };
  });
  const { flip, bubble: box } = sides[1].cost < sides[0].cost ? sides[1] : sides[0];
  return { ...spot, flip, bubble: box };
}
