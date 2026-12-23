// The recording booth for the two thumbs' voices.
//
//   npm run voice          opens http://localhost:4777 (use Chrome, it needs the microphone)
//
// The page counts down, shows a line and records it. Each take is saved straight away:
//   tools/voice/takes/<line>-<time>.wav   every take, untouched (stays on this computer)
//   public/voice/<line>.mp3               the latest take, trimmed and evened out
//   public/voice/voices.json              which line each clip says
// Needs ffmpeg. Only this computer can reach it.
import { exec, execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { promisify } from "node:util";
import { voiceLines } from "./lines";

const run = promisify(execFile);
const PORT = Number(process.env.VOICE_PORT ?? 4777);
const HERE = path.join(process.cwd(), "tools/voice");
const CLIPS = process.env.VOICE_CLIPS ?? path.join(process.cwd(), "public/voice");
const TAKES = process.env.VOICE_TAKES ?? path.join(HERE, "takes");
const MAX_BYTES = 12_000_000;
/** How loud speech ends up (dBFS), so every line sounds equally close. */
const LEVEL = -19;
const WHISPER_LEVEL = -25;

const lines = voiceLines();
const byId = new Map(lines.map((l) => [l.id, l]));
const clipPath = (id: string) => path.join(CLIPS, `${id}.mp3`);

function writeIndex() {
  const index = Object.fromEntries(lines.filter((l) => fs.existsSync(clipPath(l.id))).map((l) => [l.text, `${l.id}.mp3`]));
  fs.writeFileSync(path.join(CLIPS, "voices.json"), JSON.stringify(index, null, 2) + "\n");
}

/** Average level of the loud parts of a 16-bit mono WAV between two times, in dBFS. */
function speechLevel(wav: Buffer, rate: number, from: number, to: number): number {
  const block = Math.round(rate * 0.03);
  const powers: number[] = [];
  const end = Math.min((wav.length - 44) / 2, Math.round(to * rate));
  for (let i = Math.round(from * rate); i + block <= end; i += block) {
    let sum = 0;
    for (let j = i; j < i + block; j++) sum += (wav.readInt16LE(44 + j * 2) / 32768) ** 2;
    powers.push(sum / block);
  }
  const loud = powers.sort((a, b) => b - a).slice(0, Math.max(1, Math.ceil(powers.length / 2)));
  return 10 * Math.log10(loud.reduce((a, b) => a + b, 0) / loud.length + 1e-10);
}

async function saveTake(id: string, wav: Buffer, from: number, to: number) {
  const line = byId.get(id)!;
  fs.mkdirSync(TAKES, { recursive: true });
  fs.mkdirSync(CLIPS, { recursive: true });
  const take = path.join(TAKES, `${id}-${new Date().toISOString().replace(/[:.]/g, "-")}.wav`);
  fs.writeFileSync(take, wav);
  const rate = wav.readUInt32LE(24);
  const gain = Math.min(26, (line.whisper ? WHISPER_LEVEL : LEVEL) - speechLevel(wav, rate, from, to));
  const length = to - from;
  const filters = ["highpass=f=80", "afftdn=nr=10", `volume=${gain.toFixed(1)}dB`, "alimiter=limit=0.89:level=false", "afade=t=in:d=0.015", `afade=t=out:st=${Math.max(0, length - 0.08).toFixed(3)}:d=0.08`];
  const next = path.join(CLIPS, `.${id}.tmp.mp3`);
  await run("ffmpeg", ["-v", "error", "-y", "-ss", from.toFixed(3), "-t", length.toFixed(3), "-i", take, "-af", filters.join(","), "-ac", "1", "-ar", "44100", "-b:a", "96k", "-map_metadata", "-1", next]);
  fs.renameSync(next, clipPath(id)); // only replaces the old clip once the new one is ready
  writeIndex();
}

function body(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    req.on("data", (d: Buffer) => {
      size += d.length;
      if (size > MAX_BYTES) {
        reject(new Error("That recording is too long."));
        req.destroy();
      } else parts.push(d);
    });
    req.on("end", () => resolve(Buffer.concat(parts)));
    req.on("error", reject);
  });
}

const FILES: Record<string, [string, string]> = {
  "/": [path.join(HERE, "booth.html"), "text/html; charset=utf-8"],
  "/font-400.woff": ["src/fonts/receipt-400.woff", "font/woff"],
  "/font-700.woff": ["src/fonts/receipt-700.woff", "font/woff"],
  "/paper.webp": ["public/receipts/paper.webp", "image/webp"],
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  const send = (status: number, type: string, data: string | Buffer) => res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" }).end(data);
  try {
    // other websites open in the same browser mustn't be able to read or save anything here
    if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host ?? "")) return send(403, "text/plain", "no");
    const id = url.searchParams.get("id") ?? "";
    if (req.method === "GET" && FILES[url.pathname]) return send(200, FILES[url.pathname][1], fs.readFileSync(FILES[url.pathname][0]));
    if (req.method === "GET" && url.pathname === "/lines")
      return send(200, "application/json", JSON.stringify(lines.map((l) => ({ ...l, done: fs.existsSync(clipPath(l.id)) }))));
    if (req.method === "GET" && url.pathname === "/clip" && byId.has(id) && fs.existsSync(clipPath(id))) return send(200, "audio/mpeg", fs.readFileSync(clipPath(id)));
    if (req.method === "POST" && url.pathname === "/take" && byId.has(id)) {
      if (req.headers.origin !== `http://${req.headers.host}`) return send(403, "text/plain", "no");
      const wav = await body(req);
      const from = Number(url.searchParams.get("from"));
      const to = Number(url.searchParams.get("to"));
      if (wav.length < 1000 || wav.toString("latin1", 0, 4) !== "RIFF" || !(from >= 0 && to > from)) return send(400, "text/plain", "That recording didn't come through.");
      await saveTake(id, wav, from, to);
      return send(200, "text/plain", "saved");
    }
    send(404, "text/plain", "Not found");
  } catch (err) {
    console.error(err);
    const missing = (err as NodeJS.ErrnoException).code === "ENOENT";
    send(500, "text/plain", missing ? "ffmpeg isn't installed, so the clip couldn't be made. The take itself is safe." : (err as Error).message);
  }
});

const HOME = `http://localhost:${PORT}`;
function show() {
  if (!process.argv.includes("--open")) return;
  exec(process.platform === "win32" ? `start "" chrome ${HOME} || start "" ${HOME}` : process.platform === "darwin" ? `open ${HOME}` : `xdg-open ${HOME}`);
}

server.on("error", (err: NodeJS.ErrnoException) => {
  if (err.code !== "EADDRINUSE") throw err;
  console.log(`The booth is already running: ${HOME}`);
  show();
});
server.listen(PORT, "127.0.0.1", () => {
  console.log(`Recording booth: ${HOME}  (${lines.length} lines)`);
  show();
});
