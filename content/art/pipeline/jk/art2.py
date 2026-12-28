"""100 关改版新增的美术（被 art.py 末尾 exec，共用 save/hi/star/sparkle/shade/sweet 等）。

- kancha_mon / jod_mon：小怪、Boss、陷阱、道具、Boss 预告图标。不进首次加载，进菜单后后台下载。
- kancha_ch2 / jod_ch2：第二章（51 关起）的砖块、弹珠、盘子。
- *_bg：每 25 关换一张背景。
画法：每个身体用 vol()（左上亮、右下偏紫的三段体积 + 粗描边 + 反光边），五官大、表情夸张，缩小也认得出。
"""
_D = []


def _mix(a, b, k):
    a, b = (h.lstrip('#') if len(h) == 7 else ''.join(c * 2 for c in h.lstrip('#')) for h in (a, b))
    return '#' + ''.join('%02x' % int(int(a[i:i + 2], 16) * (1 - k) + int(b[i:i + 2], 16) * k) for i in (0, 2, 4))


def _id():
    _D.append('')
    return f'v{len(_D)}'


def vol(shape, col, sw=5, rim=True):
    """给一个形状（不带 fill 的 SVG 标签开头，如 '<path d="..."'）上体积。"""
    i = _id()
    _D.append(f'<radialGradient id="{i}" cx=".34" cy=".26" r=".85"><stop offset="0" stop-color="{_mix(col, "#fff6c8", .55)}"/><stop offset=".38" stop-color="{col}"/><stop offset="1" stop-color="{_mix(col, "#33124e", .52)}"/></radialGradient>'
              f'<clipPath id="c{i}">{shape}/></clipPath>')
    s = f'{shape} fill="url(#{i})" stroke="{INK}" stroke-width="{sw}" stroke-linejoin="round"/>'
    if rim:
        s += f'<g clip-path="url(#c{i})">{shape} fill="none" stroke="#ffd9a0" stroke-width="{sw + 4}" opacity=".28" transform="translate(-2.5 -3)"/></g>'
        s += f'{shape} fill="none" stroke="{INK}" stroke-width="{sw}" stroke-linejoin="round"/>'
    return s


def C(x, y, r, col, sw=5, rim=True): return vol(f'<circle cx="{x}" cy="{y}" r="{r}"', col, sw, rim)
def E(x, y, a, b, col, sw=5, rot=0): return vol(f'<ellipse cx="{x}" cy="{y}" rx="{a}" ry="{b}" transform="rotate({rot} {x} {y})"', col, sw)
def P(d, col, sw=5, rim=True): return vol(f'<path d="{d}"', col, sw, rim)
def R(x, y, w, h, r, col, sw=5): return vol(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}"', col, sw)
def L(d, w=4, col=INK): return f'<path d="{d}" stroke="{col}" stroke-width="{w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
def limb(d, col, w): return L(d, w + 6) + L(d, w, col)
def sh(x, y, a, b): return f'<ellipse cx="{x}" cy="{y}" rx="{a}" ry="{b}" fill="{INK}" opacity=".3"/>'


def eyes(x, y, gap, r, look=(0, .2), mad=False, iris='#3a1d10', lid=None):
    s = ''
    for k in (-1, 1):
        ex = x + k * gap
        s += f'<ellipse cx="{ex}" cy="{y}" rx="{r}" ry="{r * 1.12:.1f}" fill="{"#ffe27a" if mad else "#fff"}" stroke="{INK}" stroke-width="{max(2.2, r * .22):.1f}"/>'
        px, py = ex + look[0] * r * .5, y + look[1] * r * .5
        s += f'<circle cx="{px:.1f}" cy="{py:.1f}" r="{r * .55:.1f}" fill="{"#d01030" if mad else iris}"/><circle cx="{px:.1f}" cy="{py:.1f}" r="{r * .28:.1f}" fill="#12091c"/><circle cx="{px - r * .2:.1f}" cy="{py - r * .25:.1f}" r="{r * .2:.1f}" fill="#fff"/>'
        t = .75 if mad else .3
        s += L(f'M{ex - k * r * 1.15:.1f} {y - r * (1.05 - t * .55):.1f} L{ex + k * r * 1.2:.1f} {y - r * (1.15 + t * .5):.1f}', max(3, r * .42))
    return s


def mouth(x, y, w, mad=False, teeth=True):
    if mad:
        s = f'<path d="M{x - w} {y} Q{x} {y - w * .3} {x + w} {y} Q{x + w * .8} {y + w * .95} {x} {y + w} Q{x - w * .8} {y + w * .95} {x - w} {y}Z" fill="#5a0f28" stroke="{INK}" stroke-width="3.5"/><ellipse cx="{x}" cy="{y + w * .72}" rx="{w * .5}" ry="{w * .2}" fill="#ff6b81"/>'
    else:
        s = f'<path d="M{x - w} {y} Q{x} {y + w * .35} {x + w} {y} Q{x} {y + w * 1.1} {x - w} {y}Z" fill="#5a0f28" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/>'
    if teeth:
        for k in (-1, 1):
            tx = x + k * w * .5
            s += f'<path d="M{tx - w * .17:.1f} {y + (w * .02 if mad else w * .16):.1f} l{w * .34:.1f} 0 l{-w * .17:.1f} {w * .38:.1f}Z" fill="#fffbe8" stroke="{INK}" stroke-width="2"/>'
    return s


def tache(x, y, w, col='#2a1420'):
    return ''.join(f'<path d="M{x} {y} Q{x + k * w * .5} {y - w * .35} {x + k * w} {y - w * .02} Q{x + k * w * 1.25} {y - w * .3} {x + k * w * 1.12} {y - w * .5} Q{x + k * w * 1.5} {y - w * .05} {x + k * w} {y + w * .25} Q{x + k * w * .4} {y + w * .38} {x} {y}Z" fill="{col}" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>' for k in (-1, 1))


def crown(x, y, w, h, gem='#E84A7F'):
    return (P(f'M{x - w} {y} L{x - w * 1.1} {y - h * .75} L{x - w * .5} {y - h * .35} L{x} {y - h} L{x + w * .5} {y - h * .35} L{x + w * 1.1} {y - h * .75} L{x + w} {y}Z', '#FFC93C', 4)
            + ''.join(f'<circle cx="{x + k * w * .6}" cy="{y - h * .2}" r="{w * .13:.1f}" fill="{gem if k else "#38c6d9"}" stroke="{INK}" stroke-width="2"/>' for k in (-1, 0, 1)))


def turban(x, y, w, col, gem='#FFC93C'):
    return (P(f'M{x - w} {y} Q{x - w * 1.15} {y - w * .85} {x - w * .1} {y - w * .95} Q{x + w * 1.15} {y - w * .9} {x + w} {y} Q{x} {y - w * .35} {x - w} {y}Z', col, 4)
            + L(f'M{x - w * .85} {y - w * .3} Q{x - w * .1} {y - w * .75} {x + w * .75} {y - w * .55} M{x - w * .55} {y - w * .7} Q{x + w * .1} {y - w * .8} {x + w * .9} {y - w * .25}', 2.5, _mix(col, '#33124e', .5))
            + P(f'M{x} {y - w * .55} Q{x - w * .28} {y - w * 1.25} {x + w * .06} {y - w * 1.45} Q{x + w * .32} {y - w * 1.15} {x} {y - w * .55}Z', '#fff4dc', 3) + C(x, y - w * .55, w * .15, gem, 2.5, False))


# ═══════════════════════════════ 老鼠（两款都用，衣服不同）
def rat(w, col, mad, dress=''):
    """画在 200×200 里。"""
    s = sh(100, 186, 66, 12) + limb('M150 160 Q196 160 184 110 Q178 92 190 84', '#f0a0a8', 7)
    s += C(52, 58, 30, col) + C(148, 58, 30, col) + C(52, 60, 17, '#f7a8b4', 3, False) + C(148, 60, 17, '#f7a8b4', 3, False)
    s += P('M42 184 Q28 116 100 112 Q172 116 158 184Z', col)
    s += E(100, 160, 34, 26, '#fff0d8', 3)
    s += dress
    s += P('M46 92 Q48 50 100 48 Q152 50 154 92 Q150 126 100 134 Q50 126 46 92Z', col)
    s += E(100, 112, 30, 19, '#fff0d8', 3) + eyes(100, 84, 24, 14, (0, .3), mad)
    s += E(100, 102, 10, 7.5, '#e84a7f', 3)
    s += ''.join(L(f'M{100 + k * 28} {108 + j * 5} L{100 + k * 62} {102 + j * 12}', 2.5) for k in (-1, 1) for j in (0, 1))
    s += f'<rect x="90" y="122" width="9.5" height="{18 if mad else 13}" rx="2" fill="#fffbe8" stroke="{INK}" stroke-width="2.5"/><rect x="100.500" y="122" width="9.5" height="{18 if mad else 13}" rx="2" fill="#fffbe8" stroke="{INK}" stroke-width="2.5"/>'
    s += E(48, 152, 13, 17, col, 4, 25) + E(152, 152, 13, 17, col, 4, -25)
    return s


def put(pack, name, w, h, body):
    save(pack, name, w, h, body, ''.join(_D))
    _D.clear()


def scale(body, k, x=0, y=0): return f'<g transform="translate({x} {y}) scale({k})">{body}</g>'


