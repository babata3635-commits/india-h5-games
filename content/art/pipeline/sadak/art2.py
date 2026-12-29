"""Sadak Rush 100 关版新增美术（代码绘制 SVG，原创）。先跑一遍 art.py 拿到原有素材和画笔函数，再往后加：

- 包 sadak（进首次加载的主图集）：第一章用到的（茶、头盔、坑、减速带、山羊、Toofan Singh、干草捆）和特效；
- 包 sadakx（开局后后台下载）：第 2–5 章的道具、陷阱、小怪、三个小 Boss + 油罐车大 Boss、Boss 扔的东西。
- 包 sadak2（第 51 关起，后台按需下载）：后半段的道具、陷阱、小怪、五个 Boss、四种新地貌的路边景物、天气粒子。
- 包 sadak_bg2：四张新远景（季风、雪山、排灯节、霓虹）。

风格对齐 content/art/style-guide-v2.md：左上光三段明暗、白色高光、接触阴影、Ink Navy 外描边。
按规范不画牛、猴、蛇、象、宗教符号：横穿马路的动物是山羊、孔雀、绵羊。
用法：python3 art2.py <svg 输出目录>（会先调用 art.py 输出原有素材，manifest 一起写）。
"""
import json, math, os, random, runpy, sys

g = runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'art.py'))
out = g['out']; items = g['items']; save = g['save']; shade = g['shade']; hi = g['hi']; grad = g['grad']
rr = g['rr']; shadow = g['shadow']; lamp = g['lamp']; wheel = g['wheel']; plate = g['plate']; marigold = g['marigold']
INK = g['INK']; BW, BH = g['BW'], g['BH']; ridge = g['ridge']; skyline = g['skyline']; clouds = g['clouds']
P1, P2 = 'sadak', 'sadak2'
N0 = len(items)


def rgrad(gid, a, b, cx=.35, cy=.3):
    return f'<radialGradient id="{gid}" cx="{cx}" cy="{cy}" r=".75"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></radialGradient>'


def g3(gid, col):
    """三段明暗：亮面偏暖黄、暗面偏紫蓝（规范 v2 第 1 条）。"""
    return (f'<linearGradient id="{gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{shade(col, .3)}"/>'
            f'<stop offset=".45" stop-color="{col}"/><stop offset="1" stop-color="{shade(col, -.35)}"/></linearGradient>')


def path(d, fill, sw=4, extra=''):
    return f'<path d="{d}" fill="{fill}" stroke="{INK}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round" {extra}/>'


def circ(x, y, r, fill, sw=4, extra=''):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}" stroke="{INK}" stroke-width="{sw}" {extra}/>'


def ell(x, y, rx, ry, fill, sw=4, extra=''):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{fill}" stroke="{INK}" stroke-width="{sw}" {extra}/>'


def txt(x, y, s, size, fill='#fff', sw=6, anchor='middle'):
    return (f'<text x="{x}" y="{y}" font-family="Baloo 2" font-weight="800" font-size="{size}" text-anchor="{anchor}" fill="{fill}" '
            f'stroke="{INK}" stroke-width="{sw}" paint-order="stroke">{s}</text>')


# ═══════════════════════════════════════ 道具（悬浮在路上的图标，96×96；画面上底下再垫一圈光环）
def pk_base(inner, ring):
    return (f'<circle cx="48" cy="48" r="44" fill="url(#pkb)" stroke="{INK}" stroke-width="5"/>'
            f'<circle cx="48" cy="48" r="36" fill="none" stroke="{ring}" stroke-width="4" opacity=".9"/>' + inner + hi(32, 26, 12, 6, .45)), \
        rgrad('pkb', '#ffffff', shade(ring, .55))


def chai():
    return pk_base(
        '<path d="M34 30 Q30 22 36 16 M48 30 Q44 22 50 16 M62 30 Q58 22 64 16" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".9"/>'
        + path('M24 38 L72 38 L66 76 Q48 84 30 76Z', 'url(#ch)', 4)
        + path('M72 46 Q86 48 82 60 Q78 68 68 66', 'none', 5)
        + '<path d="M26 44 L70 44" stroke="#FFE14D" stroke-width="5"/>'
        + ell(48, 40, 22, 5, '#b8742e', 3) + hi(34, 54, 4, 10, .5, 0), '#FF9F1C')


def helmet():
    return pk_base(
        path('M18 60 Q18 20 50 18 Q80 20 80 56 L80 62 L52 62 L52 72 L26 72 Q18 68 18 60Z', 'url(#hm2)', 4)
        + path('M52 40 L80 40 L80 58 L52 58Z', '#20232e', 3.5)
        + '<path d="M24 34 Q48 24 76 32" stroke="#fff" stroke-width="5" fill="none"/>' + hi(36, 32, 9, 5, .55), '#F2542D')


def mirchi():
    return pk_base(
        path('M30 30 Q44 22 52 34 Q70 56 62 78 Q58 86 52 78 Q46 58 30 40Z', 'url(#mr)', 4)
        + path('M30 30 Q24 24 28 16 Q34 22 40 24 Q36 30 30 30Z', '#3f9a3a', 3)
        + '<path d="M40 36 Q52 46 56 62" stroke="#fff" stroke-width="4" fill="none" opacity=".6" stroke-linecap="round"/>'
        + ''.join(f'<path d="M{x} {y} q4 -6 0 -12 q-4 -6 0 -12" stroke="#FF9F1C" stroke-width="3" fill="none" opacity=".9"/>' for x, y in ((70, 40), (76, 58))), '#c8102e')


def patakha():
    return pk_base(
        rr(26, 34, 44, 34, 6, 'url(#pt)', 4) + '<path d="M26 46 L70 46 M26 56 L70 56" stroke="#FFE14D" stroke-width="4"/>'
        + path('M48 34 Q50 22 60 18', 'none', 4)
        + '<path d="M62 12 L64 18 L70 18 L65 22 L67 28 L62 24 L57 28 L59 22 L54 18 L60 18Z" fill="#FFE14D" stroke="#FF9F1C" stroke-width="2"/>'
        + txt(48, 66, 'BOOM', 12, '#fff', 3), '#E84A7F')


def battery():
    return pk_base(
        rr(30, 22, 36, 56, 8, 'url(#bt)', 4) + rr(40, 14, 16, 10, 3, '#c9cde0', 3)
        + path('M52 30 L38 52 L48 52 L42 70 L60 46 L50 46Z', '#FFE14D', 3) + hi(38, 34, 4, 12, .5, 0), '#5BBA47')


def bubble():
    return pk_base(
        '<circle cx="48" cy="48" r="28" fill="url(#bb2)" stroke="#7FD1F2" stroke-width="4"/>'
        + path('M36 50 Q36 34 48 32 Q60 34 60 48 L60 52 L48 52 L48 58 L38 58 Q36 56 36 50Z', '#FFC93C', 3)
        + hi(38, 34, 9, 5, .7) + '<circle cx="64" cy="62" r="3" fill="#fff"/>', '#7FD1F2')


def rocket():
    return pk_base(
        path('M48 12 Q66 28 62 60 L34 60 Q30 28 48 12Z', 'url(#rk)', 4) + circ(48, 36, 7, '#7FD1F2', 3)
        + path('M34 52 L22 70 L36 64Z M62 52 L74 70 L60 64Z', '#E84A7F', 3)
        + path('M40 60 L48 84 L56 60Z', '#FFC93C', 3) + hi(42, 26, 4, 10, .5, 10), '#4f7fff')


def bijli():
    return pk_base(
        path('M56 10 L28 52 L46 52 L36 86 L70 40 L52 40 L62 10Z', 'url(#bj)', 4) + hi(44, 34, 4, 10, .6, 30), '#b08cff')


for name, fn, defs in [('chai', chai, g3('ch', '#e9edf5')), ('helmet', helmet, g3('hm2', '#FFC93C')), ('mirchi', mirchi, g3('mr', '#e8202e')),
                       ('patakha', patakha, g3('pt', '#E84A7F'))]:
    body, d = fn()
    save(P1, f'pk_{name}', 96, 96, body, d + defs)
for name, fn, defs in [('battery', battery, g3('bt', '#5BBA47')), ('bubble', bubble, rgrad('bb2', '#ffffff', '#bfefff')), ('rocket', rocket, g3('rk', '#e9edf5')),
                       ('bijli', bijli, g3('bj', '#FFE14D'))]:
    body, d = fn()
    save(P2, f'pk_{name}', 96, 96, body, d + defs)
