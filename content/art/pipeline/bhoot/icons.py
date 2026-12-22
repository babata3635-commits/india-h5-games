"""技能 / 进化 / 终极图标、卡框、局内道具、工坊图标。"""
from lib import *
import ghosts
from props import chili, flame, BRH, RED, BR

U = 'bhoot_ui'
INKW = dict(stroke=INK, stroke_width=3)


def at(x, y, s, body, rot=0): return f'<g transform="translate({x} {y}) rotate({rot}) scale({s})">{body}</g>'


# ── 小图元（原点居中，尺寸约 ±40）
def g_flame(s=1): return at(0, 34 * s, 1.15 * s, flame(0, 0, 1, 0))
def g_kulfi():
    return (g(rr(-5, 18, 10, 26, 5, '#e8b070'), 'vw') + g(p('M-17 22 C-22 -10 -14 -40 0 -40 C14 -40 22 -10 17 22 Q0 30 -17 22Z', '#d8f6ff'), 'v')
            + p('M-17 4 C-10 12 -6 0 0 8 C6 14 10 2 18 6 L17 22 Q0 30 -17 22Z', '#ffc2d8') + ''.join(e(x, y, 3, 1.6, '#5bba47', r_) for x, y, r_ in [(-6, -14, 30), (6, -22, -40), (4, -4, 20), (-4, -30, 60)]) + ln('M-9 -24 Q-11 -10 -10 0', '#fff', 4))