# ═══════════════════════════════ 预告图标（56）
def icon(name):
    base = C(28, 28, 24, '#5a2f8a', 3.5)
    g = {
        'throw': lambda: R(14, 20, 16, 14, 3, '#F2542D', 2.5) + R(28, 27, 16, 14, 3, '#4f7fff', 2.5) + L('M20 14 L20 8 M36 20 L36 12', 3, '#fff'),
        'junk': lambda: R(14, 16, 28, 24, 4, '#9aa6b8', 3) + L('M18 20 L38 36 M38 20 L18 36', 3),
        'summon': lambda: C(28, 30, 14, '#7bd04a', 3) + eyes(28, 28, 6, 4.5) + L('M20 14 L16 7 M36 14 L40 7', 3),
        'rotate': lambda: P('M28 12 L42 17 Q42 36 28 45 Q14 36 14 17Z', '#FFC93C', 3) + L('M28 16 L28 40', 2.5),
        'shield': lambda: P('M28 12 L42 17 Q42 36 28 45 Q14 36 14 17Z', '#38c6d9', 3) + sparkle(28, 27, 10),
        'teleport': lambda: L('M28 28 m-3 0 a3 3 0 0 1 6 0 a7 7 0 0 1 -14 0 a11 11 0 0 1 22 0 a14 14 0 0 1 -26 6', 4, '#7ff2ff'),
        'wells': lambda: f'<ellipse cx="28" cy="30" rx="16" ry="11" fill="#12091c" stroke="#b08cff" stroke-width="4"/>',
        'heal': lambda: P('M23 13 h10 v10 h10 v10 h-10 v10 h-10 v-10 h-10 v-10 h10Z', '#5BBA47', 3),
        'rage': lambda: P('M28 8 Q44 22 40 34 Q38 46 28 46 Q18 46 16 34 Q16 26 22 22 Q24 28 27 26 Q30 18 28 8Z', '#F2542D', 3),
        'eat': lambda: mouth(28, 20, 15, True),
        'web': lambda: ''.join(L(f'M28 28 L{28 + math.cos(a) * 19:.1f} {28 + math.sin(a) * 19:.1f}', 2, '#fff') for a in [k * math.pi / 4 for k in range(8)]) + ''.join(f'<circle cx="28" cy="28" r="{r}" fill="none" stroke="#fff" stroke-width="2"/>' for r in (7, 13, 18)),
        'rubble': lambda: P('M12 38 L18 22 L28 26 L34 16 L44 30 L42 40Z', '#a9b6c9', 3),
        'rain': lambda: E(28, 20, 15, 9, '#dfeaff', 3) + L('M18 33 L15 42 M28 33 L25 44 M38 33 L35 42', 3.5, '#7FD1F2'),
        'bolt': lambda: P('M32 8 L16 30 L26 30 L22 48 L41 24 L30 24Z', '#FFE14D', 3),
        'wind': lambda: L('M10 22 H34 Q42 22 40 15 Q36 10 32 15 M10 30 H42 M10 38 H30 Q38 38 36 44', 3.5, '#dff7ff'),
    }[name]()
    return base + g


# ═══════════════════════════════════════ KANCHA
K = 'kancha_mon'


def m_walker():  # 发条铁皮甲虫
    s = sh(48, 88, 34, 6) + limb('M20 74 L14 86 M76 74 L82 86 M34 78 L32 89 M62 78 L64 89', '#6a5470', 4)
    s += limb('M76 40 L88 34', '#d49a1a', 4) + C(90, 26, 7, '#FFC93C', 3) + C(90, 41, 7, '#FFC93C', 3)
    s += P('M10 62 Q8 14 48 12 Q88 14 86 62 Q84 82 48 82 Q12 82 10 62Z', '#ff8a2c')
    s += L('M48 13 V44', 3) + ''.join(C(x, y, 5, '#ffe27a', 2, False) for x, y in [(28, 24), (68, 24), (20, 40), (76, 44)])
    s += E(48, 48, 27, 17, '#ffe9c4', 3) + eyes(48, 45, 12, 9.5, (.4, .2)) + hi(30, 20, 11, 4)
    return s + limb('M36 14 Q30 4 22 5 M60 14 Q66 4 74 5', '#6a5470', 2)


def m_shield():  # 顶锅盖的陶壶小胖：盖子挡在脚下
    s = P('M14 58 Q8 18 48 14 Q88 18 82 58 Q78 76 48 76 Q18 76 14 58Z', '#4bb36a')
    s += R(28, 6, 40, 13, 6, '#3a9058', 4) + L('M20 34 Q48 26 76 34', 3, '#ffe27a') + eyes(48, 44, 14, 10, (0, .5)) + hi(26, 26, 9, 4)
    s += limb('M12 60 Q2 68 10 78 M84 60 Q94 68 86 78', '#4bb36a', 6)
    s += P('M4 78 Q48 58 92 78 Q92 92 48 93 Q4 92 4 78Z', '#c9d6e8') + E(48, 72, 9, 6, '#FFC93C', 3)
    return s + ''.join(f'<circle cx="{x}" cy="83" r="2.6" fill="{INK}"/>' for x in (18, 34, 62, 78))


def jelly(col, r, two):
    s = sh(48, 88, r * .9, 6) + P(f'M{48 - r} 84 Q{48 - r - 4} {84 - r * 1.8} 48 {84 - r * 1.9} Q{48 + r + 4} {84 - r * 1.8} {48 + r} 84 Q{48 + r * .7} 92 {48 + r * .45} 84 Q{48 + r * .2} 92 48 86 Q{48 - r * .2} 92 {48 - r * .45} 84 Q{48 - r * .7} 92 {48 - r} 84Z', col)
    if two:
        s += ''.join(f'<circle cx="{x}" cy="68" r="9" fill="{c}" opacity=".75" stroke="{INK}" stroke-width="2"/>' + hi(x - 3, 65, 3, 2, .8) for x, c in [(30, '#7ff2ff'), (66, '#ffe27a')])
        s += L('M48 14 Q44 26 50 34 Q45 40 48 46', 3, '#8a1c5a')
    return s


def m_splitter(): return jelly('#ff6fae', 38, True) + eyes(48, 46, 15, 10.5) + mouth(48, 60, 8, False, False) + hi(28, 26, 10, 5, .6)
def m_splitlet(): return jelly('#ff8fc4', 27, False) + eyes(48, 58, 11, 9) + mouth(48, 70, 6, False, False) + hi(34, 44, 7, 4, .6)


def m_healer():  # 姜茶壶大夫
    s = sh(48, 88, 32, 6) + limb('M82 40 Q98 46 82 66', '#d49a1a', 5) + P('M20 50 Q6 46 4 30 L14 28 Q16 38 26 40Z', '#FFC93C', 4)
    s += P('M16 60 Q14 26 48 26 Q82 26 80 60 Q78 84 48 84 Q18 84 16 60Z', '#FFC93C') + E(48, 27, 24, 7, '#e0a020', 4) + C(48, 17, 6, '#e84a4a', 3)
    s += eyes(48, 48, 13, 10) + mouth(48, 60, 7, False, False)
    s += P('M42 66 h12 v6 h7 v9 h-7 v6 h-12 v-6 h-7 v-9 h7Z', '#fff', 2.5, False) + f'<path d="M45 70 h6 v5 h5 v4 h-5 v5 h-6 v-5 h-5 v-4 h5Z" fill="#e8304e"/>'
    return s + L('M6 22 Q2 14 8 8 M15 20 Q12 12 18 6', 3, '#fff') + hi(28, 38, 8, 4, .6)


def m_hopper():  # 青蛙
    s = sh(48, 89, 38, 5) + E(16, 74, 13, 14, '#3f9e3a', 4, 20) + E(80, 74, 13, 14, '#3f9e3a', 4, -20)
    s += P('M10 58 Q12 28 48 26 Q84 28 86 58 Q84 86 48 86 Q12 86 10 58Z', '#6fcf3f') + E(48, 72, 27, 13, '#eaffc4', 3)
    s += C(28, 24, 17, '#6fcf3f', 4) + C(68, 24, 17, '#6fcf3f', 4) + eyes(48, 23, 20, 11, (0, .7))
    s += L('M22 52 Q48 70 74 52', 4) + ''.join(f'<circle cx="{x}" cy="{y}" r="3.500" fill="#3f9e3a"/>' for x, y in [(42, 40), (52, 36), (56, 44)])
    return s + E(14, 88, 11, 5, '#6fcf3f', 3) + E(82, 88, 11, 5, '#6fcf3f', 3)


def m_spawner():  # 下砖头的母鸡
    s = sh(48, 90, 32, 5) + P('M70 46 Q98 26 92 58 Q88 76 68 74Z', '#c84a2a', 4)
    s += P('M12 56 Q12 34 34 32 Q50 30 58 44 Q82 44 82 66 Q80 86 48 86 Q14 86 12 56Z', '#fff3dc')
    s += P('M22 18 Q16 6 27 9 Q30 0 37 9 Q48 6 42 20Z', '#e8304e', 3) + C(33, 30, 18, '#fff3dc', 4)
    s += P('M45 60 Q70 50 72 66 Q64 78 48 74Z', '#e8c89a', 3) + eyes(32, 28, 8, 7) + P('M26 35 L40 35 L33 46Z', '#ffa21c', 3) + E(33, 50, 4, 6, '#e8304e', 2.5)
    return s + R(54, 74, 26, 18, 5, '#4f7fff', 3) + hi(60, 78, 5, 2, .5, 0)


def m_ghost():  # 风筝精
    s = P('M12 48 Q14 8 48 8 Q82 8 84 48 L86 84 Q76 76 68 86 Q58 76 48 87 Q38 76 28 86 Q20 76 10 84Z', '#c9b8ff')
    s += f'<g opacity=".8">' + P('M48 12 L62 26 L48 42 L34 26Z', '#ff5e7e', 2.5) + L('M48 12 V42 M34 26 H62', 2) + '</g>'
    return s + eyes(48, 54, 15, 11, (0, -.2), False, '#5a2fb0') + f'<ellipse cx="48" cy="73" rx="7" ry="8" fill="#3a1d5a" stroke="{INK}" stroke-width="3"/>' + hi(26, 26, 8, 5, .7)


for n_, f_ in [('walker', m_walker), ('shield', m_shield), ('splitter', m_splitter), ('splitlet', m_splitlet), ('healer', m_healer), ('hopper', m_hopper), ('spawner', m_spawner), ('ghost', m_ghost)]:
    put(K, f'm_{n_}', 96, 96, f_())

# 陷阱
put(K, 'steel', B, B, R(5, 5, 86, 84, 12, '#8d9bb0') + L('M20 74 L74 20 M20 50 L50 20 M46 76 L76 46', 7, '#dfe8f4')
    + ''.join(C(x, y, 6, '#c9d6e8', 3) for x in (18, 78) for y in (18, 76)))