save(P1, 'pk_glow', 160, 60, '<ellipse cx="80" cy="30" rx="76" ry="26" fill="url(#pg)"/>',
     '<radialGradient id="pg"><stop offset=".3" stop-color="#FFE58A" stop-opacity=".9"/><stop offset="1" stop-color="#FFE58A" stop-opacity="0"/></radialGradient>')

# ═══════════════════════════════════════ 路面陷阱（平铺在路上，透视已经压扁；底边中点 = 落地点）
def decal(w, h, body, defs=''):
    return body, defs


def pothole():
    return (ell(100, 40, 92, 30, '#4a4f63', 4) + ell(100, 42, 76, 22, 'url(#ph)', 3)
            + '<path d="M30 30 L14 22 M170 34 L188 26 M60 62 L52 74 M150 60 L160 72" stroke="#20232e" stroke-width="4" stroke-linecap="round"/>'
            + ''.join(f'<ellipse cx="{x}" cy="{y}" rx="7" ry="4" fill="#8a8f9c" stroke="{INK}" stroke-width="2"/>' for x, y in ((36, 50), (166, 48), (120, 66))))


def breaker():
    stripes = ''.join(f'<path d="M{x} 10 L{x + 40} 10 L{x + 20} 50 L{x - 20} 50Z" fill="{c}"/>' for x, c in zip(range(0, 840, 40), ['#FFE14D', '#20232e'] * 11))
    return (f'<clipPath id="bk2"><path d="M4 50 Q400 -6 796 50Z"/></clipPath><g clip-path="url(#bk2)">{stripes}</g>'
            + '<path d="M4 50 Q400 -6 796 50Z" fill="none" stroke="#1D2B53" stroke-width="5"/>' + '<path d="M80 30 Q400 4 720 30" stroke="#fff" stroke-width="3" fill="none" opacity=".4"/>')


def cones():
    cone = lambda x, s: (path(f'M{x - 18 * s} {150} L{x - 6 * s} {150 - 70 * s} L{x + 6 * s} {150 - 70 * s} L{x + 18 * s} 150Z', 'url(#cn)', 3.5)
                         + f'<path d="M{x - 12 * s} {150 - 22 * s} L{x + 12 * s} {150 - 22 * s} M{x - 9 * s} {150 - 44 * s} L{x + 9 * s} {150 - 44 * s}" stroke="#fff" stroke-width="{7 * s:.1f}"/>'
                         + rr(x - 24 * s, 146, 48 * s, 10, 3, '#c2571a', 3))
    board = (rr(50, 40, 160, 46, 6, '#f2f4f8', 4) + ''.join(f'<path d="M{x} 42 L{x + 18} 42 L{x + 2} 84 L{x - 16} 84Z" fill="#ff3b3b"/>' for x in range(66, 210, 34))
             + rr(50, 40, 160, 46, 6, 'none', 4) + rr(64, 84, 10, 70, 2, '#8a90ad', 3) + rr(186, 84, 10, 70, 2, '#8a90ad', 3)
             + circ(130, 30, 10, '#FF9F1C', 3) + '<circle cx="130" cy="30" r="18" fill="#FF9F1C" opacity=".35"/>')
    return shadow(130, 156, 120, 8) + board + cone(30, 1) + cone(230, 1) + cone(130, .8)


def manhole():
    return (ell(80, 36, 72, 26, '#8a90ad', 4) + ell(80, 38, 56, 18, '#10131c', 3)
            + rr(132, 8, 26, 50, 6, '#5a6080', 3.5, 'transform="rotate(25 145 33)"') + '<path d="M40 30 Q80 20 120 30" stroke="#3a3f52" stroke-width="3" fill="none"/>')


def sand():
    rnd = random.Random(3)
    dots = ''.join(f'<circle cx="{rnd.uniform(30, 230):.0f}" cy="{rnd.uniform(40, 70):.0f}" r="{rnd.uniform(1.5, 3):.1f}" fill="#b98a4e"/>' for _ in range(40))
    return path('M8 76 Q40 34 90 40 Q130 18 176 38 Q236 40 252 76Z', 'url(#sd)', 4) + dots + '<path d="M60 46 Q100 30 150 34" stroke="#fff" stroke-width="4" fill="none" opacity=".45"/>'


def puddle(big=False):
    return (path('M10 46 Q20 14 80 18 Q130 6 190 16 Q252 20 250 46 Q246 74 170 70 Q100 82 40 70 Q6 64 10 46Z', 'url(#pd)', 4)
            + '<path d="M40 34 Q90 22 140 26" stroke="#fff" stroke-width="5" fill="none" opacity=".7" stroke-linecap="round"/>'
            + '<ellipse cx="190" cy="46" rx="22" ry="6" fill="none" stroke="#fff" stroke-width="2.5" opacity=".6"/><ellipse cx="80" cy="54" rx="14" ry="4" fill="none" stroke="#fff" stroke-width="2" opacity=".5"/>')


def gravel():
    rnd = random.Random(7)
    st = ''.join(ell(round(rnd.uniform(20, 220)), round(rnd.uniform(30, 66)), round(rnd.uniform(6, 13)), round(rnd.uniform(4, 7)), rnd.choice(['#9a8f84', '#b3a99e', '#7d736a']), 2.5) for _ in range(34))
    return path('M10 70 Q30 30 120 34 Q210 30 232 70Z', '#8a7a68', 3, 'opacity=".55"') + st


def oil(neon=False):
    c1, c2 = ('#ff4fd8', '#4fe3ff') if neon else ('#4a2f6e', '#2f6f9e')
    return (path('M14 44 Q24 12 90 18 Q150 4 206 22 Q242 34 228 56 Q206 78 130 70 Q60 80 26 66 Q6 58 14 44Z', '#14121e', 4)
            + f'<path d="M50 40 Q110 18 180 34" stroke="{c1}" stroke-width="6" fill="none" opacity=".7" stroke-linecap="round"/>'
            + f'<path d="M70 52 Q130 36 196 48" stroke="{c2}" stroke-width="5" fill="none" opacity=".6" stroke-linecap="round"/>'
            + '<path d="M60 56 Q110 46 150 52" stroke="#FFE14D" stroke-width="3" fill="none" opacity=".5"/>')


def ring_warn(col='#FF4E6A'):
    return (f'<ellipse cx="100" cy="40" rx="94" ry="34" fill="{col}" opacity=".22"/>'
            f'<ellipse cx="100" cy="40" rx="94" ry="34" fill="none" stroke="{col}" stroke-width="7" stroke-dasharray="22 12"/>'
            f'<ellipse cx="100" cy="40" rx="44" ry="15" fill="none" stroke="{col}" stroke-width="5"/>'
            f'<path d="M100 22 L100 58 M64 40 L136 40" stroke="{col}" stroke-width="5"/>')


def boulder(snow=False):
    top = '<path d="M30 60 Q50 20 96 22 Q140 22 156 58 Q120 44 92 50 Q60 46 30 60Z" fill="#f4fbff" stroke="#1D2B53" stroke-width="3"/>' if snow else ''
    return (shadow(92, 130, 86, 10) + path('M12 128 L26 66 Q48 24 96 20 Q148 24 166 74 L176 128Z', 'url(#bd)', 5)
            + '<path d="M96 20 L104 70 L160 92 M104 70 L70 128 M50 60 L30 96" stroke="#5a4f46" stroke-width="3" fill="none" opacity=".6"/>'
            + top + hi(62, 52, 18, 9, .35))


save(P1, 't_pothole', 200, 80, pothole(), rgrad('ph', '#20232e', '#3a3f52', .5, .5))
save(P1, 't_breaker', 800, 54, breaker())
save(P1, 't_cones', 260, 164, cones(), '<linearGradient id="cn" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffb04a"/><stop offset=".5" stop-color="#FF9F1C"/><stop offset="1" stop-color="#c2571a"/></linearGradient>')
save(P1, 't_manhole', 170, 72, manhole())
save(P1, 't_sand', 260, 80, sand(), g3('sd', '#e8c88a'))
save(P1, 't_puddle', 260, 84, puddle(), '<linearGradient id="pd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9fe0f5"/><stop offset=".5" stop-color="#4fa8d8"/><stop offset="1" stop-color="#2f5f9e"/></linearGradient>')
save(P1, 't_gravel', 240, 80, gravel())
save(P1, 't_oil', 240, 80, oil())
save(P1, 't_warn', 200, 80, ring_warn())
save(P1, 't_shadow', 200, 80, '<ellipse cx="100" cy="40" rx="90" ry="30" fill="#000" opacity=".4"/><ellipse cx="100" cy="40" rx="56" ry="18" fill="#000" opacity=".35"/>')
save(P1, 't_rock', 184, 136, boulder(), g3('bd', '#a89b8e'))

