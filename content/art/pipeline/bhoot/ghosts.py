"""小鬼和 Boss。每个函数画一只，hit=True 是受击表情。"""
from lib import *
import lib

P = 'bhoot'
GL = ('#cfe0ff', 6, .55)   # 小鬼外圈一层冷光，夜色背景上更醒目


under = []  # 不参与描边的底层光晕


def out(name, w, h, body, defs='', k=1.0, glow=GL, pad=0):
    if pad: body, w, h = f'<g transform="translate({pad} {pad})">{body}</g>', w + 2 * pad, h + 2 * pad
    save(P, name, w, h, ''.join(under) + g(body, 'ink'), defs, k, glow)
    under.clear()


def hem(cx, y, w, n, col, dot, r=3.4):
    """布料下摆的木刻印花边：一排小花瓣 + 圆点。"""
    s = ln(f'M{cx - w / 2} {y} Q{cx} {y + 7} {cx + w / 2} {y}', col, 2)
    for i in range(n):
        t = (i + .5) / n; x = cx - w / 2 + w * t; yy = y + 7 * 4 * t * (1 - t) * .5 + 8
        s += p(f'M{x} {yy - r * 1.4} Q{x + r * 1.5} {yy} {x} {yy + r * 1.3} Q{x - r * 1.5} {yy} {x} {yy - r * 1.4}Z', col) + c(x, yy, r * .4, dot)
    return s


def chhota(hit, extra=None):
    W, H = 132, 148; cx = 66
    d = lg('b', '#ffffff', '#e4e6ff', '#a9a6ee')
    body = p(sheet(cx, 16, 92, 116), 'url(#b)') + hem(cx, 98, 80, 6, '#f08fb0', '#fff')
    s = g(e(20, 84, 12, 9, '#dfe0ff', 35) + e(112, 84, 12, 9, '#c9c8f8', -35), 'vs') + g(body, 'v')
    s += p('M84 26 l15 8 -8 14 -14 -7Z', '#ffd36b') + ln('M83 29 l-4 -3 M97 32 l4 -3 M91 46 l3 4 M78 41 l-4 2', '#b8742a', 2)
    s += gloss(44, 38, 13, 7)
    if hit: s += ouch(cx, 62, 18, 11) + oof(cx, 84, 8) + blush(cx, 76, 32, 8)
    else: s += eyes(cx, 62, 18, 11) + blush(cx, 77, 32, 8) + grin(cx, 77, 11, 12)
    return W, H, s, d


def chotli(hit):
    W, H = 150, 150; cx = 75
    d = lg('b', '#ffc4dc', '#ff7fb0', '#b5449a') + lg('h', '#5b3a8f', '#2b1c57')
    def braid(sx):
        s = ''; tie = ''
        for i in range(5):
            x = cx + sx * (40 + 4 * i + (i == 4) * -1); y = 46 + i * 17
            s += e(x, y, 10 - i * .8, 11, 'url(#h)', sx * (20 if i % 2 else -14))
        x, y = cx + sx * 56, 46 + 4 * 17 + 12
        return g(s, 'vs') + g(p(f'M{x} {y} l-9 -5 v11Z M{x} {y} l9 -5 v11Z', GOLD) + c(x, y, 3.6, ORANGE), 'vs')
    s = braid(-1) + braid(1)
    s += g(p(sheet(cx, 22, 72, 108, 3, 9), 'url(#b)') + hem(cx, 98, 62, 5, '#ffe08a', ORANGE), 'v')
    s += g(p(f'M{cx - 37} 58 C{cx - 40} 14 {cx + 40} 14 {cx + 37} 58 C{cx + 26} 50 {cx + 12} 44 {cx} 32 C{cx - 12} 44 {cx - 26} 50 {cx - 37} 58Z', 'url(#h)'), 'vs')
    s += ln(f'M{cx} 20 V34', '#ff9ec0', 2.5) + gloss(cx - 18, 32, 10, 4, -30, .45)
    s += g(flower(cx - 37, 42, 10, SAFF) + flower(cx + 37, 42, 10, SAFF), 'vs')
    s += c(cx, 47, 3, ORANGE)
    if hit: s += ouch(cx, 68, 16, 10) + oof(cx, 88, 7)
    else:
        s += eyes(cx, 68, 16, 10.5) + ln(f'M{cx - 27} 62 l-6 -5 M{cx + 27} 62 l6 -5', INK, 3)
        s += grin(cx, 83, 9, 10, 0)
    s += blush(cx, 82, 26, 7, '#e0246e', .5)
    return W, H, s, d


def pot(cx, y, w, h):
    """陶罐（罐口朝下扣在头上）。"""
    a = w / 2
    s = p(f'M{cx} {y} C{cx - a * 1.05} {y} {cx - a * 1.42} {y + h * .74} {cx - a * .6} {y + h * .86} H{cx + a * .6} C{cx + a * 1.42} {y + h * .74} {cx + a * 1.05} {y} {cx} {y}Z', 'url(#pot)', filter='url(#grain)')
    s = g(s, 'vw') + g(rr(cx - a * .84, y + h * .84, a * 1.68, h * .16, h * .08, '#e07a4a'), 'vw')
    yy = y + h * .42
    s += ln(f'M{cx - a * 1.0} {yy - 9} Q{cx} {yy + 1} {cx + a * 1.0} {yy - 9} M{cx - a * 1.0} {yy + 12} Q{cx} {yy + 23} {cx + a * 1.0} {yy + 12}', '#fff1d6', 2.6)
    for i in range(-3, 4):
        x = cx + i * a * .29; q = yy + 7 - abs(i) * 1.3
        s += p(f'M{x} {q - 5} l5 5 -5 5 -5 -5Z', '#fff1d6') + c(x, q, 1.5, '#b2452b')
    s += gloss(cx - a * .55, y + h * .22, a * .3, h * .08, -30, .55)
    return s


POT = lg('pot', '#f0935a', '#cf5a35', '#8c2f3a')


def matka(hit):
    W, H = 142, 158; cx = 71
    d = POT + lg('b', '#c9fff0', '#5fd6c4', '#2a7f9e')
    s = g(e(26, 112, 11, 9, '#8fe9d8', 40) + e(116, 112, 11, 9, '#58c5c0', -40), 'vs')
    s += g(p(sheet(cx, 42, 84, 104), 'url(#b)'), 'v')
    s += pot(cx, 8, 94, 70)
    s += e(cx, 83, 34, 8, '#1f3f6e', opacity=.35)
    if hit: s += ouch(cx, 93, 17, 9.5) + oof(cx, 112, 6)
    else: s += eyes(cx, 93, 17, 10.5) + ln(f'M{cx - 8} 111 q8 6 16 0', INK, 3)
    s += blush(cx, 106, 29, 7)
    return W, H, s, d


