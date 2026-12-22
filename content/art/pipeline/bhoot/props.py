"""主角、炮车、院墙、子弹、特效、道具、背景。"""
from lib import *
import ghosts

P, U, B = 'bhoot', 'bhoot_ui', 'bg'
BR = lg('br', '#fff3b0', '#ffcf4a', '#d98a24', '#7d4a2c')
BRH = lg('brh', '#a8641f', '#ffcf4a', '#fff6c8', '#e8a72e', '#8a4a24', vert=False)
RED = lg('rd', '#ff8a5c', '#e8382f', '#8f1a45')


def chili(x, y, s, rot=0, col='url(#rd)', f='vs'):
    """一根红辣椒，尖朝上，长约 60*s。"""
    b = g(p('M0 -32 C6 -22 14 -4 12 12 C11 24 4 27 -2 26 C-11 25 -13 14 -10 2 C-8 -10 -6 -20 0 -32Z', col), f)
    b += g(p('M-12 20 C-8 14 10 14 13 20 C10 28 6 26 3 30 C5 38 1 42 -2 41 C0 36 -2 32 -4 29 C-8 28 -11 26 -12 20Z', '#5bba47'), f)
    b += ln('M-3 -14 C-7 -4 -7 4 -6 10', '#ffd0b0', 3, opacity=.85)
    return f'<g transform="translate({x} {y}) rotate({rot}) scale({s})">{b}</g>'


def barrel(n):
    """炮管，朝上；转轴在 (50, 104)。"""
    W, H = 100, 132; cx = 50
    top, mw = [30, 24, 18, 12][n], [21, 24, 27, 31][n]
    d = BRH + RED + lg('gd', '#fffbe0', '#ffd84f', '#ff9f1c', '#b0412f')
    s = ''
    if n >= 2:
        for sx in (-1, 1): s += g(p(f'M{cx + sx * 16} 98 C{cx + sx * 44} 92 {cx + sx * 40} 60 {cx + sx * 34} 52 C{cx + sx * 30} 66 {cx + sx * 22} 72 {cx + sx * 16} 74Z', '#e8382f' if n == 2 else 'url(#gd)'), 'vs')
    s += g(p(f'M{cx - 24} 118 C{cx - 30} 92 {cx - 20} 78 {cx - mw * .78} {top + 14} H{cx + mw * .78} C{cx + 20} 78 {cx + 30} 92 {cx + 24} 118 Q{cx} 128 {cx - 24} 118Z', 'url(#brh)'), 'vw')
    s += g(rr(cx - mw, top, mw * 2, 17, 8, 'url(#brh)'), 'vw') + e(cx, top + 4, mw * .72, 4.5, '#3a1a3c') + e(cx, top + 5, mw * .5, 2.6, '#ff7a2c', opacity=.9)
    s += g(rr(cx - 23, 74, 46, 11, 5, '#e8382f' if n < 3 else '#7b4fc9'), 'vs') + ''.join(c(cx - 15 + 10 * i, 79.5, 2.6, '#ffe39a') for i in range(4))
    if n >= 1: s += g(rr(cx - 22, 52, 44, 9, 4, '#1fa398'), 'vs') + ''.join(p(f'M{cx - 18 + i * 9} 53 h8 l-4 6Z', '#ffe39a') for i in range(4))
    if n >= 3: s += g(c(cx, 100, 9, '#ff5f8f'), 'vs') + spark(cx - 12, 42, 8)
    s += chili(cx, 100 if n < 3 else 66, .42 if n < 3 else .3) if n < 3 else ''
    save(P, f'barrel_{n}', W, H, g(s, 'ink'), d, .8)