# ═══════════════════════════════════════ 小怪（前半段）
def goat(frame, col='#f2ece0', spot='#8a5a34'):
    # 侧面朝左走（往右走时翻转）。两只一群，后面一只小一点。260×170，落地点底边中间
    def one(x, s, ph, c):
        lg = 6 * (1 if ph else -1)
        y0 = 30 + 70 * (1 - s)
        legs = ''.join(rr(x + dx * s, y0 + 58 * s, 9 * s, 40 * s, 3, shade(c, -.3), 3) for dx in (-34 + lg, -18 - lg, 22 + lg, 36 - lg))
        body = ell(x, y0 + 44 * s, 52 * s, 28 * s, f'url(#gt{int(s * 10)})', 4)
        head = (path(f'M{x - 44 * s} {y0 + 34 * s} Q{x - 70 * s} {y0 + 10 * s} {x - 72 * s} {y0 + 34 * s} Q{x - 74 * s} {y0 + 52 * s} {x - 58 * s} {y0 + 50 * s}Z', c, 3.5)
                + path(f'M{x - 60 * s} {y0 + 14 * s} Q{x - 54 * s} {y0 - 8 * s} {x - 40 * s} {y0 - 2 * s}', 'none', 4)
                + path(f'M{x - 70 * s} {y0 + 46 * s} L{x - 74 * s} {y0 + 62 * s} L{x - 66 * s} {y0 + 54 * s}', shade(c, -.2), 2.5)
                + f'<circle cx="{x - 62 * s:.1f}" cy="{y0 + 28 * s:.1f}" r="{3.2 * s:.1f}" fill="{INK}"/>')
        tail = path(f'M{x + 50 * s} {y0 + 30 * s} Q{x + 62 * s} {y0 + 18 * s} {x + 58 * s} {y0 + 36 * s}', c, 3)
        sp = f'<ellipse cx="{x + 14 * s:.1f}" cy="{y0 + 36 * s:.1f}" rx="{16 * s:.1f}" ry="{10 * s:.1f}" fill="{spot}" opacity=".85"/>'
        return legs + tail + body + sp + head + hi(x - 10 * s, y0 + 30 * s, 20 * s, 7 * s, .45, -5)
    return shadow(130, 164, 120, 7) + one(170, .78, not frame, shade(col, -.05)) + one(96, 1, frame, col)


def peacock(frame):
    # 侧面，frame 0 = 站在路边，1 = 张开翅膀扑腾着跑
    tail = ''.join(f'<path d="M110 100 Q{150 + i * 14} {60 - i * 8} {196 + i * 4} {40 + i * 26}" stroke="#2f8a5a" stroke-width="10" fill="none" stroke-linecap="round"/>'
                   + circ(196 + i * 4, 40 + i * 26, 9, '#1f5fb0', 2.5) + f'<circle cx="{196 + i * 4}" cy="{40 + i * 26}" r="4" fill="#FFE14D"/>' for i in range(4))
    wing = (path('M70 84 Q60 20 120 10 Q110 60 100 92Z', 'url(#pw)', 3.5) if frame else path('M76 96 Q96 70 124 90 Q104 110 80 108Z', 'url(#pw)', 3.5))
    legs = f'<path d="M86 124 L{80 if frame else 84} 160 M100 124 L{108 if frame else 100} 160" stroke="#c2571a" stroke-width="5" stroke-linecap="round"/>'
    return (shadow(110, 162, 80, 6) + tail + legs + ell(92, 104, 30, 24, 'url(#pb)', 4)
            + path('M72 96 Q60 70 64 44 Q70 30 80 40 Q80 70 92 90Z', '#1f5fb0', 4)
            + circ(70, 40, 13, '#1f5fb0', 4) + path('M58 38 L44 42 L58 46Z', '#FFC93C', 2.5)
            + '<path d="M70 28 L66 14 M74 27 L74 12 M78 28 L82 14" stroke="#1f5fb0" stroke-width="2.5"/>'
            + ''.join(f'<circle cx="{x}" cy="{y}" r="3.5" fill="#1f5fb0"/>' for x, y in ((66, 14), (74, 12), (82, 14)))
            + '<path d="M64 36 L76 38" stroke="#fff" stroke-width="3"/><circle cx="68" cy="38" r="2.5" fill="#1D2B53"/>'
            + wing + hi(82, 92, 10, 5, .4))


def camel(frame):
    # 从背后看：驼峰 + 彩色鞍毯 + 铃铛，左右腿交替
    lf, rf = (8, -8) if frame else (-8, 8)
    return (shadow(85, 254, 70, 9)
            + rr(46, 170 + lf * .3, 18, 84 - lf * .3, 6, '#b5803c', 4) + rr(106, 170 + rf * .3, 18, 84 - rf * .3, 6, '#b5803c', 4)
            + path('M30 120 Q30 60 85 52 Q140 60 140 120 Q140 176 85 180 Q30 176 30 120Z', 'url(#cm)', 5)
            + path('M58 70 Q70 30 85 36 Q100 30 112 70Z', '#c99248', 4)
            + path('M36 104 Q85 84 134 104 L130 140 Q85 124 40 140Z', '#E84A7F', 4)
            + '<path d="M40 128 Q85 112 130 128" stroke="#FFE14D" stroke-width="5" fill="none"/>'
            + ''.join(f'<path d="M{x} 136 L{x} 152" stroke="{INK}" stroke-width="2"/>' + circ(x, 156, 5, c, 2) for x, c in zip(range(48, 128, 14), ['#FFC93C', '#5BBA47', '#7FD1F2'] * 3))
            + path('M80 176 Q85 196 90 176', '#b5803c', 3) + hi(56, 80, 16, 8, .35))


def biker2(jacket, bike, helmet, lean=0, extra='', bandana=None, defs_id='jk', plate_txt='SQ', w=150, h=200):
    """对手 / 小怪 / Boss 共用的摩托背面（同 art.py 的 biker，多了头巾、背上挂的东西）。"""
    body = (wheel(63, 118, 24, 72)
            + f'<path d="M52 122 Q75 104 98 122 L94 140 Q75 130 56 140Z" fill="{bike}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            + rr(66, 126, 18, 10, 3, '#ff3b3b', 3) + plate(75, 142, 40, 14, plate_txt)
            + f'<path d="M34 96 L22 88 M116 96 L128 88" stroke="{INK}" stroke-width="5" stroke-linecap="round"/>'
            + f'<circle cx="20" cy="84" r="7" fill="#c9cde0" stroke="{INK}" stroke-width="3"/><circle cx="130" cy="84" r="7" fill="#c9cde0" stroke="{INK}" stroke-width="3"/>'
            + f'<path d="M50 112 Q40 130 46 150 L58 150 Q56 130 62 116Z" fill="#2e3248" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            + f'<path d="M100 112 Q110 130 104 150 L92 150 Q94 130 88 116Z" fill="#2e3248" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            + rr(42, 146, 18, 12, 4, '#20232e', 3) + rr(90, 146, 18, 12, 4, '#20232e', 3)
            + f'<path d="M48 64 Q30 76 30 96 L40 100 Q44 84 56 78Z M102 64 Q120 76 120 96 L110 100 Q106 84 94 78Z" fill="{jacket}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            + f'<path d="M46 62 Q75 44 104 62 L100 118 Q75 128 50 118Z" fill="url(#{defs_id})" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            + extra
            + (f'<circle cx="75" cy="38" r="25" fill="{helmet}" stroke="{INK}" stroke-width="4"/>' if helmet else '')
            + (f'<path d="M50 34 Q75 22 100 34 L100 42 Q75 32 50 42Z" fill="{bandana}" stroke="{INK}" stroke-width="3"/><path d="M98 38 L116 30 L112 46Z" fill="{bandana}" stroke="{INK}" stroke-width="3"/>' if bandana else '')
            + (f'<path d="M53 44 Q75 54 97 44" stroke="{INK}" stroke-width="3" fill="none"/>' + hi(64, 26, 7, 4, .6) if helmet else ''))
    rot = f' transform="rotate({lean} 75 190)"' if lean else ''
    return shadow(75, 190, 46, 8) + f'<g{rot}>{body}</g>'


