"""布艺主题 textiles_01..16。
01 丝绸纱丽卷(品红+金边卷) 02 头巾(藏红橙缠绕) 03 扎染围巾(红底白点垂挂) 04 线轴(木轴+蓝线)
05 绣花靠垫(绿+镜片+流苏) 06 绣花尖头鞋(一对,酒红金绣) 07 棉花包(白,麻绳捆) 08 木刻印章(木块+靛蓝印)
09 流苏(黄粉挂穗) 10 剪刀(钢+红柄) 11 纽扣卡(多色纽扣) 12 长衫(青绿) 13 披肩(紫色佩斯利折叠)
14 卷尺(黄色) 15 针插(番茄红+针线) 16 丝绸金边(深绿叠布+宽金边)
"""
from props import *

GOLDZ = '#F2B92E'


def saree(s):
    roll = R(14, 40, 100, 52, 26)
    s.icon([P(D('M86 92 L116 116 L76 116 L60 92Z'), '#C2187A', g='lin'),
            P(D('M86 92 L116 116 L108 116 L80 92Z'), GOLDZ, g='lin', out=False),
            P(roll, '#D6338A', g='cylh'),
            clip(s, roll, f'<rect x="14" y="40" width="100" height="10" fill="{GOLDZ}"/><rect x="14" y="82" width="100" height="10" fill="{GOLDZ}"/>'
                 + paisley_band(14, 41, 100, 8, '#C2187A', 10) + paisley_band(14, 83, 100, 8, '#C2187A', 10)
                 + ''.join(f'<circle cx="{x}" cy="{y}" r="2.2" fill="#FFD45A"/>' for x in range(22, 110, 14) for y in (60, 72))),
            P(E(108, 66, 10, 26), '#B0186A', g='rad'),
            ''.join(line(arc(108, 66, r, -90, 270, r * 2.6), '#8E1058', 1.5, .7) for r in (4, 7)),
            gloss(40, 50, 18, 3, 0, .55)], shadow=(64, 116, 54))


def turban(s):
    body = D('M14 74 Q12 34 64 28 Q116 34 114 74 Q100 92 64 92 Q28 92 14 74Z')
    folds = ''.join(f'<path d="M{14 + k * 4} {80 - k * 10} Q64 {50 - k * 6 + (k % 2) * 30} {114 - k * 4} {70 - k * 12}" stroke="#C8501A" stroke-width="3" fill="none"/>' for k in range(5))
    s.icon([P(body, '#FF8A1A', g='rad', lt='#FFD070'), clip(s, body, folds),
            P(D('M96 40 Q116 20 108 8 Q100 28 88 34Z'), '#FF8A1A', g='lin'),
            P(C(64, 58, 8), '#E0103A', g='rad'), P(D('M64 50 Q60 30 70 22'), '#FFF4DC', line=3),
            P(E(64, 84, 44, 8), '#E0501A', g='v', out=False),
            gloss(36, 46, 12, 5, -30, .4)], shadow=(64, 108, 50))


def bandhani(s):
    cloth = D('M14 24 Q64 12 114 24 L106 70 Q96 112 80 118 Q72 96 64 80 Q56 96 48 118 Q32 112 22 70Z')
    dd = ''.join(f'<circle cx="{x + (y % 2) * 5}" cy="{y}" r="2.4" fill="#fff"/><circle cx="{x + (y % 2) * 5}" cy="{y}" r="1" fill="#FFC93C"/>' for x in range(14, 120, 10) for y in range(20, 120, 9))
    s.icon([P(R(8, 14, 112, 12, 6), '#B9783F', g='cylh'),
            P(cloth, '#E0222E', g='lin'), clip(s, cloth, dd + '<path d="M18 30 Q64 18 110 30" stroke="#FFC93C" stroke-width="5" fill="none"/>'),
            line('M40 40 Q48 80 46 112 M88 40 Q80 80 82 112', '#A80C16', 2, .6),
            P(D('M48 118 L44 124 M80 118 L84 124'), '#FFC93C', line=3)], shadow=(64, 122, 40, 6))


def spool(s):
    s.icon([P(E(64, 100, 34, 10), '#A0602E', g='rad', tex='noise'),
            P(R(36, 30, 56, 70, 4), '#2F5FC9', g='cyl'),
            ''.join(line(f'M36 {y} Q64 {y + 4} 92 {y}', '#1E3E8E', 1.6, .7) for y in range(36, 98, 5)),
            P(E(64, 28, 34, 10), '#C88A50', g='rad', tex='noise'), P(E(64, 28, 8, 3), '#5A3A1A', g='flat'),
            P(D('M92 60 Q114 70 108 100 Q104 116 116 122'), '#2F5FC9', line=2.5),
            gloss(46, 50, 4, 16, 0, .5)], shadow=(64, 112, 40))


