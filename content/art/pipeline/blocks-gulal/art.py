"""Rangoli Blocks + Gulal Sort 美术：代码绘制 SVG，风格对齐 content/art/style-guide.md（深蓝描边、扁平、左上高光）。"""
import json, math, os, sys, random
out = sys.argv[1]
INK = '#1D2B53'
items = []
def save(pack, name, w, h, body, defs=''):
    os.makedirs(f'{out}/{pack}', exist_ok=True)
    open(f'{out}/{pack}/{name}.svg', 'w').write(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><defs>{defs}</defs>{body}</svg>')
    items.append({'pack': pack, 'name': name, 'w': w, 'h': h})

def shade(hex_, k):
    h = hex_.lstrip('#'); r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    f = (lambda v: int(v + (255 - v) * k)) if k > 0 else (lambda v: int(v * (1 + k)))
    return '#%02x%02x%02x' % (f(r), f(g), f(b))

# ═════════════ Rangoli Blocks
BLOCK = ['#F2542D', '#FF9F1C', '#FFC93C', '#5BBA47', '#1FA398', '#3B82F6', '#E84A7F']
B = 96
def petal_motif(cx, cy, r, col, op):
    s = ''
    for i in range(8):
        a = i * math.pi / 4
        x, y = cx + math.cos(a) * r * .55, cy + math.sin(a) * r * .55
        s += f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{r * .32:.1f}" ry="{r * .16:.1f}" transform="rotate({math.degrees(a):.0f} {x:.1f} {y:.1f})" fill="{col}" opacity="{op}"/>'
    return s + f'<circle cx="{cx}" cy="{cy}" r="{r * .18:.1f}" fill="{col}" opacity="{op + .15}"/>'
for i, col in enumerate(BLOCK, 1):
    body = (f'<rect x="4" y="8" width="88" height="84" rx="16" fill="{shade(col, -.35)}" stroke="{INK}" stroke-width="5"/>'
            f'<rect x="4" y="4" width="88" height="80" rx="16" fill="{col}" stroke="{INK}" stroke-width="5"/>'
            f'<rect x="12" y="11" width="72" height="66" rx="11" fill="{shade(col, .18)}"/>'
            + petal_motif(48, 44, 30, '#FFF4DC', .42) +
            f'<path d="M16 26 Q17 15 30 14 L46 14" stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none" opacity=".55"/>')
    save('blocks', f'block_{i}', B, B, body)
save('blocks', 'cell', B, B,
     f'<rect x="5" y="5" width="86" height="86" rx="14" fill="#2a1d4f" opacity=".55"/>'
     f'<rect x="5" y="5" width="86" height="86" rx="14" fill="none" stroke="#fff4dc" stroke-width="2" opacity=".12"/>'
     + petal_motif(48, 48, 22, '#fff4dc', .06))
# 棋盘外框（8×8×80 = 640 + 边 24）
BW = 688
corner = lambda x, y: petal_motif(x, y, 26, '#FFC93C', .9) + f'<circle cx="{x}" cy="{y}" r="7" fill="{INK}"/>'
save('blocks', 'board', BW, BW,
     f'<rect x="6" y="14" width="{BW - 12}" height="{BW - 18}" rx="40" fill="#0f0a2a" opacity=".45"/>'
     f'<rect x="6" y="6" width="{BW - 12}" height="{BW - 18}" rx="40" fill="#7a2a4d" stroke="{INK}" stroke-width="6"/>'
     f'<rect x="18" y="18" width="{BW - 36}" height="{BW - 42}" rx="30" fill="#3a1840" stroke="#FFC93C" stroke-width="3" stroke-dasharray="3 9" stroke-linecap="round"/>'
     + ''.join(corner(x, y) for x, y in [(30, 30), (BW - 30, 30), (30, BW - 36), (BW - 30, BW - 36)]))
# 托盘底座（三块待放的块下面）
save('blocks', 'tray', 210, 190,
     f'<rect x="6" y="10" width="198" height="174" rx="32" fill="#0f0a2a" opacity=".3"/>'
     f'<rect x="6" y="6" width="198" height="172" rx="32" fill="#fff4dc" opacity=".14" stroke="#fff4dc" stroke-opacity=".35" stroke-width="3"/>')
# 消行时的光带
save('blocks', 'beam', 64, 64,
     '<rect width="64" height="64" fill="url(#g)"/>',
     '<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff8d0" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>')
# 背景：白天的院子 + 大朵 rangoli
W_, H_ = 720, 1280
def rangoli(cx, cy, R, cols, op=1):
    s = ''
    for ring, (r, n, col) in enumerate(zip([R, R * .74, R * .5, R * .28], [16, 12, 8, 6], cols)):
        for i in range(n):
            a = i * 2 * math.pi / n + ring * .2
            x, y = cx + math.cos(a) * r * .72, cy + math.sin(a) * r * .72
            s += f'<ellipse cx="{x:.0f}" cy="{y:.0f}" rx="{r * .3:.0f}" ry="{r * .13:.0f}" transform="rotate({math.degrees(a):.0f} {x:.0f} {y:.0f})" fill="{col}" opacity="{op}"/>'
    return s + f'<circle cx="{cx}" cy="{cy}" r="{R * .14:.0f}" fill="{cols[0]}" opacity="{op}"/>'
rnd = random.Random(3)
dots = ''.join(f'<circle cx="{rnd.uniform(0, W_):.0f}" cy="{rnd.uniform(0, H_):.0f}" r="{rnd.uniform(2, 5):.1f}" fill="#fff4dc" opacity="{rnd.uniform(.1, .3):.2f}"/>' for _ in range(120))
save('blocks_bg', 'bg_rangoli', W_, H_,
     f'<rect width="{W_}" height="{H_}" fill="url(#bg)"/>{dots}'
     + rangoli(120, 160, 190, ['#FFC93C', '#FF9F1C', '#E84A7F', '#FFF4DC'], .16)
     + rangoli(640, 1150, 260, ['#FFC93C', '#5BBA47', '#1FA398', '#FFF4DC'], .14)
     + rangoli(660, 300, 120, ['#FFF4DC', '#FFC93C', '#E84A7F', '#FF9F1C'], .12)
     + rangoli(60, 1000, 150, ['#FFF4DC', '#7FD1F2', '#FFC93C', '#E84A7F'], .12)
     + ''.join(f'<path d="M0 {y} Q180 {y - 30} 360 {y} T720 {y}" stroke="#FFC93C" stroke-width="3" fill="none" opacity=".12" stroke-dasharray="2 14" stroke-linecap="round"/>' for y in range(80, 1280, 160))
     + f'<rect width="{W_}" height="{H_}" fill="url(#vig)"/>',
     '<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b8325f"/><stop offset=".5" stop-color="#8a2a5a"/><stop offset="1" stop-color="#4a1d4f"/></linearGradient>'
     '<radialGradient id="vig" cx=".5" cy=".45" r=".8"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#1a0820" stop-opacity=".5"/></radialGradient>')

# ═════════════ Gulal Sort
GULAL = ['#E84A7F', '#FFC93C', '#5BBA47', '#3B82F6', '#7B4FC9', '#FF9F1C', '#E23B3B', '#1FA398', '#8B5A2B', '#F4EFE6']
# 每层彩粉：宽 88，高 60，顶部是小土堆，带颗粒
LW, LH = 88, 60
for i, col in enumerate(GULAL, 1):
    rr = random.Random(i)
    grains = ''.join(f'<circle cx="{rr.uniform(6, LW - 6):.1f}" cy="{rr.uniform(14, LH - 4):.1f}" r="{rr.uniform(1, 2.4):.1f}" fill="{shade(col, rr.choice([.35, -.25]))}" opacity=".7"/>' for _ in range(34))
    body = (f'<path d="M0 10 Q22 2 44 6 Q66 2 88 10 L88 {LH} L0 {LH} Z" fill="{col}"/>'
            f'{grains}'
            f'<path d="M0 10 Q22 2 44 6 Q66 2 88 10" stroke="{shade(col, .35)}" stroke-width="3" fill="none"/>'
            f'<rect x="0" y="{LH - 5}" width="{LW}" height="5" fill="{shade(col, -.2)}" opacity=".6"/>')
    save('gulal', f'layer_{i}', LW, LH, body)
save('gulal', 'layer_hidden', LW, LH,
     f'<path d="M0 10 Q22 2 44 6 Q66 2 88 10 L88 {LH} L0 {LH} Z" fill="#5d5275"/>'
     + ''.join(f'<circle cx="{x}" cy="{y}" r="1.8" fill="#8a80a8" opacity=".6"/>' for x, y in [(12, 20), (30, 44), (60, 24), (76, 48), (48, 52), (20, 52), (70, 16)])
     + '<path d="M35 24 Q35 14 44 14 Q54 14 54 23 Q54 29 46 33 Q44 34 44 39" stroke="#cfc6e6" stroke-width="6" fill="none" stroke-linecap="round"/>'
     + '<circle cx="44" cy="49" r="3.8" fill="#cfc6e6"/>')
# 最底下一层：下边圆角和瓶底一致
for i, col in enumerate(GULAL, 1):
    rr = random.Random(i)
    grains = ''.join(f'<circle cx="{rr.uniform(10, LW - 10):.1f}" cy="{rr.uniform(14, LH - 10):.1f}" r="{rr.uniform(1, 2.4):.1f}" fill="{shade(col, rr.choice([.35, -.25]))}" opacity=".7"/>' for _ in range(30))
    save('gulal', f'layerb_{i}', LW, LH,
         f'<path d="M0 10 Q22 2 44 6 Q66 2 88 10 L88 {LH - 22} Q88 {LH} 66 {LH} L22 {LH} Q0 {LH} 0 {LH - 22} Z" fill="{col}"/>{grains}'
         f'<path d="M0 10 Q22 2 44 6 Q66 2 88 10" stroke="{shade(col, .35)}" stroke-width="3" fill="none"/>')
save('gulal', 'layerb_hidden', LW, LH,
     f'<path d="M0 10 Q22 2 44 6 Q66 2 88 10 L88 {LH - 22} Q88 {LH} 66 {LH} L22 {LH} Q0 {LH} 0 {LH - 22} Z" fill="#5d5275"/>'
     '<path d="M35 22 Q35 12 44 12 Q54 12 54 21 Q54 27 46 31 Q44 32 44 37" stroke="#cfc6e6" stroke-width="6" fill="none" stroke-linecap="round"/>'
     '<circle cx="44" cy="46" r="3.8" fill="#cfc6e6"/>')
# 关卡按钮：装满彩粉的陶罐
save('gulal', 'pot', 112, 112,
     f'<ellipse cx="56" cy="104" rx="38" ry="6" fill="#1D2B53" opacity=".25"/>'
     f'<path d="M22 44 Q8 70 26 92 Q40 106 56 106 Q72 106 86 92 Q104 70 90 44 Z" fill="#c9733a" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
     f'<path d="M28 70 Q56 82 84 70" stroke="#FFC93C" stroke-width="4" fill="none"/>'
     + ''.join(f'<circle cx="{x}" cy="84" r="3.4" fill="#FFF4DC"/>' for x in (38, 56, 74)) +
     f'<ellipse cx="56" cy="42" rx="38" ry="12" fill="#e08a4a" stroke="{INK}" stroke-width="5"/>'
     f'<path d="M24 40 Q32 18 46 26 Q56 10 68 24 Q82 16 88 40 Z" fill="#E84A7F" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
     f'<path d="M40 30 Q48 22 56 28" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".5"/>'
     f'<path d="M30 56 Q30 72 40 84" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".35"/>')
# 撤销按钮
save('gulal', 'undo', 96, 96,
     f'<circle cx="48" cy="50" r="42" fill="#7B4FC9" stroke="{INK}" stroke-width="5"/>'
     f'<circle cx="48" cy="46" r="38" fill="#9068d8"/>'
     f'<path d="M64 66 Q72 46 60 34 Q48 24 34 32 L38 22 L20 36 L38 48 L36 38 Q46 32 54 40 Q62 50 56 62 Z" fill="#fff" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>')
# 玻璃瓶：back（瓶内暗色）+ front（玻璃描边和高光），中间画彩粉层
TW, TH = 120, 300   # 内腔 88 宽，4 层 × 60 = 240 高，从 y=40 到 280
save('gulal', 'tube_back', TW, TH,
     f'<path d="M16 34 L16 268 Q16 292 40 292 L80 292 Q104 292 104 268 L104 34 Z" fill="#fff4dc" opacity=".16"/>')
save('gulal', 'tube_front', TW, TH,
     f'<path d="M16 34 L16 268 Q16 292 40 292 L80 292 Q104 292 104 268 L104 34" fill="none" stroke="{INK}" stroke-width="6" stroke-linejoin="round"/>'
     f'<rect x="8" y="20" width="104" height="18" rx="9" fill="#cfe9f5" stroke="{INK}" stroke-width="5"/>'
     f'<path d="M26 52 L26 250" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".45"/>'
     f'<path d="M38 60 L38 120" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".3"/>'
     f'<path d="M96 70 L96 260" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".18"/>')
save('gulal', 'tube_done', TW, TH,
     f'<path d="M16 34 L16 268 Q16 292 40 292 L80 292 Q104 292 104 268 L104 34" fill="none" stroke="#FFC93C" stroke-width="10" stroke-linejoin="round" opacity=".9"/>'
     f'<rect x="8" y="20" width="104" height="18" rx="9" fill="#FFC93C" stroke="{INK}" stroke-width="5"/>')
save('gulal', 'tube_sel', TW + 40, TH + 40,
     f'<ellipse cx="{(TW + 40) / 2}" cy="{(TH + 40) / 2}" rx="{TW / 2 + 14}" ry="{TH / 2 + 14}" fill="url(#g)"/>',
     '<radialGradient id="g"><stop offset=".6" stop-color="#fff8c8" stop-opacity=".0"/><stop offset=".85" stop-color="#fff8c8" stop-opacity=".55"/><stop offset="1" stop-color="#fff8c8" stop-opacity="0"/></radialGradient>')
# 粉尘一团（倒出/完成时的粒子，游戏里按颜色着色）
save('gulal', 'puff', 64, 64,
     '<circle cx="32" cy="32" r="30" fill="url(#p)"/>',
     '<radialGradient id="p"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset=".55" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>')
# 瓶底的小木架
save('gulal', 'shelf', 640, 40,
     f'<rect x="4" y="8" width="632" height="26" rx="13" fill="#5a3416" stroke="{INK}" stroke-width="5"/>'
     f'<rect x="12" y="12" width="616" height="7" rx="3.5" fill="#a0612b"/>')
# 背景：洒满彩粉的晴天
rnd = random.Random(9)
clouds = ''
for _ in range(14):
    x, y, r = rnd.uniform(-40, W_ + 40), rnd.uniform(0, 860), rnd.uniform(70, 160)
    col = rnd.choice(GULAL[:8])
    clouds += f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.0f}" fill="{col}" opacity="{rnd.uniform(.18, .3):.2f}"/>'
