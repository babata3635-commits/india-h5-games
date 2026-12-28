"""Jugaad Jet 美术：代码绘制 SVG，风格对齐 content/art/style-guide.md（深蓝描边、扁平、左上高光）。

主角：一架卡车彩绘风的“拼装”小飞机（黄机身、青色机翼上画万寿菊、翼尾挂流苏、机尾写 OK），
按武器换挂翼尖吊舱。敌人是虚构的“雾霾机器人”：灰紫铁皮 + 一只绿色独眼，冒烟。
五个 Boss：烟囱大爷、风暴大风扇、发电机大王、油罐车大叔、破烂王。子弹按烟花造型：
火花棒、风火轮、窜天猴。背景是四个时段的天空（早晨/正午/傍晚/夜晚）+ 可平铺的云层。
"""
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


def hi(x, y, rx, ry, op=.4, rot=-25):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="#fff" opacity="{op}" transform="rotate({rot} {x} {y})"/>'


def star(cx, cy, r1, r2, n=5, rot=-90):
    pts = []
    for i in range(n * 2):
        a = math.radians(rot + i * 180 / n)
        r = r1 if i % 2 == 0 else r2
        pts.append(f'{cx + math.cos(a) * r:.1f},{cy + math.sin(a) * r:.1f}')
    return ' '.join(pts)


def sparkle(x, y, r, col='#fff', op=.95):
    return f'<polygon points="{star(x, y, r, r * .28, 4, 0)}" fill="{col}" opacity="{op}"/>'


def grad(gid, a, b, vert=True):
    x2, y2 = (0, 1) if vert else (1, 0)
    return f'<linearGradient id="{gid}" x1="0" y1="0" x2="{x2}" y2="{y2}"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient>'


def rgrad(gid, a, b, cx=.38, cy=.35):
    return f'<radialGradient id="{gid}" cx="{cx}" cy="{cy}"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></radialGradient>'


def marigold(x, y, r, col='#FF9F1C'):
    s = ''.join(f'<circle cx="{x + math.cos(a) * r * .55:.1f}" cy="{y + math.sin(a) * r * .55:.1f}" r="{r * .45:.1f}" fill="{col}" stroke="{INK}" stroke-width="1.5"/>'
                for a in [i * math.pi / 4 for i in range(8)])
    return s + f'<circle cx="{x}" cy="{y}" r="{r * .42:.1f}" fill="{shade(col, -.25)}" stroke="{INK}" stroke-width="1.5"/>'


def bolt(x, y, r=2.6):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="#d9dde8" stroke="{INK}" stroke-width="1.2"/>'


def eye(x, y, r, col='#B6F23C'):
    """雾霾机器人的独眼：深色眼眶 + 发光瞳孔。"""
    return (f'<circle cx="{x}" cy="{y}" r="{r * 1.35:.1f}" fill="{INK}"/>'
            f'<circle cx="{x}" cy="{y}" r="{r:.1f}" fill="url(#eyeg)"/>'
            f'<circle cx="{x}" cy="{y + r * .15:.1f}" r="{r * .42:.1f}" fill="#16301a"/>'
            f'<circle cx="{x - r * .35:.1f}" cy="{y - r * .35:.1f}" r="{r * .22:.1f}" fill="#fff"/>')


EYE = rgrad('eyeg', '#F4FFB0', '#7FC31C', .5, .4)


def smoke(x, y, r, op=.75, col='#8a7fa8'):
    return ''.join(f'<circle cx="{x + dx * r:.1f}" cy="{y + dy * r:.1f}" r="{r * s:.1f}" fill="{col}" stroke="{INK}" stroke-width="2" opacity="{op}"/>'
                   for dx, dy, s in [(-.5, .1, .55), (.45, .15, .5), (0, -.25, .62), (0, .35, .45)])


# ═══════════════════════════════════════ 主角
P = 'jet'


