"""Original vector art for Mithai Box (mines) and Gulal Drop (drop). Same conventions as wager.py:
flat shapes, Ink Navy outline, one highlight. Usage: python3 wager2.py <out>"""
import json, math, os, random, sys

INK = "#1D2B53"
OUT = sys.argv[1]
SW = 5
random.seed(24)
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


def shine(cx, cy, rx, ry, rot=-30, op=0.45):
    return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="#fff" opacity="{op}" transform="rotate({rot} {cx} {cy})"/>'


def lin(id_, c1, c2, x2=0, y2=1):
    return f'<linearGradient id="{id_}" x1="0" y1="0" x2="{x2}" y2="{y2}"><stop offset="0" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient>'


def star(cx, cy, r1, r2, n=4, fill="#fff", op=1):
    pts = []
    for i in range(n * 2):
        r = r1 if i % 2 == 0 else r2
        a = math.radians(-90 + i * 180 / n)
        pts.append(f"{cx + r * math.cos(a):.1f},{cy + r * math.sin(a):.1f}")
    return f'<polygon points="{" ".join(pts)}" fill="{fill}" opacity="{op}"/>'


# ------------------------------------------------------------------ Mithai Box
T = 132  # tile size


def lid():
    g = [f'<defs>{lin("l", "#FF7EB6", "#E84A7F")}</defs>']
    g.append(f'<rect x="8" y="14" width="{T - 16}" height="{T - 22}" rx="20" fill="#9C2B58" stroke="{INK}" stroke-width="{SW}"/>')
    g.append(f'<rect x="8" y="6" width="{T - 16}" height="{T - 22}" rx="20" fill="url(#l)" stroke="{INK}" stroke-width="{SW}"/>')
    # ribbon
    g.append(f'<rect x="{T / 2 - 11}" y="8" width="22" height="{T - 26}" fill="#FFC93C"/><rect x="10" y="{T / 2 - 16}" width="{T - 20}" height="22" fill="#FFC93C"/>')
    g.append(f'<path d="M{T / 2} {T / 2 - 6} c-30 -34 -44 -4 -4 4 c-40 8 -26 38 4 4 c30 34 44 4 4 -4 c40 -8 26 -38 -4 -4Z" {st("#FFE08A", 4)}/>')
    g.append(f'<circle cx="{T / 2}" cy="{T / 2 - 5}" r="9" {st("#FF9F1C", 4)}/>')
    g.append(shine(34, 28, 16, 6, -30, .5))
    for x, y in [(28, 96), (104, 30), (100, 98)]:
        g.append(star(x, y, 6, 2.2, 4, "#fff", .8))
    return "".join(g)


def cell():
    return (f'<rect x="8" y="8" width="{T - 16}" height="{T - 16}" rx="20" fill="#FFF4DC" stroke="{INK}" stroke-width="{SW}"/>'
            f'<rect x="18" y="18" width="{T - 36}" height="{T - 36}" rx="14" fill="none" stroke="#F1D9A8" stroke-width="3" stroke-dasharray="6 7"/>')


def paper(c="#fff", cx=T / 2, cy=86, r=40):
    # fluted paper cup seen from the front
    pts = []
    for i in range(13):
        x = cx - r + i * (2 * r / 12)
        pts.append(f"{x:.1f},{cy + (8 if i % 2 else 0):.1f}")
    return f'<polygon points="{cx - r + 8},{cy + 26} {" ".join(pts)} {cx + r - 8},{cy + 26}" {st(c, 4)}/>'


def laddu(gold=False):
    a, b = ("#FFE27A", "#FFB300") if gold else ("#FFB347", "#F2842D")
    g = [f'<defs><radialGradient id="b" cx=".38" cy=".32"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></radialGradient></defs>']
    g.append(paper("#FFF4DC" if not gold else "#FFF1B0"))
    g.append(f'<circle cx="{T / 2}" cy="62" r="38" fill="url(#b)" stroke="{INK}" stroke-width="{SW}"/>')
    random.seed(3)
    for _ in range(16):
        an = random.uniform(0, 6.28); rr = random.uniform(4, 30)
        g.append(f'<circle cx="{T / 2 + rr * math.cos(an):.1f}" cy="{62 + rr * math.sin(an):.1f}" r="3.2" fill="{"#FFF6C8" if gold else "#FFD79A"}" opacity=".9"/>')
    g.append(f'<path d="M{T / 2 - 7} 36 q7 -10 14 0 q-7 8 -14 0Z" {st("#5BBA47", 3)}/>')
    g.append(shine(52, 44, 12, 5))
    if gold:
        for x, y, r in [(24, 30, 11), (108, 40, 9), (104, 96, 7), (26, 92, 6)]:
            g.append(star(x, y, r, r * .35, 4, "#fff"))
    return "".join(g)


