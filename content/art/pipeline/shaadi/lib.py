"""Shaadi Sajao 美术公共库：代码绘制 SVG 的体积/材质工具。

对照 /mnt/project-files/new-games/art-bible.md：
- 左上 45° 光源，亮面偏暖黄、暗面偏紫/深蓝的三段渐变（不加黑）
- 每个形体：外描边（Ink Navy，约 4%）+ 左上边缘高光 + 右下暖色反光边 + 高光椭圆 + 接触阴影
- 材质：金/黄铜（条状渐变 + 锐利高光 + 星形闪光）、陶土（噪点）、玻璃、布（花纹 + 金边）、木（纹理线）、食物（颗粒）
"""
import json, math, os, random

INK = '#1D2B53'
GOLD = '#FFC93C'
CREAM = '#FFF4DC'
_n = [0]


def nid(p='i'):
    _n[0] += 1
    return f'{p}{_n[0]}'


# ───────────────────────────── 颜色
def rgb(h):
    h = h.lstrip('#')
    if len(h) == 3:
        h = ''.join(ch * 2 for ch in h)
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def hexc(r, g, b):
    return '#%02x%02x%02x' % tuple(max(0, min(255, int(round(v)))) for v in (r, g, b))


def mix(a, b, t):
    A, B = rgb(a), rgb(b)
    return hexc(*(A[i] + (B[i] - A[i]) * t for i in range(3)))


def lit(c, k=.45):   # 亮面：往暖黄偏
    return mix(c, '#FFF6C8', k)


def drk(c, k=.42):   # 暗面：往紫/深蓝偏，不加黑
    return mix(mix(c, '#5B2A6E', k * .75), '#1D2B53', k * .3)


def rimc(c):          # 反光边：偏暖的亮色
    return mix(lit(c, .55), '#FFD9A0', .35)


# ───────────────────────────── 基础 defs（每个 SVG 都带）
BASE_DEFS = (
    '<filter id="nz" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="7"/>'
    '<feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.2 1.25"/></filter>'
    '<filter id="nzl" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="11"/>'
    '<feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -2.4 1.3"/></filter>'
    '<filter id="b1" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.2"/></filter>'
    '<filter id="b2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.6"/></filter>'
    '<filter id="b4" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>'
    '<filter id="b8" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="10"/></filter>'
    '<filter id="b16" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="22"/></filter>'
)


class Out:
    """收集 SVG 文件和 manifest。"""

    def __init__(self, root):
        self.root = root
        self.items = []

    def save(self, pack, name, w, h, body, defs='', bg=None):
        os.makedirs(f'{self.root}/{pack}', exist_ok=True)
        b = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ''
        open(f'{self.root}/{pack}/{name}.svg', 'w').write(
            f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
            f'<defs>{BASE_DEFS}{defs}</defs>{b}{body}</svg>')
        self.items.append({'pack': pack, 'name': name, 'w': w, 'h': h})

    def done(self):
        json.dump(self.items, open(f'{self.root}/manifest.json', 'w'), indent=0)


# ───────────────────────────── 渐变
def lin(c, x1=.12, y1=.05, x2=.88, y2=.95, kl=.45, kd=.42, stops=None):
    i = nid('g')
    st = stops or [(0, lit(c, kl)), (.42, c), (1, drk(c, kd))]
    s = ''.join(f'<stop offset="{o}" stop-color="{col}"/>' for o, col in st)
    return i, f'<linearGradient id="{i}" x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}">{s}</linearGradient>'


def rad(c, fx=.35, fy=.3, kl=.5, kd=.45, r=.75):
    i = nid('g')
    return i, (f'<radialGradient id="{i}" cx="{fx + .1}" cy="{fy + .12}" fx="{fx}" fy="{fy}" r="{r}">'
               f'<stop offset="0" stop-color="{lit(c, kl)}"/><stop offset=".45" stop-color="{c}"/><stop offset="1" stop-color="{drk(c, kd)}"/></radialGradient>')


