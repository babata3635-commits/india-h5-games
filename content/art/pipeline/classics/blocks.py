"""Rangoli Blocks 重做美术（v2）。帧名和尺寸与旧版（../blocks-rang/art.py）一致：block_1..7 96×96、cell 96、board 688、tray 210×190、beam 64。"""
from lib import *

PK = 'blocks'
BLOCK = ['#F2542D', '#FF9F1C', '#FFC93C', '#5BBA47', '#1FA398', '#3B82F6', '#E84A7F']
SHAPES = 7


def motif(i, cx, cy, r, col, op):
    """七种颜色各配一种花纹（颜色 + 花纹双重区分）。"""
    if i % SHAPES == 0:
        return rangoli(cx, cy, r, [col, col, col], 8, op)
    if i % SHAPES == 1:
        return f'<g opacity="{op}">' + ''.join(f'<path d="M{cx} {cy} L{cx + math.cos(a) * r:.1f} {cy + math.sin(a) * r:.1f}" stroke="{col}" stroke-width="4" stroke-linecap="round"/>' for a in [k * math.pi / 6 for k in range(12)]) + f'<circle cx="{cx}" cy="{cy}" r="{r * .36}" fill="{col}"/></g>'
    if i % SHAPES == 2:
        return f'<polygon points="{" ".join(f"{f(a)},{f(b)}" for a, b in star_pts(cx, cy, r, r * .45, 8))}" fill="{col}" opacity="{op}"/>'
    if i % SHAPES == 3:
        return f'<g opacity="{op}">' + ''.join(f'<path d="M{cx} {cy} q{r * .5} {-r * .5} 0 {-r} q{-r * .5} {r * .5} 0 {r}Z" fill="{col}" transform="rotate({k * 90} {cx} {cy})"/>' for k in range(4)) + '</g>'
    if i % SHAPES == 4:
        return f'<g opacity="{op}" fill="none" stroke="{col}" stroke-width="3.5"><circle cx="{cx}" cy="{cy}" r="{r}"/><circle cx="{cx}" cy="{cy}" r="{r * .55}"/></g><circle cx="{cx}" cy="{cy}" r="{r * .2}" fill="{col}" opacity="{op}"/>'
    if i % SHAPES == 5:
        return f'<g opacity="{op}"><rect x="{cx - r * .7}" y="{cy - r * .7}" width="{r * 1.4}" height="{r * 1.4}" rx="4" fill="none" stroke="{col}" stroke-width="3.5" transform="rotate(45 {cx} {cy})"/><circle cx="{cx}" cy="{cy}" r="{r * .3}" fill="{col}"/></g>'
    return rangoli(cx, cy, r, [col, col, col], 6, op)


