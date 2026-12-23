"""Gaon Raste 美术：代码绘制 SVG，按 /mnt/project-files/new-games/art-bible.md（v2）：
温暖的印度手绘绘本感 + 糖果般的立体质感。统一光源左上 45°，三段明暗 + 左上高光 + 右下暖色反光边 + 接触阴影，
暗面往紫/深蓝偏，Ink Navy 外描边粗、内结构线细（用暗面色）。陶土墙用低强度 feTurbulence 颗粒。

俯视略带 3/4 的村庄：五种人家（屋顶形状 + 颜色 + 门牌图标三重区分，照顾色弱）和对应的五种目的地：
0 蓝 井 kuan、1 橙 集市 haat、2 玫红 庙 mandir（只画白墙小殿 + 铜铃 + 万寿菊花环，不画神像和宗教符号）、
3 绿 田 khet、4 紫 学校 pathshala。不画牛、猴、蛇、象：牛车道的演出用三轮车。
"""
import json, math, os, sys, random
out = sys.argv[1]
INK = '#1D2B53'
items = []
R = random.Random(7)


def save(pack, name, w, h, body, defs=''):
    os.makedirs(f'{out}/{pack}', exist_ok=True)
    open(f'{out}/{pack}/{name}.svg', 'w').write(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><defs>{TEX}{defs}</defs>{body}</svg>')
    items.append({'pack': pack, 'name': name, 'w': w, 'h': h})


def rgb(h):
    h = h.lstrip('#'); return [int(h[i:i + 2], 16) for i in (0, 2, 4)]


def hexc(c):
    return '#%02x%02x%02x' % tuple(max(0, min(255, int(v))) for v in c)


def mix(a, b, t):
    A, B = rgb(a), rgb(b); return hexc([A[i] + (B[i] - A[i]) * t for i in range(3)])


def lit(c, t=.35):
    """亮面：往暖黄偏。"""
    return mix(c, '#FFF3B0', t)


def dk(c, t=.35):
    """暗面：往紫/深蓝偏，不加黑。"""
    return mix(mix(c, '#5B2A6E', t * .6), '#1D2B53', t * .45)


def g3(gid, c, vert=False, a=.38, b=.38):
    """三段渐变：左上亮 → 固有色 → 右下暗。"""
    x2, y2 = ('0', '1') if vert else ('1', '1')
    return (f'<linearGradient id="{gid}" x1="0" y1="0" x2="{x2}" y2="{y2}"><stop offset="0" stop-color="{lit(c, a)}"/>'
            f'<stop offset=".5" stop-color="{c}"/><stop offset="1" stop-color="{dk(c, b)}"/></linearGradient>')


def rg3(gid, c, cx=.36, cy=.32, a=.45, b=.4):
    return (f'<radialGradient id="{gid}" cx="{cx}" cy="{cy}" r=".75"><stop offset="0" stop-color="{lit(c, a)}"/>'
            f'<stop offset=".55" stop-color="{c}"/><stop offset="1" stop-color="{dk(c, b)}"/></radialGradient>')


def hi(x, y, rx, ry, op=.45, rot=-30):
    return f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="#fff" opacity="{op}" transform="rotate({rot} {x:.1f} {y:.1f})"/>'


def shadow(x, y, rx, ry, op=.22):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{INK}" opacity="{op}"/>'


def sparkle(x, y, r, col='#fff', op=.95):
    pts = []
    for i in range(8):
        a = math.radians(i * 45); rr = r if i % 2 == 0 else r * .28
        pts.append(f'{x + math.cos(a) * rr:.1f},{y + math.sin(a) * rr:.1f}')
    return f'<polygon points="{" ".join(pts)}" fill="{col}" opacity="{op}"/>'


# 陶土/布料颗粒：灰度噪声乘到原图上，再裁回原形状（渲染时烘焙）
TEX = ('<filter id="tex" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3" result="n"/>'
       '<feColorMatrix in="n" type="matrix" values=".33 .33 .33 0 0 .33 .33 .33 0 0 .33 .33 .33 0 0 0 0 0 0 1" result="g"/>'
       '<feComposite in="SourceGraphic" in2="g" operator="arithmetic" k1=".35" k2=".82" k3="0" k4="0" result="c"/>'
       '<feComposite in="c" in2="SourceAlpha" operator="in"/></filter>'
       '<filter id="soft"><feGaussianBlur stdDeviation="2.2"/></filter>'
       '<filter id="blur6"><feGaussianBlur stdDeviation="6"/></filter>')

KIND = [  # 颜色、名字
    ('#3FA7E0', 'water'), ('#FF9F1C', 'haat'), ('#E84A7F', 'mandir'), ('#5BBA47', 'khet'), ('#8E5BD6', 'school')]
SKIN = ['#8D5A3B', '#B07850', '#6E4329', '#C68E62', '#9A6644']
SW = 5  # 外描边
IW = 2  # 内线


def ol(d, fill, w=SW, extra=''):
    return f'<path d="{d}" fill="{fill}" stroke="{INK}" stroke-width="{w}" stroke-linejoin="round" {extra}/>'


# ═══════════════════════════ 小图标（需求、门牌、卡片共用的画法）
def icon_body(k, cx, cy, s):
    """以 (cx,cy) 为中心、约 s 大小的图标（不含底座）。"""
    c = KIND[k][0]
    if k == 0:  # 陶罐 matka + 水滴
        return (f'<ellipse cx="{cx}" cy="{cy + s * .08}" rx="{s * .36}" ry="{s * .34}" fill="url(#ic0)" stroke="{INK}" stroke-width="{s * .05}"/>'
                f'<rect x="{cx - s * .15}" y="{cy - s * .36}" width="{s * .3}" height="{s * .14}" rx="{s * .04}" fill="#C8643A" stroke="{INK}" stroke-width="{s * .045}"/>'
                f'<path d="M{cx - s * .34} {cy + s * .02} Q{cx} {cy + s * .14} {cx + s * .34} {cy + s * .02}" fill="none" stroke="#FFE2B0" stroke-width="{s * .04}" opacity=".8"/>'
                + hi(cx - s * .14, cy - s * .06, s * .1, s * .06, .5) +
                f'<path d="M{cx + s * .26} {cy - s * .44} q{s * .11} {s * .15} 0 {s * .2} q-{s * .11} -{s * .05} 0 -{s * .2}z" fill="url(#ic0w)" stroke="{INK}" stroke-width="{s * .035}"/>')
    if k == 1:  # 菜篮：茄子、辣椒、西红柿
        return (f'<circle cx="{cx - s * .14}" cy="{cy - s * .1}" r="{s * .14}" fill="#E8402F" stroke="{INK}" stroke-width="{s * .035}"/>'
                f'<ellipse cx="{cx + s * .12}" cy="{cy - s * .14}" rx="{s * .1}" ry="{s * .2}" fill="#7B4FC9" stroke="{INK}" stroke-width="{s * .035}" transform="rotate(25 {cx + s * .12} {cy - s * .14})"/>'
                f'<path d="M{cx - s * .02} {cy - s * .22} q{s * .1} {s * .02} {s * .06} {s * .22}" stroke="#4E9F3D" stroke-width="{s * .06}" fill="none" stroke-linecap="round"/>'
                + ol(f'M{cx - s * .4} {cy - s * .02} L{cx + s * .4} {cy - s * .02} L{cx + s * .3} {cy + s * .36} L{cx - s * .3} {cy + s * .36}Z', 'url(#ic1)', s * .05) +
                ''.join(f'<path d="M{cx - s * .36 + i * s * .12} {cy + s * .04} L{cx - s * .3 + i * s * .12} {cy + s * .32}" stroke="{dk("#D08A3A", .4)}" stroke-width="{s * .025}"/>' for i in range(7))
                + hi(cx - s * .22, cy + s * .06, s * .1, s * .04, .45, 0))
    if k == 2:  # 万寿菊花 + 小铜铃
        petals = ''.join(f'<ellipse cx="{cx + math.cos(a) * s * .2:.1f}" cy="{cy - s * .04 + math.sin(a) * s * .2:.1f}" rx="{s * .15}" ry="{s * .11}" fill="url(#ic2p)" stroke="{INK}" stroke-width="{s * .03}" transform="rotate({math.degrees(a):.0f} {cx + math.cos(a) * s * .2:.1f} {cy - s * .04 + math.sin(a) * s * .2:.1f})"/>'
                         for a in [i * math.pi / 5 for i in range(10)])
        return (petals + f'<circle cx="{cx}" cy="{cy - s * .04}" r="{s * .16}" fill="url(#ic2c)" stroke="{INK}" stroke-width="{s * .035}"/>'
                + hi(cx - s * .06, cy - s * .1, s * .06, s * .04, .55)
                + f'<path d="M{cx + s * .22} {cy + s * .2} q{s * .12} 0 {s * .14} {s * .2} h-{s * .28} q{s * .02} -{s * .2} {s * .14} -{s * .2}z" fill="url(#ic2b)" stroke="{INK}" stroke-width="{s * .035}"/>'
                + f'<circle cx="{cx + s * .22}" cy="{cy + s * .43}" r="{s * .035}" fill="{INK}"/>')
    if k == 3:  # 麦穗一束
        st = ''
        for j, a in enumerate([-22, -8, 6, 20]):
            x0, y0 = cx + math.sin(math.radians(a)) * s * .1, cy + s * .4
            x1, y1 = cx + math.sin(math.radians(a)) * s * .45, cy - s * .3
            st += f'<path d="M{x0:.1f} {y0:.1f} L{x1:.1f} {y1 + s * .18:.1f}" stroke="#7A9A2E" stroke-width="{s * .035}"/>'
            for q in range(5):
                yy = y1 + q * s * .065
                for sgn in (-1, 1):
                    st += f'<ellipse cx="{x1 + sgn * s * .035:.1f}" cy="{yy:.1f}" rx="{s * .035}" ry="{s * .06}" fill="url(#ic3)" stroke="{INK}" stroke-width="{s * .018}" transform="rotate({a + sgn * 25} {x1 + sgn * s * .035:.1f} {yy:.1f})"/>'
        return st + f'<rect x="{cx - s * .14}" y="{cy + s * .14}" width="{s * .28}" height="{s * .09}" rx="{s * .03}" fill="#E8402F" stroke="{INK}" stroke-width="{s * .03}"/>'
    # k == 4 石板 + 粉笔
    return (ol(f'M{cx - s * .38} {cy - s * .3} h{s * .76} v{s * .6} h-{s * .76}z', '#C88A4E', s * .05)
            + f'<rect x="{cx - s * .3}" y="{cy - s * .22}" width="{s * .6}" height="{s * .44}" fill="url(#ic4)"/>'
            + f'<path d="M{cx - s * .22} {cy - s * .06} q{s * .08} -{s * .1} {s * .14} 0 t{s * .14} 0" stroke="#fff" stroke-width="{s * .035}" fill="none" stroke-linecap="round"/>'
            + f'<path d="M{cx - s * .2} {cy + s * .08} h{s * .3}" stroke="#fff" stroke-width="{s * .03}" stroke-linecap="round" opacity=".8"/>'
            + hi(cx - s * .18, cy - s * .14, s * .1, s * .03, .35, -10)
            + f'<rect x="{cx + s * .14}" y="{cy + s * .26}" width="{s * .26}" height="{s * .07}" rx="{s * .03}" fill="#FFF4DC" stroke="{INK}" stroke-width="{s * .025}" transform="rotate(-20 {cx + s * .27} {cy + s * .3})"/>')


ICON_DEFS = (rg3('ic0', '#C8643A') + rg3('ic0w', '#7FD1F2') + g3('ic1', '#D08A3A', True)
             + rg3('ic2p', '#FF9F1C', .4, .3) + rg3('ic2c', '#E8641C') + g3('ic2b', '#E3B23C')
             + g3('ic3', '#F2C14E') + g3('ic4', '#3B4A5E', False, .2, .3))

# 需求小牌：奶油色圆底 + 颜色描边
for k in range(5):
    c = KIND[k][0]
    save('gaon', f'icon_{k}', 72, 72,
         f'<circle cx="36" cy="38" r="31" fill="{INK}" opacity=".25"/><circle cx="36" cy="35" r="31" fill="url(#bg)" stroke="{INK}" stroke-width="3.5"/>'
         f'<circle cx="36" cy="35" r="25" fill="none" stroke="{c}" stroke-width="4"/>' + icon_body(k, 36, 36, 40) + hi(24, 20, 9, 5, .5),
         ICON_DEFS + rg3('bg', '#FFF4DC', .36, .3, .5, .15))
    # 门牌：屋顶旗子用的小图标（无底，大一点）
    save('gaon', f'mark_{k}', 96, 96, icon_body(k, 48, 48, 80), ICON_DEFS)

# ═══════════════════════════ 人家（5 种屋顶形状）
WALL = '#E9C08E'


def wall_box(x, y, w, h, wall=WALL, gid='wl'):
    """3/4 视角的墙：正面 + 右侧暗面。"""
    return (ol(f'M{x} {y} h{w} v{h} h-{w}z', f'url(#{gid})')
            + f'<rect x="{x}" y="{y + h - 12}" width="{w}" height="12" fill="{dk(wall, .3)}" opacity=".6"/>'
            + f'<path d="M{x + 4} {y + h - 3} h{w - 8}" stroke="{mix(wall, "#FFE7B5", .6)}" stroke-width="2" opacity=".8"/>')


def door(x, y, w, h, c):
    return (ol(f'M{x} {y + h} v-{h * .7} q{w / 2} -{h * .4} {w} 0 v{h * .7}z', f'url(#dr)', 3.5)
            + f'<path d="M{x + w / 2} {y + h} v-{h * .78}" stroke="{dk("#8A5A34", .4)}" stroke-width="{IW}"/>'
            + f'<path d="M{x - 3} {y + h * .26} q{w / 2 + 3} -{h * .36} {w + 6} 0" fill="none" stroke="{c}" stroke-width="5" stroke-linecap="round"/>')


def toran(x0, x1, y, c):
    """门楣上的万寿菊+芒果叶小挂串（细节）。"""
    s = ''
    n = 6
    for i in range(n):
        t = (i + .5) / n; xx = x0 + (x1 - x0) * t; yy = y + math.sin(t * math.pi) * 6
        s += f'<path d="M{xx:.1f} {yy:.1f} l-4 9 l4 3 l4 -3z" fill="#4E9F3D" stroke="{INK}" stroke-width="1.2"/>' if i % 2 else f'<circle cx="{xx:.1f}" cy="{yy + 4:.1f}" r="4.5" fill="#FF9F1C" stroke="{INK}" stroke-width="1.2"/>'
    return f'<path d="M{x0} {y} Q{(x0 + x1) / 2} {y + 12} {x1} {y}" stroke="{INK}" stroke-width="1.5" fill="none"/>' + s


def house(k):
    c = KIND[k][0]
    W, H = 170, 180
    defs = (g3('wl', WALL, False, .45, .3) + g3('rf', c, False, .45, .45) + rg3('rr', c, .35, .3, .5, .45)
            + g3('dr', '#A0683C', False, .3, .35) + g3('th', '#D9B060', False, .45, .4) + ICON_DEFS)
    b = shadow(88, 166, 72, 13)
    if k == 0:  # 圆形泥屋 + 锥形茅草顶（顶部蓝色布）
        b += (ol('M28 108 Q28 160 85 162 Q142 160 142 108 Z', 'url(#wl)', SW, 'filter="url(#tex)"')
              + ol('M28 108 Q28 160 85 162 Q142 160 142 108 Z', 'none') + door(70, 116, 30, 42, c) + toran(64, 106, 116, c)
              + ol('M10 112 Q85 140 160 112 L96 22 Q85 14 74 22 Z', 'url(#th)')
              + ''.join(f'<path d="M{85 + (i - 5) * 7} {24 + abs(i - 5) * 3} Q{85 + (i - 5) * 13} 90 {85 + (i - 5) * 15} {122 - abs(i - 5) * 2}" stroke="{dk("#D9B060", .35)}" stroke-width="{IW}" fill="none"/>' for i in range(11))
              + ol('M44 76 Q85 92 126 76 L118 64 Q85 76 52 64 Z', 'url(#rf)', 3.5)
              + hi(60, 60, 16, 30, .3, 30))
        b += f'<path d="M85 22 v-14" stroke="{INK}" stroke-width="3"/>'
    elif k == 1:  # 方屋 + 双坡瓦顶（橙）
        b += (wall_box(30, 96, 110, 64) + door(70, 118, 30, 42, c) + toran(64, 106, 118, c)
              + f'<rect x="40" y="110" width="18" height="18" rx="3" fill="{dk(WALL, .5)}" stroke="{INK}" stroke-width="3"/><path d="M49 110 v18 M40 119 h18" stroke="{WALL}" stroke-width="2"/>'
              + f'<rect x="112" y="110" width="18" height="18" rx="3" fill="{dk(WALL, .5)}" stroke="{INK}" stroke-width="3"/><path d="M121 110 v18 M112 119 h18" stroke="{WALL}" stroke-width="2"/>'
              + ol('M14 102 L40 34 L130 34 L156 102 Z', 'url(#rf)')
              + ''.join(f'<path d="M{20 + i * 9.5} 98 Q{44 + i * 8} 64 {44 + i * 8} 38" stroke="{dk(c, .3)}" stroke-width="{IW}" fill="none"/>' for i in range(14))
              + ''.join(f'<path d="M{26 + j * 3} {54 + j * 15} H{144 - j * 3}" stroke="{lit(c, .5)}" stroke-width="2" opacity=".5"/>' for j in range(3))
              + ol('M38 34 H132', 'none', 6) + hi(54, 52, 22, 8, .4, -10))
    elif k == 2:  # 平顶白屋 + 玫红圆顶小亭
        b += (wall_box(30, 92, 110, 68, '#F2E4CF', 'wl2') + door(70, 118, 30, 42, c) + toran(64, 106, 118, c)
              + ol('M22 94 H148 V82 H22 Z', f'url(#rf)', 4)
              + ''.join(f'<rect x="{26 + i * 15}" y="72" width="9" height="12" fill="{lit(c, .3)}" stroke="{INK}" stroke-width="2.5"/>' for i in range(8))
              + ol('M58 72 Q58 30 85 26 Q112 30 112 72 Z', 'url(#rr)')
              + f'<path d="M85 26 v-14" stroke="{INK}" stroke-width="3"/><circle cx="85" cy="10" r="5" fill="#FFC93C" stroke="{INK}" stroke-width="2.5"/>'
              + hi(72, 46, 8, 14, .45, 20))
        defs += g3('wl2', '#F2E4CF', False, .5, .3)
    elif k == 3:  # 四坡茅草顶 + 绿色竹帘
        b += (wall_box(30, 100, 110, 60) + door(70, 118, 30, 42, c) + toran(64, 106, 118, c)
              + ol('M8 108 Q20 56 50 34 H120 Q150 56 162 108 Q85 122 8 108 Z', 'url(#th)')
              + ''.join(f'<path d="M{14 + i * 11} {106 + math.sin(i / 13 * math.pi) * 8:.1f} q3 6 0 12" stroke="{dk("#D9B060", .3)}" stroke-width="{IW}" fill="none"/>' for i in range(14))
              + ''.join(f'<path d="M{48 + i * 7} 38 Q{40 + i * 9} 70 {28 + i * 11} 104" stroke="{dk("#D9B060", .3)}" stroke-width="1.5" fill="none" opacity=".7"/>' for i in range(11))
              + ol('M50 34 H120 L114 24 H56 Z', 'url(#rf)', 3.5) + hi(52, 60, 22, 10, .3, -20)
              + f'<rect x="36" y="110" width="24" height="26" rx="3" fill="url(#rf)" stroke="{INK}" stroke-width="3"/>'
              + ''.join(f'<path d="M36 {114 + i * 5} h24" stroke="{dk(c, .3)}" stroke-width="1.2"/>' for i in range(4)))
    else:  # 两层小楼 + 紫色栏杆屋顶
        b += (wall_box(36, 64, 98, 96, '#EED7B6', 'wl3') + door(70, 118, 30, 42, c) + toran(64, 106, 118, c)
              + ol('M28 66 H142 V52 H28 Z', 'url(#rf)', 4)
              + ''.join(f'<path d="M{34 + i * 12} 52 v-16" stroke="{INK}" stroke-width="3"/>' for i in range(10))
              + ol('M30 36 H140', 'none', 5)
              + f'<rect x="48" y="78" width="22" height="22" rx="10" fill="{dk("#EED7B6", .55)}" stroke="{INK}" stroke-width="3"/>'
              + f'<rect x="100" y="78" width="22" height="22" rx="10" fill="{dk("#EED7B6", .55)}" stroke="{INK}" stroke-width="3"/>'
              + f'<path d="M48 96 h22 M100 96 h22" stroke="{c}" stroke-width="4"/>'
              + f'<path d="M118 36 v-26" stroke="{INK}" stroke-width="3"/><path d="M118 10 l26 6 l-26 8z" fill="{c}" stroke="{INK}" stroke-width="2.5"/>')
        defs += g3('wl3', '#EED7B6', False, .5, .3)
    # 门牌（右下角圆章）
    b += (f'<circle cx="138" cy="146" r="21" fill="#FFF4DC" stroke="{INK}" stroke-width="3.5"/>'
          f'<circle cx="138" cy="146" r="16" fill="none" stroke="{c}" stroke-width="3"/>' + icon_body(k, 138, 147, 26))
    # 右下反光边
    b += f'<path d="M140 {150 if k else 120} Q150 140 152 118" stroke="#FFD9A0" stroke-width="2.5" fill="none" opacity=".55"/>'
    save('gaon', f'house_{k}', W, H, b, defs)


for k in range(5):
    house(k)


# ═══════════════════════════ 目的地
def site(k):
    c = KIND[k][0]
    W, H = 200, 200
    defs = (g3('st', '#B9AFA0', False, .5, .4) + rg3('wt', '#3FA7E0', .4, .35, .6, .35) + g3('wd', '#A0683C', False, .4, .4)
            + g3('cl', c, False, .45, .45) + rg3('cr', c, .35, .3, .5, .45) + g3('wl', '#F2E4CF', False, .5, .3) + g3('gold', '#FFC93C', False, .55, .45)
            + g3('soil', '#9B6A3E', True, .3, .35) + ICON_DEFS)
    b = shadow(100, 178, 86, 16)
    if k == 0:  # 石砌井 + 木架辘轳 + 水桶
        b += (ol('M36 120 Q36 176 100 176 Q164 176 164 120 Z', 'url(#st)', SW, 'filter="url(#tex)"')
              + ''.join(f'<path d="M{40 + i * 24} {128 + (i % 2) * 18} h20" stroke="{dk("#B9AFA0", .35)}" stroke-width="{IW}"/>' for i in range(6))
              + f'<path d="M38 148 Q100 168 162 148 M44 164 Q100 180 156 164" stroke="{dk("#B9AFA0", .35)}" stroke-width="{IW}" fill="none"/>'
              + f'<ellipse cx="100" cy="120" rx="64" ry="24" fill="url(#st)" stroke="{INK}" stroke-width="{SW}"/>'
              + f'<ellipse cx="100" cy="122" rx="50" ry="16" fill="url(#wt)" stroke="{dk("#3FA7E0", .5)}" stroke-width="3"/>'
              + hi(84, 118, 18, 4, .7, -4) + sparkle(118, 120, 6)
              + ol('M46 122 L54 34 M154 122 L146 34', 'none', 7) + f'<path d="M46 122 L54 34 M154 122 L146 34" stroke="url(#wd)" stroke-width="4"/>'
              + ol('M44 38 H156', 'none', 9) + f'<path d="M44 38 H156" stroke="#B07A48" stroke-width="5"/>'
              + f'<circle cx="100" cy="38" r="12" fill="url(#wd)" stroke="{INK}" stroke-width="3.5"/>'
              + f'<path d="M100 50 v40" stroke="{INK}" stroke-width="2"/>'
              + ol('M88 88 h24 l-3 20 h-18z', 'url(#cl)', 3.5) + hi(94, 94, 4, 6, .5, 0))
    elif k == 1:  # 集市摊：条纹遮阳棚 + 木台 + 一排菜筐
        stripes = ''.join(f'<path d="M{20 + i * 20} 70 L{36 + i * 16} 30 L{52 + i * 16} 30 L{40 + i * 20} 70 Z" fill="{"#FFF4DC" if i % 2 else "url(#cl)"}"/>' for i in range(8))
        b += (ol('M40 76 v84 M160 76 v84', 'none', 7) + f'<path d="M40 76 v84 M160 76 v84" stroke="#B07A48" stroke-width="4"/>'
              + ol('M24 120 H176 V160 H24 Z', 'url(#wd)') + f'<path d="M24 132 H176" stroke="{dk("#A0683C", .4)}" stroke-width="{IW}"/>'
              + f'<path d="M30 150 q20 -6 40 0 M110 146 q24 -6 50 2" stroke="{dk("#A0683C", .3)}" stroke-width="1.5" fill="none"/>'
              + ''.join(f'<ellipse cx="{48 + i * 35}" cy="118" rx="16" ry="8" fill="#C98C4A" stroke="{INK}" stroke-width="3"/>' for i in range(4))
              + f'<circle cx="42" cy="110" r="7" fill="#E8402F" stroke="{INK}" stroke-width="2"/><circle cx="52" cy="112" r="7" fill="#E8402F" stroke="{INK}" stroke-width="2"/>'
              + f'<ellipse cx="84" cy="110" rx="12" ry="7" fill="#7B4FC9" stroke="{INK}" stroke-width="2"/>'
              + f'<circle cx="118" cy="110" r="8" fill="#FFC93C" stroke="{INK}" stroke-width="2"/><circle cx="128" cy="113" r="7" fill="#FF9F1C" stroke="{INK}" stroke-width="2"/>'
              + f'<path d="M146 112 q6 -10 18 -6 q-4 10 -18 6z" fill="#5BBA47" stroke="{INK}" stroke-width="2"/>'
              + f'<g clip-path="url(#aw)">{stripes}</g>' + ol('M20 70 L36 30 H164 L180 70 Z', 'none')
              + ''.join(f'<path d="M{20 + i * 20} 70 q10 14 20 0" fill="{"#FFF4DC" if i % 2 else c}" stroke="{INK}" stroke-width="3"/>' for i in range(8))
              + hi(60, 44, 26, 6, .35, -6))
        defs += '<clipPath id="aw"><path d="M20 70 L36 30 H164 L180 70 Z"/></clipPath>'
    elif k == 2:  # 白墙小殿：台阶 + 玫红圆顶 + 金尖 + 铜铃 + 花环（无神像、无符号）
        b += (ol('M30 150 H170 V172 H30 Z', 'url(#st)') + ol('M42 136 H158 V152 H42 Z', 'url(#st)')
              + ol('M56 72 H144 V138 H56 Z', 'url(#wl)', SW, 'filter="url(#tex)"')
              + ol('M80 138 V100 Q100 80 120 100 V138 Z', f'{dk("#F2E4CF", .7)}', 4)
              + f'<path d="M84 136 V104 Q100 88 116 104 V136" fill="none" stroke="#FFC93C" stroke-width="2" opacity=".5"/>'
              + ''.join(f'<circle cx="{82 + i * 6}" cy="{98 - math.sin(i / 6 * math.pi) * 10:.1f}" r="3.6" fill="{"#FF9F1C" if i % 2 else "#FFC93C"}" stroke="{INK}" stroke-width="1.2"/>' for i in range(7))
              + ol('M50 74 H150 V62 H50 Z', 'url(#cl)', 4)
              + ol('M66 62 Q64 20 100 12 Q136 20 134 62 Z', 'url(#cr)')
              + ''.join(f'<path d="M{100 + (i - 2) * 14} 14 Q{100 + (i - 2) * 24} 36 {100 + (i - 2) * 26} 62" stroke="{dk(c, .3)}" stroke-width="{IW}" fill="none"/>' for i in range(5))
              + ol('M94 14 L100 -2 L106 14 Z', 'url(#gold)', 3) + hi(82, 32, 7, 14, .45, 20)
              + f'<path d="M150 74 v12" stroke="{INK}" stroke-width="2"/>' + ol('M142 98 q8 -14 16 0 z', 'url(#gold)', 2.5)
              + f'<circle cx="150" cy="100" r="2.6" fill="{INK}"/>'
              + ''.join(f'<circle cx="{58 + i * 7.5}" cy="{80 + math.sin(i / 11 * math.pi) * 9:.1f}" r="4" fill="{"#FF9F1C" if i % 2 else "#FFF4DC"}" stroke="{INK}" stroke-width="1.2"/>' for i in range(12)))
    elif k == 3:  # 田：垄沟 + 绿苗 + 稻草人（无宗教元素）+ 小棚
        rows = ''
        for r in range(4):
            y = 104 + r * 18
            rows += f'<path d="M{28 + r * 4} {y} Q100 {y - 6} {172 - r * 4} {y}" stroke="{dk("#9B6A3E", .4)}" stroke-width="3" fill="none"/>'
            for i in range(8):
                x = 38 + r * 3 + i * 18
                rows += f'<path d="M{x} {y - 2} q-6 -10 -8 -16 M{x} {y - 2} q2 -12 6 -18 M{x} {y - 2} q6 -8 10 -12" stroke="{"#4E9F3D" if (i + r) % 3 else "#7BC24E"}" stroke-width="3" fill="none" stroke-linecap="round"/>'
        b += (ol('M20 96 Q100 82 180 96 L172 172 Q100 182 28 172 Z', 'url(#soil)', SW, 'filter="url(#tex)"') + rows
              + ol('M28 90 Q100 78 172 90', 'none', 4) + f'<path d="M28 90 Q100 78 172 90" stroke="#7BC24E" stroke-width="6" fill="none"/>'
              + f'<path d="M150 92 v-62 M134 52 h32" stroke="{INK}" stroke-width="5"/><path d="M150 92 v-62 M134 52 h32" stroke="#B07A48" stroke-width="2.5"/>'
              + ol('M140 56 h20 l4 26 h-28z', 'url(#cl)', 3.5) + f'<circle cx="150" cy="38" r="10" fill="#F2D59A" stroke="{INK}" stroke-width="3.5"/>'
              + ol('M136 34 Q150 18 164 34 Z', '#D9B060', 3)
              + ol('M28 84 L46 40 L78 40 L92 84 Z', '#D9B060', 4) + ol('M38 84 V62 H82 V84', 'url(#wd)', 3.5))
    else:  # 学校：黄墙 + 紫门框 + 钟 + 黑板 + 小旗杆
        b += (ol('M24 76 H176 V168 H24 Z', 'url(#wl)', SW, 'filter="url(#tex)"')
              + f'<rect x="24" y="150" width="152" height="18" fill="{c}" opacity=".85"/>'
              + ol('M14 80 L100 30 L186 80 Z', 'url(#cl)') + ''.join(f'<path d="M{28 + i * 12} {74 - i * 3.4:.1f} L{30 + i * 12} 78" stroke="{dk(c, .3)}" stroke-width="1.5"/>' for i in range(7))
              + f'<circle cx="100" cy="60" r="11" fill="url(#gold)" stroke="{INK}" stroke-width="3"/><circle cx="100" cy="63" r="3" fill="{INK}"/>'
              + ol('M86 168 V116 H114 V168', f'{dk("#A0683C", .2)}', 4)
              + ''.join(f'<rect x="{x}" y="100" width="28" height="26" rx="4" fill="#3B4A5E" stroke="{INK}" stroke-width="3.5"/><path d="M{x + 5} 110 h14 M{x + 5} 117 h10" stroke="#fff" stroke-width="2" opacity=".7"/>' for x in (40, 132))
              + hi(46, 90, 20, 6, .4, -8) + f'<path d="M168 30 v46" stroke="{INK}" stroke-width="3"/><path d="M168 30 l22 6 l-22 8z" fill="#FF9F1C" stroke="{INK}" stroke-width="2.5"/>')
    # 招牌圆章（顶部，大）
    b += (f'<circle cx="34" cy="40" r="28" fill="#FFF4DC" stroke="{INK}" stroke-width="4"/><circle cx="34" cy="40" r="22" fill="none" stroke="{c}" stroke-width="4"/>' + icon_body(k, 34, 41, 34) + hi(24, 28, 8, 4, .6))
    save('gaon', f'site_{k}', W, H, b, defs)


for k in range(5):
    site(k)

# ═══════════════════════════ 村民：俯视 3/4 小人（头巾/头纱颜色 = 种类）
for k in range(5):
    c = KIND[k][0]
    for v in range(2):
        skin = SKIN[(k * 2 + v) % 5]
        defs = rg3('sk', skin, .35, .3, .4, .35) + g3('cl', c, False, .45, .45) + g3('cl2', mix(c, '#FFF4DC', .25), False, .4, .4)
        if v == 0:  # 男：短上衣 + 头巾
            body = (shadow(32, 76, 18, 5)
                    + ol('M18 70 L20 50 Q32 40 44 50 L46 70 Z', '#FFF4DC', 3.5) + f'<path d="M22 66 h20" stroke="{c}" stroke-width="3"/>'
                    + ol('M14 52 Q32 30 50 52 L46 58 Q32 48 18 58 Z', 'url(#cl)', 3.5)
                    + f'<circle cx="32" cy="28" r="14" fill="url(#sk)" stroke="{INK}" stroke-width="3.5"/>'
                    + ol('M17 26 Q18 10 32 10 Q46 10 47 26 Q40 18 32 20 Q24 18 17 26 Z', 'url(#cl)', 3.5)
                    + f'<path d="M20 20 Q32 14 44 20" stroke="{lit(c, .6)}" stroke-width="2" fill="none"/>'
                    + f'<circle cx="27" cy="30" r="2.2" fill="{INK}"/><circle cx="37" cy="30" r="2.2" fill="{INK}"/><path d="M28 36 q4 3 8 0" stroke="{INK}" stroke-width="1.8" fill="none"/>'
                    + f'<path d="M26 34 q6 2 12 0" stroke="{INK}" stroke-width="2.4" fill="none"/>' + hi(26, 22, 5, 3, .5))
        else:  # 女：纱丽 + 头纱 + 小水罐/包袱
            body = (shadow(32, 76, 18, 5)
                    + ol('M16 72 Q18 48 32 44 Q46 48 48 72 Z', 'url(#cl)', 3.5)
                    + ''.join(f'<circle cx="{22 + i * 7}" cy="{64 + (i % 2) * 3}" r="1.6" fill="#FFC93C"/>' for i in range(4))
                    + f'<path d="M17 70 Q32 74 47 70" stroke="#FFC93C" stroke-width="3" fill="none"/>'
                    + f'<circle cx="32" cy="30" r="13" fill="url(#sk)" stroke="{INK}" stroke-width="3.5"/>'
                    + ol('M16 40 Q14 14 32 12 Q50 14 48 40 Q46 26 32 24 Q18 26 16 40 Z', 'url(#cl2)', 3.5)
                    + f'<path d="M17 38 Q16 18 32 15" stroke="#FFC93C" stroke-width="2" fill="none"/>'
                    + f'<circle cx="27" cy="32" r="2.1" fill="{INK}"/><circle cx="37" cy="32" r="2.1" fill="{INK}"/><circle cx="32" cy="26" r="1.8" fill="#E8402F"/>'
                    + f'<path d="M29 37 q3 2 6 0" stroke="{INK}" stroke-width="1.8" fill="none"/>' + hi(27, 24, 4, 2.5, .5))
        save('gaon', f'vil_{k}_{v}', 64, 82, body, defs)

# ═══════════════════════════ 地形装饰
TREES = [('#4E9F3D', 'neem'), ('#3E8C52', 'mango'), ('#6BB04A', 'banyan')]
for i, (c, _) in enumerate(TREES):
    defs = rg3('lf', c, .34, .28, .5, .5) + g3('tr', '#8A5A34', False, .3, .4)
    blobs = {0: [(80, 70, 46), (52, 92, 32), (108, 92, 34), (80, 104, 30)],
             1: [(80, 62, 40), (50, 84, 36), (110, 84, 36), (66, 110, 28), (96, 110, 28)],
             2: [(80, 74, 52), (40, 96, 28), (120, 96, 28)]}[i]
    b = shadow(84, 150, 52, 12, .25) + ol('M72 146 Q76 120 70 100 H90 Q84 120 88 146 Z', 'url(#tr)', 4)
    if i == 2:
        b += ''.join(f'<path d="M{x} 104 q-2 24 0 44" stroke="{dk("#8A5A34", .3)}" stroke-width="3"/>' for x in (54, 110))
    b += ''.join(f'<circle cx="{x}" cy="{y}" r="{r + 3}" fill="{INK}"/>' for x, y, r in blobs)
    b += ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="url(#lf)"/>' for x, y, r in blobs)
    rr = random.Random(i)
    for _ in range(26):  # 叶簇纹理
        x, y, r = rr.choice(blobs); a = rr.random() * 6.28; d = rr.random() * r * .8
        px, py = x + math.cos(a) * d, y + math.sin(a) * d
        b += f'<path d="M{px - 5:.1f} {py:.1f} q5 -6 10 0" stroke="{dk(c, .35) if py > 80 else lit(c, .45)}" stroke-width="2" fill="none" opacity=".8"/>'
    if i == 1:
        b += ''.join(f'<ellipse cx="{x}" cy="{y}" rx="5" ry="7" fill="#FFB238" stroke="{INK}" stroke-width="1.8"/>' for x, y in [(60, 96), (98, 74), (112, 100), (78, 112)])
    b += hi(62, 48, 18, 10, .35, -30) + f'<path d="M126 86 Q130 104 118 118" stroke="#C9F28A" stroke-width="3" fill="none" opacity=".45"/>'
    save('gaon', f'tree_{i}', 160, 160, b, defs)

# 棕榈（窄，河边用）
save('gaon', 'tree_3', 160, 160,
     shadow(86, 150, 40, 10, .25) + ol('M74 148 Q70 100 84 50 L92 52 Q82 100 88 148 Z', 'url(#tr)', 4)
     + ''.join(f'<path d="M{74 + i} {148 - i * 12} h{14 - i * .5:.1f}" stroke="{dk("#8A5A34", .35)}" stroke-width="2"/>' for i in range(8))
     + ''.join(ol(f'M88 48 Q{88 + math.cos(a) * 40:.0f} {48 + math.sin(a) * 30 - 18:.0f} {88 + math.cos(a) * 66:.0f} {48 + math.sin(a) * 40:.0f} Q{88 + math.cos(a) * 36:.0f} {48 + math.sin(a) * 26:.0f} 88 52 Z', 'url(#lf)', 3.5)
               for a in [math.radians(d) for d in (200, 240, 290, 330, 20, -30)])
     + f'<circle cx="84" cy="56" r="6" fill="#8A5A34" stroke="{INK}" stroke-width="2"/><circle cx="94" cy="58" r="6" fill="#8A5A34" stroke="{INK}" stroke-width="2"/>' + hi(70, 34, 14, 6, .3, -20),
     rg3('lf', '#5BAF4A', .34, .28, .5, .5) + g3('tr', '#A0683C', False, .3, .4))

# 石头（两种）
for i in range(2):
    pts = 'M24 92 Q16 60 44 44 Q70 26 98 42 Q124 54 120 86 Q118 104 72 106 Q30 106 24 92 Z' if i == 0 else 'M30 96 Q22 70 40 56 L64 40 Q92 34 110 56 Q126 78 112 98 Q80 110 30 96 Z'
    save('gaon', f'rock_{i}', 140, 120,
         shadow(72, 102, 54, 10) + ol(pts, 'url(#rk)', SW, 'filter="url(#tex)"')
         + f'<path d="M48 60 Q66 70 62 98 M86 50 Q94 72 104 86" stroke="{dk("#9C97A8", .4)}" stroke-width="{IW}" fill="none"/>'
         + hi(52, 52, 16, 8, .45) + f'<path d="M112 70 Q116 86 106 98" stroke="#FFE0B8" stroke-width="2.5" fill="none" opacity=".5"/>'
         + f'<path d="M34 98 q6 -12 12 0 M100 100 q5 -10 10 0" stroke="#5BBA47" stroke-width="3" fill="none"/>',
         g3('rk', '#9C97A8', False, .5, .45))

# 山坡：一块柔和的小丘（叠在地面上，表示慢）
save('gaon', 'hill', 160, 120,
     f'<ellipse cx="80" cy="96" rx="76" ry="20" fill="{INK}" opacity=".12"/>'
     + ol('M6 98 Q30 40 80 30 Q132 40 154 98 Q80 112 6 98 Z', 'url(#hl)', 3.5)
     + f'<path d="M30 80 Q60 54 80 50 M100 56 Q126 66 140 90" stroke="{dk("#9DBB5A", .3)}" stroke-width="{IW}" fill="none"/>'
     + ''.join(f'<path d="M{x} {y} l3 -8 l3 8" stroke="#5E8E2E" stroke-width="2" fill="none"/>' for x, y in [(40, 84), (64, 70), (104, 74), (122, 88), (86, 92)])
     + hi(58, 50, 24, 8, .35, -16),
     g3('hl', '#B5C96A', False, .45, .4))

# 池塘睡莲、草丛、花
save('gaon', 'lily', 64, 48, f'<ellipse cx="30" cy="26" rx="22" ry="13" fill="url(#ll)" stroke="{INK}" stroke-width="2.5"/><path d="M30 26 L48 18" stroke="{INK}" stroke-width="2"/>'
     + f'<circle cx="40" cy="18" r="7" fill="#F7A8C8" stroke="{INK}" stroke-width="2"/><circle cx="40" cy="17" r="3" fill="#FFE14D"/>' + hi(22, 21, 7, 3, .45, -10), rg3('ll', '#5BBA47'))
for i in range(3):
    rr = random.Random(30 + i)
    bl = ''.join(f'<path d="M{24 + j * 4 + rr.random() * 3:.1f} 40 Q{20 + j * 5 + rr.random() * 6:.1f} {22 - rr.random() * 8:.1f} {14 + j * 7:.1f} {6 + rr.random() * 10:.1f}" stroke="{["#5E9E33", "#7BC24E", "#4E8F2E"][j % 3]}" stroke-width="3.2" fill="none" stroke-linecap="round"/>' for j in range(6))
    fl = f'<circle cx="{18 + i * 10}" cy="{12 + i * 2}" r="4.5" fill="{["#FFC93C", "#F7A8C8", "#FFF4DC"][i]}" stroke="{INK}" stroke-width="1.5"/>' if i else ''
    save('gaon', f'tuft_{i}', 64, 44, f'<ellipse cx="34" cy="40" rx="18" ry="3.5" fill="{INK}" opacity=".15"/>' + bl + fl)

# ═══════════════════════════ 建筑道具
# 桥：一节木板（横向，长 120 = 一格），游戏里旋转、按格平铺；两端桥墩单独
plank = ''.join(f'<rect x="{6 + i * 18}" y="18" width="15" height="84" rx="3" fill="url(#pk)" stroke="{INK}" stroke-width="3"/>' for i in range(6))
save('gaon', 'bridge', 120, 120, shadow(60, 108, 58, 6, .3) + plank
     + ''.join(f'<path d="M{10 + i * 18} 40 v40" stroke="{dk("#B07A48", .4)}" stroke-width="1.5"/>' for i in range(6))
     + f'<path d="M0 16 Q60 26 120 16 M0 104 Q60 114 120 104" stroke="{INK}" stroke-width="6" fill="none"/><path d="M0 16 Q60 26 120 16 M0 104 Q60 114 120 104" stroke="#E3C58A" stroke-width="3" fill="none"/>'
     + hi(30, 30, 20, 4, .35, 0), g3('pk', '#C08A50', True, .4, .4))
save('gaon', 'post', 40, 56, ol('M10 50 V12 Q20 2 30 12 V50 Z', 'url(#pk)', 3.5) + f'<path d="M10 22 h20 M10 30 h20" stroke="{INK}" stroke-width="2"/>' + hi(16, 16, 3, 6, .4, 0), g3('pk', '#A0683C', False, .4, .4))
# 堤坝：一堆麻袋
bags = ''.join(ol(f'M{x - 22} {y} Q{x - 24} {y - 16} {x} {y - 17} Q{x + 24} {y - 16} {x + 22} {y} Q{x} {y + 8} {x - 22} {y} Z', 'url(#sb)', 3.5) + f'<path d="M{x - 16} {y - 8} q16 6 32 0" stroke="{dk("#D8C08E", .4)}" stroke-width="1.8" fill="none"/>' + hi(x - 8, y - 11, 7, 3, .45, -8)
               for x, y in [(36, 92), (84, 92), (60, 74), (108, 74), (84, 56)])
save('gaon', 'dam', 140, 110, shadow(70, 98, 60, 8) + bags, g3('sb', '#D8C08E', False, .45, .4))
# 歇脚亭 chaupal：四柱小亭 + 绳床 charpai + 茶壶
save('gaon', 'chaupal', 170, 170,
     shadow(86, 156, 72, 12)
     + ol('M30 132 L46 100 H124 L140 132 Z', '#C08A50', 4) + ''.join(f'<path d="M{50 + i * 8} 104 L{40 + i * 9.5} 128" stroke="#F2E4CF" stroke-width="1.6"/>' for i in range(10))
     + ''.join(ol(f'M{x} 152 V64', 'none', 7) + f'<path d="M{x} 152 V64" stroke="#B07A48" stroke-width="4"/>' for x in (28, 142))
     + ol('M10 70 L50 22 H120 L160 70 Z', 'url(#th)') + ''.join(f'<path d="M{18 + i * 12} 68 Q{48 + i * 7} 46 {54 + i * 6} 24" stroke="{dk("#D9B060", .3)}" stroke-width="{IW}" fill="none"/>' for i in range(12))
     + ''.join(f'<path d="M{14 + i * 18} 70 q9 10 18 0" fill="#FF9F1C" stroke="{INK}" stroke-width="2.5"/>' for i in range(8))
     + ol('M76 112 q10 -10 20 0 v10 h-20z', '#E3B23C', 3) + f'<path d="M96 114 l10 -4" stroke="{INK}" stroke-width="3"/>' + hi(52, 36, 20, 6, .35, -14),
     g3('th', '#D9B060', False, .45, .4))
# 三轮车（牛车道的演出）：俯视略斜
save('gaon', 'cart', 120, 100,
     shadow(60, 90, 50, 7)
     + f'<circle cx="24" cy="76" r="14" fill="none" stroke="{INK}" stroke-width="5"/><circle cx="96" cy="76" r="14" fill="none" stroke="{INK}" stroke-width="5"/>'
     + f'<circle cx="24" cy="76" r="3" fill="{INK}"/><circle cx="96" cy="76" r="3" fill="{INK}"/>'
     + ol('M42 70 L60 40 H112 V72 H42 Z', 'url(#ck)') + ol('M58 40 Q86 4 116 40 Z', 'url(#ch)')
     + ''.join(f'<path d="M{64 + i * 12} 50 v16" stroke="{dk("#1FA398", .4)}" stroke-width="2"/>' for i in range(4))
     + f'<path d="M42 70 L24 50 L14 50" stroke="{INK}" stroke-width="5" fill="none"/><circle cx="24" cy="44" r="9" fill="#C68E62" stroke="{INK}" stroke-width="3"/>'
     + ol('M16 40 Q24 30 32 40 Z', '#FF9F1C', 2.5) + hi(74, 24, 14, 5, .45, -10),
     g3('ck', '#1FA398', False, .45, .4) + g3('ch', '#FFC93C', False, .5, .4))
# 地基木桩（未来建筑的位置）
save('gaon', 'lot', 90, 90,
     f'<ellipse cx="45" cy="56" rx="34" ry="18" fill="#7A5230" opacity=".18"/>'
     + f'<path d="M18 50 Q45 40 72 50 Q66 70 45 72 Q24 70 18 50 Z" fill="none" stroke="#E3C58A" stroke-width="2.5" stroke-dasharray="5 4"/>'
     + ''.join(ol(f'M{x - 3} {y} V{y - 18} L{x} {y - 22} L{x + 3} {y - 18} V{y} Z', '#C08A50', 2.2) for x, y in [(18, 52), (72, 52), (30, 70), (60, 70)])
     + f'<path d="M18 36 L30 52 M72 36 L60 52" stroke="#FFF4DC" stroke-width="1.5" opacity=".7"/>')
# 斧头
save('gaon', 'axe', 100, 100, ol('M30 86 L70 26', 'none', 10) + f'<path d="M30 86 L70 26" stroke="#B07A48" stroke-width="6"/>'
     + ol('M60 18 Q84 10 90 30 Q80 46 66 40 Z', 'url(#ax)') + hi(72, 22, 8, 4, .6, -20) + sparkle(84, 20, 7), g3('ax', '#B9C2D0', False, .6, .45))
# 雨云、闪电、季风水波
save('gaon', 'cloud', 300, 150,
     ''.join(f'<circle cx="{x}" cy="{y + 4}" r="{r + 4}" fill="{INK}" opacity=".9"/>' for x, y, r in [(70, 90, 44), (130, 64, 56), (196, 70, 50), (246, 96, 36), (150, 104, 40)])
     + ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="url(#cd)"/>' for x, y, r in [(70, 90, 44), (130, 64, 56), (196, 70, 50), (246, 96, 36), (150, 104, 40)])
     + hi(112, 44, 30, 12, .25, -10), rg3('cd', '#8A94B8', .4, .25, .35, .45))
save('gaon', 'wave', 80, 40, f'<path d="M6 24 q10 -12 20 0 t20 0 t20 0" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".85"/>')
# 节庆：灯笼 kandil + 彩旗一面
for i, c in enumerate(['#E84A7F', '#FFC93C', '#1FA398', '#FF9F1C']):
    save('gaon', f'flag_{i}', 40, 44, ol('M4 4 H36 L20 40 Z', f'url(#fl)', 2.5) + f'<path d="M10 10 H30" stroke="#FFF4DC" stroke-width="2" opacity=".7"/>' + hi(14, 12, 6, 3, .45, 0), g3('fl', c, False, .4, .4))
save('gaon', 'lamp', 60, 90, f'<path d="M30 0 v12" stroke="{INK}" stroke-width="2"/>' + ol('M30 12 L54 40 L30 74 L6 40 Z', 'url(#lp)', 3.5)
     + f'<path d="M6 40 H54 M30 12 V74" stroke="{dk("#FF9F1C", .3)}" stroke-width="1.6"/>' + f'<circle cx="30" cy="42" r="9" fill="#FFF3B0" opacity=".85" filter="url(#soft)"/>'
     + ''.join(f'<path d="M{24 + i * 4} 74 v12" stroke="#FFC93C" stroke-width="2"/>' for i in range(4)) + hi(20, 30, 5, 8, .5, 30), g3('lp', '#FF9F1C', False, .5, .4))

# ═══════════════════════════ 道具卡 / 工具图标（140，圆形底座另画）
CARD_C = {'bricks': '#C8643A', 'bridge': '#A0683C', 'stone': '#9C97A8', 'cart': '#1FA398', 'chaupal': '#D9B060',
          'site': '#5BBA47', 'axe': '#7B8796', 'dam': '#D8C08E', 'erase': '#E84A7F', 'road': '#C8643A'}


def brick_stack(cx, cy, s):
    out_ = ''
    for r in range(3):
        for i in range(3 - r):
            x = cx - s * .42 + i * s * .3 + r * s * .15; y = cy + s * .22 - r * s * .2
            out_ += ol(f'M{x:.1f} {y:.1f} h{s * .28:.1f} v{s * .16:.1f} h-{s * .28:.1f}z', 'url(#bk)', s * .03) + f'<path d="M{x + 2:.1f} {y + 2:.1f} h{s * .2:.1f}" stroke="#FFC9A0" stroke-width="{s * .02:.1f}" opacity=".7"/>'
    return out_


def card_art(name, cx, cy, s):
    if name in ('bricks', 'road'):
        return brick_stack(cx, cy, s)
    if name == 'bridge':
        return (ol(f'M{cx - s * .45} {cy + s * .1} Q{cx} {cy - s * .3} {cx + s * .45} {cy + s * .1} v{s * .12} Q{cx} {cy - s * .16} {cx - s * .45} {cy + s * .22}z', 'url(#pk)', s * .035)
                + ''.join(f'<path d="M{cx - s * .36 + i * s * .12:.1f} {cy + s * .1 - math.sin((i + 1) / 8 * math.pi) * s * .24:.1f} v{s * .14:.1f}" stroke="{INK}" stroke-width="{s * .02:.1f}"/>' for i in range(7))
                + f'<path d="M{cx - s * .5} {cy + s * .34} q{s * .12} -{s * .08} {s * .25} 0 t{s * .25} 0 t{s * .25} 0 t{s * .25} 0" stroke="#3FA7E0" stroke-width="{s * .06}" fill="none" stroke-linecap="round"/>')
    if name == 'stone':
        return ''.join(ol(f'M{cx + dx * s:.1f} {cy + dy * s:.1f} l{s * .3:.1f} -{s * .06:.1f} l{s * .06:.1f} {s * .22:.1f} l-{s * .3:.1f} {s * .06:.1f}z', 'url(#sl)', s * .03) for dx, dy in [(-.44, -.16), (-.06, -.24), (-.36, .14), (.04, .08)]) + hi(cx - s * .3, cy - s * .12, s * .08, s * .03, .5, -10)
    if name == 'axe':
        return ol(f'M{cx - s * .3} {cy + s * .38} L{cx + s * .14} {cy - s * .3}', 'none', s * .1) + f'<path d="M{cx - s * .3} {cy + s * .38} L{cx + s * .14} {cy - s * .3}" stroke="#B07A48" stroke-width="{s * .06}"/>' + ol(f'M{cx + s * .02} {cy - s * .4} Q{cx + s * .36} {cy - s * .5} {cx + s * .42} {cy - s * .2} Q{cx + s * .3} {cy} {cx + s * .1} {cy - s * .1}z', 'url(#ax)', s * .035)
    if name == 'erase':  # 扫帚 jhadu
        return (''.join(f'<path d="M{cx - s * .06} {cy + s * .02} L{cx - s * .4 + i * s * .1:.1f} {cy + s * .44}" stroke="{["#D9B060", "#C99A48"][i % 2]}" stroke-width="{s * .05:.1f}" stroke-linecap="round"/>' for i in range(8))
                + ol(f'M{cx - s * .14} {cy - s * .02} h{s * .16} l{s * .04} {s * .12} h-{s * .24}z', '#E84A7F', s * .03)
                + ol(f'M{cx - s * .06} {cy - s * .02} L{cx + s * .3} {cy - s * .46}', 'none', s * .08) + f'<path d="M{cx - s * .06} {cy - s * .02} L{cx + s * .3} {cy - s * .46}" stroke="#B07A48" stroke-width="{s * .045}"/>')
    if name == 'site':
        return (ol(f'M{cx - s * .3} {cy - s * .02} h{s * .6} v{s * .4} h-{s * .6}z', 'url(#wl)', s * .035) + ol(f'M{cx - s * .4} {cy} L{cx} {cy - s * .36} L{cx + s * .4} {cy}z', '#E84A7F', s * .035)
                + f'<circle cx="{cx + s * .3}" cy="{cy - s * .32}" r="{s * .14}" fill="#5BBA47" stroke="{INK}" stroke-width="{s * .03}"/><path d="M{cx + s * .3} {cy - s * .4} v{s * .16} M{cx + s * .22} {cy - s * .32} h{s * .16}" stroke="#fff" stroke-width="{s * .04}"/>')
    return ''


CARD_DEFS = (g3('bk', '#C8643A', False, .4, .4) + g3('pk', '#C08A50', True, .4, .4) + g3('sl', '#B9B4C2', False, .5, .4)
             + g3('ax', '#B9C2D0', False, .6, .45) + g3('wl', '#F2E4CF', False, .5, .3))
for name in ['bricks', 'bridge', 'stone', 'axe', 'erase', 'site']:
    save('gaon', f'card_{name}', 120, 120, card_art(name, 60, 60, 100), CARD_DEFS)

# 每周三选一卡片的底牌（布幅 + mehndi 花边 + 金色内描边）
mehndi = ''.join(f'<circle cx="{20 + i * 20}" cy="20" r="3" fill="#FFC93C"/><circle cx="{20 + i * 20}" cy="300" r="3" fill="#FFC93C"/>' for i in range(10))
mehndi += ''.join(f'<path d="M{30 + i * 20} 24 q-6 10 0 16 q6 -6 0 -16z" fill="#E8A33C" opacity=".7"/>' for i in range(9))
save('gaon', 'card_bg', 220, 320,
     f'<rect x="8" y="14" width="204" height="300" rx="26" fill="{INK}" opacity=".3"/>'
     f'<rect x="6" y="6" width="208" height="300" rx="26" fill="url(#cb)" stroke="{INK}" stroke-width="6"/>'
     f'<rect x="18" y="18" width="184" height="276" rx="18" fill="none" stroke="#FFC93C" stroke-width="3"/>'
     f'<rect x="24" y="24" width="172" height="264" rx="14" fill="none" stroke="#E8A33C" stroke-width="1.5" stroke-dasharray="2 5"/>'
     + mehndi + hi(60, 40, 40, 12, .35, -10)
     + '<path d="M30 236 Q110 216 190 236" stroke="#E8A33C" stroke-width="2" fill="none" opacity=".6"/>',
     g3('cb', '#FFF4DC', False, .5, .12))

# 昼夜表盘：太阳 + 月亮半圆
save('gaon', 'sun', 80, 80, ''.join(f'<path d="M40 40 L{40 + math.cos(a) * 38:.1f} {40 + math.sin(a) * 38:.1f}" stroke="#FFC93C" stroke-width="5" stroke-linecap="round"/>' for a in [i * math.pi / 6 for i in range(12)])
     + f'<circle cx="40" cy="40" r="22" fill="url(#sn)" stroke="{INK}" stroke-width="4"/>' + hi(33, 32, 8, 5, .6), rg3('sn', '#FFC93C', .35, .3, .6, .3))
save('gaon', 'moon', 64, 64, ol('M40 8 A26 26 0 1 0 56 46 A20 20 0 1 1 40 8 Z', 'url(#mn)', 4) + hi(20, 26, 5, 8, .5, 20), rg3('mn', '#FFF4DC', .4, .3, .3, .25))

json.dump(items, open(f'{out}/manifest.json', 'w'))
print('svg', len(items))