def cart():
    """炮车底座：卡车彩绘手推车。炮管转轴落在 (90, 34)。"""
    W, H = 180, 112; cx = 90
    d = BR + lg('bd', '#33c4b4', '#1b8f8f', '#1f3f7a') + lg('wd', '#e0a060', '#9a5a3a', '#4f2a50') + BRH
    s = shadow(cx, 103, 72, 7, .4)
    s += g(ln('M150 60 L176 38', '#b06a3a', 8), 'vw')
    s += g(p('M24 36 H156 L146 84 Q90 92 34 84Z', 'url(#bd)'), 'v')
    s += g(rr(16, 28, 148, 15, 7, 'url(#br)'), 'vw') + ''.join(p(f'M{24 + i * 14.6} 45 h13 l-6.5 10Z', [ROSE, GOLD, '#ff7a3c'][i % 3]) for i in range(9))
    s += flower(90, 68, 13, SAFF) + paisley(62, 68, 1.0, 60, GOLD, ORANGE) + paisley(118, 68, 1.0, -60, GOLD, ORANGE) + ln('M40 78 Q90 88 140 78', '#ffe39a', 2.4)
    for x in (42, 138):
        s += g(c(x, 84, 20, '#e8382f') + c(x, 84, 15, '#ffcf4a'), 'vw') + ''.join(ln(f'M{x} 84 l{math.cos(a) * 14:.1f} {math.sin(a) * 14:.1f}', '#a83a2f', 3) for a in [i * math.pi / 4 for i in range(8)]) + g(c(x, 84, 5.5, '#fff0c0'), 'vs')
    s += g(p('M66 34 C66 14 114 14 114 34Z', 'url(#brh)'), 'vw')
    save(P, 'cart', W, H, g(s, 'ink'), d, .9)


def chhotu(cheer):
    W, H = 116, 140; cx = 56
    d = lg('sk', '#ffcf9c', '#eda673', '#c4706a') + lg('ku', '#ffd76a', '#ff9f1c', '#b8443a') + lg('hr', '#4a3270', '#1f1840')
    s = shadow(cx, 132, 28, 5, .4)
    s += g(p('M42 104 h12 v24 q-14 6 -16 0Z M58 104 h12 l4 24 q-10 6 -16 0Z', '#fff0d8'), 'vs')
    if cheer: s += g(ln(f'M38 92 C22 84 16 66 16 52 M74 92 C90 84 98 66 98 52', '#ffb03a', 13) + c(16, 48, 8, '#f2b182') + c(98, 48, 8, '#e09a70'), 'vs')
    else: s += g(ln('M38 92 C24 98 20 106 24 112', '#ffb03a', 13) + c(25, 114, 7.5, '#f2b182') + ln('M74 92 C88 92 98 96 104 92', '#f0922a', 13) + c(105, 91, 7.5, '#e09a70'), 'vs')
    s += g(p('M36 84 C44 78 68 78 76 84 C80 96 80 108 82 116 Q56 124 30 116 C32 104 32 94 36 84Z', 'url(#ku)'), 'vs') + ln('M56 84 V104', '#b8443a', 2.5) + ln('M32 112 Q56 120 80 112', '#fff0c0', 3) + ''.join(c(x, 100, 2, '#fff0c0') for x in (42, 48, 64, 70))
    s += g(c(21, 58, 7.5, '#f2b182') + c(91, 58, 7.5, '#e09a70') + p('M22 52 C22 24 38 12 56 12 C74 12 90 24 90 52 C90 76 74 88 56 88 C38 88 22 76 22 52Z', 'url(#sk)'), 'v')
    s += g(p('M20 50 C14 18 38 4 58 6 C82 4 98 22 92 50 C88 40 84 36 80 34 C70 40 60 36 52 30 C46 38 30 38 20 50Z M54 8 q-2 -8 8 -8 q-3 5 2 8Z', 'url(#hr)'), 'vs')
    s += g(p('M20 40 Q56 24 92 40 V49 Q56 33 20 49Z', '#e8382f'), 'vs') + g(c(56, 33, 11, '#cfd6e8') , 'vs') + c(56, 33, 7, '#fff7b0') + c(54, 31, 3, '#fff')
    s += eyes(cx, 59, 15, 8.5) + ln(f'M{cx - 23} 47 q8 -4 14 0 M{cx + 9} 47 q8 -4 14 0', '#2b1c57', 3)
    s += blush(cx, 70, 23, 6, '#ff5f6f', .5) + e(cx, 67, 3.6, 2.6, '#a85a4a')
    s += grin(cx, 72, 11, 12, 0) + p(f'M{cx - 9} 73.4 Q{cx} 76 {cx + 9} 73.4 L{cx + 7} 77 H{cx - 7}Z', '#fff') if cheer else ln(f'M{cx - 8} 74 Q{cx} 82 {cx + 9} 73', '#5a1a3c', 3.2)
    save(P, 'chhotu_cheer' if cheer else 'chhotu', W, H, g(s, 'ink'), d, .85, ('#ffe0a8', 5, .4))


