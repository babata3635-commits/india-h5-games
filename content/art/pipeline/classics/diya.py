"""Diya Glow 重做美术（v2）。帧名、尺寸、接线几何和旧版（../diya/art.py）完全一致，游戏代码不用改坐标：
格子 160；灯串从中心到四边中点；油灯灯芯尖在 diya_on 帧的 (106, 42)。"""
from lib import *

PK = 'diya'
C_ = 160
M = C_ / 2
DIRS = {'N': (0, -1), 'E': (1, 0), 'S': (0, 1), 'W': (-1, 0)}
KIND = {'end': 'N', 'straight': 'NS', 'corner': 'NE', 'tee': 'NEW', 'cross': 'NESW'}
BULB = {'N': '#FFD34D', 'E': '#FF7EB0', 'S': '#5FE0C9', 'W': '#FFA54D'}


def tiles():
    for name, a, b, gold in (('tile_a', '#4A3A8E', '#2A1E5E', '#C9A8FF'), ('tile_b', '#40317E', '#241A52', '#B898F5')):
        s = Svg(C_, C_)
        gid = s.uid('t')
        s.defs.append(f'<linearGradient id="{gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{light(a, .18)}"/><stop offset=".45" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient>')
        s.add(f'<rect x="5" y="10" width="150" height="147" rx="22" fill="#0B0724" opacity=".6"/>'
              f'<rect x="5" y="4" width="150" height="148" rx="22" fill="url(#{gid})" stroke="{INK}" stroke-width="5"/>'
              f'<rect x="14" y="13" width="132" height="130" rx="15" fill="none" stroke="{gold}" stroke-width="2" opacity=".55"/>'
              f'<rect x="19" y="18" width="122" height="120" rx="11" fill="none" stroke="{gold}" stroke-width="1.2" stroke-dasharray="2 6" opacity=".5"/>'
              + ''.join(rangoli(M + sx * 46, M + sy * 46, 12, [gold, light(gold, .4), '#FFD34D'], 8, .5) for sx in (-1, 1) for sy in (-1, 1))
              + rangoli(M, M, 30, [gold, a, gold], 8, .1)
              + '<path d="M22 9 L100 9" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".3"/><path d="M10 26 L10 70" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".18"/>'
              f'<path d="M150 30 L150 128 Q150 147 131 147 L30 147" stroke="#0B0724" stroke-width="4" fill="none" opacity=".35" stroke-linecap="round"/>')
        s.save(PK, name)
    s = Svg(C_, C_)
    s.defs.append('<radialGradient id="g" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#FFE08A" stop-opacity=".62"/><stop offset=".55" stop-color="#FFB347" stop-opacity=".28"/><stop offset="1" stop-color="#FF9F1C" stop-opacity=".06"/></radialGradient>')
    s.add('<rect x="5" y="4" width="150" height="148" rx="22" fill="url(#g)"/><rect x="8" y="7" width="144" height="142" rx="19" fill="none" stroke="#FFD76B" stroke-width="2.5" opacity=".55"/>')
    s.save(PK, 'tile_glow')
    s = Svg(C_, C_)
    s.defs.append(BRASS_DEF)
    s.add(f'<rect x="7" y="6" width="146" height="144" rx="20" fill="none" stroke="{INK}" stroke-width="9" opacity=".9"/><rect x="7" y="6" width="146" height="144" rx="20" fill="none" stroke="url(#brass)" stroke-width="5"/>'
          + ''.join(f'<circle cx="{x}" cy="{y}" r="10" fill="url(#brass)" stroke="{INK}" stroke-width="3.5"/><circle cx="{x - 3}" cy="{y - 3}" r="3" fill="#FFF8C8"/><path d="M{x - 4} {y + 4} L{x + 4} {y - 4}" stroke="#8A5A12" stroke-width="1.6"/>' for x, y in [(22, 21), (138, 21), (22, 135), (138, 135)]))
    s.save(PK, 'nails')
    s = Svg(C_, C_)
    s.add(f'<rect x="6" y="5" width="148" height="146" rx="21" fill="none" stroke="#FFE14D" stroke-width="12" opacity=".4" filter="url(#glow)"/>'
          '<rect x="6" y="5" width="148" height="146" rx="21" fill="none" stroke="#FFC93C" stroke-width="7"/>'
          '<rect x="12" y="11" width="136" height="134" rx="16" fill="none" stroke="#FFF4DC" stroke-width="2" opacity=".8"/>' + sparkle(14, 12, 10) + sparkle(146, 144, 8))
    s.save(PK, 'pinned')
    # 连体砖的宝石（白色，游戏里按组染色）
    s = Svg(56, 56)
    s.add(f'<path d="M28 5 L49 21 L41 49 L15 49 L7 21 Z" fill="#fff" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
          '<path d="M28 5 L49 21 L28 24 Z" fill="#000" opacity=".06"/><path d="M49 21 L41 49 L28 24 Z" fill="#000" opacity=".2"/><path d="M41 49 L15 49 L28 24 Z" fill="#000" opacity=".28"/><path d="M15 49 L7 21 L28 24 Z" fill="#000" opacity=".12"/>'
          f'<path d="M28 5 L28 24 L7 21 M28 24 L49 21 M28 24 L15 49 M28 24 L41 49" stroke="{INK}" stroke-width="1.4" opacity=".35" fill="none"/>'
          '<path d="M14 20 L26 10" stroke="#fff" stroke-width="4" stroke-linecap="round"/>' + sparkle(44, 12, 6))
    s.save(PK, 'link')
    s = Svg(24, 24)
    s.add('<circle cx="12" cy="12" r="6" fill="#fff" opacity=".35"/><circle cx="12" cy="12" r="4" fill="#fff"/>')
    s.save(PK, 'link_rope')


