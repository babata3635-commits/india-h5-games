"""Bazaar Jodi 通用件：牌面、货槽、推车、篮子、道具、挂牌、星星金币、主题小图标、Logo、环境动画小件。
全部进 `bazaar` 图集（Logo 单独也进图集，尺寸较大）。"""
import importlib
from props import *

TW, TH, TD = 120, 132, 10   # 牌宽、含厚度的高、厚度
IVORY = '#FFF6E2'
IVORY_D = '#EBD5AC'
SIDE = '#C99A62'
GOLD = '#F2B92E'
TEAL = '#1FA398'
ROSE = '#E84A7F'
PURPLE = '#7B4FC9'
SAFFRON = '#FF9F1C'


def corner_flourish(x, y, sx, sy, col, op=.9):
    """牌角的 mehndi 小卷草：一个卷曲 + 三点。"""
    return (f'<g transform="translate({x} {y}) scale({sx} {sy})" opacity="{op}">'
            f'<path d="M0 16 Q0 0 16 0" stroke="{col}" stroke-width="2" fill="none"/>'
            f'<path d="M5 16 Q5 5 16 5" stroke="{col}" stroke-width="1.2" fill="none"/>'
            f'<path d="M9 9 Q14 4 18 9 Q14 14 9 9Z" fill="{col}"/>'
            f'<circle cx="22" cy="2" r="1.6" fill="{col}"/><circle cx="2" cy="22" r="1.6" fill="{col}"/></g>')


def tile_body(s, face_fill, border_col='#D98A4A', inner=''):
    """牌：厚度边 + 面 + 细花纹框 + 高光。返回字符串。"""
    gid = s.uid('t')
    s.defs.append(f'<linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{SIDE}"/><stop offset="1" stop-color="{dark(SIDE, .35)}"/></linearGradient>')
    out = (f'<rect x="2" y="{2 + TD}" width="{TW - 4}" height="{TH - 4 - TD}" rx="18" fill="url(#{gid})" stroke="{INK}" stroke-width="4"/>'
           f'<path d="M8 {TH - 10} Q{TW / 2} {TH - 4} {TW - 8} {TH - 10}" stroke="{RIM}" stroke-width="2" fill="none" opacity=".55"/>'
           f'<rect x="2" y="2" width="{TW - 4}" height="{TW - 4}" rx="18" fill="{face_fill}" stroke="{INK}" stroke-width="4"/>')
    out += inner
    out += (f'<rect x="9" y="9" width="{TW - 18}" height="{TW - 18}" rx="12" fill="none" stroke="{border_col}" stroke-width="1.6" opacity=".75"/>'
            f'<rect x="12.5" y="12.5" width="{TW - 25}" height="{TW - 25}" rx="9" fill="none" stroke="{border_col}" stroke-width=".9" stroke-dasharray="1.5 3" opacity=".7"/>')
    for (x, y, sx, sy) in [(11, 11, 1, 1), (TW - 11, 11, -1, 1), (11, TW - 11, 1, -1), (TW - 11, TW - 11, -1, -1)]:
        out += corner_flourish(x, y, sx, sy, border_col, .85)
    out += (f'<path d="M16 7 Q{TW / 2} 4 {TW - 16} 7" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/>'
            f'<path d="M7 18 L7 {TW - 22}" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".5"/>'
            f'<path d="M{TW - 6} 22 L{TW - 6} {TW - 16} Q{TW - 6} {TW - 6} {TW - 18} {TW - 6} L22 {TW - 6}" stroke="{RIM}" stroke-width="2" fill="none" opacity=".7"/>')
    return out


def face_grad(s, a, b, c=None):
    gid = s.uid('f')
    s.defs.append(f'<radialGradient id="{gid}" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="{a}"/><stop offset=".6" stop-color="{b}"/><stop offset="1" stop-color="{c or dark(b, .12)}"/></radialGradient>')
    return f'url(#{gid})'


