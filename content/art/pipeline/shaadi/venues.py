"""场景：bg_board（棋盘页背景）、venue_1..7（七章空场地）、168 个装修件 c<章>_<件>_<风格> 和 layout.json。
所有图按 720×1280 场景里的实际显示尺寸绘制（layout 里 scale=1）。三层景深：远景（低饱和偏蓝紫、模糊）→ 中景（建筑）→ 近景（花环/棚布压边）+ 四角压暗。"""
import json, math, os, random
from lib import *
from items import (ORANGE, YEL, PINK, RED, GREEN, TEAL, PURPLE, COPPER, BRASS, SILVER, CLAY, WOOD, STEEL, BANANA, DAL,
                   laddu, jalebi, diya, lantern, bulb, katori, steam, crystal, gem, pearl, barfi)

W, H = 720, 1280
HERE = os.path.dirname(os.path.abspath(__file__))


# ═══════════════════════════════ 背景公共部件
def vgrad(stops, x1=0, y1=0, x2=0, y2=1):
    i = nid('g')
    return i, f'<linearGradient id="{i}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">' + ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stops) + '</linearGradient>'


def fillrect(x, y, w, h, stops, op=1):
    i, d = vgrad(stops)
    return f'<defs>{d}</defs><rect x="{x}" y="{y}" width="{w}" height="{h}" fill="url(#{i})" opacity="{op}"/>'


def vignette(k=.22):
    i = nid('g')
    return (f'<defs><radialGradient id="{i}" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#1D2B53" stop-opacity="0"/>'
            f'<stop offset="1" stop-color="#1D2B53" stop-opacity="{k * 2.2}"/></radialGradient></defs><rect width="{W}" height="{H}" fill="url(#{i})"/>')


def floor_tiles(y0, c1, c2, n=9, rows=10, vx=360, vy=None, op=.35):
    """透视地砖：消失点在地平线上方。"""
    vy = vy if vy is not None else y0 - 520
    o = fillrect(0, y0, W, H - y0, [(0, c1), (1, c2)])
    for k in range(-n, n + 1):
        x = vx + k * 110
        x0 = vx + (x - vx) * (y0 - vy) / (H - vy)
        o += f'<path d="M{x0:.0f} {y0} L{x:.0f} {H}" stroke="{drk(c2, .3)}" stroke-width="2" opacity="{op}"/>'
    y = y0; g = 14
    while y < H:
        o += f'<path d="M0 {y:.0f} L{W} {y:.0f}" stroke="{drk(c2, .3)}" stroke-width="2" opacity="{op}"/>'
        y += g; g *= 1.28
    return o


def far_trees(y, col, n=9, seed=1, h=120):
    rnd = random.Random(seed)
    o = ''
    for k in range(n):
        x = k * W / (n - 1) + rnd.uniform(-30, 30); r = rnd.uniform(.7, 1.2) * h * .5
        o += f'<circle cx="{x:.0f}" cy="{y - r * .4:.0f}" r="{r:.0f}"/><circle cx="{x + r * .7:.0f}" cy="{y - r * .1:.0f}" r="{r * .75:.0f}"/>'
    return f'<g fill="{col}" filter="url(#b4)">{o}<rect x="0" y="{y - 10}" width="{W}" height="60"/></g>'


def far_roofs(y, col, seed=2):
    rnd = random.Random(seed)
    o = ''; x = -20
    while x < W:
        w = rnd.uniform(70, 140); h = rnd.uniform(50, 150)
        o += f'<rect x="{x:.0f}" y="{y - h:.0f}" width="{w:.0f}" height="{h + 80:.0f}"/>'
        if rnd.random() < .4:
            o += f'<path d="M{x + w * .2:.0f} {y - h:.0f} Q{x + w * .5:.0f} {y - h - 50:.0f} {x + w * .8:.0f} {y - h:.0f}Z"/>'
        for wx in range(int(x + 12), int(x + w - 12), 26):
            o += f'<rect x="{wx}" y="{y - h + 20:.0f}" width="10" height="14" fill="#FFE6A8" opacity=".55"/>'
        x += w + rnd.uniform(-10, 10)
    return f'<g fill="{col}" filter="url(#b2)">{o}</g>'


def hanging_garland_edge(col1=ORANGE, col2=YEL, y=0, n=7, depth=120, seed=3, leafc=GREEN):
    """近景：顶部垂下来的花环弧，压住画面上缘。"""
    rnd = random.Random(seed)
    o = ''
    for k in range(n):
        x0 = k * W / n - 10; x1 = (k + 1) * W / n + 10
        for j in range(13):
            u = j / 12
            x = x0 + (x1 - x0) * u; yy = y + 10 + math.sin(u * math.pi) * depth * rnd.uniform(.8, 1)
            o += marigold(x, yy, 12, col1 if j % 2 else col2, k * 20 + j, 2.6, 2)
        o += marigold(x0 + 4, y + 30, 10, col2, k, 2.4, 2)
        for j in range(3):
            o += marigold(x0 + 4, y + 50 + j * 20, 9, [col1, col2, RED][j], k * 3 + j, 2.2, 2)
    return o


def side_drape(col, trim=GOLD, side=-1, top=0, bot=900, wd=90):
    """近景：侧边棚布，带金边，收成束。"""
    x = 0 if side < 0 else W
    s = side * -1
    d = f'M{x} {top} L{x + s * wd} {top} Q{x + s * wd * .5} {bot * .45} {x + s * wd * .25} {bot * .62} Q{x + s * wd * .6} {bot * .8} {x + s * wd * .4} {bot} L{x} {bot}Z'
    inner = ''.join(line(f'M{x + s * k * wd / 5:.0f} {top} Q{x + s * k * wd / 9:.0f} {bot * .5:.0f} {x + s * k * wd / 12:.0f} {bot * .62:.0f}', drk(col, .3), 3, .5) for k in range(1, 5))
    return vol(path(d), col, sw=5, inner=inner) + zari(f'M{x + s * wd} {top} Q{x + s * wd * .5} {bot * .45} {x + s * wd * .25} {bot * .62}', trim, 4) + \
        vol(rect(x + s * wd * .25 - 18 if s > 0 else x + s * wd * .25 - 18, bot * .6, 36, 16, 6), trim, 'metal', sw=3)


def arch_path(x, y, w, h, top=None):
    """拱门（尖拱/圆拱）外形：x,y 左下角。"""
    top = top or w * .5
    return f'M{x} {y} L{x} {y - h + top} Q{x} {y - h} {x + w / 2} {y - h - top * .25} Q{x + w} {y - h} {x + w} {y - h + top} L{x + w} {y}Z'


def jaali_window(x, y, w, h, frame='#C8913E', glowc='#FFD98A'):
    cid = nid('c')
    lat = ''.join(f'<path d="M{x + k * 14} {y - h} l{h} {h} M{x + k * 14} {y - h} l{-h} {h}" stroke="{frame}" stroke-width="3"/>' for k in range(-6, int(w / 14) + 8))
    shape = arch_path(x, y, w, h)
    return (f'<defs><clipPath id="{cid}"><path d="{shape}"/></clipPath></defs>'
            + f'<path d="{shape}" fill="{glowc}"/>' + f'<g clip-path="url(#{cid})">{lat}</g>'
            + f'<path d="{shape}" fill="none" stroke="{INK}" stroke-width="5"/><path d="{shape}" fill="none" stroke="{frame}" stroke-width="2.4" transform="translate(0 0)"/>')


def column(x, y0, y1, c='#F1D6A8', w=56):
    return vol(rect(x - w / 2, y0, w, y1 - y0, 4), c, sw=5, inner=''.join(line(f'M{x - w / 2 + k * w / 5:.0f} {y0} L{x - w / 2 + k * w / 5:.0f} {y1}', drk(c, .2), 2, .5) for k in range(1, 5))) + \
        vol(rect(x - w / 2 - 10, y0 - 22, w + 20, 24, 4), lit(c, .1), sw=4.5) + vol(rect(x - w / 2 - 12, y1 - 6, w + 24, 26, 4), drk(c, .05), sw=4.5)


def bunting(x0, y0, x1, y1, sag, cols, n=12, size=26):
    o = line(f'M{x0} {y0} Q{(x0 + x1) / 2} {(y0 + y1) / 2 + sag * 2} {x1} {y1}', INK, 2.4)
    for k in range(n):
        u = (k + .5) / n
        x = (1 - u) ** 2 * x0 + 2 * u * (1 - u) * (x0 + x1) / 2 + u * u * x1
        y = (1 - u) ** 2 * y0 + 2 * u * (1 - u) * ((y0 + y1) / 2 + sag * 2) + u * u * y1
        c = cols[k % len(cols)]
        o += vol(poly([(x - size / 2, y), (x + size / 2, y), (x, y + size * 1.1)]), c, sw=2.6, d=2)
    return o


def lights_line(x0, y0, x1, y1, sag, n, cols=None, r=4):
    cols = cols or ['#FFE27A']
    o = line(f'M{x0} {y0} Q{(x0 + x1) / 2} {(y0 + y1) / 2 + sag * 2} {x1} {y1}', '#3A2A3A', 2)
    for k in range(n):
        u = (k + .5) / n
        x = (1 - u) ** 2 * x0 + 2 * u * (1 - u) * (x0 + x1) / 2 + u * u * x1
        y = (1 - u) ** 2 * y0 + 2 * u * (1 - u) * ((y0 + y1) / 2 + sag * 2) + u * u * y1
        c = cols[k % len(cols)]
        o += glow(x, y + 3, r * 4, c, .6) + f'<circle cx="{x:.0f}" cy="{y + 3:.0f}" r="{r}" fill="{lit(c, .5)}" stroke="{INK}" stroke-width="1.4"/>'
    return o


def stars_sky(y1, n=40, seed=5):
    rnd = random.Random(seed)
    return ''.join(f'<circle cx="{rnd.uniform(0, W):.0f}" cy="{rnd.uniform(0, y1):.0f}" r="{rnd.uniform(.8, 2.2):.1f}" fill="#fff" opacity="{rnd.uniform(.4, .9):.2f}"/>' for _ in range(n))


def potted(x, y, s=1, pot=CLAY, leafc=GREEN, flower=None):
    o = shadow(x, y + 4, 34 * s, 8 * s)
    for k in range(7):
        a = -150 + k * 20
        o += leaf(x, y - 50 * s, 46 * s, 13 * s, a, leafc if k % 2 else mix(leafc, '#2E6B2A', .4), 2.6)
    if flower:
        for k in range(3):
            o += marigold(x - 22 * s + k * 22 * s, y - 84 * s + (k % 2) * 14 * s, 11 * s, flower, k, 2.4, 2)
    o += vol(path(f'M{x - 32 * s} {y - 54 * s} L{x + 32 * s} {y - 54 * s} L{x + 24 * s} {y} L{x - 24 * s} {y}Z'), pot, sw=4, tex='nz',
             inner=zari(f'M{x - 30 * s} {y - 40 * s} L{x + 30 * s} {y - 40 * s}', GOLD, 2.4))
    return o


# ═══════════════════════════════ bg_board：婚礼帐篷内景
def bg_board():
    o = fillrect(0, 0, W, H, [(0, '#8E3B5A'), (.45, '#C8603E'), (1, '#E89A4A')])
    # 远景：帐篷布条纹（低饱和，模糊）
    st = ''.join(f'<path d="M{360 + (k - .5) * 40} -40 L{360 + (k - .5) * 160} 760 L{360 + (k + .5) * 160} 760 L{360 + (k + .5) * 40} -40Z" fill="{["#F3C9A0", "#D9766A"][k % 2]}"/>' for k in range(-6, 7))
    o += f'<g opacity=".55" filter="url(#b4)">{st}</g>'
    o += fillrect(0, 0, W, 760, [(0, '#5B2A6E'), (.6, '#5B2A6E'), (1, '#5B2A6E')], .18)
    # 远处的灯串
    for k in range(4):
        o += f'<g opacity=".7" filter="url(#b1)">' + lights_line(-20, 120 + k * 90, 740, 150 + k * 90, 40, 18, ['#FFE9A0', '#FFC0A0'], 3) + '</g>'
    # 中景：两侧木柱 + 花缠绕
    for x in (40, 680):
        o += vol(rect(x - 18, 0, 36, 1280, 4), '#8A4A2A', sw=4, inner=wood_lines(x - 18, 0, 36, 1280, '#6A3A20', 8, x))
        for k in range(12):
            o += marigold(x + math.sin(k * 1.3) * 12, 160 + k * 90, 13, ORANGE if k % 2 else YEL, k + x, 2.6, 2)
    # 舞台：棋盘后面的花纹地毯（让棋盘区和背景分开）
    pid, pd = pattern_def('flower', '#8E1F3A', '#B5394F', 34)
    o += f'<defs>{pd}</defs>' + shadow(360, 1190, 360, 30, .35)
    o += vol(rect(14, 288, 692, 900, 34), '#8E1F3A', sw=6, grad=f'url(#{pid})', inner=f'<rect x="14" y="288" width="692" height="900" fill="#2A1030" opacity=".18"/>')
    o += f'<rect x="30" y="304" width="660" height="868" rx="24" fill="none" stroke="{GOLD}" stroke-width="5"/>'
    o += f'<rect x="42" y="316" width="636" height="844" rx="18" fill="none" stroke="#FFE6A0" stroke-width="2" stroke-dasharray="3 9" stroke-linecap="round"/>'
    o += mehndi_edge(30, 304, 660, 868, '#F2C14E', 1.3, 20)
    for (cx, cy, r) in [(30, 304, 0), (690, 304, 90), (690, 1172, 180), (30, 1172, 270)]:
        o += f'<g transform="translate({cx} {cy}) rotate({r})">' + paisley(34, 18, 1.2, 20, GOLD, '#B5394F', 2) + paisley(18, 34, 1.2, 70, GOLD, '#B5394F', 2) + \
            f'<circle cx="10" cy="10" r="8" fill="{GOLD}" stroke="{INK}" stroke-width="2"/></g>'
    # 地毯上的流苏
    o += ''.join(line(f'M{x} 1188 L{x} 1206', GOLD, 3) for x in range(40, 690, 18))
    # 近景：顶部垂下的花环 + 两角花簇
    o += hanging_garland_edge(ORANGE, YEL, -16, 6, 70, 4)
    o += vignette(.2)
    return o


