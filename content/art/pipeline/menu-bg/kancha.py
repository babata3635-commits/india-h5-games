"""Kancha Blast 主页背景：傍晚的巷子。远处屋顶剪影 + 串灯，中景老墙（窗、门、粉笔画），近景土地上画着弹珠圈。
串灯灯泡的位置写进 out/kancha_bulbs.json，代码里按这个位置让它们一闪一闪。"""
import json
import random
from common import W, H, svg, lg, rg, bunting

r = random.Random(9)
defs = lg('sky', [(0, '#2a1f5e'), (.18, '#5a2f86'), (.3, '#c4508a'), (.38, '#ff9a6a')])
defs += lg('roof', [(0, '#3a2a6a'), (1, '#2c2258')])
defs += lg('wallA', [(0, '#f0b27a'), (1, '#d9895a')])
defs += lg('wallB', [(0, '#7cc6b8'), (1, '#4f9e96')])
defs += lg('ground', [(0, '#c99a6a'), (1, '#9c6f48')])
defs += lg('foot', [(0, '#1d2b53'), (1, '#1d2b53')]).replace('stop-color="#1d2b53"/>', 'stop-color="#1d2b53" stop-opacity="0"/>', 1).replace('<stop offset="1" stop-color="#1d2b53"/>', '<stop offset="1" stop-color="#1d2b53" stop-opacity=".3"/>')
defs += ('<filter id="plaster"><feTurbulence type="fractalNoise" baseFrequency=".035 .6" numOctaves="3" seed="4"/>'
         '<feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1.2 -.2"/></filter>')
defs += rg('glow', [(0, '#ffe7a0', .9), (1, '#ffe7a0', 0)])
b = f'<rect width="{W}" height="{H}" fill="url(#sky)"/>'
for _ in range(40):
    b += f'<circle cx="{r.randint(0,W)}" cy="{r.randint(0,420)}" r="{r.uniform(.8,2.2):.1f}" fill="#fff" opacity="{r.uniform(.3,.8):.2f}"/>'
# 远处屋顶
x = -10
while x < W:
    w = r.randint(70, 140)
    h = r.randint(80, 190)
    b += f'<rect x="{x}" y="{600-h}" width="{w}" height="{h+60}" fill="url(#roof)"/>'
    if r.random() < .5:
        b += f'<rect x="{x+12}" y="{600-h-26}" width="30" height="26" rx="6" fill="#2c2258"/>'
    for wy in range(600 - h + 18, 600, 30):
        for wx in range(x + 10, x + w - 14, 26):
            if r.random() < .3:
                b += f'<rect x="{wx}" y="{wy}" width="10" height="14" rx="2" fill="#ffcf6a" opacity=".75"/>'
    x += w + r.randint(0, 12)
# 串灯（两串，挂在屋顶之间）
bulbs = []
for (x1, y1, x2, y2, sag) in [(-10, 470, 360, 430, 70), (360, 430, 730, 480, 70)]:
    cx, cy = (x1 + x2) / 2, max(y1, y2) + sag
    b += f'<path d="M{x1},{y1} Q{cx},{cy} {x2},{y2}" stroke="#1d1440" stroke-width="2.5" fill="none"/>'
    for i in range(1, 12):
        t = i / 12
        px = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t * t * x2
        py = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * cy + t * t * y2 + 8
        c = ['#ffd166', '#ff7aa8', '#7cf0e0', '#ffb04a'][i % 4]
        b += f'<circle cx="{px:.0f}" cy="{py:.0f}" r="22" fill="url(#glow)" opacity=".55"/><circle cx="{px:.0f}" cy="{py:.0f}" r="6" fill="{c}" stroke="#1d1440" stroke-width="1.5"/>'
        bulbs.append([round(px), round(py), c])
