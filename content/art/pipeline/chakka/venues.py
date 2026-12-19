"""6 个场地的整屏背景（720×1280）：天空、远景、围栏、透视草地/球道/30 码圈/边界绳。

透视参数必须和 games/chakka/src/scenes/render/projection.ts 的 makeCamera(720,1280) 一致，
边界尺寸和 games/chakka/src/logic/field.ts 的 VENUES 一致（改了那边要重跑这里）。
"""
import math, random

INK = '#1D2B53'
W, H = 720, 1280
CX, HORIZON, FOCAL, BACK, CAMH = W / 2, round(H * 0.25), W * 1.5, 9, 4.4
PITCH_LEN, CENTER_Y, RING = 20.12, 8.84, 27.4
BAT_STUMPS, BOWL_STUMPS, RELEASE = -1.22, 18.9, 17.68

GEOM = {  # square, straight（米）
    'gully': (40, 37), 'maidan': (50, 48), 'rooftop': (37, 35),
    'coastal': (52, 49), 'hill': (55, 52), 'stadium': (59, 56),
}
VENUES = list(GEOM)


def proj(x, y, z=0.0):
    d = max(0.5, y + BACK)
    s = FOCAL / d
    return CX + x * s, HORIZON + (CAMH - z) * s


def pts(seq):
    return ' '.join(f'{x:.1f},{y:.1f}' for x, y in seq)


def bdist(vid, deg, extra=0.0):
    a, b = GEOM[vid]
    a += extra; b += extra
    r = math.radians(deg)
    dx, dy = math.sin(r), math.cos(r)
    A = dx * dx / (a * a) + dy * dy / (b * b)
    B = -2 * dy * CENTER_Y / (b * b)
    C = CENTER_Y * CENTER_Y / (b * b) - 1
    return (-B + math.sqrt(B * B - 4 * A * C)) / (2 * A)


def edge(vid, extra=0.0, z=0.0, step=1.0, lim=118):
    """边界椭圆（往外扩 extra 米、离地 z 米）在镜头前方的投影点，从左到右。"""
    out = []
    deg = -lim
    while deg <= lim + 1e-6:
        r = bdist(vid, deg, extra)
        x, y = math.sin(math.radians(deg)) * r, math.cos(math.radians(deg)) * r
        if y + BACK > 1.2:
            out.append(proj(x, y, z))
        deg += step
    return out


def ground_clip(vid, extra):
    e = edge(vid, extra)
    return pts([(-4000, e[0][1] + 4000)] + e + [(4000, e[-1][1] + 4000)])


def quad(x0, x1, y0, y1, z=0.0):
    return pts([proj(x0, y0, z), proj(x1, y0, z), proj(x1, y1, z), proj(x0, y1, z)])


def lin(gid, stops, x2=0, y2=1):
    s = ''.join(f'<stop offset="{o}" stop-color="{c}"{f" stop-opacity={chr(34)}{a}{chr(34)}" if a is not None else ""}/>' for o, c, a in stops)
    return f'<linearGradient id="{gid}" x1="0" y1="0" x2="{x2}" y2="{y2}">{s}</linearGradient>'


def S(o, c, a=None):
    return (o, c, a)


# ───────────────────────── 通用的远景元素
def cloud(x, y, s, col='#fff', op=.95):
    return (f'<g opacity="{op}"><path d="M{x - 60 * s:.0f} {y:.0f} q0 -{26 * s:.0f} {28 * s:.0f} -{26 * s:.0f} q{8 * s:.0f} -{28 * s:.0f} {40 * s:.0f} -{24 * s:.0f} '
            f'q{22 * s:.0f} -{16 * s:.0f} {44 * s:.0f} {6 * s:.0f} q{30 * s:.0f} 0 {30 * s:.0f} {44 * s:.0f}Z" fill="{col}"/></g>')


def kite(x, y, col, s=1.0, rot=0):
    return (f'<g transform="translate({x} {y}) rotate({rot}) scale({s})"><path d="M0 -22 L18 0 L0 26 L-18 0Z" fill="{col}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            f'<path d="M0 -22 V26 M-18 0 H18" stroke="{INK}" stroke-width="1.6" opacity=".6"/>'
            f'<path d="M0 26 q-8 30 6 60 q10 24 -4 50" stroke="{INK}" stroke-width="1.5" fill="none" opacity=".6"/></g>')


