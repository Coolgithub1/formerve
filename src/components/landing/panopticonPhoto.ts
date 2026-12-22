// Where things are in the landing photo (public/landing/panopticon.jpg), in its own pixels.
// The page draws its lights in these coordinates, so they stay on the architecture at any size.

export const PHOTO = { width: 1326, height: 738 };

/** The photograph inside the print's white border; the beam and its light stay inside it. */
export const INNER = { x0: 28, y0: 29, x1: 1297, y1: 709 };

/** The tower's glass lantern room. */
export const LANTERN = { x0: 609, y0: 66, x1: 716, y1: 111 };
/** Where the searchlight leaves the lantern. */
export const BEAM_ORIGIN = { x: 663, y: 92 };

/** The arched door at the foot of the tower. */
export const DOOR = { x0: 646, y0: 449, x1: 679, y1: 513 };

/**
 * The tower's silhouette from the balcony down. When the beam lands behind the tower (on the
 * galleries) the light is hidden here, so it seems to pass behind it.
 */
export const TOWER = "586,142 589,108 739,108 741,142 728,160 725,175 729,420 731,515 600,515 601,420 602,175 598,160";
/** Below this line the beam is landing on the yard in front of the tower, so the tower no longer hides it. */
export const TOWER_FRONT_Y = 455;

/**
 * The two curved walls in the foreground, and everything in front of them down to the bottom of
 * the photo (the ground outside the ring, which the tower's light cannot reach). Light always
 * passes behind them. The top edge runs a few pixels above the walls' coping, so none leaks over.
 */
export const FRONT_WALLS = [
  "0,424 88,411 100,419 115,449 150,469 200,486 250,496 300,505 350,510 400,514 450,516 488,517 506,522 506,738 0,738",
  "820,522 830,516 890,514 950,508 1000,501 1050,494 1100,481 1150,464 1190,444 1215,424 1230,411 1242,413 1326,424 1326,738 820,738",
];

/**
 * Where the beam points while nobody moves the mouse: it sweeps along the galleries and
 * drifts between floors. `t` is in seconds.
 */
export function patrolPoint(t: number) {
  const x = 663 + 380 * Math.sin(t * 0.32);
  const y = 345 + 75 * Math.sin(t * 0.71 + 1);
  return { x, y };
}