def g_bolt(col='#ffe14d'): return g(p('M10 -44 L-24 6 H-4 L-12 44 L26 -12 H4Z', col), 'vs') + p('M7 -34 L-15 2 H-4Z', '#fff', opacity=.8)
def g_garlic(): return g(p('M0 -40 C4 -30 6 -24 14 -18 C36 -8 40 28 12 34 Q0 40 -12 34 C-40 28 -36 -8 -14 -18 C-6 -24 -4 -30 0 -40Z', '#fff6ea'), 'v') + ln('M-4 -24 C-18 -8 -18 20 -8 34 M4 -24 C18 -8 18 20 8 34 M0 -22 V34', '#c9a0c8', 2.6) + ln('M-7 36 q7 6 14 0', '#b08a5a', 3)
def seeds(pts, r=6, col='#ffcf4a'): return g(''.join(c(x, y, r, col) for x, y in pts), 'vs') + ''.join(c(x - r * .3, y - r * .3, r * .28, '#fff') for x, y in pts)
def g_lime(s=1): return at(0, 0, s, g(p('M0 -34 C8 -30 24 -24 25 2 C25 24 10 30 0 34 C-10 30 -25 24 -25 2 C-24 -24 -8 -30 0 -34Z', '#cdea4a'), 'v') + ''.join(c(x, y, 1.6, '#8fbf30') for x, y in [(6, -8), (12, 6), (2, 12), (-6, 2), (8, 20)]) + g(p('M2 -30 q14 -14 24 -6 q-8 12 -24 6Z', LEAF), 'vs'))
def g_ball(r=20): return at(0, 0, r / 24, g(c(0, 0, 24, '#ff7a3c'), 'v') + p('M-23 -6 Q0 -20 23 -6 L24 5 Q0 -9 -24 5Z', '#1fa398') + p('M-21 11 Q0 -3 21 11 L15 19 Q0 8 -15 19Z', GOLD) + gloss(-9, -13, 7, 4, -30, .8))
def g_tube(x, rot=0): return at(x, 0, 1, g(p('M-12 34 L-9 -24 H9 L12 34 Q0 40 -12 34Z', 'url(#brh)') + rr(-12, -34, 24, 12, 5, 'url(#brh)'), 'vw') + e(0, -31, 8, 3, '#3a1a3c') + rr(-11, 6, 22, 7, 2, '#e8382f'), rot)
def g_fly(s=1): return at(0, 0, s, g(e(-15, -12, 15, 8, '#dff6ff', 38, opacity=.95) + e(15, -12, 15, 8, '#c4e6fb', -38, opacity=.95), 'vs') + c(0, 12, 24, '#eaff5a', opacity=.5, filter='url(#b5)') + g(e(0, 12, 13, 17, '#eaff5a'), 'vs') + e(0, 16, 8, 9, '#fff', opacity=.8, filter='url(#b2)') + g(p('M-12 4 C-12 -26 12 -26 12 4 Q0 10 -12 4Z', '#3f7a6a'), 'vs') + eyes(0, -10, 5, 4) + ln('M-5 -20 q-3 -8 -8 -8 M5 -20 q3 -8 8 -8', INK, 2.6))
def g_kite(s=1): return at(0, -4, s, g(p('M0 -40 L36 -4 L0 32 L-36 -4Z', '#e8447f'), 'v') + p('M0 -40 L36 -4 H0Z', GOLD) + p('M0 -4 V32 L-36 -4Z', '#1fa398') + ln('M0 -40 V32 M-36 -4 Q0 -24 36 -4', '#7a3a4a', 2.6) + p('M-36 -4 L0 -40 L-16 -18Z', '#fff', opacity=.4) + g(p('M0 30 l-11 14 q11 5 22 0Z', '#ff8a3c'), 'vs') + ln('M-6 45 q-6 6 -2 12 M6 45 q6 6 2 12', GOLD, 3))
def g_salt(): return g(p('M-40 28 C-26 26 -18 -6 0 -20 C18 -6 26 26 40 28 Q0 40 -40 28Z', '#f4fbff'), 'v') + ''.join(p(f'M{x} {y} l5 -8 6 7 -5 7Z', '#fff', stroke='#8fbde0', stroke_width=1.4) for x, y in [(-16, 20), (0, 4), (10, 22), (-6, 28), (22, 26)]) + spark(-20, -14, 9) + spark(18, -22, 12)
def g_dhol(s=1): return at(0, 0, s, g(p('M-30 -24 Q0 -36 30 -24 Q40 0 30 24 Q0 36 -30 24 Q-40 0 -30 -24Z', '#d8432f'), 'vw') + ln('M-26 -26 L-18 28 L-9 -31 L0 32 L9 -31 L18 28 L26 -26', '#ffe9b8', 3) + g(e(-32, 0, 10, 25, '#fff0d0') + e(32, 0, 10, 25, '#f0c898'), 'vw') + e(-32, 0, 5, 12, '#7a3a3a') + e(32, 0, 5, 12, '#7a3a3a'))
def g_wall(): return g(''.join(rr(x, y, 26, 15, 3, col) for x, y, col in [(-40, 14, '#e07a4a'), (-12, 14, '#c95f45'), (16, 14, '#e07a4a'), (-28, -3, '#d56b45'), (0, -3, '#ea8a55'), (-14, -20, '#e07a4a')]), 'vw') + g(p('M20 -40 l9 4 v10 q0 10 -9 15 q-9 -5 -9 -15 v-10Z', '#7fd1f2'), 'vs') + ln('M20 -30 v12 M14 -24 h12', '#fff', 4)
def g_trowel(): return g(p('M-40 30 Q-10 6 40 22 Q34 38 -36 38Z', '#d98a5a'), 'vw') + at(4, -8, 1, g(p('M-26 24 L22 24 L-2 -8Z', '#dfe6f2') + ln('M0 -8 q8 -8 6 -14', '#8f9ab8', 6) + rr(0, -42, 13, 24, 6, '#c9553a'), 'vs') + gloss(-8, 14, 9, 3, -30, .8), 24)
def g_chai(): return g(p('M-22 -14 H22 L15 32 Q0 38 -15 32Z', '#d8874a'), 'vw') + p('M-20 -10 H20 L18 0 Q0 6 -18 0Z', '#ffd9a8') + ln('M-13 6 L-9 26', '#fff', 5, opacity=.7) + ln('M-9 -22 q-7 -8 0 -14 t0 -13 M9 -22 q-7 -8 0 -14 t0 -13', '#fff', 5, opacity=.85)
def g_hand(): return g(p('M-20 34 C-28 14 -30 -2 -24 -4 C-18 -6 -16 6 -13 8 L-15 -26 C-15 -34 -5 -34 -4 -26 L-2 -4 L2 -30 C3 -38 13 -36 12 -28 L10 -2 L17 -22 C20 -29 28 -26 26 -18 L20 14 C20 26 14 34 8 38Z', '#f2b182'), 'v') + g(rr(-18, 26, 34, 9, 4, GOLD), 'vs') + ln('M-44 -20 h16 M-46 -4 h12 M-44 12 h14', '#fff', 5) + c(-1, 14, 7, '#c0392b', opacity=.7)
def g_eye(): return g(p('M-42 0 Q0 -36 42 0 Q0 36 -42 0Z', '#fff'), 'vs') + c(0, 0, 17, '#e8382f') + c(0, 0, 8, INK) + c(-6, -6, 5, '#fff') + ln('M0 -40 V-26 M0 40 V26 M-22 -34 l5 9 M22 -34 l-5 9', '#ffe14d', 5)
def g_cloud(col='#e4ebff'): return g(c(-20, 4, 18, col) + c(20, 4, 18, col) + c(0, -8, 24, col) + rr(-36, 2, 72, 20, 10, col), 'v')
def g_crys(s=1): return at(0, 0, s, g(p('M-30 36 L-36 8 L-26 -10 L-14 10 L-12 36Z', '#a8dcf8') + p('M12 36 L12 6 L26 -16 L36 8 L32 36Z', '#7cc4f0') + p('M-16 38 L-18 -14 L0 -44 L18 -14 L16 38Z', '#d8f6ff'), 'vs') + p('M0 -44 L18 -14 L16 38 H2Z', '#6cb4ec', opacity=.7) + ln('M-9 -12 V24', '#fff', 4))
def g_can(): return g(p('M-24 36 C-32 6 -20 -6 -24 -26 H24 C20 -6 32 6 24 36Z', 'url(#brh)') + rr(-31, -40, 62, 17, 7, 'url(#brh)'), 'vw') + e(0, -35, 23, 5, '#3a1a3c') + e(0, -34, 16, 3, '#fff27a') + g(rr(-26, 2, 52, 11, 4, '#7b4fc9'), 'vs') + ''.join(c(x, 7.5, 3, GOLD) for x in (-16, 0, 16))
def boom(r, cols=('#ff5a26', '#ffb52c', '#fff6c8'), n=10): return poly(star(0, 0, r, r * .62, n), cols[0]) + poly(star(0, 0, r * .74, r * .46, n, -72), cols[1]) + poly(star(0, 0, r * .45, r * .28, n), cols[2])
def fw(x, y, r, col):  # 一朵烟花
    return ''.join(ln(f'M{x + math.cos(a) * r * .3:.1f} {y + math.sin(a) * r * .3:.1f} L{x + math.cos(a) * r * .8:.1f} {y + math.sin(a) * r * .8:.1f}', col, max(2.5, r * .13)) + c(x + math.cos(a) * r, y + math.sin(a) * r, max(1.8, r * .09), '#fff6c8') for a in [i * math.pi / 5 for i in range(10)]) + c(x, y, r * .16, '#fff')
