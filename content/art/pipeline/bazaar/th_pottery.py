"""陶器主题 pottery_01..16（16 原 clay elephant→陶茶壶 clay teapot）。
01 陶罐(经典赭橙宽口) 02 彩绘花瓶(青绿+橙黄花) 03 陶马(橙红高颈+彩绘) 04 陶灯台(深棕三层+火苗) 05 存钱罐(黄底红点+投币口)
06 陶杯叠(浅褐三只) 07 花盆(红棕+绿植) 08 蓝陶盘(白底蓝花) 09 长颈水壶(深红褐+奶白纹) 10 陶铃(赭红+白纹+红绳)
11 花砖杯垫(黄蓝几何方砖) 12 釉碗(芥黄釉+棕点) 13 带盖罐(绿釉) 14 风铃(陶片+彩珠) 15 香座(白陶叶形+烟) 16 陶茶壶(奶白+棕流釉)
"""
from props import *

TERRA = '#C8643A'


def pot(s):
    body = smooth([(30, 40), (14, 70), (24, 100), (64, 114), (104, 100), (114, 70), (98, 40)])
    s.icon([P(body, '#D9733A', g='rad', tex='noise'),
            P(R(28, 24, 72, 18, 7), '#C8622A', g='cyl', tex='noise'), P(E(64, 24, 38, 9), '#E0844A', g='v'), P(E(64, 25, 30, 6), '#6E2A10', g='flat', inner=0),
            line('M16 64 Q64 80 112 64', '#8E3A1E', 2, .6), line('M18 74 Q64 90 110 74', '#8E3A1E', 2, .6),
            gloss(36, 56, 8, 14, 20, .35)], shadow=(64, 116, 46))


def vase(s):
    body = smooth([(46, 26), (34, 50), (28, 82), (40, 108), (64, 116), (88, 108), (100, 82), (94, 50), (82, 26)])
    fl = ''
    for x, y in [(46, 74), (82, 74), (64, 92), (64, 58)]:
        fl += ''.join(f'<ellipse cx="{f(x + math.cos(a) * 6)}" cy="{f(y + math.sin(a) * 6)}" rx="5" ry="3.2" fill="#FF8A1A" transform="rotate({f(math.degrees(a))} {f(x + math.cos(a) * 6)} {f(y + math.sin(a) * 6)})"/>' for a in [i * math.pi / 3 for i in range(6)])
        fl += f'<circle cx="{x}" cy="{y}" r="3.4" fill="#FFD45A"/>'
    s.icon([P(body, '#1FA398', g='rad'), clip(s, body, fl + '<path d="M20 102 Q64 116 108 102" stroke="#FFD45A" stroke-width="4" fill="none"/>'),
            P(R(42, 12, 44, 16, 6), '#178A80', g='cyl'), P(E(64, 12, 24, 6), '#2BB5A8', g='v'), P(E(64, 13, 16, 3.5), '#0E4A44', g='flat', inner=0),
            gloss(42, 50, 6, 14, 15, .45)], shadow=(64, 118, 40))


def horse(s):
    s.icon([[P(R(x, 72, 12, 40, 5), '#D9502A', g='cyl', tex='noise') for x in (30, 48, 72, 88)],
            P(smooth([(22, 62), (40, 50), (76, 52), (96, 58), (100, 74), (80, 84), (40, 84), (24, 78)]), '#E0602A', g='lin', tex='noise'),
            P(D('M82 60 L90 22 Q98 8 110 12 L118 26 L106 30 L100 64Z'), '#E0602A', g='lin', tex='noise'),
            P(D('M92 20 L86 8 L96 14Z'), '#E0602A', g='lin'),
            P(D('M88 22 Q78 30 82 50 Q74 40 78 26Z'), '#2A2230', g='v'),
            line('M30 66 Q60 58 88 66 M34 74 Q60 68 84 74', '#FFF4DC', 2.4, .9),
            dots([(40, 70), (52, 70), (64, 70), (76, 70), (96, 40), (100, 30)], 2.4, '#FFD45A'),
            f'<circle cx="106" cy="20" r="2.6" fill="{INK}"/>', P(D('M22 64 Q8 72 12 92'), '#2A2230', line=5),
            gloss(48, 58, 12, 3, -5, .35)], shadow=(64, 116, 50))