def metal(c=GOLD, vertical=False):
    """黄铜/金：条状渐变（亮暗交替）。"""
    i = nid('g')
    st = [(0, lit(c, .75)), (.18, lit(c, .25)), (.38, c), (.55, drk(c, .32)), (.68, c), (.82, lit(c, .5)), (1, drk(c, .45))]
    s = ''.join(f'<stop offset="{o}" stop-color="{col}"/>' for o, col in st)
    a = 'x1="0" y1="0" x2="0" y2="1"' if vertical else 'x1="0" y1="0" x2="1" y2=".6"'
    return i, f'<linearGradient id="{i}" {a}>{s}</linearGradient>'


# ───────────────────────────── 体积形体
def vol(shape, c, kind='lin', sw=5, rim=True, edge=True, tex=None, inner='', stroke=INK, d=None, op=1,
        grad=None, rimk=.85, edgek=.38, extra_attr=''):
    """shape：不带 fill/stroke 的 SVG 元素串（可多个）。返回带渐变填充 + 内部细节 + 反光边 + 边缘高光 + 外描边的串。
    kind: lin / rad / metal / metalv / flat / 'none'；tex: 'nz'（深噪点）/'nzl'（亮颗粒）；inner：裁切在形体里的细节。"""
    sid, cid, mr, me = nid('s'), nid('c'), nid('m'), nid('m')
    if d is None:
        d = max(2.5, sw * .9)
    defs = f'<g id="{sid}">{shape}</g><clipPath id="{cid}">{shape}</clipPath>'
    if grad:
        fill = grad
    elif kind == 'flat':
        fill = c
    else:
        gid, gd = {'lin': lin, 'rad': rad, 'metal': metal, 'metalv': lambda c: metal(c, True)}[kind](c)
        defs += gd
        fill = f'url(#{gid})'
    o = f'<use href="#{sid}" fill="{fill}"/>'
    if tex:
        o += f'<g clip-path="url(#{cid})"><rect x="-10" y="-10" width="2000" height="2000" filter="url(#{tex})" opacity="{.22 if tex == "nz" else .5}"/></g>'
    if inner:
        o += f'<g clip-path="url(#{cid})">{inner}</g>'
    if rim:
        defs += (f'<mask id="{mr}" maskUnits="userSpaceOnUse" x="-100" y="-100" width="3000" height="3000"><use href="#{sid}" fill="#fff"/>'
                 f'<use href="#{sid}" fill="#000" transform="translate({-d} {-d})"/></mask>')
        o += f'<use href="#{sid}" fill="{rimc(c)}" mask="url(#{mr})" opacity="{rimk}"/>'
    if edge:
        defs += (f'<mask id="{me}" maskUnits="userSpaceOnUse" x="-100" y="-100" width="3000" height="3000"><use href="#{sid}" fill="#fff"/>'
                 f'<use href="#{sid}" fill="#000" transform="translate({d * .8} {d * .8})"/></mask>')
        o += f'<use href="#{sid}" fill="#fff" mask="url(#{me})" opacity="{edgek}"/>'
    if stroke and sw:
        o += f'<use href="#{sid}" fill="none" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round"/>'
    g = f'<g opacity="{op}" {extra_attr}>' if op != 1 or extra_attr else '<g>'
    return f'<defs>{defs}</defs>{g}{o}</g>'


def hl(x, y, rx, ry, op=.5, rot=-30):
    """高光椭圆（贴合球面）。"""
    return (f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="#fff" opacity="{op}" transform="rotate({rot} {x:.1f} {y:.1f})"/>'
            f'<ellipse cx="{x - rx * .25:.1f}" cy="{y - ry * .2:.1f}" rx="{rx * .38:.1f}" ry="{ry * .38:.1f}" fill="#fff" opacity="{min(1, op + .3)}" transform="rotate({rot} {x:.1f} {y:.1f})"/>')


def streak(x, y, w, h, op=.4, rot=-35):
    """平面上的斜条高光。"""
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{min(w, h) / 2}" fill="#fff" opacity="{op}" transform="rotate({rot} {x + w / 2} {y + h / 2})"/>'


