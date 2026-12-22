"""节庆主题 festival_01..16（10 原 pooja thali→气球 balloons，11 原 kalash→指甲花膏锥 mehndi cone，
15 原 incense sticks→彩灯串 fairy lights，避免宗教器物）。
01 陶灯(赭红灯盏+火苗) 02 爆竹(红金筒+引信火花) 03 彩粉盘(圆盘五彩图案) 04 纸灯笼(粉橙筒+穗)
05 彩粉堆(品红大堆+小堆) 06 水枪(蓝绿筒) 07 手绳(红绳+金花) 08 风筝(紫黄菱形+尾巴) 09 舞棒(彩条双棒+穗)
10 气球(三色) 11 指甲花膏锥(深绿锥+花纹) 12 仙女棒(火星) 13 门帘花挂(绿叶+万寿菊) 14 礼物盒(青色+粉丝带)
15 彩灯串(多色灯泡) 16 节庆大鼓(橙鼓身+绳)
"""
from props import *


def flame(cx, by, h, w):
    return [P(D(f'M{cx} {by - h} Q{cx + w} {by - h * .4} {cx + w * .7} {by - h * .1} Q{cx} {by + 4} {cx - w * .7} {by - h * .1} Q{cx - w} {by - h * .4} {cx} {by - h}Z'), '#FFB020', g='v', lt='#FFF4A0', dk='#F2541D'),
            f'<path d="M{cx} {by - h * .6} Q{cx + w * .4} {by - h * .25} {cx} {by - 2} Q{cx - w * .4} {by - h * .25} {cx} {by - h * .6}Z" fill="#FFFBE0"/>',
            f'<circle cx="{cx}" cy="{by - h * .4}" r="{h * .9}" fill="#FFD45A" opacity=".25" filter="url(#glow)"/>']


def diya(s):
    s.icon([P(D('M10 66 Q20 104 64 106 Q108 104 118 66 Q100 54 64 56 Q28 54 10 66Z'), '#C8643A', g='lin', tex='noise'),
            P(D('M10 66 Q2 60 4 54 Q14 60 22 60Z'), '#C8643A', g='lin'),
            P(E(64, 64, 46, 10), '#8E3A1E', g='v', inner=0),
            P(E(64, 66, 38, 6), '#E8B020', g='flat', out=False),
            paisley_band(22, 82, 84, 9, '#FFF4DC', 7),
            line('M22 92 Q64 104 106 92', '#FFD45A', 2.5, .9),
            P(D('M96 64 L104 54'), '#F6E7C8', line=3, out=False),
            flame(104, 54, 40, 12), gloss(36, 74, 8, 3, 0, .35)], shadow=(64, 112, 50))


def cracker(s):
    body = R(38, 34, 46, 72, 8)
    s.icon([P(body, '#D4141F', g='cyl'),
            clip(s, body, ''.join(f'<path d="M30 {y} L94 {y - 22}" stroke="#FFC93C" stroke-width="6"/>' for y in range(50, 140, 20))),
            P(E(61, 106, 23, 7), '#A80C16', g='v'), P(E(61, 34, 23, 7), '#FFC93C', g='rad'),
            P(D('M61 32 Q66 20 76 16'), '#6E4A22', line=3),
            [sparkle(x, y, r, c) for x, y, r, c in [(80, 14, 12, '#FFE14D'), (92, 26, 7, '#FFB020'), (90, 6, 6, '#fff'), (72, 4, 5, '#FFE14D')]],
            gloss(48, 46, 4, 14, 0, .45)], shadow=(64, 112, 34))


def rangoli(s):
    cols = ['#E0103A', '#FFC21A', '#2DB34A', '#2F6FE0', '#FF4F9A', '#FF8A1A']
    pat = ''
    for i in range(12):
        a = i * 30
        pat += f'<path d="M64 62 Q{f(64 + math.cos(math.radians(a - 12)) * 30)} {f(62 + math.sin(math.radians(a - 12)) * 18)} {f(64 + math.cos(math.radians(a)) * 44)} {f(62 + math.sin(math.radians(a)) * 26)} Q{f(64 + math.cos(math.radians(a + 12)) * 30)} {f(62 + math.sin(math.radians(a + 12)) * 18)} 64 62Z" fill="{cols[i % 6]}"/>'
    pat += ''.join(f'<circle cx="{f(64 + math.cos(math.radians(a)) * 46)}" cy="{f(62 + math.sin(math.radians(a)) * 27.5)}" r="2.4" fill="#fff"/>' for a in range(0, 360, 20))
    pat += '<ellipse cx="64" cy="62" rx="12" ry="7" fill="#FFF4DC"/><ellipse cx="64" cy="62" rx="6" ry="3.5" fill="#E0103A"/>'
    s.icon([P(D('M8 62 L8 72 Q64 116 120 72 L120 62Z'), '#B9C4D2', g='cylh'),
            P(E(64, 62, 56, 33), '#D7DFEA', g='rad'),
            pat, gloss(30, 48, 10, 3, -10, .5)], shadow=(64, 112, 54))


