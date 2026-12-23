// What the watcher says about the way you scroll. He only ever talks about the scrolling (how fast,
// which way, how long you looked), never about the reel or whether liking it was right: that could
// nudge the answers the quiz is measuring.

import type { Reaction } from "@/lib/types";

export type Scroll = Pick<Reaction, "decision" | "reactionMs" | "watchFraction" | "position">;

/** The ways of scrolling he notices. */
export type Mood =
  | "first"
  | "tenth"
  | "speeding"
  | "blink"
  | "loops"
  | "slow"
  | "allRight"
  | "allLeft"
  | "zigzag"
  | "turned"
  | "whole"
  | "right"
  | "left";

export const LINES: Record<Mood, string[]> = {
  first: ["And we're off!", "Ooh, first flick!", "And away we go!"],
  tenth: ["Ten already! Stretch that thumb.", "Ten down. Ya warmed up yet?"],
  speeding: ["Whoa, slow down, speedy!", "That thumb's on fire!", "Where's the fire, friend?", "I'm gettin' dizzy up here!", "Zoom zoom zoom!"],
  blink: ["Blink and ya missed it!", "Didn't even say hello!", "Quick draw, eh?", "Faster than my mustache!"],
  loops: ["Round and round we go!", "Watched it twice, eh?", "Again? Again!"],
  slow: ["I grew a beard waitin'.", "No rush. I got all day.", "Ahh, a thinker.", "Still there, friend?"],
  allRight: ["Right, right, right! Ya stuck?", "Ya only got one direction?", "Lean any more and ya'll tip!"],
  allLeft: ["Left again! Ya goin' in circles?", "Left, left, left… march!", "My neck only turns so far!"],
  zigzag: ["Left, right, left… ya dancin'?", "Zig! Zag! Zig!", "Like a windshield wiper!"],
  turned: ["Ooh, change of direction!", "Plot twist!", "Hard to port! Er, starboard!"],
  whole: ["The whole thing! How polite.", "Right to the end, eh?"],
  right: ["Wheee, to the right!", "Swish! Smooth.", "Lovely wrist action.", "Hup! Off it goes.", "Nice glide on ya.", "Right-o!"],
  left: ["Whoosh, to the left!", "And… flick!", "Mind the hat!", "Off ya pop!", "Ooh, snappy.", "Left it is!"],
};

/** On phones a like is a tap on the heart and a dislike is a scroll, so there's no left and right. */
export const PHONE_LINES: Partial<Record<Mood, string[]>> = {
  allRight: ["Tap, tap, tap! Ya knockin'?", "That button's gettin' sore!", "Easy! It's ticklish!"],
  allLeft: ["Scroll, scroll, scroll!", "That's one busy thumb!", "Up, up and away!"],
  zigzag: ["Tap, scroll, tap… ya dancin'?", "Ooh, a little drum solo!"],
  turned: ["Plot twist!", "Ooh, change of plans!"],
  right: ["Boop!", "Bullseye! Got the heart.", "Lovely poke.", "Ooh, that tickles!", "Nice and gentle.", "Pop!"],
  left: ["Wheee, up it goes!", "Whoosh!", "Mind the hat!", "Off ya pop!", "And… flick!", "Smooth scroll."],
};

const FAST_MS = 1500;
const BLINK_MS = 900;
const SLOW_MS = 14000;
const STREAK = 4;

/** Everything there is to notice about the latest scroll, the most remarkable first. */
export function moodsOf(scrolls: Scroll[]): Mood[] {
  const now = scrolls[scrolls.length - 1];
  if (!now) return [];
  const n = scrolls.length;
  const last = scrolls.slice(-STREAK);
  const sides = last.map((s) => s.decision);
  const same = sides.every((d) => d === now.decision);
  const zigzag = sides.every((d, i) => i === 0 || d !== sides[i - 1]);
  const before = scrolls.slice(-4, -1);
  const watched = now.watchFraction ?? 0;

  const moods: Mood[] = [];
  if (n === 1) moods.push("first");
  if (n === 10) moods.push("tenth");
  if (n >= 3 && scrolls.slice(-3).every((s) => s.reactionMs < FAST_MS)) moods.push("speeding");
  if (last.length === STREAK && zigzag) moods.push("zigzag");
  if (last.length === STREAK && same) moods.push(now.decision === "like" ? "allRight" : "allLeft");
  if (before.length === 3 && before.every((s) => s.decision !== now.decision)) moods.push("turned");
  if (watched >= 1.8) moods.push("loops");
  if (now.reactionMs < BLINK_MS) moods.push("blink");
  if (now.reactionMs > SLOW_MS) moods.push("slow");
  if (watched >= 0.95 && watched < 1.8) moods.push("whole");
  moods.push(now.decision === "like" ? "right" : "left");
  return moods;
}

/** Picks his comments, never harping on one thing and not repeating a line until its set runs out. */
export function commentator(random: () => number = Math.random) {
  const said = new Set<string>();
  let lastMood: Mood | null = null;
  let lastLine = "";
  return (scrolls: Scroll[], phone = false): string => {
    const moods = moodsOf(scrolls);
    const mood = moods.find((m) => m !== lastMood) ?? moods[0];
    const lines = (phone && PHONE_LINES[mood]) || LINES[mood];
    let fresh = lines.filter((l) => !said.has(l));
    if (!fresh.length) {
      lines.forEach((l) => said.delete(l));
      fresh = lines.filter((l) => l !== lastLine);
    }
    const line = fresh[Math.floor(random() * fresh.length)];
    said.add(line);
    lastMood = mood;
    lastLine = line;
    return line;
  };
}