def jet_body():
    # 140×160，机头朝上，中心约 (70, 78)
    wing = 'M70 70 L8 104 Q4 116 14 118 L70 104 L126 118 Q136 116 132 104Z'
    tail = 'M70 126 L40 148 Q38 154 46 154 L70 146 L94 154 Q102 154 100 148Z'
    body = 'M70 6 Q92 30 92 78 Q92 124 80 146 L60 146 Q48 124 48 78 Q48 30 70 6Z'
    tassels = ''.join(
        f'<path d="M{x} {y} L{x} {y + 12}" stroke="{INK}" stroke-width="2"/><circle cx="{x}" cy="{y + 14}" r="3.6" fill="{c}" stroke="{INK}" stroke-width="1.5"/>'
        for x, y, c in [(20, 116, '#E84A7F'), (34, 113, '#FFC93C'), (48, 110, '#5BBA47'), (92, 110, '#5BBA47'), (106, 113, '#FFC93C'), (120, 116, '#E84A7F')])
    s = (f'<path d="{wing}" fill="{INK}" opacity=".25" transform="translate(0 6)"/>'
         + tassels
         + f'<path d="{wing}" fill="url(#jw)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
         f'<path d="M20 108 L60 96 M120 108 L80 96" stroke="#fff" stroke-width="3" opacity=".5"/>'
         + marigold(32, 104, 8) + marigold(108, 104, 8, '#E84A7F')
         # 补丁（拼装感）
         + f'<rect x="96" y="92" width="14" height="10" rx="2" fill="#c9b48a" stroke="{INK}" stroke-width="1.6" transform="rotate(-18 103 97)"/>'
         + f'<path d="{tail}" fill="#E84A7F" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
         f'<path d="{body}" fill="url(#jb)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
         # 卡车彩绘：红绿条纹 + 小三角花边
         f'<path d="M50 98 Q70 106 90 98 L90 108 Q70 116 50 108Z" fill="#E84A7F" stroke="{INK}" stroke-width="2"/>'
         + ''.join(f'<path d="M{x} 108 L{x + 4} 116 L{x + 8} 108Z" fill="#5BBA47" stroke="{INK}" stroke-width="1.2"/>' for x in range(52, 88, 8))
         + f'<path d="M54 122 Q70 128 86 122" stroke="#1FA398" stroke-width="5" fill="none"/>'
         f'<text x="70" y="141" font-family="Baloo 2" font-weight="800" font-size="13" text-anchor="middle" fill="#fff" stroke="{INK}" stroke-width="3" paint-order="stroke">OK</text>'
         # 机头花纹
         f'<path d="M62 26 Q70 18 78 26" stroke="#E84A7F" stroke-width="4" fill="none"/>'
         + ''.join(bolt(x, y, 2) for x, y in [(56, 86), (84, 86), (56, 60), (84, 60)])
         # 座舱 + 飞行员（护目镜）
         + f'<ellipse cx="70" cy="62" rx="15" ry="22" fill="#7FD1F2" stroke="{INK}" stroke-width="3.5"/>'
         f'<circle cx="70" cy="66" r="9" fill="#a0603a" stroke="{INK}" stroke-width="2"/>'
         f'<path d="M61 63 Q70 55 79 63" stroke="#c8102e" stroke-width="5" fill="none"/>'
         f'<rect x="61" y="62" width="18" height="6" rx="3" fill="#FFC93C" stroke="{INK}" stroke-width="1.6"/>'
         + hi(64, 50, 4, 9, .65, -10)
         + hi(58, 40, 4, 14, .45, -8))
    d = grad('jw', '#3fd0c2', '#178a80') + grad('jb', '#FFE07A', '#FFA62B')
    return s, d


b, d = jet_body()
save(P, 'jet', 140, 160, b, d)
# 受击时整机闪白
save(P, 'jet_flash', 140, 160,
     '<path d="M70 70 L8 104 Q4 116 14 118 L70 104 L126 118 Q136 116 132 104Z M70 126 L40 148 Q38 154 46 154 L70 146 L94 154 Q102 154 100 148Z M70 6 Q92 30 92 78 Q92 124 80 146 L60 146 Q48 124 48 78 Q48 30 70 6Z" fill="#fff"/>')
# 尾焰（两帧）
for i, k in enumerate((1, .8)):
    save(P, f'flame_{i}', 40, 80,
         f'<path d="M20 {78 * k:.0f} Q4 30 12 4 L28 4 Q36 30 20 {78 * k:.0f}Z" fill="url(#fl)"/>'
         f'<path d="M20 {54 * k:.0f} Q12 24 16 4 L24 4 Q28 24 20 {54 * k:.0f}Z" fill="#fff" opacity=".85"/>',
         '<linearGradient id="fl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE14D"/><stop offset=".6" stop-color="#FF9F1C"/><stop offset="1" stop-color="#F2542D" stop-opacity="0"/></linearGradient>')
# 翼尖吊舱（武器 4 级起挂一对，7 级起再挂一对；颜色按武器）
POD = {'spark': ('#FFC93C', '#fff6c8'), 'chakri': ('#5BBA47', '#E84A7F'), 'rocket': ('#F2542D', '#d9dde8')}
for w, (c1, c2) in POD.items():
    save(P, f'pod_{w}', 30, 56,
         f'<path d="M15 2 Q26 14 26 30 L26 48 Q15 54 4 48 L4 30 Q4 14 15 2Z" fill="{c1}" stroke="{INK}" stroke-width="3"/>'
         f'<rect x="4" y="30" width="22" height="6" fill="{c2}" stroke="{INK}" stroke-width="1.5"/>' + hi(10, 18, 3, 8, .55, -5))
# 无敌护罩
save(P, 'shield', 200, 200,
     '<circle cx="100" cy="100" r="92" fill="url(#sh)" stroke="#7FD1F2" stroke-width="5" stroke-opacity=".8"/>'
     + hi(66, 56, 22, 10, .45),
     '<radialGradient id="sh"><stop offset=".6" stop-color="#7FD1F2" stop-opacity=".05"/><stop offset="1" stop-color="#7FD1F2" stop-opacity=".45"/></radialGradient>')

# ═══════════════════════════════════════ 玩家子弹（烟花）
save(P, 'b_spark', 24, 52,
     '<path d="M12 2 Q20 20 12 50 Q4 20 12 2Z" fill="url(#bs)"/><path d="M12 8 Q15 20 12 40 Q9 20 12 8Z" fill="#fff"/>',
     '<linearGradient id="bs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".4" stop-color="#FFE14D"/><stop offset="1" stop-color="#FF9F1C" stop-opacity="0"/></linearGradient>')
save(P, 'b_spark2', 40, 72,  # 大号火花（3/5/8 级）
     '<path d="M20 2 Q36 26 20 70 Q4 26 20 2Z" fill="url(#bs2)"/><path d="M20 8 Q27 26 20 52 Q13 26 20 8Z" fill="#fff"/>'
     + sparkle(20, 16, 12),
     '<linearGradient id="bs2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#FFE14D"/><stop offset="1" stop-color="#F2542D" stop-opacity="0"/></linearGradient>')
