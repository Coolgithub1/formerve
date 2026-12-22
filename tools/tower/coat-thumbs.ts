// Cuts the little thumbs out of the lining of the watcher's open coat, one per personality type:
//   public/tower/coat-thumbs/<TYPE>.png   a single hanging thumb (hook, link and all) on
//                                         transparency, toned like the tower photo, stood upright
//                                         so it hangs straight down from its hook, the hook's top
//                                         at the middle of the image's top edge
//   src/components/results/coatThumbSizes.json  each image's size, and how far down its top edge
//                                         the hook's top is (the point it swings from)
//
//   npx tsx tools/tower/coat-thumbs.ts
//
// Source: tools/tower/thumb-open-source.jpg (864×1152). The thumbs hang so close together that
// no colour key separates them from their neighbours, so each one is cut with a hand-placed
// shape: a capsule from the top of its stirrup to its fingertip (snapped onto the skin's actual
// edges by fit()), a thin one for the link above it, a little extra width where a ring sits, and
// pieces for whatever hangs off it (paper tags, keyed against the lining, and their hooks).
// The edges are soft.
//
// The labels on the results page live in src/components/results/coatThumbs.ts.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { PNG } from "pngjs";
import { CIRCLE } from "../../src/components/tower/towerScene";

const SRC = "tools/tower/thumb-open-source.jpg";
const ROOM_SRC = "tools/tower/room-source.jpg";
const OUT_DIR = "public/tower/coat-thumbs";
const SIZES_OUT = "src/components/results/coatThumbSizes.json";
/** Output pixels per source pixel (the thumbs are only ~18 px wide in the photo). */
const SCALE = 3;
/** Transparent margin around each cut-out, in source pixels. */
const PAD = 3;
/** Half-width of the soft edge, in source pixels. */
const FEATHER = 0.75;
/** How far (source px) the fit may slide a thumb sideways from where it was placed. */
const MAX_SHIFT = 1.5;
/** How far a ring stands out past the skin on either side. */
const RING_PROUD = 1.3;
/** Half-width of the wire link above each stirrup. */
const LINK_R = 2.6;
/** The coat lining is darker than the room's average; this lifts the thumbs a touch. */
const GAIN = 1.04;

type Pt = [number, number];
type Extra = { capsule: [Pt, Pt, number] } | { poly: Pt[] };
type Thumb = {
  /** top of the wire link it hangs from */
  hook: Pt;
  /** top of the metal stirrup that caps the thumb */
  stirrup: Pt;
  /** the bottom of the fingertip */
  tip: Pt;
  /** half-width of the thumb (and any ring on it) */
  r: number;
  extras?: Extra[];
  /** leave the shape exactly as placed (a tag over the thumb hides its edges from the fit) */
  noFit?: boolean;
  /** the rows a ring covers (it stands a little proud of the skin, so gets a little more width) */
  ring?: [number, number];
};