def build():
    for i, col in enumerate(BLOCK):
        s = Svg(96, 96)
        gid = s.uid('b')
        s.defs.append(f'<linearGradient id="{gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{light(col, .55)}"/><stop offset=".45" stop-color="{col}"/><stop offset="1" stop-color="{dark(col, .32)}"/></linearGradient>'
                      f'<radialGradient id="{gid}i" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="{light(col, .4)}"/><stop offset="1" stop-color="{dark(col, .1)}"/></radialGradient>')
        s.add(f'<rect x="4" y="9" width="88" height="83" rx="17" fill="{dark(col, .55)}" stroke="{INK}" stroke-width="5"/>'
              f'<rect x="4" y="4" width="88" height="80" rx="17" fill="url(#{gid})" stroke="{INK}" stroke-width="5"/>'
              f'<rect x="13" y="12" width="70" height="64" rx="11" fill="url(#{gid}i)"/>'
              f'<rect x="13" y="12" width="70" height="64" rx="11" fill="none" stroke="{dark(col, .3)}" stroke-width="1.6" opacity=".6"/>'
              + motif(i, 48, 44, 21, '#FFF8E6', .62)
              + '<path d="M16 9 Q48 5 78 9" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round" opacity=".85"/>'
              '<path d="M9 20 L9 62" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".45"/>'
              f'<path d="M87 24 L87 68 Q87 80 75 80 L24 80" stroke="{RIM}" stroke-width="2.4" fill="none" opacity=".6" stroke-linecap="round"/>'
              '<ellipse cx="26" cy="22" rx="9" ry="4.5" fill="#fff" opacity=".55" transform="rotate(-28 26 22)"/>')
        s.save(PK, f'block_{i + 1}')
    s = Svg(96, 96)
    s.add('<rect x="5" y="5" width="86" height="86" rx="15" fill="#1E1240" opacity=".72"/>'
          '<rect x="5" y="5" width="86" height="86" rx="15" fill="none" stroke="#0B0620" stroke-width="3" opacity=".6"/>'
          '<path d="M14 88 L80 88 Q88 88 88 80 L88 16" stroke="#C9A8FF" stroke-width="2" fill="none" opacity=".28" stroke-linecap="round"/>'
          + rangoli(48, 48, 20, ['#C9A8FF', '#C9A8FF', '#C9A8FF'], 8, .09))
    s.save(PK, 'cell')
    # 棋盘外框：雕花木框 + 黄铜角
    BW = 688
    s = Svg(BW, BW)
    s.defs.append(BRASS_DEF + '<linearGradient id="fr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C2508A"/><stop offset=".5" stop-color="#8E2A6A"/><stop offset="1" stop-color="#5A1848"/></linearGradient>'
                  '<linearGradient id="in" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1E0E34"/><stop offset=".1" stop-color="#341A52"/><stop offset="1" stop-color="#3E2060"/></linearGradient>')
    s.add(f'<rect x="6" y="16" width="{BW - 12}" height="{BW - 22}" rx="42" fill="#0B0620" opacity=".55"/>'
          f'<rect x="6" y="6" width="{BW - 12}" height="{BW - 20}" rx="42" fill="url(#fr)" stroke="{INK}" stroke-width="6"/>'
          f'<rect x="12" y="11" width="{BW - 24}" height="{BW - 30}" rx="37" fill="none" stroke="#FFB0D8" stroke-width="2.5" opacity=".5"/>'
          f'<rect x="20" y="20" width="{BW - 40}" height="{BW - 48}" rx="28" fill="url(#in)" stroke="{INK}" stroke-width="4"/>'
          f'<rect x="20" y="20" width="{BW - 40}" height="{BW - 48}" rx="28" fill="none" stroke="url(#brass)" stroke-width="2.5"/>')
    for (x, y, sx, sy) in [(6, 6, 1, 1), (BW - 6, 6, -1, 1), (6, BW - 14, 1, -1), (BW - 6, BW - 14, -1, -1)]:
        s.add(f'<g transform="translate({x} {y}) scale({sx} {sy})"><path d="M0 42 Q0 0 42 0 L84 0 Q74 12 62 14 Q22 18 16 60 Q12 74 0 84Z" fill="url(#brass)" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
              '<path d="M9 36 Q11 11 36 9" stroke="#FFF8C8" stroke-width="3" fill="none" stroke-linecap="round" opacity=".9"/><circle cx="24" cy="24" r="6" fill="#E84A7F" stroke="#1D2B53" stroke-width="2.5"/><circle cx="22.5" cy="22.5" r="2" fill="#fff" opacity=".8"/></g>')
    s.save(PK, 'board')
    s = Svg(210, 190)
    s.defs.append('<linearGradient id="tr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF4DC" stop-opacity=".26"/><stop offset="1" stop-color="#FFF4DC" stop-opacity=".1"/></linearGradient>')
    s.add('<rect x="6" y="12" width="198" height="172" rx="32" fill="#0B0620" opacity=".35"/>'
          '<rect x="6" y="6" width="198" height="172" rx="32" fill="url(#tr)" stroke="#FFE2B0" stroke-opacity=".55" stroke-width="3"/>'
          '<rect x="16" y="16" width="178" height="152" rx="24" fill="none" stroke="#FFC93C" stroke-width="1.6" stroke-dasharray="2 6" opacity=".6"/>'
          '<path d="M36 11 L150 11" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".5"/>'
          + flourish(22, 22, 1, 1, '#FFC93C', .6, .8) + flourish(188, 162, -1, -1, '#FFC93C', .6, .8))
    s.save(PK, 'tray')
    s = Svg(64, 64)
    s.defs.append('<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".35" stop-color="#FFE14D" stop-opacity=".7"/><stop offset=".5" stop-color="#FFFBE0" stop-opacity="1"/><stop offset=".65" stop-color="#FFE14D" stop-opacity=".7"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>')
    s.add('<rect width="64" height="64" fill="url(#g)"/>')
    s.save(PK, 'beam')
    bg()