def tiles():
    s = Svg(TW, TH)
    s.add(tile_body(s, face_grad(s, '#FFFDF5', IVORY, IVORY_D)))
    s.save('bazaar', 'tile')
    # 被压住：整体压暗偏蓝紫（也可以在游戏里对 tile+货物 用 tint 0x8C8FB0 代替）
    s = Svg(TW, TH)
    s.add(tile_body(s, face_grad(s, '#FFFDF5', IVORY, IVORY_D)))
    s.add(f'<rect x="0" y="0" width="{TW}" height="{TH}" rx="20" fill="#2A2850" opacity=".42"/>')
    s.save('bazaar', 'tile_dim')
    # 遮罩层：单独一张，叠在 tile+货物上面实现变暗（游戏里 alpha 可调）
    s = Svg(TW, TH)
    s.add(f'<rect x="2" y="2" width="{TW - 4}" height="{TH - 4}" rx="18" fill="#2A2850"/>')
    s.save('bazaar', 'tile_mask')
    # 盖布背面
    s = Svg(TW, TH)
    cloth = ''.join(
        f'<g transform="translate({x} {y})"><path d="M0 -7 Q5 0 0 7 Q-5 0 0 -7Z" fill="#FFC93C"/><path d="M-7 0 Q0 5 7 0 Q0 -5 -7 0Z" fill="#FF9FBF" opacity=".9"/><circle r="2.2" fill="#fff"/></g>'
        for x in range(22, TW, 25) for y in range(22, TW, 25))
    cloth += ''.join(f'<circle cx="{x + 12.5}" cy="{y + 12.5}" r="1.6" fill="#BFD4FF" opacity=".8"/>' for x in range(10, TW - 20, 25) for y in range(10, TW - 20, 25))
    inner = (f'<clipPath id="cb"><rect x="4" y="4" width="{TW - 8}" height="{TW - 8}" rx="16"/></clipPath>'
             f'<g clip-path="url(#cb)"><rect width="{TW}" height="{TW}" fill="url(#cbg)"/>{cloth}'
             f'<rect x="4" y="4" width="{TW - 8}" height="{TW - 8}" rx="16" fill="none" stroke="#E0222E" stroke-width="7"/>'
             f'<rect x="4" y="4" width="{TW - 8}" height="{TW - 8}" rx="16" fill="none" stroke="#FFC93C" stroke-width="2" stroke-dasharray="3 3"/></g>'
             f'<rect x="4" y="4" width="{TW - 8}" height="{TW - 8}" rx="16" fill="url(#csh)"/>')
    s.defs.append('<radialGradient id="cbg" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#4A62C8"/><stop offset=".6" stop-color="#2E3F9C"/><stop offset="1" stop-color="#1E2A6E"/></radialGradient>'
                  '<linearGradient id="csh" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#140E3A" stop-opacity=".35"/></linearGradient>')
    body = tile_body(s, '#2E3F9C', '#FFC93C', inner)
    s.add(body)
    s.save('bazaar', 'tile_back')
    # 金牌叠加：金色厚框 + 四角宝石 + 闪光（中间透明）
    s = Svg(TW, TH)
    s.defs.append('<linearGradient id="gg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF2A0"/><stop offset=".35" stop-color="#F7C948"/><stop offset=".7" stop-color="#E09A1A"/><stop offset="1" stop-color="#A8640E"/></linearGradient>')
    s.add(f'<rect x="4" y="4" width="{TW - 8}" height="{TW - 8}" rx="16" fill="none" stroke="{INK}" stroke-width="11"/>'
          f'<rect x="4" y="4" width="{TW - 8}" height="{TW - 8}" rx="16" fill="none" stroke="url(#gg)" stroke-width="7"/>'
          f'<path d="M14 6 Q{TW / 2} 3 {TW - 14} 6" stroke="#fff" stroke-width="2" fill="none" opacity=".9"/>'
          f'<rect x="4" y="{4 + TD}" width="{TW - 8}" height="{TW - 8}" rx="16" fill="none" stroke="#C88A1A" stroke-width="3" opacity="0"/>')
    for x, y in [(8, 8), (TW - 8, 8), (8, TW - 8), (TW - 8, TW - 8)]:
        s.add(f'<circle cx="{x}" cy="{y}" r="7" fill="{INK}"/><circle cx="{x}" cy="{y}" r="5" fill="#E0103A"/><circle cx="{x - 1.6}" cy="{y - 1.6}" r="1.8" fill="#fff"/>')
    s.add(sparkle(TW - 20, 14, 8) + sparkle(18, TW - 20, 5))
    s.add(f'<rect x="{TW - 8 - 2}" y="{TW - 8}" width="0" height="0"/>')
    s.save('bazaar', 'tile_gold')
    # 冰块两态
    for name, crack in (('ice', False), ('ice_crack', True)):
        s = Svg(TW, TH)
        s.defs.append('<linearGradient id="ig" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F2FCFF" stop-opacity=".85"/><stop offset=".5" stop-color="#A8E4FF" stop-opacity=".55"/><stop offset="1" stop-color="#5AB4E8" stop-opacity=".75"/></linearGradient>')
        s.add(f'<rect x="2" y="2" width="{TW - 4}" height="{TH - 4}" rx="18" fill="url(#ig)" stroke="#2F7FC0" stroke-width="4"/>'
              f'<rect x="8" y="8" width="{TW - 16}" height="{TH - 16}" rx="13" fill="none" stroke="#fff" stroke-width="3" opacity=".7"/>'
              f'<path d="M14 40 L40 14 M14 62 L62 14 M70 116 L116 72" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".6"/>'
              + sparkle(TW - 24, 22, 9) + sparkle(24, TH - 26, 6))
        if crack:
            cr = 'M60 64 L30 28 L36 10 M30 28 L8 34 M60 64 L102 40 L114 18 M102 40 L116 56 M60 64 L84 112 L80 128 M60 64 L22 96 L6 92 M60 64 L64 10'
            s.add(f'<path d="{cr}" stroke="#1E5A9C" stroke-width="4.5" fill="none" stroke-linejoin="round" stroke-linecap="round" opacity=".8"/>'
                  f'<path d="{cr}" stroke="#fff" stroke-width="2" fill="none" stroke-linejoin="round" stroke-linecap="round"/>'
                  f'<circle cx="60" cy="64" r="6" fill="#fff" opacity=".9"/>')
        s.save('bazaar', name)
    # 铜锁（数字位置留空：中间圆牌）
    s = Svg(72, 84)
    s.icon([P(D('M18 40 L18 26 Q18 6 36 6 Q54 6 54 26 L54 40'), '#C9D3E0', line=9),
            P(R(6, 34, 60, 46, 12), '#E8A23A', g='lin', lt='#FFF0A0', sh=1.2),
            P(C(36, 57, 15), '#FFF4DC', g='rad', inner='#B8741A'),
            line('M10 74 L62 74', '#B8741A', 2, .7), streak(12, 42, 12, 70, 4, .5), sparkle(58, 40, 5)], outline=True, ow=4)
    s.save('bazaar', 'lock')
    # 软阴影
    s = Svg(TW + 24, TH + 24)
    s.add(f'<rect x="12" y="18" width="{TW}" height="{TH - 4}" rx="20" fill="{INK}" opacity=".35" filter="url(#sh)"/>')
    s.defs.append('<filter id="sh" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5"/></filter>')
    s.save('bazaar', 'shadow')


