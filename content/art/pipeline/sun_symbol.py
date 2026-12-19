"""Sun (阳光) currency mark — design "Surya S" (chosen 2026-12-19).
A gold sun disc with 12 saffron rays and the letter S (Baloo 2 ExtraBold outline, OFL, converted to a path).
Used by art.py for ui/sun_mark and ui/sun_coin, and mirrored as a one-colour glyph in apps/lobby/components/SunMark.tsx."""
import math

INK = "#1D2B53"; GOLD = "#FFC93C"; SAF = "#FF9F1C"; SW = 5

# Letter S outline, pre-placed for the 128px icon (centre 64,65, height 46).
S128 = "M61.96 77.84Q65.4 77.84 66.83 76.7Q68.26 75.55 68.26 74.12Q68.26 72.69 67.11 71.87Q65.97 71.05 63.89 70.26L60.89 69.26Q56.74 67.9 53.59 66.29Q50.44 64.68 48.62 62.1Q46.79 59.53 46.79 55.38Q46.79 49.3 51.48 45.65Q56.17 42 64.61 42Q68.76 42 72.01 42.79Q75.27 43.57 77.09 45.18Q78.92 46.79 78.92 49.3Q78.92 51.09 78.06 52.44Q77.2 53.8 75.98 54.73Q74.41 53.73 71.76 52.95Q69.12 52.16 65.97 52.16Q62.82 52.16 61.28 53.09Q59.74 54.02 59.74 55.38Q59.74 56.45 60.74 57.09Q61.75 57.74 63.46 58.31L67.26 59.6Q74.05 61.74 77.63 65.14Q81.21 68.54 81.21 74.19Q81.21 80.35 76.38 84.17Q71.55 88 62.32 88Q57.95 88 54.45 87.03Q50.94 86.07 48.91 84.24Q46.87 82.42 46.87 79.7Q46.87 77.63 48.05 76.2Q49.23 74.77 50.66 73.91Q52.73 75.48 55.59 76.66Q58.46 77.84 61.96 77.84Z"
# One-colour 24px glyph (rays + disc with S knocked out, fill-rule evenodd) — same path as SunMark.tsx.
GLYPH24 = "M10.51 3.53 L12.00 0.00 L13.49 3.53ZM16.93 4.96 L20.49 3.51 L19.04 7.07ZM20.47 10.51 L24.00 12.00 L20.47 13.49ZM19.04 16.93 L20.49 20.49 L16.93 19.04ZM13.49 20.47 L12.00 24.00 L10.51 20.47ZM7.07 19.04 L3.51 20.49 L4.96 16.93ZM3.53 13.49 L0.00 12.00 L3.53 10.51ZM4.96 7.07 L3.51 3.51 L7.07 4.96ZM12 3.7a8.3 8.3 0 1 0 .001 0ZM11.54 15.2Q12.32 15.2 12.64 14.94Q12.96 14.69 12.96 14.36Q12.96 14.04 12.7 13.85Q12.44 13.67 11.98 13.49L11.3 13.26Q10.36 12.96 9.65 12.59Q8.93 12.23 8.52 11.64Q8.11 11.06 8.11 10.12Q8.11 8.75 9.17 7.92Q10.23 7.1 12.14 7.1Q13.08 7.1 13.81 7.28Q14.55 7.46 14.96 7.82Q15.37 8.18 15.37 8.75Q15.37 9.15 15.18 9.46Q14.98 9.77 14.71 9.98Q14.35 9.75 13.75 9.57Q13.16 9.4 12.44 9.4Q11.73 9.4 11.39 9.61Q11.04 9.82 11.04 10.12Q11.04 10.37 11.26 10.51Q11.49 10.66 11.88 10.79L12.74 11.08Q14.27 11.56 15.08 12.33Q15.89 13.1 15.89 14.38Q15.89 15.77 14.8 16.63Q13.71 17.5 11.62 17.5Q10.63 17.5 9.84 17.28Q9.05 17.06 8.59 16.65Q8.13 16.24 8.13 15.62Q8.13 15.15 8.39 14.83Q8.66 14.51 8.98 14.31Q9.45 14.67 10.1 14.94Q10.75 15.2 11.54 15.2Z"


def _pol(cx, cy, r, a):
    a = math.radians(a)
    return cx + r * math.cos(a), cy + r * math.sin(a)


def _rays(cx, cy, n, r1, r2, half, rot=-90):
    out = []
    for i in range(n):
        a = rot + i * 360 / n
        pts = [_pol(cx, cy, r1, a - half), _pol(cx, cy, r2, a), _pol(cx, cy, r1, a + half)]
        out.append("M" + " L".join(f"{x:.2f} {y:.2f}" for x, y in pts) + "Z")
    return " ".join(out)


def _st(fill, sw=SW):
    return f'fill="{fill}" stroke="{INK}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round"'


def icon128():
    """Full-colour mark drawn on a 128x128 canvas."""
    return (f'<path d="{_rays(64, 64, 12, 40, 60, 9)}" {_st(SAF, 4.5)}/>'
            f'<circle cx="64" cy="64" r="42" {_st(GOLD)}/>'
            f'<circle cx="64" cy="64" r="33" fill="none" stroke="{SAF}" stroke-width="4"/>'
            f'<path d="{S128}" fill="{INK}"/>'
            '<ellipse cx="46" cy="42" rx="11" ry="6" fill="#fff" opacity=".45" transform="rotate(-30 46 42)"/>')


def icon(size):
    """The colour mark scaled into a size x size canvas."""
    k = size / 128
    return f'<g transform="scale({k:.4f})">{icon128()}</g>'
