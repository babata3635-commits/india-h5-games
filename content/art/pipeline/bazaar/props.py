"""常用"容器/底座"部件：碗、罐、袋、盘、盒、堆。各主题的物件都用它们拼，保证材质画法一致。"""
from kit import *

BRASS = '#E8AE32'
STEEL = '#B9C4D2'
WOOD = '#B9783F'
CLAY = '#C8643A'
JUTE = '#C9A266'
CREAM = '#F6E7C8'


def bowl(cx, cy, w, col=BRASS, depth=None, rim=None, foot=True):
    """碗：口沿椭圆在 cy，碗身向下。返回 (后层部件, 前层部件)。内容物画在两层之间。"""
    depth = depth or w * .72
    rim = rim or w * .26
    back = [P(E(cx, cy, w, rim), dark(col, .25), g='v')]
    body = D(f'M{cx - w} {cy} Q{cx - w * .96} {cy + depth} {cx} {cy + depth} Q{cx + w * .96} {cy + depth} {cx + w} {cy} '
             f'Q{cx} {cy + rim * 1.25} {cx - w} {cy}Z')
    front = []
    if foot:
        front.append(P(R(cx - w * .36, cy + depth - 4, w * .72, 9, 4), dark(col, .1), g='cylh'))
    front.append(P(body, col, g='lin'))
    front.append(arc_hl(f'M{cx - w * .72} {cy + depth * .3} Q{cx - w * .6} {cy + depth * .72} {cx - w * .2} {cy + depth * .86}', 3.5, .55))
    return back, front


def mound(cx, cy, w, h, col, seed=1, tex='grain'):
    """一堆粉/颗粒（上鼓的山包）。"""
    rnd = random.Random(seed)
    pts = [(cx - w, cy)]
    for i in range(1, 8):
        t = i / 8
        x = cx - w + 2 * w * t
        y = cy - h * math.sin(math.pi * t) ** .8 * (1 + rnd.uniform(-.06, .06))
        pts.append((x, y))
    pts.append((cx + w, cy))
    pts.append((cx, cy + h * .18))
    return P(smooth(pts), col, g='rad', tex=tex)


def jar(cx, top, w, h, glass='#CFEFFF', lid='#C8102E', fill=None, fill_h=.7, lid_h=14, neck=.78, op=.82):
    """玻璃罐：返回部件列表。fill 是罐内装的东西（字符串或部件列表），画在玻璃后面。"""
    x0 = cx - w / 2; y1 = top + h
    body = R(x0, top + lid_h - 2, w, h - lid_h + 2, w * .22)
    parts = [P(body, glass, g='cyl', op=op, inner='#ffffff')]
    if fill:
        parts.append(fill)
    parts += [streak(x0 + w * .2, top + lid_h + 8, x0 + w * .2, y1 - 10, 5, .55),
              streak(x0 + w * .8, top + lid_h + 12, x0 + w * .8, top + lid_h + 22, 3, .4)]
    nw = w * neck
    parts.append(P(R(cx - nw / 2, top, nw, lid_h, 4), lid, g='cylh'))
    return parts


def sack(cx, by, w, h, col=JUTE, seed=2):
    """麻袋：开口向外翻，底部圆鼓。返回 (袋身, 翻边)。"""
    body = smooth([(cx - w * .5, by - h * .62), (cx - w * .62, by - h * .2), (cx - w * .5, by), (cx, by + 3),
                   (cx + w * .5, by), (cx + w * .62, by - h * .2), (cx + w * .5, by - h * .62), (cx, by - h * .56)])
    lip = smooth([(cx - w * .58, by - h * .66), (cx - w * .3, by - h * .76), (cx, by - h * .7), (cx + w * .3, by - h * .76),
                  (cx + w * .58, by - h * .66), (cx + w * .4, by - h * .54), (cx, by - h * .5), (cx - w * .4, by - h * .54)])
    weave = ''.join(line(f'M{cx - w * .55} {by - h * k} Q{cx} {by - h * k + 6} {cx + w * .55} {by - h * k}', dark(col, .25), 1.5, .5)
                    for k in (.1, .25, .4))
    return P(body, col, g='lin', tex='noise'), weave, P(lip, light(col, .15), g='v', tex='noise')