def tree_round(x, base, h, col, dark):
    r = h * .42
    return (f'<rect x="{x - h * .05:.1f}" y="{base - h * .45:.1f}" width="{h * .1:.1f}" height="{h * .45:.1f}" fill="#6B4A32"/>'
            f'<circle cx="{x - r * .55:.1f}" cy="{base - h * .58:.1f}" r="{r * .75:.1f}" fill="{dark}"/>'
            f'<circle cx="{x + r * .5:.1f}" cy="{base - h * .6:.1f}" r="{r * .8:.1f}" fill="{dark}"/>'
            f'<circle cx="{x:.1f}" cy="{base - h * .78:.1f}" r="{r:.1f}" fill="{col}"/>'
            f'<circle cx="{x - r * .35:.1f}" cy="{base - h * .88:.1f}" r="{r * .35:.1f}" fill="#fff" opacity=".12"/>')


def pine(x, base, h, col, dark):
    w = h * .32
    return (f'<rect x="{x - 2.5:.1f}" y="{base - h * .2:.1f}" width="5" height="{h * .2:.1f}" fill="#5A3E2B"/>'
            + ''.join(f'<path d="M{x - w * (1 - i * .22):.1f} {base - h * (.15 + i * .25):.1f} L{x:.1f} {base - h * (.55 + i * .22):.1f} L{x + w * (1 - i * .22):.1f} {base - h * (.15 + i * .25):.1f}Z" fill="{col if i % 2 else dark}"/>' for i in range(3)))


def palm(x, base, h, flip=1):
    top = (x + 26 * flip, base - h)
    g = f'<path d="M{x} {base} q{8 * flip} -{h * .5:.0f} {26 * flip} -{h}" stroke="#7A5A3A" stroke-width="9" fill="none" stroke-linecap="round"/>'
    for a in (-160, -120, -70, -30, 10, 200):
        ax = top[0] + math.cos(math.radians(a)) * 46
        ay = top[1] + math.sin(math.radians(a)) * 22 + 10
        g += f'<path d="M{top[0]:.0f} {top[1]:.0f} q{(ax - top[0]) * .5:.0f} -18 {ax - top[0]:.0f} {ay - top[1]:.0f}" stroke="#2E8B3E" stroke-width="10" fill="none" stroke-linecap="round"/>'
    g += f'<circle cx="{top[0]:.0f}" cy="{top[1] + 6:.0f}" r="6" fill="#6B4A2A"/>'
    return g


def crowd(x0, x1, y0, y1, rows, rnd, cols, size=5.0, op=1.0):
    g = ''
    for r in range(rows):
        y = y0 + (y1 - y0) * r / max(1, rows - 1)
        n = int((x1 - x0) / (size * 2.3))
        for i in range(n):
            x = x0 + (i + rnd.random() * .6) * (x1 - x0) / n
            c = rnd.choice(cols)
            g += f'<circle cx="{x:.1f}" cy="{y + rnd.random() * 2:.1f}" r="{size * (0.85 + rnd.random() * .3):.1f}" fill="{c}" opacity="{op}"/>'
    return g


# ───────────────────────── 地面（草地条纹、球道、圈、绳、围栏）
def ground(vid, o, rnd):
    g = ''
    clip = ground_clip(vid, 3.2)
    defs = f'<clipPath id="gclip"><polygon points="{clip}"/></clipPath>'
    g += f'<g clip-path="url(#gclip)">'
    g += f'<rect x="0" y="{HORIZON - 40}" width="{W}" height="{H}" fill="{o["grassB"]}"/>'
    # 纵向修剪条纹（向消失点收拢）
    lane = o.get('lane', 4.0)
    for k in range(-24, 24):
        if k % 2 == 0:
            g += f'<polygon points="{quad(k * lane - lane / 2, k * lane + lane / 2, -5, 90)}" fill="{o["grassA"]}"/>'
    # 横向条纹（棋盘感），透明度低
    for k in range(0, 18):
        if k % 2 == 0:
            g += f'<polygon points="{quad(-200, 200, -5 + k * 5, k * 5)}" fill="#fff" opacity="{o.get("cross", .05)}"/>'
    if o.get('tiles'):  # 屋顶水泥地砖
        for k in range(-30, 30):
            a, b = proj(k * 1.5, -5), proj(k * 1.5, 90)
            g += f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="{INK}" stroke-width="1.3" opacity=".14"/>'
        for k in range(-3, 60):
            a, b = proj(-200, k * 1.5), proj(200, k * 1.5)
            g += f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="{INK}" stroke-width="{max(.6, 2.2 * 9 / (k * 1.5 + 9)):.2f}" opacity=".14"/>'
    # 随机斑块（土、干草、小石子）
    for _ in range(o.get('patches', 40)):
        x, y = rnd.uniform(-45, 45), rnd.uniform(-3, 60)
        if abs(x) < 3 and y < 22:
            continue
        r = rnd.uniform(.8, 3.2)
        cx, cy = proj(x, y)
        s = FOCAL / (y + BACK)
        g += f'<ellipse cx="{cx:.1f}" cy="{cy:.1f}" rx="{r * s:.1f}" ry="{r * s * .32 * (CAMH / max(1, y + BACK)) * 2:.1f}" fill="{rnd.choice(o["patch"])}" opacity="{rnd.uniform(.25, .55):.2f}"/>'
    # 远处雾气
    g += f'<rect x="0" y="{HORIZON}" width="{W}" height="420" fill="url(#haze)"/>'
    # 30 码圈：白色虚点
    for i in range(0, 360, 4):
        a = math.radians(i)
        x, y = math.sin(a) * RING, CENTER_Y + math.cos(a) * RING
        if y + BACK < 2:
            continue
        px, py = proj(x, y)
        s = FOCAL / (y + BACK)
        g += f'<ellipse cx="{px:.1f}" cy="{py:.1f}" rx="{max(1.4, .2 * s):.1f}" ry="{max(.8, .2 * s * CAMH / (y + BACK)):.1f}" fill="#fff" opacity=".75"/>'
    g += '</g>'
    # 球道
    g += pitch(o, rnd)
    # 边界绳 + 影子
    rope = edge(vid, 0)
    g += f'<polyline points="{pts([(x, y + 3) for x, y in rope])}" fill="none" stroke="{INK}" stroke-width="7" opacity=".25" stroke-linejoin="round"/>'
    g += f'<polyline points="{pts(rope)}" fill="none" stroke="{o["rope"]}" stroke-width="6" stroke-linejoin="round"/>'
    g += f'<polyline points="{pts([(x, y - 1.5) for x, y in rope])}" fill="none" stroke="#fff" stroke-width="2" opacity=".5" stroke-linejoin="round"/>'
    return g, defs


