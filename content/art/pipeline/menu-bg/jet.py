"""Jugaad Jet 主页背景：黄昏前的城市天空。远景圆顶/宣礼塔剪影，中景屋顶水箱和晾衣绳，近景护墙 + 顶角彩旗。"""
import random
from common import W, H, svg, lg, rg, cloud, bunting, marigolds

rnd = random.Random(7)
defs = lg('sky', [(0, '#2f6fd0'), (.38, '#6fb2ec'), (.62, '#b9dcf2'), (.74, '#ffe2b0'), (1, '#ffc98a')])
defs += rg('sun', [(0, '#fff6d6', 1), (.25, '#ffe08a', .9), (.6, '#ffc75a', .25), (1, '#ffc75a', 0)])
defs += lg('far', [(0, '#a9b8e0'), (1, '#c9c6e6')])
defs += lg('mid', [(0, '#7d87c4'), (1, '#5e5ea8')])
defs += lg('haze', [(0, '#ffe7c4'), (1, '#ffe7c4')])
defs += lg('wall', [(0, '#e98a4f'), (1, '#b9542e')])

b = f'<rect width="{W}" height="{H}" fill="url(#sky)"/>'
b += f'<circle cx="560" cy="980" r="300" fill="url(#sun)"/>'
b += '<circle cx="560" cy="980" r="62" fill="#fff4cf" opacity=".95"/>'
# 高空薄云（会被代码里飘动的云盖住一部分）
for x, y, s, op in [(120, 210, .9, .55), (610, 150, .7, .45), (90, 620, .8, .5), (650, 520, 1.0, .5)]:
    b += cloud(x, y, s, op)


def skyline(base, hmin, hmax, fill, win, seed, domes=True, step=(34, 70)):
    r = random.Random(seed)
    out = f'<g fill="{fill}">'
    x = -20
    wins = ''
    while x < W + 20:
        w = r.randint(*step)
        h = r.randint(hmin, hmax)
        out += f'<rect x="{x}" y="{base-h}" width="{w}" height="{h+400}"/>'
        kind = r.random()
        if domes and kind < .16:  # 圆顶 + 尖
            out += f'<path d="M{x+4},{base-h} Q{x+w/2},{base-h-w*.9} {x+w-4},{base-h}Z"/>'
            out += f'<rect x="{x+w/2-1.5}" y="{base-h-w*.9-14}" width="3" height="16"/>'
        elif domes and kind < .26:  # 宣礼塔
            tx = x + w / 2
            out += f'<rect x="{tx-6}" y="{base-h-70}" width="12" height="70"/><path d="M{tx-10},{base-h-70} Q{tx},{base-h-98} {tx+10},{base-h-70}Z"/>'
        elif kind < .5:  # 屋顶水箱
            out += f'<rect x="{x+w*.25}" y="{base-h-18}" width="{w*.35}" height="18" rx="5"/>'
        for wy in range(base - h + 14, base, 22):
            for wx in range(int(x) + 8, int(x + w) - 8, 14):
                if r.random() < .35:
                    wins += f'<rect x="{wx}" y="{wy}" width="5" height="8" rx="1"/>'
        x += w + r.randint(-6, 4)
    out += '</g>'
    return out + f'<g fill="{win}" opacity=".55">{wins}</g>'


