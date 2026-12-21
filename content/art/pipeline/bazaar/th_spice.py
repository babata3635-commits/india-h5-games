"""香料主题 spice_01..16。颜色/轮廓分配：
01 红辣椒(红,弯长条) 02 姜黄根+粉(亮黄橙,指状+粉堆) 03 八角(栗棕,八角星) 04 小豆蔻(浅绿,三颗梭形)
05 肉桂卷(黄褐,捆扎卷筒) 06 丁香(深酒红,钉形) 07 孜然木勺(木+卡其) 08 芫荽籽黄铜碗(铜+米色球)
09 黑胡椒玻璃罐(玻璃+黑点) 10 藏红花盒(品红盒+红丝) 11 月桂叶(橄榄绿叶) 12 蒜头(白,瓣状)
13 生姜(米黄,块状大) 14 芥菜籽麻袋(麻袋+深褐粒) 15 肉豆蔻(棕核+红色网衣) 16 香料盒(钢圆盒+七色)
"""
from props import *


def chilli(s):
    body = smooth([(34, 30), (48, 26), (66, 40), (84, 62), (100, 86), (108, 104), (98, 100), (78, 84), (56, 66), (36, 50), (28, 40)])
    body2 = smooth([(44, 46), (56, 42), (72, 56), (86, 74), (94, 92), (88, 92), (72, 78), (54, 64), (42, 56)])
    cap = smooth([(22, 30), (30, 22), (42, 24), (46, 34), (40, 46), (28, 46), (20, 40)])
    s.icon([P(body2, '#D61F26', g='lin'), P(body, '#F02D2D', g='lin'),
            P(cap, '#4FA83D', g='rad'),
            P(D('M30 28 Q24 16 34 8'), '#3E8E33', line=6),
            gloss(52, 38, 14, 4.5, 36, .55), arc_hl('M66 52 Q82 66 92 84', 3, .4)], shadow=(66, 112, 44))


def turmeric(s):
    pw = mound(84, 104, 36, 24, '#F7B500', seed=3)
    f1 = smooth([(10, 74), (18, 58), (44, 52), (70, 56), (76, 68), (64, 80), (38, 80), (18, 86)])
    f2 = smooth([(30, 58), (34, 36), (50, 18), (62, 22), (60, 38), (50, 56)])
    cut = E(74, 66, 7, 10, -10)
    s.icon([pw, P(f2, '#C9822B', g='lin', tex='noise'), P(f1, '#D28A2E', g='lin', tex='noise'),
            P(cut, '#FF9A0A', g='rad', inner='#B65F10'),
            line('M28 70 Q32 66 30 62 M44 74 Q48 68 46 62 M44 46 Q48 44 48 40', '#8E5520', 1.6, .7),
            gloss(36, 64, 10, 3, -8, .45),
            dots([(98, 96), (102, 100), (60, 102), (106, 104)], 2, '#FFE27A')], shadow=(64, 112, 50))


def star_anise(s):
    pts = []
    for i in range(16):
        a = math.radians(-90 + i * 22.5 + 8)
        r = 50 if i % 2 == 0 else 18
        pts.append((64 + math.cos(a) * r, 62 + math.sin(a) * r * .92))
    pods = ''
    for i in range(8):
        a = math.radians(-90 + i * 45 + 8)
        x, y = 64 + math.cos(a) * 30, 62 + math.sin(a) * 28
        pods += (f'<ellipse cx="{f(x)}" cy="{f(y)}" rx="7" ry="4.2" fill="#E3A35C" stroke="#5E2E12" stroke-width="1.5" '
                 f'transform="rotate({f(math.degrees(a))} {f(x)} {f(y)})"/>'
                 f'<circle cx="{f(x - 1.5)}" cy="{f(y - 1.5)}" r="1.6" fill="#fff" opacity=".6"/>')
        x2, y2 = 64 + math.cos(a) * 44, 62 + math.sin(a) * 41
        pods += line(f'M{f(64 + math.cos(a) * 14)} {f(62 + math.sin(a) * 13)} L{f(x2)} {f(y2)}', '#5E2E12', 1.5, .6)
    s.icon([P(smooth(pts, k=.55), '#A2522A', g='rad', tex='noise'), pods,
            P(C(64, 62, 9), '#7A3A1A', g='rad'), gloss(48, 40, 9, 4, -40, .4)], shadow=(64, 112, 46))


