"""Jugaad Jet 敌人重装版（12-28 用户：Boss 和小兵太丑，加重甲、护盾、武器）。

由 art2.py 末尾 exec（文件存在才执行），和 art.py 共用 save / INK / grad / rgrad / hi / bolt / smoke 等工具。
帧名、画布尺寸和原来一样，同名帧覆盖旧图（pack.py 同名取最后一张），所以游戏代码和判定都不用改。

统一的重装语言：
- 钢甲：冷灰蓝钢板（上亮下暗）+ 深蓝描边 + 上沿一道亮边 + 铆钉；分块拼甲，接缝用深色线
- 黄铜：甲板镶边、眼眶、炮口箍
- 绯红：警示条、能量管
- 独眼：黄铜眼眶 + 深色眼窝 + 橙红发光瞳（比原来的绿眼凶）
- 武器：炮管一律朝下，带炮口制退器；Boss 前方有一道青色能量护盾
"""

# ───────────────────────────── 公用材质
AR_DEFS = (grad('ast', '#b9b6dc', '#55537e') + grad('ad', '#77719f', '#2f2d52') + grad('abr', '#ffe08a', '#c0831f')
           + grad('acr', '#ff6b7d', '#a3203a') + grad('abl', '#4a5274', '#1f2540', False)
           + grad('abk', '#e0714a', '#9c3a22') + rgrad('aeye', '#FFF6C2', '#FF4A1C', .5, .42) + rgrad('aglow', '#FFB347', '#FF4A1C', .5, .5)
           + '<radialGradient id="ashd" cx=".5" cy=".2" r=".9"><stop offset="0" stop-color="#9ff3ff" stop-opacity=".05"/>'
             '<stop offset=".6" stop-color="#5fd8ff" stop-opacity=".35"/><stop offset="1" stop-color="#bff6ff" stop-opacity=".75"/></radialGradient>')


def ar_eye(x, y, r, brass=True):
    """装甲独眼：黄铜眼眶（带螺栓）+ 深眼窝 + 发光瞳。"""
    s = ''
    if brass:
        s += f'<circle cx="{x}" cy="{y}" r="{r * 1.75:.1f}" fill="url(#abr)" stroke="{INK}" stroke-width="3"/>'
        s += ''.join(f'<circle cx="{x + math.cos(a) * r * 1.42:.1f}" cy="{y + math.sin(a) * r * 1.42:.1f}" r="{max(1.4, r * .12):.1f}" fill="#7a4e10"/>'
                     for a in [i * math.pi / 3 + math.pi / 6 for i in range(6)])
    s += (f'<circle cx="{x}" cy="{y}" r="{r * 1.18:.1f}" fill="#141a30" stroke="{INK}" stroke-width="2"/>'
          f'<circle cx="{x}" cy="{y}" r="{r * 1.05:.1f}" fill="#FF4A1C" opacity=".35"/>'
          f'<circle cx="{x}" cy="{y}" r="{r * .82:.1f}" fill="url(#aeye)"/>'
          f'<ellipse cx="{x}" cy="{y + r * .08:.1f}" rx="{r * .2:.1f}" ry="{r * .5:.1f}" fill="#3a0d06"/>'
          f'<circle cx="{x - r * .32:.1f}" cy="{y - r * .34:.1f}" r="{r * .2:.1f}" fill="#fff"/>')
    return s


def rivets(pts, r=2.4):
    return ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#dfe4f2" stroke="{INK}" stroke-width="1.2"/>' for x, y in pts)


def plate(d, fill='url(#ast)', sw=4, edge=None):
    """一块钢甲：填色 + 深描边；edge = 上沿亮边的路径（可选）。"""
    s = f'<path d="{d}" fill="{fill}" stroke="{INK}" stroke-width="{sw}" stroke-linejoin="round"/>'
    if edge:
        s += f'<path d="{edge}" stroke="#fff" stroke-width="2.5" fill="none" opacity=".55" stroke-linecap="round"/>'
    return s


def barrel(x, y, w, ln, muzzle=True):
    """朝下的炮管：(x, y) 是炮管顶端中点。"""
    s = (f'<rect x="{x - w / 2:.1f}" y="{y}" width="{w}" height="{ln}" rx="{w * .25:.1f}" fill="url(#abl)" stroke="{INK}" stroke-width="3"/>'
         f'<rect x="{x - w / 2 + w * .18:.1f}" y="{y + 3}" width="{w * .18:.1f}" height="{ln - 8}" rx="1" fill="#fff" opacity=".28"/>')
    if muzzle:
        mw = w * 1.4
        s += (f'<rect x="{x - mw / 2:.1f}" y="{y + ln - 6}" width="{mw:.1f}" height="{w * .7:.1f}" rx="{w * .2:.1f}" fill="url(#abr)" stroke="{INK}" stroke-width="2.5"/>'
              f'<rect x="{x - w * .22:.1f}" y="{y + ln - 4}" width="{w * .44:.1f}" height="{w * .5:.1f}" rx="1.5" fill="#141a30"/>')
    return s


def band(x, y, w, h=6):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="2" fill="url(#abr)" stroke="{INK}" stroke-width="2"/>'


HZ = '#ff6b7d'


