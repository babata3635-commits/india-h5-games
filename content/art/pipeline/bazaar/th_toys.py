"""玩具主题 toys_01..16（13 号原"木象"按题材避讳换成"提线木偶 kathputli puppet"）。
01 陀螺(红黄条纹) 02 木马(棕色带轮) 03 风筝线轴(木轴+粉线) 04 陶土哨子鸟(赭红彩绘)
05 布娃娃(紫裙) 06 玩具三轮车(黄绿) 07 风车(青橙四叶+棍) 08 弹珠袋(蓝布袋+玻璃珠)
09 溜溜球(橙红+线) 10 小鼓(红鼓身+鼓槌) 11 纸船(浅蓝纸) 12 叠叠圈(彩虹塔)
13 提线木偶(橙头巾绿衣+木架) 14 摇铃(粉+铃) 15 小火车(绿车头) 16 皮球(蓝白黄三色)
"""
from props import *


def top(s):
    body = D('M24 44 Q64 30 104 44 Q100 76 64 108 Q28 76 24 44Z')
    stripes = ''.join(f'<path d="M20 {y} Q64 {y - 12} 108 {y}" stroke="{c}" stroke-width="7" fill="none"/>' for y, c in [(52, '#FFC93C'), (66, '#2F6FE0'), (80, '#FFC93C')])
    s.icon([P(D('M64 104 L64 118'), '#8C99AC', line=4),
            P(body, '#E0222E', g='rad'), clip(s, body, stripes),
            P(E(64, 42, 40, 10), '#F2545B', g='v'),
            P(R(58, 14, 12, 30, 5), '#B9783F', g='cyl'), P(E(64, 14, 7, 4), '#D9A066', g='rad'),
            P(D('M70 26 Q96 20 110 30 Q118 38 108 48'), '#F6E7C8', line=3),
            gloss(40, 54, 8, 4, -30, .5)], shadow=(64, 118, 30))


def horse(s):
    body = smooth([(32, 54), (52, 48), (78, 50), (92, 44), (96, 30), (108, 26), (116, 36), (108, 46), (104, 62), (92, 74), (56, 76), (32, 72), (24, 62)])
    s.icon([P(R(22, 84, 92, 10, 4), '#8E5428', g='cylh'),
            [P(R(x, 70, 9, 18, 3), '#A0602E', g='cyl') for x in (36, 52, 74, 88)],
            [P(C(x, 98, 10), '#E0222E', g='rad') for x in (34, 98)],
            [f'<circle cx="{x}" cy="98" r="3.4" fill="#FFC93C"/>' for x in (34, 98)],
            P(body, '#C27A3A', g='lin', tex='noise'),
            P(D('M94 28 Q84 34 90 52 Q80 44 84 30Z'), '#5A2A14', g='v'),
            P(D('M30 58 Q14 60 12 80'), '#5A2A14', line=6),
            P(R(50, 46, 26, 14, 4), '#2F6FE0', g='lin'), paisley_band(50, 49, 26, 8, '#FFD45A', 3),
            f'<circle cx="106" cy="34" r="2.6" fill="{INK}"/>',
            line('M40 60 Q56 54 74 58', '#FFE0B8', 2.5, .5),
            gloss(40, 58, 8, 3, -10, .4)], shadow=(64, 112, 50))


def spool(s):
    s.icon([P(R(14, 54, 100, 14, 6), '#B9783F', g='cylh', tex='noise'),
            P(E(30, 60, 14, 46), '#C88A50', g='rad', tex='noise'), P(E(98, 60, 14, 46), '#C88A50', g='rad', tex='noise'),
            P(R(30, 28, 68, 64, 8), '#FF4F9A', g='cylh'),
            ''.join(line(f'M{x} 30 L{x + 10} 90', '#C8306E', 1.4, .6) for x in range(32, 92, 6)),
            ''.join(line(f'M{x} 32 L{x - 8} 88', '#FF9AC4', 1.2, .5) for x in range(40, 98, 8)),
            P(D('M98 70 Q116 90 104 118'), '#FF4F9A', line=2.5),
            [f'<circle cx="{x}" cy="60" r="4" fill="#8E5428"/>' for x in (30, 98)],
            gloss(40, 36, 10, 3, 0, .5)], shadow=(64, 112, 52))