def goon(pose):
    # 飞车党：黑背心 + 红头巾，没戴头盔（头发），手里一根竹棍。pose: s 直行 / l 压弯 / w 抡棍要撞人 / d 摔倒
    if pose == 'd':
        return (shadow(110, 120, 100, 10)
                + f'<g transform="rotate(-70 110 110)">{biker2("#2a2a36", "#6a3fb0", None, 0, bandana="#c8102e", defs_id="gk")}</g>'
                + ''.join(f'<path d="M{x} {y} l6 -14 l6 14 l-14 -8 l16 0Z" fill="#FFE14D" stroke="{INK}" stroke-width="2"/>' for x, y in ((40, 40), (90, 20), (150, 36))))
    hair = '<path d="M52 40 Q52 12 75 12 Q98 12 98 40 Q88 30 75 32 Q62 30 52 40Z" fill="#20232e" stroke="#1D2B53" stroke-width="4"/>' + circ(75, 42, 22, '#c98a5a', 4)
    stick = {'s': '<path d="M110 92 L142 40" stroke="#b5803c" stroke-width="7" stroke-linecap="round"/>',
             'l': '<path d="M110 92 L146 50" stroke="#b5803c" stroke-width="7" stroke-linecap="round"/>',
             'w': '<path d="M112 80 L170 66" stroke="#b5803c" stroke-width="8" stroke-linecap="round"/><path d="M168 54 L180 66 L168 78" stroke="#FF4E6A" stroke-width="5" fill="none"/>'}[pose]
    stripes = '<path d="M60 80 L90 80" stroke="#c8102e" stroke-width="4"/><text x="75" y="106" font-family="Baloo 2" font-weight="800" font-size="16" text-anchor="middle" fill="#FFE14D">GANG</text>'
    return biker2('#2a2a36', '#6a3fb0', None, -20 if pose == 'l' else 0, hair + stripes + stick, bandana='#c8102e', defs_id='gk', plate_txt='XX', w=190)


def wrongway(frame):
    # 迎面开来的小摩托（正面）：大灯一闪一闪
    beam = '<path d="M75 70 L10 0 L140 0Z" fill="#FFF4B0" opacity=".45"/>' if frame else ''
    return (shadow(75, 194, 46, 8) + beam
            + wheel(62, 128, 26, 66)
            + path('M40 92 Q75 70 110 92 L104 132 Q75 142 46 132Z', 'url(#ww)', 4)
            + circ(75, 98, 14, '#FFF4B0' if frame else '#d9dce8', 4) + (f'<circle cx="75" cy="98" r="24" fill="#FFF4B0" opacity=".5"/>' if frame else '')
            + f'<path d="M30 82 L46 88 M120 82 L104 88" stroke="{INK}" stroke-width="5" stroke-linecap="round"/>'
            + path('M50 40 Q75 28 100 40 L102 86 Q75 92 48 86Z', '#5BBA47', 4)
            + circ(75, 26, 20, '#c98a5a', 4) + '<path d="M58 20 Q75 4 92 20" stroke="#20232e" stroke-width="8" fill="none"/>'
            + '<path d="M64 30 L70 30 M80 30 L86 30" stroke="#1D2B53" stroke-width="3"/><path d="M66 38 Q75 44 84 38" stroke="#1D2B53" stroke-width="3" fill="none"/>'
            + txt(75, 120, '!', 26, '#FF4E6A', 4))


save(P1, 'e_goat_0', 260, 170, goat(0), ''.join(rgrad(f'gt{k}', '#ffffff', '#d8cdb8') for k in (7, 10)))
save(P1, 'e_goat_1', 260, 170, goat(1), ''.join(rgrad(f'gt{k}', '#ffffff', '#d8cdb8') for k in (7, 10)))
for f in (0, 1):
    save(P1, f'e_peacock_{f}', 230, 170, peacock(f), g3('pb', '#1f5fb0') + g3('pw', '#c9a66b'))
    save(P1, f'e_camel_{f}', 170, 260, camel(f), g3('cm', '#d9a65a'))
    save(P1, f'e_wrong_{f}', 150, 200, wrongway(f), g3('ww', '#c8102e'))
for pose in 'slw':
    save(P1, f'e_goon_{pose}', 220 if pose == 'd' else 190, 200, goon(pose), g3('gk', '#3a3a4a'))

# ═══════════════════════════════════════ Boss（前半段）：每人一辆有个性的车，直行 / 压弯两帧
def boss_toofan(lean):
    # Toofan Singh：橙色大头巾、绿色 kurta，老式重机车，后座绑两大捆干草
    hay = ''.join(path(f'M{x} 96 Q{x + 18} 84 {x + 36} 96 L{x + 36} 128 Q{x + 18} 136 {x} 128Z', '#e8c35a', 3.5)
                  + ''.join(f'<path d="M{x + 6 + k * 7} 98 L{x + 4 + k * 7} 126" stroke="#b58a2e" stroke-width="2"/>' for k in range(5)) for x in (14, 100))
    turban = (path('M46 40 Q46 6 75 6 Q104 6 104 40 Q90 46 75 44 Q60 46 46 40Z', '#FF9F1C', 4)
              + '<path d="M50 30 Q75 14 100 30 M48 38 Q75 22 102 38" stroke="#c2571a" stroke-width="3" fill="none"/>' + circ(75, 46, 18, '#c98a5a', 4))
    return biker2('#3f9a3a', '#7a4a28', None, lean, turban + hay + '<path d="M58 80 L92 80" stroke="#FFE14D" stroke-width="5"/>', defs_id='bj1', plate_txt='TS')


def boss_bijli(lean):
    # Bijli Rani：粉色跑车摩托、闪电头盔、飘带
    bolt = path('M78 18 L66 40 L76 40 L70 58 L88 32 L78 32Z', '#FFE14D', 3)
    ribbon = '<path d="M98 30 Q128 20 140 40 Q126 34 118 50" stroke="#FFE14D" stroke-width="6" fill="none" stroke-linecap="round"/>'
    return biker2('#E84A7F', '#E84A7F', '#f2f4f8', lean, ribbon + '<path d="M50 70 L64 100 L58 100 L70 118" stroke="#FFE14D" stroke-width="5" fill="none"/>', defs_id='bj2', plate_txt='BR') .replace('</g>', bolt + '</g>')


def boss_sher(lean):
    # Sher Khan：老虎纹夹克、带耳朵的头盔，后座一篮椰子
    stripes = ''.join(f'<path d="M{x} 66 Q{x + 6} 80 {x - 2} 96" stroke="#20232e" stroke-width="5" fill="none"/>' for x in (58, 74, 90))
    ears = circ(56, 18, 9, '#FF9F1C', 3) + circ(94, 18, 9, '#FF9F1C', 3)
    basket = rr(16, 100, 40, 30, 6, '#b5803c', 3.5) + ''.join(circ(x, 98, 9, '#7a4a28', 2.5) for x in (24, 38, 50))
    return biker2('#FF9F1C', '#20232e', '#FF9F1C', lean, ears + stripes + basket, defs_id='bj3', plate_txt='SK').replace('stroke-width="3" fill="none"/><ellipse', 'stroke-width="3" fill="none"/>' + '<path d="M62 28 L70 34 M88 28 L80 34" stroke="#20232e" stroke-width="4"/><ellipse', 1)


def boss_guru(lean):
    # Ghat Guru：越野车、护目镜、背着一捆绳子和石块
    goggles = rr(54, 30, 42, 12, 6, '#7FD1F2', 3)
    pack = rr(52, 68, 46, 36, 8, '#5a6080', 4) + ''.join(ell(x, 66, 9, 7, '#9a8f84', 2.5) for x in (62, 76, 90)) + '<path d="M54 84 Q75 96 96 84" stroke="#e8c35a" stroke-width="5" fill="none"/>'
    return biker2('#1f8a4c', '#FFC93C', '#5a6080', lean, pack, defs_id='bj4', plate_txt='GG').replace('<path d="M53 44', goggles + '<path d="M53 44', 1)


def tanker():
    # Dhoom Dev 的油罐车（背面，420×380）：大圆罐、火焰涂装、DHOOM 字、两排尾灯、梯子
    flames = ''.join(path(f'M{x} 250 Q{x + 14} 200 {x + 6} 170 Q{x + 30} 196 {x + 34} 250Z', c, 3) for x, c in zip(range(52, 360, 38), ['#FF9F1C', '#FFC93C', '#F2542D'] * 4))
    return (shadow(210, 368, 200, 14)
            + wheel(28, 300, 56, 70) + wheel(336, 300, 56, 70) + wheel(96, 306, 40, 60) + wheel(284, 306, 40, 60)
            + circ(210, 160, 150, 'url(#tk)', 7) + flames
            + f'<circle cx="210" cy="160" r="150" fill="none" stroke="{INK}" stroke-width="7"/>'
            + txt(210, 130, 'DHOOM', 64, '#FFE14D', 10) + '<circle cx="210" cy="160" r="118" fill="none" stroke="#fff" stroke-width="4" opacity=".4"/>'
            + rr(196, 20, 28, 240, 6, '#8a90ad', 4) + ''.join(f'<path d="M196 {y} L224 {y}" stroke="{INK}" stroke-width="3"/>' for y in range(40, 260, 24))
            + rr(20, 270, 380, 40, 10, '#20232e', 6)
            + ''.join(lamp(x, 280, 30, 20) for x in (34, 74, 316, 356)) + plate(210, 280, 80, 22, 'DD 50')
            + hi(130, 60, 50, 18, .4))


