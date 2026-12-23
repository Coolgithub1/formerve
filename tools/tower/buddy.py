"""Makes the small stickers of the two thumbs who sit on the quiz's buttons.

  python tools/tower/buddy.py

Reads public/tower/thumb.png and mustache.png (same canvas), clears the bits of old background left
between his arms and coat, adds a white cut-out edge, like a sticker, and writes
public/tower/buddy.webp, buddy-mustache.webp and src/components/buddy/art.json (where the mustache goes).
Then the same for the lady, from lady.png and lady-mouth.png: lady-buddy.webp, lady-buddy-mouth.webp, lady.json.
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


def cut_out(figure):
    """A sticker of `figure`: a white cut-out edge around it. Returns it full size, and its place."""
    canvas = Image.new("RGBA", (figure.width + 2 * pad, figure.height + 2 * pad), (0, 0, 0, 0))
    canvas.alpha_composite(figure, (pad, pad))
    solid = canvas.getchannel("A").point(lambda v: 255 if v > 110 else 0)
    edge = solid.filter(ImageFilter.GaussianBlur(EDGE * 0.8)).point(lambda v: max(0, min(255, (v - 22) * 9)))
    out = Image.new("RGBA", canvas.size, (251, 251, 249, 255))
    out.putalpha(ImageChops.lighter(edge, solid))
    out.alpha_composite(canvas)
    place = out.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    return out.crop(place), place


sticker, box = cut_out(thumb)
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

# the lady: the same, with her open mouth as the moving layer
lady = photocopy(Image.open(ART / "lady.png").convert("RGBA"), lambda v: max(0, min(255, round(255 * (max(0, v - 18) / 212) ** 0.86))))
lips = photocopy(Image.open(ART / "lady-mouth.png").convert("RGBA"), lambda v: max(0, min(255, round(255 * (max(0, v - 18) / 212) ** 0.86))))
sticker, box = cut_out(lady)
scale = HEIGHT / sticker.height
width = round(sticker.width * scale)
sticker.resize((width, HEIGHT), Image.LANCZOS).save(ART / "lady-buddy.webp", quality=88, method=6)
lb = lips.getchannel("A").getbbox()
m = lips.crop(lb)
m.resize((round(m.width * scale * 1.5), round(m.height * scale * 1.5)), Image.LANCZOS).save(ART / "lady-buddy-mouth.webp", quality=90, method=6)
layout = {
    "aspect": round(sticker.width / sticker.height, 4),
    "mouth": {"x": fx((lb[0] + lb[2]) / 2), "y": fy((lb[1] + lb[3]) / 2)},
    "lips": {
        "left": fx(lb[0]), "top": fy(lb[1]),
        "width": round(m.width / sticker.width, 4), "height": round(m.height / sticker.height, 4),
    },
}
out.with_name("lady.json").write_text(json.dumps(layout, indent=2) + "\n", encoding="utf8")
print(layout, (width, HEIGHT))
