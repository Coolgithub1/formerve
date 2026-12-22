"""Makes the two things that give every screen the look of Natalia's receipts.

    python tools/receipts/style.py <folder with the 16 PNGs> <courier-prime-latin-400.woff> <...-700.woff>

  src/fonts/receipt-{400,700}.woff   Courier Prime squeezed to the width of the receipts' lettering
                                     (theirs is Courier New, which Android doesn't have). Courier
                                     Prime is under the SIL Open Font License; so are these.
  public/receipts/paper.webp         a seamless tile of the receipts' own blank paper

The woff files come from the npm package @fontsource/courier-prime. Needs Pillow, numpy and fontTools.
"""
import sys
from pathlib import Path

import numpy as np
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from PIL import Image

from build import FILES

ROOT = Path(__file__).resolve().parents[2]
SQUEEZE = 0.722
TILE = 520


def squeeze(src, weight):
    font = TTFont(src)
    glyphs, glyf, hmtx = font.getGlyphSet(), font["glyf"], font["hmtx"]
    drawn = {}
    for name in font.getGlyphOrder():
        shapes = DecomposingRecordingPen(glyphs)
        glyphs[name].draw(shapes)
        pen = TTGlyphPen(None)
        shapes.replay(TransformPen(pen, (SQUEEZE, 0, 0, 1, 0, 0)))
        drawn[name] = pen.glyph()
    for name, glyph in drawn.items():
        glyf[name] = glyph
        glyph.recalcBounds(glyf)
        hmtx[name] = (round(hmtx[name][0] * SQUEEZE), getattr(glyph, "xMin", 0) or 0)
    for table in ("fpgm", "prep", "cvt ", "gasp", "GPOS", "GSUB", "GDEF", "kern", "hdmx", "VDMX", "LTSH", "DSIG"):
        if table in font:
            del font[table]
    font["OS/2"].xAvgCharWidth = round(font["OS/2"].xAvgCharWidth * SQUEEZE)
    for rec in font["name"].names:
        if rec.nameID in (1, 3, 4, 6, 16):
            rec.string = "ScrollMiReceipt" if rec.nameID == 6 else "ScrollMi Receipt"
    font.flavor = "woff"
    font.save(ROOT / f"src/fonts/receipt-{weight}.woff")


def paper(folder):
    """Patches of blank paper from the top of a receipt, feathered together, wrapping at the edges."""
    a = np.asarray(Image.open(Path(folder) / f"{FILES['INTJ']}.png").convert("L")).astype(np.float32)
    rng, p, f = np.random.default_rng(4), 124, 26
    ramp = np.clip((np.minimum(np.arange(p), np.arange(p)[::-1]) + 1) / f, 0, 1)
    mask = np.outer(ramp, ramp) ** 1.5
    acc, wt = np.zeros((TILE, TILE), np.float32), np.zeros((TILE, TILE), np.float32)
    step = TILE // 5
    for y in range(0, TILE, step):
        for x in range(0, TILE, step):
            sy, sx = rng.integers(4, 134 - p), rng.integers(8, a.shape[1] - p - 8)
            at = np.ix_((np.arange(p) + y) % TILE, (np.arange(p) + x) % TILE)
            acc[at] += a[sy:sy + p, sx:sx + p] * mask
            wt[at] += mask
    tile = acc / np.maximum(wt, 1e-3)
    Image.fromarray(np.clip(tile, 0, 255).astype(np.uint8)).convert("RGB").save(ROOT / "public/receipts/paper.webp", quality=82, method=6)
    print("paper: mean", round(float(tile.mean()), 1), "spread", round(float(tile.std()), 1))


squeeze(sys.argv[2], 400)
squeeze(sys.argv[3], 700)
paper(sys.argv[1])
