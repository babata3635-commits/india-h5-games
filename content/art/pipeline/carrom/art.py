"""Carrom Adda 美术：代码绘制 SVG，风格对齐 content/art/style-guide.md（深蓝描边、扁平、左上高光）。

棋盘：深色抛光木框 + 浅色桦木台面、四角网兜洞、底线双线红圈、四角斜箭头、中心几何花环。
子：象牙白子、乌木黑子、红色皇后（同心刻槽），母子带彩环。对手头像沿用街坊角色画法。
背景：夜晚街角的 adda（茶摊屋檐下），吊灯光圈 + 彩灯串。
"""
import json, math, os, sys, random
out = sys.argv[1]
INK = '#1D2B53'
items = []
COL = ['#E8423F', '#2FAE66', '#FFC23C', '#3A8DDE']  # 红 绿 黄 蓝
LIGHT = ['#FFD3CF', '#CDEFD9', '#FFF0C2', '#D3E6FA']


def save(pack, name, w, h, body, defs=''):
    os.makedirs(f'{out}/{pack}', exist_ok=True)
    open(f'{out}/{pack}/{name}.svg', 'w').write(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><defs>{defs}</defs>{body}</svg>')
    items.append({'pack': pack, 'name': name, 'w': w, 'h': h})


def shade(hex_, k):
    h = hex_.lstrip('#'); r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    f = (lambda v: int(v + (255 - v) * k)) if k > 0 else (lambda v: int(v * (1 + k)))
    return '#%02x%02x%02x' % (f(r), f(g), f(b))


def hi(x, y, rx, ry, op=.4, rot=-25):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="#fff" opacity="{op}" transform="rotate({rot} {x} {y})"/>'


def star(cx, cy, r1, r2, n=5, rot=-90):
    pts = []
    for i in range(n * 2):
        a = math.radians(rot + i * 180 / n)
        r = r1 if i % 2 == 0 else r2
        pts.append(f'{cx + math.cos(a) * r:.1f},{cy + math.sin(a) * r:.1f}')
    return ' '.join(pts)


def marigold(cx, cy, r, col='#FF9F1C'):
    """万寿菊：两层花瓣 + 花心（安全格标记）。"""
    s = ''
    for layer, (rr, c) in enumerate([(r, col), (r * .68, shade(col, .25))]):
        n = 12 - layer * 4
        for i in range(n):
            a = i * 2 * math.pi / n + layer * .3
            x, y = cx + math.cos(a) * rr * .55, cy + math.sin(a) * rr * .55
            s += f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{rr * .42:.1f}" ry="{rr * .28:.1f}" fill="{c}" stroke="{INK}" stroke-width="1.6" transform="rotate({math.degrees(a):.0f} {x:.1f} {y:.1f})"/>'
    return s + f'<circle cx="{cx}" cy="{cy}" r="{r * .26:.1f}" fill="#C8102E" stroke="{INK}" stroke-width="1.6"/>'


def crown(cx, cy, w, col='#FFC93C'):
    h = w * .7
    x0, y0 = cx - w / 2, cy - h / 2
    pts = [(0, 1), (0, .25), (.25, .55), (.5, 0), (.75, .55), (1, .25), (1, 1)]
    d = 'M' + ' L'.join(f'{x0 + px * w:.1f} {y0 + py * h:.1f}' for px, py in pts) + 'Z'
    s = f'<path d="{d}" fill="{col}" stroke="{INK}" stroke-width="{w * .06:.1f}" stroke-linejoin="round"/>'
    s += f'<rect x="{x0:.1f}" y="{y0 + h * .78:.1f}" width="{w:.1f}" height="{h * .22:.1f}" rx="{h * .06:.1f}" fill="{shade(col, -.15)}" stroke="{INK}" stroke-width="{w * .05:.1f}"/>'
    for px, py in [(0, .25), (.5, 0), (1, .25)]:
        s += f'<circle cx="{x0 + px * w:.1f}" cy="{y0 + py * h:.1f}" r="{w * .07:.1f}" fill="#fff" stroke="{INK}" stroke-width="{w * .035:.1f}"/>'
    for i, c in enumerate(['#E8423F', '#2FAE66', '#3A8DDE']):
        s += f'<circle cx="{x0 + (.25 + i * .25) * w:.1f}" cy="{y0 + h * .89:.1f}" r="{w * .05:.1f}" fill="{c}"/>'
    return s + hi(x0 + w * .3, y0 + h * .55, w * .06, h * .16, .45, 20)



save('carrom', 'crown', 120, 96, crown(60, 50, 104))
save('carrom', 'trophy', 96, 96,
     f'<path d="M24 14 H72 V36 C72 56 60 64 48 64 C36 64 24 56 24 36Z" fill="#FFC93C" stroke="{INK}" stroke-width="4"/>'
     f'<path d="M24 22 C8 22 10 44 28 46 M72 22 C88 22 86 44 68 46" stroke="{INK}" stroke-width="5" fill="none"/>'
     f'<rect x="42" y="62" width="12" height="14" fill="#E0A82E" stroke="{INK}" stroke-width="4"/>'
     f'<rect x="28" y="74" width="40" height="12" rx="4" fill="#b07a45" stroke="{INK}" stroke-width="4"/>'
     + hi(36, 30, 4, 12, .55, 0)
     + f'<polygon points="{star(48, 36, 10, 4.5)}" fill="#fff" opacity=".85"/>')

# ═══════════════════════════════════════ 头像 120×120（原创街坊角色）
SKIN = ['#F2C39A', '#D9A066', '#B9804C', '#8C5A33']


def face(skin, eyes='dot', smile=True):
    s = f'<circle cx="60" cy="66" r="30" fill="{skin}" stroke="{INK}" stroke-width="4"/>'
    s += f'<ellipse cx="31" cy="68" rx="6" ry="8" fill="{skin}" stroke="{INK}" stroke-width="3"/><ellipse cx="89" cy="68" rx="6" ry="8" fill="{skin}" stroke="{INK}" stroke-width="3"/>'
    s += f'<circle cx="49" cy="64" r="4" fill="{INK}"/><circle cx="71" cy="64" r="4" fill="{INK}"/>'
    s += '<circle cx="47.5" cy="62.5" r="1.4" fill="#fff"/><circle cx="69.5" cy="62.5" r="1.4" fill="#fff"/>'
    s += f'<ellipse cx="43" cy="75" rx="5" ry="3" fill="#E8735A" opacity=".45"/><ellipse cx="77" cy="75" rx="5" ry="3" fill="#E8735A" opacity=".45"/>'
    if smile:
        s += f'<path d="M50 78 Q60 88 70 78" stroke="{INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/>'
    return s


def avatar(i, bgc, inner):
    body = (f'<circle cx="60" cy="60" r="56" fill="{bgc}" stroke="{INK}" stroke-width="5"/>'
            f'<clipPath id="ac{i}"><circle cx="60" cy="60" r="53"/></clipPath>'
            f'<g clip-path="url(#ac{i})">{inner}</g>')
    save('carrom', f'av_{i}', 120, 120, body)


SH = lambda c: f'<path d="M14 124 C18 100 40 94 60 94 C80 94 102 100 106 124Z" fill="{c}" stroke="{INK}" stroke-width="4"/>'
# 0 小男孩：反戴鸭舌帽（玩家默认头像）
avatar(0, '#7FD1F2', SH('#E8423F') + face(SKIN[1]) +
       f'<path d="M32 56 C32 30 88 30 88 56 Z" fill="#FFC93C" stroke="{INK}" stroke-width="4"/>'
       f'<rect x="72" y="48" width="26" height="9" rx="4" fill="#E0A82E" stroke="{INK}" stroke-width="3.5"/>')
# 1 女孩：双辫 + 发带
avatar(1, '#F7C6D9', SH('#2FAE66') +
       f'<circle cx="28" cy="84" r="10" fill="#2a1a12" stroke="{INK}" stroke-width="3"/><circle cx="92" cy="84" r="10" fill="#2a1a12" stroke="{INK}" stroke-width="3"/>'
       + face(SKIN[0]) +
       f'<path d="M30 62 C28 30 92 30 90 62 C80 46 40 46 30 62Z" fill="#2a1a12" stroke="{INK}" stroke-width="4"/>'
       f'<path d="M34 48 Q60 36 86 48" stroke="#E84A7F" stroke-width="6" fill="none"/>')
# 2 大叔：八字胡 + 平顶帽
avatar(2, '#FFE7A8', SH('#3A8DDE') + face(SKIN[2], smile=False) +
       f'<path d="M44 78 Q52 72 60 78 Q68 72 76 78 Q68 84 60 80 Q52 84 44 78Z" fill="#2a1a12"/>'
       f'<path d="M52 84 Q60 89 68 84" stroke="{INK}" stroke-width="3" fill="none" stroke-linecap="round"/>'
       f'<path d="M34 50 L36 34 Q60 24 84 34 L86 50 Q60 44 34 50Z" fill="#fff" stroke="{INK}" stroke-width="4"/>')
# 3 奶奶：圆眼镜 + 发髻
avatar(3, '#CDEFD9', SH('#B08CFF') +
       f'<circle cx="60" cy="30" r="13" fill="#d8d8d8" stroke="{INK}" stroke-width="4"/>'
       + face(SKIN[1]) +
       f'<path d="M30 62 C28 34 92 34 90 62 C82 48 38 48 30 62Z" fill="#d8d8d8" stroke="{INK}" stroke-width="4"/>'
       f'<circle cx="49" cy="64" r="9" fill="none" stroke="{INK}" stroke-width="3"/><circle cx="71" cy="64" r="9" fill="none" stroke="{INK}" stroke-width="3"/><path d="M58 64 L62 64" stroke="{INK}" stroke-width="3"/>')
# 4 少女：高马尾
avatar(4, '#D3E6FA', SH('#FF9F1C') +
       f'<path d="M80 40 C104 40 104 80 94 96 C92 80 88 60 78 52Z" fill="#3b2418" stroke="{INK}" stroke-width="4"/>'
       + face(SKIN[3]) +
       f'<path d="M30 62 C26 30 94 30 90 60 C78 44 50 40 30 62Z" fill="#3b2418" stroke="{INK}" stroke-width="4"/>'
       f'<circle cx="84" cy="42" r="6" fill="#FFC93C" stroke="{INK}" stroke-width="3"/>')
# 5 酷哥：墨镜 + 刺猬头
avatar(5, '#FFD3CF', SH('#1D2B53') + face(SKIN[2]) +
       f'<path d="M30 58 L34 36 L42 46 L48 28 L56 42 L62 26 L68 42 L76 30 L80 46 L88 38 L90 58 C76 48 44 48 30 58Z" fill="#1a1a1a" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
       f'<rect x="38" y="57" width="20" height="12" rx="5" fill="#1D2B53"/><rect x="62" y="57" width="20" height="12" rx="5" fill="#1D2B53"/><path d="M58 62 L62 62" stroke="#1D2B53" stroke-width="3"/>'
       f'<path d="M42 60 L48 60" stroke="#7FD1F2" stroke-width="2.5"/><path d="M66 60 L72 60" stroke="#7FD1F2" stroke-width="2.5"/>')


# ═══════════════════════════════════════ 棋盘：台面 1000（逻辑坐标）+ 木框 F
F = 56
BW = 1000 + 2 * F
P = lambda v: v + F  # 逻辑坐标 → 图上坐标
rnd = random.Random(11)
grain = ''
for i in range(60):  # 桦木纹：轻微起伏的细线
    y = rnd.uniform(0, 1000)
    amp = rnd.uniform(3, 12)
    d = f'M{P(0)} {P(y):.0f} ' + ' '.join(f'Q{P(x + 50):.0f} {P(y + amp * (1 if (x // 100) % 2 else -1)):.0f} {P(x + 100):.0f} {P(y):.0f}' for x in range(0, 1000, 100))
    grain += f'<path d="{d}" stroke="#C9A46A" stroke-width="{rnd.uniform(1, 2.6):.1f}" fill="none" opacity="{rnd.uniform(.12, .3):.2f}"/>'
LINE = '#5A2E1A'
RED = '#C8282F'


def baseline(rotdeg):
    """底线：两条平行线 + 两端红圈（以下方那条为样板，绕中心旋转）。"""
    y0, y1, x0, x1, r = 806, 874, 200, 800, 34
    g = (f'<line x1="{P(x0)}" y1="{P(y0)}" x2="{P(x1)}" y2="{P(y0)}" stroke="{LINE}" stroke-width="4"/>'
         f'<line x1="{P(x0)}" y1="{P(y1)}" x2="{P(x1)}" y2="{P(y1)}" stroke="{LINE}" stroke-width="4"/>')
    for x in (x0, x1):
        g += (f'<circle cx="{P(x)}" cy="{P(840)}" r="{r}" fill="{RED}" stroke="{LINE}" stroke-width="4"/>'
              f'<circle cx="{P(x)}" cy="{P(840)}" r="{r - 12}" fill="none" stroke="#FFE3B0" stroke-width="3" opacity=".7"/>')
    return f'<g transform="rotate({rotdeg} {P(500)} {P(500)})">{g}</g>'


def arrow(rotdeg):
    """四角斜箭头：从洞边指向中心，尾部一个小圆弧。"""
    a, b = 150, 330
    g = (f'<line x1="{P(a)}" y1="{P(a)}" x2="{P(b)}" y2="{P(b)}" stroke="{LINE}" stroke-width="4"/>'
         f'<polygon points="{P(b + 14)},{P(b + 14)} {P(b - 14)},{P(b - 2)} {P(b - 2)},{P(b - 14)}" fill="{LINE}"/>'
         f'<path d="M{P(b - 40)} {P(b + 18)} A44 44 0 0 0 {P(b + 18)} {P(b - 40)}" stroke="{LINE}" stroke-width="4" fill="none"/>')
    return f'<g transform="rotate({rotdeg} {P(500)} {P(500)})">{g}</g>'


c = P(500)
centre = f'<circle cx="{c}" cy="{c}" r="172" fill="none" stroke="{LINE}" stroke-width="5"/>'
centre += f'<circle cx="{c}" cy="{c}" r="160" fill="none" stroke="{LINE}" stroke-width="2"/>'
# 几何花环：16 片尖瓣，红黑相间
for i in range(16):
    a = math.radians(i * 22.5)
    a1, a2 = a - math.radians(9), a + math.radians(9)
    pts = [(c + math.cos(a1) * 60, c + math.sin(a1) * 60), (c + math.cos(a) * 150, c + math.sin(a) * 150), (c + math.cos(a2) * 60, c + math.sin(a2) * 60)]
    col = RED if i % 2 == 0 else '#2B2B33'
    centre += f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y in pts)}" fill="{col}" opacity=".85" stroke="{LINE}" stroke-width="2.5" stroke-linejoin="round"/>'