def hazard(x, y, w, h, n=5):
    """警示斜条（第一章绯红，第二章青色，看 HZ）"""
    cid = f'hz{int(x)}{int(y)}'
    st = ''.join(f'<path d="M{x + i * w / n:.1f} {y + h} L{x + i * w / n + h:.1f} {y}" stroke="{HZ}" stroke-width="{w / n / 2.2:.1f}"/>' for i in range(-1, n + 1))
    return (f'<clipPath id="{cid}"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="2"/></clipPath>'
            f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="2" fill="#2b3250"/><g clip-path="url(#{cid})">{st}</g>'
            f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="2" fill="none" stroke="{INK}" stroke-width="2"/>')


def ar_smoke(x, y, r, op=.6):
    return smoke(x, y, r, op, '#7d7694')


def shield_arc(x0, x1, y, depth, hexes=True):
    """Boss 前方（下方）的弧形能量护盾"""
    mid = (x0 + x1) / 2
    d = f'M{x0} {y} Q{mid} {y + depth * 2} {x1} {y}'
    s = (f'<path d="{d} Q{mid} {y + depth * 1.2} {x0} {y}Z" fill="url(#ashd)"/>'
         f'<path d="{d}" stroke="#5fd8ff" stroke-width="12" fill="none" opacity=".4" stroke-linecap="round"/>'
         f'<path d="{d}" stroke="#bff6ff" stroke-width="3" fill="none" stroke-linecap="round"/>')
    if hexes:
        for i in range(1, 8):
            t = i / 8
            px = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * mid + t * t * x1
            py = (1 - t) ** 2 * y + 2 * (1 - t) * t * (y + depth * 2) + t * t * y - 7
            s += f'<polygon points="{" ".join(f"{px + math.cos(a) * 5:.1f},{py + math.sin(a) * 5:.1f}" for a in [k * math.pi / 3 for k in range(6)])}" fill="none" stroke="#bff6ff" stroke-width="1.4" opacity=".7"/>'
    return s


# ───────────────────────────── 小兵
def a_puff():  # 96×96 装甲无人机：头盔罩 + 护环旋翼 + 下挂机枪
    rotor = ''.join(
        f'<rect x="{x - 3}" y="30" width="6" height="18" fill="#2b3250" stroke="{INK}" stroke-width="1.5"/>'
        f'<ellipse cx="{x}" cy="30" rx="19" ry="7" fill="#d9e6ff" opacity=".45" stroke="{INK}" stroke-width="2.5"/>'
        f'<ellipse cx="{x}" cy="30" rx="19" ry="7" fill="none" stroke="url(#abr)" stroke-width="2"/>'
        f'<circle cx="{x}" cy="30" r="3" fill="{INK}"/>' for x in (20, 76))
    return (ar_smoke(48, 10, 12, .5) + rotor
            + plate('M22 46 H74 L70 56 H26Z', 'url(#ad)', 3)
            + barrel(48, 74, 9, 18)
            + f'<circle cx="48" cy="58" r="25" fill="url(#ast)" stroke="{INK}" stroke-width="4"/>'
            # 头盔罩（上半）+ 黄铜镶边
            + plate('M23 56 Q23 31 48 31 Q73 31 73 56 L66 58 Q48 50 30 58Z', 'url(#ad)', 3, 'M30 46 Q36 36 48 35')
            + f'<path d="M24 57 Q48 48 72 57" stroke="url(#abr)" stroke-width="4" fill="none"/>'
            + rivets([(34, 74), (62, 74)], 2)
            + ar_eye(48, 64, 8))


def a_zig():  # 96×96 刀翼烟罐：后掠钢刀翼（绯红刃口）+ 三道箍的胶囊
    wing = 'M28 44 L2 26 L6 40 L0 56 L28 64Z'
    return (ar_smoke(48, 9, 11, .5)
            + plate(wing, 'url(#ad)', 3) + f'<path d="M2 26 L6 40 L0 56" stroke="#ff6b7d" stroke-width="3" fill="none"/>'
            + f'<g transform="translate(96 0) scale(-1 1)">{plate(wing, "url(#ad)", 3)}<path d="M2 26 L6 40 L0 56" stroke="#ff6b7d" stroke-width="3" fill="none"/></g>'
            + barrel(38, 76, 6, 14, False) + barrel(58, 76, 6, 14, False)
            + plate('M28 38 Q28 20 48 20 Q68 20 68 38 V70 Q68 86 48 86 Q28 86 28 70Z', 'url(#ast)', 4, 'M34 34 Q36 26 46 24')
            + band(26, 36, 44) + band(26, 70, 44)
            + plate('M32 46 H64 V62 H32Z', '#141a30', 2)
            + ar_eye(48, 54, 7, False)
            + rivets([(32, 79), (64, 79)], 1.8))


def a_gunner():  # 120×120 炮艇：宽装甲船体 + 炮塔圆顶 + 两门带制退器的重炮
    return (ar_smoke(28, 12, 11, .5) + ar_smoke(92, 12, 11, .5)
            + f'<rect x="22" y="12" width="12" height="20" fill="url(#ad)" stroke="{INK}" stroke-width="2.5"/><rect x="86" y="12" width="12" height="20" fill="url(#ad)" stroke="{INK}" stroke-width="2.5"/>'
            + barrel(30, 78, 13, 34) + barrel(90, 78, 13, 34)
            # 侧翼装甲鳍
            + plate('M14 50 L0 72 L4 88 L20 80Z', 'url(#ad)', 3) + plate('M106 50 L120 72 L116 88 L100 80Z', 'url(#ad)', 3)
            + plate('M10 50 Q60 18 110 50 L104 80 Q60 96 16 80Z', 'url(#ast)', 4, 'M20 48 Q40 34 60 32')
            + f'<path d="M14 60 Q60 50 106 60" stroke="{INK}" stroke-width="2" fill="none" opacity=".5"/>'
            + hazard(22, 64, 76, 8, 7)
            + rivets([(22, 56), (98, 56), (30, 80), (90, 80)])
            # 炮塔圆顶
            + plate('M38 46 Q38 26 60 26 Q82 26 82 46Z', 'url(#ad)', 3.5, 'M44 40 Q46 32 56 30')
            + band(36, 44, 48, 5)
            + ar_eye(60, 76, 9))


def a_diver():  # 96×110 装甲飞镖：深钢箭头 + 绯红面板 + 黄铜刃边 + 机头尖刺朝下
    return (plate('M14 26 L0 10 L6 34 Z', 'url(#ad)', 3) + plate('M82 26 L96 10 L90 34Z', 'url(#ad)', 3)
            + plate('M48 108 L12 30 Q48 2 84 30Z', 'url(#ad)', 4)
            + plate('M48 96 L22 36 Q48 16 74 36Z', 'url(#acr)', 3, 'M28 36 Q40 24 50 22')
            + f'<path d="M12 30 L48 108 L84 30" stroke="url(#abr)" stroke-width="3" fill="none" stroke-linejoin="round" opacity=".9"/>'
            + f'<path d="M48 54 L48 92" stroke="{INK}" stroke-width="2.5"/>'
            + plate('M40 84 L48 108 L56 84Z', 'url(#abr)', 2.5)
            + plate('M30 30 Q48 18 66 30 L60 44 H36Z', '#141a30', 2.5)
            + ar_eye(48, 36, 6)
            + rivets([(30, 50), (66, 50)], 1.8))


# ───────────────────────────── Boss（260×260）
def ab_chimney():  # 烟雾堡垒：三根装甲排烟塔 + 重甲锅炉 + 双肩重炮 + 腹部转管炮 + 能量护盾
    stacks = ''
    for x, w, top in ((78, 30, 28), (130, 36, 14), (182, 30, 28)):
        bricks = ''.join(f'<path d="M{x - w / 2} {yy} H{x + w / 2}" stroke="#7a3320" stroke-width="1.6"/>' for yy in range(top + 20, 92, 9))
        bricks += ''.join(f'<path d="M{x - w / 2 + (8 if (yy // 9) % 2 else 15)} {yy} V{yy + 9}" stroke="#7a3320" stroke-width="1.6"/>' for yy in range(top + 20, 88, 9))
        stacks += (plate(f'M{x - w / 2} {top + 8} H{x + w / 2} V92 H{x - w / 2}Z', 'url(#abk)', 3.5) + bricks
                   + band(x - w / 2 - 1, top + 30, w + 2, 5) + band(x - w / 2 - 1, top + 52, w + 2, 5)
                   + plate(f'M{x - w / 2 - 6} {top} H{x + w / 2 + 6} V{top + 12} H{x - w / 2 - 6}Z', 'url(#abr)', 3)
                   + f'<rect x="{x - w / 2 + 3}" y="{top + 2}" width="{w - 6}" height="5" fill="#141a30"/>')
    smk = ar_smoke(78, 16, 16, .55) + ar_smoke(130, 4, 18, .55) + ar_smoke(182, 16, 16, .55)
    pod = lambda flip: (  # noqa: E731
        f'<g transform="{"translate(260 0) scale(-1 1)" if flip else ""}">'
        + barrel(30, 168, 20, 62)
        + plate('M4 112 Q4 98 18 98 H50 Q60 98 60 110 V172 Q60 182 50 182 H14 Q4 182 4 170Z', 'url(#ast)', 4, 'M12 104 H48')
        + hazard(10, 150, 44, 10, 5)
        + rivets([(14, 112), (50, 112), (14, 138), (50, 138)])
        + '</g>')
    return (smk + stacks
            # 主体锅炉
            + plate('M42 84 H218 Q240 84 240 106 V176 Q240 204 212 210 H48 Q20 204 20 176 V106 Q20 84 42 84Z', 'url(#ast)', 5)
            # 顶部护甲罩 + 黄铜镶边
            + plate('M36 84 H224 L236 110 H24Z', 'url(#ad)', 4, 'M42 90 H150')
            + f'<path d="M24 110 H236" stroke="url(#abr)" stroke-width="5"/>'
            + rivets([(40 + i * 30, 98) for i in range(7)], 2.6)
            # 腹部楔形甲 + 绯红警示
            + plate('M52 196 L130 228 L208 196 L208 208 L130 242 L52 208Z', 'url(#ad)', 4)
            + f'<path d="M66 204 L130 230 L194 204" stroke="#ff6b7d" stroke-width="4" fill="none"/>'
            # 腹部三管转管炮
            + plate('M112 222 H148 V236 H112Z', 'url(#ad)', 3)
            + barrel(120, 232, 9, 24, False) + barrel(130, 234, 9, 24, False) + barrel(140, 232, 9, 24, False)
            + band(110, 246, 40, 6)
            # 怒眉装甲 + 双眼 + 胡子 + 口栅
            + ar_eye(98, 150, 14) + ar_eye(162, 150, 14)
            + plate('M54 112 L124 126 L130 120 L136 126 L206 112 L208 124 L138 140 H122 L52 124Z', 'url(#ad)', 3.5, 'M62 117 L120 129')
            + f'<path d="M84 190 Q100 172 130 182 Q160 172 176 190 Q160 186 130 194 Q100 186 84 190Z" fill="#2a2440" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            + f'<rect x="108" y="166" width="44" height="14" rx="4" fill="url(#aglow)" stroke="{INK}" stroke-width="2.5"/>'
            + ''.join(f'<path d="M{x} 167 V179" stroke="{INK}" stroke-width="3"/>' for x in (117, 126, 135, 144))
            + hi(60, 96, 22, 5, .35, -8)
            + pod(False) + pod(True)
            + shield_arc(44, 216, 224, 14))


def ar_face(cx, cy, s=1, mustache=True, grille=True):
    """Boss 脸：两只装甲眼 + 怒眉甲 + 胡子 + 发光口栅"""
    f = ar_eye(cx - 32 * s, cy, 13 * s) + ar_eye(cx + 32 * s, cy, 13 * s)
    f += plate(f'M{cx - 76 * s} {cy - 38 * s} L{cx - 6 * s} {cy - 24 * s} L{cx} {cy - 30 * s} L{cx + 6 * s} {cy - 24 * s} L{cx + 76 * s} {cy - 38 * s}'
               f' L{cx + 78 * s} {cy - 26 * s} L{cx + 8 * s} {cy - 10 * s} H{cx - 8 * s} L{cx - 78 * s} {cy - 26 * s}Z', 'url(#ad)', 3.5 * s)
    if grille:
        f += (f'<rect x="{cx - 22 * s:.1f}" y="{cy + 18 * s:.1f}" width="{44 * s:.1f}" height="{14 * s:.1f}" rx="{4 * s:.1f}" fill="url(#aglow)" stroke="{INK}" stroke-width="2.5"/>'
              + ''.join(f'<path d="M{cx + dx * s:.1f} {cy + 19 * s:.1f} V{cy + 31 * s:.1f}" stroke="{INK}" stroke-width="3"/>' for dx in (-13, -4, 5, 14)))
    if mustache:
        f += (f'<path d="M{cx - 46 * s} {cy + 42 * s} Q{cx - 30 * s} {cy + 24 * s} {cx} {cy + 34 * s} Q{cx + 30 * s} {cy + 24 * s} {cx + 46 * s} {cy + 42 * s}'
              f' Q{cx + 30 * s} {cy + 38 * s} {cx} {cy + 46 * s} Q{cx - 30 * s} {cy + 38 * s} {cx - 46 * s} {cy + 42 * s}Z" fill="#2a2440" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>')
    return f


def a_spinner():  # 120×120 装甲炮塔盘（整张转）：八门放射炮管 + 钢环 + 黄铜螺栓 + 独眼
    s = ''
    for i in range(8):
        a = i * 45
        s += f'<g transform="rotate({a} 60 60)">' + barrel(60, 92, 12, 24) + '</g>'
    s += f'<circle cx="60" cy="60" r="44" fill="url(#ast)" stroke="{INK}" stroke-width="4"/>'
    s += ''.join(f'<path d="M{60 + math.cos(a) * 30:.1f} {60 + math.sin(a) * 30:.1f} L{60 + math.cos(a) * 44:.1f} {60 + math.sin(a) * 44:.1f}" stroke="{INK}" stroke-width="2" opacity=".6"/>'
                 for a in [i * math.pi / 4 + math.pi / 8 for i in range(8)])
    s += f'<circle cx="60" cy="60" r="30" fill="url(#ad)" stroke="{INK}" stroke-width="3"/>'
    s += f'<circle cx="60" cy="60" r="30" fill="none" stroke="url(#abr)" stroke-width="4"/>'
    s += rivets([(60 + math.cos(a) * 37, 60 + math.sin(a) * 37) for a in [i * math.pi / 4 + math.pi / 8 for i in range(8)]], 2.2)
    return s + ar_eye(60, 60, 10) + hi(42, 36, 10, 4, .4)


def a_tank():  # 160×150 装甲飞艇：分段钢肋气囊 + 黄铜箍 + 装甲吊舱 + 双炮
    ribs = ''.join(f'<path d="M{x} 36 Q{x + 8} 72 {x} 108" stroke="{INK}" stroke-width="2.5" fill="none" opacity=".55"/>' for x in (36, 58, 102, 124))
    return (ar_smoke(52, 10, 12, .5) + ar_smoke(108, 10, 12, .5)
            + ''.join(f'<rect x="{x - 7}" y="12" width="14" height="26" fill="url(#ad)" stroke="{INK}" stroke-width="3"/>' + band(x - 9, 12, 18, 5) for x in (52, 108))
            + plate('M8 60 L0 50 L4 86 L12 80Z', 'url(#ad)', 3) + plate('M152 60 L160 50 L156 86 L148 80Z', 'url(#ad)', 3)
            + f'<ellipse cx="80" cy="72" rx="72" ry="38" fill="url(#ast)" stroke="{INK}" stroke-width="5"/>'
            + ribs + band(76, 34, 8, 76)
            + f'<path d="M14 64 Q80 50 146 64" stroke="#fff" stroke-width="3" opacity=".35" fill="none"/>'
            + hazard(30, 80, 100, 9, 9)
            + rivets([(20, 72), (140, 72), (44, 98), (116, 98)])
            + barrel(56, 116, 12, 30) + barrel(104, 116, 12, 30)
            + plate('M50 100 H110 L116 126 Q80 140 44 126Z', 'url(#ad)', 4, 'M54 106 H100')
            + ar_eye(80, 118, 9))


def a_mine():  # 96×96 刺球雷（整张转）：装甲球 + 八根钢刺（黄铜底座）+ 绯红核心
    s = ''
    for i in range(8):
        a = i * 45 + 22.5
        s += (f'<g transform="rotate({a} 48 48)">'
              f'<path d="M43 20 L48 2 L53 20Z" fill="url(#ast)" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>'
              f'<rect x="41" y="18" width="14" height="6" rx="2" fill="url(#abr)" stroke="{INK}" stroke-width="1.8"/></g>')
    s += f'<circle cx="48" cy="48" r="27" fill="url(#ad)" stroke="{INK}" stroke-width="4"/>'
    s += f'<circle cx="48" cy="48" r="21" fill="none" stroke="#ff6b7d" stroke-width="3" stroke-dasharray="6 5"/>'
    s += f'<circle cx="48" cy="48" r="13" fill="url(#aglow)" stroke="{INK}" stroke-width="3"/><circle cx="48" cy="48" r="5" fill="#fff6c2"/>'
    return s + hi(36, 34, 7, 3.5, .45)


def a_carrier():  # 170×150 飞行要塞工厂：装甲锯齿顶 + 两侧炮塔 + 警示条舱门
    roof = ''.join(plate(f'M{x} 48 L{x + 22} 26 L{x + 22} 48Z', 'url(#ad)', 3) for x in range(20, 140, 24))
    turret = lambda x: (barrel(x, 108, 11, 34) + plate(f'M{x - 16} 96 Q{x - 16} 82 {x} 82 Q{x + 16} 82 {x + 16} 96 V112 H{x - 16}Z', 'url(#ad)', 3)  # noqa: E731
                        + band(x - 17, 108, 34, 5))
    return (ar_smoke(40, 12, 14, .55) + ar_smoke(132, 8, 15, .55)
            + f'<rect x="31" y="8" width="18" height="40" fill="url(#abk)" stroke="{INK}" stroke-width="3"/><rect x="123" y="4" width="18" height="44" fill="url(#abk)" stroke="{INK}" stroke-width="3"/>'
            + band(29, 8, 22, 5) + band(121, 4, 22, 5)
            + roof
            + plate('M10 58 Q10 46 22 46 H148 Q160 46 160 58 V124 Q160 136 148 136 H22 Q10 136 10 124Z', 'url(#ast)', 5, 'M18 54 H120')
            + f'<path d="M10 70 H160" stroke="url(#abr)" stroke-width="4"/>'
            + rivets([(20 + i * 26, 60) for i in range(6)], 2.2)
            + plate('M58 86 H112 V136 H58Z', '#1d2240', 4)
            + ''.join(f'<path d="M60 {y} L110 {y}" stroke="#ff6b7d" stroke-width="4"/>' for y in (98, 110, 122))
            + turret(30) + turret(140)
            + ar_eye(85, 82, 9))


def ab_pankha():  # 风暴战扇：厚钢壳 + 四个装甲托架 + 绯红刃口扇叶 + 装甲轮毂 + 两门侧炮 + 护盾
    blades = ''
    for i in range(5):
        a = i * 72
        blades += (f'<g transform="rotate({a} 130 126)">'
                   f'<path d="M130 126 Q150 76 132 34 Q112 60 118 120Z" fill="url(#ad)" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
                   f'<path d="M132 34 Q150 76 130 126" stroke="#ff6b7d" stroke-width="3" fill="none"/></g>')
    brackets = ''.join(f'<g transform="rotate({a} 130 126)">' + plate('M112 2 H148 L144 24 H116Z', 'url(#abr)', 3) + rivets([(122, 12), (138, 12)], 2) + '</g>'
                       for a in (45, 135, 225, 315))
    side = lambda flip: (f'<g transform="{"translate(260 0) scale(-1 1)" if flip else ""}">'  # noqa: E731
                         + barrel(26, 176, 18, 58) + plate('M4 150 Q4 140 14 140 H40 Q48 140 48 150 V190 H4Z', 'url(#ast)', 4, 'M10 146 H38')
                         + hazard(10, 172, 32, 9, 4) + '</g>')
    return (side(False) + side(True)
            + f'<circle cx="130" cy="126" r="112" fill="url(#ast)" stroke="{INK}" stroke-width="6"/>'
            + f'<circle cx="130" cy="126" r="96" fill="#1d2240" stroke="{INK}" stroke-width="4"/>'
            + ''.join(f'<circle cx="130" cy="126" r="{r}" fill="none" stroke="#3c4370" stroke-width="2"/>' for r in (52, 76))
            + blades
            + f'<path d="M34 126 H226 M130 30 V222" stroke="#5a628c" stroke-width="3" opacity=".7"/>'
            + rivets([(130 + math.cos(a) * 104, 126 + math.sin(a) * 104) for a in [i * math.pi / 6 for i in range(12)]], 3)
            + brackets
            + f'<circle cx="130" cy="126" r="38" fill="url(#ast)" stroke="{INK}" stroke-width="5"/>'
            + f'<circle cx="130" cy="126" r="38" fill="none" stroke="url(#abr)" stroke-width="5"/>'
            + ar_eye(130, 126, 17)
            + hi(76, 58, 30, 9, .35)
            + shield_arc(50, 210, 226, 13))


def ab_genset():  # 发电王：黄铜框装甲箱 + 排气王冠 + 两肩特斯拉线圈 + 闪电胸甲 + 护盾
    crown = ''.join(plate(f'M{x - 9} {y} H{x + 9} V64 H{x - 9}Z', 'url(#abr)', 3) + band(x - 11, y, 22, 6)
                    + ar_smoke(x, y - 8, 11, .5) for x, y in ((74, 26), (102, 12), (130, 4), (158, 12), (186, 26)))
    coil = lambda flip: (f'<g transform="{"translate(260 0) scale(-1 1)" if flip else ""}">'  # noqa: E731
                         + plate('M6 96 H44 V150 H6Z', 'url(#ad)', 4)
                         + ''.join(band(2, y, 46, 6) for y in (104, 118, 132))
                         + f'<circle cx="25" cy="86" r="14" fill="url(#aglow)" stroke="{INK}" stroke-width="3"/>'
                         + f'<path d="M25 72 L18 58 L28 60 L22 44" stroke="#FFE14D" stroke-width="3.5" fill="none" stroke-linejoin="round"/>'
                         + barrel(25, 150, 16, 50) + '</g>')
    return (crown
            + plate('M30 60 H230 Q244 60 244 74 V206 Q244 222 228 222 H32 Q16 222 16 206 V74 Q16 60 30 60Z', 'url(#abr)', 6)
            + plate('M32 76 H228 V208 H32Z', 'url(#ast)', 3, 'M40 82 H160')
            + rivets([(26, 70), (234, 70), (26, 212), (234, 212)], 3.2)
            + ''.join(f'<path d="M44 {y} H92 M168 {y} H216" stroke="{INK}" stroke-width="4" opacity=".55"/>' for y in range(172, 204, 9))
            + plate('M100 168 H160 L154 206 H106Z', 'url(#ad)', 3.5)
            + f'<path d="M134 172 L120 190 L134 188 L124 204" stroke="#FFE14D" stroke-width="5" fill="none" stroke-linejoin="round"/>'
            + ar_face(130, 126, .95, mustache=False, grille=False)
            + coil(False) + coil(True)
            + hi(70, 90, 26, 7, .35)
            + shield_arc(56, 204, 226, 13))


def ab_tanker():  # 装甲油罐车：钢箍油罐 + 卡车彩绘甲板 + 装甲车头 + 两侧喷火口 + 护盾
    return (ar_smoke(60, 22, 18, .55) + ar_smoke(200, 22, 18, .55)
            + ''.join(plate(f'M{x - 10} 28 H{x + 10} V70 H{x - 10}Z', 'url(#ad)', 3) + band(x - 12, 28, 24, 6) for x in (60, 200))
            + barrel(18, 128, 16, 52) + barrel(242, 128, 16, 52)
            + plate('M74 60 H186 Q246 60 246 120 Q246 180 186 180 H74 Q14 180 14 120 Q14 60 74 60Z', 'url(#ast)', 6)
            + ''.join(band(x, 62, 10, 116) for x in (56, 194))
            + f'<path d="M28 84 Q130 70 232 84" stroke="#fff" stroke-width="4" opacity=".35" fill="none"/>'
            + plate('M70 96 H190 V114 H70Z', 'url(#acr)', 3)
            + ''.join(f'<path d="M{x} 114 L{x + 6} 124 L{x + 12} 114Z" fill="#5BBA47" stroke="{INK}" stroke-width="1.5"/>' for x in range(72, 186, 12))
            + rivets([(36, 120), (224, 120), (86, 150), (174, 150)], 3)
            + plate('M56 160 Q56 150 68 150 H192 Q204 150 204 160 V230 Q204 244 190 244 H70 Q56 244 56 230Z', 'url(#ad)', 6, 'M64 158 H150')
            + plate('M72 166 H188 V204 H72Z', '#1d2240', 3)
            + ar_eye(104, 185, 11) + ar_eye(156, 185, 11)
            + plate('M70 158 L126 168 L130 162 L134 168 L190 158 L190 166 L136 176 H124 L70 166Z', 'url(#ast)', 3)
            + ''.join(f'<path d="M{x} 214 V236" stroke="{INK}" stroke-width="4"/>' for x in range(84, 180, 12))
            + ''.join(f'<circle cx="{x}" cy="238" r="8" fill="url(#aglow)" stroke="{INK}" stroke-width="3"/>' for x in (70, 190))
            + shield_arc(70, 190, 240, 8, False))


def ab_kabaad():  # 破烂战王：拼补装甲 + 带刺轮胎 + 锅盔加黄铜冠 + 吸铁钳臂 + 护盾
    def tire(x):
        spikes = ''.join(f'<g transform="rotate({a} {x} 196)"><path d="M{x - 5} 156 L{x} 144 L{x + 5} 156Z" fill="url(#ast)" stroke="{INK}" stroke-width="2"/></g>' for a in range(0, 360, 40))
        return (spikes + f'<circle cx="{x}" cy="196" r="40" fill="#1d2240" stroke="{INK}" stroke-width="6"/>'
                + f'<circle cx="{x}" cy="196" r="18" fill="url(#ast)" stroke="{INK}" stroke-width="3"/>' + rivets([(x, 186), (x - 9, 201), (x + 9, 201)], 2.4))
    return (tire(52) + tire(208)
            + plate('M30 74 L230 58 L240 184 L20 190Z', 'url(#rust)', 6)
            + plate('M38 84 L120 78 L124 132 L42 138Z', 'url(#ast)', 3, 'M46 90 L112 85')
            + plate('M136 76 L222 70 L226 128 L140 134Z', 'url(#ad)', 3, 'M144 82 L214 77')
            + plate('M28 150 L232 140 L236 160 L30 170Z', 'url(#abr)', 3)
            + hazard(96, 146, 70, 10, 6)
            + rivets([(44, 88), (114, 82), (144, 82), (216, 76), (38, 176), (222, 172), (130, 178)], 3)
            # 锅盔 + 黄铜冠
            + plate('M78 34 Q130 -4 182 34 L172 64 L88 66Z', 'url(#ast)', 5, 'M92 30 Q110 14 130 12')
            + plate('M84 32 L96 14 L108 30 L120 8 L130 26 L140 8 L152 30 L164 14 L176 32Z', 'url(#abr)', 3)
            + ar_face(130, 114, .9, mustache=True, grille=False)
            + barrel(130, 182, 18, 44)
            + hi(66, 80, 24, 6, .35)
            + shield_arc(70, 190, 232, 10, False))


# ───────────────────────────── 存图（覆盖原帧）
for k, (w, h, fn) in {'puff': (96, 96, a_puff), 'zig': (96, 96, a_zig), 'gunner': (120, 120, a_gunner),
                      'diver': (96, 110, a_diver), 'spinner': (120, 120, a_spinner), 'tank': (160, 150, a_tank),
                      'mine': (96, 96, a_mine), 'carrier': (170, 150, a_carrier)}.items():
    save(P, f'e_{k}', w, h, fn(), AR_DEFS)
for k, fn in (('chimney', ab_chimney), ('pankha', ab_pankha), ('genset', ab_genset), ('tanker', ab_tanker), ('kabaad', ab_kabaad)):
    save(P, f'boss_{k}', 260, 260, fn(), AR_DEFS + grad('rust', '#c98a52', '#7a4a28'))


# ═══════════════════════════════ 第二章（太空，jet2 图集）+ 第 50 关大 Boss
# 同一套重装语言，换太空配色：青钢甲、青色能量条、品红发光眼（和第一章的橙红眼区分）。渐变 id 和第一章一样，只换颜色。
AR_DEFS2 = (grad('ast', '#b4dbe6', '#45698f') + grad('ad', '#5f7aa6', '#222a52') + grad('abr', '#ffe08a', '#c0831f')
            + grad('acr', '#8ff4ff', '#1e8fb8') + grad('abl', '#4a5a84', '#1b2240', False) + grad('abk', '#e0714a', '#9c3a22')
            + rgrad('aeye', '#FFE6FA', '#E0309A', .5, .42) + rgrad('aglow', '#8ff4ff', '#2a7fff', .5, .5)
            + '<radialGradient id="ashd" cx=".5" cy=".2" r=".9"><stop offset="0" stop-color="#e9b8ff" stop-opacity=".05"/>'
              '<stop offset=".6" stop-color="#c77dff" stop-opacity=".35"/><stop offset="1" stop-color="#f0d8ff" stop-opacity=".75"/></radialGradient>'
            + grad('lava', '#ffb43c', '#c23a1a') + grad('rk', '#9a8676', '#4e4038') + rgrad('ecl', '#3a2f5a', '#0c0818', .5, .5)
            + grad('crn', '#ffe14d', '#ff6a1c') + rgrad('cm', '#e8f8ff', '#5aa0d0') + grad('rust', '#c98a52', '#7a4a28'))


def solar(x, y, w, h):
    """装甲框太阳能板"""
    return (plate(f'M{x} {y} H{x + w} V{y + h} H{x}Z', '#2f4fa0', 3)
            + ''.join(f'<path d="M{x + w * k / 4:.1f} {y} V{y + h}" stroke="#7fd1f2" stroke-width="1.6"/>' for k in (1, 2, 3))
            + f'<path d="M{x} {y + h / 2:.1f} H{x + w}" stroke="#7fd1f2" stroke-width="1.6"/>'
            + f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="none" stroke="url(#abr)" stroke-width="3"/>')


def s2_puff():  # 96×96 装甲太空无人机：钢罐 + 两片黄铜框太阳能板 + 下挂炮
    return (solar(2, 40, 24, 30) + solar(70, 40, 24, 30)
            + f'<path d="M26 55 H70" stroke="{INK}" stroke-width="5"/>'
            + barrel(48, 74, 9, 18)
            + f'<circle cx="48" cy="56" r="24" fill="url(#ast)" stroke="{INK}" stroke-width="4"/>'
            + plate('M24 54 Q24 30 48 30 Q72 30 72 54 L65 56 Q48 48 31 56Z', 'url(#ad)', 3, 'M31 44 Q37 35 48 34')
            + f'<path d="M25 55 Q48 46 71 55" stroke="url(#abr)" stroke-width="4" fill="none"/>'
            + f'<path d="M48 30 V18" stroke="{INK}" stroke-width="3"/><circle cx="48" cy="16" r="4" fill="url(#aglow)" stroke="{INK}" stroke-width="1.5"/>'
            + ar_eye(48, 62, 8))


def s2_zig():  # 96×96 装甲水母艇：钢盔伞 + 黄铜镶边 + 分节钢触须（末端发光）
    tent = ''
    for i, x in enumerate((26, 38, 58, 70)):
        sw = -6 if i < 2 else 6
        tent += f'<path d="M{x} 58 Q{x + sw} 72 {x} 84 Q{x - sw} 90 {x} 94" stroke="{INK}" stroke-width="7" fill="none" stroke-linecap="round"/>'
        tent += f'<path d="M{x} 58 Q{x + sw} 72 {x} 84 Q{x - sw} 90 {x} 94" stroke="#8aa0c8" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-dasharray="5 3"/>'
        tent += f'<circle cx="{x}" cy="93" r="3.5" fill="url(#aglow)" stroke="{INK}" stroke-width="1.5"/>'
    return (tent
            + plate('M10 58 Q10 12 48 12 Q86 12 86 58 Q70 52 48 60 Q26 52 10 58Z', 'url(#ast)', 4, 'M20 40 Q24 22 44 18')
            + plate('M22 30 Q48 4 74 30 Q48 22 22 30Z', 'url(#ad)', 2.5)
            + f'<path d="M12 56 Q26 50 48 58 Q70 50 84 56" stroke="url(#abr)" stroke-width="4" fill="none"/>'
            + rivets([(22, 46), (74, 46), (48, 22)], 2)
            + ar_eye(48, 42, 8))


def s2_gunner():  # 120×110 装甲飞碟炮艇：钢碟 + 圆顶舱 + 两门炮
    return (barrel(36, 66, 12, 36) + barrel(84, 66, 12, 36)
            + f'<ellipse cx="60" cy="62" rx="56" ry="20" fill="url(#ast)" stroke="{INK}" stroke-width="4"/>'
            + f'<path d="M8 60 Q60 48 112 60" stroke="url(#abr)" stroke-width="4" fill="none"/>'
            + hazard(30, 64, 60, 8, 6)
            + rivets([(16, 64), (104, 64)])
            + plate('M32 54 Q32 18 60 18 Q88 18 88 54Z', 'url(#ad)', 3.5, 'M40 42 Q42 26 56 22')
            + f'<path d="M36 40 Q60 30 84 40" stroke="#8ff4ff" stroke-width="2" opacity=".7" fill="none"/>'
            + ar_eye(60, 42, 9))


def s2_spinner():  # 120×120 光环炮台（整张转）：第一章炮塔盘 + 一圈黄铜光环
    return (f'<ellipse cx="60" cy="60" rx="58" ry="20" fill="none" stroke="{INK}" stroke-width="6" transform="rotate(-20 60 60)"/>'
            f'<ellipse cx="60" cy="60" rx="58" ry="20" fill="none" stroke="url(#abr)" stroke-width="3" transform="rotate(-20 60 60)"/>'
            + a_spinner())


def s2_carrier():  # 170×140 外星母舰：装甲大圆盘 + 发光舱口 + 两侧炮塔
    return (barrel(36, 84, 12, 40) + barrel(134, 84, 12, 40)
            + f'<ellipse cx="85" cy="74" rx="82" ry="34" fill="url(#ast)" stroke="{INK}" stroke-width="5"/>'
            + ''.join(f'<path d="M{85 + math.cos(a) * 82:.1f} {74 + math.sin(a) * 34:.1f} L{85 + math.cos(a) * 58:.1f} {74 + math.sin(a) * 24:.1f}" stroke="{INK}" stroke-width="2" opacity=".55"/>'
                      for a in [k * math.pi / 6 for k in range(12)])
            + f'<path d="M6 72 Q85 50 164 72" stroke="url(#abr)" stroke-width="5" fill="none"/>'
            + plate('M44 60 Q44 18 85 18 Q126 18 126 60Z', 'url(#ad)', 4, 'M54 46 Q58 28 76 24')
            + ''.join(f'<circle cx="{85 + math.cos(a) * 64:.1f}" cy="{80 + math.sin(a) * 20:.1f}" r="5" fill="url(#aglow)" stroke="{INK}" stroke-width="1.8"/>'
                      for a in [k * math.pi / 5 for k in range(6)])
            + plate('M62 92 H108 L102 118 H68Z', '#1d2240', 3.5)
            + ''.join(f'<path d="M66 {y} H104" stroke="#8ff4ff" stroke-width="3"/>' for y in (100, 110))
            + ar_eye(85, 46, 10))


def s2_rock():  # 100×100 装甲陨石：岩块 + 钉上去的钢板和尖刺 + 岩浆裂缝
    pts = []
    rnd = random.Random(9)
    for k in range(11):
        a = k / 11 * math.pi * 2
        pts.append(f'{50 + math.cos(a) * 40 * rnd.uniform(.82, 1.0):.1f},{50 + math.sin(a) * 40 * rnd.uniform(.82, 1.0):.1f}')
    spikes = ''.join(f'<g transform="rotate({a} 50 50)"><path d="M45 14 L50 2 L55 14Z" fill="url(#ast)" stroke="{INK}" stroke-width="2"/></g>' for a in (20, 110, 200, 290))
    return (spikes + glow(50, 50, 46, '#ff9f1c', .25)
            + f'<polygon points="{" ".join(pts)}" fill="url(#rk)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            + f'<path d="M26 40 L44 52 L38 70 M58 24 L54 46 L74 58" stroke="url(#lava)" stroke-width="5" fill="none" stroke-linejoin="round"/>'
            + plate('M20 56 L44 62 L40 84 L22 78Z', 'url(#ad)', 2.5) + rivets([(26, 62), (38, 78)], 1.8)
            + plate('M60 66 L82 58 L84 74 L66 82Z', 'url(#ast)', 2.5) + rivets([(66, 70), (78, 64)], 1.8)
            + band(36, 18, 30, 6)
            + hi(36, 30, 9, 5, .35))


def s2_warp():  # 96×96 装甲菱形探头：钢菱形 + 黄铜棱 + 绕一圈的能量环
    return (f'<ellipse cx="48" cy="50" rx="46" ry="14" fill="none" stroke="#c77dff" stroke-width="6" opacity=".45" transform="rotate(-20 48 50)"/>'
            + plate('M48 4 L84 48 L48 92 L12 48Z', 'url(#ast)', 4, 'M20 46 L46 14')
            + plate('M48 18 L70 48 L48 78 L26 48Z', 'url(#ad)', 3)
            + f'<path d="M48 4 L48 18 M84 48 L70 48 M48 92 L48 78 M12 48 L26 48" stroke="url(#abr)" stroke-width="4"/>'
            + f'<path d="M12 50 Q48 66 84 46" stroke="#e9b8ff" stroke-width="3" fill="none" transform="rotate(-20 48 50)"/>'
            + ar_eye(48, 48, 8))


# ── 第二章 Boss
def ab2_satellite():  # 260×260 战斗卫星：装甲机身 + 两翼黄铜框太阳能板 + 碟形天线 + 双炮 + 护盾
    s = solar(2, 92, 80, 70) + solar(178, 92, 80, 70)
    s += f'<path d="M82 127 H178" stroke="{INK}" stroke-width="8"/>'
    s += plate('M92 40 Q130 72 168 40 L162 50 Q130 80 98 50Z', 'url(#ast)', 4) + f'<path d="M130 58 V80" stroke="{INK}" stroke-width="5"/>'
    s += glow(130, 40, 12, '#ff5ec8', .7) + f'<circle cx="130" cy="40" r="6" fill="#ffe6fa" stroke="{INK}" stroke-width="2"/>'
    s += barrel(98, 186, 16, 52) + barrel(162, 186, 16, 52)
    s += plate('M104 72 H156 Q182 72 182 98 V184 Q182 206 158 206 H102 Q78 206 78 184 V98 Q78 72 104 72Z', 'url(#ast)', 6, 'M90 84 H140')
    s += band(78, 98, 104, 8)
    s += ar_face(130, 142, .78, mustache=False)
    s += rivets([(88, 112), (172, 112), (88, 190), (172, 190)], 3)
    return s + hi(100, 86, 16, 5, .4) + shield_arc(66, 194, 218, 12)


def ab2_comet():  # 260×260 装甲彗星兽：冰火大头戴钢面甲 + 黄铜额冠 + 尾巴 + 护盾
    tail = ''.join(f'<path d="M{130 + dx} 120 Q{130 + dx * 2} 50 {130 + dx * 3} 0" stroke="{c}" stroke-width="{w}" fill="none" stroke-linecap="round" opacity=".8"/>'
                   for dx, c, w in [(-30, '#7fd1f2', 22), (30, '#7fd1f2', 22), (0, '#ffffff', 30), (-14, '#b06cff', 12), (14, '#b06cff', 12)])
    s = tail + glow(130, 150, 110, '#7fd1f2', .3)
    s += ''.join(f'<path d="M{130 + math.cos(a) * 80:.0f} {150 + math.sin(a) * 80:.0f} L{130 + math.cos(a) * 106:.0f} {150 + math.sin(a) * 106:.0f}" stroke="#ff9f1c" stroke-width="10" stroke-linecap="round"/>' for a in [k * math.pi / 5 + .3 for k in range(10)])
    s += f'<circle cx="130" cy="150" r="88" fill="url(#cm)" stroke="{INK}" stroke-width="6"/>'
    # 钢面甲（遮住上半脸）+ 颊甲
    s += plate('M50 150 Q50 76 130 72 Q210 76 210 150 L190 150 Q186 108 130 104 Q74 108 70 150Z', 'url(#ast)', 4, 'M64 128 Q76 90 120 84')
    s += plate('M96 62 L112 82 H148 L164 62 L152 92 H108Z', 'url(#abr)', 3)
    s += rivets([(62, 140), (198, 140), (84, 104), (176, 104)], 3)
    s += ar_eye(100, 146, 15) + ar_eye(160, 146, 15)
    s += f'<path d="M96 200 Q130 180 164 200 L154 214 L142 202 L130 216 L118 202 L106 214Z" fill="#fff" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
    return s + shield_arc(60, 200, 226, 12)


def ab2_ufo():  # 260×260 装甲飞碟大叔：钢碟 + 黄铜环 + 透明罩 + 两门炮 + 护盾
    s = barrel(60, 170, 16, 48) + barrel(200, 170, 16, 48)
    s += f'<ellipse cx="130" cy="160" rx="124" ry="44" fill="url(#ast)" stroke="{INK}" stroke-width="6"/>'
    s += ''.join(f'<path d="M{130 + math.cos(a) * 124:.1f} {160 + math.sin(a) * 44:.1f} L{130 + math.cos(a) * 90:.1f} {160 + math.sin(a) * 32:.1f}" stroke="{INK}" stroke-width="2.5" opacity=".5"/>' for a in [k * math.pi / 8 for k in range(16)])
    s += f'<path d="M8 156 Q130 120 252 156" stroke="url(#abr)" stroke-width="6" fill="none"/>'
    s += ''.join(f'<circle cx="{130 + math.cos(a) * 100:.0f}" cy="{168 + math.sin(a) * 26:.0f}" r="7" fill="url(#aglow)" stroke="{INK}" stroke-width="2.5"/>' for a in [k * math.pi / 4 for k in range(8)] if math.sin(a) >= -0.2)
    s += hazard(80, 182, 100, 10, 8)
    s += f'<path d="M58 146 Q130 0 202 146Z" fill="#bfe9fb" opacity=".55" stroke="{INK}" stroke-width="5"/>'
    s += plate('M56 146 H204 L196 132 H64Z', 'url(#ad)', 3)
    s += f'<ellipse cx="130" cy="106" rx="38" ry="40" fill="#7bf2a8" stroke="{INK}" stroke-width="4"/>'
    s += plate('M90 96 Q90 60 130 60 Q170 60 170 96 L160 92 Q130 76 100 92Z', 'url(#ast)', 3)  # 外星大叔戴钢盔
    s += f'<path d="M110 66 L102 44 M150 66 L158 44" stroke="{INK}" stroke-width="4"/><circle cx="102" cy="42" r="6" fill="#ff5ec8" stroke="{INK}" stroke-width="2"/><circle cx="158" cy="42" r="6" fill="#ff5ec8" stroke="{INK}" stroke-width="2"/>'
    s += f'<rect x="96" y="98" width="30" height="16" rx="6" fill="{INK}"/><rect x="134" y="98" width="30" height="16" rx="6" fill="{INK}"/><path d="M126 104 L134 104" stroke="{INK}" stroke-width="4"/>'
    s += hi(104, 102, 6, 3, .8) + hi(142, 102, 6, 3, .8)
    s += f'<path d="M114 128 Q130 136 146 128" stroke="{INK}" stroke-width="4" fill="none" stroke-linecap="round"/>'
    return s + hi(90, 60, 22, 8, .5) + shield_arc(70, 190, 218, 12)


def ab2_golem():  # 260×260 陨石巨人披甲：岩块身体 + 钢肩甲 + 黄铜箍 + 胸甲 + 拳炮 + 护盾
    s = barrel(44, 196, 20, 44) + barrel(216, 196, 20, 44)
    for x, y, w, h, r in [(20, 120, 70, 90, -8), (170, 120, 70, 90, 8), (60, 40, 140, 70, 0), (50, 90, 160, 130, 0)]:
        s += f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="22" fill="url(#rk)" stroke="{INK}" stroke-width="6" transform="rotate({r} {x + w / 2} {y + h / 2})"/>'
    s += f'<path d="M70 120 L100 150 L86 190 M190 120 L162 152 L176 196 M120 60 L130 84 L146 66" stroke="url(#lava)" stroke-width="8" fill="none" stroke-linejoin="round"/>'
    s += plate('M6 112 Q14 84 54 88 L74 112 L60 138 Q20 140 6 112Z', 'url(#ast)', 4, 'M16 104 Q24 92 50 94')
    s += f'<g transform="translate(260 0) scale(-1 1)">' + plate('M6 112 Q14 84 54 88 L74 112 L60 138 Q20 140 6 112Z', 'url(#ast)', 4, 'M16 104 Q24 92 50 94') + '</g>'
    s += rivets([(30, 110), (50, 120), (230, 110), (210, 120)], 3)
    s += plate('M70 40 H190 L184 60 H76Z', 'url(#abr)', 4)
    s += plate('M92 170 H168 L160 214 Q130 226 100 214Z', 'url(#ad)', 4, 'M98 176 H150')
    s += f'<path d="M104 186 L130 200 L156 186" stroke="#8ff4ff" stroke-width="4" fill="none"/>'
    s += glow(104, 134, 22, '#ffb43c', .6) + glow(156, 134, 22, '#ffb43c', .6)
    s += ar_eye(104, 134, 13) + ar_eye(156, 134, 13)
    s += plate('M74 104 L124 114 L130 108 L136 114 L186 104 L186 114 L136 126 H124 L74 114Z', 'url(#ad)', 3)
    return s + hi(96, 56, 26, 8, .3) + shield_arc(70, 190, 230, 10, False)


def ab2_grahan():  # 340×340 日食王披甲：日冕火焰 + 分段钢环 + 黄铜冠 + 日食脸 + 四门炮 + 护盾
    s = glow(170, 160, 168, '#ffb43c', .22) + glow(170, 160, 140, '#ff9f1c', .3)
    for k in range(18):
        a = k * math.pi * 2 / 18
        r1, r2 = 124, 166 if k % 2 else 148
        s += f'<path d="M{170 + math.cos(a - .12) * r1:.0f} {160 + math.sin(a - .12) * r1:.0f} L{170 + math.cos(a) * r2:.0f} {160 + math.sin(a) * r2:.0f} L{170 + math.cos(a + .12) * r1:.0f} {160 + math.sin(a + .12) * r1:.0f}Z" fill="url(#crn)" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
    for dx in (-80, -28, 28, 80):
        s += barrel(170 + dx, 250, 18, 60 if abs(dx) < 50 else 50)
    s += f'<circle cx="170" cy="160" r="126" fill="url(#ast)" stroke="{INK}" stroke-width="6"/>'
    s += ''.join(f'<path d="M{170 + math.cos(a) * 126:.1f} {160 + math.sin(a) * 126:.1f} L{170 + math.cos(a) * 112:.1f} {160 + math.sin(a) * 112:.1f}" stroke="{INK}" stroke-width="3"/>' for a in [k * math.pi / 6 for k in range(12)])
    s += rivets([(170 + math.cos(a) * 119, 160 + math.sin(a) * 119) for a in [k * math.pi / 6 + math.pi / 12 for k in range(12)]], 3.2)
    s += f'<circle cx="170" cy="160" r="112" fill="url(#ecl)" stroke="{INK}" stroke-width="4"/>'
    s += f'<circle cx="170" cy="160" r="112" fill="none" stroke="url(#abr)" stroke-width="4"/>'
    s += ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#000" opacity=".35"/>' for x, y, r in [(110, 110, 14), (236, 130, 10), (130, 230, 11), (220, 220, 8)])
    s += plate('M112 62 L128 20 L152 48 L170 8 L188 48 L212 20 L228 62Z', 'url(#abr)', 5)
    s += ''.join(f'<circle cx="{x}" cy="{y}" r="7" fill="{c}" stroke="{INK}" stroke-width="2"/>' for x, y, c in [(128, 42, '#ff5ec8'), (170, 32, '#7fd1f2'), (212, 42, '#ff5ec8')])
    s += ar_face(170, 160, 1.35, mustache=False)
    s += f'<path d="M126 222 Q170 200 214 222 L204 238 L192 226 L180 242 L170 228 L160 242 L148 226 L136 238Z" fill="#ffe14d" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
    return s + hi(118, 92, 26, 10, .25) + shield_arc(80, 260, 300, 16)


def ab_raavan():  # 340×300 第 50 关雾霾魔王披甲：八个戴盔小头 + 砖烟囱 + 金甲身体 + 王冠 + 三门炮 + 护盾
    s = ''
    heads = []
    for i in range(10):
        if i in (4, 5):
            continue
        a = math.radians(200 + i * 15.5)
        heads.append((170 + math.cos(a) * 140, 168 + math.sin(a) * 120, 26 if i in (3, 6) else 22))
    for x, y, r in heads:
        s += ar_smoke(x, y - r - 16, r * .6, .5)
        s += f'<rect x="{x - r * .4:.0f}" y="{y - r - 10:.0f}" width="{r * .8:.0f}" height="{r:.0f}" fill="url(#abk)" stroke="{INK}" stroke-width="3"/>'
        s += f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r}" fill="url(#ast)" stroke="{INK}" stroke-width="4"/>'
        s += plate(f'M{x - r:.1f} {y:.1f} Q{x - r:.1f} {y - r:.1f} {x:.1f} {y - r:.1f} Q{x + r:.1f} {y - r:.1f} {x + r:.1f} {y:.1f} L{x + r * .6:.1f} {y - r * .1:.1f} Q{x:.1f} {y - r * .5:.1f} {x - r * .6:.1f} {y - r * .1:.1f}Z', 'url(#ad)', 2.5)
        s += f'<path d="M{x - r:.1f} {y:.1f} Q{x:.1f} {y - r * .55:.1f} {x + r:.1f} {y:.1f}" stroke="url(#abr)" stroke-width="3" fill="none"/>'
        s += ar_eye(x - r * .36, y + r * .22, r * .2, False) + ar_eye(x + r * .36, y + r * .22, r * .2, False)
    s += ar_smoke(170, 24, 28, .6)
    s += plate('M150 40 L190 40 L196 92 L144 92Z', 'url(#abk)', 5) + band(146, 52, 48, 7) + band(144, 74, 52, 7)
    for dx in (-60, 0, 60):
        s += barrel(170 + dx, 240, 20, 54 if dx == 0 else 46)
    s += plate('M60 150 Q170 60 280 150 L262 270 Q170 300 78 270Z', 'url(#ast)', 6)
    s += plate('M84 158 Q170 92 256 158 L250 178 Q170 118 90 178Z', 'url(#abr)', 3)
    s += plate('M60 150 L28 130 L36 176 L74 196Z', 'url(#ad)', 4) + plate('M280 150 L312 130 L304 176 L266 196Z', 'url(#ad)', 4)
    s += plate('M112 112 L126 74 L148 100 L170 62 L192 100 L214 74 L228 112Z', 'url(#abr)', 5)
    s += ''.join(f'<circle cx="{x}" cy="{y}" r="6" fill="{c}" stroke="{INK}" stroke-width="2"/>' for x, y, c in [(126, 92, '#E84A7F'), (170, 84, '#1FA398'), (214, 92, '#E84A7F')])
    s += ar_face(170, 200, 1.2)
    s += rivets([(90, 230), (250, 230), (120, 262), (220, 262)], 3.5)
    s += hi(110, 150, 30, 9, .35)
    return s + shield_arc(90, 250, 280, 8, False)


HZ = '#8ff4ff'
for k, (w, h, fn) in {'puff': (96, 96, s2_puff), 'zig': (96, 96, s2_zig), 'gunner': (120, 110, s2_gunner),
                      'diver': (96, 110, a_diver), 'spinner': (120, 120, s2_spinner), 'tank': (160, 150, a_tank),
                      'mine': (96, 96, a_mine), 'carrier': (170, 140, s2_carrier), 'rock': (100, 100, s2_rock),
                      'warp': (96, 96, s2_warp)}.items():
    save('jet2', f's_{k}', w, h, fn(), AR_DEFS2)
for k, fn, w, h in (('satellite', ab2_satellite, 260, 260), ('comet', ab2_comet, 260, 260), ('ufo', ab2_ufo, 260, 260),
                    ('golem', ab2_golem, 260, 260), ('grahan', ab2_grahan, 340, 340)):
    save('jet2', f'boss_{k}', w, h, fn(), AR_DEFS2)
HZ = '#ff6b7d'
save('jet2', 'boss_raavan', 340, 300, ab_raavan(), AR_DEFS)
