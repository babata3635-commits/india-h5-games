"""Bhoot Bhagao 美术公共件：材质滤镜 + 常用小零件（纯 SVG 字符串）。

质感的做法：每个部件只画轮廓和固有色，体积交给滤镜烘焙——
`v`（part 的默认滤镜）从部件自己的轮廓算出右下暗面（偏紫）、左上亮面（偏暖）、右下反光细边和一圈细内线；
`ink` 套在整个物件最外面，加粗的 Ink Navy 外描边。光源统一左上 45°。
"""
import json, math, os, random

INK = '#1D2B53'
GOLD, SAFF, ORANGE, TEAL, SKY, LEAF, ROSE, PURPLE, CREAM = (
    '#FFC93C', '#FF9F1C', '#F2542D', '#1FA398', '#7FD1F2', '#5BBA47', '#E84A7F', '#7B4FC9', '#FFF4DC')
_out = '.'
items = []


def setup(out):
    global _out
    _out = out


def _vol(fid, s, dark, dop, light, lop, line, W, H):
    r = max(1, s * .22)
    return (f'<filter id="{fid}" filterUnits="userSpaceOnUse" x="-40" y="-40" width="{W + 80}" height="{H + 80}" color-interpolation-filters="sRGB">'
            f'<feOffset in="SourceAlpha" dx="{-s}" dy="{-s * 1.15}"/><feGaussianBlur stdDeviation="{s * .95}" result="b1"/>'
            f'<feComposite in="SourceAlpha" in2="b1" operator="out" result="m1"/><feFlood flood-color="{dark}" flood-opacity="{dop}"/><feComposite in2="m1" operator="in" result="SH"/>'
            f'<feOffset in="SourceAlpha" dx="{s * .8}" dy="{s * .9}"/><feGaussianBlur stdDeviation="{s * .8}" result="b2"/>'
            f'<feComposite in="SourceAlpha" in2="b2" operator="out" result="m2"/><feFlood flood-color="{light}" flood-opacity="{lop}"/><feComposite in2="m2" operator="in" result="LI"/>'
            f'<feOffset in="SourceAlpha" dx="{-r}" dy="{-r}" result="a1"/><feOffset in="SourceAlpha" dx="{-r * 2.3}" dy="{-r * 2.3}" result="a2"/>'
            f'<feComposite in="a1" in2="a2" operator="out"/><feComposite in2="SourceAlpha" operator="in"/><feGaussianBlur stdDeviation="{r * .45}" result="m3"/>'
            f'<feFlood flood-color="#FFE7C2" flood-opacity=".38"/><feComposite in2="m3" operator="in" result="RI"/>'
            f'<feGaussianBlur in="SourceAlpha" stdDeviation="{line}"/><feComponentTransfer result="ln"><feFuncA type="linear" slope="7" intercept="-.7"/></feComponentTransfer>'
            f'<feFlood flood-color="{dark}"/><feComposite in2="ln" operator="in" result="LN"/>'
            f'<feMerge><feMergeNode in="LN"/><feMergeNode in="SourceGraphic"/><feMergeNode in="SH"/><feMergeNode in="LI"/><feMergeNode in="RI"/></feMerge></filter>')


def _ink(fid, w, W, H, glow=None, col=INK):
    g = (f'<feGaussianBlur in="SourceAlpha" stdDeviation="{glow[1]}" result="gb"/><feFlood flood-color="{glow[0]}" flood-opacity="{glow[2]}"/><feComposite in2="gb" operator="in" result="G"/>'
         if glow else '')
    return (f'<filter id="{fid}" filterUnits="userSpaceOnUse" x="-40" y="-40" width="{W + 80}" height="{H + 80}" color-interpolation-filters="sRGB">{g}'
            f'<feGaussianBlur in="SourceAlpha" stdDeviation="{w}"/><feComponentTransfer result="ln"><feFuncA type="linear" slope="7" intercept="-.6"/></feComponentTransfer>'
            f'<feFlood flood-color="{col}"/><feComposite in2="ln" operator="in" result="LN"/>'
            f'<feMerge>{"<feMergeNode in=%sG%s/>" % (chr(34), chr(34)) if glow else ""}<feMergeNode in="LN"/><feMergeNode in="SourceGraphic"/></feMerge></filter>')