# 远景：低饱和、偏蓝紫，带一层暖色雾
b += skyline(1150, 120, 300, 'url(#far)', '#fff1d0', 3)
b += f'<rect y="1040" width="{W}" height="140" fill="url(#haze)" opacity=".28"/>'
# 中景：彩色楼 + 水箱 + 晾衣绳
r2 = random.Random(11)
pal = ['#f2a65a', '#e8737a', '#7cc6b8', '#f7d06b', '#9b8fd6', '#ef8f6b']
x = -10
mid = ''
while x < W:
    w = r2.randint(80, 130)
    h = r2.randint(110, 200)
    c = r2.choice(pal)
    top = 1290 - h
    mid += (f'<rect x="{x}" y="{top}" width="{w}" height="{h+300}" fill="{c}" stroke="#1d2b53" stroke-width="3"/>'
            f'<rect x="{x+w-16}" y="{top}" width="16" height="{h+300}" fill="#1d2b53" opacity=".18"/>'
            f'<rect x="{x}" y="{top}" width="{w}" height="10" fill="#fff" opacity=".35"/>')
    for wy in range(top + 26, 1290, 46):
        for wx in range(x + 14, x + w - 30, 34):
            mid += (f'<rect x="{wx}" y="{wy}" width="18" height="24" rx="3" fill="#2a3a6e" stroke="#1d2b53" stroke-width="2"/>'
                    f'<rect x="{wx+2}" y="{wy+2}" width="6" height="10" fill="#9fd0ff" opacity=".7"/>')
    if r2.random() < .6:  # 黑色塑料水箱
        tx = x + r2.randint(10, max(11, w - 50))
        mid += (f'<rect x="{tx}" y="{top-40}" width="38" height="40" rx="8" fill="#2b2f45" stroke="#1d2b53" stroke-width="3"/>'
                f'<rect x="{tx+6}" y="{top-34}" width="7" height="28" rx="3" fill="#fff" opacity=".25"/>'
                f'<rect x="{tx+12}" y="{top-48}" width="14" height="10" rx="3" fill="#2b2f45"/>')
    if r2.random() < .4:  # 天线
        ax = x + w * .7
        mid += f'<path d="M{ax},{top} v-46 M{ax-14},{top-36} h28 M{ax-10},{top-26} h20" stroke="#1d2b53" stroke-width="3"/>'
    x += w + r2.randint(6, 20)
# 晾衣绳
for (x1, y1, x2, y2) in [(30, 1150, 250, 1170), (430, 1140, 690, 1160)]:
    mid += f'<path d="M{x1},{y1} Q{(x1+x2)/2},{y1+26} {x2},{y2}" stroke="#1d2b53" stroke-width="2" fill="none"/>'
    for i in range(1, 6):
        t = i / 6
        px = x1 + (x2 - x1) * t
        py = y1 + 26 * 4 * t * (1 - t) * .5 + (y2 - y1) * t
        c = r2.choice(['#ff5d8f', '#ffd166', '#4cc9f0', '#80ed99', '#ff9f1c'])
        mid += f'<path d="M{px-12},{py} h24 l-3,30 h-18z" fill="{c}" stroke="#1d2b53" stroke-width="2"/>'
b += mid
# 近景：护墙 + 卡车画花边
b += f'<rect y="1330" width="{W}" height="{H-1330}" fill="url(#wall)"/>'
b += f'<rect y="1330" width="{W}" height="22" fill="#ffd166" stroke="#1d2b53" stroke-width="3"/>'
for i in range(0, W, 48):
    b += (f'<path d="M{i},1352 l24,26 l24,-26z" fill="#2ec4b6" stroke="#1d2b53" stroke-width="2"/>'
          f'<circle cx="{i+24}" cy="1366" r="5" fill="#ff5d8f"/>')
b += f'<rect y="1378" width="{W}" height="6" fill="#1d2b53" opacity=".35"/>'
# 顶角：彩旗和花串遮边
b += bunting(-10, 70, 300, 30, 40, 9, ['#ff5d8f', '#ffd166', '#2ec4b6', '#9b8fd6', '#ff9f1c'], 24, 1)
b += bunting(420, 30, 730, 80, 40, 9, ['#2ec4b6', '#ff9f1c', '#ff5d8f', '#ffd166', '#9b8fd6'], 24, 2)
b += marigolds(-10, 0, 140, -10, 60, 8, 3) + marigolds(590, -10, 730, 0, 60, 8, 4)
open('out/jet_menu.svg', 'w').write(svg(b, defs))
print('ok')
