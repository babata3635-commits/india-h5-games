"""64 个合成物品 + 8 个生成器。画布 128×128（生成器 160×160），左上光源，带接触阴影，不带格子底。
每条链一个主色 + 一个轮廓家族；级数越高越大、越华丽，最后两级加金边、光晕、星光，最高级带光芒。"""
import math, random
from lib import *

S = 128
CX = 64

CHAINS = {'phool': 8, 'mithai': 8, 'roshni': 7, 'kapda': 7, 'mehendi': 6, 'baaja': 7, 'gehna': 7, 'rasoi': 7, 'coin': 4, 'bolt': 3}
CHAIN_COL = {'phool': '#FF9F1C', 'mithai': '#F06EA9', 'roshni': '#FFB52E', 'kapda': '#D6337F', 'mehendi': '#4E9F3D',
             'baaja': '#1FA398', 'gehna': '#7B4FC9', 'rasoi': '#E07B39', 'coin': '#FFC93C', 'bolt': '#3FA9F5'}

ORANGE, YEL, PINK, RED, GREEN, TEAL, PURPLE = '#FF9F1C', '#FFD23C', '#F06EA9', '#E23B4E', '#5BBA47', '#1FA398', '#7B4FC9'
COPPER, BRASS, SILVER, CLAY, WOOD = '#D9793A', '#F2B530', '#C9D3E0', '#C8643A', '#A8693A'


def frame_fx(tier, top, col='#FFE27A'):
    """高级物品的背景光：倒数第二级柔光 + 星光；最高级光芒 + 金色光晕。"""
    back, front = '', ''
    if tier == top:
        back = rays(CX, 60, 66, 14, col, .55, .13) + glow(CX, 60, 56, col, .7)
        front = sparkle(20, 24, 7) + sparkle(108, 34, 5.5) + sparkle(104, 98, 4.5, GOLD)
    elif tier == top - 1:
        back = glow(CX, 62, 54, col, .55)
        front = sparkle(108, 26, 5.5) + sparkle(18, 92, 4, GOLD)
    elif tier == top - 2 and top >= 6:
        front = sparkle(106, 28, 4.5)
    return back, front


# ═══════════════════════════════ phool 花
def phool(t):
    sh = shadow(CX, 113, 34 + t * 2, 6)
    if t == 1:  # 花瓣
        p1 = 'M64 102 C34 92 30 52 52 26 C58 40 76 46 80 60 C88 80 80 98 64 102Z'
        p2 = 'M70 100 C96 92 104 66 92 46 C86 58 74 62 72 72Z'
        return sh + vol(path(p2), '#FFC23A', inner=line('M74 96 Q86 76 90 54', drk('#FFC23A', .35), 1.6, .6)) + \
            vol(path(p1), ORANGE, inner=line('M62 98 Q52 70 54 34', drk(ORANGE, .35), 1.8, .7) + line('M60 80 Q48 70 44 60', drk(ORANGE, .35), 1.2, .5)) + \
            hl(50, 50, 6, 13, .5, 20) + '<ellipse cx="78" cy="84" rx="4" ry="5" fill="#fff" opacity=".7"/><circle cx="77" cy="83" r="1.6" fill="#fff"/>'
    if t == 2:  # 花苞
        return sh + vol(path('M62 112 Q60 80 64 56 L68 56 Q66 80 68 112Z'), GREEN, sw=3.5) + leaf(64, 94, 34, 10, -150, GREEN) + leaf(66, 84, 32, 10, -25, '#4CA63C') + \
            vol(path('M64 62 C44 60 42 30 64 18 C86 30 84 60 64 62Z'), ORANGE, 'rad', inner=line('M64 58 Q58 40 64 22', drk(ORANGE, .3), 1.5, .6)) + \
            vol(path('M64 64 C48 64 44 48 46 40 C54 48 60 50 64 50 C68 50 74 48 82 40 C84 48 80 64 64 64Z'), '#3F9A35', sw=3.5) + hl(56, 34, 5, 9, .5, 20)
    if t == 3:  # 金盏花
        return sh + leaf(60, 92, 36, 12, 150, GREEN) + leaf(68, 92, 36, 12, 30, '#4CA63C') + marigold(64, 60, 38, ORANGE, 3)
    if t == 4:  # 花串
        s = sh + line('M64 6 L64 116', '#8E3B2A', 2.6)
        for i, (y, c) in enumerate([(22, YEL), (46, ORANGE), (70, YEL), (94, ORANGE)]):
            s += marigold(64 + (i % 2) * 4 - 2, y, 15 - i * .3, c, 10 + i, 2.6, 2)
        s += leaf(64, 10, 22, 7, -160, GREEN) + leaf(64, 10, 22, 7, -20, GREEN)
        s += vol(path('M60 108 L68 108 L72 122 L56 122Z'), RED, sw=2.5)
        return s
    if t == 5:  # varmala 花环
        s = sh + glow(64, 60, 40, '#FFE6A0', .25)
        n = 14
        pts = [(64 + math.cos(-math.pi / 2 + i * 2 * math.pi / n) * 36, 56 + math.sin(-math.pi / 2 + i * 2 * math.pi / n) * 38) for i in range(n)]
        # 背面一半先画
        order = sorted(range(n), key=lambda i: pts[i][1])
        for i in order:
            x, y = pts[i]
            s += rose(x, y, 9.5, RED, 2.4) if i % 2 else marigold(x, y, 10.5, ORANGE, i, 2.4, 2)
        s += line('M64 94 L64 104', GOLD, 3) + vol(path('M56 102 Q64 98 72 102 L70 118 L58 118Z'), RED, sw=2.6,
                                                inner=line('M60 106 L60 116 M64 106 L64 117 M68 106 L68 116', GOLD, 1.4))
        s += f'<circle cx="64" cy="102" r="5" fill="{GOLD}" stroke="{INK}" stroke-width="2"/>'
        return s
    if t == 6:  # toran 门帘
        s = sh
        s += vol(rect(10, 18, 108, 12, 6), '#B5462E', inner=zari('M14 24 L114 24', GOLD, 2.5))
        for i, x in enumerate([18, 36, 54, 72, 90, 108][:6]):
            n = 3 + (i in (2, 3))
            s += line(f'M{x + 2} 28 L{x + 2} {30 + n * 18}', '#7A2E20', 1.8)
            for k in range(n):
                s += marigold(x + 2, 40 + k * 18, 8.5, ORANGE if (k + i) % 2 else YEL, i * 7 + k, 2.2, 2)
        for x in range(14, 116, 12):
            s += leaf(x, 28, 18, 6, 100, '#3E9A3A', 2.2, False)
        s += f'<circle cx="64" cy="24" r="6" fill="{RED}" stroke="{INK}" stroke-width="2"/>' + hl(30, 21, 10, 2, .5, 0)
        return s
    if t == 7:  # 花球
        b, f = frame_fx(7, 8)
        s = b + sh + line('M64 4 L64 22', '#7A2E20', 2.4)
        s += vol(circ(64, 60, 38), '#F3567D', 'rad')
        rnd = random.Random(3)
        pts = []
        for ring in range(4):
            rr = 34 - ring * 10; n = max(1, 12 - ring * 3)
            for k in range(n):
                a = k * 2 * math.pi / n + ring * .5
                pts.append((64 + math.cos(a) * rr * .95, 60 + math.sin(a) * rr, 9 - ring * .4, (k + ring) % 3))
        for x, y, r, c in sorted(pts, key=lambda p: p[1]):
            s += rose(x, y, r, [PINK, '#FF7AA8', '#FFB3C8'][c], 2) if c != 1 else marigold(x, y, r, ORANGE, int(x), 2, 2)
        s += vol(path('M52 22 Q64 14 76 22 L72 28 L56 28Z'), GOLD, 'metal', sw=3) + vol(path('M58 96 L70 96 L74 116 L54 116Z'), GOLD, 'metal', sw=2.6,
                                                                                        inner=line('M58 100 L56 114 M64 100 L64 115 M70 100 L72 114', drk(GOLD, .4), 1.2))
        return s + hl(46, 38, 9, 5, .45) + f
    # t == 8 花拱门
    b, f = frame_fx(8, 8)
    s = b + sh
    arch = 'M14 116 L14 60 A50 50 0 0 1 114 60 L114 116 L100 116 L100 62 A36 36 0 0 0 28 62 L28 116Z'
    s += vol(path('M28 116 L28 62 A36 36 0 0 1 100 62 L100 116Z'), '#FFE6EE', sw=0, rim=False, inner=''.join(line(f'M{x} 30 Q{x + 4} 80 {x} 116', '#F7BFD2', 3, .8) for x in range(32, 100, 10)))
    s += vol(path(arch), GOLD, 'metal', sw=4.5)
    for k in range(17):
        a = math.pi + k * math.pi / 16
        x, y = 64 + math.cos(a) * 43, 62 + math.sin(a) * 43
        s += marigold(x, y, 8.5, [ORANGE, YEL, ORANGE][k % 3], k, 2.2, 2) if k % 2 == 0 else rose(x, y, 7.5, [RED, PINK][k % 4 == 1], 2)
    for x in (21, 107):
        for k in range(4):
            s += marigold(x, 70 + k * 12, 7, ORANGE if k % 2 else YEL, x + k, 2, 2)
    for x, n in [(40, 3), (52, 4), (64, 5), (76, 4), (88, 3)]:
        y0 = 62 - math.sqrt(max(0, 36 ** 2 - (x - 64) ** 2)) + 4
        s += line(f'M{x} {y0:.0f} L{x} {y0 + n * 9:.0f}', '#7A2E20', 1.4)
        for k in range(n):
            s += marigold(x, y0 + 6 + k * 9, 4.2, [ORANGE, YEL, PINK][k % 3], x + k, 1.4, 1)
    s += vol(path('M54 18 Q64 4 74 18 Q64 26 54 18Z'), RED, sw=3) + sparkle(64, 13, 5)
    return s + f


# ═══════════════════════════════ mithai 甜点
def plate(cx, cy, rx, ry, c=SILVER, sw=4):
    return shadow(cx, cy + ry * .7, rx * 1.02, ry * .7) + vol(ell(cx, cy, rx, ry), c, 'metal', sw=sw) + \
        f'<ellipse cx="{cx}" cy="{cy - ry * .08}" rx="{rx * .78}" ry="{ry * .62}" fill="{lit(c, .3)}" stroke="{drk(c, .25)}" stroke-width="1.4"/>'


def laddu(cx, cy, r, seed=1, c='#FF9F1C', sw=4):
    return ball(cx, cy, r, c, '#FFE08A', seed, sw)


