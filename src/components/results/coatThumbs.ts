// The thumbs from the lining of the watcher's coat: one per type, with the label on its paper
// price tag. The pictures are cut out by tools/tower/coat-thumbs.ts, which also writes their
// sizes (coatThumbSizes.json).

import sizes from "./coatThumbSizes.json";

export type CoatThumb = {
  /** the image, under public/ */
  src: string;
  /** its size in pixels, and how far down from its top the hook's top is (where it swings from) */
  width: number;
  height: number;
  hookY: number;
  /** stock number on the tag */
  no: number;
  /** the name on the tag */
  title: string;
  /** a line of small print */
  note: string;
  /** the price, pencilled in */
  price: string;
};

type Label = Pick<CoatThumb, "no" | "title" | "note" | "price">;

const LABELS: Record<string, Label> = {
  INTJ: { no: 1, title: "The Clockwork Schemer", note: "Wears a watch face. Plans by it.", price: "9¢" },
  INTP: { no: 2, title: "The Tinkerer", note: "Took itself apart once, to see.", price: "4¢" },
  ENTJ: { no: 3, title: "The Boss's Signet", note: "Seals every deal.", price: "$1" },
  ENTP: { no: 4, title: "The Contrarian", note: "Leans the other way.", price: "make an offer" },
  INFJ: { no: 5, title: "The Quiet Sapphire", note: "Knew you'd come for it.", price: "6¢" },
  INFP: { no: 6, title: "The Daydreamer", note: "Handle gently.", price: "a wish" },
  ENFJ: { no: 7, title: "The Golden Heart", note: "Holds hands for a living.", price: "2¢" },
  ENFP: { no: 8, title: "The Wild Card", note: "Price negotiable. Everything is.", price: "?¢" },
  ISTJ: { no: 9, title: "The Honest Thumb", note: "No frills. Never late.", price: "5¢" },
  ISFJ: { no: 10, title: "The Keeper", note: "Remembers your birthday.", price: "3¢" },
  ESTJ: { no: 11, title: "The Foreman", note: "Runs a tight coat.", price: "10¢ firm" },
  ESFJ: { no: 12, title: "The Host", note: "Already set a place for you.", price: "on the house" },
  ISTP: { no: 13, title: "The Fixer", note: "Will be out in the shed.", price: "trade" },
  ISFP: { no: 14, title: "The Artiste", note: "Wears its silver like a song.", price: "7¢" },
  ESTP: { no: 15, title: "The Hustler", note: "Priced to move.", price: "2 for 1" },
  ESFP: { no: 16, title: "The Showstopper", note: "Two rings. Why not three?", price: "25¢" },
};

const SIZES: Record<string, { width: number; height: number; hookY: number }> = sizes;

/** The thumb for a four-letter code, or null for a code that has none. */
export function coatThumbFor(code: string): CoatThumb | null {
  const label = LABELS[code];
  const size = SIZES[code];
  if (!label || !size) return null;
  return { src: `/tower/coat-thumbs/${code}.png`, ...size, ...label };
}
