"""Sadak Rush 主页背景：傍晚的国道。远山偏紫、中景田地和电线杆，公路从地平线一直铺到脚下（车道线和路边物件由代码动起来）。"""
import random
from common import W, H, svg, lg, rg, cloud, bunting

HY = 470          # 地平线
VX = W / 2        # 消失点


def hw(y):        # 路面半宽（和 def.ts 里的 roadHalf 一致）
    return 22 + (y - HY) * 0.53


defs = lg('sky', [(0, '#3a4fa8'), (.18, '#7a6fd0'), (.33, '#f19ab0'), (.42, '#ffc98a')])
defs += rg('sun', [(0, '#fff3cf', 1), (.3, '#ffd27a', .85), (1, '#ff9f6a', 0)])
defs += lg('hillA', [(0, '#a88fd0'), (1, '#c7a6d8')])
defs += lg('hillB', [(0, '#6f8fd0'), (1, '#8aa6d8')])
defs += lg('field', [(0, '#9fcf6a'), (.4, '#6fb04a'), (1, '#3f8a3a')])
defs += lg('road', [(0, '#6b6f86'), (.5, '#4d5168'), (1, '#3a3d52')])
b = f'<rect width="{W}" height="{H}" fill="url(#sky)"/>'
b += f'<circle cx="{VX+120}" cy="{HY-40}" r="260" fill="url(#sun)"/>'
b += f'<circle cx="{VX+120}" cy="{HY-40}" r="52" fill="#fff1c9"/>'
for x, y, s, op in [(110, 170, .8, .45), (600, 120, .7, .4), (520, 300, .55, .35)]:
    b += cloud(x, y, s, op, '#ffe6ef', '#e3b6cf')
# 远山两层
r = random.Random(5)
pts = ' '.join(f'{x},{HY-40-r.randint(0,70)}' for x in range(-40, W + 80, 60))
b += f'<polygon points="-40,{HY} {pts} {W+40},{HY}" fill="url(#hillA)" opacity=".9"/>'
pts = ' '.join(f'{x},{HY-10-r.randint(0,40)}' for x in range(-30, W + 60, 45))
b += f'<polygon points="-40,{HY} {pts} {W+40},{HY}" fill="url(#hillB)" opacity=".95"/>'
# 田地（带一条条田垄）
b += f'<rect y="{HY}" width="{W}" height="{H-HY}" fill="url(#field)"/>'
for i in range(1, 16):
    y = HY + (i / 16) ** 2 * (H - HY)
    b += f'<path d="M0,{y:.0f} H{W}" stroke="#2f6a2e" stroke-opacity="{.10+i*.01:.2f}" stroke-width="{1+i*.35:.1f}"/>'
for k in range(-6, 7):  # 往消失点汇聚的田埂
    b += f'<path d="M{VX+k*14},{HY} L{VX+k*260},{H}" stroke="#e6d27a" stroke-opacity=".18" stroke-width="3"/>'
# 远处一排树和村子剪影
for x in range(-10, W, 26):
    if abs(x - VX) < 40:
        continue
    h = r.randint(10, 22)
    b += f'<ellipse cx="{x}" cy="{HY-h/2+4}" rx="14" ry="{h/2+4}" fill="#4f7f4a" opacity=".8"/>'
# 公路：路肩红白相间 + 路面
yb = H
b += f'<polygon points="{VX-hw(HY)},{HY} {VX+hw(HY)},{HY} {VX+hw(yb)},{yb} {VX-hw(yb)},{yb}" fill="url(#road)"/>'
seg = 18
for i in range(seg):
    y0 = HY + (i / seg) ** 2 * (H - HY)
    y1 = HY + ((i + 1) / seg) ** 2 * (H - HY)
    c = '#ff5d5d' if i % 2 else '#ffffff'
    for sgn in (-1, 1):
        a0, a1 = hw(y0), hw(y1)
        w0, w1 = a0 * .07 + 2, a1 * .07 + 2
        b += (f'<polygon points="{VX+sgn*a0},{y0} {VX+sgn*(a0+w0)},{y0} {VX+sgn*(a1+w1)},{y1} {VX+sgn*a1},{y1}" fill="{c}"/>')
# 路面上左上光的一道亮
b += f'<polygon points="{VX-hw(HY)},{HY} {VX-hw(HY)+6},{HY} {VX-hw(yb)*.55},{yb} {VX-hw(yb)*.8},{yb}" fill="#fff" opacity=".06"/>'
# 顶上彩旗
b += bunting(-10, 40, 300, 10, 36, 9, ['#ff5d8f', '#ffd166', '#2ec4b6', '#ff9f1c'], 22, 5)
b += bunting(420, 10, 730, 50, 36, 9, ['#2ec4b6', '#ff9f1c', '#ff5d8f', '#ffd166'], 22, 6)
open('out/sadak_menu.svg', 'w').write(svg(b, defs))
print('ok')