put(K, 'alarm', B, B, sh(48, 90, 30, 5) + limb('M28 80 L20 90 M68 80 L76 90', '#d49a1a', 5) + C(25, 20, 13, '#FFC93C', 4) + C(71, 20, 13, '#FFC93C', 4) + R(44, 4, 8, 16, 3, '#d49a1a', 3)
    + C(48, 50, 37, '#e8304e') + C(48, 50, 27, '#fff8e6', 3, False) + ''.join(L(f'M{48 + math.cos(a) * 21:.1f} {50 + math.sin(a) * 21:.1f} L{48 + math.cos(a) * 24:.1f} {50 + math.sin(a) * 24:.1f}', 3) for a in [k * math.pi / 6 for k in range(12)]))
put(K, 'well', B, B, ''.join(E(48 + math.cos(a) * 36, 52 + math.sin(a) * 27, 11, 9, ['#8a7a9a', '#a090b0'][k % 2], 3) for k, a in enumerate([i * math.pi / 5 for i in range(10)]))
    + f'<ellipse cx="48" cy="52" rx="29" ry="21" fill="#0c0616" stroke="{INK}" stroke-width="3"/>' + L('M48 52 m-4 0 a4 3 0 0 1 8 0 a9 7 0 0 1 -18 0 a14 10 0 0 1 28 0 a19 14 0 0 1 -36 5', 3, '#9a6cff'))


# 道具（掉落后存进道具栏）
def orb(col, inner):
    i = _id()
    _D.append(f'<radialGradient id="{i}"><stop offset=".55" stop-color="{col}" stop-opacity=".7"/><stop offset="1" stop-color="{col}" stop-opacity="0"/></radialGradient>')
    return f'<circle cx="48" cy="48" r="47" fill="url(#{i})"/>' + C(48, 48, 34, _mix(col, '#2a1450', .55), 4) + inner + hi(32, 28, 9, 4, .55)


FLAME = 'M48 18 Q72 40 68 58 Q64 76 48 76 Q32 76 28 58 Q28 46 37 40 Q40 50 46 46 Q52 34 48 18Z'
put(K, 'fire', B, B, orb('#ff8a2c', P(FLAME, '#ff6a1c', 3.5) + f'<path d="M48 44 Q60 56 56 66 Q52 72 48 72 Q40 72 39 64 Q42 58 46 58 Q50 52 48 44Z" fill="#ffe14d"/>'))
put(K, 'pierce', B, B, orb('#7bf2a8', L('M22 74 L46 50', 7, '#fff') + P('M76 20 L70 50 L60 44 L40 64 L32 56 L52 36 L46 26Z', '#38d98a', 3.5) + L('M20 60 L30 50 M36 76 L46 66', 4, '#c8ffe0')))
put(K, 'freeze', B, B, orb('#7FD1F2', ''.join(L(f'M48 48 L{48 + math.cos(a) * 26:.1f} {48 + math.sin(a) * 26:.1f} M{48 + math.cos(a) * 16:.1f} {48 + math.sin(a) * 16:.1f} L{48 + math.cos(a + .42) * 25:.1f} {48 + math.sin(a + .42) * 25:.1f} M{48 + math.cos(a) * 16:.1f} {48 + math.sin(a) * 16:.1f} L{48 + math.cos(a - .42) * 25:.1f} {48 + math.sin(a - .42) * 25:.1f}', 4.5, '#eaffff') for a in [k * math.pi / 3 + .52 for k in range(6)])))
put(K, 'blast', B, B, orb('#ff5e7e', C(46, 54, 21, '#3a2f52', 3.5) + R(40, 28, 13, 10, 3, '#d49a1a', 3) + L('M47 28 Q52 16 64 20', 4, '#ffe9c4') + sparkle(67, 20, 13, '#FFE14D') + hi(38, 46, 6, 4, .7)))
put(K, 'cross', B, B, orb('#FFE14D', L('M48 20 L42 36 L54 44 L44 60 L48 76', 10) + L('M20 48 L36 42 L44 54 L60 44 L76 48', 10) + L('M48 20 L42 36 L54 44 L44 60 L48 76', 5, '#FFE14D') + L('M20 48 L36 42 L44 54 L60 44 L76 48', 5, '#FFE14D')))


def b_lattu(mad):  # 陀螺大王
    s = sh(100, 190, 26, 7) + P('M88 150 L112 150 L103 194 L97 194Z', '#c9d6e8', 4)
    s += P('M16 88 Q20 50 100 48 Q180 50 184 88 Q170 142 100 162 Q30 142 16 88Z', '#e8304e')
    s += f'<path d="M17 92 Q100 122 183 92 Q180 104 172 114 Q100 142 28 114 Q20 104 17 92Z" fill="#FFC93C" stroke="{INK}" stroke-width="3"/><path d="M46 131 Q100 150 154 131 Q144 142 128 150 Q100 158 72 150 Q56 142 46 131Z" fill="#38c6d9" stroke="{INK}" stroke-width="3"/>'
    s += ''.join(f'<path d="M{x} {y} l7 -8 l7 8 l-7 8Z" fill="#c8102e" stroke="{INK}" stroke-width="1.500"/>' for x, y in [(32, 108), (64, 118), (122, 118), (154, 108)])
    s += eyes(100, 78, 28, 17, (0, .2), mad) + tache(100, 106, 34) + (mouth(100, 116, 14, True) if mad else '') + crown(100, 52, 32, 44)
    return s + hi(48, 66, 22, 7, .55) + L('M4 70 Q-2 90 8 110 M196 70 Q202 90 192 110', 4, '#fff')


def b_matka(mad):  # 陶罐巨怪
    s = sh(100, 190, 62, 9) + limb('M34 104 Q4 116 14 156', '#b85a2c', 16) + limb('M166 104 Q196 116 186 156', '#b85a2c', 16) + C(14, 160, 15, '#c8683a', 4) + C(186, 160, 15, '#c8683a', 4)
    s += P('M26 122 Q22 58 100 54 Q178 58 174 122 Q168 188 100 190 Q32 188 26 122Z', '#d0703c') + E(100, 56, 52, 15, '#8a3a1c') + f'<ellipse cx="100" cy="55" rx="40" ry="9" fill="#2a0f1c"/>'
    s += L('M36 90 Q100 74 164 90', 4, '#fff4dc') + ''.join(f'<path d="M{x} {y} l8 -11 l8 11Z" fill="#fff4dc"/>' for x, y in [(44, 84), (72, 80), (112, 80), (140, 84)])
    s += L('M138 60 L128 84 L142 98 L134 114', 4) + eyes(100, 114, 30, 18, (0, .3), mad) + mouth(100, 142, 30, mad)
    return s + C(80, 42, 12, '#7bd04a', 3.5) + C(112, 36, 14, '#ff6fae', 3.5) + eyes(112, 35, 5, 4) + eyes(80, 42, 4.5, 3.6) + hi(56, 100, 9, 20, .4, 15)


def b_dhaal(mad):  # 摔跤手
    sk = '#c98a5a'
    s = sh(100, 190, 58, 9) + limb('M44 118 Q8 122 16 86', sk, 24) + limb('M156 118 Q192 122 184 86', sk, 24) + C(16, 78, 18, sk, 4) + C(184, 78, 18, sk, 4)
    s += R(58, 160, 32, 30, 10, sk, 4) + R(110, 160, 32, 30, 10, sk, 4)
    s += P('M42 112 Q50 92 100 92 Q150 92 158 112 Q160 150 136 172 L64 172 Q40 150 42 112Z', sk) + P('M56 146 L144 146 L134 176 Q100 188 66 176Z', '#e8304e', 4) + R(54, 138, 92, 14, 6, '#FFC93C', 4)
    s += L('M70 118 Q84 128 98 118 M102 118 Q116 128 130 118', 3.5, '#7a4530')
    s += P('M58 62 Q58 22 100 20 Q142 22 142 62 Q142 100 100 104 Q58 100 58 62Z', sk) + P('M62 40 Q70 14 100 14 Q130 14 138 40 Q100 26 62 40Z', '#2a1420', 3) + C(100, 10, 10, '#2a1420', 3)
    s += eyes(100, 56, 19, 12, (0, .2), mad) + tache(100, 78, 28) + (mouth(100, 86, 11, True) if mad else '')
    return s + hi(74, 36, 8, 4, .4) + L('M8 68 L24 72 M176 72 L192 68', 5, '#FFC93C')


def b_chuha(mad):  # 鼠老板
    return rat(200, '#8f86b8', mad, P('M44 184 Q38 134 78 124 L100 160 L122 124 Q162 134 156 184Z', '#1FA398', 4) + ''.join(C(100, y, 4, '#FFC93C', 2, False) for y in (166, 178))) + turban(100, 58, 44, '#e84a7f') + C(166, 168, 22, '#d49a1a', 4) + f'<text x="166" y="178" font-family="Baloo 2" font-weight="800" font-size="28" text-anchor="middle" fill="#fff4dc" stroke="{INK}" stroke-width="4" paint-order="stroke">₹</text>'


def b_raddi(mad):  # 废品巨人 300
    s = sh(150, 286, 104, 12) + limb('M62 150 Q10 160 26 222', '#7a8aa0', 22) + limb('M238 150 Q290 160 274 222', '#7a8aa0', 22)
    for x in (26, 274):
        s += C(x, 230, 30, '#3a3348') + C(x, 230, 13, '#c9d6e8', 4)
    s += R(82, 240, 46, 46, 10, '#6a5470') + R(172, 240, 46, 46, 10, '#6a5470')
    s += P('M56 150 Q60 126 150 124 Q240 126 244 150 L232 248 Q150 266 68 248Z', '#c8683a') + R(76, 156, 62, 44, 6, '#4f9fd0', 4) + R(146, 150, 72, 32, 6, '#FFC93C', 4) + R(152, 190, 58, 44, 6, '#7bb04a', 4) + R(82, 208, 60, 30, 6, '#a9b6c9', 4)
    s += ''.join(f'<circle cx="{x}" cy="{y}" r="4" fill="{INK}"/>' for x, y in [(84, 164), (130, 164), (84, 192), (130, 192), (158, 198), (204, 198), (158, 226), (204, 226), (90, 216), (134, 230)])
    s += L('M160 158 L176 174 M172 158 L188 174 M184 158 L200 174', 4)
    s += R(76, 34, 148, 104, 20, '#8a5230') + R(90, 46, 104, 80, 14, '#1d3040', 4) + C(208, 62, 7, '#FFC93C', 3) + C(208, 84, 7, '#e8304e', 3) + L('M202 104 H214 M202 112 H214 M202 120 H214', 3)
    s += f'<rect x="94" y="50" width="96" height="72" rx="12" fill="{"#ff5a3c" if mad else "#7ff2c8"}" opacity=".35"/>' + eyes(142, 78, 23, 16, (0, .2), mad) + mouth(142, 98, 20, mad)
    s += limb('M130 34 L104 6 M166 34 L196 4', '#c9d6e8', 3) + C(103, 6, 6, '#e8304e', 3) + C(197, 5, 6, '#e8304e', 3)
    return s + P('M54 134 Q30 126 36 108 L72 116Z', '#5BBA47', 4) + P('M246 134 Q272 124 264 106 L228 116Z', '#5BBA47', 4) + hi(98, 42, 18, 4, .5, 0)


