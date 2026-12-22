"""Masala Match 重做美术（v2）。pack `match3` → games/match3/assets/match3.{webp,json}；pack `match3_bg` → bg/*.webp。
图块：红辣椒 / 橙万寿菊 / 黄芒果 / 绿槟榔叶（心形）/ 蓝釉陶罐 / 紫茄子，颜色 + 轮廓双重区分；彩虹块 = 七色香料盒。"""
import importlib
from lib import *

PK = 'match3'


def item_svg():
    return Svg(168, 168, -20, -20, 2)   # 四周留余量、2 倍渲染，pack 时裁边缩进 120 居中到 128


def t_paan(s):
    body = smooth([(64, 112), (30, 84), (16, 54), (26, 30), (48, 24), (64, 38), (80, 24), (102, 30), (112, 54), (98, 84)], k=.9)
    s.icon([P(D('M64 40 Q60 22 70 10'), '#3E8E33', line=6),
            P(body, '#3FB04A', g='lin', lt='#B8F06A', dk='#157A4A', sh=1.2),
            line('M64 44 L64 104', '#1E7A3A', 2.4, .8),
            line('M64 56 Q46 52 34 62 M64 56 Q82 52 94 62 M64 72 Q50 70 42 80 M64 72 Q78 70 86 80 M64 88 Q56 88 52 94 M64 88 Q72 88 76 94', '#1E7A3A', 1.6, .6),
            gloss(40, 46, 13, 6, -35, .5), arc_hl('M92 40 Q104 50 102 66', 3, .35)], shadow=(64, 116, 40))


def t_pot(s):
    body = smooth([(64, 112), (30, 104), (16, 78), (26, 52), (46, 42), (82, 42), (102, 52), (112, 78), (98, 104)], k=.9)
    neck = D('M44 44 Q46 30 40 24 L88 24 Q82 30 84 44Z')
    rim = E(64, 23, 27, 8)
    s.icon([P(body, '#2D7BEA', g='rad', lt='#9AD4FF', dk='#1B2E9A', sh=1.2), P(neck, '#2D7BEA', g='cyl'),
            P(rim, '#5AA6F7', g='v'), P(E(64, 23, 19, 4.5), '#12205E', g='flat', out=False, fx=False),
            clip(s, body, ''.join(f'<path d="M{x} 66 q8 -12 16 0 q-8 12 -16 0Z" fill="#FFF6E2" opacity=".92"/><circle cx="{x + 8}" cy="66" r="2.6" fill="#F2B92E"/>' for x in (18, 40, 56, 72, 94))
                 + '<path d="M10 82 Q64 96 118 82" stroke="#FFF6E2" stroke-width="3" fill="none" opacity=".9"/><path d="M12 54 Q64 46 116 54" stroke="#FFF6E2" stroke-width="2.4" fill="none" opacity=".8"/>'
                 + ''.join(f'<circle cx="{x}" cy="{92 + abs(x - 64) * -.08}" r="2.4" fill="#FFF6E2" opacity=".9"/>' for x in range(28, 104, 12))),
            gloss(38, 58, 10, 16, 20, .5), sparkle(96, 40, 6)], shadow=(64, 116, 44))


def t_brinjal(s):
    body = smooth([(50, 36), (78, 34), (100, 54), (108, 82), (94, 108), (66, 114), (40, 102), (28, 76), (34, 50)], k=.95)
    cap = smooth([(40, 44), (48, 26), (64, 22), (80, 26), (88, 44), (76, 40), (70, 52), (64, 40), (56, 52), (50, 40)], k=.5)
    s.icon([P(body, '#7B3FC9', g='rad', lt='#D9A8FF', dk='#35186E', sh=1.25),
            P(D('M64 26 Q62 14 72 8'), '#3E8E33', line=7), P(cap, '#4FA83D', g='lin'),
            gloss(48, 66, 9, 18, 18, .55), arc_hl('M92 70 Q98 88 88 100', 3, .3)], shadow=(66, 118, 40))


def tiles():
    sp = importlib.import_module('th_spice'); fr = importlib.import_module('th_fruits'); fl = importlib.import_module('th_flowers')
    for name, fn in [('tile_chili', sp.chilli), ('tile_marigold', fl.marigold), ('tile_mango', fr.mango), ('tile_leaf', t_paan),
                     ('tile_drop', t_pot), ('tile_brinjal', t_brinjal), ('tile_rainbow', sp.dabba)]:
        s = item_svg(); fn(s); s.save(PK + '_items', name)