def wood_grain(x0, y0, w, h, col, n=6, seed=1):
    rnd = random.Random(seed)
    s = ''
    for i in range(n):
        y = y0 + h * (i + .5) / n + rnd.uniform(-3, 3)
        a = rnd.uniform(-4, 4)
        s += f'<path d="M{x0} {y:.1f} Q{x0 + w * .3:.0f} {y + a:.1f} {x0 + w * .5:.0f} {y:.1f} T{x0 + w} {y + rnd.uniform(-3, 3):.1f}" stroke="{col}" stroke-width="1.6" fill="none" opacity=".45"/>'
    for _ in range(2):
        x, y = rnd.uniform(x0 + 30, x0 + w - 30), rnd.uniform(y0 + 10, y0 + h - 10)
        s += f'<ellipse cx="{x:.0f}" cy="{y:.0f}" rx="7" ry="3" fill="none" stroke="{col}" stroke-width="1.4" opacity=".5"/>'
    return s


def brass_corner(x, y, sx, sy):
    return (f'<g transform="translate({x} {y}) scale({sx} {sy})">'
            f'<path d="M0 0 L34 0 Q30 8 22 10 Q12 12 10 22 Q8 30 0 34Z" fill="url(#brass)" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            f'<circle cx="8" cy="8" r="3" fill="#FFF4C0" stroke="#8E5A0A" stroke-width="1"/>'
            f'<path d="M4 4 L24 4" stroke="#fff" stroke-width="2" opacity=".7" stroke-linecap="round"/></g>')


BRASS_DEF = ('<linearGradient id="brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF2A0"/><stop offset=".4" stop-color="#F2B92E"/>'
             '<stop offset="1" stop-color="#A8640E"/></linearGradient>')


SLOT_W, SLOT_H, SLOT_GAP = 90, 104, 6


def tray():
    W, H = 700, 150
    s = Svg(W, H)
    s.defs.append(BRASS_DEF + '<linearGradient id="wd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C98A50"/><stop offset=".5" stop-color="#A8642E"/><stop offset="1" stop-color="#6E3A1C"/></linearGradient>'
                  '<linearGradient id="wdf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8E4A22"/><stop offset="1" stop-color="#5A2A14"/></linearGradient>'
                  '<linearGradient id="slot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4A2412"/><stop offset=".25" stop-color="#7A3E1E"/><stop offset="1" stop-color="#8E4E26"/></linearGradient>')
    s.add(f'<rect x="6" y="18" width="{W - 12}" height="{H - 20}" rx="26" fill="url(#wdf)" stroke="{INK}" stroke-width="5"/>'
          f'<rect x="6" y="6" width="{W - 12}" height="{H - 22}" rx="26" fill="url(#wd)" stroke="{INK}" stroke-width="5"/>')
    s.add(clip(s, R(6, 6, W - 12, H - 22, 26), wood_grain(6, 6, W - 12, H - 22, '#5A2A14', 7, 3)))
    s.add(f'<path d="M30 12 L{W - 30} 12" stroke="#FFE0B0" stroke-width="3" stroke-linecap="round" opacity=".6"/>')
    # 花纹带（上下沿）
    s.add(''.join(f'<path d="M{x} 17 q5 -5 10 0 q-5 5 -10 0Z" fill="#FFC93C" opacity=".8"/>' for x in range(46, W - 50, 18)))
    s.add(''.join(f'<circle cx="{x}" cy="{H - 24}" r="2.2" fill="#FFC93C" opacity=".75"/>' for x in range(46, W - 40, 14)))
    x0 = (W - 7 * SLOT_W - 6 * SLOT_GAP) / 2
    for i in range(7):
        x = x0 + i * (SLOT_W + SLOT_GAP)
        s.add(f'<rect x="{x:.1f}" y="24" width="{SLOT_W}" height="{SLOT_H - 8}" rx="14" fill="url(#slot)" stroke="#3A1A0A" stroke-width="2.5"/>'
              f'<path d="M{x + 10:.1f} {24 + SLOT_H - 10} L{x + SLOT_W - 10:.1f} {24 + SLOT_H - 10}" stroke="#C98A50" stroke-width="2" opacity=".6"/>'
              f'<circle cx="{x + SLOT_W / 2:.1f}" cy="{24 + (SLOT_H - 8) / 2:.1f}" r="8" fill="none" stroke="#C98A50" stroke-width="1.6" opacity=".35"/>')
    for (x, y, sx, sy) in [(8, 8, 1, 1), (W - 8, 8, -1, 1), (8, H - 18, 1, -1), (W - 8, H - 18, -1, -1)]:
        s.add(brass_corner(x, y, sx, sy))
    s.save('bazaar', 'tray')
    # 单格（游戏可单独用来高亮/摆放）
    s = Svg(SLOT_W + 8, SLOT_H)
    s.defs.append('<linearGradient id="slot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4A2412"/><stop offset=".25" stop-color="#7A3E1E"/><stop offset="1" stop-color="#8E4E26"/></linearGradient>')
    s.add(f'<rect x="4" y="4" width="{SLOT_W}" height="{SLOT_H - 8}" rx="14" fill="url(#slot)" stroke="#3A1A0A" stroke-width="2.5"/>'
          f'<path d="M14 {SLOT_H - 10} L{SLOT_W - 6} {SLOT_H - 10}" stroke="#C98A50" stroke-width="2" opacity=".6"/>')
    s.save('bazaar', 'tray_slot')
    # 快满警示：外圈红橙发光
    s = Svg(W + 40, H + 40)
    s.defs.append('<filter id="wg" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="8"/></filter>')
    s.add(f'<rect x="20" y="20" width="{W}" height="{H}" rx="30" fill="none" stroke="#FF4A2A" stroke-width="16" filter="url(#wg)" opacity=".95"/>'
          f'<rect x="20" y="20" width="{W}" height="{H}" rx="30" fill="none" stroke="#FFC93C" stroke-width="4" opacity=".95"/>'
          f'<rect x="20" y="20" width="{W}" height="{H}" rx="30" fill="none" stroke="#fff" stroke-width="1.5" opacity=".8"/>')
    s.save('bazaar', 'tray_warn')


