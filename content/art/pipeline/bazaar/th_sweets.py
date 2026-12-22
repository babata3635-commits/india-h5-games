"""甜点主题 sweets_01..16。
01 拉杜(金橙球三颗,颗粒) 02 炸糖圈(亮橙螺旋) 03 炸奶球(深棕球,钢碗糖浆) 04 奶糕(粉绿方块,开心果)
05 白糖球(白球,蓝瓷碗) 06 腰果菱糕(银箔菱形叠) 07 奶饼(浅褐压纹圆饼两层) 08 酥丝糖(奶黄方块,纸托)
09 迈索尔酥(亮黄多孔砖) 10 花形奶酪糕(淡粉花形) 11 莫达克(桃橙褶子包) 12 蜂窝饼(金色圆饼,奶油顶)
13 冰棍(奶黄锥,红棍) 14 奶酪片(黄奶汤,青瓷浅碗) 15 胡萝卜糕(红橙,黄铜碗+勺) 16 礼盒(粉红盒,打开)
"""
from props import *


def vark(cx, cy, w, h, rot=0):
    """银箔：浅银色的不规则薄片 + 闪光。"""
    return (f'<g transform="rotate({rot} {cx} {cy})" opacity=".85"><path d="M{cx - w / 2} {cy - h / 2 + 2} L{cx + w / 2 - 3} {cy - h / 2} L{cx + w / 2} {cy + h / 2 - 2} L{cx - w / 2 + 3} {cy + h / 2}Z" fill="#EEF3FA"/>'
            f'<path d="M{cx - w / 2 + 4} {cy - h / 4} L{cx + w / 4} {cy + h / 3}" stroke="#fff" stroke-width="2"/></g>' + sparkle(cx + w * .3, cy - h * .3, 4))


def laddu(s):
    rnd = random.Random(1)
    parts = [plate(64, 100, 50, 12, '#7DB84E')]
    for (x, y, r) in [(40, 78, 22), (88, 78, 22), (64, 50, 23)]:
        parts.append(P(C(x, y, r), '#F7A21B', g='rad', tex='grain'))
        parts.append(scatter(rnd, 34, x, y, r * .85, r * .85, 1.4, 2.4, ['#FFD36A', '#E07A0A', '#FFE9A8'], .9))
        parts.append(gloss(x - r * .38, y - r * .42, r * .3, r * .16, -30, .55))
    parts.append(dots([(60, 36), (68, 40), (36, 66)], 2.2, '#5BBA47'))
    s.icon(parts, shadow=(64, 112, 50))


def jalebi(s):
    pts = []
    for i in range(46):
        a = i * .5; r = 3 + i * .95
        pts.append((64 + math.cos(a) * r, 64 + math.sin(a) * r * .85))
    d = smooth(pts, close=False)
    pts2 = [(64 + math.cos(a) * 38 - 18, 72 + math.sin(a) * 30) for a in [i * .5 for i in range(14)]]
    s.icon([P(d, '#FF8A1A', line=11, g='lin'),
            line(d[1].split('"')[1], '#FFD36A', 3, .8),
            line(d[1].split('"')[1], '#fff', 1.2, .5, dash='3 9'),
            sparkle(100, 28, 8), sparkle(26, 34, 5)], shadow=(64, 112, 48))


def gulab(s):
    back, front = bowl(64, 62, 48, STEEL, depth=40, rim=15)
    syrup = P(E(64, 64, 42, 11), '#B8561C', g='v', inner=0, op=.95)
    balls = []
    for (x, y) in [(44, 56), (84, 56), (64, 46)]:
        balls += [P(C(x, y, 18), '#6E2A10', g='rad'), gloss(x - 6, y - 7, 6, 3.5, -30, .7)]
    s.icon([back, syrup, balls, front, sparkle(100, 82, 6)], shadow=(64, 110, 46))