def matka_bare(hit):
    W, H = 142, 158; cx = 71
    d = lg('b', '#c9fff0', '#5fd6c4', '#2a7f9e')
    s = g(e(26, 104, 11, 9, '#8fe9d8', 40) + e(116, 104, 11, 9, '#58c5c0', -40), 'vs')
    s += g(c(cx + 14, 38, 13, '#ff9fb4'), 'vs') + g(p(sheet(cx, 38, 84, 108), 'url(#b)') + hem(cx, 118, 74, 5, '#d8fff4', TEAL), 'v')
    s += g(p('M78 26 l14 5 -3 7 -14 -5Z M92 22 l5 1 -7 21 -5 -2Z', '#ffe3b8'), 'vs')
    s += gloss(48, 60, 12, 6)
    s += (ouch(cx, 82, 17, 10) + oof(cx, 102, 7)) if hit else (eyes(cx, 82, 17, 10.5, lid=0) + ln(f'M{cx - 27} 66 l14 5 M{cx + 27} 66 l-14 5', INK, 3.4) + ln(f'M{cx - 8} 103 q8 -7 16 0', INK, 3))
    s += blush(cx, 96, 30, 7)
    return W, H, s, d


def lamboo(hit):
    W, H = 136, 232; cx = 66
    d = lg('b', '#c3d6ff', '#7f97f2', '#4a3fa6') + lg('cap', '#ffb35c', '#e0572f', '#8f2a55')
    s = g(ln(f'M{cx - 30} 112 C{cx - 62} 130 {cx - 50} 168 {cx - 46} 180', '#8ea3f5', 13) + c(cx - 46, 182, 10, '#a9bbfb')
          + ln(f'M{cx + 30} 112 C{cx + 62} 130 {cx + 52} 168 {cx + 48} 180', '#6b7de0', 13) + c(cx + 48, 182, 10, '#8294ec'), 'vs')
    s += g(p(sheet(cx, 46, 66, 172, 3, 9), 'url(#b)') + ''.join(ln(f'M{cx - 30 - i} {150 + i * 18} Q{cx} {158 + i * 18} {cx + 30 + i} {150 + i * 18}', '#dbe5ff', 2, opacity=.6) for i in range(3)), 'v')
    # 睡帽
    s += g(p(f'M{cx - 34} 70 C{cx - 34} 30 {cx - 8} 14 {cx + 22} 12 C{cx + 48} 14 {cx + 54} 34 {cx + 52} 50 C{cx + 44} 36 {cx + 36} 36 {cx + 32} 40 C{cx + 34} 50 {cx + 34} 60 {cx + 34} 70 Q{cx} 60 {cx - 34} 70Z', 'url(#cap)'), 'vw')
    s += ln(f'M{cx - 24} 44 Q{cx} 34 {cx + 26} 46 M{cx - 8} 25 Q{cx + 12} 22 {cx + 36} 32', '#ffe08a', 4)
    s += g(p(f'M{cx - 38} 66 Q{cx} 54 {cx + 38} 66 V77 Q{cx} 66 {cx - 38} 77Z', '#fff0cf') + c(cx + 53, 54, 9, '#fff0cf'), 'vs')
    lib.lid_col[0] = '#97abf6'
    if hit: s += ouch(cx, 96, 15, 10) + oof(cx, 122, 9)
    else: s += eyes(cx, 96, 15, 11, white=True, look=(0, .3), lid=.42) + ln(f'M{cx - 27} 91 H{cx - 3} M{cx + 3} 91 H{cx + 27}', '#3b3a92', 2.5) + e(cx, 122, 8, 10, '#3d1c5c') + e(cx, 128, 5, 4, '#ff7d9d')
    s += blush(cx, 112, 24, 6, '#ff6f9c', .5) + gloss(cx - 20, 140, 5, 18, 8, .35)
    return W, H, s, d


def jhaadu(hit):
    W, H = 214, 156
    d = lg('b', '#d8ffb8', '#7ed06a', '#2f7d78') + lg('dup', '#ff8fb8', '#d8377f', '#7a2a7d') + lg('st', '#ffe08a', '#e3a03a', '#9a5a3a')
    # 扫帚：右边是穗（尾），往左飞
    s = g(ln('M10 116 L140 110', '#b06a3a', 8), 'vw')
    s += g(p('M136 98 C160 92 186 88 206 84 C202 104 204 122 208 138 C182 134 158 128 136 122Z', 'url(#st)'), 'vw')
    s += ln('M146 104 L198 94 M146 109 L200 108 M146 114 L200 124 M146 118 L190 130', '#a8642e', 2.2) + ln('M145 99 V121 M151 98 V122', ROSE, 4)
    # 飘起的披巾
    s += g(p('M96 34 C130 18 150 40 182 26 C176 44 188 52 196 62 C166 70 146 56 112 72Z', 'url(#dup)'), 'v') + ''.join(c(x, y, 2.6, GOLD) for x, y in [(128, 40), (146, 48), (164, 42), (176, 54), (140, 58)])
    s += g(p('M46 62 C46 20 112 18 114 60 C116 88 130 108 138 122 C120 130 112 118 100 128 C90 136 80 124 70 128 C56 130 50 108 46 62Z', 'url(#b)'), 'v')
    s += g(p('M42 62 C36 14 118 4 120 58 C122 74 116 78 112 82 C112 58 104 44 84 38 C64 42 50 48 42 62Z', 'url(#dup)'), 'v') + ln('M46 57 C54 44 68 38 84 35 C104 40 114 54 115 74', GOLD, 3.2)
    s += p('M57 38 q-5 -18 6 -26 q3 8 0 12 q8 -4 10 -12 q8 10 -2 20Z', '#3a2468')
    s += g(e(56, 108, 11, 8, '#a5e58a', -10) + e(100, 110, 11, 8, '#7ed06a', 8), 'vs')
    if hit: s += ouch(74, 66, 15, 9) + oof(72, 88, 7)
    else: s += eyes(74, 66, 15, 10, white=True, look=(-.25, .1), iris='#d8377f') + ln('M52 53 l15 5 M96 53 l-14 5', '#2b1c57', 3.6) + grin(72, 82, 14, 12, 1)
    s += blush(74, 80, 27, 6) + e(74, 78, 4.5, 3.4, '#4fae63')
    return W, H, s, d


