// How the watcher's words are typed out: one letter at a time, with a chirp per letter and a
// twitch of his mustache per word. Used in the tower and by the little him in the quiz.

import { fitText } from "./fitText";
import type { Token } from "./SpeechBubble";

/** Seconds per letter, and extra pauses after punctuation. */
const PER_LETTER = 0.045;
const PAUSE: Record<string, number> = { ".": 0.22, "!": 0.22, "?": 0.22, ",": 0.1, "…": 0.32 };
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

export function typeOut(text: string): TypedText {
  const { lines, fontSize } = fitText(text, MAX_FONT);
  // the last word of a question goes up at the end
  const questionFrom = text.endsWith("?") ? text.lastIndexOf(" ") : Infinity;
  const tokens: Token[] = [];
  const letters: TypedText["letters"] = [];
  const beats: number[] = [];
  let t = 0;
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
      t += PER_LETTER + (PAUSE[ch] ?? 0);
      index++;
    });
  });
  return { tokens, letters, beats, duration: t, fontSize };
}