def cushion(s):
    body = smooth([(14, 26), (64, 20), (114, 26), (108, 64), (114, 102), (64, 108), (14, 102), (20, 64)])
    emb = ''
    for x, y in [(40, 46), (88, 46), (40, 84), (88, 84), (64, 64)]:
        emb += f'<circle cx="{x}" cy="{y}" r="9" fill="#D7EFFF" stroke="#FFC93C" stroke-width="3"/><circle cx="{x - 3}" cy="{y - 3}" r="3" fill="#fff"/>'
        emb += ''.join(f'<circle cx="{f(x + math.cos(a) * 14)}" cy="{f(y + math.sin(a) * 14)}" r="2.4" fill="#FF4F9A"/>' for a in [i * math.pi / 4 for i in range(8)])
    s.icon([[P(D(f'M{x} {y} L{x + dx} {y + dy}'), '#FFC93C', line=5) for x, y, dx, dy in [(14, 26, -8, -8), (114, 26, 8, -8), (14, 102, -8, 8), (114, 102, 8, 8)]],
            P(body, '#2DA05A', g='rad'), clip(s, body, emb + '<rect x="18" y="26" width="92" height="76" rx="8" fill="none" stroke="#FFC93C" stroke-width="2" stroke-dasharray="4 3"/>'),
            gloss(34, 34, 12, 4, -20, .4)], shadow=(64, 114, 50))


def jutti(s):
    def shoe(hx, hy, c):
        up = D(f'M{hx} {hy} L{hx - 66} {hy} Q{hx - 84} {hy - 2} {hx - 88} {hy - 20} Q{hx - 80} {hy - 16} {hx - 70} {hy - 14} '
               f'Q{hx - 52} {hy - 30} {hx - 30} {hy - 32} L{hx - 12} {hy - 26} Q{hx - 2} {hy - 34} {hx + 2} {hy - 26}Z')
        emb = (f'<path d="M{hx - 70} {hy - 8} Q{hx - 50} {hy - 26} {hx - 26} {hy - 26}" stroke="#FFD45A" stroke-width="3" fill="none"/>'
               + ''.join(f'<circle cx="{hx - 62 + i * 9}" cy="{hy - 9 - i * 1.2:.1f}" r="2.4" fill="#FFD45A"/>' for i in range(6))
               + f'<circle cx="{hx - 44}" cy="{hy - 16}" r="4" fill="#2DB34A"/>')
        return [P(R(hx - 70, hy - 2, 74, 7, 3), '#7A4A22', g='cylh'), P(up, c, g='lin'), clip(s, up, emb),
                P(E(hx - 16, hy - 26, 12, 4), '#3A1A1A', g='v', inner=0), P(C(hx - 88, hy - 20, 4), '#FFC93C', g='rad', lvl='S')]
    s.icon([shoe(116, 66, '#A0123A'), shoe(104, 104, '#C2184A'), gloss(40, 82, 10, 3, -10, .5)], shadow=(64, 112, 54))


def cotton(s):
    rnd = random.Random(3)
    body = R(14, 34, 100, 72, 20)
    puffs = ''.join(f'<circle cx="{f(rnd.uniform(18, 110))}" cy="{f(rnd.uniform(36, 104))}" r="{f(rnd.uniform(6, 12))}" fill="#FFFFFF" opacity=".7"/>' for _ in range(26))
    puffs += ''.join(f'<circle cx="{f(rnd.uniform(18, 110))}" cy="{f(rnd.uniform(40, 104))}" r="{f(rnd.uniform(3, 6))}" fill="#D8DEE8" opacity=".7"/>' for _ in range(16))
    s.icon([P(body, '#F4F6FA', g='rad', dk='#B8C0D0'), clip(s, body, puffs),
            [P(D(f'M{x} 30 Q{x + 4} 70 {x} 110'), '#B9783F', line=5) for x in (38, 64, 90)],
            P(D('M10 66 Q64 76 118 66'), '#B9783F', line=5),
            [P(blob(x, 30, 9, seed=x), '#FFFFFF', g='rad') for x in (26, 50, 78, 102)]], shadow=(64, 112, 52))