def jalebi(cx, cy, s, c='#FF8C1A', turns=2.6):
    p = f'M{cx} {cy}'
    n = int(turns * 12)
    for i in range(1, n):
        a = i * .52; r = (1.5 + i * .62) * s
        p += f' L{cx + math.cos(a) * r:.1f} {cy + math.sin(a) * r * .78:.1f}'
    return (f'<path d="{p}" stroke="{INK}" stroke-width="{11 * s:.1f}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
            f'<path d="{p}" stroke="{drk(c, .3)}" stroke-width="{7.5 * s:.1f}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
            f'<path d="{p}" stroke="{c}" stroke-width="{5.5 * s:.1f}" fill="none" stroke-linecap="round" stroke-linejoin="round" transform="translate({-.8 * s} {-.8 * s})"/>'
            f'<path d="{p}" stroke="#FFE38A" stroke-width="{1.8 * s:.1f}" fill="none" stroke-linecap="round" opacity=".9" transform="translate({-1.6 * s} {-1.6 * s})"/>')


def barfi(cx, cy, w, c='#FFF0D0', foil=True, top='#7BC06A'):
    d = f'M{cx} {cy - w * .55} L{cx + w} {cy} L{cx} {cy + w * .55} L{cx - w} {cy}Z'
    side = f'M{cx - w} {cy} L{cx} {cy + w * .55} L{cx + w} {cy} L{cx + w} {cy + w * .35} L{cx} {cy + w * .9} L{cx - w} {cy + w * .35}Z'
    inner = ''
    if foil:
        inner += f'<path d="M{cx - w * .5} {cy} L{cx} {cy - w * .3} L{cx + w * .5} {cy} L{cx} {cy + w * .3}Z" fill="#EEF3FA" opacity=".9"/>'
    inner += ''.join(f'<circle cx="{cx + dx * w:.1f}" cy="{cy + dy * w:.1f}" r="{w * .07:.1f}" fill="{top}"/>' for dx, dy in [(-.3, .05), (.25, -.08), (.05, .2), (.4, .12)])
    return vol(path(side), drk(c, .15), sw=3.5) + vol(path(d), c, sw=3.5, inner=inner)


def mithai(t):
    if t == 1:  # 冰糖 mishri（玻璃质感）
        s = shadow(CX, 108, 38, 6)
        for (x, y, w, rot, c) in [(44, 82, 30, -14, '#FFE3EE'), (84, 86, 26, 16, '#FFF2F6'), (64, 58, 34, 8, '#FFD6E6')]:
            sh_ = rect(x - w / 2, y - w / 2, w, w, 6, rot)
            s += vol(sh_, c, sw=4, inner=f'<path d="M{x - w / 2} {y + w / 4} L{x + w / 2} {y - w / 3}" stroke="#fff" stroke-width="4" opacity=".6" transform="rotate({rot} {x} {y})"/>', edgek=.6)
            s += streak(x - w * .3, y - w * .32, w * .3, 4.5, .7, rot - 30)
        return s + sparkle(96, 48, 8) + sparkle(30, 56, 5)
    if t == 2:  # laddu 拉杜（金箔纸托）
        s = shadow(CX, 110, 36, 6)
        cup = ''.join(f'M{64 + math.cos(a) * 40:.1f} {96 + math.sin(a) * 12:.1f} ' for a in [])
        s += vol(path('M22 92 L32 110 L96 110 L106 92 Q64 100 22 92Z'), GOLD, 'metal', sw=3.5,
                 inner=''.join(line(f'M{x} 94 L{x + 3} 110', drk(GOLD, .35), 1.2) for x in range(28, 104, 8)))
        return s + laddu(64, 62, 34, 2)
    if t == 3:  # jalebi 炸麻花
        return plate(64, 96, 50, 14) + jalebi(50, 72, 1.15) + jalebi(80, 62, 1.25) + sparkle(98, 38, 5)
    if t == 4:  # barfi 盘
        s = plate(64, 92, 54, 16)
        for (x, y, c) in [(44, 80, '#FFF0D0'), (84, 80, '#D8F0C0'), (64, 64, '#FFD6E6'), (64, 92, '#FFF0D0')]:
            s += barfi(x, y, 20, c)
        return s + sparkle(100, 40, 6)
    if t == 5:  # 甜点盒
        s = shadow(CX, 112, 44, 7)
        s += vol(path('M18 52 L64 66 L110 52 L110 98 L64 114 L18 98Z'), PINK, sw=4.5,
                 inner=f'<path d="M64 66 L64 114 L110 98 L110 52Z" fill="{drk(PINK, .3)}" opacity=".55"/>' + paisley(40, 86, .8, -20, '#FFD6E6') + paisley(88, 84, .8, 20, '#FFD6E6', None, 1.2))
        s += vol(path('M18 52 L64 38 L110 52 L64 66Z'), lit(PINK, .2), sw=4.5, inner='<path d="M36 52 L64 44 L92 52 L64 60Z" fill="#FFF7EA" opacity=".9"/>')
        s += ball(54, 52, 7, ORANGE, '#FFE08A', 4, 2.4) + ball(70, 50, 7, ORANGE, '#FFE08A', 5, 2.4) + ball(63, 56, 7, '#FFB347', '#FFE08A', 6, 2.4)
        s += zari('M41 45 L41 59 L41 106', GOLD, 3) + zari('M87 45 L87 59 L87 106', GOLD, 3)
        s += vol(path('M64 40 C50 22 38 30 50 40 C40 44 52 52 64 42 C76 52 88 44 78 40 C90 30 78 22 64 40Z'), GOLD, 'metal', sw=3.2)
        s += f'<circle cx="64" cy="41" r="5" fill="{GOLD}" stroke="{INK}" stroke-width="2.4"/>'
        return s
    if t == 6:  # 银盘 thali
        s = plate(64, 80, 58, 26, SILVER, 4.5)
        s += f'<ellipse cx="64" cy="78" rx="52" ry="22" fill="none" stroke="{GOLD}" stroke-width="2" stroke-dasharray="2 4"/>'
        s += barfi(36, 76, 13, '#D8F0C0') + barfi(92, 76, 13, '#FFF0D0')
        s += jalebi(64, 92, .7)
        s += ball(52, 64, 10, '#8A3A1E', None, 1, 3) + ball(76, 64, 10, '#8A3A1E', None, 2, 3)  # 炸奶球
        s += laddu(64, 70, 12, 9)
        for (x, y) in [(22, 82), (104, 84), (44, 98), (86, 98)]:
            s += f'<ellipse cx="{x}" cy="{y}" rx="5" ry="3" fill="{RED}" stroke="{INK}" stroke-width="1.4" transform="rotate(30 {x} {y})"/>'
        return s + sparkle(104, 40, 6) + sparkle(24, 50, 4)
    if t == 7:  # 甜点塔
        b, f = frame_fx(7, 8, '#FFD6E6')
        s = b + shadow(CX, 114, 40, 7)
        s += vol(path('M50 114 L54 100 L74 100 L78 114Z'), GOLD, 'metal', sw=3.5)
        s += vol(ell(64, 100, 44, 8), GOLD, 'metal', sw=3.5)
        for row, (n, y, r) in enumerate([(5, 88, 9), (4, 72, 9), (3, 56, 9), (2, 40, 9), (1, 24, 9)]):
            for k in range(n):
                x = 64 + (k - (n - 1) / 2) * r * 1.85
                s += laddu(x, y, r, row * 10 + k, ['#FF9F1C', '#FFB347'][(k + row) % 2], 2.6)
        s += vol(path('M60 14 Q64 4 68 14Z'), RED, sw=2) + f'<path d="M30 100 Q64 112 98 100" stroke="{GOLD}" stroke-width="2" fill="none" stroke-dasharray="3 3"/>'
        return s + f
    # 8 婚礼甜点山：三层金银甜点架，每层不同甜点，顶上玫瑰和金冠
    b, f = frame_fx(8, 8, '#FFC0D8')
    s = b + shadow(CX, 117, 50, 7)
    s += vol(path('M48 117 L54 106 L74 106 L80 117Z'), GOLD, 'metal', sw=3.4)
    s += vol(rect(60, 28, 8, 80, 3), GOLD, 'metal', sw=3)
    # 底层：barfi + jalebi
    s += vol(ell(64, 104, 58, 11), SILVER, 'metal', sw=3.8) + f'<ellipse cx="64" cy="103" rx="50" ry="7" fill="none" stroke="{GOLD}" stroke-width="2.2"/>'
    s += jalebi(22, 94, .55) + barfi(42, 94, 11, '#D8F0C0') + barfi(86, 94, 11, '#FFF0D0') + jalebi(106, 94, .55)
    s += ball(64, 94, 9, '#8A3A1E', None, 7, 2.4)
    # 中层：粉色奶糕球
    s += vol(ell(64, 76, 42, 8.5), GOLD, 'metal', sw=3.6)
    for k in range(5):
        s += ball(36 + k * 14, 68, 7.5, ['#F06EA9', '#FFB3D0'][k % 2], '#FFE3EE', k + 20, 2.4)
    # 上层：拉杜
    s += vol(ell(64, 50, 28, 6.5), SILVER, 'metal', sw=3.4)
    for k in range(3):
        s += laddu(48 + k * 16, 42, 7.5, k + 30, '#FF9F1C', 2.4)
    s += laddu(56, 30, 7, 40, '#FFB347', 2.2) + laddu(72, 30, 7, 41, '#FF9F1C', 2.2)
    # 顶冠
    s += vol(path('M54 20 L58 12 L64 18 L70 12 L74 20Z'), GOLD, 'metal', sw=2.6) + rose(64, 16, 6, RED, 2) + sparkle(64, 6, 4)
    for x in (10, 118):
        s += rose(x, 104, 6, PINK, 2) + leaf(x, 108, 9, 3.5, 160 if x < 64 else 20, GREEN, 1.4, False)
    s += zari('M10 112 Q64 124 118 112', GOLD, 1.6)
    return s + f