def rocket_s(s, rot, col='#7b4fc9'): return at(0, 0, s, at(0, 26, .5, flame(0, 0, 1, 1).replace('scale(1)', 'scale(1 -1)')) + g(rr(-9, -14, 18, 38, 4, col) + p('M-13 -12 L0 -36 L13 -12Z', '#ff5a3c') + p('M-9 12 L-19 28 L-9 25Z M9 12 L19 28 L9 25Z', GOLD), 'vs') + rr(-9, -2, 18, 6, 0, GOLD), rot)
def mini_ghost(x, y, s): return at(x, y, s, g(p(sheet(0, -22, 40, 46, 3, 5), '#f4f2ff'), 'vs') + ouch(0, -2, 8, 5, INK, 2.6) + e(0, 9, 3, 4, '#4a1540'))


FAM = dict(fire=('#ffb45c', '#e0402e', '#6e1846'), ice=('#a8ecff', '#3a94dc', '#2a3a94'), bolt=('#b99bff', '#6a3fc4', '#2c1c68'), garlic=('#d4f07a', '#5aa53f', '#1f5560'),
           seed=('#ffe08a', '#d98a24', '#7a3246'), shot=('#7fe6d6', '#1f988f', '#1f3f78'), pal=('#8fa8ff', '#4454b8', '#241f5e'), guard=('#ffb08a', '#b8453f', '#541a4c'), stat=('#ff9fb4', '#c92f62', '#561a58'), chai=('#ffe6b8', '#c9833f', '#6a3244'))
D = BRH + RED + BR


