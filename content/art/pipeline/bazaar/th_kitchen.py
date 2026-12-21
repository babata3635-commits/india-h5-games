"""厨房主题 kitchen_01..16。
01 饭盒(青色搪瓷三层+钢提手) 02 铁煎锅(黑锅+金黄薄饼) 03 擀面杖(浅木+面团) 04 高压锅(银+黑柄+红气阀)
05 炒锅(黑铁双耳+橙咖喱) 06 黄铜杯(高) 07 石臼(深灰石+红辣椒) 08 长勺(钢+红柄) 09 茶壶(红搪瓷)
10 磨酱石(浅灰平石+绿酱) 11 铜水壶(亮铜圆壶) 12 套餐盘(钢盘+彩色小碗) 13 面筛(木圈+网+面粉)
14 蒸糕架(钢架+白糕) 15 黑陶水缸(黑陶+白纹) 16 打火枪(红蓝+火花)
"""
from props import *

COPPER = '#D9733A'
IRON = '#3A3E4E'


def tiffin(s):
    parts = [P(D('M30 30 Q30 4 64 4 Q98 4 98 30'), STEEL, line=6), P(R(26, 26, 76, 8, 3), STEEL, g='cylh')]
    for i, y in enumerate([34, 58, 82]):
        parts += [P(R(28, y, 72, 22, 6), '#1FA398' if i != 1 else '#2BB5A8', g='cylh'),
                  paisley_band(28, y + 6, 72, 10, '#FFF4DC', 6, .8),
                  P(R(26, y + 20, 76, 5, 2), STEEL, g='cylh', lvl='S')]
    parts += [P(R(18, 30, 10, 80, 4), STEEL, g='cyl'), P(R(100, 30, 10, 80, 4), STEEL, g='cyl'), gloss(40, 44, 4, 8, 0, .5)]
    s.icon(parts, shadow=(64, 114, 44))


def tawa(s):
    s.icon([P(D('M96 48 L124 30'), '#9A5A2A', line=9), P(D('M86 54 L100 46'), IRON, line=6),
            P(E(56, 66, 50, 30), IRON, g='rad', lt='#7A8296'),
            P(E(56, 62, 38, 20), '#F2C46A', g='rad', tex='noise', lt='#FFE6A8'),
            dots([(44, 56), (60, 64), (70, 54), (48, 68), (66, 72)], 3.4, '#B8742A', .7),
            gloss(26, 52, 8, 3, -20, .5)], shadow=(60, 104, 50))


def belan(s):
    s.icon([P(E(64, 98, 50, 16), '#D9A066', g='rad', tex='noise'), P(E(64, 94, 50, 14), '#E8B47A', g='rad', tex='noise'),
            P(blob(88, 86, 14, seed=4, sy=.7), '#FFF0D0', g='rad'),
            P(R(6, 40, 20, 12, 6, rot=-20), '#B9783F', g='cylh'), P(R(102, 6, 20, 12, 6, rot=-20), '#B9783F', g='cylh'),
            P(R(20, 22, 88, 20, 10, rot=-20), '#E0B07A', g='cylh', tex='noise'),
            line('M28 50 Q60 36 96 18', '#FFF0D0', 2.5, .5)], shadow=(64, 114, 50))


def cooker(s):
    s.icon([P(R(84, 34, 40, 12, 6, rot=-8), '#2A2230', g='cylh'),
            P(R(16, 46, 84, 60, 16), '#C9D3E0', g='cyl'),
            P(E(58, 46, 44, 10), '#DDE5EE', g='v'),
            P(E(58, 42, 30, 8), '#AEB9C8', g='rad'),
            P(R(52, 22, 12, 18, 4), '#2A2230', g='cyl'), P(C(58, 22, 7), '#E0222E', g='rad'),
            P(R(50, 36, 30, 6, 3), '#2A2230', g='cylh'),
            gloss(30, 70, 4, 18, 0, .55)], shadow=(60, 112, 46))


def kadai(s):
    back, front = bowl(64, 58, 48, IRON, depth=40, rim=16, foot=False)
    s.icon([[P(ring(x, 60, 11, 9, 4), '#E8AE32', g='rad', lvl='S') for x in (12, 116)],
            back, P(E(64, 60, 42, 12), '#E8701A', g='rad', tex='grain'),
            dots([(46, 58), (74, 56), (60, 62), (84, 62)], 3.4, '#2DB34A'), dots([(52, 62), (70, 64)], 3, '#FFF4DC'),
            front], shadow=(64, 104, 50))


