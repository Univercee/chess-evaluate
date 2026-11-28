"""
Builds the Checkblade logo files (brand/logo/*.svg) from code, so they can be regenerated exactly:
the mark (a knight cut by a diagonal blade stroke, its halves shifted along the cut, as in the
site's iaido effect) and the wordmark, with its letters turned into outlines (Tektur, OFL), so the
files don't depend on installed fonts.

    python brand/tools/make_logo.py
"""
import math
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "logo"

# Colors (see brand/tokens.json)
INK = "#0B0F17"
PAPER = "#EEE7D7"
BLADE = "#F4F8FF"
GLOW = "#5CC8FF"
STEEL = "#1A5F91"

# The knight, facing left, in a 100 × 100 box: angular, cut from paper
KNIGHT = "M30 88 L74 88 L72 78 L66 74 L68 57 L74 49 L76 37 L72 25 L62 15 L58 6 L52 13 L46 11 L36 21 L24 37 L17 47 L21 54 L30 52 L38 45 L45 45 L40 56 L32 66 L28 76 Z"
EYE = "M43 25 L49 23 L47 29 Z"
BASE = "M22 90 L78 90 L80 96 L20 96 Z"

# The cut: a straight stroke through the neck, rising to the right
CUT_A = (4.0, 78.0)
CUT_B = (96.0, 28.0)
SLIDE = 3.6  # each half slides along the cut, in box units
GAP = 2.0  # and apart across it


def cut_frame():
    dx, dy = CUT_B[0] - CUT_A[0], CUT_B[1] - CUT_A[1]
    length = math.hypot(dx, dy)
    ux, uy = dx / length, dy / length
    return (ux, uy), (-uy, ux)


def half_plane(sign):
    """A big polygon covering one side of the cut (clip path)"""
    (ux, uy), (nx, ny) = cut_frame()
    far = 400
    a = (CUT_A[0] - ux * far, CUT_A[1] - uy * far)
    b = (CUT_B[0] + ux * far, CUT_B[1] + uy * far)
    c = (b[0] + nx * far * sign, b[1] + ny * far * sign)
    d = (a[0] + nx * far * sign, a[1] + ny * far * sign)
    return " ".join(f"{x:.2f},{y:.2f}" for x, y in (a, b, c, d))


def mark_group(fill, blade=True, prefix="m", blade_color=BLADE, glow_color=GLOW, stroke=1.3, glow=True):
    """The knight in two shifted halves, and the blade along the cut"""
    (ux, uy), (nx, ny) = cut_frame()
    parts = []
    for sign in (1, -1):
        tx = sign * (ux * SLIDE + nx * GAP)
        ty = sign * (uy * SLIDE + ny * GAP)
        parts.append(
            f'<g clip-path="url(#{prefix}-half{"p" if sign > 0 else "n"})" transform="translate({tx:.2f} {ty:.2f})">'
            f'<path d="{KNIGHT} {EYE}" fill="{fill}" fill-rule="evenodd"/><path d="{BASE}" fill="{fill}"/></g>'
        )
    defs = (
        f'<clipPath id="{prefix}-halfp"><polygon points="{half_plane(1)}"/></clipPath>'
        f'<clipPath id="{prefix}-halfn"><polygon points="{half_plane(-1)}"/></clipPath>'
    )
    stroke = ""
    if blade:
        line = f'x1="{CUT_A[0]}" y1="{CUT_A[1]}" x2="{CUT_B[0]}" y2="{CUT_B[1]}"'
        halo = ""
        if glow:
            defs += (
                f'<filter id="{prefix}-glow" x="-20%" y="-20%" width="140%" height="140%">'
                f'<feGaussianBlur stdDeviation="1.6"/></filter>'
            )
            halo = f'<line {line} stroke="{glow_color}" stroke-width="3.2" stroke-linecap="round" filter="url(#{prefix}-glow)" opacity="0.9"/>'
        stroke = halo + f'<line {line} stroke="{blade_color}" stroke-width="{stroke}" stroke-linecap="round"/>'
    return defs, "".join(parts) + stroke