def wire(kind, on):
    arms = KIND[kind]
    s = Svg(C_, C_)
    cord, cord_hi = ('#FFC93C', '#FFF2A0') if on else ('#5A4232', '#7A6048')
    out = ''
    geo = []
    for d in arms:
        dx, dy = DIRS[d]
        ex, ey = M + dx * 82, M + dy * 82
        px, py = -dy, dx
        geo.append((d, f'M{M} {M} Q{M + dx * 41 + px * 7} {M + dy * 41 + py * 7} {ex} {ey}'))
    if on:
        out += ''.join(f'<path d="{p}" fill="none" stroke="#FFE08A" stroke-width="20" stroke-linecap="round" opacity=".35" filter="url(#glow)"/>' for _, p in geo)
    out += ''.join(f'<path d="{p}" fill="none" stroke="{INK}" stroke-width="15" stroke-linecap="round"/>' for _, p in geo)
    out += ''.join(f'<path d="{p}" fill="none" stroke="{cord}" stroke-width="7" stroke-linecap="round"/><path d="{p}" fill="none" stroke="{cord_hi}" stroke-width="2" stroke-linecap="round" opacity=".8" transform="translate(-1 -1.5)"/>' for _, p in geo)
    for d in arms:
        dx, dy = DIRS[d]
        px, py = -dy, dx
        bx, by = M + dx * 46 + px * 6, M + dy * 46 + py * 6
        col = BULB[d] if on else '#5D5275'
        gid = s.uid('b')
        s.defs.append(f'<radialGradient id="{gid}" cx=".35" cy=".35" r=".8"><stop offset="0" stop-color="{"#FFFFFF" if on else "#8A80A0"}"/><stop offset=".4" stop-color="{light(col, .25) if on else col}"/><stop offset="1" stop-color="{dark(col, .3)}"/></radialGradient>')
        if on:
            s.defs.append(f'<radialGradient id="h{gid}"><stop offset="0" stop-color="{col}" stop-opacity=".9"/><stop offset=".5" stop-color="{col}" stop-opacity=".35"/><stop offset="1" stop-color="{col}" stop-opacity="0"/></radialGradient>')
            out += f'<circle cx="{bx}" cy="{by}" r="26" fill="url(#h{gid})"/>'
        ang = math.degrees(math.atan2(py, px))
        out += (f'<g transform="translate({bx} {by}) rotate({ang + 180})">'
                f'<rect x="-5.5" y="-15" width="11" height="9" rx="2" fill="#B89A5A" stroke="{INK}" stroke-width="3"/><rect x="-3.5" y="-13" width="3" height="5" fill="#FFF2A0" opacity=".7"/>'
                f'<path d="M0 -8 C10 -8 11 4 6 12 Q0 19 -6 12 C-11 4 -10 -8 0 -8 Z" fill="url(#{gid})" stroke="{INK}" stroke-width="3.5"/>'
                f'<ellipse cx="-3" cy="0" rx="2.2" ry="4.5" fill="#fff" opacity="{.9 if on else .3}"/></g>')
    if kind != 'end':
        s.defs.append(BRASS_DEF)
        out += f'<circle cx="{M}" cy="{M}" r="11" fill="{"url(#brass)" if on else "#5A4232"}" stroke="{INK}" stroke-width="4"/><circle cx="{M - 3}" cy="{M - 3}" r="3" fill="#fff" opacity="{.8 if on else .25}"/>'
    s.add(out)
    s.save(PK, f'wire_{kind}_{"on" if on else "off"}')