save(P, 'b_chakri', 32, 32,  # 风火轮小转盘
     f'<circle cx="16" cy="16" r="14" fill="url(#bc)"/>'
     + ''.join(f'<path d="M16 16 L{16 + math.cos(a) * 13:.1f} {16 + math.sin(a) * 13:.1f} A13 13 0 0 1 {16 + math.cos(a + .9) * 13:.1f} {16 + math.sin(a + .9) * 13:.1f}Z" fill="{c}"/>'
               for a, c in [(0, '#E84A7F'), (2.1, '#5BBA47'), (4.2, '#FFE14D')])
     + '<circle cx="16" cy="16" r="5" fill="#fff"/>',
     '<radialGradient id="bc"><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#7cf07c" stop-opacity="0"/></radialGradient>')
save(P, 'b_rocket', 22, 50,  # 窜天猴
     f'<path d="M11 2 L18 12 L18 34 L4 34 L4 12Z" fill="#F2542D" stroke="{INK}" stroke-width="2.4" stroke-linejoin="round"/>'
     f'<path d="M4 20 L18 20" stroke="#FFC93C" stroke-width="3"/>'
     f'<path d="M4 30 L0 38 L4 36 M18 30 L22 38 L18 36" stroke="{INK}" stroke-width="2" fill="#FFC93C"/>'
     f'<path d="M11 36 Q5 44 11 50 Q17 44 11 36Z" fill="#FFE14D"/>')
save(P, 'b_stream', 12, 36, '<rect x="3" y="2" width="6" height="32" rx="3" fill="url(#bst)"/>',
     '<linearGradient id="bst" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#ff9fb8" stop-opacity="0"/></linearGradient>')

# ═══════════════════════════════════════ 敌方子弹（雾霾弹：紫粉发光）
for name, r, c in (('eb_small', 10, '#ff5ec8'), ('eb_round', 15, '#b45cff'), ('eb_big', 23, '#ff4e6a')):
    s = r * 2 + 8
    save(P, name, s, s,
         f'<circle cx="{s / 2}" cy="{s / 2}" r="{r + 3}" fill="{c}" opacity=".35"/>'
         f'<circle cx="{s / 2}" cy="{s / 2}" r="{r}" fill="url(#g{name})" stroke="#fff" stroke-width="2.5"/>'
         f'<circle cx="{s / 2 - r * .3:.1f}" cy="{s / 2 - r * .3:.1f}" r="{r * .3:.1f}" fill="#fff" opacity=".9"/>',
         rgrad(f'g{name}', '#fff', c, .45, .45))

# ═══════════════════════════════════════ 雾霾机器人（朝下）
METAL = grad('mt', '#8a90ad', '#4e5472')
DEFS = METAL + EYE + grad('mt2', '#a59ac8', '#5e4f86') + grad('rust', '#c98a52', '#7a4a28')


def puff():  # 小无人机：圆罐身 + 两个旋翼 + 冒烟
    return (smoke(48, 14, 16, .6)
            + ''.join(f'<ellipse cx="{x}" cy="34" rx="20" ry="5" fill="#d9dde8" opacity=".6" stroke="{INK}" stroke-width="2"/><rect x="{x - 3}" y="34" width="6" height="14" fill="{INK}"/>' for x in (22, 74))
            + f'<rect x="20" y="42" width="56" height="14" rx="6" fill="#5e4f86" stroke="{INK}" stroke-width="3"/>'
            f'<circle cx="48" cy="58" r="26" fill="url(#mt)" stroke="{INK}" stroke-width="4"/>'
            + eye(48, 62, 10) + hi(38, 46, 7, 4, .45))


def zig():  # 带翅的烟罐，左右扭
    return (smoke(48, 12, 14, .55)
            + f'<path d="M24 50 L2 36 L8 64 Z M72 50 L94 36 L88 64Z" fill="url(#mt2)" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            f'<rect x="26" y="24" width="44" height="58" rx="18" fill="url(#mt)" stroke="{INK}" stroke-width="4"/>'
            f'<path d="M26 44 L70 44" stroke="#B6F23C" stroke-width="3" opacity=".7"/>'
            + eye(48, 60, 9) + hi(36, 34, 5, 8, .4, 0))


def gunner():  # 炮艇：宽机身 + 下方两根炮管
    return (f'<rect x="30" y="86" width="10" height="26" rx="3" fill="#3a3f58" stroke="{INK}" stroke-width="3"/>'
            f'<rect x="80" y="86" width="10" height="26" rx="3" fill="#3a3f58" stroke="{INK}" stroke-width="3"/>'
            + smoke(30, 14, 12, .55) + smoke(90, 14, 12, .55)
            + f'<path d="M8 52 Q60 10 112 52 L100 84 Q60 100 20 84Z" fill="url(#mt)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            f'<path d="M20 60 L100 60" stroke="#E84A7F" stroke-width="4"/>'
            + ''.join(bolt(x, 72) for x in (26, 94))
            + eye(60, 70, 12) + hi(40, 40, 12, 5, .4))


def diver():  # 箭头形冲刺机，红色
    return (f'<path d="M48 104 L14 30 Q48 2 82 30Z" fill="url(#dv)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            f'<path d="M14 30 L2 18 L22 22 M82 30 L94 18 L74 22" stroke="{INK}" stroke-width="3" fill="#7a2140"/>'
            f'<path d="M30 40 L48 84 L66 40" stroke="#FFC93C" stroke-width="4" fill="none" stroke-linejoin="round"/>'
            + eye(48, 38, 9, ) + hi(32, 26, 8, 4, .4))