def badge(name, fam, glyph, tier=0, fam2=None):
    a, b_, d_ = FAM[fam]; a2 = FAM[fam2][1] if fam2 else b_
    S = [128, 148, 176][tier]; m = S / 2
    defs = D + rg('bg', a, b_ if tier < 2 else a2, d_, cx=.4, cy=.32, r=.75) + lg('ring', *([('#e8ecfa', '#a8b0d0', '#5a5f94'), ('#fff6c0', '#ffc93c', '#c9771f'), ('#ffe9a8', '#ff8ac4', '#8a4fe0')][tier]), diag=True) + rg('H', ('#ffd84f', .9), ('#ff9f1c', .3), ('#ff9f1c', 0), cx=.5, cy=.5, r=.5) + rg('H2', ('#ff9cf0', 1), ('#a45cff', .5), ('#a45cff', 0), cx=.5, cy=.5, r=.5)
    s = ''
    if tier == 0:
        R = 56
        s = g(c(m, m, R, 'url(#ring)'), 'vs') + c(m, m, R - 7, 'url(#bg)', stroke=INK, stroke_width=2.5)
    elif tier == 1:
        R = 56
        s = g(''.join(c(m + math.cos(i * math.pi / 8) * 57, m + math.sin(i * math.pi / 8) * 57, 11, 'url(#ring)') for i in range(16)) + c(m, m, 60, '#ffc93c'), 'vs')
        s += ''.join(c(m + math.cos(i * math.pi / 8) * 59, m + math.sin(i * math.pi / 8) * 59, 3.2, ORANGE if i % 2 else '#fff6d0') for i in range(16)) + c(m, m, R - 4, 'url(#bg)', stroke=INK, stroke_width=2.5)
        s += ''.join(p(f'M{m} {m} L{m + math.cos(q - .13) * 51:.1f} {m + math.sin(q - .13) * 51:.1f} L{m + math.cos(q + .13) * 51:.1f} {m + math.sin(q + .13) * 51:.1f}Z', '#fff3b8', opacity=.22) for q in [i * math.pi / 5 for i in range(10)])
    else:
        R = 60
        s = g(poly(star(m, m, 82, 62, 12, -90), '#8a4fe0'), 'vs') + g(poly(star(m, m, 76, 60, 12, -75), 'url(#ring)'), 'vs') + g(c(m, m, 63, 'url(#ring)'), 'vs')
        s += c(m, m, R - 5, 'url(#bg)', stroke=INK, stroke_width=2.5)
        s += ''.join(p(f'M{m} {m} L{m + math.cos(q - .11) * 54:.1f} {m + math.sin(q - .11) * 54:.1f} L{m + math.cos(q + .11) * 54:.1f} {m + math.sin(q + .11) * 54:.1f}Z', '#fff0ff', opacity=.3) for q in [i * math.pi / 7 for i in range(14)])
        for i in range(4):
            q = i * math.pi / 2 + math.pi / 4; x, y = m + math.cos(q) * 63, m + math.sin(q) * 63
            s += g(p(f'M{x} {y - 9} l8 9 -8 9 -8 -9Z', ['#ff5f8f', '#2fc27a', '#3aa0e8', '#ffc93c'][i]), 'ink1') + c(x - 2, y - 3, 2, '#fff')
    k = [1.0, 1.06, 1.16][tier]
    gl = g(at(m, m + 1, k, glyph), 'ink1')
    s += gl + p(f'M{m - 42} {m - 14} A46 46 0 0 1 {m + 6} {m - 46} A56 56 0 0 0 {m - 42} {m - 14}Z', '#fff', opacity=.45)
    save(U, f'sk_{name}', S, S, (c(m, m, m, 'url(#H2)') if tier == 2 else '') + g(s, 'ink'), defs, .8, None if tier == 0 else (('#ffd84f', 5, .8) if tier == 1 else ('#d88aff', 7, .9)))