def cells():
    # 棋盘格：两种深浅的镶木格，带细花纹
    for name, a, b in (('cell_light', '#FFE9BE', '#F2CE8E'), ('cell_dark', '#F7D9A0', '#E6BA74')):
        s = Svg(96, 96)
        gid = s.uid('c')
        s.defs.append(f'<linearGradient id="{gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient>')
        s.add(f'<rect x="3" y="3" width="90" height="90" rx="16" fill="url(#{gid})"/>'
              f'<rect x="3" y="3" width="90" height="90" rx="16" fill="none" stroke="{dark(b, .25)}" stroke-width="2" opacity=".55"/>'
              f'<path d="M14 6 L82 6" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".7"/>'
              f'<path d="M90 16 L90 78 Q90 90 78 90 L16 90" stroke="{dark(b, .35)}" stroke-width="2.5" fill="none" opacity=".35" stroke-linecap="round"/>'
              + rangoli(48, 48, 20, ['#D9A35A', '#E8BE7A', '#D9A35A'], 8, .28))
        s.save(PK, name)
    # 果冻：半透明玫瑰色糖浆层 + 强高光
    s = Svg(96, 96)
    s.defs.append('<radialGradient id="jl" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="#FFC2DE"/><stop offset=".55" stop-color="#F2609C"/><stop offset="1" stop-color="#B02A78"/></radialGradient>')
    s.add(f'<rect x="4" y="4" width="88" height="88" rx="20" fill="url(#jl)" stroke="#8E1A5E" stroke-width="3.5" opacity=".9"/>'
          '<rect x="10" y="10" width="76" height="76" rx="15" fill="none" stroke="#FFD8EC" stroke-width="2" opacity=".65"/>'
          '<path d="M18 14 Q44 9 62 14" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".8"/>'
          '<circle cx="74" cy="17" r="3.5" fill="#fff" opacity=".8"/>'
          '<path d="M84 30 L84 72 Q84 84 72 84 L34 84" stroke="#FFB0D8" stroke-width="2.5" fill="none" opacity=".6" stroke-linecap="round"/>'
          '<circle cx="30" cy="62" r="4" fill="#fff" opacity=".25"/><circle cx="62" cy="48" r="6" fill="#fff" opacity=".18"/><circle cx="46" cy="72" r="3" fill="#fff" opacity=".22"/>')
    s.save(PK, 'jelly')
    # 木箱：2 血完好、1 血开裂
    for hp in (2, 1):
        s = Svg(96, 96)
        s.defs.append(BRASS_DEF)
        box = R(6, 6, 84, 84, 14)
        s.icon([P(box, '#B9783F', g='lin', tex='noise', lt='#E8B27A', dk='#6E3A1C')], ow=4)
        planks = ''.join(f'<path d="M10 {y} L86 {y}" stroke="#6E3A1C" stroke-width="2.2" opacity=".7"/><path d="M10 {y + 2.5} L86 {y + 2.5}" stroke="#F2C890" stroke-width="1.2" opacity=".5"/>' for y in (32, 62))
        grain = ''.join(f'<path d="M{14 + i * 9} {y} q6 -3 12 0 t12 0" stroke="#8A4E26" stroke-width="1.2" fill="none" opacity=".45"/>' for i, y in enumerate((16, 24, 44, 52, 74, 80, 18, 46)))
        s.add(clip(s, box, planks + grain))
        s.add('<rect x="12" y="12" width="72" height="72" rx="9" fill="none" stroke="#6E3A1C" stroke-width="5"/><rect x="12" y="12" width="72" height="72" rx="9" fill="none" stroke="#E8B27A" stroke-width="1.5" opacity=".7"/>')
        for (x, y, sx, sy) in [(6, 6, 1, 1), (90, 6, -1, 1), (6, 90, 1, -1), (90, 90, -1, -1)]:
            s.add(f'<g transform="translate({x} {y}) scale({sx} {sy})"><path d="M0 14 Q0 0 14 0 L26 0 L26 8 Q10 8 8 26 L0 26Z" fill="url(#brass)" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="9" cy="9" r="2.6" fill="#8A5A12"/><circle cx="8.3" cy="8.3" r="1" fill="#FFF2A0"/></g>')
        if hp == 2:
            s.add(rangoli(48, 48, 15, ['#F2B92E', '#FFE27A', '#C8102E'], 8, .95) + gloss(26, 22, 10, 3, -20, .4))
        else:
            s.add('<path d="M22 20 L74 76 M74 20 L22 76" stroke="#6E3A1C" stroke-width="7" stroke-linecap="round"/><path d="M22 20 L74 76 M74 20 L22 76" stroke="#D9A060" stroke-width="2.5" stroke-linecap="round" opacity=".8"/>' + gloss(26, 22, 10, 3, -20, .4))
        s.save(PK, f'crate_{hp}')