BOARD_AMBIENT = [
    {'type': 'lights', 'points': [[0, 136], [180, 176], [360, 186], [540, 176], [720, 146]], 'note': '远处灯串闪烁（4 条，y≈120/210/300/390）'},
    {'type': 'garland_sway', 'rect': [0, 0, 720, 110], 'note': '顶部花环轻轻摆动'},
    {'type': 'dust', 'rect': [60, 120, 600, 1100], 'note': '暖色光尘慢慢上浮'},
    {'type': 'petals', 'rect': [0, -40, 720, 40], 'note': '偶尔飘落花瓣（橙/黄）'},
]


# ═══════════════════════════════ 七个场景背景
def venue(n):
    o = f'<rect width="{W}" height="{H}" fill="#8A6A7A"/>'
    if n == 1:  # Roka：家里庭院，黄昏
        o += fillrect(0, 0, W, 360, [(0, '#5B4A9A'), (.5, '#E77A6A'), (1, '#FFC37A')])
        o += far_roofs(300, '#9A6A8A', 11)
        o += fillrect(0, 170, W, 520, [(0, '#F2C089'), (1, '#E0A266')])  # 墙
        o += vol(rect(-10, 160, 740, 30, 0), '#B5462E', sw=5, inner=''.join(paisley(30 + k * 60, 176, .6, 90, GOLD) for k in range(12)))
        o += f'<g opacity=".12">' + ''.join(f'<circle cx="{random.Random(k).uniform(0, 720):.0f}" cy="{random.Random(k + 99).uniform(200, 680):.0f}" r="{random.Random(k + 7).uniform(8, 30):.0f}" fill="#8A4A2A"/>' for k in range(30)) + '</g>'
        o += vol(path(arch_path(250, 660, 220, 380, 100)), '#7A3A22', sw=6, inner=wood_lines(250, 300, 220, 360, '#5A2A18', 7, 3))
        o += vol(path('M262 660 L262 400 Q262 302 360 292 L360 660Z'), '#9A4E2E', sw=4, inner=''.join(vol(circ(300 + c * 40, 400 + r * 70, 6), GOLD, 'rad', sw=2) for r in range(4) for c in range(2)))
        o += vol(path('M360 660 L360 292 Q458 302 458 400 L458 660Z'), '#8A4428', sw=4, inner=''.join(vol(circ(380 + c * 40, 400 + r * 70, 6), GOLD, 'rad', sw=2) for r in range(4) for c in range(2)))
        o += f'<path d="{arch_path(250, 660, 220, 380, 100)}" fill="none" stroke="{GOLD}" stroke-width="5"/>'
        for x in (130, 590):
            o += jaali_window(x - 50, 520, 100, 190)
        o += column(70, 200, 700) + column(650, 200, 700)
        o += floor_tiles(680, '#D9A06A', '#B8744A', 7, op=.3)
        o += f'<rect x="0" y="680" width="{W}" height="14" fill="#8A4A2A" opacity=".35"/>'
        o += potted(40, 760, .9, CLAY, GREEN) + potted(680, 760, .9, CLAY, GREEN)
    elif n == 2:  # Haldi：黄色院子，白天
        o += fillrect(0, 0, W, 360, [(0, '#7FC8F0'), (1, '#CFF0FF')])
        o += far_trees(330, '#8FBF8A', 8, 3, 160)
        o += fillrect(0, 220, W, 470, [(0, '#FFE07A'), (1, '#F2C04A')])
        o += vol(rect(-10, 210, 740, 26, 0), '#F2862D', sw=5, inner=dots_row(10, 223, 710, 223, 36, 3, '#FFF4DC'))
        for x in (90, 270, 450, 630):
            o += vol(path(arch_path(x - 70, 640, 140, 330, 70)), '#E8A83A', sw=5, inner=fillrect(x - 70, 300, 140, 340, [(0, '#C9862A'), (1, '#E8A83A')], .8)) + \
                f'<path d="{arch_path(x - 70, 640, 140, 330, 70)}" fill="none" stroke="#FFF4DC" stroke-width="4" transform="translate(0 0)"/>'
        o += floor_tiles(670, '#FFF0C8', '#E8C88A', 8, op=.28)
        o += f'<rect x="0" y="670" width="{W}" height="12" fill="#C9862A" opacity=".35"/>'
    elif n == 3:  # Mehendi 花园，傍晚
        o += fillrect(0, 0, W, 520, [(0, '#F49AB0'), (.6, '#FFD0A0'), (1, '#FFE8C0')])
        o += far_trees(420, '#A8B88A', 10, 5, 200) + far_trees(520, '#7FA86A', 9, 6, 180)
        for x in range(-20, 760, 56):
            o += vol(circ(x, 600, 46), '#4E9F3D', 'rad', sw=4)  # 树篱
        o += vol(rect(-10, 590, 740, 80, 0), '#4E9F3D', sw=0, rim=False)
        o += ''.join(f'<circle cx="{x}" cy="{590 + (x * 7) % 50}" r="6" fill="{["#FF6FA8", YEL, "#fff"][x % 3]}" stroke="{INK}" stroke-width="1.6"/>' for x in range(10, 720, 37))
        o += fillrect(0, 660, W, 620, [(0, '#8CCB5A'), (1, '#5FA040')])
        rnd = random.Random(9)
        o += ''.join(f'<path d="M{x:.0f} {y:.0f} l-3 -9 M{x:.0f} {y:.0f} l3 -8 M{x:.0f} {y:.0f} l0 -11" stroke="#3E7A2A" stroke-width="2" opacity=".6"/>' for x, y in [(rnd.uniform(0, 720), rnd.uniform(680, 1280)) for _ in range(90)])
        o += vol(path('M300 1280 Q340 900 360 660 Q380 900 420 1280Z'), '#E8D2A0', sw=0, rim=False, tex='nz')  # 小径
    elif n == 4:  # Sangeet 舞台，夜晚室内
        o += fillrect(0, 0, W, H, [(0, '#2A1A4A'), (.5, '#4A2A6A'), (1, '#3A2050')])
        o += ''.join(f'<path d="M{360 + k * 30} 0 L{360 + k * 140} 640 L{360 + k * 140 + 60} 640 Z" fill="#FFE6FF" opacity=".05"/>' for k in range(-4, 4))
        o += stars_sky(500, 50, 8)
        o += vol(rect(-10, 560, 740, 120, 0), '#7A3A2A', sw=5, inner=wood_lines(0, 560, 720, 120, '#5A2A18', 4, 2) + zari('M0 572 L720 572', GOLD, 4))  # 舞台
        o += vol(path('M-10 0 L140 0 Q90 300 120 680 L-10 680Z'), '#9E1F3A', sw=5, inner=''.join(line(f'M{x} 0 Q{x - 20} 340 {x} 680', '#6A0F22', 4, .6) for x in (20, 60, 100)))
        o += vol(path('M730 0 L580 0 Q630 300 600 680 L730 680Z'), '#9E1F3A', sw=5, inner=''.join(line(f'M{x} 0 Q{x + 20} 340 {x} 680', '#6A0F22', 4, .6) for x in (700, 660, 620)))
        o += vol(rect(-10, 0, 740, 60, 0), '#9E1F3A', sw=5, inner=zari('M0 50 L720 50', GOLD, 4) + ''.join(f'<path d="M{x} 56 q20 30 40 0" fill="#9E1F3A" stroke="{INK}" stroke-width="3"/>' for x in range(0, 720, 40)))
        o += floor_tiles(680, '#5A3A2A', '#3A2018', 8, op=.35)
    elif n == 5:  # Baraat 街道，傍晚
        o += fillrect(0, 0, W, 560, [(0, '#3A3A7A'), (.55, '#C86A8A'), (1, '#FFB47A')])
        o += stars_sky(240, 30, 4)
        o += fillrect(0, 540, W, 200, [(0, '#B07A8A'), (1, '#8A7A8A')]) + far_roofs(560, '#7A5A8A', 21)
        for side in (-1, 1):
            x0 = 0 if side < 0 else W
            for k, (cl, y) in enumerate([('#E8A86A', 140), ('#E87A6A', 260)]):
                w = 170 - k * 50
                xx = x0 if side < 0 else x0 - w
                o += vol(rect(xx, y, w, 760 - y, 0), cl, sw=5, inner=''.join(jaali_window(xx + 30 + j * 0, y + 150 + r * 170, 70, 110, '#8A4A2A', '#FFD98A') for r in range(2) for j in range(1)) +
                         ''.join(f'<rect x="{xx}" y="{y + 280 + r * 170}" width="{w}" height="10" fill="{drk(cl, .3)}"/>' for r in range(2)))
        o += fillrect(0, 720, W, 560, [(0, '#8A8090'), (1, '#6A6070')])  # 路面
        o += f'<path d="M0 760 L720 760 L720 790 L0 790Z" fill="#B8A8A0"/>'
        o += ''.join(f'<path d="M{360 - 6 + (k * k) * 1.2} {800 + k * 60} L{360 + 6 + k * k * 1.2} {800 + k * 60} L{360 + 9 + k * k * 1.2} {830 + k * 70} L{360 - 9 + k * k * 1.2} {830 + k * 70}Z" fill="#E8E0D0" opacity=".7"/>' for k in range(0, 1))
    elif n == 6:  # Mandap：夜晚草坪
        o += fillrect(0, 0, W, 600, [(0, '#1E2A5A'), (.6, '#6A3A7A'), (1, '#E88A7A')])
        o += stars_sky(400, 60, 6)
        o += f'<circle cx="590" cy="130" r="44" fill="#FFF4D6" opacity=".9"/>' + glow(590, 130, 110, '#FFF4D6', .4)
        o += far_trees(560, '#4A3A6A', 10, 7, 180)
        o += ''.join(f'<g opacity=".7" filter="url(#b1)">' + lights_line(x, 480, x + 200, 500, 20, 9, ['#FFE9A0'], 2.4) + '</g>' for x in (-40, 180, 400, 600))
        o += fillrect(0, 600, W, 680, [(0, '#3E6A3A'), (1, '#2E5030')])
        o += vol(path('M140 760 L580 760 L640 900 L80 900Z'), '#E8D2B0', sw=5, inner=''.join(line(f'M{100 + k * 50} 900 L{150 + k * 40} 760', '#C8A880', 2, .5) for k in range(11)))  # 平台
        o += vol(path('M80 900 L640 900 L640 930 L80 930Z'), '#C8A070', sw=5)
    elif n == 7:  # Reception 大厅，夜晚
        o += fillrect(0, 0, W, H, [(0, '#3A1E3A'), (.5, '#6A3048'), (1, '#4A2A3A')])
        for x in (60, 240, 480, 660):
            o += f'<path d="{arch_path(x - 70, 560, 140, 420, 70)}" fill="#1E2050"/>' + stars_sky(0, 0) + \
                f'<g clip-path="none">' + ''.join(f'<circle cx="{x - 50 + (k * 37) % 100}" cy="{230 + (k * 53) % 300}" r="1.6" fill="#fff" opacity=".7"/>' for k in range(9)) + '</g>' + \
                f'<path d="{arch_path(x - 70, 560, 140, 420, 70)}" fill="none" stroke="{INK}" stroke-width="6"/><path d="{arch_path(x - 70, 560, 140, 420, 70)}" fill="none" stroke="{GOLD}" stroke-width="3"/>'
        for x in (150, 570):
            o += column(x, 100, 640, '#F4E4CC', 50)
        o += vol(rect(-10, 40, 740, 50, 0), '#F4E4CC', sw=5, inner=zari('M0 80 L720 80', GOLD, 4) + ''.join(paisley(30 + k * 60, 62, .6, 90, '#C8A070') for k in range(12)))
        o += floor_tiles(660, '#E8D8C8', '#B8A0A0', 8, op=.25)
        o += ''.join(f'<path d="M{360 + k * 60} 660 L{360 + k * 260} 1280" stroke="#fff" stroke-width="6" opacity=".05"/>' for k in range(-3, 4))
        o += fillrect(0, 660, W, 30, [(0, '#2A1A2A'), (1, '#2A1A2A')], .25)
    o += vignette(.2)
    return o


# ═══════════════════════════════ 装修件（参数化：同造型 3 套配色）
PAL = {  # 每章 3 种风格：(主色, 副色, 点缀)
    1: [('#FF9F1C', '#E23B4E', GOLD), ('#F06EA9', '#7B4FC9', GOLD), ('#1FA398', '#FFD23C', '#FFF4DC')],
    2: [('#FFD23C', '#FF9F1C', '#5BBA47'), ('#FFE680', '#F2862D', '#E23B4E'), ('#F7C948', '#5BBA47', '#FFFFFF')],
    3: [('#4E9F3D', '#F06EA9', GOLD), ('#E84A7F', '#FFD23C', '#5BBA47'), ('#7B4FC9', '#FF9F1C', '#FFF4DC')],
    4: [('#7B4FC9', '#F06EA9', GOLD), ('#1FA398', '#FFD23C', '#FFF4DC'), ('#E23B4E', '#FFC93C', '#FFF4DC')],
    5: [('#E23B4E', '#FFC93C', '#FFF4DC'), ('#3FA9F5', '#FF9F1C', GOLD), ('#5BBA47', '#F06EA9', GOLD)],
    6: [('#E23B4E', '#FF9F1C', GOLD), ('#FFF4DC', '#F06EA9', GOLD), ('#F2862D', '#FFD23C', '#5BBA47')],
    7: [('#F4E4CC', '#E84A7F', GOLD), ('#7B4FC9', '#FFC0D8', GOLD), ('#1FA398', '#FFF4DC', GOLD)],
}


def fl(i, p):  # 花色轮换
    return [p[1], YEL, ORANGE, p[0] if p[0] not in ('#FFF4DC', '#F4E4CC') else PINK][i % 4]