def tumbler(s):
    body = D('M34 18 L94 18 L86 110 Q64 116 42 110Z')
    s.icon([P(body, '#E8AE32', g='cyl', lt='#FFF0A0', sh=1.2), P(E(64, 18, 30, 7), '#C8871A', g='v'),
            P(E(64, 19, 26, 5), '#7A4A0A', g='flat', inner=0),
            line('M38 40 L90 40 M40 92 L88 92', '#B8741A', 1.6, .7),
            streak(46, 30, 50, 104, 5, .6), streak(56, 30, 58, 104, 2, .4), sparkle(84, 34, 6)], shadow=(64, 114, 28))


def mortar(s):
    s.icon([P(D('M70 60 L104 10'), '#5A5E6E', line=14, g='lin'),
            P(D('M14 54 Q18 104 64 106 Q110 104 114 54Z'), '#5E6474', g='lin', tex='noise'),
            P(E(64, 54, 50, 14), '#7A8090', g='v', tex='noise'), P(E(64, 55, 40, 9), '#3A3E4E', g='flat', inner=0),
            G([P(smooth([(40, 52), (60, 48), (84, 52), (82, 58), (42, 58)]), '#E0222E', g='lin')], ''),
            P(D('M40 54 L32 48'), '#3E8E33', line=4),
            gloss(30, 70, 5, 12, 10, .3)], shadow=(64, 112, 50))


def ladle(s):
    s.icon([P(D('M30 30 L104 104'), '#C9D3E0', line=8), P(D('M78 78 L110 110'), '#E0222E', line=12),
            P(C(28, 28, 22), '#C9D3E0', g='rad', sh=1.2), P(E(26, 26, 15, 14), '#8C99AC', g='rad', inner=0),
            P(E(24, 24, 11, 9), '#FF9A2A', g='rad', out=False), gloss(18, 20, 4, 2.5, -30, .7),
            P(C(112, 112, 4), '#FFC93C', g='rad')], shadow=(68, 116, 46))


def kettle(s):
    body = D('M28 104 Q18 60 40 42 L88 42 Q110 60 100 104Z')
    s.icon([P(D('M34 50 Q64 4 94 50'), IRON, line=6),
            P(D('M98 66 L122 40 L116 34 L94 58Z'), '#D4141F', g='lin'),
            P(body, '#D4141F', g='rad'), clip(s, body, f'<rect x="10" y="74" width="110" height="10" fill="#FFF4DC"/>' + paisley_band(10, 74, 110, 10, '#D4141F', 9)),
            P(E(64, 42, 24, 6), '#E8404A', g='v'), P(C(64, 34, 6), IRON, g='rad'),
            gloss(42, 58, 7, 12, 20, .5)], shadow=(64, 112, 44))


def silbatta(s):
    s.icon([P(R(8, 62, 112, 40, 12), '#AEB4C0', g='lin', tex='noise'),
            P(E(64, 64, 56, 14), '#C9CFDA', g='v', tex='noise'),
            P(blob(48, 64, 24, seed=7, sy=.4), '#4FB03A', g='rad', tex='grain'),
            P(R(64, 40, 48, 22, 11, rot=-10), '#8C939F', g='cylh', tex='noise'),
            dots([(30, 62), (40, 58), (60, 64)], 2, '#2E7A3A'), gloss(24, 70, 10, 3, 0, .4)], shadow=(64, 112, 54))


def lota(s):
    body = smooth([(40, 46), (24, 70), (30, 98), (64, 110), (98, 98), (104, 70), (88, 46)])
    s.icon([P(body, COPPER, g='rad', lt='#FFD0A0', sh=1.2), P(R(44, 30, 40, 18, 6), '#C8622A', g='cyl'),
            P(E(64, 28, 26, 8), '#E8844A', g='v'), P(E(64, 28, 18, 4), '#7A3A1A', g='flat', inner=0),
            line('M28 80 Q64 92 100 80', '#A8501A', 2, .7), line('M30 86 Q64 98 98 86', '#FFC08A', 1.5, .6),
            gloss(44, 62, 9, 14, 20, .55), sparkle(92, 58, 6)], shadow=(64, 114, 42))


