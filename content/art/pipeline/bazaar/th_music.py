"""乐器主题 music_01..16（11 原 conch shell→手鼓 tambourine，14 原 damru→木响板 khartal，避开宗教器物）。
01 塔布拉鼓(木鼓+铜鼓一对) 02 西塔尔琴(橙棕斜放) 03 竹笛(浅黄竹) 04 手风琴(木箱+黑白键) 05 双面鼓(青蓝桶+绳)
06 唢呐(深木+铜喇叭口) 07 脚铃(红皮带+金铃) 08 维纳琴(红漆+双葫芦横放) 09 小铜钹(一对+红绳) 10 独弦琴(黄葫芦+竹)
11 手鼓(粉框+铃片) 12 木鼓(棕横桶+黑心) 13 萨朗吉(方箱+弓) 14 木响板(两块木+小铜片) 15 坦布拉(竖直奶白葫芦) 16 铜手铃(金)
"""
from props import *

BR = '#E8AE32'
WD = '#9A5A2A'


def tabla(s):
    s.icon([P(D('M16 58 Q12 100 40 108 Q68 108 70 64Z'), '#C9D3E0', g='rad', sh=1.2),
            P(E(42, 60, 28, 10), '#F6E7C8', g='rad'), P(E(44, 60, 10, 4), '#2A2230', g='flat'),
            P(R(64, 44, 48, 64, 12), '#A0602E', g='cyl', tex='noise'),
            ''.join(line(f'M{x} 46 L{x + 6} 106', '#F6E7C8', 2.2, .9) for x in range(66, 112, 8)),
            P(R(66, 72, 44, 10, 3), '#C8102E', g='cylh'),
            P(E(88, 44, 24, 9), '#F6E7C8', g='rad'), P(E(88, 44, 8, 3.5), '#2A2230', g='flat'),
            gloss(28, 78, 5, 12, 20, .5)], shadow=(64, 112, 54))


def sitar(s):
    s.icon([G([P(R(58, -6, 12, 86, 4), WD, g='cyl'),
               ''.join(f'<rect x="58" y="{y}" width="12" height="2.5" fill="#FFD45A"/>' for y in range(4, 76, 9)),
               P(E(64, -8, 8, 5), '#7A3A1A', g='rad')], 'rotate(35 64 64) translate(-4 0)'),
            P(smooth([(26, 72), (50, 64), (74, 74), (80, 98), (64, 118), (34, 118), (16, 98)]), '#E07A2A', g='rad', lt='#FFC080'),
            P(E(48, 96, 18, 12, -20), '#F6E7C8', g='rad'),
            ''.join(line(f'M{40 + k * 3} {100 - k} L{98 + k * 3} {16 - k}', '#FFF4DC', .9, .9) for k in range(4)),
            P(C(104, 40, 9), '#E07A2A', g='rad'),
            paisley_band(22, 108, 50, 8, '#FFD45A', 4), gloss(30, 82, 8, 5, -30, .5)], shadow=(56, 120, 42))


def flute(s):
    b = R(6, 56, 116, 16, 8, rot=-30)
    s.icon([P(b, '#E8C46A', g='cylh', lt='#FFF0B0'),
            G(['' .join(f'<ellipse cx="{x}" cy="64" rx="3.6" ry="3" fill="#5A3A1A"/>' for x in (38, 62, 72, 82, 92)),
               f'<rect x="20" y="56" width="6" height="16" fill="#C8102E"/><rect x="100" y="56" width="6" height="16" fill="#C8102E"/>',
               f'<rect x="48" y="56" width="4" height="16" fill="#B8963A"/>',
               line('M14 60 L114 60', '#FFFBE0', 2.5, .7)], 'rotate(-30 64 64)'),
            P(D('M100 30 Q108 50 98 60'), '#C8102E', line=3), P(C(98, 62, 4), '#FFC93C', g='rad')], shadow=(64, 108, 50))


