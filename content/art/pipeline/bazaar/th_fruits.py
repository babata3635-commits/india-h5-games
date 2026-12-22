"""水果主题 fruits_01..16。
01 芒果(黄橙+红晕,肾形) 02 香蕉串(亮黄) 03 番石榴(浅黄绿+粉切面) 04 石榴(深红+籽切面) 05 木瓜(橙绿,剖半黑籽)
06 嫩椰子(鲜绿+吸管) 07 西瓜片(红三角绿皮) 08 荔枝(粉红疙瘩串) 09 番荔枝(灰绿鳞片) 10 海蒲桃(深紫小果,叶托)
11 橙子(橙+切片) 12 菠萝(黄棕菱格+绿冠) 13 葡萄(绿串) 14 人心果(棕椭圆+剖面) 15 杨桃(黄绿星形片) 16 菠萝蜜(橄榄黄大刺果+果肉)
"""
from props import *

GREEN = '#4FA83D'


def mango(s):
    body = smooth([(22, 46), (40, 26), (66, 26), (92, 44), (110, 74), (104, 102), (80, 110), (54, 98), (40, 78), (24, 66)])
    s.icon([P(body, '#FFC21A', g='lin', lt='#D8EC5A', dk='#E0402A', sh=1.2),
            f'<ellipse cx="40" cy="44" rx="16" ry="12" fill="#8CCB3A" opacity=".6" filter="url(#glow)"/>',
            f'<ellipse cx="90" cy="90" rx="16" ry="14" fill="#F2402A" opacity=".45" filter="url(#glow)"/>',
            P(D('M34 32 Q30 22 34 12'), '#6E4A22', line=5),
            leaf(34, 14, 44, 18, 10, GREEN),
            dots([(56, 60), (74, 80), (84, 62), (60, 84)], 1.4, '#C8701A', .6),
            gloss(48, 44, 14, 6, 30, .5)], shadow=(68, 114, 44))


def banana(s):
    parts = [P(R(56, 12, 16, 22, 5, rot=-10), '#7A8E2A', g='cyl')]
    for i, a in enumerate([-38, -18, 2, 22, 40]):
        g = D('M64 28 Q34 40 30 76 Q30 100 40 108 Q48 104 46 80 Q48 52 70 34Z')
        parts.append(G([P(g, '#FFD21A', g='lin', lt='#FFF2A0', dk='#D89A0A'), line('M58 36 Q38 52 38 98', '#E8A80A', 1.6, .6),
                        P(D('M40 108 L42 112'), '#6E4A22', line=4)], f'translate(8 0) rotate({a} 64 28)'))
    parts.append(gloss(54, 44, 8, 3, -60, .45))
    s.icon(parts, shadow=(64, 116, 48))


def guava(s):
    s.icon([P(C(54, 60, 40), '#B8D84A', g='rad', lt='#E8F49A', dk='#6E9A2A'),
            P(D('M50 20 Q52 12 58 8'), '#6E4A22', line=4), leaf(56, 12, 30, 14, -30, GREEN, False),
            dots([(40, 50), (62, 46), (70, 70), (44, 80), (30, 64)], 1.6, '#7A9A2A', .6),
            P(C(90, 84, 26), '#B8D84A', g='rad'),
            P(C(90, 84, 21), '#FF8AA0', g='rad', inner='#E8F49A'),
            P(C(90, 84, 11), '#FFB6C4', g='flat', out=False),
            ''.join(f'<ellipse cx="{f(90 + math.cos(a) * 14)}" cy="{f(84 + math.sin(a) * 14)}" rx="2" ry="1.4" fill="#FFF4C0" transform="rotate({f(math.degrees(a))} {f(90 + math.cos(a) * 14)} {f(84 + math.sin(a) * 14)})"/>' for a in [i * math.pi / 5 for i in range(10)]),
            gloss(38, 40, 10, 6, -40, .5)], shadow=(64, 112, 48))


