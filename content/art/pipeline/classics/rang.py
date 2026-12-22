"""Rang Sort 重做美术（v2）。帧名和尺寸与旧版（../blocks-rang/art.py）一致：layer/layerb 88×60、tube 120×300（内腔 88 宽，y 40–280）、tube_sel 160×340、pot 112、undo 96、puff 64、shelf 640×40。"""
from lib import *

PK = 'rang'
RANG = ['#E84A7F', '#FFC93C', '#5BBA47', '#3B82F6', '#7B4FC9', '#FF9F1C', '#E23B3B', '#1FA398', '#8B5A2B', '#F4EFE6']
LW, LH = 88, 60
TOP = 'M0 10 Q22 2 44 6 Q66 2 88 10'


def layer(name, col, bottom, hidden=False):
    s = Svg(LW, LH)
    gid = s.uid('l')
    shape = (f'{TOP} L88 {LH - 22} Q88 {LH} 66 {LH} L22 {LH} Q0 {LH} 0 {LH - 22} Z' if bottom else f'{TOP} L88 {LH} L0 {LH} Z')
    # 粉末在圆柱瓶里：左右暗、中间亮（竖柱渐变）+ 顶面一条亮边 + 颗粒
    s.defs.append(f'<linearGradient id="{gid}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{dark(col, .3)}"/><stop offset=".25" stop-color="{light(col, .22)}"/><stop offset=".6" stop-color="{col}"/><stop offset="1" stop-color="{dark(col, .38)}"/></linearGradient>'
                  f'<clipPath id="{gid}c"><path d="{shape}"/></clipPath>')
    rr = random.Random(sum(map(ord, name)))
    grains = ''.join(f'<circle cx="{rr.uniform(4, LW - 4):.1f}" cy="{rr.uniform(12, LH - 3):.1f}" r="{rr.uniform(.9, 2.3):.1f}" fill="{rr.choice([light(col, .55), dark(col, .3)])}" opacity=".7"/>' for _ in range(40))
    s.add(f'<path d="{shape}" fill="url(#{gid})"/><g clip-path="url(#{gid}c)">{grains}'
          f'<path d="{TOP} L88 22 Q66 12 44 17 Q22 12 0 22Z" fill="{light(col, .5)}" opacity=".55"/>'
          + ('' if bottom else f'<rect x="0" y="{LH - 6}" width="{LW}" height="6" fill="{dark(col, .4)}" opacity=".45"/>') + '</g>'
          f'<path d="{TOP}" stroke="{light(col, .7)}" stroke-width="3" fill="none" stroke-linecap="round"/>')
    if hidden:
        y = -2 if bottom else 0
        s.add(f'<path d="M35 {24 + y} Q35 {14 + y} 44 {14 + y} Q54 {14 + y} 54 {23 + y} Q54 {29 + y} 46 {33 + y} Q44 {34 + y} 44 {39 + y}" stroke="{INK}" stroke-width="10" fill="none" stroke-linecap="round" opacity=".5"/>'
              f'<path d="M35 {24 + y} Q35 {14 + y} 44 {14 + y} Q54 {14 + y} 54 {23 + y} Q54 {29 + y} 46 {33 + y} Q44 {34 + y} 44 {39 + y}" stroke="#E6DCFA" stroke-width="6" fill="none" stroke-linecap="round"/><circle cx="44" cy="{49 + y}" r="4" fill="#E6DCFA"/>')
    s.save(PK, name)