def b_jaadugar(mad):  # 游乐场魔术师 300
    sk = '#7fc4a8'
    s = sh(150, 288, 92, 11) + P('M150 118 Q40 140 18 276 Q60 256 86 284 Q118 262 150 286 Q182 262 214 284 Q240 256 282 276 Q260 140 150 118Z', '#6a2fb0')
    s += P('M150 122 Q96 140 92 262 Q150 284 208 262 Q204 140 150 122Z', '#e8304e', 4) + ''.join(C(150, y, 7, '#FFC93C', 3) for y in (188, 214, 240))
    s += ''.join(sparkle(x, y, 9, '#FFE14D') for x, y in [(56, 220), (242, 218), (44, 256), (256, 254), (70, 184), (230, 184)])
    s += limb('M84 176 Q34 176 34 128', '#6a2fb0', 20) + C(34, 118, 17, sk, 4) + limb('M216 176 Q262 170 262 122', '#6a2fb0', 20) + C(262, 112, 17, sk, 4)
    s += limb('M262 112 L280 46', '#3a2030', 6) + C(282, 38, 13, '#7ff2ff', 3.5) + sparkle(282, 38, 24, '#fff', .8)
    s += P('M96 112 Q92 66 150 62 Q208 66 204 112 Q202 160 150 176 Q98 160 96 112Z', sk) + P('M96 104 Q74 92 78 74 Q96 80 102 92Z', sk, 4) + P('M204 104 Q226 92 222 74 Q204 80 198 92Z', sk, 4)
    s += eyes(150, 112, 26, 17, (0, .1), mad) + P('M142 126 Q150 152 158 126Z', _mix(sk, '#33124e', .2), 3) + tache(150, 144, 36, '#f4ecff') + (mouth(150, 150, 14, True) if mad else '') + P('M138 166 L162 166 L150 198Z', '#f4ecff', 3.5)
    s += P('M74 82 Q150 54 226 82 Q230 96 212 94 Q150 72 88 94 Q70 96 74 82Z', '#3a1d6e') + P('M100 74 Q96 24 108 10 Q150 -2 192 10 Q204 24 200 74 Q150 56 100 74Z', '#4a2790') + P('M99 58 Q150 42 201 58 L200 74 Q150 56 100 74Z', '#FFC93C', 3.5) + C(150, 56, 9, '#e8304e', 3)
    return s + sparkle(128, 28, 9, '#FFE14D') + sparkle(176, 34, 7, '#FFE14D') + C(34, 74, 17, '#ff5e7e', 3.5) + hi(28, 68, 5, 3, .8)


for n_, f_, z_ in [('lattu', b_lattu, 200), ('matka', b_matka, 200), ('dhaal', b_dhaal, 200), ('chuha', b_chuha, 200), ('raddi', b_raddi, 300), ('jaadugar', b_jaadugar, 300)]:
    for m_ in (0, 1):
        put(K, f'b_{n_}_{m_}', z_, z_, f_(bool(m_)))
put(K, 'guard', 200, 44, P('M4 30 Q100 -14 196 30 L188 40 Q100 6 12 40Z', '#c9d6e8') + C(100, 14, 9, '#FFC93C', 3) + ''.join(C(x, y, 4, '#FFC93C', 2, False) for x, y in [(40, 23), (70, 16), (130, 16), (160, 23)]))
for n_ in ('throw', 'junk', 'summon', 'rotate', 'shield', 'teleport', 'wells', 'heal', 'rage'):
    put(K, f'int_{n_}', 56, 56, icon(n_))

# 第二章：灯笼砖 + 霓虹弹珠
NEON = ['#2fe08a', '#22d3ee', '#5b8cff', '#b56cff', '#ff4fa3', '#ff7a3c']
for i, c in enumerate(NEON):
    j = _id()
    _D.append(f'<radialGradient id="{j}" cy=".45"><stop offset="0" stop-color="{_mix(c, "#ffffff", .35)}"/><stop offset=".55" stop-color="{_mix(c, "#1a0f3c", .25)}"/><stop offset="1" stop-color="{_mix(c, "#1a0f3c", .72)}"/></radialGradient>')
    s = (f'<rect x="4" y="8" width="88" height="86" rx="24" fill="#0a0520" opacity=".5"/><rect x="5" y="9" width="86" height="78" rx="26" fill="url(#{j})" stroke="{INK}" stroke-width="5"/>'
         + L('M26 12 Q14 48 26 84 M70 12 Q82 48 70 84 M48 10 V86', 2.5, _mix(c, '#1a0f3c', .55))
         + f'<rect x="11" y="15" width="74" height="66" rx="21" fill="none" stroke="{_mix(c, "#ffffff", .55)}" stroke-width="3"/>' + R(26, 3, 44, 12, 5, '#FFC93C', 3) + R(26, 82, 44, 11, 5, '#d49a1a', 3) + hi(28, 28, 11, 5, .6))
    put('kancha_ch2', f'brick2_{i}', B, B, s)
for i, c in enumerate(NEON):
    put('kancha_ch2', f'marble2_{i}', 40, 40, f'<circle cx="20" cy="20" r="19" fill="{c}" opacity=".35"/>' + C(20, 20, 14.5, c, 2.5) + f'<polygon points="{star(20, 20, 8, 3.6)}" fill="#fff"/>' + hi(14, 13, 4, 2.5, .9))

# ═══════════════════════════════════════ JOD
J = 'jod_mon'


def mat(col='#5a3a6a'):  # 怪站的垫布：一眼看出“这格被占了”
    return f'<rect x="6" y="12" width="138" height="132" rx="30" fill="{INK}" opacity=".35"/>' + R(6, 6, 138, 132, 30, col) + f'<rect x="17" y="17" width="116" height="110" rx="22" fill="none" stroke="#FFC93C" stroke-width="3" stroke-dasharray="3 9" stroke-linecap="round" opacity=".8"/>'


def j_makkhi():
    s = sh(75, 122, 28, 6)
    for k in (-1, 1):
        s += f'<ellipse cx="{75 + k * 36}" cy="50" rx="32" ry="18" transform="rotate({k * -28} {75 + k * 36} 50)" fill="#d8f4ff" opacity=".85" stroke="{INK}" stroke-width="4"/>' + L(f'M{75 + k * 16} 60 L{75 + k * 56} 40 M{75 + k * 18} 60 L{75 + k * 46} 56', 2, '#7fa8c0')
    s += limb('M54 92 L40 108 M96 92 L110 108 M62 100 L56 116 M88 100 L94 116', '#3a3348', 3) + E(75, 84, 25, 30, '#4f6a8a') + L('M53 90 Q75 98 97 90 M57 102 Q75 109 93 102', 4, '#9fe0c8')
    for k in (-1, 1):
        s += C(75 + k * 18, 54, 18, '#e8304e', 4) + f'<circle cx="{75 + k * 16}" cy="57" r="6" fill="#2a0612"/><circle cx="{75 + k * 20 - 3}" cy="48" r="5" fill="#fff" opacity=".9"/>'
    return s + L('M66 74 Q75 82 84 74', 4) + limb('M68 38 Q64 26 56 26 M82 38 Q86 26 94 26', '#3a3348', 2)


def j_chipkali():
    g = '#58c878'
    s = limb('M88 96 Q128 108 120 74 Q116 56 126 48', g, 12) + limb('M52 74 L26 66 M98 74 L120 90 M50 98 L28 114 M94 102 L104 120', g, 9)
    s += ''.join(C(x, y, 6, '#ffb08a', 2.5, False) for x, y in [(24, 65), (26, 116), (106, 122), (122, 92)])
    s += E(74, 88, 27, 32, g) + ''.join(C(x, y, 5, '#ffe14d', 2, False) for x, y in [(74, 84), (64, 98), (84, 100), (74, 112)])
    s += P('M36 46 Q38 20 74 20 Q110 20 112 46 Q108 70 74 72 Q40 70 36 46Z', g) + eyes(74, 38, 23, 14, (.2, .1), False, '#c07a00')
    return s + L('M50 56 Q74 68 98 56', 4) + limb('M74 62 Q76 78 64 84 Q58 86 60 80', '#ff5e7e', 5) + hi(54, 27, 9, 4, .6)


def crow(mad=False, big=False):
    c = '#4a4a78'
    s = sh(75, 126, 36, 6) + limb('M64 110 L60 126 M86 110 L90 126', '#ffa21c', 4)
    s += P('M30 90 Q6 70 18 46 Q30 60 44 62Z', c, 4) + P('M120 90 Q144 70 132 46 Q120 60 106 62Z', c, 4)
    s += P('M34 78 Q34 24 75 24 Q116 24 116 78 Q114 116 75 116 Q36 116 34 78Z', c) + E(75, 96, 24, 18, '#8f8fc4', 3) + L('M64 24 Q58 10 66 8 M75 23 Q74 6 80 6 M86 25 Q92 12 96 14', 5, c)
    return s + eyes(75, 56, 17, 13, (0, .3), mad) + P('M56 70 Q75 60 94 70 L75 98Z', '#ffa21c', 4) + L('M58 73 Q75 80 92 73', 3) + hi(52, 40, 10, 5, .4)