specks = ''.join(f'<circle cx="{rnd.uniform(0, W_):.0f}" cy="{rnd.uniform(0, H_):.0f}" r="{rnd.uniform(2, 5):.1f}" fill="{rnd.choice(GULAL[:8])}" opacity="{rnd.uniform(.35, .7):.2f}"/>' for _ in range(110))
# 屋顶剪影 + 三角彩旗
def arches(y0, n, w, h):
    gap = W_ / n
    return ''.join(
        f'<path d="M{gap * (i + .5) - w / 2} {y0 + h} L{gap * (i + .5) - w / 2} {y0 + w / 2} A{w / 2} {w / 2} 0 0 1 {gap * (i + .5) + w / 2} {y0 + w / 2} L{gap * (i + .5) + w / 2} {y0 + h} Z" fill="#c9733a" opacity=".55"/>'
        for i in range(n))
flags = ''
for row, (y0, sag) in enumerate([(780, 40), (820, 30)]):
    pts = [(i * 40, y0 + sag * math.sin(math.pi * (i * 40 % 360) / 360)) for i in range(19)]
    flags += '<path d="M' + ' L'.join(f'{x:.0f} {y:.0f}' for x, y in pts) + '" stroke="#5a3416" stroke-width="2" fill="none"/>'
    for i, (x, y) in enumerate(pts[:-1]):
        col = GULAL[(i + row * 3) % 8]
        flags += f'<path d="M{x + 4:.0f} {y:.0f} L{x + 36:.0f} {y + 2:.0f} L{x + 20:.0f} {y + 30:.0f} Z" fill="{col}" stroke="{INK}" stroke-width="2" stroke-linejoin="round"/>'
