"""Laddu Jod + Kancha Blast 美术：代码绘制 SVG，风格对齐 content/art/style-guide.md（深蓝描边、扁平、左上高光）。

Laddu Jod 的升级感：12 级甜点一级一个样子（冰糖 → 奶饼 → 拉杜 → 炸麻花 → ……→ 皇家礼盒），
瓷砖底色按等级从浅到深、从陶土到黄金和宝石，8 级起带金边，10 级起带光芒。
Kancha Blast：玻璃弹珠、亮面数字砖（颜色按剩余血量换）、炸药箱、横竖闪电、+1 弹珠、弹弓。
"""
import json, math, os, sys, random
out = sys.argv[1]
INK = '#1D2B53'
items = []


def save(pack, name, w, h, body, defs=''):
    os.makedirs(f'{out}/{pack}', exist_ok=True)
    open(f'{out}/{pack}/{name}.svg', 'w').write(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><defs>{defs}</defs>{body}</svg>')
    items.append({'pack': pack, 'name': name, 'w': w, 'h': h})


def shade(hex_, k):
    h = hex_.lstrip('#'); r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    f = (lambda v: int(v + (255 - v) * k)) if k > 0 else (lambda v: int(v * (1 + k)))
    return '#%02x%02x%02x' % (f(r), f(g), f(b))


def hi(x, y, rx, ry, op=.4, rot=-25):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="#fff" opacity="{op}" transform="rotate({rot} {x} {y})"/>'


def star(cx, cy, r1, r2, n=5, rot=-90):
    pts = []
    for i in range(n * 2):
        a = math.radians(rot + i * 180 / n)
        r = r1 if i % 2 == 0 else r2
        pts.append(f'{cx + math.cos(a) * r:.1f},{cy + math.sin(a) * r:.1f}')
    return ' '.join(pts)


def sparkle(x, y, r, col='#fff', op=.95):
    return f'<polygon points="{star(x, y, r, r * .28, 4, 0)}" fill="{col}" opacity="{op}"/>'


# ═══════════════════════════════════════ Laddu Jod
T = 150  # 瓷砖边长
# 每级瓷砖底色：浅 → 深 → 金 → 宝石
TILE = ['#F3EBDD', '#F6D7A8', '#FFC27A', '#FF9F5A', '#F7C6D9', '#E88AB0', '#B8E0C8', '#7FD1C0',
        '#FFD95A', '#8FB8FF', '#B08CFF', '#FF5E7E']
RIM = [None] * 7 + ['#FFC93C'] * 5


def tile_base(tier, gid):
    c = TILE[tier - 1]
    s = (f'<rect x="6" y="12" width="138" height="132" rx="30" fill="{INK}" opacity=".35"/>'
         f'<rect x="6" y="6" width="138" height="132" rx="30" fill="url(#{gid})" stroke="{INK}" stroke-width="5"/>'
         f'<rect x="16" y="14" width="118" height="40" rx="18" fill="#fff" opacity=".22"/>')
    if RIM[tier - 1]:
        s += f'<rect x="13" y="13" width="124" height="118" rx="24" fill="none" stroke="{RIM[tier - 1]}" stroke-width="4" opacity=".9"/>'
    d = f'<linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{shade(c, .25)}"/><stop offset="1" stop-color="{shade(c, -.12)}"/></linearGradient>'
    if tier >= 10:
        rays = ''.join(
            f'<path d="M75 72 L{75 + math.cos(a) * 80:.1f} {72 + math.sin(a) * 80:.1f} L{75 + math.cos(a + .18) * 80:.1f} {72 + math.sin(a + .18) * 80:.1f}Z" fill="#fff" opacity=".18"/>'
            for a in [i * math.pi / 6 for i in range(12)])
        s += f'<g clip-path="url(#c{gid})">{rays}</g>'
        d += f'<clipPath id="c{gid}"><rect x="8" y="8" width="134" height="128" rx="28"/></clipPath>'
    return s, d


def plate(cx, cy, rx, ry, col='#E8E2D4'):
    return (f'<ellipse cx="{cx}" cy="{cy + 4}" rx="{rx}" ry="{ry}" fill="{INK}" opacity=".25"/>'
            f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{col}" stroke="{INK}" stroke-width="4"/>'
            f'<ellipse cx="{cx}" cy="{cy - 2}" rx="{rx * .72}" ry="{ry * .6}" fill="{shade(col, .35)}"/>')


def bowl(cx, cy, w, col):
    return (f'<path d="M{cx - w} {cy} Q{cx - w} {cy + w * .75} {cx} {cy + w * .78} Q{cx + w} {cy + w * .75} {cx + w} {cy}Z" fill="{col}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            f'<path d="M{cx - w * .8} {cy + w * .22} Q{cx} {cy + w * .42} {cx + w * .8} {cy + w * .22}" stroke="#FFC93C" stroke-width="4" fill="none"/>'
            + hi(cx - w * .55, cy + w * .3, w * .1, w * .2, .45, 20))


def ball(cx, cy, r, col, grain=None, rnd=None):
    s = f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{col}" stroke="{INK}" stroke-width="4"/>'
    if grain:
        for _ in range(int(r * 1.1)):
            a = rnd.uniform(0, 6.28); d = rnd.uniform(0, r * .8)
            s += f'<circle cx="{cx + math.cos(a) * d:.1f}" cy="{cy + math.sin(a) * d:.1f}" r="{rnd.uniform(1.2, 2.4):.1f}" fill="{grain}" opacity=".8"/>'
    return s + hi(cx - r * .35, cy - r * .38, r * .28, r * .16, .55)


def sweet(tier):
    rnd = random.Random(tier)
    cx, cy = 75, 76
    if tier == 1:  # 冰糖块
        s = ''
        for (x, y, w, rot, c) in [(52, 84, 30, -12, '#ffffff'), (86, 88, 26, 14, '#eef8ff'), (70, 60, 32, 6, '#f8fbff')]:
            s += (f'<g transform="rotate({rot} {x} {y})"><rect x="{x - w / 2}" y="{y - w / 2}" width="{w}" height="{w}" rx="5" fill="{c}" stroke="{INK}" stroke-width="4"/>'
                  f'<path d="M{x - w / 2 + 4} {y - w / 2 + 4} L{x + w / 2 - 4} {y + w / 2 - 4}" stroke="#bfe0ff" stroke-width="3"/></g>')
        return s + sparkle(96, 52, 9)
    if tier == 2:  # 奶饼 Peda
        return (f'<ellipse cx="{cx}" cy="{cy + 14}" rx="44" ry="14" fill="{INK}" opacity=".2"/>'
                f'<ellipse cx="{cx}" cy="{cy + 6}" rx="42" ry="20" fill="#d9a866" stroke="{INK}" stroke-width="4"/>'
                f'<ellipse cx="{cx}" cy="{cy}" rx="42" ry="20" fill="#f2cf94" stroke="{INK}" stroke-width="4"/>'
                f'<ellipse cx="{cx}" cy="{cy - 1}" rx="14" ry="6" fill="#d9a866"/>'
                f'<circle cx="{cx}" cy="{cy - 2}" r="5" fill="#7bc06a" stroke="{INK}" stroke-width="2"/>' + hi(cx - 22, cy - 8, 10, 4, .5))
    if tier == 3:  # 拉杜
        return plate(cx, cy + 30, 50, 12) + ball(cx, cy, 36, '#FF9F1C', '#ffd27a', rnd)
    if tier == 4:  # 炸麻花 Jalebi
        p = 'M75 76'
        for i in range(1, 30):
            a = i * .62; r = 4 + i * 1.32
            p += f' L{75 + math.cos(a) * r:.1f} {76 + math.sin(a) * r * .82:.1f}'
        return (plate(cx, cy + 32, 52, 12)
                + f'<path d="{p}" stroke="{INK}" stroke-width="15" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
                + f'<path d="{p}" stroke="#FF8C1A" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
                + f'<path d="{p}" stroke="#ffd060" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/>')
    if tier == 5:  # 菱形奶糕 Barfi
        s = plate(cx, cy + 30, 54, 12)
        for (x, y, c) in [(54, 78, '#fff3d6'), (96, 78, '#d8f0c0'), (75, 58, '#ffd6e6')]:
            s += (f'<path d="M{x} {y - 22} L{x + 22} {y} L{x} {y + 22} L{x - 22} {y}Z" fill="{c}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
                  f'<path d="M{x} {y - 14} L{x + 14} {y} L{x} {y + 14} L{x - 14} {y}Z" fill="#e6ecf5" opacity=".85"/>')
        return s + sparkle(98, 46, 8)
    if tier == 6:  # 炸奶球 Gulab Jamun
        return (bowl(cx, 74, 50, '#E8E2D4')
                + f'<ellipse cx="{cx}" cy="76" rx="44" ry="10" fill="#c46a1a" opacity=".9"/>'
                + ball(56, 64, 22, '#7a3412') + ball(94, 64, 22, '#8a3c14') + ball(75, 50, 20, '#6b2c0e')
                + f'<path d="M40 80 Q75 92 110 80" stroke="#e8902c" stroke-width="3" fill="none" opacity=".8"/>')
    if tier == 7:  # 糖水白球 Rasgulla
        return (bowl(cx, 76, 52, '#7FD1F2')
                + f'<ellipse cx="{cx}" cy="78" rx="46" ry="10" fill="#e8f6ff" opacity=".9"/>'
                + ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#fffdf6" stroke="{INK}" stroke-width="4"/>' + hi(x - r * .35, y - r * .35, r * .3, r * .18, .9)
                          + ''.join(f'<circle cx="{x + rnd.uniform(-r * .5, r * .5):.1f}" cy="{y + rnd.uniform(-r * .3, r * .5):.1f}" r="1.6" fill="#e8dcc0"/>' for _ in range(5))
                          for (x, y, r) in [(54, 66, 21), (96, 66, 21), (75, 48, 21)])
                + sparkle(112, 40, 9))
    if tier == 8:  # 腰果千层 Kaju Katli 叠塔
        s = plate(cx, cy + 34, 56, 13, '#C9D6E8')
        for i, y in enumerate([96, 80, 64, 48]):
            w = 44 - i * 4
            s += (f'<path d="M{cx} {y - 12} L{cx + w} {y} L{cx} {y + 12} L{cx - w} {y}Z" fill="#f4e6c8" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
                  f'<path d="M{cx} {y - 7} L{cx + w * .6} {y} L{cx} {y + 7} L{cx - w * .6} {y}Z" fill="#e6ecf5"/>')
        return s + sparkle(110, 40, 10) + sparkle(40, 56, 7)
    if tier == 9:  # 蜂窝圆饼 Ghevar
        s = plate(cx, cy + 32, 58, 13, '#FFC93C')
        s += f'<ellipse cx="{cx}" cy="{cy + 2}" rx="50" ry="30" fill="#e8a63a" stroke="{INK}" stroke-width="4"/>'
        for i in range(40):
            a = rnd.uniform(0, 6.28); d = math.sqrt(rnd.uniform(0, 1))
            s += f'<circle cx="{cx + math.cos(a) * d * 42:.1f}" cy="{cy + 2 + math.sin(a) * d * 24:.1f}" r="{rnd.uniform(2, 4):.1f}" fill="#b8731a"/>'
        s += f'<ellipse cx="{cx}" cy="{cy - 2}" rx="30" ry="14" fill="#fff4dc" stroke="{INK}" stroke-width="3"/>'
        s += ''.join(f'<rect x="{cx + dx - 3}" y="{cy - 6 + dy}" width="7" height="4" rx="2" fill="#7bc06a" transform="rotate({dx * 3} {cx + dx} {cy - 4 + dy})"/>' for dx, dy in [(-14, 0), (2, -4), (14, 2), (-4, 4)])
        s += ''.join(f'<path d="M{cx + dx} {cy - 10 + dy} l4 6" stroke="#F2542D" stroke-width="2.5"/>' for dx, dy in [(-8, 2), (8, 0), (0, 6)])
        return s + sparkle(112, 34, 10)
    if tier == 10:  # 冰棍 Kulfi 三支
        s = ''
        for (x, rot, c) in [(52, -16, '#c8e8a8'), (98, 16, '#ffd6a8'), (75, 0, '#f6eacc')]:
            s += (f'<g transform="rotate({rot} {x} 118)"><rect x="{x - 4}" y="88" width="8" height="34" rx="3" fill="#d9a066" stroke="{INK}" stroke-width="3"/>'
                  f'<path d="M{x - 17} 92 L{x - 13} 40 Q{x} 24 {x + 13} 40 L{x + 17} 92Z" fill="{c}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
                  f'<path d="M{x - 15} 60 Q{x} 66 {x + 15} 60" stroke="#7bc06a" stroke-width="4" fill="none"/>'
                  + hi(x - 7, 50, 3, 9, .5, 8) + '</g>')
        return s + sparkle(118, 32, 11) + sparkle(30, 44, 8)
    if tier == 11:  # 甜点拼盘 Thali
        s = (f'<ellipse cx="{cx}" cy="{cy + 10}" rx="62" ry="34" fill="{INK}" opacity=".25"/>'
             f'<ellipse cx="{cx}" cy="{cy + 4}" rx="62" ry="34" fill="#E0E6F0" stroke="{INK}" stroke-width="4"/>'
             f'<ellipse cx="{cx}" cy="{cy + 2}" rx="52" ry="26" fill="#f4f7fb"/>')
        s += ball(50, 74, 15, '#FF9F1C', '#ffd27a', rnd) + ball(100, 74, 14, '#7a3412')
        s += f'<path d="M66 92 L84 92 L75 100Z" fill="#d8f0c0" stroke="{INK}" stroke-width="3"/>'
        s += f'<circle cx="75" cy="62" r="13" fill="#fffdf6" stroke="{INK}" stroke-width="3.5"/>' + hi(71, 58, 4, 2, .8)
        p = 'M88 96'
        for i in range(1, 16):
            a = i * .7; r = 2 + i * .7
            p += f' L{100 + math.cos(a) * r:.1f} {96 + math.sin(a) * r * .8:.1f}'
        s += f'<path d="{p}" stroke="#FF8C1A" stroke-width="4" fill="none" stroke-linecap="round"/>'
        return s + sparkle(118, 40, 11) + sparkle(34, 46, 9)
    # 12 皇家礼盒
    s = (f'<path d="M30 70 L120 70 L114 122 L36 122Z" fill="#c8102e" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
         f'<rect x="66" y="70" width="18" height="52" fill="#FFC93C" stroke="{INK}" stroke-width="3"/>'
         f'<path d="M24 56 L126 56 L122 74 L28 74Z" fill="#e8304e" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
         f'<rect x="64" y="56" width="22" height="18" fill="#FFC93C" stroke="{INK}" stroke-width="3"/>'
         f'<path d="M75 56 Q50 22 46 46 Q46 56 75 56 Q100 22 104 46 Q104 56 75 56Z" fill="#FFC93C" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
         f'<circle cx="75" cy="54" r="7" fill="#8FE3FF" stroke="{INK}" stroke-width="3"/>'
         + ''.join(f'<circle cx="{x}" cy="98" r="5" fill="{c}" stroke="{INK}" stroke-width="2"/>' for x, c in [(46, '#8FE3FF'), (104, '#7bc06a')])
         + hi(44, 84, 5, 12, .35, 10))
    return s + sparkle(120, 30, 13) + sparkle(28, 40, 10) + sparkle(116, 108, 8)