def thela():
    W, H = 380, 210
    s = Svg(W, H)
    s.defs.append(BRASS_DEF)
    s.icon([P(D('M300 96 L372 58'), '#8E5428', line=12), P(C(372, 58, 9), '#E0222E', g='rad'),
            P(R(40, 150, 300, 12, 5), '#5A2A14', g='cylh'),
            P(R(70, 140, 10, 40, 3), '#5A2A14', g='cyl'), P(R(300, 140, 10, 40, 3), '#5A2A14', g='cyl'),
            P(R(20, 70, 300, 30, 8), '#C98A50', g='cylh', tex='noise'),
            P(R(14, 96, 312, 52, 10), '#A8642E', g='lin', tex='noise'),
            P(C(90, 172, 32), '#3A2418', g='rad'), P(C(290, 172, 32), '#3A2418', g='rad')], shadow=(190, 202, 170, 10))
    s.add(clip(s, R(14, 96, 312, 52, 10), wood_grain(14, 96, 312, 52, '#5A2A14', 4, 6)))
    s.add(paisley_band(24, 104, 292, 12, '#FFC93C', 14))
    s.add(f'<rect x="24" y="124" width="292" height="16" rx="4" fill="#E84A7F"/>' + paisley_band(24, 124, 292, 16, '#FFF4DC', 16))
    for cx in (90, 290):
        s.add(f'<circle cx="{cx}" cy="172" r="22" fill="none" stroke="#C98A50" stroke-width="5"/>'
              + ''.join(f'<path d="M{cx} 172 L{cx + math.cos(a) * 22:.1f} {172 + math.sin(a) * 22:.1f}" stroke="#C98A50" stroke-width="4"/>' for a in [i * math.pi / 4 for i in range(8)])
              + f'<circle cx="{cx}" cy="172" r="7" fill="url(#brass)" stroke="{INK}" stroke-width="2"/>')
    s.add(brass_corner(16, 98, 1, 1) + brass_corner(324, 98, -1, 1))
    s.add('<path d="M30 74 L310 74" stroke="#FFE0B0" stroke-width="3" opacity=".6" stroke-linecap="round"/>')
    s.save('bazaar', 'thela')


def tokri():
    W, H = 180, 150
    # 后层（篮子内壁，在牌下面）
    s = Svg(W, H)
    s.icon([P(E(90, 62, 80, 22), '#8E5428', g='v', tex='noise')], outline=True, ow=4)
    s.add(''.join(f'<path d="M{x} 44 L{x + 6} 80" stroke="#5A2A14" stroke-width="2" opacity=".4"/>' for x in range(20, 164, 10)))
    s.save('bazaar', 'tokri_back')
    # 前层（篮身，盖住牌的下半）
    s = Svg(W, H)
    body = D(f'M8 62 Q90 92 172 62 L156 132 Q90 152 24 132Z')
    weave = ''
    for r, y in enumerate(range(66, 146, 10)):
        for x in range(0, 190, 16):
            ox = 8 if r % 2 else 0
            weave += f'<path d="M{x + ox} {y} q8 -6 16 0" stroke="#7A4418" stroke-width="2.4" fill="none"/>'
            weave += f'<path d="M{x + ox + 2} {y + 4} q6 -4 12 0" stroke="#FFE0A8" stroke-width="1.4" fill="none" opacity=".7"/>'
    s.icon([P(body, '#D9A060', g='lin', tex='noise')], shadow=(90, 140, 78, 8))
    s.add(clip(s, body, weave))
    s.icon([P(D('M8 62 Q90 92 172 62'), '#C98A50', line=12, g='cylh')], outline=True)
    s.add('<path d="M16 60 Q90 86 164 60" stroke="#FFE8C0" stroke-width="2.5" fill="none" opacity=".7"/>')
    s.add(''.join(f'<path d="M{x} 70 Q{x + 3} 76 {x + 8} 74" stroke="#7A4418" stroke-width="2" fill="none"/>' for x in range(14, 166, 12)))
    s.save('bazaar', 'tokri')
    # 篮子层数角标底
    s = Svg(52, 52)
    s.icon([P(C(26, 26, 20), '#E84A7F', g='rad')], outline=True, ow=4)
    s.add('<circle cx="26" cy="26" r="15" fill="none" stroke="#FFD45A" stroke-width="1.6" stroke-dasharray="2 3"/>')
    s.save('bazaar', 'tokri_badge')