def bg():
    """节日清晨的院子 720×1280：远处粉色天空和屋顶（模糊）→ 院墙拱门和盆花 → 地面上铺开的大 rangoli（棋盘压在上面）→ 近景彩旗、花环、角落的彩粉碗。"""
    W, H = 720, 1280
    rnd = random.Random(5)
    s = Svg(W, H)
    s.defs += [lin('sky', ['#FF9FBF', '#FFC8B0', '#FFE8B8']), lin('wall', ['#C2508A', '#9A2E72', '#6E1E5A']), lin('fl', ['#7A2460', '#5A1848', '#3E1038']), BRASS_DEF,
               '<radialGradient id="vig" cx=".5" cy=".5" r=".8"><stop offset=".5" stop-color="#1A0820" stop-opacity="0"/><stop offset="1" stop-color="#1A0820" stop-opacity=".55"/></radialGradient>',
               '<filter id="farblur"><feGaussianBlur stdDeviation="2"/></filter>',
               '<filter id="glowbig" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="14"/></filter>']
    s.add(f'<rect width="{W}" height="{H}" fill="url(#sky)"/><circle cx="140" cy="110" r="90" fill="#FFF6C0" opacity=".5" filter="url(#glowbig)"/><circle cx="140" cy="110" r="42" fill="#FFF8D8"/>')
    far = '<g filter="url(#farblur)">'
    x = -20
    while x < W:
        w_ = rnd.randint(60, 120); h_ = rnd.randint(40, 110); c = mix('#D890B8', '#FFFFFF', rnd.uniform(0, .3))
        far += f'<rect x="{x}" y="{250 - h_}" width="{w_}" height="{h_ + 20}" fill="{c}"/>'
        if rnd.random() < .5:
            far += f'<path d="M{x + 8} {250 - h_} q{(w_ - 16) / 2} {-w_ * .6} {w_ - 16} 0Z" fill="{c}"/>'
        x += w_ + rnd.randint(-8, 6)
    s.add(far + '</g>')
    # 院墙：拱形壁龛
    s.add(f'<rect x="0" y="230" width="{W}" height="150" fill="url(#wall)"/><rect x="0" y="230" width="{W}" height="10" fill="#E87AB0"/><rect x="0" y="224" width="{W}" height="8" fill="{INK}"/>' + scallop(0, W, 244, 14, '#FFB0D8', False, .7))
    for i in range(5):
        cx = 72 + i * 144
        s.add(f'<path d="M{cx - 40} 380 L{cx - 40} 310 Q{cx - 40} 262 {cx} 256 Q{cx + 40} 262 {cx + 40} 310 L{cx + 40} 380Z" fill="#5A1848" stroke="#E87AB0" stroke-width="4"/>'
              f'<ellipse cx="{cx}" cy="372" rx="22" ry="8" fill="#C8643A" stroke="{INK}" stroke-width="3.5"/><path d="M{cx - 20} 372 Q{cx - 16} 352 {cx} 350 Q{cx + 16} 352 {cx + 20} 372" fill="#D9733A" stroke="{INK}" stroke-width="3.5"/>'
              f'<circle cx="{cx}" cy="330" r="16" fill="{("#FF9F1C", "#FFC93C", "#E84A7F")[i % 3]}" stroke="{INK}" stroke-width="3.5"/><circle cx="{cx - 14}" cy="342" r="11" fill="#5BBA47" stroke="{INK}" stroke-width="3"/><circle cx="{cx + 14}" cy="342" r="11" fill="#5BBA47" stroke="{INK}" stroke-width="3"/>')
    s.add(f'<rect x="0" y="380" width="{W}" height="{H - 380}" fill="url(#fl)"/><rect x="0" y="380" width="{W}" height="8" fill="#9A2E72"/>')
    s.add(rangoli(W / 2, 760, 400, ['#FFC93C', '#FF9F1C', '#FFF4DC'], 16, .16) + rangoli(W / 2, 760, 250, ['#E84A7F', '#1FA398', '#FFC93C'], 12, .14)
          + rangoli(90, 1160, 120, ['#FFF4DC', '#7FD1F2', '#FFC93C'], 10, .16) + rangoli(640, 1180, 140, ['#FFC93C', '#5BBA47', '#FFF4DC'], 10, .16))
    s.add(''.join(f'<circle cx="{rnd.uniform(0, W):.0f}" cy="{rnd.uniform(400, H):.0f}" r="{rnd.uniform(2, 5):.1f}" fill="{rnd.choice(BLOCK)}" opacity="{rnd.uniform(.25, .55):.2f}"/>' for _ in range(90)))
    # 近景：彩旗两串、两侧花环、底角彩粉碗
    for row, (y0, sag) in enumerate([(14, 40), (54, 30)]):
        pts = [(x, y0 + sag * abs(math.sin(math.pi * x / 240))) for x in range(-20, W + 60, 40)]
        s.add('<path d="M' + ' L'.join(f'{x} {y:.0f}' for x, y in pts) + f'" stroke="{INK}" stroke-width="3" fill="none"/>')
        for i, (x, y) in enumerate(pts[:-1]):
            col = BLOCK[(i + row * 3) % 7]
            s.add(f'<path d="M{x + 3} {y:.0f} L{x + 37} {pts[i + 1][1]:.0f} L{x + 20} {y + 34:.0f}Z" fill="{col}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/><path d="M{x + 8} {y + 4:.0f} L{x + 20} {y + 6:.0f}" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".5"/>')
    for gx, n in [(20, 12), (700, 12)]:
        out = f'<path d="M{gx} 0 L{gx} {n * 30}" stroke="{INK}" stroke-width="3"/>'
        for i in range(n):
            c = ('#FF8A1A', '#FFC21A')[i % 2]
            out += f'<circle cx="{gx}" cy="{90 + i * 30}" r="15" fill="{c}" stroke="{INK}" stroke-width="3.5"/><circle cx="{gx - 5}" cy="{85 + i * 30}" r="3.5" fill="#fff" opacity="45"/>'.replace('opacity="45"', 'opacity=".45"')
        s.add(out)
    for bx, col in [(70, '#E84A7F'), (650, '#FFC93C')]:
        s.add(f'<path d="M{bx - 80} {H - 50} Q{bx - 70} {H + 30} {bx} {H + 30} Q{bx + 70} {H + 30} {bx + 80} {H - 50}Z" fill="url(#brass)" stroke="{INK}" stroke-width="6"/>'
              f'<path d="M{bx - 74} {H - 50} Q{bx - 30} {H - 120} {bx} {H - 96} Q{bx + 40} {H - 124} {bx + 74} {H - 50}Z" fill="{col}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/><ellipse cx="{bx - 24}" cy="{H - 82}" rx="18" ry="7" fill="#fff" opacity=".35"/>')
    s.add(f'<rect width="{W}" height="{H}" fill="url(#vig)"/>')
    s.save(PK + '_bg', 'bg_rangoli')