centre += f'<circle cx="{c}" cy="{c}" r="62" fill="#F1D9A8" stroke="{LINE}" stroke-width="4"/>'
centre += f'<circle cx="{c}" cy="{c}" r="30" fill="{RED}" stroke="{LINE}" stroke-width="4"/>'
pockets = ''
for px, py in [(42, 42), (958, 42), (42, 958), (958, 958)]:
    pockets += (f'<circle cx="{P(px)}" cy="{P(py)}" r="50" fill="#3a1d0f"/>'
                f'<circle cx="{P(px)}" cy="{P(py)}" r="44" fill="url(#hole)" stroke="{LINE}" stroke-width="4"/>'
                f'<circle cx="{P(px)}" cy="{P(py)}" r="30" fill="none" stroke="#000" stroke-width="2" opacity=".35" stroke-dasharray="5 6"/>')
frame = (f'<rect x="0" y="0" width="{BW}" height="{BW}" rx="46" fill="#5B2A14" stroke="{INK}" stroke-width="6"/>'
         f'<rect x="10" y="10" width="{BW - 20}" height="{BW - 20}" rx="38" fill="url(#frame)"/>'
         f'<rect x="18" y="14" width="{BW - 36}" height="16" rx="8" fill="#fff" opacity=".18"/>'
         f'<rect x="{F - 6}" y="{F - 6}" width="{1012}" height="{1012}" rx="6" fill="#3a1d0f"/>')
