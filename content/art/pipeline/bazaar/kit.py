"""Bazaar Jodi 美术底层工具：把"一个物件 = 若干部件"画成符合 style-guide-v2 的 SVG。

每个部件（Part）自动得到：
  · 三段明暗渐变（亮面偏暖黄、暗面偏紫蓝，不加黑）
  · 内阴影 + 右下反光边 + 左上柔光（SVG 滤镜，渲染时烘焙）
  · 细的内结构线（用暗面色）
整个物件再统一加：粗的 Ink Navy 外描边（所有部件的合并轮廓）、接触阴影、可选的高光/闪光。

写法示例：
    s = Svg(128, 128)
    s.icon([P(C(64, 64, 40), '#FF9F1C', g='rad'), P(R(60, 14, 8, 20, 3), '#5BBA47')], shadow=(64, 112, 40))
    s.add(gloss(52, 48, 14, 8))
    s.save('items', 'spice_01')
"""
import json, math, os, random, re

INK = '#1D2B53'
WARM = '#FFF2BF'      # 亮面往暖黄偏
COOL = '#3A1E5C'      # 暗面往紫/深蓝偏
RIM = '#FFD8A8'       # 右下反光边（暖亮色）
OUT = 5               # 外描边（128 画布约 4%）
INNER = 2             # 内结构线

OUTDIR = None
ITEMS = []


# ───────────────────────── 颜色
def rgb(h):
    h = h.lstrip('#')
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def hexc(c):
    return '#%02x%02x%02x' % tuple(max(0, min(255, int(round(v)))) for v in c)


def mix(a, b, k):
    A, B = rgb(a), rgb(b)
    return hexc([A[i] + (B[i] - A[i]) * k for i in range(3)])


def light(c, k=.45): return mix(c, WARM, k)
def dark(c, k=.42): return mix(c, COOL, k)


def tones(c):
    return light(c), c, dark(c)


# ───────────────────────── 几何（返回 (tag, 属性串, bbox)）
def f(v): return f'{v:.1f}'.rstrip('0').rstrip('.') if isinstance(v, float) else str(v)


def C(cx, cy, r):
    return ('circle', f'cx="{f(cx)}" cy="{f(cy)}" r="{f(r)}"', (cx - r, cy - r, cx + r, cy + r))


def E(cx, cy, rx, ry, rot=0):
    t = f' transform="rotate({f(rot)} {f(cx)} {f(cy)})"' if rot else ''
    m = max(rx, ry) if rot else None
    bb = (cx - (m or rx), cy - (m or ry), cx + (m or rx), cy + (m or ry))
    if rot:
        bb = (cx - rx, cy - ry, cx + rx, cy + ry)
    return ('ellipse', f'cx="{f(cx)}" cy="{f(cy)}" rx="{f(rx)}" ry="{f(ry)}"{t}', bb)


def R(x, y, w, h, r=0, rot=0, about=None):
    t = ''
    if rot:
        ax, ay = about or (x + w / 2, y + h / 2)
        t = f' transform="rotate({f(rot)} {f(ax)} {f(ay)})"'
    return ('rect', f'x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" rx="{f(r)}"{t}', (x, y, x + w, y + h))


def D(d, tr=''):
    nums = [float(v) for v in re.findall(r'-?\d+\.?\d*', d)]
    xs, ys = nums[0::2], nums[1::2]
    bb = (min(xs), min(ys), max(xs), max(ys)) if xs and ys else (0, 0, 128, 128)
    t = f' transform="{tr}"' if tr else ''
    return ('path', f'd="{d}"{t}', bb)


def ring(cx, cy, rx, ry, t, t2=None):
    """椭圆环（镯子、戒指、碗沿）：外椭圆减内椭圆，evenodd。t2 为纵向厚度（默认按比例）。"""
    t2 = t2 if t2 is not None else t * ry / rx
    a, b = rx - t, ry - t2
    d = (f'M{f(cx - rx)} {f(cy)} A{f(rx)} {f(ry)} 0 1 0 {f(cx + rx)} {f(cy)} A{f(rx)} {f(ry)} 0 1 0 {f(cx - rx)} {f(cy)}Z '
         f'M{f(cx - a)} {f(cy)} A{f(a)} {f(b)} 0 1 1 {f(cx + a)} {f(cy)} A{f(a)} {f(b)} 0 1 1 {f(cx - a)} {f(cy)}Z')
    return ('path', f'd="{d}" fill-rule="evenodd"', (cx - rx, cy - ry, cx + rx, cy + ry))