def harmonium(s):
    keys = ''.join(f'<rect x="{x}" y="58" width="6.4" height="16" rx="1" fill="#FFFDF6" stroke="#8C7A5A" stroke-width=".8"/>' for x in range(22, 104, 7))
    keys += ''.join(f'<rect x="{x + 4.6}" y="58" width="4" height="9" rx="1" fill="#2A2230"/>' for i, x in enumerate(range(22, 100, 7)) if i % 7 not in (2, 6))
    parts = box(12, 50, 98, 54, 26, '#9A5A2A', top='#C88A50', side='#6E3A12')
    parts += [keys, P(R(12, 76, 98, 28, 3), '#8E4A22', g='lin', tex='noise'),
              ''.join(line(f'M{x} 78 L{x} 102', '#5A2A0A', 1.6, .7) for x in range(18, 110, 8)),
              ''.join(f'<circle cx="{x}" cy="40" r="3.4" fill="#F6E7C8" stroke="#5A2A0A" stroke-width="1"/>' for x in (36, 52, 68, 84)),
              paisley_band(20, 30, 84, 6, '#FFD45A', 7)]
    s.icon(parts, shadow=(64, 112, 54))


def dholak(s):
    body = smooth([(18, 42), (64, 34), (110, 42), (116, 66), (110, 90), (64, 98), (18, 90), (12, 66)])
    ropes = ''.join(f'<path d="M{x} 36 L{x + 10} 96 M{x + 20} 36 L{x + 10} 96" stroke="#FFF4DC" stroke-width="2"/>' for x in range(14, 116, 20))
    rings_ = ''.join(f'<rect x="{x}" y="60" width="6" height="12" rx="2" fill="#E8AE32" stroke="#8E5A0A" stroke-width="1"/>' for x in range(22, 110, 10))
    s.icon([P(body, '#1F8AA8', g='cylh'), clip(s, body, ropes + rings_),
            P(E(14, 66, 8, 26), '#F6E7C8', g='rad'), P(E(114, 66, 8, 26), '#E8D8B8', g='rad'),
            gloss(46, 42, 18, 3, 0, .5)], shadow=(64, 104, 54))


def shehnai(s):
    s.icon([P(D('M24 20 L92 88'), '#5A2A14', line=12, g='lin'),
            P(D('M84 74 Q108 82 120 118 Q96 120 70 98 Z'), BR, g='lin', lt='#FFF0A0', sh=1.2),
            P(E(102, 104, 20, 9, -45), '#B8741A', g='v'),
            ''.join(f'<circle cx="{40 + i * 9}" cy="{36 + i * 9}" r="2.6" fill="#F6E7C8"/>' for i in range(5)),
            P(R(16, 6, 10, 18, 3, rot=-45), '#E8AE32', g='cyl'), P(C(14, 8, 5), '#E8AE32', g='rad'),
            [P(R(x, x, 16, 7, 3, rot=45, about=(x + 8, x + 3.5)), BR, g='cylh') for x in (30, 72)],
            sparkle(92, 92, 6)], shadow=(70, 120, 36))


def ghungroo(s):
    parts = [P(R(10, 40, 108, 26, 12, rot=-8), '#C8102E', g='cylh', tex='noise'),
             G([paisley_band(14, 44, 100, 8, '#FFD45A', 8)], 'rotate(-8 64 53)')]
    for row in range(2):
        for i in range(8):
            x = 18 + i * 13 + row * 6
            y = 60 - i * 1.8 + row * 22
            parts += [P(C(x, y + 8, 7.5), BR, g='rad', lvl='S', sh=1.2),
                      f'<path d="M{x - 3} {y + 11} L{x + 3} {y + 11}" stroke="#5A3A0A" stroke-width="1.6"/>',
                      f'<circle cx="{x - 2.4}" cy="{y + 5.6}" r="1.6" fill="#fff"/>']
    s.icon(parts, shadow=(64, 112, 50))