def pomegranate(s):
    rnd = random.Random(4)
    half = C(86, 82, 26)
    seeds = ''
    for _ in range(40):
        a = rnd.uniform(0, 6.28); d = math.sqrt(rnd.uniform(0, 1)) * 19
        x, y = 86 + math.cos(a) * d, 82 + math.sin(a) * d
        seeds += f'<circle cx="{f(x)}" cy="{f(y)}" r="3.3" fill="#E0103A" stroke="#8A0A20" stroke-width=".8"/><circle cx="{f(x - 1)}" cy="{f(y - 1)}" r="1" fill="#FFB0C0"/>'
    s.icon([P(C(50, 58, 40), '#C8102E', g='rad', sh=1.2),
            P(poly([(40, 22), (44, 10), (50, 18), (56, 8), (60, 20), (64, 14), (62, 26), (42, 28)]), '#A80C26', g='v'),
            P(half, '#C8102E', g='rad'), P(C(86, 82, 21), '#FFE0C8', g='flat', inner='#E8A090'), clip(s, C(86, 82, 21), seeds),
            gloss(36, 40, 11, 6, -40, .5)], shadow=(64, 114, 50))


def papaya(s):
    whole = smooth([(20, 50), (40, 30), (70, 30), (92, 46), (90, 66), (62, 70), (32, 70)])
    half = smooth([(30, 80), (56, 64), (92, 62), (114, 78), (108, 100), (70, 108), (40, 100)])
    s.icon([P(whole, '#7DB84E', g='lin', lt='#D8E870', dk='#3E7A2A'),
            f'<ellipse cx="70" cy="44" rx="18" ry="10" fill="#FFB020" opacity=".55" filter="url(#glow)"/>',
            P(half, '#FF8A2A', g='rad', inner='#5BBA47'),
            P(smooth([(52, 84), (70, 76), (92, 78), (100, 88), (80, 96), (60, 94)]), '#F26A1A', g='flat', out=False),
            dots([(62, 86), (68, 82), (74, 86), (80, 82), (86, 86), (92, 84), (70, 90), (78, 90), (88, 90), (66, 80)], 2.6, '#2A1A1E'),
            gloss(36, 44, 10, 4, -20, .5)], shadow=(64, 112, 50))


def coconut(s):
    body = smooth([(24, 70), (30, 40), (64, 26), (98, 40), (104, 70), (90, 100), (64, 108), (38, 100)])
    s.icon([P(body, '#5BBA47', g='rad', lt='#C8EC78', dk='#2E7A3A'),
            P(E(62, 38, 22, 10), '#F6EFD8', g='rad', inner='#9ACB62'),
            P(E(62, 38, 13, 5.5), '#E8F4E0', g='flat'),
            P(D('M64 38 L84 4'), '#FF4F9A', line=6), P(D('M80 10 L92 2'), '#FF4F9A', line=6),
            line('M66 34 L84 4', '#FFC0D8', 2, .8),
            line('M34 66 Q40 90 60 100', '#2E7A3A', 2, .5), line('M94 66 Q90 88 74 100', '#2E7A3A', 2, .5),
            gloss(40, 58, 9, 14, 20, .45)], shadow=(64, 114, 44))


def watermelon(s):
    s.icon([P(D('M8 40 Q64 120 120 40Z'), '#2E8E3A', g='lin'),
            P(D('M16 40 Q64 108 112 40Z'), '#E8F4C8', g='flat', inner=0, out=False),
            P(D('M20 40 Q64 100 108 40Z'), '#F23A4A', g='rad', lt='#FF8A90', out=False),
            ''.join(f'<ellipse cx="{x}" cy="{y}" rx="2.6" ry="4" fill="#2A1A1E" transform="rotate({(x - 64) * .8} {x} {y})"/>' for x, y in [(44, 52), (64, 56), (84, 52), (54, 70), (74, 70), (64, 84)]),
            f'<path d="M8 40 L120 40" stroke="#C8303A" stroke-width="0"/>',
            line('M26 46 Q64 92 102 46', '#FFB0B8', 2, .5),
            ''.join(line(f'M{x} {48 + (x - 64) ** 2 / 90:.1f} l2 6', '#1E6A2A', 3, .7) for x in range(22, 110, 12))], shadow=(64, 104, 46))


