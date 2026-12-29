"""Bazaar Jodi 竖屏背景 720×1280：四种氛围（白天/黄昏/夜市/节庆）。
层次：天空 → 远景楼房（低饱和、偏蓝紫、模糊）→ 中景摊位与遮阳棚 → 舞台（花纹地毯铺在木台上，牌堆放这里）
→ 近景（彩旗、花环从边缘垂下、角落的筐和货）→ 四角压暗。
画面布局（和游戏对齐）：0–230 顶部 HUD/挂牌，240–1000 牌堆舞台，1010–1280 货槽与道具栏。
"""
from props import *

W, H = 720, 1280
STAGE = (24, 236, 672, 770)   # x, y, w, h

MOODS = {
    'day': dict(sky=['#7FCFF5', '#BDE8FA', '#FFF1CC'], far='#9FB6D8', far2='#B8C8E4', haze='#E8F2FA', sun=('#FFF6C0', 600, 70, 44),
                wall=['#F2C98A', '#E8A87A', '#F7DDA0', '#D99A7A'], awn=['#E0222E', '#FFF4DC', '#1FA398', '#FFC93C'], rug='#9A1A2A', rug2='#C8302E',
                border='#FFC93C', ground='#D9B07A', ground2='#C89A62', light=0, shade=.0, tint=None),
    'dusk': dict(sky=['#3A2E7A', '#C2508A', '#FF9A5A', '#FFD08A'], far='#6A4A8A', far2='#8A5A9A', haze='#F7A07A', sun=('#FFD07A', 470, 180, 70),
                 wall=['#D98A6A', '#B86A6A', '#E8A07A', '#A8607A'], awn=['#E84A7F', '#FFE0B0', '#7B4FC9', '#FF9F1C'], rug='#14606A', rug2='#1F8A8A',
                 border='#FFC93C', ground='#B88068', ground2='#9A6458', light=.4, shade=.18, tint='#5A2A6E'),
    'night': dict(sky=['#0A1030', '#1A1E58', '#3A2A6E'], far='#2A2A5E', far2='#3A3470', haze='#4A3A7A', sun=('#F4F0D8', 580, 60, 26),
                  wall=['#5A4A7A', '#4A3E6E', '#6A5486', '#3E3462'], awn=['#B0184A', '#C8B890', '#146A6A', '#C8901A'], rug='#1E2A6E', rug2='#2E3F9C',
                  border='#FFC93C', ground='#4A4060', ground2='#3A3250', light=1, shade=.42, tint='#141040'),
    'fest': dict(sky=['#FF9FBF', '#FFC8C0', '#FFE8B0'], far='#C890B8', far2='#E0A8C0', haze='#FFE0E0', sun=('#FFF6C0', 130, 80, 38),
                 wall=['#FFB07A', '#F78AAA', '#FFD06A', '#C890E0'], awn=['#FF9F1C', '#FFF4DC', '#E84A7F', '#5BBA47'], rug='#8E1A6A', rug2='#C2308A',
                 border='#FFC93C', ground='#E8B88A', ground2='#D89A7A', light=.5, shade=.0, tint=None),
    # 第二章：夜晚庙会（51–100 关）。mela 紫夜 + 摩天轮；mela2 更深的午夜 + 烟花
    'mela': dict(sky=['#140A3A', '#3A1A6E', '#7A2E8A', '#C2508A'], far='#3A2466', far2='#4A2E78', haze='#9A4A9A', sun=('#FFF4D0', 120, 70, 24),
                 wall=['#6A3A8A', '#5A2E7A', '#7A4A9A', '#4A2E6E'], awn=['#E0103A', '#FFE0B0', '#1FA398', '#FFC93C'], rug='#4A1060', rug2='#7A1A8A',
                 border='#FFC93C', ground='#4A2E5E', ground2='#3A2450', light=1, shade=.3, tint='#2A0E4A'),
    'mela2': dict(sky=['#060824', '#141A50', '#2A2070', '#4A2A7A'], far='#1E1E50', far2='#2A2860', haze='#5A3A8A', sun=('#F4F0D8', 600, 60, 22),
                  wall=['#3E3A7A', '#34306A', '#4A4486', '#2A2660'], awn=['#FF4A9A', '#C8E0FF', '#7B4FC9', '#FFC93C'], rug='#10205E', rug2='#1E3A8A',
                  border='#FFC93C', ground='#2E2E58', ground2='#24244A', light=1, shade=.36, tint='#0A0A36'),
}