def overlays():
    # 直线块：两端箭头 + 发光带；炸弹：一圈火花
    for name, rot in (('ov_line_h', 0), ('ov_line_v', 90)):
        s = Svg(128, 128)
        s.defs.append(lin('lg', ['#FFFFFF', '#FFF2A0', '#FFFFFF'], False))
        arrow = lambda sx: (f'<g transform="translate(64 64) scale({sx} 1)"><path d="M34 -20 L60 0 L34 20 L34 9 L16 9 L16 -9 L34 -9Z" fill="{INK}" stroke="{INK}" stroke-width="9" stroke-linejoin="round"/>'
                            '<path d="M34 -20 L60 0 L34 20 L34 9 L16 9 L16 -9 L34 -9Z" fill="url(#lg)" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>'
                            '<path d="M36 -13 L50 -2" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>')
        s.add(f'<g transform="rotate({rot} 64 64)"><rect x="6" y="52" width="116" height="24" rx="12" fill="#FFF6B0" opacity=".55" filter="url(#glow)"/>{arrow(1)}{arrow(-1)}</g>')
        s.save(PK, name)
    s = Svg(128, 128)
    out = '<circle cx="64" cy="64" r="50" fill="none" stroke="#FFF2A0" stroke-width="12" opacity=".5" filter="url(#glow)"/>'
    out += f'<circle cx="64" cy="64" r="52" fill="none" stroke="{INK}" stroke-width="9" stroke-dasharray="14 13.2"/><circle cx="64" cy="64" r="52" fill="none" stroke="#FFD34D" stroke-width="5" stroke-dasharray="14 13.2"/>'
    for i in range(6):
        a = math.radians(i * 60 + 30); x, y = 64 + math.cos(a) * 52, 64 + math.sin(a) * 52
        out += sparkle(x, y, 13, INK, 1) + sparkle(x, y, 9, '#fff', 1)
    s.add(out)
    s.save(PK, 'ov_bomb')
    # 选中框、提示光、火花
    s = Svg(112, 112)
    s.defs.append(BRASS_DEF)
    s.add(f'<rect x="8" y="8" width="96" height="96" rx="22" fill="none" stroke="{INK}" stroke-width="11"/><rect x="8" y="8" width="96" height="96" rx="22" fill="none" stroke="url(#brass)" stroke-width="6"/>'
          '<rect x="8" y="8" width="96" height="96" rx="22" fill="none" stroke="#fff" stroke-width="1.6" opacity=".8"/>'
          + ''.join(sparkle(x, y, 9, '#fff') for x, y in [(10, 10), (102, 102)]))
    s.save(PK, 'sel_ring')
    s = Svg(128, 128)
    s.defs.append('<radialGradient id="hg" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".55" stop-color="#FFE14D" stop-opacity=".75"/><stop offset="1" stop-color="#FFC93C" stop-opacity="0"/></radialGradient>')
    s.add('<rect x="0" y="0" width="128" height="128" rx="40" fill="url(#hg)"/>')
    s.save(PK, 'hint_glow')
    s = Svg(48, 48)
    s.add(sparkle(24, 24, 22, '#FFD34D') + sparkle(24, 24, 12, '#fff'))
    s.save(PK, 'fx_spark')
    # 各色碎屑（消除粒子用白色小花瓣，运行时染色）
    s = Svg(32, 32)
    s.add('<path d="M16 2 Q28 10 16 30 Q4 10 16 2Z" fill="#fff"/><path d="M16 6 Q22 12 16 24" stroke="#000" stroke-opacity=".12" stroke-width="2" fill="none"/>')
    s.save(PK, 'fx_petal')