for lean, f in ((0, 's'), (-20, 'l')):
    save(P1, f'boss_toofan_{f}', 150, 200, boss_toofan(lean), g3('bj1', '#3f9a3a'))
    save(P1, f'boss_bijli_{f}', 150, 200, boss_bijli(lean), g3('bj2', '#E84A7F'))
    save(P1, f'boss_sher_{f}', 150, 200, boss_sher(lean), g3('bj3', '#FF9F1C'))
    save(P1, f'boss_guru_{f}', 150, 200, boss_guru(lean), g3('bj4', '#1f8a4c'))
save(P1, 'boss_dhoom', 420, 380, tanker(), g3('tk', '#c8102e'))

# Boss 扔的东西
save(P1, 's_hay', 140, 110, shadow(70, 104, 64, 7) + path('M8 40 Q70 10 132 40 L132 92 Q70 112 8 92Z', 'url(#hy)', 4)
     + ''.join(f'<path d="M{x} 36 Q{x + 4} 70 {x} 100" stroke="#b58a2e" stroke-width="2.5" fill="none"/>' for x in range(20, 130, 12))
     + '<path d="M8 60 Q70 40 132 60 M8 74 Q70 54 132 74" stroke="#c8102e" stroke-width="5" fill="none"/>' + hi(40, 34, 18, 6, .4, -10), g3('hy', '#f0cf6a'))
save(P1, 's_coconut', 80, 80, circ(40, 40, 34, 'url(#cc)', 4) + '<path d="M18 30 Q40 18 62 30 M14 46 Q40 34 66 46" stroke="#5a3a22" stroke-width="3" fill="none"/>'
     + ''.join(f'<circle cx="{x}" cy="{y}" r="4" fill="#3a2a1c"/>' for x, y in ((32, 52), (44, 52), (38, 62))) + hi(28, 24, 10, 5, .35), g3('cc', '#8a5a34'))
save(P1, 's_barrel', 110, 100, shadow(55, 96, 50, 6) + rr(8, 12, 94, 80, 18, 'url(#br)', 5) + '<path d="M8 36 L102 36 M8 68 L102 68" stroke="#1D2B53" stroke-width="4"/>'
     + txt(55, 60, 'OIL', 22, '#FFE14D', 4) + hi(26, 22, 12, 5, .45), g3('br', '#2f6fd0'))

# 特效
save(P1, 'fx_bolt', 60, 220, path('M38 0 L10 110 L30 110 L18 220 L54 90 L34 90 L50 0Z', '#FFF4B0', 3, 'opacity=".95"') + '<path d="M38 0 L22 110 L32 110 L26 200" stroke="#fff" stroke-width="4" fill="none"/>')
save(P1, 'fx_cracker', 48, 48, circ(24, 24, 14, '#E84A7F', 3) + '<path d="M24 10 Q28 2 36 4" stroke="#1D2B53" stroke-width="3" fill="none"/><circle cx="37" cy="4" r="4" fill="#FFE14D"/>')
save(P1, 'fx_boom', 180, 180, ''.join(f'<path d="M90 90 L{90 + math.cos(a) * 86:.0f} {90 + math.sin(a) * 86:.0f}" stroke="{c}" stroke-width="10" stroke-linecap="round"/>'
                                      for a, c in zip([i * math.pi / 6 for i in range(12)], ['#FFE14D', '#FF9F1C', '#E84A7F'] * 4))
     + '<circle cx="90" cy="90" r="44" fill="#FFE14D"/><circle cx="90" cy="90" r="26" fill="#fff"/>')
save(P1, 'fx_drop', 40, 56, '<path d="M20 2 Q38 30 34 40 Q30 54 20 54 Q10 54 6 40 Q2 30 20 2Z" fill="#9fe0f5" stroke="#2f6fd0" stroke-width="3"/><ellipse cx="14" cy="36" rx="4" ry="8" fill="#fff" opacity=".7"/>')
save(P1, 'fx_star', 40, 40, '<path d="M20 2 L25 15 L38 15 L27 23 L31 37 L20 29 L9 37 L13 23 L2 15 L15 15Z" fill="#FFE14D" stroke="#1D2B53" stroke-width="2.5"/>')
save(P1, 'ic_ram', 96, 96, circ(48, 48, 40, '#c8102e', 5) + path('M28 60 L48 20 L68 60 L56 60 L48 44 L40 60Z', '#FFE14D', 3))

# ═══════════════════════════════════════ 第二段（sadak2）：小怪
def sheep(frame):
    def one(x, s, ph):
        y0 = 40 + 70 * (1 - s)
        lg = 5 * (1 if ph else -1)
        legs = ''.join(rr(x + dx * s, y0 + 66 * s, 8 * s, 30 * s, 3, '#20232e', 2.5) for dx in (-30 + lg, -14 - lg, 18 + lg, 32 - lg))
        wool = ''.join(circ(round(x + dx * s), round(y0 + dy * s), round(r * s), 'url(#wl)', 3) for dx, dy, r in ((-30, 44, 20), (-8, 34, 22), (18, 36, 22), (36, 48, 18), (0, 56, 26), (-24, 60, 18), (26, 62, 18)))
        head = ell(x - 50 * s, y0 + 46 * s, 16 * s, 12 * s, '#3a3040', 3) + f'<circle cx="{x - 56 * s:.1f}" cy="{y0 + 42 * s:.1f}" r="{2.6 * s:.1f}" fill="#fff"/>' + ell(x - 42 * s, y0 + 36 * s, 8 * s, 4 * s, '#3a3040', 2.5)
        return legs + wool + head
    return shadow(130, 164, 120, 7) + one(176, .8, not frame) + one(100, 1, frame)


def baraat(frame):
    # 迎亲：白马 + 戴头巾的新郎 + 金色伞，侧面朝左
    lg = 8 if frame else -8
    legs = ''.join(rr(x, 176, 12, 64, 4, '#e9edf5', 3.5) for x in (88 + lg, 108 - lg, 186 + lg, 206 - lg))
    horse = (path('M80 150 Q90 120 150 120 Q210 118 226 150 Q230 186 200 188 L100 188 Q74 184 80 150Z', 'url(#hs)', 5)
             + path('M92 140 Q64 110 60 80 Q62 64 74 66 L88 70 Q98 100 112 124Z', '#f2f4f8', 4)
             + path('M58 70 Q50 70 46 84 Q44 96 56 96 L72 90Z', '#f2f4f8', 4) + f'<circle cx="62" cy="80" r="3" fill="{INK}"/>'
             + path('M226 150 Q250 160 246 196', 'none', 6)
             + path('M100 126 Q150 112 210 126 L206 160 Q150 148 104 160Z', '#c8102e', 4)
             + ''.join(circ(x, 160, 5, '#FFC93C', 2) for x in range(112, 206, 14)) + marigold(82, 70, 10, '#FF9F1C'))
    groom = (path('M136 120 Q134 80 150 70 Q168 80 166 120Z', '#FFF4DC', 4) + circ(150, 58, 15, '#c98a5a', 4)
             + path('M132 54 Q150 24 168 54 Q150 46 132 54Z', '#FFC93C', 3.5) + '<path d="M150 30 L154 18" stroke="#E84A7F" stroke-width="4"/>'
             + ''.join(f'<path d="M{x} 60 L{x} 74" stroke="#FFF4DC" stroke-width="2.5"/>' for x in range(138, 164, 5)))
    umb = path('M150 34 L150 4', 'none', 4) + path('M110 14 Q150 -14 190 14 Q150 6 110 14Z', '#FFC93C', 3.5) + ''.join(circ(x, 14, 4, '#E84A7F', 2) for x in range(116, 190, 12))
    return shadow(150, 242, 120, 9) + legs + horse + groom + umb + hi(130, 134, 20, 7, .4)


