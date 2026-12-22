"""生成器（160×160，带底座）、棋盘格（cell / cell_hi / wrap / lock）、道具与资源图标（96×96）。"""
import math, random
from lib import *
from items import (ORANGE, YEL, PINK, RED, GREEN, TEAL, PURPLE, COPPER, BRASS, SILVER, CLAY, WOOD, MAG, HEN, HENNA_BROWN,
                   RUBY, EMER, VELVET, STEEL, BANANA, DAL, CHAIN_COL, marigold, rose, leaf, laddu, jalebi, diya, flame, lantern,
                   pearl, gem, katori, steam, coin_face, bolt_shape, glow, BOLT)

G = 160


def pedestal(c, cx=80, cy=134, rx=68, ry=16):
    """生成器底座：木质圆台 + 链主色布围 + 金边 + paisley。"""
    s = shadow(cx, cy + 14, rx * 1.02, ry * .8, .28)
    s += vol(path(f'M{cx - rx} {cy} L{cx - rx} {cy + 10} A{rx} {ry} 0 0 0 {cx + rx} {cy + 10} L{cx + rx} {cy}Z'), drk(c, .2), sw=4.5,
             inner=''.join(paisley(cx + k * 24, cy + 12, .45, 90, GOLD, None, 1.2) for k in (-2, -1, 0, 1, 2)))
    s += vol(ell(cx, cy, rx, ry), '#C9884A', sw=4.5, inner=f'<ellipse cx="{cx}" cy="{cy}" rx="{rx * .82}" ry="{ry * .7}" fill="none" stroke="{lit("#C9884A", .35)}" stroke-width="1.6"/>' +
             ''.join(f'<circle cx="{cx + math.cos(a) * rx * .9:.1f}" cy="{cy + math.sin(a) * ry * .82:.1f}" r="1.6" fill="{GOLD}"/>' for a in [k * math.pi / 10 for k in range(20)]))
    s += f'<path d="M{cx - rx} {cy} A{rx} {ry} 0 0 0 {cx + rx} {cy}" fill="none" stroke="{GOLD}" stroke-width="2.4"/>'
    return s