def gubbara(hit):
    W, H = 172, 178; cx = 86
    d = rg('b', '#ffe6a3', '#ffa644', '#d9532f', '#8a2f5e', r=.85)
    s = g(ln(f'M{cx} 152 q-9 7 0 11 q8 4 0 10', '#ffe3b8', 3.5), 'ink1')
    s += g(e(16, 92, 12, 9, '#ffb75c', 30) + e(156, 92, 12, 9, '#e0693a', -30), 'vs')
    s += g(p(f'M{cx - 12} 154 L{cx} 140 L{cx + 12} 154 Z', '#d9532f'), 'vs')
    s += g(p(f'M{cx} 14 C{cx + 48} 14 {cx + 72} 50 {cx + 68} 88 C{cx + 64} 126 {cx + 32} 146 {cx} 147 C{cx - 32} 146 {cx - 64} 126 {cx - 68} 88 C{cx - 72} 50 {cx - 48} 14 {cx} 14Z', 'url(#b)'), 'v')
    s += g(p('M118 34 l22 8 -6 21 -22 -7Z', '#6bd0c8') + ln('M120 40 l-6 -2 M136 46 l6 1 M129 61 l-1 6 M114 54 l-5 2', '#fff1d6', 2.5), 'vs') + c(127, 48, 3, '#fff') + c(121, 45, 2, '#fff') + c(131, 55, 2, '#fff')
    s += gloss(50, 40, 19, 10, -38, .75) + gloss(33, 62, 5, 8, 15, .5)
    s += ''.join(paisley(x, y, 1.0, r_, '#ffd98a', '#c8452f') for x, y, r_ in [(42, 122, 25), (64, 133, 10), (108, 133, -10), (130, 122, -25)])
    if hit: s += ouch(cx, 76, 24, 12) + oof(cx, 104, 11)
    else: s += eyes(cx, 76, 23, 12) + grin(cx, 95, 15, 16, 2)
    s += blush(cx, 95, 44, 11, '#e0246e', .5)
    return W, H, s, d


def lalten(hit):
    W, H = 168, 168; cx = 70
    d = lg('b', '#a681e8', '#6b3fb5', '#33246e') + rg('gl', ('#fff7b8', 1), ('#ffc93c', .8), ('#ff9f1c', 0), cx=.5, cy=.5, r=.5) + rg('in', '#2a1a55', '#1a1440') + lg('br', '#fff0a8', '#e8a72e', '#93561f')
    s = g(p(sheet(cx, 12, 98, 140, 4, 9), 'url(#b)'), 'v')
    s += ln(f'M{cx - 44} 118 Q{cx} 130 {cx + 44} 118', GOLD, 3.4) + ''.join(poly(star(cx + x, 129 - abs(x) * .06, 5, 2.2, 4), GOLD) for x in (-36, -18, 0, 18, 36))
    s += ln(f'M{cx - 34} 66 C{cx - 36} 28 {cx + 36} 28 {cx + 34} 66', GOLD, 3.4)
    s += g(e(cx, 66, 31, 31, 'url(#in)'), 'vs')
    if hit: s += ouch(cx, 64, 13, 9, '#ffe27a') + e(cx, 82, 5, 7, '#ffe27a')
    else:
        for sx in (-1, 1): s += e(cx + sx * 13, 64, 8.5, 10.5, '#ffe27a') + e(cx + sx * 13 + 2, 66, 3.6, 5, '#5a3510') + c(cx + sx * 13 - 2, 60, 2.4, '#fff')
        s += ln(f'M{cx - 7} 82 q7 6 14 0', '#ffe27a', 3)
    s += gloss(cx - 28, 30, 11, 5, -35, .45)
    # 提灯
    under.append(c(130, 104, 38, 'url(#gl)'))
    s += g(ln('M100 84 C110 74 120 70 130 72', '#7a4cc4', 13) + c(130, 73, 8.5, '#a681e8'), 'vs')
    s += g(ln('M116 92 C116 70 144 70 144 92', '#e8a72e', 4) + rr(116, 88, 28, 9, 4, 'url(#br)') + p('M118 97 H142 L146 124 H114Z', '#fff3a8') + rr(112, 122, 36, 10, 4, 'url(#br)'), 'vw')
    s += p('M130 101 q9 11 0 20 q-9 -9 0 -20Z', '#ff8a1c') + p('M130 109 q4 6 0 11 q-4 -5 0 -11Z', '#fffbe0') + ln('M122 98 L120 122 M138 98 L140 122', '#a8641f', 2)
    return W, H, s, d


def thooki(hit):
    W, H = 150, 144; cx = 75
    d = rg('b', '#f0ffa8', '#a8dc3f', '#4d9a4a', '#2a5a72', r=.85) + rg('bub', ('#ffffff', .9), ('#c8ff8a', .55), ('#7ae04a', .75), cx=.35, cy=.3)
    s = g(e(14, 88, 11, 9, '#c4ea62', 30) + e(136, 88, 11, 9, '#7fc04a', -30), 'vs')
    s += g(c(cx - 27, 32, 19, '#b9e552') + c(cx + 27, 32, 19, '#98d040') + p(f'M{cx} 24 C{cx + 44} 24 {cx + 62} 58 {cx + 56} 92 C{cx + 60} 112 {cx + 50} 126 {cx + 40} 118 C{cx + 28} 110 {cx + 22} 134 {cx + 6} 124 C{cx - 6} 116 {cx - 14} 134 {cx - 28} 124 C{cx - 38} 116 {cx - 56} 122 {cx - 56} 92 C{cx - 62} 58 {cx - 44} 24 {cx} 24Z', 'url(#b)'), 'v')
    s += ''.join(e(x, y, r_, r_ * .8, '#4d9a4a', opacity=.55) for x, y, r_ in [(34, 64, 5), (42, 56, 3), (114, 62, 5), (106, 54, 3), (75, 40, 4)])
    s += g(e(cx - 40, 90, 17, 15, '#ffc0b0', opacity=.75) + e(cx + 40, 90, 17, 15, '#ff9f98', opacity=.75), 'b2')
    if hit: s += ouch(cx, 32, 27, 10) + oof(cx, 88, 12)
    else:
        s += eyes(cx, 31, 27, 13, white=True, look=(.05, .25), iris='#e8672c')
        s += g(e(cx, 90, 15, 13, '#ff8a72'), 'vs') + e(cx, 91, 8, 7, '#4a1540')
        s += c(cx + 4, 104, 15, 'url(#bub)') + ln(f'M{cx - 5} 99 q3 -6 9 -6', '#fff', 3)
    s += gloss(46, 56, 10, 5, -40, .5)
    return W, H, s, d


