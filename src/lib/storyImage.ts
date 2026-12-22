import type { PersonalityResult } from "@/lib/types";
import { assetUrl } from "@/lib/assetUrl";
import { RECEIPT_HEIGHT, RECEIPT_WIDTH, receiptFor } from "@/components/results/receipts";
import { printStats } from "@/components/results/receiptPrint";

// Draws a result as a 1080x1920 (9:16) image for an Instagram story: the thumb's receipt, hanging
// out of the till printer's slot on the same white paper. Instagram covers the top (profile bar) and
// the bottom (reply box), so the receipt's print and the address sit between those.

export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;

const FACE = '"ScrollMi Receipt"';
/** The slot's position, the receipt's width on the image, and how much blank paper is still inside. */
const SLOT_Y = 214;
const PAPER_WIDTH = 508;
const TUCKED = 50;

/** Renders the story image. `siteLabel` is the address printed at the bottom, e.g. "coolgithub1.github.io/formerve". */
export async function renderStoryImage(result: PersonalityResult, siteLabel: string): Promise<Blob> {
  const receipt = receiptFor(result.type.code);
  if (!receipt) throw new Error(`No receipt for ${result.type.code}`);
  const canvas = document.createElement("canvas");
  canvas.width = STORY_WIDTH;
  canvas.height = STORY_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  const [picture, sheet] = await Promise.all([
    loadImage(assetUrl(receipt.src)),
    loadImage(assetUrl("/receipts/paper.webp")),
    document.fonts.load(`40px ${FACE}`).catch(() => {}), // else it falls back to Courier New
  ]);

  ctx.fillStyle = ctx.createPattern(sheet, "repeat") ?? "#f6f6f4";
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

  const scale = PAPER_WIDTH / RECEIPT_WIDTH;
  const left = (STORY_WIDTH - PAPER_WIDTH) / 2;
  const slit = SLOT_Y + 17;
  const paper = tornPaper(slit, left, scale);

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = "#fbfbf9";
  ctx.fill(paper);
  ctx.restore();

  drawSlot(ctx, left - 34, SLOT_Y, PAPER_WIDTH + 68);

  ctx.save();
  ctx.clip(paper);
  ctx.translate(left, slit - TUCKED * scale);
  ctx.scale(scale, scale);
  ctx.drawImage(picture, 0, 0, RECEIPT_WIDTH, RECEIPT_HEIGHT);
  ctx.fillStyle = ctx.strokeStyle = "#050505";
  for (const { d, matrix, stroke } of printStats(result.scores, receipt.rule)) {
    ctx.save();
    if (matrix) ctx.transform(...matrix);
    const path = new Path2D(d);
    ctx.fill(path);
    if (stroke) {
      ctx.lineWidth = stroke;
      ctx.stroke(path);
    }
    ctx.restore();
  }
  ctx.restore();

  // the shade the slot throws on the paper
  const shade = ctx.createLinearGradient(0, slit, 0, slit + 34);
  shade.addColorStop(0, "rgba(0,0,0,0.45)");
  shade.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = shade;
  ctx.fillRect(left, slit, PAPER_WIDTH, 34);

  drawAddress(ctx, siteLabel, 1712);

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not create the image"))), "image/png"),
  );
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

/** The paper's outline from the slit down to its torn, saw-toothed end. */
function tornPaper(top: number, left: number, scale: number): Path2D {
  const bottom = top + (RECEIPT_HEIGHT - TUCKED) * scale;
  const teeth = 32;
  const tooth = PAPER_WIDTH / teeth;
  const path = new Path2D();
  path.moveTo(left, top);
  path.lineTo(left + PAPER_WIDTH, top);
  for (let i = teeth; i > 0; i--) {
    path.lineTo(left + tooth * i, bottom);
    path.lineTo(left + tooth * (i - 0.5), bottom - tooth / 2);
  }
  path.lineTo(left, bottom);
  path.closePath();
  return path;
}

/** The black plate with the slit the receipt comes out of. */
function drawSlot(ctx: CanvasRenderingContext2D, x: number, y: number, width: number) {
  ctx.fillStyle = "#050505";
  ctx.fillRect(x, y, width, 44);
  ctx.strokeStyle = "#8a8a88";
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 22, y + 13, width - 44, 17);
}

function drawAddress(ctx: CanvasRenderingContext2D, siteLabel: string, y: number) {
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#050505";
  ctx.font = `64px ${FACE}, "Courier New", monospace`;
  ctx.fillText("WHAT'S YOURS?", STORY_WIDTH / 2, y - 12);
  // the address keeps its lower case: it has to work when typed
  ctx.font = `50px ${FACE}, "Courier New", monospace`;
  ctx.fillText(siteLabel, STORY_WIDTH / 2, y + 46, STORY_WIDTH - 160);
}
