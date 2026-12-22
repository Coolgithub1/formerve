"""Turns Natalia's 16 receipt designs into the ones the results page prints.

    python tools/receipts/build.py <folder with the 16 PNGs>

The designs carry the same sample scores on every type (64% extraverted, 73% intuitive...), so
the stats block is cleared to bare paper here and printed live with the visitor's own scores
(src/components/results/receiptPrint.ts). Everything else is left exactly as designed.

Writes:
  public/receipts/<TYPE>.webp                   the receipt with an empty stats block
  src/components/results/receiptLayout.json     where each receipt's stats block starts
  src/components/results/receiptGlyphs.json     outlines of the few characters the block needs, in
                                                the designs' own typeface (phones don't have it)

Needs Pillow, numpy and fontTools.
"""
import json, os, sys
import numpy as np
from PIL import Image

W, H = 1169, 3246
OUT_WIDTH = 900
FILES = {
    "ENFJ": "Intuitive + Feeling_ copy 2", "ENFP": "Intuitive + Feeling_ copy 3",
    "INFP": "Intuitive + Feeling_ copy", "INFJ": "Intuitive + Feeling_",
    "ENTP": "Intuitive + Thinking_  copy 2", "ENTJ": "Intuitive + Thinking_  copy",
    "INTJ": "Intuitive + Thinking_", "INTP": "Intuitive + Thinking__",
    "ISFJ": "Sensing + Judging-1", "ESTJ": "Sensing + Judging-2",
    "ESFJ": "Sensing + Judging-3", "ISTJ": "Sensing + Judging",
    "ISFP": "Sensing + Perceiving-1", "ESTP": "Sensing + Perceiving-2",
    "ESFP": "Sensing + Perceiving-3", "ISTP": "Sensing + Perceiving",
}
WORDS = "INTROVERTED EXTRAVERTED SENSING INTUITIVE THINKING FEELING JUDGING PERCEIVING 0123456789%"


def first_rule(img):
    """The y of the line under the first score: the first long, solid dark row below the text."""
    grey = np.asarray(img.convert("L"))
    rows = np.where((grey[1650:, 180:260] < 90).mean(1) > 0.9)[0]
    return int(rows[0]) + 1650


def clear(img, top, bottom, rng):
    """Covers the block with patches of the same receipt's own blank paper, feathered together."""
    a = np.asarray(img.convert("RGB")).astype(np.float32)
    x0, x1, p, f = 38, 1131, 124, 26
    ramp = np.clip((np.minimum(np.arange(p), np.arange(p)[::-1]) + 1) / f, 0, 1)
    mask = (np.outer(ramp, ramp) ** 1.5)[..., None]
    h, w = bottom - top, x1 - x0
    acc, wt = np.zeros((h + 2 * p, w + 2 * p, 3), np.float32), np.zeros((h + 2 * p, w + 2 * p, 1), np.float32)
    step = p - f
    for y in range(0, h + p, step):
        for x in range(0, w + p, step):
            sy, sx = rng.integers(4, 134 - p), rng.integers(8, W - p - 8)
            acc[y:y + p, x:x + p] += a[sy:sy + p, sx:sx + p] * mask
            wt[y:y + p, x:x + p] += mask
    fill = (acc / np.maximum(wt, 1e-3))[f:f + h, f:f + w]
    ex = np.clip((np.minimum(np.arange(w), np.arange(w)[::-1]) + 1) / 8, 0, 1)
    ey = np.clip((np.minimum(np.arange(h), np.arange(h)[::-1]) + 1) / 12, 0, 1)
    m = np.outer(ey, ex)[..., None]
    a[top:bottom, x0:x1] = a[top:bottom, x0:x1] * (1 - m) + fill * m
    return Image.fromarray(a.round().clip(0, 255).astype(np.uint8))


def glyphs():
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.ttLib import TTFont
    font = TTFont(os.path.join(os.environ.get("WINDIR", "C:/Windows"), "Fonts", "cour.ttf"))
    cmap, gs = font.getBestCmap(), font.getGlyphSet()
    out = {}
    for ch in sorted(set(WORDS) - {" "}):
        pen = SVGPathPen(gs)
        gs[cmap[ord(ch)]].draw(pen)
        out[ch] = pen.getCommands()
    return {"unitsPerEm": font["head"].unitsPerEm, "advance": gs[cmap[ord("E")]].width, "paths": out}


def main(src):
    os.makedirs("public/receipts", exist_ok=True)
    layout, rng = {}, np.random.default_rng(16)
    for code, name in FILES.items():
        img = Image.open(os.path.join(src, name + ".png"))
        assert img.size == (W, H), (code, img.size)
        rule = first_rule(img)
        layout[code] = rule
        done = clear(img, rule - 98, rule + 872, rng)
        done.resize((OUT_WIDTH, round(H * OUT_WIDTH / W)), Image.LANCZOS).save(
            f"public/receipts/{code}.webp", quality=80, method=6)
    dst = "src/components/results/"
    with open(dst + "receiptLayout.json", "w", newline="\n") as f:
        json.dump(layout, f, indent=2, sort_keys=True); f.write("\n")
    with open(dst + "receiptGlyphs.json", "w", newline="\n") as f:
        json.dump(glyphs(), f, indent=1); f.write("\n")
    print(layout)


if __name__ == "__main__":
    main(sys.argv[1])
