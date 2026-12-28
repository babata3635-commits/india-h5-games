"""主页（选关页）背景的公用画法：SVG 拼层，render.cjs 渲染成 PNG，再压 webp。
规范 v2：左上光、3 层景深（远景偏蓝紫低饱和、中景、近景遮边）、四角压暗。"""
import random

W, H = 720, 1560


def svg(body, defs=''):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">'
            f'<defs>{defs}{VIGNETTE_DEF}{GRAIN_DEF}</defs>{body}'
            f'<rect width="{W}" height="{H}" fill="url(#vig)"/>'
            f'<rect width="{W}" height="{H}" filter="url(#grain)" opacity=".05"/></svg>')


VIGNETTE_DEF = ('<radialGradient id="vig" cx=".5" cy=".42" r=".78">'
                '<stop offset=".62" stop-color="#0c1530" stop-opacity="0"/>'
                '<stop offset="1" stop-color="#0c1530" stop-opacity=".38"/></radialGradient>')
GRAIN_DEF = ('<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3"/>'
             '<feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"/></filter>')


def lg(gid, stops, x2=0, y2=1):
    s = ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stops)
    return f'<linearGradient id="{gid}" x1="0" y1="0" x2="{x2}" y2="{y2}">{s}</linearGradient>'


def rg(gid, stops, cx=.5, cy=.5, r=.5):
    s = ''.join(f'<stop offset="{o}" stop-color="{c}" stop-opacity="{a}"/>' for o, c, a in stops)
    return f'<radialGradient id="{gid}" cx="{cx}" cy="{cy}" r="{r}">{s}</radialGradient>'


def cloud(x, y, s=1.0, op=.9, col='#ffffff', shade='#cfe0f5'):
    """蓬松云：几团圆叠起来，底部偏蓝的暗面 + 左上高光"""
    parts = [(-60, 10, 42), (-18, -14, 52), (34, -4, 46), (72, 14, 34), (0, 18, 44)]
    body = ''.join(f'<circle cx="{x+dx*s}" cy="{y+dy*s}" r="{r*s}"/>' for dx, dy, r in parts)
    under = ''.join(f'<circle cx="{x+dx*s}" cy="{y+dy*s+10*s}" r="{r*s}"/>' for dx, dy, r in parts)
    return (f'<g opacity="{op}"><g fill="{shade}">{under}</g><g fill="{col}">{body}</g>'
            f'<ellipse cx="{x-24*s}" cy="{y-30*s}" rx="{30*s}" ry="{12*s}" fill="#fff" opacity=".55"/></g>')


def bunting(x1, y1, x2, y2, sag, n, cols, size=26, seed=1):
    """一串三角彩旗：二次曲线挂绳 + 沿线的小旗（带暗面）"""
    rnd = random.Random(seed)
    cx, cy = (x1 + x2) / 2, max(y1, y2) + sag
    out = f'<path d="M{x1},{y1} Q{cx},{cy} {x2},{y2}" stroke="#5a3a2a" stroke-width="3" fill="none"/>'
    for i in range(1, n):
        t = i / n
        px = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t * t * x2
        py = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * cy + t * t * y2
        c = cols[i % len(cols)]
        a = rnd.uniform(-6, 6)
        out += (f'<g transform="translate({px:.1f},{py:.1f}) rotate({a:.1f})">'
                f'<path d="M{-size/2},0 L{size/2},0 L0,{size*1.25}Z" fill="{c}" stroke="#1d2b53" stroke-width="2" stroke-linejoin="round"/>'
                f'<path d="M{-size/2+4},2 L0,2 L{-size/8},{size*.9}Z" fill="#fff" opacity=".28"/></g>')
    return out


def marigolds(x1, y1, x2, y2, sag, r=9, seed=2):
    """万寿菊花串"""
    rnd = random.Random(seed)
    cx, cy = (x1 + x2) / 2, max(y1, y2) + sag
    out = ''
    n = int(((x2 - x1) ** 2 + (y2 - y1) ** 2) ** .5 / (r * 1.5))
    for i in range(n + 1):
        t = i / n
        px = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t * t * x2
        py = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * cy + t * t * y2
        c = rnd.choice(['#FF9F1C', '#FFB627', '#FF8A1F', '#FFC93C'])
        out += (f'<circle cx="{px:.1f}" cy="{py:.1f}" r="{r}" fill="{c}" stroke="#c2571a" stroke-width="1.5"/>'
                f'<circle cx="{px-r*.3:.1f}" cy="{py-r*.3:.1f}" r="{r*.35}" fill="#fff3c4" opacity=".6"/>')
    return out
