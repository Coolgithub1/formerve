import { clipText, pagesOf, REACTIONS, SCRIPT, type LineId, type Page, type Who } from "@/components/tower/script";
import { GREETING, LINES, PHONE_LINES, type Mood } from "@/components/buddy/lines";

// Everything the two thumbs say, in three parts to record one after the other: all of Tom's, the
// detective ("good"), all of the lady's in the fur coat ("bad"), then the lines where they talk over
// each other, recorded together ("both"). The scripted lines come straight from the site's own
// scripts, so changing one there changes it here.

export interface VoiceLine {
  /** File name of the clip, without its extension. */
  id: string;
  /** Exactly what the speech bubble says (his / hers, when it's both); the site finds the clip by it. */
  text: string;
  /** Whose line it is. */
  who: Who | "both";
  /** What each of them says, when they talk over each other. */
  at?: Record<Who, string>;
  group: string;
  /** A note for the actor. */
  note: string;
  whisper: boolean;
  /** What the other thumb says just before it, for the actor to react to, and who that is. */
  cue?: string;
  cueWho?: Who;
}

const MOOD_NOTES: Record<Mood, string> = {
  first: "Their very first reel. Excited",
  tenth: "They've done ten reels",
  speeding: "They're scrolling way too fast",
  blink: "They decided in under a second",
  loops: "They watched the same reel twice",
  slow: "They took ages",
  allRight: "They keep choosing the same side",
  allLeft: "They keep choosing the same side",
  zigzag: "They keep switching sides",
  turned: "They suddenly switched sides",
  whole: "They watched the whole reel",
  right: "They liked one. Quick and cheerful",
  left: "They disliked one. Quick and sassy",
};

type Draft = Omit<VoiceLine, "id" | "group" | "whisper"> & { whisper?: boolean };

/** Pages said one after another, each with the one before it as its cue if that one is the other's. */
const talk = (pages: Page[], before?: Page): Draft[] =>
  pages.map((page, i) => {
    const { who, text, over, note, whisper } = page;
    const last = pages[i - 1] ?? before;
    if (over) return { who: "both", text: clipText(page), at: { good: text, bad: over }, note, whisper, ...(last && !last.over && { cue: last.text, cueWho: last.who }) };
    const other: Who = who === "good" ? "bad" : "good";
    // after they've both talked, it's the other one's half
    const cue = last?.over ? (other === "bad" ? last.over : last.text) : last?.who === other ? last.text : undefined;
    return { who, text, note, whisper, ...(cue && { cue, cueWho: other }) };
  });

const line = (who: Who) => (text: string, note: string, whisper = false): Draft => ({ who, text, note, whisper });
const his = line("good");
const hers = line("bad");
const PART = { good: "Good thumb", bad: "Bad thumb", both: "Both at once" };
const HELLO = "Ello Der'!";

function tower(): Draft[] {
  const ids = Object.keys(SCRIPT) as LineId[];
  /** The page heard just before a line starts (from the first line that leads to it). */
  const before = (id: LineId) => {
    const from = ids.find((f) => SCRIPT[f].next === id || SCRIPT[f].choices?.some((c) => c.next === id));
    return from && SCRIPT[from].pages.at(-1);
  };
  const [first, ...rest] = ids.flatMap((id) => talk(SCRIPT[id].pages, before(id)));
  return [
    his("Psst.", "Whispered, getting their attention", true),
    his("Over here!", "Whispered, a bit louder", true),
    { who: "bad", text: "He means you, sweetie.", note: "Whispered, impatient", whisper: true, cue: "Over here!", cueWho: "good" },
    his(HELLO, "His big hello! Tips his hat"),
    { ...first, ...(first.who === "bad" && { cue: HELLO, cueWho: "good" as const }) },
    ...rest,
  ];
}

function drafts(): (Draft & { group: string })[] {
  const moods = (who: Who, set: Partial<Record<Mood, string[]>>) => (Object.keys(set) as Mood[]).flatMap((mood) => set[mood]!.map((text) => line(who)(text, MOOD_NOTES[mood])));
  const named = (group: string, lines: Draft[]) => lines.map((l) => ({ ...l, group: `${PART[l.who]}: ${group}` }));
  const all = [
    ...named("in the tower", tower()),
    // his reaction, then her comeback; the pages after those are the same for every type
    ...named("when they tell their type", Object.keys(REACTIONS).flatMap((type) => talk(pagesOf("react", type).slice(0, -SCRIPT.react.pages.length)))),
    ...named("when they like one", [his(GREETING.good, "Before the first reel. Encouraging"), ...moods("good", LINES.good)]),
    ...named("when they like one on a phone", moods("good", PHONE_LINES.good)),
    ...named("when they dislike one", [{ ...hers(GREETING.bad, "Before the first reel. A purr, and a threat"), cue: GREETING.good, cueWho: "good" as const }, ...moods("bad", LINES.bad)]),
    ...named("when they dislike one on a phone", moods("bad", PHONE_LINES.bad)),
    ...named("handing over the receipt", [
      his("This one's yours.", "Proud"),
      his("Told ya. Thumbs don't lie.", "He guessed right. Smug"),
      his("Thumbs don't lie.", "They got their own type wrong. Gentle shrug"),
    ]),
  ];
  return [...all.filter((l) => l.who === "good"), ...all.filter((l) => l.who === "bad"), ...all.filter((l) => l.who === "both")];
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48)
    .replace(/-$/, "");

/** Every line once (a few are said in more than one place), each with its own file name. The site
 * finds a clip by its text alone, so the two thumbs can never share a line. */
export function voiceLines(): VoiceLine[] {
  const speaker = new Map<string, VoiceLine["who"]>();
  const ids = new Set<string>();
  const out: VoiceLine[] = [];
  for (const { text, who, at, group, note, whisper = false, cue, cueWho } of drafts()) {
    const said = speaker.get(text);
    if (said && said !== who) throw new Error(`Both thumbs say "${text}", but a clip can only have one voice. Reword one of them.`);
    if (said) continue;
    speaker.set(text, who);
    let id = slug(text);
    for (let n = 2; ids.has(id); n++) id = `${slug(text)}-${n}`; // "Mm-hm…" and "Mm-HM."
    ids.add(id);
    out.push({ id, text, who, at, group, note, whisper, cue, cueWho });
  }
  return out;
}