def build():
    for i, col in enumerate(RANG, 1):
        layer(f'layer_{i}', col, False)
        layer(f'layerb_{i}', col, True)
    layer('layer_hidden', '#5D5275', False, True)
    layer('layerb_hidden', '#5D5275', True, True)
    # 关卡按钮：装满彩粉的陶罐
    s = Svg(112, 112)
    body = D('M22 44 Q8 70 26 92 Q40 106 56 106 Q72 106 86 92 Q104 70 90 44 Z')
    s.icon([P(body, '#C9733A', g='rad', tex='noise', sh=1.15), P(E(56, 42, 38, 12), '#E08A4A', g='v'),
            P(D('M24 40 Q32 18 46 26 Q56 10 68 24 Q82 16 88 40 Z'), '#E84A7F', g='rad', tex='grain'),
            clip(s, body, '<path d="M14 70 Q56 84 98 70" stroke="#FFC93C" stroke-width="4" fill="none"/>' + ''.join(f'<circle cx="{x}" cy="{85 - abs(x - 56) * .12}" r="3.4" fill="#FFF4DC"/>' for x in (34, 45, 56, 67, 78))
                 + ''.join(f'<path d="M{x} 62 l5 -6 l5 6" stroke="#FFF4DC" stroke-width="1.8" fill="none" opacity=".8"/>' for x in (30, 44, 58, 72))),
            gloss(34, 66, 6, 13, 20, .45), sparkle(82, 20, 7)], shadow=(56, 106, 38, 6), ow=4)
    s.save(PK, 'pot')
    s = Svg(96, 96)
    s.icon([P(C(48, 52, 41), '#4A2A8E', g='flat'), P(C(48, 46, 41), '#8A5ADA', g='rad', lt='#D0B0FF', sh=1.2)], ow=4)
    s.add('<circle cx="48" cy="46" r="33" fill="none" stroke="#E6D4FF" stroke-width="2" stroke-dasharray="2 5" opacity=".8"/>'
          f'<path d="M64 66 Q72 46 60 34 Q48 24 34 32 L38 22 L20 36 L38 48 L36 38 Q46 32 54 40 Q62 50 56 62 Z" fill="#fff" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>' + gloss(32, 24, 10, 4, -30, .6))
    s.save(PK, 'undo')
    # 玻璃瓶
    TW, TH = 120, 300
    tube = 'M16 34 L16 268 Q16 292 40 292 L80 292 Q104 292 104 268 L104 34'
    s = Svg(TW, TH)
    s.defs.append('<linearGradient id="gb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#BDE8FA" stop-opacity=".34"/><stop offset=".3" stop-color="#FFFFFF" stop-opacity=".12"/><stop offset=".7" stop-color="#BDE8FA" stop-opacity=".14"/><stop offset="1" stop-color="#6A8AD8" stop-opacity=".34"/></linearGradient>')
    s.add(f'<ellipse cx="60" cy="294" rx="46" ry="7" fill="{INK}" opacity=".3" filter="url(#soft)"/><path d="{tube} Z" fill="url(#gb)"/>')
    s.save(PK, 'tube_back')
    s = Svg(TW, TH)
    s.defs.append('<linearGradient id="rm" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9AD4F2"/><stop offset=".3" stop-color="#F2FBFF"/><stop offset="1" stop-color="#8AB8E8"/></linearGradient>')
    s.add(f'<path d="{tube}" fill="none" stroke="{INK}" stroke-width="7" stroke-linejoin="round"/><path d="{tube}" fill="none" stroke="#DDF4FF" stroke-width="2" stroke-linejoin="round" opacity=".7"/>'
          f'<rect x="8" y="20" width="104" height="18" rx="9" fill="url(#rm)" stroke="{INK}" stroke-width="5"/><rect x="16" y="24" width="60" height="4" rx="2" fill="#fff" opacity=".9"/>'
          '<path d="M27 52 L27 246" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".5"/><path d="M40 58 L40 126" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".35"/>'
          '<path d="M95 70 L95 262" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".22"/><path d="M30 274 Q40 284 56 284" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".4"/>')
    s.save(PK, 'tube_front')
    s = Svg(TW, TH)
    s.defs.append(BRASS_DEF)
    s.add(f'<path d="{tube}" fill="none" stroke="#FFE14D" stroke-width="16" stroke-linejoin="round" opacity=".4" filter="url(#glow)"/><path d="{tube}" fill="none" stroke="url(#brass)" stroke-width="9" stroke-linejoin="round"/>'
          f'<rect x="8" y="20" width="104" height="18" rx="9" fill="url(#brass)" stroke="{INK}" stroke-width="5"/><rect x="16" y="24" width="60" height="4" rx="2" fill="#fff" opacity=".8"/>' + sparkle(104, 20, 11) + sparkle(18, 286, 8))
    s.save(PK, 'tube_done')
    s = Svg(TW + 40, TH + 40)
    s.defs.append('<radialGradient id="g"><stop offset=".6" stop-color="#FFF8C8" stop-opacity="0"/><stop offset=".85" stop-color="#FFE14D" stop-opacity=".6"/><stop offset="1" stop-color="#FFF8C8" stop-opacity="0"/></radialGradient>')
    s.add(f'<ellipse cx="{(TW + 40) / 2}" cy="{(TH + 40) / 2}" rx="{TW / 2 + 14}" ry="{TH / 2 + 14}" fill="url(#g)"/>')
    s.save(PK, 'tube_sel')
    s = Svg(64, 64)
    s.defs.append('<radialGradient id="p"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset=".55" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>')
    s.add('<circle cx="32" cy="32" r="30" fill="url(#p)"/>')
    s.save(PK, 'puff')
    s = Svg(640, 40)
    s.defs.append(BRASS_DEF + lin('wd', ['#C98A4E', '#8A4E26', '#5A3416']))
    s.add(f'<rect x="4" y="8" width="632" height="26" rx="13" fill="url(#wd)" stroke="{INK}" stroke-width="5"/><rect x="14" y="12" width="612" height="4" rx="2" fill="#F2C890" opacity=".7"/>'
          + ''.join(f'<path d="M{x} 24 q20 -4 40 0" stroke="#3A1E0C" stroke-width="1.5" fill="none" opacity=".4"/>' for x in range(30, 600, 70))
          + ''.join(f'<rect x="{x}" y="6" width="26" height="30" rx="6" fill="url(#brass)" stroke="{INK}" stroke-width="4"/><circle cx="{x + 13}" cy="21" r="3.5" fill="#8A5A12"/>' for x in (30, 584)))
    s.save(PK, 'shelf')
    bg()


