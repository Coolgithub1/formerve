// The 16 thumb receipts, designed by Natalia: what each one says, for screen readers and
// alt text. The pictures are in public/receipts (built by tools/receipts/build.py).

import layout from "./receiptLayout.json";

/** The size every receipt was designed at; all positions are in these units. */
export const RECEIPT_WIDTH = 1169;
export const RECEIPT_HEIGHT = 3246;

export type Receipt = {
  /** the image, under public/ */
  src: string;
  /** the name printed on it */
  title: string;
  /** the paragraph printed on it */
  text: string;
  /** how far down the line under the first score sits (the stats block hangs off it) */
  rule: number;
};

const WORDS: Record<string, [title: string, text: string]> = {
  INTJ: ["The Mastermind Thumb", "You scroll with deliberate tactical intent. Calculating, deliberate, 3 moves ahead. You only tap when it fits the master plan."],
  INTP: ["The Rabbit Hole Thumb", "You scroll past midnight into niche deep-dives, pausing on weird explainers. Curious, analytical, and forever learning."],
  ENTJ: ["The Commander Thumb", "Fast, authoritative scrolls. You consume content like research for your next big takeover. No time for fluff, strictly goal-oriented."],
  ENTP: ["The Debate-Scroller Thumb", "You flick directly to the comment section to stir the pot and inspect weird takes. Unpredictable, witty, easily bored."],
  INFJ: ["The Intuitive Searcher Thumb", "You scroll looking for deep meaning, poetry, and unspoken human truth. Quietly perceptive, sensing vibes before they hit."],
  INFP: ["The Dreamer Thumb", "Gentle, nostalgic scrolling through aesthetic art, music, and cozy niche accounts. Half pure imagination, half raw feelings."],
  ENFJ: ["The Cheerleader Thumb", "Your thumb likes, shares, and boosts everyone's achievements. You scroll to connect, support, and lift up the community."],
  ENFP: ["The Hyperactive Thumb", "Chaotic, joyful scrolling from meme to documentary to DIY craft. Driven by pure curiosity, sending 50 reels to friends."],
  ISTJ: ["The Methodical Thumb", "Predictable, steady scrolling. You check your favorite reliable creators in exact order. Efficient, dutiful, and immune to trend bait."],
  ISFJ: ["The Comfort Scroller Thumb", "A warm, nurturing thumb that bookmarks wholesome recipes, pet videos, and friends' stories. Attentive and deeply caring."],
  ESTJ: ["The Organizer Thumb", "Structured, productive scrolling. You save useful tutorials, life hacks, and fitness plans, cataloged into neat, color-coded folders."],
  ESFJ: ["The Social Connector Thumb", "You scroll to keep tabs on everyone you've ever met, leaving supportive comments and organizing the group chat."],
  ISTP: ["The Tinker Thumb", "A quiet, hands-on thumb scrolling through restoration videos, mechanics, and carpentry. Calm, tactical, skipping the manual."],
  ISFP: ["The Aesthetic Thumb", "You scroll through stunning visual palettes, indie music, and design inspo. Deeply sensory, sensitive, and quietly expressive."],
  ESTP: ["The Adrenaline Thumb", "High-speed scrolling stopping only for extreme sports, risky stunts, and chaotic action. Bold, immediate, zero overthinking."],
  ESFP: ["The Main Character Thumb", "A thumb that taps to the rhythm of trending audios, dance challenges, and party clips. Pure entertainment, always where the action is."],
};

const RULES: Record<string, number> = layout;

/** The receipt for a four-letter code, or null for a code that has none. */
export function receiptFor(code: string): Receipt | null {
  const words = WORDS[code];
  const rule = RULES[code];
  if (!words || !rule) return null;
  return { src: `/receipts/${code}.webp`, title: words[0], text: words[1], rule };
}
