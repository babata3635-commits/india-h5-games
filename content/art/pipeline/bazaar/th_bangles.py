"""首饰主题 bangles_01..16。
01 红手镯叠(木架上的红玻璃镯) 02 绿玻璃镯(三只平放交叠) 03 金粗镯(厚金环,錾花) 04 吊钟耳坠(金钟+珍珠,一对)
05 鼻环(金大环+粉宝石+珍珠链) 06 额饰(银链+蓝宝石吊坠) 07 脚链(银链+小铃) 08 珍珠项链(白珠串+粉坠)
09 红宝石戒指(金戒+大红宝石) 10 吉祥痣贴卡(紫卡+彩点) 11 发簪(紫花簪) 12 趾环(银环+绿松石,丝绒垫)
13 祖母绿吊坠(绿水滴宝石+金链) 14 金币(大金币,星花) 15 首饰盒(木盒打开,红丝绒) 16 手镜(青瓷花框圆镜)
"""
from props import *

GOLD = '#F2B92E'
SILVER = '#C9D3E0'


def gem(cx, cy, r, col, shape='round'):
    """切面宝石：外形 + 台面 + 刻面线 + 强高光。"""
    if shape == 'drop':
        g = smooth([(cx, cy - r * 1.4), (cx + r * .8, cy), (cx + r * .6, cy + r * .8), (cx, cy + r), (cx - r * .6, cy + r * .8), (cx - r * .8, cy)])
    else:
        g = C(cx, cy, r)
    tbl = poly([(cx - r * .4, cy - r * .3), (cx + r * .4, cy - r * .3), (cx + r * .5, cy + r * .2), (cx, cy + r * .5), (cx - r * .5, cy + r * .2)])
    return [P(g, col, g='rad', sh=1.3),
            f'<path d="{tbl[1].split(chr(34))[1]}" fill="{light(col, .35)}" opacity=".7"/>',
            line(f'M{f(cx - r * .4)} {f(cy - r * .3)} L{f(cx - r * .8)} {f(cy - r * .5)} M{f(cx + r * .4)} {f(cy - r * .3)} L{f(cx + r * .8)} {f(cy - r * .5)} '
                 f'M{f(cx)} {f(cy + r * .5)} L{f(cx)} {f(cy + r * .95)}', dark(col, .2), 1.2, .7),
            sparkle(cx - r * .35, cy - r * .45, r * .45)]


def bangle_stack(s):
    parts = [P(D('M56 20 L72 20 L80 104 L48 104Z'), '#B9783F', g='cyl', tex='noise'), P(E(64, 106, 28, 7), '#8E5428', g='v'),
             P(C(64, 18, 8), '#D9A066', g='rad')]
    for i, y in enumerate(range(44, 98, 8)):
        c = ['#D4141F', '#F2B92E', '#B00C1E', '#D4141F', '#F2B92E', '#B00C1E', '#D4141F'][i]
        parts.append(P(ring(64, y, 38, 11, 7, 5), c, g='flat', lvl='S'))
        parts.append(f'<path d="M34 {y - 2} Q64 {y - 12} 94 {y - 2}" stroke="#fff" stroke-width="1.6" fill="none" opacity=".6"/>')
    parts.append(sparkle(94, 40, 7))
    s.icon(parts, shadow=(64, 112, 44))


def green_bangles(s):
    parts = []
    for (cx, cy, c) in [(44, 56, '#2DB34A'), (84, 56, '#1E9C6A'), (64, 80, '#5BD15E')]:
        parts.append(P(ring(cx, cy, 30, 24, 7), c, g='rad', op=.92, lvl='S', sh=1.2))
        parts.append(arc_hl(arc(cx, cy, 26, 200, 260, 20), 2.6, .85))
        parts.append(f'<ellipse cx="{cx}" cy="{cy}" rx="27" ry="21" fill="none" stroke="#FFD45A" stroke-width="1.6" stroke-dasharray="2 4" opacity=".9"/>')
    parts.append(sparkle(100, 30, 8))
    s.icon(parts, shadow=(64, 112, 48))


def kada(s):
    parts = [P(E(64, 82, 48, 22), '#C9871A', g='v'),
             P(ring(64, 70, 48, 30, 14, 10), GOLD, g='v', sh=1.2),
             line(arc(64, 70, 41, 10, 170, 24), '#A8640E', 1.6, .8)]
    for i in range(9):
        a = 15 + i * 18.5
        x, y = 64 + math.cos(math.radians(a)) * 41, 70 + math.sin(math.radians(a)) * 24
        parts.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="2.8" fill="#FFE58A" stroke="#A8640E" stroke-width="1"/>')
    parts += [arc_hl(arc(64, 70, 44, 200, 290, 26), 3.5, .8), sparkle(30, 52, 8), sparkle(98, 46, 5)]
    s.icon(parts, shadow=(64, 108, 50))