def board_parts():
    # 棋盘托盘（7×8 格 = 644×736，四周留木框）：黄铜包角的木托盘
    W, H = 708, 804
    s = Svg(W, H)
    s.defs.append(BRASS_DEF + '<linearGradient id="tw" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C98A4E"/><stop offset=".5" stop-color="#9A5A2A"/><stop offset="1" stop-color="#6E3A1C"/></linearGradient>'
                  '<linearGradient id="ti" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4A2412"/><stop offset=".12" stop-color="#7A4420"/><stop offset="1" stop-color="#8A5028"/></linearGradient>')
    s.add(f'<ellipse cx="{W / 2}" cy="{H - 14}" rx="{W / 2 - 30}" ry="12" fill="{INK}" opacity=".35" filter="url(#soft)"/>'
          f'<rect x="6" y="14" width="{W - 12}" height="{H - 26}" rx="44" fill="#4A2412" stroke="{INK}" stroke-width="6"/>'
          f'<rect x="6" y="6" width="{W - 12}" height="{H - 26}" rx="44" fill="url(#tw)" stroke="{INK}" stroke-width="6"/>'
          f'<rect x="12" y="11" width="{W - 24}" height="{H - 36}" rx="39" fill="none" stroke="#F2C890" stroke-width="2.5" opacity=".6"/>')
    rnd = random.Random(4)
    s.add('<g opacity=".3">' + ''.join(f'<path d="M{rnd.randint(20, W - 120)} {y} q30 {rnd.randint(-5, 5)} 60 0 t60 0" stroke="#3A1E0C" stroke-width="1.5" fill="none"/>' for y in list(range(12, 30, 5)) + list(range(H - 44, H - 26, 5))) + '</g>')
    s.add(f'<rect x="26" y="26" width="{W - 52}" height="{H - 66}" rx="28" fill="url(#ti)" stroke="{INK}" stroke-width="4"/>'
          f'<rect x="26" y="26" width="{W - 52}" height="{H - 66}" rx="28" fill="none" stroke="url(#brass)" stroke-width="2" opacity=".9" transform="translate(0 0)"/>')
    for (x, y, sx, sy) in [(6, 6, 1, 1), (W - 6, 6, -1, 1), (6, H - 20, 1, -1), (W - 6, H - 20, -1, -1)]:
        s.add(f'<g transform="translate({x} {y}) scale({sx} {sy})"><path d="M0 44 Q0 0 44 0 L96 0 Q84 14 70 16 Q24 20 18 68 Q14 84 0 96Z" fill="url(#brass)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
              '<path d="M10 40 Q12 12 40 10" stroke="#FFF8C8" stroke-width="3" fill="none" stroke-linecap="round" opacity=".9"/>'
              '<circle cx="26" cy="26" r="6" fill="#8A5A12"/><circle cx="24.5" cy="24.5" r="2.2" fill="#FFF2A0"/><path d="M52 8 q8 6 16 0 M8 52 q6 8 0 16" stroke="#8A5A12" stroke-width="2" fill="none"/></g>')
    s.save(PK, 'board_tray')

    # HUD 牌：布幅挂牌 680×212
    W, H = 700, 236
    s = Svg(W, H)
    panel(s, 680, 206, pad=10)
    s.add(scallop(40, 660, 204, 9, '#D98A4A', False, .6))
    s.add('<path d="M214 40 L214 190" stroke="#D98A4A" stroke-width="2" stroke-dasharray="2 6" opacity=".8"/>')
    s.save(PK, 'hud_card')

    # 分数条的轨道和填充
    s = Svg(416, 34)
    s.add(f'<rect x="3" y="3" width="410" height="28" rx="14" fill="#5A3418" stroke="{INK}" stroke-width="4"/><rect x="7" y="7" width="402" height="8" rx="4" fill="#000" opacity=".25"/>')
    s.save(PK, 'bar_track')
    s = Svg(400, 20)
    s.defs.append(lin('bf', ['#FFE27A', '#FF9F1C', '#F2542D']))
    s.add('<rect width="400" height="20" rx="10" fill="url(#bf)"/><rect x="6" y="3" width="388" height="5" rx="2.5" fill="#fff" opacity=".55"/>'
          + ''.join(f'<path d="M{x} 20 l10 -20 l8 0 l-10 20Z" fill="#fff" opacity=".16"/>' for x in range(0, 400, 28)))
    s.save(PK, 'bar_fill')


def logo():
    W, H = 640, 330
    s = Svg(W, H)
    s.defs.append(BRASS_DEF + lin('lt1', ['#FFF6B0', '#FFC93C', '#FF8A1A']) + lin('lt2', ['#FFD0C0', '#F2542D', '#B0181E']))
    s.add(word('Masala', 250, 128, 118, 'lt1', -4) + word('Match', 392, 226, 118, 'lt2', 3))
    ribbon(s, 150, 250, 340, 62, TEAL, 'मसाला मैच', 40, '#5ADACB')
    s.add(sparkle(590, 80, 14) + sparkle(60, 60, 10) + sparkle(560, 250, 8) + sparkle(90, 200, 7))
    s.save(PK, 'logo')
    # Logo 两侧的小辣椒和万寿菊在场景里用图块帧摆，不画进 Logo


