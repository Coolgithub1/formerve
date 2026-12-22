// Builds the tower room from its sources:
//   public/tower/room.jpg   the lantern-room photo with the trench-coat thumb seated on the stool,
//                           cut out of its white background and toned to match the old photo
//   public/tower/depth.png  how near each spot is (white = near), which the page's live focus
//                           blur reads; depth-open.png is the same with his coat open
//   public/tower/room-empty.jpg           the room without him, and
//   public/tower/thumb.png, thumb-open.png, mustache.png  him at full size (coat closed and
//                           coat open) with his mustache as its own layer:
//                           the page draws these itself for the close-up, and moves the mustache
//   src/components/tower/thumbRect.json  where the thumb ended up, his face, and the mustache's
//                           pivot, for clicking him and zooming onto his face
//
//   npx tsx tools/tower/compose.ts
//
// Sources: tools/tower/room-source.jpg (1024×1024), and tools/tower/thumb-source.jpg and
// thumb-open-source.jpg (the thumb on white, coat closed and open).

import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { PNG } from "pngjs";
import { CIRCLE, DEPTH, DESK, POST, ROOM, SEAT, STOOL, THUMB_HEIGHT } from "../../src/components/tower/towerScene";

const ROOM_SRC = "tools/tower/room-source.jpg";
const THUMB_SRC = "tools/tower/thumb-source.jpg";
/** The same thumb holding his coat open (the same size, with him in the same place). */
const THUMB_OPEN_SRC = "tools/tower/thumb-open-source.jpg";
/** Rows of the thumb photo below this are the stand under the coat, not the figure. */
const THUMB_CUT_Y = 1022;
/** He sits with the bright windows behind him, so a little darker than the room's average. */
const THUMB_GAIN = 0.82;
/** The mustache in the thumb photo (its pixels), the point it moves around, and the middle of
 * his face, where the camera zooms to. */
const MUSTACHE_SRC = { x0: 344, y0: 328, x1: 522, y1: 394 };
const MUSTACHE_PIVOT_SRC = { x: 432, y: 352 };
const FACE_SRC = { x: 432, y: 330 };

function readRgb(path: string) {
  const probe = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", path])
    .toString()
    .trim()
    .split(",")
    .map(Number);
  const [width, height] = probe;
  const data = execFileSync("ffmpeg", ["-v", "error", "-i", path, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], {
    maxBuffer: 256 * 1024 * 1024,
  });
  return { width, height, data };
}

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lum = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Mean of a float image over a (2r+1)² box, via a summed-area table. */
function boxBlur(src: Float32Array, w: number, h: number, r: number) {
  const sat = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += src[y * w + x];
      sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const s = sat[y1 * (w + 1) + x1] - sat[y0 * (w + 1) + x1] - sat[y1 * (w + 1) + x0] + sat[y0 * (w + 1) + x0];
      out[y * w + x] = s / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

const parse = (points: string) => points.split(" ").map((p) => p.split(",").map(Number) as [number, number]);
function inPolygon(x: number, y: number, poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ---------- the room, and its tone ----------
const room = readRgb(ROOM_SRC);
if (room.width !== ROOM.width || room.height !== ROOM.height) throw new Error(`room photo should be ${ROOM.width}×${ROOM.height}`);
const RW = room.width;
const RH = room.height;
// the room's tint: average colour per unit of brightness, inside the picture circle
let tr = 0, tg = 0, tb = 0, tl = 0;
for (let y = 0; y < RH; y += 2) {
  for (let x = 0; x < RW; x += 2) {
    if ((x - CIRCLE.x) ** 2 + (y - CIRCLE.y) ** 2 > (CIRCLE.r * 0.9) ** 2) continue;
    const i = (y * RW + x) * 3;
    tr += room.data[i];
    tg += room.data[i + 1];
    tb += room.data[i + 2];
    tl += lum(room.data[i], room.data[i + 1], room.data[i + 2]);
  }
}
const tint = [tr / tl, tg / tl, tb / tl];

// ---------- the thumb, coat closed and coat open: cut out of the white background ----------
// The two photos are the same figure in the same place (only the coat differs), so one crop
// rectangle, one mustache layer and one set of coordinates serve both.
function cutout(path: string) {
  const img = readRgb(path);
  const W = img.width;
  const H = img.height;
  const isPaper = (i: number) => {
    const r = img.data[i * 3];
    const g = img.data[i * 3 + 1];
    const b = img.data[i * 3 + 2];
    return Math.min(r, g, b) > 222 && Math.max(r, g, b) - Math.min(r, g, b) < 28;
  };
  // the background is the white connected to the edges (so white inside the figure stays)
  const bg = new Uint8Array(W * H);
  const queue: number[] = [];
  for (let x = 0; x < W; x++) queue.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y++) queue.push(y * W, y * W + W - 1);
  while (queue.length) {
    const i = queue.pop()!;
    if (bg[i] || !isPaper(i)) continue;
    bg[i] = 1;
    const x = i % W;
    const y = (i - x) / W;
    if (x > 0) queue.push(i - 1);
    if (x < W - 1) queue.push(i + 1);
    if (y > 0) queue.push(i - W);
    if (y < H - 1) queue.push(i + W);
  }
  let alpha = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) alpha[i] = bg[i] || Math.floor(i / W) > THUMB_CUT_Y ? 0 : 1;
  // soften the edge and pull it in a little, so no white fringe survives
  alpha = boxBlur(alpha, W, H, 2).map((a) => clamp((a - 0.45) / 0.55));
  let top = H, bottom = 0, left = W, right = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (alpha[y * W + x] < 0.5) continue;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  return { ...img, alpha, top, bottom, left, right };
}
const thumb = cutout(THUMB_SRC);
const open = cutout(THUMB_OPEN_SRC);
if (open.width !== thumb.width || open.height !== thumb.height) throw new Error("the two thumb photos should be the same size");
const TW = thumb.width;
const TH = thumb.height;
const alpha = thumb.alpha;
// the closed figure sets his size and seat; the layers cover both figures
const { top, bottom, left, right } = thumb;
const L = { top: Math.min(top, open.top), bottom: Math.max(bottom, open.bottom), left: Math.min(left, open.left), right: Math.max(right, open.right) };