def spinner():  # 炮塔：圆盘 + 一圈喷口
    s = ''.join(f'<rect x="{60 + math.cos(a) * 46 - 7:.1f}" y="{60 + math.sin(a) * 46 - 7:.1f}" width="14" height="14" rx="3" fill="#3a3f58" stroke="{INK}" stroke-width="2.5" transform="rotate({math.degrees(a):.0f} {60 + math.cos(a) * 46:.1f} {60 + math.sin(a) * 46:.1f})"/>'
                for a in [i * math.pi / 4 for i in range(8)])
    return (s + f'<circle cx="60" cy="60" r="44" fill="url(#mt2)" stroke="{INK}" stroke-width="4"/>'
            f'<circle cx="60" cy="60" r="30" fill="none" stroke="#B6F23C" stroke-width="3" stroke-dasharray="8 6" opacity=".8"/>'
            + eye(60, 60, 13) + hi(44, 40, 10, 5, .4))


def tank():  # 重装飞艇：长椭圆气囊 + 吊舱 + 三根烟囱
    return (''.join(smoke(x, 12, 14, .6) for x in (50, 80, 110))
            + ''.join(f'<rect x="{x - 7}" y="14" width="14" height="22" fill="#5e4f86" stroke="{INK}" stroke-width="3"/>' for x in (50, 80, 110))
            + f'<ellipse cx="80" cy="70" rx="72" ry="38" fill="url(#mt)" stroke="{INK}" stroke-width="5"/>'
            + ''.join(f'<path d="M{x} 34 Q{x + 6} 70 {x} 106" stroke="{INK}" stroke-width="2" fill="none" opacity=".4"/>' for x in (40, 60, 100, 120))
            + f'<path d="M20 70 L140 70" stroke="#E84A7F" stroke-width="5"/>'
            f'<rect x="54" y="98" width="52" height="34" rx="10" fill="url(#rust)" stroke="{INK}" stroke-width="4"/>'
            f'<rect x="48" y="128" width="12" height="20" rx="3" fill="#3a3f58" stroke="{INK}" stroke-width="3"/><rect x="100" y="128" width="12" height="20" rx="3" fill="#3a3f58" stroke="{INK}" stroke-width="3"/>'
            + ''.join(bolt(x, 84) for x in (30, 130))
            + eye(80, 115, 10) + hi(50, 50, 22, 8, .4))


def mine():  # 刺球烟雷
    s = ''.join(f'<path d="M{48 + math.cos(a) * 26:.1f} {48 + math.sin(a) * 26:.1f} L{48 + math.cos(a) * 44:.1f} {48 + math.sin(a) * 44:.1f}" stroke="{INK}" stroke-width="7" stroke-linecap="round"/>'
                f'<path d="M{48 + math.cos(a) * 26:.1f} {48 + math.sin(a) * 26:.1f} L{48 + math.cos(a) * 42:.1f} {48 + math.sin(a) * 42:.1f}" stroke="#ff4e6a" stroke-width="3.5" stroke-linecap="round"/>'
                for a in [i * math.pi / 4 + .39 for i in range(8)])
    return (s + f'<circle cx="48" cy="48" r="28" fill="url(#mt2)" stroke="{INK}" stroke-width="4"/>'
            f'<circle cx="48" cy="48" r="12" fill="#ff4e6a" stroke="{INK}" stroke-width="3"/><circle cx="48" cy="48" r="5" fill="#fff"/>'
            + hi(38, 36, 7, 4, .45))


def carrier():  # 飞行小工厂：厂房 + 锯齿屋顶 + 舱门
    roof = ''.join(f'<path d="M{x} 46 L{x + 20} 26 L{x + 20} 46Z" fill="#5e4f86" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>' for x in range(22, 140, 24))
    return (smoke(40, 14, 16, .65) + smoke(132, 10, 18, .65)
            + f'<rect x="30" y="8" width="18" height="38" fill="url(#rust)" stroke="{INK}" stroke-width="3"/><rect x="122" y="4" width="18" height="42" fill="url(#rust)" stroke="{INK}" stroke-width="3"/>'
            + roof
            + f'<rect x="10" y="44" width="150" height="92" rx="14" fill="url(#mt)" stroke="{INK}" stroke-width="5"/>'
            + ''.join(f'<rect x="{x}" y="60" width="18" height="16" rx="3" fill="#B6F23C" opacity=".8" stroke="{INK}" stroke-width="2"/>' for x in (24, 48, 104, 128))
            + f'<rect x="58" y="94" width="54" height="42" rx="6" fill="#2e3248" stroke="{INK}" stroke-width="4"/>'
            + ''.join(f'<path d="M60 {y} L110 {y}" stroke="#FFC93C" stroke-width="3"/>' for y in (104, 116, 128))
            + f'<path d="M4 64 L10 64 M160 64 L166 64" stroke="{INK}" stroke-width="5"/>'
            + eye(85, 68, 9) + hi(40, 56, 18, 5, .4, 0))


ENEMY = {'puff': (96, 96, puff), 'zig': (96, 96, zig), 'gunner': (120, 120, gunner), 'diver': (96, 110, diver),
         'spinner': (120, 120, spinner), 'tank': (160, 150, tank), 'mine': (96, 96, mine), 'carrier': (170, 150, carrier)}
for k, (w, h, fn) in ENEMY.items():
    save(P, f'e_{k}', w, h, fn(), DEFS + grad('dv', '#ff6f8f', '#a8264a'))