def swag_garland(w, h, p, n=3, strands=True, leaves=False):
    o = ''
    if leaves:
        o += vol(rect(6, 8, w - 12, 18, 8), drk(p[1], .1), sw=4, inner=zari(f'M10 17 L{w - 10} 17', p[2], 3))
        for x in range(14, w - 10, 16):
            o += leaf(x, 24, 30, 9, 100, BANANA if x % 32 else '#4E9F3D', 2.2, False)
    for k in range(n):
        x0 = k * w / n; x1 = (k + 1) * w / n
        for j in range(15):
            u = j / 14
            x = x0 + (x1 - x0) * u; y = (30 if leaves else 16) + math.sin(u * math.pi) * (h * .36)
            o += marigold(x, y, 12, fl(j, p), k * 30 + j, 2.6, 2)
    if strands:
        for k in range(n + 1):
            x = k * w / n
            x = min(max(x, 14), w - 14)
            for j in range(int(h / 26) - 1):
                o += marigold(x, 40 + j * 24, 9.5, fl(j + 1, p), k * 9 + j, 2.2, 2)
            o += vol(path(f'M{x - 6} {40 + (int(h / 26) - 1) * 24 - 10} L{x + 6} {40 + (int(h / 26) - 1) * 24 - 10} L{x + 9} {40 + (int(h / 26) - 1) * 24 + 8} L{x - 9} {40 + (int(h / 26) - 1) * 24 + 8}Z'), p[1], sw=2.4)
    return o


def string_lights(w, h, p, rows=2):
    o = ''
    cols = [p[2] if p[2] not in ('#FFF4DC', '#FFFFFF') else '#FFE27A', '#FFE27A', p[1], '#FFF4DC']
    for r in range(rows):
        y = 16 + r * (h - 40) / max(1, rows - 1) * .6
        for k in range(3):
            x0 = k * w / 3; x1 = (k + 1) * w / 3
            o += lights_line(x0, y, x1, y, (h - 40) * .25, 8, cols, 5)
    return o


def rangoli(w, h, p):
    cx, cy, rx, ry = w / 2, h / 2, w / 2 - 8, h / 2 - 8
    o = shadow(cx, cy + 6, rx, ry, .12)
    rings = [(1, p[0]), (.82, p[2]), (.68, p[1]), (.5, YEL), (.34, p[0]), (.18, '#fff')]
    for k, (f, c) in enumerate(rings):
        o += f'<ellipse cx="{cx}" cy="{cy}" rx="{rx * f:.0f}" ry="{ry * f:.0f}" fill="{c}" stroke="{INK}" stroke-width="{3 if k == 0 else 1.6}" opacity=".95"/>'
        if k in (0, 2):
            m = 16 if k == 0 else 10
            for j in range(m):
                a = j * 2 * math.pi / m
                x, y = cx + math.cos(a) * rx * f * .9, cy + math.sin(a) * ry * f * .9
                o += f'<ellipse cx="{x:.0f}" cy="{y:.0f}" rx="{rx * .07:.0f}" ry="{ry * .09:.0f}" fill="{rings[k + 1][1]}" stroke="{INK}" stroke-width="1.4" transform="rotate({math.degrees(a):.0f} {x:.0f} {y:.0f})"/>'
    o += ''.join(f'<circle cx="{cx + math.cos(j * math.pi / 12) * rx * .6:.0f}" cy="{cy + math.sin(j * math.pi / 12) * ry * .6:.0f}" r="3" fill="#fff"/>' for j in range(24))
    o += ''.join(f'<path d="M{cx + math.cos(j * math.pi / 4) * rx * .2:.0f} {cy + math.sin(j * math.pi / 4) * ry * .2:.0f} L{cx + math.cos(j * math.pi / 4 + .2) * rx * .42:.0f} {cy + math.sin(j * math.pi / 4 + .2) * ry * .42:.0f} L{cx + math.cos(j * math.pi / 4 - .2) * rx * .42:.0f} {cy + math.sin(j * math.pi / 4 - .2) * ry * .42:.0f}Z" fill="{p[2]}" stroke="{INK}" stroke-width="1.2"/>' for j in range(8))
    o += f'<ellipse cx="{cx - rx * .4}" cy="{cy - ry * .45}" rx="{rx * .25}" ry="{ry * .1}" fill="#fff" opacity=".3"/>'
    # 角上的小 diya
    o += diya(cx - rx * .95, cy + 4, .55) + diya(cx + rx * .9, cy + 4, .55)
    return o


def diya_row(w, h, p, n=9):
    o = ''
    for k in range(n):
        x = 40 + k * (w - 80) / (n - 1)
        y = h - 30 - (k % 2) * 8
        o += f'<ellipse cx="{x}" cy="{y + 14}" rx="22" ry="6" fill="{p[1]}" opacity=".8"/>'
        o += shadow(x, y + 14, 30, 6) + diya(x - 4, y, .8, CLAY if k % 2 else mix(CLAY, p[0], .35))
        if k < n - 1:
            o += marigold(x + (w - 80) / (n - 1) / 2, y + 12, 7, fl(k, p), k, 2, 2)
    return o


def pillar_wrap(w, h, p):
    o = ''
    for k in range(int(h / 26)):
        y = 30 + k * 26
        x = w / 2 + math.sin(k * .9) * (w / 2 - 18)
        o += marigold(x, y, 13 if math.cos(k * .9) > 0 else 10, fl(k, p), k, 2.6, 2)
        if k % 3 == 0:
            o += leaf(x, y + 6, 22, 7, 20 if x < w / 2 else 160, GREEN, 2, False)
    o += vol(path(f'M{w / 2 - 30} 14 Q{w / 2} -4 {w / 2 + 30} 14 Q{w / 2} 30 {w / 2 - 30} 14Z'), p[1], sw=3)
    for j in range(5):
        o += marigold(w / 2 - 24 + j * 12, 18, 10, fl(j, p), j + 50, 2.2, 2)
    return o


def swing(w, h, p):
    o = shadow(w / 2, h - 10, w * .45, 14)
    # 木架
    for x in (24, w - 24):
        o += vol(path(f'M{x - 10} {h - 10} L{x - 4} 30 L{x + 4} 30 L{x + 10} {h - 10}Z'), WOOD, sw=4.5, inner=wood_lines(x - 10, 40, 20, h - 60, drk(WOOD, .4), 4, x))
    o += vol(rect(8, 16, w - 16, 24, 8), WOOD, sw=4.5, inner=wood_lines(8, 16, w - 16, 24, drk(WOOD, .4), 1, 3) + zari(f'M14 28 L{w - 14} 28', p[2], 2.4))
    sy = h * .66
    for x in (60, w - 60):
        o += line(f'M{x} 40 L{x} {sy}', '#9A9AAA', 5) + line(f'M{x} 40 L{x} {sy}', INK, 1.4, .6)
        for j in range(int((sy - 50) / 24)):
            o += marigold(x, 54 + j * 24, 8, fl(j, p), j + x, 2, 2)
    pid, pd = pattern_def('flower', p[0], lit(p[0], .4), 16)
    o += f'<defs>{pd}</defs>' + vol(rect(40, sy - 8, w - 80, 28, 8), p[0], sw=4.5, grad=f'url(#{pid})', inner=zari(f'M44 {sy + 14} L{w - 44} {sy + 14}', p[2], 3))
    o += vol(rect(50, sy - 30, 60, 26, 12), p[1], 'rad', sw=3.4) + vol(rect(w - 110, sy - 30, 60, 26, 12), p[1], 'rad', sw=3.4)
    o += ''.join(line(f'M{x} {sy + 20} L{x} {sy + 34}', p[2], 2.4) for x in range(50, int(w - 40), 12))
    return o


def cushions(w, h, p):
    pid, pd = pattern_def('paisley', p[0], lit(p[0], .35), 22)
    o = f'<defs>{pd}</defs>' + shadow(w / 2, h - 14, w * .48, 14)
    o += vol(path(f'M12 {h * .5} L{w - 12} {h * .5} L{w - 4} {h - 18} L4 {h - 18}Z'), p[0], sw=4.5, grad=f'url(#{pid})', inner=zari(f'M6 {h - 30} L{w - 6} {h - 30}', p[2], 4))
    o += vol(path(f'M12 {h * .5} L{w - 12} {h * .5} L{w - 24} {h * .5 - 16} L24 {h * .5 - 16}Z'), lit(p[0], .2), sw=4)
    for k, x in enumerate([w * .26, w * .74]):
        o += vol(ell(x, h * .36, w * .2, h * .2), p[1], 'rad', sw=4, inner=zari(f'M{x - w * .2} {h * .36} L{x + w * .2} {h * .36}', p[2], 2.4))
    o += vol(rect(4, h * .32, 26, h * .4, 12), p[1], 'rad', sw=4) + vol(rect(w - 30, h * .32, 26, h * .4, 12), p[1], 'rad', sw=4)
    return o


def tea_table(w, h, p):
    o = shadow(w / 2, h - 10, w * .42, 10)
    for x in (w * .2, w * .8):
        o += vol(rect(x - 6, h * .5, 12, h * .5 - 12, 3), WOOD, sw=3.6)
    pid, pd = pattern_def('dots', p[0], lit(p[0], .45), 12)
    o += f'<defs>{pd}</defs>' + vol(path(f'M6 {h * .46} L{w - 6} {h * .46} L{w - 14} {h * .64} L14 {h * .64}Z'), p[0], sw=4.5, grad=f'url(#{pid})', inner=zari(f'M12 {h * .6} L{w - 12} {h * .6}', p[2], 3))
    o += ''.join(line(f'M{x} {h * .64} L{x} {h * .64 + 10}', p[2], 2.2) for x in range(20, int(w - 14), 10))
    # 茶壶 + 杯子 + 甜点
    tx = w * .32
    o += vol(path(f'M{tx - 26} {h * .44} Q{tx - 32} {h * .2} {tx} {h * .18} Q{tx + 32} {h * .2} {tx + 26} {h * .44}Z'), BRASS, 'metal', sw=4)
    o += line(f'M{tx + 26} {h * .3} Q{tx + 44} {h * .28} {tx + 48} {h * .16}', INK, 7) + line(f'M{tx + 26} {h * .3} Q{tx + 44} {h * .28} {tx + 48} {h * .16}', BRASS, 3.6)
    o += vol(ell(tx, h * .17, 9, 5), GOLD, 'metal', sw=2.4) + steam(tx + 48, h * .12, .5, .5)
    for k, x in enumerate([w * .6, w * .74]):
        o += vol(path(f'M{x - 11} {h * .34} L{x + 11} {h * .34} L{x + 8} {h * .46} L{x - 8} {h * .46}Z'), '#FFF4DC', sw=2.6) + f'<ellipse cx="{x}" cy="{h * .34}" rx="10" ry="3" fill="#B5702E"/>'
    o += vol(ell(w * .88, h * .44, 18, 5), SILVER, 'metal', sw=2.4) + laddu(w * .84, h * .38, 7, 1, ORANGE, 2) + laddu(w * .92, h * .38, 7, 2, ORANGE, 2)
    return o


def stool(w, h, p):  # Haldi 矮凳台 chowki
    o = shadow(w / 2, h - 10, w * .46, 14)
    o += vol(path(f'M10 {h * .4} L{w - 10} {h * .4} L{w - 20} {h - 20} L20 {h - 20}Z'), WOOD, sw=4.5, inner=wood_lines(10, h * .45, w - 20, h * .5, drk(WOOD, .4), 3, 2) + ''.join(paisley(40 + k * (w - 80) / 3, h * .7, 1, 90, p[0], None, 2) for k in range(4)))
    pid, pd = pattern_def('stripes', p[0], lit(p[0], .4), 16)
    o += f'<defs>{pd}</defs>' + vol(path(f'M4 {h * .3} L{w - 4} {h * .3} L{w - 10} {h * .44} L10 {h * .44}Z'), p[0], sw=4.5, grad=f'url(#{pid})', inner=zari(f'M8 {h * .4} L{w - 8} {h * .4}', p[2], 3))
    for k in range(int(w / 40)):
        o += marigold(30 + k * 40, h * .46, 10, fl(k, p), k, 2.2, 2)
    o += vol(rect(w * .2, h * .12, w * .2, h * .18, 12), p[1], 'rad', sw=3.6) + vol(rect(w * .6, h * .12, w * .2, h * .18, 12), p[1], 'rad', sw=3.6)
    return o


def drapes(w, h, p, tie=True):
    o = ''
    for side in (0, 1):
        x0 = 0 if side == 0 else w
        s = 1 if side == 0 else -1
        d = f'M{x0} 0 L{x0 + s * w * .34} 0 Q{x0 + s * w * .2} {h * .45} {x0 + s * w * .1} {h * .58} Q{x0 + s * w * .22} {h * .78} {x0 + s * w * .16} {h} L{x0} {h}Z'
        o += vol(path(d), p[0], sw=4.5, op=.95, inner=''.join(line(f'M{x0 + s * w * k / 22:.0f} 0 Q{x0 + s * w * k / 40:.0f} {h * .5} {x0 + s * w * k / 70:.0f} {h * .58}', drk(p[0], .3), 3, .5) for k in range(2, 8)))
        o += zari(f'M{x0 + s * w * .34} 0 Q{x0 + s * w * .2} {h * .45} {x0 + s * w * .1} {h * .58}', p[2] if p[2] != '#5BBA47' else GOLD, 4)
        if tie:
            o += vol(ell(x0 + s * w * .1, h * .58, 16, 10), p[1], 'rad', sw=3)
    # 顶部帷幔
    for k in range(5):
        x0 = k * w / 5; x1 = (k + 1) * w / 5
        o += vol(path(f'M{x0} 0 L{x1} 0 Q{(x0 + x1) / 2} {h * .14} {x0} 0Z'), p[1], sw=4)
        o += marigold(x1, 10, 11, fl(k, p), k, 2.4, 2)
    return o


def marigold_curtain(w, h, p):
    o = vol(rect(4, 4, w - 8, 16, 6), WOOD, sw=4)
    for k in range(int(w / 22)):
        x = 14 + k * 22
        n = int((h - 30) / 22) - (k % 3)
        o += line(f'M{x} 14 L{x} {24 + n * 22}', '#7A2E20', 1.6)
        for j in range(n):
            o += marigold(x, 30 + j * 22, 9.5, [p[0], p[1], YEL][(j + k) % 3], k * 40 + j, 2.2, 2)
    return o