def cardamom(s):
    def pod(cx, cy, ang, col):
        g = E(cx, cy, 13, 22, ang)
        rid = ''.join(line(f'M{f(cx + k)} {f(cy - 19)} Q{f(cx + k * 1.6)} {f(cy)} {f(cx + k)} {f(cy + 19)}', dark(col, .3), 1.4, .55) for k in (-6, 0, 6))
        return [P(g, col, g='rad', tex='noise'),
                f'<g transform="rotate({ang} {cx} {cy})">{rid}</g>',
                P(D(f'M{f(cx - math.sin(math.radians(ang)) * -22)} {f(cy - 22 * math.cos(math.radians(ang)))} l0 -7'), dark(col, .15), line=3.5),
                gloss(cx - 5, cy - 9, 4, 8, ang, .5)]
    s.icon([pod(42, 70, -28, '#86C25A'), pod(86, 70, 26, '#7DB84E'), pod(64, 58, 0, '#9ED46B')], shadow=(64, 108, 46))


def cinnamon(s):
    parts = []
    for i, (x, col) in enumerate([(34, '#B86A34'), (58, '#C77A3E'), (82, '#AF6230'), (46, '#C2743A'), (70, '#B86A34')]):
        y = 34 if i < 3 else 24
        if i >= 3:
            continue
        parts.append(P(R(x - 11, 28, 22, 72, 9, rot=(i - 1) * 6, about=(64, 64)), col, g='cyl', tex='noise'))
    for i, x in enumerate([34, 58, 82]):
        a = (i - 1) * 6
        parts.append(f'<g transform="rotate({a} 64 64)"><ellipse cx="{x}" cy="30" rx="11" ry="5" fill="#E8A46A" stroke="#6E3816" stroke-width="1.6"/>'
                     f'<path d="M{x - 6} 30 Q{x} 25 {x + 6} 30 Q{x} 34 {x - 2} 30" stroke="#6E3816" stroke-width="1.5" fill="none"/></g>')
        parts.append(f'<g transform="rotate({a} 64 64)">' + line(f'M{x - 4} 44 L{x - 4} 92', '#FFE0B8', 2.5, .5) + '</g>')
    parts.append(P(R(18, 60, 92, 12, 5), '#D9343A', g='cylh'))
    parts.append(P(D('M64 66 Q52 82 46 92'), '#D9343A', line=5))
    parts.append(P(D('M64 66 Q76 84 84 90'), '#D9343A', line=5))
    parts.append(P(E(64, 66, 7, 6), '#B8232B', g='rad'))
    s.icon(parts, shadow=(64, 110, 44))


def clove(s):
    def cl(x, y):
        return [P(D(f'M{x} {y + 6} L{x} {y + 52}'), '#9A5434', line=10),
                P(poly([(x - 10, y + 10), (x - 4, y + 2), (x, y + 10), (x + 4, y + 2), (x + 10, y + 10), (x, y + 16)]), '#7A2C22', g='v'),
                P(C(x, y - 1, 9), '#8E3628', g='rad', tex='noise'),
                ''.join(f'<circle cx="{f(x + dx)}" cy="{f(y - 3 + dy)}" r="3.4" fill="#A9452F" stroke="#4A1712" stroke-width="1.2"/>' for dx, dy in [(-4, 1), (4, 1), (0, -4)]),
                gloss(x - 3, y - 4, 2.5, 1.6, 0, .6)]
    s.icon([G(cl(40, 30), 'rotate(-22 40 92)'), G(cl(88, 30), 'rotate(22 88 92)'), G(cl(64, 22), '')], shadow=(64, 108, 44))


def cumin(s):
    rnd = random.Random(7)
    head = E(52, 74, 40, 24, -8)
    s.icon([P(D('M86 66 L118 40'), '#9A5E2C', line=12, g='lin'),
            P(head, '#B9783F', g='lin', tex='noise'),
            P(E(52, 68, 32, 16, -8), '#7A4A22', g='v', inner=0),
            mound(52, 70, 30, 18, '#9C8A4E', seed=5),
            scatter(rnd, 46, 52, 60, 24, 10, 1.2, 2.2, ['#5E5228', '#C7B676', '#6E6232']),
            line('M24 84 Q52 100 82 82', '#7A4A22', 1.6, .6),
            gloss(100, 50, 8, 2.5, -40, .4), gloss(42, 54, 8, 3, -20, .35)], shadow=(64, 110, 48))


def coriander(s):
    rnd = random.Random(9)
    back, front = bowl(64, 64, 44, BRASS, depth=36, rim=13)
    balls = ''
    for _ in range(26):
        x = rnd.uniform(28, 100); y = 62 - rnd.uniform(0, 18) * math.sin((x - 24) / 80 * math.pi)
        balls += (f'<circle cx="{f(x)}" cy="{f(y)}" r="5.2" fill="#D2B07A" stroke="#7E5E30" stroke-width="1.3"/>'
                  f'<circle cx="{f(x - 1.6)}" cy="{f(y - 1.8)}" r="1.6" fill="#FFF2D0"/>'
                  f'<path d="M{f(x - 3)} {f(y + 1)} Q{f(x)} {f(y + 3)} {f(x + 3)} {f(y + 1)}" stroke="#9C7A44" stroke-width="1" fill="none"/>')
    s.icon([back, P(mound(64, 66, 38, 18, '#C9A56A', seed=4).geo, '#C9A56A', g='rad'), balls, front,
            '<path d="M24 74 Q64 92 104 74" stroke="#FFF0A8" stroke-width="2.5" fill="none" opacity=".7"/>',
            sparkle(98, 80, 6)], shadow=(64, 108, 44))