# ═══════════════════════════════════════ Boss（260×260，迷你 Boss 同图缩小）
def boss_face(cx, cy, s=1, mustache=True, angry=True):
    f = eye(cx - 26 * s, cy, 13 * s) + eye(cx + 26 * s, cy, 13 * s)
    if angry:
        f += f'<path d="M{cx - 44 * s} {cy - 24 * s} L{cx - 12 * s} {cy - 14 * s} M{cx + 44 * s} {cy - 24 * s} L{cx + 12 * s} {cy - 14 * s}" stroke="{INK}" stroke-width="{7 * s}" stroke-linecap="round"/>'
    if mustache:
        f += (f'<path d="M{cx} {cy + 26 * s} Q{cx - 20 * s} {cy + 16 * s} {cx - 44 * s} {cy + 34 * s} Q{cx - 22 * s} {cy + 36 * s} {cx} {cy + 30 * s}'
              f' Q{cx + 22 * s} {cy + 36 * s} {cx + 44 * s} {cy + 34 * s} Q{cx + 20 * s} {cy + 16 * s} {cx} {cy + 26 * s}Z" fill="#2b2438" stroke="{INK}" stroke-width="3"/>')
    return f


def b_chimney():  # 烟囱大爷：三根砖砌烟囱 + 大脸锅炉
    s = ''.join(smoke(x, 30, 26, .7, '#6f6690') for x in (70, 130, 190))
    for x, h in ((70, 60), (130, 40), (190, 60)):
        s += f'<rect x="{x - 20}" y="{h}" width="40" height="{120 - h}" fill="url(#brk)" stroke="{INK}" stroke-width="4"/>'
        s += ''.join(f'<path d="M{x - 20} {y} L{x + 20} {y}" stroke="{INK}" stroke-width="1.5" opacity=".5"/>' for y in range(h + 12, 120, 12))
        s += f'<rect x="{x - 24}" y="{h - 6}" width="48" height="12" rx="3" fill="#7a4a28" stroke="{INK}" stroke-width="3"/>'
    s += (f'<rect x="24" y="110" width="212" height="120" rx="40" fill="url(#mt)" stroke="{INK}" stroke-width="6"/>'
          f'<rect x="40" y="200" width="180" height="20" rx="8" fill="#3a3f58"/>'
          + ''.join(f'<rect x="{x}" y="198" width="14" height="40" rx="4" fill="#3a3f58" stroke="{INK}" stroke-width="3"/>' for x in (56, 96, 150, 190))
          + boss_face(130, 152) + hi(70, 128, 26, 8, .4))
    return s


def b_pankha():  # 风暴大风扇：大圆框 + 扇叶 + 中心独眼
    blades = ''.join(f'<path d="M130 130 Q{130 + math.cos(a) * 60:.0f} {130 + math.sin(a) * 60 - 40:.0f} {130 + math.cos(a) * 96:.0f} {130 + math.sin(a) * 96:.0f} Q{130 + math.cos(a + .5) * 70:.0f} {130 + math.sin(a + .5) * 70:.0f} 130 130Z" fill="url(#mt2)" stroke="{INK}" stroke-width="3" transform="rotate(0)"/>'
                     for a in [i * math.pi * 2 / 5 for i in range(5)])
    return (f'<circle cx="130" cy="130" r="118" fill="#2e3248" stroke="{INK}" stroke-width="6"/>'
            f'<circle cx="130" cy="130" r="104" fill="url(#mt)" stroke="{INK}" stroke-width="4"/>' + blades
            + ''.join(f'<circle cx="130" cy="130" r="{r}" fill="none" stroke="{INK}" stroke-width="2.5" opacity=".55"/>' for r in (60, 84, 104))
            + f'<path d="M30 130 L230 130 M130 30 L130 230" stroke="{INK}" stroke-width="2.5" opacity=".55"/>'
            + f'<circle cx="130" cy="130" r="34" fill="#E84A7F" stroke="{INK}" stroke-width="5"/>' + eye(130, 130, 18)
            + ''.join(bolt(130 + math.cos(a) * 112, 130 + math.sin(a) * 112, 4) for a in [i * math.pi / 4 for i in range(8)])
            + hi(80, 66, 30, 10, .35))


def b_genset():  # 发电机大王：方箱 + 排气管王冠 + 电缆
    crown = ''.join(f'<rect x="{x - 9}" y="{y}" width="18" height="{70 - y}" rx="4" fill="url(#gold)" stroke="{INK}" stroke-width="3"/>'
                    + smoke(x, y - 8, 12, .6, '#6f6690') for x, y in ((70, 24), (100, 10), (130, 2), (160, 10), (190, 24)))
    return (crown + f'<rect x="20" y="60" width="220" height="170" rx="26" fill="#E8B23A" stroke="{INK}" stroke-width="6"/>'
            f'<rect x="34" y="74" width="192" height="142" rx="18" fill="url(#mt)" stroke="{INK}" stroke-width="3"/>'
            + ''.join(f'<path d="M50 {y} L94 {y}" stroke="{INK}" stroke-width="4" opacity=".6"/><path d="M166 {y} L210 {y}" stroke="{INK}" stroke-width="4" opacity=".6"/>' for y in range(170, 210, 10))
            + f'<path d="M14 120 Q-4 150 14 180 M246 120 Q264 150 246 180" stroke="{INK}" stroke-width="8" fill="none"/>'
            f'<path d="M14 120 Q-4 150 14 180 M246 120 Q264 150 246 180" stroke="#FFC93C" stroke-width="3" fill="none"/>'
            f'<rect x="104" y="176" width="52" height="30" rx="6" fill="#2e3248" stroke="{INK}" stroke-width="3"/>'
            f'<path d="M122 180 L114 194 L130 192 L122 204" stroke="#FFE14D" stroke-width="4" fill="none"/>'
            + boss_face(130, 120, 1, mustache=False) + hi(70, 86, 26, 8, .35))