def jhumka(s):
    def one(x):
        bell = D(f'M{x - 18} {78} Q{x - 18} {50} {x} {48} Q{x + 18} {50} {x + 18} {78}Z')
        return [P(D(f'M{x} 12 Q{x + 10} 14 {x + 4} 26'), '#E8AE32', line=3),
                P(C(x, 30, 7), '#E0222E', g='rad'),
                P(C(x, 42, 6), GOLD, g='rad'),
                P(bell, GOLD, g='rad'),
                line(f'M{x - 14} 66 Q{x} 70 {x + 14} 66', '#A8640E', 1.6),
                ''.join(f'<circle cx="{f(x + dx)}" cy="{f(86 + abs(dx) * -.1)}" r="3.8" fill="#FFF8EC" stroke="#B9A48A" stroke-width="1"/><circle cx="{f(x + dx - 1)}" cy="{f(85)}" r="1.2" fill="#fff"/>' for dx in (-14, -7, 0, 7, 14)),
                gloss(x - 8, 58, 3, 6, 20, .6)]
    s.icon([one(40), one(88)], shadow=(64, 104, 48))


def nose_ring(s):
    parts = [P(ring(58, 62, 42, 40, 5.5, 5.5), GOLD, g='rad', lvl='S', sh=1.2)]
    pearls = ''.join(f'<circle cx="{f(58 + math.cos(math.radians(a)) * 39)}" cy="{f(62 + math.sin(math.radians(a)) * 37)}" r="3.6" fill="#FFF8EC" stroke="#B9A48A" stroke-width="1"/>' for a in range(30, 150, 15))
    parts.append(pearls)
    parts += gem(58, 98, 10, '#FF4F9A')
    parts.append(P(D('M98 56 Q112 40 116 14'), '#E8AE32', line=2.5, dash='4 2'))
    parts.append(arc_hl(arc(58, 62, 40, 200, 270, 38), 2.5, .8))
    parts.append(sparkle(26, 30, 7))
    s.icon(parts, shadow=(60, 114, 36))


def tikka(s):
    parts = [P(D('M64 8 L64 56'), SILVER, line=4, dash='5 2'),
             P(C(64, 74, 22), SILVER, g='rad', sh=1.2)]
    for i in range(12):
        a = i * math.pi / 6
        parts.append(f'<circle cx="{f(64 + math.cos(a) * 18)}" cy="{f(74 + math.sin(a) * 18)}" r="2.6" fill="#fff" stroke="#8C99AC" stroke-width=".8"/>')
    parts += gem(64, 74, 11, '#2F6FE0')
    parts += [P(D('M64 96 L64 106'), SILVER, line=3), *gem(64, 112, 6, '#2F6FE0', 'drop'), P(C(64, 8, 5), SILVER, g='rad')]
    s.icon(parts, shadow=(64, 122, 26))


def payal(s):
    parts = [P(ring(64, 54, 50, 26, 6, 4.5), SILVER, g='v', lvl='S', sh=1.2),
             f'<ellipse cx="64" cy="54" rx="47" ry="23.5" fill="none" stroke="#5E6B80" stroke-width="1.4" stroke-dasharray="3 3"/>']
    for i in range(11):
        a = math.radians(15 + i * 15)
        x, y = 64 + math.cos(a) * 47, 54 + math.sin(a) * 24
        parts += [P(D(f'M{f(x)} {f(y)} L{f(x)} {f(y + 10)}'), SILVER, line=2), P(C(x, y + 15, 6), '#E3EAF2', g='rad', lvl='S'),
                  f'<path d="M{f(x - 3)} {f(y + 17)} L{f(x + 3)} {f(y + 17)}" stroke="#5E6B80" stroke-width="1.5"/>']
    parts += [P(C(14, 54, 6), '#E0222E', g='rad'), P(C(114, 54, 6), '#E0222E', g='rad'), arc_hl(arc(64, 54, 48, 195, 300, 25), 2.2, .9), sparkle(40, 30, 7)]
    s.icon(parts, shadow=(64, 112, 50))


def pearls(s):
    parts = []
    for row, (r, n, y0) in enumerate([(30, 13, 26), (42, 17, 26)]):
        for i in range(n):
            a = math.radians(20 + i * 140 / (n - 1))
            x, y = 64 + math.cos(a) * r * 1.2, y0 + math.sin(a) * r * 1.3
            parts.append(P(C(x, y, 5.5 if row == 0 else 6.2), '#FFF8EC', g='rad', lvl='S'))
            parts.append(f'<circle cx="{f(x - 1.8)}" cy="{f(y - 2)}" r="1.8" fill="#fff"/>')
    parts += gem(64, 96, 10, '#FF6FA8', 'drop')
    parts.append(sparkle(100, 30, 7))
    s.icon(parts, shadow=(64, 114, 40))


