"""Qila Guard + Bagh Bachao 美术：代码绘制 SVG，风格对齐 content/art/style-guide.md（深蓝描边、扁平、左上高光）。

合成升级感靠三层变化：
1. 底座/花盆的材质按等级换（木 → 石 → 铜 → 银 → 金 → 红宝石 → 钻石），等级越高越亮、带光环；
2. 武器/作物本体长大、变复杂（多一支箭、多一根炮管、多结一个果……），跟逻辑里的攻击形态对应；
3. 底部的等级点（1–7 个），高等级带光晕。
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


def eyes(cx, cy, gap, r, look=1, angry=False):
    s = ''
    for dx in (-gap, gap):
        s += f'<circle cx="{cx + dx}" cy="{cy}" r="{r}" fill="#fff" stroke="{INK}" stroke-width="2.5"/>'
        s += f'<circle cx="{cx + dx + look * r * .3:.1f}" cy="{cy + r * .1:.1f}" r="{r * .5:.1f}" fill="{INK}"/>'
        s += f'<circle cx="{cx + dx + look * r * .3 - r * .2:.1f}" cy="{cy - r * .2:.1f}" r="{r * .16:.1f}" fill="#fff"/>'
    if angry:
        for dx, sgn in ((-gap, 1), (gap, -1)):
            s += f'<path d="M{cx + dx - r * 1.1:.1f} {cy - r * 1.25 - sgn * r * .3:.1f} L{cx + dx + r * 1.1:.1f} {cy - r * 1.25 + sgn * r * .3:.1f}" stroke="{INK}" stroke-width="4" stroke-linecap="round"/>'
    return s


# 等级材质：木、石、铜、银、金、红宝石、钻石
TIER = ['#B07A45', '#9AA3B5', '#D9834A', '#C9D6E8', '#FFC93C', '#E8456B', '#8FE3FF']
TIER_GLOW = [None, None, None, '#ffffff', '#FFE58A', '#FF8FB0', '#C8F4FF']


def pips(cx, y, level, spacing=11):
    n = level
    s = ''
    x0 = cx - (n - 1) * spacing / 2
    for i in range(n):
        x = x0 + i * spacing
        col = TIER[level - 1]
        s += f'<circle cx="{x:.1f}" cy="{y}" r="5" fill="{col}" stroke="{INK}" stroke-width="2"/>'
    return s


def aura(cx, cy, r, level, gid):
    g = TIER_GLOW[level - 1]
    if not g:
        return '', ''
    op = .35 + .1 * (level - 4)
    rays = ''
    if level >= 6:
        for i in range(12):
            a = i * math.pi / 6
            rays += f'<path d="M{cx + math.cos(a) * r * .55:.1f} {cy + math.sin(a) * r * .55:.1f} L{cx + math.cos(a + .12) * r:.1f} {cy + math.sin(a + .12) * r:.1f} L{cx + math.cos(a - .12) * r:.1f} {cy + math.sin(a - .12) * r:.1f}Z" fill="{g}" opacity="{op * .7:.2f}"/>'
    return (f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#{gid})"/>' + rays,
            f'<radialGradient id="{gid}"><stop offset=".35" stop-color="{g}" stop-opacity="{op:.2f}"/><stop offset="1" stop-color="{g}" stop-opacity="0"/></radialGradient>')


# ═══════════════════════════════════════ Qila Guard
QS = 124  # 武器图块


def plinth(level):
    """城垛上的炮台底座：材质随等级变。"""
    c = TIER[level - 1]
    s = (f'<ellipse cx="62" cy="104" rx="46" ry="12" fill="{INK}" opacity=".3"/>'
         f'<path d="M20 84 L24 104 Q62 116 100 104 L104 84 Z" fill="{shade(c, -.3)}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
         f'<ellipse cx="62" cy="84" rx="42" ry="13" fill="{c}" stroke="{INK}" stroke-width="4"/>'
         f'<ellipse cx="54" cy="81" rx="22" ry="4" fill="#fff" opacity=".35"/>')
    if level >= 3:  # 铆钉 / 宝石镶边
        for x in (32, 50, 74, 92):
            s += f'<circle cx="{x}" cy="{96 if x in (32, 92) else 101}" r="3.2" fill="{shade(c, .45)}" stroke="{INK}" stroke-width="1.5"/>'
    if level >= 5:
        s += f'<path d="M24 92 Q62 104 100 92" stroke="{shade(c, .55)}" stroke-width="3" fill="none"/>'
    return s


def w_archer(L):
    n = [1, 1, 2, 2, 3, 3, 5][L - 1]
    wood = '#8a5a2b' if L < 5 else ('#FFC93C' if L < 7 else '#8FE3FF')
    string = '#fff4dc'
    big = 1 + .03 * (L - 1)
    s = f'<g transform="translate(62 58) scale({big:.2f}) translate(-62 -58)">'
    # 弓
    s += (f'<path d="M44 22 Q86 58 44 94" stroke="{INK}" stroke-width="11" fill="none" stroke-linecap="round"/>'
          f'<path d="M44 22 Q86 58 44 94" stroke="{wood}" stroke-width="6" fill="none" stroke-linecap="round"/>'
          f'<path d="M44 22 L44 94" stroke="{string}" stroke-width="2"/>')
    if L >= 3:
        s += f'<path d="M48 30 Q72 58 48 86" stroke="#fff" stroke-width="2" fill="none" opacity=".5"/>'
    # 箭
    spread = 9
    for i in range(n):
        y = 58 + (i - (n - 1) / 2) * spread
        tip = '#ff6a3d' if L >= 5 else '#dfe7f2'
        s += (f'<path d="M30 {y} L88 {y}" stroke="{INK}" stroke-width="5" stroke-linecap="round"/>'
              f'<path d="M30 {y} L86 {y}" stroke="#c99a5b" stroke-width="2.5" stroke-linecap="round"/>'
              f'<path d="M86 {y - 5} L98 {y} L86 {y + 5}Z" fill="{tip}" stroke="{INK}" stroke-width="2" stroke-linejoin="round"/>'
              f'<path d="M30 {y} L24 {y - 5} M30 {y} L24 {y + 5}" stroke="#E84A7F" stroke-width="3" stroke-linecap="round"/>')
        if L >= 5:
            s += f'<circle cx="94" cy="{y}" r="5" fill="#FFC93C" opacity=".6"/>'
    s += '</g>'
    return s


def w_cannon(L):
    barrels = 2 if L >= 7 else 1
    metal = ['#4a4f63', '#4a4f63', '#6b4a2b', '#7d8aa3', '#c9962a', '#a3324f', '#4fb7d9'][L - 1]
    big = 1 + .02 * (L - 1)
    s = f'<g transform="translate(62 70) scale({big:.2f}) translate(-62 -70)">'
    # 炮架
    s += (f'<path d="M34 80 L44 56 L80 56 L90 80Z" fill="#8a5a2b" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
          f'<circle cx="42" cy="82" r="10" fill="#6b4220" stroke="{INK}" stroke-width="4"/><circle cx="82" cy="82" r="10" fill="#6b4220" stroke="{INK}" stroke-width="4"/>')
    for b in range(barrels):
        off = (b - (barrels - 1) / 2) * 22
        r = 12 + L * .6
        s += (f'<g transform="rotate(-24 62 {62 + off})">'
              f'<rect x="50" y="{60 + off - r}" width="{38 + L}" height="{2 * r}" rx="{r * .6:.1f}" fill="{metal}" stroke="{INK}" stroke-width="4"/>'
              f'<rect x="{82 + L}" y="{60 + off - r - 3}" width="10" height="{2 * r + 6}" rx="4" fill="{shade(metal, -.25)}" stroke="{INK}" stroke-width="4"/>'
              f'<rect x="58" y="{60 + off - r + 4}" width="{26 + L}" height="5" rx="2.5" fill="#fff" opacity=".35"/>')
        if L >= 3:
            s += f'<rect x="66" y="{60 + off - r}" width="5" height="{2 * r}" fill="{TIER[L - 1]}" stroke="{INK}" stroke-width="1.5"/>'
        if L >= 5:  # 燃烧弹：炮口冒火
            s += (f'<path d="M{93 + L} {60 + off - 10} Q{106 + L} {60 + off - 4} {101 + L} {60 + off + 2} Q{110 + L} {60 + off + 6} {95 + L} {60 + off + 12}Z" '
                  f'fill="#FF9F1C" stroke="#F2542D" stroke-width="2"/>')
        s += '</g>'
    s += '</g>'
    return s


def w_frost(L):
    spikes = [4, 5, 6, 6, 7, 8, 10][L - 1]
    R = 22 + L * 2.2
    s = ''
    if L >= 7:  # 暴风雪：周围一圈雪花
        for i in range(6):
            a = i * math.pi / 3 + .3
            x, y = 62 + math.cos(a) * 46, 54 + math.sin(a) * 34
            s += snow(x, y, 7, '#e8f8ff')
    for i in range(spikes):
        a = -math.pi / 2 + (i - (spikes - 1) / 2) * (math.pi * 1.1 / max(1, spikes - 1))
        L2 = R * (1 if i % 2 == 0 else .72)
        x, y = 62 + math.cos(a) * L2, 70 + math.sin(a) * L2 * 1.2
        bx1, by1 = 62 + math.cos(a + .28) * 10, 70 + math.sin(a + .28) * 10
        bx2, by2 = 62 + math.cos(a - .28) * 10, 70 + math.sin(a - .28) * 10
        col = '#bfefff' if i % 2 == 0 else '#8fd8f5'
        s += f'<path d="M{bx1:.1f} {by1:.1f} L{x:.1f} {y:.1f} L{bx2:.1f} {by2:.1f}Z" fill="{col}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
        s += f'<path d="M{62 + math.cos(a) * 12:.1f} {70 + math.sin(a) * 12:.1f} L{62 + math.cos(a) * L2 * .8:.1f} {70 + math.sin(a) * L2 * .96:.1f}" stroke="#fff" stroke-width="2" opacity=".7"/>'
    s += f'<circle cx="62" cy="72" r="12" fill="#e8f8ff" stroke="{INK}" stroke-width="3"/>'
    if L >= 5:
        s += snow(62, 72, 8, '#5bb6e0')
    return s


def snow(x, y, r, col):
    s = ''
    for i in range(3):
        a = i * math.pi / 3
        s += f'<path d="M{x + math.cos(a) * r:.1f} {y + math.sin(a) * r:.1f} L{x - math.cos(a) * r:.1f} {y - math.sin(a) * r:.1f}" stroke="{col}" stroke-width="2.5" stroke-linecap="round"/>'
    return s


def w_bolt(L):
    rings = [2, 2, 3, 3, 4, 4, 5][L - 1]
    coil = ['#c27a3a', '#c27a3a', '#d9834a', '#9fb0c9', '#FFC93C', '#E8456B', '#8FE3FF'][L - 1]
    s = f'<rect x="54" y="{80 - rings * 11}" width="16" height="{rings * 11 + 4}" rx="4" fill="#3a3f55" stroke="{INK}" stroke-width="4"/>'
    for i in range(rings):
        y = 76 - i * 11
        w = 30 - i * 2
        s += f'<ellipse cx="62" cy="{y}" rx="{w / 2 + 6}" ry="5" fill="{coil}" stroke="{INK}" stroke-width="3"/>'
    top = 80 - rings * 11 - 6
    orb = 11 + L
    s += f'<circle cx="62" cy="{top}" r="{orb}" fill="#7FD1F2" stroke="{INK}" stroke-width="4"/>' + hi(58, top - 4, orb * .4, orb * .25, .6)
    arcs = 1 if L < 3 else (2 if L < 5 else 3)
    for i in range(arcs):
        a = -math.pi / 2 + (i - (arcs - 1) / 2) * .9
        x1, y1 = 62 + math.cos(a) * orb, top + math.sin(a) * orb
        x2, y2 = 62 + math.cos(a) * (orb + 22), top + math.sin(a) * (orb + 22)
        mx, my = (x1 + x2) / 2 + 6, (y1 + y2) / 2
        s += f'<path d="M{x1:.1f} {y1:.1f} L{mx:.1f} {my:.1f} L{mx - 8:.1f} {my + 3:.1f} L{x2:.1f} {y2:.1f}" stroke="#FFF27A" stroke-width="4" fill="none" stroke-linejoin="round"/>'
    if L >= 7:
        s += f'<circle cx="62" cy="{top}" r="{orb + 10}" fill="none" stroke="#FFF27A" stroke-width="3" stroke-dasharray="5 6"/>'
    return s


def w_venom(L):
    glass = '#c9f2d8'
    liquid = ['#6bd16b', '#5BBA47', '#3fae5a', '#2e9e6a', '#9b4fd6', '#7B4FC9', '#c04fe0'][L - 1]
    size = 1 + .03 * (L - 1)
    s = f'<g transform="translate(62 70) scale({size:.2f}) translate(-62 -70)">'
    flasks = 2 if L >= 7 else 1
    for f in range(flasks):
        dx = (f - (flasks - 1) / 2) * 30
        cx = 62 + dx
        s += (f'<path d="M{cx - 8} 30 L{cx - 8} 50 Q{cx - 30} 64 {cx - 26} 82 Q{cx - 22} 96 {cx} 96 Q{cx + 22} 96 {cx + 26} 82 Q{cx + 30} 64 {cx + 8} 50 L{cx + 8} 30Z" fill="{glass}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
              f'<path d="M{cx - 25} 72 Q{cx} 66 {cx + 25} 72 Q{cx + 26} 94 {cx} 93 Q{cx - 26} 94 {cx - 25} 72Z" fill="{liquid}"/>'
              f'<rect x="{cx - 11}" y="24" width="22" height="9" rx="3" fill="#8a5a2b" stroke="{INK}" stroke-width="3"/>'
              + hi(cx - 13, 70, 4, 9, .5, 15))
        for i in range(1 + L // 2):
            bx = cx - 10 + (i * 9) % 22
            by = 84 - (i * 7) % 14
            s += f'<circle cx="{bx}" cy="{by}" r="{2.5 + (i % 2)}" fill="#fff" opacity=".6"/>'
    if L >= 3:  # 冒泡的毒气
        for i in range(L - 1):
            a = -math.pi / 2 + (i - (L - 2) / 2) * .5
            s += f'<circle cx="{62 + math.cos(a) * 30:.1f}" cy="{30 + math.sin(a) * 8 + i % 2 * 6:.1f}" r="{4 + i % 3}" fill="{liquid}" stroke="{INK}" stroke-width="2" opacity=".85"/>'
    if L >= 5:  # 骷髅换成一个“危险”叶片标记，避免恐怖元素
        s += f'<path d="M62 74 Q54 66 62 58 Q70 66 62 74Z" fill="#fff" opacity=".8"/>'
    s += '</g>'
    return s


def w_drum(L):
    body = ['#c0392b', '#c0392b', '#d35400', '#8e44ad', '#FFC93C', '#E8456B', '#4fb7d9'][L - 1]
    w = 40 + L * 2.5
    s = (f'<rect x="{62 - w / 2}" y="44" width="{w}" height="40" rx="12" fill="{body}" stroke="{INK}" stroke-width="4"/>'
         f'<ellipse cx="{62 - w / 2}" cy="64" rx="9" ry="20" fill="#f5e6c8" stroke="{INK}" stroke-width="4"/>'
         f'<ellipse cx="{62 + w / 2}" cy="64" rx="9" ry="20" fill="#f5e6c8" stroke="{INK}" stroke-width="4"/>')
    # 绑绳（V 字）
    for i in range(3 + L // 2):
        x = 62 - w / 2 + 8 + i * (w - 16) / (2 + L // 2)
        s += f'<path d="M{x:.1f} 48 L{x + 5:.1f} 80" stroke="#fff4dc" stroke-width="2" opacity=".8"/>'
    s += hi(52, 52, 12, 4, .4, 0)
    # 鼓槌
    s += (f'<path d="M84 30 L100 14" stroke="{INK}" stroke-width="6" stroke-linecap="round"/><path d="M84 30 L100 14" stroke="#c99a5b" stroke-width="3" stroke-linecap="round"/>'
          f'<circle cx="101" cy="13" r="5" fill="#fff4dc" stroke="{INK}" stroke-width="2.5"/>')
    # 声波：等级越高越多圈
    waves = 1 if L < 3 else (2 if L < 5 else 3)
    for i in range(waves):
        r = 46 + i * 8
        s += f'<path d="M{62 - r * .55:.1f} {64 - r * .62:.1f} Q62 {64 - r:.1f} {62 + r * .55:.1f} {64 - r * .62:.1f}" stroke="{TIER[L - 1]}" stroke-width="3.5" fill="none" stroke-linecap="round" opacity="{.9 - i * .2:.1f}"/>'
    return s


QWEAP = {'archer': w_archer, 'cannon': w_cannon, 'frost': w_frost, 'bolt': w_bolt, 'venom': w_venom, 'drum': w_drum}
for wid, fn in QWEAP.items():
    for L in range(1, 8):
        a, d = aura(62, 66, 60, L, 'a')
        body = a + plinth(L) + fn(L) + pips(62, 114, L, 10)
        save('qila', f'w_{wid}_{L}', QS, QS, body, d)

# 敌人：圆滚滚的泥巴小怪（虚构，不是任何动物或神话形象）
QE = 96


def blob(col, extra='', w=34, h=30, cy=54, face_y=50, angry=True, look=-1):
    return (f'<ellipse cx="48" cy="88" rx="{w * .8:.0f}" ry="6" fill="{INK}" opacity=".25"/>'
            f'<path d="M{48 - w} {cy + h * .6:.0f} Q{48 - w} {cy - h} 48 {cy - h} Q{48 + w} {cy - h} {48 + w} {cy + h * .6:.0f} Q{48 + w} {cy + h} 48 {cy + h} Q{48 - w} {cy + h} {48 - w} {cy + h * .6:.0f}Z" fill="{col}" stroke="{INK}" stroke-width="4"/>'
            + hi(48 - w * .45, cy - h * .45, w * .3, h * .2, .45)
            + extra + eyes(48 + look * 4, face_y, 9, 6.5, look, angry)
            + f'<path d="M{40 + look * 4} {face_y + 14} Q{48 + look * 4} {face_y + 9} {56 + look * 4} {face_y + 14}" stroke="{INK}" stroke-width="3" fill="none" stroke-linecap="round"/>')


feet = lambda col: (f'<ellipse cx="36" cy="84" rx="9" ry="5" fill="{shade(col, -.35)}" stroke="{INK}" stroke-width="3"/>'
                    f'<ellipse cx="60" cy="84" rx="9" ry="5" fill="{shade(col, -.35)}" stroke="{INK}" stroke-width="3"/>')
save('qila', 'e_grunt', QE, QE, feet('#7ac943') + blob('#7ac943', f'<path d="M26 34 Q48 14 70 34 Z" fill="#9AA3B5" stroke="{INK}" stroke-width="4"/>'))
save('qila', 'e_runner', QE, QE,
     f'<path d="M14 50 L2 46 M14 58 L0 58 M14 66 L4 70" stroke="#FFC93C" stroke-width="3" stroke-linecap="round" opacity=".8"/>'
     + feet('#FF9F1C') + blob('#FF9F1C', f'<path d="M30 30 Q48 22 66 30" stroke="#F2542D" stroke-width="7" fill="none" stroke-linecap="round"/>', w=28, h=26, cy=58, face_y=56))
save('qila', 'e_swarm', QE, QE,
     f'<path d="M30 48 Q8 30 12 56 Q20 50 30 58Z" fill="#b68ee8" stroke="{INK}" stroke-width="3"/>'
     f'<path d="M66 48 Q88 30 84 56 Q76 50 66 58Z" fill="#b68ee8" stroke="{INK}" stroke-width="3"/>'
     + f'<circle cx="48" cy="56" r="20" fill="#7B4FC9" stroke="{INK}" stroke-width="4"/>' + hi(40, 48, 6, 4, .45) + eyes(48, 54, 7, 5, -1, False))
save('qila', 'e_brute', QE, QE,
     feet('#8d8a83') + blob('#8d8a83', f'<path d="M24 40 L32 30 L42 36 M58 32 L68 28 L72 40" stroke="{INK}" stroke-width="3" fill="none"/>'
                                     f'<circle cx="30" cy="66" r="4" fill="{shade("#8d8a83", -.2)}"/><circle cx="66" cy="70" r="3" fill="{shade("#8d8a83", -.2)}"/>', w=40, h=36, cy=52, face_y=50))
save('qila', 'e_shield', QE, QE,
     feet('#4fb7d9') + blob('#4fb7d9', '', w=30, h=30, cy=54, face_y=50)
     + f'<path d="M8 40 Q22 34 34 40 L34 66 Q22 80 8 66Z" fill="#B07A45" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
     f'<path d="M21 42 L21 72 M10 55 L33 55" stroke="{shade("#B07A45", -.3)}" stroke-width="3"/><circle cx="21" cy="55" r="5" fill="#9AA3B5" stroke="{INK}" stroke-width="2"/>')
save('qila', 'e_splitter', QE, QE,
     feet('#E84A7F') + blob('#E84A7F', f'<circle cx="34" cy="70" r="7" fill="{shade("#E84A7F", .35)}" stroke="{INK}" stroke-width="2"/>'
                                     f'<circle cx="62" cy="72" r="6" fill="{shade("#E84A7F", .35)}" stroke="{INK}" stroke-width="2"/>'
                                     f'<circle cx="48" cy="76" r="5" fill="{shade("#E84A7F", .35)}" stroke="{INK}" stroke-width="2"/>'))
save('qila', 'e_healer', QE, QE,
     feet('#1FA398') + blob('#1FA398', '', w=30, h=30)
     + f'<path d="M80 22 L76 84" stroke="{INK}" stroke-width="6" stroke-linecap="round"/><path d="M80 22 L76 84" stroke="#8a5a2b" stroke-width="3" stroke-linecap="round"/>'
     f'<path d="M80 22 Q70 8 80 2 Q90 8 80 22Z" fill="#5BBA47" stroke="{INK}" stroke-width="3"/><circle cx="80" cy="14" r="14" fill="#9cf29c" opacity=".35"/>')
QB = 176
save('qila', 'e_boss', QB, QB,
     f'<ellipse cx="88" cy="164" rx="66" ry="10" fill="{INK}" opacity=".3"/>'
     f'<ellipse cx="58" cy="154" rx="20" ry="11" fill="#5d5a55" stroke="{INK}" stroke-width="5"/><ellipse cx="118" cy="154" rx="20" ry="11" fill="#5d5a55" stroke="{INK}" stroke-width="5"/>'
     f'<path d="M20 120 Q16 40 88 36 Q160 40 156 120 Q156 156 88 156 Q20 156 20 120Z" fill="#8d8a83" stroke="{INK}" stroke-width="6"/>'
     f'<path d="M40 70 L54 56 L66 66 M112 58 L126 66 L136 82 M46 126 L60 132" stroke="{INK}" stroke-width="4" fill="none" stroke-linecap="round"/>'
     f'<path d="M20 98 Q-2 104 6 128 Q14 136 26 124Z" fill="#8d8a83" stroke="{INK}" stroke-width="5"/>'
     f'<path d="M156 98 Q178 104 170 128 Q162 136 150 124Z" fill="#8d8a83" stroke="{INK}" stroke-width="5"/>'
     + hi(54, 64, 18, 10, .35)
     + f'<path d="M52 40 L58 12 L74 30 L88 6 L102 30 L118 12 L124 40Z" fill="#FFC93C" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
     f'<circle cx="88" cy="28" r="6" fill="#E84A7F" stroke="{INK}" stroke-width="2.5"/>'
     + eyes(88, 88, 18, 12, -1, True)
     + f'<path d="M64 122 Q88 108 112 122" stroke="{INK}" stroke-width="5" fill="none" stroke-linecap="round"/>'
     f'<path d="M72 118 L76 126 L80 117 M96 117 L100 126 L104 118" fill="#fff" stroke="{INK}" stroke-width="2"/>')

# 弹道与特效
save('qila', 'arrow', 48, 14,
     f'<path d="M4 7 L38 7" stroke="{INK}" stroke-width="5" stroke-linecap="round"/><path d="M4 7 L38 7" stroke="#c99a5b" stroke-width="2.5" stroke-linecap="round"/>'
     f'<path d="M36 2 L47 7 L36 12Z" fill="#dfe7f2" stroke="{INK}" stroke-width="2"/><path d="M6 7 L1 2 M6 7 L1 12" stroke="#E84A7F" stroke-width="3" stroke-linecap="round"/>')
save('qila', 'arrow_fire', 48, 14,
     f'<path d="M4 7 L38 7" stroke="#FF9F1C" stroke-width="7" stroke-linecap="round" opacity=".6"/><path d="M4 7 L38 7" stroke="{INK}" stroke-width="4" stroke-linecap="round"/>'
     f'<path d="M36 1 L47 7 L36 13Z" fill="#ff6a3d" stroke="{INK}" stroke-width="2"/><circle cx="42" cy="7" r="6" fill="#FFC93C" opacity=".6"/>')
save('qila', 'ball', 32, 32, f'<circle cx="16" cy="16" r="12" fill="#3a3f55" stroke="{INK}" stroke-width="3"/>' + hi(12, 11, 4, 2.5, .6))
save('qila', 'ball_fire', 40, 40,
     f'<circle cx="20" cy="20" r="18" fill="#FF9F1C" opacity=".55"/><circle cx="20" cy="20" r="12" fill="#F2542D" stroke="{INK}" stroke-width="3"/><circle cx="17" cy="16" r="5" fill="#FFC93C"/>')
save('qila', 'shard', 34, 18, f'<path d="M2 9 L20 2 L32 9 L20 16Z" fill="#bfefff" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="M8 9 L28 9" stroke="#fff" stroke-width="2"/>')
save('qila', 'glob', 30, 30, f'<circle cx="15" cy="15" r="11" fill="#5BBA47" stroke="{INK}" stroke-width="3"/>' + hi(12, 11, 4, 2.5, .6))
save('qila', 'glob_purple', 30, 30, f'<circle cx="15" cy="15" r="11" fill="#9b4fd6" stroke="{INK}" stroke-width="3"/>' + hi(12, 11, 4, 2.5, .6))
save('qila', 'ring', 128, 128, f'<circle cx="64" cy="64" r="58" fill="none" stroke="#fff" stroke-width="6"/><circle cx="64" cy="64" r="50" fill="none" stroke="#fff" stroke-width="2" opacity=".5"/>')
save('qila', 'boom', 128, 128,
     '<circle cx="64" cy="64" r="60" fill="url(#bm)"/>' + ''.join(
         f'<path d="M64 64 L{64 + math.cos(a) * 60:.0f} {64 + math.sin(a) * 60:.0f}" stroke="#FFC93C" stroke-width="6" stroke-linecap="round" opacity=".8"/>' for a in [i * math.pi / 4 + .2 for i in range(8)]),
     '<radialGradient id="bm"><stop offset="0" stop-color="#fff8d0"/><stop offset=".45" stop-color="#FFC93C" stop-opacity=".9"/><stop offset="1" stop-color="#F2542D" stop-opacity="0"/></radialGradient>')
save('qila', 'spark', 32, 32, '<circle cx="16" cy="16" r="14" fill="url(#sp)"/>',
     '<radialGradient id="sp"><stop offset="0" stop-color="#fff"/><stop offset=".4" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>')
save('qila', 'flake', 28, 28, snow(14, 14, 11, '#e8f8ff') + snow(14, 14, 11, '#ffffff'))
save('qila', 'ice', 80, 80, f'<path d="M40 4 L70 22 L74 56 L40 76 L8 58 L6 22Z" fill="#bfefff" opacity=".55" stroke="#fff" stroke-width="3"/>' + hi(26, 22, 10, 5, .6))
save('qila', 'stun', 48, 20, ''.join(f'<path d="M{8 + i * 16} 10 l3 -7 l3 7 l7 0 l-6 4 l2 7 l-6 -4 l-6 4 l2 -7 l-6 -4Z" fill="#FFC93C" stroke="{INK}" stroke-width="1.5"/>' for i in range(3)))
save('qila', 'slot', 120, 120,
     f'<rect x="8" y="14" width="104" height="100" rx="20" fill="#0f0a2a" opacity=".25"/>'
     f'<rect x="8" y="8" width="104" height="100" rx="20" fill="#d8b98a" stroke="{INK}" stroke-width="4"/>'
     f'<rect x="18" y="18" width="84" height="80" rx="14" fill="#c4a274"/>'
     f'<path d="M18 58 L102 58 M60 18 L60 98" stroke="#b08f62" stroke-width="3"/>')
save('qila', 'slot_hi', 120, 120, f'<rect x="6" y="6" width="108" height="104" rx="22" fill="none" stroke="#FFC93C" stroke-width="7"/><rect x="6" y="6" width="108" height="104" rx="22" fill="#FFC93C" opacity=".22"/>')
save('qila', 'coin', 44, 44, f'<circle cx="22" cy="22" r="18" fill="#FFC93C" stroke="{INK}" stroke-width="3.5"/><circle cx="22" cy="22" r="11" fill="none" stroke="#e0a520" stroke-width="3"/>' + hi(16, 15, 5, 3, .6))
save('qila', 'heart', 48, 44, f'<path d="M24 40 C4 26 2 14 10 8 C18 2 24 10 24 12 C24 10 30 2 38 8 C46 14 44 26 24 40Z" fill="#E84A7F" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/>' + hi(14, 14, 5, 3, .55))
save('qila', 'heart_off', 48, 44, f'<path d="M24 40 C4 26 2 14 10 8 C18 2 24 10 24 12 C24 10 30 2 38 8 C46 14 44 26 24 40Z" fill="#3a3355" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round" opacity=".7"/>')
save('qila', 'crate', 96, 96,
     f'<rect x="12" y="24" width="72" height="62" rx="8" fill="#B07A45" stroke="{INK}" stroke-width="4"/><path d="M12 44 L84 44 M48 24 L48 86" stroke="{shade("#B07A45", -.3)}" stroke-width="4"/>'
     + ''.join(f'<circle cx="{x}" cy="{y}" r="9" fill="#FFC93C" stroke="{INK}" stroke-width="3"/>' for x, y in [(34, 20), (50, 14), (64, 22)]))

# 背景：上半是绿野里的土路，下半是城墙炮位，路尽头是城门
W_, H_ = 720, 1280
QPATH = [(-60, 236), (590, 236), (590, 412), (130, 412), (130, 588), (360, 588), (360, 690)]
rnd = random.Random(11)
road = 'M' + ' L'.join(f'{x} {y}' for x, y in QPATH)
grass = ''.join(f'<path d="M{x:.0f} {y:.0f} q3 -10 6 0 q3 -8 6 0" stroke="#3f8f3a" stroke-width="2.5" fill="none" opacity=".5"/>'
                for x, y in ((rnd.uniform(0, W_), rnd.uniform(150, 680)) for _ in range(90)))
trees = ''
for x, y in [(60, 330), (680, 330), (40, 500), (690, 520), (260, 500), (470, 330), (520, 520)]:
    trees += (f'<ellipse cx="{x}" cy="{y + 34}" rx="30" ry="7" fill="{INK}" opacity=".18"/>'
              f'<rect x="{x - 6}" y="{y}" width="12" height="34" rx="4" fill="#8a5a2b" stroke="{INK}" stroke-width="3"/>'
              f'<circle cx="{x}" cy="{y - 10}" r="30" fill="#5BBA47" stroke="{INK}" stroke-width="4"/><circle cx="{x - 10}" cy="{y - 20}" r="10" fill="#8ad56f"/>')
stones = ''.join(f'<ellipse cx="{x:.0f}" cy="{y:.0f}" rx="{rnd.uniform(5, 10):.0f}" ry="{rnd.uniform(3, 6):.0f}" fill="#c9b48a" opacity=".7"/>' for x, y in ((rnd.uniform(0, W_), rnd.uniform(150, 680)) for _ in range(30)))
# 城墙：砖缝 + 垛口
bricks = ''
for row, y in enumerate(range(700, 1280, 44)):
    off = 0 if row % 2 == 0 else 44
    for x in range(-44 + off, W_ + 44, 88):
        bricks += f'<rect x="{x + 3}" y="{y + 3}" width="82" height="38" rx="6" fill="#d9a066" opacity="{rnd.uniform(.5, .9):.2f}"/>'
merlons = ''.join(f'<rect x="{x}" y="664" width="56" height="44" rx="6" fill="#e3b07a" stroke="{INK}" stroke-width="4"/>' for x in range(-20, W_, 84) if not 300 < x + 28 < 420)
gate = (f'<path d="M296 720 L296 650 Q360 590 424 650 L424 720Z" fill="#6b3f1f" stroke="{INK}" stroke-width="6"/>'
        f'<path d="M312 720 L312 656 Q360 612 408 656 L408 720Z" fill="#8a5a2b"/>'
        + ''.join(f'<path d="M{x} 640 L{x} 720" stroke="{INK}" stroke-width="3" opacity=".5"/>' for x in (336, 360, 384))
        + ''.join(f'<circle cx="{x}" cy="{y}" r="4" fill="#FFC93C" stroke="{INK}" stroke-width="1.5"/>' for x in (324, 396) for y in (672, 700))
        + f'<path d="M280 650 Q360 560 440 650" stroke="#e3b07a" stroke-width="16" fill="none"/><path d="M280 650 Q360 560 440 650" stroke="{INK}" stroke-width="4" fill="none"/>'
        + f'<path d="M340 584 L360 556 L380 584" fill="#E84A7F" stroke="{INK}" stroke-width="3"/><path d="M360 556 L360 530" stroke="{INK}" stroke-width="3"/><path d="M360 530 L384 538 L360 546Z" fill="#FF9F1C" stroke="{INK}" stroke-width="2"/>')
save('qila_bg', 'bg_qila', W_, H_,
     f'<rect width="{W_}" height="700" fill="url(#sky)"/>'
     f'<rect y="140" width="{W_}" height="560" fill="#7ac35a"/>{grass}{stones}'
     f'<path d="{road}" stroke="{INK}" stroke-width="96" fill="none" stroke-linejoin="round" opacity=".9"/>'
     f'<path d="{road}" stroke="#e8c98f" stroke-width="86" fill="none" stroke-linejoin="round"/>'
     f'<path d="{road}" stroke="#d9b475" stroke-width="40" fill="none" stroke-linejoin="round" stroke-dasharray="2 22" stroke-linecap="round"/>'
     f'{trees}'
     f'<rect y="700" width="{W_}" height="580" fill="#c98a52"/>{bricks}'
     f'<rect y="700" width="{W_}" height="12" fill="{INK}" opacity=".3"/>{merlons}{gate}'
     f'<rect y="1140" width="{W_}" height="140" fill="#1D2B53" opacity=".55"/>',
     '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7FD1F2"/><stop offset="1" stop-color="#bfe9f7"/></linearGradient>')

# ═══════════════════════════════════════ Bagh Bachao
BS = 104  # 作物图块
POT = ['#B07A45', '#9AA3B5', '#D9834A', '#FFC93C', '#8FE3FF']  # 5 级花盆


def pot(level):
    c = POT[level - 1]
    s = (f'<ellipse cx="52" cy="96" rx="30" ry="6" fill="{INK}" opacity=".25"/>'
         f'<path d="M28 72 L34 96 L70 96 L76 72Z" fill="{c}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
         f'<rect x="24" y="66" width="56" height="10" rx="5" fill="{shade(c, -.15)}" stroke="{INK}" stroke-width="4"/>'
         f'<path d="M34 78 L38 92" stroke="#fff" stroke-width="3" opacity=".35" stroke-linecap="round"/>')
    if level >= 3:
        s += f'<path d="M32 84 Q52 90 72 84" stroke="{shade(c, .5)}" stroke-width="3" fill="none"/>'
    if level >= 4:
        s += ''.join(f'<circle cx="{x}" cy="71" r="2.6" fill="#fff" opacity=".8"/>' for x in (34, 44, 60, 70))
    return s


def leaves(n, col='#5BBA47', y0=64, spread=26, size=12):
    s = ''
    for i in range(n):
        a = (i - (n - 1) / 2) * (1.6 / max(1, n - 1)) - math.pi / 2
        x, y = 52 + math.cos(a) * spread, y0 + math.sin(a) * spread * .8
        s += (f'<path d="M52 {y0} Q{(52 + x) / 2 - 6:.0f} {(y0 + y) / 2:.0f} {x:.1f} {y:.1f}" stroke="{INK}" stroke-width="5" fill="none" stroke-linecap="round"/>'
              f'<path d="M52 {y0} Q{(52 + x) / 2 - 6:.0f} {(y0 + y) / 2:.0f} {x:.1f} {y:.1f}" stroke="#3f8f3a" stroke-width="2.5" fill="none" stroke-linecap="round"/>'
              f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{size}" ry="{size * .55:.1f}" fill="{col}" stroke="{INK}" stroke-width="3" transform="rotate({math.degrees(a):.0f} {x:.1f} {y:.1f})"/>')
    return s


def face(cx, cy, s=1, mood='happy'):
    e = (f'<circle cx="{cx - 6 * s:.1f}" cy="{cy}" r="{3 * s:.1f}" fill="{INK}"/><circle cx="{cx + 6 * s:.1f}" cy="{cy}" r="{3 * s:.1f}" fill="{INK}"/>'
         f'<circle cx="{cx - 7 * s:.1f}" cy="{cy - 1.2 * s:.1f}" r="{1 * s:.1f}" fill="#fff"/><circle cx="{cx + 5 * s:.1f}" cy="{cy - 1.2 * s:.1f}" r="{1 * s:.1f}" fill="#fff"/>')
    if mood == 'fierce':
        e += f'<path d="M{cx - 10 * s:.1f} {cy - 6 * s:.1f} L{cx - 3 * s:.1f} {cy - 4 * s:.1f} M{cx + 10 * s:.1f} {cy - 6 * s:.1f} L{cx + 3 * s:.1f} {cy - 4 * s:.1f}" stroke="{INK}" stroke-width="{2.2 * s:.1f}" stroke-linecap="round"/>'
    return e + f'<path d="M{cx - 4 * s:.1f} {cy + 5 * s:.1f} Q{cx} {cy + 9 * s:.1f} {cx + 4 * s:.1f} {cy + 5 * s:.1f}" stroke="{INK}" stroke-width="{2 * s:.1f}" fill="none" stroke-linecap="round"/>'


def chili(x, y, a, size, col, fire=False):
    s = f'<g transform="translate({x} {y}) rotate({a}) scale({size})">'
    if fire:
        s += '<path d="M0 -4 Q-14 18 0 40 Q14 18 0 -4Z" fill="#FFC93C" opacity=".55"/>'
    s += (f'<path d="M-6 0 Q-9 20 0 34 Q4 24 6 0Z" fill="{col}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
          f'<path d="M-6 0 Q0 -6 6 0" stroke="#3f8f3a" stroke-width="5" fill="none" stroke-linecap="round"/>'
          f'<path d="M-3 6 Q-4 16 -1 22" stroke="#fff" stroke-width="2" fill="none" opacity=".5"/></g>')
    return s


def p_mirchi(L):
    n = [1, 1, 2, 2, 3][L - 1]
    col = '#F2542D' if L < 4 else '#ff3b2f'
    s = leaves(3 + (L >= 3), size=11 + L)
    s += f'<circle cx="52" cy="58" r="13" fill="#8ad56f" stroke="{INK}" stroke-width="3"/>' + face(52, 57, .9, 'fierce' if L >= 3 else 'happy')
    spots = {1: [(74, 22, -20)], 2: [(30, 24, 20), (74, 22, -20)], 3: [(28, 26, 24), (52, 8, 0), (76, 24, -24)]}[n]
    for x, y, a in spots:
        s += chili(x, y, a, 1.15 + .07 * L, col, fire=L >= 4)
    return s


def p_matka(L):
    big = 1 + .06 * (L - 1)
    c = ['#c2703a', '#c2703a', '#d9834a', '#e09a3a', '#4fb7d9'][L - 1]
    s = f'<g transform="translate(52 66) scale({big:.2f}) translate(-52 -66)">'
    s += (f'<path d="M34 34 Q22 46 26 62 Q32 82 52 82 Q72 82 78 62 Q82 46 70 34Z" fill="{c}" stroke="{INK}" stroke-width="4"/>'
          f'<rect x="36" y="26" width="32" height="10" rx="4" fill="{shade(c, -.2)}" stroke="{INK}" stroke-width="4"/>'
          f'<path d="M30 52 Q52 60 74 52" stroke="#fff4dc" stroke-width="3" fill="none" opacity=".75"/>'
          + hi(38, 48, 5, 9, .4, 20) + face(52, 64, .9))
    drops = L
    for i in range(drops):
        x = 52 + (i - (drops - 1) / 2) * 10
        y = 18 - (i % 2) * 6
        s += f'<path d="M{x} {y - 8} Q{x - 6} {y + 1} {x} {y + 4} Q{x + 6} {y + 1} {x} {y - 8}Z" fill="#7FD1F2" stroke="{INK}" stroke-width="2"/>'
    if L >= 3:
        s += f'<path d="M24 76 Q14 70 18 58 M80 76 Q90 70 86 58" stroke="#5BBA47" stroke-width="5" fill="none" stroke-linecap="round"/>'
    s += '</g>'
    return s


def p_kaddu(L):
    w = 30 + L * 3
    c = ['#FF9F1C', '#FF9F1C', '#f08a24', '#e0761a', '#c9561a'][L - 1]
    s = ''
    if L >= 2:  # 刺
        for i in range(6 + L * 2):
            a = math.pi + i * math.pi / (5 + L * 2)
            x, y = 52 + math.cos(a) * (w + 4), 60 + math.sin(a) * (w * .78 + 4)
            s += f'<path d="M{52 + math.cos(a) * (w - 4):.1f} {60 + math.sin(a) * (w * .78 - 4):.1f} L{x + math.cos(a) * 6:.1f} {y + math.sin(a) * 6:.1f}" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>'
    for dx in (-w * .5, w * .5, 0):
        s += f'<ellipse cx="{52 + dx:.1f}" cy="60" rx="{w * .55:.1f}" ry="{w * .78:.1f}" fill="{c}" stroke="{INK}" stroke-width="4"/>'
    s += f'<path d="M52 {60 - w * .78:.1f} Q48 {48 - w:.1f} 58 {44 - w:.1f}" stroke="#3f8f3a" stroke-width="6" fill="none" stroke-linecap="round"/>'
    s += hi(40, 46, 6, 10, .4, 20) + face(52, 62, 1.1, 'fierce' if L >= 2 else 'happy')
    if L >= 3:  # 回血：小叶子
        s += f'<path d="M70 {58 - w:.1f} Q80 {52 - w:.1f} 78 {64 - w:.1f}Z" fill="#5BBA47" stroke="{INK}" stroke-width="2.5"/>'
    if L >= 5:  # 引信
        s += f'<path d="M58 {44 - w:.1f} Q70 {34 - w:.1f} 66 {26 - w:.1f}" stroke="{INK}" stroke-width="3" fill="none"/><circle cx="66" cy="{24 - w:.1f}" r="5" fill="#FFC93C" stroke="#F2542D" stroke-width="2"/>'
    return s


def p_pudina(L):
    n = 4 + L
    col = ['#6fd18c', '#5bc47c', '#43b26a', '#2ea05c', '#7fe0ff'][L - 1]
    s = leaves(n, col, 64, 22 + L * 2, 10 + L)
    s += f'<circle cx="52" cy="56" r="12" fill="{col}" stroke="{INK}" stroke-width="3"/>' + face(52, 55, .85)
    if L >= 3:  # 凉风
        for i in range(L - 1):
            y = 30 + i * 8
            s += f'<path d="M70 {y} Q84 {y - 6} 94 {y} Q86 {y + 2} 80 {y + 1}" stroke="#bfefff" stroke-width="3" fill="none" stroke-linecap="round"/>'
    if L >= 5:
        s += snow(26, 26, 8, '#e8f8ff')
    return s


def p_nariyal(L):
    n = [1, 2, 2, 3, 4][L - 1]
    s = (f'<path d="M52 70 Q50 44 54 26" stroke="{INK}" stroke-width="10" fill="none" stroke-linecap="round"/>'
         f'<path d="M52 70 Q50 44 54 26" stroke="#a66b3a" stroke-width="6" fill="none" stroke-linecap="round"/>')
    for i in range(5 + (L >= 3)):
        a = math.pi + i * math.pi / (4 + (L >= 3))
        x, y = 54 + math.cos(a) * 40, 26 + math.sin(a) * 16 + 8
        s += f'<path d="M54 26 Q{(54 + x) / 2:.0f} {min(y, 26) - 14:.0f} {x:.0f} {y:.0f}" stroke="{INK}" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M54 26 Q{(54 + x) / 2:.0f} {min(y, 26) - 14:.0f} {x:.0f} {y:.0f}" stroke="#5BBA47" stroke-width="5" fill="none" stroke-linecap="round"/>'
    for i in range(n):
        x = 54 + (i - (n - 1) / 2) * 13
        y = 36 + (i % 2) * 5
        s += f'<circle cx="{x}" cy="{y}" r="{8 + L * .6:.1f}" fill="#7a4a24" stroke="{INK}" stroke-width="3"/>' + hi(x - 3, y - 3, 2.5, 1.5, .5)
    if L >= 4:
        s += f'<path d="M20 60 l4 -8 l4 8 l8 0 l-6 5 l2 8 l-8 -4 l-8 4 l2 -8 l-6 -5Z" fill="#FFC93C" stroke="{INK}" stroke-width="1.5"/>'
    return s


def p_haldi(L):
    R = 18 + L * 2
    s = ''
    if L >= 2:
        for i in range(6 + L):
            a = i * 2 * math.pi / (6 + L)
            s += f'<circle cx="{52 + math.cos(a) * (R + 12):.1f}" cy="{56 + math.sin(a) * (R + 8):.1f}" r="{2.5 + (i % 2)}" fill="#FFC93C" opacity=".8"/>'
    for i in range(5):
        a = i * 2 * math.pi / 5 - math.pi / 2
        x, y = 52 + math.cos(a) * R * .7, 56 + math.sin(a) * R * .7
        s += f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{R * .55:.1f}" ry="{R * .32:.1f}" fill="#FFC93C" stroke="{INK}" stroke-width="3" transform="rotate({math.degrees(a):.0f} {x:.1f} {y:.1f})"/>'
    s += f'<circle cx="52" cy="56" r="{R * .5:.1f}" fill="#FF9F1C" stroke="{INK}" stroke-width="3"/>' + face(52, 56, .85)
    if L >= 4:
        s += f'<circle cx="52" cy="56" r="{R + 16}" fill="none" stroke="#FFC93C" stroke-width="3" stroke-dasharray="4 7" opacity=".8"/>'
    if L >= 5:
        s += f'<circle cx="52" cy="56" r="{R + 22}" fill="none" stroke="#FF9F1C" stroke-width="2" stroke-dasharray="3 9" opacity=".7"/>'
    return s


BPLANT = {'mirchi': p_mirchi, 'matka': p_matka, 'kaddu': p_kaddu, 'pudina': p_pudina, 'nariyal': p_nariyal, 'haldi': p_haldi}
LV5 = [1, 2, 3, 5, 7]  # 5 级作物借用 7 档材质里的哪一档
for pid, fn in BPLANT.items():
    for L in range(1, 6):
        a, d = aura(52, 52, 52, LV5[L - 1], 'a')
        body = a + pot(L) + fn(L) + ''.join(
            f'<circle cx="{52 + (i - (L - 1) / 2) * 10:.1f}" cy="98" r="4.5" fill="{POT[L - 1]}" stroke="{INK}" stroke-width="2"/>' for i in range(L))
        save('bagh', f'p_{pid}_{L}', BS, BS, body, d)
    # 种子卡上用的图标（1 级的样子，无花盆）
    save('bagh', f'seed_{pid}', 80, 80, f'<g transform="translate(-12 -14)">{fn(1)}</g>')

# 害虫（卡通化）
BE = 92


def legs(n, y, x0, x1, col=INK):
    return ''.join(f'<path d="M{x0 + i * (x1 - x0) / max(1, n - 1):.0f} {y} l-4 12" stroke="{col}" stroke-width="3.5" stroke-linecap="round"/>' for i in range(n))


save('bagh', 'x_beetle', BE, BE,
     f'<ellipse cx="50" cy="82" rx="30" ry="6" fill="{INK}" opacity=".25"/>' + legs(3, 66, 34, 66)
     + f'<ellipse cx="52" cy="56" rx="30" ry="22" fill="#5d3a8a" stroke="{INK}" stroke-width="4"/><path d="M52 36 L52 78" stroke="{INK}" stroke-width="3"/>'
     + hi(40, 46, 8, 4, .4)
     + f'<circle cx="22" cy="56" r="14" fill="#3a2560" stroke="{INK}" stroke-width="4"/>' + eyes(20, 54, 5, 4, -1, True)
     + f'<path d="M14 44 Q6 30 12 24 M24 42 Q22 28 30 24" stroke="{INK}" stroke-width="3" fill="none" stroke-linecap="round"/>')
save('bagh', 'x_locust', BE, BE,
     f'<ellipse cx="50" cy="82" rx="30" ry="5" fill="{INK}" opacity=".25"/>'
     f'<path d="M48 56 Q60 30 86 40 Q70 52 60 60Z" fill="#d8e88a" stroke="{INK}" stroke-width="3" opacity=".9"/>'
     + f'<ellipse cx="54" cy="62" rx="30" ry="12" fill="#a3c93a" stroke="{INK}" stroke-width="4"/>'
     + f'<path d="M64 66 L80 50 L88 74" stroke="{INK}" stroke-width="4" fill="none" stroke-linejoin="round"/>'
     + f'<circle cx="24" cy="58" r="12" fill="#a3c93a" stroke="{INK}" stroke-width="4"/>' + eyes(22, 56, 4, 3.5, -1, True)
     + f'<path d="M16 48 Q8 34 2 32" stroke="{INK}" stroke-width="3" fill="none"/>'
     f'<path d="M6 76 Q2 70 10 68 M2 64 Q-2 60 6 58" stroke="#FFC93C" stroke-width="2" opacity=".6"/>')
save('bagh', 'x_hopper', BE, BE,
     f'<ellipse cx="50" cy="82" rx="30" ry="5" fill="{INK}" opacity=".25"/>'
     + f'<ellipse cx="54" cy="58" rx="28" ry="14" fill="#1FA398" stroke="{INK}" stroke-width="4"/>'
     + f'<path d="M66 56 L84 30 L90 78" stroke="{INK}" stroke-width="7" fill="none" stroke-linejoin="round"/><path d="M66 56 L84 30 L90 78" stroke="#4fd0c0" stroke-width="3.5" fill="none" stroke-linejoin="round"/>'
     + legs(2, 68, 40, 54) + f'<circle cx="26" cy="54" r="13" fill="#1FA398" stroke="{INK}" stroke-width="4"/>' + eyes(24, 52, 5, 4, -1, False)
     + f'<path d="M18 42 Q14 26 24 18" stroke="{INK}" stroke-width="3" fill="none"/>')
save('bagh', 'x_snail', BE, BE,
     f'<ellipse cx="50" cy="82" rx="36" ry="6" fill="{INK}" opacity=".25"/>'
     f'<path d="M8 78 Q6 60 20 58 L80 74 Q86 80 76 82 L12 82Z" fill="#c9b48a" stroke="{INK}" stroke-width="4"/>'
     f'<circle cx="54" cy="50" r="28" fill="#b07a45" stroke="{INK}" stroke-width="4"/>'
     f'<path d="M54 50 m0 -18 a18 18 0 1 1 -18 18 a12 12 0 1 1 12 -12 a6 6 0 1 1 -6 6" stroke="{INK}" stroke-width="3" fill="none"/>'
     + hi(42, 34, 8, 4, .4)
     + f'<path d="M16 60 L10 40 M24 60 L22 40" stroke="{INK}" stroke-width="3"/><circle cx="10" cy="38" r="5" fill="#fff" stroke="{INK}" stroke-width="2"/><circle cx="22" cy="38" r="5" fill="#fff" stroke="{INK}" stroke-width="2"/><circle cx="9" cy="38" r="2.2" fill="{INK}"/><circle cx="21" cy="38" r="2.2" fill="{INK}"/>')
save('bagh', 'x_cater', BE, BE,
     f'<ellipse cx="50" cy="82" rx="38" ry="5" fill="{INK}" opacity=".25"/>'
     + ''.join(f'<circle cx="{78 - i * 14}" cy="{66 - (i % 2) * 6}" r="12" fill="{"#E84A7F" if i % 2 else "#ff7aa8"}" stroke="{INK}" stroke-width="3.5"/>' for i in range(4, -1, -1))
     + f'<circle cx="18" cy="56" r="14" fill="#E84A7F" stroke="{INK}" stroke-width="4"/>' + eyes(16, 54, 5, 4, -1, True)
     + f'<path d="M12 42 L8 32 M22 42 L24 32" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>')
save('bagh', 'x_moth', BE, BE,
     f'<ellipse cx="50" cy="86" rx="22" ry="4" fill="{INK}" opacity=".15"/>'
     f'<path d="M46 44 Q30 6 66 14 Q70 34 52 46Z" fill="#c8a4f0" stroke="{INK}" stroke-width="3.5"/>'
     f'<path d="M46 50 Q26 70 54 78 Q64 64 52 50Z" fill="#b68ee8" stroke="{INK}" stroke-width="3.5"/>'
     f'<circle cx="56" cy="26" r="6" fill="#FFC93C" stroke="{INK}" stroke-width="2"/>'
     + f'<ellipse cx="44" cy="48" rx="22" ry="9" fill="#7B4FC9" stroke="{INK}" stroke-width="4"/>'
     + f'<circle cx="20" cy="46" r="10" fill="#7B4FC9" stroke="{INK}" stroke-width="4"/>' + eyes(18, 45, 4, 3.2, -1, False)
     + f'<path d="M14 38 Q6 26 14 20 M22 37 Q24 24 32 22" stroke="{INK}" stroke-width="2.5" fill="none"/>')
save('bagh', 'x_larva', 60, 60,
     f'<ellipse cx="30" cy="52" rx="20" ry="4" fill="{INK}" opacity=".25"/>'
     + ''.join(f'<circle cx="{46 - i * 9}" cy="40" r="8" fill="#ff9ec0" stroke="{INK}" stroke-width="3"/>' for i in range(3, -1, -1))
     + f'<circle cx="12" cy="38" r="9" fill="#ff7aa8" stroke="{INK}" stroke-width="3"/><circle cx="10" cy="36" r="2.4" fill="{INK}"/>')
BB = 170
save('bagh', 'x_stag', BB, BB,
     f'<ellipse cx="92" cy="156" rx="64" ry="9" fill="{INK}" opacity=".3"/>'
     + ''.join(f'<path d="M{70 + i * 26} 128 l-8 22" stroke="{INK}" stroke-width="6" stroke-linecap="round"/>' for i in range(3))
     + f'<ellipse cx="100" cy="96" rx="58" ry="42" fill="#2e2350" stroke="{INK}" stroke-width="6"/><path d="M100 56 L100 138" stroke="#5d4a8a" stroke-width="4"/>'
     + hi(80, 76, 16, 8, .35)
     + ''.join(f'<path d="M36 {96 + k * 12} Q-2 {96 + k * 30} 14 {96 + k * 56} Q20 {96 + k * 40} 30 {96 + k * 36}" stroke="{INK}" stroke-width="14" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
               f'<path d="M36 {96 + k * 12} Q-2 {96 + k * 30} 14 {96 + k * 56} Q20 {96 + k * 40} 30 {96 + k * 36}" stroke="#c9962a" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' for k in (-1, 1))
     + f'<circle cx="46" cy="96" r="24" fill="#3a2d63" stroke="{INK}" stroke-width="5"/>'
     + f'<path d="M30 70 L36 58 L44 68 L52 56 L58 70" fill="#FFC93C" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
     + eyes(44, 94, 8, 6, -1, True))

# 弹道
save('bagh', 'seedshot', 26, 26, f'<circle cx="13" cy="13" r="8" fill="#F2542D" stroke="{INK}" stroke-width="3"/>' + hi(10, 10, 3, 2, .6))
save('bagh', 'seedfire', 40, 26, f'<path d="M2 13 Q16 2 30 8 Q24 13 30 18 Q16 24 2 13Z" fill="#FFC93C" opacity=".7"/><circle cx="28" cy="13" r="9" fill="#ff3b2f" stroke="{INK}" stroke-width="3"/>')
save('bagh', 'coco', 36, 36, f'<circle cx="18" cy="18" r="14" fill="#7a4a24" stroke="{INK}" stroke-width="3.5"/><circle cx="14" cy="14" r="2.5" fill="{INK}"/><circle cx="21" cy="13" r="2.5" fill="{INK}"/><circle cx="17" cy="20" r="2.5" fill="{INK}"/>')
save('bagh', 'wind', 64, 32, ''.join(f'<path d="M4 {8 + i * 8} Q24 {2 + i * 8} 44 {8 + i * 8} Q56 {12 + i * 8} 60 {6 + i * 8}" stroke="#bfefff" stroke-width="4" fill="none" stroke-linecap="round" opacity="{.9 - i * .2:.1f}"/>' for i in range(3)))
save('bagh', 'puff', 64, 64, '<circle cx="32" cy="32" r="30" fill="url(#pf)"/>',
     '<radialGradient id="pf"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>')
save('bagh', 'drop', 28, 34, f'<path d="M14 2 Q2 18 4 24 Q6 32 14 32 Q22 32 24 24 Q26 18 14 2Z" fill="#7FD1F2" stroke="{INK}" stroke-width="3"/>' + hi(10, 20, 3, 5, .6, 10))
save('bagh', 'coin', 44, 44, f'<circle cx="22" cy="22" r="18" fill="#FFC93C" stroke="{INK}" stroke-width="3.5"/><circle cx="22" cy="22" r="11" fill="none" stroke="#e0a520" stroke-width="3"/>' + hi(16, 15, 5, 3, .6))
save('bagh', 'heart', 48, 44, f'<path d="M24 40 C4 26 2 14 10 8 C18 2 24 10 24 12 C24 10 30 2 38 8 C46 14 44 26 24 40Z" fill="#E84A7F" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/>' + hi(14, 14, 5, 3, .55))
save('bagh', 'heart_off', 48, 44, f'<path d="M24 40 C4 26 2 14 10 8 C18 2 24 10 24 12 C24 10 30 2 38 8 C46 14 44 26 24 40Z" fill="#3a3355" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round" opacity=".7"/>')
save('bagh', 'tile', 88, 112, f'<rect x="3" y="3" width="82" height="106" rx="12" fill="#000" opacity=".07"/>')
save('bagh', 'tile_hi', 88, 112, f'<rect x="3" y="3" width="82" height="106" rx="14" fill="#FFC93C" opacity=".28" stroke="#FFC93C" stroke-width="5"/>')
save('bagh', 'warn', 44, 44, f'<circle cx="22" cy="22" r="18" fill="#F2542D" stroke="{INK}" stroke-width="3.5"/><path d="M22 10 L22 25" stroke="#fff" stroke-width="5" stroke-linecap="round"/><circle cx="22" cy="32" r="3" fill="#fff"/>')
save('bagh', 'card', 170, 150,
     f'<rect x="6" y="12" width="158" height="132" rx="24" fill="{INK}" opacity=".3"/>'
     f'<rect x="6" y="6" width="158" height="132" rx="24" fill="#FFF4DC" stroke="{INK}" stroke-width="4"/>'
     f'<rect x="16" y="16" width="138" height="80" rx="16" fill="#c8e8a8"/>')
save('bagh', 'bucket', 96, 96,
     f'<path d="M22 34 L30 84 L66 84 L74 34Z" fill="#9AA3B5" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/><ellipse cx="48" cy="34" rx="26" ry="8" fill="#7FD1F2" stroke="{INK}" stroke-width="4"/>'
     f'<path d="M22 34 Q48 0 74 34" stroke="{INK}" stroke-width="4" fill="none"/>' + hi(34, 52, 4, 12, .4, 0))

# 背景：上面是天空和篱笆，中间 5 行菜地，左边是小屋门口
rnd = random.Random(5)
GX, GY, CW, RH = 84, 236, 88, 112
rows = ''
for r in range(5):
    y = GY + r * RH
    col = '#9b6a3e' if r % 2 == 0 else '#8e5f36'
    rows += f'<rect x="{GX - 6}" y="{y + 4}" width="{7 * CW + 12}" height="{RH - 8}" rx="18" fill="{col}" stroke="{INK}" stroke-width="3" stroke-opacity=".4"/>'
    for c in range(7):
        x = GX + c * CW
        rows += f'<rect x="{x + 8}" y="{y + 14}" width="{CW - 16}" height="{RH - 28}" rx="12" fill="{shade(col, -.08) if (r + c) % 2 else shade(col, .05)}"/>'
    rows += ''.join(f'<ellipse cx="{rnd.uniform(GX, GX + 7 * CW):.0f}" cy="{rnd.uniform(y + 14, y + RH - 14):.0f}" rx="{rnd.uniform(2, 4):.1f}" ry="{rnd.uniform(1, 2):.1f}" fill="#6b4220" opacity=".6"/>' for _ in range(25))
fence = ''.join(f'<rect x="{x}" y="168" width="16" height="64" rx="5" fill="#d9a066" stroke="{INK}" stroke-width="3"/>' for x in range(80, W_, 34))
fence += f'<rect x="70" y="184" width="{W_}" height="10" rx="4" fill="#c98a52" stroke="{INK}" stroke-width="3"/><rect x="70" y="210" width="{W_}" height="10" rx="4" fill="#c98a52" stroke="{INK}" stroke-width="3"/>'
hut = (f'<rect x="-10" y="180" width="86" height="640" rx="10" fill="#e3b07a" stroke="{INK}" stroke-width="5"/>'
       + ''.join(f'<path d="M0 {y} L76 {y}" stroke="#c98a52" stroke-width="3"/>' for y in range(220, 820, 40))
       + f'<path d="M-10 200 L40 140 L90 200Z" fill="#c0392b" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
       + f'<rect x="20" y="430" width="50" height="120" rx="20" fill="#6b3f1f" stroke="{INK}" stroke-width="4"/><circle cx="60" cy="494" r="4" fill="#FFC93C"/>'
       + f'<rect x="18" y="270" width="44" height="44" rx="8" fill="#7FD1F2" stroke="{INK}" stroke-width="4"/><path d="M40 270 L40 314 M18 292 L62 292" stroke="{INK}" stroke-width="3"/>'
       + f'<rect x="18" y="660" width="44" height="44" rx="8" fill="#7FD1F2" stroke="{INK}" stroke-width="4"/><path d="M40 660 L40 704 M18 682 L62 682" stroke="{INK}" stroke-width="3"/>')
clouds = ''.join(f'<g opacity=".9"><ellipse cx="{x}" cy="{y}" rx="44" ry="16" fill="#fff"/><ellipse cx="{x + 20}" cy="{y - 10}" rx="26" ry="16" fill="#fff"/><ellipse cx="{x - 22}" cy="{y - 4}" rx="18" ry="12" fill="#fff"/></g>' for x, y in [(200, 90), (520, 60), (640, 140)])
save('bagh_bg', 'bg_bagh', W_, H_,
     f'<rect width="{W_}" height="{H_}" fill="url(#sky)"/>{clouds}'
     f'<rect y="200" width="{W_}" height="{H_}" fill="#7ac35a"/>'
     + ''.join(f'<path d="M{rnd.uniform(0, W_):.0f} {y:.0f} q3 -10 6 0 q3 -8 6 0" stroke="#3f8f3a" stroke-width="2.5" fill="none" opacity=".5"/>' for y in [rnd.uniform(820, 1280) for _ in range(60)])
     + fence + rows + hut
     + f'<rect y="830" width="{W_}" height="450" fill="#5a9a44" opacity=".55"/>',
     '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7FD1F2"/><stop offset=".2" stop-color="#bfe9f7"/></linearGradient>')

json.dump(items, open(f'{out}/manifest.json', 'w'), indent=1)
print(len(items), 'sprites')