# ═══════════════════════════════ roshni 灯
def diya(cx, cy, s=1, c=CLAY, lit_=True, sw=4):
    body = f'M{cx - 26 * s} {cy - 4 * s} Q{cx - 22 * s} {cy + 16 * s} {cx} {cy + 17 * s} Q{cx + 22 * s} {cy + 16 * s} {cx + 30 * s} {cy - 8 * s} L{cx + 36 * s} {cy - 12 * s} Q{cx + 20 * s} {cy - 2 * s} {cx} {cy - 2 * s} Q{cx - 16 * s} {cy - 2 * s} {cx - 26 * s} {cy - 4 * s}Z'
    o = vol(path(body), c, tex='nz', sw=sw, inner=f'<path d="M{cx - 22 * s} {cy + 5 * s} Q{cx} {cy + 11 * s} {cx + 24 * s} {cy + 2 * s}" stroke="{GOLD}" stroke-width="{2.4 * s}" fill="none"/>' +
            dots_row(cx - 16 * s, cy + 9 * s, cx + 16 * s, cy + 8 * s, 5, 1.6 * s, '#FFE7B0'))
    o += f'<ellipse cx="{cx + 2 * s}" cy="{cy - 3 * s}" rx="{22 * s}" ry="{4 * s}" fill="{drk(c, .55)}"/><ellipse cx="{cx + 2 * s}" cy="{cy - 3.5 * s}" rx="{18 * s}" ry="{2.6 * s}" fill="#E8B23A" opacity=".85"/>'
    if lit_:
        o += f'<path d="M{cx + 28 * s} {cy - 10 * s} L{cx + 31 * s} {cy - 15 * s}" stroke="{INK}" stroke-width="{2 * s}"/>' + flame(cx + 31 * s, cy - 14 * s, s * .95)
    return o


def lantern(cx, cy, s=1, c='#FF6B3D', cord=True):
    o = ''
    if cord:
        o += line(f'M{cx} {cy - 40 * s} L{cx} {cy - 26 * s}', INK, 2 * s)
    o += glow(cx, cy, 34 * s, '#FFD36B', .55)
    body = f'M{cx - 8 * s} {cy - 24 * s} L{cx + 8 * s} {cy - 24 * s} Q{cx + 26 * s} {cy - 10 * s} {cx + 24 * s} {cy + 6 * s} Q{cx + 18 * s} {cy + 22 * s} {cx + 8 * s} {cy + 24 * s} L{cx - 8 * s} {cy + 24 * s} Q{cx - 18 * s} {cy + 22 * s} {cx - 24 * s} {cy + 6 * s} Q{cx - 26 * s} {cy - 10 * s} {cx - 8 * s} {cy - 24 * s}Z'
    gid, gd = rad('#FFD36B', .4, .4, .7, .1, .6)
    inner = (f'<defs>{gd}</defs><rect x="{cx - 30 * s}" y="{cy - 30 * s}" width="{60 * s}" height="{60 * s}" fill="url(#{gid})" opacity=".55"/>'
             + ''.join(line(f'M{cx + k * 8 * s} {cy - 24 * s} Q{cx + k * 15 * s} {cy} {cx + k * 8 * s} {cy + 24 * s}', drk(c, .35), 1.6 * s, .9) for k in (-2, -1, 0, 1, 2))
             + f'<path d="M{cx - 24 * s} {cy} L{cx + 24 * s} {cy}" stroke="{GOLD}" stroke-width="{3 * s}"/>')
    o += vol(path(body), c, 'rad', sw=3.6 * s, inner=inner)
    o += vol(rect(cx - 11 * s, cy - 29 * s, 22 * s, 7 * s, 2 * s), GOLD, 'metal', sw=2.4 * s) + vol(rect(cx - 11 * s, cy + 22 * s, 22 * s, 7 * s, 2 * s), GOLD, 'metal', sw=2.4 * s)
    o += vol(path(f'M{cx - 4 * s} {cy + 29 * s} L{cx + 4 * s} {cy + 29 * s} L{cx + 6 * s} {cy + 42 * s} L{cx - 6 * s} {cy + 42 * s}Z'), RED, sw=2 * s)
    return o + hl(cx - 12 * s, cy - 10 * s, 4 * s, 9 * s, .45, 15)


def bulb(x, y, c, r=6):
    return glow(x, y + 3, r * 2.6, c, .55) + vol(path(f'M{x - r * .55} {y - r * .4} L{x + r * .55} {y - r * .4} Q{x + r * 1.05} {y + r * .7} {x} {y + r * 1.6} Q{x - r * 1.05} {y + r * .7} {x - r * .55} {y - r * .4}Z'), c, 'rad', sw=2) + \
        f'<rect x="{x - r * .5}" y="{y - r * 1.1}" width="{r}" height="{r * .8}" rx="1" fill="{GOLD}" stroke="{INK}" stroke-width="1.6"/>' + f'<ellipse cx="{x - r * .3}" cy="{y + r * .3}" rx="{r * .22}" ry="{r * .4}" fill="#fff" opacity=".8"/>'


def crystal(x, y, s=1):
    return vol(path(f'M{x} {y - 6 * s} L{x + 4 * s} {y + 2 * s} L{x} {y + 10 * s} L{x - 4 * s} {y + 2 * s}Z'), '#CFF2FF', sw=1.6, edgek=.7) + f'<path d="M{x - 1.5 * s} {y - 2 * s} L{x - 1.5 * s} {y + 4 * s}" stroke="#fff" stroke-width="{1.4 * s}"/>'


def roshni(t):
    if t == 1:  # 火柴
        s = shadow(CX, 108, 34, 5)
        s += f'<g transform="rotate(-28 64 70)">' + vol(rect(60, 36, 8, 70, 2), '#E8C07A', sw=3.2, inner=wood_lines(60, 36, 8, 70, '#B08040', 1)) + vol(ell(64, 34, 7, 10), RED, 'rad', sw=3.2) + '</g>'
        s += f'<g transform="rotate(22 64 70)">' + vol(rect(60, 40, 8, 70, 2), '#E8C07A', sw=3.2) + vol(ell(64, 36, 7, 10), '#B23040', 'rad', sw=3.2) + '</g>'
        return s + flame(48, 34, 1.15, 30) + '<circle cx="80" cy="30" r="2" fill="#FFD36B"/><circle cx="88" cy="40" r="1.4" fill="#FFD36B"/>'
    if t == 2:  # diya
        return shadow(CX, 104, 40, 7) + diya(58, 82, 1.35)
    if t == 3:  # diya 托盘
        s = shadow(CX, 112, 52, 8) + vol(ell(64, 96, 56, 16), BRASS, 'metal', sw=4.5) + f'<ellipse cx="64" cy="94" rx="44" ry="10" fill="{lit(BRASS, .3)}" stroke="{drk(BRASS, .3)}" stroke-width="1.6"/>'
        for (x, y, c) in [(64, 96, ORANGE), (34, 94, YEL), (94, 94, RED), (50, 102, PINK), (80, 102, ORANGE)]:
            s += f'<ellipse cx="{x}" cy="{y}" rx="4.5" ry="2.6" fill="{c}" stroke="{INK}" stroke-width="1.2"/>'
        s += diya(32, 80, .72) + diya(88, 80, .72) + diya(58, 70, .85)
        return s
    if t == 4:  # 灯笼
        return shadow(CX, 118, 26, 5, .15) + lantern(64, 62, 1.35)
    if t == 5:  # 串灯
        s = shadow(CX, 112, 46, 5, .12)
        s += line('M6 30 Q34 74 64 54 Q94 34 122 72', INK, 3)
        cols = [YEL, '#FF6B6B', '#7FD1F2', '#5BBA47', '#FF9F1C', '#F06EA9', YEL]
        for i, (x, y) in enumerate([(14, 42), (30, 58), (48, 60), (66, 52), (84, 44), (102, 50), (118, 66)]):
            s += bulb(x, y + 4, cols[i], 7)
        s += line('M20 88 Q50 112 78 98 Q100 86 116 104', INK, 2.4)
        for i, (x, y) in enumerate([(30, 98), (52, 104), (74, 98), (98, 92)]):
            s += bulb(x, y + 2, cols[(i + 3) % 7], 5.5)
        return s
    if t == 6:  # 水晶吊灯 jhoomar：三层金环 + 水晶垂帘 + 烛火
        b, f = frame_fx(6, 7)
        s = b + line('M64 0 L64 16', INK, 3)
        s += vol(path('M50 14 Q64 6 78 14 L74 24 L54 24Z'), GOLD, 'metal', sw=3.2)
        for x2, y2 in [(20, 44), (108, 44), (38, 70), (90, 70), (54, 92), (74, 92)]:
            s += line(f'M64 22 L{x2} {y2}', drk(GOLD, .35), 1.6, .9)
        # 水晶垂帘（每层环之间的弧）
        for (y0, rx0, y1, rx1, n) in [(44, 44, 70, 26, 9), (70, 26, 92, 10, 6)]:
            for k in range(n):
                u = k / (n - 1)
                xa = 64 + (u * 2 - 1) * rx0; xb = 64 + (u * 2 - 1) * rx1
                for j in range(1, 4):
                    v = j / 4
                    x = xa + (xb - xa) * v; y = y0 + (y1 - y0) * v + math.sin(v * math.pi) * 5
                    s += f'<circle cx="{x:.1f}" cy="{y:.1f}" r="1.9" fill="#E6F7FF" stroke="#7FB8D8" stroke-width=".8"/>'
        for (y, rx, ry) in [(44, 46, 10), (70, 28, 7), (92, 12, 4)]:
            s += vol(f'<ellipse cx="64" cy="{y}" rx="{rx}" ry="{ry}" fill="none" stroke-width="5"/>', GOLD, 'flat', sw=0, rim=False, edge=False)
            s += f'<ellipse cx="64" cy="{y}" rx="{rx}" ry="{ry}" fill="none" stroke="{INK}" stroke-width="7.5"/><ellipse cx="64" cy="{y}" rx="{rx}" ry="{ry}" fill="none" stroke="{drk(GOLD, .3)}" stroke-width="4.5"/>'
            s += f'<path d="M{64 - rx} {y} A{rx} {ry} 0 0 1 {64 + rx} {y}" fill="none" stroke="{lit(GOLD, .5)}" stroke-width="3"/>'
        for k in range(9):
            u = k / 8; x = 64 + (u * 2 - 1) * 44; y = 44 + math.sin(u * math.pi) * 10
            s += line(f'M{x:.1f} {y + 4:.1f} L{x:.1f} {y + 12:.1f}', '#9FCDE6', 1) + crystal(x, y + 16, .75)
        for k in range(6):
            u = k / 5; x = 64 + (u * 2 - 1) * 26; y = 70 + math.sin(u * math.pi) * 7
            s += crystal(x, y + 12, .65)
        for x in (24, 44, 64, 84, 104):
            y = 44 - math.sin((x - 20) / 88 * math.pi) * 10 + 1
            s += vol(rect(x - 3.5, y - 9, 7, 9, 1.5), '#FFF4DC', sw=1.8) + flame(x, y - 10, .42, 12)
        s += crystal(64, 104, 1.5) + sparkle(64, 104, 4)
        return s + f
    # 7 灯廊
    b, f = frame_fx(7, 7)
    s = b + shadow(CX, 118, 54, 6)
    for k, (x, sc) in enumerate([(40, .7), (88, .7)]):
        pass
    arch = 'M10 118 L10 54 A54 46 0 0 1 118 54 L118 118 L106 118 L106 58 A42 36 0 0 0 22 58 L22 118Z'
    s += vol(path(arch), '#B5462E', sw=4.5, inner=zari('M16 118 L16 56 A48 41 0 0 1 112 56 L112 118', GOLD, 2.5))
    for k in range(13):
        a = math.pi + k * math.pi / 12
        s += bulb(64 + math.cos(a) * 48, 56 + math.sin(a) * 42 - 3, [YEL, '#FF9F1C', '#FFE9A0'][k % 3], 4.2)
    for x in (16, 112):
        for k in range(4):
            s += bulb(x, 66 + k * 13, YEL, 3.6)
    s += lantern(64, 62, .55, RED) + lantern(42, 70, .42, '#FF9F1C') + lantern(86, 70, .42, '#F06EA9')
    s += diya(40, 108, .5) + diya(84, 108, .5)
    return s + f