def barfi():
    g = [paper()]
    g.append(f'<path d="M{T / 2} 22 L108 60 L{T / 2} 98 L24 60Z" {st("#F7E7C6")}/>')
    g.append(f'<path d="M24 60 L{T / 2} 98 L108 60 l0 10 L{T / 2} 108 L24 70Z" {st("#E2C795")}/>')
    g.append(f'<path d="M{T / 2} 30 L96 60 L{T / 2} 88 L36 60Z" fill="#E9EEF5" opacity=".9"/>')
    g.append(f'<ellipse cx="{T / 2}" cy="58" rx="9" ry="6" {st("#5BBA47", 3)}/>')
    g.append(shine(52, 46, 12, 4, -24, .7))
    return "".join(g)


def jalebi():
    g = [paper()]
    pts = []
    for i in range(0, 121):
        a = i / 120 * math.pi * 5.2
        r = 6 + i / 120 * 32
        pts.append(f"{T / 2 + r * math.cos(a):.1f},{60 + r * math.sin(a) * .82:.1f}")
    d = "M" + " L".join(pts)
    g.append(f'<path d="{d}" fill="none" stroke="{INK}" stroke-width="19" stroke-linecap="round" stroke-linejoin="round"/>')
    g.append(f'<path d="{d}" fill="none" stroke="#FF9F1C" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>')
    g.append(f'<path d="{d}" fill="none" stroke="#FFD27A" stroke-width="3" stroke-linecap="round" opacity=".8" transform="translate(-2 -2)"/>')
    return "".join(g)


def jamun():
    g = [f'<defs><radialGradient id="j" cx=".38" cy=".3"><stop offset="0" stop-color="#B5653A"/><stop offset="1" stop-color="#6E2F1A"/></radialGradient></defs>']
    g.append(f'<path d="M20 62 h92 q0 46 -46 46 q-46 0 -46 -46Z" {st("#7FD1F2")}/><path d="M30 74 q36 14 72 0" fill="none" stroke="#fff" stroke-width="4" opacity=".6"/>')
    g.append(f'<ellipse cx="{T / 2}" cy="62" rx="46" ry="12" {st("#FFD27A", 4)}/>')
    for cx, cy, r in [(48, 50, 22), (84, 50, 22), (66, 40, 22)]:
        g.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#j)" stroke="{INK}" stroke-width="4.5"/>' + shine(cx - 7, cy - 9, 7, 3))
    return "".join(g)


def chili(big=True):
    g = [f'<defs>{lin("c", "#FF5A3C", "#C81E2B")}</defs>']
    # flames behind
    g.append(f'<path d="M{T / 2} 6 q26 26 22 46 q22 -10 16 -34 q30 36 6 76 q-14 26 -44 26 q-30 0 -44 -26 q-22 -38 4 -70 q-4 22 14 30 q-4 -24 26 -48Z" {st("#FFC93C", 4)}/>')
    g.append(f'<path d="M{T / 2} 44 q14 16 12 30 q14 -4 10 -18 q14 22 2 40 q-8 14 -24 14 q-16 0 -24 -14 q-10 -18 2 -36 q0 12 8 16 q-2 -14 14 -32Z" fill="#FF9F1C"/>')
    # chili body
    g.append(f'<path d="M40 52 q28 -14 54 4 q10 34 -20 58 q-10 8 -22 6 q16 -14 8 -26 q-28 -8 -20 -42Z" fill="url(#c)" stroke="{INK}" stroke-width="{SW}" stroke-linejoin="round"/>')
    g.append(f'<path d="M54 48 q6 -18 22 -22 q4 8 -4 16 q10 -2 16 6 q-18 6 -34 0Z" {st("#5BBA47", 4)}/>')
    # face
    g.append(f'<path d="M52 66 l14 6 M90 66 l-14 6" stroke="{INK}" stroke-width="5" stroke-linecap="round"/>')
    g.append(f'<circle cx="60" cy="78" r="5" fill="{INK}"/><circle cx="82" cy="78" r="5" fill="{INK}"/>')
    g.append(f'<path d="M62 94 q9 -8 18 0" fill="none" stroke="{INK}" stroke-width="4.5" stroke-linecap="round"/>')
    g.append(shine(50, 60, 8, 3, -40, .5))
    return "".join(g)


