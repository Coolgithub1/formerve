// Auto-tagger: turns a folder of downloaded reels into catalog candidates.
//
//   npm run autotag -- --in downloads              tag everything in downloads/
//   npm run autotag -- --in downloads --limit 10   just the first 10 (try this first)
//   npm run autotag -- --in downloads --dry-run    no API calls: checks files, frames and prompt
//
// For each video (with yt-dlp's <id>.info.json next to it when available) it:
//   1. samples 4 frames and makes a poster; re-encodes to 720p (skip with --no-transcode)
//   2. asks Claude which categories from data/categories.json fit (Claude never sets numbers)
//   3. turns categories into weights with the research caps (src/lib/algorithm/categories.ts)
// Results are cached in .autotag-cache/, so a stopped run picks up where it left off.
// Output: data/clips.candidates.json, data/autotag-review.md, and a quota report.
// Then review, and run `npm run autotag:merge` to add the approved ones to data/clips.json.
//
// Two ways to reach Claude (--backend):
//   claude-code (default): runs Claude Code headless (`claude -p`), so tagging counts against your
//                          Claude subscription's usage limits instead of costing API credit.
//                          Needs the `claude` command installed and signed in.
//   api:                   the Anthropic API (ANTHROPIC_API_KEY or `ant auth login`), billed
//                          separately; with Haiku 5.5 the whole catalog is ~$1-2.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { CATEGORIES, weightsFromCategories } from "@/lib/algorithm/categories";
import type { Clip } from "@/lib/types";
import { fitFor, probe, sampleFrames, transcode, writePoster } from "./media";
import { SYSTEM_PROMPT, TagSchema, userText, type TagResult } from "./prompt";

// ---------- options ----------
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const ROOT = process.cwd();
const IN_DIR = path.resolve(ROOT, option("in", "downloads"));
const MEDIA_DIR = path.resolve(ROOT, option("media-dir", "public/clips"));
/** URL prefix for src/poster: "/clips" when hosted with the site, or a CDN URL. */
const MEDIA_BASE = option("media-base", "/clips").replace(/\/$/, "");
const OUT = path.resolve(ROOT, option("out", "data/clips.candidates.json"));
const REVIEW = path.resolve(ROOT, option("review", "data/autotag-review.md"));
const CACHE_DIR = path.resolve(ROOT, ".autotag-cache");
const LIMIT = Number(option("limit", "0")) || Infinity;
const BACKEND = option("backend", "claude-code") as "claude-code" | "api";
if (BACKEND !== "claude-code" && BACKEND !== "api") throw new Error(`--backend must be claude-code or api, not ${BACKEND}`);
/** Claude Code runs are heavier (one CLI process each), so they default to 2 at a time. */
const CONCURRENCY = Number(option("concurrency", BACKEND === "api" ? "4" : "2"));
/** Haiku 5.5 tags ~1,300 clips for about $1-2; pass --model claude-opus-5-5 for stronger judgment (~$40). */
const MODEL = option("model", "claude-haiku-5-5");
/** Server-side refusal fallback; Haiku models don't support it, so it's only sent for the others. */
const FALLBACK = MODEL.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
const EFFORT = option("effort", "low") as "low" | "medium" | "high";
const DRY_RUN = flag("dry-run");
const TRANSCODE = !flag("no-transcode");

const VIDEO_EXT = new Set([".mp4", ".mov", ".webm", ".mkv"]);

// ---------- inputs ----------
interface Input {
  id: string;
  file: string;
  caption?: string;
  hashtags?: string[];
  creator?: string;
  source?: string;
}