for tier in range(1, 13):
    base, d = tile_base(tier, f'g{tier}')
    save('jod', f't_{tier}', T, T, base + sweet(tier), d)

# 金色百搭：彩虹星星糖
save('jod', 't_wild', T, T,
     f'<rect x="6" y="12" width="138" height="132" rx="30" fill="{INK}" opacity=".35"/>'
     f'<rect x="6" y="6" width="138" height="132" rx="30" fill="url(#wg)" stroke="{INK}" stroke-width="5"/>'
     f'<polygon points="{star(75, 74, 48, 22)}" fill="url(#rb)" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
     f'<polygon points="{star(75, 74, 24, 11)}" fill="#fff" opacity=".55"/>' + sparkle(118, 30, 11) + sparkle(30, 112, 9),
     '<linearGradient id="wg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFE58A"/><stop offset="1" stop-color="#FFB020"/></linearGradient>'
     '<linearGradient id="rb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff5e7e"/><stop offset=".35" stop-color="#FFC93C"/><stop offset=".65" stop-color="#5BBA47"/><stop offset="1" stop-color="#4fa8ff"/></linearGradient>')
# 石臼
save('jod', 'stone', T, T,
     f'<rect x="6" y="12" width="138" height="132" rx="30" fill="{INK}" opacity=".35"/>'
     f'<rect x="6" y="6" width="138" height="132" rx="30" fill="#8a8f9e" stroke="{INK}" stroke-width="5"/>'
     f'<path d="M30 60 L120 60 L108 118 L42 118Z" fill="#a9aebb" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
     f'<ellipse cx="75" cy="60" rx="45" ry="13" fill="#6b707e" stroke="{INK}" stroke-width="5"/>'
     f'<path d="M92 58 L118 22" stroke="{INK}" stroke-width="16" stroke-linecap="round"/><path d="M92 58 L118 22" stroke="#c9ced9" stroke-width="9" stroke-linecap="round"/>'
     + hi(50, 82, 5, 14, .35, 10) + ''.join(f'<circle cx="{x}" cy="{y}" r="2.5" fill="#6b707e"/>' for x, y in [(60, 96), (86, 104), (74, 84), (96, 86)]))
