"""Lobby key art: card covers (800x600), carousel banners (1600x800, no text), detail posters (720x1280).
Composed from the game sprites' SVG sources (vector, so they stay sharp when scaled) plus painted scenes.
Usage: python3 posters.py <sprite_svg_dir> <out_dir>   (sprite_svg_dir = output of art.py)"""
import json, math, os, random, re, sys

SRC, OUT = sys.argv[1], sys.argv[2]
INK = "#1D2B53"
items = []
_uid = [0]


def sprite(pack, name, x, y, s=1.0, flip=False, rot=0):
    """Embed a sprite SVG at (x,y) top-left, scaled by s. Gradient ids are made unique."""
    raw = open(os.path.join(SRC, pack, name + ".svg")).read()
    w, h = (float(v) for v in re.search(r'width="([\d.]+)" height="([\d.]+)"', raw).groups())
    inner = raw[raw.index(">") + 1: raw.rindex("</svg>")]
    _uid[0] += 1; p = f"u{_uid[0]}_"
    inner = re.sub(r'id="([^"]+)"', lambda m: f'id="{p}{m.group(1)}"', inner)
    inner = re.sub(r'url\(#([^)]+)\)', lambda m: f'url(#{p}{m.group(1)})', inner)
    W, H = w * s, h * s
    tr = []
    if rot: tr.append(f"rotate({rot} {x + W / 2:.1f} {y + H / 2:.1f})")
    if flip: tr.append(f"translate({2 * x + W:.1f} 0) scale(-1 1)")
    g = f'<g transform="{" ".join(tr)}">' if tr else "<g>"
    return f'{g}<svg x="{x:.1f}" y="{y:.1f}" width="{W:.1f}" height="{H:.1f}" viewBox="0 0 {w:g} {h:g}">{inner}</svg></g>'


def star(cx, cy, n, r1, r2, rot=-90):
    pts = []
    for i in range(n * 2):
        r = r1 if i % 2 == 0 else r2; a = math.radians(rot + i * 180 / n)
        pts.append(f"{cx + r * math.cos(a):.1f},{cy + r * math.sin(a):.1f}")
    return " ".join(pts)


def sparkles(W, H, n, seed, col="#FFE07A", area=None):
    r = random.Random(seed); x0, y0, x1, y1 = area or (0, 0, W, H); out = ""
    for _ in range(n):
        x, y, s = r.uniform(x0, x1), r.uniform(y0, y1), r.uniform(5, 14)
        out += f'<polygon points="{star(x, y, 4, s, s * .28)}" fill="{col}" opacity="{r.uniform(.5, .95):.2f}"/>'
    return out


def rays(cx, cy, R, n, col, op=.12):
    out = ""
    for i in range(n):
        a0 = math.radians(i * 360 / n); a1 = math.radians(i * 360 / n + 360 / n / 2)
        out += f'<path d="M{cx} {cy} L{cx + R * math.cos(a0):.0f} {cy + R * math.sin(a0):.0f} L{cx + R * math.cos(a1):.0f} {cy + R * math.sin(a1):.0f}Z" fill="{col}" opacity="{op}"/>'
    return out


def vignette(W, H, left_dark=False, bottom=.0):
    d = (f'<defs><radialGradient id="vg" cx="50%" cy="45%" r="75%"><stop offset=".55" stop-color="#0f0b15" stop-opacity="0"/>'
         f'<stop offset="1" stop-color="#0f0b15" stop-opacity=".75"/></radialGradient>'
         f'<linearGradient id="lg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0f0b15" stop-opacity=".92"/><stop offset=".45" stop-color="#0f0b15" stop-opacity=".55"/><stop offset=".62" stop-color="#0f0b15" stop-opacity="0"/></linearGradient>'
         f'<linearGradient id="bg2" x1="0" y1="0" x2="0" y2="1"><stop offset="{1 - bottom:.2f}" stop-color="#0f0b15" stop-opacity="0"/><stop offset="1" stop-color="#0f0b15" stop-opacity=".85"/></linearGradient></defs>')
    s = d + f'<rect width="{W}" height="{H}" fill="url(#vg)"/>'
    if left_dark: s += f'<rect width="{W}" height="{H}" fill="url(#lg)"/>'
    if bottom: s += f'<rect width="{W}" height="{H}" fill="url(#bg2)"/>'
    return s


