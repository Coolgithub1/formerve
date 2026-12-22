// Turns one filmed eye (recorded with /record-eyes) into a sprite sheet for the eye wall.
//
//   npm run eyes:build -- --video path/to/clip.mp4 --name ada
//   npm run eyes:build -- --video clip.mp4 --name ada --crop 1200:900:400:150   (w:h:x:y in the video)
//   npm run eyes:build -- --video clip.mp4 --name ada --start 6.42             (if the beep isn't found)
//   add --flip or --no-flip to override the automatic left/right check
//
// It finds the start beep in the audio, takes one frame per dot position (35 gaze directions)
// and the cleanest blink, crops to a 4:3 close-up in grayscale, and writes
//   public/eyes/<name>/sheet.jpg   all frames in one image
//   public/eyes/<name>/eye.json    where each frame is (see EyeManifest)
// and adds <name> to public/eyes/index.json so the landing page uses it.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { PNG } from "pngjs";
import {
  CAPTURE_AT_MS,
  GAZE_COLS,
  GAZE_ROWS,
  START_BEEP,
  blinkCueTimes,
  gazeFrameIndex,
  gazeSteps,
  type EyeManifest,
} from "@/lib/eyes/schedule";

const run = promisify(execFile);

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const VIDEO = option("video");
if (!VIDEO || !fs.existsSync(VIDEO)) {
  console.error("Usage: npm run eyes:build -- --video <clip.mp4> --name <name> [--crop w:h:x:y] [--start seconds]");
  process.exit(1);
}
const NAME = (option("name") ?? path.basename(VIDEO, path.extname(VIDEO))).replace(/[^A-Za-z0-9_-]/g, "_");
const CROP = option("crop");
const START_OVERRIDE = option("start");

const CELL_W = 320;
const CELL_H = 240;
const SHEET_COLS = 8;
/** At most this many blink frames are kept (closing, closed, opening). */
const MAX_BLINK_FRAMES = 9;

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "public", "eyes", NAME);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), `eyes-${NAME}-`));

/** Crop to a 4:3 close-up (centered unless --crop is given), scale, grayscale. */
const FILTER = [
  CROP ? `crop=${CROP}` : "crop='min(iw,ih*4/3)':'min(ih,iw*3/4)'",
  `scale=${CELL_W}:${CELL_H}`,
  "format=gray",
].join(",");

/** Time of the start beep, in seconds: a ~300 ms burst at 880 Hz after silence. */
async function findStartBeep(video: string): Promise<number> {
  const width = 120;
  const { stderr } = await run(
    "ffmpeg",
    ["-hide_banner", "-i", video, "-vn", "-af", `bandpass=f=${START_BEEP.hz}:width_type=h:width=${width},silencedetect=noise=-38dB:d=0.12`, "-f", "null", "-"],
    { maxBuffer: 20 * 1024 * 1024 },
  );
  const events = [...stderr.matchAll(/silence_(start|end): ([\d.]+)/g)].map((m) => ({ kind: m[1], t: Number(m[2]) }));
  for (let i = 0; i < events.length - 1; i++) {
    const end = events[i];
    const next = events[i + 1];
    const length = next.t - end.t;
    if (end.kind === "end" && next.kind === "start" && length > 0.15 && length < 0.7) return end.t;
  }
  throw new Error("Couldn't find the start beep in the audio. Pass --start <seconds> (when the first high beep sounds).");
}

async function frameAt(video: string, atS: number, out: string) {
  await run("ffmpeg", ["-v", "error", "-ss", atS.toFixed(3), "-i", video, "-frames:v", "1", "-vf", FILTER, "-y", out]);
}

function readGray(file: string): Uint8Array {
  const png = PNG.sync.read(fs.readFileSync(file));
  const out = new Uint8Array(png.width * png.height);
  for (let i = 0; i < out.length; i++) out[i] = png.data[i * 4];
  return out;
}

/** Horizontal position of the darkest 2% of pixels (the pupil, mostly), from 0 (left) to 1. */
function pupilX(gray: Uint8Array): number {
  const sorted = Array.from(gray).sort((a, b) => a - b);
  const cutoff = sorted[Math.floor(sorted.length * 0.02)];
  let sum = 0;
  let n = 0;
  for (let i = 0; i < gray.length; i++) {
    if (gray[i] <= cutoff) {
      sum += i % CELL_W;
      n++;
    }
  }
  return n ? sum / n / CELL_W : 0.5;
}

const meanAbsDiff = (a: Uint8Array, b: Uint8Array) => {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
};