def whistle(s):
    body = smooth([(18, 64), (30, 46), (54, 40), (74, 44), (88, 30), (104, 26), (114, 36), (106, 48), (100, 66), (82, 86), (52, 90), (28, 82)])
    s.icon([P(body, '#C8643A', g='lin', tex='noise'),
            P(poly([(114, 34), (124, 38), (114, 42)]), '#F2B92E', g='v'),
            P(D('M36 52 Q60 40 74 60 Q60 76 40 70Z'), '#E07B48', g='lin', tex='noise'),
            line('M42 58 Q56 54 66 62 M42 64 Q54 62 64 68', '#FFF4DC', 2.2, .9),
            dots([(50, 80), (62, 82), (74, 80), (86, 74)], 2.6, '#FFF4DC'),
            dots([(56, 81), (68, 81), (80, 77)], 1.8, '#1FA398'),
            f'<circle cx="102" cy="34" r="3.4" fill="#FFF4DC"/><circle cx="102.5" cy="34" r="1.8" fill="{INK}"/>',
            P(C(26, 66, 5), '#5A2A14', g='flat', out=False),
            gloss(66, 36, 8, 3, -20, .35)], shadow=(64, 104, 48))


def doll(s):
    dress = D('M64 54 Q96 70 100 112 Q64 120 28 112 Q32 70 64 54Z')
    s.icon([P(D('M44 66 L24 86'), '#F2C49A', line=8), P(D('M84 66 L104 86'), '#F2C49A', line=8),
            P(dress, '#8E4FD8', g='lin'),
            clip(s, dress, ''.join(f'<circle cx="{x}" cy="{y}" r="3" fill="#FFD45A"/>' for x in range(30, 100, 12) for y in (80, 96)) +
                 '<path d="M26 106 Q64 114 102 106" stroke="#FFD45A" stroke-width="5" fill="none"/>'),
            P(C(64, 38, 20), '#F2C49A', g='rad'),
            P(D('M44 36 Q46 14 64 14 Q84 14 84 36 Q80 26 64 26 Q50 26 44 36Z'), '#3A2418', g='v'),
            P(D('M42 34 Q40 60 48 66'), '#3A2418', line=6), P(D('M86 34 Q88 60 80 66'), '#3A2418', line=6),
            f'<circle cx="57" cy="40" r="2.4" fill="{INK}"/><circle cx="71" cy="40" r="2.4" fill="{INK}"/>',
            f'<path d="M58 47 Q64 51 70 47" stroke="#C8306E" stroke-width="2" fill="none" stroke-linecap="round"/>',
            f'<circle cx="52" cy="46" r="3" fill="#FF8AA8" opacity=".6"/><circle cx="76" cy="46" r="3" fill="#FF8AA8" opacity=".6"/>',
            P(C(64, 32, 2.6), '#E0103A', g='flat', out=False)], shadow=(64, 116, 40))


def auto(s):
    body = D('M24 92 L24 56 Q26 30 52 24 L88 24 Q104 26 106 48 L110 92Z')
    s.icon([P(C(34, 96, 12), '#2A2230', g='rad'), P(C(96, 96, 12), '#2A2230', g='rad'),
            [f'<circle cx="{x}" cy="96" r="5" fill="#C9D3E0"/>' for x in (34, 96)],
            P(body, '#FFC21A', g='lin'),
            P(D('M24 70 L110 70 L110 92 L24 92Z'), '#2DB34A', g='v'),
            P(D('M30 56 Q32 34 54 32 L56 56Z'), '#BFEFFF', g='lin', inner='#8C99AC'),
            P(R(62, 32, 36, 24, 5), '#BFEFFF', g='lin', inner='#8C99AC'),
            P(D('M18 54 L32 54'), '#2A2230', line=5),
            P(C(112, 80, 6), '#FFF4C0', g='rad'),
            line('M28 72 L108 72', '#FFD45A', 3, .9),
            streak(66, 50, 80, 36, 3, .6), gloss(44, 28, 10, 3, -10, .5)], shadow=(66, 110, 50))


def pinwheel(s):
    s.icon([P(D('M64 64 L64 122'), '#B9783F', line=6),
            [G([P(D('M64 64 L64 18 Q86 20 92 40Z'), c, g='lin')], f'rotate({a} 64 64)') for a, c in [(0, '#1FA398'), (90, '#FF8A1A'), (180, '#1FA398'), (270, '#FF8A1A')]],
            [G([f'<path d="M64 64 L64 22 Q80 24 86 38Z" fill="#fff" opacity=".25"/>'], f'rotate({a} 64 64)') for a in (0, 180)],
            P(C(64, 64, 7), '#FFC93C', g='rad'),
            sparkle(104, 24, 7)], shadow=(64, 122, 20))