def gen(ch):
    c = CHAIN_COL[ch]
    s = glow(80, 78, 74, lit(c, .5), .35) + pedestal(c)
    if ch == 'phool':  # 花篮
        s += vol(path('M30 84 Q80 54 130 84 L118 130 Q80 140 42 130Z'), '#C8913E', sw=5,
                 inner=''.join(line(f'M{x} 84 L{x + 4} 136', drk('#C8913E', .35), 1.6, .8) for x in range(32, 130, 9)) + ''.join(line(f'M30 {y} Q80 {y + 8} 130 {y}', lit('#C8913E', .35), 2, .7) for y in range(96, 132, 10)))
        s += line('M36 84 Q80 0 124 84', INK, 9) + line('M36 84 Q80 0 124 84', '#C8913E', 5) + line('M36 84 Q80 0 124 84', lit('#C8913E', .4), 1.6)
        for k, (x, y, r, col) in enumerate([(50, 74, 15, ORANGE), (80, 66, 17, YEL), (110, 74, 15, ORANGE), (64, 84, 13, RED), (96, 84, 13, PINK), (36, 88, 10, YEL), (124, 88, 10, ORANGE)]):
            s += (rose(x, y, r, col, 2.6) if col in (RED, PINK) else marigold(x, y, r, col, k, 2.8, 2))
        s += leaf(28, 82, 22, 7, 200, GREEN) + leaf(132, 82, 22, 7, -20, GREEN)
        s += vol(path('M30 84 Q80 96 130 84 L128 92 Q80 104 32 92Z'), '#B5462E', sw=3, inner=dots_row(36, 90, 124, 90, 12, 1.8, GOLD))
    elif ch == 'mithai':  # 甜点炉
        s += vol(path('M30 70 L130 70 L124 130 L36 130Z'), '#C8643A', sw=5, tex='nz', inner=''.join(line(f'M32 {y} L128 {y}', drk('#C8643A', .3), 1.4, .6) for y in (86, 102, 118)) +
                 ''.join(line(f'M{x + (y // 16 % 2) * 12} {y} L{x + (y // 16 % 2) * 12} {y + 16}', drk('#C8643A', .3), 1.4, .6) for y in (70, 86, 102, 118) for x in range(44, 128, 24)))
        s += f'<path d="M62 130 L62 106 A18 18 0 0 1 98 106 L98 130Z" fill="#3A1A2A" stroke="{INK}" stroke-width="4"/>' + glow(80, 118, 26, '#FF8A1F', .9) + flame(72, 126, .8, 4) + flame(86, 128, .65, 4)
        s += vol(path('M16 66 Q80 96 144 66 L140 60 L20 60Z'), '#5A5F6E', 'metal', sw=5)
        s += f'<ellipse cx="80" cy="62" rx="62" ry="9" fill="#E8A030" stroke="{INK}" stroke-width="4"/>' + f'<ellipse cx="80" cy="61" rx="54" ry="6" fill="#FFC85A"/>'
        s += jalebi(60, 56, .62) + jalebi(96, 56, .62) + laddu(80, 50, 9, 3)
        s += vol(path('M12 60 Q6 50 14 46 L20 52Z'), '#5A5F6E', 'metal', sw=3) + vol(path('M148 60 Q154 50 146 46 L140 52Z'), '#5A5F6E', 'metal', sw=3)
        s += steam(80, 40, .8, .55)
    elif ch == 'roshni':  # 灯盒
        s += vol(path('M30 30 L130 30 L126 64 L34 64Z'), WOOD, sw=4.5, inner=wood_lines(30, 30, 100, 34, drk(WOOD, .35), 2, 4) + paisley(80, 48, .9, 90, GOLD))
        s += glow(80, 70, 60, '#FFE27A', .9) + rays(80, 72, 70, 10, '#FFE9A0', .5, .12, -90)
        s += vol(path('M26 76 L134 76 L128 132 L32 132Z'), WOOD, sw=5, inner=wood_lines(28, 80, 104, 50, drk(WOOD, .35), 3, 5) + zari('M30 90 L130 90', GOLD, 3))
        for x in (34, 126):
            s += vol(rect(x - 5, 76, 10, 56, 2), GOLD, 'metal', sw=2.4)
        s += diya(58, 74, .6) + diya(84, 70, .7) + diya(108, 75, .55)
        s += vol(rect(72, 96, 16, 14, 3), GOLD, 'metal', sw=2.6) + f'<circle cx="80" cy="102" r="2.6" fill="{INK}"/>'
    elif ch == 'kapda':  # 缝纫机
        s += vol(path('M20 116 L140 116 L136 132 L24 132Z'), WOOD, sw=4.5, inner=wood_lines(22, 116, 116, 16, drk(WOOD, .35), 1, 3))
        pid, pd = pattern_def('flower', MAG, '#F49AC3', 11)
        s += f'<defs>{pd}</defs>' + vol(path('M30 110 L104 104 L118 118 L40 122Z'), MAG, sw=3.4, grad=f'url(#{pid})')
        body = 'M28 112 L28 64 Q28 40 52 40 L118 40 Q134 40 134 56 L134 74 L118 74 L118 64 L56 64 L56 112Z'
        s += vol(path(body), '#2A2F45', sw=5, inner=zari('M40 52 Q70 44 110 52', GOLD, 2.4) + paisley(42, 86, .8, 0, GOLD) + f'<path d="M60 48 Q80 56 100 48" fill="none" stroke="{GOLD}" stroke-width="1.4"/>')
        s += vol(rect(112, 74, 12, 30, 3), '#2A2F45', sw=4) + vol(path('M116 104 L120 104 L119 116 L117 116Z'), SILVER, 'metal', sw=2)
        s += vol(circ(34, 58, 16), SILVER, 'metal', sw=4, inner=f'<circle cx="34" cy="58" r="10" fill="none" stroke="{drk(SILVER, .3)}" stroke-width="2"/>' + line('M34 44 L34 72 M20 58 L48 58', drk(SILVER, .4), 2))
        s += vol(rect(84, 26, 10, 14, 2), '#F06EA9', sw=3) + vol(rect(80, 24, 18, 4, 2), WOOD, sw=2) + line('M89 28 Q100 40 118 76', '#F06EA9', 1.4)
        s += streak(64, 44, 40, 5, .35, 0)
    elif ch == 'mehendi':  # Mehendi 套盒
        s += vol(path('M24 36 L136 36 L130 70 L30 70Z'), '#E8D2A0', sw=4.5, inner=f'<path d="M34 42 L126 42 L122 64 L38 64Z" fill="none" stroke="{HENNA_BROWN}" stroke-width="1.6"/>' +
                 ''.join(paisley(50 + k * 30, 54, .6, 90, HENNA_BROWN, None, 1.3) for k in range(3)))
        for k in range(5):
            x = 44 + k * 18
            s += vol(path(f'M{x - 7} 58 L{x + 7} 58 L{x + 1} 98 L{x - 1} 98Z'), '#F5E2B8', sw=3, inner=line(f'M{x - 4} 66 L{x + 3} 76', HENNA_BROWN, 1.4))
            s += vol(rect(x - 8, 54, 16, 7, 2), HEN, sw=2.4)
        s += vol(path('M20 84 L140 84 L134 132 L26 132Z'), '#7A4A2A', sw=5, inner=wood_lines(22, 88, 116, 44, drk('#7A4A2A', .3), 3, 6) + zari('M24 96 L136 96', GOLD, 2.4) +
                 ''.join(f'<circle cx="{40 + k * 20}" cy="114" r="5" fill="none" stroke="{GOLD}" stroke-width="1.6"/>' for k in range(5)))
        s += leaf(122, 82, 22, 7, -40, HEN) + leaf(126, 84, 20, 6, -80, '#62B04A') + leaf(34, 84, 18, 6, -140, '#62B04A')
        s += vol(ell(116, 98, 18, 9), BRASS, 'metal', sw=3) + f'<ellipse cx="116" cy="96" rx="13" ry="5" fill="#3F6B2A"/>'
    elif ch == 'baaja':  # 乐器箱
        s += vol(path('M22 34 Q80 14 138 34 L134 66 L26 66Z'), TEAL, sw=4.5, inner=zari('M24 50 Q80 34 136 50', GOLD, 2.4))
        s += f'<g transform="rotate(-30 70 60)">' + vol(path('M66 18 L76 18 L78 80 L64 80Z'), WOOD, sw=3.6) + vol(path('M64 78 L78 78 Q80 92 94 100 L48 100 Q62 92 64 78Z'), BRASS, 'metal', sw=3.6) + '</g>'
        s += line('M104 30 L118 70', INK, 7) + line('M104 30 L118 70', WOOD, 4) + vol(circ(104, 30, 6), RED, 'rad', sw=2.4)
        s += vol(path('M20 70 L140 70 L136 132 L24 132Z'), TEAL, sw=5, inner=f'<rect x="20" y="70" width="120" height="62" fill="#1D2B53" opacity=".1"/>' + zari('M22 88 L138 88', GOLD, 3) + zari('M24 120 L136 120', GOLD, 3))
        for x, y in [(24, 74), (136, 74), (26, 128), (134, 128)]:
            s += vol(circ(x, y, 7), BRASS, 'metal', sw=2.6)
        s += vol(rect(70, 82, 20, 18, 4), BRASS, 'metal', sw=3) + f'<circle cx="80" cy="90" r="3" fill="{INK}"/>'
        s += f'<g transform="translate(118 40)"><path d="M0 0 L0 -18 L10 -21 L10 -3" fill="none" stroke="{INK}" stroke-width="2.6"/>' + vol(ell(-3, 0, 4.5, 3.6, -20), PURPLE, 'rad', sw=2) + vol(ell(7, -3, 4.5, 3.6, -20), PURPLE, 'rad', sw=2) + '</g>'
    elif ch == 'gehna':  # 首饰盒
        s += vol(path('M30 18 L130 18 L128 66 L32 66Z'), VELVET, sw=4.5, inner=f'<rect x="40" y="26" width="80" height="34" rx="6" fill="#CFE6FF" stroke="{GOLD}" stroke-width="3"/>' + streak(46, 30, 40, 6, .6, -10) + streak(56, 44, 30, 4, .4, -10))
        s += vol(path('M22 74 L138 74 L132 132 L28 132Z'), '#5C2F9E', sw=5, inner=zari('M26 86 L134 86', GOLD, 2.6) + paisley(48, 110, .8, -20, GOLD) + paisley(112, 110, .8, 20, GOLD))
        s += vol(path('M28 66 L132 66 L138 78 L22 78Z'), '#8A5AD8', sw=4)
        s += vol(path('M40 72 Q80 108 120 72 L124 78 Q80 120 36 78Z'), GOLD, 'metal', sw=3.4)
        for k in range(7):
            u = k / 6; s += gem(42 + 76 * u, 76 + math.sin(u * math.pi) * 24, 4, [RUBY, EMER][k % 2], 1.4)
        s += gem(80, 100, 7.5, RUBY, 2.2) + pearl(30, 132, 4) + pearl(38, 136, 4) + pearl(128, 134, 4)
        s += vol(rect(72, 112, 16, 14, 3), GOLD, 'metal', sw=2.6)
    elif ch == 'rasoi':  # 灶
        s += vol(path('M28 72 Q24 128 40 132 L120 132 Q136 128 132 72Z'), CLAY, sw=5, tex='nz', inner=line('M30 92 Q80 100 130 92', drk(CLAY, .3), 1.6, .7) + ''.join(f'<circle cx="{40 + k * 16}" cy="112" r="2" fill="#FFE7B0"/>' for k in range(6)))
        s += f'<path d="M60 132 L60 110 A20 18 0 0 1 100 110 L100 132Z" fill="#3A1A2A" stroke="{INK}" stroke-width="4"/>' + glow(80, 120, 30, '#FF8A1F', .9) + flame(70, 130, .85, 4) + flame(88, 131, .7, 4)
        s += vol(path('M34 64 Q22 36 54 26 Q80 20 106 26 Q138 36 126 64Z'), COPPER, 'metal', sw=5, inner=zari('M30 50 Q80 62 130 50', GOLD, 2.4))
        s += vol(ell(80, 64, 50, 9), drk(CLAY, .1), sw=4.5)
        s += vol(path('M44 28 Q80 10 116 28 Q80 36 44 28Z'), COPPER, 'metal', sw=4) + vol(ell(80, 20, 8, 4), GOLD, 'metal', sw=2.4)
        s += steam(80, 12, .6, .55)
    return s