def j_cheenti():
    c = '#d0502c'
    s = sh(75, 120, 50, 6) + limb('M60 88 L44 118 M74 90 L74 120 M88 88 L106 118', '#6a2418', 4)
    s += E(108, 80, 28, 23, c) + C(74, 82, 17, c, 4) + C(42, 70, 27, c) + limb('M32 46 Q22 28 12 32 M48 44 Q50 26 62 26', '#6a2418', 3) + C(11, 32, 5, '#FFC93C', 2.5) + C(63, 26, 5, '#FFC93C', 2.5)
    s += eyes(40, 66, 11, 9.5, (-.3, .1)) + mouth(40, 80, 9)
    return s + R(84, 32, 40, 26, 6, '#fff3d6', 4) + L('M88 40 H120', 3, '#ffb0c8') + hi(98, 68, 9, 5, .5)


def spider(mad=False, col='#8a4fc8'):
    s = ''
    for k in (-1, 1):
        s += limb(f'M{75 + k * 24} 74 Q{75 + k * 48} 40 {75 + k * 60} 56 M{75 + k * 26} 84 Q{75 + k * 56} 66 {75 + k * 64} 88 M{75 + k * 26} 94 Q{75 + k * 50} 90 {75 + k * 58} 116 M{75 + k * 20} 104 Q{75 + k * 36} 108 {75 + k * 36} 126', _mix(col, '#1a0f3c', .4), 5)
    s += C(75, 82, 35, col) + f'<path d="M75 104 l-10 -8 l10 6 l10 -6Z M75 104 l-10 9 l10 -5 l10 5Z" fill="#FFC93C" stroke="{INK}" stroke-width="2"/>'
    s += eyes(75, 74, 14, 12, (0, .2), mad) + ''.join(f'<circle cx="{75 + d}" cy="{y}" r="5" fill="#fff" stroke="{INK}" stroke-width="2.500"/><circle cx="{75 + d}" cy="{y + 1}" r="2" fill="#12091c"/>' for d, y in [(-11, 53), (11, 53)])
    return s + mouth(75, 90, 9, mad) + hi(56, 60, 8, 5, .5)