def icons():
    B = badge
    B('agni', 'fire', g_flame())
    B('kulfi', 'ice', g_kulfi())
    B('bijli', 'bolt', g_bolt())
    B('lahsun', 'garlic', at(0, 0, .96, g_garlic()))
    B('rai', 'seed', seeds([(0, 24)], 13) + seeds([(-26, -18), (0, -28), (26, -18)], 9) + ln('M-6 8 L-18 -6 M0 6 V-14 M6 8 L18 -6', '#fff6d0', 4.5))
    B('donali', 'shot', at(0, 2, .96, g_tube(-17, -8) + g_tube(17, 8)))
    B('nimbu', 'garlic', ln('M0 44 V-44', '#fff6d0', 7) + p('M0 -48 l13 18 h-26Z', '#fff6d0', **INKW) + g_lime(.82) + ln('M-9 46 l9 -10 9 10', '#fff6d0', 5))
    B('tappa', 'shot', ln('M-38 -20 L-12 26 L14 -10', '#fff', 4.5, stroke_dasharray='3 9') + ln('M-30 32 H4', '#ffe14d', 6) + at(20, -16, 1, g_ball(18)))
    B('tez', 'stat', at(4, 0, .92, g_hand()))
    B('mirchi', 'fire', chili(0, -4, 1.18, 28) + ln('M24 14 v22 M13 25 h22', '#fff', 7))
    B('teekha', 'stat', g_eye())
    B('jugnu', 'pal', c(0, 0, 38, 'none', stroke='#eaff5a', stroke_width=3, stroke_dasharray='6 8') + at(0, 0, .98, g_fly()))
    B('patang', 'pal', at(0, -4, .92, g_kite()))
    B('namak', 'ice', g_salt())
    B('dhol', 'guard', at(0, 0, .95, g_dhol()) + ln('M-46 -20 q-6 20 0 40 M46 -20 q6 20 0 40', '#ffe14d', 4))
    B('deewar', 'guard', g_wall())
    B('lepa', 'chai', g_trowel())
    B('chai', 'chai', at(0, 4, .92, g_chai()))
    # 进化
    B('anaar', 'fire', ''.join(ln(f'M0 20 Q{x * .5} {-30 - 10 * (1 - abs(x) / 44)} {x} {y}', col, 4.5) + spark(x, y, 8, '#fff6c8') for x, y, col in [(-40, -8, '#ffb52c'), (-24, -30, '#ffe14d'), (0, -42, '#fff6c8'), (24, -30, '#ffe14d'), (40, -8, '#ffb52c')]) + g(p('M-22 40 L-9 8 H9 L22 40 Q0 46 -22 40Z', '#e8382f'), 'vw') + ln('M-14 24 H14 M-18 33 H18', GOLD, 4), 1)
    B('toofan', 'ice', at(-4, 6, .9, g_crys()) + at(16, -8, .72, g_bolt()), 1, 'bolt')
    B('garaj', 'bolt', at(0, -20, .95, g_cloud('#c9c4f5')) + at(0, 22, .72, g_bolt()) + at(-26, 18, .4, g_bolt()) + at(26, 18, .4, g_bolt()), 1)
    B('chutney', 'garlic', g(p('M-40 4 H40 C38 34 20 40 0 40 C-20 40 -38 34 -40 4Z', '#8a5ad0'), 'vw') + e(0, 4, 38, 10, '#e8482f') + e(-6, 2, 20, 4, '#ff9a5c') + seeds([(-18, 0), (10, 4)], 5, '#ff7a3c') + at(16, -16, .62, chili(0, 0, 1, 24)) + at(-14, -20, .46, g_garlic()), 1, 'fire')
    B('tadka', 'seed', boom(42) + seeds([(0, 0)], 11) + seeds([(math.cos(a) * 32, math.sin(a) * 32) for a in [i * math.pi / 3 + .3 for i in range(6)]], 6.5), 1)
    B('chaunali', 'shot', at(0, 6, .8, g_tube(-33, -16) + g_tube(33, 16) + g_tube(-12, -5) + g_tube(12, 5)), 1)
    B('barchhi', 'garlic', f'<g filter="url(#b2)">{ln("M-32 34 L30 -32", "#ffe14d", 20, opacity=.7)}</g>' + ln('M-32 34 L26 -28', '#fff6c8', 9) + p('M42 -44 L34 -12 L10 -34Z', '#fff', **INKW) + at(-8, 8, .56, g_lime()) + spark(-30, -18, 10) + spark(26, 22, 9), 1, 'seed')
    B('gilli', 'shot', ln('M-42 -14 L-20 34 L4 -34 L18 6', '#fff', 5, stroke_dasharray='4 9') + at(12, 6, 1, g_ball(27)) + spark(-24, -28, 9), 1, 'fire')
    B('jhund', 'pal', at(0, 10, .8, g_fly()) + at(-25, -18, .52, g_fly()) + at(25, -18, .52, g_fly()) + at(-28, 24, .4, g_fly()) + at(28, 24, .4, g_fly()), 1, 'garlic')
    B('baazi', 'pal', at(-22, 8, .55, g_kite(), -18) + at(22, 8, .55, g_kite(), 18) + at(0, -10, .72, g_kite()), 1, 'shot')
    B('nagada', 'guard', ''.join(c(0, 0, r_, 'none', stroke='#e9f8ff', stroke_width=4, opacity=o) for r_, o in [(46, .5), (38, .8)]) + at(0, 0, .8, g_dhol()) + ''.join(spark(math.cos(a) * 42, math.sin(a) * 42, 8) for a in (.6, 2.2, 3.9, 5.4)), 1, 'ice')
    B('sendha', 'ice', g(rr(-44, 24, 88, 16, 4, '#d56b45'), 'vw') + at(-24, 6, .6, g_crys(), -14) + at(24, 6, .6, g_crys(), 14) + at(0, -6, .82, g_crys()), 1, 'guard')
    # 终极
    B('aatish', 'fire', fw(-22, -22, 24, '#ffe14d') + fw(26, -16, 20, '#7fe6ff') + fw(2, 2, 15, '#ff9cd8') + at(-18, 26, .7, rocket_s(1, 18)) + at(20, 26, .7, rocket_s(1, -14, '#1fa398')), 2, 'bolt')
    B('barfani', 'ice', at(0, -22, 1.05, g_cloud('#d8dcff')) + at(-26, 20, .45, g_crys(), 180) + at(26, 20, .45, g_crys(), 180) + at(0, 18, .86, g_bolt()), 2, 'bolt')
    B('jungle', 'garlic', ''.join(ln(f'M{math.cos(a) * 12:.1f} {math.sin(a) * 12:.1f} Q{math.cos(a + .6) * 34:.1f} {math.sin(a + .6) * 34:.1f} {math.cos(a + 1.5) * 46:.1f} {math.sin(a + 1.5) * 46:.1f}', '#eaff5a', 5, opacity=.75) for a in [i * math.pi / 3 for i in range(6)]) + ''.join(at(math.cos(a) * 34, math.sin(a) * 34, .42, g_fly()) for a in [i * 2 * math.pi / 5 - 1.57 for i in range(5)]) + at(0, 0, .78, g_fly()), 2, 'pal')
    B('topkhana', 'seed', f'<g filter="url(#b2)">{p("M-20 -48 H20 L15 -12 H-15Z", "#fff27a", opacity=.9)}</g>' + p('M-10 -50 H10 L8 -10 H-8Z', '#fff') + at(0, 14, .8, g_can()) + spark(-34, -20, 10) + spark(34, -20, 10), 2, 'fire')
    B('mela', 'pal', at(0, -4, .98, g_kite()) + at(-30, 20, 1, g_ball(12)) + at(32, 18, 1, g_ball(14)) + at(28, -30, 1, g_ball(9)) + ln('M-44 -20 Q0 -52 44 -20', GOLD, 3) + ''.join(p(f'M{x} {y} l5 11 5 -11Z', col) for x, y, col in [(-38, -26, ROSE), (-22, -35, '#7fe6d6'), (14, -35, '#ff8a3c')]), 2, 'stat')
    B('kila', 'guard', g(p('M-42 38 V-8 H-34 V-16 H-24 V-8 H-14 V-24 H-6 V-32 H6 V-24 H14 V-8 H24 V-16 H34 V-8 H42 V38Z', '#e8935a'), 'vw') + p('M-10 38 V18 Q0 4 10 18 V38Z', '#4a1f4e') + at(-30, -26, .36, g_crys()) + at(30, -26, .36, g_crys()) + at(0, -36, .42, g_crys()) + ln('M-50 28 q-6 -24 4 -44 M50 28 q6 -24 -4 -44', '#e9f8ff', 5), 2, 'ice')
    # 工坊

    for n, f, gl in [('tope', 'seed', at(0, 0, .92, g_can())), ('tez', 'stat', g_hand()), ('deewar', 'guard', g_wall()), ('taleem', 'pal', g(p('M-42 -16 Q-20 -28 0 -14 Q20 -28 42 -16 V26 Q20 14 0 28 Q-20 14 -42 26Z', '#fff4dc'), 'vw') + ln('M0 -12 V26 M-32 -8 Q-18 -14 -8 -7 M-32 4 Q-18 -2 -8 5 M8 -7 Q18 -14 32 -8 M8 5 Q18 -2 32 4', '#c9833f', 3) + at(0, -28, .45, g_fly()))]:
        kk(n, f, gl)