def lamps():
    for name, on in (('diya_off', False), ('diya_on', True)):
        s = Svg(124, 100)
        clay = '#D9692B' if on else '#8E4526'
        body = D('M14 58 Q18 88 60 90 Q102 88 106 58 Z')
        spout = D('M92 52 Q112 46 118 56 Q108 64 96 64 Z')
        s.add(f'<ellipse cx="60" cy="88" rx="42" ry="8" fill="#0B0724" opacity=".45" filter="url(#soft)"/>')
        s.icon([P(body, clay, g='lin', tex='noise', sh=1.1), P(spout, clay, g='lin', tex='noise'),
                P(E(58, 57, 45, 13), light(clay, .25) if on else '#A85A36', g='v'),
                P(E(58, 58, 34, 8), '#7A3510' if on else '#4E2412', g='flat', out=False, fx=False),
                clip(s, body, '<path d="M14 66 Q60 80 106 66" fill="none" stroke="#FFC93C" stroke-width="3" opacity=".9"/>'
                     + ''.join(f'<circle cx="{x}" cy="{y}" r="3.2" fill="#FFF4DC"/>' for x, y in [(30, 75), (44, 80), (60, 82), (76, 80), (90, 75)])
                     + ''.join(f'<path d="M{x} 70 l4 -5 l4 5" stroke="#FFF4DC" stroke-width="1.6" fill="none" opacity=".8"/>' for x in (33, 48, 64, 79))),
                gloss(32, 72, 5, 9, 30, .4)], ow=4)
        if on:
            s.add('<ellipse cx="58" cy="58" rx="30" ry="6" fill="#FFC93C" opacity=".55"/><ellipse cx="50" cy="57" rx="12" ry="2.5" fill="#FFF2A0" opacity=".7"/>')
        s.add('<path d="M104 56 Q108 50 106 44" stroke="#2A1A10" stroke-width="4" stroke-linecap="round" fill="none"/>')
        s.save(PK, name)
    s = Svg(48, 72)
    s.defs.append('<linearGradient id="fl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF6A1A"/><stop offset=".6" stop-color="#FF9F1C"/><stop offset="1" stop-color="#FFC93C"/></linearGradient>')
    s.add(f'<path d="M24 4 C34 22 44 34 42 50 C40 64 30 70 24 70 C16 70 6 64 6 50 C6 34 16 24 24 4 Z" fill="url(#fl)" stroke="{INK}" stroke-width="4"/>'
          '<path d="M24 22 C30 36 35 44 34 52 C33 61 28 65 24 65 C19 65 14 61 14 52 C14 44 19 36 24 22 Z" fill="#FFE066"/>'
          '<path d="M24 40 C27 48 29 52 28 57 C27 62 21 62 20 57 C19 52 22 48 24 40 Z" fill="#fff"/><path d="M13 40 Q12 50 16 58" stroke="#FFF2A0" stroke-width="2" fill="none" opacity=".7" stroke-linecap="round"/>')
    s.save(PK, 'flame')
    # 黄铜大灯座（samai）
    s = Svg(150, 170)
    BR, BD = '#F0B23A', '#B5761E'
    s.add('<ellipse cx="75" cy="161" rx="48" ry="8" fill="#0B0724" opacity=".5" filter="url(#soft)"/>')
    s.icon([P(D('M40 150 Q75 132 110 150 L104 160 Q75 152 46 160 Z'), BD, g='cylh'),
            P(D('M66 148 L68 104 L82 104 L84 148 Z'), BR, g='cyl'),
            P(E(75, 122, 15, 6), BR, g='cylh'),
            P(D('M14 84 Q20 112 75 114 Q130 112 136 84 Z'), BR, g='lin', lt='#FFF2A0', sh=1.2),
            P(E(75, 84, 62, 16), '#FFD36B', g='v', lt='#FFF8C8'),
            P(E(75, 85, 48, 10), BD, g='flat', out=False, fx=False),
            P(D('M75 20 C86 34 90 48 75 66 C60 48 64 34 75 20 Z'), BR, g='rad', lt='#FFF2A0'),
            P(D('M68 70 L82 70 L79 78 L71 78 Z'), BD, g='cyl'),
            P(C(75, 44, 5.5), '#E84A7F', g='rad'),
            ''.join(f'<circle cx="{x}" cy="{104 - abs(x - 75) * .08}" r="3.4" fill="#FFF4DC"/>' for x in (38, 56, 75, 94, 112)),
            '<path d="M26 92 Q60 104 124 92" stroke="#B5761E" stroke-width="2" fill="none" opacity=".7"/>',
            '<ellipse cx="75" cy="85" rx="40" ry="7" fill="#FFC93C" opacity=".6"/>',
            arc_hl('M24 94 Q30 106 46 110', 4, .6), streak(71, 108, 71, 144, 3, .55), sparkle(118, 76, 8), sparkle(86, 30, 5)])
    s.save(PK, 'source')


