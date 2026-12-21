"""茶摊主题 chai_01..16。
01 小玻璃杯奶茶(玻璃+奶茶色) 02 萨摩萨(金黄三角两只+绿酱) 03 饼干(圆饼叠,带孔) 04 黄铜大茶壶(金)
05 炸菜团盘(叶盘+青椒) 06 黄油面包(切开+黄油) 07 茶叶罐(红罐+标签) 08 糖罐(玻璃+白方糖)
09 奶桶(钢桶+提手) 10 脆面包干(棕色长条叠) 11 土豆饼汉堡(面包+绿酱) 12 粗糖块(深棕块)
13 姜擦(钢+红柄+姜) 14 陶杯奶茶(冒热气) 15 纸筒零嘴(报纸锥+黄色面线) 16 保温瓶(绿瓶+红杯盖)
"""
from props import *

CHAI = '#C8823A'


def steam(x, y, h=26, op=.7):
    return (f'<path d="M{x} {y} Q{x - 8} {y - h * .3} {x} {y - h * .6} Q{x + 8} {y - h * .85} {x} {y - h}" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" opacity="{op}"/>')


def chai_glass(s):
    body = D('M34 30 L94 30 L86 112 Q64 118 42 112Z')
    tea = D('M36 48 L92 48 L86 112 Q64 118 42 112Z')
    s.icon([P(body, '#E8F6FF', g='cyl', op=.85, inner='#fff'),
            P(tea, CHAI, g='cyl', lt='#F2C08A', out=False),
            P(E(64, 48, 28, 5), '#F2D2A8', g='rad', out=False),
            clip(s, body, ''.join(f'<path d="M{x} 30 L{x - 2} 116" stroke="#fff" stroke-width="2" opacity=".35"/>' for x in range(40, 92, 8))),
            streak(42, 40, 46, 106, 5, .6), steam(56, 26), steam(72, 22, 22, .5)], shadow=(64, 116, 32))


def samosa(s):
    def sm(x, y, a, sc=1):
        tri = smooth([(x, y - 34 * sc), (x + 34 * sc, y + 22 * sc), (x - 34 * sc, y + 22 * sc)], k=.35)
        return G([P(tri, '#E8A440', g='lin', lt='#FFE0A0', tex='grain'),
                  line(f'M{x} {y - 30 * sc} L{x} {y + 20 * sc}', '#B8742A', 1.8, .6),
                  dots([(x - 10, y + 4), (x + 8, y - 6), (x + 14, y + 12), (x - 16, y + 14)], 1.6, '#8E5A1A', .7),
                  gloss(x - 10, y - 4, 4, 10, 30, .5)], f'rotate({a} {x} {y})')
    s.icon([P(E(98, 100, 18, 9), '#4FB03A', g='rad'), P(E(98, 98, 14, 6), '#6CC848', g='flat', out=False),
            sm(44, 66, -10), sm(80, 58, 12, .92)], shadow=(64, 112, 52))


def biscuit(s):
    parts = []
    for i, y in enumerate([92, 76, 60]):
        parts += [P(E(64 - i * 3, y + 6, 44, 14), '#C8822A', g='cylh'), P(E(64 - i * 3, y, 44, 14), '#F2B85A', g='rad', tex='grain')]
    parts.append(P(D('M76 58 L106 30 Q118 34 116 52 Z'), '#F2B85A', g='lin', out=True))
    parts.append(dots([(x, y) for x, y in [(40, 58), (52, 54), (64, 56), (76, 60), (48, 64), (60, 64)]], 2, '#A0601A'))
    parts.append(dots([(102, 40), (108, 46)], 2, '#A0601A'))
    s.icon(parts, shadow=(64, 112, 50))


def kettle(s):
    body = smooth([(30, 50), (64, 40), (98, 50), (104, 82), (92, 106), (36, 106), (24, 82)])
    s.icon([P(D('M36 46 Q64 0 92 46'), '#B8741A', line=6),
            P(D('M96 70 Q118 60 124 34 L116 32 Q112 52 94 58Z'), '#E8AE32', g='lin'),
            P(body, '#E8AE32', g='rad', lt='#FFF0A0', sh=1.2),
            P(E(64, 46, 26, 7), '#F2C44A', g='v'), P(C(64, 38, 6), '#B8741A', g='rad'),
            line('M26 84 Q64 96 102 84', '#B8741A', 2, .7), streak(40, 60, 36, 92, 5, .6), sparkle(88, 60, 6), steam(118, 26, 20, .6)], shadow=(64, 114, 44))


def pakora(s):
    rnd = random.Random(5)
    parts = [P(E(64, 84, 58, 26), '#4FA83D', g='rad'), line('M10 84 Q64 92 118 84', '#2E7A3A', 2, .7)]
    for x, y in [(38, 72), (64, 66), (90, 72), (50, 88), (78, 88)]:
        parts += [P(blob(x, y, 15, n=10, jit=.2, seed=x + y), '#D88A2A', g='rad', tex='grain', lt='#FFD080'),
                  scatter(rnd, 8, x, y, 10, 8, 1, 2, ['#8E4A12', '#FFE0A0'])]
    parts += [P(D('M86 40 Q100 30 116 46 Q112 50 100 42 Q92 40 88 46Z'), '#3E9C2A', g='lin'), P(D('M86 42 L82 38'), '#2E7A3A', line=3)]
    s.icon(parts, shadow=(64, 110, 56))