def kk(name, fam, glyph):
    """工坊图标：八角木牌。"""
    a, b_, d_ = FAM[fam]; m = 64
    pts = ' '.join(f'{m + math.cos(math.pi / 8 + i * math.pi / 4) * 57:.1f},{m + math.sin(math.pi / 8 + i * math.pi / 4) * 57:.1f}' for i in range(8))
    pt2 = ' '.join(f'{m + math.cos(math.pi / 8 + i * math.pi / 4) * 48:.1f},{m + math.sin(math.pi / 8 + i * math.pi / 4) * 48:.1f}' for i in range(8))
    save(U, f'kk_{name}', 128, 128, g(g(poly(pts, '#c97a3a'), 'vw') + poly(pt2, 'url(#bg)', stroke=INK, stroke_width=2.5) + g(at(m, m, .9, glyph), 'ink1') + ''.join(c(m + math.cos(q) * 54, m + math.sin(q) * 54, 3.4, GOLD) for q in [math.pi / 8 + i * math.pi / 4 for i in range(8)]), 'ink'), D + rg('bg', a, b_, d_, cx=.4, cy=.32), .8)


def item(name, glyph, w=112, h=112, col='#ffe14d'):
    save(U, name, w, h, c(w / 2, h / 2, min(w, h) / 2, 'url(#H)') + g(at(w / 2, h / 2, 1, glyph), 'ink'), D + rg('H', (col, .75), (col, .25), (col, 0), cx=.5, cy=.5, r=.5), .8)


