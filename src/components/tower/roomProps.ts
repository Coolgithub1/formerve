// The things on the watcher's desk that answer a click, in the tower-room photo's own pixels
// (public/tower/room.jpg, 1024×1024; see towerScene.ts). Each is a generous rectangle round the
// object, so it is easy to hit. They do not overlap each other; the lamp stands in front of the
// thumb's coat and so overlaps the left edge of his rectangle (thumbRect.json): stack its button
// above his.

export type RoomRect = { x: number; y: number; width: number; height: number };

/** The brass telescope on its tripod, tube and legs, left of the thumb. */
export const TELESCOPE: RoomRect = { x: 400, y: 474, width: 116, height: 86 };

/** The open notebook and loose papers on the desk top, below the telescope. */
export const DOSSIER: RoomRect = { x: 456, y: 562, width: 70, height: 32 };

/** The glass oil lamp at the right end of the desk, against the thumb's coat. */
export const LAMP: RoomRect = { x: 516, y: 510, width: 26, height: 54 };

/** The lamp's flame, inside its glass chimney: the centre of its glow and how far it reaches. */
export const LAMP_LIGHT = { x: 531, y: 533, r: 64 };

/** All three, by name, for mounting buttons in a loop. */
export const ROOM_PROPS = { telescope: TELESCOPE, dossier: DOSSIER, lamp: LAMP } as const;

/** A rectangle as CSS left/top/width/height percentages of the room square (the `.tower-cam`). */
export function roomRectStyle(r: RoomRect, size = 1024) {
  const pct = (n: number) => `${(n / size) * 100}%`;
  return { left: pct(r.x), top: pct(r.y), width: pct(r.width), height: pct(r.height) };
}