def bunmaska(s):
    loaf = smooth([(14, 76), (22, 52), (64, 42), (106, 52), (114, 76), (100, 96), (64, 100), (28, 96)])
    s.icon([P(D('M70 30 L122 8'), '#C9D3E0', line=6), P(D('M26 52 L70 30'), '#8E5428', line=8),
            P(loaf, '#C8782A', g='rad', lt='#F2B868', sh=1.2),
            P(D('M22 66 Q64 54 106 66 Q64 82 22 66Z'), '#FFF0CC', g='flat', inner='#B8742A'),
            P(R(40, 54, 46, 16, 4, rot=-6), '#FFD83A', g='lin', lt='#FFF6A0'),
            line('M44 58 L82 54', '#FFFBE0', 2, .8),
            gloss(36, 80, 12, 4, -10, .45), dots([(30, 84), (96, 82)], 2, '#8E4A12', .6)], shadow=(64, 108, 52))


def teatin(s):
    body = R(26, 30, 76, 84, 8)
    s.icon([P(body, '#C8102E', g='cyl'),
            P(R(34, 52, 60, 40, 6), '#FFF4DC', g='lin'),
            leaf(40, 86, 24, 11, -50, '#2E8E3A'), leaf(50, 88, 20, 9, -100, '#4FA83D'),
            f'<text x="74" y="78" font-family="&quot;Baloo 2&quot;, sans-serif" font-weight="800" font-size="15" text-anchor="middle" fill="#C8102E">CHAI</text>',
            P(R(22, 18, 84, 16, 5), '#E8AE32', g='cylh'), P(E(64, 18, 42, 6), '#F2C44A', g='v'),
            paisley_band(26, 98, 76, 10, '#FFD45A', 6), streak(34, 38, 34, 108, 4, .4)], shadow=(64, 118, 42))


def sugar(s):
    cubes = ''.join(f'<g transform="rotate({a} {x} {y})"><rect x="{x - 8}" y="{y - 8}" width="16" height="16" rx="2" fill="#FFFFFF" stroke="#B8C0D0" stroke-width="1.5"/><rect x="{x - 8}" y="{y - 8}" width="16" height="5" fill="#E8EEF6"/></g>'
                    for x, y, a in [(44, 96, 10), (64, 100, -8), (84, 96, 15), (52, 80, -15), (74, 80, 8), (62, 64, 20), (86, 70, -10), (42, 66, 5)])
    s.icon(jar(64, 14, 72, 100, glass='#E2F4FF', lid='#2F6FE0', lid_h=18, fill=clip(s, R(30, 32, 68, 80, 14), cubes)) +
           [sparkle(90, 44, 6), P(R(60, 4, 8, 8, 3), '#2F6FE0', g='cyl')], shadow=(64, 118, 42))


def milkcan(s):
    body = D('M34 44 L94 44 L102 70 L102 108 Q64 116 26 108 L26 70Z')
    s.icon([P(D('M42 30 Q64 8 86 30'), '#8C99AC', line=5),
            P(body, '#C9D3E0', g='cyl', sh=1.2),
            P(R(42, 26, 44, 20, 6), '#AEB9C8', g='cyl'), P(E(64, 26, 22, 6), '#DDE5EE', g='v'),
            P(R(24, 80, 80, 8, 3), '#8C99AC', g='cylh'),
            f'<path d="M50 26 Q56 16 64 22" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/>',
            streak(36, 52, 34, 104, 5, .6)], shadow=(64, 116, 44))


def rusk(s):
    parts = []
    for i, (x, y, a) in enumerate([(64, 92, -4), (60, 70, 6), (66, 48, -8)]):
        r = R(x - 44, y - 11, 88, 22, 7)
        parts.append(G([P(r, '#C8782A', g='lin', lt='#F2B868', tex='grain'),
                        P(R(x - 40, y - 9, 80, 8, 4), '#E8A050', g='flat', out=False),
                        dots([(x - 30, y + 2), (x - 10, y + 4), (x + 10, y + 1), (x + 30, y + 3)], 2, '#8E4A12', .7)], f'rotate({a} {x} {y})'))
    s.icon(parts, shadow=(64, 112, 50))


def vadapav(s):
    s.icon([P(D('M14 80 Q14 108 64 110 Q114 108 114 80Z'), '#E09A40', g='lin', lt='#FFD890'),
            P(R(18, 68, 92, 14, 6), '#5BBA47', g='cylh'),
            P(E(64, 66, 40, 14), '#D8902A', g='rad', tex='grain', lt='#FFD070'),
            P(D('M14 64 Q16 22 64 20 Q112 22 114 64 Q64 70 14 64Z'), '#E8A848', g='rad', lt='#FFE0A0'),
            P(D('M96 64 Q116 50 120 70'), '#3E9C2A', line=6),
            dots([(42, 34), (60, 30), (80, 34)], 2, '#FFF4DC'), gloss(40, 34, 14, 5, -15, .5)], shadow=(64, 116, 52))