surface = f'<rect x="{F}" y="{F}" width="1000" height="1000" fill="url(#ply)"/>' + grain
surface += f'<rect x="{F}" y="{F}" width="1000" height="1000" fill="url(#lamp)"/>'
board = frame + surface + ''.join(baseline(r) for r in (0, 90, 180, 270)) + ''.join(arrow(r) for r in (0, 90, 180, 270)) + centre + pockets
save('carrom_board', 'board', BW, BW, board,
     '<linearGradient id="frame" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9A5230"/><stop offset=".5" stop-color="#7A3E1E"/><stop offset="1" stop-color="#5B2A14"/></linearGradient>'
     '<linearGradient id="ply" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F7E2B4"/><stop offset="1" stop-color="#EBCB90"/></linearGradient>'
     '<radialGradient id="lamp" cx=".5" cy=".5" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".7" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#5B2A14" stop-opacity=".18"/></radialGradient>'
     '<radialGradient id="hole" cx=".45" cy=".4" r=".6"><stop offset="0" stop-color="#1a0d06"/><stop offset=".8" stop-color="#2a140a"/><stop offset="1" stop-color="#4a2512"/></radialGradient>')

# ═══════════════════════════════════════ 子 80×80（逻辑半径 26 → 画半径 36，游戏里按比例缩）


