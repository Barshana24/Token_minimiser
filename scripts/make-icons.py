"""
Generates the PromptShrink icon set and the Chrome Web Store promo tiles.

Run:  python scripts/make-icons.py

The mark is two chevrons pressing inward on a vertical seam — "squeeze" reads
clearly even at 16px, where any text or fine detail would turn to mud. Drawn at
16x supersample then downscaled with LANCZOS so the diagonals stay clean.
"""

import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICON_DIR = os.path.join(ROOT, "icons")
os.makedirs(ICON_DIR, exist_ok=True)

GREEN_LIGHT = (74, 222, 128)
GREEN_DARK = (23, 133, 82)
INK = (13, 17, 22)
SS = 16  # supersample factor


def rounded_mask(size, radius):
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size[0] - 1, size[1] - 1], radius=radius, fill=255)
    return mask


def diagonal_gradient(size, c0, c1):
    w, h = size
    base = Image.new("RGB", size)
    px = base.load()
    for y in range(h):
        for x in range(w):
            t = (x / max(1, w - 1) * 0.45) + (y / max(1, h - 1) * 0.55)
            px[x, y] = (
                round(c0[0] + (c1[0] - c0[0]) * t),
                round(c0[1] + (c1[1] - c0[1]) * t),
                round(c0[2] + (c1[2] - c0[2]) * t),
            )
    return base


def draw_mark(size):
    """Renders one square icon at the given pixel size."""
    big = size * SS
    tile = diagonal_gradient((big, big), GREEN_LIGHT, GREEN_DARK)
    icon = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    icon.paste(tile, (0, 0), rounded_mask((big, big), radius=int(big * 0.22)))

    draw = ImageDraw.Draw(icon)
    cx = big / 2

    # Small sizes need thinner arms and a wider seam gap, otherwise the chevrons
    # and the seam bleed into one blob at 16px.
    if size <= 20:
        stroke, gap, reach, rise, seam_w, seam_h = 0.095, 0.135, 0.185, 0.175, 0.048, 0.28
    elif size <= 36:
        stroke, gap, reach, rise, seam_w, seam_h = 0.105, 0.115, 0.195, 0.180, 0.050, 0.29
    else:
        stroke, gap, reach, rise, seam_w, seam_h = 0.115, 0.085, 0.200, 0.185, 0.055, 0.30

    stroke = big * stroke
    gap = big * gap             # half-distance from centre to each chevron tip
    reach = big * reach         # horizontal span of each chevron arm
    rise = big * rise           # vertical rise of each arm

    # Left chevron ">" pointing at the seam.
    draw.line(
        [(cx - gap - reach, cx - rise), (cx - gap, cx), (cx - gap - reach, cx + rise)],
        fill=INK, width=int(stroke), joint="curve",
    )
    # Right chevron "<" pointing back at it.
    draw.line(
        [(cx + gap + reach, cx - rise), (cx + gap, cx), (cx + gap + reach, cx + rise)],
        fill=INK, width=int(stroke), joint="curve",
    )
    # The seam they compress against.
    draw.line([(cx, cx - big * seam_h), (cx, cx + big * seam_h)], fill=INK, width=int(big * seam_w))

    return icon.resize((size, size), Image.LANCZOS)


def load_font(size, bold=False):
    candidates = [
        "C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                continue
    return ImageFont.load_default()


def make_promo(width, height, filename, headline, subline, mark_size, layout="side"):
    canvas = Image.new("RGB", (width, height), (15, 17, 21))
    draw = ImageDraw.Draw(canvas)

    # Soft radial-ish glow behind the mark, drawn as concentric translucent rings.
    glow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    if layout == "side":
        gx, gy = int(width * 0.235), height // 2
    else:
        gx, gy = width // 2, int(height * 0.36)
    for i in range(26, 0, -1):
        r = int(mark_size * 0.62 * (i / 8))
        gdraw.ellipse([gx - r, gy - r, gx + r, gy + r], fill=(31, 157, 97, 4))
    canvas = Image.alpha_composite(canvas.convert("RGBA"), glow).convert("RGB")
    draw = ImageDraw.Draw(canvas)

    mark = draw_mark(mark_size)
    canvas.paste(mark, (gx - mark_size // 2, gy - mark_size // 2), mark)

    head_font = load_font(max(15, int(height * 0.115)), bold=True)
    sub_font = load_font(max(11, int(height * 0.066)))

    if layout == "side":
        tx = int(width * 0.40)
        head_box = draw.textbbox((0, 0), headline, font=head_font)
        sub_box = draw.textbbox((0, 0), subline, font=sub_font)
        block_h = (head_box[3] - head_box[1]) + (sub_box[3] - sub_box[1]) + int(height * 0.05)
        ty = (height - block_h) // 2
        draw.text((tx, ty), headline, font=head_font, fill=(236, 239, 243))
        draw.text((tx, ty + (head_box[3] - head_box[1]) + int(height * 0.05)), subline,
                  font=sub_font, fill=(139, 147, 161))
    else:
        for text, font, color, y_ratio in (
            (headline, head_font, (236, 239, 243), 0.66),
            (subline, sub_font, (139, 147, 161), 0.80),
        ):
            box = draw.textbbox((0, 0), text, font=font)
            draw.text(((width - (box[2] - box[0])) // 2, int(height * y_ratio)),
                      text, font=font, fill=color)

    path = os.path.join(ICON_DIR, filename)
    canvas.save(path, "PNG")
    return path


written = []

for size in (16, 32, 48, 128):
    path = os.path.join(ICON_DIR, f"icon{size}.png")
    draw_mark(size).save(path, "PNG")
    written.append(path)

# Chrome Web Store assets. Sizes are fixed by the store and must match exactly.
written.append(make_promo(440, 280, "promo-small-440x280.png",
                          "PromptShrink", "Fewer tokens. Same prompt.",
                          mark_size=118, layout="side"))
written.append(make_promo(1400, 560, "promo-marquee-1400x560.png",
                          "PromptShrink", "Cut 30–50% of the tokens in every prompt you send.",
                          mark_size=250, layout="side"))

for path in written:
    print("wrote", os.path.relpath(path, ROOT))