def lantern(s):
    body = D('M34 34 Q20 64 34 94 L94 94 Q108 64 94 34Z')
    s.icon([P(D('M64 4 L64 22'), '#6E4A22', line=3),
            [P(D(f'M{x} 100 L{x} 120'), c, line=4) for x, c in [(44, '#FFC93C'), (56, '#E0103A'), (72, '#FFC93C'), (84, '#E0103A')]],
            P(body, '#FF7A2A', g='rad', lt='#FFE080'),
            clip(s, body, ''.join(f'<path d="M{x} 30 Q{64 + (x - 64) * 1.4} 64 {x} 98" stroke="#E0501A" stroke-width="2" fill="none"/>' for x in range(40, 96, 12))),
            f'<circle cx="64" cy="64" r="24" fill="#FFF0A0" opacity=".45" filter="url(#glow)"/>',
            P(R(30, 22, 68, 14, 4), '#C8102E', g='cylh'), P(R(30, 92, 68, 12, 4), '#C8102E', g='cylh'),
            paisley_band(30, 24, 68, 10, '#FFD45A', 6), paisley_band(30, 93, 68, 10, '#FFD45A', 6)], shadow=(64, 122, 30))


def gulal(s):
    s.icon([plate(64, 96, 58, 16, '#D7DFEA'),
            mound(40, 96, 26, 26, '#2DB34A', seed=2), mound(92, 96, 24, 22, '#FFC21A', seed=3),
            mound(64, 100, 34, 52, '#E8308A', seed=5),
            dots([(30, 108), (104, 106), (60, 110), (76, 108)], 2.2, '#E8308A', .8),
            gloss(52, 60, 6, 10, 20, .4)], shadow=(64, 116, 56))


def pichkari(s):
    s.icon([P(R(14, 48, 76, 30, 14), '#2BB5D8', g='cylh'),
            P(R(86, 56, 30, 14, 5), '#FFC21A', g='cylh'), P(R(112, 60, 12, 6, 2), '#FF7A2A', g='cylh'),
            P(R(4, 52, 14, 22, 5), '#FF4F9A', g='cylh'),
            P(D('M40 76 L34 108 L52 108 L56 76Z'), '#FF4F9A', g='lin'),
            paisley_band(24, 58, 60, 10, '#FFFFFF', 6, .8),
            f'<path d="M118 62 Q124 50 126 40" stroke="#7FD1F2" stroke-width="4" fill="none" stroke-linecap="round" stroke-dasharray="3 5"/>',
            gloss(36, 54, 14, 3, 0, .5)], shadow=(60, 112, 48))


def rakhi(s):
    s.icon([P(D('M4 70 Q30 62 44 64'), '#E0222E', line=5), P(D('M84 64 Q100 62 124 70'), '#E0222E', line=5),
            [P(C(x, 70, 5), '#FFC93C', g='rad') for x in (8, 120)],
            petals_ring(64, 64),
            P(C(64, 64, 14), '#FFC93C', g='rad'), *gem_center(64, 64)], shadow=(64, 102, 40))


def petals_ring(cx, cy):
    out = []
    for i in range(10):
        a = i * 36
        out.append(G([P(E(cx, cy - 24, 9, 14), '#FF4F9A' if i % 2 else '#FF8A1A', g='rad')], f'rotate({a} {cx} {cy})'))
    return out


def gem_center(cx, cy):
    return [P(C(cx, cy, 8), '#2F6FE0', g='rad', sh=1.2), sparkle(cx - 3, cy - 3, 4)]


