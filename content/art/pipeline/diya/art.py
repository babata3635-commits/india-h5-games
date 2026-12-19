"""Diya Glow 美术：代码绘制 SVG（风格对齐 content/art/style-guide.md：深蓝描边 + 扁平 + 一道高光）。"""
import json, math, os, sys
out = sys.argv[1]
INK = '#1D2B53'
items = []

def save(pack, name, w, h, body, defs=''):
    os.makedirs(f'{out}/{pack}', exist_ok=True)
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><defs>{defs}</defs>{body}</svg>'
    open(f'{out}/{pack}/{name}.svg', 'w').write(svg)
    items.append({'pack': pack, 'name': name, 'w': w, 'h': h})

C = 160  # 格子
M = C / 2

# ───────────── 地砖
def tile(name, fill, rim, dot):
    corner = ''
    for sx, sy in [(1, 1), (-1, 1), (1, -1), (-1, -1)]:
        cx, cy = M + sx * 50, M + sy * 50
        petals = ''.join(
            f'<ellipse cx="{cx + math.cos(a) * 9:.1f}" cy="{cy + math.sin(a) * 9:.1f}" rx="6" ry="3.2" '
            f'transform="rotate({math.degrees(a):.0f} {cx + math.cos(a) * 9:.1f} {cy + math.sin(a) * 9:.1f})" fill="{dot}" opacity=".55"/>'
            for a in [i * math.pi / 4 for i in range(8)])
        corner += petals + f'<circle cx="{cx}" cy="{cy}" r="3.5" fill="{dot}" opacity=".8"/>'
    body = (
        f'<rect x="5" y="9" width="150" height="148" rx="22" fill="#0f0a2a" opacity=".55"/>'
        f'<rect x="5" y="4" width="150" height="148" rx="22" fill="{fill}" stroke="{INK}" stroke-width="5"/>'
        f'<rect x="15" y="14" width="130" height="128" rx="15" fill="none" stroke="{rim}" stroke-width="3" opacity=".6" stroke-dasharray="2 7" stroke-linecap="round"/>'
        f'{corner}'
        f'<path d="M20 22 Q22 12 34 11 L60 11" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".18"/>'
    )
    save('diya', name, C, C, body)

tile('tile_a', '#3a2a6e', '#8f7ad6', '#b9a4ff')
tile('tile_b', '#33255f', '#7d69c4', '#a891f0')

# 被点亮后叠在地砖上的暖光
save('diya', 'tile_glow', C, C,
     '<rect x="5" y="4" width="150" height="148" rx="22" fill="url(#g)"/>',
     '<radialGradient id="g" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#ffd76b" stop-opacity=".5"/>'
     '<stop offset=".6" stop-color="#ffb347" stop-opacity=".2"/><stop offset="1" stop-color="#ff9f1c" stop-opacity=".05"/></radialGradient>')

# 钉死的砖：四角铜钉 + 铜边
nails = ''.join(
    f'<circle cx="{x}" cy="{y}" r="9" fill="#c98a2b" stroke="{INK}" stroke-width="3.5"/><circle cx="{x - 2.5}" cy="{y - 2.5}" r="3" fill="#ffe3a3"/>'
    for x, y in [(22, 21), (138, 21), (22, 135), (138, 135)])
save('diya', 'nails', C, C,
     f'<rect x="7" y="6" width="146" height="144" rx="20" fill="none" stroke="#c98a2b" stroke-width="5" opacity=".9"/>{nails}')

# 提示锁住的砖：金色描边
save('diya', 'pinned', C, C,
     f'<rect x="6" y="5" width="148" height="146" rx="21" fill="none" stroke="#FFC93C" stroke-width="7"/>'
     f'<rect x="12" y="11" width="136" height="134" rx="16" fill="none" stroke="#fff4dc" stroke-width="2" opacity=".7"/>')

# 连体砖的标记：小宝石 + 绳结（游戏里按组着色）
save('diya', 'link', 56, 56,
     f'<path d="M28 6 L48 22 L40 48 L16 48 L8 22 Z" fill="#fff" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
     f'<path d="M28 6 L28 48 M8 22 L48 22 M28 22 L16 48 M28 22 L40 48" stroke="{INK}" stroke-width="1.6" opacity=".35"/>'
     f'<path d="M17 18 L27 10" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8"/>')
save('diya', 'link_rope', 24, 24,
     '<circle cx="12" cy="12" r="5" fill="#fff" opacity=".9"/>')