def pitch(o, rnd):
    hw = 1.525
    c = o['pitch']
    g = f'<polygon points="{quad(-hw - .15, hw + .15, -6, BOWL_STUMPS + 2.6)}" fill="{o["pitchEdge"]}"/>'
    g += f'<polygon points="{quad(-hw, hw, -6, BOWL_STUMPS + 2.4)}" fill="{c}"/>'
    # 中间颜色浅、两头踩踏发暗
    g += f'<polygon points="{quad(-hw * .55, hw * .55, 3, 15)}" fill="#fff" opacity=".07"/>'
    for y0 in (-1.5, 16.6):
        for side in (-1, 1):
            x = side * .5
            for _ in range(14):
                px, py = proj(x + rnd.uniform(-.45, .45), y0 + rnd.uniform(0, 2.6))
                s = FOCAL / (y0 + BACK)
                g += f'<ellipse cx="{px:.1f}" cy="{py:.1f}" rx="{.09 * s:.1f}" ry="{.04 * s:.1f}" fill="{o["wear"]}" opacity=".35"/>'
    # 裂纹（干燥场地）
    for _ in range(o.get('cracks', 0)):
        x, y = rnd.uniform(-1.2, 1.2), rnd.uniform(2, 16)
        p = [proj(x, y)]
        for _k in range(4):
            x += rnd.uniform(-.25, .25); y += rnd.uniform(.2, .6)
            p.append(proj(x, y))
        g += f'<polyline points="{pts(p)}" fill="none" stroke="{o["wear"]}" stroke-width="1.6" opacity=".7"/>'
    # 白线：击球线、三柱门线、回击线
    lw = .055
    for y in (0, RELEASE):
        g += f'<polygon points="{quad(-1.83, 1.83, y - lw, y + lw)}" fill="#fff" opacity=".95"/>'
    for y in (BAT_STUMPS, BOWL_STUMPS):
        g += f'<polygon points="{quad(-1.32, 1.32, y - lw, y + lw)}" fill="#fff" opacity=".9"/>'
    for x in (-1.32, 1.32):
        g += f'<polygon points="{quad(x - lw, x + lw, BAT_STUMPS - 1.2, 0)}" fill="#fff" opacity=".9"/>'
        g += f'<polygon points="{quad(x - lw, x + lw, RELEASE, BOWL_STUMPS + 1.2)}" fill="#fff" opacity=".9"/>'
    return g