def ullu(hit):
    W, H = 150, 112; cx = 75
    d = lg('b', '#fff0cf', '#d9a878', '#7a4a7c') + lg('w', '#e8b98a', '#a8688a', '#4d3580')
    s = ''
    for sx in (-1, 1):
        s += g(p(f'M{cx + sx * 22} 52 C{cx + sx * 40} 26 {cx + sx * 58} 22 {cx + sx * 68} 26 C{cx + sx * 64} 36 {cx + sx * 68} 42 {cx + sx * 62} 48 C{cx + sx * 60} 56 {cx + sx * 56} 60 {cx + sx * 50} 60 C{cx + sx * 46} 70 {cx + sx * 34} 74 {cx + sx * 22} 72Z', 'url(#w)'), 'v')
        s += ln(f'M{cx + sx * 34} 52 Q{cx + sx * 48} 40 {cx + sx * 60} 34 M{cx + sx * 34} 62 Q{cx + sx * 46} 54 {cx + sx * 56} 50', '#f7d9b0', 2.4)
    s += g(p(f'M{cx - 30} 18 Q{cx - 18} 22 {cx - 10} 26 Q{cx} 23 {cx + 10} 26 Q{cx + 18} 22 {cx + 30} 18 C{cx + 34} 34 {cx + 35} 56 {cx + 28} 76 C{cx + 22} 92 {cx + 10} 88 {cx} 100 C{cx - 10} 88 {cx - 22} 92 {cx - 28} 76 C{cx - 35} 56 {cx - 34} 34 {cx - 30} 18Z', 'url(#b)'), 'v')
    s += ''.join(p(f'M{x} {y} q5 6 10 0', 'none', stroke='#a3627e', stroke_width=2.4, stroke_linecap='round') for x, y in [(cx - 15, 72), (cx - 5, 72), (cx + 5, 72), (cx - 10, 80), (cx, 80)])
    s += g(c(cx - 14, 46, 16, '#fff6dd') + c(cx + 14, 46, 16, '#ffe9c4'), 'vs')
    if hit: s += ouch(cx, 46, 14, 9)
    else: s += ''.join(c(cx + sx * 13, 47, 11, '#ffb71c') + c(cx + sx * 12, 48, 7, INK) + c(cx + sx * 12 - 3, 44, 3, '#fff') for sx in (-1, 1))
    s += g(p(f'M{cx - 5} 55 H{cx + 5} L{cx} 66Z', SAFF), 'vs')
    return W, H, s, d


# ─────────────────────────── Boss（约 340px，画面半径约 130）
def imli(hit):
    W, H = 360, 372; cx = 180
    d = lg('b', '#d9935a', '#99573f', '#4a2a58') + lg('lf', '#b8ea6a', '#4fae52', '#1f5f6e') + lg('pod', '#d98a4a', '#8a4632', '#4d2348')
    s = ''
    # 根须脚
    s += g(p(f'M{cx - 70} 288 C{cx - 110} 310 {cx - 122} 344 {cx - 136} 352 C{cx - 104} 360 {cx - 78} 350 {cx - 62} 332 C{cx - 58} 350 {cx - 48} 362 {cx - 34} 364 C{cx - 30} 348 {cx - 14} 340 {cx} 340 C{cx + 14} 340 {cx + 30} 348 {cx + 34} 364 C{cx + 48} 362 {cx + 58} 350 {cx + 62} 332 C{cx + 78} 350 {cx + 104} 360 {cx + 136} 352 C{cx + 122} 344 {cx + 110} 310 {cx + 70} 288Z', 'url(#b)'), 'vw')
    # 树枝手
    for sx in (-1, 1):
        s += g(ln(f'M{cx + sx * 66} 228 C{cx + sx * 110} 226 {cx + sx * 130} 212 {cx + sx * 146} 186', '#8a5040' if sx > 0 else '#a8674a', 24)
               + ln(f'M{cx + sx * 146} 188 l{sx * 4} -30 M{cx + sx * 146} 188 l{sx * 24} -16 M{cx + sx * 144} 192 l{sx * -14} -24', '#8a5040' if sx > 0 else '#a8674a', 11), 'vw')
        s += g(p(f'M{cx + sx * 118} 212 q{sx * 6} 20 {sx * 26} 20 q{sx * -2} -20 {sx * -26} -20Z', '#7ccf55'), 'vs')
    # 树干身体
    s += g(p(f'M{cx - 78} 140 C{cx - 92} 200 {cx - 90} 262 {cx - 84} 312 C{cx - 50} 334 {cx + 50} 334 {cx + 84} 312 C{cx + 90} 262 {cx + 92} 200 {cx + 78} 140Z', 'url(#b)', filter='url(#grain)'), 'vw')
    s += ln(f'M{cx - 66} 270 q8 30 2 48 M{cx - 40} 296 q4 16 0 28 M{cx + 62} 262 q-6 30 2 52 M{cx + 38} 298 q-4 14 2 26 M{cx - 72} 178 q8 14 4 30 M{cx + 70} 176 q-6 16 -2 30', '#5a2f4e', 3.5, opacity=.75)
    s += ln(f'M{cx + 50} 288 a10 10 0 1 1 -1 -1 M{cx + 45} 288 a5 5 0 1 1 -1 -1', '#5a2f4e', 3)
    # 树冠
    rnd = random.Random(3)
    blobs = [(cx, 78, 74), (cx - 72, 98, 54), (cx + 72, 98, 54), (cx - 116, 130, 34), (cx + 116, 130, 34), (cx - 40, 54, 44), (cx + 44, 52, 46)]
    s += g(''.join(c(x, y, r_, 'url(#lf)') for x, y, r_ in blobs[3:5]), 'v') + g(''.join(c(x, y, r_, 'url(#lf)') for x, y, r_ in blobs[1:3]), 'v') + g(''.join(c(x, y, r_, 'url(#lf)') for x, y, r_ in [blobs[0]] + blobs[5:]), 'v')
    for _ in range(46):
        x = cx + rnd.uniform(-112, 112); y = 36 + abs(x - cx) * .5 + rnd.uniform(0, 80)
        s += e(x, y, 9, 4, rnd.choice(['#d6f58a', '#8fd65a', '#3a8f58']), rnd.uniform(-70, 70), opacity=.85)
    # 罗望子荚
    for x, y, r_ in [(cx - 120, 158, 12), (cx - 84, 142, -8), (cx + 92, 144, 10), (cx + 126, 158, -12)]:
        s += f'<g transform="rotate({r_} {x} {y})">' + ln(f'M{x} {y - 10} v10', '#3a8f58', 4) + g(p(f'M{x - 7} {y} C{x - 12} {y + 14} {x - 4} {y + 22} {x - 8} {y + 36} C{x - 4} {y + 50} {x + 10} {y + 48} {x + 9} {y + 36} C{x + 14} {y + 24} {x + 5} {y + 18} {x + 9} {y}Z', 'url(#pod)'), 'vs') + '</g>'
    # 脸
    s += e(cx - 36, 200, 30, 27, '#4a2348', opacity=.55) + e(cx + 36, 200, 30, 27, '#4a2348', opacity=.55)
    if hit: s += ouch(cx, 200, 36, 19, '#ffe98a', 8) + oof(cx, 256, 20)
    else:
        s += eyes(cx, 200, 36, 22, white=True, look=(0, .15), iris='#f08a1c')
        s += g(p(f'M{cx - 72} 170 Q{cx - 36} 158 {cx - 10} 186 Q{cx - 38} 174 {cx - 68} 184Z M{cx + 72} 170 Q{cx + 36} 158 {cx + 10} 186 Q{cx + 38} 174 {cx + 68} 184Z', '#5fbf52'), 'vs')
        s += p(f'M{cx - 44} 246 Q{cx} 262 {cx + 44} 246 Q{cx + 34} 292 {cx} 292 Q{cx - 34} 292 {cx - 44} 246Z', '#3a1238') + e(cx, 284, 22, 9, '#ff7d9d')
        s += p(f'M{cx - 30} 250 l14 4 -8 15Z M{cx + 30} 250 l-14 4 8 15Z', '#fff8e0')
    s += g(e(cx, 226, 14, 10, '#c97a4e'), 'vw') + blush(cx, 236, 62, 13, '#ff6a5c', .45)
    s += g(flower(cx - 58, 60, 15, '#ff7fb0') + flower(cx + 62, 42, 13, GOLD) + flower(cx + 14, 104, 12, '#ff7fb0'), 'vs')
    s += gloss(cx - 34, 32, 24, 9, -20, .4)
    return W, H, s, d