// ---------- the close-up layers: the thumb at full size, his mustache on its own ----------
// The page draws these itself when it zooms onto him (the seated copy in room.jpg is far too
// small for a close-up), and moves the mustache while he talks. Under the mustache, the skin is
// filled in from the skin around it; each hair pixel's darkness against that skin gives its
// alpha, so the fine strands at the tips come out soft.
const cw = L.right - L.left + 1;
const ch = L.bottom - L.top + 1;
const toned = (r: number, g: number, b: number) => {
  const l = lum(r, g, b) * THUMB_GAIN;
  return [l * tint[0], l * tint[1], l * tint[2]];
};
const M = MUSTACHE_SRC;
const mw = M.x1 - M.x0 + 1;
const mh = M.y1 - M.y0 + 1;

/** The photo with the mustache painted out (skin), and how much hair each pixel had. */
function removeMustache(data: Buffer) {
  const skin = new Float32Array(TW * TH * 3);
  for (let i = 0; i < TW * TH * 3; i++) skin[i] = data[i];
  const hairAlpha = new Float32Array(TW * TH);
  // the hair, widened by 3 px so the fill starts on clean skin
  const dark = new Float32Array(mw * mh);
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      const i = (M.y0 + y) * TW + M.x0 + x;
      dark[y * mw + x] = lum(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]) < 115 ? 1 : 0;
    }
  }
  const fill = boxBlur(dark, mw, mh, 3).map((v) => (v > 0.04 ? 1 : 0));
  // start each column as a blend from the skin above to the skin below, then make every filled
  // pixel the mean of its neighbours, over and over, so the skin flows in smoothly from every
  // side (no streaks or blocks)
  for (let x = 0; x < mw; x++) {
    for (let y = 0; y < mh; y++) {
      if (!fill[y * mw + x]) continue;
      let end = y;
      while (end + 1 < mh && fill[(end + 1) * mw + x]) end++;
      const a = (M.y0 + y - 1) * TW + M.x0 + x;
      const b = (M.y0 + end + 1) * TW + M.x0 + x;
      for (let k = y; k <= end; k++) {
        const t = (k - y + 1) / (end - y + 2);
        const i = (M.y0 + k) * TW + M.x0 + x;
        for (let c = 0; c < 3; c++) skin[i * 3 + c] = skin[a * 3 + c] * (1 - t) + skin[b * 3 + c] * t;
      }
      y = end;
    }
  }
  for (let pass = 0; pass < 400; pass++) {
    for (let y = 1; y < mh - 1; y++) {
      for (let x = 1; x < mw - 1; x++) {
        if (!fill[y * mw + x]) continue;
        const i = (M.y0 + y) * TW + M.x0 + x;
        for (let c = 0; c < 3; c++) {
          skin[i * 3 + c] = (skin[(i - 1) * 3 + c] + skin[(i + 1) * 3 + c] + skin[(i - TW) * 3 + c] + skin[(i + TW) * 3 + c]) / 4;
        }
      }
    }
  }
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      if (!fill[y * mw + x]) continue;
      const i = (M.y0 + y) * TW + M.x0 + x;
      const l = lum(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
      const s = lum(skin[i * 3], skin[i * 3 + 1], skin[i * 3 + 2]);
      hairAlpha[i] = clamp((s - l - 6) / 70);
    }
  }
  return { skin, hairAlpha };
}

