"""花卉主题 flowers_01..16（14 号原"图尔西 tulsi"有宗教含义，换成"苦楝枝 neem sprig"）。
01 万寿菊(橙,褶边球) 02 莲花(淡粉层瓣) 03 茉莉花串(白,盘绕) 04 玫瑰(深红) 05 扶桑(朱红,长花蕊)
06 向日葵(金黄+深棕心) 07 晚香玉(白花穗,长茎) 08 鸡蛋花(奶黄,五瓣旋) 09 兰花(紫) 10 大丽花(珊瑚色尖瓣球)
11 睡莲(蓝瓣+荷叶) 12 三角梅(品紫苞片枝) 13 菊花(浅黄细瓣) 14 苦楝枝(绿叶) 15 花环(橙黄环) 16 花篮(藤篮+杂花)
"""
from props import *

GREEN = '#4FA83D'


def petal_ring(cx, cy, n, L, W, col, rot=0, sq=1.0, tip=.5, inner=None):
    out = []
    for i in range(n):
        a = rot + i * 360 / n
        g = smooth([(cx, cy), (cx + W * .55, cy - L * .45), (cx + W * tip * .5, cy - L), (cx - W * tip * .5, cy - L), (cx - W * .55, cy - L * .45)])
        out.append(G([P(g, col, g='v', inner=inner)], f'translate({cx} {cy}) scale(1 {sq}) translate({-cx} {-cy}) rotate({a:.1f} {cx} {cy})'))
    return out


def marigold(s):
    rnd = random.Random(1)
    parts = leaf(20, 98, 40, 18, -10, GREEN, False) + leaf(108, 98, 40, 18, 190, GREEN, False)
    parts.append(P(C(64, 64, 44), '#F28C0F', g='rad'))
    ruff = ''
    for ring_r, n, c in [(40, 26, '#FF9F1C'), (31, 22, '#FFAE2A'), (21, 16, '#FFC03A'), (11, 10, '#FFD45A')]:
        for i in range(n):
            a = i * 2 * math.pi / n + ring_r
            x, y = 64 + math.cos(a) * ring_r, 64 + math.sin(a) * ring_r
            ruff += (f'<path d="M{f(x - 6)} {f(y + 3)} Q{f(x)} {f(y - 8)} {f(x + 6)} {f(y + 3)}" fill="{c}" stroke="#C25A0A" stroke-width="1.3" transform="rotate({f(math.degrees(a) + 90)} {f(x)} {f(y)})"/>')
    parts += [ruff, f'<circle cx="64" cy="64" r="44" fill="url(#mgs)"/>', gloss(48, 46, 12, 6, -40, .35)]
    s.defs.append('<radialGradient id="mgs" cx=".35" cy=".3" r=".8"><stop offset=".5" stop-color="#3A1E5C" stop-opacity="0"/><stop offset="1" stop-color="#7A2A0A" stop-opacity=".35"/></radialGradient>')
    s.icon(parts, shadow=(64, 112, 46))


def lotus(s):
    parts = [P(E(64, 96, 54, 14), '#3E9C4A', g='rad'), line('M64 96 L104 92', '#2E7A3A', 2)]
    for a, L, c in [(-70, 44, '#F7B6CF'), (70, 44, '#F7B6CF'), (-40, 54, '#F9C7DA'), (40, 54, '#F9C7DA'), (-14, 62, '#FBD7E5'), (14, 62, '#FBD7E5'), (0, 66, '#FDE6EF')]:
        g = smooth([(64, 92), (64 + 14, 92 - L * .5), (64, 92 - L), (64 - 14, 92 - L * .5)])
        parts.append(G([P(g, c, g='lin', sh=1.1)], f'rotate({a} 64 92)'))
    parts += [line('M64 34 L64 84', '#E67AA4', 1.6, .7), P(E(64, 86, 14, 6), '#FFC93C', g='rad'), sparkle(98, 30, 6)]
    s.icon(parts, shadow=(64, 110, 52))


def jasmine(s):
    pts = [(64 + math.cos(t) * (40 - t * 3.2), 60 + math.sin(t) * (34 - t * 2.6)) for t in [i * .35 for i in range(30)]]
    parts = [P(smooth(pts, close=False), '#5BBA47', line=3, out=False)]
    for i, (x, y) in enumerate(pts[::2]):
        a = i * 47
        parts.append(G([P(E(x, y, 6, 9), '#FFFDF6', g='rad', lvl='S'), P(E(x, y + 9, 2.4, 4), '#9ED46B', g='flat', lvl='S')], f'rotate({a} {f(x)} {f(y)})'))
    for x, y in [(96, 34), (30, 40)]:
        parts.append([P(E(x + dx, y + dy, 5, 7), '#FFFFFF', g='rad', lvl='S') for dx, dy in [(0, -7), (7, 0), (0, 7), (-7, 0)]])
        parts.append(P(C(x, y, 3), '#FFE27A', g='flat'))
    s.icon(parts, shadow=(64, 108, 46))