def pepper(s):
    rnd = random.Random(3)
    corns = ''
    for _ in range(40):
        x = rnd.uniform(36, 92); y = rnd.uniform(56, 102)
        corns += f'<circle cx="{f(x)}" cy="{f(y)}" r="4.6" fill="#2A2230"/><circle cx="{f(x - 1.4)}" cy="{f(y - 1.4)}" r="1.4" fill="#8C7E96"/>'
    fill = clip(s, R(32, 50, 64, 56, 12), corns)
    parts = jar(64, 18, 70, 92, glass='#DDF4FF', lid='#8A4A22', lid_h=18, fill=fill)
    parts.append(f'<rect x="38" y="62" width="52" height="22" rx="4" fill="#FFF4DC" stroke="{INK}" stroke-width="1.5"/>')
    parts.append(f'<rect x="38" y="62" width="52" height="5" fill="#C8102E"/>')
    parts.append(dots([(48, 76), (56, 76), (64, 76), (72, 76), (80, 76)], 2.4, '#2A2230'))
    parts.append(line('M30 26 L98 26', '#5E2E12', 1.5, .6))
    s.icon(parts, shadow=(64, 112, 40))


def saffron(s):
    parts = box(28, 56, 60, 46, 26, '#C2185B', top='#E0457E', side='#8E1048')
    parts.append(paisley_band(28, 66, 60, 10, '#FFD45A', 5))
    parts.append(f'<rect x="28" y="88" width="60" height="5" fill="#FFD45A" opacity=".9"/>')
    parts.append(P(D('M46 66 C46 58 56 58 58 66 C60 74 50 80 46 72'), '#FFD45A', line=3, out=False))
    for i, (x, y, a) in enumerate([(50, 38, -30), (62, 32, -8), (74, 30, 12), (84, 36, 30), (56, 42, -50), (80, 40, 50)]):
        parts.append(P(D(f'M{x} {y + 14} Q{x + 3} {y + 6} {x + math.sin(math.radians(a)) * 6} {y - 6}'), '#E3261B' if i % 2 else '#FF4A1C', line=3.2))
    parts.append(P(E(66, 46, 26, 6), '#7A0E36', g='flat', out=False))
    parts.append(sparkle(100, 30, 7))
    parts.append(streak(34, 62, 34, 96, 3, .35))
    s.icon(parts, shadow=(68, 108, 46))


def bay_leaf(s):
    s.icon([leaf(20, 96, 96, 40, -48, '#6F8F2E'), leaf(30, 104, 84, 34, -20, '#86A63A'),
            gloss(58, 52, 12, 3, -48, .4)], shadow=(64, 112, 46))


def garlic(s):
    cloves = [smooth([(64, 20), (82, 40), (92, 72), (86, 98), (64, 104), (42, 98), (36, 72), (46, 40)])]
    side_l = smooth([(50, 34), (30, 52), (22, 78), (34, 100), (58, 104), (54, 70)])
    side_r = smooth([(78, 34), (98, 52), (106, 78), (94, 100), (70, 104), (74, 70)])
    s.icon([P(side_l, '#EEE2D6', g='lin'), P(side_r, '#E4D4CA', g='lin'), P(cloves[0], '#FBF4EA', g='lin'),
            P(D('M64 22 Q62 12 66 4'), '#D8C6A8', line=6),
            line('M40 58 Q34 76 40 94 M88 58 Q94 76 88 94', '#B07A9E', 2, .6),
            line('M64 30 Q58 64 64 100', '#C9B2B8', 1.6, .7),
            line('M44 102 Q64 110 84 102', '#A7869A', 2, .6),
            dots([(56, 110), (64, 112), (72, 110)], 2.4, '#C9B49A'),
            gloss(52, 50, 6, 14, 10, .55)], shadow=(64, 112, 42))


def ginger(s):
    root = smooth([(16, 72), (24, 52), (40, 44), (50, 30), (64, 26), (70, 40), (84, 40), (98, 30), (110, 40), (108, 58),
                   (100, 70), (106, 86), (92, 96), (70, 90), (50, 96), (30, 94)])
    s.icon([P(root, '#D8B274', g='lin', tex='noise'),
            P(E(103, 34, 7, 8, 20), '#FFE9A0', g='rad', inner='#C9A050'),
            P(E(57, 29, 7, 6, -10), '#FFE9A0', g='rad', inner='#C9A050'),
            line('M30 64 Q40 70 36 82 M60 50 Q70 62 66 74 M86 52 Q92 60 90 72 M46 84 Q56 80 62 88', '#9E7438', 1.8, .7),
            line('M24 70 Q36 60 48 62', '#FFF0C8', 3, .5),
            gloss(42, 52, 10, 4, -20, .4)], shadow=(64, 108, 50))