# 冰块（盖在空格上）
save('jod', 'ice', T, T,
     f'<rect x="8" y="8" width="134" height="128" rx="28" fill="#bfefff" opacity=".85" stroke="{INK}" stroke-width="5"/>'
     f'<rect x="18" y="16" width="114" height="34" rx="14" fill="#fff" opacity=".5"/>'
     f'<path d="M30 110 L60 70 L52 52 M60 70 L96 84 L120 40 M96 84 L104 116" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".9"/>'
     + sparkle(110, 28, 10))
save('jod', 'ice_crack', T, T,
     f'<path d="M20 120 L70 72 L40 30 M70 72 L128 92 M70 72 L84 14 M70 72 L60 132" stroke="#ffffff" stroke-width="6" fill="none" stroke-linecap="round"/>')
save('jod', 'cell', T, T, f'<rect x="6" y="6" width="138" height="132" rx="30" fill="#7a4a28" opacity=".25"/><rect x="14" y="12" width="122" height="22" rx="10" fill="#000" opacity=".08"/>')
save('jod', 'shard', 30, 30, f'<path d="M4 26 L14 2 L26 18Z" fill="#dff7ff" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>')
save('jod', 'crumb', 24, 24, f'<circle cx="12" cy="12" r="8" fill="#FF9F1C" stroke="{INK}" stroke-width="2.5"/>')
save('jod', 'move_icon', 56, 56,
     f'<circle cx="28" cy="28" r="24" fill="#FFF4DC" stroke="{INK}" stroke-width="4"/>'
     f'<path d="M14 28 L42 28 M34 20 L42 28 L34 36" stroke="{INK}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>')