def lin(id_, stops, vertical=True):
    pts = ''.join(f'<stop offset="{i / (len(stops) - 1):.2f}" stop-color="{c}"/>' for i, c in enumerate(stops))
    xy = 'x1="0" y1="0" x2="0" y2="1"' if vertical else 'x1="0" y1="0" x2="1" y2="0"'
    return f'<linearGradient id="{id_}" {xy}>{pts}</linearGradient>'


def far_city(rnd, m):
    """远景：低饱和楼房剪影（平顶带女儿墙、小亭子、凸窗、水塔、晾衣绳）。"""
    s = ''
    x = -20
    while x < W + 20:
        w = rnd.randint(70, 130); h = rnd.randint(60, 130)
        y = 200 - h
        c = rnd.choice([m['far'], m['far2']])
        s += f'<rect x="{x}" y="{y}" width="{w}" height="{h + 40}" fill="{c}"/>'
        s += ''.join(f'<rect x="{x + k}" y="{y - 8}" width="8" height="8" fill="{c}"/>' for k in range(2, w - 6, 14))
        if rnd.random() < .35:  # 屋顶小亭
            cx = x + w / 2
            s += f'<rect x="{cx - 16}" y="{y - 30}" width="32" height="30" fill="{c}"/><path d="M{cx - 22} {y - 28} Q{cx} {y - 56} {cx + 22} {y - 28}Z" fill="{c}"/>'
        elif rnd.random() < .4:  # 水塔
            s += f'<rect x="{x + 12}" y="{y - 26}" width="22" height="22" rx="3" fill="{c}"/>'
        for r in range(2):
            for k in range(max(1, w // 40)):
                wx = x + 12 + k * 38; wy = y + 24 + r * 60
                if wx + 20 > x + w: continue
                lit = m['light'] and rnd.random() < .55
                wc = '#FFD86A' if lit else dark(c, .18)
                s += f'<path d="M{wx} {wy + 30} L{wx} {wy + 10} Q{wx + 11} {wy - 4} {wx + 22} {wy + 10} L{wx + 22} {wy + 30}Z" fill="{wc}" opacity="{.95 if lit else .8}"/>'
        x += w + rnd.randint(-10, 6)
    # 晾衣绳
    s += f'<path d="M380 120 Q460 136 540 120" stroke="{dark(m["far"], .2)}" stroke-width="2" fill="none"/>'
    s += ''.join(f'<rect x="{x}" y="{125 + (x % 3) * 2}" width="14" height="18" fill="{c}" opacity=".7"/>' for x, c in [(410, '#E84A7F'), (450, '#FFC93C'), (490, '#1FA398')])
    return f'<g filter="url(#farblur)">{s}</g><rect x="0" y="100" width="{W}" height="140" fill="url(#haze)"/>'


def awning(x, y, w, cols, n=None, drop=46):
    n = n or max(3, int(w // 34))
    sw = w / n
    s = f'<rect x="{x - 4}" y="{y - 10}" width="{w + 8}" height="14" rx="5" fill="#7A4A22" stroke="{INK}" stroke-width="3"/>'
    for i in range(n):
        c = cols[i % 2]
        xx = x + i * sw
        s += (f'<path d="M{xx:.1f} {y} L{xx + sw:.1f} {y} L{xx + sw:.1f} {y + drop} Q{xx + sw / 2:.1f} {y + drop + 16} {xx:.1f} {y + drop}Z" fill="{c}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>')
    s += f'<rect x="{x}" y="{y}" width="{w}" height="{drop}" fill="url(#awsh)"/>'
    return s


def stall(rnd, x, y, w, m, cols):
    """中景摊位：柱子 + 遮阳棚 + 台面上一排货（彩色小堆/筐/罐）。"""
    s = (f'<rect x="{x + 6}" y="{y}" width="10" height="150" fill="#6E3A1C" stroke="{INK}" stroke-width="2.5"/>'
         f'<rect x="{x + w - 16}" y="{y}" width="10" height="150" fill="#6E3A1C" stroke="{INK}" stroke-width="2.5"/>')
    s += f'<rect x="{x}" y="{y + 18}" width="{w}" height="120" fill="{dark(rnd.choice(m["wall"]), .35)}" opacity=".85"/>'
    # 架子上的货
    for k in range(int(w // 30)):
        gx = x + 12 + k * 30; gy = y + 40
        c = rnd.choice(['#E0222E', '#FFC21A', '#FF8A1A', '#5BBA47', '#E84A7F', '#7FD1F2', '#B08CFF', '#F6E7C8'])
        kind = rnd.random()
        if kind < .4:
            s += f'<path d="M{gx - 12} {gy + 30} Q{gx} {gy} {gx + 12} {gy + 30}Z" fill="{c}" stroke="{INK}" stroke-width="2"/><ellipse cx="{gx - 3}" cy="{gy + 14}" rx="3" ry="5" fill="#fff" opacity=".35"/>'
        elif kind < .7:
            s += f'<rect x="{gx - 11}" y="{gy + 6}" width="22" height="24" rx="6" fill="{c}" stroke="{INK}" stroke-width="2"/><rect x="{gx - 8}" y="{gy}" width="16" height="7" rx="2" fill="#8E5428" stroke="{INK}" stroke-width="1.5"/>'
        else:
            s += f'<circle cx="{gx}" cy="{gy + 20}" r="11" fill="{c}" stroke="{INK}" stroke-width="2"/><circle cx="{gx - 4}" cy="{gy + 16}" r="3" fill="#fff" opacity=".5"/>'
    s += f'<rect x="{x - 4}" y="{y + 70}" width="{w + 8}" height="14" rx="4" fill="#9A5A2A" stroke="{INK}" stroke-width="3"/>'
    s += awning(x - 6, y + 6, w + 12, cols, drop=30)
    return s


def garland_v(x, y0, y1, seed=1, cols=('#FF8A1A', '#FFC21A')):
    """竖挂的万寿菊花串（近景，压在边缘）。"""
    rnd = random.Random(seed)
    s = f'<path d="M{x} {y0} L{x} {y1}" stroke="#3E8E33" stroke-width="3"/>'
    for i, y in enumerate(range(y0 + 8, y1, 15)):
        c = cols[i % len(cols)]
        xx = x + rnd.uniform(-1.5, 1.5)
        s += (f'<circle cx="{xx:.1f}" cy="{y}" r="10" fill="{c}" stroke="{INK}" stroke-width="2.2"/>'
              f'<circle cx="{xx:.1f}" cy="{y}" r="5" fill="{dark(c, .25)}" opacity=".6"/>'
              f'<circle cx="{xx - 3:.1f}" cy="{y - 4}" r="2.5" fill="#fff" opacity=".5"/>')
    s += f'<path d="M{x - 8} {y1 + 4} L{x} {y1 + 22} L{x + 8} {y1 + 4}Z" fill="#3E9C4A" stroke="{INK}" stroke-width="2"/>'
    return s


def garland_h(x0, x1, y, sag, seed=2):
    rnd = random.Random(seed)
    s = ''
    n = int((x1 - x0) / 16)
    for i in range(n + 1):
        t = i / n
        x = x0 + (x1 - x0) * t
        yy = y + sag * 4 * t * (1 - t)
        c = '#FF8A1A' if i % 3 else '#FFC21A'
        s += f'<circle cx="{x:.1f}" cy="{yy:.1f}" r="9" fill="{c}" stroke="{INK}" stroke-width="2"/><circle cx="{x - 2.5:.1f}" cy="{yy - 3:.1f}" r="2.2" fill="#fff" opacity=".5"/>'
    return s


def bunting(y, sag, cols, size=30, x0=-10, x1=W + 10):
    s = f'<path d="M{x0} {y} Q{(x0 + x1) / 2} {y + sag * 2} {x1} {y}" stroke="{INK}" stroke-width="3" fill="none"/>'
    n = int((x1 - x0) / (size + 6))
    for i in range(n):
        t = (i + .5) / n
        x = x0 + (x1 - x0) * t
        yy = y + sag * 4 * t * (1 - t)
        c = cols[i % len(cols)]
        s += (f'<path d="M{x - size / 2:.1f} {yy:.1f} L{x + size / 2:.1f} {yy:.1f} L{x:.1f} {yy + size * 1.2:.1f}Z" fill="{c}" stroke="{INK}" stroke-width="2.4" stroke-linejoin="round"/>'
              f'<path d="M{x - size / 4:.1f} {yy + 3:.1f} L{x:.1f} {yy + size * .8:.1f}" stroke="#fff" stroke-width="2" opacity=".35"/>')
    return s


def lantern(x, y, c, glow=False):
    s = f'<path d="M{x} {y - 30} L{x} {y - 12}" stroke="{INK}" stroke-width="2"/>'
    if glow:
        s += f'<circle cx="{x}" cy="{y + 8}" r="40" fill="{c}" opacity=".35" filter="url(#glowbig)"/>'
    s += (f'<rect x="{x - 14}" y="{y - 14}" width="28" height="6" rx="2" fill="#C8901A" stroke="{INK}" stroke-width="2"/>'
          f'<path d="M{x - 14} {y - 8} Q{x - 24} {y + 8} {x - 14} {y + 24} L{x + 14} {y + 24} Q{x + 24} {y + 8} {x + 14} {y - 8}Z" fill="{c}" stroke="{INK}" stroke-width="2.4"/>'
          f'<path d="M{x - 6} {y - 6} Q{x - 10} {y + 8} {x - 6} {y + 22}" stroke="#fff" stroke-width="2" fill="none" opacity=".5"/>'
          f'<rect x="{x - 14}" y="{y + 24}" width="28" height="5" rx="2" fill="#C8901A" stroke="{INK}" stroke-width="2"/>'
          f'<path d="M{x} {y + 29} L{x} {y + 42}" stroke="#E0222E" stroke-width="3"/>')
    return s


def string_lights(x0, x1, y, sag, cols, glow):
    s = f'<path d="M{x0} {y} Q{(x0 + x1) / 2} {y + sag * 2} {x1} {y}" stroke="#2A2230" stroke-width="2" fill="none"/>'
    n = int((x1 - x0) / 28)
    for i in range(n):
        t = (i + .5) / n
        x = x0 + (x1 - x0) * t
        yy = y + sag * 4 * t * (1 - t) + 4
        c = cols[i % len(cols)]
        if glow:
            s += f'<circle cx="{x:.1f}" cy="{yy + 4:.1f}" r="14" fill="{c}" opacity=".45" filter="url(#glowsm)"/>'
        s += f'<ellipse cx="{x:.1f}" cy="{yy + 4:.1f}" rx="4" ry="6" fill="{c}" stroke="#2A2230" stroke-width="1.2"/><circle cx="{x - 1:.1f}" cy="{yy + 2:.1f}" r="1.5" fill="#fff" opacity=".8"/>'
    return s


def rug(m):
    x, y, w, h = STAGE
    rnd = random.Random(4)
    s = ''
    # 木台（takht）：在地毯下面露出厚边和脚
    s += f'<rect x="{x - 6}" y="{y + 18}" width="{w + 12}" height="{h}" rx="30" fill="#5A2A14" stroke="{INK}" stroke-width="5"/>'
    s += f'<rect x="{x - 6}" y="{y + h - 6}" width="{w + 12}" height="24" rx="12" fill="url(#takht)" stroke="{INK}" stroke-width="5"/>'
    s += ''.join(f'<rect x="{px}" y="{y + h + 14}" width="26" height="30" rx="6" fill="#6E3A1C" stroke="{INK}" stroke-width="4"/>' for px in (x + 30, x + w - 56))
    # 地毯
    s += f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="26" fill="{m["rug"]}" stroke="{INK}" stroke-width="5"/>'
    inner = (x + 34, y + 34, w - 68, h - 68)
    pat = ''
    # 边框带：木刻印花（小花 + 菱形）
    for k in range(int(w // 28)):
        px = x + 20 + k * 28
        for py in (y + 17, y + h - 17):
            pat += f'<path d="M{px} {py - 7} L{px + 7} {py} L{px} {py + 7} L{px - 7} {py}Z" fill="{m["border"]}" opacity=".9"/><circle cx="{px + 14}" cy="{py}" r="2.4" fill="#FFF4DC" opacity=".85"/>'
    for k in range(int(h // 28)):
        py = y + 30 + k * 28
        for px in (x + 17, x + w - 17):
            pat += f'<path d="M{px - 7} {py} L{px} {py - 7} L{px + 7} {py} L{px} {py + 7}Z" fill="{m["border"]}" opacity=".9"/><circle cx="{px}" cy="{py + 14}" r="2.4" fill="#FFF4DC" opacity=".85"/>'
    s += pat
    s += f'<rect x="{inner[0] - 6}" y="{inner[1] - 6}" width="{inner[2] + 12}" height="{inner[3] + 12}" rx="18" fill="none" stroke="{m["border"]}" stroke-width="4"/>'
    s += f'<rect x="{inner[0]}" y="{inner[1]}" width="{inner[2]}" height="{inner[3]}" rx="14" fill="url(#rugin)"/>'
    # 中间底纹：低对比的 mehndi 花（牌会压在上面，只做氛围）
    mot = ''
    for gx in range(inner[0] + 40, inner[0] + inner[2], 90):
        for gy in range(inner[1] + 40, inner[1] + inner[3], 90):
            ox = 45 if ((gy - inner[1]) // 90) % 2 else 0
            cx, cy = gx + ox, gy
            if cx > inner[0] + inner[2] - 20: continue
            mot += ''.join(f'<ellipse cx="{cx + math.cos(a) * 12:.1f}" cy="{cy + math.sin(a) * 12:.1f}" rx="9" ry="4" transform="rotate({math.degrees(a):.0f} {cx + math.cos(a) * 12:.1f} {cy + math.sin(a) * 12:.1f})" fill="{m["rug2"]}"/>' for a in [i * math.pi / 4 for i in range(8)])
            mot += f'<circle cx="{cx}" cy="{cy}" r="5" fill="{m["border"]}" opacity=".5"/>'
    s += f'<g opacity=".55">{mot}</g>'
    # 中心大圆花（rangoli 风格，淡）
    cx, cy = x + w / 2, y + h / 2
    big = ''.join(f'<path d="M{cx} {cy} Q{cx + math.cos(a - .2) * 150:.0f} {cy + math.sin(a - .2) * 150:.0f} {cx + math.cos(a) * 230:.0f} {cy + math.sin(a) * 230:.0f} Q{cx + math.cos(a + .2) * 150:.0f} {cy + math.sin(a + .2) * 150:.0f} {cx} {cy}Z" fill="none" stroke="{m["border"]}" stroke-width="2.5"/>' for a in [i * math.pi / 8 for i in range(16)])
    big += f'<circle cx="{cx}" cy="{cy}" r="230" fill="none" stroke="{m["border"]}" stroke-width="2" stroke-dasharray="4 8"/><circle cx="{cx}" cy="{cy}" r="120" fill="none" stroke="{m["border"]}" stroke-width="2"/>'
    s += f'<g opacity=".18">{big}</g>'
    # 地毯光泽 + 流苏
    s += f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="26" fill="url(#rugsh)"/>'
    s += ''.join(f'<path d="M{px} {y + h} L{px} {y + h + 12}" stroke="{m["border"]}" stroke-width="3" stroke-linecap="round"/>' for px in range(x + 30, x + w - 24, 10))
    return s


def ground(m, rnd):
    s = f'<rect x="0" y="960" width="{W}" height="{H - 960}" fill="{m["ground"]}"/>'
    for r, y in enumerate(range(960, H, 38)):
        off = (r % 2) * 40
        for x in range(-off, W, 80):
            c = mix(m['ground'], m['ground2'], rnd.uniform(0, 1))
            s += f'<rect x="{x + 3}" y="{y + 3}" width="74" height="32" rx="8" fill="{c}" stroke="{dark(m["ground2"], .25)}" stroke-width="2"/>'
            s += f'<path d="M{x + 10} {y + 9} L{x + 40} {y + 9}" stroke="#fff" stroke-width="2" opacity=".25" stroke-linecap="round"/>'
    return s


def fg_corner(rnd, side, m):
    """近景角落：藤编筐装着一堆货（万寿菊/辣椒/柠檬），只露一部分，压在画面边缘。"""
    x = -40 if side == 'l' else W - 130
    c1, c2 = (('#FF8A1A', '#FFC21A') if side == 'l' else ('#E0222E', '#5BBA47'))
    s = ''
    for k in range(9):
        px = x + 20 + k * 15; py = 1148 - math.sin(k / 8 * math.pi) * 26
        c = c1 if k % 2 else c2
        s += f'<circle cx="{px:.0f}" cy="{py:.0f}" r="15" fill="{c}" stroke="{INK}" stroke-width="2.5"/><circle cx="{px - 5:.0f}" cy="{py - 5:.0f}" r="4" fill="#fff" opacity=".45"/>'
    s += f'<path d="M{x} 1150 Q{x + 85} 1172 {x + 170} 1150 L{x + 160} 1290 L{x + 10} 1290Z" fill="#C88A4A" stroke="{INK}" stroke-width="4"/>'
    for r, y in enumerate(range(1166, 1290, 12)):
        for px in range(x, x + 170, 18):
            ox = 9 if r % 2 else 0
            s += f'<path d="M{px + ox} {y} q9 -6 18 0" stroke="#7A4418" stroke-width="2.4" fill="none"/>'
    s += f'<path d="M{x} 1150 Q{x + 85} 1172 {x + 170} 1150" stroke="#9A6430" stroke-width="10" fill="none" stroke-linecap="round"/>'
    s += f'<path d="M{x + 8} 1149 Q{x + 85} 1168 {x + 162} 1149" stroke="#FFE0A8" stroke-width="2" fill="none" opacity=".6"/>'
    return s


def ferris(cx, cy, r, alt=False):
    """庙会摩天轮（远景，亮着灯）：轮圈 + 辐条 + 小吊厢 + 三角支架。"""
    out = f'<g opacity=".92">'
    out += f'<circle cx="{cx}" cy="{cy}" r="{r * 1.25}" fill="#FF9AF8" opacity=".14" filter="url(#glowbig)"/>'
    out += f'<path d="M{cx - r * .7} {cy + r * 1.6} L{cx} {cy} L{cx + r * .7} {cy + r * 1.6}" stroke="#1D1440" stroke-width="10" fill="none"/>'
    out += f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="#2A1E5A" stroke-width="9"/>'
    out += f'<circle cx="{cx}" cy="{cy}" r="{r * .55}" fill="none" stroke="#2A1E5A" stroke-width="4"/>'
    cols = ['#FFD84A', '#FF7A9A', '#7FE0FF', '#9AF07A']
    for i in range(12):
        a = i * math.pi / 6 + (.26 if alt else 0)
        x, y = cx + math.cos(a) * r, cy + math.sin(a) * r
        out += f'<path d="M{cx} {cy} L{x:.0f} {y:.0f}" stroke="#2A1E5A" stroke-width="3"/>'
        out += f'<circle cx="{x:.0f}" cy="{y:.0f}" r="7" fill="{cols[i % 4]}" filter="url(#glowsm)"/><circle cx="{x:.0f}" cy="{y:.0f}" r="3.5" fill="#fff"/>'
        out += f'<rect x="{x - 9:.0f}" y="{y + 6:.0f}" width="18" height="14" rx="4" fill="{["#E0103A", "#1FA398", "#FFC93C", "#7B4FC9"][i % 4]}" stroke="#1D1440" stroke-width="2.5"/>'
    for i in range(24):
        a = i * math.pi / 12 + .13
        out += f'<circle cx="{cx + math.cos(a) * r:.0f}" cy="{cy + math.sin(a) * r:.0f}" r="2.4" fill="#FFF4C0"/>'
    out += f'<circle cx="{cx}" cy="{cy}" r="10" fill="#FFC93C" stroke="#1D1440" stroke-width="3"/></g>'
    return out


def scene(mood):
    m = MOODS[mood]
    rnd = random.Random(sum(map(ord, mood)))
    s = Svg(W, H)
    s.defs += [lin('sky', m['sky']), lin('haze', [m['haze'] + '00', m['haze']]).replace(f'stop-color="{m["haze"]}00"', f'stop-color="{m["haze"]}" stop-opacity="0"'),
               '<linearGradient id="awsh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#3A1E5C" stop-opacity=".3"/></linearGradient>',
               f'<radialGradient id="rugin" cx=".5" cy=".45" r=".75"><stop offset="0" stop-color="{light(m["rug"], .08)}"/><stop offset="1" stop-color="{dark(m["rug"], .3)}"/></radialGradient>',
               '<linearGradient id="rugsh" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#140E3A" stop-opacity=".25"/></linearGradient>',
               '<linearGradient id="takht" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B9783F"/><stop offset="1" stop-color="#6E3A1C"/></linearGradient>',
               '<radialGradient id="vig" cx=".5" cy=".48" r=".78"><stop offset=".55" stop-color="#140E3A" stop-opacity="0"/><stop offset="1" stop-color="#140E3A" stop-opacity=".42"/></radialGradient>',
               '<filter id="farblur"><feGaussianBlur stdDeviation="1.6"/></filter>',
               '<filter id="glowbig" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="12"/></filter>',
               '<filter id="glowsm" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="5"/></filter>']
    s.add(f'<rect width="{W}" height="{H}" fill="url(#sky)"/>')
    # 太阳 / 月亮 / 星星
    sc, sx, sy, sr = m['sun']
    s.add(f'<circle cx="{sx}" cy="{sy}" r="{sr * 2.2}" fill="{sc}" opacity=".35" filter="url(#glowbig)"/><circle cx="{sx}" cy="{sy}" r="{sr}" fill="{sc}"/>')
    if mood == 'night':
        s.add(f'<circle cx="{sx + 12}" cy="{sy - 8}" r="{sr * .9}" fill="{m["sky"][0]}"/>')
        s.add(''.join(f'<circle cx="{rnd.uniform(0, W):.0f}" cy="{rnd.uniform(0, 150):.0f}" r="{rnd.uniform(.8, 2.2):.1f}" fill="#fff" opacity="{rnd.uniform(.4, 1):.2f}"/>' for _ in range(70)))
    if mood == 'day':
        for cx, cy, sc_ in [(150, 70, .8), (390, 48, .6)]:
            s.add(''.join(f'<ellipse cx="{cx + dx * sc_}" cy="{cy + dy * sc_}" rx="{r * sc_}" ry="{r * .7 * sc_}" fill="#fff" opacity=".85"/>' for dx, dy, r in [(0, 0, 40), (36, -12, 32), (70, 4, 34), (-30, 8, 26)]))
    if mood == 'fest':
        for cx, cy, c in [(560, 60, '#FFC93C'), (400, 80, '#E84A7F'), (280, 50, '#7FD1F2')]:
            s.add(''.join(f'<path d="M{cx} {cy} L{cx + math.cos(a) * 40:.0f} {cy + math.sin(a) * 40:.0f}" stroke="{c}" stroke-width="3" stroke-linecap="round" opacity=".85"/>' for a in [i * math.pi / 8 for i in range(16)]))
            s.add(f'<circle cx="{cx}" cy="{cy}" r="6" fill="#fff"/>')
    if mood.startswith('mela'):
        s.add(''.join(f'<circle cx="{rnd.uniform(0, W):.0f}" cy="{rnd.uniform(0, 170):.0f}" r="{rnd.uniform(.8, 2.4):.1f}" fill="#fff" opacity="{rnd.uniform(.4, 1):.2f}"/>' for _ in range(80)))
        if mood == 'mela2':
            for cx, cy, c in [(140, 70, '#FF4A9A'), (330, 40, '#FFE14D'), (520, 96, '#7FE0FF')]:
                s.add(''.join(f'<path d="M{cx + math.cos(a) * 10:.0f} {cy + math.sin(a) * 10:.0f} L{cx + math.cos(a) * 46:.0f} {cy + math.sin(a) * 46:.0f}" stroke="{c}" stroke-width="3" stroke-linecap="round" opacity=".9"/>' for a in [i * math.pi / 9 for i in range(18)]))
                s.add(f'<circle cx="{cx}" cy="{cy}" r="60" fill="{c}" opacity=".18" filter="url(#glowbig)"/>')
    s.add(far_city(rnd, m))
    if mood.startswith('mela'):
        s.add(ferris(560 if mood == 'mela' else 150, 112, 96, mood == 'mela2'))
    # 中景：一排摊位
    cols_pairs = [(m['awn'][0], m['awn'][1]), (m['awn'][2], m['awn'][1]), (m['awn'][3], m['awn'][0])]
    x = -40
    i = 0
    while x < W:
        w = rnd.randint(150, 200)
        s.add(stall(rnd, x, 150 + (i % 2) * 8, w, m, cols_pairs[i % 3]))
        x += w + 12; i += 1
    if m['tint']:
        s.add(f'<rect width="{W}" height="{H}" fill="{m["tint"]}" opacity="{m["shade"]}"/>')
    # 地面
    s.add(ground(m, rnd))
    # 舞台
    s.add(rug(m))
    # 近景：顶部大遮阳棚边 + 彩旗 + 灯/灯笼 + 两侧花串 + 底角筐
    s.add(bunting(10, 26, [m['awn'][0], '#FFC93C', '#1FA398', '#E84A7F', '#7B4FC9', '#FF9F1C'], 26))
    glow = mood in ('night', 'dusk', 'fest', 'mela', 'mela2')
    if glow:
        s.add(string_lights(-10, W + 10, 96, 20, ['#FFD84A', '#FF7A7A', '#7FE0FF', '#9AF07A'], glow))
    lc = ['#E0222E', '#FF9F1C', '#E84A7F', '#1FA398']
    for k, lx in enumerate((70, 650) if mood != 'fest' else (70, 230, 490, 650)):
        s.add(lantern(lx, 140 + (k % 2) * 14, lc[k % 4], glow))
    s.add(garland_v(14, 0, 520 if mood == 'fest' else 400, 1) + garland_v(W - 14, 0, 520 if mood == 'fest' else 400, 2))
    if mood == 'fest':
        s.add(garland_v(40, 0, 300, 3, ('#FFC21A', '#E84A7F')) + garland_v(W - 40, 0, 300, 4, ('#FFC21A', '#E84A7F')))
        s.add(garland_h(60, W - 60, 40, 36, 5))
    s.add(fg_corner(rnd, 'l', m) + fg_corner(rnd, 'r', m))
    s.add(f'<rect width="{W}" height="{H}" fill="url(#vig)"/>')
    return s


def build():
    for i, mood in enumerate(('day', 'dusk', 'night', 'fest')):
        scene(mood).save('bg', f'bg_bazaar_{i}')


def build_mela():
    for i, mood in enumerate(('mela', 'mela2')):
        scene(mood).save('bg_mela', f'bg_mela_{i}')
