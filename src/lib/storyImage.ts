import type { PersonalityResult } from "@/lib/types";
import { assetUrl } from "@/lib/assetUrl";
import { RECEIPT_HEIGHT, RECEIPT_WIDTH, receiptFor } from "@/components/results/receipts";
import { printStats } from "@/components/results/receiptPrint";

// Draws a result as a 1080x1920 (9:16) image for an Instagram story: the thumb's receipt, hanging
// out of its slot in the lining of the watcher's coat. Instagram covers the top (profile bar) and
// the bottom (reply box), so the receipt's print and the address sit between those.

export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;

const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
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
  const picture = await loadImage(assetUrl(receipt.src));

  drawLining(ctx);

  const scale = PAPER_WIDTH / RECEIPT_WIDTH;
  const left = (STORY_WIDTH - PAPER_WIDTH) / 2;
  const slit = SLOT_Y + 17;
  const paper = tornPaper(slit, left, scale);

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = "#f7f7f1";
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
  shade.addColorStop(0, "rgba(20,12,6,0.6)");
  shade.addColorStop(1, "rgba(20,12,6,0)");
  ctx.fillStyle = shade;
  ctx.fillRect(left, slit, PAPER_WIDTH, 34);

  drawAddress(ctx, siteLabel, 1690);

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

/** Deep brown velvet with soft folds, a pool of lamplight, dark corners and the stitched seam. */
function drawLining(ctx: CanvasRenderingContext2D) {
  const velvet = ctx.createRadialGradient(540, 800, 60, 540, 860, 1250);
  velvet.addColorStop(0, "#4a3527");
  velvet.addColorStop(0.5, "#271911");
  velvet.addColorStop(1, "#0f0906");
  ctx.fillStyle = velvet;
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

  const fold = 154;
  for (let x = 0; x < STORY_WIDTH; x += fold) {
    const g = ctx.createLinearGradient(x, 0, x + fold, 0);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.42, "rgba(0,0,0,0.26)");
    g.addColorStop(0.7, "rgba(255,220,170,0.05)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, fold, STORY_HEIGHT);
  }

  ctx.strokeStyle = "rgba(214,178,112,0.34)";
  ctx.lineWidth = 4;
  ctx.setLineDash([18, 14]);
  ctx.strokeRect(34, 34, STORY_WIDTH - 68, STORY_HEIGHT - 68);
  ctx.setLineDash([]);
}

/** The brass plate with the dark slit the receipt comes out of. */
function drawSlot(ctx: CanvasRenderingContext2D, x: number, y: number, width: number) {
  const brass = ctx.createLinearGradient(0, y, 0, y + 44);
  brass.addColorStop(0, "#f0d79a");
  brass.addColorStop(0.45, "#b88c43");
  brass.addColorStop(1, "#6b4a1c");
  ctx.fillStyle = brass;
  roundRect(ctx, x, y, width, 44, 12);
  ctx.fill();
  ctx.fillStyle = "#0c0704";
  roundRect(ctx, x + 22, y + 13, width - 44, 17, 8);
  ctx.fill();
}

function drawAddress(ctx: CanvasRenderingContext2D, siteLabel: string, y: number) {
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#f3e4bd";
  ctx.font = `600 36px ${SANS}`;
  ctx.fillText(`What's yours? ${siteLabel}`, STORY_WIDTH / 2, y, STORY_WIDTH - 160);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
