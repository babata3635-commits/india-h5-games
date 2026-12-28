"""Jugaad Jet 100 关改版新增的美术（被 art.py 末尾 exec，共用它的 save/eye/smoke/hi 等函数）。

- 第一章（jet 图集，首次加载）：第 50 关大 Boss「Dhuaan Raavan」、前 5 档大道具宝箱 + 它们的子弹。
- 第二章（jet2 图集，打到后半段才下载）：太空敌人 s_*、4 个太空小 Boss + 第 100 关最终 Boss「Eclipse King」、
  激光 / 闪电 / 无人机三种武器、星星炸弹、后 5 档大道具、两张太空背景 + 两层可平铺的星空。
风格不变：深蓝描边、扁平、左上高光；太空敌人换成青灰铁皮 + 品红独眼，和第一章的绿眼雾霾机器人区分开。
"""

P2 = "jet2"
EYE2 = rgrad('eyeg2', '#FFE0F6', '#E0309A', .5, .4)


def eye2(x, y, r):
    """太空机器人的品红独眼。"""
    return (f'<circle cx="{x}" cy="{y}" r="{r * 1.35:.1f}" fill="{INK}"/>'
            f'<circle cx="{x}" cy="{y}" r="{r:.1f}" fill="url(#eyeg2)"/>'
            f'<circle cx="{x}" cy="{y + r * .15:.1f}" r="{r * .42:.1f}" fill="#3a0a2a"/>'
            f'<circle cx="{x - r * .35:.1f}" cy="{y - r * .35:.1f}" r="{r * .22:.1f}" fill="#fff"/>')


def glow(x, y, r, col, op=.35):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{col}" opacity="{op}"/>'