put(J, 'm_chuha', T, T, mat() + scale(rat(200, '#a8a0b8', False), .62, 13, 10) + scale(sweet(3), .34, 86, 80))
put(J, 'm_makkhi', T, T, mat('#3f6a7a') + j_makkhi())
put(J, 'm_chipkali', T, T, mat('#7a5a2a') + j_chipkali())
put(J, 'm_kawwa', T, T, mat('#7a3a4a') + crow())
put(J, 'm_cheenti', T, T, mat('#4a6a3a') + j_cheenti())
put(J, 'm_makdi', T, T, mat('#2f3a6a') + spider())
put(J, 'chilli', T, T, mat('#6a1c2c') + P('M50 40 Q36 60 52 88 Q70 118 112 120 Q90 104 96 70 Q96 40 72 34Z', '#e8203c') + P('M42 40 Q58 22 82 34 Q78 48 60 44 Q50 50 42 40Z', '#5BBA47', 4) + limb('M62 32 Q60 18 72 14', '#5BBA47', 5) + eyes(72, 64, 12, 9, (0, .2), True) + mouth(74, 80, 9, True, False) + sparkle(74, 14, 14, '#FFE14D') + hi(56, 58, 4, 12, .6, 10))
put(J, 'honey', T, T, f'<rect x="6" y="6" width="138" height="132" rx="30" fill="#e8960c" stroke="#8a4a08" stroke-width="5"/>' + P('M10 40 Q10 10 40 10 L110 10 Q140 10 140 40 Q138 74 122 70 Q112 66 108 88 Q98 100 90 78 Q82 62 72 84 Q66 112 54 88 Q50 66 34 82 Q12 88 10 40Z', '#ffc21c', 3) + hi(46, 28, 22, 7, .7, -5) + ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#ffe27a" opacity=".8"/>' for x, y, r in [(40, 112, 6), (76, 118, 4), (112, 112, 7), (100, 40, 5)]))
for u_ in (1, 2, 3):
    put(J, f'pit_{u_}', T, T, f'<rect x="6" y="6" width="138" height="132" rx="30" fill="#4a3050" stroke="{INK}" stroke-width="5"/><ellipse cx="75" cy="72" rx="{28 + u_ * 9}" ry="{22 + u_ * 8}" fill="#0c0616" stroke="#8a6a9a" stroke-width="6"/>' + L(f'M{75 - 20 - u_ * 9} {52 - u_ * 5} l-10 -10 M{95 + u_ * 9} {54 - u_ * 5} l12 -8 M{92 + u_ * 8} {94 + u_ * 5} l10 10 M{54 - u_ * 6} {92 + u_ * 5} l-9 9', 4) + ''.join(f'<circle cx="{75 + (k - (u_ - 1) / 2) * 18}" cy="72" r="5" fill="#ff8a5c"/>' for k in range(u_)))
put(J, 'web', T, T, ''.join(L(f'M75 72 L{75 + math.cos(a) * 82:.0f} {72 + math.sin(a) * 82:.0f}', 4, '#fff') for a in [k * math.pi / 4 + .2 for k in range(8)]) + ''.join(L('M' + ' Q'.join([f'{75 + math.cos(.2) * r:.0f} {72 + math.sin(.2) * r:.0f}'] + [f'{75 + math.cos(k * math.pi / 4 - .19) * r * .8:.0f} {72 + math.sin(k * math.pi / 4 - .19) * r * .8:.0f} {75 + math.cos(k * math.pi / 4 + .2) * r:.0f} {72 + math.sin(k * math.pi / 4 + .2) * r:.0f}' for k in range(1, 9)]), 3.5, '#fff') for r in (28, 50, 70)))
put(J, 'glue', T, T, f'<path d="M12 104 Q26 92 38 108 Q52 124 66 106 Q82 90 94 110 Q110 124 122 104 Q138 96 138 116 Q138 138 114 138 L36 138 Q12 138 12 104Z" fill="#8ff0a8" opacity=".8" stroke="{INK}" stroke-width="4"/>' + hi(40, 122, 12, 4, .8, 0))
put(J, 'i_clock', B, B, orb('#7FD1F2', C(48, 50, 24, '#fff4dc', 4, False) + R(42, 16, 12, 9, 3, '#FFC93C', 3) + L('M48 50 V34 M48 50 L60 56', 4.5) + f'<circle cx="48" cy="50" r="3.500" fill="#e8304e"/>'))
put(J, 'i_star', B, B, orb('#FFC93C', vol(f'<polygon points="{star(48, 49, 27, 12)}"', '#FFC93C', 3.5) + L('M48 58 V42 M41 48 L48 41 L55 48', 4.5, '#fff')))
put(J, 'i_bomb', B, B, orb('#ff5e7e', ball(47, 54, 22, '#FF9F1C', '#ffd27a', random.Random(3)) + R(41, 27, 13, 9, 3, '#5BBA47', 3) + L('M48 27 Q53 15 64 19', 4, '#ffe9c4') + sparkle(67, 19, 12, '#FFE14D')))


def j_billi(mad):  # 胖猫 300
    c = '#f0a050'
    s = sh(150, 282, 104, 12) + limb('M232 236 Q288 220 270 160 Q262 140 276 128', c, 20)
    s += P('M46 276 Q26 160 150 150 Q274 160 254 276Z', c, 6) + E(150, 236, 60, 40, '#fff3dc', 4)
    s += P('M54 90 L52 18 L112 54Z', c, 6) + P('M246 90 L248 18 L188 54Z', c, 6) + P('M66 72 L64 38 L94 56Z', '#ff9fb0', 3) + P('M234 72 L236 38 L206 56Z', '#ff9fb0', 3)
    s += P('M36 118 Q36 48 150 46 Q264 48 264 118 Q260 182 150 188 Q40 182 36 118Z', c, 6) + L('M132 50 L136 76 M150 47 V80 M168 50 L164 76 M42 116 L64 120 M42 134 L64 132 M258 116 L236 120 M258 134 L236 132', 7, '#c0602a')
    s += eyes(150, 108, 46, 25, (0, .3), mad, '#2f8a3a') + E(118, 148, 32, 22, '#fff3dc', 3) + E(182, 148, 32, 22, '#fff3dc', 3) + mouth(150, 156, 24, mad) + P('M138 130 Q150 124 162 130 L150 144Z', '#ff6f91', 3)
    s += ''.join(L(f'M{150 + k * 44} {146 + j * 9} L{150 + k * 108} {138 + j * 16}', 3.5) for k in (-1, 1) for j in (0, 1))
    s += P('M74 184 Q150 214 226 184 L220 202 Q150 232 80 202Z', '#e8304e', 4) + C(150, 214, 13, '#FFC93C', 4)
    s += E(78, 262, 32, 20, c, 5) + E(222, 262, 32, 20, c, 5) + L('M68 264 V276 M82 264 V277 M218 264 V277 M232 264 V276', 3.5)
    return s + hi(80, 72, 26, 9, .55)


def j_chuharaja(mad):
    return scale(rat(200, '#9a92c8', mad, P('M44 184 Q36 130 80 122 L100 150 L120 122 Q164 130 156 184Z', '#8a1c4a', 4) + P('M46 128 Q100 160 154 128 L150 142 Q100 176 50 142Z', '#fff8e6', 3)) + crown(100, 56, 38, 42) + limb('M168 186 L176 112', '#d49a1a', 6) + C(177, 104, 13, '#ff9f1c', 3.5) + sparkle(177, 104, 12), 1.48, 2, 6)


def j_makdirani(mad): return scale(spider(mad, '#b03a8a') + crown(75, 48, 22, 26, '#38c6d9') + ''.join(C(x, 116 - abs(x - 75) * .25, 4, '#fff4dc', 2, False) for x in (51, 63, 75, 87, 99)), 1.98, 1, 14)


def j_kawwa(mad):
    return scale(crow(mad) + P('M36 38 Q75 18 114 38 L120 30 Q114 4 75 2 Q36 4 30 30Z', '#2f5a9a', 4) + P('M30 38 Q75 18 120 38 L122 46 Q75 28 28 46Z', '#12182c', 3) + C(75, 18, 8, '#FFC93C', 3) + P('M44 104 L106 104 L102 116 L48 116Z', '#e8304e', 3), 1.98, 1, 18)


def j_daku(mad):  # 贪吃大盗 330
    sk = '#c08050'
    s = sh(165, 312, 118, 12) + limb('M62 186 Q14 206 30 250', '#3a5a3a', 32) + limb('M268 186 Q316 206 300 250', '#3a5a3a', 32) + C(30, 258, 25, sk, 5) + C(300, 258, 25, sk, 5)
    s += P('M48 296 Q30 172 165 162 Q300 172 282 296 Q165 326 48 296Z', '#4a7048', 6) + P('M92 184 Q165 160 238 184 L250 304 Q165 320 80 304Z', '#f0e0c0', 4)
    s += P('M60 188 L84 176 L272 288 L262 304Z', '#6a3a20', 4) + ''.join(scale(sweet(t_), .3, x, y) for t_, x, y in [(3, 86, 176), (3, 122, 198), (3, 158, 219), (3, 194, 240)]) + R(56, 270, 218, 22, 8, '#6a3a20', 4) + R(146, 264, 38, 34, 7, '#FFC93C', 4)
    s += P('M80 118 Q80 56 165 54 Q250 56 250 118 Q250 178 165 188 Q80 178 80 118Z', sk, 6) + eyes(165, 112, 36, 21, (0, .2), mad) + E(165, 132, 17, 13, _mix(sk, '#e84a4a', .25), 4) + tache(165, 152, 58) + mouth(165, 158, 24, mad)
    s += turban(165, 88, 88, '#e8302c') + L('M204 128 L222 150 M216 126 L208 150', 4, '#8a3a2a') + limb('M300 258 L304 196', '#c9d6e8', 6) + P('M288 200 Q286 160 304 160 Q322 160 320 200 Q304 212 288 200Z', '#c9d6e8', 4)
    return s + C(78, 142, 9, '#FFC93C', 3) + C(252, 142, 9, '#FFC93C', 3)


def j_toofan(mad):  # 暴风大王 330
    c = '#5a6cc0'
    s = f'<ellipse cx="165" cy="310" rx="70" ry="10" fill="{INK}" opacity=".3"/>' + P('M100 212 Q230 200 238 226 Q240 246 126 244 Q116 258 206 262 Q216 278 146 280 Q150 294 184 298 Q168 314 146 306 Q104 296 116 274 Q86 262 96 240 Q78 226 100 212Z', '#8fb0f0')
    s += limb('M64 160 Q14 150 22 100', c, 26) + limb('M266 160 Q316 150 308 100', c, 26) + C(22, 92, 23, c, 5) + C(308, 92, 23, c, 5)
    s += P('M60 214 Q14 206 26 164 Q18 118 66 114 Q82 66 136 78 Q170 50 208 80 Q258 72 268 118 Q312 126 304 168 Q314 208 266 216 Q236 246 196 226 Q164 250 130 226 Q92 244 60 214Z', c, 6)
    s += ''.join(f'<path d="{d}" fill="none" stroke="#a8bcff" stroke-width="5" stroke-linecap="round" opacity=".7"/>' for d in ['M50 150 Q48 130 70 132', 'M92 108 Q104 90 124 98', 'M236 98 Q254 100 254 118'])
    s += eyes(165, 144, 42, 25, (0, .2), mad, '#1a6fb0') + mouth(165, 180, 32, mad) + P('M112 176 Q80 176 84 206 Q104 204 126 188Z', '#e8f0ff', 4) + P('M218 176 Q250 176 246 206 Q226 204 204 188Z', '#e8f0ff', 4)
    s += crown(165, 84, 58, 66, '#38c6d9')
    for x, k in ((22, 1), (308, -1)):
        s += P(f'M{x + 6 * k} 20 L{x - 14 * k} 58 L{x} 58 L{x - 8 * k} 90 L{x + 18 * k} 46 L{x + 4 * k} 46Z', '#FFE14D', 4)
    return s + hi(92, 128, 22, 9, .4)


for n_, f_, z_ in [('billi', j_billi, 300), ('chuharaja', j_chuharaja, 300), ('makdirani', j_makdirani, 300), ('kawwakaptaan', j_kawwa, 300), ('daku', j_daku, 330), ('toofan', j_toofan, 330)]:
    for m_ in (0, 1):
        put(J, f'b_{n_}_{m_}', z_, z_, f_(bool(m_)))
for n_ in ('eat', 'summon', 'web', 'rubble', 'rain', 'bolt', 'wind'):
    put(J, f'int_{n_}', 56, 56, icon(n_))

# 第二章盘子：夜市的雕花铜盘，底色仍按等级区分
for tier in range(1, 13):
    c = _mix(TILE[tier - 1], '#3a4fc0', .22)
    s = (f'<rect x="6" y="12" width="138" height="132" rx="46" fill="#060a24" opacity=".5"/>' + R(6, 6, 138, 132, 46, '#d49a3c')
         + ''.join(f'<circle cx="{75 + max(-57, min(57, math.cos(a) * 74)):.1f}" cy="{72 + max(-54, min(54, math.sin(a) * 72)):.1f}" r="3.200" fill="#fff0b8" stroke="#8a5a18" stroke-width="1.500"/>' for a in [k * math.pi / 10 for k in range(20)]))
    s += R(25, 24, 100, 96, 32, c, 3.5) + f'<rect x="33" y="30" width="84" height="26" rx="13" fill="#fff" opacity=".22"/>'
    if tier >= 10:
        s += sparkle(24, 24, 11, '#fff8c8') + sparkle(126, 120, 11, '#fff8c8')
    put('jod_ch2', f't2_{tier}', T, T, s + scale(sweet(tier), .82, 13.5, 13))


# ═══════════════════════════════ 第二轮小 Boss（60/70/80/90 关）：换肤 + 发光尖刺 + 牛角盔，跟第一轮一眼分得开
def evolved(body, z, hx, hy, hw, hue, glow_col):
    spikes = f'<polygon points="{star(z / 2, z / 2 + z * .03, z * .5, z * .39, 14)}" fill="{glow_col}" opacity=".85" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/><polygon points="{star(z / 2, z / 2 + z * .03, z * .44, z * .36, 14)}" fill="#fff" opacity=".35"/>'
    k = z / 200
    horns = ''.join(P(f'M{hx + s * hw} {hy} Q{hx + s * (hw + 34 * k)} {hy - 4 * k} {hx + s * (hw + 30 * k)} {hy - 46 * k} Q{hx + s * (hw + 12 * k)} {hy - 26 * k} {hx + s * (hw - 14 * k)} {hy - 18 * k}Z', '#ffe9c4', 4 * k) for s in (-1, 1))
    return spikes + f'<g style="filter:hue-rotate({hue}deg) saturate(1.25)">{body}</g>' + horns


for n_, f_, a_ in [('lattu', b_lattu, (100, 60, 52, 215, '#7ff2ff')), ('matka', b_matka, (100, 70, 62, 235, '#ff7af0')), ('dhaal', b_dhaal, (100, 40, 40, 160, '#ffb43c')), ('chuha', b_chuha, (100, 44, 40, 110, '#8bff9a'))]:
    for m_ in (0, 1):
        put('kancha_ch2', f'b_{n_}_e{m_}', 200, 200, evolved(f_(bool(m_)), 200, *a_))
for n_, f_, a_ in [('billi', j_billi, (150, 74, 62, 190, '#ffb43c')), ('chuharaja', j_chuharaja, (150, 96, 66, 120, '#ff7af0')), ('makdirani', j_makdirani, (150, 118, 46, 200, '#8bff9a')), ('kawwakaptaan', j_kawwa, (150, 84, 76, 120, '#ff6a5c'))]:
    for m_ in (0, 1):
        put('jod_ch2', f'b_{n_}_e{m_}', 300, 300, evolved(f_(bool(m_)), 300, *a_))


# ═══════════════════════════════ 背景（每 25 关一张）
def lin(stops, x2=0, y2=1):
    i = _id()
    _D.append(f'<linearGradient id="{i}" x1="0" y1="0" x2="{x2}" y2="{y2}">' + ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stops) + '</linearGradient>')
    return f'url(#{i})'


def halo(x, y, r, col, op=.6):
    i = _id()
    _D.append(f'<radialGradient id="{i}"><stop offset="0" stop-color="{col}" stop-opacity="{op}"/><stop offset="1" stop-color="{col}" stop-opacity="0"/></radialGradient>')
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="url(#{i})"/>'


def rect(x, y, w, h, f, rx=0, sw=0, op=1): return f'<rect x="{x:.0f}" y="{y:.0f}" width="{w:.0f}" height="{h:.0f}" rx="{rx}" fill="{f}" opacity="{op}"' + (f' stroke="{INK}" stroke-width="{sw}"' if sw else '') + '/>'
def vignette():
    i = _id()
    _D.append(f'<radialGradient id="{i}" cx=".5" cy=".48" r=".78"><stop offset=".55" stop-color="#0a0420" stop-opacity="0"/><stop offset="1" stop-color="#0a0420" stop-opacity=".6"/></radialGradient>')
    return rect(0, 0, 720, 1280, f'url(#{i})')


def bulbs(y, sag, cols, n=15):
    s = f'<path d="M0 {y} Q360 {y + sag * 2} 720 {y}" stroke="{INK}" stroke-width="4" fill="none"/>'
    for k in range(n):
        t = (k + .5) / n; yy = y + sag * 4 * t * (1 - t) + 9
        s += halo(720 * t, yy, 24, cols[k % len(cols)], .7) + f'<circle cx="{720 * t:.0f}" cy="{yy:.0f}" r="8" fill="{cols[k % len(cols)]}" stroke="{INK}" stroke-width="2.5"/>'
    return s