def misc():
    ladi = ln('M-26 -38 Q-4 -40 4 -24 T26 34', '#ffe3b8', 4)
    for i, (x, y) in enumerate([(-22, -26), (-2, -30), (2, -10), (20, -4), (10, 12), (30, 18), (20, 34)]):
        ladi += at(x, y, .8, g(rr(-7, -14, 14, 28, 4, ['#e8382f', '#ff7a3c', '#d8327a'][i % 3]), 'vs') + rr(-7, -11, 14, 4, 1, GOLD) + rr(-7, 8, 14, 4, 1, GOLD), [-30, 24, -24, 30, -34, 20, -20][i])
    ladi += spark(-34, -40, 13, '#fff2a0')
    item('ladi', ladi, col='#ff7a2c'); item('it_ladi', ladi, col='#ff7a2c')
    item('it_barf', at(0, 0, .95, g_crys()) + spark(-30, -26, 9), col='#7fe0ff')
    item('it_kavach', g(p('M0 -42 Q22 -32 38 -32 C40 8 26 32 0 44 C-26 32 -40 8 -38 -32 Q-22 -32 0 -42Z', '#ffc93c'), 'vw') + g(p('M0 -30 Q16 -23 27 -23 C28 5 18 22 0 31 C-18 22 -28 5 -27 -23 Q-16 -23 0 -30Z', '#1fa398'), 'vs') + flower(0, -1, 15, '#fff0c0', ORANGE), col='#ffe14d')
    item('it_josh', at(-9, 6, .95, g_flame(.86)) + at(16, 6, .9, chili(0, 0, .8, 16)) + ln('M-34 -34 l12 -10 12 10 M-34 -22 l12 -10 12 10', '#fff', 6), col='#ff5a26')
    item('it_chumbak', g(p('M-34 -30 H-12 V4 A12 12 0 0 0 12 4 V-30 H34 V4 A34 34 0 0 1 -34 4Z', '#e8382f'), 'v') + g(p('M-34 -34 H-12 V-18 H-34Z M12 -34 H34 V-18 H12Z', '#eef2ff'), 'vs') + ln('M-23 -48 v7 M23 -48 v7 M-8 -44 l3 6 M8 -44 l-3 6', '#ffe14d', 5), col='#ff9fb4')
    item('it_chai', at(0, 6, .98, g_chai()), col='#ffcf8a')
    item('it_tohfa', at(0, 6, .92, g(rr(-34, -10, 68, 46, 6, '#8a4fe0') + rr(-39, -22, 78, 18, 6, '#a56cf0'), 'v') + g(rr(-8, -22, 16, 58, 2, GOLD), 'vs') + g(p('M0 -22 C-28 -28 -30 -48 -14 -46 C-4 -44 0 -32 0 -22 C0 -32 4 -44 14 -46 C30 -48 28 -28 0 -22Z', ROSE), 'vs') + ''.join(c(x, y, 3, '#ffe39a') for x, y in [(-22, 4), (-20, 22), (20, 8), (24, 24)])), col='#c98aff')
    cards = ''.join(at(x, y, 1, g(rr(-17, -26, 34, 52, 6, col), 'vs') + rr(-12, -21, 24, 42, 4, 'none', stroke='#fff0c0', stroke_width=2) + poly(star(0, 0, 9, 4), '#fff0c0'), r_) for x, y, r_, col in [(-20, 2, -18, '#1fa398'), (20, 2, 18, '#e8447f'), (0, -4, 0, '#7b4fc9')])
    item('it_patti', cards, col='#7fe6d6'); 
    item('reroll_ui', at(0, 0, .82, at(0, 0, .86, cards) + g(ln('M-40 6 A40 40 0 0 0 30 30 M40 -6 A40 40 0 0 0 -30 -30', '#ffe14d', 8) + p('M40 20 L34 42 L18 28Z M-40 -20 L-34 -42 L-18 -28Z', '#ffe14d'), 'ink1')), col='#7fe6d6')
    # 宝箱
    W, H = 132, 120; d = D + lg('wd', '#e8a45c', '#a85a3a', '#5a2a4c')
    lid = lambda y: g(p(f'M18 {y + 32} C16 {y} 34 {y - 10} 66 {y - 10} C98 {y - 10} 116 {y} 114 {y + 32}Z', 'url(#wd)'), 'vw')
    base = g(p('M18 58 H114 V96 Q66 108 18 96Z', 'url(#wd)'), 'vw') + g(rr(14, 54, 104, 11, 4, 'url(#br)') + rr(28, 60, 12, 40, 3, 'url(#br)') + rr(92, 60, 12, 40, 3, 'url(#br)'), 'vw')
    lock = g(c(66, 68, 14, 'url(#br)'), 'vw') + c(66, 66, 4, '#4a2030') + rr(64, 66, 4, 9, 1, '#4a2030')
    save(U, 'chest', W, H, g(shadow(66, 104, 48, 6, .35) + lid(28) + g(p('M28 58 C28 34 32 20 40 18 H48 C42 28 40 40 40 58Z M92 58 C92 40 90 28 84 18 H92 C100 20 104 34 104 58Z', 'url(#br)'), 'vw') + base + lock + spark(34, 30, 10), 'ink'), d, .8, ('#ffe14d', 6, .7))
    rays = ''.join(p(f'M66 58 L{66 + math.cos(q - .1) * 64:.1f} {58 + math.sin(q - .1) * 64:.1f} L{66 + math.cos(q + .1) * 64:.1f} {58 + math.sin(q + .1) * 64:.1f}Z', '#fff2a0', opacity=.55) for q in [-math.pi * (i + .5) / 9 for i in range(9)])
    save(U, 'chest_open', W, H + 14, '<g transform="translate(0 14)">' + rays + g(g(p('M20 40 C14 14 34 4 66 4 C98 4 118 14 112 40 Q66 26 20 40Z', 'url(#wd)'), 'vw') + p('M22 40 Q66 26 110 40 L114 58 H18Z', '#4a1f3e') + e(66, 54, 44, 12, '#ffe14d') + e(66, 52, 28, 7, '#fff') + base + lock, 'ink') + spark(40, 30, 10) + spark(90, 22, 13) + spark(66, 40, 9) + '</g>', d, .8, ('#ffe14d', 8, .8))
    save(U, 'xp_ui', 48, 48, c(24, 24, 24, 'url(#H)') + g(at(24, 24, .62, g_fly()), 'ink1'), rg('H', ('#d8ff5a', .9), ('#d8ff5a', .3), ('#d8ff5a', 0), cx=.5, cy=.5, r=.5), .6)