def shadow(cx, cy, rx, ry, op=.22):
    """接触阴影：Ink Navy 扁椭圆，内实外虚。"""
    return (f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{INK}" opacity="{op * .8}" filter="url(#b2)"/>'
            f'<ellipse cx="{cx}" cy="{cy}" rx="{rx * .7}" ry="{ry * .6}" fill="{INK}" opacity="{op * .7}" filter="url(#b1)"/>')


def star_pts(cx, cy, r1, r2, n=5, rot=-90):
    pts = []
    for i in range(n * 2):
        a = math.radians(rot + i * 180 / n)
        r = r1 if i % 2 == 0 else r2
        pts.append(f'{cx + math.cos(a) * r:.1f},{cy + math.sin(a) * r:.1f}')
    return ' '.join(pts)


def sparkle(x, y, r, col='#fff', op=.95, glow=True):
    """四角星闪光。"""
    g = f'<circle cx="{x}" cy="{y}" r="{r * .9}" fill="{GOLD}" opacity=".35" filter="url(#b2)"/>' if glow else ''
    return g + f'<polygon points="{star_pts(x, y, r, r * .22, 4, 0)}" fill="{col}" opacity="{op}"/>'


def rays(cx, cy, r, n=12, col='#FFE27A', op=.5, w=.16, rot=0, r0=0):
    s = ''
    for i in range(n):
        a = math.radians(rot) + i * 2 * math.pi / n
        p = [(cx + math.cos(a - w) * r0, cy + math.sin(a - w) * r0), (cx + math.cos(a - w) * r, cy + math.sin(a - w) * r),
             (cx + math.cos(a + w) * r, cy + math.sin(a + w) * r), (cx + math.cos(a + w) * r0, cy + math.sin(a + w) * r0)]
        s += '<path d="M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in p) + 'Z"/>'
    gid = nid('g')
    return (f'<defs><radialGradient id="{gid}" cx="{cx}" cy="{cy}" r="{r}" gradientUnits="userSpaceOnUse">'
            f'<stop offset="0" stop-color="{col}" stop-opacity="{op}"/><stop offset="1" stop-color="{col}" stop-opacity="0"/></radialGradient></defs>'
            f'<g fill="url(#{gid})">{s}</g>')


def glow(cx, cy, r, col='#FFE27A', op=.8):
    gid = nid('g')
    return (f'<defs><radialGradient id="{gid}"><stop offset="0" stop-color="{col}" stop-opacity="{op}"/>'
            f'<stop offset=".5" stop-color="{col}" stop-opacity="{op * .35}"/><stop offset="1" stop-color="{col}" stop-opacity="0"/></radialGradient></defs>'
            f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#{gid})"/>')


def line(d, col=INK, w=2, op=1, cap='round'):
    return f'<path d="{d}" fill="none" stroke="{col}" stroke-width="{w}" stroke-linecap="{cap}" stroke-linejoin="round" opacity="{op}"/>'


def circ(cx, cy, r):
    return f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}"/>'


def ell(cx, cy, rx, ry, rot=0):
    t = f' transform="rotate({rot} {cx:.1f} {cy:.1f})"' if rot else ''
    return f'<ellipse cx="{cx:.1f}" cy="{cy:.1f}" rx="{rx:.1f}" ry="{ry:.1f}"{t}/>'


def rect(x, y, w, h, r=0, rot=0):
    t = f' transform="rotate({rot} {x + w / 2:.1f} {y + h / 2:.1f})"' if rot else ''
    return f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{r}"{t}/>'


def path(d):
    return f'<path d="{d}"/>'


def poly(pts):
    return '<polygon points="' + ' '.join(f'{x:.1f},{y:.1f}' for x, y in pts) + '"/>'


# ───────────────────────────── 常用部件
def ball(cx, cy, r, c, grain=None, seed=1, sw=5, tex=None, hlop=.55):
    """球体：径向渐变 + 颗粒 + 高光。"""
    inner = ''
    if grain:
        rnd = random.Random(seed)
        for _ in range(int(r * 1.3)):
            a = rnd.uniform(0, 6.28); dd = r * math.sqrt(rnd.uniform(0, .85))
            inner += f'<ellipse cx="{cx + math.cos(a) * dd:.1f}" cy="{cy + math.sin(a) * dd:.1f}" rx="{rnd.uniform(.9, 1.8):.1f}" ry="{rnd.uniform(.6, 1.1):.1f}" fill="{grain}" opacity=".85" transform="rotate({rnd.randint(0, 180)} {cx + math.cos(a) * dd:.1f} {cy + math.sin(a) * dd:.1f})"/>'
    return vol(circ(cx, cy, r), c, 'rad', sw=sw, tex=tex, inner=inner) + hl(cx - r * .38, cy - r * .42, r * .3, r * .17, hlop)


def flame(cx, cy, s=1, glow_r=None):
    """油灯火苗：外橙内黄 + 光晕。"""
    g = glow(cx, cy - 4 * s, glow_r or 22 * s, '#FFD36B', .75)
    o = f'M{cx} {cy - 22 * s} C{cx + 9 * s} {cy - 10 * s} {cx + 9 * s} {cy} {cx} {cy + 2 * s} C{cx - 9 * s} {cy} {cx - 9 * s} {cy - 10 * s} {cx} {cy - 22 * s}Z'
    i = f'M{cx} {cy - 12 * s} C{cx + 4.5 * s} {cy - 5 * s} {cx + 4.5 * s} {cy} {cx} {cy + 1 * s} C{cx - 4.5 * s} {cy} {cx - 4.5 * s} {cy - 5 * s} {cx} {cy - 12 * s}Z'
    return (g + f'<path d="{o}" fill="#FF8A1F" stroke="{INK}" stroke-width="{2.2 * s:.1f}" stroke-linejoin="round"/>'
            f'<path d="{i}" fill="#FFF3A0"/>')


def marigold(cx, cy, r, c='#FF9F1C', seed=1, sw=3.2, layers=3):
    """金盏花：层层荷叶边花瓣，中间深色花心。"""
    rnd = random.Random(seed)
    s = ''
    for L in range(layers):
        rr = r * (1 - L * .26)
        n = 11 - L * 2
        cc = mix(c, '#FFE066', L * .28)
        pts = []
        for k in range(n * 2):
            a = k * math.pi / n + L * .4 + rnd.uniform(-.05, .05)
            q = rr * (1 if k % 2 == 0 else .8)
            pts.append((cx + math.cos(a) * q, cy + math.sin(a) * q * .92))
        d = 'M' + ' Q'.join(
            f'{pts[k][0]:.1f} {pts[k][1]:.1f} {(pts[k][0] + pts[(k + 1) % len(pts)][0]) / 2:.1f} {(pts[k][1] + pts[(k + 1) % len(pts)][1]) / 2:.1f}'
            for k in range(len(pts))) + 'Z'
        inner = ''.join(line(f'M{cx + math.cos(k * 1.1) * rr * .25:.1f} {cy + math.sin(k * 1.1) * rr * .25:.1f} L{cx + math.cos(k * 1.1) * rr * .85:.1f} {cy + math.sin(k * 1.1) * rr * .85:.1f}',
                                drk(cc, .35), 1.1, .45) for k in range(n))
        s += vol(path(d), cc, 'rad', sw=sw if L == 0 else sw * .55, stroke=INK if L == 0 else drk(cc, .5), inner=inner,
                 rim=L == 0, d=2)
    s += f'<circle cx="{cx}" cy="{cy}" r="{r * .16:.1f}" fill="{drk(c, .55)}"/>'
    s += hl(cx - r * .4, cy - r * .45, r * .22, r * .12, .45)
    return s


def rose(cx, cy, r, c='#E84A7F', sw=3):
    """玫瑰：螺旋花瓣。"""
    s = vol(circ(cx, cy, r), c, 'rad', sw=sw, d=2)
    for k in range(3):
        rr = r * (.78 - k * .22)
        s += line(f'M{cx - rr:.1f} {cy + rr * .1:.1f} A{rr:.1f} {rr * .9:.1f} 0 1 1 {cx + rr * .3:.1f} {cy + rr * .85:.1f}', drk(c, .5), 1.6, .8)
    return s + hl(cx - r * .35, cy - r * .4, r * .25, r * .14, .5)


def leaf(cx, cy, l, w, rot, c='#5BBA47', sw=2.6, vein=True):
    d = f'M{cx} {cy} Q{cx + l * .5} {cy - w} {cx + l} {cy} Q{cx + l * .5} {cy + w} {cx} {cy}Z'
    inner = line(f'M{cx + l * .05} {cy} L{cx + l * .9} {cy}', drk(c, .4), 1.3, .8) if vein else ''
    return f'<g transform="rotate({rot} {cx} {cy})">' + vol(path(d), c, 'lin', sw=sw, inner=inner, d=1.8) + '</g>'


def paisley(cx, cy, s, rot=0, col=GOLD, fill=None, w=1.6):
    """paisley（芒果纹），mehndi/印花的基本母题。"""
    d = (f'M{cx} {cy + 10 * s} C{cx - 9 * s} {cy + 10 * s} {cx - 10 * s} {cy - 2 * s} {cx - 4 * s} {cy - 7 * s} '
         f'C{cx + 1 * s} {cy - 11 * s} {cx + 8 * s} {cy - 12 * s} {cx + 10 * s} {cy - 18 * s} '
         f'C{cx + 12 * s} {cy - 6 * s} {cx + 9 * s} {cy + 10 * s} {cx} {cy + 10 * s}Z')
    f = fill or 'none'
    return (f'<g transform="rotate({rot} {cx} {cy})"><path d="{d}" fill="{f}" stroke="{col}" stroke-width="{w}" stroke-linejoin="round"/>'
            f'<circle cx="{cx + .5 * s}" cy="{cy + 2 * s}" r="{3 * s}" fill="none" stroke="{col}" stroke-width="{w * .8}"/>'
            f'<circle cx="{cx + .5 * s}" cy="{cy + 2 * s}" r="{1 * s}" fill="{col}"/></g>')


def dots_row(x0, y0, x1, y1, n, r, col):
    return ''.join(f'<circle cx="{x0 + (x1 - x0) * i / max(1, n - 1):.1f}" cy="{y0 + (y1 - y0) * i / max(1, n - 1):.1f}" r="{r}" fill="{col}"/>' for i in range(n))


def zari(d, col=GOLD, w=3):
    """金色镶边（zari）：粗金线 + 点。"""
    return (f'<path d="{d}" fill="none" stroke="{drk(col, .4)}" stroke-width="{w + 1.6}" stroke-linecap="round"/>'
            f'<path d="{d}" fill="none" stroke="{col}" stroke-width="{w}" stroke-linecap="round"/>'
            f'<path d="{d}" fill="none" stroke="#FFF3B0" stroke-width="{w * .35}" stroke-dasharray="1 {w * 1.6}" stroke-linecap="round"/>')


def mehndi_edge(x, y, w, h, col=GOLD, s=1.0, inset=10, motif='paisley'):
    """面板的 mehndi 花边：内描金线 + 四角 paisley 花 + 边上点藤蔓。"""
    o = f'<rect x="{x + inset}" y="{y + inset}" width="{w - 2 * inset}" height="{h - 2 * inset}" rx="{18 * s}" fill="none" stroke="{col}" stroke-width="{2.4 * s}"/>'
    o += f'<rect x="{x + inset + 6 * s}" y="{y + inset + 6 * s}" width="{w - 2 * inset - 12 * s}" height="{h - 2 * inset - 12 * s}" rx="{13 * s}" fill="none" stroke="{col}" stroke-width="{1 * s}" stroke-dasharray="{2 * s} {5 * s}" stroke-linecap="round"/>'
    # 角花
    for (cx, cy, rot) in [(x + inset + 4, y + inset + 4, 45), (x + w - inset - 4, y + inset + 4, 135),
                          (x + w - inset - 4, y + h - inset - 4, 225), (x + inset + 4, y + h - inset - 4, 315)]:
        o += f'<g transform="translate({cx} {cy}) rotate({rot})">'
        for k in (-1, 1):
            o += paisley(14 * s, k * 9 * s, .9 * s, k * 25, col, None, 1.5 * s)
        o += f'<circle cx="0" cy="0" r="{5 * s}" fill="{col}"/><circle cx="0" cy="0" r="{2.2 * s}" fill="#FFF3B0"/></g>'
    # 边上的藤蔓波浪
    def wave(x0, y0, x1, y1):
        L = math.hypot(x1 - x0, y1 - y0); n = max(2, int(L / (26 * s)))
        ux, uy = (x1 - x0) / L, (y1 - y0) / L; nx, ny = -uy, ux
        d = f'M{x0:.1f} {y0:.1f}'
        r = ''
        for i in range(n):
            ax, ay = x0 + ux * L * (i + .5) / n, y0 + uy * L * (i + .5) / n
            bx, by = x0 + ux * L * (i + 1) / n, y0 + uy * L * (i + 1) / n
            k = 5 * s * (1 if i % 2 else -1)
            d += f' Q{ax + nx * k * 2:.1f} {ay + ny * k * 2:.1f} {bx:.1f} {by:.1f}'
            r += f'<circle cx="{ax + nx * k * 1.6:.1f}" cy="{ay + ny * k * 1.6:.1f}" r="{1.8 * s}" fill="{col}"/>'
        return f'<path d="{d}" fill="none" stroke="{col}" stroke-width="{1.3 * s}" opacity=".85"/>' + r
    m = inset + 34 * s
    if w - 2 * m > 30:
        o += wave(x + m, y + inset + 14 * s, x + w - m, y + inset + 14 * s) + wave(x + m, y + h - inset - 14 * s, x + w - m, y + h - inset - 14 * s)
    if h - 2 * m > 30:
        o += wave(x + inset + 14 * s, y + m, x + inset + 14 * s, y + h - m) + wave(x + w - inset - 14 * s, y + m, x + w - inset - 14 * s, y + h - m)
    return o


def pattern_def(kind, c1, c2, s=10):
    """重复小花纹（布料）：dots / stripes / paisley / check / flower。"""
    pid = nid('p')
    if kind == 'dots':
        b = f'<rect width="{s}" height="{s}" fill="{c1}"/><circle cx="{s / 2}" cy="{s / 2}" r="{s * .16}" fill="{c2}"/><circle cx="0" cy="0" r="{s * .1}" fill="{c2}" opacity=".7"/><circle cx="{s}" cy="{s}" r="{s * .1}" fill="{c2}" opacity=".7"/><circle cx="{s}" cy="0" r="{s * .1}" fill="{c2}" opacity=".7"/><circle cx="0" cy="{s}" r="{s * .1}" fill="{c2}" opacity=".7"/>'
    elif kind == 'stripes':
        b = f'<rect width="{s}" height="{s}" fill="{c1}"/><rect width="{s * .3}" height="{s}" fill="{c2}"/>'
    elif kind == 'check':
        b = f'<rect width="{s}" height="{s}" fill="{c1}"/><rect width="{s / 2}" height="{s / 2}" fill="{c2}" opacity=".6"/><rect x="{s / 2}" y="{s / 2}" width="{s / 2}" height="{s / 2}" fill="{c2}" opacity=".6"/>'
    elif kind == 'flower':
        b = f'<rect width="{s}" height="{s}" fill="{c1}"/>' + ''.join(
            f'<circle cx="{s / 2 + math.cos(a) * s * .17:.2f}" cy="{s / 2 + math.sin(a) * s * .17:.2f}" r="{s * .11:.2f}" fill="{c2}"/>' for a in [k * math.pi / 3 for k in range(6)]) + f'<circle cx="{s / 2}" cy="{s / 2}" r="{s * .08}" fill="{GOLD}"/>'
    else:  # paisley
        b = f'<rect width="{s}" height="{s}" fill="{c1}"/>' + paisley(s * .5, s * .55, s / 34, 20, c2, c2, s / 30)
    return pid, f'<pattern id="{pid}" width="{s}" height="{s}" patternUnits="userSpaceOnUse">{b}</pattern>'


def wood_lines(x, y, w, h, col, n=3, seed=1):
    rnd = random.Random(seed)
    o = ''
    for i in range(n):
        yy = y + h * (i + .5) / n + rnd.uniform(-2, 2)
        o += line(f'M{x + 3} {yy:.1f} C{x + w * .3} {yy - 4:.1f} {x + w * .6} {yy + 4:.1f} {x + w - 3} {yy - 1:.1f}', col, 1.4, .55)
    return o