def lampstand(s):
    parts = [P(R(58, 30, 12, 72, 4), '#7A3A1A', g='cyl', tex='noise'), P(E(64, 106, 34, 10), '#6E3416', g='rad', tex='noise'),
             P(D('M34 104 Q64 82 94 104Z'), '#8E4A22', g='lin', tex='noise')]
    for y, w in [(80, 44), (54, 34), (30, 20)]:
        parts += [P(D(f'M{64 - w} {y} Q64 {y + 18} {64 + w} {y}Z'), '#9A5A2A', g='lin', tex='noise'), P(E(64, y, w, 6), '#7A3A1A', g='v')]
    from th_festival import flame
    for x, y in [(22, 80), (106, 80), (32, 54), (96, 54), (64, 30)]:
        parts += flame(x, y, 16, 5)
    s.icon(parts, shadow=(64, 116, 40))


def gullak(s):
    body = smooth([(64, 22), (98, 34), (112, 66), (98, 98), (64, 110), (30, 98), (16, 66), (30, 34)])
    s.icon([P(body, '#FFC21A', g='rad', lt='#FFF0A0'),
            clip(s, body, ''.join(f'<circle cx="{x}" cy="{y}" r="5" fill="#E0222E"/><circle cx="{x}" cy="{y}" r="2" fill="#fff"/>' for x, y in [(40, 70), (64, 80), (88, 70), (52, 96), (76, 96)])
                 + '<path d="M16 56 Q64 70 112 56" stroke="#2DB34A" stroke-width="5" fill="none"/>'),
            P(C(64, 22, 10), '#F2B12A', g='rad'),
            P(R(48, 40, 32, 7, 3.5), '#5A2A0A', g='flat', inner=0),
            gloss(40, 44, 10, 6, -40, .5)], shadow=(64, 116, 46))


def kulhads(s):
    parts = []
    for x, y in [(36, 64), (92, 64), (64, 84)]:
        b = D(f'M{x - 22} {y - 24} L{x + 22} {y - 24} L{x + 15} {y + 22} Q{x} {y + 27} {x - 15} {y + 22}Z')
        parts += [P(b, '#C98A5A', g='cyl', tex='noise'), P(E(x, y - 24, 22, 6), '#B8784A', g='v'), P(E(x, y - 23, 17, 4), '#6E3A1E', g='flat', inner=0),
                  line(f'M{x - 19} {y - 12} L{x + 19} {y - 12}', '#8E5A30', 1.4, .6), gloss(x - 12, y - 6, 3, 9, 5, .4)]
    s.icon(parts, shadow=(64, 114, 50))


def planter(s):
    parts = []
    for a, L, c in [(-60, 44, '#3E9C4A'), (-25, 54, '#5BBA47'), (10, 56, '#4FA83D'), (45, 46, '#5BBA47'), (-95, 34, '#3E9C4A')]:
        parts += leaf(64, 58, L, 18, -90 + a, c)
    body = D('M24 56 L104 56 L94 112 Q64 118 34 112Z')
    parts += [P(body, '#B84A2A', g='cyl', tex='noise'), clip(s, body, ''.join(f'<path d="M{x} 70 l6 8 l6 -8" stroke="#FFF4DC" stroke-width="2" fill="none"/>' for x in range(28, 100, 12))),
              P(R(18, 50, 92, 14, 5), '#C8582A', g='cylh', tex='noise')]
    s.icon(parts, shadow=(64, 118, 42))


def blueplate(s):
    plate_ = C(64, 62, 52)
    pat = '<circle cx="64" cy="62" r="40" fill="none" stroke="#1E4FB0" stroke-width="4"/>'
    for i in range(8):
        a = i * math.pi / 4
        x, y = 64 + math.cos(a) * 28, 62 + math.sin(a) * 28
        pat += f'<ellipse cx="{f(x)}" cy="{f(y)}" rx="9" ry="4.5" fill="#2F6FE0" transform="rotate({f(math.degrees(a))} {f(x)} {f(y)})"/>'
        x2, y2 = 64 + math.cos(a + .39) * 46, 62 + math.sin(a + .39) * 46
        pat += f'<circle cx="{f(x2)}" cy="{f(y2)}" r="3.2" fill="#3FA8D8"/>'
    pat += '<circle cx="64" cy="62" r="12" fill="#1E4FB0"/><circle cx="64" cy="62" r="5" fill="#7FD1F2"/>'
    s.icon([P(plate_, '#F4F8FF', g='rad', dk='#B8C8E0'), clip(s, plate_, pat), streak(30, 44, 44, 26, 5, .6)], shadow=(64, 116, 46))