save('jod', 'box', 96, 96,  # 补给：一盒甜点
     f'<path d="M14 40 L82 40 L76 86 L20 86Z" fill="#c8102e" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
     f'<path d="M10 30 L86 30 L84 44 L12 44Z" fill="#e8304e" stroke="{INK}" stroke-width="4"/><rect x="42" y="30" width="12" height="56" fill="#FFC93C" stroke="{INK}" stroke-width="3"/>'
     f'<text x="48" y="74" font-family="Baloo 2" font-weight="800" font-size="26" text-anchor="middle" fill="#fff" stroke="{INK}" stroke-width="5" paint-order="stroke">+5</text>')

# 背景：甜品铺。上面条纹遮阳篷 + 架子上的罐子，中间木柜台（棋盘放在上面），下面地砖
W_, H_ = 720, 1280
rnd = random.Random(9)
awn = ''.join(f'<path d="M{x} 0 L{x + 60} 0 L{x + 60} 120 Q{x + 30} 146 {x} 120Z" fill="{"#E84A7F" if (x // 60) % 2 else "#FFF4DC"}" stroke="{INK}" stroke-width="4"/>' for x in range(0, W_, 60))
jars = ''
for i, x in enumerate(range(40, W_, 96)):
    c = ['#FF9F1C', '#7bc06a', '#E84A7F', '#FFC93C', '#7FD1F2', '#b08cff', '#F2542D', '#5BBA47'][i % 8]
    jars += (f'<rect x="{x}" y="186" width="64" height="76" rx="14" fill="#dff4ff" opacity=".85" stroke="{INK}" stroke-width="4"/>'
             f'<rect x="{x + 6}" y="214" width="52" height="42" rx="10" fill="{c}"/>'
             + ''.join(f'<circle cx="{x + 14 + k * 12}" cy="{226 + (k % 2) * 12}" r="6" fill="{shade(c, -.2)}"/>' for k in range(4))
             + f'<rect x="{x + 8}" y="176" width="48" height="14" rx="5" fill="#b07a45" stroke="{INK}" stroke-width="3"/>' + hi(x + 16, 206, 4, 12, .5, 0))