# ───────────── 灯串
DIRS = {'N': (0, -1), 'E': (1, 0), 'S': (0, 1), 'W': (-1, 0)}
KIND = {'end': 'N', 'straight': 'NS', 'corner': 'NE', 'tee': 'NEW', 'cross': 'NESW'}
BULB = {'N': '#FFD34D', 'E': '#FF7EB0', 'S': '#5FE0C9', 'W': '#FFA54D'}

def wire(kind, on):
    arms = KIND[kind]
    cord = '#FFC93C' if on else '#4a3426'
    sag = ''
    for d in arms:
        dx, dy = DIRS[d]
        # 灯串略带下垂的弧线：从中心到边
        ex, ey = M + dx * 82, M + dy * 82
        px, py = -dy, dx
        mx, my = M + dx * 41 + px * 7, M + dy * 41 + py * 7
        sag += f'<path d="M{M} {M} Q{mx} {my} {ex} {ey}" fill="none" stroke="{INK}" stroke-width="15" stroke-linecap="round"/>'
    for d in arms:
        dx, dy = DIRS[d]
        ex, ey = M + dx * 82, M + dy * 82
        px, py = -dy, dx
        mx, my = M + dx * 41 + px * 7, M + dy * 41 + py * 7
        sag += f'<path d="M{M} {M} Q{mx} {my} {ex} {ey}" fill="none" stroke="{cord}" stroke-width="7" stroke-linecap="round"/>'
    bulbs = ''
    for d in arms:
        dx, dy = DIRS[d]
        px, py = -dy, dx
        bx, by = M + dx * 46 + px * 6, M + dy * 46 + py * 6
        col = BULB[d] if on else '#5d5275'
        if on:
            bulbs += f'<circle cx="{bx}" cy="{by}" r="22" fill="url(#h{d})"/>'
        ang = math.degrees(math.atan2(py, px))
        bulbs += (f'<g transform="translate({bx} {by}) rotate({ang + 180})">'
                  f'<rect x="-5" y="-14" width="10" height="8" rx="2" fill="#8a7a5a" stroke="{INK}" stroke-width="3"/>'
                  f'<path d="M0 -8 C10 -8 11 4 6 12 Q0 19 -6 12 C-11 4 -10 -8 0 -8 Z" fill="{col}" stroke="{INK}" stroke-width="3.5"/>'
                  f'<ellipse cx="-3" cy="0" rx="2.4" ry="4.5" fill="#fff" opacity="{.85 if on else .3}"/></g>')
    knot = f'<circle cx="{M}" cy="{M}" r="11" fill="{cord}" stroke="{INK}" stroke-width="4"/>' if kind != 'end' else ''
    defs = ''.join(
        f'<radialGradient id="h{d}"><stop offset="0" stop-color="{BULB[d]}" stop-opacity=".85"/><stop offset="1" stop-color="{BULB[d]}" stop-opacity="0"/></radialGradient>'
        for d in 'NESW')
    save('diya', f'wire_{kind}_{"on" if on else "off"}', C, C, sag + bulbs + knot, defs)

for k in KIND:
    wire(k, False)
    wire(k, True)

# ───────────── 油灯（陶土 diya，俯视略斜）
def diya(name, on):
    clay = '#D9692B' if on else '#9b4a26'
    rim = '#F2954A' if on else '#b5643a'
    body = (
        f'<ellipse cx="60" cy="86" rx="40" ry="9" fill="#0f0a2a" opacity=".35"/>'
        # 灯身
        f'<path d="M14 58 Q18 88 60 90 Q102 88 106 58 Z" fill="{clay}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
        # 灯嘴
        f'<path d="M92 52 Q112 46 118 56 Q108 64 96 64 Z" fill="{clay}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
        # 口沿
        f'<ellipse cx="58" cy="57" rx="45" ry="13" fill="{rim}" stroke="{INK}" stroke-width="5"/>'
        f'<ellipse cx="58" cy="58" rx="34" ry="8" fill="{"#7a3510" if on else "#5c2a14"}"/>'
        # 彩绘点和花纹
        + ''.join(f'<circle cx="{x}" cy="{y}" r="3.4" fill="#FFF4DC" opacity=".9"/>' for x, y in [(30, 74), (44, 80), (60, 82), (76, 80), (90, 74)])
        + f'<path d="M24 66 Q60 78 96 66" fill="none" stroke="#FFC93C" stroke-width="3" opacity=".8"/>'
        f'<path d="M26 70 Q30 80 40 84" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".35"/>'
        # 灯芯
        f'<path d="M104 56 Q108 50 106 44" stroke="#3a2a1a" stroke-width="4" stroke-linecap="round" fill="none"/>'
    )
    save('diya', name, 124, 100, body)

