"""五章背景 720×1280（远/中/近三层）+ 顶部前景遮挡 fg_<章>（透明，720×300）。

构图：地平线 y≈250，路面从上往下铺满全宽（小鬼整宽都会走），两侧建筑只占上半部和边缘；
路面压在中低明度、低对比，浅色小鬼和亮色子弹才跳得出来。y>1060 会被院墙盖住。
"""
from lib import *
from props import flame

B = 'bg'
W, H = 720, 1280


def stars(rnd, n, y1=240):
    return ''.join(c(rnd.uniform(0, W), rnd.uniform(0, y1), rnd.uniform(.8, 2.2), '#fff', opacity=f'{rnd.uniform(.3, .9):.2f}') for _ in range(n))


def moon(x, y, r, col='#fff3c8'):
    return (c(x, y, r * 2.6, 'url(#mg)') + c(x, y, r, 'url(#mn)') + ''.join(c(x + dx * r, y + dy * r, k * r, dk(col, .1), opacity=.45) for dx, dy, k in [(-.35, -.2, .2), (.3, .25, .26), (.1, -.5, .12), (-.2, .45, .13)]))


def ground(rnd, a, b, stone, line, rows=15, op=.5):
    s = f'<rect x="0" y="236" width="720" height="1044" fill="url(#gr)"/>'
    y = 262
    while y < 1100:
        t = (y - 262) / 640; h = 12 + 58 * t; w = 34 + 78 * t
        x = -rnd.uniform(0, w)
        while x < W + 20:
            ww = w * rnd.uniform(.75, 1.25)
            col = mix(stone, rnd.choice([a, b, lt(stone, .18)]), rnd.uniform(.1, .6))
            o = op * (.55 + .45 * t)
            s += rr(f'{x + 2:.0f}', f'{y + 2 + rnd.uniform(-1.5, 1.5) * (1 + t):.0f}', f'{ww - 5:.0f}', f'{h - 5:.0f}', f'{h * .46:.0f}', col, opacity=f'{o:.2f}')
            s += ln(f'M{x + ww * .16:.0f} {y + h * .2:.0f} H{x + ww * .6:.0f}', lt(col, .4), 1.6 + t, opacity=f'{o * .55:.2f}')
            x += ww
        y += h
    return s


def path_light(col='#ffd08a', op=.16):
    return f'<ellipse cx="360" cy="700" rx="300" ry="520" fill="{col}" opacity="{op}" filter="url(#b60)"/>'


def lamp_glow(x, y, r, col='#ffb84a', op=.6): return f'<circle cx="{x}" cy="{y}" r="{r}" fill="url(#lg_)" opacity="{op}"/>'