def bg():
    """夜晚的 haveli 院子 720×1280：星空月亮 → 远处的屋顶剪影（模糊）→ 中景拱廊和亮着的窗 → 院子地面的 rangoli（棋盘放这里）→ 近景灯串、花环。"""
    W, H = 720, 1280
    rnd = random.Random(11)
    s = Svg(W, H)
    s.defs += [lin('sky', ['#070A2A', '#1A1658', '#4A2A7A', '#8A3A7A']), lin('fl', ['#2A1C5A', '#1A1244', '#120C34']), BRASS_DEF,
               '<linearGradient id="win" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE08A"/><stop offset="1" stop-color="#FF8A2A"/></linearGradient>',
               '<radialGradient id="vig" cx=".5" cy=".55" r=".8"><stop offset=".5" stop-color="#05031A" stop-opacity="0"/><stop offset="1" stop-color="#05031A" stop-opacity=".6"/></radialGradient>',
               '<radialGradient id="pool" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFB347" stop-opacity=".22"/><stop offset="1" stop-color="#FFB347" stop-opacity="0"/></radialGradient>',
               '<filter id="farblur"><feGaussianBlur stdDeviation="2.2"/></filter>',
               '<filter id="glowbig" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="14"/></filter>']
    s.add(f'<rect width="{W}" height="{H}" fill="url(#sky)"/>')
    s.add(''.join(f'<circle cx="{rnd.uniform(0, W):.0f}" cy="{rnd.uniform(0, 420):.0f}" r="{rnd.uniform(.8, 2.4):.1f}" fill="#fff" opacity="{rnd.uniform(.35, .95):.2f}"/>' for _ in range(110)))
    s.add('<circle cx="590" cy="120" r="90" fill="#FFF2C8" opacity=".25" filter="url(#glowbig)"/><circle cx="590" cy="120" r="40" fill="#FFF6DC"/><circle cx="578" cy="110" r="8" fill="#E8DCB8" opacity=".6"/><circle cx="604" cy="134" r="5" fill="#E8DCB8" opacity=".6"/>')
    # 远景屋顶
    far = '<g filter="url(#farblur)" opacity=".9">'
    x = -20
    while x < W:
        w_ = rnd.randint(60, 120); h_ = rnd.randint(50, 130)
        far += f'<rect x="{x}" y="{360 - h_}" width="{w_}" height="{h_ + 20}" fill="#2E2468"/>'
        if rnd.random() < .5:
            far += f'<path d="M{x + 10} {360 - h_} q{(w_ - 20) / 2} {-w_ * .6} {w_ - 20} 0Z" fill="#2E2468"/><rect x="{x + w_ / 2 - 2}" y="{360 - h_ - w_ * .45}" width="4" height="16" fill="#2E2468"/>'
        far += ''.join(f'<rect x="{x + 10 + k * 18}" y="{360 - h_ + 16 + j * 26}" width="7" height="11" rx="3" fill="#FFD84A" opacity="{rnd.choice([0, 0, .8, .6])}"/>' for k in range(int(w_ // 20)) for j in range(int(h_ // 30)))
        x += w_ + rnd.randint(-10, 6)
    s.add(far + '</g>')
    # 中景：haveli 拱廊
    s.add('<path d="M0 470 L0 380 L60 380 L60 330 L110 300 L160 330 L160 380 L250 380 L250 350 Q360 250 470 350 L470 380 L560 380 L560 330 L610 300 L660 330 L660 380 L720 380 L720 470 Z" fill="#1B1446"/>'
          '<rect x="0" y="460" width="720" height="250" fill="#1B1446"/><rect x="0" y="466" width="720" height="8" fill="#3A2C78"/><rect x="0" y="640" width="720" height="12" fill="#3A2C78"/>'
          + scallop(0, 720, 478, 12, '#5A48A8', False, .8))
    for (y0, n, w_, h_, x0, lit) in [(400, 6, 44, 56, 20, .45), (512, 5, 78, 120, 34, .6)]:
        gap = (W - x0 * 2) / n
        for i in range(n):
            cx = x0 + gap * (i + .5)
            warm = rnd.random() < lit
            d = f'M{cx - w_ / 2} {y0 + h_} L{cx - w_ / 2} {y0 + w_ / 2} Q{cx - w_ / 2} {y0} {cx} {y0 - 8} Q{cx + w_ / 2} {y0} {cx + w_ / 2} {y0 + w_ / 2} L{cx + w_ / 2} {y0 + h_} Z'
            if warm:
                s.add(f'<path d="{d}" fill="#FFB347" opacity=".5" filter="url(#glowbig)"/>')
            s.add(f'<path d="{d}" fill="{"url(#win)" if warm else "#241A54"}" stroke="#3A2C78" stroke-width="5"/>')
            if warm and w_ > 60:
                s.add(f'<path d="M{cx} {y0 + 6} L{cx} {y0 + h_} M{cx - w_ / 2} {y0 + h_ * .55} L{cx + w_ / 2} {y0 + h_ * .55}" stroke="#8A3A1A" stroke-width="3" opacity=".6"/>')
    # 院子地面 + 大 rangoli 垫
    s.add(f'<rect x="0" y="700" width="{W}" height="{H - 700}" fill="url(#fl)"/><rect x="0" y="700" width="{W}" height="6" fill="#4A3A8E"/>')
    s.add('<g opacity=".28">' + ''.join(f'<path d="M0 {y} L{W} {y}" stroke="#4A3A8E" stroke-width="2"/>' for y in range(760, H, 64))
          + ''.join(f'<path d="M{x + (y // 64 % 2) * 60} {y} l0 64" stroke="#4A3A8E" stroke-width="2"/>' for y in range(700, H, 64) for x in range(0, W, 120)) + '</g>')
    s.add(f'<ellipse cx="{W / 2}" cy="760" rx="420" ry="420" fill="url(#pool)"/>')
    s.add(rangoli(W / 2, 760, 330, ['#7A4AC9', '#E84A7F', '#FFC93C'], 16, .14) + rangoli(W / 2, 760, 200, ['#1FA398', '#FF9F1C', '#FFF4DC'], 12, .12))
    # 近景：两层灯串 + 两侧花环 + 灯笼
    for y0, sag, k0 in [(40, 46, 0), (96, 34, 2)]:
        pts = [(x, y0 + sag * abs(math.sin(math.pi * x / 240))) for x in range(-20, W + 40, 20)]
        s.add('<path d="M' + ' L'.join(f'{x} {y:.0f}' for x, y in pts) + '" stroke="#0B0724" stroke-width="3" fill="none"/>')
        for i, (x, y) in enumerate(pts):
            if i % 2: continue
            c = ['#FFD84A', '#FF7EB0', '#5FE0C9', '#FFA54D'][(i // 2 + k0) % 4]
            s.add(f'<circle cx="{x}" cy="{y + 9:.0f}" r="18" fill="{c}" opacity=".4" filter="url(#glowbig)"/><ellipse cx="{x}" cy="{y + 9:.0f}" rx="6" ry="8" fill="{c}" stroke="#0B0724" stroke-width="2.5"/><ellipse cx="{x - 2}" cy="{y + 6:.0f}" rx="1.6" ry="3" fill="#fff" opacity=".9"/>')
    for gx, n in [(22, 13), (698, 13), (70, 7), (650, 7)]:
        out = f'<path d="M{gx} 0 L{gx} {n * 30}" stroke="#0B0724" stroke-width="3"/>'
        for i in range(n):
            c = ('#FF8A1A', '#FFC21A')[i % 2]
            out += f'<circle cx="{gx}" cy="{16 + i * 30}" r="15" fill="{c}" stroke="#0B0724" stroke-width="3.5"/><circle cx="{gx}" cy="{16 + i * 30}" r="9" fill="none" stroke="{dark(c, .25)}" stroke-width="2" stroke-dasharray="3 3"/><circle cx="{gx - 5}" cy="{11 + i * 30}" r="3.5" fill="#fff" opacity=".45"/>'
        s.add(out)
    for x, y, sc, col in [(150, 190, 1.2, '#E84A7F'), (560, 230, 1.0, '#1FA398'), (360, 170, .9, '#FF9F1C')]:
        s.add(f'<g transform="translate({x} {y}) scale({sc})"><line x1="0" y1="-90" x2="0" y2="-24" stroke="#0B0724" stroke-width="3"/><circle cx="0" cy="8" r="50" fill="{col}" opacity=".4" filter="url(#glowbig)"/>'
              f'<path d="M0 -24 L24 0 L15 32 L-15 32 L-24 0 Z" fill="{col}" stroke="#0B0724" stroke-width="4" stroke-linejoin="round"/><path d="M0 -24 L0 32 M-24 0 L24 0" stroke="#FFF4DC" stroke-width="1.6" opacity=".8"/>'
              f'<path d="M-16 -4 L-6 -16" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/><path d="M-9 32 L-11 52 M0 32 L0 56 M9 32 L11 52" stroke="{col}" stroke-width="3.5" stroke-linecap="round"/></g>')
    s.add(f'<rect width="{W}" height="{H}" fill="url(#vig)"/>')
    s.save(PK + '_bg', 'bg_night')


def build():
    tiles()
    for k in KIND:
        wire(k, False); wire(k, True)
    lamps(); bg()