# ═══════════════════════════════ kapda 布
MAG = '#D6337F'


def hanger(cx, y):
    return line(f'M{cx} {y - 10} Q{cx} {y - 18} {cx + 6} {y - 18} Q{cx + 10} {y - 16} {cx + 8} {y - 12}', '#8A8FA0', 2.6) + \
        vol(path(f'M{cx - 34} {y + 6} L{cx} {y - 10} L{cx + 34} {y + 6} L{cx + 30} {y + 8} L{cx} {y - 4} L{cx - 30} {y + 8}Z'), WOOD, sw=2.6)


def kapda(t):
    if t == 1:  # 线轴
        s = shadow(CX, 112, 32, 6)
        s += vol(rect(36, 26, 56, 10, 4), WOOD, sw=4, inner=wood_lines(36, 26, 56, 10, drk(WOOD, .4), 1))
        thread = ''.join(line(f'M42 {y} L86 {y + 2}', drk(MAG, .3), 1.2, .7) for y in range(40, 92, 5))
        s += vol(rect(42, 34, 44, 60, 6), MAG, sw=4, inner=thread) + streak(46, 40, 10, 46, .35, 0)
        s += vol(rect(36, 92, 56, 10, 4), WOOD, sw=4, inner=wood_lines(36, 92, 56, 10, drk(WOOD, .4), 1))
        s += line('M86 70 Q104 76 100 96', MAG, 3) + vol(path('M96 50 L101 50 L100 108 L98 112 L96 108Z'), SILVER, 'metal', sw=2.2)
        return s
    if t == 2:  # 布卷
        pid, pd = pattern_def('dots', MAG, '#FFC2DC', 9)
        s = f'<defs>{pd}</defs>' + shadow(CX, 112, 46, 7)
        s += vol(path('M30 92 L106 102 L116 116 L44 108Z'), MAG, sw=3.6, grad=f'url(#{pid})') + zari('M34 98 L110 108', GOLD, 2)
        s += vol(path('M24 44 L92 34 L104 92 L36 100Z'), MAG, sw=4.2, grad=f'url(#{pid})', inner=
                 '<path d="M64 38 L76 96 L104 92 L92 34Z" fill="#5B2A6E" opacity=".25"/>' + zari('M28 58 L96 48', GOLD, 2.4) + zari('M33 86 L101 76', GOLD, 2.4))
        s += vol(ell(30, 72, 12, 28, -8), drk(MAG, .1), 'rad', sw=4.2) + f'<ellipse cx="30" cy="72" rx="6" ry="16" fill="{drk(MAG, .5)}" transform="rotate(-8 30 72)"/>' + \
            line('M30 60 Q24 72 30 84', lit(MAG, .4), 1.4)
        return s + streak(48, 48, 34, 6, .35, -10)
    if t == 3:  # dupatta
        pid, pd = pattern_def('paisley', '#E8559A', '#FFD3E6', 16)
        s = f'<defs>{pd}</defs>' + shadow(CX, 114, 46, 7)
        d = 'M18 34 Q64 20 110 34 L104 86 Q100 104 86 108 L58 92 L30 108 Q16 100 20 84Z'
        s += vol(path(d), '#E8559A', sw=4.5, grad=f'url(#{pid})', inner='<path d="M64 28 L58 92 L86 108 L104 86 L110 34Z" fill="#5B2A6E" opacity=".22"/>' +
                 line('M40 30 Q44 64 36 100', drk('#E8559A', .35), 1.6, .8) + line('M86 30 Q82 64 94 104', drk('#E8559A', .35), 1.6, .8))
        s += zari('M20 40 Q64 26 108 40', GOLD, 4) + zari('M30 106 L58 92 L86 106', GOLD, 3.4)
        for x, y in [(30, 108), (44, 101), (72, 99), (86, 108)]:
            s += line(f'M{x} {y} L{x} {y + 8}', GOLD, 2) + f'<circle cx="{x}" cy="{y + 9}" r="2.4" fill="{GOLD}" stroke="{INK}" stroke-width="1"/>'
        return s + streak(30, 36, 30, 5, .4, -8)
    if t == 4:  # kurta
        pid, pd = pattern_def('flower', '#D6337F', '#F17AB0', 12)
        s = f'<defs>{pd}</defs>' + shadow(CX, 116, 34, 6) + hanger(64, 22)
        body = 'M48 24 L80 24 L104 36 L114 66 L100 70 L92 52 L94 114 L34 114 L36 52 L28 70 L14 66 L24 36Z'
        s += vol(path(body), MAG, sw=4.5, grad=f'url(#{pid})', inner='<path d="M64 24 L80 24 L104 36 L114 66 L100 70 L92 52 L94 114 L64 114Z" fill="#5B2A6E" opacity=".2"/>')
        s += zari('M52 24 Q64 36 76 24', GOLD, 3) + zari('M64 32 L64 64', GOLD, 3) + zari('M36 108 L92 108', GOLD, 3.2)
        s += ''.join(f'<circle cx="64" cy="{y}" r="2.4" fill="#FFF3B0" stroke="{INK}" stroke-width="1"/>' for y in (40, 48, 56))
        return s + streak(30, 46, 6, 30, .35, 10)
    if t == 5:  # sherwani
        pid, pd = pattern_def('paisley', '#9E1F5A', '#C84B85', 14)
        s = f'<defs>{pd}</defs>' + shadow(CX, 118, 34, 6) + hanger(64, 16)
        body = 'M46 16 L82 16 L104 28 L112 66 L98 68 L92 48 L96 118 L32 118 L36 48 L30 68 L16 66 L24 28Z'
        s += vol(path(body), '#9E1F5A', sw=4.5, grad=f'url(#{pid})', inner='<path d="M64 16 L82 16 L104 28 L112 66 L98 68 L92 48 L96 118 L64 118Z" fill="#2A1A4A" opacity=".22"/>')
        s += vol(path('M54 16 L74 16 L74 22 L54 22Z'), GOLD, 'metal', sw=2.4)
        s += zari('M64 22 L64 116', GOLD, 4) + zari('M36 110 L92 110', GOLD, 3) + zari('M17 62 L30 64', GOLD, 3) + zari('M98 64 L111 62', GOLD, 3)
        s += ''.join(vol(circ(70, y, 3.2), GOLD, 'rad', sw=1.6) for y in (32, 46, 60, 74, 88))
        s += vol(path('M38 34 L50 28 L52 40 Z'), '#FFF0D8', sw=2) + rose(46, 34, 5, RED, 1.6)
        return s + streak(32, 40, 6, 34, .3, 10)
    if t == 6:  # lehenga
        b, f = frame_fx(6, 7, '#FFC0D8')
        pid, pd = pattern_def('flower', '#D6337F', '#F49AC3', 13)
        s = b + f'<defs>{pd}</defs>' + shadow(CX, 116, 50, 7)
        sk = 'M44 22 L84 22 L88 30 Q112 80 118 108 Q64 122 10 108 Q16 80 40 30Z'
        s += vol(path(sk), MAG, sw=4.5, grad=f'url(#{pid})', inner='<path d="M64 22 L84 22 L88 30 Q112 80 118 108 Q90 118 64 118Z" fill="#5B2A6E" opacity=".22"/>' +
                 ''.join(line(f'M{64 + k * 6} 30 Q{64 + k * 14} 70 {64 + k * 22} 114', drk(MAG, .4), 1.4, .6) for k in (-2, -1, 1, 2)))
        s += zari('M14 102 Q64 116 114 102', GOLD, 5) + zari('M22 88 Q64 100 106 88', GOLD, 2.4)
        s += vol(rect(40, 18, 48, 12, 4), GOLD, 'metal', sw=3)
        s += ''.join(f'<circle cx="{x}" cy="{y}" r="2" fill="#FFF3B0"/>' for x, y in [(30, 96), (48, 101), (64, 103), (80, 101), (98, 96)])
        return s + streak(30, 46, 8, 36, .3, 20) + f
    # 7 新娘礼服（人台）
    b, f = frame_fx(7, 7, '#FFC0D8')
    pid, pd = pattern_def('flower', '#C8102E', '#F25A6E', 12)
    pid2, pd2 = pattern_def('dots', '#E23B4E', '#FFC93C', 8)
    s = b + f'<defs>{pd}{pd2}</defs>' + shadow(CX, 118, 50, 6)
    s += vol(ell(64, 10, 8, 5), WOOD, sw=2.6)
    s += vol(path('M48 14 Q64 10 80 14 L84 40 L44 40Z'), '#C8102E', sw=4, grad=f'url(#{pid2})', inner=zari('M48 38 L80 38', GOLD, 3))
    sk = 'M44 40 L84 40 Q112 86 120 112 Q64 126 8 112 Q16 86 44 40Z'
    s += vol(path(sk), '#C8102E', sw=4.5, grad=f'url(#{pid})', inner='<path d="M64 40 L84 40 Q112 86 120 112 Q90 122 64 122Z" fill="#5B2A6E" opacity=".25"/>')
    s += zari('M12 106 Q64 120 116 106', GOLD, 5.5) + zari('M22 90 Q64 102 106 90', GOLD, 3) + zari('M34 70 Q64 80 94 70', GOLD, 2.4)
    s += vol(path('M44 14 Q20 50 26 104 L36 106 Q34 60 52 22Z'), '#F06EA9', sw=3.2, op=.92, inner=''.join(f'<circle cx="{30 + k * 2}" cy="{40 + k * 12}" r="1.8" fill="{GOLD}"/>' for k in range(6)))
    s += zari('M44 14 Q20 50 26 104', GOLD, 2.6)
    s += vol(circ(64, 26, 5), GOLD, 'rad', sw=2) + ''.join(f'<circle cx="{x}" cy="{y}" r="2.6" fill="#FFF3B0" stroke="{INK}" stroke-width="1"/>' for x, y in [(34, 100), (52, 104), (76, 104), (94, 100)])
    return s + f