def drone(frame):
    prop = (lambda x: f'<ellipse cx="{x}" cy="18" rx="{30 if frame else 8}" ry="5" fill="#c9cde0" opacity=".8" stroke="{INK}" stroke-width="2"/>')
    return (prop(30) + prop(130) + '<path d="M30 22 L30 34 M130 22 L130 34" stroke="#1D2B53" stroke-width="5"/>'
            + path('M20 40 L140 40 L120 70 L40 70Z', 'url(#dr)', 4) + circ(80, 60, 14, '#20232e', 3) + circ(80, 60, 7, '#FF4E6A' if frame else '#ff9fb0', 2)
            + rr(56, 70, 48, 18, 4, '#FF9F1C', 3) + '<path d="M60 72 L66 86 M74 72 L80 86 M88 72 L94 86" stroke="#fff" stroke-width="3"/>' + hi(46, 48, 14, 4, .5, 0))


for f in (0, 1):
    save(P2, f'e_sheep_{f}', 260, 170, sheep(f), rgrad('wl', '#ffffff', '#d7dbe8'))
    save(P2, f'e_baraat_{f}', 300, 250, baraat(f), g3('hs', '#f2f4f8'))
    save(P2, f'e_drone_{f}', 160, 100, drone(f), g3('dr', '#5a6080'))
save(P2, 'e_goon2_s', 190, 200, biker2('#1f2a5a', '#2fd0c0', '#20232e', 0, '<path d="M58 70 L92 70 M58 82 L92 82" stroke="#2fd0c0" stroke-width="4"/><path d="M110 92 L150 70" stroke="#ff4fd8" stroke-width="7" stroke-linecap="round"/>', defs_id='gk2', plate_txt='NX'), g3('gk2', '#2a2f4a'))
save(P2, 'e_goon2_l', 190, 200, biker2('#1f2a5a', '#2fd0c0', '#20232e', -20, '<path d="M58 70 L92 70 M58 82 L92 82" stroke="#2fd0c0" stroke-width="4"/><path d="M110 92 L150 74" stroke="#ff4fd8" stroke-width="7" stroke-linecap="round"/>', defs_id='gk2', plate_txt='NX'), g3('gk2', '#2a2f4a'))
save(P2, 'e_goon2_w', 190, 200, biker2('#1f2a5a', '#2fd0c0', '#20232e', 0, '<path d="M58 70 L92 70 M58 82 L92 82" stroke="#2fd0c0" stroke-width="4"/><path d="M112 80 L176 66" stroke="#ff4fd8" stroke-width="8" stroke-linecap="round"/>', defs_id='gk2', plate_txt='NX'), g3('gk2', '#2a2f4a'))

# 第二段陷阱
save(P2, 't_nails', 260, 60, rr(6, 26, 248, 18, 6, '#5a6080', 4) + ''.join(path(f'M{x} 28 L{x + 7} 6 L{x + 14} 28Z', '#c9cde0', 2.5) for x in range(14, 240, 20)) + '<path d="M10 30 L250 30" stroke="#fff" stroke-width="2" opacity=".5"/>')
save(P2, 't_ice', 280, 90, path('M10 50 Q30 12 140 16 Q250 12 270 50 Q250 86 140 82 Q30 86 10 50Z', 'url(#ic)', 4)
     + '<path d="M50 40 L120 30 M150 60 L230 44 M80 64 L130 58" stroke="#fff" stroke-width="5" opacity=".8" stroke-linecap="round"/>' + hi(80, 30, 30, 6, .5, -5),
     '<linearGradient id="ic" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4fbff"/><stop offset=".5" stop-color="#bfe6f7"/><stop offset="1" stop-color="#7fb8e0"/></linearGradient>')
save(P2, 't_drift', 260, 90, path('M8 82 Q30 26 100 30 Q140 8 190 28 Q244 32 252 82Z', 'url(#df)', 4) + hi(90, 34, 34, 8, .6, -5), g3('df', '#eef6fb'))
for f in (0, 1):
    spray = ''.join(f'<path d="M60 70 Q{60 + dx} {20} {60 + dx * 1.6:.0f} {-10 + abs(dx) * .3:.0f}" stroke="{c}" stroke-width="6" fill="none" stroke-linecap="round"/>'
                    for dx, c in zip((-30, -15, 0, 15, 30), ['#FFE14D', '#FF9F1C', '#fff', '#FF9F1C', '#FFE14D'])) if f else ''
    save(P2, f't_cracker_{f}', 120, 110, f'<g transform="translate(0 30)">{spray}</g>' + shadow(60, 104, 40, 6)
         + path('M34 104 L44 60 L76 60 L86 104Z', 'url(#ck)', 4) + '<path d="M38 88 L82 88 M42 74 L78 74" stroke="#FFE14D" stroke-width="5"/>'
         + ell(60, 60, 16, 5, '#FFC93C', 3) + ('<circle cx="60" cy="56" r="14" fill="#fff" opacity=".8"/>' if f else ''), g3('ck', '#c8102e'))
save(P2, 't_laser_0', 400, 140, rr(4, 20, 22, 120, 5, '#20232e', 4) + rr(374, 20, 22, 120, 5, '#20232e', 4) + circ(15, 30, 9, '#5a1030', 3) + circ(385, 30, 9, '#5a1030', 3)
     + '<path d="M26 60 L374 60 M26 90 L374 90" stroke="#ff4fd8" stroke-width="2" stroke-dasharray="8 10" opacity=".5"/>')
save(P2, 't_laser_1', 400, 140, '<rect x="20" y="44" width="360" height="62" fill="#ff4fd8" opacity=".25"/>'
     + ''.join(f'<path d="M26 {y} L374 {y}" stroke="{c}" stroke-width="{w}" stroke-linecap="round"/>' for y, c, w in ((60, '#ff4fd8', 10), (60, '#fff', 4), (90, '#ff4fd8', 10), (90, '#fff', 4)))
     + rr(4, 20, 22, 120, 5, '#20232e', 4) + rr(374, 20, 22, 120, 5, '#20232e', 4) + circ(15, 30, 9, '#ff4fd8', 3) + circ(385, 30, 9, '#ff4fd8', 3))
save(P2, 't_oil2', 240, 80, oil(True))
save(P2, 's_snowball', 100, 100, circ(50, 50, 44, 'url(#sb)', 4) + '<path d="M20 40 Q30 30 40 36 M60 70 Q70 62 78 70" stroke="#bfe6f7" stroke-width="4" fill="none"/>' + hi(34, 30, 12, 7, .7), rgrad('sb', '#ffffff', '#bfe6f7'))
save(P2, 't_rock2', 184, 136, boulder(True), g3('bd', '#8a90ad'))

# 第二段 Boss
def boss_barish(lean):
    # Barish Baba：黄色雨衣 + 背上的蓝水箱（喷水的就是它）
    tank = rr(50, 60, 50, 44, 10, '#4fa8d8', 4) + '<path d="M60 64 Q75 56 90 64" stroke="#fff" stroke-width="4" fill="none" opacity=".7"/>' + path('M100 74 Q124 70 132 54', 'none', 5)
    hood = path('M46 44 Q46 6 75 6 Q104 6 104 44 Q75 34 46 44Z', '#FFC93C', 4)
    return biker2('#FFC93C', '#2f6fd0', None, lean, hood + circ(75, 42, 16, '#c98a5a', 3.5) + tank, defs_id='bj6', plate_txt='BB')


def boss_saaya(lean):
    # Kaala Saaya：黑斗篷、红色护目镜，车身带尖刺
    cape = '<path d="M50 62 Q30 120 20 150 L60 128 Z M100 62 Q120 120 130 150 L90 128Z" fill="#20142e" stroke="#1D2B53" stroke-width="4"/>'
    visor = rr(54, 32, 42, 12, 6, '#FF4E6A', 3) + '<rect x="54" y="32" width="42" height="12" rx="6" fill="#FF4E6A" opacity=".5" transform="scale(1)"/>'
    spikes = ''.join(path(f'M{x} 122 L{x + 6} 110 L{x + 12} 122Z', '#c9cde0', 2) for x in (54, 70, 86))
    return biker2('#2a1a3e', '#3a2a5e', '#20142e', lean, cape + spikes, defs_id='bj7', plate_txt='KS').replace('<path d="M53 44', visor + '<path d="M53 44', 1)


def boss_barf(lean):
    # Barf Begum：白色毛领大衣、冰蓝车、背着雪球袋
    fur = ''.join(circ(x, 62, 8, '#f4fbff', 2.5) for x in range(50, 104, 9))
    bag = rr(16, 98, 40, 34, 10, '#7fb8e0', 3.5) + ''.join(circ(x, 98, 9, '#f4fbff', 2.5) for x in (24, 38, 50))
    return biker2('#7fb8e0', '#4fc3f7', '#f4fbff', lean, fur + bag + '<path d="M60 20 L90 20" stroke="#7FD1F2" stroke-width="5"/>', defs_id='bj8', plate_txt='BG')