async function main() {
  const start = START_OVERRIDE ? Number(START_OVERRIDE) : await findStartBeep(VIDEO!);
  console.log(`${NAME}: start beep at ${start.toFixed(2)}s`);

  // 35 gaze frames, saved under their sprite index (row-major)
  const steps = gazeSteps();
  await Promise.all(
    steps.map((s) => frameAt(VIDEO!, start + (s.atMs + CAPTURE_AT_MS) / 1000, path.join(TMP, `gaze_${gazeFrameIndex(s.col, s.row)}.png`))),
  );
  const center = readGray(path.join(TMP, `gaze_${gazeFrameIndex((GAZE_COLS - 1) / 2, (GAZE_ROWS - 1) / 2)}.png`));

  // A camera facing the person reverses left and right: looking at the screen's left puts the
  // pupil on the image's right. The sheet wants pupil-left in column 0, so check and flip.
  const midRow = (GAZE_ROWS - 1) / 2;
  const leftLook = pupilX(readGray(path.join(TMP, `gaze_${gazeFrameIndex(0, midRow)}.png`)));
  const rightLook = pupilX(readGray(path.join(TMP, `gaze_${gazeFrameIndex(GAZE_COLS - 1, midRow)}.png`)));
  const flip = args.includes("--flip") ? true : args.includes("--no-flip") ? false : leftLook > rightLook;
  console.log(`  pupil at ${(leftLook * 100).toFixed(0)}% looking left, ${(rightLook * 100).toFixed(0)}% looking right → ${flip ? "flipping left/right" : "no flip"}`);
  if (Math.abs(leftLook - rightLook) < 0.05) console.warn("  warning: the pupil barely moves between far left and far right; check the framing (or pass --flip / --no-flip).");

  // every blink window, then keep the clearest blink (biggest change from the open center eye)
  const windows = await Promise.all(
    blinkCueTimes().map(async (cueMs, j) => {
      const dir = path.join(TMP, `blink${j}`);
      fs.mkdirSync(dir);
      await run("ffmpeg", ["-v", "error", "-ss", (start + (cueMs - 150) / 1000).toFixed(3), "-t", "1.1", "-i", VIDEO!, "-vf", FILTER, path.join(dir, "%03d.png")]);
      const files = fs.readdirSync(dir).sort().map((f) => path.join(dir, f));
      const diffs = files.map((f) => meanAbsDiff(readGray(f), center));
      return { files, diffs, peak: Math.max(...diffs) };
    }),
  );
  windows.forEach((w, j) => console.log(`  blink cue ${j + 1}: peak change ${w.peak.toFixed(1)}`));
  const best = windows.reduce((a, b) => (b.peak > a.peak ? b : a));
  const peakAt = best.diffs.indexOf(best.peak);
  let from = peakAt;
  let to = peakAt;
  while (from > 0 && best.diffs[from - 1] >= 0.3 * best.peak) from--;
  while (to < best.diffs.length - 1 && best.diffs[to + 1] >= 0.3 * best.peak) to++;
  from = Math.max(0, from - 1);
  to = Math.min(best.diffs.length - 1, to + 1);
  let blink = best.files.slice(from, to + 1);
  let closed = peakAt - from;
  if (blink.length > MAX_BLINK_FRAMES) {
    const picks = Array.from({ length: MAX_BLINK_FRAMES }, (_, i) => Math.round((i * (blink.length - 1)) / (MAX_BLINK_FRAMES - 1)));
    const nearest = picks.reduce((a, b) => (Math.abs(b - closed) < Math.abs(a - closed) ? b : a));
    picks[picks.indexOf(nearest)] = closed; // always keep the fully closed frame
    closed = picks.indexOf(closed);
    blink = picks.map((i) => blink[i]);
  }
  if (best.peak < 8) console.warn("  warning: the blinks barely change the image; is the eye in frame and in focus?");

  // assemble the sheet: gaze frames, then the blink
  const seqDir = path.join(TMP, "seq");
  fs.mkdirSync(seqDir);
  const gazeCount = GAZE_COLS * GAZE_ROWS;
  const gazeFiles = Array.from({ length: gazeCount }, (_, i) => {
    const col = i % GAZE_COLS;
    const row = Math.floor(i / GAZE_COLS);
    return path.join(TMP, `gaze_${gazeFrameIndex(flip ? GAZE_COLS - 1 - col : col, row)}.png`);
  });
  const ordered = [...gazeFiles, ...blink];
  ordered.forEach((f, i) => fs.copyFileSync(f, path.join(seqDir, `${String(i).padStart(3, "0")}.png`)));
  const rows = Math.ceil(ordered.length / SHEET_COLS);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  await run("ffmpeg", ["-v", "error", "-framerate", "10", "-i", path.join(seqDir, "%03d.png"), "-vf", `tile=${SHEET_COLS}x${rows}`, "-frames:v", "1", "-q:v", "3", "-y", path.join(OUT_DIR, "sheet.jpg")]);

  const manifest: EyeManifest = {
    name: NAME,
    cellW: CELL_W,
    cellH: CELL_H,
    sheetCols: SHEET_COLS,
    gazeCols: GAZE_COLS,
    gazeRows: GAZE_ROWS,
    blinkStart: gazeCount,
    blinkCount: blink.length,
    blinkClosed: closed,
  };
  fs.writeFileSync(path.join(OUT_DIR, "eye.json"), JSON.stringify(manifest, null, 2) + "\n");

  const indexFile = path.join(ROOT, "public", "eyes", "index.json");
  const index: string[] = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, "utf8")) : [];
  if (!index.includes(NAME)) index.push(NAME);
  fs.writeFileSync(indexFile, JSON.stringify(index.sort(), null, 2) + "\n");

  console.log(`Wrote public/eyes/${NAME}/sheet.jpg (${ordered.length} frames: ${gazeCount} gaze + ${blink.length} blink) and added it to public/eyes/index.json.`);
  console.log("Open the sheet to check: every frame should show the eye, looking in a steadily changing direction.");
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => fs.rmSync(TMP, { recursive: true, force: true }));