def barfi(s):
    parts = []
    for (x, y, c) in [(26, 64, '#F7B6CF'), (62, 70, '#BDE59A'), (44, 40, '#F7EAC4')]:
        parts += box(x, y, 38, 20, 22, c)
        parts.append(dots([(x + 10, y - 6), (x + 22, y - 9), (x + 30, y - 5)], 2.4, '#5BBA47'))
        parts.append(vark(x + 20, y - 7, 18, 8))
    s.icon(parts, shadow=(64, 108, 48))


def rasgulla(s):
    back, front = bowl(64, 64, 48, '#3D8BD9', depth=40, rim=15)
    rnd = random.Random(4)
    balls = []
    for (x, y) in [(44, 58), (84, 58), (64, 44)]:
        balls += [P(C(x, y, 19), '#FFFBF2', g='rad', tex='noise'), gloss(x - 6, y - 7, 7, 4, -30, .9),
                  scatter(rnd, 8, x + 2, y + 3, 12, 10, 1, 1.6, ['#E8DCC0'])]
    s.icon([back, P(E(64, 66, 42, 11), '#F4F8FF', g='v', inner=0), balls, front,
            paisley_band(26, 84, 76, 8, '#FFFFFF', 6, .7)], shadow=(64, 110, 46))


def kaju(s):
    parts = [plate(64, 98, 52, 13, '#C9D6E8')]
    for i, y in enumerate([86, 70, 54, 38]):
        w = 46 - i * 4
        dia = poly([(64, y - 14), (64 + w, y), (64, y + 14), (64 - w, y)])
        parts.append(P(D(f'M{64 - w} {y} L64 {y + 14} L{64 + w} {y} L{64 + w} {y + 5} L64 {y + 19} L{64 - w} {y + 5}Z'), '#D9C08E', g='v'))
        parts.append(P(dia, '#F3E2BE', g='lin'))
        parts.append(f'<path d="M64 {y - 9} L{64 + w * .62} {y} L64 {y + 9} L{64 - w * .62} {y}Z" fill="#EEF3FA" opacity=".85"/>')
    parts.append(sparkle(100, 30, 8))
    parts.append(sparkle(30, 44, 5))
    s.icon(parts, shadow=(64, 110, 50))


def peda(s):
    parts = []
    for (cx, cy) in [(64, 86), (64, 58)]:
        parts.append(P(E(cx, cy + 8, 40, 16), '#C08A4E', g='cylh'))
        parts.append(P(E(cx, cy, 40, 16), '#E8BE84', g='rad', tex='noise'))
        parts.append(f'<ellipse cx="{cx}" cy="{cy}" rx="14" ry="6" fill="#C9955A"/>')
        parts.append(''.join(line(f'M{f(cx + math.cos(a) * 18)} {f(cy + math.sin(a) * 8)} L{f(cx + math.cos(a) * 34)} {f(cy + math.sin(a) * 13)}', '#B98048', 2, .6)
                             for a in [i * math.pi / 6 for i in range(12)]))
    parts.append(P(C(64, 57, 5), '#E8410E', g='rad'))
    parts.append(gloss(44, 52, 8, 3, -10, .5))
    s.icon(parts, shadow=(64, 110, 46))


def soan(s):
    cup = poly([(22, 60), (106, 60), (98, 106), (30, 106)])
    parts = [P(cup, '#F2F4F8', g='lin')]
    parts.append(''.join(line(f'M{x} 62 L{x + (64 - x) * .1} 104', '#C9D1DE', 1.6, .8) for x in range(28, 104, 8)))
    parts += box(30, 38, 54, 30, 22, '#F7DE9A')
    rnd = random.Random(5)
    fl = ''.join(line(f'M{f(rnd.uniform(32, 80))} {f(rnd.uniform(42, 66))} l{f(rnd.uniform(6, 14))} {f(rnd.uniform(-2, 2))}', '#D9A84E', 1.6, .8) for _ in range(18))
    fl += ''.join(line(f'M{f(rnd.uniform(36, 90))} {f(rnd.uniform(20, 36))} l{f(rnd.uniform(5, 10))} {f(rnd.uniform(-3, 3))}', '#FFF4CC', 1.6, .9) for _ in range(10))
    parts.append(fl)
    parts.append(dots([(50, 26), (66, 24), (76, 30)], 2.4, '#5BBA47'))
    s.icon(parts, shadow=(64, 110, 48))