# ═══════════════════════════════ mehendi 指甲花
HEN = '#4E9F3D'
HENNA_BROWN = '#8A3A1E'


def henna_swirl(cx, cy, r, col=HENNA_BROWN, w=1.6):
    o = f'<circle cx="{cx}" cy="{cy}" r="{r * .22}" fill="none" stroke="{col}" stroke-width="{w}"/><circle cx="{cx}" cy="{cy}" r="{r * .08}" fill="{col}"/>'
    for k in range(8):
        a = k * math.pi / 4
        x, y = cx + math.cos(a) * r * .55, cy + math.sin(a) * r * .55
        o += f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{r * .28:.1f}" ry="{r * .13:.1f}" fill="none" stroke="{col}" stroke-width="{w}" transform="rotate({math.degrees(a):.0f} {x:.1f} {y:.1f})"/>'
        o += f'<circle cx="{cx + math.cos(a + .4) * r * .9:.1f}" cy="{cy + math.sin(a + .4) * r * .9:.1f}" r="{w * .9}" fill="{col}"/>'
    o += f'<circle cx="{cx}" cy="{cy}" r="{r * .9}" fill="none" stroke="{col}" stroke-width="{w * .7}" stroke-dasharray="{w} {w * 2}"/>'
    return o


def mehendi(t):
    if t == 1:  # 叶子
        s = shadow(CX, 110, 32, 6) + line('M64 112 Q60 80 66 30', '#3B6E2A', 3.4)
        for (y, l, rot) in [(92, 32, -150), (84, 34, -30), (70, 30, -160), (60, 32, -20), (46, 26, -150), (38, 26, -35)]:
            s += leaf(64 + (2 if rot > -90 else -2), y, l, 9, rot, HEN if y % 4 else '#62B04A')
        return s + leaf(66, 30, 18, 6, -80, '#79C25A')
    if t == 2:  # 石臼
        s = shadow(CX, 112, 42, 7)
        s += leaf(50, 52, 26, 8, -120, HEN) + leaf(76, 50, 28, 8, -60, '#62B04A') + leaf(64, 50, 24, 7, -95, '#79C25A')
        s += f'<g transform="rotate(30 86 54)">' + vol(rect(80, 16, 13, 58, 6), '#9AA09A', 'rad', sw=3.6, tex='nz') + '</g>'
        s += vol(path('M22 60 L106 60 Q104 96 82 104 L46 104 Q24 96 22 60Z'), '#8C948C', sw=4.5, tex='nz',
                 inner=f'<ellipse cx="64" cy="60" rx="42" ry="8" fill="#4A6E3A"/>' + line('M34 76 Q64 84 94 76', drk('#8C948C', .3), 1.6, .7))
        s += f'<ellipse cx="64" cy="60" rx="42" ry="8" fill="none" stroke="{INK}" stroke-width="3"/><ellipse cx="62" cy="60" rx="30" ry="4" fill="#6AA14E"/>'
        return s + hl(34, 76, 4, 10, .4, 10)
    if t == 3:  # 膏碗
        s = shadow(CX, 112, 44, 7)
        s += vol(path('M16 62 L112 62 Q108 104 64 106 Q20 104 16 62Z'), BRASS, 'metal', sw=4.5, inner=zari('M22 76 Q64 88 106 76', '#FFF3B0', 1.4) + paisley(40, 90, .55, -30, drk(BRASS, .4)) + paisley(86, 90, .55, 30, drk(BRASS, .4)))
        s += f'<ellipse cx="64" cy="62" rx="48" ry="11" fill="{drk(BRASS, .3)}" stroke="{INK}" stroke-width="4"/>'
        s += vol(ell(64, 61, 42, 8), '#3F6B2A', 'rad', sw=0, rim=False) + line('M36 60 Q50 54 64 60 Q78 66 92 58', '#6E9A44', 2.4, .9)
        s += f'<g transform="rotate(-35 88 44)">' + vol(rect(84, 10, 8, 54, 4), SILVER, 'metal', sw=3) + '</g>'
        return s + hl(28, 76, 4, 10, .45, 10)
    if t == 4:  # mehendi 锥
        s = shadow(CX, 114, 36, 6)
        cone = 'M42 18 L86 18 Q90 22 86 28 L68 108 Q64 116 60 108 L42 28 Q38 22 42 18Z'
        pid, pd = pattern_def('stripes', '#FFF0D6', '#F5D18A', 8)
        s += f'<defs>{pd}</defs>' + vol(path(cone), '#F5E2B8', sw=4.5, grad=f'url(#{pid})', inner='<path d="M64 18 L86 18 L68 110 L64 110Z" fill="#5B2A6E" opacity=".18"/>' + paisley(62, 52, .8, 0, HENNA_BROWN, None, 1.8) + henna_swirl(64, 80, 8, HENNA_BROWN, 1.2))
        s += vol(path('M40 14 Q64 6 88 14 Q86 26 64 26 Q42 26 40 14Z'), '#3F6B2A', sw=3.5) + zari('M42 26 Q64 32 86 26', GOLD, 2.4)
        s += line('M64 112 Q78 118 96 108 Q108 100 100 92', HENNA_BROWN, 3) + f'<circle cx="100" cy="92" r="3" fill="{HENNA_BROWN}"/>'
        return s + streak(48, 30, 6, 40, .4, -14)
    if t == 5:  # 手绘图案卡
        b, f = frame_fx(5, 6, '#FFE0A8')
        n = 16
        sc = 'M' + ' '.join(f'{"Q" if i % 2 else "L"}{64 + math.cos(i * math.pi / n) * (48 if i % 2 else 44):.1f} {62 + math.sin(i * math.pi / n) * (48 if i % 2 else 44):.1f}' for i in range(2 * n + 1))[1:]
        sc = ''
        for i in range(n):
            a0, a1 = i * 2 * math.pi / n, (i + 1) * 2 * math.pi / n
            am = (a0 + a1) / 2
            p0 = (64 + math.cos(a0) * 44, 62 + math.sin(a0) * 44); pm = (64 + math.cos(am) * 54, 62 + math.sin(am) * 54); p1 = (64 + math.cos(a1) * 44, 62 + math.sin(a1) * 44)
            sc += (f'M{p0[0]:.1f} {p0[1]:.1f}' if i == 0 else '') + f' Q{pm[0]:.1f} {pm[1]:.1f} {p1[0]:.1f} {p1[1]:.1f}'
        s = b + shadow(CX, 114, 44, 6)
        inner = henna_swirl(64, 62, 36, HENNA_BROWN, 2) + henna_swirl(64, 62, 14, '#B85A2A', 1.4)
        inner += ''.join(paisley(64 + math.cos(k * math.pi / 3) * 34, 62 + math.sin(k * math.pi / 3) * 34, .45, math.degrees(k * math.pi / 3) + 90, '#B85A2A', None, 1.2) for k in range(6))
        s += vol(path(sc + 'Z'), '#FFF1D6', sw=4.5, inner=inner)
        s += zari(f'M{64 - 44} 62 A44 44 0 1 1 {64 - 44} 62.1', GOLD, 2)
        return s + f
    # 6 新娘手
    b, f = frame_fx(6, 6, '#FFE0A8')
    skin = '#E9A877'
    s = b + shadow(CX, 118, 34, 5)
    hand = ('M40 120 L40 88 Q30 72 24 58 Q20 50 28 48 Q34 48 40 60 L44 66 L42 26 Q42 18 49 18 Q55 18 55 26 L56 52 L58 14 Q58 6 65 6 Q72 6 72 14 L72 52 '
            'L76 20 Q77 12 84 13 Q90 14 89 22 L86 56 L92 34 Q94 27 100 29 Q106 31 104 38 L96 80 Q92 96 88 104 L88 120Z')
    inner = (henna_swirl(66, 78, 15, HENNA_BROWN, 1.6) + line('M48 30 L48 50 M64 14 L64 46 M81 22 L79 50 M98 38 L94 58', HENNA_BROWN, 1.6, .9)
             + ''.join(f'<circle cx="{x}" cy="{y}" r="1.6" fill="{HENNA_BROWN}"/>' for x, y in [(48, 26), (65, 12), (82, 20), (99, 36), (32, 56)])
             + ''.join(line(f'M{x - 4} {y} Q{x} {y - 4} {x + 4} {y}', HENNA_BROWN, 1.4) for x, y in [(48, 40), (64, 32), (80, 36), (96, 48)])
             + paisley(50, 64, .5, -30, HENNA_BROWN, None, 1.4) + paisley(84, 66, .5, 30, HENNA_BROWN, None, 1.4)
             + line('M44 96 Q66 102 88 96', HENNA_BROWN, 2) + dots_row(46, 92, 86, 92, 7, 1.4, HENNA_BROWN))
    s += vol(path(hand), skin, sw=4.5, inner=inner)
    for k, c in enumerate([RED, GOLD, RED, GOLD]):
        y = 104 + k * 4.6
        s += vol(rect(36, y, 56, 5, 2.5), c, 'metal' if c == GOLD else 'lin', sw=2)
    return s + hl(60, 10, 3, 2, .5, 0) + f


# ═══════════════════════════════ baaja 乐器
def drum_rope(x0, x1, y0, y1, n, col='#FFF0D0'):
    o = ''
    for i in range(n):
        xa = x0 + (x1 - x0) * i / n; xb = x0 + (x1 - x0) * (i + .5) / n
        o += line(f'M{xa:.1f} {y0} L{xb:.1f} {y1} L{x0 + (x1 - x0) * (i + 1) / n:.1f} {y0}', col, 1.8)
    return o