// Coordinates are pixels of the source photo, read off zoomed crops of it.
const THUMBS: Record<string, Thumb> = {
  // the big white watch-face ring, centre panel, fourth row
  INTJ: { hook: [497, 831], stirrup: [498, 842], tip: [504.5, 900], r: 10, ring: [860, 878] },
  // the dial ring, centre panel, third row
  INTP: { hook: [389, 747.5], stirrup: [389, 760], tip: [386, 819], r: 10, ring: [785, 799] },
  // the gold signet, centre panel, bottom row
  ENTJ: { hook: [365, 912.5], stirrup: [365, 926], tip: [357, 984], r: 10, ring: [948, 961] },
  // the leaning one with the wide silver band, centre panel, second row
  ENTP: { hook: [330, 651], stirrup: [329, 664], tip: [315.5, 718], r: 9, ring: [685, 697.5] },
  // the blue stone, centre panel, fourth row
  INFJ: { hook: [366.5, 828], stirrup: [366, 841], tip: [355, 894], r: 10, ring: [862.5, 876] },
  // the price tag, left of the coat, third row
  INFP: {
    hook: [270, 734],
    stirrup: [270, 747],
    tip: [275.5, 800],
    r: 8.6,
    noFit: true,
    extras: [{ poly: [[260.8, 760], [263.8, 756.5], [272, 756], [275.3, 759], [275.8, 794.5], [262.3, 794.5]] }],
  },
  // the thin gold band, right of the coat, second row
  ENFJ: { hook: [619, 652.5], stirrup: [619, 668], tip: [618.5, 718], r: 9.6, ring: [688, 697.5] },
  // the one with the price tag on a long hook, right of the coat, third row
  ENFP: {
    hook: [635, 727],
    stirrup: [635.5, 740],
    tip: [634, 794],
    r: 8.6,
    extras: [
      // its hook, from the rail down (the curl over the top would poke up past the rail)
      { capsule: [[648.6, 727], [650.5, 746], 1.4] },
      { poly: [[644.2, 751.5], [646.7, 747], [654.2, 744.8], [658.3, 746.8], [659.8, 750.6], [660, 777], [645.6, 777.8]] },
    ],
  },
  // a plain one, centre panel, top row
  ISTJ: { hook: [416.5, 579], stirrup: [416.5, 594], tip: [416, 650.5], r: 10 },
  // the twisted silver ring, left of the coat, fourth row
  ISFJ: { hook: [251, 806.5], stirrup: [251, 820.5], tip: [253.5, 874], r: 9.4, ring: [842.5, 852] },
  // the dark stone, right of the coat, fourth row
  ESTJ: { hook: [601, 809], stirrup: [601, 821.5], tip: [595.5, 874], r: 9.4, ring: [841, 855] },
  // the gold ring with the green stone, centre panel, bottom row
  ESFJ: { hook: [498.5, 912.5], stirrup: [498.5, 926.5], tip: [502.5, 985.5], r: 10.3, ring: [948, 960] },
  // the silver band, right of the coat, bottom row
  ISTP: { hook: [627.5, 886], stirrup: [627.5, 900], tip: [626.5, 953.5], r: 9.5, ring: [923, 932] },
  // the ornate silver ring, centre panel, second row
  ISFP: { hook: [497.5, 661.5], stirrup: [498.3, 671.5], tip: [506, 730.5], r: 9.6, ring: [695, 708] },
  // the price tag, centre panel, second row
  ESTP: {
    hook: [536.9, 655.5],
    stirrup: [537, 665.5],
    tip: [541, 721],
    r: 8.6,
    noFit: true,
    extras: [
      { capsule: [[549.7, 655.5], [550, 672], 1.5] },
      { poly: [[543.5, 676], [546.2, 672.5], [554.4, 672.3], [555.8, 675.6], [556, 706.5], [547.4, 707]] },
    ],
  },
  // the two-tone band, right of the coat, second row
  ESFP: { hook: [601.9, 658.8], stirrup: [601.9, 671], tip: [600.5, 725], r: 8.6, ring: [694, 699.5], noFit: true },
};

// ---------- reading images ----------
function probe(path: string) {
  const [width, height] = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", path])
    .toString()
    .trim()
    .split(",")
    .map(Number);
  return { width, height };
}
function readRgb(path: string, filter?: string) {
  const args = ["-v", "error", "-i", path];
  if (filter) args.push("-vf", filter);
  const data = execFileSync("ffmpeg", [...args, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 512 * 1024 * 1024 });
  return data;
}

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lum = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

// ---------- the tower's tone: the room's average colour per unit of brightness ----------
// (the same tint tools/tower/compose.ts gives the thumb in the tower, so these match him)
const room = probe(ROOM_SRC);
const roomData = readRgb(ROOM_SRC);
let tr = 0, tg = 0, tb = 0, tl = 0;
for (let y = 0; y < room.height; y += 2) {
  for (let x = 0; x < room.width; x += 2) {
    if ((x - CIRCLE.x) ** 2 + (y - CIRCLE.y) ** 2 > (CIRCLE.r * 0.9) ** 2) continue;
    const i = (y * room.width + x) * 3;
    tr += roomData[i];
    tg += roomData[i + 1];
    tb += roomData[i + 2];
    tl += lum(roomData[i], roomData[i + 1], roomData[i + 2]);
  }
}
const tint = [tr / tl, tg / tl, tb / tl];