def house(x, base, w, h, col, lit=(), awn=None, roof='flat', seed=1):
    """印度小镇房子：檐口花边、拱窗、阳台。lit 是亮灯的窗子编号。"""
    rnd = random.Random(seed); top = base - h; s = ''
    s += g(rr(x, top, w, h, 4, col, filter='url(#grain)'), 'v')
    if roof == 'dome': s += g(p(f'M{x + w * .2} {top} C{x + w * .12} {top - w * .4} {x + w * .4} {top - w * .42} {x + w * .5} {top - w * .62} C{x + w * .6} {top - w * .42} {x + w * .88} {top - w * .4} {x + w * .8} {top}Z', dk(col, .15)), 'v') + ln(f'M{x + w * .5} {top - w * .62} v-14', GOLD, 4)
    s += g(rr(x - 7, top - 5, w + 14, 14, 4, lt(col, .25)), 'vs')
    n = max(2, int(w // 18)); s += ''.join(p(f'M{x + i * w / n:.1f} {top + 9} h{w / n:.1f} l{-w / n / 2:.1f} 9Z', lt(col, .1 if i % 2 else .4)) for i in range(n))
    cols = max(1, int(w // 62)); rows = max(1, int((h - 30) // 86)); k = 0
    for r_ in range(rows):
        for q in range(cols):
            cx = x + w * (q + .5) / cols; y = top + 34 + r_ * 86; on = k in lit; k += 1
            if on: s += lamp_glow(cx, y + 26, 62, op=.5)
            f = 'url(#wl)' if on else dk(col, .72)
            s += g(p(f'M{cx - 17} {y + 52} V{y + 18} Q{cx - 17} {y + 8} {cx - 8} {y + 6} L{cx} {y - 4} L{cx + 8} {y + 6} Q{cx + 17} {y + 8} {cx + 17} {y + 18} V{y + 52}Z', f, stroke=lt(col, .3), stroke_width=4), 'ink1')
            s += ln(f'M{cx} {y + 2} V{y + 52} M{cx - 16} {y + 26} H{cx + 16}', dk(col, .45), 2.4)
            s += g(rr(cx - 23, y + 52, 46, 7, 3, lt(col, .2)), 'vs')
            if rnd.random() < .4: s += ''.join(c(cx - 14 + i * 7, y + 50, 5, [LEAF, '#3f9a5a', '#7fc85a'][i % 3]) for i in range(5)) + c(cx - 8, y + 47, 2.6, ROSE) + c(cx + 7, y + 47, 2.6, GOLD)
    if awn:
        ay = base - 66; m = max(3, int(w // 22))
        s += g(''.join(p(f'M{x - 8 + i * (w + 16) / m:.1f} {ay} h{(w + 16) / m:.1f} l3 30 q{-(w + 16) / m / 2:.1f} 14 {-(w + 16) / m:.1f} 0Z', awn if i % 2 else '#ffeccb') for i in range(m)), 'v')
        s += rr(x + 6, ay + 38, w - 12, 30, 3, dk(col, .55))
    return s


def bunting(x0, y0, x1, y1, sag, n, cols=(ROSE, GOLD, '#1fa398', ORANGE), size=20):
    s = ln(f'M{x0} {y0} Q{(x0 + x1) / 2} {(y0 + y1) / 2 + sag * 2} {x1} {y1}', '#2a1c4c', 3)
    for i in range(n):
        t = (i + .5) / n; x = (1 - t) ** 2 * x0 + 2 * t * (1 - t) * (x0 + x1) / 2 + t * t * x1; y = (1 - t) ** 2 * y0 + 2 * t * (1 - t) * ((y0 + y1) / 2 + sag * 2) + t * t * y1
        s += p(f'M{x - size * .55:.1f} {y:.1f} h{size * 1.1:.1f} l{-size * .55:.1f} {size * 1.25:.1f}Z', cols[i % len(cols)], stroke=INK, stroke_width=2) + p(f'M{x - size * .3:.1f} {y + 3:.1f} h{size * .6:.1f} l{-size * .3:.1f} {size * .7:.1f}Z', lt(cols[i % len(cols)], .4))
    return s


def garland(x, y0, y1, col=SAFF, r=9):
    s = ''; y = y0; i = 0
    while y < y1:
        s += flower(x + math.sin(i * .9) * 2, y, r, col if i % 4 else '#fff0c0', n=7); y += r * 1.5; i += 1
    return s + g(p(f'M{x} {y - 4} l7 14 -7 12 -7 -12Z', ROSE), 'vs')


def leaves(rnd, pts, cols, n=26, sz=16):
    s = ''
    for cx, cy, rx, ry in pts:
        s += g(''.join(e(cx + rnd.gauss(0, .5) * rx, cy + rnd.gauss(0, .5) * ry, sz, sz * .46, rnd.choice(cols), rnd.uniform(-80, 80)) for _ in range(n)), 'vs')
    return s


def tree(x, base, h, trunk, cols, rnd, lean=0, spread=90):
    s = g(p(f'M{x - 20} {base} C{x - 12} {base - h * .4} {x - 14 + lean} {base - h * .6} {x - 10 + lean} {base - h * .8} H{x + 12 + lean} C{x + 12 + lean} {base - h * .6} {x + 16} {base - h * .4} {x + 26} {base} Q{x} {base + 10} {x - 20} {base}Z', trunk), 'vw')
    s += g(ln(f'M{x + lean} {base - h * .6} q-30 -30 -52 -34 M{x + lean} {base - h * .66} q34 -20 50 -44', trunk, 12), 'vw')
    cy = base - h * .95
    s += g(''.join(c(x + lean + dx * spread, cy + dy * spread, k * spread, col) for dx, dy, k, col in [(-.7, .15, .5, cols[2]), (.7, .15, .5, cols[2]), (0, .1, .62, cols[1]), (-.35, -.35, .5, cols[1]), (.38, -.35, .48, cols[0])]), 'v')
    s += ''.join(e(x + lean + rnd.uniform(-1, 1) * spread, cy + rnd.uniform(-.7, .45) * spread, 10, 4.5, rnd.choice([lt(cols[0], .3), cols[0], cols[2]]), rnd.uniform(-70, 70), opacity=.7) for _ in range(34))
    return s


def lantern(x, y, s=1, col='#ff7a3c'):
    return lamp_glow(x, y + 16 * s, 52 * s, op=.7) + ln(f'M{x} {y - 14 * s} V{y}', '#2a1c4c', 2.5) + g(p(f'M{x - 15 * s} {y + 4 * s} Q{x} {y - 6 * s} {x + 15 * s} {y + 4 * s} Q{x + 22 * s} {y + 18 * s} {x + 13 * s} {y + 32 * s} Q{x} {y + 38 * s} {x - 13 * s} {y + 32 * s} Q{x - 22 * s} {y + 18 * s} {x - 15 * s} {y + 4 * s}Z', col) + e(x, y + 18 * s, 8 * s, 12 * s, '#fff2b0', opacity=.85), 'vs') + ln(f'M{x} {y + 36 * s} v{12 * s}', GOLD, 3)


def diya(x, y, s=1): return lamp_glow(x, y - 6 * s, 40 * s, op=.7) + at_(x, y, s, flame(0, -2, .32) + g(p('M-17 -4 Q0 4 17 -4 Q15 12 0 12 Q-15 12 -17 -4Z', '#c85a35'), 'vs'))
def at_(x, y, s, b): return f'<g transform="translate({x} {y}) scale({s})">{b}</g>'
def rock(x, y, s, col): return at_(x, y, s, e(0, 12, 34, 7, INK, opacity=.3) + g(p('M-30 12 C-34 -8 -14 -20 4 -18 C24 -16 34 -2 30 12Z', col), 'v'))
def tuft(x, y, s, cols): return at_(x, y, s, ''.join(p(f'M{i * 6 - 3} 0 Q{i * 9} -16 {i * 13} {-26 + abs(i) * 5} Q{i * 9 + 4} -12 {i * 6 + 4} 0Z', cols[(i + 3) % len(cols)]) for i in range(-3, 4)))


def compose(name, sky, gcol, body, near, front, mooncol='#fff3c8', vig='#150c34', vop=.62):
    defs = (lg('sk', *sky) + lg('gr', *gcol) + rg('mg', (mooncol, .55), (mooncol, .16), (mooncol, 0), cx=.5, cy=.5, r=.5) + rg('mn', '#ffffff', mooncol, dk(mooncol, .25)) + rg('lg_', ('#ffc46a', .8), ('#ff9a3c', .25), ('#ff9a3c', 0), cx=.5, cy=.5, r=.5) + lg('wl', '#fff3b0', '#ffb548')
            + f'<filter id="b60" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="60"/></filter>'
            + f'<radialGradient id="vg" gradientUnits="userSpaceOnUse" cx="360" cy="640" r="760" gradientTransform="translate(360 640) scale(.68 1) translate(-360 -640)"><stop offset=".55" stop-color="{vig}" stop-opacity="0"/><stop offset="1" stop-color="{vig}" stop-opacity="{vop}"/></radialGradient>'
            + lg('hz', *[sky[-1]] * 2))
    s = f'<rect width="720" height="420" fill="url(#sk)"/>' + body + near + '<rect width="720" height="1280" fill="url(#vg)"/>'
    save(B, f'bg_bhoot_{name}', W, H, s, defs, 1)
    save(B, f'fg_{name}', W, 300, front, defs, 1)


def haze(col, op=.5, y=250): return f'<ellipse cx="360" cy="{y}" rx="460" ry="46" fill="{col}" opacity="{op}" filter="url(#b30)"/>'


def gali():
    r = random.Random(1)
    far = f'<g filter="url(#b2)" opacity=".75">' + ''.join(rr(x, 250 - h, w, h + 10, 4, col) for x, w, h, col in [(150, 60, 110, '#6a3f86'), (205, 50, 80, '#7a4a92'), (250, 66, 60, '#8a5698'), (420, 60, 66, '#8a5698'), (474, 54, 96, '#70458c'), (520, 60, 120, '#643c80')]) + p('M330 250 V206 Q330 184 352 176 Q360 160 368 176 Q390 184 390 206 V250Z', '#7a4a92') + ''.join(c(x, y, 3, '#ffcf6a') for x, y in [(172, 170), (184, 200), (226, 200), (270, 214), (446, 210), (500, 184), (548, 160), (548, 196), (360, 214)]) + '</g>'
    b = stars(r, 40, 130) + moon(548, 104, 40) + far + haze('#ffa66a', .5) + ground(r, '#6a4a86', '#8a5a80', '#5a4480', '#3a2a5c')
    b += path_light('#ffb070', .2)
    b += house(-46, 560, 150, 470, '#a8547a', (0, 3, 5), '#e8447f', seed=2) + house(62, 380, 104, 270, '#c97a5a', (0, 2), '#1fa398', 'dome', 3) + house(150, 300, 66, 150, '#8f5a9a', (0,), None, seed=4)
    b += house(620, 580, 150, 500, '#3f7f92', (1, 2, 4), '#ff9f1c', seed=5) + house(556, 390, 104, 250, '#b3608f', (1, 3), '#e8447f', seed=6) + house(506, 306, 64, 130, '#c9825a', (0,), None, 'dome', 7)
    b += bunting(166, 170, 556, 176, 34, 16, size=15) + lantern(130, 236, .8) + lantern(590, 232, .8, '#e8447f')
    n = ''.join(tuft(x, y, s_, ['#3f7a6a', '#5a9a5f', '#2f5f6a']) for x, y, s_ in [(12, 640, 1.2), (706, 660, 1.2), (18, 900, 1.5), (702, 940, 1.5)]) + rock(24, 770, .9, '#7a5a92') + rock(698, 800, 1, '#7a5a92') + diya(40, 590) + diya(684, 612) + diya(30, 1000, 1.2) + diya(690, 1010, 1.2)
    f = bunting(-20, 16, 380, 6, 34, 13, size=26) + bunting(340, 4, 740, 20, 38, 13, size=26) + garland(16, 40, 200) + garland(704, 40, 190)
    compose('gali', ('#2a1c62', '#7a3f8c', '#f0825a', '#ffc07a'), ('#7a5088', '#4f3a78', '#33285e', '#2a2050'), b, n, f, '#fff0c0')


def imli():
    r = random.Random(2); G = ('#4a9a7a', '#2f6f72', '#1f4664')
    far = f'<g filter="url(#b2)" opacity=".8">' + ''.join(rr(x, 100, w, 170, 6, '#23407a') for x, w in [(180, 14), (232, 10), (288, 12), (420, 11), (470, 14), (528, 12)]) + ''.join(c(x, y, rr_, '#2a4f86') for x, y, rr_ in [(190, 110, 52), (250, 96, 44), (300, 118, 36), (428, 112, 40), (480, 96, 50), (540, 116, 46)]) + '</g>'
    b = stars(r, 70, 200) + moon(360, 132, 62, '#e8f4ff') + far + haze('#8fd0ff', .42) + ground(r, '#3a5f86', '#4a6f7a', '#34527e', '#1f2f5c', op=.42) + path_light('#a8dcff', .16)
    b += tree(150, 330, 230, '#5a4070', G, r, 10, 74) + tree(572, 336, 240, '#5a4070', G, r, -12, 76) + tree(42, 540, 380, '#6a4a6a', G, r, 6, 112) + tree(690, 560, 400, '#6a4a6a', G, r, -8, 114)
    for x, y in [(8, 260), (76, 268), (112, 226), (636, 250), (704, 268), (606, 236)]: b += at_(x, y, .8, ln('M0 -16 V0', '#2f6f52', 3) + g(p('M-6 0 C-12 12 -3 20 -7 32 C-4 46 10 44 8 32 C12 22 4 16 8 0Z', '#b86a3c'), 'vs'))
    n = ''.join(tuft(x, y, s_, ['#2f7a72', '#4aa07a', '#24566e']) for x, y, s_ in [(10, 620, 1.6), (60, 580, 1.1), (708, 640, 1.6), (660, 600, 1.1), (14, 840, 1.8), (706, 880, 1.8), (20, 1040, 1.6), (700, 1050, 1.6)]) + rock(40, 720, 1, '#4f6a9a') + rock(690, 760, 1.1, '#4f6a9a')
    n += ''.join(at_(x, y, s_, c(0, -8, 26, '#ff9ad0', opacity=.25, filter='url(#b5)') + g(rr(-5, -6, 10, 18, 4, '#fff0e0') + p('M-18 -4 Q-16 -24 0 -24 Q16 -24 18 -4 Q0 2 -18 -4Z', '#e8568f'), 'vs') + c(-6, -14, 3, '#fff') + c(6, -12, 2.4, '#fff') + c(1, -19, 2, '#fff')) for x, y, s_ in [(30, 920, 1.1), (56, 934, .7), (694, 700, 1), (672, 712, .7), (30, 660, .8)])
    f = leaves(r, [(40, 20, 90, 34), (160, 4, 80, 22), (690, 20, 90, 36), (560, 2, 90, 22), (10, 100, 26, 60), (712, 100, 24, 64)], ['#2f7a62', '#4a9a6a', '#1f5560', '#6ab86a'], 30, 19)
    f += ''.join(at_(x, y, 1, ln('M0 -24 V0', '#2f6f52', 3) + g(p('M-7 0 C-14 14 -4 22 -8 36 C-4 50 10 48 9 36 C14 24 5 18 9 0Z', '#c9743f'), 'vs')) for x, y in [(60, 56), (128, 34), (640, 58), (590, 32)])
    compose('imli', ('#101c4e', '#1f3a7a', '#3f6aa8', '#7fb0d8'), ('#3f6488', '#2f4a78', '#22335f', '#1c2850'), b, n, f, '#dff0ff')


def talab():
    r = random.Random(3)
    far = f'<g filter="url(#b2)" opacity=".7">' + p('M0 250 V190 Q90 150 170 186 Q250 150 330 190 Q420 160 500 188 Q600 150 720 196 V250Z', '#3a7a92') + ''.join(ln(f'M{x} 250 C{x + l} 200 {x + l} 160 {x + l * 1.4} 128', '#2f5f7a', 6) + ''.join(ln(f'M{x + l * 1.4} 128 q{dx} {dy} {dx * 1.7} {dy + 24}', '#2f6f7a', 6) for dx, dy in [(-28, -14), (28, -14), (-18, -26), (20, -26), (-34, 4), (34, 4)]) for x, l in [(196, -8), (520, 10)]) + '</g>'
    b = stars(r, 40, 150) + moon(214, 104, 44, '#e0fff6') + far + haze('#c8fff0', .5)
    b += ground(r, '#3a7a86', '#4a6a8a', '#2f6680', '#1f3f5c', op=.4) + path_light('#a8ffe8', .14)
    # 两侧池水 + 睡莲
    for sx in (0, 1):
        t = '' if not sx else ' transform="translate(720 0) scale(-1 1)"'
        q = g(p('M-40 330 C60 330 130 380 118 470 C104 560 60 600 74 700 C86 800 50 900 -40 940Z', '#1f8a9a'), 'v') + p('M-40 350 C50 350 112 390 100 470 C86 560 44 600 56 700 C66 790 40 880 -40 920Z', '#2fb0b0', opacity=.45)
        q += ''.join(ln(f'M{x} {y} q12 -5 24 0 t24 0', '#c8fff0', 2.4, opacity=.55) for x, y in [(4, 400), (40, 450), (2, 520), (14, 640), (4, 760), (10, 850)])
        q += ''.join(at_(x, y, s_, g(p('M0 0 L26 -8 A28 13 0 1 0 26 6Z', '#4fb86a'), 'vs') + (g(''.join(e(math.cos(a) * 9, -8 + math.sin(a) * 4, 8, 4, '#ff9ccc' if i % 2 else '#ffd0e8', math.degrees(a)) for i, a in enumerate([k * math.pi / 4 for k in range(8)])) + c(0, -10, 4.5, GOLD), 'ink1') if fl else '')) for x, y, s_, fl in [(56, 424, .9, 1), (26, 560, 1, 0), (44, 690, 1.2, 1), (18, 820, 1.2, 0)])
        b += f'<g{t}>{q}</g>'
    # 石阶 / 凉亭
    b += g(''.join(rr(x, 150, 10, 104, 3, '#8f8fc0') for x in (560, 596, 632, 668)) + rr(546, 244, 146, 16, 4, '#7a78b0') + p('M548 152 H690 C684 112 650 104 619 74 C588 104 554 112 548 152Z', '#a89ad0'), 'v') + g(rr(540, 146, 158, 11, 4, '#c4b4e0'), 'vs') + lantern(619, 176, .7)
    n = ''.join(tuft(x, y, s_, ['#2f8a7a', '#5ab88a', '#1f6a7a']) for x, y, s_ in [(96, 380, 1.2), (622, 392, 1.2), (84, 640, 1.3), (640, 660, 1.3), (22, 960, 1.9), (698, 970, 1.9)])
    n += ''.join(at_(x, y, 1, ln('M0 0 V-46', '#3f9a72', 4) + g(rr(-5, -72, 10, 30, 5, '#a8643c'), 'vs')) for x, y in [(12, 380), (28, 392), (700, 370), (686, 388), (14, 1000), (704, 1010)])
    n += ''.join(f'<ellipse cx="{x}" cy="{y}" rx="190" ry="26" fill="#d8fff6" opacity=".16" filter="url(#b12)"/>' for x, y in [(160, 430), (560, 560), (200, 740), (540, 900)])
    f = ''.join(g(p(f'M{x} -10 Q{x + s_ * 30} 60 {x + s_ * 14} {l} Q{x + s_ * 4} 70 {x - s_ * 12} -10Z', col), 'vs') for x, s_, l, col in [(20, 1, 170, '#2f8a72'), (56, 1, 130, '#4aa87a'), (92, 1, 96, '#2f8a72'), (-4, 1, 230, '#1f6a6e'), (700, -1, 170, '#2f8a72'), (664, -1, 130, '#4aa87a'), (628, -1, 96, '#2f8a72'), (724, -1, 230, '#1f6a6e')])
    compose('talab', ('#0f2a52', '#1f5a7a', '#4fa0a0', '#a8e0cc'), ('#3f7f8a', '#2f5f78', '#234560', '#1b3350'), b, n, f, '#dffff0')


def haveli():
    r = random.Random(4); C1 = '#7a5aa0'
    b = stars(r, 60, 200) + moon(150, 96, 42, '#ffe0f4')
    # 大宅正面
    b += haze('#c890ff', .35, 240) + ground(r, '#6a4a8a', '#7a4a6a', '#54407e', '#33264f', op=.46)
    s = g(rr(150, 96, 420, 176, 4, C1, filter='url(#grain)'), 'v') + g(p('M286 98 C280 40 330 44 360 8 C390 44 440 40 434 98Z', '#8f6ab8'), 'v') + ln('M360 8 v-14', GOLD, 4)
    s += ''.join(g(p(f'M{x - 26} 98 C{x - 28} 70 {x - 10} 70 {x} 52 C{x + 10} 70 {x + 28} 70 {x + 26} 98Z', '#8f6ab8'), 'vs') for x in (184, 536)) + g(rr(140, 92, 440, 13, 4, '#a888cc'), 'vs')
    for i, x in enumerate((186, 236, 286, 434, 484, 534)):
        on = i in (1, 5); s += (lamp_glow(x, 150, 50, op=.5) if on else '') + g(p(f'M{x - 15} 176 V138 Q{x - 14} 126 {x} 116 Q{x + 14} 126 {x + 15} 138 V176Z', 'url(#wl)' if on else '#2a1a52', stroke='#b89ad8', stroke_width=3.4), 'ink1') + ln(f'M{x} 120 V176 M{x - 14} 150 H{x + 14}', '#3a2560', 2.4) + rr(x - 20, 176, 40, 6, 2, '#b89ad8')
    s += g(p('M318 272 V170 Q320 136 360 114 Q400 136 402 170 V272Z', '#a888cc'), 'vs') + p('M328 272 V174 Q330 146 360 128 Q390 146 392 174 V272Z', '#1f1244') + eyes(360, 200, 13, 7, col='#ffe27a', shine=False)
    s += ln('M176 200 l16 14 -6 16 14 20 M548 190 l-12 18 8 14 -10 24 M250 196 l-8 14 10 12', '#3a2560', 3)
    b += s + path_light('#d0a0ff', .16)
    # 两侧残墙与石柱
    for sx in (0, 1):
        t = '' if not sx else ' transform="translate(720 0) scale(-1 1)"'
        q = g(p('M-20 280 H64 V310 L76 330 V420 L58 440 V560 L-20 600Z', '#6a4a8f', filter='url(#grain)'), 'v') + ''.join(ln(f'M{x} {y} h{w}', '#3f2a66', 3, opacity=.8) for x, y, w in [(0, 330, 40), (20, 370, 50), (0, 420, 36), (14, 470, 40), (0, 520, 44)])
        q += g(rr(84, 300, 30, 130, 5, '#9a80c4') + rr(76, 288, 46, 16, 5, '#b89ad8') + rr(76, 424, 46, 16, 5, '#b89ad8'), 'v') + ln('M93 310 V420 M104 310 V420', '#6a4a96', 3)
        q += g(rr(-14, 600, 44, 190, 6, '#8a70b8') + rr(-22, 584, 60, 20, 6, '#b08ad0') + rr(-22, 780, 60, 20, 6, '#b08ad0'), 'v') + ln('M2 610 V778 M18 610 V778', '#5a3f8a', 4)
        b += f'<g{t}>{q}</g>'
    n = ln('M86 300 q-44 10 -86 60 M86 300 q-60 -6 -90 14 M86 300 q-24 44 -60 92 M58 306 q-6 18 -4 34 M34 316 q0 22 8 40', '#e8dcff', 1.8, opacity=.6)
    n += ''.join(tuft(x, y, s_, ['#5a6a9a', '#4a8a8a', '#3a4a80']) for x, y, s_ in [(60, 590, 1.2), (668, 596, 1.2), (14, 840, 1.6), (706, 850, 1.6), (18, 1030, 1.6), (702, 1040, 1.6)]) + rock(44, 900, 1, '#7a62a8') + rock(690, 960, 1.1, '#7a62a8') + rock(70, 470, .7, '#7a62a8') + diya(100, 286, .8) + diya(620, 286, .8) + diya(12, 582, 1.1) + diya(706, 582, 1.1)
    f = g(p('M-10 -10 H250 Q214 26 160 22 Q150 74 96 66 Q80 140 40 132 Q26 210 -10 214Z', '#8a2f6e'), 'v') + ln('M250 -6 Q214 26 160 22 Q150 74 96 66 Q80 140 40 132 Q26 210 -10 214', GOLD, 6) + f'<g transform="translate(720 0) scale(-1 1)">' + g(p('M-10 -10 H250 Q214 26 160 22 Q150 74 96 66 Q80 140 40 132 Q26 210 -10 214Z', '#8a2f6e'), 'v') + ln('M250 -6 Q214 26 160 22 Q150 74 96 66 Q80 140 40 132 Q26 210 -10 214', GOLD, 6) + '</g>'
    f += ''.join(paisley(x, y, 1.1, a, '#e8a04a', '#8a2f6e') for x, y, a in [(30, 40, 20), (84, 24, 60), (30, 96, 0), (690, 40, -20), (636, 24, -60), (690, 96, 0)])
    compose('haveli', ('#1c1248', '#46297a', '#8a4a9a', '#d08ab8'), ('#6a4f90', '#4a3874', '#32265a', '#281e4a'), b, n, f, '#ffe6f6')


def mela():
    r = random.Random(5)
    # 摩天轮 + 帐篷
    wh = ''.join(ln(f'M250 150 L{250 + math.cos(a) * 88:.1f} {150 + math.sin(a) * 88:.1f}', '#8a6ad0', 4) for a in [i * math.pi / 6 for i in range(12)]) + c(250, 150, 88, 'none', stroke='#b08af0', stroke_width=7) + c(250, 150, 60, 'none', stroke='#8a6ad0', stroke_width=4) + c(250, 150, 12, GOLD) + ln('M250 150 L212 262 M250 150 L288 262', '#6a4ab0', 9)
    wh += ''.join(c(250 + math.cos(a) * 88, 150 + math.sin(a) * 88, 13, 'url(#lg_)') + rr(f'{250 + math.cos(a) * 88 - 9:.1f}', f'{150 + math.sin(a) * 88:.1f}', 18, 14, 5, [ROSE, GOLD, '#2fc2b0', ORANGE][i % 4]) + c(250 + math.cos(a + .26) * 88, 150 + math.sin(a + .26) * 88, 3, '#fff6c8') for i, a in enumerate([k * math.pi / 6 for k in range(12)]))
    def tent(x, base, w, h, a, b_):
        s = g(''.join(p(f'M{x + w * i / 6:.1f} {base - h * .5:.1f} L{x + w * .5:.1f} {base - h:.1f} L{x + w * (i + 1) / 6:.1f} {base - h * .5:.1f}Z', a if i % 2 else b_) for i in range(6)), 'v')
        s += g(''.join(p(f'M{x + w * i / 6:.1f} {base - h * .5:.1f} h{w / 6:.1f} v{h * .5:.1f} h{-w / 6:.1f}Z', dk(a, .18) if i % 2 else dk(b_, .12)) for i in range(6)), 'v') + g(''.join(e(x + w * (i + .5) / 6, base - h * .5 + 3, w / 12, 9, b_ if i % 2 else a) for i in range(6)), 'vs')
        return s + p(f'M{x + w * .4} {base} V{base - h * .26} Q{x + w * .5} {base - h * .4} {x + w * .6} {base - h * .26} V{base}Z', '#3a1a4c') + ln(f'M{x + w * .5} {base - h} v-18', GOLD, 4) + p(f'M{x + w * .5} {base - h - 18} l20 6 -20 7Z', ROSE)
    b = stars(r, 40, 160) + moon(590, 84, 32) + g(wh, opacity=.95) + haze('#ff9ac8', .45) + ground(r, '#7a4a8a', '#8a4a6a', '#5f4384', '#3a285c', op=.46) + path_light('#ffb86a', .22)
    b += tent(410, 266, 120, 130, '#ff7a3c', '#ffeccb') + tent(520, 330, 170, 200, '#e8447f', '#ffeccb') + tent(20, 340, 160, 190, '#1fa398', '#ffeccb') + tent(610, 620, 190, 280, '#7b4fc9', '#ffd76a') + tent(-90, 640, 190, 290, '#e8382f', '#ffd76a')
    for x0, y0, x1, y1, sag, m in [(100, 150, 604, 128, 60, 16), (-10, 352, 180, 254, 26, 8), (730, 338, 540, 236, 26, 8)]:
        b += ln(f'M{x0} {y0} Q{(x0 + x1) / 2} {(y0 + y1) / 2 + sag * 2} {x1} {y1}', '#2a1c4c', 2.5)
        for i in range(m):
            t = (i + .5) / m; x = (1 - t) ** 2 * x0 + 2 * t * (1 - t) * (x0 + x1) / 2 + t * t * x1; y = (1 - t) ** 2 * y0 + 2 * t * (1 - t) * ((y0 + y1) / 2 + sag * 2) + t * t * y1
            b += lamp_glow(f'{x:.0f}', f'{y + 5:.0f}', 18, op=.8) + g(c(x, y + 5, 5, ['#ffe27a', '#ff9ac8', '#8af0e0', '#ffb05a'][i % 4]), 'ink1')
    n = lantern(24, 690, 1.2, '#e8447f') + lantern(698, 670, 1.2, '#1fa398')
    for x in (20, 702): n += ''.join(g(c(x + dx, y, r_, col), 'vs') + ln(f'M{x + dx} {y + r_} Q{x + dx * .4} {y + 40} {x} 940', '#fff0d0', 1.6) for dx, y, r_, col in [(-10, 836, 17, ROSE), (12, 822, 18, GOLD), (2, 856, 15, '#2fc2b0')])
    n += diya(22, 1010, 1.2) + diya(700, 1020, 1.2) + ''.join(rr(f'{r.uniform(20, 700):.0f}', f'{r.uniform(420, 1040):.0f}', 7, 4, 1, r.choice([ROSE, GOLD, '#2fc2b0', '#ff8a3c']), opacity=.4) for _ in range(46))
    f = bunting(-20, 10, 740, 10, 44, 24, size=26) + garland(18, 30, 210) + garland(702, 30, 210) + garland(62, 34, 130, ROSE, 8) + garland(658, 34, 130, ROSE, 8) + lantern(112, 60, 1.1, '#ff7a3c') + lantern(608, 60, 1.1, '#e8447f')
    compose('mela', ('#1f1458', '#5a2f8c', '#c05a92', '#ffa878'), ('#7a4f8a', '#53397a', '#362860', '#2b2050'), b, n, f)


def make(): gali(); imli(); talab(); haveli(); mela()