def nani(hit):
    W, H = 360, 372; cx = 172
    d = lg('b', '#fdeaff', '#d7b6f0', '#8a62c8') + lg('sa', '#f2577a', '#b3214f', '#56195c') + lg('hr', '#ffffff', '#cfd3ea', '#8a86bd') + lg('wd', '#ffd08a', '#c97a3a', '#7a3a3a')
    # 裙摆（无脚，飘着）
    s = g(p(f'M{cx - 80} 200 C{cx - 124} 250 {cx - 126} 300 {cx - 132} 328 C{cx - 112} 352 {cx - 96} 330 {cx - 80} 342 C{cx - 62} 362 {cx - 46} 338 {cx - 28} 350 C{cx - 8} 366 {cx + 8} 340 {cx + 28} 350 C{cx + 46} 362 {cx + 64} 336 {cx + 82} 342 C{cx + 100} 350 {cx + 116} 340 {cx + 130} 326 C{cx + 126} 296 {cx + 122} 250 {cx + 80} 200Z', 'url(#sa)'), 'v')
    s += ln(f'M{cx - 126} 310 Q{cx - 60} 330 {cx} 328 T{cx + 126} 308', GOLD, 8) + ln(f'M{cx - 126} 296 Q{cx - 60} 316 {cx} 314 T{cx + 125} 294', '#ffe39a', 3)
    for i, (x, y) in enumerate([(-90, 278), (-54, 290), (-18, 296), (20, 296), (58, 290), (92, 276), (-72, 250), (-36, 262), (2, 266), (40, 262), (76, 248)]): s += paisley(cx + x, y, 1.25, i * 40, '#ffc05c', '#7a1a4c')
    # 左手叉腰
    s += g(ln(f'M{cx - 72} 216 C{cx - 126} 222 {cx - 126} 262 {cx - 88} 262', '#e5c8f7', 24) + c(cx - 88, 262, 15, '#eed9fb'), 'v')
    s += g(ln(f'M{cx - 118} 238 l14 -10 M{cx - 122} 246 l16 -4', GOLD, 6), 'vs')
    # 斜披的沙丽
    s += g(p(f'M{cx - 70} 176 C{cx - 40} 160 {cx + 40} 160 {cx + 74} 178 C{cx + 88} 210 {cx + 86} 236 {cx + 82} 256 C{cx + 30} 276 {cx - 40} 274 {cx - 84} 252 C{cx - 86} 226 {cx - 84} 200 {cx - 70} 176Z', '#28a99c'), 'v')
    s += g(p(f'M{cx - 76} 170 C{cx - 40} 160 {cx + 10} 190 {cx + 86} 246 L{cx + 80} 272 C{cx + 10} 268 {cx - 60} 240 {cx - 86} 206Z', 'url(#sa)'), 'v') + ln(f'M{cx - 74} 178 C{cx - 30} 176 {cx + 20} 206 {cx + 84} 252', GOLD, 5)
    # 头
    s += g(c(cx + 10, 30, 27, 'url(#hr)'), 'v') + ln(f'M{cx - 6} 28 q14 -14 30 0 M{cx - 4} 38 q14 -12 28 0', '#9b96cc', 3) + g(flower(cx + 34, 44, 13, '#ff7fb0'), 'vs')
    s += g(p(f'M{cx - 84} 120 C{cx - 88} 62 {cx - 46} 38 {cx} 38 C{cx + 46} 38 {cx + 88} 62 {cx + 84} 120 C{cx + 80} 166 {cx + 40} 184 {cx} 184 C{cx - 40} 184 {cx - 80} 166 {cx - 84} 120Z', 'url(#b)'), 'v')
    s += g(p(f'M{cx - 86} 124 C{cx - 96} 54 {cx - 40} 34 {cx} 34 C{cx + 40} 34 {cx + 96} 54 {cx + 86} 124 C{cx + 76} 92 {cx + 48} 76 {cx} 58 C{cx - 48} 76 {cx - 76} 92 {cx - 86} 124Z', 'url(#hr)'), 'v') + ln(f'M{cx - 72} 88 Q{cx - 50} 62 {cx - 8} 48 M{cx + 72} 88 Q{cx + 50} 62 {cx + 8} 48', '#a7a3d2', 3)
    # 脸
    if hit: s += ouch(cx, 116, 32, 16, INK, 7) + oof(cx, 158, 13)
    else:
        s += eyes(cx, 116, 32, 15, white=True, look=(0, .2), iris='#7a3fb0')
        s += ln(f'M{cx - 54} 86 L{cx - 16} 98 M{cx + 54} 86 L{cx + 16} 98', '#8a86bd', 7)
        s += grin(cx, 150, 24, 17, 1)
    s += g(ln(f'M{cx - 10} 114 Q{cx} 108 {cx + 10} 114', '#f0b02e', 5) + ''.join(c(cx + sx * 33, 116, 25, 'none', stroke='#f0b02e', stroke_width=6) for sx in (-1, 1)), 'ink1')
    s += ln(f'M{cx - 48} 108 q6 -10 14 -10 M{cx + 18} 108 q6 -10 14 -10', '#fff', 4, opacity=.85)
    s += g(e(cx, 136, 10, 8, '#dfc0f5'), 'vs') + blush(cx, 144, 56, 13) + c(cx, 78, 6, ORANGE)
    s += ln(f'M{cx - 62} 140 q6 8 2 14 M{cx + 62} 140 q-6 8 -2 14', '#9a72cc', 3)
    s += g(c(cx - 86, 134, 8, GOLD) + c(cx + 86, 134, 8, GOLD), 'vs')
    # 右手举擀面杖
    s += g(ln(f'M{cx + 74} 214 C{cx + 118} 222 {cx + 140} 196 {cx + 138} 160', '#cba6ec', 24), 'v')
    s += f'<g transform="rotate(24 {cx + 138} 130)">' + g(rr(cx + 131, 26, 14, 200, 7, '#9a5530') + rr(cx + 118, 52, 40, 92, 16, 'url(#wd)'), 'vw') + ln(f'M{cx + 127} 66 v62 M{cx + 137} 62 v30', '#ffe8b8', 4, opacity=.7) + '</g>'
    s += g(c(cx + 132, 160, 16, '#e2c4f6'), 'vs') + g(ln(f'M{cx + 122} 188 l24 8 M{cx + 116} 198 l22 9', GOLD, 6), 'vs')
    return W, H, s, d