def mysore(s):
    parts = box(18, 50, 70, 44, 30, '#FFC21A', top='#FFD95A', side='#E89A0A')
    rnd = random.Random(8)
    holes = ''
    for _ in range(26):
        x, y = rnd.uniform(22, 84), rnd.uniform(54, 90)
        holes += f'<ellipse cx="{f(x)}" cy="{f(y)}" rx="{f(rnd.uniform(1.5, 3.2))}" ry="{f(rnd.uniform(1.2, 2.4))}" fill="#C9780A" opacity=".75"/>'
    for _ in range(10):
        x, y = rnd.uniform(26, 100), rnd.uniform(30, 46)
        holes += f'<ellipse cx="{f(x)}" cy="{f(y)}" rx="2.2" ry="1.2" fill="#E8A21A" opacity=".8"/>'
    parts.append(holes)
    parts.append(streak(24, 56, 24, 88, 3, .4))
    parts.append(sparkle(106, 32, 7))
    s.icon(parts, shadow=(64, 108, 52))


def sandesh(s):
    pts = []
    for i in range(24):
        a = i * math.pi / 12; r = 44 if i % 2 == 0 else 37
        pts.append((64 + math.cos(a) * r, 66 + math.sin(a) * r * .62))
    parts = [P(D('M20 70 L20 80 Q64 112 108 80 L108 70Z'), '#E9A8B8', g='cylh'),
             P(smooth(pts), '#FFD3DD', g='rad')]
    for i in range(12):
        a = i * math.pi / 6
        parts.append(line(f'M{f(64 + math.cos(a) * 14)} {f(66 + math.sin(a) * 9)} L{f(64 + math.cos(a) * 34)} {f(66 + math.sin(a) * 21)}', '#E795AA', 2, .8))
    parts.append(P(E(64, 64, 12, 8), '#9ED46B', g='rad'))
    parts.append(dots([(60, 62), (68, 64), (64, 68)], 1.8, '#4E8A2E'))
    parts.append(gloss(42, 54, 10, 4, -15, .55))
    s.icon(parts, shadow=(64, 110, 46))


def modak(s):
    body = smooth([(64, 14), (74, 32), (96, 58), (100, 86), (86, 102), (64, 106), (42, 102), (28, 86), (32, 58), (54, 32)])
    pleats = ''.join(line(f'M64 18 Q{64 + k * 22} 60 {64 + k * 34} 100', '#D9733A', 2.2, .65) for k in (-1, -.55, 0, .55, 1))
    s.icon([P(body, '#FFAE72', g='rad'), pleats, P(C(64, 16, 5), '#FFC79A', g='rad'),
            gloss(48, 50, 6, 14, 20, .55)], shadow=(64, 110, 40))


def ghevar(s):
    rnd = random.Random(2)
    disc = E(64, 70, 54, 32)
    holes = ''
    for _ in range(70):
        a = rnd.uniform(0, 6.283); d = math.sqrt(rnd.uniform(.08, 1))
        holes += f'<circle cx="{f(64 + math.cos(a) * d * 48)}" cy="{f(70 + math.sin(a) * d * 27)}" r="{f(rnd.uniform(2, 3.8))}" fill="#A8640E" opacity=".85"/>'
    s.icon([P(D('M10 70 L10 78 Q64 120 118 78 L118 70Z'), '#C9821E', g='cylh'), P(disc, '#F2B544', g='rad'),
            clip(s, disc, holes),
            P(E(64, 64, 30, 15), '#FFF4DC', g='rad'),
            ''.join(f'<rect x="{x - 4}" y="{y - 2}" width="9" height="4" rx="2" fill="#7DB84E" transform="rotate({x - 64} {x} {y})"/>' for x, y in [(52, 62), (66, 58), (76, 66), (58, 70)]),
            ''.join(line(f'M{x} {y} l3 5', '#E8410E', 2.2) for x, y in [(60, 60), (72, 62), (64, 66)]),
            sparkle(104, 40, 7)], shadow=(64, 114, 54))