# ───────────────────────────── 棋盘格
C = 128


def cell(hi=False):
    if hi:  # 可合成提示：亮金描边 + 内发光
        s = f'<rect x="4" y="4" width="120" height="120" rx="22" fill="#FFF2B8" opacity=".55"/>'
        s += f'<rect x="4" y="4" width="120" height="120" rx="22" fill="none" stroke="#FFE27A" stroke-width="12" opacity=".5" filter="url(#b4)"/>'
        s += f'<rect x="6" y="6" width="116" height="116" rx="20" fill="none" stroke="{GOLD}" stroke-width="6"/>'
        s += f'<rect x="12" y="12" width="104" height="104" rx="15" fill="none" stroke="#FFF8D0" stroke-width="2" stroke-dasharray="4 6"/>'
        for (x, y) in [(14, 14), (114, 14), (14, 114), (114, 114)]:
            s += sparkle(x, y, 7, '#fff', 1, False)
        return s
    gid = nid('g')
    s = (f'<defs><linearGradient id="{gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF8E8"/><stop offset=".6" stop-color="#FBE6C4"/><stop offset="1" stop-color="#EFCB9E"/></linearGradient></defs>'
         f'<rect x="4" y="6" width="120" height="120" rx="20" fill="#8A4A3A" opacity=".22"/>'
         f'<rect x="4" y="4" width="120" height="118" rx="20" fill="url(#{gid})" opacity=".92"/>'
         f'<rect x="4" y="4" width="120" height="118" rx="20" fill="none" stroke="#E2B98A" stroke-width="2.4"/>'
         f'<path d="M10 100 L10 24 Q10 10 24 10 L104 10" fill="none" stroke="#fff" stroke-width="3" opacity=".7"/>'
         f'<path d="M118 24 L118 102 Q118 116 104 116 L26 116" fill="none" stroke="#D9A87A" stroke-width="2.4" opacity=".7"/>')
    # 淡淡的 rangoli 点花
    s += ''.join(f'<circle cx="{64 + math.cos(k * math.pi / 4) * 9:.1f}" cy="{63 + math.sin(k * math.pi / 4) * 9:.1f}" r="2.4" fill="#EBC99A" opacity=".55"/>' for k in range(8))
    s += f'<circle cx="64" cy="63" r="3" fill="#EBC99A" opacity=".6"/>'
    for (x, y) in [(18, 18), (110, 18), (18, 108), (110, 108)]:
        s += f'<circle cx="{x}" cy="{y}" r="2" fill="#E2B98A" opacity=".8"/>'
    return s