# ═══════════════════════════════════════ 第一章新增：第 50 关大 Boss Dhuaan Raavan（十个烟囱头的雾霾魔王）
def b_raavan():
    s = ''
    # 十个小烟囱头排成一道弧（中间那个最大的就是本体的脸）
    heads = []
    for i in range(10):
        if i in (4, 5):
            continue
        a = math.radians(200 + i * 15.5)
        heads.append((170 + math.cos(a) * 140, 168 + math.sin(a) * 120, 26 if i in (3, 6) else 22))
    for x, y, r in heads:
        s += smoke(x, y - r - 14, r * .7, .55, '#6f6690')
        s += f'<rect x="{x - r * .45:.0f}" y="{y - r - 8:.0f}" width="{r * .9:.0f}" height="{r:.0f}" fill="url(#brk)" stroke="{INK}" stroke-width="3"/>'
        s += f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r}" fill="url(#mt)" stroke="{INK}" stroke-width="4"/>'
        s += eye(x - r * .38, y, r * .26) + eye(x + r * .38, y, r * .26)
        s += f'<path d="M{x - r * .55:.0f} {y - r * .42:.0f} L{x - r * .12:.0f} {y - r * .22:.0f} M{x + r * .55:.0f} {y - r * .42:.0f} L{x + r * .12:.0f} {y - r * .22:.0f}" stroke="{INK}" stroke-width="3.5" stroke-linecap="round"/>'
    # 身体：大锅炉 + 金色盔甲
    s += smoke(170, 26, 30, .7, '#6f6690')
    s += f'<path d="M150 40 L190 40 L196 92 L144 92Z" fill="url(#brk)" stroke="{INK}" stroke-width="5"/>'
    s += f'<path d="M60 150 Q170 60 280 150 L262 270 Q170 300 78 270Z" fill="url(#mt2)" stroke="{INK}" stroke-width="6" stroke-linejoin="round"/>'
    s += f'<path d="M84 170 Q170 110 256 170" stroke="url(#gold)" stroke-width="16" fill="none" stroke-linecap="round"/>'
    s += f'<path d="M84 170 Q170 110 256 170" stroke="{INK}" stroke-width="3" fill="none" opacity=".5"/>'
    # 王冠
    s += f'<path d="M112 112 L126 74 L148 100 L170 62 L192 100 L214 74 L228 112Z" fill="url(#gold)" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
    s += ''.join(f'<circle cx="{x}" cy="{y}" r="6" fill="{c}" stroke="{INK}" stroke-width="2"/>' for x, y, c in [(126, 92, '#E84A7F'), (170, 84, '#1FA398'), (214, 92, '#E84A7F')])
    s += boss_face(170, 190, 1.25)
    s += ''.join(bolt(x, y, 4) for x, y in [(90, 230), (250, 230), (120, 262), (220, 262)])
    s += hi(110, 150, 30, 9, .35)
    return s


# 只在第 50 关出现：放进第二批（jet2）图集，第 45 关起在后台下载
save(P2, 'boss_raavan', 340, 300, b_raavan(), BOSS_DEFS)


# ═══════════════════════════════════════ 大道具宝箱（10 档；0–4 在 jet 图集，5–9 在 jet2 图集）
SUPER_COL = ['#FFC93C', '#5BBA47', '#F2542D', '#E84A7F', '#1FA398',
             '#38d9ff', '#ffe14d', '#7bf2a8', '#ffb43c', '#b06cff']


def emblem(i, cx, cy):
    """宝箱正面的徽记：一眼认出是哪档。"""
    if i == 0:  # 两根火花
        return ''.join(f'<path d="M{cx + dx} {cy + 12} L{cx + dx} {cy - 6}" stroke="{INK}" stroke-width="4"/>' + sparkle(cx + dx, cy - 10, 10, '#fff') for dx in (-8, 8))
    if i == 1:  # 风火轮
        return ''.join(f'<path d="M{cx} {cy} L{cx + math.cos(a) * 14:.1f} {cy + math.sin(a) * 14:.1f} A14 14 0 0 1 {cx + math.cos(a + 1) * 14:.1f} {cy + math.sin(a + 1) * 14:.1f}Z" fill="{c}" stroke="{INK}" stroke-width="1.5"/>' for a, c in [(0, '#E84A7F'), (2.1, '#FFE14D'), (4.2, '#fff')])
    if i == 2:  # 三支火箭
        return ''.join(f'<path d="M{cx + dx} {cy - 14} L{cx + dx + 5} {cy - 6} L{cx + dx + 5} {cy + 8} L{cx + dx - 5} {cy + 8} L{cx + dx - 5} {cy - 6}Z" fill="#fff" stroke="{INK}" stroke-width="2"/>' for dx in (-12, 0, 12))
    if i == 3:  # 炮弹
        return f'<circle cx="{cx}" cy="{cy + 2}" r="13" fill="#2b2438" stroke="{INK}" stroke-width="2.5"/><path d="M{cx + 6} {cy - 9} Q{cx + 14} {cy - 18} {cx + 18} {cy - 12}" stroke="{INK}" stroke-width="3" fill="none"/>' + sparkle(cx + 18, cy - 13, 7, '#FFE14D') + hi(cx - 5, cy - 4, 4, 2.5, .6)
    if i == 4:  # 孔雀羽毛
        return (f'<path d="M{cx} {cy + 16} Q{cx - 14} {cy} {cx} {cy - 16} Q{cx + 14} {cy} {cx} {cy + 16}Z" fill="#1FA398" stroke="{INK}" stroke-width="2"/>'
                f'<ellipse cx="{cx}" cy="{cy - 3}" rx="6" ry="8" fill="#4f7fff" stroke="{INK}" stroke-width="1.5"/><circle cx="{cx}" cy="{cy - 3}" r="3" fill="#FFC93C"/>')
    if i == 5:  # 激光
        return f'<rect x="{cx - 5}" y="{cy - 16}" width="10" height="32" rx="5" fill="#fff" stroke="{INK}" stroke-width="2"/><rect x="{cx - 12}" y="{cy + 8}" width="24" height="10" rx="3" fill="#8fa3c8" stroke="{INK}" stroke-width="2"/>'
    if i == 6:  # 闪电
        return f'<path d="M{cx + 4} {cy - 17} L{cx - 9} {cy + 2} L{cx} {cy + 2} L{cx - 4} {cy + 17} L{cx + 10} {cy - 3} L{cx + 1} {cy - 3}Z" fill="#fff" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>'
    if i == 7:  # 三架小飞机
        return ''.join(f'<path d="M{cx + dx} {cy + dy - 8} L{cx + dx + 8} {cy + dy + 6} L{cx + dx} {cy + dy + 3} L{cx + dx - 8} {cy + dy + 6}Z" fill="#fff" stroke="{INK}" stroke-width="2" stroke-linejoin="round"/>' for dx, dy in [(0, -4), (-13, 8), (13, 8)])
    if i == 8:  # 太阳
        return ''.join(f'<path d="M{cx + math.cos(a) * 9:.1f} {cy + math.sin(a) * 9:.1f} L{cx + math.cos(a) * 17:.1f} {cy + math.sin(a) * 17:.1f}" stroke="#fff" stroke-width="4" stroke-linecap="round"/>' for a in [k * math.pi / 4 for k in range(8)]) + f'<circle cx="{cx}" cy="{cy}" r="9" fill="#fff" stroke="{INK}" stroke-width="2"/>'
    # 9 黑洞
    return (f'<circle cx="{cx}" cy="{cy}" r="15" fill="#2b1446" stroke="#fff" stroke-width="2"/>'
            f'<path d="M{cx - 15} {cy} Q{cx} {cy - 7} {cx + 15} {cy} Q{cx} {cy + 7} {cx - 15} {cy}Z" fill="none" stroke="#ffb43c" stroke-width="2.5"/>'
            f'<circle cx="{cx}" cy="{cy}" r="6" fill="#000"/>')


def super_chest(i):
    col = SUPER_COL[i]
    rays = ''.join(f'<path d="M48 50 L{48 + math.cos(a) * 46:.1f} {50 + math.sin(a) * 46:.1f} L{48 + math.cos(a + .2) * 46:.1f} {50 + math.sin(a + .2) * 46:.1f}Z" fill="{col}" opacity=".45"/>' for a in [k * math.pi / 6 for k in range(12)])
    b = (rays + glow(48, 50, 36, col, .35)
         + f'<path d="M14 44 L82 44 L78 84 L18 84Z" fill="url(#chb{i})" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
         f'<path d="M12 30 Q48 8 84 30 L84 46 L12 46Z" fill="url(#cht{i})" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
         f'<path d="M12 46 L84 46" stroke="url(#gold)" stroke-width="6"/>'
         f'<rect x="42" y="38" width="12" height="16" rx="3" fill="url(#gold)" stroke="{INK}" stroke-width="2.5"/>'
         f'<circle cx="48" cy="66" r="17" fill="{shade(col, -.35)}" stroke="{INK}" stroke-width="3"/>'
         + emblem(i, 48, 66)
         # 档位：几颗星（0–4 档 1–5 颗金星，5–9 档 1–5 颗青星）
         + ''.join(f'<polygon points="{star(48 + (k - (i % 5) / 2) * 11, 22, 5, 2.2)}" fill="{"#FFE14D" if i < 5 else "#7FF2FF"}" stroke="{INK}" stroke-width="1.2"/>' for k in range(i % 5 + 1))
         + sparkle(20, 18, 7) + sparkle(80, 80, 6) + hi(26, 32, 8, 4, .55))
    d = grad(f'chb{i}', shade(col, .1), shade(col, -.4)) + grad(f'cht{i}', shade(col, .45), col) + grad('gold', '#FFE07A', '#d49a1a')
    return b, d


for i in range(10):
    b, d = super_chest(i)
    save(P if i < 5 else P2, f'k_super_{i}', 96, 96, b, d)

# 大道具子弹（第一章）
save(P, 'sx_twin', 30, 70,
     '<path d="M15 2 Q28 26 15 68 Q2 26 15 2Z" fill="url(#sxt)"/><path d="M15 10 Q20 26 15 50 Q10 26 15 10Z" fill="#fff"/>' + sparkle(15, 14, 11),
     '<linearGradient id="sxt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".3" stop-color="#FFC93C"/><stop offset="1" stop-color="#E84A7F" stop-opacity="0"/></linearGradient>')
save(P, 'sx_rocket', 28, 62,
     f'<path d="M14 2 L23 14 L23 40 L5 40 L5 14Z" fill="url(#gold)" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round"/>'
     f'<path d="M5 24 L23 24" stroke="#E84A7F" stroke-width="4"/>'
     f'<path d="M5 34 L0 46 L5 43 M23 34 L28 46 L23 43" stroke="{INK}" stroke-width="2" fill="#E84A7F"/>'
     f'<path d="M14 42 Q6 52 14 62 Q22 52 14 42Z" fill="#FFE14D"/><path d="M14 44 Q10 50 14 56 Q18 50 14 44Z" fill="#fff"/>',
     grad('gold', '#FFE07A', '#d49a1a'))
save(P, 'sx_shell', 52, 52,
     glow(26, 26, 25, '#ffb43c', .4) + f'<circle cx="26" cy="26" r="17" fill="url(#shl)" stroke="{INK}" stroke-width="3"/>'
     f'<path d="M12 22 Q26 30 40 22" stroke="#FFC93C" stroke-width="4" fill="none"/>' + hi(20, 18, 5, 3, .6) + sparkle(26, 6, 7, '#FFE14D'),
     rgrad('shl', '#E84A7F', '#7a2140'))
save(P, 'sx_feather', 30, 74,
     f'<path d="M15 72 L15 30" stroke="#1D6E5F" stroke-width="2.5"/>'
     f'<path d="M15 4 Q30 22 22 46 Q15 56 15 56 Q15 56 8 46 Q0 22 15 4Z" fill="url(#fth)" stroke="{INK}" stroke-width="2"/>'
     f'<ellipse cx="15" cy="22" rx="7" ry="9" fill="#4f7fff" stroke="{INK}" stroke-width="1.5"/><ellipse cx="15" cy="22" rx="3.5" ry="5" fill="#FFC93C"/>',
     grad('fth', '#7bf2a8', '#1FA398'))
save(P, 'fx_blast', 160, 160,
     '<circle cx="80" cy="80" r="76" fill="url(#bl)"/>' + ''.join(sparkle(80 + math.cos(a) * 52, 80 + math.sin(a) * 52, 12, c) for a, c in zip([k * math.pi / 4 for k in range(8)], ['#FFE14D', '#E84A7F', '#7FD1F2', '#5BBA47'] * 2)),
     '<radialGradient id="bl"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#FFE14D" stop-opacity=".9"/><stop offset=".7" stop-color="#F2542D" stop-opacity=".45"/><stop offset="1" stop-color="#F2542D" stop-opacity="0"/></radialGradient>')

# ═══════════════════════════════════════ 第二章：太空敌人（朝下）
SM = grad('sm', '#9fd6e0', '#3f6f8a') + grad('sm2', '#b7a8f0', '#4f3f9a') + EYE2 + grad('lava', '#ffb43c', '#c23a1a') + grad('rk', '#9a8676', '#4e4038')


def s_puff():  # 太空垃圾小无人机：圆罐 + 两片太阳能板
    return (''.join(f'<rect x="{x}" y="40" width="26" height="18" fill="#2f4fa0" stroke="{INK}" stroke-width="2.5"/>'
                    f'<path d="M{x + 9} 40 L{x + 9} 58 M{x + 17} 40 L{x + 17} 58" stroke="#7fd1f2" stroke-width="1.5"/>' for x in (2, 68))
            + f'<path d="M28 49 L68 49" stroke="{INK}" stroke-width="4"/>'
            f'<circle cx="48" cy="52" r="24" fill="url(#sm)" stroke="{INK}" stroke-width="4"/>'
            f'<path d="M48 28 L48 14" stroke="{INK}" stroke-width="3"/><circle cx="48" cy="12" r="4" fill="#ff5ec8" stroke="{INK}" stroke-width="2"/>'
            + eye2(48, 56, 9) + hi(38, 40, 7, 4, .45))


def s_zig():  # 水母形外星飞艇，触须摆
    return (''.join(f'<path d="M{x} 60 Q{x - 6} 76 {x} 90" stroke="#b7a8f0" stroke-width="5" fill="none" stroke-linecap="round"/>' for x in (30, 42, 54, 66))
            + f'<path d="M14 60 Q14 16 48 14 Q82 16 82 60 Q48 70 14 60Z" fill="url(#sm2)" stroke="{INK}" stroke-width="4"/>'
            f'<path d="M22 46 Q48 54 74 46" stroke="#ff5ec8" stroke-width="3" fill="none" opacity=".8"/>'
            + eye2(48, 36, 9) + hi(34, 26, 7, 4, .45))


def s_gunner():  # 小飞碟炮艇
    return (f'<rect x="32" y="74" width="10" height="26" rx="3" fill="#2e3248" stroke="{INK}" stroke-width="3"/>'
            f'<rect x="78" y="74" width="10" height="26" rx="3" fill="#2e3248" stroke="{INK}" stroke-width="3"/>'
            f'<ellipse cx="60" cy="66" rx="56" ry="20" fill="url(#sm)" stroke="{INK}" stroke-width="4"/>'
            + ''.join(f'<circle cx="{x}" cy="70" r="4" fill="#ffe14d" stroke="{INK}" stroke-width="1.5"/>' for x in (22, 42, 78, 98))
            + f'<path d="M30 58 Q60 6 90 58Z" fill="#7fd1f2" opacity=".85" stroke="{INK}" stroke-width="4"/>'
            + eye2(60, 42, 11) + hi(46, 28, 8, 5, .5))


def s_diver():  # 尖头外星冲刺艇
    return (f'<path d="M48 106 L18 34 Q48 0 78 34Z" fill="url(#sdv)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            f'<path d="M18 34 L2 26 L18 50 M78 34 L94 26 L78 50" stroke="{INK}" stroke-width="3" fill="#4f3f9a" stroke-linejoin="round"/>'
            f'<path d="M34 46 L48 86 L62 46" stroke="#7fd1f2" stroke-width="4" fill="none" stroke-linejoin="round"/>'
            + eye2(48, 36, 9) + hi(34, 26, 7, 4, .4))


def s_spinner():  # 带光环的旋转炮台
    s = (f'<ellipse cx="60" cy="60" rx="58" ry="20" fill="none" stroke="#ffe14d" stroke-width="5" opacity=".9"/>'
         f'<ellipse cx="60" cy="60" rx="58" ry="20" fill="none" stroke="{INK}" stroke-width="1.5"/>')
    s += ''.join(f'<rect x="{60 + math.cos(a) * 40 - 6:.1f}" y="{60 + math.sin(a) * 40 - 6:.1f}" width="12" height="12" rx="3" fill="#2e3248" stroke="{INK}" stroke-width="2.5"/>' for a in [k * math.pi / 3 for k in range(6)])
    return s + f'<circle cx="60" cy="60" r="38" fill="url(#sm2)" stroke="{INK}" stroke-width="4"/>' + eye2(60, 60, 13) + hi(46, 42, 10, 5, .4)


def s_tank():  # 太空货运舱：胶囊 + 推进器
    return (''.join(f'<path d="M{x - 8} 16 L{x + 8} 16 L{x + 4} 34 L{x - 4} 34Z" fill="#2e3248" stroke="{INK}" stroke-width="3"/>' + glow(x, 12, 9, '#7fd1f2', .7) for x in (50, 110))
            + f'<rect x="8" y="34" width="144" height="76" rx="38" fill="url(#sm)" stroke="{INK}" stroke-width="5"/>'
            + ''.join(f'<path d="M{x} 36 L{x} 108" stroke="{INK}" stroke-width="2" opacity=".4"/>' for x in (44, 116))
            + f'<path d="M14 72 L146 72" stroke="#ff5ec8" stroke-width="5"/>'
            f'<rect x="56" y="100" width="48" height="32" rx="10" fill="url(#sm2)" stroke="{INK}" stroke-width="4"/>'
            f'<rect x="50" y="128" width="12" height="18" rx="3" fill="#2e3248" stroke="{INK}" stroke-width="3"/><rect x="98" y="128" width="12" height="18" rx="3" fill="#2e3248" stroke="{INK}" stroke-width="3"/>'
            + eye2(80, 116, 9) + hi(46, 48, 22, 7, .4))


def s_mine():  # 蓝色刺球太空雷
    s = ''.join(f'<path d="M{48 + math.cos(a) * 24:.1f} {48 + math.sin(a) * 24:.1f} L{48 + math.cos(a) * 44:.1f} {48 + math.sin(a) * 44:.1f}" stroke="{INK}" stroke-width="7" stroke-linecap="round"/>'
                f'<path d="M{48 + math.cos(a) * 24:.1f} {48 + math.sin(a) * 24:.1f} L{48 + math.cos(a) * 42:.1f} {48 + math.sin(a) * 42:.1f}" stroke="#7fd1f2" stroke-width="3.5" stroke-linecap="round"/>' for a in [k * math.pi / 3 + .3 for k in range(6)])
    return s + f'<circle cx="48" cy="48" r="27" fill="url(#sm2)" stroke="{INK}" stroke-width="4"/><circle cx="48" cy="48" r="11" fill="#ff5ec8" stroke="{INK}" stroke-width="3"/><circle cx="48" cy="48" r="4.5" fill="#fff"/>' + hi(38, 36, 7, 4, .45)


def s_carrier():  # 外星母舰：大圆盘 + 舱口
    return (f'<ellipse cx="85" cy="78" rx="80" ry="34" fill="url(#sm)" stroke="{INK}" stroke-width="5"/>'
            f'<path d="M30 70 Q85 6 140 70Z" fill="url(#sm2)" stroke="{INK}" stroke-width="5"/>'
            + ''.join(f'<circle cx="{x}" cy="86" r="6" fill="#ffe14d" stroke="{INK}" stroke-width="2"/>' for x in (24, 50, 120, 146))
            + f'<rect x="62" y="92" width="46" height="36" rx="8" fill="#2e3248" stroke="{INK}" stroke-width="4"/>'
            + ''.join(f'<path d="M64 {y} L106 {y}" stroke="#ff5ec8" stroke-width="3"/>' for y in (102, 112, 122))
            + eye2(85, 48, 12) + hi(60, 40, 14, 6, .45))


def s_rock():  # 陨石：凹凸石头 + 岩浆裂缝
    pts = []
    rnd = random.Random(9)
    for k in range(11):
        a = k / 11 * math.pi * 2
        r = 40 * rnd.uniform(.82, 1.0)
        pts.append(f'{50 + math.cos(a) * r:.1f},{50 + math.sin(a) * r:.1f}')
    return (glow(50, 50, 46, '#ff9f1c', .25)
            + f'<polygon points="{" ".join(pts)}" fill="url(#rk)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            f'<path d="M26 40 L44 52 L38 70 M58 24 L54 46 L74 58" stroke="url(#lava)" stroke-width="5" fill="none" stroke-linejoin="round"/>'
            + ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#3a2f2a" opacity=".55"/>' for x, y, r in [(64, 36, 6), (32, 62, 5), (62, 72, 4)])
            + hi(36, 30, 9, 5, .35))


def s_shard():
    return (f'<path d="M4 24 L14 4 L28 10 L26 26Z" fill="url(#rk)" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            f'<path d="M10 20 L18 12" stroke="url(#lava)" stroke-width="3"/>')


def s_warp():  # 外星探头：菱形 + 绕一圈的光环（闪现时发光）
    return (f'<ellipse cx="48" cy="48" rx="44" ry="14" fill="none" stroke="#b06cff" stroke-width="4" opacity=".8" transform="rotate(-20 48 48)"/>'
            f'<path d="M48 6 L80 48 L48 90 L16 48Z" fill="url(#sm2)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            f'<path d="M48 6 L48 90 M16 48 L80 48" stroke="{INK}" stroke-width="2" opacity=".35"/>'
            + eye2(48, 48, 11) + hi(38, 30, 6, 4, .45))


S_ENEMY = {'puff': (96, 96, s_puff), 'zig': (96, 96, s_zig), 'gunner': (120, 110, s_gunner), 'diver': (96, 110, s_diver),
           'spinner': (120, 120, s_spinner), 'tank': (160, 150, s_tank), 'mine': (96, 96, s_mine), 'carrier': (170, 140, s_carrier),
           'rock': (100, 100, s_rock), 'shard': (32, 32, s_shard), 'warp': (96, 96, s_warp)}
for k, (w, h, fn) in S_ENEMY.items():
    save(P2, f's_{k}', w, h, fn(), SM + grad('sdv', '#ff8ad8', '#8a1f6a'))


# ═══════════════════════════════════════ 第二章 Boss
def b_satellite():  # 坏掉的卫星：中间机身 + 两大片太阳能板 + 碟形天线
    s = ''
    for x0 in (4, 176):
        s += f'<rect x="{x0}" y="96" width="80" height="70" fill="#2f4fa0" stroke="{INK}" stroke-width="5"/>'
        s += ''.join(f'<path d="M{x0 + k * 20} 96 L{x0 + k * 20} 166" stroke="#7fd1f2" stroke-width="2"/>' for k in range(1, 4))
        s += f'<path d="M{x0} 131 L{x0 + 80} 131" stroke="#7fd1f2" stroke-width="2"/>'
    s += f'<path d="M84 131 L176 131" stroke="{INK}" stroke-width="8"/>'
    s += f'<path d="M96 40 Q130 70 164 40" fill="#d9dde8" stroke="{INK}" stroke-width="5"/><path d="M130 52 L130 76" stroke="{INK}" stroke-width="5"/>' + glow(130, 40, 10, '#ff5ec8', .8)
    s += f'<rect x="82" y="72" width="96" height="130" rx="24" fill="url(#sm)" stroke="{INK}" stroke-width="6"/>'
    s += f'<path d="M86 100 L174 100" stroke="url(#gold)" stroke-width="8"/>'
    s += eye2(108, 140, 13) + eye2(152, 140, 13)
    s += f'<path d="M86 116 L118 126 M174 116 L142 126" stroke="{INK}" stroke-width="6" stroke-linecap="round"/>'
    s += f'<rect x="108" y="174" width="44" height="16" rx="5" fill="#2e3248" stroke="{INK}" stroke-width="3"/>'
    s += ''.join(f'<path d="M{x} 174 L{x} 190" stroke="#ffe14d" stroke-width="3"/>' for x in (116, 126, 136, 146))
    s += f'<path d="M100 202 L92 236 M160 202 L168 236" stroke="{INK}" stroke-width="7" stroke-linecap="round"/>'
    return s + hi(104, 86, 18, 6, .4)


def b_comet():  # 彗星兽：冰火大头 + 往上拖的尾巴
    tail = ''.join(f'<path d="M{130 + dx} 120 Q{130 + dx * 2} 50 {130 + dx * 3} 0" stroke="{c}" stroke-width="{w}" fill="none" stroke-linecap="round" opacity=".8"/>'
                   for dx, c, w in [(-30, '#7fd1f2', 22), (30, '#7fd1f2', 22), (0, '#ffffff', 30), (-14, '#b06cff', 12), (14, '#b06cff', 12)])
    s = tail + glow(130, 150, 110, '#7fd1f2', .3)
    s += f'<circle cx="130" cy="150" r="88" fill="url(#cm)" stroke="{INK}" stroke-width="6"/>'
    s += ''.join(f'<path d="M{130 + math.cos(a) * 80:.0f} {150 + math.sin(a) * 80:.0f} L{130 + math.cos(a) * 104:.0f} {150 + math.sin(a) * 104:.0f}" stroke="#ff9f1c" stroke-width="10" stroke-linecap="round"/>' for a in [k * math.pi / 5 + .3 for k in range(10)])
    s += eye2(100, 140, 17) + eye2(160, 140, 17)
    s += f'<path d="M74 106 L118 122 M186 106 L142 122" stroke="{INK}" stroke-width="8" stroke-linecap="round"/>'
    s += f'<path d="M96 196 Q130 176 164 196 L154 210 L142 198 L130 212 L118 198 L106 210Z" fill="#fff" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
    return s + hi(92, 100, 24, 10, .45)


def b_ufo():  # UFO Uncle：大飞碟 + 透明罩里的外星大叔（戴墨镜）
    s = glow(130, 210, 70, '#7bf2a8', .35)
    s += f'<path d="M96 196 L60 250 L200 250 L164 196Z" fill="#7bf2a8" opacity=".35"/>'
    s += f'<ellipse cx="130" cy="160" rx="124" ry="44" fill="url(#sm)" stroke="{INK}" stroke-width="6"/>'
    s += ''.join(f'<circle cx="{130 + math.cos(a) * 100:.0f}" cy="{164 + math.sin(a) * 26:.0f}" r="8" fill="#ffe14d" stroke="{INK}" stroke-width="2.5"/>' for a in [k * math.pi / 4 for k in range(8)] if math.sin(a) >= -0.2)
    s += f'<ellipse cx="130" cy="190" rx="70" ry="14" fill="#2e3248" stroke="{INK}" stroke-width="4"/>'
    s += f'<path d="M58 146 Q130 0 202 146Z" fill="#bfe9fb" opacity=".6" stroke="{INK}" stroke-width="5"/>'
    s += f'<ellipse cx="130" cy="106" rx="38" ry="42" fill="#7bf2a8" stroke="{INK}" stroke-width="4"/>'
    s += f'<path d="M108 64 Q100 40 92 34 M152 64 Q160 40 168 34" stroke="{INK}" stroke-width="4" fill="none"/><circle cx="92" cy="32" r="6" fill="#ff5ec8" stroke="{INK}" stroke-width="2"/><circle cx="168" cy="32" r="6" fill="#ff5ec8" stroke="{INK}" stroke-width="2"/>'
    s += f'<rect x="96" y="92" width="30" height="16" rx="6" fill="{INK}"/><rect x="134" y="92" width="30" height="16" rx="6" fill="{INK}"/><path d="M126 98 L134 98" stroke="{INK}" stroke-width="4"/>'
    s += hi(104, 96, 6, 3, .8) + hi(142, 96, 6, 3, .8)
    s += f'<path d="M112 128 Q130 138 148 128" stroke="{INK}" stroke-width="4" fill="none" stroke-linecap="round"/>'
    return s + hi(90, 60, 22, 8, .5)


def b_golem():  # 陨石巨人：岩石块拼成的大块头，裂缝里是岩浆
    s = ''
    for x, y, w, h, r in [(20, 120, 70, 90, -8), (170, 120, 70, 90, 8), (60, 40, 140, 70, 0), (50, 90, 160, 130, 0)]:
        s += f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="22" fill="url(#rk)" stroke="{INK}" stroke-width="6" transform="rotate({r} {x + w / 2} {y + h / 2})"/>'
    s += f'<path d="M70 120 L100 150 L86 190 M190 120 L162 152 L176 196 M120 60 L130 84 L146 66" stroke="url(#lava)" stroke-width="8" fill="none" stroke-linejoin="round"/>'
    s += ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#3a2f2a" opacity=".5"/>' for x, y, r in [(80, 200, 9), (190, 100, 7), (150, 200, 6)])
    s += glow(104, 140, 22, '#ffb43c', .6) + glow(156, 140, 22, '#ffb43c', .6)
    s += eye2(104, 140, 14) + eye2(156, 140, 14)
    s += f'<path d="M80 112 L120 124 M180 112 L140 124" stroke="{INK}" stroke-width="9" stroke-linecap="round"/>'
    s += f'<path d="M100 184 L160 184 L150 200 L110 200Z" fill="url(#lava)" stroke="{INK}" stroke-width="4"/>'
    return s + hi(96, 56, 26, 8, .3)


def b_grahan():  # 最终 Boss Eclipse King：日食机器——黑色圆盘 + 一圈日冕火焰 + 月岩身体 + 王冠
    s = glow(170, 160, 168, '#ffb43c', .22) + glow(170, 160, 140, '#ff9f1c', .3)
    for k in range(18):
        a = k * math.pi * 2 / 18
        r1, r2 = 118, 160 if k % 2 else 142
        s += f'<path d="M{170 + math.cos(a - .12) * r1:.0f} {160 + math.sin(a - .12) * r1:.0f} L{170 + math.cos(a) * r2:.0f} {160 + math.sin(a) * r2:.0f} L{170 + math.cos(a + .12) * r1:.0f} {160 + math.sin(a + .12) * r1:.0f}Z" fill="url(#crn)" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
    s += f'<circle cx="170" cy="160" r="122" fill="#f6f2e8" stroke="{INK}" stroke-width="6"/>'
    s += f'<circle cx="170" cy="160" r="112" fill="url(#ecl)" stroke="{INK}" stroke-width="4"/>'
    s += ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#000" opacity=".35"/>' for x, y, r in [(110, 110, 14), (236, 130, 10), (130, 230, 11), (220, 220, 8)])
    s += f'<path d="M118 66 L132 26 L154 52 L170 14 L186 52 L208 26 L222 66Z" fill="url(#gold)" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
    s += ''.join(f'<circle cx="{x}" cy="{y}" r="7" fill="{c}" stroke="{INK}" stroke-width="2"/>' for x, y, c in [(132, 46, '#ff5ec8'), (170, 36, '#7fd1f2'), (208, 46, '#ff5ec8')])
    s += eye2(132, 150, 22) + eye2(208, 150, 22)
    s += f'<path d="M96 108 L150 128 M244 108 L190 128" stroke="#ffb43c" stroke-width="10" stroke-linecap="round"/>'
    s += f'<path d="M96 108 L150 128 M244 108 L190 128" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>'
    s += f'<path d="M120 206 Q170 180 220 206 L208 226 L194 210 L182 230 L170 212 L158 230 L146 210 L132 226Z" fill="#ffe14d" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
    return s + hi(118, 92, 26, 10, .25)


B2_DEFS = SM + BOSS_DEFS + rgrad('cm', '#e8f8ff', '#5aa0d0') + rgrad('ecl', '#3a2f5a', '#0c0818', .5, .5) + grad('crn', '#ffe14d', '#ff6a1c')
for k, fn, w, h in (('satellite', b_satellite, 260, 260), ('comet', b_comet, 260, 260), ('ufo', b_ufo, 260, 260), ('golem', b_golem, 260, 260), ('grahan', b_grahan, 340, 340)):
    save(P2, f'boss_{k}', w, h, fn(), B2_DEFS)

# ═══════════════════════════════════════ 第二章武器
POD2 = {'laser': ('#38d9ff', '#e8fbff'), 'bijli': ('#ffe14d', '#4f7fff'), 'drone': ('#7bf2a8', '#2e3248')}
for w, (c1, c2) in POD2.items():
    save(P2, f'pod_{w}', 30, 56,
         f'<path d="M15 2 Q26 14 26 30 L26 48 Q15 54 4 48 L4 30 Q4 14 15 2Z" fill="{c1}" stroke="{INK}" stroke-width="3"/>'
         f'<rect x="4" y="30" width="22" height="6" fill="{c2}" stroke="{INK}" stroke-width="1.5"/>' + hi(10, 18, 3, 8, .55, -5))
save(P2, 'b_laser', 16, 70, '<rect x="2" y="2" width="12" height="66" rx="6" fill="url(#bl1)"/><rect x="5.5" y="4" width="5" height="60" rx="2.5" fill="#fff"/>',
     '<linearGradient id="bl1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8fbff"/><stop offset=".5" stop-color="#38d9ff"/><stop offset="1" stop-color="#38d9ff" stop-opacity="0"/></linearGradient>')
save(P2, 'b_orb', 26, 26, glow(13, 13, 12, '#7bf2a8', .45) + '<circle cx="13" cy="13" r="7" fill="#e9fff2" stroke="#1FA398" stroke-width="2"/>')
save(P2, 'drone', 44, 40,
     f'<ellipse cx="22" cy="12" rx="18" ry="4" fill="#d9dde8" opacity=".6" stroke="{INK}" stroke-width="1.5"/>'
     f'<rect x="20" y="12" width="4" height="8" fill="{INK}"/>'
     f'<path d="M6 26 L22 16 L38 26 L22 36Z" fill="#7bf2a8" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
     f'<circle cx="22" cy="26" r="5" fill="#ffe14d" stroke="{INK}" stroke-width="2"/>')
save(P2, 'wing', 60, 64,  # 无人机编队的僚机：小号拼装飞机
     f'<path d="M30 30 L4 46 Q2 52 8 52 L30 46 L52 52 Q58 52 56 46Z" fill="#7bf2a8" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
     f'<path d="M30 2 Q40 14 40 34 Q40 54 34 62 L26 62 Q20 54 20 34 Q20 14 30 2Z" fill="url(#gold)" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
     f'<ellipse cx="30" cy="26" rx="6" ry="9" fill="#7FD1F2" stroke="{INK}" stroke-width="2"/>',
     grad('gold', '#FFE07A', '#d49a1a'))
for name, col, inner in [
    ('w_laser', '#38d9ff', f'<rect x="28" y="12" width="8" height="34" rx="4" fill="#fff" stroke="{INK}" stroke-width="2.5"/><rect x="22" y="40" width="20" height="10" rx="3" fill="#8fa3c8" stroke="{INK}" stroke-width="2.5"/>'),
    ('w_bijli', '#ffe14d', f'<path d="M36 12 L22 34 L31 34 L27 52 L42 28 L33 28Z" fill="#fff" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>'),
    ('w_drone', '#7bf2a8', f'<ellipse cx="32" cy="22" rx="14" ry="3.5" fill="#fff" stroke="{INK}" stroke-width="2"/><rect x="30" y="22" width="4" height="7" fill="{INK}"/><path d="M18 36 L32 28 L46 36 L32 46Z" fill="#fff" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>'),
]:
    b, d = token(col, inner)
    save(P2, f'k_{name}', 64, 64, b, d)
# 第二章的炸弹：星星炸弹 Tara Bomb
TARA = (f'<polygon points="{star(32, 34, 26, 11)}" fill="url(#tara)" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/>'
        f'<circle cx="32" cy="34" r="7" fill="#fff" stroke="{INK}" stroke-width="2"/>' + sparkle(48, 12, 8, '#7FF2FF') + hi(24, 26, 4, 7, .5, -20))
save(P2, 'k_bomb2', 64, 64, glow(32, 34, 28, '#38d9ff', .3) + TARA, grad('tara', '#bff6ff', '#3f8fd8'))
save(P2, 'anaar2', 64, 64, TARA, grad('tara', '#bff6ff', '#3f8fd8'))

# 后 5 档大道具的子弹 / 效果
save(P2, 'sx_orb', 30, 44, glow(15, 18, 14, '#7bf2a8', .45) + '<path d="M15 2 Q24 14 15 42 Q6 14 15 2Z" fill="#e9fff2" stroke="#1FA398" stroke-width="2"/>')
save(P2, 'sx_beam', 64, 64,
     '<rect width="64" height="64" fill="url(#sxb)"/>',
     '<linearGradient id="sxb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#38d9ff" stop-opacity="0"/><stop offset=".25" stop-color="#38d9ff" stop-opacity=".8"/><stop offset=".5" stop-color="#ffffff"/><stop offset=".75" stop-color="#38d9ff" stop-opacity=".8"/><stop offset="1" stop-color="#38d9ff" stop-opacity="0"/></linearGradient>')
save(P2, 'sx_sun', 64, 64,
     '<rect width="64" height="64" fill="url(#sxs)"/>',
     '<linearGradient id="sxs" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffb43c" stop-opacity="0"/><stop offset=".2" stop-color="#ff9f1c" stop-opacity=".7"/><stop offset=".5" stop-color="#fff6c8"/><stop offset=".8" stop-color="#ff9f1c" stop-opacity=".7"/><stop offset="1" stop-color="#ffb43c" stop-opacity="0"/></linearGradient>')
save(P2, 'sx_hole', 200, 200,
     '<circle cx="100" cy="100" r="98" fill="url(#hl)"/>'
     + ''.join(f'<path d="M100 100 m{math.cos(a) * 20:.1f} {math.sin(a) * 20:.1f} Q{100 + math.cos(a + .9) * 80:.1f} {100 + math.sin(a + .9) * 80:.1f} {100 + math.cos(a + 1.7) * 92:.1f} {100 + math.sin(a + 1.7) * 92:.1f}" stroke="#ffb43c" stroke-width="5" fill="none" opacity=".7"/>' for a in [k * math.pi / 3 for k in range(6)])
     + '<circle cx="100" cy="100" r="30" fill="#000" stroke="#ffe14d" stroke-width="3"/>',
     '<radialGradient id="hl"><stop offset=".25" stop-color="#2b1446"/><stop offset=".6" stop-color="#b06cff" stop-opacity=".55"/><stop offset="1" stop-color="#b06cff" stop-opacity="0"/></radialGradient>')

# ═══════════════════════════════════════ 太空背景（第 51–75 关地球轨道，第 76–100 关接近月球）+ 平铺星空
for i, (top, bot) in enumerate((('#05061a', '#1a1450'), ('#020210', '#141238'))):
    rnd = random.Random(300 + i)
    stars = ''.join(f'<circle cx="{rnd.uniform(0, W_):.0f}" cy="{rnd.uniform(0, H_):.0f}" r="{rnd.uniform(.8, 2.4):.1f}" fill="#fff" opacity="{rnd.uniform(.3, .95):.2f}"/>' for _ in range(160))
    neb = '<g filter="url(#nb)">' + ''.join(f'<ellipse cx="{rnd.uniform(0, W_):.0f}" cy="{rnd.uniform(100, 800):.0f}" rx="{rnd.uniform(160, 300):.0f}" ry="{rnd.uniform(80, 160):.0f}" fill="{c}" opacity=".16" transform="rotate({rnd.uniform(-30, 30):.0f})"/>'
                  for c in ('#b06cff', '#ff5ec8', '#38d9ff', '#b06cff')) + '</g>'
    if i == 0:  # 地球的弧线 + 大气层
        cy = H_ + 760
        planet = (f'<circle cx="360" cy="{cy - 30}" r="1010" fill="#38d9ff" opacity=".22"/>'
                  f'<circle cx="360" cy="{cy}" r="990" fill="url(#earth)" stroke="#bfe9fb" stroke-width="6"/>'
                  '<g clip-path="url(#pc)">'
                  + ''.join(f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="#5BBA47" stroke="#3d8a33" stroke-width="4"/>' for x, y, rx, ry in [(140, 1100, 150, 46), (540, 1060, 130, 38), (380, 1230, 200, 50), (680, 1200, 90, 30)])
                  + ''.join(f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="16" fill="#fff" opacity=".75"/>' for x, y, rx in [(250, 1050, 100), (610, 1140, 120), (70, 1210, 90), (430, 1120, 70)])
                  + '</g>')
        d = (grad(f'sp{i}', top, bot) + grad('earth', '#4fb7ea', '#1d5fa8')
             + f'<clipPath id="pc"><circle cx="360" cy="{cy}" r="990"/></clipPath>')
    else:  # 大月亮从下面升起，表面有陨石坑
        planet = (f'<circle cx="420" cy="{H_ + 380}" r="640" fill="#fff6c8" opacity=".12"/>'
                  f'<circle cx="420" cy="{H_ + 400}" r="600" fill="url(#moon)"/>'
                  '<g clip-path="url(#pc)">'
                  + ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#8a8578" opacity=".45"/><circle cx="{x - r * .2:.0f}" cy="{y - r * .2:.0f}" r="{r * .75:.0f}" fill="#b8b2a2" opacity=".5"/>'
                            for x, y, r in [(160, 1140, 46), (330, 1010, 30), (560, 1050, 54), (690, 1200, 34), (420, 1200, 40), (250, 1250, 22)])
                  + '</g>')
        d = (grad(f'sp{i}', top, bot) + rgrad('moon', '#f3efe2', '#a8a292', .35, .2)
             + f'<clipPath id="pc"><circle cx="420" cy="{H_ + 400}" r="600"/></clipPath>')
    d += '<filter id="nb" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="40"/></filter>'
    save('jet_bg', f'bg_space_{i}', W_, H_, f'<rect width="{W_}" height="{H_}" fill="url(#sp{i})"/>{neb}{stars}{planet}', d)

for layer, (n, rmax) in enumerate(((60, 1.8), (26, 3.2))):  # 平铺星空：近的大而少、滚得快
    rnd = random.Random(400 + layer)
    st = ''
    for _ in range(n):
        x, y, r = rnd.uniform(0, W_), rnd.uniform(0, H_), rnd.uniform(.8, rmax)
        for dy in (-H_, 0, H_):
            if -10 < y + dy < H_ + 10:
                st += (f'<circle cx="{x:.0f}" cy="{y + dy:.0f}" r="{r:.1f}" fill="#fff" opacity=".9"/>' if r < 2.4
                       else f'<polygon points="{star(x, y + dy, r * 2.4, r * .5, 4, 0)}" fill="#fff" opacity=".9"/>')
    save('jet_bg', f'stars_{layer}', W_, H_, st)


# ═══════════════════════════════════════ 三架可选飞机（jet 图集）
# 卡车彩绘机沿用 art.py 的 jet / jet_flash / flame_* / b_spark*。
# Titli：轻快小飞机，细长机身 + 一对蝴蝶翅膀（紫青渐变 + 点点花纹），蓝色尾焰，青紫色细针子弹。
# Garuda：看广告解锁的金色新型战机。美术线程在 art3.py 里画正式版；没有 art3.py 时用这里的占位。
def ship_titli():
    lw = 'M66 64 Q34 30 10 46 Q0 70 22 86 Q40 92 66 84Z'  # 左上大翅
    lw2 = 'M66 88 Q40 96 26 116 Q30 134 50 128 Q62 118 66 100Z'  # 左下小翅
    mir = lambda d: f'<path d="{d}" transform="translate(140 0) scale(-1 1)"/>'
    wings = ''
    for d, g in ((lw, 'tw1'), (lw2, 'tw2')):
        wings += (f'<path d="{d}" fill="url(#{g})" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/>'
                  f'<g transform="translate(140 0) scale(-1 1)"><path d="{d}" fill="url(#{g})" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/></g>')
    dots = ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}" stroke="{INK}" stroke-width="1.4"/>'
                   for x, y, r, c in [(28, 60, 6, '#FFE07A'), (44, 50, 4, '#fff'), (22, 76, 3.5, '#ff8ad8'), (44, 112, 4, '#FFE07A'),
                                      (112, 60, 6, '#FFE07A'), (96, 50, 4, '#fff'), (118, 76, 3.5, '#ff8ad8'), (96, 112, 4, '#FFE07A')])
    veins = (f'<path d="M64 70 Q40 56 18 58 M64 76 Q42 76 20 80 M76 70 Q100 56 122 58 M76 76 Q98 76 120 80" stroke="#fff" stroke-width="2" opacity=".45" fill="none"/>')
    body = 'M70 8 Q82 30 82 80 Q82 126 74 146 L66 146 Q58 126 58 80 Q58 30 70 8Z'
    s = (f'<g opacity=".25" transform="translate(0 6)"><path d="{lw}" fill="{INK}"/>{mir(lw)}</g>'
         + wings + veins + dots
         # 两根触须一样的机炮
         + f'<path d="M64 26 Q54 12 50 4 M76 26 Q86 12 90 4" stroke="{INK}" stroke-width="3" fill="none"/>'
         f'<circle cx="50" cy="5" r="4" fill="#7FD1F2" stroke="{INK}" stroke-width="2"/><circle cx="90" cy="5" r="4" fill="#7FD1F2" stroke="{INK}" stroke-width="2"/>'
         f'<path d="M70 128 L52 150 L70 144 L88 150Z" fill="#7b5cff" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/>'
         f'<path d="{body}" fill="url(#tb)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
         + ''.join(f'<path d="M60 {y} Q70 {y + 5} 80 {y}" stroke="#7b5cff" stroke-width="3" fill="none"/>' for y in (96, 108, 120))
         + f'<ellipse cx="70" cy="58" rx="10" ry="18" fill="#bff6ff" stroke="{INK}" stroke-width="3"/>'
         f'<circle cx="70" cy="62" r="6.5" fill="#a0603a" stroke="{INK}" stroke-width="1.8"/>'
         f'<rect x="63" y="58" width="14" height="5" rx="2.5" fill="#ff5ec8" stroke="{INK}" stroke-width="1.4"/>'
         + hi(65, 46, 3, 7, .7, -10) + hi(64, 30, 3, 9, .45, -8))
    d = (grad('tw1', '#b9a4ff', '#2fc6d8') + grad('tw2', '#ff9ad8', '#7b5cff') + grad('tb', '#f4f7ff', '#9fb3e8'))
    return s, d, (body, lw, lw2)


def ship_garuda_ph():  # 占位：金色宽翼神鸟战机
    wing = 'M70 58 L4 96 Q0 108 10 112 L30 106 L36 118 L50 104 L70 100 L90 104 L104 118 L110 106 L130 112 Q140 108 136 96Z'
    body = 'M70 4 Q90 26 92 76 Q92 122 82 146 L58 146 Q48 122 48 76 Q50 26 70 4Z'
    tail = 'M70 124 L40 152 L58 146 L70 156 L82 146 L100 152Z'
    s = (f'<path d="{wing}" fill="{INK}" opacity=".25" transform="translate(0 6)"/>'
         f'<path d="{wing}" fill="url(#gw)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
         + ''.join(f'<path d="M{x} {y} L{x + dx} {y + 14}" stroke="#c23a1a" stroke-width="3" opacity=".7"/>'
                   for x, y, dx in [(24, 98, 2), (40, 92, 2), (56, 86, 2), (116, 98, -2), (100, 92, -2), (84, 86, -2)])
         + f'<path d="{tail}" fill="#c23a1a" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/>'
         f'<path d="{body}" fill="url(#gb)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
         f'<path d="M58 30 L70 22 L82 30" stroke="#c23a1a" stroke-width="4" fill="none"/>'
         f'<path d="M54 96 L70 106 L86 96" stroke="#c23a1a" stroke-width="4" fill="none"/>'
         + ''.join(bolt(x, y, 2) for x, y in [(56, 84), (84, 84)])
         + f'<ellipse cx="70" cy="60" rx="13" ry="20" fill="#ffb3a0" stroke="{INK}" stroke-width="3.5"/>'
         + sparkle(70, 40, 7) + hi(64, 50, 4, 9, .65, -10))
    d = grad('gw', '#ffe68a', '#e08a12') + grad('gb', '#fff3b0', '#f0a81c')
    return s, d, (body, wing, tail)


def flash_of(paths):
    return ''.join(f'<path d="{p}" fill="#fff"/>' for p in paths)


def flame(name, c1, c2, c3):
    for i, k in enumerate((1, .8)):
        save(P, f'{name}_{i}', 40, 80,
             f'<path d="M20 {78 * k:.0f} Q4 30 12 4 L28 4 Q36 30 20 {78 * k:.0f}Z" fill="url(#fl{name})"/>'
             f'<path d="M20 {54 * k:.0f} Q12 24 16 4 L24 4 Q28 24 20 {54 * k:.0f}Z" fill="#fff" opacity=".85"/>',
             f'<linearGradient id="fl{name}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{c1}"/><stop offset=".6" stop-color="{c2}"/><stop offset="1" stop-color="{c3}" stop-opacity="0"/></linearGradient>')


def sparks(tag, c1, c2):
    save(P, f'b_spark_{tag}', 24, 52,
         f'<path d="M12 2 Q19 20 12 50 Q5 20 12 2Z" fill="url(#bs{tag})"/><path d="M12 6 Q14.5 20 12 40 Q9.5 20 12 6Z" fill="#fff"/>',
         f'<linearGradient id="bs{tag}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".4" stop-color="{c1}"/><stop offset="1" stop-color="{c2}" stop-opacity="0"/></linearGradient>')
    save(P, f'b_spark2_{tag}', 40, 72,
         f'<path d="M20 2 Q34 26 20 70 Q6 26 20 2Z" fill="url(#bt{tag})"/><path d="M20 8 Q26 26 20 52 Q14 26 20 8Z" fill="#fff"/>' + sparkle(20, 16, 12),
         f'<linearGradient id="bt{tag}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="{c1}"/><stop offset="1" stop-color="{c2}" stop-opacity="0"/></linearGradient>')


b, d, paths = ship_titli()
save(P, 'ship_titli', 140, 160, b, d)
save(P, 'ship_titli_flash', 140, 160, flash_of(paths) + f'<path d="{paths[1]}" fill="#fff" transform="translate(140 0) scale(-1 1)"/><path d="{paths[2]}" fill="#fff" transform="translate(140 0) scale(-1 1)"/>')
flame('flame_titli', '#e9fbff', '#38d9ff', '#7b5cff')
sparks('titli', '#7FE8FF', '#9a6cff')
save(P, 'fx_titli', 24, 24, sparkle(12, 12, 10, '#bff6ff'))

_art3 = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'art3.py')
if os.path.exists(_art3):
    exec(open(_art3, encoding='utf-8').read())