def fence(vid, o, rnd):
    """边界外 3 米的围栏/广告牌：沿椭圆一段段画竖直面板（有透视）。"""
    style = o['fence']
    hgt = {'wall': 1.1, 'boards': 1.0, 'picket': .9, 'bamboo': 1.3, 'parapet': 1.0, 'led': 1.0}[style]
    base = edge(vid, 3.2, 0, 2.0)
    top = edge(vid, 3.2, hgt, 2.0)
    g = ''
    for i in range(len(base) - 1):
        (x0, y0), (x1, y1) = base[i], base[i + 1]
        (u0, v0), (u1, v1) = top[i], top[i + 1]
        col = o['fenceCols'][i % len(o['fenceCols'])] if style in ('boards', 'led') else o['fenceCols'][0]
        g += f'<polygon points="{pts([(x0, y0), (x1, y1), (u1, v1), (u0, v0)])}" fill="{col}" stroke="{col}" stroke-width="1"/>'
        if style == 'led' and i % 2 == 0:
            g += f'<polygon points="{pts([(x0, y0 - (y0 - v0) * .35), (x1, y1 - (y1 - v1) * .35), (u1, v1 + (y1 - v1) * .35), (u0, v0 + (y0 - v0) * .35)])}" fill="#fff" opacity=".35"/>'
        if style == 'picket' and i % 1 == 0:
            g += f'<line x1="{x0:.1f}" y1="{y0:.1f}" x2="{u0:.1f}" y2="{v0:.1f}" stroke="{INK}" stroke-width="1" opacity=".25"/>'
        if style == 'wall' and i % 3 == 0:
            g += f'<polygon points="{pts([(x0, y0), (x1, y1), (u1, v1), (u0, v0)])}" fill="{rnd.choice(o["fenceCols"][1:])}" opacity=".9"/>'
        if style == 'bamboo':
            g += f'<line x1="{x0:.1f}" y1="{y0:.1f}" x2="{u0:.1f}" y2="{v0 - 3:.1f}" stroke="#8A6A3A" stroke-width="2.4"/>'
    # 顶边描线
    g += f'<polyline points="{pts(top)}" fill="none" stroke="{o.get("fenceTop", INK)}" stroke-width="2.5" opacity=".6"/>'
    g += f'<polyline points="{pts(base)}" fill="none" stroke="{INK}" stroke-width="2" opacity=".35"/>'
    if style == 'parapet':  # 屋顶练习网
        for i in range(0, len(base), 6):
            x, y = base[i]
            u, v = edge(vid, 3.2, 4.2, 2.0)[i]
            g += f'<line x1="{x:.1f}" y1="{y:.1f}" x2="{u:.1f}" y2="{v:.1f}" stroke="#4B3A2A" stroke-width="2.5"/>'
        net_top = edge(vid, 3.2, 4.2, 2.0)
        g += f'<polygon points="{pts(top + net_top[::-1])}" fill="url(#net)" opacity=".55"/>'
        g += f'<polyline points="{pts(net_top)}" fill="none" stroke="#4B3A2A" stroke-width="2"/>'
    return g