def coin(name, base, rim, groove, mark=''):
    cx = cy = 40
    s = (f'<circle cx="{cx}" cy="{cy}" r="36" fill="{rim}" stroke="{INK}" stroke-width="4"/>'
         f'<circle cx="{cx}" cy="{cy - 1}" r="31" fill="{base}"/>'
         f'<circle cx="{cx}" cy="{cy - 1}" r="24" fill="none" stroke="{groove}" stroke-width="2.5"/>'
         f'<circle cx="{cx}" cy="{cy - 1}" r="16" fill="none" stroke="{groove}" stroke-width="2.5"/>'
         f'<circle cx="{cx}" cy="{cy - 1}" r="7" fill="{groove}" opacity=".6"/>' + mark
         + hi(28, 26, 9, 5, .45, -35))
    save('carrom', name, 80, 80, s)


coin('c_white', '#FFF6E0', '#E3CFA2', '#CDB07A')
coin('c_black', '#3A3A46', '#22222B', '#5A5A6A')
coin('c_queen', '#E8303F', '#B01E2C', '#FF8A8A',
     f'<polygon points="{star(40, 39, 9, 4, 5)}" fill="#FFE14D" stroke="{INK}" stroke-width="1.5"/>')


def striker(name, ring):
    """母子 104×104（逻辑半径 34 → 画半径 48）。"""
    cx = cy = 52
    s = (f'<circle cx="{cx}" cy="{cy}" r="48" fill="#DCE6F2" stroke="{INK}" stroke-width="4.5"/>'
         f'<circle cx="{cx}" cy="{cy - 1}" r="42" fill="#F7FBFF"/>'
         f'<circle cx="{cx}" cy="{cy - 1}" r="34" fill="none" stroke="{ring}" stroke-width="7"/>')
    for i in range(8):
        a = math.radians(i * 45)
        s += f'<circle cx="{cx + math.cos(a) * 34:.1f}" cy="{cy - 1 + math.sin(a) * 34:.1f}" r="4" fill="#fff" stroke="{INK}" stroke-width="1.5"/>'
    s += f'<polygon points="{star(cx, cy - 1, 18, 8, 8)}" fill="{ring}" stroke="{INK}" stroke-width="2"/>'
    s += f'<circle cx="{cx}" cy="{cy - 1}" r="6" fill="#FFE14D" stroke="{INK}" stroke-width="2"/>' + hi(36, 34, 12, 6, .5, -35)
    save('carrom', name, 104, 104, s)