def marbles(s):
    pouch = smooth([(30, 56), (22, 82), (34, 106), (64, 112), (94, 106), (106, 82), (98, 56), (64, 50)])
    cols = [('#4FC3F7', '#FF5E7E'), ('#5BBA47', '#FFC93C'), ('#FF9F1C', '#4FC3F7'), ('#B08CFF', '#5BBA47')]
    m = []
    for (x, y), (c, sw) in zip([(44, 44), (64, 38), (84, 44), (104, 104)], cols):
        m += [P(C(x, y, 11), c, g='rad', sh=1.2), line(f'M{x - 7} {y + 2} Q{x} {y - 6} {x + 6} {y + 3}', sw, 2.5, .9), gloss(x - 4, y - 4, 3.5, 2.2, -30, .9)]
    s.icon([m[:9], P(pouch, '#2F5FC9', g='lin', tex='noise'),
            clip(s, pouch, ''.join(f'<circle cx="{x}" cy="{y}" r="2.6" fill="#FFD45A" opacity=".85"/>' for x in range(28, 104, 10) for y in range(70, 112, 12))),
            P(D('M30 58 Q64 70 98 58'), '#E0222E', line=5), P(C(98, 60, 5), '#FFC93C', g='rad'),
            m[9:]], shadow=(64, 116, 48))


def yoyo(s):
    s.icon([P(D('M64 18 L64 4'), '#F6E7C8', line=2.5),
            P(C(68, 68, 42), '#C8301E', g='rad'),
            P(C(62, 64, 42), '#F2542D', g='rad'),
            P(C(62, 64, 26), '#FFC93C', g='rad', inner='#C8301E'),
            f'<polygon points="{" ".join(f"{f(a)},{f(b)}" for a, b in star_pts(62, 64, 18, 8, 6))}" fill="#F2542D"/>',
            P(C(62, 64, 6), '#fff', g='rad'),
            P(D('M62 64 Q90 30 64 4'), '#F6E7C8', line=2.5, out=False),
            gloss(40, 42, 12, 6, -40, .5)], shadow=(64, 114, 42))


def drum(s):
    body = R(26, 40, 76, 56, 6)
    zig = ''.join(f'<path d="M{x} 44 L{x + 9} 92" stroke="#FFF4DC" stroke-width="2.4"/><path d="M{x + 18} 44 L{x + 9} 92" stroke="#FFF4DC" stroke-width="2.4"/>' for x in range(28, 100, 18))
    s.icon([P(D('M94 30 L118 6'), '#D9A066', line=5), P(C(118, 6, 5), '#FFC93C', g='rad'),
            P(D('M14 22 L36 36'), '#D9A066', line=5), P(C(14, 22, 5), '#FFC93C', g='rad'),
            P(body, '#D4141F', g='cyl'), clip(s, body, zig),
            P(E(64, 96, 38, 9), '#2F6FE0', g='v'),
            P(E(64, 40, 38, 11), '#2F6FE0', g='v'), P(E(64, 39, 32, 8), '#F6E7C8', g='rad', inner='#C9A266'),
            gloss(52, 36, 12, 3, 0, .5)], shadow=(64, 108, 44))


def boat(s):
    s.icon([P(D('M10 70 L118 70 L98 100 L30 100Z'), '#5FB8F0', g='lin'),
            P(D('M38 70 L64 16 L90 70Z'), '#CDEBFF', g='lin'),
            P(D('M64 16 L64 70 L90 70Z'), '#8ECFF5', g='lin', inner=0),
            line('M10 70 L118 70', '#2F8ACF', 2),
            line('M20 84 L108 84', '#2F8ACF', 1.4, .5),
            f'<path d="M14 108 Q24 102 34 108 T54 108 T74 108 T94 108 T114 108" stroke="#7FD1F2" stroke-width="3" fill="none" stroke-linecap="round"/>',
            streak(50, 60, 60, 36, 3, .6)], shadow=(64, 112, 50))


def rings(s):
    parts = [P(R(20, 100, 88, 12, 6), '#B9783F', g='cylh'), P(R(59, 14, 10, 90, 5), '#D9A066', g='cyl')]
    for i, (w, c) in enumerate([(44, '#E0222E'), (38, '#FF8A1A'), (32, '#FFC93C'), (26, '#5BBA47'), (20, '#2F6FE0')]):
        y = 92 - i * 15
        parts.append(P(E(64, y, w, 11), c, g='rad', sh=1.1))
        parts.append(f'<ellipse cx="{64 - w * .35:.1f}" cy="{y - 4}" rx="{w * .25:.1f}" ry="3" fill="#fff" opacity=".45"/>')
    parts.append(P(C(64, 16, 9), '#B08CFF', g='rad'))
    s.icon(parts, shadow=(64, 114, 48))