diya('diya_off', False)
diya('diya_on', True)

# 火苗（游戏里会抖动缩放）
save('diya', 'flame', 48, 72,
     f'<path d="M24 4 C34 22 44 34 42 50 C40 64 30 70 24 70 C16 70 6 64 6 50 C6 34 16 24 24 4 Z" fill="#FF9F1C" stroke="{INK}" stroke-width="4"/>'
     '<path d="M24 24 C30 36 34 44 33 52 C32 60 28 64 24 64 C19 64 15 60 15 52 C15 44 19 36 24 24 Z" fill="#FFE066"/>'
     '<path d="M24 42 C27 48 28 52 27 56 C26 60 22 60 21 56 C20 52 22 48 24 42 Z" fill="#fff"/>')

# ───────────── 灯座：黄铜大灯（samai），永远亮着
brass, brass_d = '#F0B23A', '#B5761E'
save('diya', 'source', 150, 170,
     f'<ellipse cx="75" cy="160" rx="46" ry="8" fill="#0f0a2a" opacity=".4"/>'
     f'<path d="M40 150 Q75 132 110 150 L104 160 Q75 152 46 160 Z" fill="{brass_d}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
     f'<path d="M66 148 L68 104 L82 104 L84 148 Z" fill="{brass}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
     f'<ellipse cx="75" cy="122" rx="15" ry="6" fill="{brass_d}" stroke="{INK}" stroke-width="4"/>'
     # 五嘴灯盘
     f'<path d="M14 84 Q20 112 75 114 Q130 112 136 84 Z" fill="{brass}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
     f'<ellipse cx="75" cy="84" rx="62" ry="16" fill="#FFD36B" stroke="{INK}" stroke-width="5"/>'
     f'<ellipse cx="75" cy="85" rx="48" ry="10" fill="{brass_d}"/>'
     + ''.join(f'<circle cx="{x}" cy="104" r="3.5" fill="#FFF4DC"/>' for x in (40, 58, 75, 92, 110))
     + f'<path d="M24 94 Q30 106 46 110" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".45"/>'
     # 顶上的孔雀/莲花尖
     f'<path d="M75 20 C86 34 90 48 75 66 C60 48 64 34 75 20 Z" fill="{brass}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
     f'<path d="M68 70 L82 70 L79 78 L71 78 Z" fill="{brass_d}" stroke="{INK}" stroke-width="4"/>'
     f'<circle cx="75" cy="44" r="5" fill="#E84A7F" stroke="{INK}" stroke-width="3"/>')

# ───────────── 背景：夜晚的院子
W_, H_ = 720, 1280
stars = ''
import random
rnd = random.Random(7)
for _ in range(90):
    x, y, r = rnd.uniform(0, W_), rnd.uniform(0, 560), rnd.uniform(0.8, 2.6)
    stars += f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.1f}" fill="#fff" opacity="{rnd.uniform(.35, .95):.2f}"/>'
# 楼房剪影 + 拱窗
def arches(y0, n, w, h, x0=0, lit=0.5):
    s = ''
    gap = (W_ - x0 * 2) / n
    for i in range(n):
        cx = x0 + gap * (i + .5)
        warm = rnd.random() < lit
        col = '#FFB347' if warm else '#2a2050'
        s += (f'<path d="M{cx - w / 2} {y0 + h} L{cx - w / 2} {y0 + w / 2} A{w / 2} {w / 2} 0 0 1 {cx + w / 2} {y0 + w / 2} L{cx + w / 2} {y0 + h} Z" fill="{col}" opacity="{.9 if warm else 1}"/>')
        if warm:
            s += f'<path d="M{cx - w / 2} {y0 + h} L{cx - w / 2} {y0 + w / 2} A{w / 2} {w / 2} 0 0 1 {cx + w / 2} {y0 + w / 2} L{cx + w / 2} {y0 + h} Z" fill="url(#win)"/>'
    return s