// ---------- the photo, upscaled once with lanczos (and a light sharpen) ----------
const src = probe(SRC);
const UW = src.width * SCALE;
const UH = src.height * SCALE;
const up = readRgb(SRC, `scale=${UW}:${UH}:flags=lanczos,unsharp=5:5:0.55:5:5:0`);

/** Bilinear sample of the upscaled photo at a source-pixel position. */
function sample(sx: number, sy: number): [number, number, number] {
  const ux = clamp((sx + 0.5) * SCALE - 0.5, 0, UW - 1.001);
  const uy = clamp((sy + 0.5) * SCALE - 0.5, 0, UH - 1.001);
  const x0 = Math.floor(ux);
  const y0 = Math.floor(uy);
  const fx = ux - x0;
  const fy = uy - y0;
  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const a = up[(y0 * UW + x0) * 3 + c];
    const b = up[(y0 * UW + x0 + 1) * 3 + c];
    const d = up[((y0 + 1) * UW + x0) * 3 + c];
    const e = up[((y0 + 1) * UW + x0 + 1) * 3 + c];
    out[c] = (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy;
  }
  return out;
}

// ---------- shapes, as signed distances (negative inside) ----------
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
const len = (a: Pt) => Math.hypot(a[0], a[1]);
const norm = (a: Pt): Pt => [a[0] / len(a), a[1] / len(a)];

function segDist(p: Pt, a: Pt, b: Pt) {
  const ab = sub(b, a);
  const t = clamp(dot(sub(p, a), ab) / Math.max(1e-9, dot(ab, ab)));
  return len(sub(p, [a[0] + ab[0] * t, a[1] + ab[1] * t]));
}
const sdCapsule = (p: Pt, a: Pt, b: Pt, r: number) => segDist(p, a, b) - r;
function sdPoly(p: Pt, poly: Pt[]) {
  let d = Infinity;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    d = Math.min(d, segDist(p, poly[j], poly[i]));
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside ? -d : d;
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
/** Coverage of a shape from its signed distance: a soft edge FEATHER wide either side. */
const cover = (sd: number) => clamp(0.5 - sd / (2 * FEATHER));
/** Near a shape's edge (within EDGE_BAND), let the pixel's colour decide too; deep inside, don't. */
const EDGE_BAND = 3.2;
const keyed = (sd: number, key: number, band = EDGE_BAND) => {
  const w = clamp((sd + band) / 1.2);
  return cover(sd) * (1 - w + w * key);
};
/** How much a pixel looks like thumb: lit skin is pink (red well above green), the nails are
 * nearly white; the lining is khaki (barely redder than green) or, in shadow, dark brown. */
function skinKey(r: number, g: number, b: number) {
  const l = lum(r, g, b);
  const red = smooth(0.15, 0.22, (r - g) / Math.max(r, 1));
  const nail = smooth(182, 200, l);
  return Math.max(red, nail) * smooth(82, 118, l);
}
/** How much a pixel looks like paper tag: much brighter than the lining around it. */
const paperKey = (r: number, g: number, b: number) => smooth(118, 160, lum(r, g, b));

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : NaN;
};

/** Snaps a hand-placed thumb onto the photo: below its stirrup, finds the skin's left and right
 * edges row by row (rows crossed by a ring or a nail, which aren't skin-coloured, are skipped),
 * then centres the thumb between them and takes their median half-width. The hand-placed width
 * stays the upper bound, so a touching neighbour can't widen it. */
