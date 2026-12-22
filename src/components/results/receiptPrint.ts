// The stats block of a receipt, as shapes: the visitor's own four scores, set exactly where and how
// the designs have their sample ones. The results page draws them as SVG, the Instagram story on a
// canvas, so both always print the same receipt. All positions are in the design's own pixels.

import { TRAITS, type PersonalityResult } from "@/lib/types";
import { AXES, dominantPole } from "@/lib/algorithm/traits";
import font from "./receiptGlyphs.json";

export type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];
/** A filled outline. Characters also get a stroke (in their own units): the designs' heavier print. */
export type Shape = { d: string; matrix?: Matrix; stroke?: number };

/** The lettering is squeezed to this share of its width. */
const SQUEEZE = 0.722;
const INK = 12;
const LABEL_SIZE = 93;
const LETTER_SIZE = 69;

/** Each row: its line's distance below the first one, where the line starts, and how far below it the bar is. */
const ROWS = [
  { y: 0, x: 54, bar: 59 },
  { y: 245, x: 54, bar: 76 },
  { y: 503, x: 50, bar: 76 },
  { y: 755, x: 47, bar: 76 },
];
const LINE_LENGTH = 1056;
const BAR_START = 81;
const BAR_LENGTH = 898;
const BAR_HEIGHT = 15;
/** The printed bars run very slightly uphill. */
const BAR_RISE = 2;
const BAR_EDGE = 3;

const GLYPHS: Record<string, string> = font.paths;

function print(text: string, x: number, baseline: number, size: number, align: "left" | "right" | "center"): Shape[] {
  const sy = size / font.unitsPerEm;
  const sx = sy * SQUEEZE;
  const step = font.advance * sx;
  const width = step * text.length;
  const start = align === "left" ? x : align === "right" ? x - width : x - width / 2;
  return [...text].map((ch, i) => {
    const d = GLYPHS[ch];
    if (d === undefined) throw new Error(`The receipt has no "${ch}"`);
    return { d, matrix: [sx, 0, 0, -sy, start + step * i, baseline], stroke: INK };
  });
}

/** A strip of the bar between two shares of its length (0–1), following its slope. */
function strip(x: number, y: number, from: number, to: number, inset = 0): string {
  const left = x + BAR_LENGTH * from + (from === 0 ? inset : 0);
  const right = x + BAR_LENGTH * to - (to === 1 ? inset : 0);
  const at = (px: number) => y - (BAR_RISE * (px - x)) / BAR_LENGTH;
  const [yl, yr] = [at(left), at(right)];
  const h = BAR_HEIGHT;
  return `M${left} ${yl + inset}L${right} ${yr + inset}L${right} ${yr + h - inset}L${left} ${yl + h - inset}Z`;
}

/**
 * Everything to print for a result, on a receipt whose first line sits at `rule`.
 * A bar fills toward the letter that won, as far as the printed percentage.
 */
export function printStats(scores: PersonalityResult["scores"], rule: number): Shape[] {
  return TRAITS.flatMap((trait, i) => {
    const row = ROWS[i];
    const pole = dominantPole(trait, scores[trait]);
    const axis = AXES[trait];
    const share = pole.percent / 100;
    const top = rule + row.y;
    const right = row.x + LINE_LENGTH;
    const barX = row.x + BAR_START;
    const barY = top + row.bar;
    const high = pole.letter === axis.high.letter;
    return [
      ...print(pole.label.toUpperCase(), row.x, top - 23, LABEL_SIZE, "left"),
      ...print(`${pole.percent}%`, right, top - 23, LABEL_SIZE, "right"),
      { d: `M${row.x} ${top}H${right}V${top + 4}H${row.x}Z` },
      ...print(axis.low.letter, row.x + 35, barY + 28, LETTER_SIZE, "center"),
      ...print(axis.high.letter, right - 26, barY + 28, LETTER_SIZE, "center"),
      // the frame: the outer edge with the inside cut out (the inner outline runs the other way)
      { d: strip(barX, barY, 0, 1) + reversed(strip(barX, barY, 0, 1, BAR_EDGE)) },
      { d: high ? strip(barX, barY, 0, share) : strip(barX, barY, 1 - share, 1) },
    ];
  });
}

/** The same four-cornered outline, drawn the other way round. */
function reversed(path: string): string {
  const points = path.slice(1, -1).split("L");
  return `M${points.reverse().join("L")}Z`;
}