def stamp(s):
    s.icon([P(D('M14 104 Q64 92 114 104'), '#2F3E9C', line=0.1, out=False),
            P(E(64, 106, 52, 12), '#E8E2D4', g='flat', out=False),
            f'<g opacity=".9">' + ''.join(f'<path d="M{x} 106 q5 -6 10 0 q-5 6 -10 0" fill="#2F3E9C"/>' for x in range(22, 104, 14)) + '</g>',
            P(R(52, 10, 24, 34, 10), '#9A5A2A', g='cyl', tex='noise'), P(E(64, 12, 12, 5), '#C88A50', g='rad'),
            *box(24, 52, 70, 28, 22, '#B9783F', top='#D9A066', side='#8E5428'),
            P(R(24, 78, 70, 10, 2), '#2F3E9C', g='cylh'),
            line('M30 62 Q46 58 60 64 M64 70 Q78 66 90 70', '#6E3A12', 1.6, .6)], shadow=(64, 116, 30))


def tassel(s):
    s.icon([P(D('M64 4 L64 26'), '#E0222E', line=3),
            P(C(64, 30, 10), '#FFC93C', g='rad'),
            P(D('M50 48 Q64 38 78 48 L90 110 Q64 122 38 110Z'), '#FF4F9A', g='v'),
            ''.join(line(f'M{50 + i * 3} 50 L{40 + i * 5} 112', '#C8306E', 1.4, .6) for i in range(10)),
            P(R(46, 40, 36, 12, 5), '#FFC93C', g='cylh'), P(R(48, 62, 32, 8, 3), '#FFC93C', g='cylh'),
            gloss(54, 74, 3, 18, 6, .45)], shadow=(64, 120, 30))


def scissors(s):
    s.icon([G([P(D('M64 70 L64 6'), '#C9D3E0', line=10, g='lin', cap='butt'), P(poly([(59, 70), (69, 70), (64, 4)]), '#DDE5EE', g='lin')], 'rotate(-18 64 70)'),
            G([P(poly([(59, 70), (69, 70), (64, 4)]), '#C9D3E0', g='lin')], 'rotate(18 64 70)'),
            P(ring(44, 96, 18, 16, 7), '#E0222E', g='rad', lvl='S'), P(ring(84, 96, 18, 16, 7), '#E0222E', g='rad', lvl='S'),
            P(C(64, 70, 5), '#8C99AC', g='rad'), streak(56, 60, 48, 20, 2, .7)], shadow=(64, 118, 40))


def buttons(s):
    parts = [P(R(18, 18, 92, 96, 8), '#FFF4DC', g='lin')]
    cols = ['#E0222E', '#2F6FE0', '#FFC21A', '#2DB34A', '#FF4F9A', '#8E4FD8']
    for i, (x, y) in enumerate([(42, 44), (86, 44), (42, 88), (86, 88), (64, 66)]):
        r = 15 if i < 4 else 12
        c = cols[i]
        parts += [P(C(x, y, r), c, g='rad', sh=1.1), f'<circle cx="{x}" cy="{y}" r="{r * .62:.1f}" fill="none" stroke="{dark(c, .25)}" stroke-width="1.6"/>',
                  dots([(x - 3.5, y - 3.5), (x + 3.5, y - 3.5), (x - 3.5, y + 3.5), (x + 3.5, y + 3.5)], 2, dark(c, .45)),
                  line(f'M{x - 3.5} {y - 3.5} L{x + 3.5} {y + 3.5} M{x + 3.5} {y - 3.5} L{x - 3.5} {y + 3.5}', '#FFF4DC', 1.4)]
    parts.append(f'<rect x="24" y="24" width="80" height="84" rx="5" fill="none" stroke="#C9A266" stroke-width="1.5" stroke-dasharray="3 3"/>')
    s.icon(parts, shadow=(64, 118, 46))


def kurta(s):
    body = D('M44 14 L56 10 Q64 22 72 10 L84 14 L114 34 L104 56 L92 48 L94 116 L34 116 L36 48 L24 56 L14 34Z')
    s.icon([P(body, '#1FA398', g='lin'),
            clip(s, body, '<rect x="30" y="100" width="70" height="10" fill="#FFC93C"/>' + paisley_band(30, 100, 70, 10, '#C8102E', 7)
                 + ''.join(f'<circle cx="{x}" cy="{y}" r="2" fill="#7FE0D0"/>' for x in range(42, 92, 12) for y in range(52, 96, 12))),
            P(D('M58 12 L64 40 L70 12'), '#FFC93C', line=3, out=False),
            dots([(64, 26), (64, 34)], 2.2, '#FFF4DC'),
            gloss(48, 34, 6, 3, -30, .5)], shadow=(64, 118, 40))