function fit(t: Thumb): Thumb {
  if (t.noFit) return t;
  const L = len(sub(t.tip, t.stirrup));
  const dir = norm(sub(t.tip, t.stirrup));
  const perp: Pt = [dir[1], -dir[0]];
  const isSkin = (p: Pt) => skinKey(...sample(p[0], p[1])) >= 0.5;
  const rows: { d: number; mid: number; half: number }[] = [];
  for (let d = 17; d <= L - 7; d += 0.5) {
    const c: Pt = [t.stirrup[0] + dir[0] * d, t.stirrup[1] + dir[1] * d];
    const edge = (side: number) => {
      for (let u = 0.5; u <= t.r + 1; u += 0.25) {
        if (!isSkin([c[0] + perp[0] * u * side, c[1] + perp[1] * u * side])) return u;
      }
      return t.r + 1;
    };
    const right = edge(1);
    const left = edge(-1);
    if (left < 0.5 * t.r || right < 0.5 * t.r) continue; // a ring, or the nail
    rows.push({ d, mid: (right - left) / 2, half: (right + left) / 2 });
  }
  if (rows.length < 8) return t;
  // slide sideways onto the skin's middle (a little at most: the hand placement is close), and
  // take the skin's width, plus a hair for the shaded rim, which reads as roundness
  const shift = clamp(median(rows.map((x) => x.mid)), -MAX_SHIFT, MAX_SHIFT);
  const move = (p: Pt): Pt => [p[0] + perp[0] * shift, p[1] + perp[1] * shift];
  const r = clamp(median(rows.map((x) => x.half)) + 0.6, t.r - 2.5, t.r);
  return { ...t, stirrup: move(t.stirrup), tip: move(t.tip), r };
}

/** How opaque the cut-out is at p, given the photo's colour there. */
function alphaAt(p: Pt, t: Thumb, rgb: [number, number, number]) {
  const dir = norm(sub(t.tip, t.stirrup));
  const a: Pt = [t.stirrup[0] + dir[0] * t.r, t.stirrup[1] + dir[1] * t.r];
  const b: Pt = [t.tip[0] - dir[0] * t.r, t.tip[1] - dir[1] * t.r];
  let alpha = cover(sdCapsule(p, a, b, t.r));
  if (t.ring) {
    // a ring stands a little proud of the skin
    const at = (y: number): Pt => {
      const d = (y - t.stirrup[1]) / dir[1];
      return [t.stirrup[0] + dir[0] * d, t.stirrup[1] + dir[1] * d];
    };
    const r0 = at(t.ring[0]);
    const r1 = at(t.ring[1]);
    const half = (t.ring[1] - t.ring[0]) / 2;
    const mid: Pt = [(r0[0] + r1[0]) / 2, (r0[1] + r1[1]) / 2];
    const perp: Pt = [dir[1], -dir[0]];
    const w = Math.max(0, t.r + RING_PROUD - half);
    alpha = Math.max(alpha, cover(sdCapsule(p, [mid[0] - perp[0] * w, mid[1] - perp[1] * w], [mid[0] + perp[0] * w, mid[1] + perp[1] * w], half)));
  }
  alpha = Math.max(alpha, cover(sdCapsule(p, t.hook, t.stirrup, LINK_R)));
  for (const e of t.extras ?? []) {
    alpha = Math.max(alpha, "capsule" in e ? cover(sdCapsule(p, ...e.capsule)) : keyed(sdPoly(p, e.poly), paperKey(...rgb), 2.4));
  }
  return alpha;
}