def surahi(s):
    body = smooth([(50, 50), (26, 74), (30, 102), (64, 116), (98, 102), (102, 74), (78, 50)])
    s.icon([P(R(54, 10, 20, 46, 7), '#8E3A1E', g='cyl', tex='noise'), P(E(64, 10, 14, 5), '#A84A2A', g='v'),
            P(body, '#8E3A1E', g='rad', tex='noise', lt='#C8744A'),
            clip(s, body, ''.join(f'<path d="M{f(64 + math.cos(a) * 10)} {f(84 + math.sin(a) * 10)} L{f(64 + math.cos(a) * 30)} {f(84 + math.sin(a) * 26)}" stroke="#FFF4DC" stroke-width="2.4"/>' for a in [i * math.pi / 8 for i in range(16)])
                 + '<circle cx="64" cy="84" r="8" fill="#FFF4DC"/>'),
            line('M56 30 L72 30 M56 38 L72 38', '#FFF4DC', 2, .9),
            gloss(40, 72, 6, 12, 20, .35)], shadow=(64, 118, 40))


def claybell(s):
    body = D('M64 30 Q92 32 96 70 Q98 92 110 100 L18 100 Q30 92 32 70 Q36 32 64 30Z')
    s.icon([P(D('M64 4 L64 32'), '#E0222E', line=4), P(C(64, 108, 8), TERRA, g='rad', tex='noise'),
            P(body, TERRA, g='lin', tex='noise'),
            clip(s, body, '<path d="M30 72 L98 72 M28 84 L100 84" stroke="#FFF4DC" stroke-width="3"/>' + ''.join(f'<path d="M{x} 54 l5 8 l5 -8" stroke="#FFF4DC" stroke-width="2" fill="none"/>' for x in range(40, 86, 10))),
            P(E(64, 100, 46, 7), '#9A4422', g='v'),
            P(D('M64 104 L56 124 M64 104 L72 124'), '#E0222E', line=3),
            gloss(46, 52, 5, 12, 15, .35)], shadow=(64, 122, 36))


def tile(s):
    t = R(16, 16, 96, 92, 12)
    pat = ('<rect x="16" y="16" width="96" height="92" fill="#FFC21A"/>'
           '<path d="M64 20 L104 62 L64 104 L24 62Z" fill="#2F6FE0"/><path d="M64 34 L90 62 L64 90 L38 62Z" fill="#FFF4DC"/>'
           '<circle cx="64" cy="62" r="10" fill="#E0222E"/>'
           + ''.join(f'<path d="M{x} {y} q8 -10 16 0" stroke="#2F6FE0" stroke-width="3" fill="none"/>' for x, y in [(18, 30), (94, 30), (18, 100), (94, 100)]))
    s.icon([P(D('M16 100 L16 108 Q16 118 28 118 L100 118 Q112 118 112 108 L112 100Z'), '#C88A1A', g='cylh'),
            P(t, '#FFC21A', g='lin'), clip(s, t, f'<g opacity=".95">{pat}</g>'),
            f'<rect x="16" y="16" width="96" height="92" rx="12" fill="url(#tsh)"/>',
            streak(26, 30, 46, 22, 4, .6)], shadow=(64, 118, 50))
    s.defs.append('<linearGradient id="tsh" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#3A1E5C" stop-opacity=".3"/></linearGradient>')


def glazebowl(s):
    back, front = bowl(64, 56, 54, '#E8A21A', depth=48, rim=16, foot=True)
    s.icon([back, P(E(64, 57, 46, 12), '#B8741A', g='rad', inner=0),
            front, clip(s, D('M10 56 Q12 104 64 104 Q116 104 118 56 Q64 76 10 56Z'),
                        ''.join(f'<circle cx="{x}" cy="{y}" r="3.4" fill="#7A3A1A"/>' for x in range(20, 112, 12) for y in (72, 86)) + '<path d="M12 66 Q64 86 116 66" stroke="#FFF4DC" stroke-width="3" fill="none"/>')],
           shadow=(64, 112, 50))