def chili_icon():
    return (f'<defs>{lin("c", "#FF5A3C", "#C81E2B")}</defs>'
            f'<path d="M14 22 q18 -10 34 2 q6 22 -14 38 q-8 6 -16 4 q12 -10 6 -18 q-18 -4 -10 -26Z" fill="url(#c)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            f'<path d="M22 20 q4 -12 14 -14 q2 6 -2 10 q6 -2 10 4 q-12 4 -22 0Z" {st("#5BBA47", 3.5)}/>' + shine(22, 28, 5, 2, -40, .5))


def halwai():
    """Sweet-shop keeper bust for the idle screen / posters (220x240)."""
    g = []
    g.append(f'<path d="M30 240 q0 -84 80 -84 q80 0 80 84Z" {st("#FFF4DC")}/>')
    g.append(f'<path d="M92 160 l18 30 l18 -30" fill="none" stroke="{INK}" stroke-width="4"/>')
    g.append(f'<circle cx="110" cy="104" r="58" {st("#C98A5A")}/>')
    g.append(f'<circle cx="54" cy="108" r="11" {st("#C98A5A", 4)}/><circle cx="166" cy="108" r="11" {st("#C98A5A", 4)}/>')
    # cap
    g.append(f'<path d="M56 78 q54 -64 108 0 q-54 -18 -108 0Z" {st("#fff")}/><path d="M56 78 q54 -18 108 0 l-2 14 q-52 -16 -104 0Z" {st("#E84A7F", 4)}/>')
    # moustache + smile
    g.append(f'<path d="M110 120 q-22 -12 -40 6 q22 8 40 -2 q18 10 40 2 q-18 -18 -40 -6Z" {st("#2B2238", 4)}/>')
    g.append(f'<path d="M92 136 q18 16 36 0" fill="#fff" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>')
    g.append(f'<circle cx="88" cy="98" r="6.5" fill="{INK}"/><circle cx="132" cy="98" r="6.5" fill="{INK}"/><circle cx="90" cy="96" r="2" fill="#fff"/><circle cx="134" cy="96" r="2" fill="#fff"/>')
    g.append(f'<path d="M76 84 q12 -8 22 0 M122 84 q12 -8 22 0" fill="none" stroke="{INK}" stroke-width="4.5" stroke-linecap="round"/>')
    g.append(f'<circle cx="72" cy="118" r="9" fill="#F2842D" opacity=".35"/><circle cx="148" cy="118" r="9" fill="#F2842D" opacity=".35"/>')
    return "".join(g)


def bg_mines():
    W, H = 720, 1280
    g = [f'<defs>{lin("w", "#5B2A86", "#C2417A")}{lin("ct", "#8A4B2A", "#5E2F18")}<radialGradient id="gl"><stop offset="0" stop-color="#FFE9A8" stop-opacity=".55"/><stop offset="1" stop-color="#FFE9A8" stop-opacity="0"/></radialGradient></defs>']
    g.append(f'<rect width="{W}" height="{H}" fill="url(#w)"/>')
    # wall pattern: paisley-free simple diamonds
    for y in range(40, 1000, 90):
        for x in range(-20 + (45 if (y // 90) % 2 else 0), W + 40, 90):
            g.append(f'<path d="M{x} {y - 16} l12 16 l-12 16 l-12 -16Z" fill="#fff" opacity=".06"/>')
    # glow
    g.append(f'<circle cx="360" cy="520" r="420" fill="url(#gl)"/>')
    # shelves with jars
    for sy in (250, 400):
        g.append(f'<rect x="-10" y="{sy}" width="{W + 20}" height="20" {st("#8A4B2A", 4)}/><rect x="-10" y="{sy + 20}" width="{W + 20}" height="8" fill="#000" opacity=".18"/>')
        x = 20
        while x < W - 60:
            w = random.choice([70, 84, 96]); h = random.choice([78, 96, 110])
            col = random.choice(["#FFB347", "#FFE08A", "#F7E7C6", "#E84A7F", "#7FD1F2", "#B5653A"])
            g.append(f'<rect x="{x}" y="{sy - h}" width="{w}" height="{h}" rx="16" fill="#E9F6FF" opacity=".28" stroke="{INK}" stroke-width="4"/>')
            for _ in range(7):
                cx = x + random.randint(14, w - 14); cy = sy - random.randint(12, int(h * .6))
                g.append(f'<circle cx="{cx}" cy="{cy}" r="11" fill="{col}" stroke="{INK}" stroke-width="3"/>')
            g.append(f'<rect x="{x + 8}" y="{sy - h - 12}" width="{w - 16}" height="16" rx="6" {st("#FFC93C", 4)}/>')
            g.append(f'<path d="M{x + 10} {sy - h + 16} v{h - 34}" stroke="#fff" stroke-width="5" opacity=".45" stroke-linecap="round"/>')
            x += w + random.randint(18, 40)
    # marigold garlands on top
    for k in range(3):
        y0 = 26 + k * 34
        for i in range(27):
            x = i * 28 - 6
            y = y0 + 46 * math.sin(i / 26 * math.pi) * (1 - k * .25)
            g.append(f'<circle cx="{x}" cy="{y:.0f}" r="14" fill="{"#FF9F1C" if (i + k) % 2 else "#FFC93C"}" stroke="{INK}" stroke-width="3"/>')
    # hanging lamps
    for x in (120, 600):
        g.append(f'<path d="M{x} 0 v150" stroke="{INK}" stroke-width="4"/><path d="M{x - 34} 190 q34 -70 68 0Z" {st("#FFC93C")}/><circle cx="{x}" cy="196" r="12" {st("#FFF6C8", 4)}/>')
    # counter
    g.append(f'<rect x="-10" y="1010" width="{W + 20}" height="290" fill="url(#ct)" stroke="{INK}" stroke-width="{SW}"/>')
    g.append(f'<rect x="-10" y="990" width="{W + 20}" height="34" rx="10" {st("#F4D9A0")}/>')
    for x in range(30, W, 115):
        g.append(f'<rect x="{x}" y="1060" width="80" height="180" rx="12" fill="#000" opacity=".12"/>')
    return "".join(g)


add("mines", "lid", T, T, lid())
add("mines", "cell", T, T, cell())
add("mines", "sweet_0", T, T, laddu())
add("mines", "sweet_1", T, T, barfi())
add("mines", "sweet_2", T, T, jalebi())
add("mines", "sweet_3", T, T, jamun())
add("mines", "sweet_gold", T, T, laddu(True))
add("mines", "chili", T, T, chili())
add("mines", "chili_icon", 64, 72, chili_icon())
add("mines", "halwai", 220, 240, halwai())
add("mines_bg", "bg", 720, 1280, bg_mines())

# ------------------------------------------------------------------ Gulal Drop
BALLS = [("#FF7EB6", "#E84A7F"), ("#FFE27A", "#FFB300"), ("#6FE0D2", "#1FA398"), ("#B79AF0", "#7B4FC9")]


def ball(a, b, gold=False):
    g = [f'<defs><radialGradient id="b" cx=".36" cy=".3"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></radialGradient></defs>']
    g.append(f'<circle cx="26" cy="26" r="21" fill="url(#b)" stroke="{INK}" stroke-width="4.5"/>')
    if gold:
        g.append(star(26, 27, 13, 5.5, 5, "#fff", .95))
    g.append(shine(19, 17, 7, 3.2))
    return "".join(g)


def peg():
    return (f'<defs><radialGradient id="p" cx=".36" cy=".3"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#FFE08A"/></radialGradient></defs>'
            f'<circle cx="15" cy="15" r="11" fill="url(#p)" stroke="{INK}" stroke-width="4"/>')


def pot():
    # white (tintable) clay pot seen from the front, 60x64
    return (f'<path d="M10 16 h40 q-2 6 2 10 q10 12 4 24 q-6 10 -26 10 q-20 0 -26 -10 q-6 -12 4 -24 q4 -4 2 -10Z" {st("#fff", 4)}/>'
            f'<rect x="6" y="8" width="48" height="11" rx="5.5" {st("#fff", 4)}/>'
            f'<path d="M12 38 q18 8 36 0" fill="none" stroke="{INK}" stroke-width="3" opacity=".35"/>'
            + shine(18, 32, 5, 9, 10, .0))


def splat():
    random.seed(11)
    g = []
    for i in range(12):
        a = i / 12 * 6.283 + random.uniform(-.2, .2); r = random.uniform(34, 56)
        g.append(f'<circle cx="{64 + r * math.cos(a):.1f}" cy="{64 + r * math.sin(a):.1f}" r="{random.uniform(5, 11):.1f}" fill="#fff"/>')
    pts = []
    for i in range(24):
        a = i / 24 * 6.283; r = 40 if i % 2 else 26
        pts.append(f"{64 + r * math.cos(a):.1f},{64 + r * math.sin(a):.1f}")
    g.append(f'<polygon points="{" ".join(pts)}" fill="#fff" stroke="#fff" stroke-width="12" stroke-linejoin="round"/>')
    return "".join(g)


def pichkari():
    # brass water gun pointing down, 150x170
    g = [f'<defs>{lin("br", "#FFE08A", "#F2A22D", 1, 0)}</defs>']
    g.append(f'<rect x="52" y="6" width="46" height="26" rx="8" {st("#E84A7F")}/>')
    g.append(f'<rect x="66" y="26" width="18" height="30" {st("#FFF4DC", 4)}/>')
    g.append(f'<rect x="40" y="50" width="70" height="78" rx="16" fill="url(#br)" stroke="{INK}" stroke-width="{SW}"/>')
    g.append(f'<rect x="40" y="66" width="70" height="12" fill="#E84A7F" stroke="{INK}" stroke-width="3.5"/><rect x="40" y="100" width="70" height="12" fill="#1FA398" stroke="{INK}" stroke-width="3.5"/>')
    g.append(f'<path d="M58 128 h34 l-8 30 h-18Z" {st("#F2A22D")}/>')
    g.append(shine(54, 88, 5, 22, 0, .5))
    return "".join(g)


def bg_drop():
    W, H = 720, 1280
    g = [f'<defs>{lin("s", "#4FB7F0", "#FFD9EC")}<filter id="bl"><feGaussianBlur stdDeviation="26"/></filter></defs>']
    g.append(f'<rect width="{W}" height="{H}" fill="url(#s)"/>')
    cols = ["#FF7EB6", "#FFD34D", "#6FE0D2", "#B79AF0", "#FF9F1C", "#8BE06F"]
    random.seed(8)
    puffs = []
    for i in range(26):
        x = random.randint(-40, W + 40); y = random.choice([random.randint(-20, 330), random.randint(900, 1300)])
        puffs.append(f'<circle cx="{x}" cy="{y}" r="{random.randint(60, 140)}" fill="{cols[i % 6]}" opacity="{random.uniform(.35, .6):.2f}"/>')
    g.append(f'<g filter="url(#bl)">{"".join(puffs)}</g>')
    # speckles
    for i in range(120):
        x = random.randint(0, W); y = random.choice([random.randint(0, 380), random.randint(880, H)])
        g.append(f'<circle cx="{x}" cy="{y}" r="{random.uniform(2, 6):.1f}" fill="{cols[i % 6]}" opacity=".8"/>')
    # rooftops silhouettes at the bottom
    x = -10
    while x < W:
        w = random.randint(90, 150); h = random.randint(90, 170)
        col = random.choice(["#FFB347", "#F08CB5", "#8ED8F0", "#FFE08A", "#B79AF0"])
        g.append(f'<rect x="{x}" y="{H - h}" width="{w}" height="{h + 10}" {st(col, 5)}/><rect x="{x - 5}" y="{H - h - 10}" width="{w + 10}" height="14" rx="4" {st("#FFF4DC", 4)}/>')
        for wx in range(x + 16, x + w - 28, 42):
            g.append(f'<rect x="{wx}" y="{H - h + 26}" width="24" height="32" rx="11" fill="#2C3E73" stroke="{INK}" stroke-width="3.5"/>')
        x += w + random.randint(-4, 8)
    # bunting
    for i in range(14):
        bx = i * 54 + 8; by = 60 + 22 * math.sin(i / 13 * math.pi)
        g.append(f'<path d="M{bx} {by:.0f} l22 34 l22 -34Z" fill="{cols[i % 6]}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>')
    g.append(f'<path d="M0 62 Q360 106 720 62" fill="none" stroke="{INK}" stroke-width="3"/>')
    return "".join(g)


for i, (a, b) in enumerate(BALLS):
    add("drop", f"ball_{i}", 52, 52, ball(a, b))
add("drop", "ball_gold", 52, 52, ball("#FFF6C8", "#FFB300", True))
add("drop", "peg", 30, 30, peg())
add("drop", "pot", 60, 64, pot())
add("drop", "splat", 128, 128, splat())
add("drop", "pichkari", 150, 170, pichkari())
add("drop_bg", "bg", 720, 1280, bg_drop())

json.dump(items, open(os.path.join(OUT, "manifest.json"), "w"), indent=1)
print("wager2 art:", len(items))