shelf = f'<rect x="0" y="262" width="{W_}" height="20" fill="#b07a45" stroke="{INK}" stroke-width="4"/>'
tiles = ''.join(f'<rect x="{x}" y="{y}" width="60" height="60" fill="{"#f2d9b0" if ((x + y) // 60) % 2 else "#e8c896"}"/>' for x in range(0, W_, 60) for y in range(1080, H_, 60))
lamps = ''.join(f'<path d="M{x} 0 L{x} 150" stroke="{INK}" stroke-width="3"/><circle cx="{x}" cy="160" r="14" fill="#FFE58A" stroke="{INK}" stroke-width="3"/><circle cx="{x}" cy="160" r="30" fill="#FFE58A" opacity=".25"/>' for x in (120, 600))
save('jod_bg', 'bg_jod', W_, H_,
     f'<rect width="{W_}" height="{H_}" fill="url(#wall)"/>'
     + ''.join(f'<circle cx="{rnd.uniform(0, W_):.0f}" cy="{rnd.uniform(300, 1080):.0f}" r="{rnd.uniform(14, 30):.0f}" fill="#fff" opacity=".05"/>' for _ in range(30))
     + jars + shelf + awn + lamps
     + f'<rect x="20" y="300" width="{W_ - 40}" height="780" rx="40" fill="#8a4f28" stroke="{INK}" stroke-width="6"/>'
     + f'<rect x="34" y="314" width="{W_ - 68}" height="752" rx="32" fill="#a3622f"/>'
     + ''.join(f'<path d="M50 {y} Q360 {y + rnd.uniform(-8, 8):.0f} {W_ - 50} {y}" stroke="#8a4f28" stroke-width="3" fill="none" opacity=".6"/>' for y in range(340, 1060, 46))
     + tiles + f'<rect x="0" y="1076" width="{W_}" height="10" fill="#6b3a1c"/>',
     '<linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE0B0"/><stop offset="1" stop-color="#f7b977"/></linearGradient>')