def booster_base(s, col):
    s.icon([P(C(60, 64, 52), dark(col, .35), g='v'), P(C(60, 58, 52), col, g='rad', sh=1.1)], shadow=(60, 112, 44, 7))
    s.add(f'<circle cx="60" cy="58" r="44" fill="none" stroke="#FFE58A" stroke-width="2.4" opacity=".9"/>'
          f'<circle cx="60" cy="58" r="40" fill="none" stroke="#FFE58A" stroke-width="1.2" stroke-dasharray="2 4" opacity=".8"/>'
          f'<path d="M24 34 Q40 14 64 12" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".55"/>')


def boosters():
    # 吸铁石（自动凑一组）
    s = Svg(120, 120)
    booster_base(s, '#E84A4A')
    s.icon([G([P(D('M40 30 L40 60 Q40 84 60 84 Q80 84 80 60 L80 30'), '#E0222E', line=18, cap='butt'),
               P(R(31, 22, 18, 14, 2), '#E8ECF2', g='cylh'), P(R(71, 22, 18, 14, 2), '#E8ECF2', g='cylh')], 'rotate(-20 60 56)'),
            arc_hl('M38 50 Q36 74 52 80', 3, .6),
            sparkle(94, 30, 7), sparkle(22, 76, 5)])
    s.add('<path d="M88 72 q8 0 10 8 M92 64 q12 0 14 12" stroke="#FFE58A" stroke-width="3" fill="none" stroke-linecap="round"/>')
    s.save('bazaar', 'b_magnet')
    # 洗牌：两个绕圈箭头 + 三张小牌
    s = Svg(120, 120)
    booster_base(s, '#7B4FC9')
    s.icon([G([P(R(36, 34, 28, 32, 6), '#FFF6E2', g='lin')], 'rotate(-18 50 50)'), G([P(R(56, 34, 28, 32, 6), '#FFF6E2', g='lin')], 'rotate(14 70 50)'),
            P(D(arc(60, 58, 34, 200, 330)), '#FFC93C', line=7), P(poly([(88, 34), (96, 50), (80, 50)]), '#FFC93C', g='flat'),
            P(D(arc(60, 58, 34, 20, 150)), '#FFC93C', line=7), P(poly([(32, 82), (24, 66), (40, 66)]), '#FFC93C', g='flat')])
    s.add('<circle cx="50" cy="48" r="4" fill="#E84A7F"/><circle cx="72" cy="50" r="4" fill="#1FA398"/>')
    s.save('bazaar', 'b_shuffle')
    # 移出：牌往推车方向飞（三张牌 + 向上箭头）
    s = Svg(120, 120)
    booster_base(s, '#1FA398')
    s.icon([P(R(28, 50, 22, 26, 5), '#FFF6E2', g='lin'), P(R(49, 50, 22, 26, 5), '#FFF6E2', g='lin'), P(R(70, 50, 22, 26, 5), '#FFF6E2', g='lin'),
            P(R(26, 78, 68, 10, 4), '#B9783F', g='cylh'),
            P(D('M60 44 L60 18'), '#FFC93C', line=8), P(poly([(46, 26), (60, 10), (74, 26)]), '#FFC93C', g='flat'),
            [P(C(x, 92, 6), '#3A2418', g='rad') for x in (36, 84)]])
    s.add('<circle cx="39" cy="63" r="4" fill="#E84A7F"/><circle cx="60" cy="63" r="4" fill="#FFC93C"/><circle cx="81" cy="63" r="4" fill="#5BBA47"/>')
    s.save('bazaar', 'b_out')
    # 撤回：弯箭头
    s = Svg(120, 120)
    booster_base(s, '#FF9F1C')
    s.icon([P(D('M44 46 L72 46 Q92 46 92 66 Q92 86 72 86 L50 86'), '#FFF6E2', line=12),
            P(poly([(48, 28), (24, 46), (48, 64)]), '#FFF6E2', g='lin')])
    s.save('bazaar', 'b_undo')
    # 复活：心 + 白十字
    s = Svg(120, 120)
    booster_base(s, '#E84A7F')
    s.icon([P(D('M60 92 Q22 66 26 44 Q30 24 48 26 Q58 28 60 40 Q62 28 72 26 Q90 24 94 44 Q98 66 60 92Z'), '#FF5E8A', g='rad', sh=1.1)])
    s.add('<path d="M60 44 L60 72 M46 58 L74 58" stroke="#fff" stroke-width="9" stroke-linecap="round"/>' + gloss(42, 40, 7, 4, -30, .6))
    s.save('bazaar', 'b_revive')
    # 角标底（数量/价格/锁）
    s = Svg(48, 48)
    s.icon([P(C(24, 24, 18), '#FFC93C', g='rad', sh=1.1)], outline=True, ow=3.5)
    s.add('<path d="M12 16 Q18 8 26 8" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".7"/>')
    s.save('bazaar', 'b_lock_badge')
    s = Svg(48, 48)
    s.icon([P(C(24, 24, 18), '#5BBA47', g='rad', sh=1.1)], outline=True, ow=3.5)
    s.add('<path d="M24 14 L24 34 M14 24 L34 24" stroke="#fff" stroke-width="5" stroke-linecap="round"/>')
    s.save('bazaar', 'b_plus_badge')
    # 灰掉的底座（道具不能用时）
    s = Svg(120, 120)
    booster_base(s, '#8C8FA8')
    s.save('bazaar', 'b_disabled')