def wordmark_paths(text, size, weight=700, width=100):
    """The text as SVG paths (Tektur), and its advance width"""
    font = TTFont(ROOT / "fonts" / "Tektur.ttf")
    font = instantiateVariableFont(font, {"wght": weight, "wdth": width})
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    scale = size / font["head"].unitsPerEm
    x = 0.0
    paths = []
    for ch in text:
        name = cmap[ord(ch)]
        pen = SVGPathPen(glyphs)
        # Font units are y-up: flip, and put the baseline at y = size
        glyphs[name].draw(TransformPen(pen, (scale, 0, 0, -scale, x, size)))
        paths.append(pen.getCommands())
        x += glyphs[name].width * scale
    return " ".join(paths), x


def svg(width, height, body, defs="", background=None):
    bg = f'<rect width="{width}" height="{height}" fill="{background}"/>' if background else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}">'
        f"<defs>{defs}</defs>{bg}{body}</svg>\n"
    )


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    files = {}

    # Mark: on dark (paper knight), on light (ink knight), one color (no glow)
    defs, body = mark_group(PAPER)
    files["mark-dark.svg"] = svg(112, 112, f'<g transform="translate(6 6)">{body}</g>', defs)
    # On light backgrounds the blade is steel blue: a pale glow would vanish on paper
    defs, body = mark_group(INK, prefix="l", blade_color=STEEL, glow=False, stroke=2.2)
    files["mark-light.svg"] = svg(112, 112, f'<g transform="translate(6 6)">{body}</g>', defs)
    defs, body = mark_group("#000000", blade=False, prefix="o")
    files["mark-mono.svg"] = svg(112, 112, f'<g transform="translate(6 6)">{body}</g>', defs)

    # App icon: the mark on ink, rounded square (also the source of the favicons)
    defs, body = mark_group(PAPER, prefix="i")
    files["app-icon.svg"] = svg(
        120, 120, f'<rect width="120" height="120" rx="26" fill="{INK}"/><g transform="translate(12 10) scale(0.96)">{body}</g>', defs
    )

    # Wordmark: CHECK in paper, BLADE in the blade's light
    check, check_w = wordmark_paths("CHECK", 64)
    blade, blade_w = wordmark_paths("BLADE", 64)
    gap = 6
    total = check_w + gap + blade_w
    word = (
        f'<path d="{check}" fill="{PAPER}"/>'
        f'<g transform="translate({check_w + gap:.1f} 0)"><path d="{blade}" fill="{BLADE}"/></g>'
    )
    files["wordmark-dark.svg"] = svg(round(total), 80, word)
    word_light = word.replace(PAPER, INK).replace(BLADE, STEEL)
    files["wordmark-light.svg"] = svg(round(total), 80, word_light)

    # Horizontal lockup: mark + wordmark, on dark and on light
    for theme, fill, words in (("dark", PAPER, word), ("light", INK, word_light)):
        light = theme == "light"
        defs, body = mark_group(fill, prefix=f"h{theme}", blade_color=STEEL if light else BLADE, glow=not light, stroke=2.2 if light else 1.3)
        width = 112 + 20 + round(total)
        files[f"lockup-{theme}.svg"] = svg(
            width,
            112,
            f'<g transform="translate(6 6)">{body}</g><g transform="translate(132 18)">{words}</g>',
            defs,
        )

    # Favicon: the knight filling the square (no plinth), a thick cut without glow, readable at 16 px
    defs, body = mark_group(PAPER, prefix="f", stroke=4.2, glow=False)
    body = body.replace(f'<path d="{BASE}" fill="{PAPER}"/>', "")
    files["favicon.svg"] = svg(
        100, 100, f'<rect width="100" height="100" rx="18" fill="{INK}"/><g transform="translate(-6 4) scale(1.12)">{body}</g>', defs
    )

    for name, content in files.items():
        (OUT / name).write_text(content, encoding="utf-8")
        print("wrote", name)


if __name__ == "__main__":
    main()
