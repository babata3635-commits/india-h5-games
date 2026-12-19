"""Goti Raja 美术：代码绘制 SVG，风格对齐 content/art/style-guide.md（深蓝描边、扁平、左上高光）。

棋盘：象牙色纸面 + 四色营地（院子里四个花瓣垫）、万寿菊安全格、彩色回家直道、中心王冠。
棋子：带金领圈的圆头"goti"，四色。骰子：象牙骰面 + 滚动模糊帧。
对手头像：六个原创街坊角色。背景：傍晚院子，彩灯串 + 灯笼 + 木桌。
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


# ═══════════════════════════════════════ 棋盘 720×720（格 48）
S = 48
N = 15


def rot(p):  # 绕中心顺时针 90°（连续坐标）
    return (15 - p[1], p[0])


def rotn(p, n):
    for _ in range(n):
        p = rot(p)
    return p


def cell_rect(cx, cy, fill, stroke='#D9C6A0', sw=2, extra=''):
    return f'<rect x="{(cx - .5) * S + 1.5:.1f}" y="{(cy - .5) * S + 1.5:.1f}" width="{S - 3}" height="{S - 3}" rx="7" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" {extra}/>'


board = f'<rect x="0" y="0" width="720" height="720" rx="26" fill="#FFF6E3"/>'
# 主环所有格（十字三条宽的臂，去掉中心 3×3）
arm = set()
for x in range(N):
    for y in range(N):
        if (6 <= x <= 8 or 6 <= y <= 8) and not (6 <= x <= 8 and 6 <= y <= 8):
            arm.add((x, y))
special = {}
for col in range(4):
    for y in [13, 12, 11, 10, 9]:  # 回家直道
        special[tuple(int(v - .5) for v in rotn((7.5, y + .5), col))] = ('home', col)
    special[tuple(int(v - .5) for v in rotn((6.5, 13.5), col))] = ('start', col)
    special[tuple(int(v - .5) for v in rotn((7.5, 14.5), col))] = ('entry', col)
    # 星格 = 起点 +8：红方 quarter[8] = (2,8)
    special[tuple(int(v - .5) for v in rotn((2.5, 8.5), col))] = ('star', col)
for (x, y) in sorted(arm):
    cx, cy = x + .5, y + .5
    kind = special.get((x, y))
    if kind and kind[0] in ('home', 'start'):
        c = COL[kind[1]]
        board += cell_rect(cx, cy, c, shade(c, -.25))
        board += f'<rect x="{(cx - .5) * S + 5:.1f}" y="{(cy - .5) * S + 5:.1f}" width="{S - 10}" height="{(S - 10) * .4:.1f}" rx="5" fill="#fff" opacity=".22"/>'
        if kind[0] == 'start':
            board += marigold(cx * S, cy * S, S * .36, '#FFF6E3')
    else:
        board += cell_rect(cx, cy, '#FFFDF6')
        if kind and kind[0] == 'star':
            board += marigold(cx * S, cy * S, S * .4)
        if kind and kind[0] == 'entry':  # 回家入口的小箭头（指向直道）
            ax, ay = cx * S, cy * S
            ang = [-90, 0, 90, 180][kind[1]]
            board += f'<path d="M{ax - 9} {ay + 6} L{ax} {ay - 8} L{ax + 9} {ay + 6}" stroke="{COL[kind[1]]}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round" transform="rotate({ang + 90} {ax} {ay})"/>'
# 营地：6×6 彩色院子 + 白色内院 + 4 个花瓣垫
yard_tl = [(0, 9), (0, 0), (9, 0), (9, 9)]
YARD_RED = [(2, 11), (4, 11), (2, 13), (4, 13)]
for col in range(4):
    x0, y0 = yard_tl[col]
    c = COL[col]
    board += f'<rect x="{x0 * S + 3}" y="{y0 * S + 3}" width="{6 * S - 6}" height="{6 * S - 6}" rx="22" fill="{c}" stroke="{shade(c, -.3)}" stroke-width="4"/>'
    # 角上的小点纹
    for i in range(10):
        a = i / 10 * 2 * math.pi
        board += f'<circle cx="{x0 * S + 3 * S + math.cos(a) * 2.65 * S:.1f}" cy="{y0 * S + 3 * S + math.sin(a) * 2.65 * S:.1f}" r="3.5" fill="#fff" opacity=".35"/>'
    board += f'<rect x="{(x0 + 1) * S}" y="{(y0 + 1) * S}" width="{4 * S}" height="{4 * S}" rx="30" fill="#FFFDF6" stroke="{INK}" stroke-width="3"/>'
    board += f'<rect x="{(x0 + 1) * S + 8}" y="{(y0 + 1) * S + 8}" width="{4 * S - 16}" height="{4 * S - 16}" rx="24" fill="none" stroke="{c}" stroke-width="2.5" stroke-dasharray="6 6" opacity=".7"/>'
    for p in YARD_RED:
        px, py = rotn(p, col)
        X, Y = px * S, py * S
        for i in range(8):
            a = i * math.pi / 4
            board += f'<ellipse cx="{X + math.cos(a) * 26:.1f}" cy="{Y + math.sin(a) * 26:.1f}" rx="9" ry="5" fill="{LIGHT[col]}" transform="rotate({math.degrees(a):.0f} {X + math.cos(a) * 26:.1f} {Y + math.sin(a) * 26:.1f})"/>'
        board += f'<circle cx="{X}" cy="{Y}" r="21" fill="{LIGHT[col]}" stroke="{c}" stroke-width="4"/>'
        board += f'<circle cx="{X}" cy="{Y + 2}" r="13" fill="{shade(LIGHT[col], -.08)}"/>'
# 中心：四色三角 → 金色圆盘 + 王冠
cx = cy = 7.5 * S
tri = {0: [(6, 9), (9, 9)], 1: [(6, 6), (6, 9)], 2: [(9, 6), (6, 6)], 3: [(9, 9), (9, 6)]}
for col, ((ax, ay), (bx, by)) in tri.items():
    board += f'<path d="M{ax * S} {ay * S} L{bx * S} {by * S} L{cx} {cy}Z" fill="{COL[col]}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
    mx, my = (ax + bx) / 2 * S * .55 + cx * .45, (ay + by) / 2 * S * .55 + cy * .45
    board += f'<path d="M{ax * S} {ay * S} L{bx * S} {by * S} L{(ax * S + bx * S + cx) / 3:.1f} {(ay * S + by * S + cy) / 3:.1f}Z" fill="#fff" opacity=".18"/>'
board += f'<circle cx="{cx}" cy="{cy}" r="44" fill="#FFF6E3" stroke="{INK}" stroke-width="4"/>'
board += f'<circle cx="{cx}" cy="{cy}" r="36" fill="none" stroke="#FFC93C" stroke-width="4" stroke-dasharray="5 5"/>'
board += crown(cx, cy - 3, 50)
board += f'<rect x="2" y="2" width="716" height="716" rx="25" fill="none" stroke="{INK}" stroke-width="4"/>'
save('goti_board', 'board', 720, 720, board)

# ═══════════════════════════════════════ 棋子 72×88
for col in range(4):
    c = COL[col]
    dk = shade(c, -.3)
    body = (f'<ellipse cx="36" cy="80" rx="27" ry="7" fill="#000" opacity=".28"/>'
            f'<ellipse cx="36" cy="72" rx="27" ry="10" fill="{dk}" stroke="{INK}" stroke-width="4"/>'
            f'<path d="M12 70 C 14 56, 24 50, 27 40 L45 40 C 48 50, 58 56, 60 70 C 52 76, 20 76, 12 70Z" fill="url(#g{col})" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            f'<ellipse cx="36" cy="40" rx="14" ry="5.5" fill="#FFC93C" stroke="{INK}" stroke-width="3.5"/>'
            f'<circle cx="36" cy="24" r="17" fill="url(#g{col})" stroke="{INK}" stroke-width="4"/>'
            f'<circle cx="36" cy="24" r="7" fill="#fff" opacity=".85"/>'
            f'<circle cx="36" cy="24" r="4" fill="{c}"/>'
            + hi(29, 16, 5, 8, .55) + hi(22, 60, 3.5, 9, .35, 20))
    save('goti', f'goti_{col}', 72, 88, body,
         f'<radialGradient id="g{col}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="{shade(c, .35)}"/><stop offset=".6" stop-color="{c}"/><stop offset="1" stop-color="{dk}"/></radialGradient>')

save('goti', 'sel_ring', 96, 96,
     '<circle cx="48" cy="48" r="40" fill="none" stroke="#fff" stroke-width="7" stroke-dasharray="14 9"/>'
     '<circle cx="48" cy="48" r="40" fill="none" stroke="#FFC93C" stroke-width="3" stroke-dasharray="14 9"/>')
save('goti', 'shield_bub', 100, 100,
     '<circle cx="50" cy="50" r="44" fill="url(#sb)" stroke="#7FD1F2" stroke-width="4"/>' + hi(34, 30, 9, 16, .6, -35),
     '<radialGradient id="sb" cx=".5" cy=".5" r=".5"><stop offset=".55" stop-color="#7FD1F2" stop-opacity=".05"/><stop offset="1" stop-color="#7FD1F2" stop-opacity=".6"/></radialGradient>')
save('goti', 'cell_glow', 64, 64, '<rect x="4" y="4" width="56" height="56" rx="12" fill="#FFF3A6" stroke="#FFC93C" stroke-width="5"/>')
save('goti', 'dot', 20, 20, '<circle cx="10" cy="10" r="7" fill="#fff" stroke="#1D2B53" stroke-width="2"/>')
save('goti', 'crown', 120, 96, crown(60, 50, 104))
save('goti', 'trophy', 96, 96,
     f'<path d="M24 14 H72 V36 C72 56 60 64 48 64 C36 64 24 56 24 36Z" fill="#FFC93C" stroke="{INK}" stroke-width="4"/>'
     f'<path d="M24 22 C8 22 10 44 28 46 M72 22 C88 22 86 44 68 46" stroke="{INK}" stroke-width="5" fill="none"/>'
     f'<rect x="42" y="62" width="12" height="14" fill="#E0A82E" stroke="{INK}" stroke-width="4"/>'
     f'<rect x="28" y="74" width="40" height="12" rx="4" fill="#b07a45" stroke="{INK}" stroke-width="4"/>'
     + hi(36, 30, 4, 12, .55, 0)
     + f'<polygon points="{star(48, 36, 10, 4.5)}" fill="#fff" opacity=".85"/>')
save('goti', 'skull', 60, 60, f'<polygon points="{star(30, 30, 26, 11, 8)}" fill="#FF5E3A" stroke="{INK}" stroke-width="3"/>'
     f'<polygon points="{star(30, 30, 14, 6, 8, -70)}" fill="#FFE14D"/>')  # 吃子爆点

# ═══════════════════════════════════════ 骰子 112×112
PIPS = {1: [(0, 0)], 2: [(-1, -1), (1, 1)], 3: [(-1, -1), (0, 0), (1, 1)], 4: [(-1, -1), (1, -1), (-1, 1), (1, 1)],
        5: [(-1, -1), (1, -1), (0, 0), (-1, 1), (1, 1)], 6: [(-1, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (1, 1)]}


def die(v, ang=0, blur=False):
    s = (f'<g transform="rotate({ang} 56 56)">'
         f'<rect x="12" y="16" width="88" height="88" rx="22" fill="#000" opacity=".25"/>'
         f'<rect x="10" y="10" width="92" height="92" rx="22" fill="#E8DCC0" stroke="{INK}" stroke-width="5"/>'
         f'<rect x="10" y="8" width="92" height="84" rx="22" fill="url(#dg)" stroke="{INK}" stroke-width="5"/>'
         f'<rect x="20" y="14" width="60" height="20" rx="10" fill="#fff" opacity=".6"/>')
    if not blur:
        for px, py in PIPS[v]:
            r = 12 if v == 1 else 8.5
            col = '#C8102E' if v in (1, 6) else INK
            s += f'<circle cx="{56 + px * 22}" cy="{50 + py * 22}" r="{r}" fill="{col}"/>'
            s += f'<circle cx="{56 + px * 22 - r * .3:.1f}" cy="{50 + py * 22 - r * .3:.1f}" r="{r * .3:.1f}" fill="#fff" opacity=".5"/>'
    else:
        rnd = random.Random(v)
        for _ in range(5):
            x, y = rnd.uniform(30, 82), rnd.uniform(28, 74)
            s += f'<ellipse cx="{x:.0f}" cy="{y:.0f}" rx="13" ry="5" fill="{INK}" opacity=".55" transform="rotate({ang * -1 + 30} {x:.0f} {y:.0f})"/>'
    return s + '</g>'


DG = '<linearGradient id="dg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#FFF4DC"/></linearGradient>'
for v in range(1, 7):
    save('goti', f'die_{v}', 112, 112, die(v), DG)
for i, a in enumerate([18, -24, 40]):
    save('goti', f'die_spin_{i}', 112, 112, die(i + 1, a, True), DG)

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
    save('goti', f'av_{i}', 120, 120, body)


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

# ═══════════════════════════════════════ 背景 720×1280：傍晚院子
W_, H_ = 720, 1280
rnd = random.Random(7)
tiles = ''
for r in range(0, 30):
    for c in range(0, 16):
        x, y = c * 48 + (24 if r % 2 else 0) - 24, 560 + r * 30
        tiles += f'<path d="M{x} {y} L{x + 24} {y - 15} L{x + 48} {y} L{x + 24} {y + 15}Z" fill="{["#7a4a3a", "#86533f", "#6e4335"][(r + c) % 3]}" stroke="#5a372b" stroke-width="2"/>'
lights = ''
for k, (y0, sag) in enumerate([(60, 50), (150, 40)]):
    pts = [(x, y0 + sag * math.sin(math.pi * x / W_)) for x in range(-20, W_ + 40, 40)]
    lights += '<path d="M' + ' L'.join(f'{x} {y:.0f}' for x, y in pts) + f'" stroke="{INK}" stroke-width="2.5" fill="none"/>'
    for i, (x, y) in enumerate(pts):
        c = ['#FFC93C', '#E84A7F', '#7FD1F2', '#5BBA47', '#FF9F1C'][(i + k) % 5]
        lights += f'<circle cx="{x}" cy="{y + 9:.0f}" r="16" fill="{c}" opacity=".25"/><circle cx="{x}" cy="{y + 9:.0f}" r="6.5" fill="{c}" stroke="{INK}" stroke-width="2"/>'
lanterns = ''
for x, y, c in [(80, 250, '#E8423F'), (640, 240, '#FFC23C')]:  # 星形纸灯（kandil）
    lanterns += (f'<path d="M{x} 0 L{x} {y - 44}" stroke="{INK}" stroke-width="3"/>'
                 f'<circle cx="{x}" cy="{y}" r="72" fill="{c}" opacity=".18"/>'
                 f'<polygon points="{star(x, y, 46, 24, 6)}" fill="{c}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
                 f'<polygon points="{star(x, y, 26, 14, 6)}" fill="#FFF3A6" opacity=".8"/>'
                 + ''.join(f'<path d="M{x + dx} {y + 40} Q{x + dx * 1.3} {y + 70} {x + dx} {y + 96}" stroke="{c}" stroke-width="4" fill="none"/>' for dx in (-14, 0, 14)))
arches = ''.join(
    f'<path d="M{x} 560 L{x} 380 Q{x + 70} 300 {x + 140} 380 L{x + 140} 560Z" fill="#2a1d4a" stroke="#4b3778" stroke-width="6"/>'
    f'<path d="M{x + 12} 560 L{x + 12} 386 Q{x + 70} 318 {x + 128} 386 L{x + 128} 560Z" fill="url(#win)"/>'
    for x in (-40, 150, 430, 620))
stars = ''.join(f'<circle cx="{rnd.uniform(0, W_):.0f}" cy="{rnd.uniform(0, 300):.0f}" r="{rnd.uniform(1, 2.6):.1f}" fill="#fff" opacity="{rnd.uniform(.3, .9):.2f}"/>' for _ in range(40))
save('goti_bg', 'bg_goti', W_, H_,
     f'<rect width="{W_}" height="{H_}" fill="url(#sky)"/>{stars}'
     f'<rect y="300" width="{W_}" height="260" fill="#3a2a5e"/>{arches}'
     f'<rect y="548" width="{W_}" height="16" fill="#b07a45" stroke="{INK}" stroke-width="3"/>{tiles}'
     f'{lights}{lanterns}'
     f'<rect width="{W_}" height="{H_}" fill="url(#vig)"/>',
     '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1748"/><stop offset=".5" stop-color="#6a3a7a"/><stop offset="1" stop-color="#ff9a6a"/></linearGradient>'
     '<linearGradient id="win" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffcf7a"/><stop offset="1" stop-color="#ff8a5c"/></linearGradient>'
     '<radialGradient id="vig" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient>')

json.dump(items, open(f'{out}/manifest.json', 'w'), indent=1)
print(len(items), 'sprites')