/** yt-dlp writes <id>.info.json next to <id>.mp4 with --write-info-json. */
function readInfo(file: string): Partial<Input> {
  const infoFile = file.replace(/\.[^.]+$/, ".info.json");
  if (!fs.existsSync(infoFile)) return {};
  const info = JSON.parse(fs.readFileSync(infoFile, "utf8"));
  const fromCaption = String(info.description ?? "").match(/#[\p{L}\p{N}_]+/gu)?.map((h: string) => h.slice(1)) ?? [];
  return {
    id: info.id ? String(info.id) : undefined,
    caption: info.description || info.title,
    hashtags: [...new Set([...(info.tags ?? []), ...fromCaption])].slice(0, 15),
    creator: info.uploader || info.channel || info.creator,
    source: info.webpage_url,
  };
}

function findInputs(): Input[] {
  if (!fs.existsSync(IN_DIR)) throw new Error(`Input folder not found: ${IN_DIR}`);
  return fs
    .readdirSync(IN_DIR)
    .filter((f) => VIDEO_EXT.has(path.extname(f).toLowerCase()))
    .sort()
    .map((f) => {
      const file = path.join(IN_DIR, f);
      const info = readInfo(file);
      const stem = path.basename(f, path.extname(f));
      return { ...info, id: (info.id ?? stem).replace(/[^A-Za-z0-9_-]/g, "_"), file };
    });
}

// ---------- one clip ----------
interface Candidate extends Clip {
  language?: string;
  skip?: string;
}

const client = DRY_RUN || BACKEND !== "api" ? null : new Anthropic({ maxRetries: 4 });

/** What each answer would have cost on the API (Claude Code reports it; on a subscription it's informational). */
let equivalentCostUsd = 0;

type Frames = { atSec: number; jpeg: Buffer }[];
type Answer = TagResult | { refused: string };

function askClaude(id: string, frames: Frames, text: string): Promise<Answer> {
  return BACKEND === "api" ? askViaApi(frames, text) : askViaClaudeCode(id, frames, text);
}

// ---------- backend: Claude Code headless ----------
const runFile = promisify(execFile);
const JSON_SCHEMA = (() => {
  const { $schema: _ignored, ...schema } = z.toJSONSchema(TagSchema) as Record<string, unknown>;
  return JSON.stringify(schema);
})();
const SYSTEM_FILE = path.join(CACHE_DIR, "system-prompt.txt");

/**
 * Runs `claude -p` in a folder holding just this clip's four frames. Claude Code may only use
 * its Read tool (to look at the images), loads no MCP servers, keeps no session, and must answer
 * in the TagSchema shape, which it returns as `structured_output`.
 */
async function askViaClaudeCode(id: string, frames: Frames, text: string): Promise<Answer> {
  const dir = path.join(CACHE_DIR, "frames", id);
  fs.mkdirSync(dir, { recursive: true });
  const names = frames.map((f, i) => {
    const name = `frame${i + 1}.jpg`;
    fs.writeFileSync(path.join(dir, name), f.jpeg);
    return name;
  });
  const prompt = `Look at all four frames with the Read tool before answering: ${names
    .map((n, i) => `${n} (at ${frames[i].atSec.toFixed(1)}s)`)
    .join(", ")}, in the current directory.\n\n${text}`;

  try {
    const child = runFile(
      "claude",
      ["-p", prompt, "--model", MODEL, "--output-format", "json", "--json-schema", JSON_SCHEMA, "--system-prompt-file", SYSTEM_FILE, "--tools", "Read", "--allowedTools", "Read", "--no-session-persistence", "--strict-mcp-config"],
      { cwd: dir, timeout: 240_000, maxBuffer: 10 * 1024 * 1024, windowsHide: true },
    );
    const { stdout } = await child;
    const out = JSON.parse(stdout);
    equivalentCostUsd += Number(out.total_cost_usd) || 0;
    if (out.is_error) throw new Error(`Claude Code: ${out.result ?? out.subtype ?? "error"}`);
    if (out.stop_reason === "refusal") return { refused: "refused" };
    const parsed = TagSchema.safeParse(out.structured_output);
    if (!parsed.success) throw new Error(`answer didn't match the schema: ${parsed.error.message.slice(0, 200)}`);
    return parsed.data;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ---------- backend: Anthropic API ----------
async function askViaApi(frames: Frames, text: string): Promise<Answer> {
  const response = await client!.beta.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    ...FALLBACK,
    output_config: { effort: EFFORT, format: betaZodOutputFormat(TagSchema) },
    system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
    messages: [
      {
        role: "user",
        content: [
          ...frames.map((f) => ({
            type: "image" as const,
            source: { type: "base64" as const, media_type: "image/jpeg" as const, data: f.jpeg.toString("base64") },
          })),
          { type: "text" as const, text },
        ],
      },
    ],
  });
  if (response.stop_reason === "refusal") return { refused: response.stop_details?.category ?? "refused" };
  if (!response.parsed_output) throw new Error(`No parsable answer (stop_reason ${response.stop_reason})`);
  return response.parsed_output;
}

async function processClip(input: Input): Promise<Candidate> {
  const id = `tk-${input.id}`;
  const cacheFile = path.join(CACHE_DIR, `${id}.json`);
  const info = await probe(input.file);
  if (!(info.durationSec > 0)) throw new Error("could not read video length");

  const mp4 = path.join(MEDIA_DIR, `${id}.mp4`);
  const jpg = path.join(MEDIA_DIR, `${id}.jpg`);
  if (!DRY_RUN) {
    if (TRANSCODE && !fs.existsSync(mp4)) await transcode(input.file, mp4);
    if (!fs.existsSync(jpg)) await writePoster(input.file, jpg);
  }

  let tag: Answer;
  if (fs.existsSync(cacheFile)) {
    tag = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
  } else {
    const frames = await sampleFrames(input.file, info.durationSec);
    const text = userText({ ...input, durationSec: info.durationSec, frameTimes: frames.map((f) => f.atSec) });
    if (DRY_RUN) {
      return { id, src: null, title: path.basename(input.file), tags: [], traits: weightsFromCategories([]).traits, skip: `dry run: ${frames.length} frames (${frames.map((f) => `${Math.round(f.jpeg.length / 1024)}KB`).join(", ")}), caption ${input.caption ? "yes" : "no"}` };
    }
    tag = await askClaude(id, frames, text);
    fs.writeFileSync(cacheFile, JSON.stringify(tag, null, 2));
  }

  const src = TRANSCODE ? `${MEDIA_BASE}/${id}.mp4` : path.relative(ROOT, input.file).replace(/\\/g, "/");
  const base = { id, src, poster: `${MEDIA_BASE}/${id}.jpg`, source: input.source, fit: fitFor(info) === "contain" ? ("contain" as const) : undefined };
  if ("refused" in tag) {
    return { ...base, title: path.basename(input.file), tags: [], traits: weightsFromCategories([]).traits, skip: `model declined (${tag.refused})` };
  }
  const { traits, gender } = weightsFromCategories(tag.categories);
  return {
    ...base,
    title: tag.title.slice(0, 80),
    tags: tag.tags.slice(0, 4),
    traits,
    gender,
    categories: tag.categories,
    reason: tag.reason,
    language: tag.language,
    skip: tag.skip ? tag.skip_reason || "skipped" : tag.categories.length === 0 ? "no categories" : undefined,
  };
}

// ---------- run ----------
async function pool<T, R>(items: T[], size: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i], i);
      }
    }),
  );
  return results;
}