def pehelwan(hit):
    W, H = 392, 344; cx = 196
    d = lg('b', '#ffcf9a', '#ec7f5a', '#7d3480') + lg('lg', '#ff5d6c', '#c02450', '#5c1a5a') + lg('w', '#d9935a', '#8f4c3c', '#4a2550')
    s = ''
    # 两臂举木槌（mugdar）
    for sx in (-1, 1):
        x = cx + sx * 158
        s += g(rr(x - 7, 120, 14, 70, 6, '#b06a3a') + p(f'M{x - 16} 128 C{x - 30} 80 {x - 28} 26 {x} 24 C{x + 28} 26 {x + 30} 80 {x + 16} 128Z', 'url(#w)'), 'vw') + ln(f'M{x - 22} 70 Q{x} 78 {x + 22} 70 M{x - 23} 84 Q{x} 92 {x + 23} 84', GOLD, 5) + gloss(x - 9, 46, 5, 13, 12, .5)
    # 下半身鬼尾
    s += g(p(f'M{cx - 74} 230 C{cx - 84} 276 {cx - 64} 304 {cx - 84} 324 C{cx - 56} 334 {cx - 46} 312 {cx - 28} 322 C{cx - 10} 336 {cx + 8} 312 {cx + 26} 322 C{cx + 46} 334 {cx + 56} 312 {cx + 84} 324 C{cx + 64} 304 {cx + 84} 276 {cx + 74} 230Z', 'url(#b)'), 'v')
    # 手臂
    for sx in (-1, 1):
        s += g(c(cx + sx * 100, 176, 40, '#f29a6c' if sx < 0 else '#d96f62') + ln(f'M{cx + sx * 112} 190 C{cx + sx * 158} 216 {cx + sx * 164} 190 {cx + sx * 158} 172', '#f29a6c' if sx < 0 else '#d96f62', 40), 'v') + g(c(cx + sx * 158, 160, 22, '#ffb98a' if sx < 0 else '#e8866a'), 'v')
        s += ln(f'M{cx + sx * 146} 154 h{sx * 22} M{cx + sx * 146} 163 h{sx * 22}', '#9a3f5e', 2.6) + g(ln(f'M{cx + sx * 118} 170 l{sx * -4} 34', GOLD, 8), 'vs')
    # 躯干
    s += g(p(f'M{cx - 106} 168 C{cx - 104} 130 {cx - 50} 126 {cx} 128 C{cx + 50} 126 {cx + 104} 130 {cx + 106} 168 C{cx + 108} 210 {cx + 80} 240 {cx + 72} 262 C{cx + 30} 276 {cx - 30} 276 {cx - 72} 262 C{cx - 80} 240 {cx - 108} 210 {cx - 106} 168Z', 'url(#b)'), 'v')
    s += ln(f'M{cx} 178 V196 M{cx - 60} 196 Q{cx - 30} 212 {cx} 198 Q{cx + 30} 212 {cx + 60} 196', '#a8446a', 4, opacity=.8) + c(cx, 226, 5, '#a8446a')
    s += g(p(f'M{cx - 76} 240 Q{cx} 260 {cx + 76} 240 L{cx + 70} 268 Q{cx + 34} 280 {cx + 20} 282 L{cx} 312 L{cx - 20} 282 Q{cx - 34} 280 {cx - 70} 268Z', 'url(#lg)'), 'v') + ln(f'M{cx - 74} 247 Q{cx} 267 {cx + 74} 247', GOLD, 5) + flower(cx, 278, 9, GOLD)
    # 护身绳 + 金牌
    s += ln(f'M{cx - 54} 142 Q{cx} 206 {cx + 54} 142', '#c02450', 6) + g(c(cx, 176, 18, GOLD), 'vw') + poly(star(cx, 176, 10, 4.5), '#c9771f')
    # 头
    s += g(p(f'M{cx - 62} 88 C{cx - 66} 44 {cx - 34} 22 {cx} 22 C{cx + 34} 22 {cx + 66} 44 {cx + 62} 88 C{cx + 60} 128 {cx + 32} 146 {cx} 146 C{cx - 32} 146 {cx - 60} 128 {cx - 62} 88Z', 'url(#b)'), 'v')
    s += g(p(f'M{cx - 62} 74 C{cx - 62} 34 {cx - 34} 14 {cx} 14 C{cx + 34} 14 {cx + 62} 34 {cx + 62} 74 C{cx + 34} 54 {cx - 34} 54 {cx - 62} 74Z', '#3a2468') + c(cx, 14, 13, '#3a2468'), 'v') + ln(f'M{cx - 40} 40 Q{cx - 24} 26 {cx - 4} 24', '#8f7ad0', 4)
    s += g(p(f'M{cx - 64} 66 Q{cx} 44 {cx + 64} 66 V80 Q{cx} 58 {cx - 64} 80Z', 'url(#lg)'), 'vs')
    if hit: s += ouch(cx, 92, 25, 13, INK, 6) + oof(cx, 128, 11)
    else:
        s += eyes(cx, 92, 25, 13, white=True, look=(0, .15), iris='#a8331f') + ln(f'M{cx - 46} 76 L{cx - 12} 86 M{cx + 46} 76 L{cx + 12} 86', '#3a2468', 8)
        s += p(f'M{cx - 18} 124 Q{cx} 118 {cx + 18} 124 Q{cx + 12} 138 {cx} 138 Q{cx - 12} 138 {cx - 18} 124Z', '#4a1540') + p(f'M{cx - 12} 124 h7 l-3 7Z M{cx + 12} 124 h-7 l3 7Z', '#fff')
    s += g(p(f'M{cx} 114 C{cx - 14} 106 {cx - 30} 108 {cx - 42} 116 C{cx - 52} 122 {cx - 62} 114 {cx - 58} 104 C{cx - 72} 116 {cx - 62} 134 {cx - 44} 132 C{cx - 24} 132 {cx - 12} 126 {cx} 120 C{cx + 12} 126 {cx + 24} 132 {cx + 44} 132 C{cx + 62} 134 {cx + 72} 116 {cx + 58} 104 C{cx + 62} 114 {cx + 52} 122 {cx + 42} 116 C{cx + 30} 108 {cx + 14} 106 {cx} 114Z', '#3a2468'), 'vs')
    s += g(e(cx, 107, 10, 8, '#ff9f72'), 'vs') + blush(cx, 108, 46, 9, '#ff3f5f', .45)
    s += gloss(cx - 74, 156, 15, 8, -30, .5)
    return W, H, s, d