def signs():
    # 普通关卡挂牌：布幅 + 两根绳 + 木杆
    W, H = 440, 150
    s = Svg(W, H)
    s.defs.append(BRASS_DEF)
    s.add(f'<path d="M70 4 L60 40 M370 4 L380 40" stroke="{INK}" stroke-width="7" stroke-linecap="round"/><path d="M70 4 L60 40 M370 4 L380 40" stroke="#E8D2A8" stroke-width="3" stroke-linecap="round"/>')
    cloth = D(f'M30 40 L410 40 L410 112 L390 128 L370 112 L350 128 L330 112 L310 128 L290 112 L270 128 L250 112 L230 128 L210 112 L190 128 L170 112 L150 128 L130 112 L110 128 L90 112 L70 128 L50 112 L30 128Z')
    s.icon([P(cloth, '#C8102E', g='v', lt='#F2404E'),
            P(R(14, 30, 412, 18, 9), '#A8642E', g='cylh', tex='noise'),
            [P(C(x, 39, 11), '#F2B92E', g='rad') for x in (14, 426)]])
    s.add(clip(s, cloth, paisley_band(30, 50, 380, 12, '#FFC93C', 20) + paisley_band(30, 98, 380, 10, '#FFC93C', 24)
               + f'<rect x="30" y="62" width="380" height="2" fill="#FFC93C" opacity=".7"/><rect x="30" y="94" width="380" height="2" fill="#FFC93C" opacity=".7"/>'))
    s.add(''.join(f'<circle cx="{x}" cy="{126 if (x // 20) % 2 else 110}" r="3" fill="#FFC93C"/>' for x in range(50, 400, 40)))
    s.save('bazaar', 'sign')
    # 大关牌：拱形木牌 + 金边 + 顶部丝带写 BADA BAZAAR + 两侧流苏、彩灯
    W, H = 540, 230
    s = Svg(W, H)
    s.defs.append(BRASS_DEF + '<linearGradient id="bw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7A2A8E"/><stop offset="1" stop-color="#3E1460"/></linearGradient>')
    board = D('M40 90 Q40 56 90 54 L200 54 Q270 10 340 54 L450 54 Q500 56 500 90 L500 186 Q500 210 470 210 L70 210 Q40 210 40 186Z')
    s.icon([P(D('M70 200 L60 228 M470 200 L480 228'), '#FFC93C', line=5),
            P(board, '#6A2484', g='v', lt='#9A4AB8'),
            [P(C(x, y, 10), '#F2B92E', g='rad') for x, y in [(40, 90), (500, 90), (40, 186), (500, 186)]]])
    s.add(clip(s, board, ''.join(f'<path d="M{x} 60 q10 14 0 28 q-10 -14 0 -28Z" fill="#FFC93C" opacity=".22"/>' for x in range(50, 500, 30))
               + f'<path d="{board[1].split(chr(34))[1]}" fill="none" stroke="url(#brass)" stroke-width="16"/>'
               + f'<path d="{board[1].split(chr(34))[1]}" fill="none" stroke="#FFF2A0" stroke-width="2" transform="translate(0 0)" opacity=".7"/>'))
    s.add(f'<rect x="64" y="104" width="412" height="88" rx="16" fill="#2A0E3E" opacity=".45"/>'
          f'<rect x="64" y="104" width="412" height="88" rx="16" fill="none" stroke="#FFC93C" stroke-width="2" stroke-dasharray="5 4"/>')
    # 顶部丝带
    rib = D('M110 40 L430 40 L450 62 L430 84 L110 84 L90 62Z')
    s.icon([P(rib, '#E0222E', g='v', lt='#FF5A5A')])
    s.add(f'<text x="270" y="73" font-family="&quot;Baloo 2&quot;, sans-serif" font-weight="800" font-size="34" text-anchor="middle" fill="#FFF4DC" stroke="{INK}" stroke-width="6" paint-order="stroke" letter-spacing="2">BADA BAZAAR</text>')
    s.add(f'<polygon points="{" ".join(f"{f(a)},{f(b)}" for a, b in star_pts(270, 22, 20, 9, 5))}" fill="url(#brass)" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/>')
    for i, x in enumerate(range(70, 480, 34)):
        c = ['#FFC93C', '#E84A7F', '#5BBA47', '#7FD1F2'][i % 4]
        s.add(f'<circle cx="{x}" cy="198" r="9" fill="{c}" opacity=".35" filter="url(#glow)"/><circle cx="{x}" cy="198" r="4.5" fill="{c}" stroke="{INK}" stroke-width="1.6"/>')
    s.add(sparkle(470, 40, 11) + sparkle(64, 42, 8) + sparkle(500, 120, 6))
    s.save('bazaar', 'boss_sign')