def baaja(t):
    if t == 1:  # 小铃
        s = shadow(CX, 112, 30, 6)
        s += vol(path('M48 18 Q64 8 80 18 L74 30 L54 30Z'), TEAL, sw=3.5)
        s += vol(path('M64 26 Q40 28 38 66 Q36 86 26 96 L102 96 Q92 86 90 66 Q88 28 64 26Z'), BRASS, 'metal', sw=4.5,
                 inner=zari('M34 86 Q64 92 94 86', '#FFF3B0', 1.4) + line('M44 74 Q64 78 84 74', drk(BRASS, .4), 1.6))
        s += vol(ell(64, 96, 38, 7), drk(BRASS, .15), 'metal', sw=4) + ball(64, 104, 7, drk(BRASS, .1), None, 1, 3)
        return s + streak(46, 40, 6, 36, .55, 10) + sparkle(98, 40, 5)
    if t == 2:  # ghungroo
        s = shadow(CX, 112, 46, 7)
        s += vol(path('M14 54 Q64 92 114 54 L114 68 Q64 106 14 68Z'), '#C8102E', sw=4, inner=zari('M14 61 Q64 99 114 61', GOLD, 2) + dots_row(20, 58, 108, 58, 0, 1, GOLD))
        for k in range(11):
            u = k / 10
            x = 14 + 100 * u; y = 70 + math.sin(u * math.pi) * 20
            s += ball(x, y + 5, 7.2, BRASS, None, k, 2.4, hlop=.7) + line(f'M{x - 4} {y + 7} L{x + 4} {y + 7}', INK, 1.4)
        return s
    if t == 3:  # manjira
        s = shadow(CX, 112, 44, 7) + line('M42 46 Q64 18 86 46', TEAL, 3.4)
        for (cx, cy, rot) in [(42, 74, -15), (86, 74, 15)]:
            s += f'<g transform="rotate({rot} {cx} {cy})">' + vol(ell(cx, cy, 28, 26), BRASS, 'metal', sw=4.5, inner=f'<circle cx="{cx}" cy="{cy}" r="16" fill="none" stroke="{drk(BRASS, .35)}" stroke-width="1.6"/>' +
                                                                  f'<circle cx="{cx}" cy="{cy}" r="22" fill="none" stroke="#FFF3B0" stroke-width="1"/>') + vol(circ(cx, cy, 9), lit(BRASS, .1), 'rad', sw=3) + '</g>'
        s += vol(path('M58 30 L70 30 L72 42 L56 42Z'), TEAL, sw=2.6)
        return s + sparkle(64, 70, 6) + streak(26, 60, 18, 5, .55, -40)
    if t == 4:  # dholak
        s = shadow(CX, 112, 50, 7)
        body = 'M18 56 Q14 76 18 96 L110 96 Q114 76 110 56Z'
        s += vol(path(body), TEAL, sw=4.5, inner=drum_rope(20, 108, 60, 92, 9) + line('M18 76 L110 76', GOLD, 3))
        for x in (18, 110):
            s += vol(ell(x, 76, 10, 21), '#FFF0D0', 'rad', sw=4) + f'<ellipse cx="{x}" cy="76" rx="5" ry="12" fill="{drk("#FFF0D0", .25)}" opacity=".6"/>'
        s += streak(30, 58, 60, 6, .4, 0)
        return s
    if t == 5:  # shehnai
        s = shadow(CX, 114, 44, 6)
        s += '<g transform="rotate(-38 64 64)">'
        s += vol(path('M58 4 L70 4 L72 86 L56 86Z'), WOOD, sw=4, inner=wood_lines(56, 8, 16, 80, drk(WOOD, .4), 3) + ''.join(f'<circle cx="64" cy="{y}" r="2.6" fill="{INK}"/>' for y in (26, 38, 50, 62)))
        s += vol(path('M56 84 L72 84 Q74 100 96 116 L32 116 Q54 100 56 84Z'), BRASS, 'metal', sw=4.5, inner=zari('M38 110 L90 110', '#FFF3B0', 1.4))
        s += vol(rect(55, 0, 18, 7, 3), GOLD, 'metal', sw=2.6) + vol(rect(55, 30, 18, 4, 2), GOLD, 'metal', sw=2) + '</g>'
        s += line('M30 48 Q18 60 24 74', TEAL, 3) + vol(path('M20 72 L30 72 L32 84 L18 84Z'), TEAL, sw=2.4)
        return s + sparkle(100, 30, 5)
    if t == 6:  # dhol
        b, f = frame_fx(6, 7, '#9FF0E6')
        s = b + shadow(CX, 116, 52, 7)
        s += line('M20 46 Q64 6 108 46', '#C8102E', 5)
        body = 'M16 46 L112 46 L112 104 L16 104Z'
        pid, pd = pattern_def('check', TEAL, '#2FC4B4', 12)
        s += f'<defs>{pd}</defs>' + vol(path(body), TEAL, sw=4.5, grad=f'url(#{pid})', inner=drum_rope(18, 110, 50, 100, 8, '#FFC93C') + '<rect x="64" y="40" width="60" height="70" fill="#1D2B53" opacity=".18"/>')
        for x in (16, 112):
            s += vol(ell(x, 75, 12, 30), GOLD, 'metal', sw=4) + f'<ellipse cx="{x}" cy="75" rx="7" ry="22" fill="#FFF0D0" stroke="{drk(GOLD, .3)}" stroke-width="1.4"/>'
        for (x1, y1, x2, y2) in [(30, 22, 58, 48), (100, 16, 84, 50)]:
            s += line(f'M{x1} {y1} L{x2} {y2}', INK, 7) + line(f'M{x1} {y1} L{x2} {y2}', WOOD, 4) + vol(circ(x1, y1, 5), RED, 'rad', sw=2)
        return s + streak(28, 50, 44, 6, .35, 0) + f
    # 7 乐队
    b, f = frame_fx(7, 7, '#9FF0E6')
    s = b + shadow(CX, 118, 56, 6)
    # 小号
    s += '<g transform="rotate(-20 84 50)">' + vol(path('M54 46 L96 42 Q112 30 120 26 L120 70 Q110 62 96 56 L54 54Z'), BRASS, 'metal', sw=4) + vol(rect(66, 38, 5, 10, 2), GOLD, 'metal', sw=2) + vol(rect(76, 37, 5, 10, 2), GOLD, 'metal', sw=2) + '</g>'
    # dhol 小号版
    pid, pd = pattern_def('check', TEAL, '#2FC4B4', 10)
    s += f'<defs>{pd}</defs>' + vol(rect(10, 66, 74, 46, 6), TEAL, sw=4.5, grad=f'url(#{pid})', inner=drum_rope(12, 82, 70, 108, 6, GOLD))
    s += vol(ell(10, 89, 9, 23), GOLD, 'metal', sw=3.6) + vol(ell(84, 89, 9, 23), GOLD, 'metal', sw=3.6)
    s += vol(ell(104, 100, 14, 14), BRASS, 'metal', sw=3.6) + vol(circ(104, 100, 5), lit(BRASS, .2), 'rad', sw=2)
    for (x, y, sc) in [(24, 30, 1), (44, 16, .8), (100, 84, .7)]:
        s += f'<g transform="translate({x} {y}) scale({sc})"><path d="M0 0 L0 -18 L12 -22 L12 -4" fill="none" stroke="{INK}" stroke-width="3"/>' + \
            vol(ell(-3, 0, 5, 4, -20), PURPLE, 'rad', sw=2) + vol(ell(9, -4, 5, 4, -20), PURPLE, 'rad', sw=2) + '</g>'
    return s + f


# ═══════════════════════════════ gehna 首饰
RUBY, EMER, PEARL, VELVET = '#D81E4A', '#1FA36A', '#FFF6EA', '#6B3FB0'


def gem(cx, cy, r, c=RUBY, sw=2.2):
    pts = [(cx + math.cos(a) * r, cy + math.sin(a) * r) for a in [k * math.pi / 4 + math.pi / 8 for k in range(8)]]
    return vol(poly(pts), c, 'rad', sw=sw, d=1.4, inner=f'<polygon points="{" ".join(f"{cx + math.cos(a) * r * .5:.1f},{cy + math.sin(a) * r * .5:.1f}" for a in [k * math.pi / 4 + math.pi / 8 for k in range(8)])}" fill="#fff" opacity=".25"/>') + \
        f'<polygon points="{star_pts(cx - r * .35, cy - r * .35, r * .45, r * .1, 4, 0)}" fill="#fff"/>'


def pearl(cx, cy, r):
    return vol(circ(cx, cy, r), PEARL, 'rad', sw=1.6, d=1.2) + f'<circle cx="{cx - r * .35}" cy="{cy - r * .35}" r="{r * .35}" fill="#fff"/>'


def bangle(cx, cy, rx, ry, c, sw=4, w=7, glass=False):
    o = f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="none" stroke="{INK}" stroke-width="{w + sw}"/>'
    o += f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="none" stroke="{drk(c, .25)}" stroke-width="{w}"/>'
    o += f'<path d="M{cx - rx} {cy} A{rx} {ry} 0 0 1 {cx + rx} {cy}" fill="none" stroke="{lit(c, .3)}" stroke-width="{w * .8}"/>'
    o += f'<path d="M{cx - rx * .9} {cy - ry * .4} A{rx} {ry} 0 0 1 {cx - rx * .1} {cy - ry}" fill="none" stroke="#fff" stroke-width="{w * .3}" opacity="{.9 if glass else .6}" stroke-linecap="round"/>'
    return o