def shawl(s):
    parts = []
    for i, (y, c) in enumerate([(76, '#5A2E9E'), (54, '#7B4FC9'), (32, '#9A6AE0')]):
        g = R(18 - i * 2, y, 92 + i * 4, 26, 8)
        pat = ''.join(f'<path d="M{x} {y + 13} q6 -10 12 -2 q-2 8 -10 8 q-4 0 -2 -6" fill="#FFC93C" opacity=".85"/>' for x in range(20, 110, 18))
        parts += [P(g, c, g='cylh'), clip(s, g, pat + f'<rect x="10" y="{y + 21}" width="110" height="5" fill="#FF4F9A"/>')]
    parts.append(''.join(line(f'M{x} 102 L{x - 1} 112', '#FF4F9A', 2.4) for x in range(20, 110, 6)))
    parts.append(gloss(40, 38, 16, 3, 0, .5))
    s.icon(parts, shadow=(64, 116, 50))


def tape(s):
    s.icon([P(D('M86 82 Q110 90 118 110 L100 118 Q96 100 80 94Z'), '#FFD21A', g='lin'),
            ''.join(line(f'M{f(84 + i * 3.4)} {f(88 + i * 2.6)} l3 -5', '#2A2230', 1.4) for i in range(10)),
            P(C(58, 62, 44), '#FFC21A', g='rad'),
            P(C(58, 62, 30), '#FFF4DC', g='rad', inner='#E8A21A'),
            P(C(58, 62, 10), '#E0222E', g='rad'),
            ''.join(line(f'M{f(58 + math.cos(a) * 36)} {f(62 + math.sin(a) * 36)} L{f(58 + math.cos(a) * 42)} {f(62 + math.sin(a) * 42)}', '#2A2230', 1.6) for a in [i * math.pi / 12 for i in range(24)]),
            gloss(38, 38, 12, 6, -40, .5)], shadow=(64, 114, 48))


def pincushion(s):
    body = blob(64, 70, 38, n=8, jit=.04, seed=2, sy=.8)
    s.icon([P(D('M40 50 L20 10'), '#C9D3E0', line=3.5), P(ring(20, 12, 4, 6, 2), '#C9D3E0', g='flat', lvl='S'),
            P(D('M20 12 Q4 30 20 46 Q30 54 40 50'), '#2F6FE0', line=2.2),
            P(body, '#E8402A', g='rad'),
            clip(s, body, ''.join(f'<path d="M{x} 40 Q{64 + (x - 64) * 1.3} 70 {x} 100" stroke="#B8201A" stroke-width="2" fill="none"/>' for x in range(34, 100, 12))),
            P(poly([(52, 34), (56, 24), (64, 30), (72, 24), (76, 34), (64, 40)]), '#2DB34A', g='v'),
            [P(D(f'M{x} {y} L{x + dx} {y - 22}'), '#C9D3E0', line=2.2) for x, y, dx in [(84, 50, 10), (94, 66, 16), (36, 58, -14)]],
            [P(C(x + dx, y - 22, 5), c, g='rad', lvl='S') for x, y, dx, c in [(84, 50, 10, '#FFC21A'), (94, 66, 16, '#2F6FE0'), (36, 58, -14, '#FF4F9A')]],
            gloss(44, 54, 10, 5, -30, .45)], shadow=(64, 112, 46))


def pattu(s):
    parts = []
    for i, y in enumerate([78, 52, 26]):
        g = R(14 + i * 4, y, 100 - i * 8, 28, 6)
        parts += [P(g, '#1E7A4A', g='cylh'),
                  clip(s, g, f'<rect x="0" y="{y + 16}" width="128" height="12" fill="{GOLDZ}"/>'
                       + ''.join(f'<path d="M{x} {y + 28} l5 -9 l5 9z" fill="#C8102E"/>' for x in range(14, 114, 10))
                       + ''.join(f'<circle cx="{x}" cy="{y + 8}" r="2" fill="#FFD45A"/>' for x in range(22, 110, 12)))]
    parts.append(gloss(40, 32, 16, 3, 0, .5))
    parts.append(sparkle(104, 20, 7))
    s.icon(parts, shadow=(64, 114, 50))


ITEMS = [saree, turban, bandhani, spool, cushion, jutti, cotton, stamp, tassel, scissors, buttons, kurta, shawl, tape, pincushion, pattu]