def kulfi(s):
    cone = D('M40 32 Q64 10 88 32 L84 86 Q64 96 44 86Z')
    s.icon([P(R(58, 84, 12, 36, 4), '#D9343A', g='cyl'),
            P(cone, '#FFE9B0', g='cyl'),
            P(D('M42 50 Q64 58 86 50 L85 62 Q64 70 43 62Z'), '#A7D96B', g='v', inner=0),
            dots([(52, 40), (62, 36), (74, 40), (56, 76), (72, 78), (66, 26)], 2.6, '#6DA83A'),
            dots([(60, 44), (78, 32), (48, 70)], 2, '#E8410E'),
            gloss(50, 36, 4, 10, 10, .55),
            sparkle(98, 22, 7)], shadow=(64, 116, 22))


def rasmalai(s):
    dish = E(64, 76, 56, 26)
    s.icon([P(D('M8 76 Q14 108 64 108 Q114 108 120 76Z'), '#2BA39A', g='lin'),
            P(dish, '#38B6AB', g='v'),
            P(E(64, 74, 48, 19), '#FFE07A', g='rad', inner='#E8B33A'),
            [P(E(x, y, 16, 8), '#FFF6E2', g='rad') for x, y in [(44, 72), (84, 72), (64, 64)]],
            dots([(40, 70), (48, 72), (80, 70), (88, 72), (62, 62), (68, 64)], 1.8, '#5BBA47'),
            ''.join(line(f'M{x} {y} l3 4', '#E8410E', 1.8) for x, y in [(44, 68), (84, 68), (66, 60)]),
            paisley_band(22, 92, 84, 8, '#FFF4DC', 7, .8),
            gloss(40, 64, 6, 2.5, 0, .7)], shadow=(64, 112, 56))


def halwa(s):
    rnd = random.Random(15)
    back, front = bowl(64, 60, 46, BRASS, depth=40, rim=14)
    s.icon([P(D('M82 52 L112 12'), '#C9D1DE', line=7),
            back, mound(64, 64, 42, 20, '#E2461E', seed=9, tex='grain'),
            scatter(rnd, 24, 64, 54, 34, 9, 1, 2, ['#FF8A4A', '#B82A10']),
            [P(E(x, y, 5, 3, a), '#F7E2B8', g='rad', out=False) for x, y, a in [(50, 48, -20), (70, 44, 30), (80, 54, 0), (58, 56, 60)]],
            P(E(86, 50, 8, 4, -50), '#C9D1DE', g='v'),
            front, sparkle(104, 78, 6)], shadow=(64, 108, 46))


def mithai_box(s):
    lid = poly([(26, 44), (40, 10), (110, 10), (100, 44)])
    parts = [P(lid, '#E8457E', g='lin'), paisley_band(42, 20, 58, 10, '#FFD45A', 5),
             P(R(16, 46, 96, 58, 6), '#D6336C', g='lin'),
             P(R(22, 42, 84, 18, 4), '#7A1238', g='v', inner=0)]
    for i, (x, c) in enumerate([(32, '#F7A21B'), (52, '#FFFBF2'), (72, '#6E2A10'), (92, '#BDE59A')]):
        parts.append(P(C(x, 46, 9.5), c, g='rad'))
        parts.append(gloss(x - 3, 42, 3, 2, -30, .7))
    parts += [P(R(56, 46, 16, 58, 2), '#FFD45A', g='cyl'),
              P(D('M64 74 Q46 62 44 76 Q46 86 64 78 Q82 86 84 76 Q82 62 64 74Z'), '#FFC93C', g='lin'),
              P(C(64, 76, 5), '#E8AE32', g='rad'),
              f'<rect x="16" y="94" width="96" height="4" fill="#FFD45A" opacity=".8"/>',
              sparkle(108, 16, 8)]
    s.icon(parts, shadow=(64, 112, 52))


ITEMS = [laddu, jalebi, gulab, barfi, rasgulla, kaju, peda, soan, mysore, sandesh, modak, ghevar, kulfi, rasmalai, halwa, mithai_box]