def gehna(t):
    if t == 1:  # 珠子
        s = shadow(CX, 108, 36, 6) + line('M14 50 Q64 100 114 50', '#C9A24A', 2)
        for k, x in enumerate([24, 40, 88, 104]):
            y = 50 + 50 * (1 - ((x - 64) / 50) ** 2) * .5
            s += pearl(x, y - 4, 7)
        s += gem(64, 70, 22, RUBY, 4)
        return s + sparkle(92, 40, 6)
    if t == 2:  # 手镯
        s = shadow(CX, 104, 44, 8)
        s += bangle(64, 74, 42, 24, PURPLE, 4.5, 13, True)
        for k in range(10):
            a = math.pi * .1 + k * math.pi * .08
            s += f'<circle cx="{64 + math.cos(a) * 42:.1f}" cy="{74 + math.sin(a) * 24:.1f}" r="2.2" fill="{GOLD}" stroke="{INK}" stroke-width="1"/>'
        return s + sparkle(30, 50, 6)
    if t == 3:  # 手镯组
        s = shadow(CX, 114, 40, 7)
        s += vol(path('M46 112 L50 40 Q64 32 78 40 L82 112Z'), VELVET, 'lin', sw=4, inner=streak(52, 44, 6, 60, .25, 0))
        for k, c in enumerate([GOLD, RUBY, PURPLE, GOLD, EMER, RUBY, GOLD]):
            y = 50 + k * 9
            s += bangle(64, y, 26, 7, c, 3, 6.5, c != GOLD)
        return s + sparkle(96, 42, 6)
    if t == 4:  # jhumka
        s = shadow(CX, 116, 42, 6)
        for cx, rot in [(40, -6), (88, 6)]:
            s += f'<g transform="rotate({rot} {cx} 20)">' + line(f'M{cx} 10 L{cx} 24', GOLD, 2.4) + gem(cx, 30, 8, RUBY, 2.4)
            s += vol(path(f'M{cx} 38 Q{cx - 24} 44 {cx - 24} 80 L{cx + 24} 80 Q{cx + 24} 44 {cx} 38Z'), GOLD, 'metal', sw=4,
                     inner=zari(f'M{cx - 22} 70 L{cx + 22} 70', '#FFF3B0', 1.2) + ''.join(f'<circle cx="{cx + k * 8}" cy="58" r="2.4" fill="{RUBY}"/>' for k in (-1, 0, 1)))
            for k in range(-2, 3):
                s += line(f'M{cx + k * 10} 80 L{cx + k * 10} 88', GOLD, 1.4) + pearl(cx + k * 10, 92, 4)
            s += '</g>'
        return s + sparkle(64, 52, 6)
    if t == 5:  # maang tikka
        b, f = frame_fx(5, 7, '#E3D0FF')
        s = b + shadow(CX, 118, 28, 5) + line('M64 6 L64 40', GOLD, 3.4) + line('M64 6 L64 40', drk(GOLD, .3), 1.2)
        for y in range(10, 40, 8):
            s += pearl(64, y, 3.4)
        s += gem(64, 46, 7, EMER, 2.2)
        s += vol(circ(64, 74, 22), GOLD, 'metal', sw=4.2, inner=f'<circle cx="64" cy="74" r="15" fill="none" stroke="#FFF3B0" stroke-width="1.4"/>' +
                 ''.join(f'<circle cx="{64 + math.cos(k * math.pi / 4) * 18:.1f}" cy="{74 + math.sin(k * math.pi / 4) * 18:.1f}" r="2.2" fill="#fff"/>' for k in range(8)))
        s += gem(64, 74, 11, RUBY, 2.6)
        for k in range(-2, 3):
            s += line(f'M{64 + k * 8} 94 L{64 + k * 8} {100 + (2 - abs(k)) * 4}', GOLD, 1.4) + pearl(64 + k * 8, 104 + (2 - abs(k)) * 4, 4)
        return s + f
    if t == 6:  # 项链（丝绒颈托）
        b, f = frame_fx(6, 7, '#E3D0FF')
        s = b + shadow(CX, 118, 44, 6)
        s += vol(path('M36 8 L92 8 L94 40 Q118 56 120 116 L8 116 Q10 56 34 40Z'), VELVET, 'lin', sw=4.5, inner='<path d="M64 8 L92 8 L94 40 Q118 56 120 116 L64 116Z" fill="#2A1A4A" opacity=".22"/>')
        s += vol(path('M30 42 Q64 84 98 42 L104 50 Q64 104 24 50Z'), GOLD, 'metal', sw=4)
        for k in range(9):
            u = k / 8; x = 27 + 74 * u; y = 46 + math.sin(u * math.pi) * 34
            s += gem(x, y + 2, 4.5, [RUBY, EMER][k % 2], 1.6)
        for k in range(-3, 4):
            x = 64 + k * 9; y = 80 + (3 - abs(k)) * 3.5 - abs(k) * 2
            s += line(f'M{x} {y} L{x} {y + 10}', GOLD, 1.4) + pearl(x, y + 13, 3.6)
        s += gem(64, 84, 10, RUBY, 2.6)
        return s + f
    # 7 新娘首饰全套（丝绒盒）
    b, f = frame_fx(7, 7, '#E3D0FF')
    s = b + shadow(CX, 118, 56, 6)
    s += vol(path('M10 14 L118 14 L112 54 L16 54Z'), VELVET, sw=4.2, inner=paisley(40, 34, .7, -30, GOLD) + paisley(88, 34, .7, 30, GOLD) + f'<rect x="10" y="14" width="108" height="40" fill="#2A1A4A" opacity=".2"/>')
    s += vol(path('M6 58 L122 58 L116 116 L12 116Z'), '#5C2F9E', sw=4.5, inner=zari('M10 64 L118 64', GOLD, 2.4))
    s += vol(path('M16 64 L112 64 L108 108 L20 108Z'), '#8A5AD8', sw=2.4, kind='rad', rim=False)
    s += vol(path('M30 70 Q64 106 98 70 L102 76 Q64 116 26 76Z'), GOLD, 'metal', sw=3.4)
    for k in range(7):
        u = k / 6; x = 30 + 68 * u; y = 74 + math.sin(u * math.pi) * 26
        s += gem(x, y, 3.8, [RUBY, EMER][k % 2], 1.4)
    s += gem(64, 96, 7, RUBY, 2)
    for cx in (22, 106):
        s += vol(path(f'M{cx} 72 Q{cx - 9} 76 {cx - 9} 92 L{cx + 9} 92 Q{cx + 9} 76 {cx} 72Z'), GOLD, 'metal', sw=2.6) + pearl(cx, 96, 3)
    s += vol(circ(64, 34, 11), GOLD, 'metal', sw=3) + gem(64, 34, 6, RUBY, 1.8) + line('M64 22 L64 16', GOLD, 2)
    s += pearl(54, 46, 3) + pearl(64, 48, 3) + pearl(74, 46, 3)
    return s + f


# ═══════════════════════════════ rasoi 宴席
STEEL, BANANA, DAL = '#C9D3E0', '#3E9A3A', '#F5B82E'


def steam(x, y, s=1, op=.6):
    return ''.join(f'<path d="M{x + k * 10 * s} {y} Q{x + k * 10 * s - 6 * s} {y - 10 * s} {x + k * 10 * s} {y - 18 * s} Q{x + k * 10 * s + 6 * s} {y - 26 * s} {x + k * 10 * s} {y - 34 * s}" '
                   f'fill="none" stroke="#fff" stroke-width="{4 * s}" stroke-linecap="round" opacity="{op}"/>' for k in (-1, 0, 1))


def katori(cx, cy, r, food, sw=3.2, garnish=None):
    o = vol(path(f'M{cx - r} {cy} Q{cx - r * .9} {cy + r * .8} {cx} {cy + r * .85} Q{cx + r * .9} {cy + r * .8} {cx + r} {cy}Z'), STEEL, 'metal', sw=sw)
    o += vol(ell(cx, cy, r, r * .28), food, 'rad', sw=sw * .8, rim=False)
    if garnish:
        o += ''.join(f'<circle cx="{cx + dx * r:.1f}" cy="{cy + dy * r * .2:.1f}" r="{r * .09:.1f}" fill="{garnish}"/>' for dx, dy in [(-.4, 0), (.1, -.3), (.35, .2), (-.1, .4)])
    return o