def bg():
    """Holi 的晴天街角 720×1280：天空和彩粉云（模糊）→ 远处屋顶 → 中景色彩鲜艳的房子和阳台 → 地面石板（瓶子放这里）→ 近景彩旗、彩粉堆。"""
    W, H = 720, 1280
    rnd = random.Random(9)
    s = Svg(W, H)
    s.defs += [lin('sky', ['#5CC4F2', '#A8E4FA', '#FFF2D0']), lin('fl', ['#F7D49A', '#EBB878', '#D99A62']), BRASS_DEF,
               '<filter id="blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="36"/></filter>',
               '<filter id="farblur"><feGaussianBlur stdDeviation="2"/></filter>',
               '<radialGradient id="vig" cx=".5" cy=".5" r=".85"><stop offset=".55" stop-color="#1D2B53" stop-opacity="0"/><stop offset="1" stop-color="#1D2B53" stop-opacity=".4"/></radialGradient>']
    s.add(f'<rect width="{W}" height="{H}" fill="url(#sky)"/>')
    s.add('<g filter="url(#blur)">' + ''.join(f'<circle cx="{rnd.uniform(-40, W + 40):.0f}" cy="{rnd.uniform(0, 620):.0f}" r="{rnd.uniform(70, 150):.0f}" fill="{rnd.choice(RANG[:8])}" opacity="{rnd.uniform(.2, .36):.2f}"/>' for _ in range(16)) + '</g>')
    far = '<g filter="url(#farblur)" opacity=".85">'
    x = -20
    while x < W:
        w_ = rnd.randint(60, 110); h_ = rnd.randint(40, 120); c = mix('#B8C8E8', '#FFFFFF', rnd.uniform(0, .35))
        far += f'<rect x="{x}" y="{640 - h_}" width="{w_}" height="{h_ + 30}" fill="{c}"/>'
        if rnd.random() < .45:
            far += f'<path d="M{x + 8} {640 - h_} q{(w_ - 16) / 2} {-w_ * .6} {w_ - 16} 0Z" fill="{c}"/>'
        x += w_ + rnd.randint(-8, 6)
    s.add(far + '</g>')
    # 中景房子
    x = -30; i = 0
    cols = ['#FF9FBF', '#FFD06A', '#8EDAC8', '#B8A0F0', '#FFB07A']
    while x < W:
        w_ = rnd.randint(150, 210); h_ = rnd.randint(250, 330); c = cols[i % 5]; y = 900 - h_
        s.add(f'<rect x="{x}" y="{y}" width="{w_}" height="{h_}" fill="{c}" stroke="{INK}" stroke-width="5"/><rect x="{x}" y="{y}" width="{w_}" height="{h_}" fill="url(#hs)" opacity=".5"/>'
              f'<rect x="{x - 6}" y="{y - 12}" width="{w_ + 12}" height="18" rx="6" fill="{dark(c, .3)}" stroke="{INK}" stroke-width="5"/>' + scallop(x, x + w_, y + 8, 9, dark(c, .35), False, .9))
        for k in range(2):
            wx = x + 26 + k * (w_ - 100); wy = y + 50
            s.add(f'<path d="M{wx} {wy + 86} L{wx} {wy + 28} Q{wx} {wy} {wx + 24} {wy - 6} Q{wx + 48} {wy} {wx + 48} {wy + 28} L{wx + 48} {wy + 86}Z" fill="#3A4A8E" stroke="{INK}" stroke-width="4.5"/>'
                  f'<path d="M{wx + 8} {wy + 30} L{wx + 18} {wy + 14}" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".5"/><rect x="{wx - 8}" y="{wy + 84}" width="64" height="12" rx="4" fill="{dark(c, .3)}" stroke="{INK}" stroke-width="4"/>')
        s.add(f'<rect x="{x + w_ / 2 - 30}" y="{900 - 110}" width="60" height="110" rx="6" fill="{dark(c, .45)}" stroke="{INK}" stroke-width="4.5"/><circle cx="{x + w_ / 2 + 16}" cy="{900 - 52}" r="4" fill="#FFC93C"/>')
        s.add(''.join(f'<circle cx="{x + rnd.uniform(10, w_ - 10):.0f}" cy="{y + rnd.uniform(30, h_ - 20):.0f}" r="{rnd.uniform(10, 26):.0f}" fill="{rnd.choice(RANG[:8])}" opacity=".45"/>' for _ in range(4)))
        x += w_ + 4; i += 1
    s.defs.append('<linearGradient id="hs" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#3A1E5C" stop-opacity=".5"/></linearGradient>')
    s.add(f'<rect x="0" y="896" width="{W}" height="{H - 896}" fill="url(#fl)"/><rect x="0" y="892" width="{W}" height="8" fill="{INK}"/>'
          + '<g opacity=".4">' + ''.join(f'<path d="M{x} 900 L{x * 1.5 - 180} 1280" stroke="#B8824A" stroke-width="2"/>' for x in range(0, 760, 70)) + ''.join(f'<path d="M0 {y} L{W} {y}" stroke="#B8824A" stroke-width="2"/>' for y in (960, 1040, 1140, 1260)) + '</g>')
    s.add(''.join(f'<ellipse cx="{rnd.uniform(0, W):.0f}" cy="{rnd.uniform(920, H):.0f}" rx="{rnd.uniform(20, 70):.0f}" ry="{rnd.uniform(6, 18):.0f}" fill="{rnd.choice(RANG[:8])}" opacity="{rnd.uniform(.3, .55):.2f}"/>' for _ in range(22)))
    s.add(''.join(f'<circle cx="{rnd.uniform(0, W):.0f}" cy="{rnd.uniform(0, H):.0f}" r="{rnd.uniform(2, 5):.1f}" fill="{rnd.choice(RANG[:8])}" opacity="{rnd.uniform(.4, .8):.2f}"/>' for _ in range(120)))
    for row, (y0, sag) in enumerate([(12, 42), (56, 30)]):
        pts = [(x, y0 + sag * abs(math.sin(math.pi * x / 240))) for x in range(-20, W + 60, 40)]
        s.add('<path d="M' + ' L'.join(f'{x} {y:.0f}' for x, y in pts) + f'" stroke="{INK}" stroke-width="3" fill="none"/>')
        for i, (x, y) in enumerate(pts[:-1]):
            col = RANG[(i + row * 3) % 8]
            s.add(f'<path d="M{x + 3} {y:.0f} L{x + 37} {pts[i + 1][1]:.0f} L{x + 20} {y + 34:.0f}Z" fill="{col}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/><path d="M{x + 8} {y + 4:.0f} L{x + 20} {y + 6:.0f}" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".5"/>')
    for bx, col in [(60, '#E84A7F'), (660, '#3B82F6')]:
        s.add(f'<path d="M{bx - 80} {H - 50} Q{bx - 70} {H + 30} {bx} {H + 30} Q{bx + 70} {H + 30} {bx + 80} {H - 50}Z" fill="url(#brass)" stroke="{INK}" stroke-width="6"/>'
              f'<path d="M{bx - 74} {H - 50} Q{bx - 30} {H - 120} {bx} {H - 96} Q{bx + 40} {H - 124} {bx + 74} {H - 50}Z" fill="{col}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/><ellipse cx="{bx - 24}" cy="{H - 82}" rx="18" ry="7" fill="#fff" opacity=".35"/>')
    s.add(f'<rect width="{W}" height="{H}" fill="url(#vig)"/>')
    s.save(PK + '_bg', 'bg_holi')