def raja(hit):
    W, H = 344, 380; cx = 172
    d = lg('b', '#e6fbff', '#8fd3f5', '#4a62c0') + lg('cp', '#8c4fd0', '#4f2596', '#26164f') + lg('au', '#fff2a8', '#ffc93c', '#c9771f') + lg('sh', '#fff4dc', '#f0c58a', '#a3627e')
    # 披风
    s = g(p(f'M{cx - 70} 176 C{cx - 130} 206 {cx - 140} 290 {cx - 152} 344 C{cx - 120} 366 {cx - 104} 340 {cx - 80} 356 C{cx - 40} 372 {cx + 40} 372 {cx + 80} 356 C{cx + 104} 340 {cx + 120} 366 {cx + 152} 344 C{cx + 140} 290 {cx + 130} 206 {cx + 70} 176Z', 'url(#cp)'), 'v')
    s += ln(f'M{cx - 66} 184 C{cx - 120} 216 {cx - 130} 290 {cx - 142} 338 M{cx + 66} 184 C{cx + 120} 216 {cx + 130} 290 {cx + 142} 338', GOLD, 6)
    s += ''.join(poly(star(cx + x, y, 8, 3, 4), GOLD) for x, y in [(-112, 262), (-116, 306), (112, 262), (116, 306)])
    # 身体（礼服）
    s += g(p(sheet(cx, 150, 150, 206, 4, 12, 0, .8), 'url(#b)'), 'v')
    s += g(p(f'M{cx - 62} 182 C{cx - 78} 220 {cx - 74} 262 {cx - 72} 296 Q{cx} 314 {cx + 72} 296 C{cx + 74} 262 {cx + 78} 220 {cx + 62} 182 Q{cx} 212 {cx - 62} 182Z', 'url(#sh)'), 'v')
    s += ln(f'M{cx} 206 V304', '#c9771f', 4) + ''.join(g(c(cx, y, 6, ROSE), 'vs') for y in (222, 246, 270)) + ln(f'M{cx - 71} 284 Q{cx} 302 {cx + 71} 284', GOLD, 6)
    s += ''.join(paisley(cx + sx * x, y, 1.3, sx * r_, '#e59a5c', '#a3305c') for sx in (-1, 1) for x, y, r_ in [(28, 236, 20), (50, 258, 30), (28, 270, 10), (46, 220, 40)])
    # 珠链
    for i in range(13):
        t = i / 12; x = cx - 52 + 104 * t; y = 186 + 46 * 4 * t * (1 - t) * .8
        s += g(c(x, y, 6, '#fff8ea'), 'vs')
    s += g(p(f'M{cx} 216 l12 12 -12 14 -12 -14Z', '#2fc27a'), 'vs')
    # 手
    s += g(ln(f'M{cx - 64} 214 C{cx - 108} 226 {cx - 112} 256 {cx - 104} 268', '#a7ddf8', 22) + c(cx - 104, 270, 15, '#c9f0ff') + ln(f'M{cx + 64} 214 C{cx + 104} 218 {cx + 112} 200 {cx + 116} 184', '#6fb2e6', 22), 'v')
    # 权杖
    s += g(rr(cx + 112, 118, 10, 190, 5, 'url(#au)'), 'vw') + g(c(cx + 117, 104, 20, '#ff5f8f'), 'v') + g(p(f'M{cx + 94} 122 Q{cx + 117} 138 {cx + 140} 122 L{cx + 134} 134 Q{cx + 117} 146 {cx + 100} 134Z', 'url(#au)'), 'vw') + gloss(cx + 110, 96, 7, 4, -30, .8)
    s += g(c(cx + 116, 186, 15, '#9bd2f3'), 'vs')
    # 头
    s += g(p(f'M{cx - 82} 126 C{cx - 86} 74 {cx - 44} 54 {cx} 54 C{cx + 44} 54 {cx + 86} 74 {cx + 82} 126 C{cx + 78} 172 {cx + 40} 192 {cx} 192 C{cx - 40} 192 {cx - 78} 172 {cx - 82} 126Z', 'url(#b)'), 'v')
    if hit: s += ouch(cx, 124, 32, 16, INK, 7) + oof(cx, 174, 11)
    else:
        lib.lid_col[0] = '#a6dbf6'
        s += eyes(cx, 124, 32, 18, white=True, look=(0, .2), iris='#7b4fc9', lid=.26) + ln(f'M{cx - 56} 98 Q{cx - 34} 90 {cx - 12} 104 M{cx + 56} 98 Q{cx + 34} 90 {cx + 12} 104', '#2c3a8c', 7)
        s += grin(cx, 166, 16, 13, 2, False)
    s += g(p(f'M{cx} 154 C{cx - 18} 144 {cx - 38} 150 {cx - 50} 158 C{cx - 64} 166 {cx - 74} 154 {cx - 68} 142 C{cx - 88} 158 {cx - 74} 180 {cx - 50} 174 C{cx - 28} 172 {cx - 12} 166 {cx} 160 C{cx + 12} 166 {cx + 28} 172 {cx + 50} 174 C{cx + 74} 180 {cx + 88} 158 {cx + 68} 142 C{cx + 74} 154 {cx + 64} 166 {cx + 50} 158 C{cx + 38} 150 {cx + 18} 144 {cx} 154Z', '#2c3a8c'), 'vs')
    s += g(e(cx, 146, 10, 8, '#b7e5fb'), 'vs') + blush(cx, 148, 60, 12)
    # 纸王冠（带折痕和一块胶带）
    s += g(p(f'M{cx - 72} 84 L{cx - 84} 26 L{cx - 46} 54 L{cx - 32} 8 L{cx} 46 L{cx + 32} 8 L{cx + 46} 54 L{cx + 84} 26 L{cx + 72} 84 Q{cx} 64 {cx - 72} 84Z', 'url(#au)'), 'vw')
    s += ln(f'M{cx - 72} 72 Q{cx} 52 {cx + 72} 72', '#c9771f', 4) + ln(f'M{cx - 46} 54 L{cx - 40} 68 M{cx} 46 V60 M{cx + 46} 54 L{cx + 40} 68', '#e09a2a', 3)
    s += g(c(cx - 32, 12, 8, ROSE) + c(cx + 32, 12, 8, ROSE) + c(cx - 84, 28, 7, '#2fc27a') + c(cx + 84, 28, 7, '#2fc27a') + p(f'M{cx} 48 l9 10 -9 11 -9 -11Z', '#3aa0e8'), 'vs')
    s += f'<rect x="{cx + 20}" y="58" width="30" height="13" fill="#fff" opacity=".6" transform="rotate(14 {cx + 34} 64)"/>' + spark(cx - 60, 46, 11)
    return W, H, s, d