def jaggery(s):
    parts = []
    for x, y, w in [(40, 86, 30), (86, 84, 28), (62, 58, 32)]:
        parts += [P(blob(x, y, w, n=7, jit=.14, seed=x, sy=.8), '#8E4A1A', g='rad', tex='noise', lt='#D8904A'),
                  P(blob(x - 4, y - 6, w * .5, n=6, jit=.2, seed=y, sy=.6), '#B86A2A', g='flat', out=False, op=.6)]
    parts += [gloss(54, 46, 8, 4, -20, .4), dots([(100, 106), (24, 106), (106, 100)], 2.6, '#8E4A1A')]
    s.icon(parts, shadow=(64, 114, 52))


def grater(s):
    g = poly([(30, 22), (74, 22), (84, 110), (20, 110)])
    holes = ''.join(f'<path d="M{x} {y} q3 -4 6 0" stroke="#5E6B80" stroke-width="2" fill="none"/>' for x in range(28, 84, 10) for y in range(34, 106, 10))
    s.icon([P(R(42, 4, 20, 22, 8), '#E0222E', g='cyl'),
            P(g, '#C9D3E0', g='lin', sh=1.2), clip(s, g, holes),
            P(smooth([(84, 76), (100, 68), (118, 78), (116, 96), (100, 104), (86, 96)]), '#D8B274', g='lin', tex='noise'),
            P(E(86, 86, 5, 8), '#FFE9A0', g='rad', lvl='S'),
            streak(32, 30, 26, 100, 4, .55)], shadow=(64, 116, 50))


def kulhad(s):
    body = D('M28 34 L100 34 L90 108 Q64 116 38 108Z')
    s.icon([P(body, '#C8643A', g='cyl', tex='noise'),
            P(E(64, 34, 36, 9), '#B8542A', g='v'), P(E(64, 35, 31, 6.5), CHAI, g='rad', lt='#F2C08A', out=False),
            line('M32 56 L96 56', '#8E3A1E', 1.6, .7),
            gloss(42, 66, 4, 16, 5, .35), steam(54, 26), steam(74, 22, 24, .5)], shadow=(64, 116, 40))


def cone(s):
    c = D('M20 40 L108 40 L68 120 Z')
    news = ''.join(f'<rect x="{x}" y="{y}" width="{w}" height="3" fill="#8C8A84"/>' for x, y, w in [(34, 50, 30), (70, 50, 26), (38, 58, 50), (44, 66, 40), (50, 74, 30), (54, 82, 24), (58, 90, 16)])
    news += '<rect x="66" y="56" width="18" height="16" fill="#B8B4AA"/>'
    rnd = random.Random(8)
    sev = ''.join(f'<path d="M{f(rnd.uniform(26, 100))} {f(rnd.uniform(22, 42))} q{f(rnd.uniform(-8, 8))} {f(rnd.uniform(-6, 6))} {f(rnd.uniform(6, 12))} {f(rnd.uniform(-3, 3))}" stroke="#F2B42A" stroke-width="3.2" fill="none" stroke-linecap="round"/>' for _ in range(40))
    sev += dots([(40, 30), (60, 24), (86, 32), (74, 36)], 4, '#C8782A')
    s.icon([P(blob(64, 38, 44, n=10, jit=.1, seed=3, sy=.32), '#F2C44A', g='rad', tex='grain'),
            sev, P(c, '#EEEAE0', g='lin'), clip(s, c, news), P(D('M20 40 L108 40'), '#D8D2C4', line=5),
            dots([(52, 34), (70, 30)], 3, '#E0222E'), dots([(80, 28)], 3, '#4FB03A')], shadow=(68, 120, 24))


def thermos(s):
    body = R(36, 28, 56, 86, 14)
    s.icon([P(body, '#2DA05A', g='cyl'),
            clip(s, body, '<rect x="30" y="58" width="70" height="26" fill="#FFF4DC"/>' + ''.join(f'<circle cx="{x}" cy="71" r="5" fill="#E0222E"/><circle cx="{x}" cy="71" r="2" fill="#FFC93C"/>' for x in (46, 64, 82))),
            P(R(34, 104, 60, 12, 5), '#1E7A44', g='cylh'),
            P(R(40, 8, 48, 24, 8), '#E0222E', g='cyl'), P(E(64, 8, 24, 5), '#F24A4A', g='v'),
            P(D('M92 44 Q110 46 108 70 Q106 90 92 92'), '#1E7A44', line=6),
            streak(44, 36, 44, 104, 5, .5)], shadow=(64, 118, 36))


ITEMS = [chai_glass, samosa, biscuit, kettle, pakora, bunmaska, teatin, sugar, milkcan, rusk, vadapav, jaggery, grater, kulhad, cone, thermos]
