// Adds reviewed auto-tag candidates to the catalog.
//
//   npm run autotag:merge                      merge data/clips.candidates.json into data/clips.json
//   npm run autotag:merge -- --in other.json   merge a different candidates file
//
// Skips candidates marked skip, ones with no categories, and IDs already in the catalog.
// Weights are recomputed from the categories, so editing a candidate's categories by hand
// before merging is all it takes to correct it.
import fs from "node:fs";
import path from "node:path";
import { weightsFromCategories } from "@/lib/algorithm/categories";
import type { Clip } from "@/lib/types";

const args = process.argv.slice(2);
const i = args.indexOf("--in");
const IN = path.resolve(process.cwd(), i >= 0 ? args[i + 1] : "data/clips.candidates.json");
const CATALOG = path.resolve(process.cwd(), "data/clips.json");

type Candidate = Clip & { skip?: string; language?: string };

const candidates = JSON.parse(fs.readFileSync(IN, "utf8")) as Candidate[];
const catalog = JSON.parse(fs.readFileSync(CATALOG, "utf8")) as Clip[];
const known = new Set(catalog.map((c) => c.id));

const added: Clip[] = [];
let skipped = 0;
let duplicates = 0;
for (const { skip, language: _language, ...c } of candidates) {
  if (skip || !c.categories?.length) {
    skipped++;
    continue;
  }
  if (known.has(c.id)) {
    duplicates++;
    continue;
  }
  const { traits, gender } = weightsFromCategories(c.categories);
  const clip: Clip = { ...c, traits, gender };
  if (!clip.fit) delete clip.fit;
  if (!clip.source) delete clip.source;
  added.push(clip);
  known.add(clip.id);
}

const all = [...catalog, ...added];
fs.writeFileSync(CATALOG, "[\n" + all.map((c) => "  " + JSON.stringify(c)).join(",\n") + "\n]\n");
console.log(`Added ${added.length} clips to data/clips.json (now ${all.length}). Skipped ${skipped}, already present ${duplicates}.`);
console.log("Next: npm test (checks every weight against its categories), then npm run simulate.");