def dhundh(hit):
    W, H = 400, 340; cx = 200
    d = lg('b', '#f4fbff', '#a9c4e8', '#5a5fae') + rg('ey', '#ffffff', '#a8fff0', '#2fc9c0', cx=.5, cy=.45, r=.6)
    s = g(''.join(c(x, y, r_, '#8ea8d8') for x, y, r_ in [(62, 262, 40), (338, 262, 40), (120, 292, 38), (280, 292, 38), (200, 300, 34)]), 'v', opacity=.85)
    # 雾手
    for sx in (-1, 1):
        x = cx + sx * 150
        s += g(c(x, 190, 38, 'url(#b)') + c(x + sx * 10, 160, 15, '#dceaf9') + c(x - sx * 14, 158, 15, '#dceaf9') + c(x + sx * 28, 176, 13, '#c4d8f0') + ln(f'M{x - sx * 6} 212 C{x - sx * 20} 240 {cx + sx * 100} 240 {cx + sx * 80} 220', '#b4cbea', 40), 'v')
    body = [(200, 140, 96), (124, 166, 62), (276, 166, 62), (150, 90, 52), (250, 90, 54), (200, 66, 48), (160, 234, 58), (240, 234, 58), (200, 246, 58)]
    s += g(''.join(c(x, y, r_, 'url(#b)') if False else c(x, y, r_, '#c4d6f0') for x, y, r_ in body), 'v')
    s += g(''.join(c(x, y, r_, '#ffffff', opacity=.5) for x, y, r_ in [(146, 78, 30), (204, 54, 28), (112, 152, 34), (254, 78, 26)]), 'b12')
    s += ln('M112 192 c-14 -20 14 -36 26 -20 c8 12 -6 22 -14 14 M292 196 c16 -18 -10 -38 -24 -22 c-8 12 6 22 14 14 M178 262 c-12 -16 12 -30 22 -16 c6 10 -4 18 -10 12 M236 50 c14 -8 22 8 12 14', '#7f98cf', 5, opacity=.75)
    s += g(p('M84 322 q20 -30 60 -20 q30 -22 60 -4 q34 -18 62 4 q36 -6 50 20Z', '#dbe8f8'), 'b5', opacity=.8)
    if hit: s += ouch(cx, 134, 42, 22, INK, 9) + oof(cx, 196, 18)
    else:
        for sx in (-1, 1):
            s += e(cx + sx * 42, 134, 34, 36, '#3a3f8c', opacity=.55, filter='url(#b5)') + e(cx + sx * 42, 134, 25, 28, 'url(#ey)') + e(cx + sx * 42, 138, 12, 15, '#134a6a') + c(cx + sx * 42 - 6, 126, 7, '#fff')
        s += ln(f'M{cx - 76} 98 Q{cx - 44} 86 {cx - 18} 106 M{cx + 76} 98 Q{cx + 44} 86 {cx + 18} 106', '#5a5fae', 10)
        s += p(f'M{cx - 34} 188 Q{cx} 176 {cx + 34} 188 Q{cx + 30} 222 {cx} 222 Q{cx - 30} 222 {cx - 34} 188Z', '#3a2a78') + e(cx, 214, 17, 7, '#ff8fb0') + p(f'M{cx - 24} 187 l14 -3 -5 14Z M{cx + 24} 187 l-14 -3 5 14Z', '#fff')
    s += blush(cx, 176, 76, 16, '#ff8fb0', .6) + gloss(130, 64, 20, 9, -35, .7)
    # 云里露出的彩灯串
    s += ln('M92 244 Q200 290 308 244', '#3a3f8c', 3) + ''.join(g(c(92 + 27 * i, 244 + 46 * 4 * (i / 8) * (1 - i / 8) * .5 + 5, 7, [GOLD, ROSE, '#5fe0c8', SAFF][i % 4]), 'vs') for i in range(9))
    return W, H, s, d


KINDS = dict(chhota=chhota, chotli=chotli, matka=matka, matka_bare=matka_bare, lamboo=lamboo, jhaadu=jhaadu, gubbara=gubbara, lalten=lalten, thooki=thooki, ullu=ullu)
BOSSES = dict(imli=imli, nani=nani, pehelwan=pehelwan, raja=raja, dhundh=dhundh)


def make():
    for n, f in KINDS.items():
        for hit in (False, True):
            w, h, s, d = f(hit); out(f'g_{n}' + ('_hit' if hit else ''), w, h, s, d, 1.0)
    for n, f in BOSSES.items():
        for hit in (False, True):
            w, h, s, d = f(hit); out(f'boss_{n}' + ('_hit' if hit else ''), w, h, s, d, 1.9, ('#ffe0a8', 9, .5), 12)