def boss_patakha(lean):
    # Patakha Prince：金色 sherwani、后座一箱烟花火箭
    crate = rr(14, 94, 44, 36, 4, '#c8102e', 3.5) + ''.join(path(f'M{x} 94 L{x + 4} 74 L{x + 8} 94Z', c, 2.5) for x, c in ((18, '#FFE14D'), (30, '#7FD1F2'), (42, '#5BBA47')))
    gold = '<path d="M75 62 L75 118" stroke="#FFE14D" stroke-width="4"/>' + ''.join(circ(75, y, 3.5, '#fff', 1.5) for y in (72, 86, 100))
    crown = path('M54 22 L60 6 L68 18 L75 2 L82 18 L90 6 L96 22Z', '#FFE14D', 3)
    return biker2('#d4a017', '#c8102e', '#E84A7F', lean, crate + gold, defs_id='bj9', plate_txt='PP').replace('stroke-width="3" fill="none"/><ellipse', 'stroke-width="3" fill="none"/>' + crown + '<ellipse', 1)


def boss_sultan(lean):
    # Sultan Speed：霓虹喷气摩托，紫披风、王冠头盔，车尾两个推进器
    jets = ''.join(rr(x, 112, 22, 30, 8, '#2fd0c0', 3.5) + f'<path d="M{x + 4} 142 L{x + 11} 172 L{x + 18} 142Z" fill="#ff4fd8" opacity=".85"/>' for x in (36, 92))
    cape = '<path d="M50 62 Q34 110 30 140 L64 124Z M100 62 Q116 110 120 140 L86 124Z" fill="#6a3fb0" stroke="#1D2B53" stroke-width="4"/>'
    crown = path('M52 20 L58 2 L66 14 L75 -2 L84 14 L92 2 L98 20Z', '#FFE14D', 3) + circ(75, 8, 3, '#ff4fd8', 1.5)
    return biker2('#2a1a5e', '#ff4fd8', '#20232e', lean, cape + jets + '<path d="M56 30 L94 30" stroke="#2fd0c0" stroke-width="6"/>', defs_id='bj10', plate_txt='SS').replace(
        'stroke-width="3" fill="none"/><ellipse', 'stroke-width="3" fill="none"/>' + crown + '<ellipse', 1)


for lean, f in ((0, 's'), (-20, 'l')):
    save(P2, f'boss_barish_{f}', 150, 200, boss_barish(lean), g3('bj6', '#FFC93C'))
    save(P2, f'boss_saaya_{f}', 150, 200, boss_saaya(lean), g3('bj7', '#3a2a5e'))
    save(P2, f'boss_barf_{f}', 150, 200, boss_barf(lean), g3('bj8', '#bfe6f7'))
    save(P2, f'boss_patakha_{f}', 150, 200, boss_patakha(lean), g3('bj9', '#e8b830'))
    save(P2, f'boss_sultan_{f}', 150, 200, boss_sultan(lean), g3('bj10', '#4a2a8e'))

# ═══════════════════════════════════════ 第二段路边景物
def banana():
    lv = ''.join(path(f'M100 80 Q{100 + math.cos(a) * 60:.0f} {50 + math.sin(a) * 30:.0f} {100 + math.cos(a) * 100:.0f} {90 + math.sin(a) * 40:.0f} Q{100 + math.cos(a) * 50:.0f} {84 + math.sin(a) * 20:.0f} 100 80Z', c, 4)
                 + f'<path d="M100 80 L{100 + math.cos(a) * 92:.0f} {88 + math.sin(a) * 38:.0f}" stroke="{shade(c, -.3)}" stroke-width="2.5"/>'
                 for a, c in [(3.3, '#3f9a3a'), (-.2, '#3f9a3a'), (2.6, '#5bb84a'), (.5, '#5bb84a'), (4.3, '#7bcc5a'), (5.1, '#7bcc5a')])
    return shadow(100, 316, 40, 8) + path('M88 316 Q96 200 92 84 L110 84 Q112 200 114 316Z', '#9ab85a', 5) + lv + ''.join(ell(x, 106, 7, 12, '#FFE14D', 2.5) for x in (90, 104))


def stall():
    tarp = path('M10 70 L210 50 L430 70 L420 96 L20 96Z', '#2f6fd0', 5) + '<path d="M20 96 Q60 106 100 96 Q140 106 180 96 Q220 106 260 96 Q300 106 340 96 Q380 106 420 96" stroke="#1D2B53" stroke-width="4" fill="none"/>'
    return (shadow(220, 276, 210, 9) + rr(30, 90, 10, 186, 3, '#7a5a3c', 4) + rr(400, 90, 10, 186, 3, '#7a5a3c', 4) + tarp
            + rr(60, 180, 320, 70, 6, '#b5803c', 5)
            + ''.join(rr(x, 150, 26, 30, 6, '#e9edf5', 3) + '<path d="M{0} 146 q4 -10 0 -18" stroke="#fff" stroke-width="3" fill="none" opacity=".8"/>'.format(x + 13) for x in (90, 130, 170))
            + rr(240, 130, 60, 50, 8, '#c9cde0', 4) + txt(220, 236, 'CUTTING CHAI', 30, '#FFE14D', 6))


def pine(snow=True):
    tiers = ''.join(path(f'M{100 - w} {y} L100 {y - 90} L{100 + w} {y}Z', '#2f7a50', 5) + (path(f'M{100 - w * .6:.0f} {y - 36} L100 {y - 90} L{100 + w * .6:.0f} {y - 36} Q100 {y - 50} {100 - w * .6:.0f} {y - 36}Z', '#f4fbff', 3) if snow else '')
                    for y, w in ((290, 90), (220, 74), (150, 56)))
    return shadow(100, 330, 70, 8) + rr(88, 280, 24, 50, 4, '#7a5a3c', 4) + tiers


def snowrock():
    return boulder(True)


def flags():
    cols = ['#4f7fff', '#fff', '#c8102e', '#5BBA47', '#FFC93C']
    fl = ''.join(path(f'M{20 + i * 22} {60 + i * 8} L{40 + i * 22} {62 + i * 8} L{38 + i * 22} {88 + i * 8} L{18 + i * 22} {86 + i * 8}Z', cols[i % 5], 2.5) for i in range(10))
    return shadow(14, 356, 16, 4) + rr(6, 30, 12, 326, 3, '#7a5a3c', 4) + '<path d="M12 56 Q120 70 240 120" stroke="#1D2B53" stroke-width="2.5" fill="none"/>' + fl


def diyapost():
    diyas = ''.join(path(f'M{x - 14} {y} Q{x} {y + 14} {x + 14} {y}Z', '#c2571a', 3) + f'<path d="M{x} {y - 2} Q{x - 6} {y - 14} {x} {y - 22} Q{x + 6} {y - 14} {x} {y - 2}Z" fill="#FFE14D"/><circle cx="{x}" cy="{y - 10}" r="16" fill="#FFE58A" opacity=".35"/>'
                    for x, y in ((30, 60), (90, 60), (60, 34)))
    return shadow(60, 356, 18, 5) + rr(54, 70, 12, 286, 3, '#d4a017', 4) + rr(16, 62, 88, 10, 4, '#d4a017', 3.5) + diyas + marigold(60, 100, 10) + marigold(60, 140, 10)


def lithouse(i):
    col = ['#f2c9a0', '#e6b3c4'][i]
    wins = ''.join(rr(x, y, 44, 50, 4, '#FFE58A', 3.5) for y in (90, 190, 290) for x in (52, 130, 208, 286))
    bulbs = ''.join(f'<circle cx="{x}" cy="{70 + 24 * math.sin(x / 30):.0f}" r="6" fill="{c}"/>' for x, c in zip(range(30, 380, 18), ['#FFE14D', '#E84A7F', '#7FD1F2', '#5BBA47'] * 6))
    torans = ''.join(path(f'M{x} 40 L{x + 10} 60 L{x + 20} 40Z', c, 2) for x, c in zip(range(24, 380, 22), ['#FF9F1C', '#5BBA47'] * 9))
    return (shadow(200, 500, 190, 9) + rr(20, 40, 360, 460, 6, shade(col, -.25), 6) + wins + torans + bulbs
            + ''.join(f'<path d="M{x} 74 L{x} {74 + 300}" stroke="#FFE14D" stroke-width="2" stroke-dasharray="3 10"/>' for x in (36, 364))
            + rr(150, 400, 100, 100, 6, '#7a4a28', 4) + marigold(200, 396, 14))