def brass_planter(w, h, p):
    o = shadow(w / 2, h - 8, w * .4, 10)
    for k in range(9):
        o += leaf(w / 2, h * .42, h * .36, 13, -160 + k * 18, GREEN if k % 2 else '#3E8A30', 2.6)
    for k in range(5):
        o += marigold(w * .2 + k * w * .15, h * .22 + (k % 2) * 18, 13, fl(k, p), k, 2.4, 2)
    o += vol(path(f'M{w * .16} {h * .44} Q{w * .02} {h * .7} {w * .28} {h - 10} L{w * .72} {h - 10} Q{w * .98} {h * .7} {w * .84} {h * .44}Z'), BRASS, 'metal', sw=4.5,
             inner=zari(f'M{w * .1} {h * .62} Q{w / 2} {h * .7} {w * .9} {h * .62}', p[0], 3) + paisley(w * .35, h * .78, .8, -20, drk(BRASS, .45)) + paisley(w * .65, h * .78, .8, 20, drk(BRASS, .45)))
    o += vol(ell(w / 2, h * .44, w * .35, 9), drk(BRASS, .1), 'metal', sw=4)
    return o


def haldi_jars(w, h, p):
    o = shadow(w / 2, h - 8, w * .46, 10)
    for k, (x, s) in enumerate([(w * .25, .8), (w * .72, .7), (w * .48, 1.0)]):
        cy = h - 14 - 60 * s
        o += vol(path(f'M{x - 40 * s} {cy - 30 * s} Q{x - 56 * s} {cy + 20 * s} {x - 30 * s} {cy + 60 * s} L{x + 30 * s} {cy + 60 * s} Q{x + 56 * s} {cy + 20 * s} {x + 40 * s} {cy - 30 * s}Z'), CLAY if k != 2 else BRASS, 'metal' if k == 2 else 'lin', sw=4, tex=None if k == 2 else 'nz',
                 inner=zari(f'M{x - 46 * s} {cy} Q{x} {cy + 12 * s} {x + 46 * s} {cy}', p[2] if p[2] != '#FFFFFF' else GOLD, 3) + ''.join(f'<circle cx="{x + j * 12 * s}" cy="{cy + 30 * s}" r="{3 * s}" fill="{p[1]}"/>' for j in (-1, 0, 1)))
        o += vol(ell(x, cy - 30 * s, 40 * s, 9 * s), '#F2B800', 'rad', sw=3.4) + vol(ell(x, cy - 34 * s, 30 * s, 6 * s), '#FFD23C', 'rad', sw=0, rim=False)
        o += marigold(x - 18 * s, cy - 38 * s, 8 * s, p[1], k, 2, 2)
    o += vol(ell(w * .9, h - 22, 20, 8), STEEL, 'metal', sw=3) + vol(ell(w * .9, h - 26, 14, 4), '#F2B800', 'rad', sw=0, rim=False)
    return o


def umbrella(w, h, p, pole=True):
    cx, r, top = w / 2, w / 2 - 12, 14
    rim = h * .34 if pole else h * .66
    ry = r * .2
    o = ''
    if pole:
        o += shadow(cx, h - 8, 40, 9) + vol(rect(cx - 6, rim - 10, 12, h - rim - 4, 4), WOOD, sw=3.6) + vol(ell(cx, h - 12, 30, 8), drk(WOOD, .1), sw=3.4)
    n = 8
    pts = [(cx + r * math.cos(math.pi - k * math.pi / n), rim + ry * math.sin(math.pi - k * math.pi / n)) for k in range(n + 1)]
    tr = p[2] if p[2] not in ('#5BBA47', '#FFFFFF', '#FFF4DC') else GOLD
    for k in range(n):
        (x0, y0), (x1, y1) = pts[k], pts[k + 1]
        c0 = (cx + (x0 - cx) * 1.02, top + (rim - top) * .12)
        c1 = (cx + (x1 - cx) * 1.02, top + (rim - top) * .12)
        mx, my = (x0 + x1) / 2, (y0 + y1) / 2 + 20
        d = f'M{cx} {top} Q{c0[0]:.0f} {c0[1]:.0f} {x0:.0f} {y0:.0f} Q{mx:.0f} {my:.0f} {x1:.0f} {y1:.0f} Q{c1[0]:.0f} {c1[1]:.0f} {cx} {top}Z'
        o += vol(path(d), [p[0], p[1]][k % 2], sw=4, rim=k >= n / 2, edge=k < n / 2)
        o += zari(f'M{x0:.0f} {y0:.0f} Q{mx:.0f} {my:.0f} {x1:.0f} {y1:.0f}', tr, 3)
    for (x, y) in pts:
        o += line(f'M{x:.0f} {y:.0f} L{x:.0f} {y + 18:.0f}', GOLD, 2) + f'<circle cx="{x:.0f}" cy="{y + 22:.0f}" r="4.5" fill="{GOLD}" stroke="{INK}" stroke-width="1.6"/>'
    o += vol(circ(cx, top - 2, 9), GOLD, 'metal', sw=3)
    return o


def banana_leaves(w, h, p):
    o = ''
    for k in range(7):
        a = -150 + k * 20
        c = BANANA if k % 2 else '#5BBA47'
        L = h * .9
        o += f'<g transform="rotate({a + 90} {w / 2} {h - 10})">' + vol(path(f'M{w / 2} {h - 10} Q{w / 2 - 40} {h - L * .5} {w / 2} {h - L} Q{w / 2 + 40} {h - L * .5} {w / 2} {h - 10}Z'), c, sw=4,
                                                               inner=line(f'M{w / 2} {h - 10} L{w / 2} {h - L}', lit(c, .4), 3) + ''.join(line(f'M{w / 2} {h - 30 - j * L / 9} l{s * 30} -14', drk(c, .25), 1.6, .7) for j in range(8) for s in (-1, 1))) + '</g>'
    o += vol(path(f'M{w / 2 - 34} {h - 50} L{w / 2 + 34} {h - 50} L{w / 2 + 26} {h - 4} L{w / 2 - 26} {h - 4}Z'), p[0] if p[0] != '#FFE680' else BRASS, 'metal', sw=4)
    for k in range(3):
        o += marigold(w / 2 - 20 + k * 20, h - 54, 10, fl(k, p), k, 2.2, 2)
    return o


def photo_frame(w, h, p, text=False):
    o = shadow(w / 2, h - 8, w * .4, 10)
    for x in (w * .2, w * .8):
        o += vol(path(f'M{x - 6} {h * .7} L{x + 6} {h * .7} L{x + 16} {h - 10} L{x - 16} {h - 10}Z'), WOOD, sw=3.6)
    fx, fy, fw, fh = 14, 14, w - 28, h * .72
    o += vol(rect(fx, fy, fw, fh, 26), p[0], sw=5, inner=f'<rect x="{fx + 26}" y="{fy + 26}" width="{fw - 52}" height="{fh - 52}" rx="14" fill="none" stroke="{p[2] if p[2] != "#FFFFFF" else GOLD}" stroke-width="4"/>' +
             ''.join(paisley(fx + 30 + k * (fw - 60) / 4, fy + 13, .7, 90, '#fff', None, 1.6) for k in range(5)))
    o += f'<rect x="{fx + 30}" y="{fy + 30}" width="{fw - 60}" height="{fh - 60}" rx="12" fill="#000" opacity="0"/>'
    o += f'<rect x="{fx + 30}" y="{fy + 30}" width="{fw - 60}" height="{fh - 60}" rx="12" fill="none" stroke="{INK}" stroke-width="4"/>'
    for k in range(9):
        o += marigold(fx + 8 + k * (fw - 16) / 8, fy + 2 + (k % 2) * 6, 11, fl(k, p), k, 2.4, 2)
    for k in range(4):
        o += marigold(fx + 2, fy + 40 + k * 30, 10, fl(k + 1, p), k + 20, 2.2, 2) + marigold(fx + fw - 2, fy + 40 + k * 30, 10, fl(k + 2, p), k + 30, 2.2, 2)
    return o


def canopy(w, h, p):
    o = ''
    pid, pd = pattern_def('stripes', p[0], lit(p[0], .45), 40)
    o += f'<defs>{pd}</defs>' + vol(path(f'M0 0 L{w} 0 L{w} {h * .45} Q{w / 2} {h * .7} 0 {h * .45}Z'), p[0], sw=5, grad=f'url(#{pid})',
                                   inner=f'<rect width="{w}" height="{h}" fill="#2A1A4A" opacity=".12"/>')
    n = 12
    for k in range(n):
        x0 = k * w / n; x1 = (k + 1) * w / n
        y0 = h * .45 + math.sin(k / n * math.pi) * h * .25 * 0 + (h * .7 - h * .45) * (1 - ((x0 - w / 2) / (w / 2)) ** 2) * .9
        y1 = h * .45 + (h * .7 - h * .45) * (1 - ((x1 - w / 2) / (w / 2)) ** 2) * .9
        o += vol(path(f'M{x0:.0f} {y0 - 6:.0f} L{x1:.0f} {y1 - 6:.0f} Q{(x0 + x1) / 2:.0f} {max(y0, y1) + 40:.0f} {x0:.0f} {y0 - 6:.0f}Z'), p[1], sw=4)
        o += line(f'M{x1:.0f} {y1:.0f} L{x1:.0f} {y1 + 30:.0f}', GOLD, 2) + f'<circle cx="{x1:.0f}" cy="{y1 + 34:.0f}" r="6" fill="{GOLD}" stroke="{INK}" stroke-width="2"/>'
    o += zari(f'M0 {h * .45} Q{w / 2} {h * .7} {w} {h * .45}', p[2], 5)
    return o


def floor_mat(w, h, p):
    pid, pd = pattern_def('check', p[0], lit(p[0], .35), 28)
    o = f'<defs>{pd}</defs>' + shadow(w / 2, h - 10, w * .48, 14, .15)
    o += vol(path(f'M{w * .12} 20 L{w * .88} 20 L{w - 4} {h - 20} L4 {h - 20}Z'), p[0], sw=4.5, grad=f'url(#{pid})', inner=zari(f'M{w * .14} 32 L{w * .86} 32', p[2], 4) + zari(f'M14 {h - 34} L{w - 14} {h - 34}', p[2], 4))
    for k, x in enumerate([w * .22, w * .5, w * .78]):
        o += vol(rect(x - 46, 0, 92, 54, 20), [p[1], lit(p[1], .3), p[1]][k], 'rad', sw=4, inner=paisley(x, 28, 1, 0, '#fff', None, 2))
    return o


def lantern_cluster(w, h, p):
    o = line(f'M0 10 Q{w / 2} 40 {w} 10', INK, 3)
    rnd = random.Random(3)
    for k in range(5):
        x = 40 + k * (w - 80) / 4
        y0 = 10 + math.sin(k / 4 * math.pi) * 28
        L = 60 + (k % 3) * 50
        o += line(f'M{x} {y0} L{x} {y0 + L}', INK, 2)
        o += lantern(x, y0 + L + 40, .9 + (k % 2) * .25, [p[0], p[1], ORANGE, p[1], p[0]][k], False)
    return o


def painted_table(w, h, p):
    o = shadow(w / 2, h - 10, w * .45, 12)
    for x in (w * .14, w * .86):
        o += vol(path(f'M{x - 8} {h * .45} L{x + 8} {h * .45} L{x + 5} {h - 14} L{x - 5} {h - 14}Z'), p[0], sw=3.6, inner=''.join(f'<circle cx="{x}" cy="{h * .55 + j * 18}" r="3" fill="{p[2]}"/>' for j in range(4)))
    o += vol(path(f'M4 {h * .32} L{w - 4} {h * .32} L{w - 10} {h * .48} L10 {h * .48}Z'), p[0], sw=4.5, inner=''.join(paisley(30 + k * (w - 60) / 5, h * .42, .8, 90, p[1], lit(p[1], .3), 1.8) for k in range(6)) + zari(f'M8 {h * .36} L{w - 8} {h * .36}', p[2], 2.6))
    o += vol(rect(w * .18, h * .14, 46, h * .18, 8), '#F5E2B8', sw=3, inner=''.join(line(f'M{w * .18 + 8 + j * 10} {h * .16} L{w * .18 + 8 + j * 10} {h * .3}', '#8A3A1E', 2) for j in range(4)))  # mehendi 锥盒
    o += vol(ell(w * .55, h * .3, 30, 9), BRASS, 'metal', sw=3) + f'<ellipse cx="{w * .55}" cy="{h * .29}" rx="22" ry="5" fill="#3F6B2A"/>'
    o += vol(ell(w * .8, h * .3, 26, 7), SILVER, 'metal', sw=3) + ''.join(marigold(w * .76 + j * 9, h * .27, 6, fl(j, p), j, 1.6, 1) for j in range(3))
    return o


def flower_swing(w, h, p):
    o = shadow(w / 2, h - 10, w * .3, 10)
    sy = h * .75
    for x in (w * .2, w * .8):
        o += line(f'M{x} 0 L{x} {sy}', '#7A2E20', 3)
        for j in range(int(sy / 22)):
            o += marigold(x, 10 + j * 22, 10, fl(j, p), j + int(x), 2.2, 2) if j % 2 == 0 else rose(x, 10 + j * 22, 8, p[1], 2)
    pid, pd = pattern_def('flower', p[0], lit(p[0], .4), 16)
    o += f'<defs>{pd}</defs>' + vol(rect(w * .12, sy - 10, w * .76, 30, 10), p[0], sw=4.5, grad=f'url(#{pid})', inner=zari(f'M{w * .14} {sy + 12} L{w * .86} {sy + 12}', GOLD, 3))
    for j in range(7):
        o += marigold(w * .14 + j * w * .12, sy + 24, 8, fl(j, p), j + 70, 2, 2)
    o += vol(rect(w * .2, sy - 40, w * .24, 30, 12), p[1], 'rad', sw=3.4) + vol(rect(w * .56, sy - 40, w * .24, 30, 12), lit(p[1], .3), 'rad', sw=3.4)
    return o


def parasols(w, h, p):
    o = ''
    for k, (x, y, s) in enumerate([(w * .18, h * .45, .8), (w * .5, h * .35, 1.0), (w * .82, h * .5, .75)]):
        sw_ = 200 * s; sh_ = 150 * s
        o += line(f'M{x} 0 L{x} {y - sh_ * .3}', INK, 2)
        o += f'<g transform="translate({x - sw_ / 2} {y - sh_ * .45})">' + umbrella(sw_, sh_, (p[k % 2], p[(k + 1) % 2], p[2]), False) + '</g>'
    return o