def plate(cx, cy, rx, ry=None, col='#E6E9F0', rim=None):
    """浅盘（斜看的椭圆）：外圈 + 内凹。"""
    ry = ry or rx * .3
    out = [P(E(cx, cy, rx, ry), col, g='v')]
    out.append(f'<ellipse cx="{f(cx)}" cy="{f(cy - ry * .06)}" rx="{f(rx * .76)}" ry="{f(ry * .66)}" fill="{dark(col, .12)}" opacity=".55"/>')
    if rim:
        out.append(f'<ellipse cx="{f(cx)}" cy="{f(cy)}" rx="{f(rx * .9)}" ry="{f(ry * .84)}" fill="none" stroke="{rim}" stroke-width="2.5"/>')
    return out


def box(x, y, w, h, d, col, top=None, side=None):
    """斜 45° 看的盒子：正面 + 顶面 + 右侧面。d 为深度。返回 (front, top, side) 三个部件。"""
    top = top or light(col, .2)
    side = side or dark(col, .2)
    fr = P(R(x, y, w, h, 3), col, g='lin')
    tp = P(poly([(x, y), (x + d * .7, y - d * .7), (x + w + d * .7, y - d * .7), (x + w, y)]), top, g='v')
    sd = P(poly([(x + w, y), (x + w + d * .7, y - d * .7), (x + w + d * .7, y + h - d * .7), (x + w, y + h)]), side, g='v')
    return [tp, sd, fr]


def leaf(cx, cy, L, W, ang, col='#4FA83D', vein=True):
    """一片叶子（尖头），ang 为朝向（度）。"""
    a = math.radians(ang); c, s = math.cos(a), math.sin(a)
    def T(u, v): return (cx + u * c - v * s, cy + u * s + v * c)
    pts = [T(0, 0), T(L * .3, -W * .5), T(L * .7, -W * .4), T(L, 0), T(L * .7, W * .4), T(L * .3, W * .5)]
    out = [P(smooth(pts), col, g='lin')]
    if vein:
        a0, a1 = T(L * .08, 0), T(L * .9, 0)
        out.append(line(f'M{f(a0[0])} {f(a0[1])} L{f(a1[0])} {f(a1[1])}', dark(col, .3), 1.6, .8))
        for k in (.3, .5, .7):
            p0 = T(L * k, 0); p1 = T(L * (k + .12), -W * .3); p2 = T(L * (k + .12), W * .3)
            out.append(line(f'M{f(p0[0])} {f(p0[1])} L{f(p1[0])} {f(p1[1])} M{f(p0[0])} {f(p0[1])} L{f(p2[0])} {f(p2[1])}', dark(col, .25), 1.1, .6))
    return out


def stick(x1, y1, x2, y2, w, col, g='lin'):
    return P(D(f'M{f(x1)} {f(y1)} L{f(x2)} {f(y2)}'), col, line=w, g=g)


def gold_band(cx, cy, rx, ry, w=4):
    return f'<ellipse cx="{f(cx)}" cy="{f(cy)}" rx="{f(rx)}" ry="{f(ry)}" fill="none" stroke="#FFD45A" stroke-width="{w}"/>'


def paisley_band(x, y, w, h, col='#FFD45A', n=6, op=.9):
    """一条小花纹带：圆点 + 小水滴，用在布、盒子、陶器上。"""
    s = ''
    step = w / n
    for i in range(n):
        px = x + step * (i + .5)
        s += f'<circle cx="{f(px)}" cy="{f(y + h / 2)}" r="{f(h * .22)}" fill="{col}" opacity="{op}"/>'
        if i < n - 1:
            s += f'<circle cx="{f(px + step / 2)}" cy="{f(y + h / 2)}" r="{f(h * .1)}" fill="{col}" opacity="{op * .8:.2f}"/>'
    return s