def wall(crack=0):
    """屋顶平台 + 女儿墙，720×232，上沿第 12px 对齐逻辑墙线 y=1060。"""
    W, H = 720, 232
    d = lg('top', '#ffd9a0', '#e8935a') + lg('par', '#e88a5a', '#b2503f', '#6a2a54') + lg('fl', '#8f4a52', '#5a2c5c', '#2f1d4c')
    s = ''
    if crack == 0:
        s += rr(0, 66, 720, 170, 0, 'url(#fl)')
        # 地砖（透视渐宽）
        s += ''.join(ln(f'M{360 + i * 46} 66 L{360 + i * 74} 232', '#3f2150', 2.5, opacity=.55) for i in range(-8, 9))
        s += ''.join(ln(f'M0 {y} H720', '#3f2150', 2.5, opacity=.55) for y in (92, 126, 170, 222))
        s += ''.join(ln(f'M0 {y + 2} H720', '#c9786a', 1.4, opacity=.3) for y in (92, 126, 170, 222))
        # 地上的 rangoli 花毯
        s += f'<g transform="translate(360 158) scale(1 .42)" opacity=".62">' + ''.join(e(0, -112, 22, 40, col, 0, transform=f'rotate({a})') for a, col in [(i * 30, [ROSE, SAFF, '#2fbfae'][i % 3]) for i in range(12)]) + c(0, 0, 82, '#7b2f6e') + ''.join(e(0, -56, 13, 24, GOLD, 0, transform=f'rotate({i * 45})') for i in range(8)) + c(0, 0, 30, ORANGE) + c(0, 0, 14, '#ffe9b0') + '</g>'
        s += f'<rect x="0" y="62" width="720" height="26" fill="{INK}" opacity=".35" filter="url(#b5)"/>'
        # 女儿墙墙身
        s += g(p('M-39 22 H759 V74 H-39Z', 'url(#par)', filter='url(#grain)'), 'vw')
        for i in range(12):
            x = 30 + i * 60
            s += g(p(f'M{x - 17} 70 V50 Q{x - 17} 40 {x - 9} 38 Q{x - 4} 36 {x} 30 Q{x + 4} 36 {x + 9} 38 Q{x + 17} 40 {x + 17} 50 V70Z', '#4a1f4e'), 'ink1') + ln(f'M{x - 14} 68 V51 Q{x - 14} 43 {x - 7} 41 Q{x - 3} 39 {x} 35', '#ffb27a', 2, opacity=.7) + c(x, 54, 4, '#ffcf6a', opacity=.8)
            s += p(f'M{x + 30} 40 l6 9 -6 9 -6 -9Z', '#ffe0ae') + c(x + 30, 49, 2.2, '#b2452b')
        s += g(rr(-39, 12, 798, 15, 5, 'url(#top)'), 'vw') + ''.join(p(f'M{i * 24} 27 h22 l-11 8Z', ['#1fa398', '#ffcf4a'][i % 2]) for i in range(30))
        save(P, 'wall', W, H, s, d, 1)
        return
    # 裂缝：透明叠加层，越来越多
    rnd = random.Random(10 + crack); s = ''
    n = [0, 3, 6, 9][crack]
    for i in range(n):
        x = 720 * (i + .5) / n + rnd.uniform(-30, 30); y = 14; pth = f'M{x:.0f} {y}'; br = ''
        for k_ in range(3 + crack):
            x += rnd.uniform(-13, 13); y += rnd.uniform(9, 14); pth += f' L{x:.0f} {y:.0f}'
            if rnd.random() < .5: br += f' M{x:.0f} {y:.0f} l{rnd.choice([-1, 1]) * rnd.uniform(9, 18):.0f} {rnd.uniform(4, 10):.0f}'
        s += ln(pth + br, '#ffcfa0', 6, opacity=.45, transform='translate(1.6 1.6)') + ln(pth + br, '#2a1238', 4.2)
        if crack >= 2: s += p(f'M{x - 14:.0f} 11 l{8 + crack * 2} 0 -3 9 -7 5 -6 -6Z', '#2a1238')
        if crack == 3 and i % 2: s += g(p(f'M{x + 6:.0f} 74 l14 -6 10 8 -6 9 -16 0Z', '#c9614a'), 'vs')
    save(P, f'wall_crack_{crack}', W, 96, s, d, 1)