def title(text, cx, cy, size, fill_a="#FFE27A", fill_b="#FF9F1C", sub=None, lines=None):
    """Chunky Baloo 2 logo: ink outline, gold gradient, white inner rim, drop shadow."""
    _uid[0] += 1; gid = f"tg{_uid[0]}"
    defs = (f'<defs><linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{fill_a}"/><stop offset="1" stop-color="{fill_b}"/></linearGradient></defs>')
    rows = lines or [text]; out = defs; lh = size * .92
    y0 = cy - (len(rows) - 1) * lh / 2
    for i, row in enumerate(rows):
        y = y0 + i * lh
        base = f'x="{cx}" y="{y:.0f}" text-anchor="middle" dominant-baseline="middle" font-family="&quot;Baloo 2&quot;" font-weight="800" font-size="{size}" letter-spacing="1"'
        out += (f'<text {base} fill="#0f0b15" opacity=".55" transform="translate(0 {size * .09:.0f})" stroke="#0f0b15" stroke-width="{size * .2:.0f}" stroke-linejoin="round">{row}</text>'
                f'<text {base} fill="none" stroke="{INK}" stroke-width="{size * .2:.0f}" stroke-linejoin="round">{row}</text>'
                f'<text {base} fill="none" stroke="#fff" stroke-width="{size * .07:.0f}" stroke-linejoin="round">{row}</text>'
                f'<text {base} fill="url(#{gid})">{row}</text>')
    if sub:
        sy = y0 + (len(rows) - 1) * lh + size * .78
        out += (f'<rect x="{cx - len(sub) * size * .13:.0f}" y="{sy - size * .2:.0f}" width="{len(sub) * size * .26:.0f}" height="{size * .4:.0f}" rx="{size * .2:.0f}" fill="{INK}"/>'
                f'<text x="{cx}" y="{sy + 1:.0f}" text-anchor="middle" dominant-baseline="middle" font-family="&quot;Baloo 2&quot;" font-weight="700" font-size="{size * .24:.0f}" fill="#FFE27A" letter-spacing="2">{sub}</text>')
    return out