def thali(s):
    parts = [P(E(64, 66, 58, 32), '#C9D3E0', g='rad', sh=1.1), P(E(64, 64, 50, 26), '#DDE5EE', g='flat', inner='#AEB9C8')]
    for x, y, c in [(36, 54, '#FFC21A'), (64, 46, '#E8501A'), (92, 54, '#2DB34A'), (44, 78, '#FFFFFF'), (84, 78, '#7A3A1A')]:
        parts += [P(E(x, y, 13, 8), '#AEB9C8', g='v', lvl='S'), P(E(x, y - 1, 10, 5.5), c, g='rad', lvl='S', out=False)]
    parts += [P(E(64, 70, 12, 6), '#F2C46A', g='rad', lvl='S'), gloss(26, 56, 8, 3, -10, .6)]
    s.icon(parts, shadow=(64, 104, 56))


def sieve(s):
    mesh = ''.join(f'<path d="M{x} 30 L{x} 110" stroke="#8C99AC" stroke-width="1"/><path d="M10 {x} L118 {x}" stroke="#8C99AC" stroke-width="1"/>' for x in range(12, 120, 5))
    s.icon([P(E(64, 66, 54, 30), '#D9A066', g='cylh', tex='noise'),
            P(E(64, 62, 46, 23), '#E8ECF2', g='flat', inner='#8E5428'), clip(s, E(64, 62, 46, 23), mesh),
            mound(64, 70, 26, 14, '#FFF8EA', seed=6, tex='noise'),
            line(arc(64, 64, 52, 190, 350, 28), '#FFE0B0', 2.5, .6)], shadow=(64, 104, 54))


def idli(s):
    parts = [P(R(60, 10, 8, 92, 3), '#C9D3E0', g='cyl'), P(C(64, 10, 5), '#C9D3E0', g='rad')]
    for y, w in [(92, 54), (62, 46)]:
        parts.append(P(E(64, y, w, 13), '#C9D3E0', g='v'))
        for dx in (-w * .55, 0, w * .55):
            parts += [P(E(64 + dx, y - 6, 13, 7), '#FFFDF6', g='rad', lvl='S'), gloss(64 + dx - 4, y - 9, 3, 1.5, 0, .8)]
    parts.append(P(blob(104, 104, 10, seed=3, sy=.5), '#4FB03A', g='rad'))
    s.icon(parts, shadow=(64, 112, 52))


def matka(s):
    body = smooth([(40, 30), (16, 62), (24, 96), (64, 114), (104, 96), (112, 62), (88, 30)])
    s.icon([P(body, '#3E3640', g='rad', tex='noise', lt='#8A7E8E'),
            P(R(40, 18, 48, 16, 6), '#4A4048', g='cyl', tex='noise'), P(E(64, 18, 26, 6), '#2A2228', g='v'),
            line('M18 62 Q64 76 110 62', '#FFF4DC', 3, .9), line('M20 72 Q64 86 108 72', '#FFF4DC', 2, .7),
            ''.join(f'<path d="M{x} 64 l4 6 l4 -6" stroke="#FFF4DC" stroke-width="1.8" fill="none"/>' for x in range(26, 104, 12)),
            gloss(36, 52, 8, 14, 20, .35)], shadow=(64, 116, 44))


def lighter(s):
    s.icon([P(D('M28 76 L56 76 L60 116 L36 118Z'), '#2F6FE0', g='lin'),
            P(R(20, 48, 50, 32, 10), '#E0222E', g='lin'),
            P(R(64, 54, 50, 10, 4), '#C9D3E0', g='cylh'),
            P(R(40, 76, 14, 18, 4, rot=10), '#FFC21A', g='lin'),
            sparkle(118, 58, 10, '#FFE14D'), sparkle(124, 48, 5), sparkle(112, 46, 4, '#FFB020'),
            gloss(30, 54, 10, 3, 0, .5)], shadow=(64, 118, 40))


ITEMS = [tiffin, tawa, belan, cooker, kadai, tumbler, mortar, ladle, kettle, silbatta, lota, thali, sieve, idli, matka, lighter]