def lychee(s):
    parts = [P(D('M64 10 Q56 30 40 46 M64 10 Q72 30 88 44 M64 10 Q64 40 62 60'), '#7A5A2A', line=3), leaf(64, 12, 28, 12, -20, GREEN, False)]
    rnd = random.Random(6)
    for (x, y, r) in [(38, 62, 20), (88, 60, 20), (62, 84, 22)]:
        parts.append(P(C(x, y, r), '#E8405A', g='rad', tex='grain', sh=1.1))
        parts.append(''.join(f'<path d="M{f(x + dx - 3)} {f(y + dy)} L{f(x + dx)} {f(y + dy - 3)} L{f(x + dx + 3)} {f(y + dy)}" stroke="#A01A30" stroke-width="1.2" fill="none"/>'
                             for dx, dy in [(rnd.uniform(-r * .7, r * .7), rnd.uniform(-r * .6, r * .7)) for _ in range(9)]))
        parts.append(gloss(x - r * .4, y - r * .4, r * .25, r * .15, -30, .6))
    parts += [P(C(100, 96, 12), '#FFFBF2', g='rad'), gloss(97, 92, 4, 2.5, -30, .9)]
    s.icon(parts, shadow=(64, 112, 46))


def custard(s):
    body = smooth([(64, 108), (30, 84), (24, 52), (40, 26), (64, 30), (88, 26), (104, 52), (98, 84)])
    sc = ''
    for r in range(6):
        for c in range(6):
            x = 26 + c * 15 + (r % 2) * 7.5; y = 30 + r * 14
            sc += f'<path d="M{x - 7} {y + 4} Q{x} {y - 8} {x + 7} {y + 4} Q{x} {y + 9} {x - 7} {y + 4}Z" fill="#B8D098" stroke="#5E7A4A" stroke-width="1.6"/>'
    s.icon([P(body, '#9AB87A', g='rad'), clip(s, body, sc + f'<path d="M24 30 L110 110" stroke="#3A1E5C" stroke-width="0"/>'),
            f'<path d="{body[1].split(chr(34))[1]}" fill="url(#cs)"/>',
            P(D('M64 30 Q62 18 66 10'), '#6E4A22', line=5), gloss(42, 46, 8, 5, -40, .45)], shadow=(64, 112, 44))
    s.defs.append('<radialGradient id="cs" cx=".35" cy=".3" r=".8"><stop offset=".4" stop-color="#3A1E5C" stop-opacity="0"/><stop offset="1" stop-color="#3A1E5C" stop-opacity=".45"/></radialGradient>')


def jamun(s):
    parts = leaf(10, 92, 60, 34, -12, '#3E9C4A') + leaf(118, 92, 60, 34, 192, '#4FA83D')
    for (x, y) in [(36, 80), (56, 84), (76, 82), (94, 78), (46, 64), (66, 66), (86, 62), (58, 48), (76, 46)]:
        parts += [P(E(x, y, 11, 13), '#4A1E6E', g='rad', lt='#9A6AC8', sh=1.2), gloss(x - 4, y - 5, 3.5, 2.2, -30, .7)]
    s.icon(parts, shadow=(64, 108, 50))


def orange(s):
    rnd = random.Random(2)
    sl = C(94, 88, 22)
    seg = ''.join(f'<path d="M94 88 L{f(94 + math.cos(a) * 17)} {f(88 + math.sin(a) * 17)} A17 17 0 0 1 {f(94 + math.cos(a + .7) * 17)} {f(88 + math.sin(a + .7) * 17)}Z" fill="#FFA01A" stroke="#FFF4C8" stroke-width="2"/>' for a in [i * 2 * math.pi / 9 for i in range(9)])
    s.icon([P(C(54, 60, 40), '#FF8C1A', g='rad', lt='#FFD070', sh=1.1),
            scatter(rnd, 40, 54, 60, 34, 34, .8, 1.3, ['#E06A0A'], .6),
            P(C(54, 22, 4), '#6E4A22', g='rad'), leaf(56, 20, 30, 14, -20, GREEN, False),
            P(sl, '#FFC060', g='rad'), clip(s, sl, seg), P(C(94, 88, 3), '#FFF4C8', g='flat', out=False),
            gloss(38, 42, 11, 6, -40, .5)], shadow=(64, 112, 48))


def pineapple(s):
    body = E(64, 82, 32, 38)
    grid = ''.join(f'<path d="M{x} 40 L{x + 60} 124" stroke="#8E5A0A" stroke-width="2"/><path d="M{x + 60} 40 L{x} 124" stroke="#8E5A0A" stroke-width="2"/>' for x in range(-4, 132, 14))
    grid += ''.join(f'<circle cx="{x + 7}" cy="{y}" r="1.8" fill="#6E4A0A"/>' for x in range(28, 100, 14) for y in range(52, 120, 12))
    crown = [G([leaf(64, 46, 40, 12, -90 + a, '#3E9C4A', False)], '') for a in (-40, -20, 0, 20, 40)]
    s.icon([crown, P(body, '#F2B12A', g='rad', lt='#FFE070'), clip(s, body, grid), gloss(48, 64, 6, 14, 20, .4)], shadow=(64, 120, 34))