def lantern():
    star = ''.join(f'{"M" if k == 0 else "L"}{60 + math.cos(k * math.pi / 5 - math.pi / 2) * (40 if k % 2 == 0 else 18):.0f} {80 + math.sin(k * math.pi / 5 - math.pi / 2) * (40 if k % 2 == 0 else 18):.0f} ' for k in range(10)) + 'Z'
    return (shadow(14, 356, 16, 4) + rr(8, 30, 12, 326, 3, '#5a6080', 4) + '<path d="M14 40 L60 40 L60 44" stroke="#1D2B53" stroke-width="3" fill="none"/>'
            + '<circle cx="60" cy="80" r="50" fill="#FFE58A" opacity=".3"/>' + path(star, '#FF9F1C', 4) + ''.join(f'<path d="M{x} 120 L{x} 150" stroke="#E84A7F" stroke-width="3"/>' for x in (50, 60, 70)))


def neonsign(i):
    t, c = [('NITRO', '#ff4fd8'), ('SunQQ', '#2fd0c0')][i]
    return (shadow(180, 396, 70, 7) + rr(168, 200, 24, 196, 3, '#2a2f4a', 4) + rr(8, 8, 344, 200, 14, '#141a3a', 6)
            + rr(22, 22, 316, 172, 10, 'none', 4, f'stroke="{c}"') + f'<text x="180" y="130" font-family="Baloo 2" font-weight="800" font-size="84" text-anchor="middle" fill="none" stroke="{c}" stroke-width="12" opacity=".4">{t}</text>'
            + f'<text x="180" y="130" font-family="Baloo 2" font-weight="800" font-size="84" text-anchor="middle" fill="#fff" stroke="{c}" stroke-width="4">{t}</text>')


def neonlamp():
    return (shadow(96, 356, 18, 5) + '<circle cx="34" cy="30" r="34" fill="#2fd0c0" opacity=".3"/>' + rr(90, 40, 10, 316, 3, '#2a2f4a', 4)
            + '<path d="M95 44 Q90 20 50 26" stroke="#1D2B53" stroke-width="9" fill="none"/><path d="M95 44 Q90 20 50 26" stroke="#ff4fd8" stroke-width="4" fill="none"/>' + rr(18, 22, 40, 14, 6, '#bff8f0', 3.5))


def tower(i):
    c = ['#2a3a8e', '#3a2a7e'][i]
    edge = ['#2fd0c0', '#ff4fd8'][i]
    wins = ''.join(f'<rect x="{x}" y="{y}" width="26" height="14" fill="{edge if (x * y) % 7 < 2 else "#9fb6ff"}" opacity="{.9 if (x * y) % 7 < 2 else .35}"/>' for y in range(60, 480, 26) for x in range(44, 360, 38))
    return shadow(200, 500, 190, 9) + rr(30, 30, 340, 470, 6, c, 6) + wins + f'<path d="M30 30 L30 500 M370 30 L370 500" stroke="{edge}" stroke-width="6"/>' + rr(150, 0, 100, 36, 4, '#20232e', 4) + circ(200, 8, 8, '#ff4e6a', 3)


for name, w, h, body in [('banana', 200, 320, banana()), ('stall', 440, 286, stall()), ('pine', 200, 334, pine()), ('snowrock', 184, 136, snowrock()),
                         ('flags', 250, 362, flags()), ('diyapost', 120, 362, diyapost()), ('lantern', 120, 362, lantern()), ('neonlamp', 120, 362, neonlamp())]:
    save(P2, f's_{name}', w, h, body, g3('bd', '#8a90ad'))
for i in range(2):
    save(P2, f's_lithouse_{i}', 400, 510, lithouse(i))
    save(P2, f's_neonsign_{i}', 360, 404, neonsign(i))
    save(P2, f's_tower_{i}', 400, 510, tower(i))

# 天气粒子
save(P2, 'w_rain', 12, 90, '<rect x="4" y="0" width="4" height="90" rx="2" fill="url(#rn)"/>',
     '<linearGradient id="rn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfefff" stop-opacity="0"/><stop offset="1" stop-color="#cfefff" stop-opacity=".9"/></linearGradient>')
save(P2, 'w_snow', 28, 28, '<circle cx="14" cy="14" r="10" fill="#fff" opacity=".9"/><circle cx="14" cy="14" r="13" fill="#fff" opacity=".3"/>')
save(P2, 'w_spark', 20, 20, '<circle cx="10" cy="10" r="8" fill="#fff"/>')

# ═══════════════════════════════════════ 第二段远景（1440×560，左右无缝）
def rainclouds(r):
    return clouds(r, 9, '#6a7a96', .9, 260) + clouds(r, 6, '#8a98b2', .8, 200)


BG2 = {
    'monsoon': ('#4a5a7a', '#a8b8c8', lambda r: rainclouds(r) + ridge(r, 470, 140, '#5a7a6a', 3, .8) + ridge(r, 520, 80, '#3f7a54', 5)
                + ''.join(f'<path d="M{r.uniform(0, BW):.0f} {r.uniform(0, 400):.0f} l-8 34" stroke="#dfefff" stroke-width="2" opacity=".5"/>' for _ in range(160))),
    'snow': ('#8ac6ee', '#eef8ff', lambda r: clouds(r, 4) + ridge(r, 400, 260, '#c8d8ee', 2, .9)
             + ridge(r, 470, 170, '#8aa6c8', 3) + ridge(r, 530, 80, '#4f7a6a', 5)),
    'diwali': ('#1a1446', '#5a3a8a', lambda r: ''.join(f'<circle cx="{r.uniform(0, BW):.0f}" cy="{r.uniform(0, 380):.0f}" r="{r.uniform(1, 2.4):.1f}" fill="#fff" opacity="{r.uniform(.3, .8):.2f}"/>' for _ in range(90))
               + ''.join(''.join(f'<path d="M{cx} {cy} L{cx + math.cos(a) * 46:.0f} {cy + math.sin(a) * 46:.0f}" stroke="{col}" stroke-width="3" opacity=".85" stroke-linecap="round"/>' for a in [k * math.pi / 8 for k in range(16)])
                         for cx, cy, col in ((260, 140, '#FFE14D'), (760, 90, '#ff4fd8'), (1180, 160, '#7FD1F2')))
               + f'<g opacity=".75">{skyline(r, "#3a2060", True, 90, 250)}</g>' + skyline(r, '#24124a', True, 50, 150)
               + ''.join(f'<circle cx="{x}" cy="{BH - 160 + 14 * math.sin(x / 40):.0f}" r="3.5" fill="{c}"/>' for x, c in zip(range(0, BW, 16), ['#FFE14D', '#FF9F1C', '#E84A7F'] * 40))),
    'neon': ('#0a0a2e', '#3a1a6e', lambda r: ''.join(f'<circle cx="{r.uniform(0, BW):.0f}" cy="{r.uniform(0, 300):.0f}" r="{r.uniform(1, 2):.1f}" fill="#fff" opacity="{r.uniform(.2, .7):.2f}"/>' for _ in range(70))
             + '<circle cx="980" cy="200" r="90" fill="#ff4fd8" opacity=".35"/><circle cx="980" cy="200" r="60" fill="#ff7fe8" opacity=".6"/>'
             + ''.join(f'<path d="M0 {y} L{BW} {y}" stroke="#ff4fd8" stroke-width="2" opacity="{.15 + k * .08:.2f}"/>' for k, y in enumerate(range(380, 560, 30)))
             + f'<g opacity=".8">{skyline(r, "#1a2a6e", True, 100, 300)}</g>' + skyline(r, '#0e1440', True, 60, 180)),
}
for i, (name, (top, bot, fn)) in enumerate(BG2.items()):
    save('sadak_bg2', f'bg_{name}', BW, BH, f'<rect width="{BW}" height="{BH}" fill="url(#q{i})"/>' + fn(random.Random(80 + i)), grad(f'q{i}', top, bot))

# 首次加载只带第一章要用的（投流游戏要秒开）；第 2–5 章的东西挪到 sadakx，开局后在后台下载
CORE = {'pk_chai', 'pk_helmet', 'pk_glow', 't_pothole', 't_breaker', 't_warn', 't_shadow', 'e_goat_0', 'e_goat_1',
        'boss_toofan_s', 'boss_toofan_l', 's_hay', 'fx_bolt', 'fx_cracker', 'fx_boom', 'fx_drop', 'fx_star', 'ic_ram'}
os.makedirs(f'{out}/sadakx', exist_ok=True)
for it in items[N0:]:
    if it['pack'] == P1 and it['name'] not in CORE:
        os.rename(f"{out}/{P1}/{it['name']}.svg", f"{out}/sadakx/{it['name']}.svg")
        it['pack'] = 'sadakx'
json.dump(items, open(f'{out}/manifest.json', 'w'), indent=1)
print(len(items), 'sprites (with art2)')