def bangle_stall(w, h, p):
    o = shadow(w / 2, h - 8, w * .46, 12)
    for x in (16, w - 16):
        o += vol(rect(x - 6, h * .2, 12, h * .8 - 12, 3), WOOD, sw=3.6)
    o += vol(path(f'M0 {h * .22} L{w} {h * .22} L{w - 10} {h * .04} L10 {h * .04}Z'), p[0], sw=4.5, inner=''.join(f'<rect x="{k * 40}" y="0" width="20" height="{h * .3}" fill="{p[1]}" opacity=".9"/>' for k in range(int(w / 40) + 1)))
    o += ''.join(vol(path(f'M{k * w / 8} {h * .22} L{(k + 1) * w / 8} {h * .22} Q{(k + .5) * w / 8} {h * .3} {k * w / 8} {h * .22}Z'), p[1] if k % 2 else p[0], sw=3) for k in range(8))
    o += vol(rect(6, h * .62, w - 12, h * .3, 6), WOOD, sw=4.5, inner=wood_lines(6, h * .62, w - 12, h * .3, drk(WOOD, .4), 3, 5))
    # 手镯架
    cols = [RED, GOLD, PURPLE, '#1FA36A', PINK, '#3FA9F5', ORANGE]
    for k in range(5):
        x = 50 + k * (w - 100) / 4
        o += vol(rect(x - 4, h * .3, 8, h * .32, 3), drk(WOOD, .1), sw=2.4)
        for j in range(6):
            c = cols[(k + j) % len(cols)]
            o += f'<ellipse cx="{x}" cy="{h * .34 + j * 11}" rx="18" ry="5" fill="none" stroke="{INK}" stroke-width="7"/><ellipse cx="{x}" cy="{h * .34 + j * 11}" rx="18" ry="5" fill="none" stroke="{c}" stroke-width="4"/>'
    return o