def veena(s):
    s.icon([P(R(18, 46, 92, 14, 6), '#B00C26', g='cylh'),
            ''.join(f'<rect x="{x}" y="46" width="2.4" height="14" fill="#FFD45A"/>' for x in range(30, 104, 8)),
            P(C(100, 82, 26), '#C8102E', g='rad'), P(C(22, 36, 16), '#C8102E', g='rad'),
            P(C(100, 82, 14), '#FFD45A', g='flat', inner='#B8741A', out=False),
            f'<polygon points="{" ".join(f"{f(a)},{f(b)}" for a, b in star_pts(100, 82, 12, 6, 8))}" fill="#C8102E" opacity=".8"/>',
            ''.join(line(f'M14 {50 + k * 2.4} L112 {50 + k * 2.4}', '#FFF4DC', .9, .9) for k in range(4)),
            P(D('M10 46 Q4 36 10 26'), '#B00C26', line=6),
            gloss(90, 66, 8, 5, -30, .5), gloss(16, 28, 5, 3, -30, .5)], shadow=(64, 112, 50))


def manjira(s):
    def cym(cx, cy):
        return [P(E(cx, cy, 30, 14), BR, g='rad', sh=1.2, lt='#FFF0A0'), P(E(cx, cy - 4, 10, 6), '#C88A1A', g='rad'),
                line(arc(cx, cy, 22, 200, 340, 9), '#FFF8C0', 2, .8),
                line(arc(cx, cy, 26, 20, 160, 12), '#B8741A', 1.4, .6)]
    s.icon([P(D('M40 50 Q64 20 88 62'), '#E0222E', line=3),
            G(cym(40, 52), 'rotate(-20 40 52)'), G(cym(86, 80), 'rotate(15 86 80)'),
            P(C(40, 46, 4), '#E0222E', g='rad'), P(C(86, 74, 4), '#E0222E', g='rad'),
            sparkle(104, 40, 7), sparkle(22, 92, 5)], shadow=(64, 108, 52))


def ektara(s):
    s.icon([P(D('M48 70 L54 6'), '#C8A050', line=6), P(D('M80 70 L74 6'), '#C8A050', line=6),
            P(R(56, 2, 16, 10, 3), WD, g='cylh'), P(C(64, 6, 4), '#FFC93C', g='rad'),
            P(smooth([(30, 76), (64, 62), (98, 76), (104, 102), (64, 120), (24, 102)]), '#F2B12A', g='rad'),
            clip(s, E(64, 92, 40, 28), ''.join(line(arc(64, 92, r, 0, 359, r * .7), '#C8501A', 2, .7) for r in (12, 22, 32))),
            P(E(64, 72, 26, 8), '#F6E7C8', g='rad'),
            line('M64 8 L64 72', '#FFF4DC', 1.2, .9),
            P(D('M40 90 L30 84'), '#E0222E', line=4), gloss(40, 82, 8, 5, -30, .5)], shadow=(64, 120, 38))


def tambourine(s):
    s.icon([P(ring(64, 64, 50, 48, 13), '#FF4F9A', g='rad', lvl='M'),
            P(C(64, 64, 37), '#F6E7C8', g='rad'),
            clip(s, C(64, 64, 37), ''.join(f'<path d="M64 64 L{f(64 + math.cos(a) * 40)} {f(64 + math.sin(a) * 40)}" stroke="#E8C88A" stroke-width="2"/>' for a in [i * math.pi / 6 for i in range(12)])
                 + '<circle cx="64" cy="64" r="12" fill="#FF8A1A" opacity=".8"/>'),
            [P(E(64 + math.cos(a) * 44, 64 + math.sin(a) * 42, 7, 4, math.degrees(a) + 90), BR, g='rad', lvl='S') for a in [i * math.pi / 3 + .5 for i in range(6)]],
            gloss(38, 34, 12, 5, -40, .5)], shadow=(64, 116, 46))


def mridangam(s):
    body = smooth([(22, 38), (64, 30), (106, 38), (112, 64), (106, 90), (64, 98), (22, 90), (16, 64)])
    straps = ''.join(f'<path d="M{x} 30 L{x} 100" stroke="#5A2A0A" stroke-width="3"/>' for x in range(24, 108, 9))
    s.icon([P(body, '#B8783A', g='cylh', tex='noise'), clip(s, body, straps),
            P(E(18, 64, 10, 28), '#F6E7C8', g='rad'), P(E(18, 64, 5, 13), '#2A2230', g='flat'),
            P(E(110, 64, 9, 25), '#E8D8B8', g='rad'),
            P(R(20, 58, 88, 12, 3), '#C8102E', g='cylh', out=False),
            gloss(48, 40, 18, 3, 0, .45)], shadow=(64, 106, 54))