def rose(s):
    parts = [P(D('M64 80 L64 122'), '#3E8E33', line=6), leaf(64, 104, 36, 18, -30, GREEN), leaf(64, 112, 34, 16, 200, GREEN)]
    parts.append(P(smooth([(22, 56), (30, 28), (64, 18), (98, 28), (106, 56), (92, 84), (64, 92), (36, 84)]), '#C8102E', g='rad'))
    for k, (r, c) in enumerate([(30, '#D9203A'), (21, '#E2304A'), (12, '#B00C26')]):
        parts.append(P(D(arc(64, 54, r, 150 + k * 40, 390 + k * 40, r * .9) + ' Q64 54 ' + f'{f(64 + math.cos(math.radians(150 + k * 40)) * r)} {f(54 + math.sin(math.radians(150 + k * 40)) * r * .9)}Z'), c, g='lin', out=False))
    parts += [line('M38 50 Q64 40 90 54 M44 70 Q64 80 86 68', '#8E0A1E', 1.8, .7), gloss(42, 36, 10, 5, -35, .45)]
    s.icon(parts, shadow=(64, 116, 36))


def hibiscus(s):
    parts = []
    for i in range(5):
        a = i * 72 - 90
        g = smooth([(64, 64), (64 + 26, 64 - 20), (64 + 22, 64 - 46), (64, 64 - 50), (64 - 22, 64 - 46), (64 - 26, 64 - 20)])
        parts.append(G([P(g, '#F2402A', g='lin', sh=1.1), line('M64 60 L64 26', '#B8180E', 1.6, .6)], f'rotate({a + 90} 64 64)'))
    parts += [P(C(64, 64, 10), '#B8180E', g='rad'),
              P(D('M64 64 Q84 50 100 22'), '#FFD45A', line=4),
              dots([(98, 20), (104, 24), (96, 26), (102, 16)], 3, '#FFC21A'), gloss(40, 44, 9, 4, -40, .45)]
    s.icon(parts, shadow=(64, 116, 44))


def sunflower(s):
    parts = petal_ring(64, 62, 18, 48, 16, '#FFC21A', 0, 1, .3) + petal_ring(64, 62, 18, 40, 14, '#FFD84A', 10, 1, .3)
    rnd = random.Random(3)
    parts += [P(C(64, 62, 22), '#6E3A12', g='rad', tex='noise'), scatter(rnd, 40, 64, 62, 18, 18, 1.2, 2, ['#3A1E0A', '#A0642E']),
              gloss(56, 54, 6, 3.5, -30, .35)]
    s.icon(parts, shadow=(64, 116, 44))


def tuberose(s):
    parts = [P(D('M64 122 Q60 80 64 16'), '#3E8E33', line=6), leaf(64, 120, 50, 12, -64, GREEN, False), leaf(64, 120, 50, 12, -116, GREEN, False)]
    for i, (dx, y, r) in enumerate([(-14, 92, 13), (14, 80, 13), (-14, 64, 12), (14, 52, 11), (-10, 38, 9), (8, 28, 7)]):
        x = 64 + dx
        parts.append(P(D(f'M64 {y + 6} L{x} {y}'), '#3E8E33', line=3))
        for k in range(6):
            a = k * 60 + i * 15
            g = smooth([(x, y), (x + r * .35, y - r * .5), (x, y - r), (x - r * .35, y - r * .5)])
            parts.append(G([P(g, '#FFFDF6', g='lin', lt='#FFFFFF', dk='#D8E4C8', lvl='S')], f'rotate({a} {x} {y})'))
        parts.append(P(C(x, y, r * .22), '#E8F0A0', g='flat', out=False))
    parts += [P(E(66, 14, 4, 8), '#B8E090', g='rad', lvl='S'), P(E(58, 18, 3.5, 7, -20), '#B8E090', g='rad', lvl='S')]
    s.icon(parts, shadow=(64, 120, 30))