striker('striker', '#2F7DD9')
striker('striker_ai', '#E8423F')
save('carrom', 'shadow', 112, 112,
     '<defs><radialGradient id="sh"><stop offset=".55" stop-color="#000" stop-opacity=".45"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>'
     '<circle cx="56" cy="56" r="54" fill="url(#sh)"/>')
save('carrom', 'ring', 120, 120, '<circle cx="60" cy="60" r="52" fill="none" stroke="#fff" stroke-width="6" stroke-dasharray="14 10"/>')
save('carrom', 'glow', 128, 128,
     '<defs><radialGradient id="gl"><stop offset="0" stop-color="#FFF3A6" stop-opacity=".9"/><stop offset=".6" stop-color="#FFC93C" stop-opacity=".35"/><stop offset="1" stop-color="#FFC93C" stop-opacity="0"/></radialGradient></defs>'
     '<circle cx="64" cy="64" r="62" fill="url(#gl)"/>')
save('carrom', 'aim_dot', 24, 24, f'<circle cx="12" cy="12" r="8" fill="#fff" stroke="{INK}" stroke-width="3"/>')
save('carrom', 'aim_head', 56, 56, f'<polygon points="52,28 8,6 18,28 8,50" fill="#fff" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>')
save('carrom', 'knob', 120, 80,
     f'<rect x="4" y="6" width="112" height="68" rx="34" fill="#FFC93C" stroke="{INK}" stroke-width="5"/>'
     f'<rect x="14" y="12" width="92" height="18" rx="9" fill="#fff" opacity=".45"/>'
     + ''.join(f'<rect x="{44 + i * 12}" y="26" width="6" height="30" rx="3" fill="{INK}" opacity=".55"/>' for i in range(3)))