function writeReview(candidates: Candidate[]) {
  const n = (x: number | undefined) => (x ? x.toFixed(1).replace("-0.", "−.").replace("0.", ".") : "0");
  const rows = candidates.map((c) => {
    const cats = (c.categories ?? []).map((k) => (k.fit === "strong" ? k.code : `${k.code}·`)).join(" ");
    const t = c.traits;
    const status = c.skip ? `**skip**: ${c.skip}` : c.reason ?? "";
    return `| ${c.id} | ${c.source ? `[${c.title.replace(/\|/g, "/")}](${c.source})` : c.title.replace(/\|/g, "/")} | ${c.language ?? ""} | ${cats} | ${n(t.extraversion)} | ${n(t.intuition)} | ${n(t.feeling)} | ${n(t.perceiving)} | ${n(c.gender)} | ${status.replace(/\|/g, "/")} |`;
  });
  fs.writeFileSync(
    REVIEW,
    `# Auto-tag review\n\nGenerated by \`npm run autotag\`. Spot-check about 1 in 10 rows: open the link and ask whether the categories describe what a viewer reacts to. A code with a dot (\`KIND·\`) is a partial fit (half weight). To fix a clip, edit its categories in \`data/clips.candidates.json\` and re-run the merge, or delete its file in \`.autotag-cache/\` and re-tag it.\n\nWeights: E/I, S/N, T/F, J/P, gender (negative = I, S, T, J, guy).\n\n| ID | Clip | Lang | Categories | E/I | S/N | T/F | J/P | Gender | Reasoning |\n|---|---|---|---|---|---|---|---|---|---|\n${rows.join("\n")}\n`,
  );
}