def puppet(s):
    s.icon([P(R(20, 6, 88, 8, 4), '#B9783F', g='cylh'), P(R(60, 2, 8, 22, 3), '#B9783F', g='cyl'),
            line('M26 12 L40 70 M102 12 L88 70 M64 20 L64 28 M44 12 L52 98 M84 12 L76 98', '#F6E7C8', 1.2, .9),
            P(D('M46 62 L36 74'), '#F2C49A', line=6), P(D('M82 62 L92 74'), '#F2C49A', line=6),
            P(D('M50 52 L78 52 L100 104 Q64 112 28 104Z'), '#1E9C6A', g='lin'),
            paisley_band(30, 94, 68, 10, '#FFD45A', 6),
            P(R(56, 50, 16, 8, 3), '#E0222E', g='v'),
            P(C(64, 40, 13), '#E0A878', g='rad'),
            P(D('M48 36 Q50 18 64 18 Q80 18 80 36 Q72 28 64 30 Q56 28 48 36Z'), '#FF8A1A', g='lin'),
            P(D('M78 26 Q90 30 86 44'), '#FF8A1A', line=4),
            f'<circle cx="59" cy="41" r="2" fill="{INK}"/><circle cx="69" cy="41" r="2" fill="{INK}"/>',
            f'<path d="M58 47 Q64 45 70 47" stroke="{INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>'], shadow=(64, 116, 38))


def rattle(s):
    s.icon([P(D('M64 70 L64 120'), '#FF7FAE', line=10),
            P(C(64, 120, 6), '#FFC93C', g='rad'),
            P(C(64, 44, 32), '#FF4F9A', g='rad'),
            P(ring(64, 44, 32, 32, 6), '#FFC93C', g='v', lvl='S'),
            [P(C(64 + math.cos(a) * 32, 44 + math.sin(a) * 32, 6), '#F2B92E', g='rad', lvl='S') for a in [i * math.pi / 3 + .5 for i in range(6)]],
            P(C(64, 44, 11), '#FFF4DC', g='rad'),
            f'<path d="M58 44 Q64 38 70 44 Q64 50 58 44Z" fill="#FF4F9A"/>',
            gloss(48, 30, 8, 4, -30, .55)], shadow=(64, 124, 20))


def train(s):
    s.icon([P(R(16, 54, 74, 40, 8), '#2DB34A', g='lin'),
            P(R(64, 26, 36, 68, 6), '#1E9C6A', g='lin'),
            P(R(58, 20, 48, 10, 4), '#E0222E', g='cylh'),
            P(R(70, 34, 24, 20, 4), '#BFEFFF', g='lin', inner='#8C99AC'),
            P(R(28, 34, 14, 22, 3), '#2A2230', g='cyl'), P(R(24, 30, 22, 8, 3), '#E0222E', g='cylh'),
            P(D('M14 94 L4 106 L20 106 L24 94Z'), '#E0222E', g='v'),
            [P(C(x, 98, 12 if x > 60 else 10), '#E0222E', g='rad') for x in (36, 84)],
            [f'<circle cx="{x}" cy="98" r="4" fill="#FFC93C"/>' for x in (36, 84)],
            line('M18 74 L88 74', '#FFD45A', 3), streak(74, 48, 84, 38, 3, .6),
            f'<circle cx="34" cy="22" r="6" fill="#fff" opacity=".7"/><circle cx="26" cy="12" r="4.5" fill="#fff" opacity=".5"/>'], shadow=(62, 112, 52))


def ball(s):
    b = C(64, 62, 46)
    seg = (f'<path d="M64 16 Q30 62 64 108 L18 62Z" fill="#2F6FE0"/><path d="M64 16 Q98 62 64 108 L110 62Z" fill="#FFC93C"/>'
           f'<path d="M64 16 Q44 62 64 108 Q84 62 64 16Z" fill="#FFFFFF"/>')
    s.icon([P(b, '#FFFFFF', g='rad'), clip(s, b, f'<g opacity=".92">{seg}</g>'),
            f'<circle cx="64" cy="62" r="46" fill="url(#bsh)"/>',
            P(C(64, 18, 6), '#E0222E', g='rad', out=False),
            gloss(44, 40, 14, 8, -35, .6)], shadow=(64, 114, 44))
    s.defs.append('<radialGradient id="bsh" cx=".35" cy=".3" r=".8"><stop offset=".45" stop-color="#3A1E5C" stop-opacity="0"/><stop offset="1" stop-color="#3A1E5C" stop-opacity=".45"/></radialGradient>')


ITEMS = [top, horse, spool, whistle, doll, auto, pinwheel, marbles, yoyo, drum, boat, rings, puppet, rattle, train, ball]