def filters(W, H, k=1.0, glow=None):
    """k：物件整体尺度（140px 的小鬼 = 1）。"""
    big = max(W, H) + 80
    return ''.join([
        _vol('v', 10 * k, '#3b2a78', .5, '#fff6d8', .55, 1.0 * max(k, .7), W, H),        # 一般体积
        _vol('vs', 4.2 * min(k, 1.15), '#3b2a78', .5, '#fff6d8', .55, .9 * max(k, .7), W, H),          # 小部件
        _vol('vw', 9 * k, '#7a2f4a', .5, '#fff0c0', .5, 1.0 * max(k, .7), W, H),          # 暖色物件（陶、木、铜）
        _ink('ink', 2.3 * max(k, .75), W, H, glow),
        _ink('ink1', 1.5 * max(k, .7), W, H),
        f'<filter id="b2"><feGaussianBlur stdDeviation="2"/></filter><filter id="b5" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>'
        f'<filter id="b12" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="12"/></filter><filter id="b30" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="30"/></filter>'
        # 陶土/墙面细颗粒：叠在形状内部
        f'<filter id="grain" filterUnits="userSpaceOnUse" x="0" y="0" width="{big}" height="{big}" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="4"/>'
        f'<feColorMatrix values="0 0 0 0 .25  0 0 0 0 .1  0 0 0 0 .2  0 0 0 -1.6 .95" result="n"/><feComposite in="n" in2="SourceAlpha" operator="in" result="n2"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="n2"/></feMerge></filter>',
    ])


def save(pack, name, w, h, body, defs='', k=1.0, glow=None):
    os.makedirs(f'{_out}/{pack}', exist_ok=True)
    open(f'{_out}/{pack}/{name}.svg', 'w').write(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><defs>{filters(w, h, k, glow)}{defs}</defs>{body}</svg>')
    items.append({'pack': pack, 'name': name, 'w': w, 'h': h})


def done():
    json.dump(items, open(f'{_out}/manifest.json', 'w'))


# ───────────── 基础
def mix(a, b, t):
    A, B = ([int(c.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)] for c in (a, b))
    return '#%02x%02x%02x' % tuple(round(x + (y - x) * t) for x, y in zip(A, B))


def lt(c, t=.35): return mix(c, '#fff3cf', t)     # 亮面往暖黄
def dk(c, t=.35): return mix(c, '#3a2468', t)     # 暗面往紫


def g(body, f=None, **kw):
    a = f' filter="url(#{f})"' if f else ''
    for k_, v in kw.items(): a += f' {k_.replace("_", "-")}="{v}"'
    return f'<g{a}>{body}</g>'


def p(d, fill, **kw):
    a = ''.join(f' {k_.replace("_", "-")}="{v}"' for k_, v in kw.items())
    return f'<path d="{d}" fill="{fill}"{a}/>'


def ln(d, col, w=2, **kw):
    return p(d, 'none', stroke=col, stroke_width=w, stroke_linecap='round', stroke_linejoin='round', **kw)


def c(x, y, r, fill, **kw):
    a = ''.join(f' {k_.replace("_", "-")}="{v}"' for k_, v in kw.items())
    return f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{fill}"{a}/>'


def e(x, y, rx, ry, fill, rot=0, **kw):
    a = ''.join(f' {k_.replace("_", "-")}="{v}"' for k_, v in kw.items())
    t = f' transform="rotate({rot} {x} {y})"' if rot else ''
    return f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="{fill}"{t}{a}/>'


def rr(x, y, w, h, r, fill, **kw):
    a = ''.join(f' {k_.replace("_", "-")}="{v}"' for k_, v in kw.items())
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}"{a}/>'


