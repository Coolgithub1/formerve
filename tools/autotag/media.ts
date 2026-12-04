// ffmpeg/ffprobe helpers for the auto-tagger. Uses execFile (no shell), so file names with
// spaces or odd characters are safe.
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export interface VideoInfo {
  durationSec: number;
  width: number;
  height: number;
}

export async function probe(file: string): Promise<VideoInfo> {
  const { stdout } = await run("ffprobe", [
    "-v", "error",
    "-select_streams", "v:0",
    "-show_entries", "stream=width,height:format=duration",
    "-of", "json",
    file,
  ]);
  const json = JSON.parse(stdout);
  return {
    durationSec: Number(json.format?.duration) || 0,
    width: json.streams?.[0]?.width ?? 0,
    height: json.streams?.[0]?.height ?? 0,
  };
}

/** One JPEG frame at `atSec`, scaled to `width` px wide, returned in memory. */
export async function frameAt(file: string, atSec: number, width = 512): Promise<Buffer> {
  const { stdout } = await run(
    "ffmpeg",
    ["-v", "error", "-ss", atSec.toFixed(2), "-i", file, "-frames:v", "1", "-vf", `scale=${width}:-2`, "-q:v", "4", "-f", "image2", "-c:v", "mjpeg", "pipe:1"],
    { encoding: "buffer", maxBuffer: 20 * 1024 * 1024 },
  );
  return stdout as unknown as Buffer;
}

/** Evenly spaced frames across the clip (skipping the very start and end). */
export async function sampleFrames(file: string, durationSec: number, count = 4): Promise<{ atSec: number; jpeg: Buffer }[]> {
  const times = Array.from({ length: count }, (_, i) => (durationSec * (i + 0.5)) / count);
  return Promise.all(times.map(async (atSec) => ({ atSec, jpeg: await frameAt(file, atSec) })));
}

/** Poster image from the first frame, like the hand-made posters (on-screen text is usually there). */
export async function writePoster(file: string, out: string): Promise<void> {
  await run("ffmpeg", ["-v", "error", "-ss", "0.1", "-i", file, "-frames:v", "1", "-vf", "scale='min(720,iw)':-2", "-q:v", "3", "-y", out]);
}

/**
 * Re-encodes to H.264 720p with a moderate bitrate and fast start, so 1,000 clips come to roughly
 * 1-1.5 GB instead of ~4.5 GB. The original download is left untouched.
 */
export async function transcode(file: string, out: string): Promise<void> {
  await run("ffmpeg", [
    "-v", "error",
    "-i", file,
    "-vf", "scale='min(720,iw)':-2",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "28",
    "-c:a", "aac", "-b:a", "96k",
    "-movflags", "+faststart",
    "-y", out,
  ], { maxBuffer: 10 * 1024 * 1024 });
}

/** Clips that aren't roughly 9:16 should be letterboxed rather than cropped. */
export function fitFor({ width, height }: VideoInfo): "cover" | "contain" {
  if (!width || !height) return "cover";
  return Math.abs(width / height - 9 / 16) > 0.08 ? "contain" : "cover";
}