def nodes():
    # 关卡地图节点：已过关（金）/ 当前（橙，带光）/ 未解锁（灰）
    for name, col, lt_ in (('node_done', '#F2B92E', '#FFF2A0'), ('node_now', '#FF7A2A', '#FFD08A'), ('node_lock', '#8C7A9E', '#C8BCD8')):
        s = Svg(120, 124)
        if name == 'node_now':
            s.add('<circle cx="60" cy="56" r="56" fill="#FFE14D" opacity=".55" filter="url(#glow)"/>')
        s.icon([P(E(60, 66, 50, 46), dark(col, .35), g='flat'), P(C(60, 56, 50), col, g='rad', lt=lt_, sh=1.15)], shadow=(60, 114, 44, 7), ow=5)
        s.add(f'<circle cx="60" cy="56" r="40" fill="none" stroke="{lt_}" stroke-width="2.5" stroke-dasharray="3 6" opacity=".9"/>'
              + gloss(40, 32, 14, 6, -30, .55))
        if name == 'node_lock':
            s.add(f'<g transform="translate(60 58)"><path d="M-13 -6 L-13 -16 Q-13 -30 0 -30 Q13 -30 13 -16 L13 -6" stroke="{INK}" stroke-width="11" fill="none"/><path d="M-13 -6 L-13 -16 Q-13 -30 0 -30 Q13 -30 13 -16 L13 -6" stroke="#E6E0F0" stroke-width="5" fill="none"/>'
                  f'<rect x="-21" y="-8" width="42" height="34" rx="9" fill="#F2B92E" stroke="{INK}" stroke-width="4.5"/><circle cx="0" cy="6" r="5" fill="{INK}"/><rect x="-2.5" y="6" width="5" height="11" rx="2" fill="{INK}"/></g>')
        s.save(PK, name)
    # 小星星（地图节点下方）
    for name, col in (('mstar', '#FFC93C'), ('mstar_off', '#6E5A86')):
        s = Svg(40, 40)
        s.icon([P(smooth(star_pts(20, 21, 16, 7.5, 5), k=.25), col, g='rad', lt='#FFF6B0' if name == 'mstar' else '#9A8AB0')], ow=3)
        s.save(PK, name)