/** One figure as a toned layer over the shared crop (and, for the closed coat, the mustache). */
function layers(fig: ReturnType<typeof cutout>, withMustache: boolean) {
  const { skin, hairAlpha } = removeMustache(fig.data);
  const body = new PNG({ width: cw, height: ch });
  const stache = new PNG({ width: cw, height: ch });
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const i = (L.top + y) * TW + L.left + x;
      const o = (y * cw + x) * 4;
      const [br, bgc, bb] = toned(skin[i * 3], skin[i * 3 + 1], skin[i * 3 + 2]);
      body.data[o] = Math.round(clamp(br, 0, 255));
      body.data[o + 1] = Math.round(clamp(bgc, 0, 255));
      body.data[o + 2] = Math.round(clamp(bb, 0, 255));
      body.data[o + 3] = Math.round(fig.alpha[i] * 255);
      const a = hairAlpha[i];
      if (withMustache && a > 0) {
        // the hair's own colour: what's left after taking out the skin showing through
        const [cr, cg, cb] = toned(fig.data[i * 3], fig.data[i * 3 + 1], fig.data[i * 3 + 2]);
        const ha = Math.max(a, 0.15);
        stache.data[o] = Math.round(clamp((cr - (1 - a) * br) / ha, 0, 255));
        stache.data[o + 1] = Math.round(clamp((cg - (1 - a) * bgc) / ha, 0, 255));
        stache.data[o + 2] = Math.round(clamp((cb - (1 - a) * bb) / ha, 0, 255));
        stache.data[o + 3] = Math.round(a * 255);
      }
    }
  }
  return { body, stache };
}
const closedLayers = layers(thumb, true);
writeFileSync("public/tower/thumb.png", PNG.sync.write(closedLayers.body));
writeFileSync("public/tower/mustache.png", PNG.sync.write(closedLayers.stache));
writeFileSync("public/tower/thumb-open.png", PNG.sync.write(layers(open, false).body));
console.log(`wrote public/tower/thumb.png, thumb-open.png and mustache.png (${cw}×${ch})`);

// ---------- seat him: scale down (area average, premultiplied) and tone to match ----------
const scale = THUMB_HEIGHT / (bottom - top + 1);
const dw = Math.ceil((right - left + 1) * scale);
const dh = Math.ceil((bottom - top + 1) * scale);
const ox = Math.round(SEAT.x - dw / 2);
const oy = Math.round(SEAT.y - dh);
const small = new Float32Array(dw * dh * 4); // premultiplied r, g, b, a
for (let dy = 0; dy < dh; dy++) {
  const sy0 = top + dy / scale;
  const sy1 = Math.min(bottom + 1, top + (dy + 1) / scale);
  for (let dx = 0; dx < dw; dx++) {
    const sx0 = left + dx / scale;
    const sx1 = Math.min(right + 1, left + (dx + 1) / scale);
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let sy = Math.floor(sy0); sy < Math.ceil(sy1); sy++) {
      for (let sx = Math.floor(sx0); sx < Math.ceil(sx1); sx++) {
        const i = sy * TW + sx;
        const al = alpha[i];
        const l = lum(thumb.data[i * 3], thumb.data[i * 3 + 1], thumb.data[i * 3 + 2]) * THUMB_GAIN;
        r += l * tint[0] * al;
        g += l * tint[1] * al;
        b += l * tint[2] * al;
        a += al;
        n++;
      }
    }
    const o = (dy * dw + dx) * 4;
    small[o] = r / n;
    small[o + 1] = g / n;
    small[o + 2] = b / n;
    small[o + 3] = a / n;
  }
}

