// How the watcher's words are typed out: one letter at a time, with a chirp per letter and a
// twitch of his mustache per word. Used in the tower and by the little him in the quiz.

import { fitText } from "./fitText";
import type { Token } from "./SpeechBubble";

/** Seconds per letter (the bad thumb chatters a little faster: see `pace`), and extra pauses after
 * punctuation. */
const PER_LETTER = 0.045;
const PAUSE: Record<string, number> = { ".": 0.22, "!": 0.22, "?": 0.22, ",": 0.1, "…": 0.32 };
/** Her chatter, next to his. */
export const HER_PACE = 0.84;
/** Biggest letters, as a percentage of the bubble's width. */
const MAX_FONT = 20;

export type TypedText = {
  /** A token per letter, each with the moment it's typed. */
  tokens: Token[];
  letters: { at: number; ch: string; question: boolean }[];
  /** The start of each word: his mustache moves. */
  beats: number[];
  duration: number;
  fontSize: number;
};

/** With a recording, its quiet moment before the first word and after the last. */
const LEAD_IN = 0.12;
const LEAD_OUT = 0.35;

/** With `voice` (how long its recording lasts), the letters keep time with it. */
export function typeOut(text: string, { pace = 1, delay = 0, voice }: { pace?: number; delay?: number; voice?: number } = {}): TypedText {
  const { lines, fontSize } = fitText(text, MAX_FONT);
  // the last word of a question goes up at the end
  const questionFrom = text.endsWith("?") ? text.lastIndexOf(" ") : Infinity;
  const tokens: Token[] = [];
  const letters: TypedText["letters"] = [];
  const beats: number[] = [];
  let t = delay;
  let index = 0;
  lines.forEach((l, li) => {
    if (li) {
      tokens.push({ text: "\n" });
      index++;
    }
    [...l].forEach((ch, ci) => {
      if (ch !== " " && (ci === 0 || l[ci - 1] === " ")) beats.push(t);
      tokens.push({ text: ch, at: t });
      letters.push({ at: t, ch, question: index >= questionFrom });
      t += PER_LETTER * pace + (PAUSE[ch] ?? 0);
      index++;
    });
  });
  if (voice !== undefined) {
    const fit = Math.max(0.2, voice - LEAD_IN - LEAD_OUT) / (t - delay);
    const at = (was: number) => delay + LEAD_IN + (was - delay) * fit;
    return {
      tokens: tokens.map((k) => (k.at === undefined ? k : { ...k, at: at(k.at) })),
      letters: letters.map((l) => ({ ...l, at: at(l.at) })),
      beats: beats.map(at),
      duration: delay + voice,
      fontSize,
    };
  }
  return { tokens, letters, beats, duration: t, fontSize };
}

const hump = (t: number, from: number, to: number) => (t <= from || t >= to ? 0 : Math.sin(Math.PI * ((t - from) / (to - from))));
/** How far open her mouth is while she types: wide on a vowel, barely on the rest. */
export function mouthAt(t: number, letters: TypedText["letters"]): number {
  let open = 0;
  for (const l of letters) if (/[\p{L}\p{N}]/u.test(l.ch)) open = Math.max(open, (/[aeiou]/i.test(l.ch) ? 1 : 0.45) * hump(t, l.at - 0.03, l.at + 0.11));
  return open;
}