def flame(cx, y, s, i=0):
    """火苗：底部中心 (cx,y)，高约 60*s，i 是帧。"""
    w = [0, 5, -3, -6][i]; h = [60, 54, 64, 56][i]
    f1 = f'M0 0 C-22 0 -26 -20 -14 -34 C-10 -28 -8 -28 -8 -30 C-10 -44 {w - 4} {-h + 6} {w} {-h} C{w + 4} -46 20 -40 20 -18 C20 -4 10 0 0 0Z'
    f2 = f'M0 -2 C-13 -2 -15 -14 -8 -22 C-6 -18 -4 -20 -4 -24 C-3 -32 {w * .6} -36 {w * .6} {-h * .66} C6 -30 12 -24 12 -13 C12 -4 6 -2 0 -2Z'
    f3 = f'M0 -3 C-7 -3 -7 -11 -3 -15 C-1 -19 0 -22 1 -25 C5 -18 7 -13 6 -9 C5 -4 3 -3 0 -3Z'
    return f'<g transform="translate({cx} {y}) scale({s})">{p(f1, "#ff5a26")}{p(f2, "#ffb52c")}{p(f3, "#fffbd8")}</g>'


def small():
    for n in range(4): barrel(n)
    cart(); chhotu(False); chhotu(True)
    for n in range(4): wall(n)
    glow = lambda cx, cy, r, col, op=.8: c(cx, cy, r, f'url(#{col})', opacity=op)
    fg = lambda i, col: rg(i, (col, .95), (col, .35), (col, 0), cx=.5, cy=.5, r=.5)
    # 小油灯
    s = g(flame(32, 38, .42), 'ink1') + g(p('M10 36 Q32 44 54 36 Q52 56 32 57 Q12 56 10 36Z', 'url(#pot)') + e(32, 37, 21, 4, '#5a2238'), 'vw') + ''.join(c(x, 48, 2, '#ffe9b0') for x in (22, 29, 36, 43))
    save(P, 'diya', 64, 64, glow(32, 26, 30, 'G') + g(s, 'ink1'), fg('G', '#ffb52c') + ghosts.POT, .7)
    # 盐线（可左右平铺，宽 240）
    rnd = random.Random(2); s = '<rect x="-20" y="22" width="280" height="24" fill="#bfe9ff" opacity=".45" filter="url(#b5)"/>'
    for i in range(24):
        x = i * 10 + 5; r_ = 8 + 5 * abs(math.sin(i * 1.7)); s += e(x, 42 - r_ * .3, 9, r_, '#e9f6ff')
    s = g(s) ; s += ''.join(p(f'M{x} {y} l4 -7 5 6 -4 6Z', '#fff') + ln(f'M{x + 1} {y + 1} l3 4', '#9cc7ea', 1.4) for x, y in [(rnd.uniform(4, 230), rnd.uniform(28, 44)) for _ in range(26)])
    s += ''.join(spark(x, y, 7) for x, y in [(30, 24), (110, 20), (184, 26)])
    save(P, 'salt_line', 240, 52, s, '', .7)

    # ── 子弹（尖朝上，锚点居中）
    def bul(name, w, h, col, inner, k=.6, halo=.85):
        save(P, name, w, h, e(w / 2, h / 2, w / 2, h / 2, 'url(#H)', opacity=halo) + g(inner, 'ink1'), fg('H', col) + RED, k)
    bul('b_mirchi', 44, 72, '#ff8a3c', chili(22, 35, .82))
    bul('b_mirchi_big', 64, 96, '#ffcf4a', flame(32, 92, .62, 2).replace('scale(0.62)', 'scale(.62 -.62) translate(0 52)') + chili(32, 44, 1.12) + spark(24, 30, 8))
    bul('b_seed', 28, 28, '#ffc93c', g(c(14, 14, 7.5, '#ffcf4a'), 'vs') + c(11.5, 11.5, 2, '#fff'))
    bul('b_fire', 52, 80, '#ff5a26', f'<g transform="rotate(180 26 40)">{flame(26, 72, .95, 0)}</g>' + chili(26, 32, .62))
    bul('b_ice', 48, 76, '#6fdcff', g(p('M24 8 L37 30 L31 62 L24 70 L17 62 L11 30Z', '#aeefff') + p('M24 8 L37 30 L24 34Z', '#6cc6f5') + p('M24 8 L11 30 L24 34Z', '#ecfcff') + p('M24 34 L31 62 L24 70Z', '#4f9fe8'), 'vs') + ln('M19 26 L23 16', '#fff', 3) + spark(34, 18, 7))
    bul('b_split', 52, 72, '#ffe14d', chili(15, 40, .56, -18) + chili(37, 40, .56, 18) + chili(26, 32, .66))
    bul('patakha', 60, 60, '#ff9f1c', f'<g transform="rotate(-24 30 32)">' + g(rr(20, 18, 20, 32, 5, '#e8382f'), 'vs') + rr(19, 20, 22, 5, 2, GOLD) + rr(19, 43, 22, 5, 2, GOLD) + poly(star(30, 34, 6, 2.6), GOLD) + '</g>' + ln('M22 18 q-6 -8 -12 -6', '#ffe3b8', 3) + spark(10, 12, 9, '#fff2a0'))
    # 敌弹
    save(P, 'sp_bubble', 52, 52, g(c(26, 26, 19, 'url(#q)'), 'ink1') + ln('M15 22 q3 -8 11 -9', '#fff', 4) + c(34, 34, 3, '#fff'), rg('q', ('#f4ffd8', .95), ('#a6f05a', .8), ('#4fb84a', .95)), .6)
    save(P, 'sp_pod', 48, 72, g(ln('M24 12 v-6', '#3a8f58', 4) + g(p('M16 12 C8 24 18 32 12 44 C12 62 34 64 36 48 C40 34 28 28 33 12 Q24 6 16 12Z', '#b86a3c'), 'vw') + e(18, 24, 4, 8, '#f0b070', 10, opacity=.7), 'ink'), '', .6, ('#ffb27a', 4, .6))
    save(P, 'sp_pin', 64, 64, g(f'<g transform="rotate(45 32 32)">' + g(rr(28, 2, 8, 60, 4, '#8f4c3c') + rr(20, 14, 24, 36, 9, '#e8a45c'), 'vw') + ln('M27 20 v22', '#fff0c8', 3) + '</g>', 'ink'), '', .6, ('#ffd08a', 4, .6))
    save(P, 'sp_bolt', 44, 72, e(22, 36, 22, 36, 'url(#H)') + g(p('M26 6 L10 38 H20 L15 66 L35 30 H24Z', '#d9b0ff'), 'ink') + p('M24 14 L15 35 H23Z', '#fff'), fg('H', '#a45cff'), .6)
    # 枪口火光
    save(P, 'muzzle', 96, 96, c(48, 48, 46, 'url(#H)') + poly(star(48, 48, 40, 13, 8, -90), '#ffb52c') + poly(star(48, 48, 27, 10, 8, -67), '#fff6c8') + c(48, 48, 9, '#fff'), fg('H', '#ff9f1c'))
    # ── 效果
    for i in range(4): save(P, f'fire_{i}', 72, 84, e(36, 52, 36, 32, 'url(#H)', opacity=.6) + flame(36, 80, 1.18, i), fg('H', '#ff7a2c'))
    s = g(p('M12 70 C6 40 20 12 60 10 C98 8 118 38 110 72 C108 88 100 84 96 98 L88 82 L80 106 L70 84 L60 112 L50 86 L40 104 L34 84 L24 98 C20 84 14 84 12 70Z', '#9fe6ff', opacity=.42, stroke='#e8fbff', stroke_width=4)) + ln('M26 40 L38 22 M34 50 L58 18', '#fff', 5, opacity=.85) + ln('M82 30 l10 14 -6 14 M70 60 l8 12', '#e8fbff', 2.6) + spark(96, 26, 11) + spark(24, 66, 8)
    save(P, 'ice_crust', 122, 120, g(s), '', 1, ('#9fe6ff', 6, .8))
    save(P, 'bolt_seg', 128, 36, ln('M0 18 L20 10 L34 26 L56 8 L70 24 L92 10 L106 26 L128 18', '#8a5cff', 12, opacity=.45, filter='url(#b2)') + ln('M0 18 L20 10 L34 26 L56 8 L70 24 L92 10 L106 26 L128 18', '#ffe14d', 7) + ln('M0 18 L20 10 L34 26 L56 8 L70 24 L92 10 L106 26 L128 18', '#fff', 3))
    puff = lambda col, op: ''.join(c(x, y, r_, col) for x, y, r_ in [(64, 66, 34), (34, 74, 22), (94, 74, 22), (46, 44, 22), (84, 44, 24), (64, 94, 22)])
    save(P, 'garlic_cloud', 128, 128, g(g(puff('#d6f59a', 1), 'v') + ''.join(c(x, y, 4, '#f4ffd0') for x, y in [(40, 60), (88, 58), (66, 84), (58, 40)]) + ln('M50 66 q8 -8 14 0 t14 0', '#7fae4a', 3), opacity=.72), '', 1)
    save(P, 'chutney', 220, 132, g(g(p('M20 70 C10 36 60 14 108 18 C160 8 212 34 204 72 C200 110 150 120 108 116 C60 124 24 106 20 70Z', '#d8402a'), 'vw') + p('M44 66 C44 42 90 32 120 36 C160 34 184 50 176 70 C164 92 70 98 44 66Z', '#ff7a3c', opacity=.55) + ''.join(g(c(x, y, r_, '#ff9a4a'), 'vs') + c(x - r_ * .3, y - r_ * .3, r_ * .25, '#fff') for x, y, r_ in [(64, 58, 11), (104, 76, 15), (150, 56, 12), (128, 48, 7), (172, 80, 7), (52, 84, 6)]) + e(88, 48, 9, 5, '#fff0d0', -20) + e(138, 88, 9, 5, '#fff0d0', 20) + g(e(40, 44, 7, 3, LEAF, 30) + e(166, 100, 7, 3, LEAF, -30), 'ink1'), 'ink1', opacity=.92), '', 1, ('#ff5a26', 8, .6))
    for i in range(4):  # 鬼消散
        r_, o = [34, 42, 48, 52][i], [1, .85, .6, .3][i]; inner = ''
        n = 7
        for k_ in range(n):
            a = k_ * 2 * math.pi / n + i * .25; q = [16, 27, 37, 44][i]; inner += c(64 + math.cos(a) * q, 64 + math.sin(a) * q, [19, 18, 14, 9][i], '#f1efff')
        if i < 2: inner += c(64, 64, [26, 20][i], '#ffffff')
        save(P, f'puff_{i}', 128, 128, g(g(inner, 'vs') + (''.join(spark(64 + math.cos(a) * 54, 64 + math.sin(a) * 54, 8) for a in (.4, 2.1, 3.8, 5.3)) if i in (1, 2) else ''), opacity=o))
    save(P, 'xp', 40, 40, c(20, 20, 20, 'url(#H)') + g(e(14, 14, 7, 4, '#e8fbff', 35, opacity=.9) + e(27, 14, 7, 4, '#e8fbff', -35, opacity=.9) + e(20, 22, 6.5, 8.5, '#fff27a'), 'ink1') + e(20, 25, 3.6, 4, '#fff'), fg('H', '#c8ff5a'), .6)
    save(P, 'jugnu', 76, 76, c(38, 38, 38, 'url(#H)') + g(g(e(24, 26, 15, 8, '#dff6ff', 38, opacity=.92) + e(52, 26, 15, 8, '#c4e6fb', -38, opacity=.92), 'vs') + g(e(38, 48, 13, 16, '#eaff5a'), 'vs') + e(38, 52, 8, 9, '#fff', opacity=.85, filter='url(#b2)') + g(p('M26 42 C26 14 50 14 50 42 Q38 48 26 42Z', '#3f7a6a'), 'vs') + ln('M38 34 V44', '#24504f', 2) + eyes(38, 28, 5, 4) + ln('M33 18 q-3 -8 -8 -8 M43 18 q3 -8 8 -8', INK, 2.6), 'ink1'), fg('H', '#d8ff5a'), .7)
    save(P, 'shock_ring', 256, 256, c(128, 128, 112, 'none', stroke='#ffb52c', stroke_width=20, opacity=.35, filter='url(#b5)') + c(128, 128, 112, 'none', stroke='#fff0b8', stroke_width=7) + c(128, 128, 96, 'none', stroke='#ff8a3c', stroke_width=4, stroke_dasharray='14 10') + ''.join(f'<g transform="rotate({i * 30} 128 128)">{p("M128 6 l7 10 -7 10 -7 -10Z", "#ffe14d")}</g>' for i in range(12)))
    save(P, 'freeze_shard', 40, 52, g(p('M20 4 L34 20 L26 48 L8 34 L6 16Z', '#b8f1ff') + p('M20 4 L34 20 L20 24Z', '#7ccdf5') + p('M20 24 L34 20 L26 48Z', '#5aa9ea') + p('M20 4 L20 24 L6 16Z', '#f2fdff'), 'ink1'), '', .6)
    save(P, 'fog', 320, 220, g(''.join(e(x, y, rx, ry, '#c9d8f2', opacity=o) for x, y, rx, ry, o in [(160, 120, 130, 70, .8), (90, 100, 70, 48, .75), (232, 98, 72, 50, .75), (160, 74, 80, 44, .7), (120, 150, 80, 36, .6), (212, 152, 76, 34, .6)]), 'b12') + ln('M92 104 c-14 -18 14 -32 24 -16 c8 12 -8 18 -14 10 M206 126 c-14 -18 14 -32 24 -16 c8 12 -8 18 -14 10', '#fff', 5, opacity=.5, filter='url(#b2)'))
    save(P, 'aegis', 160, 160, c(80, 80, 74, 'url(#Q)') + c(80, 80, 72, 'none', stroke='#ffe58a', stroke_width=5) + ''.join(f'<g transform="rotate({i * 60} 80 80)">{ln("M80 14 l18 10 v20 l-18 10 -18 -10 v-20Z", "#fff0b0", 2, opacity=.5)}</g>' for i in range(6)) + p('M26 58 A60 60 0 0 1 70 22 A72 72 0 0 0 34 66Z', '#fff', opacity=.85), rg('Q', ('#ffd84f', 0), ('#ffd84f', .08), ('#ffb52c', .5), cx=.5, cy=.5, r=.5))
    save(P, 'elite_ring', 192, 96, e(96, 48, 86, 38, 'url(#Q)') + e(96, 48, 82, 35, 'none', stroke='#ffc93c', stroke_width=6) + e(96, 48, 68, 27, 'none', stroke='#ff8a3c', stroke_width=3, stroke_dasharray='10 8') + ''.join(p(f'M{96 + math.cos(a) * 82:.1f} {48 + math.sin(a) * 35 - 9:.1f} l7 9 -7 9 -7 -9Z', '#fff3a8') for a in [i * math.pi / 4 for i in range(8)]), rg('Q', ('#ffe14d', .55), ('#ff9f1c', .3), ('#ff9f1c', 0), cx=.5, cy=.5, r=.5))
    save(P, 'matka_shard', 48, 48, g(p('M8 14 L32 6 L42 26 L24 42 L12 34Z', '#d8653c', filter='url(#grain)'), 'vw') + ln('M14 22 L36 16', '#fff1d6', 4), '', .6)
    save(P, 'cloth_bit', 32, 32, p('M4 12 Q14 2 26 8 Q30 18 22 28 Q10 28 4 12Z', '#efeaff', stroke=INK, stroke_width=2.4))
    # 风筝
    s = g(p('M64 6 L118 62 L64 118 L10 62Z', '#e8447f'), 'v') + p('M64 6 L118 62 L64 62Z', GOLD) + p('M64 62 L64 118 L10 62Z', '#1fa398') + p('M64 26 L98 62 L64 98 L30 62Z', '#fff0d0', opacity=.9) + flower(64, 62, 15, ORANGE) + ln('M64 6 V118 M10 62 Q64 34 118 62', '#7a3a4a', 3) + p('M10 62 L64 6 L40 40Z', '#fff', opacity=.35)
    s += g(p('M64 116 l-16 20 q16 8 32 0Z', '#ff8a3c'), 'vs') + ln('M52 134 q-10 12 -4 22 M64 138 q6 12 -2 20 M76 134 q12 8 8 20', GOLD, 4)
    save(P, 'patang', 128, 164, g(s, 'ink'), '', .9, ('#ffe0a8', 5, .5))
    save(P, 'dhol', 132, 104, g(shadow(66, 96, 44, 6, .35) + g(p('M22 22 Q66 6 110 22 Q122 50 110 80 Q66 96 22 80 Q10 50 22 22Z', '#d8432f'), 'vw') + ''.join(ln(f'M{26 + i * 16} {20 - 4 * math.sin((i + .5) / 5 * math.pi)} L{34 + i * 16} {82 + 4 * math.sin((i + .5) / 5 * math.pi)} L{42 + i * 16} {19 - 4 * math.sin((i + 1) / 5 * math.pi)}', '#ffe9b8', 3) for i in range(5)) + g(e(20, 51, 12, 31, '#fff0d0') + e(112, 51, 12, 31, '#f0c898'), 'vw') + e(20, 51, 6, 16, '#7a3a3a') + e(112, 51, 6, 16, '#7a3a3a') + flower(66, 50, 13, GOLD), 'ink'), '', .8, ('#ffe0a8', 5, .5))
    # ── 进化 / 终极
    s = f'<rect x="8" y="0" width="80" height="512" fill="url(#A)"/><rect x="30" y="0" width="36" height="512" fill="url(#C)"/>'
    save(P, 'lance', 96, 512, s, '<linearGradient id="A" x1="0" x2="1"><stop offset="0" stop-color="#ffe14d" stop-opacity="0"/><stop offset=".3" stop-color="#ffc93c" stop-opacity=".75"/><stop offset=".5" stop-color="#fff" stop-opacity="1"/><stop offset=".7" stop-color="#ffc93c" stop-opacity=".75"/><stop offset="1" stop-color="#ffe14d" stop-opacity="0"/></linearGradient><linearGradient id="C" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>')
    save(P, 'gilli_ball', 84, 84, c(42, 42, 42, 'url(#H)') + g(g(c(42, 42, 25, 'url(#o)'), 'v') + g(p('M18 36 Q42 22 66 36 L67 47 Q42 32 17 47Z', '#1fa398') + p('M20 52 Q42 38 64 52 L58 61 Q42 50 26 61Z', GOLD)) + poly(star(42, 27, 7, 3), '#fff6c8') + gloss(33, 29, 8, 5, -30, .85), 'ink'), fg('H', '#ff7a2c') + rg('o', '#ffcf6a', '#ff6a2c', '#a8244a'), .7)
    s = g(p('M44 8 L62 40 L58 128 H26 L22 44Z', '#c8f0ff') + p('M44 8 L62 40 L46 52Z', '#7cc4f0') + p('M46 52 L62 40 L58 128 H44Z', '#5a9ee0') + p('M44 8 L46 52 L22 44Z', '#f6feff') + p('M22 62 L8 84 L14 128 H30Z', '#a8dcf8') + p('M62 70 L78 90 L72 128 H56Z', '#7cc4f0'), 'ink')
    save(P, 'crystal', 88, 136, s + spark(34, 32, 12) + spark(68, 84, 8), '', .7, ('#bff0ff', 6, .8))
    save(P, 'hail', 52, 76, p('M26 44 L12 2 H40Z', '#bff0ff', opacity=.35) + g(p('M26 26 L42 36 L44 54 L28 68 L11 58 L10 38Z', '#d8f6ff') + p('M26 26 L42 36 L28 46Z', '#a4dcf8') + p('M28 46 L42 36 L44 54 L28 68Z', '#6cb0ea'), 'ink1') + spark(18, 40, 7), '', .6)
    s = f'<g transform="translate(28 78) scale(1 -1)">{flame(0, 0, .8, 1)}</g>' + g(g(rr(17, 34, 22, 48, 5, '#7b4fc9') + p('M13 36 L28 8 L43 36Z', '#ff5a3c') + p('M17 66 L6 86 L17 82Z M39 66 L50 86 L39 82Z', GOLD), 'vs') + rr(17, 48, 22, 7, 0, GOLD) + poly(star(28, 68, 7, 3), '#fff0c0'), 'ink')
    save(P, 'rocket', 56, 132, s, '', .6, ('#ffcf4a', 4, .6))
    save(P, 'cannon_ult', 176, 150, g(g(p('M34 146 C22 96 40 80 36 34 H140 C136 80 154 96 142 146Z', 'url(#brh)') + rr(24, 14, 128, 30, 12, 'url(#brh)'), 'vw') + e(88, 22, 48, 8, '#3a1a3c') + e(88, 23, 36, 5, '#ffe14d') + g(rr(34, 76, 108, 20, 9, '#7b4fc9'), 'vs') + ''.join(flower(x, 86, 8, GOLD) for x in (52, 76, 100, 124)) + g(c(88, 118, 14, '#ff5f8f'), 'vs') + gloss(56, 60, 5, 14, 5, .6), 'ink'), BRH, 1, ('#ffe14d', 8, .7))
    for nm, h_ in [('aim_line', 256)]:
        save(P, nm, 12, h_, ''.join(c(6, 12 + i * 22, 3.4, '#fff6c8', opacity=1 - i * .075) for i in range(12)))