json.dump(bulbs, open('out/kancha_bulbs.json', 'w'))
# 中景老墙：两段颜色，带窗和门、剥落的灰泥、粉笔画
b += f'<rect x="0" y="600" width="380" height="520" fill="url(#wallA)" stroke="#1d2b53" stroke-width="3"/>'
b += f'<rect x="380" y="600" width="340" height="520" fill="url(#wallB)" stroke="#1d2b53" stroke-width="3"/>'
b += f'<rect x="0" y="600" width="{W}" height="14" fill="#fff" opacity=".25"/>'
for (wx, wy, c) in [(70, 690, '#2ec4b6'), (230, 690, '#ff5d8f'), (470, 680, '#ffd166')]:
    b += (f'<rect x="{wx}" y="{wy}" width="90" height="120" rx="44" fill="#2a1f5e" stroke="#1d2b53" stroke-width="4"/>'
          f'<path d="M{wx+45},{wy} v120 M{wx},{wy+60} h90" stroke="{c}" stroke-width="5"/>'
          f'<rect x="{wx-8}" y="{wy+118}" width="106" height="12" rx="4" fill="#8a5a3a" stroke="#1d2b53" stroke-width="3"/>'
          f'<rect x="{wx+8}" y="{wy+10}" width="14" height="40" rx="6" fill="#ffcf6a" opacity=".55"/>')
# 门
b += (f'<rect x="590" y="770" width="100" height="350" rx="8" fill="#8a3f2a" stroke="#1d2b53" stroke-width="4"/>'
      f'<path d="M640,770 v350" stroke="#1d2b53" stroke-width="3"/><circle cx="628" cy="950" r="5" fill="#ffd166"/><circle cx="652" cy="950" r="5" fill="#ffd166"/>')
# 墙面质感：细噪点 + 墙脚压暗；墙根几盆花
b += f'<rect x="0" y="600" width="{W}" height="510" filter="url(#plaster)" opacity=".12"/>'
b += f'<rect x="0" y="1020" width="{W}" height="90" fill="url(#foot)"/>'
for (px, c) in [(30, '#ff5d8f'), (520, '#ffd166')]:
    b += (f'<path d="M{px},1080 h56 l-8,30 h-40z" fill="#c4603e" stroke="#1d2b53" stroke-width="3"/>'
          f'<circle cx="{px+16}" cy="1066" r="16" fill="#4f9a4a" stroke="#1d2b53" stroke-width="3"/>'
          f'<circle cx="{px+38}" cy="1062" r="18" fill="#5fb05a" stroke="#1d2b53" stroke-width="3"/>'
          f'<circle cx="{px+22}" cy="1052" r="7" fill="{c}"/><circle cx="{px+42}" cy="1048" r="7" fill="{c}"/>')
# 粉笔画：板球三柱门 + 跳房子格
b += '<g stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".75" fill="none">'
b += '<path d="M150,1000 v100 M170,1000 v100 M190,1000 v100 M146,998 h48"/>'
b += '<path d="M260,1040 q30,-30 60,0 M300,1000 l20,-10"/>'
b += '</g>'
# 地面 + 弹珠圈
b += f'<rect y="1110" width="{W}" height="{H-1110}" fill="url(#ground)"/>'
b += f'<rect y="1110" width="{W}" height="10" fill="#1d2b53" opacity=".25"/>'
for _ in range(90):
    b += f'<circle cx="{r.randint(0,W)}" cy="{r.randint(1125,H)}" r="{r.uniform(1,3):.1f}" fill="#6f4a2e" opacity=".35"/>'
b += '<ellipse cx="360" cy="1300" rx="250" ry="80" fill="none" stroke="#fff" stroke-width="6" stroke-dasharray="26 12" opacity=".7"/>'
for (mx, my, c) in [(300, 1290, '#4cc9f0'), (340, 1312, '#ff5d8f'), (400, 1296, '#80ed99'), (450, 1320, '#ffd166'), (230, 1360, '#9b8fd6')]:
    b += (f'<ellipse cx="{mx}" cy="{my+9}" rx="12" ry="4" fill="#1d2b53" opacity=".25"/>'
          f'<circle cx="{mx}" cy="{my}" r="11" fill="{c}" stroke="#1d2b53" stroke-width="2"/>'
          f'<circle cx="{mx-4}" cy="{my-4}" r="3.5" fill="#fff" opacity=".8"/>')
# 顶上彩旗
b += bunting(-10, 30, 300, 10, 30, 9, ['#ff5d8f', '#ffd166', '#2ec4b6', '#ff9f1c'], 22, 7)
b += bunting(420, 10, 730, 40, 30, 9, ['#2ec4b6', '#ff9f1c', '#ff5d8f', '#ffd166'], 22, 8)
open('out/kancha_menu.svg', 'w').write(svg(b, defs))
print(len(bulbs))
