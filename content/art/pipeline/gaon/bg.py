"""Gaon Raste 背景：远景（暖色晨光田野 + 偏蓝紫的远山，模糊）、可平铺的草地（游戏区地面）、近景（左右上角垂下的树叶和万寿菊花环）。"""
import os, sys, math, random
sys.path.insert(0, os.path.dirname(__file__))
out = sys.argv[1]
INK = '#1D2B53'
items = []


def save(name, w, h, body, defs=''):
    os.makedirs(f'{out}/gaon_bg', exist_ok=True)
    open(f'{out}/gaon_bg/{name}.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><defs>{defs}</defs>{body}</svg>')
    items.append({'pack': 'gaon_bg', 'name': name, 'w': w, 'h': h})


R = random.Random(11)
# 远景 720×1280：上方天空，往下层层田野（低饱和，偏蓝紫）
hills = ''
for i, (y, c, amp) in enumerate([(300, '#B7B3D6', 40), (380, '#A9BFA0', 30), (470, '#9DB884', 24), (580, '#8FB070', 18)]):
    pts = ' '.join(f'L{x} {y + math.sin(x / (90 + i * 30) + i) * amp + math.sin(x / 37 + i * 2) * amp * .25:.1f}' for x in range(0, 741, 20))
    hills += f'<path d="M0 1280 L0 {y} {pts} L720 1280 Z" fill="{c}"/>'
    for _ in range(10 + i * 6):  # 远处的小树和房子剪影
        x = R.uniform(0, 720); yy = y + math.sin(x / (90 + i * 30) + i) * amp + 6
        s = 4 + i * 3
        hills += f'<circle cx="{x:.0f}" cy="{yy - s:.0f}" r="{s}" fill="{c}" stroke="{INK}" stroke-opacity=".12" stroke-width="1.5"/>' if R.random() < .7 else f'<path d="M{x - s} {yy} v-{s} l{s} -{s * .8} l{s} {s * .8} v{s}z" fill="#E8D3B0" opacity=".6"/>'