def stars():
    for name, col in (('star', '#FFC93C'), ('star_empty', '#8C7A9E')):
        s = Svg(96, 96)
        pts = star_pts(48, 50, 42, 19, 5)
        s.icon([P(smooth(pts, k=.25), col, g='rad', lt='#FFF6B0' if name == 'star' else '#B8AAC8', sh=1.2)], shadow=(48, 90, 30, 5))
        if name == 'star':
            s.add(f'<polygon points="{" ".join(f"{f(a)},{f(b)}" for a, b in star_pts(48, 50, 22, 10, 5))}" fill="#FFF6B0" opacity=".5"/>' + gloss(36, 34, 8, 4, -30, .7) + sparkle(78, 18, 7))
        else:
            s.add(f'<polygon points="{" ".join(f"{f(a)},{f(b)}" for a, b in star_pts(48, 50, 22, 10, 5))}" fill="#5A4A6E" opacity=".35"/>')
        s.save('bazaar', name)
    s = Svg(64, 64)
    s.icon([P(C(33, 34, 26), '#C88A1A', g='v'), P(C(31, 31, 26), '#F7C948', g='rad', sh=1.2),
            P(C(31, 31, 18), '#FFD95A', g='rad', inner='#C88A1A')], outline=True, ow=4)
    s.add(f'<polygon points="{" ".join(f"{f(a)},{f(b)}" for a, b in star_pts(31, 31, 11, 5, 8))}" fill="#E8A21A"/>' + gloss(22, 20, 6, 3, -30, .7))
    s.save('bazaar', 'coin')


def theme_icons():
    """主题小图标：彩色圆章 + 该主题的代表货物（缩小）。"""
    reps = {'spice': ('spice', 0, '#E84A4A'), 'sweets': ('sweets', 0, '#FF9F1C'), 'bangles': ('bangles', 0, '#E84A7F'),
            'toys': ('toys', 0, '#7FD1F2'), 'flowers': ('flowers', 0, '#5BBA47'), 'fruits': ('fruits', 0, '#FFC93C'),
            'festival': ('festival', 0, '#7B4FC9'), 'textiles': ('textiles', 0, '#1FA398'), 'kitchen': ('kitchen', 0, '#8C99AC'),
            'music': ('music', 0, '#C8643A'), 'pottery': ('pottery', 0, '#D9733A'), 'chai': ('chai', 0, '#9A6A3A')}
    for th, (mod, idx, col) in reps.items():
        m = importlib.import_module('th_' + mod)
        it = Svg(128, 128)
        m.ITEMS[idx](it)
        s = Svg(100, 100)
        s.n = 5000  # 避免和货物里的渐变 id 冲突
        s.icon([P(C(50, 52, 44), dark(col, .3), g='v'), P(C(50, 48, 44), col, g='rad')], outline=True, ow=4)
        s.add('<circle cx="50" cy="48" r="37" fill="#FFF6E2" opacity=".92"/><circle cx="50" cy="48" r="37" fill="none" stroke="#FFC93C" stroke-width="2" stroke-dasharray="2 3"/>')
        s.defs += it.defs
        s.add(f'<g transform="translate(12 10) scale(.6)">{"".join(it.body)}</g>')
        s.save('bazaar', f'th_{th}')


def logo():
    W, H = 640, 330
    s = Svg(W, H)
    s.defs.append(BRASS_DEF + '<linearGradient id="lt1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF6B0"/><stop offset=".5" stop-color="#FFC93C"/><stop offset="1" stop-color="#FF8A1A"/></linearGradient>'
                  '<linearGradient id="lt2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFB0D0"/><stop offset=".5" stop-color="#E84A7F"/><stop offset="1" stop-color="#B0185A"/></linearGradient>')
    # 遮阳棚（条纹扇形）
    aw = ''
    for i in range(10):
        x = 70 + i * 50
        c = '#E0222E' if i % 2 == 0 else '#FFF4DC'
        aw += f'<path d="M{x} 30 L{x + 50} 30 L{x + 50} 76 Q{x + 25} 98 {x} 76Z" fill="{c}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
    s.add(f'<rect x="60" y="18" width="520" height="18" rx="9" fill="url(#brass)" stroke="{INK}" stroke-width="4"/>' + aw)
    s.add(''.join(f'<circle cx="{95 + i * 50}" cy="{88}" r="5" fill="#FFC93C" stroke="{INK}" stroke-width="2"/>' for i in range(10)))

    def word(txt, x, y, size, grad, tilt=0):
        base = f'font-family="&quot;Baloo 2&quot;, sans-serif" font-weight="800" font-size="{size}" text-anchor="middle"'
        out = f'<g transform="rotate({tilt} {x} {y})">'
        for k in range(9, 0, -1):  # 立体挤出
            out += f'<text x="{x + k * .5}" y="{y + k}" {base} fill="{INK}" stroke="{INK}" stroke-width="16" stroke-linejoin="round">{txt}</text>'
        out += f'<text x="{x}" y="{y}" {base} fill="{INK}" stroke="{INK}" stroke-width="16" stroke-linejoin="round">{txt}</text>'
        out += f'<text x="{x}" y="{y}" {base} fill="url(#{grad})" stroke="#fff" stroke-width="3" paint-order="stroke">{txt}</text>'
        out += f'<text x="{x}" y="{y}" {base} fill="url(#{grad})">{txt}</text>'
        out += '</g>'
        return out
    s.add(word('Bazaar', 214, 190, 112, 'lt1', -4) + word('Jodi', 500, 196, 112, 'lt2', 4))
    # 印地语丝带
    rib = D('M110 232 L530 232 L556 264 L530 296 L110 296 L84 264Z')
    s.icon([P(rib, '#1FA398', g='v', lt='#5ADACB'), P(poly([(84, 264), (60, 248), (70, 264), (60, 280)]), '#178A80', g='flat'),
            P(poly([(556, 264), (580, 248), (570, 264), (580, 280)]), '#178A80', g='flat')])
    s.add(f'<text x="320" y="280" font-family="&quot;Baloo 2&quot;, sans-serif" font-weight="800" font-size="40" text-anchor="middle" fill="#FFF4DC" stroke="{INK}" stroke-width="7" paint-order="stroke">बाज़ार जोड़ी</text>')
    s.add(sparkle(590, 120, 14) + sparkle(56, 150, 10) + sparkle(370, 110, 8))
    # 左右两张小牌（配对的意思）
    s.save('bazaar', 'logo')


