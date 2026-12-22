"""旧游戏按美术规范 v2 重做（Masala Match、Diya Glow、Rangoli Blocks、Rang Sort）的共用绘制工具。
底层直接用 Bazaar Jodi 管线的 kit/props（三段明暗部件 P、外描边、接触阴影、高光工具），保证和新游戏一个画风。"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'bazaar'))
from props import *  # noqa: F401,F403  （连带 kit 的全部工具）
import kit

FONT = 'font-family="&quot;Baloo 2&quot;, sans-serif" font-weight="800"'
GOLD = '#F2B92E'
TEAL = '#1FA398'
ROSE = '#E84A7F'
PURPLE = '#7B4FC9'
SAFFRON = '#FF9F1C'
IVORY = '#FFF6E2'
GREEN = '#4FA83D'
BRASS_DEF = ('<linearGradient id="brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF2A0"/><stop offset=".3" stop-color="#F2B92E"/>'
             '<stop offset=".55" stop-color="#C8801A"/><stop offset=".75" stop-color="#FFD95A"/><stop offset="1" stop-color="#B86A12"/></linearGradient>')


def lin(id_, stops, vertical=True):
    pts = ''.join(f'<stop offset="{i / (len(stops) - 1):.2f}" stop-color="{c}"/>' for i, c in enumerate(stops))
    xy = 'x1="0" y1="0" x2="0" y2="1"' if vertical else 'x1="0" y1="0" x2="1" y2="0"'
    return f'<linearGradient id="{id_}" {xy}>{pts}</linearGradient>'


def word(txt, x, y, size, grad, tilt=0, depth=9, stroke=16, anchor='middle', ls=0):
    """立体挤出的标题字（和 Bazaar Jodi 的 Logo 同款做法）。grad 是渐变 id。"""
    base = f'{FONT} font-size="{size}" text-anchor="{anchor}" letter-spacing="{ls}"'
    out = f'<g transform="rotate({tilt} {x} {y})">'
    for k in range(depth, 0, -1):
        out += f'<text x="{x + k * .5}" y="{y + k}" {base} fill="{INK}" stroke="{INK}" stroke-width="{stroke}" stroke-linejoin="round">{txt}</text>'
    out += f'<text x="{x}" y="{y}" {base} fill="{INK}" stroke="{INK}" stroke-width="{stroke}" stroke-linejoin="round">{txt}</text>'
    out += f'<text x="{x}" y="{y}" {base} fill="url(#{grad})" stroke="#fff" stroke-width="3" paint-order="stroke">{txt}</text>'
    out += f'<text x="{x}" y="{y}" {base} fill="url(#{grad})">{txt}</text></g>'
    return out


def ribbon(s, x, y, w, h, col, txt, size=40, lt=None):
    """两头带燕尾的丝带 + 文字（印地语副标题）。"""
    x1 = x + w
    rib = D(f'M{x + 26} {y} L{x1 - 26} {y} L{x1} {y + h / 2} L{x1 - 26} {y + h} L{x + 26} {y + h} L{x} {y + h / 2}Z')
    s.icon([P(rib, col, g='v', lt=lt or light(col, .5)),
            P(poly([(x, y + h / 2), (x - 24, y + h * .25), (x - 14, y + h / 2), (x - 24, y + h * .75)]), dark(col, .25), g='flat'),
            P(poly([(x1, y + h / 2), (x1 + 24, y + h * .25), (x1 + 14, y + h / 2), (x1 + 24, y + h * .75)]), dark(col, .25), g='flat')])
    s.add(f'<text x="{x + w / 2}" y="{y + h * .75}" {FONT} font-size="{size}" text-anchor="middle" fill="#FFF4DC" stroke="{INK}" stroke-width="7" paint-order="stroke">{txt}</text>')


def flourish(x, y, sx, sy, col, op=.9, k=1.0):
    """mehndi 卷草角花。"""
    return (f'<g transform="translate({x} {y}) scale({sx * k} {sy * k})" opacity="{op}">'
            f'<path d="M0 26 Q0 0 26 0" stroke="{col}" stroke-width="2.4" fill="none"/>'
            f'<path d="M7 26 Q7 7 26 7" stroke="{col}" stroke-width="1.4" fill="none"/>'
            f'<path d="M13 13 Q20 6 26 13 Q20 20 13 13Z" fill="{col}"/>'
            f'<circle cx="33" cy="3" r="2.2" fill="{col}"/><circle cx="3" cy="33" r="2.2" fill="{col}"/>'
            f'<circle cx="40" cy="3" r="1.4" fill="{col}"/><circle cx="3" cy="40" r="1.4" fill="{col}"/></g>')


def scallop(x0, x1, y, r, col, up=False, op=1.0):
    """一排扇贝花边。"""
    n = max(1, round((x1 - x0) / (2 * r)))
    step = (x1 - x0) / n
    d = f'M{f(x0)} {y}'
    for i in range(n):
        d += f' a{f(step / 2)} {r} 0 0 {0 if up else 1} {f(step)} 0'
    return f'<path d="{d}" fill="none" stroke="{col}" stroke-width="2" opacity="{op}"/>'


def rangoli(cx, cy, r, cols, n=8, op=1.0):
    """简单的 rangoli 花：n 瓣两圈 + 圆心。"""
    out = f'<g opacity="{op}">'
    for ring_i, (rr, c) in enumerate(zip((r, r * .62), cols)):
        for i in range(n):
            a = 360 / n * i + (ring_i * 180 / n)
            out += (f'<path d="M{cx} {cy} q{f(rr * .32)} {f(-rr * .5)} 0 {f(-rr)} q{f(-rr * .32)} {f(rr * .5)} 0 {f(rr)}Z" fill="{c}" '
                    f'transform="rotate({f(a)} {cx} {cy})"/>')
    out += f'<circle cx="{cx}" cy="{cy}" r="{f(r * .18)}" fill="{cols[-1]}"/></g>'
    return out


def panel(s, w, h, face='#FFF6E2', edge='#C99A62', border=GOLD, r=34, pad=6, flour=True):
    """奶油色面板：木色厚边 + 面 + 金色内描边 + mehndi 角花。画在 (pad, pad) 起、宽 w 高 h 的范围内。"""
    gid = s.uid('pn')
    s.defs.append(f'<linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFDF2"/><stop offset=".5" stop-color="{face}"/><stop offset="1" stop-color="{dark(face, .12)}"/></linearGradient>')
    x, y = pad, pad
    s.add(f'<rect x="{x}" y="{y + 8}" width="{w}" height="{h}" rx="{r}" fill="{dark(edge, .3)}" stroke="{INK}" stroke-width="5"/>'
          f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="url(#{gid})" stroke="{INK}" stroke-width="5"/>'
          f'<rect x="{x + 10}" y="{y + 10}" width="{w - 20}" height="{h - 20}" rx="{r - 9}" fill="none" stroke="{border}" stroke-width="3"/>'
          f'<rect x="{x + 16}" y="{y + 16}" width="{w - 32}" height="{h - 32}" rx="{r - 14}" fill="none" stroke="{border}" stroke-width="1.4" stroke-dasharray="2 5" opacity=".8"/>'
          f'<path d="M{x + r} {y + 5} L{x + w - r} {y + 5}" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".9"/>')
    if flour:
        for (fx, fy, sx, sy) in [(x + 22, y + 22, 1, 1), (x + w - 22, y + 22, -1, 1), (x + 22, y + h - 22, 1, -1), (x + w - 22, y + h - 22, -1, -1)]:
            s.add(flourish(fx, fy, sx, sy, '#D98A4A', .8))
