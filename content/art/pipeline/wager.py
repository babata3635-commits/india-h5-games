"""Original vector art for the two Sun prediction games (Patang Hi-Lo, Rickshaw Rally).
Same conventions as art.py: flat shapes, Ink Navy outline, one highlight. Usage: python3 wager.py <out>"""
import json, math, os, random, sys
from chars import INK, head, person

OUT = sys.argv[1]
SW = 5
C = dict(gold="#FFC93C", saffron="#FF9F1C", orange="#F2542D", sky="#7FD1F2", teal="#1FA398", leaf="#5BBA47",
         rose="#E84A7F", purple="#7B4FC9", cream="#FFF4DC", white="#FFFFFF", grey="#9AA5B8", lgrey="#D9DEE8",
         bamboo="#D9A35F", bamboo_d="#A8763C", navy=INK)
items = []


def svg(w, h, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{body}</svg>'


def add(pack, name, w, h, body):
    d = os.path.join(OUT, pack)
    os.makedirs(d, exist_ok=True)
    open(os.path.join(d, name + ".svg"), "w").write(svg(w, h, body))
    items.append(dict(pack=pack, name=name, w=w, h=h))


def st(fill, sw=SW):
    return f'fill="{fill}" stroke="{INK}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round"'


def shine(cx, cy, rx, ry, rot=-30, op=0.42):
    return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="#fff" opacity="{op}" transform="rotate({rot} {cx} {cy})"/>'


def lin(id_, c1, c2, x2=0, y2=1):
    return f'<linearGradient id="{id_}" x1="0" y1="0" x2="{x2}" y2="{y2}"><stop offset="0" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient>'


def star_pts(cx, cy, n, r1, r2, rot=-90):
    pts = []
    for i in range(n * 2):
        r = r1 if i % 2 == 0 else r2
        a = math.radians(rot + i * 180 / n)
        pts.append(f"{cx + r * math.cos(a):.1f},{cy + r * math.sin(a):.1f}")
    return " ".join(pts)


def cloud(x, y, s, op=1.0):
    parts = [(0, 0, 30), (32, -14, 36), (70, -4, 30), (98, 6, 22), (-26, 8, 20)]
    sh = "".join(f'<circle cx="{x + dx * s:.1f}" cy="{y + dy * s:.1f}" r="{r * s + 4:.1f}" fill="{INK}"/>' for dx, dy, r in parts)
    fl = "".join(f'<circle cx="{x + dx * s:.1f}" cy="{y + dy * s:.1f}" r="{r * s:.1f}" fill="#fff"/>' for dx, dy, r in parts)
    base = f'<rect x="{x - 40 * s:.1f}" y="{y + 4 * s:.1f}" width="{150 * s:.1f}" height="{26 * s:.1f}" rx="{13 * s:.1f}" fill="#fff"/>'
    return f'<g opacity="{op}">{sh}<rect x="{x - 44 * s:.1f}" y="{y + 2 * s:.1f}" width="{158 * s:.1f}" height="{32 * s:.1f}" rx="{16 * s:.1f}" fill="{INK}"/>{fl}{base}<ellipse cx="{x + 30 * s:.1f}" cy="{y - 24 * s:.1f}" rx="{16 * s:.1f}" ry="{7 * s:.1f}" fill="#E6F6FD"/></g>'


# =============================================================== Patang Hi-Lo
KITE_SCHEMES = {
    "saffron": ("#FF9F1C", "#F2542D", "#FFC93C"),
    "rose": ("#E84A7F", "#7B4FC9", "#FFC93C"),
    "teal": ("#1FA398", "#2F80ED", "#FFC93C"),
    "leaf": ("#5BBA47", "#1FA398", "#FFF4DC"),
}


def kite(a, b, accent, center=True, w=240, h=300, emblem=""):
    cx, cy = w / 2, 128
    T, R, B, L = (cx, 10), (w - 10, cy), (cx, 250), (10, cy)
    # paper panels: slightly bowed edges
    def panel(p1, p2, fill, bow):
        mx, my = (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2
        nx, ny = mx + (mx - cx) * bow, my + (my - cy) * bow
        return f'<path d="M{cx} {cy} L{p1[0]} {p1[1]} Q{nx:.1f} {ny:.1f} {p2[0]} {p2[1]}Z" fill="{fill}"/>'
    g = [f'<defs>{lin("ka", a, accent, 1, 1)}{lin("kb", b, a, 1, 0)}</defs>']
    # tail (puchhi) behind
    g.append(f'<path d="M{cx} {B[1] - 14} L{cx - 30} {h - 8} Q{cx} {h - 22} {cx + 30} {h - 8}Z" {st(b, 4.5)}/>')
    g.append(f'<path d="M{cx - 18} {h - 14} L{cx - 22} {h - 4} M{cx} {h - 18} L{cx} {h - 6} M{cx + 18} {h - 14} L{cx + 22} {h - 4}" stroke="{INK}" stroke-width="3.5" stroke-linecap="round"/>')
    # outline silhouette
    sil = f'M{T[0]} {T[1]} Q{cx + 62} {58} {R[0]} {R[1]} Q{cx + 58} {196} {B[0]} {B[1]} Q{cx - 58} {196} {L[0]} {L[1]} Q{cx - 62} {58} {T[0]} {T[1]}Z'
    g.append(f'<path d="{sil}" fill="{INK}" stroke="{INK}" stroke-width="12" stroke-linejoin="round"/>')
    g.append(f'<clipPath id="kc"><path d="{sil}"/></clipPath><g clip-path="url(#kc)">')
    g.append(f'<rect x="0" y="0" width="{w}" height="{cy}" fill="url(#ka)"/>')
    g.append(f'<rect x="0" y="{cy}" width="{w}" height="{h}" fill="url(#kb)"/>')
    # contrasting side wedges
    g.append(f'<path d="M{cx} {cy} L{L[0] - 20} {cy - 40} L{L[0] - 20} {cy + 40}Z" fill="{accent}" opacity=".9"/>')
    g.append(f'<path d="M{cx} {cy} L{R[0] + 20} {cy - 40} L{R[0] + 20} {cy + 40}Z" fill="{accent}" opacity=".9"/>')
    # paper seams
    g.append(f'<path d="M{L[0]} {L[1]} L{R[0]} {R[1]}" stroke="{INK}" stroke-width="3" opacity=".35"/>')
    # dotted border motif
    for i in range(1, 9):
        for (p1, p2) in [(T, R), (R, B), (B, L), (L, T)]:
            t = i / 9
            x = p1[0] + (p2[0] - p1[0]) * t
            y = p1[1] + (p2[1] - p1[1]) * t
            x += (cx - x) * 0.12
            y += (cy - y) * 0.12
            g.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="3.2" fill="#fff" opacity=".75"/>')
    # highlight
    g.append(f'<path d="M{cx} {T[1] + 8} Q{cx - 46} 60 {L[0] + 22} {cy - 6} L{cx - 20} {cy - 14}Z" fill="#fff" opacity=".28"/>')
    g.append('</g>')
    g.append(f'<path d="{sil}" fill="none" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>')
    # bamboo spine + bow
    g.append(f'<path d="M{cx} {T[1] + 4} L{cx} {B[1] - 4}" stroke="{INK}" stroke-width="9" stroke-linecap="round"/>'
             f'<path d="M{cx} {T[1] + 4} L{cx} {B[1] - 4}" stroke="{C["bamboo"]}" stroke-width="4.5" stroke-linecap="round"/>')
    g.append(f'<path d="M{L[0] + 4} {cy + 6} Q{cx} {cy - 74} {R[0] - 4} {cy + 6}" fill="none" stroke="{INK}" stroke-width="9" stroke-linecap="round"/>'
             f'<path d="M{L[0] + 4} {cy + 6} Q{cx} {cy - 74} {R[0] - 4} {cy + 6}" fill="none" stroke="{C["bamboo"]}" stroke-width="4.5" stroke-linecap="round"/>')
    if center:
        g.append(f'<circle cx="{cx}" cy="{cy + 6}" r="56" fill="{INK}"/>'
                 f'<circle cx="{cx}" cy="{cy + 2}" r="54" fill="{C["cream"]}" stroke="{INK}" stroke-width="5"/>'
                 f'<circle cx="{cx}" cy="{cy + 2}" r="44" fill="none" stroke="{accent if accent != C["cream"] else a}" stroke-width="5" stroke-dasharray="3 7" stroke-linecap="round"/>'
                 + shine(cx - 24, cy - 26, 14, 6))
    g.append(emblem)
    return "".join(g)


for nm, (a, b, acc) in KITE_SCHEMES.items():
    add("hilo", f"kite_{nm}", 240, 300, kite(a, b, acc))

sun_emblem = (f'<circle cx="120" cy="130" r="56" fill="{INK}"/>'
              f'<circle cx="120" cy="128" r="54" fill="#2C3E73" stroke="{INK}" stroke-width="5"/>'
              f'<polygon points="{star_pts(120, 128, 12, 40, 28)}" fill="{C["saffron"]}" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/>'
              f'<circle cx="120" cy="128" r="25" fill="{C["gold"]}" stroke="{INK}" stroke-width="3.5"/>' + shine(110, 116, 9, 4))
add("hilo", "kite_back", 240, 300, kite("#3B4F8F", "#2C3E73", "#7B4FC9", center=False, emblem=sun_emblem))

# small kite icon for history chips
def mini_kite(a, b):
    return (f'<path d="M32 4 L60 34 L32 64 L4 34Z" {st(a, 4)}/><path d="M32 34 L60 34 L32 64 L4 34Z" fill="{b}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            f'<path d="M32 64 L24 76 h16Z" {st(b, 3)}/>')
add("hilo", "chip_win", 64, 80, mini_kite(C["leaf"], C["teal"]))
add("hilo", "chip_lose", 64, 80, mini_kite(C["lgrey"], C["grey"]))

# arrows for Higher / Lower
add("hilo", "arrow_up", 96, 96,
    f'<path d="M48 10 L86 52 H64 V86 H32 V52 H10Z" fill="{INK}" transform="translate(0 4)"/>'
    f'<path d="M48 10 L86 52 H64 V86 H32 V52 H10Z" {st("#fff", 4)}/>')
add("hilo", "arrow_down", 96, 96,
    f'<path d="M48 86 L86 44 H64 V10 H32 V44 H10Z" fill="{INK}" transform="translate(0 4)"/>'
    f'<path d="M48 86 L86 44 H64 V10 H32 V44 H10Z" {st("#fff", 4)}/>')
# swap icon: kite with circular arrow
add("hilo", "swap", 112, 112,
    f'<path d="M56 14 L88 50 L56 86 L24 50Z" {st(C["sky"], 4.5)}/><path d="M56 50 L88 50 L56 86 L24 50Z" fill="{C["teal"]}" stroke="{INK}" stroke-width="4.5" stroke-linejoin="round"/>'
    f'<path d="M20 86 A44 44 0 0 0 96 92" fill="none" stroke="{INK}" stroke-width="13" stroke-linecap="round"/>'
    f'<path d="M20 86 A44 44 0 0 0 96 92" fill="none" stroke="{C["gold"]}" stroke-width="6" stroke-linecap="round"/>'
    f'<path d="M86 80 L100 94 L84 102" fill="none" stroke="{INK}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>'
    f'<path d="M86 80 L100 94 L84 102" fill="none" stroke="{C["gold"]}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>')
# potli (pouch of suns) for "Collect"
add("hilo", "potli", 128, 128,
    f'<path d="M34 54 Q14 96 34 114 Q64 126 94 114 Q114 96 94 54Z" {st(C["rose"])}/>'
    f'<path d="M30 46 Q64 56 98 46 L92 60 Q64 68 36 60Z" {st("#B8325E", 4)}/>'
    f'<path d="M44 44 Q38 20 52 26 Q58 34 64 30 Q70 34 76 26 Q90 20 84 44" {st(C["rose"], 4.5)}/>'
    f'<path d="M40 82 q24 14 48 0" fill="none" stroke="{C["gold"]}" stroke-width="5" stroke-linecap="round"/>'
    f'<circle cx="64" cy="94" r="15" {st(C["gold"], 4)}/><polygon points="{star_pts(64, 94, 8, 10, 5)}" fill="{C["saffron"]}"/>'
    + shine(48, 72, 10, 5))
# charkhi (spool) used in title
def charkhi(cx, cy, s=1.0):
    r = lambda v: v * s
    return (f'<g transform="translate({cx} {cy}) scale({s})">'
            f'<rect x="-34" y="-30" width="68" height="60" rx="10" {st(C["bamboo"], 4.5)}/>'
            f'<rect x="-28" y="-22" width="56" height="44" rx="6" fill="{C["rose"]}" stroke="{INK}" stroke-width="3.5"/>'
            + "".join(f'<path d="M-28 {y} H28" stroke="#fff" stroke-width="2.5" opacity=".7"/>' for y in range(-16, 20, 6))
            + f'<rect x="-5" y="30" width="10" height="34" rx="4" {st(C["bamboo_d"], 4)}/>'
            f'<rect x="-5" y="-64" width="10" height="34" rx="4" {st(C["bamboo_d"], 4)}/></g>')

add("hilo", "charkhi", 120, 160, charkhi(60, 80))

# kite flyer kid on the roof (original character "Pinky")
FLYER = dict(skin="#B9784A", skinl="#D9A06E", skind="#94592F", hair="#2B2238", cap="#7B4FC9", capd="#5A35A0",
             shirt="#FFC93C", shirtl="#FFE07A", shirtd="#E0A520", stripe="#E84A7F", shorts="#1FA398", shortsd="#16807A",
             shoe="#E84A7F", shoed="#B8325E")
def spool_prop(hand):
    x, y = hand
    return charkhi(x - 4, y + 4, 0.42)
# 前手举高牵线，后手在腰前拿线轴（线轴单独画在最上层）
from chars import limb_pts, rot


def flyer(name, o, lean, legF, legB, armF, armB, tilt=0, dy=0):
    hip = (80, 134)
    hx, hy = hip[0], hip[1] + dy
    sh = rot(hx + 2, hy - 38, lean, hx, hy)
    _, _, hand, _ = limb_pts(sh[0], sh[1], armB[0], armB[1], 19, 18)
    def pinch(h):
        return ''  # 风筝线在游戏里按风筝位置实时画
    body = person(o, dict(lean=lean, legF=legF, legB=legB, armF=armF, armB=armB, tilt=tilt, dy=dy, prop=pinch, prop_under=True),
                  W=170, H=210, hip=hip)
    add("hilo", name, 170, 210, body + charkhi(hand[0] + 4, hand[1] + 6, 0.42))


flyer("flyer_0", FLYER, -6, (18, 6), (-14, 4), (118, -14), (40, -90), tilt=-14)
flyer("flyer_1", FLYER, -10, (22, 10), (-18, 6), (126, -8), (46, -96), tilt=-20, dy=-2)
flyer("flyer_cheer", FLYER, 0, (16, 4), (-16, 4), (128, 20), (30, -100), tilt=-8, dy=-10)
flyer("flyer_sad", dict(FLYER, face="sad"), 12, (8, 4), (-8, 4), (60, -30), (10, -40), tilt=16)

# ---- Hi-Lo background: festival sky + rooftops
random.seed(7)
def bg_hilo():
    W, H = 720, 1280
    g = [f'<defs>{lin("sky", "#5CB8EC", "#FFE1A1")}<radialGradient id="sun"><stop offset="0" stop-color="#FFF6C8"/><stop offset=".35" stop-color="#FFE38A" stop-opacity=".8"/><stop offset="1" stop-color="#FFD36B" stop-opacity="0"/></radialGradient>'
         f'{lin("far", "#C9A3D9", "#E7B8C8")}{lin("mid", "#F4A261", "#E76F51")}</defs>']
    g.append(f'<rect width="{W}" height="{H}" fill="url(#sky)"/>')
    g.append(f'<circle cx="560" cy="250" r="210" fill="url(#sun)"/><circle cx="560" cy="250" r="62" fill="#FFF1B0" stroke="#FFD36B" stroke-width="6"/>')
    for x, y, s in [(110, 170, 1.0), (430, 420, .8), (620, 640, .65), (60, 560, .7), (300, 90, .55)]:
        g.append(cloud(x, y, s, .95))
    # distant kites with strings
    pals = [("#E84A7F", "#7B4FC9"), ("#FF9F1C", "#F2542D"), ("#1FA398", "#2F80ED"), ("#5BBA47", "#FFC93C"), ("#7B4FC9", "#E84A7F")]
    for i, (x, y, s) in enumerate([(90, 330, .9), (250, 230, .6), (650, 470, .7), (520, 120, .5), (180, 700, .55), (690, 860, .45), (40, 900, .5)]):
        a, b = pals[i % len(pals)]
        rot = random.uniform(-20, 20)
        g.append(f'<path d="M{x} {y + 22 * s} Q{x + 40} {y + 260} {x + (90 if x < 360 else -90)} {H - 300}" fill="none" stroke="#fff" stroke-width="1.6" opacity=".55"/>')
        g.append(f'<g transform="translate({x} {y}) rotate({rot:.0f}) scale({s})"><path d="M0 -26 L24 0 L0 26 L-24 0Z" fill="{a}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
                 f'<path d="M0 0 L24 0 L0 26 L-24 0Z" fill="{b}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/><path d="M0 26 l-7 11 h14Z" fill="{b}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/></g>')
    # far skyline
    y0 = 960
    x = -20
    far = []
    while x < W:
        w = random.randint(50, 110); h = random.randint(60, 170)
        far.append(f'<rect x="{x}" y="{y0 - h}" width="{w}" height="{h + 400}" fill="url(#far)"/>')
        if random.random() < .35:
            far.append(f'<path d="M{x + w / 2 - 24} {y0 - h} q24 -46 48 0Z" fill="url(#far)"/><rect x="{x + w / 2 - 2}" y="{y0 - h - 60}" width="4" height="20" fill="#C9A3D9"/>')
        x += w - 4
    g.append(f'<g opacity=".85">{"".join(far)}</g>')
    # mid houses: colourful with windows, water tanks
    cols = ["#FF9F1C", "#E84A7F", "#7FD1F2", "#FFC93C", "#5BBA47", "#C98BD9"]
    x = -10
    y1 = 1030
    while x < W:
        w = random.randint(110, 170); h = random.randint(120, 220); col = random.choice(cols)
        g.append(f'<rect x="{x}" y="{y1 - h}" width="{w}" height="{h + 300}" {st(col, 5)}/>')
        g.append(f'<rect x="{x - 6}" y="{y1 - h - 10}" width="{w + 12}" height="16" rx="4" {st("#FFF4DC", 4)}/>')
        for wy in range(y1 - h + 30, y1 + 200, 70):
            for wx in range(x + 18, x + w - 30, 46):
                g.append(f'<rect x="{wx}" y="{wy}" width="26" height="34" rx="12" fill="#2C3E73" stroke="{INK}" stroke-width="3.5"/><path d="M{wx} {wy + 14} h26" stroke="#FFC93C" stroke-width="3" opacity=".7"/>')
        if random.random() < .6:
            tx = x + random.randint(16, w - 60)
            g.append(f'<rect x="{tx}" y="{y1 - h - 52}" width="44" height="40" rx="8" {st("#2C3E73", 4)}/><rect x="{tx + 4}" y="{y1 - h - 60}" width="36" height="12" rx="4" {st("#3B4F8F", 3.5)}/>'
                     f'<path d="M{tx + 6} {y1 - h - 12} v-6 M{tx + 38} {y1 - h - 12} v-6" stroke="{INK}" stroke-width="4"/>')
        x += w + random.randint(-4, 10)
    # bunting across
    for i in range(14):
        bx = i * 54 + 8
        by = 900 + 18 * math.sin(i / 13 * math.pi)
        g.append(f'<path d="M{bx} {by} l22 34 l22 -34Z" fill="{cols[i % len(cols)]}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>')
    g.append(f'<path d="M0 902 Q360 940 720 902" fill="none" stroke="{INK}" stroke-width="3"/>')
    return "".join(g)
add("hilo_bg", "bg_sky", 720, 1280, bg_hilo())

def roof():
    W, H = 720, 300
    g = [f'<defs>{lin("rf", "#E9D3B4", "#C9A981")}</defs>']
    g.append(f'<rect x="0" y="70" width="{W}" height="{H}" fill="url(#rf)" stroke="{INK}" stroke-width="5"/>')
    # parapet with jali pattern
    g.append(f'<rect x="-10" y="40" width="{W + 20}" height="40" {st("#F4E3C8", 5)}/>')
    for x in range(10, W, 48):
        g.append(f'<rect x="{x}" y="48" width="30" height="24" rx="12" fill="#C9A981" stroke="{INK}" stroke-width="3"/>')
    g.append(f'<rect x="-10" y="30" width="{W + 20}" height="16" rx="6" {st("#FFF4DC", 4)}/>')
    # tiles
    for y in range(110, H, 44):
        g.append(f'<path d="M0 {y} H{W}" stroke="#B89468" stroke-width="3"/>')
    # potted tulsi + marigold strings
    g.append(f'<path d="M600 120 h70 l-10 70 h-50Z" {st("#E76F51", 4.5)}/><path d="M618 120 q-10 -50 18 -60 q22 20 8 60" fill="#5BBA47" stroke="{INK}" stroke-width="4"/>'
             f'<path d="M640 120 q20 -44 36 -40 q4 26 -20 40" fill="#3F8F30" stroke="{INK}" stroke-width="4"/>')
    for i in range(9):
        g.append(f'<circle cx="{40 + i * 22}" cy="{40 + 10 * math.sin(i / 8 * math.pi)}" r="9" fill="{C["saffron"] if i % 2 else C["gold"]}" stroke="{INK}" stroke-width="3"/>')
    return "".join(g)
add("hilo_bg", "roof", 720, 300, roof())

# =============================================================== Rickshaw Rally
AUTO_SCHEMES = [
    ("chhotu", "#2E9E4F", "#FFC93C", "#1F2C55"),   # classic green/yellow
    ("bijli", "#FFC93C", "#2B2B3A", "#1F2C55"),    # yellow/black
    ("toofan", "#2F80ED", "#FFFFFF", "#1F2C55"),   # blue/white
    ("rani", "#E84A7F", "#7B4FC9", "#1F2C55"),     # pink/purple
]
DRIVERS = [
    dict(skin="#A86A3E", skinl="#CF915F", skind="#83502B", hair="#231B2E", cap="#FF9F1C", capd="#F2542D"),
    dict(skin="#C68A5A", skinl="#E0AC7E", skind="#9C653A", hair="#1E1A26", cap=None),
    dict(skin="#8E5A35", skinl="#B47C51", skind="#6E4226", hair="#2B2238", cap="#FFFFFF", capd="#D9DEE8"),
    dict(skin="#B9784A", skinl="#D9A06E", skind="#94592F", hair="#3A1F2B", cap=None),
]


def auto(body, trim, dark, drv, num):
    """Side view, facing right. 300x200. Wheels are separate frames (rear at 78,164 front at 238,164, r=26)."""
    g = [f'<defs>{lin("bd", body, trim, 0, 1)}<linearGradient id="skinG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{drv["skinl"]}"/><stop offset="1" stop-color="{drv["skin"]}"/></linearGradient>{lin("cv", dark, "#2C3E73")}</defs>']
    g.append(f'<ellipse cx="156" cy="190" rx="130" ry="9" fill="{INK}" opacity=".2"/>')
    # wheel arches (dark)
    g.append(f'<circle cx="78" cy="164" r="32" fill="{INK}"/><circle cx="238" cy="164" r="30" fill="{INK}"/>')
    # rear passenger body
    g.append(f'<path d="M22 150 Q18 96 52 84 L176 82 L186 150 Q120 162 22 150Z" {st("url(#bd)")}/>')
    # front nose
    g.append(f'<path d="M176 82 Q226 70 262 96 Q284 118 282 150 L186 152Z" {st(body)}/>')
    g.append(f'<path d="M190 120 Q236 108 276 128" fill="none" stroke="{trim}" stroke-width="9"/>')
    # trim stripe
    g.append(f'<path d="M24 128 Q100 136 184 128" fill="none" stroke="{trim}" stroke-width="12"/><path d="M24 128 Q100 136 184 128" fill="none" stroke="{INK}" stroke-width="2" opacity=".25"/>')
    # canopy
    g.append(f'<path d="M30 92 Q22 34 74 24 L186 20 Q222 22 234 56 L238 90 L208 90 Q206 58 186 52 L60 54 Q48 62 50 92Z" {st("url(#cv)")}/>')
    g.append(f'<path d="M72 30 L184 26" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".3"/>')
    # windscreen
    g.append(f'<path d="M210 86 L216 46 Q228 58 232 86Z" fill="#BFE8F8" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>')
    # driver
    g.append(f'<g transform="translate(176 60) scale(.8)">{head(0, 0, 4, dict(drv, face="happy"))}</g>')
    g.append(f'<path d="M190 98 L214 92" stroke="{INK}" stroke-width="7" stroke-linecap="round"/><circle cx="216" cy="92" r="5" fill="#9AA5B8" stroke="{INK}" stroke-width="3"/>')
    # passenger opening dark
    g.append(f'<path d="M56 92 Q58 60 70 58 L150 58 Q156 70 158 92Z" fill="#141c38" opacity=".55"/>')
    # number roundel
    g.append(f'<circle cx="104" cy="114" r="24" fill="#fff" stroke="{INK}" stroke-width="5"/>')  # 车号在游戏里用文字画
    # headlight, mirror, bumper
    g.append(f'<circle cx="270" cy="104" r="10" fill="#FFF6C8" stroke="{INK}" stroke-width="4"/>'
             f'<rect x="196" y="146" width="92" height="12" rx="6" {st("#9AA5B8", 4)}/>'
             f'<rect x="14" y="140" width="24" height="16" rx="5" {st("#F2542D", 4)}/>')
    g.append(shine(80, 104, 24, 6, -4, .35))
    return "".join(g)


for i, (nm, body, trim, dark) in enumerate(AUTO_SCHEMES):
    add("rally", f"auto_{i}", 300, 200, auto(body, trim, dark, DRIVERS[i], i + 1))

add("rally", "wheel", 64, 64,
    f'<circle cx="32" cy="32" r="28" fill="#2B2B3A" stroke="{INK}" stroke-width="5"/><circle cx="32" cy="32" r="14" fill="#C9CFDB" stroke="{INK}" stroke-width="4"/>'
    + "".join(f'<path d="M32 32 L{32 + 13 * math.cos(math.radians(a)):.1f} {32 + 13 * math.sin(math.radians(a)):.1f}" stroke="{INK}" stroke-width="3"/>' for a in range(0, 360, 72))
    + f'<circle cx="32" cy="32" r="4" fill="{INK}"/>')
# driver portrait badges for the betting list
for i, (nm, body, trim, dark) in enumerate(AUTO_SCHEMES):
    add("rally", f"badge_{i}", 112, 112,
        f'<defs><linearGradient id="skinG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{DRIVERS[i]["skinl"]}"/><stop offset="1" stop-color="{DRIVERS[i]["skin"]}"/></linearGradient></defs>'
        f'<circle cx="56" cy="58" r="50" fill="{INK}"/><circle cx="56" cy="54" r="50" {st(body)}/>'
        f'<path d="M14 80 Q56 104 98 80 L92 92 Q56 116 20 92Z" fill="{trim}" opacity=".9"/>'
        f'<g transform="translate(48 58) scale(1.05)">{head(0, 0, 0, dict(DRIVERS[i], face="happy"))}</g>'
        f'<circle cx="92" cy="22" r="17" fill="#fff" stroke="{INK}" stroke-width="4"/>')

add("rally", "flag", 96, 96,
    f'<rect x="14" y="8" width="8" height="84" rx="3" {st("#9AA5B8", 4)}/>'
    f'<path d="M22 12 Q48 4 86 14 L86 54 Q52 46 22 54Z" fill="#fff" stroke="{INK}" stroke-width="4.5" stroke-linejoin="round"/>'
    + "".join(f'<rect x="{22 + c * 16}" y="{13 + r * 14 + (c % 2) * 0}" width="16" height="14" fill="{INK}"/>' for r in range(3) for c in range(4) if (r + c) % 2 == 0))
add("rally", "trophy", 128, 128,
    f'<path d="M30 22 h68 v18 q0 38 -34 46 q-34 -8 -34 -46Z" {st(C["gold"])}/>'
    f'<path d="M30 30 q-22 0 -18 18 q4 16 22 18" fill="none" stroke="{INK}" stroke-width="9"/><path d="M30 30 q-22 0 -18 18 q4 16 22 18" fill="none" stroke="{C["gold"]}" stroke-width="4"/>'
    f'<path d="M98 30 q22 0 18 18 q-4 16 -22 18" fill="none" stroke="{INK}" stroke-width="9"/><path d="M98 30 q22 0 18 18 q-4 16 -22 18" fill="none" stroke="{C["gold"]}" stroke-width="4"/>'
    f'<rect x="56" y="86" width="16" height="16" {st(C["saffron"], 4)}/><rect x="38" y="100" width="52" height="18" rx="5" {st(C["saffron"])}/>'
    f'<polygon points="{star_pts(64, 46, 5, 14, 6)}" fill="#fff" opacity=".8"/>' + shine(44, 34, 7, 12, 0))
add("rally", "dust", 64, 48,
    f'<circle cx="20" cy="28" r="14" fill="#E9D3B4"/><circle cx="38" cy="22" r="16" fill="#F4E3C8"/><circle cx="50" cy="32" r="11" fill="#E9D3B4"/>')
add("rally", "finish", 48, 420,
    "".join(f'<rect x="{c * 24}" y="{r * 24}" width="24" height="24" fill="{INK if (r + c) % 2 else "#fff"}"/>' for r in range(18) for c in range(2)))
add("rally", "ticket", 128, 128,
    f'<path d="M14 30 h100 v18 a12 12 0 0 0 0 32 v18 h-100 v-18 a12 12 0 0 0 0 -32Z" {st(C["cream"])}/>'
    f'<path d="M44 34 v60" stroke="{C["saffron"]}" stroke-width="4" stroke-dasharray="6 6"/>'
    f'<circle cx="80" cy="64" r="16" {st(C["gold"], 4)}/><polygon points="{star_pts(80, 64, 8, 10, 5)}" fill="{C["saffron"]}"/>')

# ---- Rally backgrounds (all tile horizontally at 1024)
random.seed(11)
def rally_sky():
    W, H = 720, 1280
    g = [f'<defs>{lin("s", "#8FD8F5", "#FFE7B5")}</defs><rect width="{W}" height="{H}" fill="url(#s)"/>']
    g.append(f'<circle cx="600" cy="170" r="54" fill="#FFF1B0" stroke="#FFD36B" stroke-width="6"/>')
    for x, y, s in [(110, 150, .9), (420, 240, .7), (250, 360, .5), (640, 400, .6)]:
        g.append(cloud(x, y, s))
    return "".join(g)
add("rally_bg", "bg_sky", 720, 1280, rally_sky())

def rally_far():
    W, H = 1024, 260
    g = []
    x = 0
    cols = ["#F6B7A0", "#E8C4E8", "#B8D8F0", "#F7D99A", "#C7E3B0"]
    while x < W:
        w = random.randint(70, 140); h = random.randint(110, 230)
        if x + w > W: w = W - x
        col = random.choice(cols)
        g.append(f'<rect x="{x}" y="{H - h}" width="{w}" height="{h}" fill="{col}" stroke="{INK}" stroke-width="4" opacity=".95"/>')
        for wy in range(H - h + 22, H - 20, 44):
            for wx in range(x + 14, x + w - 22, 34):
                g.append(f'<rect x="{wx}" y="{wy}" width="18" height="22" rx="8" fill="#6A78A8" opacity=".55"/>')
        if random.random() < .25 and w > 90:
            g.append(f'<path d="M{x + w / 2 - 30} {H - h} q30 -56 60 0Z" fill="{col}" stroke="{INK}" stroke-width="4"/>')
        x += w
    return "".join(g)
add("rally_bg", "far", 1024, 260, rally_far())

def rally_near():
    W, H = 1024, 230
    g = []
    awn = ["#E84A7F", "#1FA398", "#FF9F1C", "#7B4FC9", "#2F80ED", "#5BBA47"]
    x = 0
    i = 0
    while x < W:
        w = 170 if x + 170 <= W else W - x
        c = awn[i % len(awn)]
        g.append(f'<rect x="{x}" y="40" width="{w}" height="{H - 40}" fill="#FFF4DC" stroke="{INK}" stroke-width="5"/>')
        g.append(f'<rect x="{x + 16}" y="104" width="{w - 32}" height="{H - 104}" fill="#3B4F8F" stroke="{INK}" stroke-width="4"/>')
        # shop goods
        for k in range(4):
            g.append(f'<circle cx="{x + 34 + k * 34}" cy="{H - 30}" r="13" fill="{awn[(i + k + 2) % len(awn)]}" stroke="{INK}" stroke-width="3"/>')
        # awning stripes
        for k in range(0, w, 28):
            g.append(f'<path d="M{x + k} 70 h28 v26 q-14 12 -28 0Z" fill="{c if (k // 28) % 2 == 0 else "#fff"}" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/>')
        g.append(f'<rect x="{x + 20}" y="46" width="{w - 40}" height="22" rx="6" fill="{c}" stroke="{INK}" stroke-width="3.5"/>')
        x += w
        i += 1
    # crowd heads in front
    skins = ["#A86A3E", "#C68A5A", "#8E5A35", "#B9784A", "#D9A06E"]
    shirts = ["#FF9F1C", "#1FA398", "#E84A7F", "#7FD1F2", "#FFC93C", "#7B4FC9", "#5BBA47"]
    for k in range(30):
        cx = k * 34 + 17
        cy = H - 6 + random.randint(-6, 4)
        g.append(f'<path d="M{cx - 18} {H + 4} q0 -30 18 -30 q18 0 18 30Z" fill="{random.choice(shirts)}" stroke="{INK}" stroke-width="3.5"/>'
                 f'<circle cx="{cx}" cy="{cy - 38}" r="13" fill="{random.choice(skins)}" stroke="{INK}" stroke-width="3.5"/>'
                 f'<path d="M{cx - 13} {cy - 40} q2 -14 13 -14 q12 0 13 14 q-6 -6 -13 -6 q-8 0 -13 6Z" fill="#231B2E"/>')
        if k % 5 == 2:
            g.append(f'<path d="M{cx + 10} {cy - 30} L{cx + 22} {cy - 64}" stroke="{INK}" stroke-width="4"/><path d="M{cx + 22} {cy - 64} l18 4 l-14 12Z" fill="{random.choice(shirts)}" stroke="{INK}" stroke-width="3"/>')
    return "".join(g)
add("rally_bg", "near", 1024, 230, rally_near())

def rally_road():
    W, H = 1024, 340
    g = [f'<defs>{lin("r", "#6B7389", "#4E566B")}</defs>']
    g.append(f'<rect x="0" y="0" width="{W}" height="26" fill="#C9CFDB"/><rect x="0" y="22" width="{W}" height="10" fill="#9AA5B8"/>')
    for x in range(0, W, 64):
        g.append(f'<rect x="{x}" y="0" width="32" height="22" fill="#F2542D"/>')
    g.append(f'<rect x="0" y="32" width="{W}" height="{H - 32}" fill="url(#r)"/>')
    for ly in [104, 176, 248]:
        for x in range(0, W, 128):
            g.append(f'<rect x="{x + 20}" y="{ly}" width="72" height="8" rx="4" fill="#fff" opacity=".75"/>')
    # tar patches
    for _ in range(14):
        x, y = random.randint(0, W - 40), random.randint(40, H - 20)
        g.append(f'<ellipse cx="{x}" cy="{y}" rx="{random.randint(12, 30)}" ry="{random.randint(3, 6)}" fill="#434A5C" opacity=".6"/>')
    g.append(f'<rect x="0" y="{H - 12}" width="{W}" height="12" fill="#C9CFDB"/>')
    return "".join(g)
add("rally_bg", "road", 1024, 340, rally_road())

json.dump(items, open(os.path.join(OUT, "manifest.json"), "w"), indent=1)
print("wager art:", len(items))
