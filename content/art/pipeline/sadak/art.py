"""Sadak Rush 美术：代码绘制 SVG，风格对齐 content/art/style-guide.md（深蓝描边、扁平、左上高光）。

全部是“从后面看”的视角（伪 3D 赛车）：摩托车手（玩家 + 5 个对手 + 冠军，直行 / 压弯两帧）、
印度公路上的车流（小轿车、嘟嘟车、小货车、彩绘大卡车、长途大巴、拖拉机）、路边景物、
终点 / 检查点拱门，以及六种地貌的远景（田野、城市、海岸、山路、沙漠、夜晚），远景左右可无缝平铺。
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


def grad(gid, a, b, vert=True):
    x2, y2 = (0, 1) if vert else (1, 0)
    return f'<linearGradient id="{gid}" x1="0" y1="0" x2="{x2}" y2="{y2}"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient>'


def rr(x, y, w, h, r, fill, sw=4, extra=''):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{INK}" stroke-width="{sw}" {extra}/>'


def shadow(cx, y, rx, ry=10):
    return f'<ellipse cx="{cx}" cy="{y}" rx="{rx}" ry="{ry}" fill="#000" opacity=".28"/>'


def lamp(x, y, w, h, col='#ff3b3b'):
    return rr(x, y, w, h, 4, col, 3) + f'<rect x="{x + 3}" y="{y + 3}" width="{w * .4:.0f}" height="{h * .35:.0f}" rx="2" fill="#fff" opacity=".6"/>'


def wheel(x, y, w, h):
    return rr(x, y, w, h, w * .35, '#20232e', 4) + f'<rect x="{x + w * .3:.0f}" y="{y + 4}" width="{w * .15:.0f}" height="{h - 8}" fill="#3a3f52"/>'


def plate(cx, y, w=54, h=18, txt='SQ 24'):
    return (rr(cx - w / 2, y, w, h, 3, '#FFE14D', 2.5)
            + f'<text x="{cx}" y="{y + h - 4}" font-family="Baloo 2" font-weight="800" font-size="{h - 4}" text-anchor="middle" fill="{INK}">{txt}</text>')


def marigold(x, y, r, col='#FF9F1C'):
    s = ''.join(f'<circle cx="{x + math.cos(a) * r * .55:.1f}" cy="{y + math.sin(a) * r * .55:.1f}" r="{r * .45:.1f}" fill="{col}" stroke="{INK}" stroke-width="1.5"/>'
                for a in [i * math.pi / 4 for i in range(8)])
    return s + f'<circle cx="{x}" cy="{y}" r="{r * .42:.1f}" fill="{shade(col, -.25)}" stroke="{INK}" stroke-width="1.5"/>'


P = 'sadak'
# ═══════════════════════════════════════ 摩托车手（背面）。颜色：0 玩家，1–5 对手，7 冠军
RIDERS = {0: ('#FF9F1C', '#1FA398', '#FFC93C'), 1: ('#E84A7F', '#3a3f58', '#ffffff'), 2: ('#4f7fff', '#c8102e', '#FFE14D'),
          3: ('#5BBA47', '#5a2fb0', '#ffffff'), 4: ('#b08cff', '#F2542D', '#1D2B53'), 5: ('#e9edf5', '#178a80', '#E84A7F'),
          7: ('#20232e', '#d4a017', '#FFC93C')}


def biker(jacket, bike, helmet, lean=0):
    # 画布 150×200，车轮触地点 (75, 190)
    body = (wheel(63, 118, 24, 72)
            + f'<path d="M52 122 Q75 104 98 122 L94 140 Q75 130 56 140Z" fill="{bike}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'  # 后挡泥板
            + rr(66, 126, 18, 10, 3, '#ff3b3b', 3)  # 尾灯
            + plate(75, 142, 40, 14, 'SQ')
            + f'<path d="M34 96 L22 88 M116 96 L128 88" stroke="{INK}" stroke-width="5" stroke-linecap="round"/>'  # 车把
            + f'<circle cx="20" cy="84" r="7" fill="#c9cde0" stroke="{INK}" stroke-width="3"/><circle cx="130" cy="84" r="7" fill="#c9cde0" stroke="{INK}" stroke-width="3"/>'  # 后视镜
            # 腿
            + f'<path d="M50 112 Q40 130 46 150 L58 150 Q56 130 62 116Z" fill="#2e3248" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            + f'<path d="M100 112 Q110 130 104 150 L92 150 Q94 130 88 116Z" fill="#2e3248" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            + rr(42, 146, 18, 12, 4, '#20232e', 3) + rr(90, 146, 18, 12, 4, '#20232e', 3)
            # 手臂 + 上身
            + f'<path d="M48 64 Q30 76 30 96 L40 100 Q44 84 56 78Z M102 64 Q120 76 120 96 L110 100 Q106 84 94 78Z" fill="{jacket}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            + f'<path d="M46 62 Q75 44 104 62 L100 118 Q75 128 50 118Z" fill="url(#jk)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            + f'<path d="M58 78 L92 78 M60 92 L90 92" stroke="{helmet}" stroke-width="5" opacity=".9"/>'
            # 头盔
            + f'<circle cx="75" cy="38" r="25" fill="{helmet}" stroke="{INK}" stroke-width="4"/>'
            + f'<path d="M53 44 Q75 54 97 44" stroke="{INK}" stroke-width="3" fill="none"/>'
            + f'<path d="M75 14 L75 60" stroke="{jacket}" stroke-width="6"/>' + hi(64, 26, 7, 4, .6))
    rot = f' transform="rotate({lean} 75 190)"' if lean else ''
    return shadow(75, 190, 46, 8) + f'<g{rot}>{body}</g>', grad('jk', shade(jacket, .15), shade(jacket, -.18))


for c, (j, b, h) in RIDERS.items():
    for nm, lean in (('s', 0), ('l', -20)):
        bd, d = biker(j, b, h, lean)
        save(P, f'bike{c}_{nm}', 150, 200, bd, d)

# ═══════════════════════════════════════ 车流（背面）
def car(col):
    return (shadow(110, 168, 104)
            + wheel(14, 120, 30, 50) + wheel(176, 120, 30, 50)
            + f'<path d="M38 60 Q110 30 182 60 L196 104 L24 104Z" fill="{shade(col, -.1)}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
            + f'<path d="M52 64 Q110 44 168 64 L176 96 L44 96Z" fill="#9fd8f0" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/>'
            + hi(80, 72, 22, 6, .5, -8)
            + rr(12, 98, 196, 56, 16, 'url(#cb)', 5)
            + lamp(20, 108, 40, 18) + lamp(160, 108, 40, 18)
            + plate(110, 112) + rr(22, 142, 176, 14, 6, '#3a3f58', 4))


def auto():
    return (shadow(90, 188, 84)
            + wheel(12, 150, 26, 40) + wheel(142, 150, 26, 40)
            + f'<path d="M20 70 Q90 -6 160 70 L160 120 L20 120Z" fill="#FFC93C" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
            + f'<path d="M30 72 Q90 16 150 72Z" fill="#20232e" opacity=".85"/>'
            + rr(56, 76, 68, 34, 8, '#9fd8f0', 3.5) + hi(74, 86, 14, 5, .5, 0)
            + rr(14, 112, 152, 60, 12, '#1FA398', 5)
            + f'<path d="M14 132 L166 132" stroke="#FFC93C" stroke-width="5"/>'
            + lamp(22, 140, 24, 16) + lamp(134, 140, 24, 16) + plate(90, 144, 50, 16)
            + f'<text x="90" y="128" font-family="Baloo 2" font-weight="800" font-size="13" text-anchor="middle" fill="#fff">TAXI</text>')


def tempo():
    sacks = ''.join(f'<ellipse cx="{x}" cy="{y}" rx="34" ry="22" fill="{c}" stroke="{INK}" stroke-width="4"/>'
                    for x, y, c in [(60, 62, '#d9c08a'), (120, 58, '#c9ad72'), (176, 64, '#d9c08a'), (90, 34, '#c9ad72'), (150, 32, '#d9c08a')])
    return (shadow(118, 200, 110)
            + wheel(16, 150, 32, 52) + wheel(188, 150, 32, 52) + sacks
            + rr(14, 70, 208, 96, 10, 'url(#tp)', 5)
            + ''.join(f'<path d="M{x} 74 L{x} 162" stroke="{INK}" stroke-width="2.5" opacity=".45"/>' for x in range(54, 200, 40))
            + f'<path d="M14 96 L222 96" stroke="#FFC93C" stroke-width="6"/>'
            + lamp(22, 136, 30, 18) + lamp(184, 136, 30, 18) + plate(118, 138)
            + rr(18, 164, 200, 14, 5, '#3a3f58', 4))


def truck():
    tass = ''.join(f'<path d="M{x} 286 L{x} 300" stroke="{INK}" stroke-width="2.5"/><circle cx="{x}" cy="304" r="5" fill="{c}" stroke="{INK}" stroke-width="2"/>'
                   for x, c in zip(range(40, 250, 21), ['#E84A7F', '#FFC93C', '#5BBA47', '#7FD1F2'] * 3))
    tri = ''.join(f'<path d="M{x} 86 L{x + 10} 102 L{x + 20} 86Z" fill="{c}" stroke="{INK}" stroke-width="2"/>'
                  for x, c in zip(range(30, 250, 20), ['#5BBA47', '#E84A7F'] * 6))
    return (shadow(140, 338, 132, 12)
            + wheel(20, 270, 42, 70) + wheel(218, 270, 42, 70)
            + rr(96, 292, 88, 30, 6, '#20232e', 4)
            + rr(18, 20, 244, 270, 14, '#c8102e', 6)
            + rr(30, 32, 220, 52, 8, '#FFC93C', 4) + marigold(140, 58, 17, '#E84A7F') + marigold(70, 58, 12) + marigold(210, 58, 12)
            + tri
            + rr(30, 108, 220, 96, 8, 'url(#tb)', 4)
            + f'<text x="140" y="142" font-family="Baloo 2" font-weight="800" font-size="30" text-anchor="middle" fill="#fff" stroke="{INK}" stroke-width="5" paint-order="stroke">HORN</text>'
            + f'<text x="140" y="190" font-family="Baloo 2" font-weight="800" font-size="40" text-anchor="middle" fill="#FFE14D" stroke="{INK}" stroke-width="6" paint-order="stroke">OK</text>'
            + f'<path d="M30 216 L250 216" stroke="#5BBA47" stroke-width="8"/><path d="M30 228 L250 228" stroke="#FFC93C" stroke-width="5"/>'
            + f'<text x="140" y="256" font-family="Baloo 2" font-weight="800" font-size="22" text-anchor="middle" fill="#fff" stroke="{INK}" stroke-width="4" paint-order="stroke">PLEASE</text>'
            + lamp(30, 262, 36, 20) + lamp(214, 262, 36, 20) + lamp(72, 262, 20, 20, '#FF9F1C') + lamp(188, 262, 20, 20, '#FF9F1C')
            + tass + hi(52, 40, 12, 5, .5, 0))


def bus():
    lug = ''.join(rr(x, y, w, h, 6, c, 3.5) for x, y, w, h, c in [(52, 6, 60, 30, '#b07a45'), (118, 2, 50, 34, '#4f7fff'), (176, 10, 56, 26, '#E84A7F')])
    return (shadow(140, 356, 132, 12)
            + wheel(22, 290, 40, 66) + wheel(218, 290, 40, 66) + lug
            + rr(34, 34, 212, 8, 3, '#8a90ad', 3)
            + rr(18, 40, 244, 270, 26, 'url(#bs)', 6)
            + rr(40, 62, 200, 96, 14, '#9fd8f0', 4) + hi(84, 84, 34, 9, .5, -6)
            + f'<path d="M140 62 L140 158" stroke="{INK}" stroke-width="3"/>'
            + f'<path d="M18 176 L262 176" stroke="#FFC93C" stroke-width="12"/><path d="M18 194 L262 194" stroke="#E84A7F" stroke-width="7"/>'
            + f'<text x="140" y="236" font-family="Baloo 2" font-weight="800" font-size="26" text-anchor="middle" fill="#fff" stroke="{INK}" stroke-width="5" paint-order="stroke">EXPRESS</text>'
            + ''.join(f'<path d="M232 {y} L250 {y}" stroke="{INK}" stroke-width="3"/>' for y in range(70, 300, 20)) + f'<path d="M232 62 L232 300 M250 62 L250 300" stroke="{INK}" stroke-width="3"/>'
            + lamp(30, 262, 40, 22) + lamp(176, 262, 40, 22) + plate(110, 266) + rr(22, 296, 236, 16, 6, '#3a3f58', 4))


def tractor():
    rnd = random.Random(4)
    cane = ''.join(f'<path d="M{x} 96 L{x + rnd.uniform(-10, 10):.0f} {rnd.uniform(6, 30):.0f}" stroke="{rnd.choice(["#7bc06a", "#5BBA47", "#a8d46a"])}" stroke-width="7" stroke-linecap="round"/>' for x in range(34, 232, 9))
    return (shadow(132, 232, 122)
            + wheel(18, 176, 36, 58) + wheel(210, 176, 36, 58)
            + f'<g stroke="{INK}" stroke-width="0">{cane}</g>'
            + f'<path d="M24 60 Q132 30 240 60 L240 100 L24 100Z" fill="#a8d46a" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            + rr(16, 92, 232, 100, 8, 'url(#tr)', 5)
            + ''.join(f'<path d="M{x} 96 L{x} 188" stroke="{INK}" stroke-width="2.5" opacity=".5"/>' for x in range(54, 240, 38))
            + f'<path d="M16 122 L248 122" stroke="#FFC93C" stroke-width="5"/>'
            + f'<path d="M110 150 L132 132 L154 150 L132 168Z" fill="#ff3b3b" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'  # 反光牌
            + lamp(24, 160, 26, 16, '#FF9F1C') + lamp(214, 160, 26, 16, '#FF9F1C')
            + rr(22, 190, 220, 12, 5, '#3a3f58', 4))


CARS = ['#e9edf5', '#4f7fff', '#c8102e', '#8a90ad']
for i, c in enumerate(CARS):
    save(P, f'car_{i}', 220, 180, car(c), grad('cb', shade(c, .15), shade(c, -.2)))
save(P, 'auto', 180, 200, auto())
save(P, 'tempo', 236, 212, tempo(), grad('tp', '#5fa8d8', '#2f6f9e'))
save(P, 'truck', 280, 352, truck(), grad('tb', '#2f6f9e', '#1b4468'))
save(P, 'bus', 280, 370, bus(), grad('bs', '#f2f4f8', '#b9c0d4'))
save(P, 'tractor', 264, 244, tractor(), grad('tr', '#4d8a3d', '#2f5e26'))
save(P, 'blink', 60, 60, '<circle cx="30" cy="30" r="28" fill="url(#bk)"/><circle cx="30" cy="30" r="10" fill="#fff"/>',
     '<radialGradient id="bk"><stop offset=".2" stop-color="#FFB020"/><stop offset="1" stop-color="#FFB020" stop-opacity="0"/></radialGradient>')

# ═══════════════════════════════════════ 路边景物（底边中点是落地点）
def tree():
    return (shadow(120, 300, 70, 10) + f'<path d="M106 300 Q112 220 100 170 L140 170 Q128 220 136 300Z" fill="#8a5a34" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
            + ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}" stroke="{INK}" stroke-width="5"/>' for x, y, r, c in
                      [(70, 140, 56, '#3f9a3a'), (170, 140, 56, '#3f9a3a'), (120, 90, 74, '#4fb04a'), (86, 70, 40, '#62c25c'), (150, 120, 40, '#3f9a3a')])
            + hi(92, 54, 22, 10, .3))


def palm():
    fr = ''.join(f'<path d="M100 60 Q{100 + math.cos(a) * 60:.0f} {60 + math.sin(a) * 40 - 30:.0f} {100 + math.cos(a) * 96:.0f} {70 + math.sin(a) * 50:.0f} Q{100 + math.cos(a) * 50:.0f} {64 + math.sin(a) * 30:.0f} 100 60Z" fill="{c}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
                 for a, c in [(3.5, '#3f9a3a'), (-.4, '#3f9a3a'), (2.8, '#4fb04a'), (.3, '#4fb04a'), (4.2, '#62c25c'), (5.2, '#62c25c'), (1.57, '#3f9a3a')])
    return (shadow(100, 320, 40, 8) + f'<path d="M92 320 Q104 200 96 64 L110 64 Q118 200 112 320Z" fill="#a8794a" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
            + ''.join(f'<path d="M95 {y} L112 {y - 4}" stroke="{INK}" stroke-width="2.5" opacity=".5"/>' for y in range(100, 310, 26)) + fr
            + f'<circle cx="92" cy="74" r="9" fill="#7a4a28" stroke="{INK}" stroke-width="3"/><circle cx="110" cy="78" r="9" fill="#7a4a28" stroke="{INK}" stroke-width="3"/>')


def bush():
    return shadow(80, 88, 70, 8) + ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}" stroke="{INK}" stroke-width="4"/>' for x, y, r, c in
                                           [(40, 62, 28, '#3f9a3a'), (120, 62, 28, '#3f9a3a'), (80, 46, 38, '#4fb04a')]) + ''.join(f'<circle cx="{x}" cy="{y}" r="5" fill="#E84A7F"/>' for x, y in [(60, 40), (96, 30), (110, 60), (40, 60)])


def rock():
    return shadow(90, 108, 84, 8) + (f'<path d="M10 108 L30 50 L80 14 L140 30 L172 108Z" fill="#9a8f84" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
                                     f'<path d="M80 14 L96 60 L140 30 M96 60 L70 108" stroke="{INK}" stroke-width="3" fill="none" opacity=".4"/>' + hi(62, 46, 16, 7, .35))


def cactus():
    return shadow(60, 196, 40, 7) + (f'<path d="M48 196 L48 40 Q60 16 72 40 L72 196Z" fill="#4fa860" stroke="{INK}" stroke-width="5"/>'
                                     f'<path d="M48 120 L24 120 Q14 120 14 104 L14 76 Q22 64 30 76 L30 100 L48 100Z M72 140 L96 140 Q106 140 106 124 L106 90 Q98 78 90 90 L90 120 L72 120Z" fill="#4fa860" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
                                     + ''.join(f'<path d="M60 {y} L60 {y + 12}" stroke="#2f7a40" stroke-width="3"/>' for y in range(50, 180, 26)))


def pole():
    return shadow(60, 356, 20, 5) + (rr(54, 20, 12, 336, 3, '#7a5a3c', 4) + rr(10, 34, 100, 10, 3, '#7a5a3c', 4)
                                     + ''.join(f'<circle cx="{x}" cy="30" r="6" fill="#c9cde0" stroke="{INK}" stroke-width="3"/>' for x in (18, 44, 76, 102)))


def lamp_post(lit):
    glow = '<circle cx="34" cy="34" r="34" fill="#FFE58A" opacity=".35"/>' if lit else ''
    return shadow(96, 356, 18, 5) + glow + (rr(90, 40, 10, 316, 3, '#5a6080', 4) + f'<path d="M95 44 Q90 20 50 26" stroke="{INK}" stroke-width="9" fill="none"/><path d="M95 44 Q90 20 50 26" stroke="#5a6080" stroke-width="4" fill="none"/>'
                                           + rr(18, 22, 40, 14, 6, '#FFE58A' if lit else '#e9edf5', 3.5))


def sign():
    return shadow(90, 236, 40, 6) + (rr(40, 110, 8, 126, 2, '#8a90ad', 3) + rr(132, 110, 8, 126, 2, '#8a90ad', 3) + rr(8, 14, 164, 104, 10, '#1f8a4c', 5)
                                     + rr(16, 22, 148, 88, 6, 'none', 3, 'stroke="#fff"')
                                     + f'<text x="90" y="60" font-family="Baloo 2" font-weight="800" font-size="26" text-anchor="middle" fill="#fff">DILLI 240</text>'
                                     + f'<text x="90" y="94" font-family="Baloo 2" font-weight="800" font-size="22" text-anchor="middle" fill="#FFE14D">GO SLOW</text>')


def milestone():
    return shadow(40, 86, 34, 5) + (f'<path d="M10 86 L10 34 Q40 -6 70 34 L70 86Z" fill="#f2f4f8" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
                                    f'<path d="M12 36 Q40 -2 68 36Z" fill="#FFC93C" stroke="{INK}" stroke-width="3"/>'
                                    f'<text x="40" y="70" font-family="Baloo 2" font-weight="800" font-size="24" text-anchor="middle" fill="{INK}">KM</text>')


def chevron():
    arr = ''.join(f'<path d="M{x} 22 L{x + 22} 50 L{x} 78 L{x + 16} 78 L{x + 38} 50 L{x + 16} 22Z" fill="{INK}"/>' for x in (14, 54, 94))
    return shadow(80, 176, 40, 5) + rr(74, 96, 10, 80, 2, '#8a90ad', 3) + rr(6, 6, 148, 90, 8, '#FFE14D', 5) + arr


def billboard(i):
    ads = [('#E84A7F', 'CHAI', 'GARAM!', '#FFE14D'), ('#4f7fff', 'SunQQ', 'PLAY!', '#FFC93C'), ('#FF9F1C', 'MASALA', 'DOSA', '#fff')][i]
    return shadow(180, 396, 70, 7) + (rr(168, 200, 24, 196, 3, '#5a6080', 4) + rr(8, 8, 344, 200, 12, '#f2f4f8', 6) + rr(20, 20, 320, 176, 8, ads[0], 3)
                                      + f'<text x="180" y="100" font-family="Baloo 2" font-weight="800" font-size="72" text-anchor="middle" fill="#fff" stroke="{INK}" stroke-width="8" paint-order="stroke">{ads[1]}</text>'
                                      + f'<text x="180" y="174" font-family="Baloo 2" font-weight="800" font-size="64" text-anchor="middle" fill="{ads[3]}" stroke="{INK}" stroke-width="8" paint-order="stroke">{ads[2]}</text>')


def dhaba():
    awn = ''.join(f'<path d="M{x} 70 L{x + 50} 70 L{x + 50} 116 Q{x + 25} 134 {x} 116Z" fill="{"#E84A7F" if (x // 50) % 2 else "#FFF4DC"}" stroke="{INK}" stroke-width="4"/>' for x in range(20, 420, 50))
    return shadow(220, 276, 210, 9) + (rr(30, 60, 380, 216, 6, '#e8c896', 5) + rr(10, 22, 420, 52, 8, '#c8102e', 5)
                                       + f'<text x="220" y="60" font-family="Baloo 2" font-weight="800" font-size="34" text-anchor="middle" fill="#FFE14D">PUNJABI DHABA</text>' + awn
                                       + rr(60, 150, 180, 100, 6, '#7a4a28', 4) + rr(70, 160, 160, 40, 4, '#3a2a1c', 3)
                                       + ''.join(f'<circle cx="{x}" cy="150" r="14" fill="{c}" stroke="{INK}" stroke-width="3"/>' for x, c in [(90, '#c9cde0'), (130, '#FFC93C'), (170, '#c9cde0'), (210, '#c9cde0')])
                                       + rr(280, 150, 100, 126, 6, '#5a3a22', 4) + rr(292, 228, 76, 12, 3, '#8a5a34', 3))


def hut():
    return shadow(150, 216, 140, 8) + (rr(40, 110, 220, 106, 6, '#e3b98a', 5) + f'<path d="M10 120 L150 20 L290 120Z" fill="#b5651d" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
                                       + ''.join(f'<path d="M{x} {120 - abs(150 - x) * .0:.0f} L150 24" stroke="{INK}" stroke-width="2" opacity=".3"/>' for x in range(30, 280, 24))
                                       + rr(126, 140, 48, 76, 4, '#5a3a22', 4) + rr(64, 138, 40, 36, 4, '#7FD1F2', 4) + rr(196, 138, 40, 36, 4, '#7FD1F2', 4))


def building(i, lit=False):
    col = ['#f0c9a0', '#bcd6ea', '#f2e3a0', '#e6b3c4'][i]
    wins = ''.join(rr(x, y, 44, 50, 4, ('#FFE58A' if (lit and (x + y) % 3) else '#3a4a7a' if lit else '#7FD1F2'), 3.5)
                   for y in range(60, 400, 84) for x in range(44, 360, 78))
    shop = rr(30, 396, 340, 16, 4, '#c8102e', 4) + ''.join(rr(x, 416, 96, 84, 4, '#5a3a22', 4) for x in (44, 152, 260))
    tank = rr(250, 0, 70, 44, 8, '#20232e', 4) + rr(262, 40, 8, 20, 2, '#20232e', 3) + rr(300, 40, 8, 20, 2, '#20232e', 3)
    return shadow(200, 500, 190, 9) + tank + rr(20, 44, 360, 456, 6, shade(col, -.45) if lit else col, 6) + rr(12, 36, 376, 18, 4, shade(col, -.6 if lit else -.2), 4) + wins + shop


def barrier():
    return shadow(120, 76, 110, 6) + (rr(8, 16, 224, 36, 8, '#f2f4f8', 4) + ''.join(f'<path d="M{x} 18 L{x + 22} 18 L{x + 6} 50 L{x - 16} 50Z" fill="#ff3b3b"/>' for x in range(36, 220, 50))
                                      + rr(8, 16, 224, 36, 8, 'none', 4) + rr(30, 50, 16, 26, 3, '#8a90ad', 3.5) + rr(194, 50, 16, 26, 3, '#8a90ad', 3.5))


for name, w, h, fn in [('tree', 240, 310, tree), ('palm', 200, 328, palm), ('bush', 160, 96, bush), ('rock', 180, 116, rock), ('cactus', 120, 204, cactus),
                       ('pole', 120, 362, pole), ('sign', 180, 244, sign), ('milestone', 80, 92, milestone), ('chevron', 160, 182, chevron),
                       ('dhaba', 440, 286, dhaba), ('hut', 300, 224, hut), ('barrier', 240, 84, barrier)]:
    save(P, f's_{name}', w, h, fn(), grad('x', '#fff', '#fff'))
save(P, 's_lamp', 120, 362, lamp_post(False)); save(P, 's_lamp_lit', 120, 362, lamp_post(True))
for i in range(3): save(P, f's_billboard_{i}', 360, 404, billboard(i))
for i in range(4): save(P, f's_building_{i}', 400, 510, building(i))
for i in range(2): save(P, f's_building_lit_{i}', 400, 510, building(i, True))

# 拱门（终点 / 检查点）：宽度对应整条路，贴图里两根立柱在两端
def gate(kind):
    if kind == 'finish':
        band = ''.join(f'<rect x="{40 + c * 32}" y="{30 + r * 32}" width="32" height="32" fill="{"#20232e" if (r + c) % 2 else "#fff"}"/>' for r in range(3) for c in range(29))
        txt = f'<text x="504" y="104" font-family="Baloo 2" font-weight="800" font-size="72" text-anchor="middle" fill="#FFE14D" stroke="{INK}" stroke-width="10" paint-order="stroke">FINISH</text>'
    else:
        band = f'<rect x="40" y="30" width="928" height="96" fill="#1FA398"/>' + ''.join(f'<path d="M{x} 30 L{x + 30} 30 L{x + 15} 60Z" fill="#FFC93C"/>' for x in range(40, 960, 30))
        txt = f'<text x="504" y="110" font-family="Baloo 2" font-weight="800" font-size="60" text-anchor="middle" fill="#fff" stroke="{INK}" stroke-width="9" paint-order="stroke">CHECKPOINT</text>'
    return (rr(16, 20, 28, 380, 5, '#E84A7F', 5) + rr(964, 20, 28, 380, 5, '#E84A7F', 5)
            + f'<clipPath id="gc"><rect x="40" y="30" width="928" height="96" rx="6"/></clipPath><g clip-path="url(#gc)">{band}</g>'
            + rr(40, 30, 928, 96, 6, 'none', 5) + txt
            + ''.join(f'<path d="M{x} 126 L{x + 18} 126 L{x + 9} 148Z" fill="{c}" stroke="{INK}" stroke-width="2"/>' for x, c in zip(range(46, 960, 26), ['#FFC93C', '#E84A7F', '#5BBA47', '#7FD1F2'] * 10)))


save('sadak_gate', 'gate_finish', 1008, 400, gate('finish'))
save('sadak_gate', 'gate_check', 1008, 400, gate('check'))

# ═══════════════════════════════════════ HUD 图标
save(P, 'ic_nitro', 96, 96,
     f'<path d="M30 20 L66 20 L70 34 L70 78 Q48 90 26 78 L26 34Z" fill="url(#nt)" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
     + rr(38, 8, 20, 14, 4, '#c9cde0', 4) + f'<path d="M52 36 L40 56 L50 56 L44 74 L60 50 L50 50Z" fill="#FFE14D" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>' + hi(36, 40, 4, 12, .5, 0),
     grad('nt', '#7fd1f2', '#2f6fd0'))
save(P, 'ic_shield', 96, 96,
     f'<path d="M14 58 Q14 16 50 14 Q84 16 84 50 L84 60 L50 60 L50 74 L22 74 Q14 70 14 58Z" fill="url(#hm)" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
     + f'<path d="M52 40 L84 40 L84 58 L52 58Z" fill="#20232e" stroke="{INK}" stroke-width="4"/><path d="M20 30 Q48 20 80 30" stroke="#fff" stroke-width="5" fill="none"/>' + hi(34, 30, 10, 5, .5),
     grad('hm', '#FFC93C', '#F2542D'))
save(P, 'bubble', 220, 240, '<ellipse cx="110" cy="120" rx="100" ry="112" fill="url(#sh)" stroke="#7FD1F2" stroke-width="5" stroke-opacity=".8"/>' + hi(72, 60, 22, 10, .45),
     '<radialGradient id="sh"><stop offset=".6" stop-color="#7FD1F2" stop-opacity=".05"/><stop offset="1" stop-color="#7FD1F2" stop-opacity=".45"/></radialGradient>')
save(P, 'flame', 60, 120, '<path d="M30 118 Q4 50 16 4 L44 4 Q56 50 30 118Z" fill="url(#fl)"/><path d="M30 80 Q18 40 24 4 L36 4 Q42 40 30 80Z" fill="#fff" opacity=".85"/>',
     '<linearGradient id="fl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bff3ff"/><stop offset=".5" stop-color="#4fc3f7"/><stop offset="1" stop-color="#2f6fd0" stop-opacity="0"/></linearGradient>')
save(P, 'dust', 64, 64, '<circle cx="32" cy="32" r="26" fill="url(#ds)"/>', '<radialGradient id="ds"><stop offset="0" stop-color="#e8d9b8" stop-opacity=".9"/><stop offset="1" stop-color="#c9b48a" stop-opacity="0"/></radialGradient>')
save(P, 'spark', 24, 24, f'<path d="M12 1 L15 9 L23 12 L15 15 L12 23 L9 15 L1 12 L9 9Z" fill="#FFE14D"/>')
save(P, 'speedline', 16, 220, '<rect x="5" y="0" width="6" height="220" rx="3" fill="url(#sl)"/>', '<linearGradient id="sl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>')
save(P, 'dot', 28, 28, f'<circle cx="14" cy="14" r="10" fill="#fff" stroke="{INK}" stroke-width="4"/>')

# ═══════════════════════════════════════ 远景：1440×560，左右无缝（所有形状按 1440 周期画），底边是地平线
BW, BH = 1440, 560


def ridge(rnd, base, amp, col, n=6, op=1):
    pts = [(i * BW / (n * 4), base - amp * (.5 + .5 * math.sin(i * 2 * math.pi / (n * 4) * rnd.choice([1, 2, 3]) + rnd.uniform(0, 6)))) for i in range(n * 4)]
    pts.append((BW, pts[0][1]))
    d = f'M0 {BH} L' + ' L'.join(f'{x:.0f} {y:.0f}' for x, y in pts) + f' L{BW} {BH}Z'
    return f'<path d="{d}" fill="{col}" opacity="{op}"/>'


def skyline(rnd, col, lit, hmin, hmax):
    s = ''; x = 0
    while x < BW:
        w = rnd.randint(36, 90); h = rnd.randint(hmin, hmax)
        if x + w > BW: w = BW - x
        s += f'<rect x="{x}" y="{BH - h}" width="{w}" height="{h}" fill="{col}"/>'
        for wy in range(BH - h + 10, BH - 8, 18):
            for wx in range(x + 6, x + w - 8, 14):
                if rnd.random() < (.5 if lit else .15): s += f'<rect x="{wx}" y="{wy}" width="6" height="9" fill="{"#FFE58A" if lit else "#fff"}" opacity=".7"/>'
        x += w
    return s


def clouds(rnd, n, col='#fff', op=.85, ymax=300):
    s = ''
    for _ in range(n):
        cx, cy, k = rnd.uniform(0, BW), rnd.uniform(40, ymax), rnd.uniform(.6, 1.3)
        for dx in (-BW, 0, BW):
            s += ''.join(f'<ellipse cx="{cx + dx + ox * k:.0f}" cy="{cy + oy * k:.0f}" rx="{rx * k:.0f}" ry="{ry * k:.0f}" fill="{col}" opacity="{op}"/>'
                         for ox, oy, rx, ry in [(0, 0, 80, 26), (-50, 8, 46, 20), (54, 6, 52, 22), (-8, -18, 46, 24)])
    return s


BGS = {
    'fields': ('#5cc0f0', '#d8f2fb', lambda r: clouds(r, 6) + ridge(r, 520, 90, '#9bd0a0', 3, .8) + ridge(r, 540, 50, '#6dbb62', 5)),
    'city': ('#7ab8e6', '#f5e6c8', lambda r: clouds(r, 4, '#fff', .7) + f'<g opacity=".55">{skyline(r, "#7a8bb0", False, 80, 260)}</g>' + skyline(r, '#52628c', False, 40, 150)),
    'coast': ('#3fb2e8', '#c9f1f5', lambda r: clouds(r, 7) + f'<rect y="500" width="{BW}" height="60" fill="#1f8fc4"/>' + ''.join(f'<path d="M{x} {y} q14 -6 28 0" stroke="#fff" stroke-width="3" fill="none" opacity=".7"/>' for x in range(0, BW, 90) for y in (516, 540))
              + ''.join(f'<path d="M{x} 498 l26 -40 l0 40Z" fill="#fff" stroke="#1D2B53" stroke-width="2"/><rect x="{x - 8}" y="498" width="50" height="8" rx="3" fill="#c8102e"/>' for x in (260, 980))),
    'ghat': ('#6ab0e0', '#e6f3f7', lambda r: clouds(r, 5) + ridge(r, 420, 220, '#9fb6cf', 2, .8) + ridge(r, 470, 160, '#6f93a8', 3) + ridge(r, 530, 80, '#3f7a54', 5)),
    'desert': ('#f7b267', '#ffe9c2', lambda r: f'<circle cx="1040" cy="300" r="70" fill="#fff4dc" opacity=".9"/>' + ridge(r, 500, 90, '#e8b77a', 2, .9) + ridge(r, 540, 50, '#d99a52', 4)),
    'night': ('#0e1a44', '#3a4a9a', lambda r: ''.join(f'<circle cx="{r.uniform(0, BW):.0f}" cy="{r.uniform(0, 420):.0f}" r="{r.uniform(1, 2.6):.1f}" fill="#fff" opacity="{r.uniform(.3, .9):.2f}"/>' for _ in range(140))
              + '<circle cx="420" cy="170" r="52" fill="#e8f0ff"/><circle cx="442" cy="156" r="46" fill="#162458"/>' + f'<g opacity=".7">{skyline(r, "#1a2760", True, 80, 240)}</g>' + skyline(r, '#101a44', True, 40, 140)),
}
for i, (name, (top, bot, fn)) in enumerate(BGS.items()):
    save('sadak_bg', f'bg_{name}', BW, BH, f'<rect width="{BW}" height="{BH}" fill="url(#s{i})"/>' + fn(random.Random(50 + i)), grad(f's{i}', top, bot))

json.dump(items, open(f'{out}/manifest.json', 'w'), indent=1)
print(len(items), 'sprites')