def lg(i, *stops, vert=True, diag=False):
    x2, y2 = (1, 1) if diag else ((0, 1) if vert else (1, 0))
    n = len(stops) - 1
    return f'<linearGradient id="{i}" x1="0" y1="0" x2="{x2}" y2="{y2}">' + ''.join(
        f'<stop offset="{k_ / n:.3f}" stop-color="{s}"/>' for k_, s in enumerate(stops)) + '</linearGradient>'


def rg(i, *stops, cx=.36, cy=.3, r=.75):
    n = len(stops) - 1
    out = ''
    for k_, s in enumerate(stops):
        col, op = s if isinstance(s, tuple) else (s, 1)
        out += f'<stop offset="{k_ / n:.3f}" stop-color="{col}" stop-opacity="{op}"/>'
    return f'<radialGradient id="{i}" cx="{cx}" cy="{cy}" r="{r}">{out}</radialGradient>'


def star(cx, cy, r1, r2, n=5, rot=-90):
    pts = []
    for i in range(n * 2):
        a = math.radians(rot + i * 180 / n); r = r1 if i % 2 == 0 else r2
        pts.append(f'{cx + math.cos(a) * r:.1f},{cy + math.sin(a) * r:.1f}')
    return ' '.join(pts)


def poly(pts, fill, **kw):
    a = ''.join(f' {k_.replace("_", "-")}="{v}"' for k_, v in kw.items())
    return f'<polygon points="{pts}" fill="{fill}"{a}/>'


def spark(x, y, r, col='#fff', op=.95):
    """四角星形闪光（内凹曲线）。"""
    q = r * .12
    return p(f'M{x} {y - r} Q{x + q} {y - q} {x + r} {y} Q{x + q} {y + q} {x} {y + r} Q{x - q} {y + q} {x - r} {y} Q{x - q} {y - q} {x} {y - r}Z', col, opacity=op)


def gloss(x, y, rx, ry, rot=-28, op=.6):
    return e(x, y, rx, ry, '#fff', rot, opacity=op)


def flower(x, y, r, col=SAFF, core=None, n=8):
    s = ''.join(c(x + math.cos(i * 2 * math.pi / n) * r * .6, y + math.sin(i * 2 * math.pi / n) * r * .6, r * .42, col if i % 2 else lt(col, .25)) for i in range(n))
    return s + c(x, y, r * .45, core or dk(col, .35)) + c(x - r * .1, y - r * .1, r * .2, lt(col, .5))


def paisley(x, y, s, rot, col, dot):
    return (f'<g transform="translate({x} {y}) rotate({rot}) scale({s})"><path d="M0 -10 C9 -10 9 6 0 8 C-8 8 -9 -2 -3 -4 C0 -5 2 -8 0 -10Z" fill="{col}"/><circle cx="0" cy="2" r="2.4" fill="{dot}"/></g>')


# ───────────── 脸
def eyes(cx, cy, gap, r, look=(0, .15), col=INK, lid=0, shine=True, white=False, iris=None):
    """圆亮的大眼睛。white=True 带眼白；lid 0–1 眼皮下垂。"""
    s = ''
    for sx in (-1, 1):
        x = cx + sx * gap
        if white:
            s += c(x, cy, r * 1.0, '#fff') + e(x, cy + r * .1, r, r * .95, '#dfe3fb', opacity=.35)
            s += c(x + look[0] * r, cy + look[1] * r, r * .62, iris or col)
            if iris: s += c(x + look[0] * r, cy + look[1] * r, r * .36, INK)
            s += c(x + look[0] * r - r * .2, cy + look[1] * r - r * .25, r * .24, '#fff') + c(x + look[0] * r + r * .22, cy + look[1] * r + r * .2, r * .11, '#fff')
        else:
            s += e(x, cy, r * .86, r * 1.08, col)
            s += e(x, cy + r * .45, r * .55, r * .42, mix(col, '#7f8fff', .55), opacity=.75)
            if shine: s += c(x - r * .25, cy - r * .38, r * .34, '#fff') + c(x + r * .3, cy + r * .42, r * .15, '#fff')
        if lid:  # 眼皮：眼白圆的上弓形
            R = r * 1.04; yy = cy - R + 2 * R * lid; hw = math.sqrt(max(0, R * R - (yy - cy) ** 2))
            s += p(f'M{x - hw} {yy} A{R} {R} 0 {int(lid > .5)} 1 {x + hw} {yy} Q{x} {yy + r * .2} {x - hw} {yy}Z', lid_col[0])
    return s


