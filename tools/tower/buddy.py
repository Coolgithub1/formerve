"""Makes the small sticker of the watcher that hops around the quiz.

  python tools/tower/buddy.py

Reads public/tower/thumb.png and mustache.png (same canvas), clears the bits of old background left
between his arms and coat, adds a white cut-out edge, like a sticker, and writes
public/tower/buddy.webp, buddy-mustache.webp and src/components/buddy/art.json (where the mustache goes).
"""
import json
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "public/tower"
HEIGHT = 520  # about twice the size he's shown at
EDGE = 9  # the white edge, in source pixels
PIVOT = (354, 236)  # the middle of his mustache (thumbRect.json's mustachePivot)

thumb = Image.open(ART / "thumb.png").convert("RGBA")
stache = Image.open(ART / "mustache.png").convert("RGBA")

# the leftover background is the only thing on him this bright; only look beside his belt
light = thumb.convert("L").point(lambda v: 255 if v > 175 else 0)
beside = Image.new("L", thumb.size, 0)
for box in ((225, 555, 260, 650), (480, 555, 520, 650)):
    ImageDraw.Draw(beside).rectangle(box, fill=255)
holes = ImageChops.multiply(light, beside).filter(ImageFilter.MaxFilter(5))
thumb.putalpha(ImageChops.subtract(thumb.getchannel("A"), holes))

# a photocopy, like the photos on the receipts: grey, with the contrast up
def photocopy(img, tone):
    grey = img.convert("L").point(tone)
    return Image.merge("RGBA", (grey, grey, grey, img.getchannel("A")))

# his face light enough for the mustache to stand out when he's thumb-sized
thumb = photocopy(thumb, lambda v: max(0, min(255, round(255 * (max(0, v - 22) / 190) ** 0.72))))
stache = photocopy(stache, lambda v: round(v * 0.45))

pad = EDGE + 3
canvas = Image.new("RGBA", (thumb.width + 2 * pad, thumb.height + 2 * pad), (0, 0, 0, 0))
canvas.alpha_composite(thumb, (pad, pad))
solid = canvas.getchannel("A").point(lambda v: 255 if v > 110 else 0)
edge = solid.filter(ImageFilter.GaussianBlur(EDGE * 0.8)).point(lambda v: max(0, min(255, (v - 22) * 9)))
sticker = Image.new("RGBA", canvas.size, (251, 251, 249, 255))
sticker.putalpha(ImageChops.lighter(edge, solid))
sticker.alpha_composite(canvas)

box = sticker.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
sticker = sticker.crop(box)
scale = HEIGHT / sticker.height
width = round(sticker.width * scale)
sticker.resize((width, HEIGHT), Image.LANCZOS).save(ART / "buddy.webp", quality=88, method=6)

mb = stache.getchannel("A").getbbox()
half = max(PIVOT[0] - mb[0], mb[2] - PIVOT[0]) + 2  # the pivot sits exactly in the middle
mb = (PIVOT[0] - half, mb[1] - 2, PIVOT[0] + half, mb[3] + 2)
m = stache.crop(mb)
m.resize((round(m.width * scale * 1.5), round(m.height * scale * 1.5)), Image.LANCZOS).save(ART / "buddy-mustache.webp", quality=90, method=6)

fx = lambda x: round((x + pad - box[0]) / sticker.width, 4)
fy = lambda y: round((y + pad - box[1]) / sticker.height, 4)
layout = {
    "aspect": round(sticker.width / sticker.height, 4),
    "mouth": {"x": fx(PIVOT[0]), "y": fy(PIVOT[1])},
    "mustache": {
        "left": fx(mb[0]), "top": fy(mb[1]),
        "width": round(m.width / sticker.width, 4), "height": round(m.height / sticker.height, 4),
        "pivotY": round((PIVOT[1] - mb[1]) / m.height, 4),
    },
}
out = ROOT / "src/components/buddy/art.json"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(layout, indent=2) + "\n", encoding="utf8")
print(layout, (width, HEIGHT))