def add(kind, slug, W, H, body):
    d = os.path.join(OUT, kind); os.makedirs(d, exist_ok=True)
    open(os.path.join(d, slug + ".svg"), "w").write(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">{body}</svg>')
    items.append(dict(pack=kind, name=slug, w=W, h=H))


# ------------------------------------------------------------------ scenes
def street_scene(W, H, ground_y, seed=3):
    """Dusky Indian street: gradient sky, sun, string lights, colourful shopfronts, road."""
    r = random.Random(seed)
    s = (f'<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2B1B4F"/><stop offset=".45" stop-color="#B24E8A"/>'
         f'<stop offset=".8" stop-color="#FF9F6B"/><stop offset="1" stop-color="#FFD68A"/></linearGradient></defs>'
         f'<rect width="{W}" height="{H}" fill="url(#sk)"/>')
    s += f'<circle cx="{W * .72:.0f}" cy="{ground_y * .55:.0f}" r="{ground_y * .2:.0f}" fill="#FFD27A" opacity=".9"/><circle cx="{W * .72:.0f}" cy="{ground_y * .55:.0f}" r="{ground_y * .32:.0f}" fill="#FFD27A" opacity=".25"/>'
    x = -20  # far skyline
    while x < W:
        w = r.randint(60, 130); h = r.randint(int(ground_y * .25), int(ground_y * .55))
        s += f'<rect x="{x}" y="{ground_y - h}" width="{w}" height="{h}" fill="#6B3A78" opacity=".8"/>'
        if r.random() < .25:
            s += f'<path d="M{x + w / 2 - 24} {ground_y - h} a24 24 0 0 1 48 0Z" fill="#6B3A78" opacity=".8"/><rect x="{x + w / 2 - 2}" y="{ground_y - h - 40}" width="4" height="18" fill="#6B3A78"/>'
        x += w
    cols = ["#E84A7F", "#1FA398", "#FFC93C", "#7B4FC9", "#FF9F1C", "#5BBA47"]
    x = -30; i = 0
    while x < W:  # near shops
        w = r.randint(150, 210); h = r.randint(int(ground_y * .35), int(ground_y * .5)); c = cols[i % len(cols)]
        top = ground_y - h
        s += (f'<rect x="{x}" y="{top}" width="{w}" height="{h}" fill="{c}" stroke="{INK}" stroke-width="5"/>'
              f'<rect x="{x}" y="{top}" width="{w}" height="{h}" fill="#2B1B4F" opacity=".28"/>')
        for wx in range(x + 22, x + w - 40, 56):
            s += f'<rect x="{wx}" y="{top + 24}" width="34" height="42" rx="17" fill="#FFE7A8" stroke="{INK}" stroke-width="4"/>'
        aw = ["#fff", "#FFC93C", "#E84A7F"][i % 3]
        s += (f'<path d="M{x + 6} {ground_y - h * .42:.0f} h{w - 12} l-14 30 h-{w - 40}Z" fill="{aw}" stroke="{INK}" stroke-width="4"/>'
              + "".join(f'<path d="M{x + 10 + k * 28} {ground_y - h * .42:.0f} h14 l-6 30 h-14Z" fill="{C2}" opacity=".9"/>'
                        for k, C2 in enumerate([cols[(i + 2) % 6]] * int((w - 20) / 28)) if k % 2 == 0)
              + f'<rect x="{x + 30}" y="{ground_y - h * .42 + 34:.0f}" width="{w - 60}" height="{h * .42 - 34:.0f}" fill="#3A2350"/>')
        x += w; i += 1
    # string lights
    for k in range(2):
        y0 = ground_y * (.28 + k * .12)
        s += f'<path d="M0 {y0:.0f} Q{W / 2} {y0 + 60:.0f} {W} {y0:.0f}" fill="none" stroke="{INK}" stroke-width="3"/>'
        for j in range(18):
            t = j / 17; bx = W * t; by = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * (y0 + 60) + t * t * y0
            col = ["#FFE07A", "#FF7A9C", "#7FE3FF", "#B6FF8A"][j % 4]
            s += f'<circle cx="{bx:.0f}" cy="{by + 8:.0f}" r="7" fill="{col}"/><circle cx="{bx:.0f}" cy="{by + 8:.0f}" r="16" fill="{col}" opacity=".25"/>'
    s += (f'<rect y="{ground_y}" width="{W}" height="{H - ground_y}" fill="#4A4560"/><rect y="{ground_y}" width="{W}" height="22" fill="#C9B79C"/>'
          f'<rect y="{ground_y + 22}" width="{W}" height="6" fill="{INK}"/>'
          + "".join(f'<rect x="{k * 220 + 30}" y="{ground_y + (H - ground_y) * .55:.0f}" width="120" height="12" rx="6" fill="#fff" opacity=".6"/>' for k in range(W // 220 + 1)))
    return s


def runner_art(W, H, cx, gy, s):
    """Tinku leaping over a barrier (hero ≈ 330*s px tall), coins arc, dog chasing."""
    out = sprite("runner", "obs_dog_0", cx - 330 * s, gy - 92 * s, s * .9)
    out += sprite("runner", "obs_barrier", cx - 70 * s, gy - 100 * s, s * .9)
    for i in range(7):
        a = math.radians(205 + i * 22)
        out += sprite("ui", "sun_coin", cx + 200 * s * math.cos(a) - 26 * s, gy - 250 * s + 190 * s * math.sin(a) - 26 * s, s * .55)
    out += f'<ellipse cx="{cx}" cy="{gy - 4 * s:.0f}" rx="{70 * s:.0f}" ry="{10 * s:.0f}" fill="#0f0b15" opacity=".35"/>'
    out += sprite("runner", "hero_run_0", cx - 150 * s, gy - 440 * s, s * 1.9, rot=-10)
    out += sprite("runner", "pick_tiffin", cx + 150 * s, gy - 150 * s, s * .75, rot=10)
    return out


def match3_scene(W, H, seed=4):
    r = random.Random(seed)
    s = (f'<defs><radialGradient id="mg" cx="55%" cy="40%" r="80%"><stop offset="0" stop-color="#FF8A5B"/><stop offset=".5" stop-color="#C2367A"/><stop offset="1" stop-color="#2B1240"/></radialGradient></defs>'
         f'<rect width="{W}" height="{H}" fill="url(#mg)"/>')
    s += rays(W * .55, H * .45, max(W, H), 18, "#FFE07A", .08)
    # rangoli-like mandala ring
    cx, cy, R = W * .55, H * .45, min(W, H) * .42
    for k in range(3):
        s += f'<circle cx="{cx:.0f}" cy="{cy:.0f}" r="{R * (1 - k * .18):.0f}" fill="none" stroke="#FFE07A" stroke-opacity="{.25 - k * .05:.2f}" stroke-width="{6 - k}" stroke-dasharray="{4 + k * 6} {10 + k * 4}"/>'
    s += f'<polygon points="{star(cx, cy, 16, R * .92, R * .78)}" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="4"/>'
    return s


def match3_art(cx, cy, s):
    tiles = ["tile_chili", "tile_marigold", "tile_mango", "tile_leaf", "tile_drop", "tile_brinjal"]
    out = ""
    # tilted mini board 4x4
    bw = 4 * 96 * s
    out += (f'<g transform="rotate(-6 {cx:.0f} {cy:.0f})"><rect x="{cx - bw / 2 - 18 * s:.0f}" y="{cy - bw / 2 - 18 * s:.0f}" width="{bw + 36 * s:.0f}" height="{bw + 36 * s:.0f}" rx="{36 * s:.0f}" fill="#FFF4DC" stroke="{INK}" stroke-width="{8 * s:.0f}"/>')
    grid = [[0, 1, 2, 3], [4, 2, 5, 1], [2, 2, 3, 0], [1, 5, 4, 2]]
    for rr in range(4):
        for c in range(4):
            x = cx - bw / 2 + c * 96 * s; y = cy - bw / 2 + rr * 96 * s
            out += f'<rect x="{x + 4 * s:.0f}" y="{y + 4 * s:.0f}" width="{88 * s:.0f}" height="{88 * s:.0f}" rx="{16 * s:.0f}" fill="{["#F3DFB7", "#FFF8E8"][(rr + c) % 2]}"/>'
            out += sprite("match3", tiles[grid[rr][c]], x + 8 * s, y + 8 * s, s * .62)
    out += sprite("match3", "sel_ring", cx - bw / 2 + 96 * s, cy - bw / 2 + 192 * s, s * .75)
    out += "</g>"
    # flying big tiles + sparks
    for name, dx, dy, sc, rot in (("tile_chili", -.95, -.75, 1.25, -25), ("tile_mango", .9, -.8, 1.15, 15), ("tile_marigold", 1.0, .55, 1.3, 10),
                                  ("tile_brinjal", -1.0, .6, 1.1, -12), ("tile_rainbow", .05, -1.05, .95, 0)):
        out += sprite("match3", name, cx + dx * bw * .78 - 64 * s * sc, cy + dy * bw * .72 - 64 * s * sc, s * sc, rot=rot)
    for dx, dy in ((-.55, -.95), (.62, .95), (1.15, -.2)):
        out += sprite("match3", "fx_spark", cx + dx * bw * .7 - 50 * s, cy + dy * bw * .6 - 50 * s, s * .8)
    return out


def cricket_scene(W, H, ground_y):
    s = (f'<defs><linearGradient id="cs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1B1F4F"/><stop offset=".55" stop-color="#3D4FA8"/><stop offset="1" stop-color="#7FB6E8"/></linearGradient>'
         f'<radialGradient id="fl" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFF6C8" stop-opacity=".95"/><stop offset="1" stop-color="#FFF6C8" stop-opacity="0"/></radialGradient></defs>'
         f'<rect width="{W}" height="{H}" fill="url(#cs)"/>')
    # floodlights
    for fx in (W * .12, W * .88):
        s += (f'<path d="M{fx:.0f} {ground_y * .2:.0f} v{ground_y * .5:.0f}" stroke="#2A2F5E" stroke-width="10"/>'
              f'<rect x="{fx - 50:.0f}" y="{ground_y * .12:.0f}" width="100" height="44" rx="6" fill="#E9EDF5" stroke="{INK}" stroke-width="4"/>'
              f'<circle cx="{fx:.0f}" cy="{ground_y * .16:.0f}" r="{W * .14:.0f}" fill="url(#fl)" opacity=".55"/>')
    # stands with crowd
    r = random.Random(9)
    s += f'<path d="M0 {ground_y * .62:.0f} Q{W / 2} {ground_y * .5:.0f} {W} {ground_y * .62:.0f} V{ground_y} H0Z" fill="#2A2F5E"/>'
    for row in range(5):
        y = ground_y * (.62 + row * .07)
        for k in range(int(W / 26)):
            x = k * 26 + (row % 2) * 13
            col = r.choice(["#E84A7F", "#FFC93C", "#1FA398", "#FF9F1C", "#FFFFFF", "#7B4FC9", "#5BBA47"])
            s += f'<circle cx="{x}" cy="{y + math.sin(k) * 3:.0f}" r="8" fill="{col}" opacity=".85"/>'
    for k in range(6):  # flags waving
        fx = W * (.1 + k * .16); fy = ground_y * .58
        s += f'<path d="M{fx:.0f} {fy:.0f} v-60" stroke="#E9EDF5" stroke-width="3"/><path d="M{fx:.0f} {fy - 60:.0f} q20 -8 40 4 q-20 8 -40 18Z" fill="{["#FF9F1C", "#1FA398", "#E84A7F"][k % 3]}" stroke="{INK}" stroke-width="2.5"/>'
    s += (f'<rect y="{ground_y}" width="{W}" height="{H - ground_y}" fill="#5FA84E"/>'
          + "".join(f'<rect x="{k * 160}" y="{ground_y}" width="80" height="{H - ground_y}" fill="#6DB85A"/>' for k in range(W // 160 + 1))
          + f'<path d="M0 {ground_y} H{W}" stroke="#fff" stroke-width="5"/>')
    return s


def cricket_art(cx, gy, s):
    """Batter mid-swing (≈ 360*s px tall), stumps behind, ball flying to the upper right."""
    out = sprite("cricket", "stumps", cx - 250 * s, gy - 190 * s, s * 1.35)
    out += f'<ellipse cx="{cx:.0f}" cy="{gy:.0f}" rx="{150 * s:.0f}" ry="{16 * s:.0f}" fill="#0f0b15" opacity=".3"/>'
    out += sprite("cricket", "bat_swing", cx - 170 * s, gy - 345 * s, s * 1.45)
    bx, by = cx + 190 * s, gy - 210 * s
    out += f'<path d="M{bx:.0f} {by:.0f} L{bx + 170 * s:.0f} {by - 150 * s:.0f}" stroke="#FFF6C8" stroke-width="{16 * s:.0f}" stroke-linecap="round" opacity=".6"/>'
    out += f'<polygon points="{star(bx, by, 10, 50 * s, 22 * s)}" fill="#FFE07A" stroke="{INK}" stroke-width="{4 * s:.0f}" stroke-linejoin="round"/>'
    out += sprite("cricket", "ball", bx + 150 * s, by - 175 * s, s * 1.7)
    out += sprite("cricket", "badge_six", cx + 120 * s, gy - 420 * s, s * .8, rot=12)
    return out


def fox(x, y, s, phase=0):
    """Original fox runner with a teal scarf (for the Sun Runner demo game)."""
    o = f'<g transform="translate({x:.0f} {y:.0f}) scale({s:.3f})">'
    o += f'<ellipse cx="0" cy="118" rx="70" ry="10" fill="#0f0b15" opacity=".3"/>'
    o += (f'<path d="M-50 40 C-110 20 -140 -30 -120 -70 C-100 -40 -70 -20 -40 10Z" fill="#FF8A2A" stroke="{INK}" stroke-width="6" stroke-linejoin="round"/>'
          f'<path d="M-120 -70 C-112 -52 -104 -44 -94 -38 C-104 -52 -110 -62 -120 -70Z" fill="#fff" stroke="{INK}" stroke-width="4"/>')
    for lx, ang, col in ((-26, 40, "#D96A1A"), (24, -30, "#D96A1A"), (-14, -35, "#FF8A2A"), (34, 45, "#FF8A2A")):
        a = math.radians(ang)
        o += (f'<path d="M{lx} 60 l{50 * math.sin(a):.0f} {50 * math.cos(a):.0f}" stroke="{INK}" stroke-width="22" stroke-linecap="round"/>'
              f'<path d="M{lx} 60 l{50 * math.sin(a):.0f} {50 * math.cos(a):.0f}" stroke="{col}" stroke-width="13" stroke-linecap="round"/>'
              f'<circle cx="{lx + 50 * math.sin(a):.0f}" cy="{60 + 50 * math.cos(a):.0f}" r="9" fill="#3A2350" stroke="{INK}" stroke-width="4"/>')
    o += (f'<ellipse cx="0" cy="40" rx="58" ry="40" fill="#FF8A2A" stroke="{INK}" stroke-width="6"/>'
          f'<ellipse cx="14" cy="52" rx="30" ry="22" fill="#FFF4DC"/>'
          f'<path d="M30 -10 C40 -70 110 -70 118 -20 C130 0 120 30 90 32 C60 34 34 20 30 -10Z" fill="#FF8A2A" stroke="{INK}" stroke-width="6" stroke-linejoin="round"/>'
          f'<path d="M48 -44 L40 -96 L78 -62Z M84 -62 L110 -100 L114 -50Z" fill="#FF8A2A" stroke="{INK}" stroke-width="6" stroke-linejoin="round"/>'
          f'<path d="M50 -56 L46 -84 L66 -64Z M92 -62 L106 -86 L108 -58Z" fill="#3A2350"/>'
          f'<path d="M86 4 C100 20 128 14 132 -4 C120 4 104 4 86 4Z" fill="#FFF4DC" stroke="{INK}" stroke-width="4"/>'
          f'<circle cx="133" cy="-6" r="8" fill="{INK}"/>'
          f'<ellipse cx="92" cy="-24" rx="9" ry="12" fill="#fff" stroke="{INK}" stroke-width="3"/><circle cx="95" cy="-22" r="6" fill="{INK}"/><circle cx="97" cy="-25" r="2.2" fill="#fff"/>'
          f'<ellipse cx="74" cy="4" rx="9" ry="5" fill="#F2542D" opacity=".45"/>'
          f'<path d="M20 -6 C50 10 84 14 104 4 L110 22 C80 34 44 30 16 14Z" fill="#1FA398" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
          f'<path d="M24 8 C0 0 -30 -6 -54 6 C-40 18 -16 22 20 20Z" fill="#1FA398" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
          f'<circle cx="60" cy="18" r="9" fill="#FFC93C" stroke="{INK}" stroke-width="3"/>')
    return o + "</g>"


def bazaar_scene(W, H, gy):
    s = street_scene(W, H, gy, seed=8)
    # pots & baskets on the road edge
    for k in range(W // 260 + 1):
        x = k * 260 + 60
        s += (f'<path d="M{x} {gy + 10} q-30 -10 -24 -50 h48 q6 40 -24 50Z" fill="#C65D3B" stroke="{INK}" stroke-width="4"/>'
              f'<rect x="{x - 28}" y="{gy - 46}" width="56" height="10" rx="4" fill="#E07A52" stroke="{INK}" stroke-width="3"/>')
    return s


def sunrunner_art(cx, gy, s):
    out = ""
    for i in range(6):
        out += sprite("ui", "sun", cx + (130 + i * 62) * s, gy - (430 + math.sin(i * .9) * 40) * s, s * .5)
    out += sprite("runner", "obs_crates", cx - 280 * s, gy - 128 * s, s * .9)
    out += fox(cx - 40 * s, gy - 330 * s, s * 1.6)
    return out


# ------------------------------------------------------------------ compose
GAMES = {
    "runner": dict(title="TIFFIN DASH", lines=None, sub="RUN · JUMP · DELIVER", grad=("#FFF3A6", "#FF9F1C")),
    "match3": dict(title="MASALA MATCH", lines=["MASALA", "MATCH"], sub="SWAP · MATCH · WIN", grad=("#FFF3A6", "#FF6FA0")),
    "cricket": dict(title="GULLY SIXES", lines=["GULLY", "SIXES"], sub="TIME IT · SMASH IT", grad=("#FFF3A6", "#4FD1C5")),
    "sun-runner": dict(title="SUN RUNNER", lines=["SUN", "RUNNER"], sub="DASH · HOP · COLLECT", grad=("#FFF3A6", "#FF8A2A")),
}


def scene(slug, W, H, gy):
    if slug == "runner": return street_scene(W, H, gy)
    if slug == "match3": return match3_scene(W, H)
    if slug == "cricket": return cricket_scene(W, H, gy)
    return bazaar_scene(W, H, gy)


def art(slug, cx, cy_or_gy, s):
    if slug == "runner": return runner_art(None, None, cx, cy_or_gy, s)
    if slug == "match3": return match3_art(cx, cy_or_gy, s)
    if slug == "cricket": return cricket_art(cx, cy_or_gy, s)
    return sunrunner_art(cx, cy_or_gy, s)


LAYOUT = {  # (art anchor x, anchor y (ground line, or centre for match3), scale) per format
    "covers": {"runner": (420, 405, .8), "match3": (400, 235, .66), "cricket": (380, 405, .85), "sun-runner": (390, 440, .7)},
    "banners": {"runner": (1110, 690, 1.45), "match3": (1090, 400, 1.25), "cricket": (1060, 700, 1.5), "sun-runner": (1060, 730, 1.3)},
    "posters": {"runner": (390, 720, 1.25), "match3": (360, 380, 1.0), "cricket": (330, 730, 1.3), "sun-runner": (330, 730, 1.25)},
}
GROUND = {"covers": 400, "banners": 690, "posters": 720}

for slug, g in GAMES.items():
    rows = g["lines"] or ["TIFFIN", "DASH"]
    # card cover 800x600: subject centred above, logo in the lower band
    W, H = 800, 600
    x, y, sc = LAYOUT["covers"][slug]
    body = scene(slug, W, H, GROUND["covers"]) + art(slug, x, y, sc)
    body += sparkles(W, H, 14, len(slug) * 7, area=(40, 40, W - 40, 330)) + vignette(W, H, bottom=.35)
    body += title(g["title"], W / 2, 478, 84, *g["grad"], lines=rows)
    add("covers", slug, W, H, body)
    # banner 1600x800: no text; subject in x ≈ 720–1440, left 45% dark
    W, H = 1600, 800
    x, y, sc = LAYOUT["banners"][slug]
    body = scene(slug, W, H, GROUND["banners"]) + art(slug, x, y, sc)
    body += sparkles(W, H, 22, len(slug) * 5, area=(760, 60, 1500, 600)) + vignette(W, H, left_dark=True)
    add("banners", slug, W, H, body)
    # detail poster 720x1280: subject in the top 60%, logo below, bottom 25% covered by lobby UI
    W, H = 720, 1280
    x, y, sc = LAYOUT["posters"][slug]
    body = scene(slug, W, H, GROUND["posters"]) + art(slug, x, y, sc)
    body += sparkles(W, H, 16, len(slug) * 3, area=(30, 60, W - 30, 640)) + vignette(W, H, bottom=.45)
    body += title(g["title"], W / 2, 840, 120, *g["grad"], lines=rows, sub=g["sub"])
    add("posters", slug, W, H, body)

json.dump(items, open(os.path.join(OUT, "manifest.json"), "w"), indent=1)
print(len(items), "key art images")