# ═══════════════════════════════════════ Kancha Blast
B = 96  # 砖块
BRICK = ['#5BBA47', '#2FB3C9', '#4f7fff', '#9b5de5', '#E84A7F', '#F2542D']  # 血少 → 血多


def brick(col):
    return (f'<rect x="4" y="8" width="88" height="86" rx="18" fill="{INK}" opacity=".35"/>'
            f'<rect x="4" y="4" width="88" height="86" rx="18" fill="url(#bg)" stroke="{INK}" stroke-width="5"/>'
            f'<rect x="12" y="10" width="72" height="22" rx="10" fill="#fff" opacity=".3"/>'
            f'<path d="M12 74 Q48 84 84 74" stroke="{shade(col, -.3)}" stroke-width="4" fill="none" opacity=".6"/>',
            f'<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{shade(col, .2)}"/><stop offset="1" stop-color="{shade(col, -.15)}"/></linearGradient>')


for i, c in enumerate(BRICK):
    b, d = brick(c)
    save('kancha', f'brick_{i}', B, B, b, d)
save('kancha', 'brick_flash', B, B, '<rect x="4" y="4" width="88" height="86" rx="18" fill="#fff"/>')
# 炸药箱
save('kancha', 'bomb', B, B,
     f'<rect x="4" y="8" width="88" height="86" rx="16" fill="{INK}" opacity=".35"/>'
     f'<rect x="4" y="4" width="88" height="86" rx="16" fill="#c8102e" stroke="{INK}" stroke-width="5"/>'
     f'<path d="M4 30 L92 30 M4 64 L92 64" stroke="{INK}" stroke-width="4"/>'
     f'<rect x="10" y="8" width="76" height="16" rx="7" fill="#fff" opacity=".25"/>'
     f'<polygon points="{star(48, 47, 22, 10, 8, -90)}" fill="#FFC93C" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
     f'<circle cx="48" cy="47" r="7" fill="#fff"/>')