haveli = (
    f'<path d="M0 470 L0 380 L60 380 L60 330 L110 300 L160 330 L160 380 L250 380 L250 350 Q360 250 470 350 L470 380 L560 380 L560 330 L610 300 L660 330 L660 380 L720 380 L720 470 Z" fill="#1b1442"/>'
    f'<rect x="0" y="460" width="720" height="260" fill="#1b1442"/>'
    + arches(400, 6, 44, 60, 20, .45) + arches(520, 5, 70, 110, 40, .55)
    + f'<rect x="0" y="470" width="720" height="10" fill="#2a2058"/>'
    f'<rect x="0" y="650" width="720" height="14" fill="#2a2058"/>'
)
# 挂着的灯笼（kandil）和小灯串
def kandil(x, y, s, col):
    return (f'<g transform="translate({x} {y}) scale({s})">'
            f'<line x1="0" y1="-60" x2="0" y2="-24" stroke="#c9b48a" stroke-width="2"/>'
            f'<circle cx="0" cy="8" r="46" fill="{col}" opacity=".25"/>'
            f'<path d="M0 -24 L22 0 L14 30 L-14 30 L-22 0 Z" fill="{col}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            f'<path d="M0 -24 L0 30 M-22 0 L22 0" stroke="#fff4dc" stroke-width="1.5" opacity=".7"/>'
            f'<path d="M-8 30 L-10 48 M0 30 L0 52 M8 30 L10 48" stroke="{col}" stroke-width="3" stroke-linecap="round"/></g>')
string = ''
for row, (y0, sag) in enumerate([(300, 60), (330, 46)]):
    pts = []
    for i in range(0, 25):
        x = i * 30
        y = y0 + sag * math.sin(math.pi * ((i * 30) % 360) / 360)
        pts.append((x, y))
    d = 'M' + ' L'.join(f'{x:.0f} {y:.0f}' for x, y in pts)
    string += f'<path d="{d}" stroke="#0d0928" stroke-width="2.5" fill="none" opacity=".8"/>'
    for i, (x, y) in enumerate(pts):
        col = ['#FFD34D', '#FF7EB0', '#5FE0C9', '#FFA54D'][(i + row) % 4]
        string += f'<circle cx="{x:.0f}" cy="{y + 6:.0f}" r="9" fill="{col}" opacity=".22"/><circle cx="{x:.0f}" cy="{y + 6:.0f}" r="3.6" fill="{col}"/>'
# 地面：院子石板 + 万寿菊花环
floor = (f'<rect x="0" y="700" width="720" height="580" fill="url(#floor)"/>'
         + ''.join(f'<path d="M{x} 700 L{x * 1.6 - 216} 1280" stroke="#2f2366" stroke-width="2" opacity=".6"/>' for x in range(0, 760, 60))
         + ''.join(f'<path d="M0 {y} L720 {y}" stroke="#2f2366" stroke-width="2" opacity=".5"/>' for y in (740, 800, 880, 990, 1130)))
garland = ''
for i in range(0, 37):
    x = i * 20
    y = 700 + 10 * math.sin(i * .6)
    garland += f'<circle cx="{x}" cy="{y:.0f}" r="10" fill="{["#FF9F1C", "#FFC93C"][i % 2]}" stroke="{INK}" stroke-width="2.5"/>'
moon = (f'<circle cx="590" cy="120" r="90" fill="#fff4dc" opacity=".08"/>'
        f'<circle cx="590" cy="120" r="44" fill="#FFF4DC"/><circle cx="608" cy="108" r="40" fill="#1c1450"/>')
bg_body = (f'<rect width="{W_}" height="{H_}" fill="url(#sky)"/>{stars}{moon}'
           f'<ellipse cx="360" cy="520" rx="520" ry="200" fill="#ff9f1c" opacity=".08"/>'
           f'{haveli}{string}'
           + kandil(70, 380, 1, '#E84A7F') + kandil(650, 380, 1, '#1FA398')
           + floor + garland +
           f'<rect width="{W_}" height="{H_}" fill="url(#vig)"/>')
bg_defs = ('<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e0a33"/><stop offset=".35" stop-color="#1c1450"/><stop offset=".55" stop-color="#3a1f63"/><stop offset="1" stop-color="#3a1f63"/></linearGradient>'
           '<linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b1f5e"/><stop offset="1" stop-color="#160f3a"/></linearGradient>'
           '<linearGradient id="win" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE7A3" stop-opacity=".9"/><stop offset="1" stop-color="#FF7A1C" stop-opacity=".2"/></linearGradient>'
           '<radialGradient id="vig" cx=".5" cy=".55" r=".75"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#05031a" stop-opacity=".55"/></radialGradient>')
save('diya_bg', 'bg_night', W_, H_, bg_body, bg_defs)

json.dump(items, open(f'{out}/manifest.json', 'w'), indent=1)
print('svg', len(items))