def poly(pts, close=True):
    d = 'M' + ' L'.join(f'{f(x)} {f(y)}' for x, y in pts) + (' Z' if close else '')
    return D(d)


def smooth(pts, close=True, k=1.0):
    """过点的平滑曲线（Catmull-Rom → 三次贝塞尔）。close=False 时是开放曲线（给线条部件用）。"""
    n = len(pts)
    get = (lambda i: pts[i % n]) if close else (lambda i: pts[max(0, min(n - 1, i))])
    d = f'M{f(pts[0][0])} {f(pts[0][1])}'
    for i in range(n if close else n - 1):
        p0, p1, p2, p3 = get(i - 1), get(i), get(i + 1), get(i + 2)
        c1 = (p1[0] + (p2[0] - p0[0]) * k / 6, p1[1] + (p2[1] - p0[1]) * k / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) * k / 6, p2[1] - (p3[1] - p1[1]) * k / 6)
        d += f' C{f(c1[0])} {f(c1[1])} {f(c2[0])} {f(c2[1])} {f(p2[0])} {f(p2[1])}'
    if close:
        d += ' Z'
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    return ('path', f'd="{d}"', (min(xs), min(ys), max(xs), max(ys)))


def star_pts(cx, cy, r1, r2, n=5, rot=-90):
    out = []
    for i in range(n * 2):
        a = math.radians(rot + i * 180 / n)
        r = r1 if i % 2 == 0 else r2
        out.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return out


def blob(cx, cy, r, n=9, jit=.12, seed=1, sx=1, sy=1, rot=0):
    rnd = random.Random(seed)
    pts = []
    for i in range(n):
        a = rot + i * 2 * math.pi / n
        rr = r * (1 + rnd.uniform(-jit, jit))
        pts.append((cx + math.cos(a) * rr * sx, cy + math.sin(a) * rr * sy))
    return smooth(pts)


def rot_pts(pts, ang, cx, cy):
    a = math.radians(ang); c, s = math.cos(a), math.sin(a)
    return [(cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c) for x, y in pts]


# ───────────────────────── 部件
class P:
    """一个有体积的部件。
    g: 'lin'(左上→右下) | 'rad'(球面) | 'cyl'(竖柱) | 'cylh'(横柱) | 'v'(上→下) | 'flat'
    line: None 表示面；数字表示这是一条粗线（描边式部件，如茎、绳），值为线宽
    tex: None | 'noise'(陶土/面团颗粒) | 'grain'(粗颗粒，糖/香料)
    out: 是否参与外描边；inner: 内结构线颜色（默认暗面色），0 表示没有
    sh: 明暗强度 0..1.4；op: 整体不透明度（玻璃）
    """

    def __init__(self, geo, col, g='lin', line=None, tex=None, out=True, inner=None, sh=1.0, op=1.0, lt=None, dk=None,
                 fx=True, cap='round', dash=None, gl=None, lvl=None):
        self.geo, self.col, self.g, self.line, self.tex, self.out = geo, col, g, line, tex, out
        self.inner, self.sh, self.op, self.fx, self.cap, self.dash = inner, sh, op, fx, cap, dash
        self.lt = lt or light(col, .5 * sh + .05)
        self.dk = dk or dark(col, .4 * sh + .05)
        self.gl = gl
        self.lvl = lvl


class G:
    """带 transform 的部件组（旋转/缩放一整组部件，外描边也跟着变）。"""

    def __init__(self, parts, tr):
        self.parts, self.tr = parts, tr


def flatten(x, out):
    if isinstance(x, (list, tuple)):
        for y in x: flatten(y, out)
    elif x is not None:
        out.append(x)
    return out