lid_col = ['#cfd3f7']


def ouch(cx, cy, gap, r, col=INK, w=None):
    w = w or r * .42
    return (ln(f'M{cx - gap - r * .8} {cy - r * .7} L{cx - gap + r * .7} {cy} L{cx - gap - r * .8} {cy + r * .7}', col, w)
            + ln(f'M{cx + gap + r * .8} {cy - r * .7} L{cx + gap - r * .7} {cy} L{cx + gap + r * .8} {cy + r * .7}', col, w))


def blush(cx, cy, gap, r, col='#ff6f9c', op=.55):
    return ''.join(e(cx + s_ * gap, cy, r, r * .62, col, opacity=op) for s_ in (-1, 1))


def grin(cx, cy, w, h, fang=1, tongue=True):
    s = p(f'M{cx - w} {cy} Q{cx} {cy + h * .35} {cx + w} {cy} Q{cx + w * .8} {cy + h * 1.15} {cx} {cy + h * 1.15} Q{cx - w * .8} {cy + h * 1.15} {cx - w} {cy}Z', '#4a1540')
    if tongue: s += e(cx + w * .1, cy + h * .92, w * .5, h * .3, '#ff7d9d')
    fs = {0: [], 1: [-.45], 2: [-.5, .5]}[fang]
    for f in fs: s += p(f'M{cx + f * w - w * .2} {cy + h * .16} h{w * .4} l{-w * .2} {h * .45}Z', '#fff')
    return s


def oof(cx, cy, r):
    return e(cx, cy, r * .9, r * 1.1, '#4a1540') + e(cx, cy + r * .5, r * .55, r * .4, '#ff7d9d')


def drop(x, y, r, col='#bfeaff'):
    return p(f'M{x} {y - r * 1.5} Q{x + r * 1.1} {y} {x} {y + r * .9} Q{x - r * 1.1} {y} {x} {y - r * 1.5}Z', col) + c(x - r * .2, y, r * .22, '#fff')


def shadow(x, y, rx, ry, op=.22):
    return e(x, y, rx, ry, INK, opacity=op, filter='url(#b2)')


def sheet(cx, top, w, h, n=4, amp=9, sway=0, neck=.9):
    """布鬼轮廓：圆头、微微外撇的下摆、n 个波浪。"""
    a = w / 2; bot = top + h - amp
    d = f'M{cx - a * neck} {top + a * .95} C{cx - a * neck} {top + a * .36} {cx - a * .56} {top} {cx} {top} C{cx + a * .56} {top} {cx + a * neck} {top + a * .36} {cx + a * neck} {top + a * .95} C{cx + a * neck} {top + h * .62} {cx + a * .96 + sway} {top + h * .75} {cx + a + sway} {bot} '
    step = w / n
    for i in range(n):
        x0 = cx + a + sway - i * step
        d += f'Q{x0 - step * .22:.1f} {bot + amp * 1.5:.1f} {x0 - step * .5:.1f} {bot + amp * .2:.1f} T{x0 - step:.1f} {bot:.1f} ' if False else \
             f'C{x0 - step * .15:.1f} {bot + amp * 1.5:.1f} {x0 - step * .55:.1f} {bot + amp * 1.5:.1f} {x0 - step * .62:.1f} {bot + amp * .1:.1f} Q{x0 - step * .8:.1f} {bot - amp * .7:.1f} {x0 - step:.1f} {bot:.1f} '
    d += f'C{cx - a * .96 + sway} {top + h * .75} {cx - a * neck} {top + h * .62} {cx - a * neck} {top + a * .95}Z'
    return d