# ───────────────────────── 各场地的远景
def scenery(vid, rnd):
    g = ''
    d = ''
    fz = HORIZON  # 地平线
    if vid == 'gully':
        d += lin('sky', [S(0, '#74C6F2'), S(.6, '#BFE6F7'), S(1, '#FFE3AE')])
        g += f'<rect width="{W}" height="{fz + 200}" fill="url(#sky)"/>'
        g += f'<circle cx="590" cy="120" r="46" fill="#FFE08A" opacity=".9"/><circle cx="590" cy="120" r="80" fill="#FFE08A" opacity=".25"/>'
        g += cloud(140, 140, 1.1) + cloud(420, 90, .8, op=.8)
        g += kite(220, 70, '#E84A7F', .9, -12) + kite(470, 150, '#FFC93C', .7, 10) + kite(660, 40, '#1FA398', .6, -4)
        houses = ['#F2B5A0', '#A9D8B8', '#F6D58E', '#B8C7F0', '#F7A8C4', '#FFD27A', '#9ED8E0', '#F2B5A0']
        x = -20
        while x < W + 20:
            w = rnd.randint(86, 130); h = rnd.randint(150, 250); col = rnd.choice(houses)
            top = fz + 70 - h
            g += f'<rect x="{x}" y="{top}" width="{w}" height="{h + 200}" fill="{col}" stroke="{INK}" stroke-width="3"/>'
            g += f'<rect x="{x}" y="{top}" width="{w}" height="10" fill="#fff" opacity=".35"/>'
            for wy in range(top + 24, fz + 40, 52):
                for wx in range(x + 14, x + w - 28, 36):
                    g += f'<rect x="{wx}" y="{wy}" width="22" height="28" rx="4" fill="#5A6B8C" stroke="{INK}" stroke-width="2"/>'
                    if rnd.random() < .5:
                        g += f'<rect x="{wx - 4}" y="{wy + 26}" width="30" height="5" fill="{INK}" opacity=".5"/>'
                    if rnd.random() < .25:
                        g += f'<rect x="{wx + 2}" y="{wy + 2}" width="18" height="10" fill="#FFC93C" opacity=".7"/>'
            if rnd.random() < .6:  # 屋顶水箱
                g += f'<rect x="{x + w * .55:.0f}" y="{top - 26}" width="30" height="26" rx="5" fill="#2B2F3A" stroke="{INK}" stroke-width="2.5"/><rect x="{x + w * .55 + 4:.0f}" y="{top - 22}" width="6" height="18" fill="#fff" opacity=".15"/>'
            if rnd.random() < .5:  # 晾衣绳
                g += f'<path d="M{x + 6} {top + 20} q{w / 2} 14 {w - 12} 0" stroke="{INK}" stroke-width="1.4" fill="none"/>'
                for k in range(3):
                    g += f'<rect x="{x + 16 + k * (w - 40) / 3:.0f}" y="{top + 22 + (k % 2) * 3}" width="14" height="18" fill="{rnd.choice(["#E84A7F", "#FFC93C", "#2F80ED", "#5BBA47"])}"/>'
            x += w - 2
        # 电线杆和电线
        for px in (90, 520):
            g += f'<rect x="{px}" y="{fz - 160}" width="8" height="240" fill="#5A4A3A"/><rect x="{px - 18}" y="{fz - 156}" width="44" height="6" fill="#5A4A3A"/>'
        g += f'<path d="M0 {fz - 140} Q300 {fz - 100} 720 {fz - 150} M0 {fz - 126} Q300 {fz - 88} 720 {fz - 136}" stroke="{INK}" stroke-width="1.6" fill="none" opacity=".7"/>'
        g += f'<rect x="0" y="{fz + 40}" width="{W}" height="200" fill="#C7AE87"/>'
    elif vid == 'maidan':
        d += lin('sky', [S(0, '#3E9BE8'), S(.7, '#A8DBFF'), S(1, '#E4F5FF')])
        g += f'<rect width="{W}" height="{fz + 200}" fill="url(#sky)"/>'
        g += cloud(110, 110, 1.3) + cloud(380, 170, 1.0) + cloud(640, 80, .9)
        # 远处城市天际线
        x = 0
        while x < W:
            w = rnd.randint(30, 70); h = rnd.randint(40, 120)
            g += f'<rect x="{x}" y="{fz + 10 - h}" width="{w}" height="{h + 40}" fill="#9DB8D6"/>'
            for wy in range(fz + 18 - h, fz, 14):
                g += f'<rect x="{x + 6}" y="{wy}" width="{w - 12}" height="4" fill="#B8CEE6"/>'
            x += w + rnd.randint(0, 10)
        # 小亭子（展馆）+ 旗子
        g += f'<rect x="270" y="{fz - 52}" width="180" height="90" fill="#FFF4DC" stroke="{INK}" stroke-width="3"/>'
        g += f'<path d="M256 {fz - 50} L360 {fz - 96} L464 {fz - 50}Z" fill="#E2554A" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
        for k in range(5):
            g += f'<rect x="{284 + k * 34}" y="{fz - 36}" width="20" height="30" rx="10" fill="#5A6B8C" stroke="{INK}" stroke-width="2"/>'
        g += f'<rect x="356" y="{fz - 130}" width="4" height="40" fill="{INK}"/><path d="M360 {fz - 130} l30 8 l-30 8Z" fill="#FF9F1C" stroke="{INK}" stroke-width="2"/>'
        # 树林
        for x in range(-30, W + 60, 52):
            if 250 < x < 470:
                continue
            g += tree_round(x + rnd.randint(-10, 10), fz + 40, rnd.randint(110, 160), '#4E9A48', '#2F6E3A')
        g += f'<rect x="0" y="{fz + 26}" width="{W}" height="200" fill="#3F8A45"/>'
        g += crowd(0, W, fz + 22, fz + 34, 2, rnd, ['#E84A7F', '#FFC93C', '#fff', '#2F80ED', '#F2542D'], 3.2, .9)
    elif vid == 'rooftop':
        d += lin('sky', [S(0, '#3A2266'), S(.45, '#8A3E86'), S(.8, '#F47A5A'), S(1, '#FFC27A')])
        g += f'<rect width="{W}" height="{fz + 200}" fill="url(#sky)"/>'
        g += f'<circle cx="460" cy="{fz - 40}" r="70" fill="#FFB35C" opacity=".95"/><circle cx="460" cy="{fz - 40}" r="120" fill="#FFB35C" opacity=".22"/>'
        for i in range(40):
            g += f'<circle cx="{rnd.uniform(0, W):.0f}" cy="{rnd.uniform(0, 140):.0f}" r="{rnd.uniform(.8, 2):.1f}" fill="#fff" opacity="{rnd.uniform(.3, .8):.2f}"/>'
        g += kite(150, 120, '#FFC93C', .8, 14) + kite(600, 160, '#1FA398', .7, -10) + kite(330, 60, '#E84A7F', .55, 6)
        x = -10
        while x < W:  # 剪影屋顶
            w = rnd.randint(70, 120); h = rnd.randint(70, 170)
            col = rnd.choice(['#4A3560', '#563E6E', '#3F2D55'])
            g += f'<rect x="{x}" y="{fz + 50 - h}" width="{w}" height="{h + 200}" fill="{col}"/>'
            for wy in range(fz + 62 - h, fz + 40, 30):
                for wx in range(x + 10, x + w - 18, 26):
                    if rnd.random() < .35:
                        g += f'<rect x="{wx}" y="{wy}" width="12" height="16" fill="#FFD27A" opacity=".85"/>'
            if rnd.random() < .6:
                g += f'<rect x="{x + 20}" y="{fz + 50 - h - 24}" width="26" height="24" rx="4" fill="#2A1E3E"/>'
            if rnd.random() < .4:
                g += f'<path d="M{x + w - 20} {fz + 50 - h} v-40 m-12 10 h24 m-20 10 h16" stroke="#2A1E3E" stroke-width="3"/>'
            x += w
        # 彩灯串
        for k, (y0, sag) in enumerate(((fz - 70, 36), (fz - 20, 26))):
            g += f'<path d="M0 {y0} Q360 {y0 + sag * 2} 720 {y0}" stroke="#2A1E3E" stroke-width="1.6" fill="none"/>'
            for i in range(1, 24):
                t = i / 24
                x = 720 * t
                y = (1 - t) ** 2 * y0 + 2 * t * (1 - t) * (y0 + sag * 2) + t * t * y0
                c = ['#FFC93C', '#E84A7F', '#7FD1F2', '#5BBA47'][i % 4]
                g += f'<circle cx="{x:.0f}" cy="{y + 4:.0f}" r="4" fill="{c}"/><circle cx="{x:.0f}" cy="{y + 4:.0f}" r="10" fill="{c}" opacity=".25"/>'
        g += f'<rect x="0" y="{fz + 40}" width="{W}" height="200" fill="#6F6B7A"/>'
    elif vid == 'coastal':
        d += lin('sky', [S(0, '#1E9FE0'), S(.75, '#9FE3FF'), S(1, '#DFF7FF')])
        d += lin('sea', [S(0, '#1C7FC0'), S(1, '#46B4E0')])
        g += f'<rect width="{W}" height="{fz + 200}" fill="url(#sky)"/>'
        g += cloud(160, 120, 1.0) + cloud(520, 70, 1.2) + cloud(660, 180, .7)
        sea = fz - 30
        g += f'<rect x="0" y="{sea}" width="{W}" height="300" fill="url(#sea)"/>'
        for i in range(30):
            x, y = rnd.uniform(0, W), rnd.uniform(sea + 6, sea + 60)
            g += f'<path d="M{x:.0f} {y:.0f} q8 -4 16 0" stroke="#fff" stroke-width="2" fill="none" opacity=".55"/>'
        for x, s in ((120, 1.0), (560, .7)):  # 帆船
            g += f'<path d="M{x - 24 * s} {sea + 8} h{48 * s} l-8 10 h-{32 * s}Z" fill="#8A5A3B" stroke="{INK}" stroke-width="2"/><path d="M{x} {sea + 6} v-{56 * s} l{28 * s} {50 * s}Z" fill="#FFF4DC" stroke="{INK}" stroke-width="2"/>'
        g += f'<rect x="0" y="{fz + 10}" width="{W}" height="200" fill="#F2D9A0"/>'
        # 沙滩小摊
        for x, col in ((40, '#E84A7F'), (560, '#2F80ED')):
            g += f'<rect x="{x}" y="{fz - 20}" width="120" height="60" fill="#FFF4DC" stroke="{INK}" stroke-width="3"/>'
            for k in range(6):
                g += f'<path d="M{x - 8 + k * 23} {fz - 20} l20 -26 h3 l-3 26Z" fill="{col if k % 2 else "#fff"}" stroke="{INK}" stroke-width="2"/>'
            g += f'<rect x="{x - 10}" y="{fz - 48}" width="140" height="8" fill="{INK}" opacity=".7"/>'
        for x, h, f in ((210, 190, 1), (300, 150, -1), (470, 210, 1), (690, 170, -1), (-10, 200, 1)):
            g += palm(x, fz + 40, h, f)
    elif vid == 'hill':
        d += lin('sky', [S(0, '#5DB4F2'), S(.7, '#BFE6FF'), S(1, '#EEF9FF')])
        g += f'<rect width="{W}" height="{fz + 200}" fill="url(#sky)"/>'
        g += cloud(120, 90, 1.0) + cloud(600, 130, 1.1)
        for k, (col, base, amp) in enumerate((('#9EB8D8', fz - 90, 120), ('#7C9CC4', fz - 40, 90), ('#4E7A6A', fz + 10, 60))):
            p = [(0, base)]
            for i in range(0, 13):
                x = i * 60
                y = base - amp * (0.5 + 0.5 * math.sin(i * 1.3 + k * 2)) * rnd.uniform(.6, 1)
                p.append((x, y))
            p += [(W, base), (W, base + 300), (0, base + 300)]
            g += f'<polygon points="{pts(p)}" fill="{col}"/>'
            if k == 0:  # 雪顶
                for (x, y) in p[1:13]:
                    if y < base - amp * .7:
                        g += f'<path d="M{x - 22:.0f} {y + 18:.0f} L{x:.0f} {y:.0f} L{x + 22:.0f} {y + 18:.0f} l-8 -4 l-6 6 l-8 -6Z" fill="#fff" opacity=".9"/>'
        # 钟楼小亭子
        g += f'<rect x="600" y="{fz - 70}" width="40" height="110" fill="#FFF4DC" stroke="{INK}" stroke-width="3"/><path d="M592 {fz - 70} L620 {fz - 110} L648 {fz - 70}Z" fill="#C0392B" stroke="{INK}" stroke-width="3"/>'
        g += f'<circle cx="620" cy="{fz - 48}" r="12" fill="#fff" stroke="{INK}" stroke-width="2.5"/><path d="M620 {fz - 56} v8 h6" stroke="{INK}" stroke-width="2" fill="none"/>'
        for x in range(-20, W + 40, 30):
            if 590 < x < 650:
                continue
            g += pine(x + rnd.randint(-8, 8), fz + 40, rnd.randint(70, 130), '#2F7A4A', '#24603A')
        g += f'<rect x="0" y="{fz + 30}" width="{W}" height="200" fill="#2E6E44"/>'
    elif vid == 'stadium':
        d += lin('sky', [S(0, '#040A22'), S(.7, '#122455'), S(1, '#25407A')])
        d += lin('beam', [S(0, '#FFF6C8', .5), S(1, '#FFF6C8', 0)])
        g += f'<rect width="{W}" height="{fz + 200}" fill="url(#sky)"/>'
        for i in range(70):
            g += f'<circle cx="{rnd.uniform(0, W):.0f}" cy="{rnd.uniform(0, 170):.0f}" r="{rnd.uniform(.6, 1.8):.1f}" fill="#fff" opacity="{rnd.uniform(.3, .9):.2f}"/>'
        g += f'<circle cx="120" cy="70" r="22" fill="#FFF6D8" opacity=".9"/><circle cx="128" cy="64" r="20" fill="#122455" opacity=".9"/>'
        # 看台：三层弧形
        tiers = [(fz - 150, fz - 95, '#2A3466', 4), (fz - 95, fz - 40, '#323E78', 5), (fz - 40, fz + 30, '#3A4888', 6)]
        g += f'<path d="M-20 {fz - 160} Q360 {fz - 200} 740 {fz - 160} V{fz + 60} H-20Z" fill="#1A2350"/>'
        cols = ['#E84A7F', '#FFC93C', '#fff', '#2F80ED', '#F2542D', '#5BBA47', '#7FD1F2', '#FF9F1C']
        for y0, y1, col, rows in tiers:
            g += f'<path d="M-20 {y0} Q360 {y0 - 30} 740 {y0} V{y1} H-20Z" fill="{col}"/>'
            for r in range(rows):
                t = (r + .5) / rows
                yy = y0 + (y1 - y0) * t
                n = 64
                for i in range(n):
                    x = -10 + i * (740 / n) + rnd.uniform(-2, 2)
                    tt = x / 720
                    off = -30 * 4 * tt * (1 - tt) * (1 - t)
                    g += f'<circle cx="{x:.1f}" cy="{yy + off:.1f}" r="{2.6 + t * 1.2:.1f}" fill="{rnd.choice(cols)}" opacity=".9"/>'
            g += f'<path d="M-20 {y1} Q360 {y1 - 30 * 0} 740 {y1}" stroke="#0E1538" stroke-width="4" fill="none"/>'
        # 顶棚
        g += f'<path d="M-20 {fz - 170} Q360 {fz - 215} 740 {fz - 170} l0 14 Q360 {fz - 200} -20 {fz - 156}Z" fill="#C8D2EA" stroke="{INK}" stroke-width="2"/>'
        # 大屏幕
        g += f'<rect x="300" y="{fz - 205}" width="120" height="50" rx="4" fill="#0B1020" stroke="#8892B0" stroke-width="3"/><rect x="306" y="{fz - 199}" width="108" height="38" fill="#1FA398" opacity=".6"/>'
        g += f'<text x="360" y="{fz - 172}" text-anchor="middle" font-family="&quot;Baloo 2&quot;" font-weight="800" font-size="24" fill="#FFC93C">6 6 6</text>'
        # 灯塔
        for lx, s in ((60, 1), (660, -1)):
            g += f'<polygon points="{lx - 6},{fz + 30} {lx + 6},{fz + 30} {lx + 3},{fz - 250} {lx - 3},{fz - 250}" fill="#7A84A8"/>'
            g += f'<polygon points="{lx - 40},{fz - 300} {lx + 40},{fz - 300} {lx + 34},{fz - 246} {lx - 34},{fz - 246}" fill="#C8D2EA" stroke="{INK}" stroke-width="2"/>'
            for r in range(3):
                for c in range(5):
                    g += f'<circle cx="{lx - 26 + c * 13}" cy="{fz - 288 + r * 15}" r="5.5" fill="#FFFBE6"/>'
            g += f'<circle cx="{lx}" cy="{fz - 272}" r="90" fill="#FFF6C8" opacity=".16"/><circle cx="{lx}" cy="{fz - 272}" r="44" fill="#FFF6C8" opacity=".3"/>'
            g += f'<polygon points="{lx - 30},{fz - 250} {lx + 30},{fz - 250} {360 + 240 * s},{H} {360 - 60 * s},{H}" fill="url(#beam)" opacity=".18"/>'
        g += f'<rect x="0" y="{fz + 28}" width="{W}" height="200" fill="#1A2350"/>'
    return g, d