class Svg:
    def __init__(self, w=128, h=128, ox=0, oy=0, scale=1):
        """w,h：画布（用户坐标）；ox,oy：视口原点偏移（给货物留出越界余量）；scale：输出像素倍数。"""
        self.w, self.h = w, h
        self.ox, self.oy, self.scale = ox, oy, scale
        self.defs = []
        self.body = []
        self.n = 0

    def uid(self, p='g'):
        self.n += 1
        return f'{p}{self.n}'

    def add(self, s):
        self.body.append(s)
        return self

    def grad(self, p):
        lt, c, dk = p.lt, p.col, p.dk
        gid = self.uid()
        if p.g == 'flat':
            return c
        if p.g == 'rad':
            self.defs.append(f'<radialGradient id="{gid}" cx=".36" cy=".3" r=".78" fx=".32" fy=".26">'
                             f'<stop offset="0" stop-color="{lt}"/><stop offset=".5" stop-color="{c}"/><stop offset="1" stop-color="{dk}"/></radialGradient>')
        elif p.g == 'cyl':
            self.defs.append(f'<linearGradient id="{gid}" x1="0" y1="0" x2="1" y2="0">'
                             f'<stop offset="0" stop-color="{mix(c, dk, .35)}"/><stop offset=".22" stop-color="{lt}"/><stop offset=".55" stop-color="{c}"/><stop offset="1" stop-color="{dk}"/></linearGradient>')
        elif p.g == 'cylh':
            self.defs.append(f'<linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1">'
                             f'<stop offset="0" stop-color="{mix(c, dk, .25)}"/><stop offset=".25" stop-color="{lt}"/><stop offset=".55" stop-color="{c}"/><stop offset="1" stop-color="{dk}"/></linearGradient>')
        elif p.g == 'v':
            self.defs.append(f'<linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1">'
                             f'<stop offset="0" stop-color="{lt}"/><stop offset=".5" stop-color="{c}"/><stop offset="1" stop-color="{dk}"/></linearGradient>')
        else:
            self.defs.append(f'<linearGradient id="{gid}" x1=".1" y1=".05" x2=".9" y2=".95">'
                             f'<stop offset="0" stop-color="{lt}"/><stop offset=".48" stop-color="{c}"/><stop offset="1" stop-color="{dk}"/></linearGradient>')
        if p.line:  # 线条部件用 userSpaceOnUse 防止细线渐变退化
            bb = p.geo[2]
            self.defs[-1] = self.defs[-1].replace('<linearGradient ', f'<linearGradient gradientUnits="userSpaceOnUse" ', 1).replace(
                'x1=".1" y1=".05" x2=".9" y2=".95"', f'x1="{f(bb[0])}" y1="{f(bb[1])}" x2="{f(bb[2])}" y2="{f(bb[3])}"')
        return f'url(#{gid})'

    @staticmethod
    def size(p):
        x0, y0, x1, y1 = p.geo[2]
        s = min(x1 - x0, y1 - y0)
        if p.line:
            s = p.line
        return s

    def outline(self, p, w=OUT):
        tag, at, _ = p.geo
        if p.line:
            return f'<{tag} {at} fill="none" stroke="{INK}" stroke-width="{f(p.line + 2 * w)}" stroke-linecap="{p.cap}" stroke-linejoin="round"/>'
        return f'<{tag} {at} fill="{INK}" stroke="{INK}" stroke-width="{2 * w}" stroke-linejoin="round"/>'

    def part(self, p):
        tag, at, _ = p.geo
        paint = self.grad(p)
        s = self.size(p)
        lvl = p.lvl or ('S' if s < 16 else 'M' if s < 40 else 'L')
        flt = f' filter="url(#v{lvl}{"N" if p.tex == "noise" else "G" if p.tex == "grain" else ""})"' if p.fx else ''
        op = f' opacity="{p.op}"' if p.op < 1 else ''
        if p.line:
            dash = f' stroke-dasharray="{p.dash}"' if p.dash else ''
            el = f'<{tag} {at} fill="none" stroke="{paint}" stroke-width="{f(p.line)}" stroke-linecap="{p.cap}" stroke-linejoin="round"{dash}/>'
        else:
            inn = p.inner if p.inner is not None else p.dk
            st = f' stroke="{inn}" stroke-width="{INNER}" stroke-linejoin="round"' if inn else ''
            el = f'<{tag} {at} fill="{paint}"{st}/>'
        return f'<g{flt}{op}>{el}</g>'

    def icon(self, parts, shadow=None, outline=True, ow=OUT):
        """parts 可以嵌套 list；字符串直接插入（细节线、花纹）；G 为变换组。"""
        flat = flatten(parts, [])
        if shadow:
            cx, cy, rx = shadow[:3]
            ry = shadow[3] if len(shadow) > 3 else rx * .22
            self.body.append(f'<ellipse cx="{f(cx)}" cy="{f(cy)}" rx="{f(rx)}" ry="{f(ry)}" fill="{INK}" opacity=".22" filter="url(#soft)"/>')
        if outline:
            self.body.append('<g>' + self.outlines(flat, ow) + '</g>')
        self.body.append(self.fills(flat))
        return self

    def outlines(self, flat, ow):
        s = ''
        for p in flat:
            if isinstance(p, P) and p.out:
                s += self.outline(p, ow)
            elif isinstance(p, G):
                s += f'<g transform="{p.tr}">' + self.outlines(flatten(p.parts, []), ow) + '</g>'
        return s

    def fills(self, flat):
        s = ''
        for p in flat:
            if isinstance(p, str):
                s += p
            elif isinstance(p, G):
                s += f'<g transform="{p.tr}">' + self.fills(flatten(p.parts, [])) + '</g>'
            else:
                s += self.part(p)
        return s

    def svg(self):
        return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w * self.scale}" height="{self.h * self.scale}" viewBox="{self.ox} {self.oy} {self.w} {self.h}">'
                f'<defs>{filters(self.w, self.h, self.ox, self.oy)}{"".join(self.defs)}</defs>{"".join(self.body)}</svg>')

    def save(self, pack, name):
        os.makedirs(f'{OUTDIR}/{pack}', exist_ok=True)
        open(f'{OUTDIR}/{pack}/{name}.svg', 'w').write(self.svg())
        ITEMS.append({'pack': pack, 'name': name, 'w': self.w * self.scale, 'h': self.h * self.scale})