def bg():
    """厨房/香料铺背景 720×1280，三种氛围。层次：窗外远景 → 墙面与货架（罐子、挂着的锅勺）→ 台面（舞台：桌布）→ 近景（垂下的辣椒串、万寿菊花环）→ 压角。"""
    W, H = 720, 1280
    moods = {
        'day': dict(wall=['#FFE2B0', '#F7C98A', '#EBA86A'], sky=['#8FD8F7', '#D8F2FF'], far='#A8BEDD', shelf='#A8642E', cloth='#C8302E', cloth2='#8E1A2A', tint=None, glow=0),
        'dusk': dict(wall=['#F2B08A', '#D9806A', '#A8506A'], sky=['#5A3A8A', '#FF9A6A'], far='#7A5A9A', shelf='#8A4A2A', cloth='#1F8A8A', cloth2='#14606A', tint='#5A2A6E', glow=.5),
        'night': dict(wall=['#6A5490', '#4A3E78', '#2E2858'], sky=['#0A1030', '#2A2468'], far='#2A2A5E', shelf='#5A3420', cloth='#8E1A6A', cloth2='#5E0E4A', tint='#141040', glow=1),
    }
    for mi, (mood, m) in enumerate(moods.items()):
        rnd = random.Random(7 + mi)
        s = Svg(W, H)
        s.defs += [lin('wall', m['wall']), lin('sky', m['sky']), BRASS_DEF,
                   '<radialGradient id="vig" cx=".5" cy=".5" r=".78"><stop offset=".55" stop-color="#140E3A" stop-opacity="0"/><stop offset="1" stop-color="#140E3A" stop-opacity=".45"/></radialGradient>',
                   f'<radialGradient id="rugin" cx=".5" cy=".45" r=".75"><stop offset="0" stop-color="{light(m["cloth"], .1)}"/><stop offset="1" stop-color="{m["cloth2"]}"/></radialGradient>',
                   '<filter id="farblur"><feGaussianBlur stdDeviation="2"/></filter>',
                   '<filter id="glowbig" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="14"/></filter>',
                   '<pattern id="wp" width="72" height="72" patternUnits="userSpaceOnUse"><path d="M36 8 q12 14 0 28 q-12 -14 0 -28Z M0 44 q12 14 0 28 M72 44 q-12 14 0 28" fill="none" stroke="#fff" stroke-width="2" opacity=".16"/><circle cx="36" cy="54" r="3" fill="#fff" opacity=".14"/><circle cx="0" cy="18" r="3" fill="#fff" opacity=".14"/><circle cx="72" cy="18" r="3" fill="#fff" opacity=".14"/></pattern>']
        s.add(f'<rect width="{W}" height="{H}" fill="url(#wall)"/><rect width="{W}" height="{H}" fill="url(#wp)"/>')
        # 拱形窗（远景：模糊的屋顶和穹顶）
        wx, wy, ww, wh = 210, 26, 300, 250
        arch = f'M{wx} {wy + wh} L{wx} {wy + 120} Q{wx} {wy} {wx + ww / 2} {wy} Q{wx + ww} {wy} {wx + ww} {wy + 120} L{wx + ww} {wy + wh}Z'
        cid = s.uid('w')
        s.defs.append(f'<clipPath id="{cid}"><path d="{arch}"/></clipPath>')
        far = f'<rect x="{wx}" y="{wy}" width="{ww}" height="{wh}" fill="url(#sky)"/>'
        if mood == 'night':
            far += ''.join(f'<circle cx="{rnd.uniform(wx, wx + ww):.0f}" cy="{rnd.uniform(wy, wy + 150):.0f}" r="{rnd.uniform(.8, 2):.1f}" fill="#fff" opacity="{rnd.uniform(.5, 1):.2f}"/>' for _ in range(40))
            far += f'<circle cx="{wx + 220}" cy="{wy + 70}" r="22" fill="#F4F0D8"/><circle cx="{wx + 230}" cy="{wy + 64}" r="20" fill="{m["sky"][0]}"/>'
        else:
            far += f'<circle cx="{wx + 210}" cy="{wy + (150 if mood == "dusk" else 70)}" r="70" fill="#FFF2B0" opacity=".5" filter="url(#glowbig)"/><circle cx="{wx + 210}" cy="{wy + (150 if mood == "dusk" else 70)}" r="30" fill="#FFF6C8"/>'
        far += '<g filter="url(#farblur)">'
        x = wx - 10
        while x < wx + ww:
            bw_, bh_ = rnd.randint(40, 70), rnd.randint(50, 120)
            c = mix(m['far'], '#FFFFFF', rnd.uniform(0, .25))
            far += f'<rect x="{x}" y="{wy + wh - bh_}" width="{bw_}" height="{bh_}" fill="{c}"/>'
            if rnd.random() < .45:
                far += f'<path d="M{x + 6} {wy + wh - bh_} q{(bw_ - 12) / 2} {-bw_ * .7} {bw_ - 12} 0Z" fill="{c}"/><rect x="{x + bw_ / 2 - 1.5}" y="{wy + wh - bh_ - bw_ * .5}" width="3" height="14" fill="{c}"/>'
            if m['glow']:
                far += ''.join(f'<rect x="{x + 8 + k * 14}" y="{wy + wh - bh_ + 14 + j * 22}" width="6" height="9" fill="#FFD84A" opacity="{rnd.choice([0, .9, .7])}"/>' for k in range(int(bw_ // 16)) for j in range(int(bh_ // 26)))
            x += bw_ + rnd.randint(-6, 8)
        far += '</g>'
        s.add(f'<g clip-path="url(#{cid})">{far}</g><path d="{arch}" fill="none" stroke="{INK}" stroke-width="16"/><path d="{arch}" fill="none" stroke="{m["shelf"]}" stroke-width="10"/><path d="{arch}" fill="none" stroke="#F2C890" stroke-width="2" opacity=".6"/>'
              f'<path d="M{wx + ww / 2} {wy + 6} L{wx + ww / 2} {wy + wh} M{wx} {wy + 130} L{wx + ww} {wy + 130}" stroke="{INK}" stroke-width="9"/><path d="M{wx + ww / 2} {wy + 6} L{wx + ww / 2} {wy + wh} M{wx} {wy + 130} L{wx + ww} {wy + 130}" stroke="{m["shelf"]}" stroke-width="5"/>'
              f'<rect x="{wx - 22}" y="{wy + wh - 4}" width="{ww + 44}" height="20" rx="8" fill="{m["shelf"]}" stroke="{INK}" stroke-width="5"/>')
        # 两侧货架 + 罐子
        jar_cols = ['#E4262A', '#F7B500', '#86C25A', '#F28C28', '#7B4FC9', '#2D7BEA', '#C8643A', '#E84A7F']

        def shelf(x0, x1, y):
            out = f'<rect x="{x0}" y="{y}" width="{x1 - x0}" height="18" rx="6" fill="{m["shelf"]}" stroke="{INK}" stroke-width="5"/><rect x="{x0 + 4}" y="{y + 3}" width="{x1 - x0 - 8}" height="3" rx="1.5" fill="#fff" opacity=".3"/>'
            x = x0 + 14
            while x < x1 - 50:
                w_ = rnd.randint(40, 54); h_ = rnd.randint(54, 84); c = rnd.choice(jar_cols)
                kind = rnd.random()
                if kind < .6:   # 玻璃罐
                    out += (f'<rect x="{x}" y="{y - h_}" width="{w_}" height="{h_}" rx="12" fill="#DDF2FF" stroke="{INK}" stroke-width="4" opacity=".95"/>'
                            f'<rect x="{x + 4}" y="{y - h_ * .68}" width="{w_ - 8}" height="{h_ * .68 - 4}" rx="9" fill="{c}"/>'
                            f'<rect x="{x + 4}" y="{y - h_ * .68}" width="{w_ - 8}" height="7" rx="3" fill="{light(c, .4)}"/>'
                            f'<rect x="{x + 3}" y="{y - h_ - 10}" width="{w_ - 6}" height="14" rx="5" fill="{dark(c, .2)}" stroke="{INK}" stroke-width="4"/>'
                            f'<path d="M{x + 9} {y - h_ + 12} L{x + 9} {y - 14}" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".65"/>')
                else:           # 黄铜罐
                    out += (f'<path d="M{x} {y} Q{x - 6} {y - h_ * .5} {x + 8} {y - h_ * .8} L{x + w_ - 8} {y - h_ * .8} Q{x + w_ + 6} {y - h_ * .5} {x + w_} {y}Z" fill="url(#brass)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
                            f'<ellipse cx="{x + w_ / 2}" cy="{y - h_ * .8}" rx="{w_ / 2 - 6}" ry="6" fill="#8A5A12" stroke="{INK}" stroke-width="4"/>'
                            f'<path d="M{x + 8} {y - h_ * .6} Q{x + 4} {y - h_ * .3} {x + 8} {y - 10}" stroke="#FFF8C8" stroke-width="3.5" fill="none" stroke-linecap="round" opacity=".8"/>')
                x += w_ + rnd.randint(8, 18)
            return out
        s.add(shelf(-10, 196, 150) + shelf(524, 730, 150) + shelf(-10, 190, 262) + shelf(530, 730, 262))
        if m['tint']:
            s.add(f'<rect width="{W}" height="300" fill="{m["tint"]}" opacity="{.22 if mood == "dusk" else .4}"/>')
        # 台面 + 舞台桌布（棋盘放这里：y 300–1120）
        s.add(f'<rect x="-10" y="290" width="{W + 20}" height="1000" fill="{dark(m["shelf"], .15)}"/><rect x="-10" y="290" width="{W + 20}" height="14" fill="{light(m["shelf"], .3)}" opacity=".7"/><rect x="-10" y="286" width="{W + 20}" height="8" fill="{INK}"/>')
        s.add('<g opacity=".25">' + ''.join(f'<path d="M{rnd.randint(-40, W)} {y} q40 {rnd.randint(-6, 6)} 80 0 t80 0" stroke="#2A140A" stroke-width="2" fill="none"/>' for y in range(310, H, 22)) + '</g>')
        cx0, cy0, cw, ch = 14, 318, 692, 830
        s.add(f'<rect x="{cx0 + 6}" y="{cy0 + 10}" width="{cw}" height="{ch}" rx="34" fill="#140E3A" opacity=".35" filter="url(#soft)"/>'
              f'<rect x="{cx0}" y="{cy0}" width="{cw}" height="{ch}" rx="34" fill="url(#rugin)" stroke="{INK}" stroke-width="6"/>'
              f'<rect x="{cx0 + 14}" y="{cy0 + 14}" width="{cw - 28}" height="{ch - 28}" rx="24" fill="none" stroke="#FFC93C" stroke-width="4"/>'
              f'<rect x="{cx0 + 24}" y="{cy0 + 24}" width="{cw - 48}" height="{ch - 48}" rx="18" fill="none" stroke="#FFC93C" stroke-width="1.6" stroke-dasharray="3 6" opacity=".8"/>')
        bcid = s.uid('rc')
        s.defs.append(f'<clipPath id="{bcid}"><rect x="{cx0 + 28}" y="{cy0 + 28}" width="{cw - 56}" height="{ch - 56}" rx="16"/></clipPath>')
        pat = ''
        for yy in range(cy0 + 60, cy0 + ch, 92):
            for k, xx in enumerate(range(cx0 + 60, cx0 + cw, 92)):
                pat += f'<path d="M{xx} {yy - 18} q14 18 0 36 q-14 -18 0 -36Z" fill="#FFC93C" opacity=".13"/><circle cx="{xx + 46}" cy="{yy + 46}" r="4" fill="#FFC93C" opacity=".14"/>'
        s.add(f'<g clip-path="url(#{bcid})">{pat}</g>')
        for (fx, fy, sx, sy) in [(cx0 + 34, cy0 + 34, 1, 1), (cx0 + cw - 34, cy0 + 34, -1, 1), (cx0 + 34, cy0 + ch - 34, 1, -1), (cx0 + cw - 34, cy0 + ch - 34, -1, -1)]:
            s.add(flourish(fx, fy, sx, sy, '#FFC93C', .85, 1.5))
        # 近景：顶部一根杆子，挂着辣椒串、万寿菊花环、锅勺
        s.add(f'<rect x="-10" y="0" width="{W + 20}" height="18" fill="{m["shelf"]}" stroke="{INK}" stroke-width="5"/>')
        for gx, n, cols in [(40, 9, ('#FF8A1A', '#FFC21A')), (680, 10, ('#FF8A1A', '#FFC21A')), (118, 6, ('#E4262A', '#C81E22')), (602, 7, ('#E4262A', '#C81E22'))]:
            out = f'<path d="M{gx} 14 L{gx} {14 + n * 30}" stroke="{INK}" stroke-width="3"/>'
            for i in range(n):
                y = 34 + i * 30; c = cols[i % 2]
                if cols[0] == '#E4262A':
                    a = -24 if i % 2 else 24
                    out += f'<g transform="rotate({a} {gx} {y})"><path d="M{gx - 6} {y - 12} Q{gx + 12} {y} {gx} {y + 24} Q{gx - 12} {y + 4} {gx - 6} {y - 12}Z" fill="{c}" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/><path d="M{gx - 3} {y - 6} Q{gx + 4} {y + 2} {gx} {y + 14}" stroke="#FF8A8A" stroke-width="2.4" fill="none" stroke-linecap="round"/><circle cx="{gx - 5}" cy="{y - 13}" r="4" fill="#4FA83D" stroke="{INK}" stroke-width="2.5"/></g>'
                else:
                    out += f'<circle cx="{gx}" cy="{y}" r="16" fill="{c}" stroke="{INK}" stroke-width="3.5"/><circle cx="{gx}" cy="{y}" r="10" fill="none" stroke="{dark(c, .25)}" stroke-width="2" stroke-dasharray="3 3"/><circle cx="{gx - 5}" cy="{y - 5}" r="4" fill="#fff" opacity=".45"/>'
            s.add(out)
        # 底部角落：左边一筐辣椒，右边黄铜碗香料
        s.add(f'<ellipse cx="60" cy="{H - 6}" rx="120" ry="60" fill="#8A5A2A" stroke="{INK}" stroke-width="6"/>' + ''.join(f'<path d="M{-60 + i * 22} {H - 50 + (i % 2) * 8} q11 8 22 0" stroke="#5E3A16" stroke-width="3" fill="none"/>' for i in range(11))
              + ''.join(f'<g transform="rotate({rnd.randint(-70, 70)} {x} {H - 62})"><path d="M{x - 7} {H - 78} Q{x + 14} {H - 62} {x} {H - 36} Q{x - 14} {H - 58} {x - 7} {H - 78}Z" fill="{rnd.choice(["#E4262A", "#F02D2D", "#C81E22"])}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/></g>' for x in range(4, 150, 24)))
        s.add(f'<path d="M{W - 170} {H - 60} Q{W - 160} {H + 30} {W - 60} {H + 30} Q{W + 40} {H + 30} {W + 50} {H - 60}Z" fill="url(#brass)" stroke="{INK}" stroke-width="6"/>'
              f'<ellipse cx="{W - 60}" cy="{H - 60}" rx="110" ry="26" fill="#F7B500" stroke="{INK}" stroke-width="6"/><ellipse cx="{W - 80}" cy="{H - 68}" rx="50" ry="10" fill="#FFE27A" opacity=".7"/>')
        if m['glow']:
            for lx in range(30, W, 60):
                c = ['#FFD84A', '#FF7A7A', '#7FE0FF', '#9AF07A'][(lx // 60) % 4]
                s.add(f'<circle cx="{lx}" cy="{24 + (lx % 120) / 12}" r="16" fill="{c}" opacity="{.5 * m["glow"]}" filter="url(#glowbig)"/><circle cx="{lx}" cy="{24 + (lx % 120) / 12}" r="6" fill="{c}" stroke="{INK}" stroke-width="2"/>')
        s.add(f'<rect width="{W}" height="{H}" fill="url(#vig)"/>')
        s.save(PK + '_bg', f'bg_board_{mi}')


def build():
    tiles(); cells(); overlays(); board_parts(); logo(); nodes(); bg()