def ruby_ring(s):
    parts = [P(ring(64, 78, 34, 30, 8, 7), GOLD, g='rad', lvl='S', sh=1.2),
             P(poly([(40, 50), (88, 50), (80, 62), (48, 62)]), '#E8AE32', g='v'),
             arc_hl(arc(64, 78, 30, 150, 230, 26), 2.5, .8)]
    parts += gem(64, 38, 20, '#E0103A')
    parts += [P(C(42, 50, 4), GOLD, g='rad'), P(C(86, 50, 4), GOLD, g='rad'), sparkle(98, 22, 7)]
    s.icon(parts, shadow=(64, 112, 36))


def bindi(s):
    parts = [P(R(22, 14, 84, 100, 10, rot=-6), '#7B4FC9', g='lin'),
             f'<rect x="28" y="20" width="72" height="88" rx="7" fill="none" stroke="#FFD45A" stroke-width="2" transform="rotate(-6 64 64)" stroke-dasharray="4 3"/>']
    cols = ['#E0103A', '#B0123A', '#FF4F9A', '#FFC93C', '#2DB34A', '#2F6FE0']
    dd = ''
    for r in range(4):
        for c in range(3):
            x, y = 42 + c * 22, 34 + r * 20
            col = cols[(r * 3 + c) % 6]
            rr = 6.5 - r * .5
            dd += (f'<circle cx="{x}" cy="{y + 1.4}" r="{rr}" fill="{dark(col, .4)}"/><circle cx="{x}" cy="{y}" r="{rr}" fill="{col}"/>'
                   f'<circle cx="{x - 2}" cy="{y - 2}" r="{rr * .3:.1f}" fill="#fff" opacity=".8"/>')
    parts.append(f'<g transform="rotate(-6 64 64)">{dd}</g>')
    parts.append(streak(28, 24, 40, 18, 3, .4))
    s.icon(parts, shadow=(64, 116, 42))


def hairpin(s):
    parts = [P(D('M70 50 L24 116'), '#E8AE32', line=6), P(D('M74 54 L34 118'), '#E8AE32', line=4)]
    for i in range(6):
        a = i * math.pi / 3 - .3
        parts.append(P(E(74 + math.cos(a) * 18, 40 + math.sin(a) * 18, 13, 9, math.degrees(a)), '#A066E8', g='rad'))
    parts += [P(C(74, 40, 10), '#FFC93C', g='rad'), *gem(74, 40, 6, '#E0103A'),
              ''.join(f'<circle cx="{f(74 + math.cos(a) * 26)}" cy="{f(40 + math.sin(a) * 26)}" r="3" fill="#FFF8EC" stroke="#B9A48A" stroke-width=".8"/>' for a in [i * math.pi / 3 + .22 for i in range(6)])]
    s.icon(parts, shadow=(56, 116, 36))


def toe_ring(s):
    parts = [P(E(64, 92, 54, 20), '#8E1A3C', g='rad', tex='noise'), P(E(64, 88, 48, 14), '#B0244E', g='rad', tex='noise')]
    for cx in (40, 88):
        parts.append(P(ring(cx, 72, 24, 16, 7, 5), SILVER, g='v', lvl='S', sh=1.2))
        parts.append(arc_hl(arc(cx, 72, 21, 200, 280, 13), 2, .9))
        parts.append(P(C(cx, 54, 12), SILVER, g='rad'))
        for k in range(6):
            a = k * math.pi / 3
            parts.append(f'<circle cx="{f(cx + math.cos(a) * 7)}" cy="{f(54 + math.sin(a) * 7)}" r="3.6" fill="#2EC4C4" stroke="#0E7A80" stroke-width="1"/>')
        parts.append(f'<circle cx="{cx}" cy="54" r="3.4" fill="#FFC93C"/><circle cx="{cx - 4}" cy="50" r="1.6" fill="#fff"/>')
    parts.append(sparkle(64, 34, 7))
    s.icon(parts, shadow=(64, 112, 50))


