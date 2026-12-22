// Sizes the watcher's words to his speech bubble: the largest letters whose every line stays
// inside the bubble's curved outline. Lettering widths are measured from the real font, because
// Rye's vary so much ("I" to "M") that an average lets wide lines run over the edge.

/** The part of the bubble that's safe to write in: an ellipse, in the bubble's 400-wide drawing space. */
const SAFE = { rx: 143, ry: 78 };
/** Drawing units per 1% of the bubble's width (font sizes are in cqw). */
const UNITS = 4;
const LINE_HEIGHT = 1.12;
const SPACE = 0.28;
/** Part of a line's height that ink really fills, so the corners aren't measured from empty space. */
const INK = 0.8;
/** Used until the font has loaded (and for prerendering). */
const TYPICAL = 0.7;

const widths = new Map<string, number>();
let pen: CanvasRenderingContext2D | null = null;

/** The bubble's font (next/font gives it a made-up name, without the fallbacks after it). */
function lettering(): string {
  const tower = document.querySelector(".tower") ?? document.body;
  return getComputedStyle(tower).getPropertyValue("--font-rye").split(",")[0].trim();
}

export function loadLettering() {
  const family = lettering();
  if (family) document.fonts.load(`100px ${family}`).catch(() => {});
}

/** A letter's width in ems. */
function letterWidth(ch: string): number {
  if (ch === " ") return SPACE;
  const known = widths.get(ch);
  if (known !== undefined) return known;
  if (typeof document === "undefined") return TYPICAL;
  const family = lettering();
  if (!family || !document.fonts.check(`100px ${family}`)) return TYPICAL;
  pen ??= document.createElement("canvas").getContext("2d");
  if (!pen) return TYPICAL;
  pen.font = `100px ${family}`;
  const w = pen.measureText(ch).width / 100;
  widths.set(ch, w);
  return w;
}

/** The largest font size (% of the bubble's width) at which these centred lines all fit. */
export function fitFontSize(lines: string[], max: number): number {
  let size = max;
  lines.forEach((line, i) => {
    const halfWidth = [...line].reduce((sum, ch) => sum + letterWidth(ch), 0) / 2;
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