def mustard(s):
    rnd = random.Random(12)
    body, weave, lip = sack(64, 104, 76, 80, '#C9A266')
    seeds = scatter(rnd, 60, 64, 40, 28, 7, 1.8, 3, ['#6A2E1E', '#8A3E22', '#4A1E14', '#B8772A'])
    spill = ''.join(f'<circle cx="{f(x)}" cy="{f(y)}" r="3.2" fill="#7A3420" stroke="#3E140C" stroke-width="1"/><circle cx="{f(x - 1)}" cy="{f(y - 1)}" r="1" fill="#E0A070"/>'
                    for x, y in [(104, 104), (110, 98), (98, 108), (114, 106), (22, 106)])
    s.icon([body, weave, P(E(64, 42, 30, 10), '#5A2618', g='v', inner=0), seeds, lip,
            P(R(28, 70, 72, 18, 4), '#C8102E', g='cylh', out=False),
            f'<text x="64" y="84" font-family="&quot;Baloo 2&quot;, sans-serif" font-weight="800" font-size="15" text-anchor="middle" fill="#FFF4DC">RAI</text>',
            spill], shadow=(64, 110, 50))


def nutmeg(s):
    nut = E(64, 66, 36, 42, 14)
    mace = ''
    for k in range(-4, 5):
        mace += f'<path d="M{30 + k * 12} 110 C{40 + k * 12} 80 {60 + k * 10} 60 {64 + k * 14} 20" stroke="#E4262A" stroke-width="3.6" fill="none" stroke-linecap="round"/>'
        mace += f'<path d="M{98 + k * 12} 110 C{88 + k * 12} 80 {68 + k * 10} 60 {64 + k * 14} 20" stroke="#D11F25" stroke-width="3" fill="none" stroke-linecap="round"/>'
    half = E(98, 96, 16, 12, -10)
    s.icon([P(nut, '#7A4A26', g='rad', tex='noise'),
            clip(s, nut, f'<g opacity=".95">{mace}</g>' + '<g opacity=".5" transform="translate(1.5 1.5)">' + mace.replace('#E4262A', '#7A0E10') + '</g>'),
            P(half, '#D9A36A', g='rad', tex='noise'),
            clip(s, half, '<path d="M86 96 Q98 86 110 96 M88 100 Q98 92 108 102 M92 92 Q98 104 104 92" stroke="#8A4A22" stroke-width="2" fill="none"/>'),
            gloss(48, 44, 9, 5, -30, .5)], shadow=(68, 110, 46))


def dabba(s):
    s.icon([P(E(64, 70, 54, 34), '#AEB9C8', g='v'),
            P(D('M10 70 L10 82 Q12 112 64 114 Q116 112 118 82 L118 70 Q118 104 64 104 Q10 104 10 70Z'), '#8C99AC', g='cylh'),
            P(E(64, 68, 48, 28), '#D7DFEA', g='rad', inner='#8C99AC')], shadow=(64, 116, 54))
    cols = ['#F7B500', '#E4262A', '#7A4A26', '#9C8A4E', '#2A2230', '#F28C28', '#86C25A']
    pos = [(64, 68)] + [(64 + math.cos(math.radians(a)) * 31, 68 + math.sin(math.radians(a)) * 17) for a in range(-90, 270, 60)]
    for (x, y), c in zip(pos, cols):
        s.add(f'<ellipse cx="{f(x)}" cy="{f(y)}" rx="12" ry="7.5" fill="#8C99AC" stroke="#5E6B80" stroke-width="1.5"/>'
              f'<ellipse cx="{f(x)}" cy="{f(y + .8)}" rx="9.5" ry="5.5" fill="{c}"/>'
              f'<ellipse cx="{f(x - 2)}" cy="{f(y - 1)}" rx="4" ry="2" fill="#fff" opacity=".45"/>')
    s.add(f'<path d="M100 58 Q108 46 116 56" stroke="{INK}" stroke-width="7" fill="none" stroke-linecap="round"/>'
          f'<path d="M100 58 Q108 46 116 56" stroke="#D7DFEA" stroke-width="3" fill="none" stroke-linecap="round"/>')
    s.add(gloss(30, 54, 10, 3, -20, .55))
    s.add(sparkle(104, 86, 6))


ITEMS = [chilli, turmeric, star_anise, cardamom, cinnamon, clove, cumin, coriander, pepper, saffron, bay_leaf, garlic,
         ginger, mustard, nutmeg, dabba]
