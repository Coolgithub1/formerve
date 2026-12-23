// Where things are in the tower-room photo (public/tower/room.jpg, 1024×1024, a fisheye view
// from inside the watchtower's lantern room), in its own pixels. Shared by the page and by
// tools/tower/compose.ts, which seats the thumb and draws the depth map from these numbers.

export const ROOM = { width: 1024, height: 1024 };

/** The fisheye picture circle; outside it the photo is black. */
export const CIRCLE = { x: 512, y: 512, r: 505 };

/** The stool beside the desk: the thumb sits here, coat hem on the seat. */
export const SEAT = { x: 576, y: 645 };
/** The thumb's height on the stool, from the coat hem to the top of the hat, in room pixels. */
export const THUMB_HEIGHT = 205;

/** Where the bad thumb (the lady in the fur coat) perches: on the stair's handrail, beside him. */
export const PERCH = { x: 690, y: 641 };
/** Her height, from the bottom of the thumb to the top of her hair, in room pixels. */
export const LADY_HEIGHT = 207;

/**
 * Nearness (0 = far, 1 = nearest) of the things the depth map paints over the room's general
 * shape. Outside the windows is 0; the room's walls and ceiling about 0.42.
 */
export const DEPTH = {
  outside: 0.04,
  room: 0.42,
  desk: 0.62,
  stool: 0.64,
  thumb: 0.66,
  post: 0.8,
};

/** The writing desk, telescope (tube and tripod) and lamp, traced closely: anything they miss
 * or overreach shows as a hard line in the blur. */
export const DESK = [
  "394,558 432,546 586,552 590,580 588,700 452,705 452,748 394,748",
  "406,494 408,484 414,481 514,520 510,532",
  "452,515 426,572 476,572",
  "520,515 540,515 541,570 519,570",
];
/** The stool's seat and legs. */
export const STOOL = "546,628 606,628 612,640 614,756 540,756 544,640";
/** The newel post at the top of the stair, nearest of all. */
export const POST = "500,655 530,655 532,960 498,960";