def b_tanker():  # 油罐车大叔：圆柱罐 + 车头 + 卡车彩绘
    return (smoke(60, 26, 20, .7, '#6f6690') + smoke(200, 26, 20, .7, '#6f6690')
            + f'<rect x="50" y="30" width="20" height="40" fill="#3a3f58" stroke="{INK}" stroke-width="3"/><rect x="190" y="30" width="20" height="40" fill="#3a3f58" stroke="{INK}" stroke-width="3"/>'
            f'<rect x="14" y="60" width="232" height="120" rx="60" fill="url(#tk)" stroke="{INK}" stroke-width="6"/>'
            f'<path d="M30 90 L230 90" stroke="#E84A7F" stroke-width="7"/>'
            + ''.join(f'<path d="M{x} 92 L{x + 7} 104 L{x + 14} 92Z" fill="#5BBA47" stroke="{INK}" stroke-width="1.5"/>' for x in range(36, 224, 14))
            + f'<rect x="60" y="164" width="140" height="80" rx="22" fill="#1FA398" stroke="{INK}" stroke-width="6"/>'
            f'<rect x="76" y="176" width="108" height="34" rx="10" fill="#7FD1F2" stroke="{INK}" stroke-width="3"/>'
            + eye(106, 193, 11) + eye(154, 193, 11)
            + f'<path d="M108 222 Q130 212 152 222 Q130 236 108 222Z" fill="#2b2438" stroke="{INK}" stroke-width="3"/>'
            + ''.join(f'<circle cx="{x}" cy="238" r="9" fill="#FFC93C" stroke="{INK}" stroke-width="3"/>' for x in (80, 180))
            + marigold(40, 120, 12, '#FFC93C') + marigold(220, 120, 12, '#FFC93C')
            + hi(80, 76, 40, 8, .4, 0))


def b_kabaad():  # 破烂王：废品堆成的机器人（轮胎、铁皮、锅）
    return (f'<circle cx="54" cy="196" r="38" fill="#2e3248" stroke="{INK}" stroke-width="6"/><circle cx="54" cy="196" r="16" fill="#8a90ad" stroke="{INK}" stroke-width="3"/>'
            f'<circle cx="206" cy="196" r="38" fill="#2e3248" stroke="{INK}" stroke-width="6"/><circle cx="206" cy="196" r="16" fill="#8a90ad" stroke="{INK}" stroke-width="3"/>'
            f'<path d="M30 70 L230 56 L238 180 L22 186Z" fill="url(#rust)" stroke="{INK}" stroke-width="6" stroke-linejoin="round"/>'
            f'<rect x="40" y="80" width="80" height="50" rx="6" fill="url(#mt)" stroke="{INK}" stroke-width="3" transform="rotate(-6 80 105)"/>'
            f'<rect x="138" y="76" width="84" height="56" rx="6" fill="url(#mt2)" stroke="{INK}" stroke-width="3" transform="rotate(5 180 104)"/>'
            + ''.join(bolt(x, y, 3.5) for x, y in [(44, 84), (112, 80), (146, 80), (214, 86), (40, 170), (220, 166)])
            + f'<path d="M80 30 Q130 -6 180 30 L170 60 L90 62Z" fill="#8a90ad" stroke="{INK}" stroke-width="5"/>'  # 锅当头盔
            f'<rect x="124" y="0" width="12" height="20" rx="4" fill="#3a3f58" stroke="{INK}" stroke-width="3"/>'
            + boss_face(130, 146, .95) + hi(70, 70, 26, 7, .35))


BOSS_DEFS = DEFS + grad('brk', '#c0583a', '#7d2e1d') + grad('gold', '#FFE07A', '#d49a1a') + grad('tk', '#e9edf5', '#9aa3bd')
for k, fn in (('chimney', b_chimney), ('pankha', b_pankha), ('genset', b_genset), ('tanker', b_tanker), ('kabaad', b_kabaad)):
    save(P, f'boss_{k}', 260, 260, fn(), BOSS_DEFS)

# ═══════════════════════════════════════ 道具
def token(col, inner):
    return (f'<circle cx="32" cy="32" r="28" fill="{col}" opacity=".3"/>'
            f'<circle cx="32" cy="32" r="22" fill="url(#tg)" stroke="{INK}" stroke-width="3.5"/>' + inner + hi(24, 22, 6, 3, .6)), rgrad('tg', shade(col, .5), col)