def setup(out):
    global OUTDIR
    OUTDIR = out
    os.makedirs(out, exist_ok=True)


def manifest():
    json.dump(ITEMS, open(f'{OUTDIR}/manifest.json', 'w'), indent=0)


# ───────────────────────── 滤镜：内阴影 + 反光边 + 左上柔光（可选颗粒纹理）
def _vol(name, d, blur, tex='', W=128, H=128, ox=0, oy=0):
    noise = ''
    merge_tex = ''
    if tex == 'N':
        noise = ('<feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="3" result="nz"/>'
                 '<feColorMatrix in="nz" type="matrix" values="0 0 0 0 .25  0 0 0 0 .12  0 0 0 0 .22  .9 0 0 0 -.36" result="nzc"/>'
                 '<feComposite in="nzc" in2="SourceAlpha" operator="in" result="tx"/>')
        merge_tex = '<feMergeNode in="tx"/>'
    elif tex == 'G':
        noise = ('<feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="7" result="nz"/>'
                 '<feColorMatrix in="nz" type="matrix" values="0 0 0 0 1  0 0 0 0 .97  0 0 0 0 .85  2.4 0 0 0 -1.3" result="nzc"/>'
                 '<feComposite in="nzc" in2="SourceAlpha" operator="in" result="tx"/>')
        merge_tex = '<feMergeNode in="tx"/>'
    return (f'<filter id="{name}" filterUnits="userSpaceOnUse" x="{ox - 8}" y="{oy - 8}" width="{W + 16}" height="{H + 16}" color-interpolation-filters="sRGB">{noise}'
            f'<feOffset in="SourceAlpha" dx="{-d}" dy="{-d}" result="o1"/>'
            f'<feComposite in="SourceAlpha" in2="o1" operator="out" result="b1"/>'
            f'<feGaussianBlur in="b1" stdDeviation="{blur}" result="b1b"/>'
            f'<feComposite in="b1b" in2="SourceAlpha" operator="in" result="b1c"/>'
            f'<feFlood flood-color="{COOL}" flood-opacity=".42"/><feComposite in2="b1c" operator="in" result="shd"/>'
            f'<feOffset in="SourceAlpha" dx="{-max(1.2, d * .32):.1f}" dy="{-max(1.2, d * .32):.1f}" result="o2"/>'
            f'<feComposite in="SourceAlpha" in2="o2" operator="out" result="b2"/>'
            f'<feGaussianBlur in="b2" stdDeviation=".5" result="b2b"/>'
            f'<feComposite in="b2b" in2="SourceAlpha" operator="in" result="b2c"/>'
            f'<feFlood flood-color="{RIM}" flood-opacity=".75"/><feComposite in2="b2c" operator="in" result="rim"/>'
            f'<feOffset in="SourceAlpha" dx="{d * 1.2:.1f}" dy="{d * 1.2:.1f}" result="o3"/>'
            f'<feComposite in="SourceAlpha" in2="o3" operator="out" result="b3"/>'
            f'<feGaussianBlur in="b3" stdDeviation="{blur * 1.2:.1f}" result="b3b"/>'
            f'<feComposite in="b3b" in2="SourceAlpha" operator="in" result="b3c"/>'
            f'<feFlood flood-color="#FFFBEA" flood-opacity=".38"/><feComposite in2="b3c" operator="in" result="hl"/>'
            f'<feMerge><feMergeNode in="SourceGraphic"/>{merge_tex}<feMergeNode in="shd"/><feMergeNode in="rim"/><feMergeNode in="hl"/></feMerge></filter>')