def sarangi(s):
    s.icon([P(R(40, 8, 40, 26, 6), WD, g='lin', tex='noise'),
            [P(C(x, y, 4), '#F6E7C8', g='rad', lvl='S') for x, y in [(36, 14), (36, 26), (84, 14), (84, 26)]],
            P(R(48, 30, 24, 30, 4), '#8E4A22', g='cyl'),
            P(D('M36 58 L84 58 L90 82 Q86 116 64 116 Q42 116 38 82Z'), '#B86A34', g='lin', tex='noise'),
            P(R(44, 78, 32, 32, 6), '#F6E7C8', g='rad'),
            line('M58 10 L58 110 M62 10 L62 110 M66 10 L66 110', '#FFF4DC', .8, .9),
            P(D('M6 96 Q60 60 120 40'), '#5A2A14', line=4), P(D('M10 92 Q60 58 116 42'), '#F6E7C8', line=1.5, out=False),
            gloss(44, 66, 4, 10, 10, .45)], shadow=(64, 120, 34))


def khartal(s):
    def blk(a):
        b = R(50, 10, 28, 100, 10)
        return G([P(b, '#C27A3A', g='cyl', tex='noise'),
                  [P(E(64, y, 7, 4), BR, g='rad', lvl='S') for y in (30, 50, 70, 90)],
                  ''.join(f'<rect x="54" y="{y - 1}" width="20" height="2" fill="#5A2A0A"/>' for y in (30, 50, 70, 90))], f'rotate({a} 64 110)')
    s.icon([blk(-14), blk(14), P(D('M58 102 Q64 118 70 102'), '#E0222E', line=3)], shadow=(64, 118, 36))


def tanpura(s):
    s.icon([P(R(56, 4, 16, 74, 5), '#C88A50', g='cyl', tex='noise'),
            [P(E(x, y, 6, 3.5), '#FFF4DC', g='rad', lvl='S') for x, y in [(50, 12), (78, 12), (50, 24), (78, 24)]],
            P(C(64, 90, 32), '#F0DCB0', g='rad', lt='#FFFBEA'),
            clip(s, C(64, 90, 32), ''.join(f'<path d="M{f(64 + math.cos(a) * 18)} {f(90 + math.sin(a) * 18)} Q{f(64 + math.cos(a + .3) * 28)} {f(90 + math.sin(a + .3) * 28)} {f(64 + math.cos(a) * 34)} {f(90 + math.sin(a) * 34)}" stroke="#C88A50" stroke-width="2" fill="none"/>' for a in [i * math.pi / 5 for i in range(10)])),
            P(R(50, 80, 28, 8, 3), '#8E4A22', g='cylh'),
            line('M60 6 L60 84 M63 6 L63 84 M66 6 L66 84 M69 6 L69 84', '#5A2A14', .8, .8),
            gloss(48, 74, 9, 6, -30, .55)], shadow=(64, 124, 32))


def bell(s):
    body = D('M64 30 Q90 30 92 66 Q94 92 110 100 L18 100 Q34 92 36 66 Q38 30 64 30Z')
    s.icon([P(R(56, 4, 16, 30, 6), '#8E4A22', g='cyl', tex='noise'), P(C(64, 6, 7), '#C88A50', g='rad'),
            P(C(64, 108, 8), '#C88A1A', g='rad'),
            P(body, BR, g='lin', lt='#FFF4A0', sh=1.2),
            P(E(64, 100, 46, 7), '#C88A1A', g='v'),
            line('M36 78 L92 78 M34 86 L94 86', '#B8741A', 1.8, .8),
            streak(46, 44, 42, 90, 5, .6), sparkle(96, 40, 8), sparkle(24, 64, 5)], shadow=(64, 118, 46))


ITEMS = [tabla, sitar, flute, harmonium, dholak, shehnai, ghungroo, veena, manjira, ektara, tambourine, mridangam, sarangi, khartal, tanpura, bell]