for name, col, inner in [
    ('p', '#4f7fff', f'<text x="32" y="42" font-family="Baloo 2" font-weight="800" font-size="30" text-anchor="middle" fill="#fff" stroke="{INK}" stroke-width="4" paint-order="stroke">P</text>'),
    ('w_spark', '#FFC93C', f'<path d="M32 14 L32 50" stroke="{INK}" stroke-width="5"/>' + sparkle(32, 22, 14, '#fff') + f'<circle cx="32" cy="22" r="4" fill="#F2542D"/>'),
    ('w_chakri', '#5BBA47', ''.join(f'<path d="M32 32 L{32 + math.cos(a) * 15:.1f} {32 + math.sin(a) * 15:.1f} A15 15 0 0 1 {32 + math.cos(a + 1) * 15:.1f} {32 + math.sin(a + 1) * 15:.1f}Z" fill="{c}" stroke="{INK}" stroke-width="1.5"/>' for a, c in [(0, '#E84A7F'), (2.1, '#FFE14D'), (4.2, '#fff')]) + '<circle cx="32" cy="32" r="4" fill="#fff"/>'),
    ('w_rocket', '#F2542D', f'<path d="M32 12 L40 22 L40 42 L24 42 L24 22Z" fill="#fff" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="M24 38 L18 48 L24 44 M40 38 L46 48 L40 44" stroke="{INK}" stroke-width="2.5" fill="#FFC93C"/><path d="M32 44 Q28 50 32 54 Q36 50 32 44Z" fill="#FFE14D"/>'),
    ('heart', '#E84A7F', f'<path d="M32 46 C14 34 18 18 28 20 Q32 22 32 26 Q32 22 36 20 C46 18 50 34 32 46Z" fill="#fff" stroke="{INK}" stroke-width="2.5"/>'),
    ('bomb', '#7B4FC9', ''),
]:
    if name == 'bomb':
        continue
    b, d = token(col, inner)
    save(P, f'k_{name}', 64, 64, b, d)
# 大烟花筒 Anaar（炸弹道具图标 + 场上拾取）
ANAAR = (f'<path d="M20 58 Q14 30 32 22 Q50 30 44 58Z" fill="url(#an)" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/>'
         f'<path d="M18 44 Q32 50 46 44" stroke="#FFC93C" stroke-width="4" fill="none"/>'
         + ''.join(f'<circle cx="{x}" cy="{y}" r="2.6" fill="#fff"/>' for x, y in [(26, 36), (38, 36), (32, 30)])
         + f'<path d="M32 22 L32 12" stroke="{INK}" stroke-width="3"/>' + sparkle(32, 9, 9, '#FFE14D') + hi(25, 34, 3, 7, .5, 0))
save(P, 'k_bomb', 64, 64, f'<circle cx="32" cy="36" r="28" fill="#7B4FC9" opacity=".3"/>' + ANAAR, grad('an', '#b08cff', '#5a2fb0'))
save(P, 'anaar', 64, 64, ANAAR, grad('an', '#b08cff', '#5a2fb0'))
save(P, 'gem', 36, 36,
     f'<path d="M18 4 L32 14 L26 32 L10 32 L4 14Z" fill="url(#gm)" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>'
     f'<path d="M4 14 L32 14 M18 4 L12 14 L18 32 L24 14Z" stroke="#fff" stroke-width="1.5" fill="none" opacity=".6"/>',
     grad('gm', '#b6fff4', '#1FA398'))
save(P, 'heart_ui', 48, 44,
     f'<path d="M24 40 C4 26 6 6 18 8 Q24 10 24 16 Q24 10 30 8 C42 6 44 26 24 40Z" fill="#E84A7F" stroke="{INK}" stroke-width="3.5"/>' + hi(16, 16, 4, 3, .6))
save(P, 'heart_empty', 48, 44,
     f'<path d="M24 40 C4 26 6 6 18 8 Q24 10 24 16 Q24 10 30 8 C42 6 44 26 24 40Z" fill="#1D2B53" opacity=".55" stroke="#fff" stroke-width="2.5" stroke-opacity=".5"/>')
# 补给箱（Sun 买 +2 烟花筒）
save(P, 'crate', 96, 96,
     f'<rect x="14" y="30" width="68" height="56" rx="8" fill="url(#rust)" stroke="{INK}" stroke-width="4"/>'
     f'<path d="M14 46 L82 46" stroke="{INK}" stroke-width="3"/>'
     + ANAAR.replace('<path d="M20 58', '<path transform="translate(-6 -16) scale(.75)" d="M20 58') 
     + f'<text x="62" y="76" font-family="Baloo 2" font-weight="800" font-size="26" text-anchor="middle" fill="#fff" stroke="{INK}" stroke-width="5" paint-order="stroke">+2</text>',
     grad('rust', '#c98a52', '#7a4a28') + grad('an', '#b08cff', '#5a2fb0'))

# ═══════════════════════════════════════ 特效
save(P, 'beam', 110, 64, '<rect x="0" y="0" width="110" height="64" fill="url(#bm)"/><rect x="40" y="0" width="30" height="64" fill="#fff" opacity=".9"/>',
     '<linearGradient id="bm" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff4e6a" stop-opacity="0"/><stop offset=".3" stop-color="#ff4e6a"/><stop offset=".5" stop-color="#ffb3c4"/><stop offset=".7" stop-color="#ff4e6a"/><stop offset="1" stop-color="#ff4e6a" stop-opacity="0"/></linearGradient>')
save(P, 'warn', 110, 64, '<rect x="0" y="0" width="110" height="64" fill="#ff4e6a" opacity=".22"/><path d="M4 0 L4 64 M106 0 L106 64" stroke="#ff4e6a" stroke-width="4" stroke-dasharray="12 8"/>')
save(P, 'smoke', 64, 64, '<circle cx="32" cy="32" r="26" fill="url(#smk)"/>',
     '<radialGradient id="smk"><stop offset="0" stop-color="#b6aed0" stop-opacity=".9"/><stop offset="1" stop-color="#8a7fa8" stop-opacity="0"/></radialGradient>')