# 闪电（穿过时打整行/整列）
for kind, horiz in (('rowz', True), ('colz', False)):
    bolt = 'M10 48 L40 38 L52 54 L86 44' if horiz else 'M48 8 L38 38 L54 50 L44 88'
    arrows = ('<path d="M4 48 L16 38 L16 58Z M92 48 L80 38 L80 58Z" fill="#fff" stroke="#1D2B53" stroke-width="2.5"/>' if horiz else
              '<path d="M48 4 L38 16 L58 16Z M48 92 L38 80 L58 80Z" fill="#fff" stroke="#1D2B53" stroke-width="2.5"/>')
    save('kancha', kind, B, B,
         f'<circle cx="48" cy="48" r="34" fill="url(#zg)"/>'
         f'<circle cx="48" cy="48" r="24" fill="#2a2a6a" stroke="{INK}" stroke-width="4"/>'
         f'<path d="{bolt}" stroke="{INK}" stroke-width="11" fill="none" stroke-linejoin="round" stroke-linecap="round"/>'
         f'<path d="{bolt}" stroke="#FFE14D" stroke-width="5" fill="none" stroke-linejoin="round" stroke-linecap="round"/>' + arrows,
         '<radialGradient id="zg"><stop offset=".4" stop-color="#FFE14D" stop-opacity=".8"/><stop offset="1" stop-color="#FFE14D" stop-opacity="0"/></radialGradient>')
# +1 弹珠
save('kancha', 'plus', B, B,
     f'<circle cx="48" cy="48" r="26" fill="none" stroke="#fff" stroke-width="5" opacity=".9"/>'
     f'<circle cx="48" cy="48" r="32" fill="none" stroke="#7FD1F2" stroke-width="3" opacity=".6"/>'
     f'<circle cx="48" cy="48" r="13" fill="url(#mg)" stroke="{INK}" stroke-width="3"/>' + hi(44, 44, 4, 2.5, .8)
     + f'<text x="70" y="30" font-family="Baloo 2" font-weight="800" font-size="24" text-anchor="middle" fill="#FFC93C" stroke="{INK}" stroke-width="5" paint-order="stroke">+1</text>',
     '<radialGradient id="mg" cx=".35" cy=".35"><stop offset="0" stop-color="#e6fbff"/><stop offset=".6" stop-color="#4fc3f7"/><stop offset="1" stop-color="#1a6fb0"/></radialGradient>')
# 弹珠皮肤
MARBLE = [('#e6fbff', '#4fc3f7', '#1a6fb0', '#ff5e7e'), ('#fff1e0', '#FF9F1C', '#c45a00', '#4fc3f7'),
          ('#efffe6', '#5BBA47', '#2a7a20', '#FFC93C'), ('#f6eaff', '#b08cff', '#5a2fb0', '#5BBA47'),
          ('#fff', '#FFC93C', '#c08a00', '#E84A7F'), ('#ffe6ee', '#E84A7F', '#9a1a48', '#fff')]
for i, (a, b2, c, sw) in enumerate(MARBLE):
    save('kancha', f'marble_{i}', 40, 40,
         f'<circle cx="20" cy="20" r="17" fill="url(#m{i})" stroke="{INK}" stroke-width="3"/>'
         f'<path d="M8 22 Q16 10 26 18 Q32 24 28 30" stroke="{sw}" stroke-width="3.5" fill="none" stroke-linecap="round" opacity=".9"/>'
         + hi(14, 13, 5, 3, .85),
         f'<radialGradient id="m{i}" cx=".35" cy=".35"><stop offset="0" stop-color="{a}"/><stop offset=".6" stop-color="{b2}"/><stop offset="1" stop-color="{c}"/></radialGradient>')
# 弹弓
save('kancha', 'sling', 120, 120,
     f'<path d="M60 116 L60 70 M60 70 L28 22 M60 70 L92 22" stroke="{INK}" stroke-width="18" stroke-linecap="round" fill="none"/>'
     f'<path d="M60 116 L60 70 M60 70 L28 22 M60 70 L92 22" stroke="#b07a45" stroke-width="11" stroke-linecap="round" fill="none"/>'
     f'<path d="M56 112 L56 74 M32 26 L56 64" stroke="#d9a066" stroke-width="3" stroke-linecap="round" fill="none"/>'
     f'<rect x="48" y="84" width="24" height="10" rx="3" fill="#c8102e" stroke="{INK}" stroke-width="3"/>')