def wrap():
    """礼物包装盒：盖住整个格子，粉红纸 + paisley 印花 + 金丝带十字 + 蝴蝶结。"""
    pid, pd = pattern_def('paisley', '#E8457F', '#F27BA6', 22)
    s = f'<defs>{pd}</defs>' + shadow(64, 118, 56, 7, .3)
    s += vol(rect(6, 14, 116, 104, 16), '#E8457F', sw=5, grad=f'url(#{pid})', inner='<rect x="64" y="14" width="60" height="110" fill="#5B2A6E" opacity=".16"/><rect x="6" y="90" width="120" height="30" fill="#5B2A6E" opacity=".12"/>')
    s += vol(rect(2, 8, 124, 26, 10), '#F25A8F', sw=5, inner=dots_row(12, 28, 116, 28, 14, 1.6, '#FFD6E6'))
    s += vol(rect(54, 8, 20, 110, 3), GOLD, 'metal', sw=3.6) + vol(rect(6, 54, 116, 18, 3), GOLD, 'metal', sw=3.6)
    s += vol(path('M64 18 C40 -6 22 10 40 22 C26 30 44 40 64 24 C84 40 102 30 88 22 C106 10 88 -6 64 18Z'), GOLD, 'metal', sw=3.8,
             inner=line('M64 20 Q48 8 38 14', drk(GOLD, .4), 1.4) + line('M64 20 Q80 8 90 14', drk(GOLD, .4), 1.4))
    s += vol(circ(64, 20, 7), RED, 'rad', sw=3) + streak(16, 16, 30, 5, .45, 0) + sparkle(110, 44, 5)
    s += f'<text x="64" y="104" font-family="&quot;Baloo 2&quot;" font-weight="800" font-size="30" fill="#fff" stroke="{INK}" stroke-width="5" paint-order="stroke" text-anchor="middle">?</text>'
    return s