save(P, 'chip', 24, 24, f'<path d="M3 20 L10 3 L21 14Z" fill="#c9cde0" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>')
save(P, 'muzzle', 48, 48, sparkle(24, 24, 22, '#FFE14D') + sparkle(24, 24, 12, '#fff'))
save(P, 'cloud', 260, 120,  # 前景飘过的云
     f'<path d="M30 100 Q0 100 10 74 Q8 46 46 50 Q56 14 104 22 Q134 0 164 30 Q204 18 214 54 Q256 56 246 92 Q244 108 212 104Z" fill="#fff" opacity=".92"/>'
     f'<path d="M30 100 Q60 90 110 98 Q170 106 212 104" stroke="#d6ecf7" stroke-width="10" fill="none"/>')

# ═══════════════════════════════════════ 背景：四个时段的天空，底部远景城市天际线（静止），云层另用平铺图滚动
W_, H_ = 720, 1280
SKIES = [('dawn', '#ffb8a3', '#ffe2b8', '#ffd9a0', '#c98a8a'), ('noon', '#4fb7ea', '#bfe9fb', '#fff6c8', '#6c8fb0'),
         ('dusk', '#4a2f86', '#ff8a5c', '#FFC93C', '#5a3a6e'), ('night', '#0e1a44', '#2e3f8a', '#e8f0ff', '#1d2b53')]
for i, (name, top, bot, sun, city) in enumerate(SKIES):
    rnd = random.Random(30 + i)
    stars = ''
    if name in ('night', 'dusk'):
        stars = ''.join(f'<circle cx="{rnd.uniform(0, W_):.0f}" cy="{rnd.uniform(0, 700):.0f}" r="{rnd.uniform(1, 2.6):.1f}" fill="#fff" opacity="{rnd.uniform(.3, .9):.2f}"/>' for _ in range(90 if name == 'night' else 30))
    sx, sy = (540, 260) if i % 2 else (170, 300)
    orb = (f'<circle cx="{sx}" cy="{sy}" r="150" fill="{sun}" opacity=".18"/><circle cx="{sx}" cy="{sy}" r="90" fill="{sun}" opacity=".3"/>'
           f'<circle cx="{sx}" cy="{sy}" r="58" fill="{sun}"/>')
    if name == 'night':
        orb += f'<circle cx="{sx + 22}" cy="{sy - 14}" r="50" fill="{top}"/>'
    # 远景天际线：楼房、水塔、清真寺般的圆顶不画，只画普通楼和水塔、手机塔
    sky_line = ''
    x = -10
    while x < W_:
        w = rnd.randint(40, 90); h = rnd.randint(80, 230)
        sky_line += f'<rect x="{x}" y="{H_ - h}" width="{w}" height="{h}" fill="{city}"/>'
        for wy in range(H_ - h + 14, H_ - 10, 22):
            for wx in range(x + 8, x + w - 10, 16):
                if rnd.random() < (.45 if name == 'night' else .15):
                    sky_line += f'<rect x="{wx}" y="{wy}" width="7" height="10" fill="{"#FFE58A" if name in ("night", "dusk") else "#fff"}" opacity=".6"/>'
        if rnd.random() < .25:
            sky_line += f'<rect x="{x + w / 2 - 14}" y="{H_ - h - 34}" width="28" height="24" rx="4" fill="{city}"/><path d="M{x + w / 2 - 10} {H_ - h - 10} L{x + w / 2 - 14} {H_ - h} M{x + w / 2 + 10} {H_ - h - 10} L{x + w / 2 + 14} {H_ - h}" stroke="{city}" stroke-width="4"/>'
        x += w + rnd.randint(0, 6)
    save('jet_bg', f'bg_jet_{i}', W_, H_,
         f'<rect width="{W_}" height="{H_}" fill="url(#sky{i})"/>{stars}{orb}'
         f'<g opacity=".55">{sky_line}</g>'
         f'<rect y="{H_ - 300}" width="{W_}" height="300" fill="url(#haze{i})"/>',
         grad(f'sky{i}', top, bot)
         + f'<linearGradient id="haze{i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{bot}" stop-opacity="0"/><stop offset="1" stop-color="{bot}" stop-opacity=".5"/></linearGradient>')

# 可上下平铺的云层（透明底）：两层不同速度滚动
for layer, (n, op, sc) in enumerate(((7, .35, .8), (5, .6, 1.25))):
    rnd = random.Random(70 + layer)
    clouds = ''
    for _ in range(n):
        cx, cy, s = rnd.uniform(-40, W_ + 40), rnd.uniform(0, H_), sc * rnd.uniform(.7, 1.3)
        for dy in (-H_, 0, H_):  # 上下各画一份，保证平铺无缝
            y = cy + dy
            if -200 < y < H_ + 200:
                clouds += ''.join(f'<ellipse cx="{cx + ox * s:.0f}" cy="{y + oy * s:.0f}" rx="{rx * s:.0f}" ry="{ry * s:.0f}" fill="#fff"/>'
                                  for ox, oy, rx, ry in [(0, 0, 90, 34), (-60, 10, 54, 26), (60, 8, 60, 28), (-10, -22, 54, 30)])
    save('jet_bg', f'clouds_{layer}', W_, H_, f'<g opacity="{op}">{clouds}</g>')

exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'art2.py'), encoding='utf-8').read())

items = list({(it['pack'], it['name']): it for it in items}.values())  # 同名帧取最后一张
json.dump(items, open(f'{out}/manifest.json', 'w'), indent=1)
print(len(items), 'sprites')