save('kancha', 'dot', 16, 16, '<circle cx="8" cy="8" r="6" fill="#fff"/>')
save('kancha', 'chip', 24, 24, f'<path d="M3 20 L10 3 L21 14Z" fill="#fff" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>')
save('kancha', 'bolt_h', 128, 40, '<rect x="0" y="12" width="128" height="16" rx="8" fill="url(#lh)"/><path d="M0 20 L20 12 L36 26 L58 10 L76 28 L96 12 L112 26 L128 20" stroke="#fff" stroke-width="4" fill="none"/>',
     '<linearGradient id="lh"><stop offset="0" stop-color="#FFE14D" stop-opacity="0"/><stop offset=".5" stop-color="#FFE14D"/><stop offset="1" stop-color="#FFE14D" stop-opacity="0"/></linearGradient>')
save('kancha', 'jar', 96, 96,  # 补给：一罐弹珠
     f'<rect x="18" y="22" width="60" height="66" rx="16" fill="#dff4ff" opacity=".9" stroke="{INK}" stroke-width="4"/>'
     + ''.join(f'<circle cx="{x}" cy="{y}" r="9" fill="{c}" stroke="{INK}" stroke-width="2"/>' for x, y, c in [(34, 74, '#4fc3f7'), (54, 76, '#FF9F1C'), (44, 58, '#5BBA47'), (62, 58, '#E84A7F')])
     + f'<rect x="22" y="12" width="52" height="14" rx="5" fill="#b07a45" stroke="{INK}" stroke-width="3"/>' + hi(30, 40, 4, 12, .5, 0)
     + f'<text x="48" y="52" font-family="Baloo 2" font-weight="800" font-size="24" text-anchor="middle" fill="#fff" stroke="{INK}" stroke-width="5" paint-order="stroke">+5</text>')

# 背景：傍晚的巷子，砖墙 + 粉笔画的格子场地
rnd = random.Random(11)
wall = ''
for row in range(0, 30):
    y = row * 44
    off = 0 if row % 2 else 40
    for x in range(-off, W_, 80):
        c = rnd.choice(['#5c3a6e', '#553466', '#62407a', '#4f305f'])
        wall += f'<rect x="{x + 2}" y="{y + 2}" width="76" height="40" rx="6" fill="{c}"/>'
stars = ''.join(f'<circle cx="{rnd.uniform(0, W_):.0f}" cy="{rnd.uniform(0, 120):.0f}" r="{rnd.uniform(1, 2.5):.1f}" fill="#fff" opacity="{rnd.uniform(.4, .9):.2f}"/>' for _ in range(30))
chalk = ''.join(f'<path d="M{rnd.uniform(40, 680):.0f} {rnd.uniform(1100, 1260):.0f} q20 -14 40 0" stroke="#fff" stroke-width="3" fill="none" opacity=".25"/>' for _ in range(8))
bunting = ''.join(f'<path d="M{x} 136 L{x + 40} 136 L{x + 20} 166Z" fill="{["#FFC93C", "#E84A7F", "#5BBA47", "#7FD1F2"][(x // 40) % 4]}" stroke="{INK}" stroke-width="2.5"/>' for x in range(0, W_, 40))
save('kancha_bg', 'bg_kancha', W_, H_,
     f'<rect width="{W_}" height="{H_}" fill="#3e2550"/>{wall}'
     f'<rect width="{W_}" height="{H_}" fill="url(#vig)"/>'
     f'<rect width="{W_}" height="130" fill="url(#sky)"/>{stars}'
     f'<path d="M0 134 Q360 150 {W_} 134" stroke="{INK}" stroke-width="3" fill="none"/>{bunting}'
     f'<rect x="20" y="180" width="{W_ - 40}" height="930" rx="30" fill="#2a1d3c" opacity=".78" stroke="#fff" stroke-width="4" stroke-dasharray="18 12" stroke-opacity=".35"/>'
     f'<rect y="1110" width="{W_}" height="170" fill="#6b5a4a"/>'
     + ''.join(f'<rect x="{x}" y="1110" width="118" height="80" fill="none" stroke="#5a4a3c" stroke-width="4"/>' for x in range(0, W_, 120)) + chalk,
     '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2a6e"/><stop offset="1" stop-color="#ff8a5c"/></linearGradient>'
     '<radialGradient id="vig" cx=".5" cy=".5" r=".75"><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>')

exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'art2.py')).read())

json.dump(items, open(f'{out}/manifest.json', 'w'), indent=1)
print(len(items), 'sprites')