def grapes(s):
    parts = [P(D('M64 8 Q70 18 66 26'), '#6E4A22', line=4), leaf(66, 18, 34, 22, -20, GREEN)]
    pos = [(64, 30)] + [(52 + i * 12, 40) for i in range(3)] + [(46 + i * 12, 54) for i in range(4)] + [(52 + i * 12, 68) for i in range(3)] + [(46 + i * 12, 82) for i in range(4)][1:3] + [(58, 96), (70, 96)] + [(64, 108)]
    for x, y in pos:
        parts += [P(C(x - 4, y, 9), '#A8D84A', g='rad', lt='#E8FFA8', sh=1.1, lvl='S'), gloss(x - 7, y - 3, 2.6, 1.8, -30, .8)]
    s.icon(parts, shadow=(60, 118, 30))


def chikoo(s):
    s.icon([P(E(48, 60, 34, 40, -10), '#9A6A3A', g='rad', tex='noise'), P(C(44, 22, 4), '#5A3A1A', g='rad'),
            P(E(90, 82, 26, 30, 10), '#9A6A3A', g='rad', tex='noise'), P(E(90, 82, 21, 25, 10), '#C8824A', g='rad', inner='#7A4A22'),
            P(E(84, 76, 4, 8, 20), '#2A1A1E', g='rad', lvl='S'), P(E(96, 88, 4, 8, -10), '#2A1A1E', g='rad', lvl='S'),
            gloss(36, 44, 9, 6, -30, .4)], shadow=(64, 114, 48))


def starfruit(s):
    def st(cx, cy, r, col):
        pts = star_pts(cx, cy, r, r * .55, 5)
        return [P(smooth(pts, k=.6), col, g='rad', lt='#FFF6A0'), P(smooth(star_pts(cx, cy, r * .62, r * .34, 5), k=.6), light(col, .35), g='flat', out=False),
                ''.join(f'<ellipse cx="{f(x)}" cy="{f(y)}" rx="2" ry="3" fill="#8E7A1A" transform="rotate({f(math.degrees(math.atan2(y - cy, x - cx)) + 90)} {f(x)} {f(y)})"/>' for x, y in star_pts(cx, cy, r * .26, r * .26, 5)[::2]),
                line(' '.join(f'M{cx} {cy} L{f(x)} {f(y)}' for x, y in star_pts(cx, cy, r * .75, r * .4, 5)[::2]), dark(col, .15), 1.2, .5)]
    s.icon([st(46, 54, 36, '#D8E030'), st(88, 84, 30, '#E8D42A')], shadow=(64, 114, 48))


def jackfruit(s):
    body = smooth([(20, 64), (30, 30), (64, 18), (96, 28), (108, 62), (98, 96), (64, 108), (30, 98)])
    rnd = random.Random(5)
    sp = ''.join(f'<path d="M{f(x - 3)} {f(y + 2)} L{f(x)} {f(y - 3)} L{f(x + 3)} {f(y + 2)}Z" fill="#7A8A2A"/>' for x, y in [(rnd.uniform(20, 108), rnd.uniform(20, 108)) for _ in range(120)])
    s.icon([P(body, '#A8B03A', g='rad', lt='#E0E080', dk='#5A6A1A'), clip(s, body, sp),
            P(D('M64 18 Q62 10 66 4'), '#6E4A22', line=5),
            P(smooth([(76, 70), (96, 64), (116, 76), (112, 100), (90, 108), (74, 96)]), '#E8D890', g='rad'),
            [P(E(x, y, 7, 9, a), '#FFC21A', g='rad', lvl='S') for x, y, a in [(88, 78, -20), (102, 82, 10), (92, 96, 0)]],
            gloss(40, 44, 10, 6, -40, .45)], shadow=(64, 114, 50))


ITEMS = [mango, banana, guava, pomegranate, papaya, coconut, watermelon, lychee, custard, jamun, orange, pineapple, grapes, chikoo, starfruit, jackfruit]