def champa(s):
    parts = []
    for i in range(5):
        a = i * 72
        g = smooth([(64, 64), (90, 52), (100, 30), (84, 22), (66, 36)])
        parts.append(G([P(g, '#FFF6DC', g='lin', lt='#FFFFFF', dk='#E8C88A')], f'rotate({a} 64 64)'))
    parts += [P(C(64, 64, 14), '#FFC93C', g='rad', out=False, inner=0),
              f'<circle cx="64" cy="64" r="14" fill="url(#chg)"/>', sparkle(100, 100, 6)]
    s.defs.append('<radialGradient id="chg"><stop offset="0" stop-color="#FFB020"/><stop offset="1" stop-color="#FFF6DC" stop-opacity="0"/></radialGradient>')
    s.icon(parts, shadow=(64, 114, 44))


def orchid(s):
    parts = [P(D('M100 120 Q108 60 84 20'), '#6B8E3A', line=4)]
    for (cx, cy, sc) in [(56, 64, 1), (92, 26, .55)]:
        def T(x, y): return (cx + x * sc, cy + y * sc)
        sep = [smooth([T(0, 0), T(-10, -30), T(0, -46), T(10, -30)]), smooth([T(0, 0), T(-40, 10), T(-44, 4), T(-30, -10)]), smooth([T(0, 0), T(40, 10), T(44, 4), T(30, -10)]),
               smooth([T(0, 0), T(-32, -30), T(-40, -12), T(-14, 6)]), smooth([T(0, 0), T(32, -30), T(40, -12), T(14, 6)])]
        parts += [P(g, '#A35BD8', g='lin') for g in sep]
        parts += [P(smooth([T(-10, 0), T(0, -6), T(10, 0), T(14, 20), T(0, 32), T(-14, 20)]), '#6A1FA8', g='rad'),
                  P(C(*T(0, -2), 5 * sc), '#FFD45A', g='rad', lvl='S')]
    parts.append(line('M40 76 Q56 70 72 76', '#FFE6FF', 1.5, .7))
    s.icon(parts, shadow=(64, 116, 44))


def dahlia(s):
    parts = []
    for r, n, c, off in [(46, 16, '#F2705A', 0), (36, 14, '#F7866E', 12), (26, 12, '#FA9C82', 5), (15, 9, '#FDB59E', 20)]:
        for i in range(n):
            a = off + i * 360 / n
            g = poly([(64, 64), (60, 64 - r * .55), (64, 64 - r), (68, 64 - r * .55)])
            parts.append(G([P(g, c, g='v', lvl='S', out=r == 46)], f'rotate({a:.1f} 64 64)'))
    parts += [P(C(64, 64, 6), '#FFD45A', g='rad', out=False), gloss(44, 44, 10, 5, -40, .3)]
    s.icon(parts, shadow=(64, 114, 46))


def waterlily(s):
    pad = D('M12 86 Q12 62 64 60 Q116 62 116 86 Q116 110 64 112 Q12 110 12 86Z M64 86 L104 72 L100 64Z')
    parts = [P(D('M12 86 Q12 64 64 62 Q116 64 116 86 Q116 110 64 112 Q12 110 12 86Z'), '#3E9C4A', g='rad'),
             line('M64 88 L108 74', '#2E7A3A', 3), line('M64 88 L30 102 M64 88 L80 108 M64 88 L26 78', '#2E7A3A', 1.5, .6)]
    for a, L, c in [(-62, 40, '#3F7FE0'), (62, 40, '#3F7FE0'), (-32, 50, '#5A95F0'), (32, 50, '#5A95F0'), (0, 56, '#7AAEF8')]:
        g = smooth([(64, 84), (64 + 10, 84 - L * .5), (64, 84 - L), (64 - 10, 84 - L * .5)])
        parts.append(G([P(g, c, g='lin', sh=1.1)], f'rotate({a} 64 84)'))
    parts += [P(E(64, 78, 10, 5), '#FFC93C', g='rad'), dots([(58, 74), (64, 72), (70, 74)], 2, '#FFE58A'),
              f'<ellipse cx="30" cy="104" rx="6" ry="2" fill="#fff" opacity=".5"/>']
    s.icon(parts, shadow=(64, 116, 50))