def ambient():
    """环境动画小件：彩旗串（摆动）、花瓣（飘落）、光尘、飞鸟两帧、灯泡光晕。"""
    s = Svg(720, 70)
    cols = ['#E0222E', '#FFC93C', '#1FA398', '#E84A7F', '#FF9F1C', '#7B4FC9']
    s.add(f'<path d="M0 10 Q360 34 720 10" stroke="{INK}" stroke-width="3" fill="none"/>')
    for i, x in enumerate(range(6, 720, 36)):
        y = 10 + 24 * (1 - ((x - 360) / 360) ** 2)
        c = cols[i % 6]
        s.add(f'<path d="M{x} {y:.1f} L{x + 30} {y:.1f} L{x + 15} {y + 40:.1f}Z" fill="{c}" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>'
              f'<path d="M{x + 6} {y + 4:.1f} L{x + 15} {y + 26:.1f}" stroke="#fff" stroke-width="2" opacity=".4"/>'
              f'<circle cx="{x + 15}" cy="{y + 12:.1f}" r="3" fill="#fff" opacity=".6"/>')
    s.save('bazaar', 'amb_bunting')
    s = Svg(28, 20)
    s.add('<path d="M2 10 Q14 -2 26 10 Q14 22 2 10Z" fill="#FF9F1C" stroke="#C25A0A" stroke-width="1.5"/><path d="M6 10 Q14 6 22 10" stroke="#FFD45A" stroke-width="1.5" fill="none"/>')
    s.save('bazaar', 'amb_petal')
    s = Svg(28, 20)
    s.add('<path d="M2 10 Q14 -2 26 10 Q14 22 2 10Z" fill="#E84A7F" stroke="#9A1A48" stroke-width="1.5"/>')
    s.save('bazaar', 'amb_petal2')
    s = Svg(32, 32)
    s.defs.append('<radialGradient id="ds"><stop offset="0" stop-color="#FFF6C8"/><stop offset=".4" stop-color="#FFE080" stop-opacity=".6"/><stop offset="1" stop-color="#FFE080" stop-opacity="0"/></radialGradient>')
    s.add('<circle cx="16" cy="16" r="16" fill="url(#ds)"/>')
    s.save('bazaar', 'amb_dust')
    for k, wing in enumerate(('M4 14 Q12 2 20 12 Q28 2 36 14', 'M4 8 Q12 16 20 12 Q28 16 36 8')):
        s = Svg(40, 22)
        s.add(f'<path d="{wing}" stroke="{INK}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".75"/>')
        s.save('bazaar', f'amb_bird{k}')
    s = Svg(96, 96)
    s.defs.append('<radialGradient id="lg"><stop offset="0" stop-color="#FFF4C0"/><stop offset=".3" stop-color="#FFC93C" stop-opacity=".6"/><stop offset="1" stop-color="#FF9F1C" stop-opacity="0"/></radialGradient>')
    s.add('<circle cx="48" cy="48" r="48" fill="url(#lg)"/>')
    s.save('bazaar', 'amb_glow')
    # 消除特效用：小星屑、金色光环
    s = Svg(40, 40)
    s.add(sparkle(20, 20, 18, '#FFF6B0') + sparkle(20, 20, 9, '#fff'))
    s.save('bazaar', 'fx_star')
    s = Svg(128, 128)
    s.defs.append('<radialGradient id="rg"><stop offset=".72" stop-color="#FFE58A" stop-opacity="0"/><stop offset=".86" stop-color="#FFE58A" stop-opacity=".9"/><stop offset="1" stop-color="#FFE58A" stop-opacity="0"/></radialGradient>')
    s.add('<circle cx="64" cy="64" r="64" fill="url(#rg)"/>')
    s.save('bazaar', 'fx_ring')


def build():
    tiles(); tray(); thela(); tokri(); boosters(); signs(); stars(); theme_icons(); logo(); ambient()