function quotaReport(candidates: Candidate[]) {
  const kept = candidates.filter((c) => !c.skip);
  const existing = JSON.parse(fs.readFileSync(path.resolve(ROOT, "data/clips.json"), "utf8")) as Clip[];
  const all = [...existing, ...kept];
  const rows = CATEGORIES.filter((c) => c.quota > 0).map((c) => {
    const have = all.filter((clip) => clip.categories?.some((k) => k.code === c.code)).length;
    return { category: c.code, have, quota: c.quota, short: Math.max(0, c.quota - have) };
  });
  console.log("\nCatalog vs. quota (auto-tagged clips, existing + new; hand-tagged clips aren't counted):");
  console.table(rows);
}

async function main() {
  const inputs = findInputs().slice(0, LIMIT);
  const target = BACKEND === "api" ? `API, model ${MODEL}, effort ${EFFORT}` : `Claude Code headless (your subscription), model ${MODEL}`;
  console.log(`${inputs.length} videos in ${path.relative(ROOT, IN_DIR)}${DRY_RUN ? " (dry run: no Claude calls, no files written)" : ` → ${target}`}`);
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  if (BACKEND === "claude-code") fs.writeFileSync(SYSTEM_FILE, SYSTEM_PROMPT);
  if (!DRY_RUN) fs.mkdirSync(MEDIA_DIR, { recursive: true });

  let done = 0;
  const failures: string[] = [];
  const candidates = (
    await pool(inputs, CONCURRENCY, async (input) => {
      try {
        const c = await processClip(input);
        console.log(`[${++done}/${inputs.length}] ${c.id}: ${c.skip ? `skip (${c.skip})` : `${(c.categories ?? []).map((k) => k.code).join(", ")} | ${c.title}`}`);
        return c;
      } catch (err) {
        if (err instanceof Anthropic.AuthenticationError) throw err; // no point continuing
        const message = err instanceof Anthropic.APIError ? `API ${err.status}: ${err.message}` : String((err as Error).message ?? err);
        failures.push(`${input.id}: ${message}`);
        console.log(`[${++done}/${inputs.length}] ${input.id}: FAILED ${message}`);
        return null;
      }
    })
  ).filter((c): c is Candidate => c !== null);

  if (DRY_RUN) {
    console.log("\nDry run finished. Nothing was sent or written.");
  } else {
    fs.writeFileSync(OUT, JSON.stringify(candidates, null, 2) + "\n");
    writeReview(candidates);
    console.log(`\nWrote ${path.relative(ROOT, OUT)} (${candidates.filter((c) => !c.skip).length} kept, ${candidates.filter((c) => c.skip).length} skipped) and ${path.relative(ROOT, REVIEW)}.`);
    quotaReport(candidates);
  }
  if (BACKEND === "claude-code" && equivalentCostUsd > 0) {
    console.log(`\nThis run used about $${equivalentCostUsd.toFixed(3)} worth of Claude usage (counted against your subscription's limits, not charged).`);
  }
  if (failures.length) console.log(`\n${failures.length} failed (re-run to retry):\n${failures.join("\n")}`);
}

main().catch((err) => {
  if (err instanceof Anthropic.AuthenticationError) {
    console.error("Anthropic authentication failed. Set ANTHROPIC_API_KEY (or run `ant auth login`) and try again.");
  } else {
    console.error(err);
  }
  process.exit(1);
});
