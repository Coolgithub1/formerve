// Sizes the watcher's words to his speech bubble: the largest letters whose every line stays
// inside the bubble's curved outline. The receipt lettering is a typewriter's, so every letter
// (and space) is as wide as the next.

/** The part of the bubble that's safe to write in: an ellipse, in the bubble's 400-wide drawing space. */
const SAFE = { rx: 136, ry: 72 };
/** Drawing units per 1% of the bubble's width (font sizes are in cqw). */
const UNITS = 4;
const LINE_HEIGHT = 1.02;
/** A letter's width in ems. */
const LETTER = 0.433;
/** Part of a line's height that ink really fills, so the corners aren't measured from empty space. */
const INK = 0.8;

/** The largest font size (% of the bubble's width) at which these centred lines all fit. */
export function fitFontSize(lines: string[], max: number): number {
  let size = max;
  lines.forEach((line, i) => {
    const halfWidth = ([...line].length * LETTER) / 2;
    const fromMiddle = Math.abs(i - (lines.length - 1) / 2) * LINE_HEIGHT + INK / 2;
    size = Math.min(size, 1 / (UNITS * Math.hypot(halfWidth / SAFE.rx, fromMiddle / SAFE.ry)));
  });
  return size;
}

function wrapAt(text: string, limit: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines.length - 1;
    if (last >= 0 && (lines[last] + " " + word).length <= limit) lines[last] += " " + word;
    else lines.push(word);
  }
  return lines;
}

/** Breaks a line of talk wherever lets the letters be biggest. */
export function fitText(text: string, max: number): { lines: string[]; fontSize: number } {
  let best = { lines: [text], fontSize: fitFontSize([text], max) };
  for (let limit = 6; limit < text.length; limit++) {
    const lines = wrapAt(text, limit);
    const fontSize = fitFontSize(lines, max);
    if (fontSize > best.fontSize + 0.01) best = { lines, fontSize };
  }
  return best;
}