fields = ''.join(f'<path d="M0 {650 + i * 70} Q360 {620 + i * 70 + R.uniform(-20, 20):.0f} 720 {660 + i * 70}" stroke="#7FA35A" stroke-width="{3 + i}" fill="none" opacity=".35"/>' for i in range(10))
save('bg_gaon', 720, 1280,
     '<rect width="720" height="1280" fill="url(#sky)"/>'
     '<circle cx="540" cy="190" r="70" fill="#FFF3B0" opacity=".85" filter="url(#b)"/><circle cx="540" cy="190" r="44" fill="#FFE58A"/>'
     + ''.join(f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{rx * .3:.0f}" fill="#fff" opacity=".5" filter="url(#b)"/>' for x, y, rx in [(120, 140, 90), (330, 90, 70), (620, 300, 80)])
     + f'<g filter="url(#b2)">{hills}</g>' + fields
     + '<rect width="720" height="1280" fill="url(#haze)"/>',
     '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6C98E"/><stop offset=".25" stop-color="#FBE2B0"/><stop offset=".5" stop-color="#CFE0B0"/><stop offset="1" stop-color="#7EA85A"/></linearGradient>'
     '<linearGradient id="haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5B2A6E" stop-opacity="0"/><stop offset=".6" stop-color="#5B2A6E" stop-opacity=".05"/><stop offset="1" stop-color="#1D2B53" stop-opacity=".25"/></linearGradient>'
     '<filter id="b"><feGaussianBlur stdDeviation="14"/></filter><filter id="b2"><feGaussianBlur stdDeviation="1.6"/></filter>')

# 草地 256×256，无缝：两层 stitchTiles 噪声做明暗斑驳 + 手绘小草叶
blades = ''
for _ in range(90):
    x, y = R.uniform(0, 256), R.uniform(0, 256)
    c = R.choice(['#6FAE45', '#8CC25A', '#5E9C3A', '#9ACB66'])
    for ox in (-256, 0, 256):
        for oy in (-256, 0, 256):
            X, Y = x + ox, y + oy
            if -10 < X < 266 and -10 < Y < 266:
                blades += f'<path d="M{X:.1f} {Y:.1f} q{R.uniform(-3, 3):.1f} -5 {R.uniform(-4, 4):.1f} -9" stroke="{c}" stroke-width="1.8" fill="none" stroke-linecap="round" opacity=".7"/>'
save('grass', 256, 256,
     '<rect width="256" height="256" fill="#86BD55"/>'
     '<rect width="256" height="256" filter="url(#n1)" opacity=".55"/>'
     '<rect width="256" height="256" filter="url(#n2)" opacity=".25"/>' + blades,
     '<filter id="n1" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="3" stitchTiles="stitch" seed="4"/>'
     '<feColorMatrix type="matrix" values="0 0 0 .55 -.05  0 0 0 .75 .05  0 0 0 .3 0  0 0 0 0 1"/></filter>'
     '<filter id="n2" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" stitchTiles="stitch" seed="9"/>'
     '<feColorMatrix type="matrix" values="0 0 0 .5 0  0 0 0 .6 0  0 0 0 .2 0  0 0 0 0 1"/></filter>')


# 近景：左上角垂下的芒果树枝 + 一串万寿菊花环（右上角用镜像）
def leaf(x, y, a, s, c):
    return (f'<g transform="translate({x:.1f} {y:.1f}) rotate({a:.0f}) scale({s:.2f})">'
            f'<path d="M0 0 Q18 -14 48 0 Q18 14 0 0 Z" fill="url(#lf{c})" stroke="{INK}" stroke-width="3"/>'
            f'<path d="M4 0 H42" stroke="#3E7A2E" stroke-width="1.5"/><path d="M10 -3 Q22 -8 34 -4" stroke="#C9F28A" stroke-width="2" fill="none" opacity=".6"/></g>')


br = f'<path d="M-20 30 Q120 60 230 30 Q280 20 330 46" stroke="{INK}" stroke-width="16" fill="none" stroke-linecap="round"/><path d="M-20 30 Q120 60 230 30 Q280 20 330 46" stroke="#8A5A34" stroke-width="10" fill="none" stroke-linecap="round"/>'
for i in range(34):
    t = i / 33; x = -10 + t * 330; y = 34 + math.sin(t * 3) * 10
    br += leaf(x, y + R.uniform(-6, 30), R.uniform(40, 140), R.uniform(.8, 1.25), R.randint(0, 1))
gar = ''
for i in range(22):
    t = i / 21; x = 20 + t * 300; y = 60 + math.sin(t * math.pi) * 80
    c = '#FF9F1C' if i % 3 else '#FFC93C'
    gar += ''.join(f'<circle cx="{x + math.cos(a) * 6:.1f}" cy="{y + math.sin(a) * 6:.1f}" r="6.5" fill="{c}" stroke="{INK}" stroke-width="1.6"/>' for a in [k * math.pi / 3 for k in range(6)]) + f'<circle cx="{x:.1f}" cy="{y:.1f}" r="5" fill="#E8641C"/>'
gar += f'<path d="M320 60 v50" stroke="{INK}" stroke-width="2"/>' + ''.join(f'<circle cx="320" cy="{116 + k * 14}" r="7" fill="#FF9F1C" stroke="{INK}" stroke-width="1.6"/>' for k in range(3))
save('near', 360, 260, br + gar,
     '<linearGradient id="lf0" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9CD66A"/><stop offset=".5" stop-color="#4E9F3D"/><stop offset="1" stop-color="#2F5E4A"/></linearGradient>'
     '<linearGradient id="lf1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#B5E07A"/><stop offset=".5" stop-color="#6BB04A"/><stop offset="1" stop-color="#3A6A50"/></linearGradient>')

import json
m = f'{out}/manifest.json'
cur = json.load(open(m))
cur = [i for i in cur if i['pack'] != 'gaon_bg'] + items
json.dump(cur, open(m, 'w'))
print('bg', len(items))