const out = Buffer.from(room.data);
for (let dy = 0; dy < dh; dy++) {
  for (let dx = 0; dx < dw; dx++) {
    const x = ox + dx;
    const y = oy + dy;
    if (x < 0 || y < 0 || x >= RW || y >= RH) continue;
    const s = (dy * dw + dx) * 4;
    const a = small[s + 3];
    if (a <= 0) continue;
    const d = (y * RW + x) * 3;
    for (let c = 0; c < 3; c++) out[d + c] = Math.round(clamp(small[s + c] + out[d + c] * (1 - a), 0, 255));
  }
}
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", ROOM_SRC, "-q:v", "2", "public/tower/room-empty.jpg"]);
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${RW}x${RH}`, "-i", "-", "-q:v", "2", "public/tower/room.jpg"], {
  input: out,
});
console.log(`seated the thumb: ${dw}×${dh} at (${ox}, ${oy}); wrote public/tower/room.jpg`);
writeFileSync(
  "src/components/tower/thumbRect.json",
  JSON.stringify(
    {
      x: ox,
      y: oy,
      width: dw,
      height: dh,
      // his face in room pixels: where the close-up zooms to
      face: { x: ox + (FACE_SRC.x - left) * scale, y: oy + (FACE_SRC.y - top) * scale },
      // where thumb.png, thumb-open.png and mustache.png go in the room (they cover both figures)
      layer: { x: ox + (L.left - left) * scale, y: oy + (L.top - top) * scale, width: cw * scale, height: ch * scale },
      // the middle of the open-coat figure: where the wide shot centres
      openCentre: { x: ox + ((open.left + open.right) / 2 - left) * scale, y: oy + ((open.top + open.bottom) / 2 - top) * scale },
      // the point the mustache moves around, as a fraction of the layers
      mustachePivot: { u: (MUSTACHE_PIVOT_SRC.x - L.left) / cw, v: (MUSTACHE_PIVOT_SRC.y - L.top) / ch },
    },
    null,
    2,
  ) + "\n",
);

// ---------- depth: the room's general shape, then the things in it ----------
const DW = RW / 2;
const DH = RH / 2;
const desk = DESK.map(parse);
const stool = parse(STOOL);
const post = parse(POST);
/** How near each spot is, with him (coat closed or open) in it. */
function depthMap(figure: (x: number, y: number) => boolean, file: string) {
const depth = new Float32Array(DW * DH);
for (let j = 0; j < DH; j++) {
  for (let i = 0; i < DW; i++) {
    const x = i * 2 + 1;
    const y = j * 2 + 1;
    const dx = x - CIRCLE.x;
    // the window band (a curve: higher at the sides in the fisheye) shows the far galleries
    // through the glass. Its thin frames count as far too: telling them from the galleries'
    // own dark arches by brightness leaves the far view speckled with sharp spots.
    const windowTop = 398 - 0.0004 * dx * dx;
    const sill = 578 + 0.0006 * dx * dx;
    const floorLine = 700 + 0.0008 * dx * dx;
    let n = DEPTH.room;
    if (y > windowTop && y < sill) {
      n = DEPTH.outside;
    } else if (y > floorLine) {
      // the floor comes nearer toward the bottom of the picture
      n = DEPTH.room + (1 - DEPTH.room) * clamp((y - floorLine) / (CIRCLE.y + CIRCLE.r - floorLine));
    }
    if (desk.some((poly) => inPolygon(x, y, poly))) n = DEPTH.desk;
    if (inPolygon(x, y, stool)) n = DEPTH.stool;
    if (figure(x, y)) n = DEPTH.thumb;
    if (inPolygon(x, y, post)) n = DEPTH.post;
    depth[j * DW + i] = n;
  }
}
// two passes of box blur (close to a gaussian): the blur eases in across an edge, never a step
const soft = boxBlur(boxBlur(depth, DW, DH, 4), DW, DH, 4);
const png = new PNG({ width: DW, height: DH });
for (let i = 0; i < DW * DH; i++) {
  const v = Math.round(clamp(soft[i]) * 255);
  png.data[i * 4] = png.data[i * 4 + 1] = png.data[i * 4 + 2] = v;
  png.data[i * 4 + 3] = 255;
}
writeFileSync(file, PNG.sync.write(png));
console.log(`wrote ${file} (${DW}×${DH})`);
}
// him seated, coat closed: the scaled-down cutout
depthMap((x, y) => {
  const tx = x - ox;
  const ty = y - oy;
  return tx >= 0 && ty >= 0 && tx < dw && ty < dh && small[(ty * dw + tx) * 4 + 3] > 0.5;
}, "public/tower/depth.png");
// coat open: the open figure's own cutout, at the same scale and seat
depthMap((x, y) => {
  const sx = Math.floor(left + (x - ox) / scale);
  const sy = Math.floor(top + (y - oy) / scale);
  return sx >= 0 && sy >= 0 && sx < TW && sy < TH && open.alpha[sy * TW + sx] > 0.5;
}, "public/tower/depth-open.png");


