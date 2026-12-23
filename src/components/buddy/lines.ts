// What the two thumbs say about the way you scroll: Tom ("good") on the like button after a like, the
// lady ("bad") on dislike after a dislike. They only ever talk about the scrolling (how fast, which
// way, how long you looked), never about the reel or whether liking it was right: that could nudge
// the answers the quiz is measuring.

import type { Who } from "@/components/tower/script";
import type { Reaction } from "@/lib/types";

export type Scroll = Pick<Reaction, "decision" | "reactionMs" | "watchFraction" | "position">;

/** The ways of scrolling they notice. */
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
type Lines = Partial<Record<Mood, string[]>>;

/** Before the first reel: his, then hers. */
export const GREETING: Record<Who, string> = { good: "Go on, then. Give it a flick!", bad: "I'll be judging your technique." };

export const LINES: Record<Who, Lines> = {
  good: {
    first: ["And we're off!", "Ooh, first flick!", "And away we go!"],
    tenth: ["Ten already! Stretch that thumb.", "Ten down. Ya warmed up yet?"],
    speeding: ["Whoa, slow down, speedy!", "That thumb's on fire!", "Where's the fire, friend?", "I'm gettin' dizzy up here!", "Zoom zoom zoom!"],
    blink: ["Blink and ya missed it!", "Didn't even say hello!", "Quick draw, eh?", "Faster than my mustache!"],
    loops: ["Round and round we go!", "Watched it twice, eh?", "Again? Again!"],
    slow: ["I grew a beard waitin'.", "No rush. I got all day.", "Ahh, a thinker.", "Still there, friend?"],
    allRight: ["Right, right, right! Ya stuck?", "Ya only got one direction?", "Lean any more and ya'll tip!"],
    zigzag: ["Left, right, left… ya dancin'?", "Zig! Zag! Zig!", "Like a windshield wiper!"],
    turned: ["Ooh, change of direction!", "Plot twist!", "Oh! Over here now?"],
    whole: ["The whole thing! How polite.", "Right to the end, eh?"],
    right: ["Boop!", "Hey, that's my seat!", "Lovely wrist action.", "Ooh, that tickles!", "Mind the hat!", "Right-o!"],
  },
  bad: {
    first: ["First flick. I felt a breeze.", "Oh good. It has thumbs.", "Let the flicking begin."],
    tenth: ["Ten already? My roots are showing.", "Ten down, darling. Mind the callus."],
    speeding: ["Slow down! You'll chip a nail!", "My hair! Mind the wind!", "Is there a sale on somewhere?", "Easy, speedy. I just got a blowout."],
    blink: ["Was that a flick or a twitch?", "Lashes this big take time to blink.", "Faster than a cheap manicure."],
    loops: ["Twice? My coat went out of style.", "Round two! Hold my purse."],
    slow: ["I grew a whole new nail waiting.", "Take your time. I'm only gorgeous.", "Hello? Is this thumb on?"],
    allLeft: ["Left again! I'm very popular.", "Left, left, left. You'll pull a muscle.", "Stop poking my seat!"],
    zigzag: ["Are we flicking or waltzing?", "Left, right, left… pick a thumb!"],
    turned: ["Well, well. Look who came crawling.", "Finally! My turn.", "Tom was boring you too?"],
    whole: ["To the very end. Such stamina.", "You stayed for the credits, darling."],
    left: ["Ooh, mind the pearls!", "Careful! That's real fake fur.", "Nice follow-through, cutie-cle.", "Whoosh. There goes my hairdo.", "Flick! I felt that.", "Very hand-some. Get it?"],
  },
};

/** On phones a like is a tap on the heart and a dislike is a scroll, so there's no left and right. */
export const PHONE_LINES: Record<Who, Lines> = {
  good: {
    allRight: ["Tap, tap, tap! Ya knockin'?", "That button's gettin' sore!", "Easy! It's ticklish!"],
    zigzag: ["Tap, scroll, tap… ya dancin'?", "Ooh, a little drum solo!"],
    turned: ["Plot twist!", "Ooh, change of plans!"],
    right: ["Boop!", "Bullseye! Got the heart.", "Lovely poke.", "Ooh, that tickles!", "Nice and gentle.", "Pop!"],
  },
  bad: {
    allLeft: ["Scroll, scroll, scroll. I'm seasick.", "Up, up, up. It's an elevator!", "That's one busy thumb, sweetie."],
    zigzag: ["Are we flicking or waltzing?", "Tap, scroll, tap… is this jazz?"],
    left: ["Going up! Mind the pearls!", "Whoosh. There goes my hairdo.", "Nice follow-through, cutie-cle.", "Smooth. Do you moisturize?", "Careful! That's real fake fur.", "Very hand-some. Get it?"],
  },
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

/** Picks who comments and what they say, never harping on one thing and not repeating a line until
 * its set runs out. */
export function commentator(random: () => number = Math.random) {
  const said = new Set<string>();
  let lastMood: Mood | null = null;
  let lastLine = "";
  return (scrolls: Scroll[], phone = false): { who: Who; line: string } => {
    const who: Who = scrolls[scrolls.length - 1].decision === "like" ? "good" : "bad";
    const moods = moodsOf(scrolls);
    const mood = moods.find((m) => m !== lastMood) ?? moods[0];
    const lines = (phone && PHONE_LINES[who][mood]) || LINES[who][mood]!;
    let fresh = lines.filter((l) => !said.has(l));
    if (!fresh.length) {
      lines.forEach((l) => said.delete(l));
      fresh = lines.filter((l) => l !== lastLine);
    }
    const line = fresh[Math.floor(random() * fresh.length)];
    said.add(line);
    lastMood = mood;
    lastLine = line;
    return { who, line };
  };
}