def kite(s):
    k = poly([(64, 8), (110, 52), (64, 104), (18, 52)])
    s.icon([P(D('M64 104 Q50 112 60 118 Q72 122 62 126'), '#E0222E', line=3),
            [P(poly([(x - 6, y), (x, y - 5), (x + 6, y), (x, y + 5)]), c, g='rad') for x, y, c in [(54, 114, '#FFC21A'), (66, 122, '#2DB34A')]],
            P(k, '#8E4FD8', g='lin'),
            P(poly([(64, 8), (110, 52), (64, 52)]), '#FFC21A', g='lin', out=False),
            P(poly([(64, 52), (18, 52), (64, 104)]), '#FFC21A', g='lin', out=False),
            line('M64 8 L64 104 M18 52 L110 52', '#5E2E12', 2), P(C(64, 52, 6), '#E0222E', g='rad')], shadow=(64, 118, 30))


def dandiya(s):
    def stick(a, c1, c2):
        b = R(58, 10, 12, 96, 6)
        return G([P(b, c1, g='cyl'), clip(s, b, ''.join(f'<path d="M50 {y} L80 {y - 10}" stroke="{c2}" stroke-width="5"/>' for y in range(14, 112, 14))),
                  P(R(56, 30, 16, 6, 2), '#FFC93C', g='cylh'), P(R(56, 82, 16, 6, 2), '#FFC93C', g='cylh'),
                  P(D('M64 104 L58 120 M64 104 L70 120'), '#FF4F9A', line=3)], f'rotate({a} 64 64)')
    s.icon([stick(-28, '#E0222E', '#FFC93C'), stick(28, '#2DB34A', '#FF4F9A')], shadow=(64, 118, 44))


def balloons(s):
    parts = [P(D('M64 120 Q48 90 40 66 M64 120 Q66 90 66 54 M64 120 Q84 92 90 70'), '#F6E7C8', line=2, out=False)]
    for x, y, c in [(38, 48, '#2F6FE0'), (90, 50, '#2DB34A'), (64, 36, '#E0222E')]:
        parts += [P(poly([(x - 4, y + 32), (x, y + 26), (x + 4, y + 32)]), c, g='flat'),
                  P(E(x, y, 22, 27), c, g='rad', sh=1.1), gloss(x - 8, y - 12, 5, 9, 25, .65)]
    s.icon(parts, shadow=(64, 122, 20))


def mehndi(s):
    cone = D('M30 30 L98 30 Q84 74 66 118 Q58 120 56 112 Q40 70 30 30Z')
    pat = ('<path d="M40 44 Q64 56 88 44" stroke="#FFC93C" stroke-width="2.5" fill="none"/>'
           '<path d="M48 70 Q56 60 64 70 Q72 60 80 70" stroke="#FFC93C" stroke-width="2.5" fill="none"/>'
           + dots([(52, 54), (64, 58), (76, 54), (58, 82), (70, 82), (64, 96)], 2.4, '#FFC93C'))
    s.icon([P(cone, '#2E7A3A', g='cyl'), clip(s, cone, pat),
            P(R(26, 22, 76, 14, 6), '#E0222E', g='cylh'), P(D('M64 22 Q60 8 72 6'), '#E0222E', line=4),
            P(D('M62 116 Q64 124 72 122'), '#7A3A1A', line=3),
            gloss(42, 46, 4, 14, -15, .45)], shadow=(64, 122, 20))


def sparkler(s):
    parts = [P(D('M20 120 L70 54'), '#8C99AC', line=4), P(D('M70 54 L84 36'), '#5A5A6A', line=6)]
    for i in range(14):
        a = i * 2 * math.pi / 14
        r = 30 + (i % 3) * 8
        x, y = 84 + math.cos(a) * r, 36 + math.sin(a) * r
        parts.append(line(f'M{f(84 + math.cos(a) * 8)} {f(36 + math.sin(a) * 8)} L{f(x)} {f(y)}', '#FFC93C', 2.4))
        parts.append(sparkle(x, y, 5 + (i % 3) * 2, '#FFF4A0' if i % 2 else '#FFFFFF'))
    parts.insert(0, f'<circle cx="84" cy="36" r="34" fill="#FFD45A" opacity=".45" filter="url(#glow)"/>')
    parts.append(P(C(84, 36, 9), '#FFF8D0', g='rad', out=False))
    s.icon(parts, shadow=(40, 120, 26))


