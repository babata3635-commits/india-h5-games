"""Builds content/art/fonts/SunMark.woff2: a one-glyph font that draws the Sun currency mark
("Surya S", see sun_symbol.py) at U+2600 (☀). Put "Sun Mark" first in a font stack and every
plain ☀ in canvas/HTML text turns into the mark. Needs: pip install fonttools brotli skia-pathops.
The S outline comes from Baloo 2 ExtraBold (OFL-1.1), so this font is also OFL-1.1."""
import math, os, sys
import pathops
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.fontBuilder import FontBuilder

ROOT = os.path.join(os.path.dirname(__file__), "..")
UPM, K, BASE = 1000, 34.0, -130  # 24-unit design box -> 816 font units, sitting 130 below baseline
ADV = int(24 * K + 80)


def T(x, y):  # design (y down, 0..24) -> font units (y up)
    return (x * K + 40, (24 - y) * K + BASE)


def circle(pen, cx, cy, r):
    c = 0.5523 * r
    pts = [(cx, cy - r), (cx + r, cy), (cx, cy + r), (cx - r, cy)]
    ctl = [((cx + c, cy - r), (cx + r, cy - c)), ((cx + r, cy + c), (cx + c, cy + r)),
           ((cx - c, cy + r), (cx - r, cy + c)), ((cx - r, cy - c), (cx - c, cy - r))]
    pen.moveTo(T(*pts[0]))
    for i in range(4):
        pen.curveTo(T(*ctl[i][0]), T(*ctl[i][1]), T(*pts[(i + 1) % 4]))
    pen.closePath()


def build(out):
    shape = pathops.Path(); pen = shape.getPen()
    for i in range(8):  # rays, same as SunMark.tsx: 8 rays r 8.6..12, half-angle 10°
        a = -90 + i * 45
        p = lambda r, d: (12 + r * math.cos(math.radians(a + d)), 12 + r * math.sin(math.radians(a + d)))
        pen.moveTo(T(*p(8.6, -10))); pen.lineTo(T(*p(12, 0))); pen.lineTo(T(*p(8.6, 10))); pen.closePath()
    circle(pen, 12, 12, 8.3)
    shape.simplify()
    # letter S, height 10.4 centred at (12, 12.3)
    f = instantiateVariableFont(TTFont(os.path.join(ROOT, "fonts/Baloo2-Variable.woff2")), {"wght": 800})
    gs = f.getGlyphSet(); g = gs[f.getBestCmap()[ord("S")]]
    x0, y0, x1, y1 = 40, -18, 521, 625
    s = 10.4 / (y1 - y0)
    dx = 12 - (x1 - x0) * s / 2 - x0 * s; dy = 12.3 + 10.4 / 2 + y0 * s  # design coords (y down)
    S = pathops.Path()
    # font units -> design -> font units
    g.draw(TransformPen(S.getPen(), (s * K, 0, 0, s * K, dx * K + 40, (24 - dy) * K + BASE)))
    res = pathops.op(shape, S, pathops.PathOp.DIFFERENCE)

    cs = T2CharStringPen(ADV, None); res.draw(cs)
    sp = T2CharStringPen(300, None)
    nd = T2CharStringPen(ADV, None)
    fb = FontBuilder(UPM, isTTF=False)
    fb.setupGlyphOrder([".notdef", "space", "sunmark"])
    fb.setupCharacterMap({0x20: "space", 0x2600: "sunmark"})
    fb.setupCFF("SunMark-Regular", {"FullName": "Sun Mark"},
                {".notdef": nd.getCharString(), "space": sp.getCharString(), "sunmark": cs.getCharString()}, {})
    fb.setupHorizontalMetrics({".notdef": (ADV, 0), "space": (300, 0), "sunmark": (ADV, 40)})
    fb.setupHorizontalHeader(ascent=900, descent=-250)
    fb.setupNameTable({"familyName": "Sun Mark", "styleName": "Regular",
                       "copyright": "Sun Mark for khelo24. S outline from Baloo 2 (c) Ek Type, OFL-1.1.",
                       "licenseDescription": "SIL Open Font License 1.1"})
    fb.setupOS2(sTypoAscender=900, sTypoDescender=-250, usWinAscent=900, usWinDescent=250)
    fb.setupPost()
    fb.font.flavor = "woff2"
    fb.save(out)
    print("wrote", out, os.path.getsize(out), "bytes")


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "fonts/SunMark.woff2"))