def flower_cart(w, h, p):
    o = shadow(w / 2, h - 8, w * .46, 12)
    o += line(f'M{w * .86} {h * .55} L{w - 4} {h * .35}', INK, 9) + line(f'M{w * .86} {h * .55} L{w - 4} {h * .35}', WOOD, 5)
    o += vol(path(f'M{w * .08} {h * .45} L{w * .9} {h * .45} L{w * .84} {h * .72} L{w * .14} {h * .72}Z'), p[0], sw=4.5, inner=''.join(paisley(w * .2 + k * w * .16, h * .6, 1, 90, '#fff', None, 2) for k in range(5)) + zari(f'M{w * .1} {h * .5} L{w * .88} {h * .5}', GOLD, 3))
    for k in range(16):
        x = w * .12 + (k % 8) * w * .1; y = h * .42 - (k // 8) * 22 - (k % 2) * 6
        o += marigold(x, y, 15, fl(k, p), k, 2.6, 2) if k % 3 else rose(x, y, 13, p[1], 2.6)
    for x in (w * .24, w * .72):
        o += vol(circ(x, h * .78, h * .17), WOOD, sw=4.5, inner=''.join(line(f'M{x} {h * .78} L{x + math.cos(a) * h * .17:.0f} {h * .78 + math.sin(a) * h * .17:.0f}', drk(WOOD, .4), 3) for a in [j * math.pi / 4 for j in range(8)])) + vol(circ(x, h * .78, 8), GOLD, 'metal', sw=2.4)
    return o


# ── 第 4 章
def stage_backdrop(w, h, p):
    o = vol(path(f'M0 {h} L0 {h * .3} Q{w / 2} {-h * .1} {w} {h * .3} L{w} {h}Z'), p[0], sw=5, inner=''.join(f'<path d="{arch_path(w / 2 - 70 + k * 0, h - 10, 140, h * .6, 70)}" fill="{drk(p[0], .25)}"/>' for k in range(1)) +
                ''.join(f'<path d="{arch_path(30 + k * (w - 160) / 3 * 1.0 if k < 2 else w - 30 - 100 - (3 - k) * 0, h - 10, 100, h * .45, 50)}" fill="{drk(p[0], .18)}" opacity=".8"/>' for k in (0, 3)) +
                ''.join(paisley(w / 2 + k * 70, h * .2, 1.2, 90, '#fff', None, 2) for k in (-2, -1, 0, 1, 2)))
    o += zari(f'M0 {h * .3} Q{w / 2} {-h * .1} {w} {h * .3}', p[2], 6)
    for k in range(14):
        u = k / 13
        x = w * u; y = h * .3 - math.sin(u * math.pi) * h * .3 * .95 + 6
        o += marigold(x, y, 13, fl(k, p), k, 2.4, 2)
    o += lights_line(30, h * .5, w - 30, h * .5, 30, 14, ['#FFE27A', p[1]], 4)
    return o


def dance_floor(w, h, p):
    o = shadow(w / 2, h - 8, w * .5, 14, .2)
    n = 6
    for r in range(4):
        y0 = 10 + r * (h - 20) / 4; y1 = 10 + (r + 1) * (h - 20) / 4
        f0 = .7 + .3 * r / 4; f1 = .7 + .3 * (r + 1) / 4
        for c in range(n):
            xa = w / 2 + (c - n / 2) * (w / n) * f0; xb = w / 2 + (c + 1 - n / 2) * (w / n) * f0
            xc = w / 2 + (c + 1 - n / 2) * (w / n) * f1; xd = w / 2 + (c - n / 2) * (w / n) * f1
            col = [p[0], p[1], lit(p[0], .4), '#FFF4DC'][(r + c) % 4]
            o += f'<path d="M{xa:.0f} {y0:.0f} L{xb:.0f} {y0:.0f} L{xc:.0f} {y1:.0f} L{xd:.0f} {y1:.0f}Z" fill="{col}" stroke="{INK}" stroke-width="2.4"/>'
            o += f'<path d="M{xa + 6:.0f} {y0 + 4:.0f} L{xb - 20:.0f} {y0 + 4:.0f}" stroke="#fff" stroke-width="3" opacity=".5"/>'
    o += f'<path d="M{w * .15} 10 L{w * .85} 10 L{w} {h - 10} L0 {h - 10}Z" fill="none" stroke="{INK}" stroke-width="5"/>'
    o += f'<path d="M{w * .15} 10 L{w * .85} 10 L{w} {h - 10} L0 {h - 10}Z" fill="none" stroke="{GOLD}" stroke-width="2.4"/>'
    o += glow(w / 2, h / 2, w * .4, '#FFF6D0', .25)
    return o


def dj_console(w, h, p):
    o = shadow(w / 2, h - 8, w * .48, 12)
    for x in (0, w - 90):
        o += vol(rect(x + 6, h * .1, 84, h * .86, 8), '#2A2F45', sw=4.5, inner=''.join(f'<circle cx="{x + 48}" cy="{h * .1 + h * .86 * f}" r="{r}" fill="#3A3F55" stroke="{p[0]}" stroke-width="4"/><circle cx="{x + 48}" cy="{h * .1 + h * .86 * f}" r="{r * .35}" fill="#1A1E2E"/>' for f, r in [(.28, 26), (.7, 34)]))
    o += vol(path(f'M100 {h * .5} L{w - 100} {h * .5} L{w - 110} {h - 14} L110 {h - 14}Z'), p[0], sw=4.5, inner=zari(f'M104 {h * .6} L{w - 104} {h * .6}', p[2], 3) + ''.join(paisley(140 + k * 50, h * .8, .9, 90, '#fff', None, 2) for k in range(int((w - 260) / 50) + 1)))
    o += vol(rect(110, h * .38, w - 220, h * .14, 6), '#3A3F55', sw=4, inner=''.join(f'<circle cx="{130 + k * 26}" cy="{h * .45}" r="5" fill="{[p[1], "#5BBA47", "#FFE27A"][k % 3]}"/>' for k in range(int((w - 260) / 26) + 1)))
    return o


def stage_lights(w, h, p):
    o = vol(rect(10, 10, w - 20, 22, 4), SILVER, 'metal', sw=4, inner=''.join(line(f'M{x} 10 l11 22 l11 -22', drk(SILVER, .4), 2) for x in range(10, w - 20, 22)))
    for k in range(5):
        x = 50 + k * (w - 100) / 4
        c = [p[0], p[1], '#FFE27A', p[1], p[0]][k]
        ang = (k - 2) * 12
        o += f'<g transform="rotate({ang} {x} 36)">' + f'<path d="M{x - 26} 74 L{x - 90} {h} L{x + 90} {h} L{x + 26} 74Z" fill="{c}" opacity=".18"/>' + \
            vol(path(f'M{x - 18} 34 L{x + 18} 34 L{x + 24} 76 L{x - 24} 76Z'), '#2A2F45', sw=4) + f'<ellipse cx="{x}" cy="76" rx="22" ry="6" fill="{lit(c, .5)}" stroke="{INK}" stroke-width="3"/>' + glow(x, 80, 40, c, .6) + '</g>'
    return o


def couple_sofa(w, h, p):
    o = shadow(w / 2, h - 8, w * .48, 14)
    pid, pd = pattern_def('flower', p[0], lit(p[0], .35), 24)
    o += f'<defs>{pd}</defs>'
    o += vol(path(f'M20 {h * .62} Q10 {h * .1} {w * .3} {h * .08} Q{w / 2} {-h * .04} {w * .7} {h * .08} Q{w - 10} {h * .1} {w - 20} {h * .62}Z'), p[0], sw=5, grad=f'url(#{pid})',
             inner=zari(f'M30 {h * .6} Q20 {h * .16} {w * .3} {h * .14} Q{w / 2} {h * .04} {w * .7} {h * .14} Q{w - 20} {h * .16} {w - 30} {h * .6}', GOLD, 4))
    o += vol(path(f'M{w / 2 - 40} {h * .06} Q{w / 2} {-h * .08 + 20} {w / 2 + 40} {h * .06} Q{w / 2} {h * .12} {w / 2 - 40} {h * .06}Z'), GOLD, 'metal', sw=3.4)
    o += vol(rect(14, h * .56, w - 28, h * .24, 14), lit(p[0], .15), sw=4.5)
    o += vol(rect(0, h * .4, 50, h * .44, 18), p[1], 'rad', sw=4.5) + vol(rect(w - 50, h * .4, 50, h * .44, 18), p[1], 'rad', sw=4.5)
    for x in (w * .3, w * .7):
        o += vol(rect(x - 42, h * .34, 84, h * .26, 16), p[1], 'rad', sw=4, inner=paisley(x, h * .48, 1, 0, '#fff', None, 2))
    for x in (40, w - 40):
        o += vol(path(f'M{x - 12} {h * .82} L{x + 12} {h * .82} L{x + 6} {h - 10} L{x - 6} {h - 10}Z'), GOLD, 'metal', sw=3)
    return o


def chandelier(w, h, p, scale=1.0):
    cx = w / 2
    o = line(f'M{cx} 0 L{cx} {h * .18}', INK, 3)
    o += glow(cx, h * .5, w * .5, '#FFE9A0', .45)
    for (y, rx, ry, nn) in [(h * .3, w * .44, h * .07, 11), (h * .55, w * .3, h * .05, 8), (h * .76, w * .15, h * .03, 5)]:
        o += f'<ellipse cx="{cx}" cy="{y}" rx="{rx}" ry="{ry}" fill="none" stroke="{INK}" stroke-width="8"/><ellipse cx="{cx}" cy="{y}" rx="{rx}" ry="{ry}" fill="none" stroke="{GOLD}" stroke-width="4.5"/>'
        for k in range(nn):
            u = k / (nn - 1); x = cx + (u * 2 - 1) * rx; yy = y + math.sin(u * math.pi) * ry
            o += line(f'M{x:.0f} {yy:.0f} L{x:.0f} {yy + h * .07:.0f}', '#BFE8FF', 1.4) + crystal(x, yy + h * .09, 1.3 * scale)
        for k in range(5):
            u = k / 4; x = cx + (u * 2 - 1) * rx * .9; yy = y - ry * math.sin(u * math.pi) * .6
            o += vol(rect(x - 5, yy - 16, 10, 14, 2), '#FFF4DC', sw=2) + flame(x, yy - 18, .6, 18)
        o += line(f'M{cx} {h * .18} L{cx - rx} {y}', drk(GOLD, .3), 1.6, .8) + line(f'M{cx} {h * .18} L{cx + rx} {y}', drk(GOLD, .3), 1.6, .8)
    o += vol(path(f'M{cx - 20} {h * .16} Q{cx} {h * .08} {cx + 20} {h * .16} L{cx + 14} {h * .22} L{cx - 14} {h * .22}Z'), GOLD, 'metal', sw=3)
    for k in range(6):  # 彩色绸带垂弧（随风格变色）
        x0 = cx - w * .44 + k * w * .88 / 6; x1 = x0 + w * .88 / 6
        o += line(f'M{x0:.0f} {h * .3:.0f} Q{(x0 + x1) / 2:.0f} {h * .3 + 26:.0f} {x1:.0f} {h * .3:.0f}', INK, 7) + line(f'M{x0:.0f} {h * .3:.0f} Q{(x0 + x1) / 2:.0f} {h * .3 + 26:.0f} {x1:.0f} {h * .3:.0f}', p[1] if p[1] != '#FFF4DC' else p[0], 4)
    o += crystal(cx, h * .92, 2.2) + vol(circ(cx, h * .3, 8), p[1], 'rad', sw=2.4)
    return o


def flower_column(w, h, p):
    o = shadow(w / 2, h - 8, w * .4, 10)
    o += vol(path(f'M{w * .3} {h - 12} L{w * .36} {h * .3} L{w * .64} {h * .3} L{w * .7} {h - 12}Z'), '#FFF4DC', sw=4.5, inner=''.join(line(f'M{w * .3 + k * w * .08} {h * .3} L{w * .3 + k * w * .08} {h}', '#E8D8C0', 2) for k in range(1, 5)))
    o += vol(rect(w * .2, h - 30, w * .6, 22, 4), GOLD, 'metal', sw=4) + vol(rect(w * .26, h * .28, w * .48, 16, 4), GOLD, 'metal', sw=3.6)
    for k in range(int(h * .5 / 26)):
        y = h * .36 + k * 26; x = w / 2 + math.sin(k * 1.1) * w * .18
        o += marigold(x, y, 10, fl(k, p), k, 2.2, 2)
    # 顶部花球
    rnd = random.Random(5)
    for k in range(22):
        a = rnd.uniform(0, 2 * math.pi); r = rnd.uniform(0, w * .34)
        o += rose(w / 2 + math.cos(a) * r, h * .16 + math.sin(a) * r * .7, 12, [p[0], p[1], lit(p[1], .3)][k % 3], 2.2) if k % 2 else marigold(w / 2 + math.cos(a) * r, h * .16 + math.sin(a) * r * .7, 12, fl(k, p), k, 2.2, 2)
    for k in range(5):
        o += leaf(w / 2, h * .2, w * .45, 12, -170 + k * 40, GREEN, 2.4)
    return o


def confetti_cannon(w, h, p):
    o = shadow(w / 2, h - 8, w * .36, 10)
    rnd = random.Random(7)
    for k in range(40):
        x = w * .5 + rnd.uniform(-w * .45, w * .45); y = rnd.uniform(0, h * .5)
        c = [p[0], p[1], YEL, '#3FA9F5', '#5BBA47'][k % 5]
        o += f'<rect x="{x:.0f}" y="{y:.0f}" width="9" height="5" fill="{c}" stroke="{INK}" stroke-width="1" transform="rotate({rnd.randint(0, 180)} {x:.0f} {y:.0f})"/>'
    for sx in (-1, 1):
        cx = w / 2 + sx * w * .22
        o += f'<g transform="rotate({sx * 20} {cx} {h * .8})">' + vol(rect(cx - 20, h * .5, 40, h * .36, 8), p[0], sw=4.5, inner=''.join(f'<rect x="{cx - 20}" y="{h * .55 + j * 22}" width="40" height="8" fill="{p[1]}"/>' for j in range(3))) + \
            vol(ell(cx, h * .5, 22, 7), GOLD, 'metal', sw=3) + '</g>'
    o += vol(rect(w * .2, h - 34, w * .6, 24, 6), '#2A2F45', sw=4)
    return o


# ── 第 5 章
def vintage_car(w, h, p):
    o = shadow(w / 2, h - 10, w * .48, 16, .3)
    body = f'M20 {h * .78} L20 {h * .55} Q24 {h * .46} {w * .2} {h * .44} L{w * .3} {h * .24} Q{w * .32} {h * .18} {w * .4} {h * .18} L{w * .66} {h * .18} Q{w * .72} {h * .18} {w * .74} {h * .26} L{w * .8} {h * .44} Q{w - 10} {h * .46} {w - 12} {h * .58} L{w - 12} {h * .78}Z'
    o += vol(path(body), p[0], sw=5, inner=f'<path d="M{w * .34} {h * .25} L{w * .48} {h * .25} L{w * .48} {h * .42} L{w * .28} {h * .42}Z" fill="#BFE8FF" stroke="{INK}" stroke-width="3"/><path d="M{w * .52} {h * .25} L{w * .68} {h * .25} L{w * .74} {h * .42} L{w * .52} {h * .42}Z" fill="#BFE8FF" stroke="{INK}" stroke-width="3"/>' +
             zari(f'M24 {h * .6} L{w - 16} {h * .6}', p[2], 3) + streak(w * .36, h * .28, 30, 5, .7, -40))
    o += vol(rect(10, h * .72, w - 20, 16, 6), SILVER, 'metal', sw=3.6)
    o += vol(circ(w - 26, h * .54, 12), '#FFF6B0', 'rad', sw=3) + glow(w - 20, h * .54, 40, '#FFF6B0', .5)
    for x in (w * .22, w * .76):
        o += vol(circ(x, h * .8, h * .14), '#2A2F45', 'rad', sw=4.5) + vol(circ(x, h * .8, h * .07), SILVER, 'metal', sw=3)
    # 花装：车顶花垫 + 车头花环
    for k in range(12):
        o += marigold(w * .36 + k * w * .03, h * .17 - (k % 2) * 6, 11, fl(k, p), k, 2.2, 2) if k % 3 else rose(w * .36 + k * w * .03, h * .15, 10, p[1], 2)
    for k in range(9):
        u = k / 8
        o += marigold(w * .8 + u * w * .16, h * .48 + math.sin(u * math.pi) * 30, 9, fl(k, p), k + 30, 2, 2)
    o += line(f'M{w * .42} {h * .45} L{w * .42} {h * .7}', drk(p[0], .3), 2)
    return o


def band_stand(w, h, p):
    o = shadow(w / 2, h - 8, w * .48, 14)
    o += vol(path(f'M10 {h * .62} L{w - 10} {h * .62} L{w - 20} {h - 14} L20 {h - 14}Z'), p[0], sw=4.5, inner=''.join(f'<path d="M{30 + k * 40} {h * .62} q20 24 40 0" fill="{p[1]}" stroke="{INK}" stroke-width="2.4"/>' for k in range(int((w - 40) / 40))) + zari(f'M14 {h * .74} L{w - 14} {h * .74}', GOLD, 3))
    # 乐器
    o += vol(rect(w * .1, h * .36, w * .3, h * .26, 8), '#1FA398', sw=4.5, inner=''.join(line(f'M{w * .1 + k * w * .05} {h * .38} L{w * .1 + (k + .5) * w * .05} {h * .6}', GOLD, 2) for k in range(6)))
    o += vol(ell(w * .1, h * .49, 12, h * .13), GOLD, 'metal', sw=3.6) + vol(ell(w * .4, h * .49, 12, h * .13), GOLD, 'metal', sw=3.6)
    o += f'<g transform="rotate(-25 {w * .66} {h * .4})">' + vol(path(f'M{w * .5} {h * .4} L{w * .74} {h * .37} Q{w * .84} {h * .28} {w * .9} {h * .24} L{w * .9} {h * .54} Q{w * .84} {h * .48} {w * .74} {h * .44} L{w * .5} {h * .45}Z'), BRASS, 'metal', sw=4) + '</g>'
    o += vol(ell(w * .62, h * .56, 24, 8), BRASS, 'metal', sw=3.4) + vol(rect(w * .62 - 2, h * .56, 4, h * .06, 1), SILVER, 'metal', sw=1.6)
    for k in range(4):
        o += f'<g transform="translate({w * .2 + k * w * .2} {h * .2 - (k % 2) * 20})"><path d="M0 0 L0 -22 L14 -26 L14 -4" fill="none" stroke="{INK}" stroke-width="3"/>' + vol(ell(-3, 0, 6, 4.5, -20), p[1], 'rad', sw=2) + vol(ell(11, -4, 6, 4.5, -20), p[1], 'rad', sw=2) + '</g>'
    return o


def lamp_post(w, h, p):
    o = shadow(w / 2, h - 8, w * .3, 8)
    o += vol(rect(w / 2 - 7, h * .2, 14, h * .78, 4), '#2A2F45', sw=4, inner=line(f'M{w / 2 - 3} {h * .2} L{w / 2 - 3} {h}', '#5A5F78', 2))
    o += vol(path(f'M{w / 2 - 22} {h - 12} L{w / 2 + 22} {h - 12} L{w / 2 + 12} {h * .86} L{w / 2 - 12} {h * .86}Z'), '#2A2F45', sw=4)
    o += line(f'M{w / 2} {h * .22} Q{w * .1} {h * .2} {w * .12} {h * .3}', '#2A2F45', 6) + line(f'M{w / 2} {h * .22} Q{w * .9} {h * .2} {w * .88} {h * .3}', '#2A2F45', 6)
    for x in (w * .12, w * .88, w / 2):
        y = h * .36 if x != w / 2 else h * .14
        o += lantern(x, y, .7, p[0], False)
    for k in range(int(h * .5 / 22)):
        o += marigold(w / 2 + math.sin(k) * 8, h * .4 + k * 22, 8, fl(k, p), k, 2, 2)
    return o


def fireworks(w, h, p, night=True):
    o = ''
    rnd = random.Random(4)
    for k, (x, y, r) in enumerate([(w * .25, h * .35, w * .2), (w * .7, h * .25, w * .24), (w * .55, h * .7, w * .14)]):
        c = [p[0], p[1], YEL][k]
        o += glow(x, y, r * 1.2, c, .35)
        for j in range(18):
            a = j * 2 * math.pi / 18
            o += f'<path d="M{x + math.cos(a) * r * .2:.0f} {y + math.sin(a) * r * .2:.0f} L{x + math.cos(a) * r:.0f} {y + math.sin(a) * r:.0f}" stroke="{lit(c, .3)}" stroke-width="4" stroke-linecap="round"/>'
            o += f'<circle cx="{x + math.cos(a) * r * 1.08:.0f}" cy="{y + math.sin(a) * r * 1.08:.0f}" r="4" fill="#fff"/>'
        o += sparkle(x, y, 12)
    return o


def street_arch(w, h, p):
    return f'<g transform="translate(0 26) scale(1 {(h - 30) / h:.4f})">' + _street_arch(w, h, p) + '</g>'


def _street_arch(w, h, p):
    o = shadow(w / 2, h - 8, w * .5, 12)
    for x in (30, w - 30):
        o += vol(rect(x - 22, h * .3, 44, h * .7 - 12, 6), p[0], sw=4.5, inner=''.join(paisley(x, h * .4 + k * 60, 1, 90, p[2] if p[2] != '#FFF4DC' else GOLD, None, 2) for k in range(int(h * .55 / 60))))
    o += vol(path(f'M0 {h * .34} L0 {h * .2} Q{w / 2} {-h * .06} {w} {h * .2} L{w} {h * .34} Q{w / 2} {h * .08} 0 {h * .34}Z'), p[0], sw=5, inner=zari(f'M0 {h * .27} Q{w / 2} {h * .01} {w} {h * .27}', p[2] if p[2] != '#FFF4DC' else GOLD, 4))
    for k in range(18):
        u = k / 17
        x = w * u; y = h * .2 - math.sin(u * math.pi) * h * .24 + 2
        o += marigold(x, y, 13, fl(k, p), k, 2.4, 2)
    for k in range(9):
        u = (k + .5) / 9
        x = w * u; y = h * .34 - math.sin(u * math.pi) * h * .25
        o += line(f'M{x:.0f} {y:.0f} L{x:.0f} {y + 70:.0f}', '#7A2E20', 1.6) + ''.join(marigold(x, y + 14 + j * 18, 7, fl(j + k, p), j + k * 4, 1.8, 1) for j in range(4))
    o += bunting(50, h * .38, w - 50, h * .38, 20, [p[1], YEL, p[0], '#3FA9F5'], 14, 24)
    return o


def petal_carpet(w, h, p):
    o = f'<path d="M{w * .38} 0 L{w * .62} 0 L{w} {h} L0 {h}Z" fill="{p[0]}" stroke="{INK}" stroke-width="4"/>'
    o += f'<path d="M{w * .4} 0 L{w * .6} 0 L{w * .94} {h} L{w * .06} {h}Z" fill="{lit(p[0], .25)}"/>'
    rnd = random.Random(8)
    for k in range(160):
        v = rnd.random() ** .8; y = v * h; half = w * (.12 + .38 * v)
        x = w / 2 + rnd.uniform(-half, half) * .9; s = .5 + v
        c = [p[1], YEL, '#fff', ORANGE, PINK][k % 5]
        o += f'<ellipse cx="{x:.0f}" cy="{y:.0f}" rx="{5 * s:.1f}" ry="{2.6 * s:.1f}" fill="{c}" stroke="{INK}" stroke-width=".8" transform="rotate({rnd.randint(0, 180)} {x:.0f} {y:.0f})"/>'
    for k in range(8):
        v = (k + .5) / 8; y = v * h; half = w * (.12 + .38 * v)
        s = .5 + v
        o += marigold(w / 2 - half, y, 10 * s, fl(k, p), k, 2, 2) + marigold(w / 2 + half, y, 10 * s, fl(k + 1, p), k + 9, 2, 2)
    return o


def banner(w, h, p):
    o = line(f'M0 6 L{w} 6', INK, 3)
    d = f'M20 10 L{w - 20} 10 L{w - 20} {h * .7} L{w * .75} {h * .62} L{w / 2} {h * .74} L{w * .25} {h * .62} L20 {h * .7}Z'
    o += vol(path(d), p[0], sw=4.5, inner=zari(f'M24 22 L{w - 24} 22', p[2] if p[2] != '#FFF4DC' else GOLD, 3) + ''.join(paisley(60 + k * (w - 120) / 6, h * .4, 1.1, 90, '#fff', None, 2.2) for k in range(7)) + f'<rect x="{w * .3}" y="{h * .22}" width="{w * .4}" height="{h * .3}" rx="12" fill="#FFF4DC" stroke="{INK}" stroke-width="3"/>' +
             rose(w / 2 - 30, h * .37, 14, RED, 2.4) + rose(w / 2 + 30, h * .37, 14, PINK, 2.4) + f'<path d="M{w / 2} {h * .43} C{w / 2 - 16} {h * .32} {w / 2 - 4} {h * .26} {w / 2} {h * .34} C{w / 2 + 4} {h * .26} {w / 2 + 16} {h * .32} {w / 2} {h * .43}Z" fill="{RED}" stroke="{INK}" stroke-width="2"/>')
    for k in range(int((w - 40) / 30)):
        o += line(f'M{30 + k * 30} {h * .7 - (k % 2) * 4} l0 16', GOLD, 2.4)
    for x in (20, w - 20):
        o += vol(circ(x, 12, 8), GOLD, 'metal', sw=2.4)
    return o


def welcome_sign(w, h, p):
    o = shadow(w / 2, h - 8, w * .4, 10)
    for x, a in [(w * .25, -8), (w * .75, 8), (w / 2, 0)]:
        o += f'<g transform="rotate({a} {x} {h * .4})">' + vol(rect(x - 6, h * .3, 12, h * .68, 3), WOOD, sw=3.4) + '</g>'
    o += vol(rect(14, 10, w - 28, h * .6, 18), p[0], sw=5, inner=f'<rect x="34" y="30" width="{w - 68}" height="{h * .6 - 40}" rx="10" fill="#FFF4DC" stroke="{p[2] if p[2] != "#FFF4DC" else GOLD}" stroke-width="4"/>' +
             f'<text x="{w / 2}" y="{h * .27}" font-family="&quot;Baloo 2&quot;" font-weight="800" font-size="{w * .14:.0f}" fill="{p[0] if p[0] != "#FFF4DC" else RED}" text-anchor="middle">Welcome</text>' +
             f'<text x="{w / 2}" y="{h * .44}" font-family="&quot;Baloo 2&quot;" font-weight="700" font-size="{w * .09:.0f}" fill="#1D2B53" text-anchor="middle">Priya ♥ Arjun</text>')
    for k in range(8):
        o += marigold(20 + k * (w - 40) / 7, 14, 12, fl(k, p), k, 2.4, 2)
    o += ''.join(marigold(18, 40 + k * 26, 10, fl(k + 1, p), k + 20, 2.2, 2) + marigold(w - 18, 40 + k * 26, 10, fl(k + 2, p), k + 40, 2.2, 2) for k in range(int(h * .45 / 26)))
    return o


# ── 第 6 章
def mandap_roof(w, h, p):
    o = ''
    pid, pd = pattern_def('paisley', p[0], lit(p[0], .3), 30)
    o += f'<defs>{pd}</defs>'
    o += vol(path(f'M{w * .5} 0 Q{w * .62} {h * .2} {w - 10} {h * .42} L10 {h * .42} Q{w * .38} {h * .2} {w * .5} 0Z'), p[0], sw=5, grad=f'url(#{pid})', inner=''.join(line(f'M{w / 2} 0 L{x} {h * .42}', drk(p[0], .3), 3, .5) for x in range(40, int(w), 80)))
    o += vol(path(f'M0 {h * .4} L{w} {h * .4} L{w} {h * .54} Q{w / 2} {h * .62} 0 {h * .54}Z'), p[1], sw=5, inner=zari(f'M0 {h * .46} L{w} {h * .46}', GOLD, 4) + ''.join(f'<circle cx="{x}" cy="{h * .51}" r="5" fill="#fff"/>' for x in range(20, w, 30)))
    o += vol(path(f'M{w / 2 - 20} 8 Q{w / 2} -16 {w / 2 + 20} 8Z'), GOLD, 'metal', sw=3.4) + vol(circ(w / 2, 0 + 6, 0.1), GOLD, 'flat', sw=0, rim=False, edge=False)
    for k in range(int(w / 26)):
        x = 13 + k * 26
        y = h * .54 + math.sin(k / (w / 26) * math.pi) * h * .07
        n = 2 + (k % 3)
        o += line(f'M{x} {y:.0f} L{x} {y + n * 18:.0f}', '#7A2E20', 1.6) + ''.join(marigold(x, y + 12 + j * 18, 8, fl(j + k, p), j + k * 5, 2, 1) for j in range(n))
    return o


def mandap_pillar(w, h, p):
    o = shadow(w / 2, h - 6, w * .5, 10)
    o += vol(rect(w / 2 - 18, 0, 36, h - 20, 6), BRASS if p[0] == '#FFF4DC' else '#FFF4DC', 'metal' if p[0] == '#FFF4DC' else 'lin', sw=4.5)
    o += vol(rect(w / 2 - 30, h - 34, 60, 30, 6), GOLD, 'metal', sw=4)
    return o + pillar_wrap(w, h - 40, p)


def lamp_stand(w, h, p):
    o = shadow(w / 2, h - 8, w * .4, 10)
    o += vol(path(f'M{w / 2 - 40} {h - 12} Q{w / 2} {h - 50} {w / 2 + 40} {h - 12}Z'), BRASS, 'metal', sw=4)
    o += vol(path(f'M{w / 2 - 6} {h * .2} L{w / 2 + 6} {h * .2} L{w / 2 + 9} {h - 30} L{w / 2 - 9} {h - 30}Z'), BRASS, 'metal', sw=4)
    for k, (y, r) in enumerate([(h * .62, w * .36), (h * .42, w * .28), (h * .22, w * .18)]):
        o += vol(path(f'M{w / 2 - r} {y} Q{w / 2} {y + 26} {w / 2 + r} {y}Z'), BRASS, 'metal', sw=4)
        n = 5 - k
        for j in range(n):
            x = w / 2 - r * .85 + j * (r * 1.7) / max(1, n - 1)
            o += flame(x, y - 2, .7, 20)
    o += flame(w / 2, h * .2 - 10, 1, 30)
    o += marigold(w / 2, h * .76, 9, p[0] if p[0] != '#FFF4DC' else ORANGE, 1, 2, 2)
    return o


def flower_aisle(w, h, p):
    o = f'<path d="M{w * .36} 0 L{w * .64} 0 L{w * .92} {h} L{w * .08} {h}Z" fill="#FFF4DC" stroke="{INK}" stroke-width="4"/>'
    o += f'<path d="M{w * .4} 0 L{w * .6} 0 L{w * .82} {h} L{w * .18} {h}Z" fill="{lit(p[1], .55)}"/>'
    rnd = random.Random(3)
    for k in range(90):
        v = rnd.random() ** .8; y = v * h; half = w * (.1 + .3 * v)
        x = w / 2 + rnd.uniform(-half, half); s = .5 + v
        o += f'<ellipse cx="{x:.0f}" cy="{y:.0f}" rx="{4.5 * s:.1f}" ry="{2.4 * s:.1f}" fill="{[p[1], "#fff", p[0] if p[0] != "#FFF4DC" else PINK][k % 3]}" stroke="{INK}" stroke-width=".7" transform="rotate({rnd.randint(0, 180)} {x:.0f} {y:.0f})"/>'
    for k in range(6):
        v = (k + .3) / 6; y = v * h; half = w * (.16 + .34 * v); s = .5 + v * .9
        for sx in (-1, 1):
            x = w / 2 + sx * half
            o += vol(rect(x - 6 * s, y - 50 * s, 12 * s, 50 * s, 3), GOLD, 'metal', sw=2.4)
            for j in range(5):
                a = j * 2 * math.pi / 5
                o += marigold(x + math.cos(a) * 12 * s, y - 54 * s + math.sin(a) * 9 * s, 9 * s, fl(j + k, p), j + k * 7, 2, 2)
            o += rose(x, y - 56 * s, 9 * s, p[1], 2)
    return o


def guest_chairs(w, h, p):
    o = ''
    for row in range(2):
        for k in range(4):
            x = 50 + k * (w - 100) / 3 + row * 20; y = h * .42 + row * h * .45
            s = .8 + row * .2
            o += shadow(x, y + 60 * s, 40 * s, 8 * s)
            o += vol(path(f'M{x - 34 * s} {y - 70 * s} Q{x} {y - 96 * s} {x + 34 * s} {y - 70 * s} L{x + 30 * s} {y + 6 * s} L{x - 30 * s} {y + 6 * s}Z'), '#FFF4DC', sw=3.6, inner=zari(f'M{x - 30 * s} {y - 50 * s} L{x + 30 * s} {y - 50 * s}', GOLD, 2))
            o += vol(path(f'M{x - 38 * s} {y} L{x + 38 * s} {y} L{x + 34 * s} {y + 22 * s} L{x - 34 * s} {y + 22 * s}Z'), p[0] if p[0] != '#FFF4DC' else PINK, sw=3.6)
            o += vol(path(f'M{x - 30 * s} {y - 30 * s} Q{x} {y - 14 * s} {x + 30 * s} {y - 30 * s} L{x + 24 * s} {y + 4 * s} L{x - 24 * s} {y + 4 * s}Z'), p[1], sw=2.6, op=.9)
            o += marigold(x - 34 * s, y - 70 * s, 8 * s, fl(k, p), k, 2, 1) + marigold(x + 34 * s, y - 70 * s, 8 * s, fl(k + 1, p), k + 7, 2, 1)
            for xx in (x - 30 * s, x + 30 * s):
                o += vol(rect(xx - 3 * s, y + 20 * s, 6 * s, 40 * s, 2), GOLD, 'metal', sw=2)
    return o


def hanging_strings(w, h, p):
    o = ''
    rnd = random.Random(2)
    o += line(f'M0 8 L{w} 8', '#7A2E20', 3)
    for k in range(int(w / 24)):
        x = 12 + k * 24
        n = int((h - 30) / 20 * (.5 + .5 * abs(math.cos(k * .35))))
        o += line(f'M{x} 8 L{x} {14 + n * 20}', '#7A2E20', 1.4)
        for j in range(n):
            o += marigold(x, 20 + j * 20, 8, [p[0] if p[0] != '#FFF4DC' else '#FFFFFF', p[1], YEL][(j + k) % 3], j + k * 9, 2, 1) if j % 3 else rose(x, 20 + j * 20, 7, p[1], 1.6)
    return o


def petal_bowl(w, h, p):
    o = shadow(w / 2, h - 8, w * .46, 12)
    o += vol(path(f'M8 {h * .4} Q{w * .1} {h - 12} {w / 2} {h - 12} Q{w * .9} {h - 12} {w - 8} {h * .4}Z'), BRASS, 'metal', sw=4.5, inner=zari(f'M20 {h * .58} Q{w / 2} {h * .72} {w - 20} {h * .58}', '#FFF3B0', 2) + ''.join(paisley(w * .25 + k * w * .25, h * .78, 1, 90, drk(BRASS, .45)) for k in range(3)))
    o += vol(ell(w / 2, h * .4, w / 2 - 8, h * .16), '#5AB0D8', 'rad', sw=4.5)
    rnd = random.Random(6)
    for k in range(16):
        a = rnd.uniform(0, 2 * math.pi); r = rnd.uniform(.2, .85)
        o += marigold(w / 2 + math.cos(a) * (w / 2 - 30) * r, h * .4 + math.sin(a) * h * .11 * r, 10, fl(k, p), k, 2, 2) if k % 4 else rose(w / 2 + math.cos(a) * (w / 2 - 30) * r, h * .4 + math.sin(a) * h * .11 * r, 9, p[1], 2)
    o += diya(w * .3, h * .38, .55) + diya(w * .66, h * .42, .55)
    return o


# ── 第 7 章
def entrance_arch(w, h, p):
    o = shadow(w / 2, h - 8, w * .5, 12)
    o += vol(path(f'M0 {h - 10} L0 {h * .34} Q0 0 {w / 2} 0 Q{w} 0 {w} {h * .34} L{w} {h - 10} L{w - 44} {h - 10} L{w - 44} {h * .36} Q{w - 44} 44 {w / 2} 44 Q44 44 44 {h * .36} L44 {h - 10}Z'), p[0], sw=5,
             inner=zari(f'M22 {h} L22 {h * .35} Q22 22 {w / 2} 22 Q{w - 22} 22 {w - 22} {h * .35} L{w - 22} {h}', GOLD, 4))
    for k in range(30):
        a = math.pi + k * math.pi / 29
        o += (rose if k % 3 == 0 else marigold)(w / 2 + math.cos(a) * (w / 2 - 22), h * .34 + math.sin(a) * (h * .34 - 22) * .98, 13, *((p[1], 2.4) if k % 3 == 0 else (fl(k, p), k, 2.4, 2)))
    for k in range(9):
        for sx in (22, w - 22):
            o += marigold(sx, h * .4 + k * (h * .55) / 9, 12, fl(k, p), k + sx, 2.4, 2)
    o += lights_line(60, h * .38, w - 60, h * .38, 30, 12, ['#FFE27A'], 4)
    return o


def buffet(w, h, p):
    o = shadow(w / 2, h - 8, w * .5, 14)
    o += vol(path(f'M8 {h * .45} L{w - 8} {h * .45} L{w - 12} {h - 14} L12 {h - 14}Z'), '#FFF6E6', sw=4.5, inner=''.join(f'<path d="M{20 + k * 60} {h * .45} q30 30 60 0" fill="{p[1] if p[1] != "#FFF4DC" else p[0]}" stroke="{INK}" stroke-width="2.4"/>' for k in range(int((w - 30) / 60))) + zari(f'M12 {h * .6} L{w - 12} {h * .6}', GOLD, 3))
    for k in range(4):
        x = w * .14 + k * w * .24
        o += vol(path(f'M{x - 40} {h * .44} Q{x - 40} {h * .2} {x} {h * .2} Q{x + 40} {h * .2} {x + 40} {h * .44}Z'), SILVER, 'metal', sw=4) + vol(ell(x, h * .2, 8, 5), GOLD, 'metal', sw=2.4) + vol(rect(x - 46, h * .42, 92, 10, 3), SILVER, 'metal', sw=3)
        o += steam(x, h * .14, .5, .45)
    return o


def throne(w, h, p):
    o = couple_sofa(w, h * .8, p)
    o = f'<g transform="translate(0 {h * .2})">{o}</g>'
    pid, pd = pattern_def('flower', p[0], lit(p[0], .35), 22)
    o = f'<defs>{pd}</defs>' + vol(path(f'M{w * .1} {h * .7} L{w * .1} {h * .2} Q{w * .1} 0 {w / 2} 0 Q{w * .9} 0 {w * .9} {h * .2} L{w * .9} {h * .7}Z'), p[0] if p[0] != '#F4E4CC' else '#E8C98A', sw=5, grad=None,
                                  inner=zari(f'M{w * .14} {h * .7} L{w * .14} {h * .22} Q{w * .14} {h * .04} {w / 2} {h * .04} Q{w * .86} {h * .04} {w * .86} {h * .22} L{w * .86} {h * .7}', GOLD, 5) +
                                  ''.join(paisley(w / 2 + k * 60, h * .14, 1.3, 90, GOLD, None, 2.4) for k in (-2, -1, 0, 1, 2))) + o
    for k in range(13):
        a = math.pi + k * math.pi / 12
        o += marigold(w / 2 + math.cos(a) * w * .4, h * .22 + math.sin(a) * h * .21, 12, fl(k, p), k, 2.2, 2)
    return o


def centerpieces(w, h, p):
    o = ''
    for k, (x, y, s) in enumerate([(w * .2, h * .45, .8), (w * .8, h * .45, .8), (w * .5, h * .8, 1)]):
        o += shadow(x, y + 60 * s, 80 * s, 12 * s)
        o += vol(path(f'M{x - 80 * s} {y} L{x + 80 * s} {y} L{x + 86 * s} {y + 56 * s} L{x - 86 * s} {y + 56 * s}Z'), '#FFF6E6', sw=4, inner=zari(f'M{x - 82 * s} {y + 40 * s} L{x + 82 * s} {y + 40 * s}', p[1] if p[1] != '#FFF4DC' else GOLD, 3))
        o += vol(ell(x, y, 80 * s, 14 * s), '#FFFBF2', sw=3.6)
        o += vol(path(f'M{x - 10 * s} {y - 4 * s} L{x + 10 * s} {y - 4 * s} L{x + 6 * s} {y - 50 * s} L{x - 6 * s} {y - 50 * s}Z'), '#CFF2FF', sw=2.6, op=.9)
        for j in range(9):
            a = j * 2 * math.pi / 9
            o += (rose(x + math.cos(a) * 18 * s, y - 64 * s + math.sin(a) * 12 * s, 10 * s, [p[1], PINK, RED][j % 3] if p[1] != '#FFF4DC' else PINK, 2) if j % 2 else marigold(x + math.cos(a) * 18 * s, y - 64 * s + math.sin(a) * 12 * s, 10 * s, fl(j, p), j, 2, 2))
        o += flame(x - 50 * s, y - 6 * s, .6, 16) + flame(x + 50 * s, y - 6 * s, .6, 16)
    return o


def dessert_tower(w, h, p):
    o = shadow(w / 2, h - 8, w * .4, 10)
    o += vol(rect(w / 2 - 6, h * .1, 12, h * .82, 3), GOLD, 'metal', sw=3)
    for k, (y, r) in enumerate([(h * .86, w * .46), (h * .62, w * .36), (h * .38, w * .26), (h * .16, w * .16)]):
        o += vol(ell(w / 2, y, r, 12), SILVER, 'metal', sw=3.6) + f'<ellipse cx="{w / 2}" cy="{y - 1}" rx="{r - 8}" ry="7" fill="none" stroke="{GOLD}" stroke-width="2"/>'
        n = max(1, int(r * 2 / 26))
        for j in range(n):
            x = w / 2 - r * .8 + j * (r * 1.6) / max(1, n - 1) if n > 1 else w / 2
            if k % 2 == 0:
                o += laddu(x, y - 12, 10, j + k * 10, [ORANGE, '#FFB347', p[1] if p[1] not in ('#FFF4DC',) else PINK][j % 3], 2.4)
            else:
                o += ball(x, y - 12, 10, [PINK, '#FFF0D0', p[1] if p[1] != '#FFF4DC' else '#FFC0D8'][j % 3], '#fff', j, 2.4)
    o += rose(w / 2, h * .08, 12, RED, 2.4) + sparkle(w / 2 + 20, h * .03, 6)
    return o


def photo_wall(w, h, p):
    o = shadow(w / 2, h - 8, w * .5, 12)
    o += vol(rect(10, 10, w - 20, h - 30, 14), p[0], sw=5, inner=''.join(f'<rect x="{10 + k * 30}" y="10" width="15" height="{h}" fill="{drk(p[0], .08)}"/>' for k in range(int(w / 30))))
    cols, rows = 3, 3
    rnd = random.Random(4)
    for r in range(rows):
        for c in range(cols):
            fw, fh = (w - 80) / cols - 14, (h - 80) / rows - 18
            x = 40 + c * (fw + 14) + rnd.uniform(-4, 4); y = 34 + r * (fh + 18)
            a = rnd.uniform(-6, 6)
            sky = ['#BFE8FF', '#FFD0A0', '#F7C6D9', '#C8F0C0'][(r + c) % 4]
            o += f'<g transform="rotate({a:.1f} {x + fw / 2:.0f} {y + fh / 2:.0f})">' + vol(rect(x, y, fw, fh, 4), '#FFF6E6', sw=3.6, inner=
                f'<rect x="{x + 8}" y="{y + 8}" width="{fw - 16}" height="{fh - 22}" fill="{sky}"/>' + f'<circle cx="{x + fw * .4}" cy="{y + fh * .45}" r="{fh * .14}" fill="#C68A62" stroke="{INK}" stroke-width="1.6"/><circle cx="{x + fw * .62}" cy="{y + fh * .45}" r="{fh * .14}" fill="#B07A52" stroke="{INK}" stroke-width="1.6"/>' +
                f'<path d="M{x + fw * .22} {y + fh - 14} Q{x + fw * .4} {y + fh * .55} {x + fw * .5} {y + fh - 14}Z" fill="{RED}"/><path d="M{x + fw * .5} {y + fh - 14} Q{x + fw * .62} {y + fh * .55} {x + fw * .8} {y + fh - 14}Z" fill="#FFF1D6"/>') + \
                f'<circle cx="{x + fw / 2:.0f}" cy="{y + 2:.0f}" r="4" fill="{GOLD}" stroke="{INK}" stroke-width="1.6"/></g>'
    for k in range(int(w / 28)):
        o += marigold(14 + k * 28, 14, 11, fl(k, p), k, 2.2, 2)
    o += lights_line(20, 30, w - 20, 30, 20, 16, ['#FFE27A'], 3.4)
    return o


# ═══════════════════════════════ 章节表：8 件 (函数, 宽, 高, 中心x, 中心y, depth, 额外)
CH = {
    1: [('toran', lambda w, h, p: swag_garland(w, h, p, 3, True, True), 260, 150, 360, 356, 20),
        ('rangoli', rangoli, 440, 170, 360, 1020, 30),
        ('diyas', lambda w, h, p: diya_row(w, h, p, 9), 660, 100, 360, 1210, 90),
        ('pillar_garland', pillar_wrap, 90, 480, 70, 450, 25, {'mirror': {'x': 650, 'y': 450}}),
        ('jhula', swing, 230, 360, 566, 800, 50),
        ('gaddi', cushions, 260, 150, 160, 870, 55),
        ('tea_table', tea_table, 200, 160, 370, 838, 45),
        ('lights', lambda w, h, p: string_lights(w, h, p, 2), 720, 150, 360, 210, 10)],
    2: [('haldi_stool', stool, 330, 170, 360, 860, 50),
        ('drapes', drapes, 720, 640, 360, 330, 15),
        ('marigold_curtain', marigold_curtain, 300, 300, 360, 470, 20),
        ('brass_planter', brass_planter, 180, 240, 110, 830, 45),
        ('haldi_jars', haldi_jars, 260, 170, 340, 1090, 70),
        ('umbrella', umbrella, 300, 440, 600, 700, 40),
        ('banana_leaves', banana_leaves, 220, 300, 100, 1100, 80),
        ('photo_frame', photo_frame, 240, 320, 590, 1080, 60)],
    3: [('tent', canopy, 720, 280, 360, 140, 10),
        ('floor_mat', floor_mat, 520, 220, 360, 940, 40),
        ('lanterns', lantern_cluster, 660, 260, 360, 380, 20),
        ('painted_table', painted_table, 260, 200, 520, 1110, 75),
        ('flower_swing', flower_swing, 220, 420, 130, 690, 30),
        ('parasols', parasols, 720, 240, 360, 290, 15),
        ('bangle_stall', bangle_stall, 260, 280, 580, 720, 35),
        ('flower_cart', flower_cart, 280, 200, 180, 1110, 70)],
    4: [('backdrop', stage_backdrop, 480, 420, 360, 390, 15),
        ('dance_floor', dance_floor, 560, 240, 360, 1000, 30),
        ('dj_console', dj_console, 220, 150, 120, 820, 50),
        ('stage_lights', stage_lights, 720, 300, 360, 190, 12),
        ('couple_sofa', couple_sofa, 280, 190, 360, 610, 40),
        ('chandelier', chandelier, 220, 280, 360, 160, 13),
        ('flower_column', flower_column, 140, 380, 610, 830, 45),
        ('confetti', confetti_cannon, 220, 220, 140, 1150, 80)],
    5: [('car', vintage_car, 380, 220, 380, 960, 60),
        ('band', band_stand, 260, 220, 150, 1120, 75),
        ('lamp_post', lamp_post, 130, 420, 640, 860, 45, {'mirror': {'x': 80, 'y': 830}}),
        ('fireworks', fireworks, 600, 320, 360, 180, 5),
        ('gate_arch', street_arch, 520, 460, 360, 560, 20),
        ('petal_carpet', petal_carpet, 520, 500, 360, 1030, 25),
        ('banner', banner, 600, 150, 360, 340, 18),
        ('welcome_sign', welcome_sign, 200, 240, 600, 1130, 80)],
    6: [('mandap_roof', mandap_roof, 540, 360, 360, 470, 20),
        ('mandap_pillars', mandap_pillar, 70, 380, 160, 760, 30, {'mirror': {'x': 560, 'y': 760}}),
        ('lamp_stands', lamp_stand, 120, 240, 60, 880, 50, {'mirror': {'x': 660, 'y': 880}}),
        ('flower_aisle', flower_aisle, 480, 360, 360, 1100, 40),
        ('guest_chairs', guest_chairs, 260, 260, 150, 1060, 60, {'mirror': {'x': 570, 'y': 1060}}),
        ('drapes', drapes, 600, 380, 360, 450, 22),
        ('hanging_flowers', hanging_strings, 400, 180, 360, 380, 25),
        ('petal_bowl', petal_bowl, 200, 120, 360, 840, 35)],
    7: [('entrance_arch', entrance_arch, 380, 540, 360, 530, 20),
        ('buffet', buffet, 300, 160, 170, 830, 45),
        ('throne', throne, 300, 260, 360, 700, 30),
        ('chandelier', lambda w, h, p: chandelier(w, h, p, 1.3), 260, 320, 360, 160, 10),
        ('centerpieces', centerpieces, 700, 260, 360, 1090, 70),
        ('dessert_tower', dessert_tower, 140, 260, 600, 860, 50),
        ('photo_wall', photo_wall, 170, 230, 632, 600, 25),
        ('fireworks', fireworks, 720, 300, 360, 220, 5)],
}

AMBIENT = {
    1: [{'type': 'lights', 'rect': [0, 140, 720, 120], 'note': '串灯（c1_8）闪烁，未装时也可用墙上点点暖光'},
        {'type': 'flame', 'points': [[300, 1190], [420, 1190]], 'note': 'diya 火苗（c1_3 每个 diya 上方）轻轻跳动'},
        {'type': 'birds', 'rect': [0, 30, 720, 200], 'note': '黄昏天空飞鸟'},
        {'type': 'petals', 'rect': [0, 0, 720, 1280], 'note': '金盏花瓣飘落'}],
    2: [{'type': 'petals', 'rect': [0, 0, 720, 1280], 'note': '黄色花瓣 + 姜黄粉末粒子'},
        {'type': 'bunting', 'points': [[0, 250], [360, 290], [720, 250]], 'note': '屋檐彩旗飘动'},
        {'type': 'sway', 'target': 'c2_6', 'note': '大伞流苏摆动'},
        {'type': 'butterflies', 'rect': [0, 600, 720, 500]}],
    3: [{'type': 'lanterns_glow', 'target': 'c3_3', 'note': '灯笼呼吸发光 + 轻摆'},
        {'type': 'fireflies', 'rect': [0, 400, 720, 700]},
        {'type': 'sway', 'target': 'c3_5', 'note': '花秋千轻轻荡'},
        {'type': 'petals', 'rect': [0, 0, 720, 1280]}],
    4: [{'type': 'spotlight_sweep', 'target': 'c4_4', 'note': '舞台灯光柱左右扫'},
        {'type': 'disco_tiles', 'target': 'c4_2', 'note': '舞池地砖轮流亮'},
        {'type': 'confetti', 'rect': [0, 0, 720, 900]},
        {'type': 'twinkle', 'rect': [0, 60, 720, 450], 'note': '背景星点闪烁'}],
    5: [{'type': 'fireworks', 'rect': [60, 40, 600, 360], 'note': '烟花绽放（c5_4 装上后更多）'},
        {'type': 'bunting', 'points': [[100, 610], [360, 640], [620, 610]], 'note': '拱门彩旗飘'},
        {'type': 'lanterns_glow', 'points': [[80, 700], [640, 700]]},
        {'type': 'petals', 'rect': [140, 760, 440, 520], 'note': '花瓣地毯上空飘花瓣'}],
    6: [{'type': 'flame', 'points': [[60, 790], [660, 790], [360, 820]], 'note': '黄铜灯台和花瓣碗里的火苗'},
        {'type': 'lights', 'rect': [0, 470, 720, 60], 'note': '远处串灯闪烁'},
        {'type': 'twinkle', 'rect': [0, 0, 720, 400]},
        {'type': 'petals', 'rect': [140, 600, 440, 680]}],
    7: [{'type': 'fireworks', 'rect': [0, 60, 720, 320], 'note': '窗外夜空烟花'},
        {'type': 'crystal_glint', 'target': 'c7_4', 'note': '吊灯水晶闪光'},
        {'type': 'flame', 'target': 'c7_5', 'note': '桌上蜡烛'},
        {'type': 'dust', 'rect': [0, 200, 720, 900], 'note': '金色光尘'}],
}


def build(out):
    out.save('bg', 'bg_board', W, H, bg_board())
    layout = {'size': [W, H], 'board': {'stage': [14, 288, 692, 900], 'ambient': BOARD_AMBIENT}, 'chapters': {}}
    for n in range(1, 8):
        out.save('venue_bg', f'venue_{n}', W, H, venue(n))
        pieces = []
        for i, spec in enumerate(CH[n], start=1):
            key, fn, w, h, x, y, depth = spec[:7]
            extra = spec[7] if len(spec) > 7 else {}
            for st in range(3):
                out.save(f'c{n}', f'c{n}_{i}_{st}', w, h, fn(w, h, PAL[n][st]))
            pc = {'id': f'c{n}_{i}', 'key': key, 'x': x, 'y': y, 'depth': depth, 'scale': 1, 'w': w, 'h': h}
            pc.update(extra)
            pieces.append(pc)
        layout['chapters'][str(n)] = {'bg': f'venue_{n}', 'atlas': f'c{n}', 'pieces': pieces, 'ambient': AMBIENT[n]}
    os.makedirs(out.root, exist_ok=True)
    json.dump(layout, open(f'{out.root}/layout.json', 'w'), indent=1, ensure_ascii=False)