def bougainvillea(s):
    parts = [P(D('M14 110 Q50 80 70 70 Q96 56 114 20'), '#7A4A22', line=5), leaf(40, 92, 26, 12, 150, GREEN, False), leaf(96, 50, 24, 12, -10, GREEN, False)]
    for (cx, cy, sc) in [(46, 58, 1), (82, 44, .9), (78, 84, .85), (104, 24, .6), (30, 86, .6)]:
        for i in range(3):
            a = i * 120 + cx
            g = smooth([(cx, cy), (cx + 12 * sc, cy - 10 * sc), (cx, cy - 22 * sc), (cx - 12 * sc, cy - 10 * sc)])
            parts.append(G([P(g, '#C21E8A', g='lin', sh=1.1, lvl='S' if sc < .7 else None), line(f'M{cx} {cy - 2} L{cx} {f(cy - 16 * sc)}', '#8E1060', 1.2, .6)], f'rotate({a} {cx} {cy})'))
        parts.append(P(C(cx, cy, 3 * sc), '#FFF4DC', g='flat', out=False))
    s.icon(parts, shadow=(64, 116, 48))


def chrysanthemum(s):
    parts = []
    for r, n, c, off in [(46, 30, '#F7C21A', 0), (38, 26, '#FFD23A', 6), (28, 22, '#FFDF60', 3), (18, 16, '#FFEA90', 9)]:
        for i in range(n):
            a = off + i * 360 / n
            parts.append(G([P(D(f'M64 64 L64 {64 - r}'), c, line=5, out=r == 46, lvl='S')], f'rotate({a:.1f} 64 64)'))
    parts += [P(C(64, 64, 9), '#E07A10', g='rad', out=False), gloss(44, 44, 10, 5, -40, .3)]
    s.icon(parts, shadow=(64, 114, 46))


def neem(s):
    parts = [P(D('M20 116 Q50 70 108 18'), '#7A5A2A', line=5)]
    for t in [.18, .32, .46, .6, .74, .88]:
        x = 20 + (108 - 20) * t; y = 116 + (18 - 116) * t - math.sin(t * math.pi) * 14
        parts += leaf(x, y, 30, 11, -110 + 20, '#3FAE3A', False) + leaf(x, y, 30, 11, 20, '#58C24A', False)
    parts += leaf(108, 18, 26, 10, -40, '#58C24A', False)
    parts.append(line('M30 104 Q60 66 100 26', '#B8E890', 1.2, .5))
    s.icon(parts, shadow=(64, 116, 44))


def garland(s):
    parts = []
    n = 22
    for i in range(n):
        a = math.radians(i * 360 / n)
        x, y = 64 + math.cos(a) * 42, 60 + math.sin(a) * 42
        c = '#FF8A1A' if i % 3 else '#FFC21A'
        parts.append(P(C(x, y, 10), c, g='rad', tex='grain', lvl='S'))
        parts.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="4" fill="{dark(c, .3)}" opacity=".5"/>')
    parts += [P(D('M64 102 L56 122 M64 102 L72 122'), '#E0222E', line=4), P(C(64, 102, 7), '#E0222E', g='rad'),
              gloss(36, 32, 8, 4, -40, .5)]
    s.icon(parts, shadow=(64, 116, 40))


def basket(s):
    parts = [P(D('M28 58 Q64 0 100 58'), '#B9783F', line=6)]
    for x, y, c, r in [(42, 54, '#FF8A1A', 13), (64, 46, '#C8102E', 14), (86, 54, '#FFE27A', 13), (54, 58, '#FFFDF6', 9), (76, 58, '#A35BD8', 9)]:
        parts.append(P(C(x, y, r), c, g='rad', tex='grain'))
        parts.append(f'<circle cx="{x}" cy="{y}" r="{r * .4:.1f}" fill="{dark(c, .3)}" opacity=".6"/>')
    parts += leaf(22, 62, 22, 10, 200, GREEN, False) + leaf(106, 62, 22, 10, -20, GREEN, False)
    body = D('M16 62 L112 62 L100 110 Q64 118 28 110Z')
    weave = ''.join(f'<path d="M14 {y} Q64 {y + 6} 114 {y}" stroke="#8E5428" stroke-width="2" fill="none"/>' for y in range(70, 116, 9))
    weave += ''.join(f'<path d="M{x} 62 L{64 + (x - 64) * .8} 116" stroke="#8E5428" stroke-width="1.6" fill="none" opacity=".6"/>' for x in range(20, 112, 10))
    parts += [P(body, '#D9A066', g='lin', tex='noise'), clip(s, body, weave), P(R(12, 58, 104, 10, 5), '#C88A50', g='cylh')]
    s.icon(parts, shadow=(64, 116, 50))


ITEMS = [marigold, lotus, jasmine, rose, hibiscus, sunflower, tuberose, champa, orchid, dahlia, waterlily, bougainvillea, chrysanthemum, neem, garland, basket]