else:
    b, d, paths = ship_garuda_ph()
    save(P, 'ship_garuda', 140, 160, b, d)
    save(P, 'ship_garuda_flash', 140, 160, flash_of(paths))
    flame('flame_garuda', '#fff6c8', '#FFC93C', '#F2542D')
    sparks('garuda', '#FFD24D', '#ff6a1c')
    save(P, 'fx_garuda', 24, 24, f'<path d="M12 2 Q20 10 12 22 Q4 10 12 2Z" fill="#FFD24D" stroke="#c27a12" stroke-width="1.5"/>')


# ═══════════════════════════════════════ 新小怪和小陷阱
def e_kite():  # 风筝机器人：菱形风筝 + 独眼 + 往上飘的蝴蝶结尾巴
    tail = ''.join(f'<path d="M{50 + dx} {y} l-7 -5 l0 10Z M{50 + dx} {y} l7 -5 l0 10Z" fill="{c}" stroke="{INK}" stroke-width="1.6"/>'
                   for dx, y, c in [(-4, 34, '#FFC93C'), (4, 22, '#E84A7F'), (-3, 10, '#5BBA47')])
    return (f'<path d="M50 44 Q44 30 50 20 Q56 10 50 2" stroke="{INK}" stroke-width="2" fill="none"/>' + tail
            + f'<path d="M50 40 L88 64 L50 98 L12 64Z" fill="url(#mt2)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            f'<path d="M50 40 L50 98 M12 64 L88 64" stroke="{INK}" stroke-width="2.4" opacity=".5"/>'
            f'<path d="M50 40 L88 64 L50 64Z" fill="#E84A7F" opacity=".75"/><path d="M50 64 L12 64 L50 98Z" fill="#FFC93C" opacity=".6"/>'
            + eye(50, 66, 9) + hi(36, 56, 6, 3, .45))


