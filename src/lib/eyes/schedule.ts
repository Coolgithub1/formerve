// The filming schedule for eye footage, shared by the guide page (/record-eyes) that runs it
// and the processing script (tools/eyes/build.ts) that cuts the video by it.
//
// After a countdown, a start beep (880 Hz) marks time zero. A dot then steps through a
// 7 × 5 grid of positions; the person follows it with their eyes while a phone films one eye.
// Then the dot stays in the middle and turns red a few times: each time, they blink.

/** Gaze directions: columns (left → right) × rows (top → bottom). */
export const GAZE_COLS = 7;
export const GAZE_ROWS = 5;

/** Start beep: pitch and length, so the script can find it in the audio. */
export const START_BEEP = { hz: 880, ms: 300 };
/** Short tick at each new dot position (a lower pitch, ignored by the start-beep search). */
export const TICK_BEEP = { hz: 440, ms: 60 };
/** Beep with each blink cue. */
export const BLINK_BEEP = { hz: 620, ms: 120 };

/** First dot appears this long after the start beep. */
export const GAZE_START_MS = 800;
/** Each dot position is held this long... */
export const HOLD_MS = 1500;
/** ...and the frame is taken this far into the hold, once the eye has settled on it. */
export const CAPTURE_AT_MS = 1000;

/** Blink cues, after the gaze grid. */
export const BLINK_CUES = 4;
export const BLINK_START_MS = GAZE_START_MS + GAZE_COLS * GAZE_ROWS * HOLD_MS + 1500;
export const BLINK_EVERY_MS = 2500;
/** How long the dot stays red for each cue. */
export const BLINK_CUE_MS = 500;
export const END_MS = BLINK_START_MS + BLINK_CUES * BLINK_EVERY_MS + 1000;

export interface GazeStep {
  col: number;
  row: number;
  /** Position on screen, as a fraction of the width/height. */
  x: number;
  y: number;
  /** When this dot appears, in ms after the start beep. */
  atMs: number;
}

/** Dot positions in the order shown: row by row, snaking, so the eye never jumps far. */
export function gazeSteps(): GazeStep[] {
  const steps: GazeStep[] = [];
  for (let row = 0; row < GAZE_ROWS; row++) {
    for (let i = 0; i < GAZE_COLS; i++) {
      const col = row % 2 === 0 ? i : GAZE_COLS - 1 - i;
      steps.push({
        col,
        row,
        x: 0.08 + (0.84 * col) / (GAZE_COLS - 1),
        y: 0.1 + (0.8 * row) / (GAZE_ROWS - 1),
        atMs: GAZE_START_MS + steps.length * HOLD_MS,
      });
    }
  }
  return steps;
}

/** Times of the blink cues, in ms after the start beep. */
export function blinkCueTimes(): number[] {
  return Array.from({ length: BLINK_CUES }, (_, i) => BLINK_START_MS + i * BLINK_EVERY_MS);
}

/**
 * Index of a gaze frame in the sprite sheet: row-major, top-left first. In the sheet, column 0
 * is the frame whose pupil sits furthest to the image's left (the build script flips the
 * recording if the camera reversed left and right), so a higher column looks further right.
 */
export const gazeFrameIndex = (col: number, row: number) => row * GAZE_COLS + col;

/** What the processing script writes next to each sprite sheet (public/eyes/<name>/eye.json). */
export interface EyeManifest {
  name: string;
  /** Size of one frame in the sheet, in px (4:3, like a close-up of an eye). */
  cellW: number;
  cellH: number;
  /** Frames per row in the sheet. */
  sheetCols: number;
  /** Gaze frames: indexes 0 .. GAZE_COLS*GAZE_ROWS-1, laid out by gazeFrameIndex. */
  gazeCols: number;
  gazeRows: number;
  /** Blink frames follow the gaze frames: closing, closed, opening. */
  blinkStart: number;
  blinkCount: number;
  /** Which blink frame (0-based within the blink) is the most closed. */
  blinkClosed: number;
}