def rasoi(t):
    if t == 1:  # 米袋
        s = shadow(CX, 114, 40, 7)
        s += vol(path('M30 50 Q26 80 28 108 Q64 116 100 108 Q102 80 98 50 Q64 40 30 50Z'), '#D9B98A', sw=4.5, tex='nz', inner=line('M34 70 Q64 78 94 70', drk('#D9B98A', .3), 1.6, .7) + f'<rect x="44" y="72" width="40" height="22" rx="4" fill="{COPPER}" opacity=".7"/>' + leaf(52, 83, 14, 5, -10, GREEN, 1.4, False) + leaf(76, 83, 14, 5, 190, GREEN, 1.4, False))
        s += vol(path('M30 50 Q40 34 64 34 Q88 34 98 50 Q64 60 30 50Z'), '#FFF8EC', sw=4)
        rnd = random.Random(2)
        for _ in range(22):
            x, y = rnd.uniform(40, 88), rnd.uniform(40, 50)
            s += f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="2.6" ry="1.2" fill="#fff" stroke="#C9B89A" stroke-width=".6" transform="rotate({rnd.randint(0, 180)} {x:.1f} {y:.1f})"/>'
        s += line('M36 52 Q64 64 92 52', '#8A5A2A', 3) + vol(path('M60 56 L68 56 L66 66 L62 66Z'), RED, sw=2)
        for x, y in [(104, 112), (110, 108), (20, 110)]:
            s += f'<ellipse cx="{x}" cy="{y}" rx="2.8" ry="1.3" fill="#fff" stroke="{INK}" stroke-width=".8"/>'
        return s + hl(40, 64, 4, 10, .35, 10)
    if t == 2:  # dal
        s = shadow(CX, 110, 44, 7) + katori(64, 70, 44, DAL, 4.5, '#3E9A3A')
        s += f'<path d="M38 70 Q50 66 60 72 Q72 76 86 68" fill="none" stroke="#FFE08A" stroke-width="2.4"/>' + f'<circle cx="54" cy="70" r="3" fill="{RED}" stroke="{INK}" stroke-width="1"/>'
        return s + steam(64, 56, .9)
    if t == 3:  # roti 篮
        s = shadow(CX, 114, 46, 7)
        s += vol(path('M14 60 L114 60 L102 108 Q64 116 26 108Z'), '#C8913E', sw=4.5, inner=''.join(line(f'M{x} 60 L{x + 6} 110', drk('#C8913E', .35), 1.4, .7) for x in range(18, 112, 8)) + ''.join(line(f'M16 {y} L112 {y}', lit('#C8913E', .3), 1.4, .6) for y in range(70, 108, 9)))
        s += vol(path('M20 62 L56 40 L108 62 L64 76Z'), '#FFF4DC', sw=3.4, inner=pattern_def('check', '#FFF4DC', '#E23B4E', 8)[1] and line('M30 60 L92 60', RED, 3))
        for k, (x, y, rot) in enumerate([(46, 50, -18), (68, 44, 8), (88, 52, 24)]):
            s += vol(ell(x, y, 22, 9, rot), '#F2C27A', 'rad', sw=3.4, inner=''.join(f'<circle cx="{x + dx}" cy="{y + dy}" r="2.2" fill="#B5702E" opacity=".7"/>' for dx, dy in [(-8, -2), (4, 2), (10, -3), (-2, 3)]))
        s += vol(rect(10, 56, 108, 8, 4), drk('#C8913E', .1), sw=4)
        return s
    if t == 4:  # paneer
        s = shadow(CX, 112, 46, 7)
        s += vol(path('M16 64 L112 64 Q108 104 64 108 Q20 104 16 64Z'), COPPER, 'metal', sw=4.5, inner=zari('M22 80 Q64 92 106 80', '#FFE0B0', 1.4))
        s += vol(ell(64, 64, 48, 12), '#E8622A', 'rad', sw=4)
        for (x, y) in [(46, 62), (64, 58), (82, 63), (56, 68), (74, 69)]:
            s += vol(rect(x - 7, y - 6, 14, 11, 2.4, -8), '#FFF6E4', sw=2.4) + f'<rect x="{x - 6}" y="{y - 6}" width="5" height="3" fill="#D9792E" opacity=".6"/>'
        s += leaf(36, 60, 9, 3.5, -20, BANANA, 1.2, False) + leaf(90, 58, 9, 3.5, 200, BANANA, 1.2, False) + leaf(66, 52, 8, 3.2, -80, BANANA, 1.2, False)
        for x in (12, 116):
            s += vol(ell(x, 70, 6, 4), COPPER, 'metal', sw=2.6)
        return s + steam(64, 46, .75, .5)
    if t == 5:  # biryani 锅
        s = shadow(CX, 116, 46, 7)
        s += vol(path('M22 52 Q10 84 30 106 Q64 120 98 106 Q118 84 106 52Z'), COPPER, 'metal', sw=4.5, inner=zari('M18 74 Q64 88 110 74', GOLD, 2.4) + paisley(44, 94, .55, -20, '#FFE0B0') + paisley(84, 94, .55, 20, '#FFE0B0'))
        s += vol(path('M18 52 Q64 30 110 52 Q64 62 18 52Z'), '#E8C27A', sw=4, tex='nz')
        s += vol(path('M24 50 Q64 18 104 50 Q64 56 24 50Z'), COPPER, 'metal', sw=4)
        s += vol(ell(64, 30, 9, 5), GOLD, 'metal', sw=2.6) + vol(rect(60, 20, 8, 8, 3), GOLD, 'metal', sw=2.4)
        return s + steam(64, 16, .7, .55)
    if t == 6:  # 宴席 thali（芭蕉叶上）
        b, f = frame_fx(6, 7, '#FFE6A0')
        s = b + shadow(CX, 114, 56, 8)
        s += vol(path('M2 70 Q30 30 96 34 Q128 40 124 84 Q96 116 30 106 Q2 98 2 70Z'), BANANA, sw=4, inner=''.join(line(f'M{8 + k * 14} {90 - k * 3} L{30 + k * 13} {40 + k}', lit(BANANA, .3), 1.4, .7) for k in range(7)))
        s += vol(ell(64, 76, 50, 26), STEEL, 'metal', sw=4.2) + f'<ellipse cx="64" cy="76" rx="42" ry="20" fill="{lit(STEEL, .35)}"/>'
        s += katori(40, 66, 13, DAL, 2.4) + katori(64, 60, 13, '#E8622A', 2.4) + katori(88, 66, 13, '#F7F2E6', 2.4, BANANA)
        s += vol(ell(52, 88, 16, 8), '#FFF8EC', 'rad', sw=2.4) + vol(ell(82, 88, 14, 7), '#F2C27A', 'rad', sw=2.4)
        s += f'<circle cx="52" cy="86" r="2" fill="{ORANGE}"/>' + laddu(104, 88, 6, 3, ORANGE, 2)
        return s + steam(64, 44, .5, .45) + f
    # 7 婚宴长桌
    b, f = frame_fx(7, 7, '#FFE6A0')
    s = shadow(CX, 120, 60, 6) + '<g transform="translate(64 76) scale(1.0 1.12) translate(-64 -66)">'
    s += vol(path('M4 70 L124 70 L120 104 L8 104Z'), '#FFF6E6', sw=4.2, inner=''.join(line(f'M{x} 72 Q{x + 3} 88 {x} 104', '#E8D8C0', 1.6, .8) for x in range(16, 120, 14)) + zari('M6 96 L122 96', GOLD, 3))
    s += vol(path('M2 62 L126 62 L124 72 L4 72Z'), RED, sw=3.6, inner=zari('M4 67 L124 67', GOLD, 1.4))
    for x in (14, 114):
        s += vol(rect(x - 3, 104, 6, 12, 2), WOOD, sw=2.4)
    s += vol(path('M10 60 Q10 44 26 44 Q42 44 42 60Z'), COPPER, 'metal', sw=3) + vol(ell(26, 44, 4, 2.5), GOLD, 'metal', sw=1.6)
    s += katori(54, 54, 11, DAL, 2.2) + katori(78, 54, 11, '#E8622A', 2.2)
    s += vol(ell(104, 58, 16, 5), STEEL, 'metal', sw=2.4) + laddu(98, 50, 6, 1, ORANGE, 2) + laddu(110, 50, 6, 2, ORANGE, 2) + laddu(104, 42, 6, 3, '#FFB347', 2)
    s += vol(path('M62 32 L66 32 L68 50 L60 50Z'), GOLD, 'metal', sw=2) + rose(64, 28, 7, RED, 2) + rose(57, 34, 5, PINK, 1.6) + rose(71, 34, 5, PINK, 1.6)
    s += steam(26, 34, .45, .5) + steam(66, 44, .35, .4) + '</g>'
    return b + s + f


# ═══════════════════════════════ coin / bolt
def coin_face(cx, cy, r, c=GOLD, sw=4):
    o = vol(ell(cx, cy + r * .14, r, r * .98), drk(c, .25), 'flat', sw=sw, rim=False, edge=False)
    o += vol(circ(cx, cy, r), c, 'metal', sw=sw, inner=f'<circle cx="{cx}" cy="{cy}" r="{r * .72}" fill="none" stroke="{drk(c, .35)}" stroke-width="{r * .07:.1f}"/>' +
             ''.join(f'<ellipse cx="{cx + math.cos(k * math.pi / 3) * r * .3:.1f}" cy="{cy + math.sin(k * math.pi / 3) * r * .3:.1f}" rx="{r * .2:.1f}" ry="{r * .1:.1f}" fill="{lit(c, .5)}" stroke="{drk(c, .3)}" stroke-width="1" transform="rotate({k * 60} {cx + math.cos(k * math.pi / 3) * r * .3:.1f} {cy + math.sin(k * math.pi / 3) * r * .3:.1f})"/>' for k in range(6)) +
             f'<circle cx="{cx}" cy="{cy}" r="{r * .12:.1f}" fill="{drk(c, .3)}"/>')
    return o + streak(cx - r * .7, cy - r * .5, r * .9, r * .16, .55, -45)


def coin(t):
    if t == 1:
        return shadow(CX, 108, 34, 6) + coin_face(64, 64, 34, '#E08A4A') + sparkle(96, 34, 6)
    if t == 2:
        s = shadow(CX, 110, 42, 7)
        for k in range(4):
            s += vol(ell(52, 100 - k * 10, 30, 10), GOLD, 'metal', sw=3.6, inner=''.join(line(f'M{x} {96 - k * 10} L{x} {106 - k * 10}', drk(GOLD, .35), 1.2) for x in range(26, 80, 6)))
        return s + coin_face(84, 58, 26) + sparkle(30, 36, 6)
    if t == 3:  # 钱袋 potli
        s = shadow(CX, 114, 44, 7)
        s += vol(path('M44 40 Q14 60 18 92 Q24 114 64 114 Q104 114 110 92 Q114 60 84 40Z'), '#C8102E', 'rad', sw=4.5,
                 inner=paisley(46, 84, .9, -20, GOLD) + paisley(84, 86, .9, 20, GOLD) + zari('M24 100 Q64 112 104 100', GOLD, 2.4))
        s += vol(path('M44 40 Q64 48 84 40 L92 26 Q64 34 36 26Z'), '#E23B4E', sw=3.6) + zari('M42 40 Q64 50 86 40', GOLD, 3.4)
        s += coin_face(52, 24, 12, GOLD, 2.6) + coin_face(72, 20, 13, GOLD, 2.6) + coin_face(62, 30, 10, GOLD, 2.4)
        return s + hl(36, 60, 6, 12, .35, 20) + sparkle(100, 30, 6)
    b, f = frame_fx(4, 4)
    s = b + shadow(CX, 116, 46, 7)
    s += vol(path('M34 44 Q8 64 14 92 Q22 116 64 116 Q106 116 114 92 Q120 64 94 44Z'), BRASS, 'metal', sw=4.5, inner=zari('M16 74 Q64 90 112 74', '#FFF3B0', 1.6) + paisley(42, 96, .7, -20, drk(BRASS, .45)) + paisley(86, 96, .7, 20, drk(BRASS, .45)))
    s += vol(ell(64, 44, 32, 9), drk(BRASS, .2), 'metal', sw=4)
    for (x, y, r) in [(44, 36, 12), (64, 30, 13), (84, 36, 12), (54, 20, 11), (74, 18, 11), (64, 8, 9)]:
        s += coin_face(x, y, r, GOLD, 2.6)
    return s + f


BOLT = 'M72 10 L34 70 L60 70 L50 118 L96 50 L68 50 L80 10Z'


def bolt_shape(sc=1, dx=0, dy=0):
    return f'<path d="{BOLT}" transform="translate({dx} {dy}) translate(64 64) scale({sc}) translate(-64 -64)"/>'


def boltc(t):
    if t == 1:
        return shadow(CX, 116, 26, 5) + glow(64, 64, 50, '#FFE45C', .5) + vol(bolt_shape(), '#FFD23C', sw=4.5) + sparkle(98, 30, 6) + sparkle(26, 92, 4)
    if t == 2:
        s = shadow(CX, 114, 36, 6)
        s += vol(rect(50, 16, 28, 12, 3), SILVER, 'metal', sw=3.4)
        s += vol(rect(30, 24, 68, 88, 14), '#3FA9F5', sw=4.5, inner='<rect x="64" y="24" width="40" height="90" fill="#1D2B53" opacity=".15"/>' + f'<rect x="30" y="80" width="68" height="32" fill="#5BBA47"/>' + streak(36, 32, 8, 70, .45, 0))
        s += vol(bolt_shape(.5, 0, 2), '#FFD23C', sw=3.4)
        return s
    b, f = frame_fx(3, 3, '#BFE8FF')
    s = b + shadow(CX, 118, 44, 7)
    s += vol(rect(36, 8, 56, 14, 4), GOLD, 'metal', sw=3.6)
    s += vol(path('M24 22 L104 22 Q118 22 118 40 L118 100 Q118 116 102 116 L26 116 Q10 116 10 100 L10 40 Q10 22 24 22Z'), '#7FD1F2', sw=4.5, op=.95,
             inner=glow(64, 70, 50, '#FFF6A0', .7) + f'<rect x="10" y="82" width="110" height="36" fill="#3FA9F5" opacity=".6"/>')
    s += vol(bolt_shape(.68, 0, 6), '#FFD23C', sw=3.8)
    s += streak(16, 30, 9, 70, .55, 0) + line('M18 52 L110 52', '#fff', 1.4, .5)
    return s + f


DRAW = {'phool': phool, 'mithai': mithai, 'roshni': roshni, 'kapda': kapda, 'mehendi': mehendi, 'baaja': baaja, 'gehna': gehna, 'rasoi': rasoi, 'coin': coin, 'bolt': boltc}


def build(out):
    for ch, n in CHAINS.items():
        for t in range(1, n + 1):
            out.save('main', f'{ch}_{t}', S, S, DRAW[ch](t))