def houses(rnd, y0, cols, win, hmin=60, hmax=150):
    s = ''; x = -20
    while x < 720:
        w = rnd.randint(70, 120); h = rnd.randint(hmin, hmax); c = rnd.choice(cols)
        s += rect(x, y0 - h, w, h + 700, lin([(0, _mix(c, '#fff0c0', .15)), (1, _mix(c, '#2a1450', .4))])) + rect(x - 4, y0 - h - 8, w + 8, 12, _mix(c, '#2a1450', .3), 3)
        for wx in range(int(x) + 14, int(x + w) - 22, 30):
            for wy in range(int(y0 - h) + 20, int(y0) + 560, 52):
                s += f'<path d="M{wx} {wy + 24} V{wy + 7} Q{wx + 8} {wy - 5} {wx + 16} {wy + 7} V{wy + 24}Z" fill="{win if rnd.random() < .5 else _mix(c, "#1a0f3c", .55)}"/>'
        x += w + 2
    return s


BK = ['#ffe27a', '#ff7aa8', '#7cf0e0', '#ffb04a']


def bg_terrace():  # 26–50：午后屋顶放风筝
    rnd = random.Random(26)
    s = rect(0, 0, 720, 1280, lin([(0, '#2f9fc9'), (.3, '#8fdcd0'), (.55, '#ffdf9a'), (1, '#ff9a5c')])) + halo(560, 120, 260, '#fff3b0', .95) + '<circle cx="560" cy="120" r="46" fill="#fff6cf"/>'
    s += ''.join(f'<g fill="#fff" opacity=".75"><ellipse cx="{x}" cy="{y}" rx="{r}" ry="{r * .3}"/><circle cx="{x - r * .3}" cy="{y - r * .2}" r="{r * .3}"/><circle cx="{x + r * .2}" cy="{y - r * .28}" r="{r * .38}"/></g>' for x, y, r in [(120, 70, 80), (330, 150, 60), (670, 230, 70), (60, 330, 60)])
    for x, y, z, a, c1, c2 in [(210, 80, 40, 12, '#e8304e', '#FFC93C'), (430, 60, 32, -14, '#5a2fb0', '#ff7aa8'), (640, 60, 28, 20, '#1FA398', '#fff4dc'), (70, 190, 34, -8, '#ff8a2c', '#4f7fff'), (680, 420, 30, 10, '#e84a7f', '#ffe27a')]:
        s += f'<g transform="translate({x} {y}) rotate({a})">' + P(f'M0 {-z} L{z * .85} 0 L0 {z} L{-z * .85} 0Z', c1, 3.5) + f'<path d="M0 {-z} L{z * .85} 0 L0 0Z M0 {z} L{-z * .85} 0 L0 0Z" fill="{c2}"/>' + L(f'M0 {-z} V{z} M{-z * .85} 0 Q0 {-z * .5} {z * .85} 0', 2.5) + L(f'M0 {z} q14 24 -4 44 q-14 20 6 44', 3, c1) + '</g>'
    s += houses(rnd, 560, ['#e8a06a', '#d98a8a', '#c9a0c0', '#e8c07a'], '#fff0b0')
    s += rect(0, 1090, 720, 200, lin([(0, '#d9835a'), (1, '#8a3f4a')])) + ''.join(L(f'M{360 + (x - 360) * .9:.0f} 1112 L{360 + (x - 360) * 1.7:.0f} 1280', 3, '#a85a4a') for x in range(-200, 960, 90)) + L('M0 1160 H720 M0 1222 H720', 3, '#a85a4a')
    s += rect(-10, 1072, 740, 40, lin([(0, '#ffe0a8'), (1, '#c98a5a')]), 6, 4) + ''.join(f'<path d="M{x} 1106 v-14 q9 -14 18 0 v14Z" fill="#a85a4a"/>' for x in range(10, 720, 42))
    for x, c in [(56, '#ff6fae'), (664, '#ffb43c')]:
        s += ''.join(f'<ellipse cx="{x + d}" cy="{y}" rx="24" ry="10" fill="#4aa860" stroke="{INK}" stroke-width="3" transform="rotate({r} {x + d} {y})"/>' for d, y, r in [(-20, 1140, 30), (20, 1140, -30), (-14, 1116, 55), (14, 1116, -55)]) + ''.join(C(x + d, y, 12, c, 3) for d, y in [(-18, 1122), (16, 1118), (0, 1100)]) + P(f'M{x - 32} 1150 H{x + 32} L{x + 24} 1212 H{x - 24}Z', '#d0703c', 4)
    return s + vignette()


def bg_mela():  # 51–75：夜晚游乐场
    rnd = random.Random(51)
    s = rect(0, 0, 720, 1280, lin([(0, '#0d0b3a'), (.35, '#3a1c78'), (.7, '#8a2f8f'), (1, '#3a1450')])) + ''.join(f'<circle cx="{rnd.uniform(0, 720):.0f}" cy="{rnd.uniform(0, 420):.0f}" r="{rnd.uniform(1, 2.8):.1f}" fill="#fff" opacity="{rnd.uniform(.4, 1):.2f}"/>' for _ in range(90))
    cx, cy, r = 360, 250, 225
    s += halo(cx, cy, 340, '#ff5ec4', .5) + L(f'M{cx} {cy} L{cx - 130} 640 M{cx} {cy} L{cx + 130} 640', 16, '#5a3fae') + ''.join(f'<circle cx="{cx}" cy="{cy}" r="{q}" fill="none" stroke="{c}" stroke-width="{w}"/>' for q, c, w in [(r, '#7a5fe0', 12), (r - 34, '#ff7ac8', 5), (60, '#7ff2ff', 6)])
    for k in range(12):
        a = k * math.pi / 6; x, y = cx + math.cos(a) * r, cy + math.sin(a) * r
        s += L(f'M{cx} {cy} L{x:.0f} {y:.0f}', 4, '#8f7af0') + halo(x, y, 44, BK[k % 4], .7) + P(f'M{x - 20:.0f} {y + 8:.0f} h40 l-5 22 h-30Z', BK[k % 4], 3) + P(f'M{x - 24:.0f} {y + 6:.0f} q24 -30 48 0Z', ['#e8304e', '#2f7fd0', '#5a2fb0', '#1FA398'][k % 4], 3)
    s += C(cx, cy, 24, '#FFC93C', 4) + f'<polygon points="{star(cx, cy, 17, 8)}" fill="#fff"/>'
    for x, w, c in [(40, 230, '#e8304e'), (690, 250, '#1f9fb8'), (360, 200, '#ff9f1c')]:
        b = 760
        s += rect(x - w * .42, b, w * .84, 420, lin([(0, _mix(c, '#2a1450', .3)), (1, '#1a0f3c')])) + P(f'M{x} {b - 120} Q{x + w * .2} {b - 40} {x + w * .55} {b} H{x - w * .55} Q{x - w * .2} {b - 40} {x} {b - 120}Z', c, 4) + f'<path d="M{x} {b - 116} Q{x + w * .06} {b - 40} {x + w * .16} {b - 2} H{x - w * .16} Q{x - w * .06} {b - 40} {x} {b - 116}Z" fill="#fff4dc"/>' + ''.join(f'<path d="M{x - w * .55 + k * w * .11:.0f} {b} q{w * .055:.0f} 34 {w * .11:.0f} 0Z" fill="{"#fff4dc" if k % 2 else c}" stroke="{INK}" stroke-width="3"/>' for k in range(10)) + halo(x, b + 60, 110, '#ffd27a', .7)
    s += bulbs(40, 40, BK) + bulbs(700, 30, BK[::-1], 13)
    s += rect(0, 1080, 720, 200, lin([(0, '#5a2f78'), (1, '#1a0f3c')])) + ''.join(halo(rnd.uniform(0, 720), rnd.uniform(1110, 1260), rnd.uniform(30, 70), rnd.choice(BK), .3) for _ in range(12))
    for x, c in [(70, '#ff5e7e'), (106, '#7cf0e0'), (610, '#ffe27a'), (650, '#b08cff')]:
        s += L(f'M{x} 1108 Q{x + 8} 1160 {x} 1220', 2.5, '#e0d0ff') + E(x, 1085, 24, 29, c, 3.5) + hi(x - 8, 1073, 6, 10, .6, 20)
    return s + vignette()


def bg_tent():  # 76–100：魔术师的大帐篷
    s = rect(0, 0, 720, 1280, '#3a0f3c')
    for k in range(-9, 10):
        a0, a1 = k * 80 - 40, k * 80 + 40
        s += f'<path d="M360 -60 L{360 + a0 * 1.5:.0f} 1100 L{360 + a1 * 1.5:.0f} 1100Z" fill="{lin([(0, "#ff5a5a"), (.5, "#b01c4a"), (1, "#5a0f3c")]) if k % 2 else lin([(0, "#5a3aa0"), (.5, "#3a1d6e"), (1, "#1f0f40")])}"/>'
    s += halo(360, 40, 420, '#ffe9a0', .55) + ''.join(f'<path d="M{x} -20 L{x2 - 110} 1100 H{x2 + 110}Z" fill="#fff3b0" opacity=".1"/>' for x, x2 in [(120, 460), (600, 260), (360, 360)])
    rnd = random.Random(76)
    s += ''.join(sparkle(rnd.uniform(20, 700), rnd.uniform(150, 1040), rnd.uniform(5, 14), '#ffe9a0', .6) for _ in range(34)) + bulbs(96, 44, BK, 17)
    for m_ in (1, -1):
        g = P('M-20 -20 H190 Q150 60 60 96 Q96 300 40 560 Q84 800 30 1130 H-20Z', '#c8183c', 5) + L('M120 0 Q80 60 20 92 M70 0 Q50 50 0 70 M24 150 Q50 320 10 540 M20 620 Q46 820 6 1080', 4, '#6a0c30') + P('M-10 540 Q30 520 58 552 Q30 590 -10 576Z', '#FFC93C', 4)
        s += f'<g transform="translate({0 if m_ > 0 else 720} 0) scale({m_} 1)">{g}</g>'
    s += rect(0, 1086, 720, 200, lin([(0, '#a85a2c'), (1, '#4a1c2c')])) + ''.join(L(f'M0 {y} H720', 3, '#6a2f20') for y in (1130, 1180, 1234)) + rect(-10, 1076, 740, 20, '#FFC93C', 4, 4)
    for x in (70, 650):
        s += P(f'M{x - 48} 1190 L{x - 34} 1110 H{x + 34} L{x + 48} 1190Z', '#2f5ac0' if x < 300 else '#c8183c', 4) + f'<polygon points="{star(x, 1152, 22, 10)}" fill="#FFE14D" stroke="{INK}" stroke-width="3"/>' + E(x, 1110, 36, 9, '#FFC93C', 3)
    return s + vignette()