def jar(s):
    body = smooth([(40, 40), (20, 64), (24, 98), (64, 112), (104, 98), (108, 64), (88, 40)])
    s.icon([P(body, '#3FA85A', g='rad', lt='#B8F0A0', sh=1.2),
            line('M22 80 Q64 96 106 80', '#1E6A3A', 2.5, .7),
            P(R(38, 30, 52, 14, 5), '#2E8E4A', g='cylh'),
            P(E(64, 28, 32, 9), '#4FB86A', g='rad'), P(C(64, 18, 8), '#E8AE32', g='rad'),
            P(D('M84 40 L100 30'), '#C8A050', line=3),
            streak(36, 58, 32, 90, 6, .55), sparkle(92, 60, 6)], shadow=(64, 116, 44))


def chime(s):
    parts = [P(E(64, 18, 42, 10), TERRA, g='rad', tex='noise'), P(D('M64 18 L64 4'), '#5A2A14', line=3)]
    for i, x in enumerate([30, 50, 70, 90]):
        L = 54 + (i % 2) * 18
        parts += [P(D(f'M{x + 4} 22 L{x + 4} {22 + L}'), '#E0222E', line=2),
                  [P(C(x + 4, 30 + k * 16, 4), ['#FFC21A', '#2F6FE0', '#2DB34A'][k % 3], g='rad', lvl='S') for k in range(L // 18)],
                  P(D(f'M{x - 4} {22 + L} Q{x + 4} {10 + L} {x + 12} {22 + L} L{x + 10} {32 + L} L{x - 2} {32 + L}Z'), TERRA, g='lin', tex='noise')]
    parts.append(paisley_band(26, 13, 76, 9, '#FFF4DC', 6))
    s.icon(parts, shadow=(64, 118, 40))


def incense(s):
    s.icon([P(D('M10 92 Q30 72 64 76 Q100 78 118 96 Q100 104 64 104 Q26 104 10 92Z'), '#F0E6DA', g='lin', dk='#A89A8A'),
            line('M22 92 Q64 82 108 96', '#C8B8A8', 2, .8),
            P(D('M56 82 L92 30'), '#7A3A1A', line=4),
            P(C(92, 30, 3), '#FF5A1A', g='flat', out=False),
            f'<path d="M92 26 Q82 14 92 4 Q102 -4 96 -12" stroke="#B8C0D0" stroke-width="4" fill="none" stroke-linecap="round" opacity=".7"/>',
            f'<path d="M94 24 Q106 14 100 6" stroke="#D8DEE8" stroke-width="3" fill="none" stroke-linecap="round" opacity=".6"/>',
            dots([(40, 92), (48, 94), (80, 94)], 2, '#A89A8A')], shadow=(64, 110, 54))


def teapot(s):
    body = smooth([(30, 48), (64, 38), (98, 48), (106, 78), (92, 104), (64, 110), (36, 104), (22, 78)])
    s.icon([P(D('M100 66 Q122 60 120 82 Q118 98 100 92'), '#E8D8B8', line=8),
            P(D('M28 70 Q12 66 4 46 L12 44 Q20 60 32 60Z'), '#E8D8B8', g='lin'),
            P(body, '#F2E2C2', g='rad'),
            clip(s, body, '<path d="M20 38 L110 38 L110 58 Q100 70 92 58 Q84 72 74 60 Q64 74 54 60 Q44 70 36 58 Q28 70 20 58Z" fill="#7A3A1A"/>'
                 '<path d="M20 98 Q64 112 108 98" stroke="#7A3A1A" stroke-width="4" fill="none"/>'),
            P(E(64, 42, 26, 7), '#8E4A22', g='v'), P(C(64, 34, 7), '#8E4A22', g='rad'),
            gloss(42, 72, 7, 12, 20, .5)], shadow=(64, 116, 46))


ITEMS = [pot, vase, horse, lampstand, gullak, kulhads, planter, blueplate, surahi, claybell, tile, glazebowl, jar, chime, incense, teapot]