def toran(s):
    parts = [P(D('M6 24 Q64 36 122 24'), '#E0222E', line=5)]
    for i, x in enumerate(range(14, 120, 15)):
        y = 25 + (1 - ((x - 64) / 58) ** 2) * 10
        parts += leaf(x, y + 2, 40 + (i % 2) * 14, 16, 90, '#3E9C4A' if i % 2 else '#5BBA47', False)
    for i, x in enumerate(range(22, 112, 15)):
        y = 27 + (1 - ((x - 64) / 58) ** 2) * 10
        c = '#FF8A1A' if i % 2 else '#FFC21A'
        parts += [P(C(x, y, 8), c, g='rad', tex='grain', lvl='S')]
    parts += [P(C(6, 24, 6), '#FFC93C', g='rad'), P(C(122, 24, 6), '#FFC93C', g='rad')]
    s.icon(parts, shadow=(64, 104, 50, 6))


def gift(s):
    parts = box(18, 54, 70, 54, 30, '#1FA398', top='#4CC9BC', side='#14796F')
    parts += [P(R(46, 54, 14, 54, 1), '#FF4F9A', g='cyl'),
              P(poly([(46, 54), (60, 54), (81, 33), (67, 33)]), '#FF7FAE', g='v'),
              P(poly([(88, 66), (109, 45), (109, 59), (88, 80)]), '#E8308A', g='v'),
              P(D('M66 40 Q40 14 42 34 Q44 46 66 40 Q88 12 96 30 Q96 44 66 40Z'), '#FF4F9A', g='lin'),
              P(C(66, 40, 6), '#E8308A', g='rad'),
              paisley_band(18, 88, 28, 8, '#FFF4DC', 2), sparkle(104, 20, 7)]
    s.icon(parts, shadow=(64, 112, 50))


def lights(s):
    pts = [(6, 40), (34, 64), (64, 54), (94, 70), (122, 46)]
    d = smooth(pts, close=False)
    parts = [P(d, '#2E7A3A', line=3)]
    cols = ['#E0222E', '#FFC21A', '#2F6FE0', '#2DB34A', '#FF4F9A', '#FF8A1A', '#B08CFF']
    for i in range(7):
        t = (i + .5) / 7
        x = 6 + t * 116
        y = 40 + math.sin(t * math.pi * 1.6) * 16 + t * 8
        c = cols[i]
        parts += [f'<circle cx="{f(x)}" cy="{f(y + 18)}" r="14" fill="{c}" opacity=".4" filter="url(#glow)"/>',
                  P(R(x - 4, y, 8, 7, 2), '#5A5A6A', g='cyl', lvl='S'),
                  P(D(f'M{f(x)} {f(y + 6)} Q{f(x + 9)} {f(y + 14)} {f(x + 6)} {f(y + 24)} Q{f(x)} {f(y + 30)} {f(x - 6)} {f(y + 24)} Q{f(x - 9)} {f(y + 14)} {f(x)} {f(y + 6)}Z'), c, g='rad', lt='#FFFBE0', sh=1.1),
                  gloss(x - 2.5, y + 14, 2, 4, 0, .8)]
    s.icon(parts, shadow=(64, 112, 50, 6))


def dhol(s):
    body = R(18, 34, 92, 64, 30)
    ropes = ''.join(f'<path d="M{x} 36 L{x + 12} 96 M{x + 24} 36 L{x + 12} 96" stroke="#FFF4DC" stroke-width="2.5"/>' for x in range(20, 110, 24))
    s.icon([P(body, '#F28C28', g='cylh'), clip(s, body, ropes + '<rect x="18" y="58" width="92" height="16" fill="#C8102E"/>'
                                                 + paisley_band(18, 58, 92, 16, '#FFD45A', 8)),
            P(E(18, 66, 10, 32), '#C8102E', g='v'), P(E(110, 66, 10, 32), '#C8102E', g='v'),
            P(E(110, 66, 6, 26), '#F6E7C8', g='rad'),
            P(D('M20 36 Q64 4 108 36'), '#E8AE32', line=4),
            gloss(48, 42, 18, 4, 0, .5)], shadow=(64, 108, 52))


ITEMS = [diya, cracker, rangoli, lantern, gulal, pichkari, rakhi, kite, dandiya, balloons, mehndi, sparkler, toran, gift, lights, dhol]