def bg_haveli():  # 26–50：王府厨房
    s = rect(0, 0, 720, 1280, lin([(0, '#f7b36a'), (1, '#c8604a')])) + ''.join(f'<g transform="translate({x} {y})" opacity=".16" fill="none" stroke="#fff4dc" stroke-width="3"><path d="M0 -20 Q14 0 0 20 Q-14 0 0 -20 M-20 0 Q0 14 20 0 Q0 -14 -20 0"/></g>' for y in range(320, 1080, 70) for x in range(35 + (y // 70 % 2) * 35, 720, 70))
    for x in (0, 240, 480):
        s += rect(x + 24, 0, 192, 300, lin([(0, '#4a3a9a'), (.6, '#ff7a7a'), (1, '#ffd27a')])) + halo(x + 120, 230, 100, '#fff3b0', .8) + f'<path d="M{x + 24} 300 V262 h26 v-30 l12 -16 l12 16 v18 h40 v-40 l16 -20 l16 20 v44 h40 v46Z" fill="#6a2f6e" opacity=".75"/>'
        s += f'<path fill-rule="evenodd" d="M{x} -5 H{x + 240} V300 H{x + 216} V170 Q{x + 214} 146 {x + 190} 140 Q{x + 188} 108 {x + 158} 102 Q{x + 150} 74 {x + 120} 58 Q{x + 90} 74 {x + 82} 102 Q{x + 52} 108 {x + 50} 140 Q{x + 26} 146 {x + 24} 170 V300 H{x}Z" fill="{lin([(0, "#ffe2b0"), (1, "#e0966a")])}" stroke="{INK}" stroke-width="5"/>' + L(f'M{x + 34} 166 Q{x + 40} 152 {x + 62} 148 M{x + 206} 166 Q{x + 200} 152 {x + 178} 148', 3.5, '#c8304e')
        s += C(x + 120, 30, 13, '#1FA398', 3) + C(x + 60, 60, 8, '#e84a7f', 3) + C(x + 180, 60, 8, '#e84a7f', 3)
    for x in (120, 360, 600):
        s += L(f'M{x} 60 V150', 3) + halo(x, 176, 60, '#ffe27a', .9) + P(f'M{x - 20} 160 Q{x} 136 {x + 20} 160 L{x + 14} 196 Q{x} 206 {x - 14} 196Z', '#FFC93C', 4)
    s += rect(-10, 292, 740, 22, lin([(0, '#a86a3a'), (1, '#6a3a20')]), 4, 4)
    s += rect(0, 1080, 720, 200, lin([(0, '#8a4a30'), (1, '#4a1f2c')])) + rect(-10, 1070, 740, 26, lin([(0, '#ffe2b0'), (1, '#c98a5a')]), 5, 4)
    for x, r, c in [(76, 58, '#e0a030'), (196, 40, '#c8683a'), (540, 44, '#e0a030'), (648, 60, '#c8683a')]:
        s += P(f'M{x - r} 1140 Q{x - r - 6} 1210 {x} 1214 Q{x + r + 6} 1210 {x + r} 1140Z', c, 5) + E(x, 1140, r, r * .24, _mix(c, '#fff0b0', .3), 4) + f'<ellipse cx="{x}" cy="1140" rx="{r * .8}" ry="{r * .15}" fill="#fff0d0"/>' + hi(x - r * .6, 1172, r * .1, r * .3, .6, 10)
    return s + vignette()


def rainfall(rnd, n, op):
    return ''.join(f'<path d="M{x:.0f} {y:.0f} l-10 {h:.0f}" stroke="#cfe6ff" stroke-width="2.5" stroke-linecap="round" opacity="{op}"/>' for x, y, h in [(rnd.uniform(0, 740), rnd.uniform(-20, 1100), rnd.uniform(24, 54)) for _ in range(n)])


def bg_market():  # 51–75：雨季夜市
    rnd = random.Random(52)
    s = rect(0, 0, 720, 1280, lin([(0, '#101a4a'), (.4, '#24407a'), (1, '#16304a')])) + houses(rnd, 420, ['#2f3f7a', '#3a3a80', '#27527a'], '#ffd27a', 120, 330)
    s += rect(0, 300, 720, 800, '#122450', op=.45)
    cols = [('#e8304e', '#fff4dc'), ('#1FA398', '#ffe27a'), ('#ff8a2c', '#fff4dc')]
    for k, (a, b) in enumerate(cols):
        x = k * 240
        s += halo(x + 120, 220, 170, '#ffc86a', .75) + ''.join(f'<path d="M{x + j * 40} 60 h40 v84 q-20 30 -40 0Z" fill="{b if j % 2 else a}" stroke="{INK}" stroke-width="4"/>' for j in range(6)) + rect(x, 48, 240, 18, _mix(a, '#2a1450', .3), 4, 4)
        s += rect(x + 8, 262, 224, 16, '#8a5230', 4, 4) + ''.join(ball(x + 40 + j * 40, 246 - (j % 2) * 6, 17, c, '#ffe9c4', rnd) for j, c in enumerate(['#FF9F1C', '#7a3412', '#fff0d8', '#5BBA47', '#ff9fc0']))
    for x in (60, 240, 420, 600, 700):
        c = BK[(x // 60) % 4]
        s += L(f'M{x} 0 V176', 3) + halo(x, 200, 74, c, .8) + E(x, 200, 22, 27, c, 4) + rect(x - 12, 170, 24, 8, '#d49a1a', 3, 3) + rect(x - 12, 224, 24, 8, '#d49a1a', 3, 3)
    s += rect(0, 1080, 720, 200, lin([(0, '#2f4a78'), (1, '#101a3c')])) + ''.join(f'<ellipse cx="{x}" cy="{y}" rx="{r}" ry="{r * .24}" fill="{c}" opacity=".4"/><ellipse cx="{x}" cy="{y}" rx="{r * .6}" ry="{r * .13}" fill="#fff" opacity=".25"/>' for x, y, r, c in [(110, 1130, 90, '#ffb04a'), (380, 1170, 120, '#7cf0e0'), (620, 1126, 80, '#ff7aa8'), (220, 1236, 100, '#ffe27a'), (560, 1240, 110, '#ffb04a')])
    s += P('M590 1180 Q600 1086 680 1086 Q760 1090 764 1180 Q742 1164 722 1180 Q700 1164 680 1180 Q660 1164 636 1180 Q612 1166 590 1180Z', '#e84a7f', 5) + L('M680 1086 V1180 M680 1088 Q640 1110 636 1178 M680 1088 Q720 1110 722 1178', 3)
    return s + rainfall(rnd, 110, .35) + vignette()


def bg_storm():  # 76–100：暴风雨天台
    rnd = random.Random(77)
    s = rect(0, 0, 720, 1280, lin([(0, '#120a34'), (.35, '#3a2a7a'), (.65, '#7a4a90'), (1, '#1f1440')])) + halo(520, 260, 340, '#c8b0ff', .6)
    for x, y, r, c in [(40, 60, 130, '#2a2058'), (220, 20, 150, '#352a6a'), (430, 40, 140, '#2a2058'), (640, 30, 160, '#3a3078'), (120, 190, 90, '#3f3580'), (640, 210, 100, '#352a6a')]:
        s += f'<g fill="{c}"><circle cx="{x}" cy="{y}" r="{r * .6:.0f}"/><circle cx="{x - r * .6:.0f}" cy="{y + 14}" r="{r * .45:.0f}"/><circle cx="{x + r * .6:.0f}" cy="{y + 10}" r="{r * .48:.0f}"/></g><ellipse cx="{x}" cy="{y - r * .25:.0f}" rx="{r * .5:.0f}" ry="{r * .16:.0f}" fill="#8f80e0" opacity=".25"/>'
    for d in ('M540 60 L480 190 L530 186 L450 330 L506 320 L440 450', 'M90 130 L130 230 L98 236 L150 350', 'M506 320 L570 390 L548 400 L600 470'):
        s += L(d, 26, '#b08cff').replace('fill="none"', 'fill="none" opacity=".35"') + L(d, 11, '#ffe9a0') + L(d, 5, '#fff')
    s += houses(rnd, 720, ['#2f2560', '#3a2d70', '#271d52'], '#ffb04a', 60, 220)
    for x in (60, 660):
        s += rect(x - 60, 560, 120, 540, lin([(0, '#5a4a9a'), (1, '#271d52')]), 6, 5) + P(f'M{x - 76} 566 L{x - 58} 520 H{x + 58} L{x + 76} 566Z', '#8a3f8f', 5) + P(f'M{x} 520 V430 L{x + (52 if x < 300 else -52)} 446 L{x} 470Z', '#e8304e', 4) + halo(x, 660, 80, '#ffc86a', .9) + f'<path d="M{x - 24} 710 V650 Q{x} 616 {x + 24} 650 V710Z" fill="#ffd27a" stroke="{INK}" stroke-width="4"/>'
    s += rect(0, 1090, 720, 200, lin([(0, '#4a3a8a'), (1, '#1a1040')])) + ''.join(L(f'M{360 + (x - 360) * .9:.0f} 1100 L{360 + (x - 360) * 1.7:.0f} 1280', 3, '#2f2460') for x in range(-200, 960, 90)) + rect(-10, 1076, 740, 26, lin([(0, '#9a8ae0'), (1, '#4a3a8a')]), 5, 4)
    return s + rainfall(rnd, 150, .4) + vignette()


for pk_, n_, f_ in [('kancha_bg', 'bg_kancha_2', bg_terrace), ('kancha_bg', 'bg_kancha_3', bg_mela), ('kancha_bg', 'bg_kancha_4', bg_tent),
                    ('jod_bg', 'bg_jod_2', bg_haveli), ('jod_bg', 'bg_jod_3', bg_market), ('jod_bg', 'bg_jod_4', bg_storm)]:
    put(pk_, n_, 720, 1280, f_())