// ---------- cut each one out, stood upright ----------
mkdirSync(OUT_DIR, { recursive: true });
const sizes: Record<string, { width: number; height: number; hookY: number }> = {};
for (const [code, placed] of Object.entries(THUMBS)) {
  const t = fit(placed);
  const f = (p: Pt) => p.map((v) => v.toFixed(1)).join(",");
  console.log(`${code}: stirrup ${f(placed.stirrup)}→${f(t.stirrup)}  tip ${f(placed.tip)}→${f(t.tip)}  r ${placed.r}→${t.r.toFixed(2)}`);
  // the frame: v runs down the line from hook to fingertip, u across it
  const ax = norm(sub(t.tip, t.hook));
  const perp: Pt = [ax[1], -ax[0]];
  const toFrame = (p: Pt): Pt => [dot(sub(p, t.hook), perp), dot(sub(p, t.hook), ax)];

  // how far the shape reaches in that frame
  const pts: Pt[] = [t.hook, t.tip];
  for (const e of t.extras ?? []) pts.push(...("capsule" in e ? [e.capsule[0], e.capsule[1]] : e.poly));
  let umax = t.r;
  let vmin = 0;
  let vmax = 0;
  for (const p of pts) {
    const [u, v] = toFrame(p);
    umax = Math.max(umax, Math.abs(u) + 2.5);
    vmin = Math.min(vmin, v - 2.5);
    vmax = Math.max(vmax, v);
  }
  const U = Math.ceil(umax + PAD);
  const V0 = Math.floor(vmin - PAD);
  const V1 = Math.ceil(vmax + PAD);
  const W = 2 * U * SCALE;
  const H = (V1 - V0) * SCALE;

  const png = new PNG({ width: W, height: H });
  for (let oy = 0; oy < H; oy++) {
    for (let ox = 0; ox < W; ox++) {
      const u = -U + (ox + 0.5) / SCALE;
      const v = V0 + (oy + 0.5) / SCALE;
      const p: Pt = [t.hook[0] + v * ax[0] + u * perp[0], t.hook[1] + v * ax[1] + u * perp[1]];
      const [r, g, b] = sample(p[0], p[1]);
      const alpha = alphaAt(p, t, [r, g, b]);
      const o = (oy * W + ox) * 4;
      if (alpha <= 0) continue;
      const l = lum(r, g, b) * GAIN;
      png.data[o] = Math.round(clamp(l * tint[0], 0, 255));
      png.data[o + 1] = Math.round(clamp(l * tint[1], 0, 255));
      png.data[o + 2] = Math.round(clamp(l * tint[2], 0, 255));
      png.data[o + 3] = Math.round(alpha * 255);
    }
  }
  writeFileSync(`${OUT_DIR}/${code}.png`, PNG.sync.write(png));
  sizes[code] = { width: W, height: H, hookY: -V0 * SCALE };
  console.log(`${code}.png  ${W}×${H}`);
}

writeFileSync(SIZES_OUT, JSON.stringify(sizes, null, 2) + "\n");

// ---------- optional: where the shapes landed, for checking them ----------
//   npx tsx tools/tower/coat-thumbs.ts --overlay some.png
// writes the coat (x 180–700, y 560–1000) at 3×, with everything outside the cut-outs dimmed.
const overlayAt = process.argv.indexOf("--overlay");
if (overlayAt > 0) {
  const X0 = 180, Y0 = 560, OW = 520, OH = 440;
  const fitted = Object.values(THUMBS).map(fit);
  const png = new PNG({ width: OW * SCALE, height: OH * SCALE });
  for (let oy = 0; oy < png.height; oy++) {
    for (let ox = 0; ox < png.width; ox++) {
      const p: Pt = [X0 + (ox + 0.5) / SCALE - 0.5, Y0 + (oy + 0.5) / SCALE - 0.5];
      const rgb = sample(p[0], p[1]);
      let a = 0;
      for (const t of fitted) {
        if (Math.abs(p[0] - t.tip[0]) > 40 || p[1] < t.hook[1] - 25 || p[1] > t.tip[1] + 25) continue;
        a = Math.max(a, alphaAt(p, t, rgb));
      }
      const o = (oy * png.width + ox) * 4;
      for (let c = 0; c < 3; c++) png.data[o + c] = Math.round(rgb[c] * (0.22 + 0.78 * a));
      png.data[o + 3] = 255;
    }
  }
  writeFileSync(process.argv[overlayAt + 1], PNG.sync.write(png));
}