def cards():
    """卡框 224×336：上方拱窗放图标（中心 112,98），下方米色布告放文字（y 178–318）。"""
    W, H = 224, 336
    T = dict(common=('#5fc4b8', '#1f8a8a', '#1f3f6e', '#dff6ee', '#e9edf8', '#8f9ac0'), rare=('#7fb8ff', '#3a6fd8', '#23307e', '#dbe9ff', '#d8f0ff', '#5a9ae8'), epic=('#d59bff', '#8a45d0', '#3b1c78', '#f0e0ff', '#ffd9ff', '#c06cf0'),
             evo=('#ffe58a', '#f2a02a', '#a83f2c', '#fff3cc', '#fff8d0', '#ffc93c'), maha=('#ff9ce0', '#8a35d8', '#2a1068', '#ffe6fa', '#fff0b0', '#ffc93c'))
    for n, (a, b_, d_, pale, r1, r2) in T.items():
        defs = lg('bg', a, b_, d_) + lg('ring', r1, r2, dk(r2, .45), diag=True) + rg('win', '#ffffff' if n in ('evo', 'maha') else lt(pale, .2), a, b_, cx=.5, cy=.45, r=.65) + lg('pp', '#fffaf0', '#fbe6c4')
        hi = n in ('evo', 'maha')
        s = g(rr(8, 8, 208, 320, 26, 'url(#ring)'), 'vs') + g(rr(17, 17, 190, 302, 19, 'url(#bg)'), 'ink1')
        # 底纹 + mehndi 花边
        s += ''.join(paisley(x, y, .75, r_, a, b_) for x, y, r_ in [(32, 36, 135), (192, 36, 225), (32, 160, 45), (192, 160, -45)])
        s += ''.join(c(12.5, 40 + i * 21.3, 2.2, '#fff', opacity=.85) + c(211.5, 40 + i * 21.3, 2.2, '#fff', opacity=.85) for i in range(13))
        if hi: s += ''.join(p(f'M112 98 L{112 + math.cos(q - .1) * 88:.1f} {98 + math.sin(q - .1) * 78:.1f} L{112 + math.cos(q + .1) * 88:.1f} {98 + math.sin(q + .1) * 78:.1f}Z', '#fff6d0', opacity=.38) for q in [i * math.pi / 8 for i in range(16)])
        win = 'M44 166 V88 Q44 66 62 60 Q88 52 112 28 Q136 52 162 60 Q180 66 180 88 V166Z'
        s += g(p(win, 'url(#win)') + p(win, 'none', stroke='url(#ring)', stroke_width=6), 'ink1')
        s += g(p('M24 178 Q68 170 112 178 Q156 186 200 178 V306 Q156 318 112 310 Q68 302 24 308Z', 'url(#pp)'), 'ink1') + p('M31 186 Q70 179 112 186 Q154 193 193 186 V299 Q154 309 112 302 Q70 295 31 300Z', 'none', stroke=r2 if n != 'common' else '#1f8a8a', stroke_width=2, opacity=.7)
        if hi:
            col = ROSE if n == 'evo' else '#7b4fc9'
            s += g(flower(20, 20, 13, SAFF if n == 'evo' else '#ff8ac4') + flower(204, 20, 13, SAFF if n == 'evo' else '#ff8ac4') + flower(20, 316, 13, SAFF if n == 'evo' else '#ff8ac4') + flower(204, 316, 13, SAFF if n == 'evo' else '#ff8ac4'), 'vs') + g(p('M112 2 l13 13 -13 13 -13 -13Z', col), 'vs') + c(108, 11, 3, '#fff')
        if n == 'maha': s += g(''.join(p(f'M{x} 10 l8 -8 8 8 -8 8Z', GOLD) for x in (62, 78, 130, 146)), 'ink1') + spark(40, 58, 12) + spark(186, 124, 10) + spark(180, 50, 8)
        s += p('M24 60 Q22 26 58 22 L120 22 Q50 34 30 92Z', '#fff', opacity=.28)
        save(U, f'card_{n}', W, H, g(s, 'ink'), defs, .9, None if not hi else ((GOLD, 5, .7) if n == 'evo' else ('#e08aff', 6, .9)))


def make(): icons(); misc(); cards()