def filters(W, H, ox=0, oy=0):
    return (''.join(_vol(f'v{k}{t}', d, b, t, W, H, ox, oy) for k, d, b in (('S', 1.8, 1), ('M', 3.5, 2), ('L', 5.5, 3.2)) for t in ('', 'N', 'G'))
           + '<filter id="soft" x="-30%" y="-80%" width="160%" height="260%"><feGaussianBlur stdDeviation="2.2"/></filter>'
           + '<filter id="blur1"><feGaussianBlur stdDeviation="1"/></filter>'
           + '<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>')


FILTERS = None


# ───────────────────────── 高光与点缀（直接是字符串）
def gloss(cx, cy, rx, ry, rot=-30, op=.5):
    """球面/曲面高光：中心实、边缘柔的白色椭圆。"""
    return (f'<ellipse cx="{f(cx)}" cy="{f(cy)}" rx="{f(rx)}" ry="{f(ry)}" fill="#fff" opacity="{op}" transform="rotate({rot} {f(cx)} {f(cy)})" filter="url(#blur1)"/>'
            f'<ellipse cx="{f(cx - rx * .15)}" cy="{f(cy - ry * .15)}" rx="{f(rx * .45)}" ry="{f(ry * .45)}" fill="#fff" opacity="{min(1, op + .3):.2f}" transform="rotate({rot} {f(cx)} {f(cy)})"/>')


def streak(x1, y1, x2, y2, w=4, op=.55):
    """平面/玻璃的斜条高光。"""
    return f'<path d="M{f(x1)} {f(y1)} L{f(x2)} {f(y2)}" stroke="#fff" stroke-width="{f(w)}" stroke-linecap="round" opacity="{op}"/>'


def arc_hl(d, w=3.5, op=.6):
    return f'<path d="{d}" stroke="#fff" stroke-width="{f(w)}" fill="none" stroke-linecap="round" opacity="{op}"/>'


def sparkle(x, y, r, col='#fff', op=.95):
    pts = star_pts(x, y, r, r * .26, 4, 0)
    return f'<polygon points="{" ".join(f"{f(a)},{f(b)}" for a, b in pts)}" fill="{col}" opacity="{op}"/>'


def line(d, col, w=2, op=1, cap='round', dash=None):
    ds = f' stroke-dasharray="{dash}"' if dash else ''
    return f'<path d="{d}" stroke="{col}" stroke-width="{f(w)}" fill="none" stroke-linecap="{cap}" stroke-linejoin="round" opacity="{op}"{ds}/>'


def dots(pts, r, col, op=1):
    return ''.join(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r)}" fill="{col}" opacity="{op}"/>' for x, y in pts)


def clip(svg, geo, inner):
    """把 inner（字符串）裁剪在 geo 形状内：用于在部件表面画花纹、条纹、纹理。"""
    cid = svg.uid('c')
    tag, at, _ = geo
    svg.defs.append(f'<clipPath id="{cid}"><{tag} {at}/></clipPath>')
    return f'<g clip-path="url(#{cid})">{inner}</g>'


def scatter(rnd, n, cx, cy, rx, ry, r0, r1, cols, op=1):
    s = ''
    for _ in range(n):
        a = rnd.uniform(0, 6.283); d = math.sqrt(rnd.uniform(0, 1))
        s += f'<circle cx="{f(cx + math.cos(a) * d * rx)}" cy="{f(cy + math.sin(a) * d * ry)}" r="{f(rnd.uniform(r0, r1))}" fill="{rnd.choice(cols)}" opacity="{op}"/>'
    return s


def arc(cx, cy, r, a0, a1, ry=None):
    ry = ry or r
    x0, y0 = cx + math.cos(math.radians(a0)) * r, cy + math.sin(math.radians(a0)) * ry
    x1, y1 = cx + math.cos(math.radians(a1)) * r, cy + math.sin(math.radians(a1)) * ry
    large = 1 if abs(a1 - a0) > 180 else 0
    return f'M{f(x0)} {f(y0)} A{f(r)} {f(ry)} 0 {large} 1 {f(x1)} {f(y1)}'