def emerald(s):
    chain = ''.join(f'<ellipse cx="{f(64 + math.cos(math.radians(a)) * 48)}" cy="{f(14 + math.sin(math.radians(a)) * 34)}" rx="3.4" ry="2.4" fill="none" stroke="#C9871A" stroke-width="2" transform="rotate({a + 90} {f(64 + math.cos(math.radians(a)) * 48)} {f(14 + math.sin(math.radians(a)) * 34)})"/>' for a in range(10, 171, 10))
    parts = [chain, P(poly([(48, 52), (80, 52), (64, 60)]), GOLD, g='v'),
             P(smooth([(64, 50), (90, 78), (84, 104), (64, 114), (44, 104), (38, 78)]), GOLD, g='rad')]
    parts += [P(smooth([(64, 58), (84, 80), (80, 100), (64, 106), (48, 100), (44, 80)]), '#14A85C', g='rad', sh=1.3),
              f'<path d="M64 64 L76 82 L64 98 L52 82Z" fill="#7CF0B0" opacity=".55"/>',
              line('M64 64 L64 58 M76 82 L84 80 M52 82 L44 80 M64 98 L64 106', '#0A6A3A', 1.2, .7),
              sparkle(56, 74, 6), sparkle(100, 46, 6)]
    s.icon(parts, shadow=(64, 120, 30))


def coin(s):
    parts = [P(E(66, 68, 46, 48), '#C9871A', g='v'), P(C(62, 64, 46), GOLD, g='rad', sh=1.2),
             P(C(62, 64, 36), '#F7C948', g='rad', inner='#C9871A'),
             f'<polygon points="{" ".join(f"{f(a)},{f(b)}" for a, b in star_pts(62, 64, 22, 10, 8, -90))}" fill="#E8A21A" stroke="#A8640E" stroke-width="1.5"/>',
             f'<circle cx="62" cy="64" r="6" fill="#FFE58A" stroke="#A8640E" stroke-width="1.5"/>',
             ''.join(f'<circle cx="{f(62 + math.cos(a) * 41)}" cy="{f(64 + math.sin(a) * 41)}" r="1.8" fill="#A8640E" opacity=".7"/>' for a in [i * math.pi / 12 for i in range(24)]),
             gloss(42, 40, 14, 6, -40, .5), sparkle(98, 24, 9), sparkle(22, 96, 5)]
    s.icon(parts, shadow=(64, 114, 44))


def jewel_box(s):
    parts = [P(poly([(18, 54), (30, 14), (106, 14), (110, 54)]), '#8E3B1E', g='lin', tex='noise'),
             P(poly([(26, 50), (35, 20), (101, 20), (104, 50)]), '#C8102E', g='v', tex='noise'),
             P(R(14, 54, 100, 54, 6), '#A3502A', g='lin', tex='noise'),
             P(R(20, 50, 88, 14, 4), '#9A0E26', g='v', inner=0)]
    for x, c in [(36, '#2DB34A'), (56, '#2F6FE0'), (76, '#E0103A')]:
        parts += gem(x, 52, 7, c)
    parts += [P(C(96, 52, 7), GOLD, g='rad'),
              paisley_band(18, 70, 92, 10, '#FFD45A', 6),
              P(R(56, 80, 16, 16, 3), GOLD, g='lin'), f'<circle cx="64" cy="87" r="2.5" fill="{INK}"/>',
              ''.join(line(f'M18 {y} Q64 {y + 4} 110 {y}', '#6E3816', 1.5, .5) for y in (98, 104)),
              sparkle(108, 22, 7)]
    s.icon(parts, shadow=(64, 112, 52))


def mirror(s):
    frame_pts = []
    for i in range(32):
        a = i * math.pi / 16; r = 42 if i % 2 == 0 else 38
        frame_pts.append((64 + math.cos(a) * r, 50 + math.sin(a) * r))
    parts = [P(R(56, 86, 16, 36, 7), '#1FA398', g='cyl'), P(C(64, 120, 7), GOLD, g='rad'),
             P(R(52, 84, 24, 8, 3), GOLD, g='cylh'),
             P(smooth(frame_pts, k=.6), '#1FA398', g='rad'),
             ''.join(f'<circle cx="{f(64 + math.cos(a) * 36)}" cy="{f(50 + math.sin(a) * 36)}" r="2.4" fill="#FFD45A"/>' for a in [i * math.pi / 8 for i in range(16)]),
             P(C(64, 50, 30), '#BFEFFF', g='rad', inner='#E8AE32'),
             f'<circle cx="64" cy="50" r="30" fill="none" stroke="#FFD45A" stroke-width="3"/>',
             streak(46, 44, 60, 28, 6, .75), streak(56, 64, 78, 36, 3.5, .5)]
    s.icon(parts, shadow=(64, 124, 20))


ITEMS = [bangle_stack, green_bangles, kada, jhumka, nose_ring, tikka, payal, pearls, ruby_ring, bindi, hairpin, toe_ring, emerald, coin, jewel_box, mirror]