def lock():
    """锁格罩：半透明纱 + 藤编斜格（jaali），金框，右下角小锁牌；里面的物品透得出来。"""
    s = f'<rect x="4" y="4" width="120" height="120" rx="20" fill="#FFF4DC" opacity=".28"/>'
    lat = ''
    for k in range(-6, 8):
        lat += f'<path d="M{k * 18} 0 L{k * 18 + 128} 128" stroke="#B57A3A" stroke-width="3.2" opacity=".75"/><path d="M{k * 18 + 128} 0 L{k * 18} 128" stroke="#B57A3A" stroke-width="3.2" opacity=".75"/>'
        lat += f'<path d="M{k * 18 - 1} 0 L{k * 18 + 127} 128" stroke="#F2D29A" stroke-width="1.2" opacity=".85"/>'
    cid = nid('c')
    s += f'<defs><clipPath id="{cid}"><rect x="6" y="6" width="116" height="116" rx="18"/></clipPath></defs><g clip-path="url(#{cid})">{lat}'
    s += ''.join(f'<circle cx="{x}" cy="{y}" r="2.2" fill="#F2D29A"/>' for x in range(1, 128, 18) for y in [((x - 1) // 18 % 2) * 9 + 64]) + '</g>'
    s += f'<rect x="5" y="5" width="118" height="118" rx="20" fill="none" stroke="{INK}" stroke-width="5"/>'
    s += f'<rect x="5" y="5" width="118" height="118" rx="20" fill="none" stroke="#D9A54A" stroke-width="3"/>'
    s += f'<path d="M14 100 L14 28 Q14 14 28 14 L100 14" fill="none" stroke="#fff" stroke-width="2.4" opacity=".6"/>'
    # 小锁牌
    s += vol(path('M92 96 Q92 82 104 82 Q116 82 116 96'), GOLD, 'flat', sw=0, rim=False, edge=False)
    s += f'<path d="M95 98 L95 92 Q95 84 104 84 Q113 84 113 92 L113 98" fill="none" stroke="{INK}" stroke-width="7"/><path d="M95 98 L95 92 Q95 84 104 84 Q113 84 113 92 L113 98" fill="none" stroke="{SILVER}" stroke-width="3.4"/>'
    s += vol(rect(88, 96, 32, 26, 6), GOLD, 'metal', sw=4) + f'<circle cx="104" cy="106" r="3.4" fill="{INK}"/><path d="M104 108 L104 115" stroke="{INK}" stroke-width="3"/>'
    return s


# ───────────────────────────── 道具 / 资源图标（96×96）
I = 96


def ic_star(cx=48, cy=48, r=38, sw=4.5):
    pts = star_pts(cx, cy + 2, r, r * .5, 5)
    pp = [tuple(map(float, p.split(','))) for p in pts.split()]
    d = 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in pp) + 'Z'
    return shadow(cx, cy + r * .95, r * .7, r * .13) + vol(path(d), GOLD, 'rad', sw=sw, inner=f'<path d="M{cx} {cy + 2} L{pp[0][0]} {pp[0][1]} L{pp[1][0]} {pp[1][1]}Z M{cx} {cy + 2} L{pp[2][0]} {pp[2][1]} L{pp[3][0]} {pp[3][1]}Z M{cx} {cy + 2} L{pp[8][0]} {pp[8][1]} L{pp[9][0]} {pp[9][1]}Z" fill="#fff" opacity=".22"/>'
                                                                                         f'<path d="M{cx} {cy + 2} L{pp[4][0]} {pp[4][1]} L{pp[5][0]} {pp[5][1]} L{pp[6][0]} {pp[6][1]}Z" fill="#C2571A" opacity=".25"/>') + \
        hl(cx - r * .3, cy - r * .2, r * .14, r * .08, .6, -30)


def tool_base(c):
    """道具图标的圆形底座（道具栏用）。"""
    return shadow(48, 88, 36, 6, .25) + vol(circ(48, 48, 42), c, 'rad', sw=4.5, inner=f'<circle cx="48" cy="48" r="35" fill="none" stroke="{lit(c, .35)}" stroke-width="2" stroke-dasharray="3 5"/>')


def icon(name):
    if name == 'ic_star':
        return ic_star()
    if name == 'ic_coin':
        return shadow(48, 88, 32, 5) + coin_face(48, 46, 36) + sparkle(80, 18, 5)
    if name == 'ic_bolt':
        return shadow(48, 90, 24, 4) + glow(48, 48, 46, '#FFE45C', .45) + f'<g transform="translate(-16 -16) scale(1)">' + vol(bolt_shape(.92, 0, 0), '#FFD23C', sw=4.5) + '</g>'
    if name == 'ic_bag':  # jhola 布袋
        pid, pd = pattern_def('dots', '#E07B39', '#FFD08A', 10)
        s = f'<defs>{pd}</defs>' + shadow(48, 90, 32, 5)
        s += line('M30 40 Q30 6 48 6 Q66 6 66 40', INK, 8) + line('M30 40 Q30 6 48 6 Q66 6 66 40', '#B5462E', 4.5)
        s += vol(path('M14 34 L82 34 L86 86 Q48 92 10 86Z'), '#E07B39', sw=4.5, grad=f'url(#{pid})', inner=zari('M14 46 L82 46', GOLD, 3) + paisley(48, 68, .8, 0, '#FFF4DC', '#B5462E'))
        return s
    if name == 'ic_xp':
        s = shadow(48, 90, 30, 5)
        hexp = [(48 + math.cos(math.radians(-90 + k * 60)) * 40, 48 + math.sin(math.radians(-90 + k * 60)) * 40) for k in range(6)]
        s += vol(poly(hexp), '#3FA9F5', 'rad', sw=4.5)
        s += f'<path d="M30 56 L48 36 L66 56" fill="none" stroke="{INK}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/><path d="M30 56 L48 36 L66 56" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>'
        s += f'<path d="M34 72 L48 58 L62 72" fill="none" stroke="{INK}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><path d="M34 72 L48 58 L62 72" fill="none" stroke="{GOLD}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'
        return s + hl(30, 26, 8, 4, .5)
    if name == 'tool_wand':  # Jadui Chhadi
        s = tool_base(PURPLE)
        s += f'<g transform="rotate(40 48 48)">' + vol(rect(43, 34, 10, 56, 4), '#2A2F45', sw=3.6, inner=f'<rect x="43" y="80" width="10" height="10" fill="{GOLD}"/>' + f'<rect x="43" y="34" width="10" height="8" fill="{GOLD}"/>') + '</g>'
        s += glow(34, 34, 28, '#FFF6A0', .8)
        st = star_pts(34, 33, 18, 8, 5)
        s += f'<polygon points="{st}" fill="{GOLD}" stroke="{INK}" stroke-width="3.6" stroke-linejoin="round"/>' + f'<polygon points="{star_pts(32, 31, 8, 3.5, 5)}" fill="#FFF6B0"/>'
        return s + sparkle(66, 20, 6) + sparkle(16, 60, 4.5) + sparkle(60, 40, 3.5)
    if name == 'tool_scissors':
        s = tool_base(TEAL)
        for rot in (-20, 20):
            s += f'<g transform="rotate({rot} 48 52)">' + vol(path('M45 54 L46 12 Q48 8 51 12 L52 54Z'), SILVER, 'metal', sw=3.2) + '</g>'
        for (x, y) in [(34, 72), (62, 72)]:
            s += f'<circle cx="{x}" cy="{y}" r="11" fill="none" stroke="{INK}" stroke-width="10"/><circle cx="{x}" cy="{y}" r="11" fill="none" stroke="{RED}" stroke-width="5"/><path d="M{x - 9} {y - 5} A11 11 0 0 1 {x - 2} {y - 11}" stroke="#fff" stroke-width="2" fill="none" opacity=".7"/>'
        s += vol(circ(48, 54, 4.5), GOLD, 'rad', sw=2.4)
        return s
    if name == 'tool_clock':
        s = tool_base('#F2542D')
        s += vol(circ(30, 26, 10), GOLD, 'metal', sw=3.2) + vol(circ(66, 26, 10), GOLD, 'metal', sw=3.2)
        s += vol(circ(48, 52, 28), '#FFF4DC', 'rad', sw=4.5, inner=''.join(f'<circle cx="{48 + math.cos(k * math.pi / 6) * 21:.1f}" cy="{52 + math.sin(k * math.pi / 6) * 21:.1f}" r="1.8" fill="{INK}"/>' for k in range(12)))
        s += f'<circle cx="48" cy="52" r="28" fill="none" stroke="{GOLD}" stroke-width="3"/>'
        s += line('M48 52 L48 36', INK, 4) + line('M48 52 L60 58', RED, 3.4) + f'<circle cx="48" cy="52" r="3.4" fill="{INK}"/>'
        return s + hl(36, 38, 6, 3.5, .55)
    if name == 'tool_swap':  # 换订单：两张卡 + 回转箭头
        s = tool_base('#3FA9F5')
        s += vol(rect(20, 22, 34, 44, 6, -12), '#FFF4DC', sw=3.6, inner=f'<rect x="26" y="30" width="20" height="4" fill="{PINK}" transform="rotate(-12 37 44)"/>')
        s += vol(rect(42, 30, 34, 44, 6, 10), '#FFF4DC', sw=3.6, inner=f'<rect x="48" y="38" width="20" height="4" fill="{ORANGE}" transform="rotate(10 59 52)"/>')
        for d, rot in [('M22 74 Q48 90 72 72', 0)]:
            s += line(d, INK, 8) + line(d, GOLD, 4) + f'<polygon points="64,64 80,70 70,82" fill="{GOLD}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
        s += line('M70 18 Q48 4 26 18', INK, 8) + line('M70 18 Q48 4 26 18', GOLD, 4) + f'<polygon points="32,26 16,22 26,10" fill="{GOLD}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
        return s
    if name == 'tool_energy':  # 体力瓶
        s = tool_base('#5BBA47')
        s += vol(rect(40, 10, 16, 12, 3), WOOD, sw=3)
        s += vol(path('M40 20 L56 20 L56 32 Q76 40 76 62 Q76 86 48 86 Q20 86 20 62 Q20 40 40 32Z'), '#BFE8FF', sw=4.5, op=.95, inner=f'<path d="M18 58 Q48 50 78 58 L78 90 L18 90Z" fill="#3FA9F5"/>' + glow(48, 64, 24, '#FFF6A0', .6))
        s += f'<g transform="translate(48 63) scale(.36) translate(-64 -64)">' + vol(path(BOLT), '#FFD23C', sw=10) + '</g>'
        return s + streak(26, 44, 6, 30, .6, 10)
    if name == 'tool_skip':  # 直接完成装修：快进 + 小锤
        s = tool_base(TEAL)
        for dx in (0, 22):
            s += vol(path(f'M{20 + dx} 26 L{48 + dx} 48 L{20 + dx} 70Z'), '#FFF4DC', sw=4, rim=False)
        s += vol(rect(70, 26, 8, 44, 3), '#FFF4DC', sw=4, rim=False)
        return s + sparkle(78, 16, 6)
    return ''


ICONS = ['tool_wand', 'tool_scissors', 'tool_clock', 'tool_swap', 'tool_energy', 'tool_skip', 'ic_star', 'ic_coin', 'ic_bolt', 'ic_bag', 'ic_xp']
GENS = ['phool', 'mithai', 'roshni', 'kapda', 'mehendi', 'baaja', 'gehna', 'rasoi']


def build(out):
    for ch in GENS:
        out.save('main', f'gen_{ch}', G, G, gen(ch))
    out.save('main', 'cell', C, C, cell())
    out.save('main', 'cell_hi', C, C, cell(True))
    out.save('main', 'wrap', C, C, wrap())
    out.save('main', 'lock', C, C, lock())
    for n in ICONS:
        out.save('main', n, I, I, icon(n))