def s_zapper():  # 激光探头：六角机身 + 往下的红色透镜 + 两侧散热片
    hexp = ' '.join(f'{55 + math.cos(math.radians(a)) * 34:.1f},{50 + math.sin(math.radians(a)) * 34:.1f}' for a in range(30, 390, 60))
    return (f'<path d="M20 44 L2 30 L6 64Z M90 44 L108 30 L104 64Z" fill="#3f6f8a" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            f'<polygon points="{hexp}" fill="url(#sm)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            f'<rect x="43" y="78" width="24" height="16" rx="4" fill="#2a3550" stroke="{INK}" stroke-width="3"/>'
            + glow(55, 98, 12, '#ff4e6a', .45)
            + f'<circle cx="55" cy="96" r="7" fill="#ff8a9a" stroke="{INK}" stroke-width="2.5"/>'
            + eye2(55, 46, 10) + hi(42, 30, 7, 4, .45))


save(P, 'e_kite', 100, 100, e_kite(), DEFS)
save(P2, 's_zapper', 110, 110, s_zapper(), SM)
# 高压电线杆：中间那根横担对准电线；黄色闪电警示牌
save(P, 'trap_pole', 60, 120,
     f'<rect x="25" y="6" width="10" height="110" rx="3" fill="#6b6f80" stroke="{INK}" stroke-width="3"/>'
     f'<rect x="6" y="54" width="48" height="10" rx="3" fill="#4e5472" stroke="{INK}" stroke-width="3"/>'
     + ''.join(f'<rect x="{x}" y="44" width="8" height="12" rx="3" fill="#d9dde8" stroke="{INK}" stroke-width="2"/>' for x in (8, 44))
     + f'<path d="M30 76 L44 100 L16 100Z" fill="#FFC93C" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>'
     f'<path d="M31 82 L27 91 L32 91 L28 98" stroke="{INK}" stroke-width="2" fill="none"/>')
save(P2, 'trap_emitter', 70, 70,
     f'<circle cx="35" cy="35" r="28" fill="url(#sm)" stroke="{INK}" stroke-width="4"/>'
     + glow(35, 35, 16, '#ff4e6a', .4)
     + f'<circle cx="35" cy="35" r="10" fill="#ff8a9a" stroke="{INK}" stroke-width="2.5"/>' + hi(26, 24, 6, 3, .5), SM)

_armor = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'art_armor.py')
if os.path.exists(_armor):
    exec(open(_armor, encoding='utf-8').read())