save('carrom', 'chai', 90, 110,  # 背景/展示用：一杯 cutting chai
     f'<path d="M16 30 L74 30 L66 100 Q45 106 24 100Z" fill="#F7FBFF" fill-opacity=".55" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
     f'<path d="M20 50 L70 50 L66 98 Q45 103 24 98Z" fill="#C7843F"/>'
     f'<ellipse cx="45" cy="50" rx="25" ry="5" fill="#E0A86A"/>'
     + ''.join(f'<path d="M{x} 22 Q{x - 8} 12 {x} 2" stroke="#fff" stroke-width="3" fill="none" opacity=".6"/>' for x in (34, 46, 58)))

# ═══════════════════════════════════════ 背景 720×1280：夜晚街角 adda
W_, H_ = 720, 1280
rnd = random.Random(3)
wall = ''.join(f'<rect x="{c * 90 + (45 if r % 2 else 0) - 45}" y="{r * 46}" width="86" height="42" rx="4" fill="{["#23465a", "#1f3f52", "#27506a"][(r * 3 + c) % 3]}"/>' for r in range(12) for c in range(10))
floor = ''
for r in range(22):
    for cc in range(9):
        x, y = cc * 90 - (45 if r % 2 else 0), 560 + r * 34
        floor += f'<rect x="{x}" y="{y}" width="88" height="32" fill="{["#6b4a33", "#5d3f2b", "#765239"][(r + cc) % 3]}"/>'
lights = ''
pts = [(x, 90 + 46 * math.sin(math.pi * x / W_)) for x in range(-20, W_ + 40, 36)]
lights += '<path d="M' + ' L'.join(f'{x} {y:.0f}' for x, y in pts) + f'" stroke="{INK}" stroke-width="2.5" fill="none"/>'
for i, (x, y) in enumerate(pts):
    col = ['#FFC93C', '#E84A7F', '#7FD1F2', '#5BBA47', '#FF9F1C'][i % 5]
    lights += f'<circle cx="{x}" cy="{y + 9:.0f}" r="15" fill="{col}" opacity=".25"/><circle cx="{x}" cy="{y + 9:.0f}" r="6" fill="{col}" stroke="{INK}" stroke-width="2"/>'
awning = ''.join(f'<path d="M{x} 0 L{x + 60} 0 L{x + 60} 40 Q{x + 30} 62 {x} 40Z" fill="{["#E8423F", "#FFF4DC"][i % 2]}" stroke="{INK}" stroke-width="3"/>' for i, x in enumerate(range(-20, W_ + 60, 60)))
shelf = (f'<rect x="0" y="470" width="{W_}" height="22" fill="#8a5a36" stroke="{INK}" stroke-width="3"/>'
         + ''.join(f'<rect x="{x}" y="{430 - h}" width="34" height="{h + 40}" rx="6" fill="{c}" stroke="{INK}" stroke-width="3" opacity=".9"/>'
                   for x, h, c in [(40, 30, '#FFC93C'), (84, 10, '#E8423F'), (560, 24, '#5BBA47'), (606, 40, '#7FD1F2'), (650, 16, '#FF9F1C')]))
bulb = (f'<line x1="360" y1="0" x2="360" y2="120" stroke="{INK}" stroke-width="4"/>'
        f'<path d="M318 120 L402 120 L430 158 L290 158Z" fill="#2F7D6B" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
        f'<circle cx="360" cy="166" r="16" fill="#FFF3A6" stroke="{INK}" stroke-width="3"/>')
cone = '<path d="M300 158 L420 158 L760 1280 L-40 1280Z" fill="url(#cone)"/>'
save('carrom_bg', 'bg_carrom', W_, H_,
     f'<rect width="{W_}" height="{H_}" fill="#17303f"/>{wall}<rect y="0" width="{W_}" height="560" fill="url(#walls)"/>'
     f'{shelf}<rect y="556" width="{W_}" height="8" fill="#3a2414"/>{floor}'
     f'{awning}{lights}{cone}{bulb}'
     f'<rect width="{W_}" height="{H_}" fill="url(#vig)"/>',
     '<linearGradient id="walls" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d1b2a" stop-opacity=".6"/><stop offset="1" stop-color="#0d1b2a" stop-opacity="0"/></linearGradient>'
     '<linearGradient id="cone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE9A8" stop-opacity=".5"/><stop offset=".5" stop-color="#FFE9A8" stop-opacity=".16"/><stop offset="1" stop-color="#FFE9A8" stop-opacity=".05"/></linearGradient>'
     '<radialGradient id="vig" cx=".5" cy=".5" r=".75"><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>')

json.dump(items, open(f'{out}/manifest.json', 'w'), indent=1)
print(len(items), 'sprites')