PAL = {
    'gully': dict(grassA='#C8AE80', grassB='#BFA474', pitch='#E3CD9C', pitchEdge='#CDB27E', wear='#A88A5A', rope='#FFFFFF',
                  patch=['#9BAF5E', '#A88A5A', '#D9C397'], patches=110, cracks=14, cross=.04, haze=('#FFE3AE', .35),
                  fence='wall', fenceCols=['#E8C7A0', '#F2B5A0', '#A9D8B8', '#F6D58E']),
    'maidan': dict(grassA='#62B451', grassB='#55A546', pitch='#DCC890', pitchEdge='#7EB65A', wear='#B5A06A', rope='#FFFFFF',
                   patch=['#4E9A3E', '#79C062'], patches=50, cracks=3, haze=('#E4F5FF', .35),
                   fence='boards', fenceCols=['#FF9F1C', '#1FA398', '#E84A7F', '#2F80ED', '#FFC93C']),
    'rooftop': dict(grassA='#97939E', grassB='#8B8794', pitch='#3F8E5A', pitchEdge='#2E6B45', wear='#2E6B45', rope='#FFC93C',
                    patch=['#7B7786', '#A39FAA'], patches=40, tiles=True, cross=.03, haze=('#FFC27A', .3),
                    fence='parapet', fenceCols=['#B08A7A'], fenceTop='#5A3E50'),
    'coastal': dict(grassA='#8CC46A', grassB='#7FB85E', pitch='#E8D8A8', pitchEdge='#D8C48E', wear='#C4AE7A', rope='#E84A7F',
                    patch=['#E8D8A8', '#6FA850'], patches=90, cracks=4, haze=('#DFF7FF', .35),
                    fence='bamboo', fenceCols=['#C9A26A']),
    'hill': dict(grassA='#4CAF55', grassB='#3F9F4A', pitch='#CFC690', pitchEdge='#5AA857', wear='#A59A62', rope='#FFFFFF',
                 patch=['#3A8F44', '#5DBF63'], patches=40, cracks=0, haze=('#EEF9FF', .45),
                 fence='picket', fenceCols=['#FFFFFF'], fenceTop='#8892B0'),
    'stadium': dict(grassA='#3A9A4E', grassB='#2F8A45', pitch='#D8C690', pitchEdge='#3A9A4E', wear='#B09E68', rope='#FFC93C',
                    patch=['#2A7A3E', '#46AA5A'], patches=30, cracks=0, cross=.06, haze=('#25407A', .4),
                    fence='led', fenceCols=['#E84A7F', '#1FA398', '#FF9F1C', '#2F80ED', '#7B4FC9']),
}


def render(vid):
    rnd = random.Random(hash(vid) & 0xffff if False else sum(map(ord, vid)) * 97)
    o = PAL[vid]
    sc, defs = scenery(vid, rnd)
    hz, ha = o['haze']
    defs += lin('haze', [S(0, hz, ha), S(.35, hz, 0)])
    defs += ('<pattern id="net" width="10" height="10" patternUnits="userSpaceOnUse">'
             '<path d="M0 0 L10 10 M10 0 L0 10" stroke="#2A1E3E" stroke-width="1"/></pattern>')
    gr, gdefs = ground(vid, o, rnd)
    body = sc + fence(vid, o, rnd) + gr
    if vid == 'stadium':  # 夜场：边缘压暗，中间打光
        defs += '<radialGradient id="light" cx=".5" cy=".55" r=".7"><stop offset="0" stop-color="#FFF6C8" stop-opacity=".12"/><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient>'
        body += f'<rect x="0" y="{HORIZON - 40}" width="{W}" height="{H}" fill="url(#light)"/>'
    return W, H, body, defs + gdefs