roofs = (f'<path d="M0 1010 L0 880 L90 880 L90 840 L150 800 L210 840 L210 880 L300 880 Q360 790 420 880 L510 880 L510 850 L570 810 L630 850 L630 880 L720 880 L720 1010 Z" fill="#e9a35a"/>'
         + arches(900, 6, 50, 90)
         + f'<rect x="0" y="1000" width="720" height="280" fill="#f3c07a"/>'
         + ''.join(f'<path d="M{x} 1000 L{x * 1.5 - 180} 1280" stroke="#e0a45f" stroke-width="2"/>' for x in range(0, 760, 70))
         + flags)
save('gulal_bg', 'bg_holi', W_, H_,
     f'<rect width="{W_}" height="{H_}" fill="url(#sky)"/><g filter="url(#blur)">{clouds}</g>{roofs}{specks}'
     f'<rect width="{W_}" height="{H_}" fill="url(#vig)"/>',
     '<filter id="blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="38"/></filter>'
     '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fd1f2"/><stop offset=".6" stop-color="#cdeefa"/><stop offset="1" stop-color="#fff4dc"/></linearGradient>'
     '<radialGradient id="vig" cx=".5" cy=".45" r=".85"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#1D2B53" stop-opacity=".25"/></radialGradient>')

json.dump(items, open(f'{out}/manifest.json', 'w'), indent=1)
print('svg', len(items))
