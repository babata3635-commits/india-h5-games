"""Bazaar Jodi 第 7–100 关的新美术：小怪、Boss、陷阱叠加、掉落道具、Boss 血条，第二章牌面。
风格照 style-guide-v2：粗 Ink Navy 外描边、左上光三段明暗、反光边、接触阴影。

pack：
  foes   小怪（野猫/乌鸦/老鼠/山羊各两帧）、第一章 5 个 Boss（各两帧：平时 / 出招）、陷阱叠加、
         掉落道具按钮、Boss 血条和出招倒计时、对话气泡。第 7 关起才用，后台按需下载。
  mela   第二章（夜晚庙会，第 51 关起）：5 个 Boss、夜色牌面/盖布背面。第 44 关起后台下载。
"""
from props import *

INKC = INK


# ───────────────────────── 脸部小工具（直接是字符串，画在 icon 之后）
def eye(cx, cy, rx, ry=None, px=0, py=0, pr=None, iris='#1D2B53', lid=0, glow=None):
    """眼睛：白眼球 + 瞳孔 + 两个高光。px/py 是瞳孔偏移（看向哪），lid 0..1 上眼皮盖住多少。"""
    ry = ry or rx * 1.1
    pr = pr or rx * .55
    s = f'<ellipse cx="{f(cx)}" cy="{f(cy)}" rx="{f(rx)}" ry="{f(ry)}" fill="#fff" stroke="{INKC}" stroke-width="3"/>'
    if glow:
        s += f'<ellipse cx="{f(cx)}" cy="{f(cy)}" rx="{f(rx)}" ry="{f(ry)}" fill="{glow}" opacity=".9"/>'
    s += f'<circle cx="{f(cx + px)}" cy="{f(cy + py)}" r="{f(pr)}" fill="{iris}"/>'
    s += f'<circle cx="{f(cx + px - pr * .35)}" cy="{f(cy + py - pr * .4)}" r="{f(pr * .34)}" fill="#fff"/>'
    s += f'<circle cx="{f(cx + px + pr * .4)}" cy="{f(cy + py + pr * .35)}" r="{f(pr * .16)}" fill="#fff" opacity=".8"/>'
    if lid:
        h = ry * 2 * lid
        s += (f'<path d="M{f(cx - rx - 1)} {f(cy - ry)} L{f(cx + rx + 1)} {f(cy - ry)} L{f(cx + rx + 1)} {f(cy - ry + h)} '
              f'Q{f(cx)} {f(cy - ry + h + ry * .25)} {f(cx - rx - 1)} {f(cy - ry + h)}Z" fill="{INKC}" opacity=".0"/>')
        s += (f'<path d="M{f(cx - rx)} {f(cy - ry + h)} Q{f(cx)} {f(cy - ry + h + ry * .3)} {f(cx + rx)} {f(cy - ry + h)}" '
              f'stroke="{INKC}" stroke-width="3.5" fill="none" stroke-linecap="round"/>')
    return s


def lidded(cx, cy, rx, ry, col, frac=.45, px=0, py=0, iris='#1D2B53'):
    """半睁的眼（坏笑、得意）：上半截用皮肤色盖住。"""
    s = eye(cx, cy, rx, ry, px, py, iris=iris)
    h = ry * 2 * frac
    s += (f'<path d="M{f(cx - rx - 2)} {f(cy - ry - 2)} L{f(cx + rx + 2)} {f(cy - ry - 2)} L{f(cx + rx + 2)} {f(cy - ry + h)} '
          f'Q{f(cx)} {f(cy - ry + h + ry * .35)} {f(cx - rx - 2)} {f(cy - ry + h)}Z" fill="{col}" stroke="{INKC}" stroke-width="3"/>')
    return s


def brow(x1, y1, x2, y2, w=6, col=None, bend=0):
    col = col or INKC
    mx, my = (x1 + x2) / 2, (y1 + y2) / 2 - bend
    return f'<path d="M{f(x1)} {f(y1)} Q{f(mx)} {f(my)} {f(x2)} {f(y2)}" stroke="{col}" stroke-width="{w}" fill="none" stroke-linecap="round"/>'


def grin(cx, cy, w, h, teeth=True, tongue=True, col='#7A1E2E'):
    """张嘴笑：下弯的口 + 一排牙 + 舌头。"""
    d = f'M{f(cx - w)} {f(cy)} Q{f(cx)} {f(cy + h * 2)} {f(cx + w)} {f(cy)} Q{f(cx)} {f(cy + h * .5)} {f(cx - w)} {f(cy)}Z'
    s = f'<path d="{d}" fill="{col}" stroke="{INKC}" stroke-width="3.5" stroke-linejoin="round"/>'
    cid = f'm{int(cx)}{int(cy)}{int(w)}'
    s += f'<clipPath id="{cid}"><path d="{d}"/></clipPath><g clip-path="url(#{cid})">'
    if teeth:
        s += f'<rect x="{f(cx - w)}" y="{f(cy - 2)}" width="{f(w * 2)}" height="{f(h * .55)}" fill="#FFFDF5"/>'
    if tongue:
        s += f'<ellipse cx="{f(cx + w * .15)}" cy="{f(cy + h * 1.35)}" rx="{f(w * .45)}" ry="{f(h * .5)}" fill="#F0607A"/>'
    s += '</g>'
    return s


def smirk(cx, cy, w, up=1, col=None):
    col = col or INKC
    return f'<path d="M{f(cx - w)} {f(cy)} Q{f(cx)} {f(cy + 8 * up)} {f(cx + w)} {f(cy - 6 * up)}" stroke="{col}" stroke-width="4.5" fill="none" stroke-linecap="round"/>'


def blush(cx, cy, r=8, op=.45):
    return f'<ellipse cx="{f(cx)}" cy="{f(cy)}" rx="{f(r)}" ry="{f(r * .6)}" fill="#FF7A9A" opacity="{op}"/>'


def moustache(cx, cy, w, col='#2A1A14', curl=1):
    """卷胡子：两撇往上卷。"""
    s = ''
    for sgn in (-1, 1):
        x1 = cx + sgn * w
        s += (f'<path d="M{f(cx)} {f(cy)} Q{f(cx + sgn * w * .5)} {f(cy + 10)} {f(x1)} {f(cy - 2)} '
              f'Q{f(x1 + sgn * 10 * curl)} {f(cy - 14 * curl)} {f(x1 - sgn * 2)} {f(cy - 16 * curl)}" '
              f'stroke="{INKC}" stroke-width="13" fill="none" stroke-linecap="round"/>'
              f'<path d="M{f(cx)} {f(cy)} Q{f(cx + sgn * w * .5)} {f(cy + 10)} {f(x1)} {f(cy - 2)} '
              f'Q{f(x1 + sgn * 10 * curl)} {f(cy - 14 * curl)} {f(x1 - sgn * 2)} {f(cy - 16 * curl)}" '
              f'stroke="{col}" stroke-width="7" fill="none" stroke-linecap="round"/>'
              f'<path d="M{f(cx + sgn * 6)} {f(cy + 2)} Q{f(cx + sgn * w * .5)} {f(cy + 6)} {f(x1 - sgn * 6)} {f(cy - 2)}" '
              f'stroke="#fff" stroke-width="2" fill="none" opacity=".35" stroke-linecap="round"/>')
    return s


def magic(cx, cy, r, cols=('#FFE14D', '#FF9FF3', '#7FE0FF'), n=7, seed=1):
    """一圈闪光（出招时的魔法感）。"""
    rnd = random.Random(seed)
    s = ''
    for i in range(n):
        a = i / n * 6.283 + rnd.uniform(-.3, .3)
        d = r * rnd.uniform(.7, 1.05)
        s += sparkle(cx + math.cos(a) * d, cy + math.sin(a) * d, rnd.uniform(6, 12), cols[i % len(cols)])
    return s


def zigzag(x0, y0, x1, y1, n=6, amp=5):
    pts = []
    for i in range(n + 1):
        t = i / n
        x = x0 + (x1 - x0) * t; y = y0 + (y1 - y0) * t
        off = (amp if i % 2 else -amp) if 0 < i < n else 0
        nx, ny = -(y1 - y0), (x1 - x0)
        L = math.hypot(nx, ny) or 1
        pts.append((x + nx / L * off, y + ny / L * off))
    return 'M' + ' L'.join(f'{f(x)} {f(y)}' for x, y in pts)


# ───────────────────────── 小怪
def cat_ears(x1, x2, y, w, h, fur, tilt=6):
    """两只三角耳朵 + 粉色耳窝。"""
    out = []
    for x, sg in ((x1, -1), (x2, 1)):
        out.append(P(poly([(x - w, y + 4), (x + sg * tilt, y - h), (x + w, y + 4)]), fur, g='lin'))
        out.append(P(poly([(x - w * .5, y), (x + sg * tilt * .8, y - h * .62), (x + w * .5, y)]), '#FFB0B8', g='lin', out=False))
    return out


def whiskers(cx, cy, dx, L, w=2):
    return ''.join(f'<path d="M{f(cx + sg * dx)} {f(cy + k * 5)} L{f(cx + sg * (dx + L))} {f(cy + k * 10 - 3)}" stroke="{INKC}" stroke-width="{w}" opacity=".7" stroke-linecap="round"/>'
                   for sg in (-1, 1) for k in (0, 1))


def half_eye(cx, cy, r, col, frac, px=0, py=0, iris='#1F6E3A'):
    """半眯的圆眼：眼皮沿着眼眶剪，不出方角。"""
    cid = f'he{int(cx)}{int(cy)}{int(r)}'
    y = cy - r * 1.05 + r * 2.1 * frac
    return (eye(cx, cy, r, r * 1.05, px, py, iris=iris)
            + f'<clipPath id="{cid}"><ellipse cx="{f(cx)}" cy="{f(cy)}" rx="{f(r)}" ry="{f(r * 1.05)}"/></clipPath>'
            + f'<g clip-path="url(#{cid})"><rect x="{f(cx - r - 2)}" y="{f(cy - r * 1.2)}" width="{f(r * 2 + 4)}" height="{f(y - cy + r * 1.2)}" fill="{col}"/></g>'
            + f'<ellipse cx="{f(cx)}" cy="{f(cy)}" rx="{f(r)}" ry="{f(r * 1.05)}" fill="none" stroke="{INKC}" stroke-width="3"/>'
            + f'<path d="M{f(cx - r)} {f(y)} L{f(cx + r)} {f(y)}" stroke="{INKC}" stroke-width="4" stroke-linecap="round"/>')


def cat_nose(cx, cy, r):
    return (f'<path d="M{f(cx - r)} {f(cy)} L{f(cx + r)} {f(cy)} L{f(cx)} {f(cy + r)}Z" fill="#FF8FA3" stroke="{INKC}" stroke-width="2.5" stroke-linejoin="round"/>')


def billi(frame):
    """野猫：橘色虎斑、白嘴套、三角耳、长尾巴，揣着手蹲着，半眯眼得意；第二帧蹦起来（四爪张开、尾巴竖直）。"""
    s = Svg(170, 170)
    fur, cream, stripe = '#F0963C', '#FFF2DC', '#B8541A'
    jump = frame == 1
    dy = -2 if jump else 0
    tail = 'M116 132 Q160 138 154 104 Q148 84 132 96' if not jump else 'M112 122 Q152 120 150 60'
    parts = [P(D(tail), fur, line=13)]
    if jump:
        parts += [P(D('M54 106 Q30 98 20 78'), fur, line=16), P(D('M116 106 Q134 100 140 84'), fur, line=16),
                  P(C(19, 74, 11), cream, g='rad'), P(C(141, 80, 11), cream, g='rad'),
                  P(D('M68 132 Q54 148 42 154'), fur, line=16), P(D('M102 132 Q116 148 128 154'), fur, line=16)]
    parts += [P(E(85, 118 + dy, 42, 35), fur, g='rad', tex='noise'), P(E(85, 124 + dy, 23, 24), cream, g='rad')]
    if not jump:
        parts += [P(E(70, 146, 15, 10), cream, g='rad'), P(E(100, 146, 15, 10), cream, g='rad')]
    hy = 64 + dy
    parts += cat_ears(56, 114, hy - 22, 18, 30, fur)
    parts += [P(E(85, hy, 45, 37), fur, g='rad', tex='noise'),
              P(E(75, hy + 17, 14, 11), cream, g='rad', out=False), P(E(95, hy + 17, 14, 11), cream, g='rad', out=False)]
    s.icon(parts, shadow=(85, 160, 48, 8))
    # 虎斑：额头三道、脸颊、身侧
    s.add(''.join(f'<path d="{d}" stroke="{stripe}" stroke-width="{w}" fill="none" stroke-linecap="round"/>' for d, w in [
        (f'M85 {hy - 34} L85 {hy - 18}', 6), (f'M73 {hy - 32} L75 {hy - 20}', 5), (f'M97 {hy - 32} L95 {hy - 20}', 5),
        (f'M43 {hy + 4} L53 {hy + 6}', 4.5), (f'M127 {hy + 4} L117 {hy + 6}', 4.5),
        (f'M46 {112 + dy} Q54 {112 + dy} 58 {117 + dy}', 5), (f'M46 {125 + dy} Q53 {124 + dy} 57 {128 + dy}', 5),
        (f'M124 {112 + dy} Q116 {112 + dy} 112 {117 + dy}', 5), (f'M124 {125 + dy} Q117 {124 + dy} 113 {128 + dy}', 5)]))
    if jump:
        s.add(eye(67, hy - 1, 11, 12, 1, 0, iris='#1F6E3A') + eye(103, hy - 1, 11, 12, -1, 0, iris='#1F6E3A'))
        s.add(grin(85, hy + 20, 11, 7))
    else:
        s.add(half_eye(67, hy, 12, '#D9802C', .42, 3, 3) + half_eye(103, hy, 12, '#D9802C', .42, 3, 3))
        s.add(f'<path d="M75 {hy + 19} Q80 {hy + 25} 85 {hy + 19} Q91 {hy + 26} 99 {hy + 17}" stroke="{INKC}" stroke-width="3.5" fill="none" stroke-linecap="round"/>')
        s.add(''.join(f'<path d="M{x} 143 l0 8" stroke="{INKC}" stroke-width="2" opacity=".6"/>' for x in (66, 74, 96, 104)))
    s.add(cat_nose(85, hy + 11, 5.5) + whiskers(85, hy + 14, 24, 28))
    s.add(blush(54, hy + 14, 7) + blush(116, hy + 14, 7) + gloss(66, hy - 22, 10, 5, -20, .45))
    return s


def kauwa(frame):
    """乌鸦：蓝黑羽毛、灰脖子、黄喙、一只眼睛眯着坏笑；嘴里叼一片叶子。第二帧张开翅膀扑下来。"""
    s = Svg(170, 150)
    blk, grey = '#2A3150', '#7A86A8'
    fly = frame == 1
    parts = []
    if fly:
        parts += [P(smooth([(70, 70), (30, 40), (4, 50), (24, 66), (10, 78), (36, 86), (30, 100), (66, 92)]), blk, g='lin'),
                  P(smooth([(100, 70), (140, 40), (166, 50), (146, 66), (160, 78), (134, 86), (140, 100), (104, 92)]), blk, g='lin')]
    else:
        parts += [P(D('M64 126 L58 142 M64 126 L70 142'), '#E8A23A', line=5), P(D('M96 126 L90 142 M96 126 L102 142'), '#E8A23A', line=5)]
    parts += [P(smooth([(50, 110), (30, 132), (54, 124), (48, 140), (70, 120)]), blk, g='lin'),   # 尾巴
              P(E(82, 96, 36, 32), blk, g='rad'),
              P(E(80, 72, 26, 20), grey, g='rad'),
              P(C(86, 52, 28), blk, g='rad')]
    if not fly:
        parts += [P(smooth([(54, 86), (64, 76), (104, 84), (112, 104), (84, 120), (58, 112)]), '#3A4468', g='lin')]   # 收起的翅膀
    parts += [P(poly([(108, 46), (140, 56), (108, 64)]), '#F2B92E', g='lin'), P(D('M108 56 L136 56'), '#C98A1A', line=2, out=False)]
    s.icon(parts, shadow=(84, 144, 40, 6) if not fly else None)
    # 叼着的叶子
    s.add(f'<g transform="rotate(20 136 64)"><path d="M126 62 Q140 48 158 60 Q142 74 126 62Z" fill="#5BBA47" stroke="{INKC}" stroke-width="3"/>'
          f'<path d="M128 62 L156 60" stroke="#2E7A2A" stroke-width="2"/></g>')
    s.add(eye(92, 46, 9, 10, 3, 1) + brow(80, 32, 102, 36, 5))
    s.add(f'<path d="M70 44 Q76 40 80 46" stroke="#fff" stroke-width="2.5" fill="none" opacity=".6"/>')
    s.add(gloss(74, 36, 9, 5, -25, .35) + gloss(70, 86, 12, 6, -25, .25))
    if fly:
        s.add(''.join(f'<path d="M{x} {y} q6 -4 12 0" stroke="#fff" stroke-width="2.5" fill="none" opacity=".5"/>' for x, y in [(22, 60), (128, 60)]))
    return s


def chuha(frame):
    """老鼠：灰毛圆滚、粉耳朵、粉鼻头、两颗大门牙，抱着一粒偷来的豆子；第二帧跑（腿前后蹬、尾巴甩直）。"""
    s = Svg(150, 130)
    fur, pink = '#9CA2B8', '#FF9FB0'
    run = frame == 1
    tail = 'M40 96 Q10 100 12 76 Q14 60 30 64' if not run else 'M40 92 Q14 86 4 96'
    parts = [P(D(tail), pink, line=6)]
    if run:
        parts += [P(D('M58 104 L44 118'), fur, line=10), P(D('M92 104 L108 116'), fur, line=10)]
    else:
        parts += [P(E(56, 112, 13, 8), fur, g='rad'), P(E(96, 112, 13, 8), fur, g='rad')]
    parts += [P(E(75, 88, 38, 30), fur, g='rad', tex='noise'), P(E(76, 96, 22, 18), '#E8E8F2', g='rad'),
              P(C(46, 34, 20), fur, g='rad'), P(C(104, 34, 20), fur, g='rad'),
              P(C(46, 34, 12), pink, g='rad', out=False), P(C(104, 34, 12), pink, g='rad', out=False),
              P(blob(75, 58, 32, 9, .04, 5), fur, g='rad', tex='noise')]
    if not run:
        parts += [P(C(76, 94, 11), '#C8843A', g='rad')]   # 抱着的豆子
    s.icon(parts, shadow=(75, 122, 40, 6))
    s.add(eye(62, 54, 8, 9, 2, 1) + eye(88, 54, 8, 9, 2, 1))
    s.add(f'<ellipse cx="75" cy="68" rx="7" ry="5" fill="{pink}" stroke="{INKC}" stroke-width="3"/>'
          f'<rect x="69" y="74" width="6" height="9" rx="1.5" fill="#fff" stroke="{INKC}" stroke-width="2"/><rect x="75" y="74" width="6" height="9" rx="1.5" fill="#fff" stroke="{INKC}" stroke-width="2"/>')
    s.add(''.join(f'<path d="M{x1} {y1} L{x2} {y2}" stroke="{INKC}" stroke-width="1.8" opacity=".7"/>' for x1, y1, x2, y2 in
                  [(62, 68, 36, 64), (62, 72, 38, 76), (88, 68, 114, 64), (88, 72, 112, 76)]))
    if not run:
        s.add(f'<path d="M56 92 Q66 100 72 94 M96 92 Q86 100 80 94" stroke="{INKC}" stroke-width="5" fill="none" stroke-linecap="round"/>')
    else:
        s.add(''.join(f'<path d="M{x} {y} l18 0" stroke="#fff" stroke-width="3" opacity=".6" stroke-linecap="round"/>' for x, y in [(120, 70), (126, 84), (118, 98)]))
    s.add(blush(52, 66, 6) + blush(98, 66, 6) + gloss(64, 44, 8, 4, -20, .45))
    return s


def bakri(frame):
    """山羊：白毛、棕斑、小弯角、铃铛项圈，懒懒地趴着（横长，正好盖两块牌）；第二帧抬头嚼草、尾巴翘。"""
    s = Svg(262, 176, -12, -36)
    wool, spot = '#F4F0E6', '#B8784A'
    chew = frame == 1
    parts = [P(E(124, 96, 92, 32), wool, g='rad', tex='noise'),
             P(E(92, 86, 26, 16), spot, g='rad', out=False),
             P(E(40, 112, 18, 9), wool, g='rad'), P(E(198, 112, 18, 9), wool, g='rad'),
             P(D('M214 80 Q232 66 236 56' if chew else 'M214 84 Q230 84 238 92'), wool, line=10)]
    hx, hy = (62, 54) if chew else (54, 66)
    s.icon(parts, shadow=(124, 128, 96, 9))
    tr = f'translate({hx} {hy + 20}) scale(1.4) translate({-hx} {-hy - 20})'
    parts = [P(D(f'M{hx - 4} {hy - 22} Q{hx - 28} {hy - 40} {hx - 34} {hy - 18}'), '#C8B48A', line=8),
              P(D(f'M{hx + 14} {hy - 24} Q{hx + 34} {hy - 44} {hx + 42} {hy - 22}'), '#C8B48A', line=8),
              P(E(hx - 26, hy - 2, 16, 8, -20), wool, g='rad'), P(E(hx + 36, hy - 4, 16, 8, 20), wool, g='rad'),
              P(smooth([(hx, hy - 30), (hx - 22, hy - 16), (hx - 18, hy + 20), (hx + 6, hy + 34), (hx + 26, hy + 20), (hx + 30, hy - 16)]), wool, g='rad'),
              P(R(hx - 16, hy + 26, 40, 9, 4), '#E0222E', g='cylh'),
              P(C(hx + 4, hy + 40, 8), '#F2B92E', g='rad')]
    s.icon([G(parts, tr)])
    s.add(f'<g transform="{tr}">')
    s.add(f'<path d="M{hx + 2} {hy + 34} q-6 12 2 20 q8 -8 2 -20" fill="{wool}" stroke="{INKC}" stroke-width="3"/>')  # 胡子
    if chew:
        s.add(eye(hx - 6, hy - 4, 7, 8, 1, 0) + eye(hx + 16, hy - 4, 7, 8, 1, 0))
        s.add(f'<path d="M{hx - 2} {hy + 18} q6 4 12 0" stroke="{INKC}" stroke-width="3.5" fill="none" stroke-linecap="round"/>'
              f'<path d="M{hx + 12} {hy + 16} q14 -2 22 -12" stroke="#5BBA47" stroke-width="4" fill="none" stroke-linecap="round"/>'
              f'<path d="M{hx + 18} {hy + 14} q6 -10 12 -12" stroke="#7FD45A" stroke-width="3" fill="none" stroke-linecap="round"/>')
    else:
        s.add(lidded(hx - 6, hy - 4, 7, 8, wool, .55) + lidded(hx + 16, hy - 4, 7, 8, wool, .55))
        s.add(f'<path d="M{hx} {hy + 18} q5 3 10 0" stroke="{INKC}" stroke-width="3" fill="none" stroke-linecap="round"/>')
        s.add(f'<text x="{hx + 46}" y="{hy - 26}" font-family="&quot;Baloo 2&quot;" font-weight="800" font-size="22" fill="#fff" stroke="{INKC}" stroke-width="5" paint-order="stroke">z</text>'
              f'<text x="{hx + 62}" y="{hy - 40}" font-family="&quot;Baloo 2&quot;" font-weight="800" font-size="16" fill="#fff" stroke="{INKC}" stroke-width="4" paint-order="stroke">z</text>')
    s.add(f'<ellipse cx="{hx + 4}" cy="{hy + 10}" rx="2.5" ry="2" fill="{INKC}"/><ellipse cx="{hx + 12}" cy="{hy + 10}" rx="2.5" ry="2" fill="{INKC}"/>')
    s.add(f'<circle cx="{hx + 4}" cy="{hy + 44}" r="2" fill="{INKC}"/>' + blush(hx - 10, hy + 10, 6) + blush(hx + 22, hy + 10, 6) + '</g>')
    s.add(gloss(140, 78, 30, 7, -8, .35))
    return s


# ───────────────────────── Boss（320×320，脚底在 y≈300）
def boss_base(s, x=160, y=304, rx=110):
    s.add(f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{rx * .16}" fill="{INKC}" opacity=".25" filter="url(#soft)"/>')


def billa(frame):
    """野猫老大 Billa Ustad：大块头橘猫，歪戴青色鸭舌帽、脸上一道疤、金耳环、红领巾，手拿一根鱼骨头当权杖。出招：举起鱼骨喵一声叫小弟。"""
    s = Svg(320, 360, 0, -40)
    fur, cream, stripe, cap = '#E8822A', '#FFF2DC', '#A84814', '#1FA398'
    cast = frame == 1
    boss_base(s)
    arm_r = 'M218 196 Q258 160 262 108' if cast else 'M218 196 Q256 222 244 254'
    parts = [P(D('M100 268 Q30 280 34 214 Q38 176 66 184'), fur, line=24),   # 尾巴
             P(E(160, 226, 84, 74), fur, g='rad', tex='noise'),
             P(E(160, 242, 52, 50), cream, g='rad'),
             P(E(118, 292, 32, 16), cream, g='rad'), P(E(202, 292, 32, 16), cream, g='rad'),
             P(D('M102 196 Q66 230 90 258'), fur, line=30), P(C(94, 262, 17), cream, g='rad'),
             P(D(arm_r), fur, line=30)]
    # 鱼骨权杖
    bx, by = (262, 98) if cast else (246, 258)
    rot = 8 if cast else 28
    bone = '#FFFDF0'
    parts += [G([P(R(bx - 4, by - 92, 8, 104, 4), bone, g='cyl'),
                 P(R(bx - 20, by - 34, 40, 8, 4), bone, g='cylh'), P(R(bx - 25, by - 54, 50, 8, 4), bone, g='cylh'), P(R(bx - 20, by - 74, 40, 8, 4), bone, g='cylh'),
                 P(smooth([(bx - 22, by - 88), (bx, by - 124), (bx + 22, by - 88), (bx, by - 80)]), bone, g='rad')], f'rotate({rot} {bx} {by})'),
              P(C(bx, by, 17), cream, g='rad')]
    hy = 112
    parts += cat_ears(104, 216, hy - 36, 30, 52, fur, 12)
    parts += [P(E(160, hy + 4, 82, 64), fur, g='rad', tex='noise'),
              P(E(141, hy + 34, 27, 20), cream, g='rad', out=False), P(E(179, hy + 34, 27, 20), cream, g='rad', out=False),
              # 红领巾
              P(smooth([(100, hy + 58), (160, hy + 76), (220, hy + 58), (214, hy + 76), (160, hy + 94), (106, hy + 76)]), '#E0222E', g='lin'),
              P(poly([(150, hy + 82), (126, hy + 116), (158, hy + 108), (160, hy + 88)]), '#E0222E', g='lin'),
              P(poly([(170, hy + 82), (194, hy + 112), (164, hy + 108), (160, hy + 88)]), '#C8102E', g='lin'),
              P(C(160, hy + 84, 10), '#F2B92E', g='rad'),
              # 歪戴的鸭舌帽
              G([P(smooth([(112, hy - 38), (120, hy - 72), (162, hy - 86), (206, hy - 72), (214, hy - 38), (162, hy - 48)]), cap, g='lin'),
                 P(smooth([(150, hy - 48), (214, hy - 44), (244, hy - 26), (206, hy - 24), (156, hy - 34)]), dark(cap, .25), g='lin'),
                 P(C(162, hy - 84, 7), '#F2B92E', g='rad')], f'rotate(-7 160 {hy - 40})')]
    s.icon(parts)
    # 虎斑
    s.add(''.join(f'<path d="{d}" stroke="{stripe}" stroke-width="{w}" fill="none" stroke-linecap="round"/>' for d, w in [
        (f'M86 {hy + 2} L104 {hy + 6}', 8), (f'M88 {hy + 20} L104 {hy + 20}', 7), (f'M234 {hy + 2} L216 {hy + 6}', 8), (f'M232 {hy + 20} L216 {hy + 20}', 7),
        ('M84 214 Q98 212 106 220', 9), ('M82 238 Q96 234 104 242', 9), ('M236 214 Q222 212 214 220', 9), ('M238 238 Q224 234 216 242', 9),
        ('M36 220 L52 224', 7), ('M44 250 L60 244', 7)]))
    # 帽子格纹 + 金耳环
    s.add(f'<path d="M130 {hy - 60} Q160 {hy - 72} 196 {hy - 66}" stroke="#7FE0D0" stroke-width="3" fill="none" opacity=".7" stroke-dasharray="7 6"/>')
    s.add(f'<circle cx="80" cy="{hy - 34}" r="9" fill="none" stroke="{INKC}" stroke-width="7"/><circle cx="80" cy="{hy - 34}" r="9" fill="none" stroke="#F2B92E" stroke-width="3.5"/>')
    # 鱼骨上的眼
    s.add(f'<g transform="rotate({rot} {bx} {by})"><circle cx="{bx}" cy="{by - 98}" r="5" fill="{INKC}"/></g>')
    ey = hy + 4
    if cast:
        s.add(eye(130, ey, 17, 18, 0, -3, iris='#1F6E3A') + eye(190, ey, 17, 18, 0, -3, iris='#1F6E3A'))
        s.add(brow(108, ey - 24, 146, ey - 18, 8) + brow(174, ey - 18, 212, ey - 24, 8))
        s.add(f'<path d="M140 {hy + 38} Q160 {hy + 46} 180 {hy + 38} Q184 {hy + 66} 160 {hy + 68} Q136 {hy + 66} 140 {hy + 38}Z" fill="#7A1E2E" stroke="{INKC}" stroke-width="4" stroke-linejoin="round"/>'
              f'<ellipse cx="160" cy="{hy + 60}" rx="12" ry="6" fill="#F0607A"/>'
              f'<path d="M145 {hy + 41} l4 11 l5 -9Z M175 {hy + 41} l-4 11 l-5 -9Z" fill="#fff" stroke="{INKC}" stroke-width="2"/>')
        s.add(''.join(f'<path d="M{44 - i * 13} {70 - i * 9} q-12 16 0 32" stroke="#FFE14D" stroke-width="5" fill="none" stroke-linecap="round" opacity="{.95 - i * .25:.2f}"/>' for i in range(3)))
    else:
        s.add(half_eye(130, ey, 18, '#C96A1E', .42, 4, 4) + half_eye(190, ey, 18, '#C96A1E', .42, 4, 4))
        s.add(brow(108, ey - 18, 148, ey - 11, 8) + brow(172, ey - 11, 212, ey - 20, 8))
        s.add(f'<path d="M138 {hy + 38} Q149 {hy + 50} 160 {hy + 39} Q174 {hy + 54} 192 {hy + 34}" stroke="{INKC}" stroke-width="5" fill="none" stroke-linecap="round"/>'
              f'<path d="M172 {hy + 45} l4 11 l6 -13Z" fill="#fff" stroke="{INKC}" stroke-width="2.5" stroke-linejoin="round"/>')
    # 脸上一道旧伤疤
    s.add(f'<path d="M204 {hy + 22} L220 {hy + 36} M208 {hy + 34} L216 {hy + 25}" stroke="{stripe}" stroke-width="4" stroke-linecap="round"/>')
    s.add(cat_nose(160, hy + 24, 10) + whiskers(160, hy + 32, 44, 44, 3))
    s.add(blush(104, hy + 36, 11) + gloss(128, hy - 28, 16, 6, -15, .35) + gloss(124, 196, 18, 9, -20, .3))
    return s


def rani(frame):
    """乌鸦女王 Kauwa Rani：高个子乌鸦，金冠镶红宝石、紫色披肩、珍珠项链，翅膀叉腰；出招：双翅大张，羽毛四散。"""
    s = Svg(320, 360, 0, -40)
    blk, grey, purple = '#232A48', '#6E7AA0', '#7B4FC9'
    cast = frame == 1
    boss_base(s, rx=96)
    parts = []
    if cast:
        parts += [P(smooth([(110, 150), (40, 92), (6, 110), (34, 136), (12, 156), (46, 172), (30, 196), (100, 196)]), blk, g='lin'),
                  P(smooth([(210, 150), (280, 92), (314, 110), (286, 136), (308, 156), (274, 172), (290, 196), (220, 196)]), blk, g='lin')]
    parts += [P(smooth([(120, 260), (96, 306), (140, 288), (160, 312), (180, 288), (224, 306), (200, 260)]), blk, g='lin'),
              P(D('M140 280 L132 304 M140 280 L148 304'), '#E8A23A', line=8), P(D('M180 280 L172 304 M180 280 L188 304'), '#E8A23A', line=8),
              P(E(160, 214, 62, 74), blk, g='rad'),
              P(smooth([(104, 160), (160, 190), (216, 160), (230, 250), (160, 270), (90, 250)]), purple, g='lin')]
    if not cast:
        parts += [P(smooth([(104, 176), (74, 214), (100, 248), (120, 228)]), blk, g='lin'), P(smooth([(216, 176), (246, 214), (220, 248), (200, 228)]), blk, g='lin')]
    parts += [P(E(160, 150, 40, 28), grey, g='rad'),
              P(C(160, 104, 52), blk, g='rad'),
              P(poly([(196, 96), (262, 112), (196, 128)]), '#F2B92E', g='lin'),
              # 金冠
              P(poly([(118, 66), (124, 30), (140, 52), (160, 20), (180, 52), (196, 30), (202, 66)]), '#F2B92E', g='lin', lt='#FFF4A0')]
    s.icon(parts)
    s.add(f'<path d="M196 112 L258 112" stroke="#B8741A" stroke-width="3"/>')
    s.add(f'<circle cx="160" cy="50" r="9" fill="#E0103A" stroke="{INKC}" stroke-width="3"/><circle cx="157" cy="47" r="3" fill="#fff"/>'
          f'<circle cx="124" cy="32" r="5" fill="#1FA398" stroke="{INKC}" stroke-width="2.5"/><circle cx="196" cy="32" r="5" fill="#1FA398" stroke="{INKC}" stroke-width="2.5"/>')
    s.add(''.join(f'<circle cx="{160 + math.cos(a) * 46:.1f}" cy="{150 + math.sin(a) * 26:.1f}" r="6" fill="#FFF8F0" stroke="{INKC}" stroke-width="2.5"/>' for a in [math.radians(20 + i * 20) for i in range(8)]))
    s.add(dots([(130, 210), (190, 210), (160, 236), (118, 240), (202, 240)], 4, '#FFC93C'))
    if cast:
        s.add(eye(170, 94, 14, 16, 4, 0, glow=None) + brow(150, 70, 190, 80, 8))
        s.add(f'<path d="M196 116 L258 124 L198 132Z" fill="#7A1E2E" stroke="{INKC}" stroke-width="3"/>')
        rnd = random.Random(7)
        for k in range(7):
            x, y = rnd.uniform(10, 310), rnd.uniform(10, 120)
            a = rnd.uniform(-60, 60)
            s.add(f'<g transform="rotate({a:.0f} {x:.0f} {y:.0f})"><path d="M{x - 14:.0f} {y:.0f} Q{x:.0f} {y - 10:.0f} {x + 14:.0f} {y:.0f} Q{x:.0f} {y + 6:.0f} {x - 14:.0f} {y:.0f}Z" fill="#3A4468" stroke="{INKC}" stroke-width="2.5"/></g>')
    else:
        s.add(lidded(170, 94, 14, 15, blk, .4, 4, 2) + brow(150, 74, 190, 78, 7))
        s.add(f'<path d="M144 96 Q150 90 156 96" stroke="#fff" stroke-width="3" fill="none" opacity=".5"/>')
    s.add(gloss(136, 76, 14, 6, -25, .35) + gloss(130, 196, 14, 30, -10, .18))
    return s


def jadugar(frame):
    """街头魔术师 Jadugar Jhumru：瘦高，紫金高头巾，卷翘大胡子，缀星星的披风，拿一根带星的魔杖；出招：魔杖高举，四周冒星光。"""
    s = Svg(320, 360, 0, -40)
    skin, cape, gold = '#D9905A', '#5A2E9C', '#F2B92E'
    cast = frame == 1
    boss_base(s, rx=88)
    wand = ('M222 170 L270 64', (270, 64)) if cast else ('M220 214 L262 160', (262, 160))
    parts = [P(smooth([(96, 150), (160, 132), (224, 150), (250, 300), (160, 290), (70, 300)]), cape, g='lin'),
             P(smooth([(122, 160), (160, 150), (198, 160), (204, 290), (116, 290)]), '#E8E0F8', g='lin'),
             P(R(118, 230, 84, 14, 4), gold, g='cylh'),
             P(D('M120 170 Q84 220 108 250'), cape, line=24), P(C(110, 252, 13), skin, g='rad'),
             P(D('M200 170 ' + ('Q230 150 222 170' if cast else 'Q236 200 220 214')), cape, line=24),
             P(D(wand[0]), '#2A1A14', line=9),
             P(C(*([222, 170] if cast else [220, 214]), 13), skin, g='rad')]
    hy = 108
    parts += [P(smooth([(160, hy - 36), (124, hy - 22), (118, hy + 18), (136, hy + 48), (160, hy + 56), (184, hy + 48), (202, hy + 18), (196, hy - 22)]), skin, g='rad'),
              P(E(118, hy + 10, 9, 13), skin, g='rad'), P(E(202, hy + 10, 9, 13), skin, g='rad'),
              # 高头巾
              P(smooth([(116, hy - 20), (112, hy - 70), (140, hy - 108), (172, hy - 112), (204, hy - 76), (206, hy - 20), (160, hy - 34)]), '#7B4FC9', g='lin'),
              P(smooth([(114, hy - 18), (160, hy - 40), (206, hy - 18), (204, hy - 4), (160, hy - 24), (116, hy - 4)]), gold, g='cylh'),
              P(C(160, hy - 28, 12), '#E0103A', g='rad')]
    s.icon(parts)
    sx, sy = wand[1]
    s.add(f'<polygon points="{" ".join(f"{f(a)},{f(b)}" for a, b in star_pts(sx, sy, 18, 8))}" fill="#FFE14D" stroke="{INKC}" stroke-width="3.5"/>')
    s.add(f'<path d="M160 {hy - 40} Q152 {hy - 70} 166 {hy - 96}" stroke="#FFE14D" stroke-width="3" fill="none" opacity=".8"/>'
          f'<path d="M140 {hy - 60} Q150 {hy - 84} 178 {hy - 104}" stroke="#C39BFF" stroke-width="2.4" fill="none" opacity=".8"/>')
    s.add(f'<path d="M160 {hy - 36} Q170 {hy - 56} 196 {hy - 50}" stroke="{INKC}" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M160 {hy - 36} Q170 {hy - 56} 196 {hy - 50}" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/>')
    for x, y in [(104, 200), (226, 214), (96, 268), (236, 276), (150, 196), (182, 264)]:
        s.add(f'<polygon points="{" ".join(f"{f(a)},{f(b)}" for a, b in star_pts(x, y, 7, 3))}" fill="#FFE14D"/>')
    s.add(moustache(160, hy + 30, 40, '#2A1A14', 1.2))
    if cast:
        s.add(eye(144, hy + 4, 11, 13, 0, -3) + eye(176, hy + 4, 11, 13, 0, -3))
        s.add(brow(128, hy - 12, 152, hy - 4, 6, bend=-6) + brow(168, hy - 4, 192, hy - 12, 6, bend=-6))
        s.add(f'<ellipse cx="160" cy="{hy + 44}" rx="10" ry="7" fill="#7A1E2E" stroke="{INKC}" stroke-width="3"/>')
        s.add(magic(sx, sy, 46, seed=3) + magic(160, 150, 130, n=9, seed=5))
    else:
        s.add(lidded(144, hy + 4, 11, 12, skin, .45, 2, 2) + lidded(176, hy + 4, 11, 12, skin, .45, 2, 2))
        s.add(brow(128, hy - 10, 152, hy - 14, 6) + brow(168, hy - 14, 192, hy - 8, 6))
        s.add(f'<path d="M150 {hy + 44} Q160 {hy + 50} 172 {hy + 42}" stroke="{INKC}" stroke-width="4" fill="none" stroke-linecap="round"/>')
    s.add(f'<path d="M160 {hy + 50} q-8 16 0 30 q8 -14 0 -30" fill="#2A1A14" stroke="{INKC}" stroke-width="3"/>')   # 山羊胡
    s.add(gloss(140, hy - 74, 12, 6, -25, .35) + gloss(140, hy - 14, 10, 5, -15, .25))
    return s


def seth(frame):
    """贪心财主 Moti Seth：圆滚滚的大肚子，白长衫外罩金背心，橙色头巾，八字胡，一手账本一手钱袋；出招：拍下一张“SOLD”价签。"""
    s = Svg(320, 360, 0, -40)
    skin, kurta, vest = '#E0A070', '#FFF6E2', '#E8A23A'
    cast = frame == 1
    boss_base(s, rx=120)
    parts = [P(E(124, 296, 26, 12), '#7A3A1A', g='rad'), P(E(196, 296, 26, 12), '#7A3A1A', g='rad'),
             P(E(160, 220, 96, 82), kurta, g='rad'),
             P(smooth([(92, 160), (128, 152), (140, 290), (84, 270), (70, 210)]), vest, g='lin'),
             P(smooth([(228, 160), (192, 152), (180, 290), (236, 270), (250, 210)]), vest, g='lin'),
             P(D('M84 178 Q50 214 66 250'), kurta, line=30)]
    if cast:
        parts += [P(D('M236 178 Q276 150 274 96'), kurta, line=30), P(C(272, 90, 16), skin, g='rad'),
                  G([P(R(246, 34, 60, 42, 6), '#FFE14D', g='lin')], 'rotate(12 276 54)')]
    else:
        parts += [P(D('M236 178 Q272 214 256 250'), kurta, line=30), P(C(256, 254, 16), skin, g='rad'),
                  P(smooth([(232, 254), (238, 222), (276, 222), (282, 254), (270, 282), (244, 282)]), '#C98A3A', g='rad', tex='noise')]
    parts += [P(R(36, 232, 54, 64, 6), '#B81E2E', g='lin'), P(C(66, 252, 16), skin, g='rad')]   # 红布账本
    hy = 100
    parts += [P(blob(160, hy + 8, 62, 12, .03, 2, 1.02, .95), skin, g='rad'),
              P(E(100, hy + 14, 11, 16), skin, g='rad'), P(E(220, hy + 14, 11, 16), skin, g='rad'),
              P(smooth([(96, hy - 20), (110, hy - 60), (160, hy - 80), (210, hy - 60), (224, hy - 20), (160, hy - 34)]), '#FF8A1A', g='lin'),
              P(smooth([(94, hy - 18), (160, hy - 36), (226, hy - 18), (222, hy - 4), (160, hy - 22), (98, hy - 4)]), '#E0222E', g='cylh')]
    s.icon(parts)
    s.add(''.join(f'<path d="M{110 + i * 20} {hy - 54 + abs(i - 2.5) * 5} Q{120 + i * 20} {hy - 30} {112 + i * 20} {hy - 22}" stroke="#C25A0A" stroke-width="2.5" fill="none" opacity=".7"/>' for i in range(6)))
    s.add(f'<circle cx="160" cy="{hy - 30}" r="9" fill="#1FA398" stroke="{INKC}" stroke-width="3"/>')
    s.add(dots([(150, 180), (150, 206), (150, 232), (150, 258)], 5, '#F2B92E') + dots([(150, 180), (150, 206), (150, 232), (150, 258)], 2, '#fff'))
    s.add(f'<path d="M116 206 L132 206 M114 236 L130 236 M188 206 L204 206 M190 236 L206 236" stroke="#B8741A" stroke-width="3" stroke-linecap="round"/>')
    s.add(f'<text x="63" y="278" text-anchor="middle" font-family="&quot;Baloo 2&quot;" font-weight="800" font-size="20" fill="#FFE14D">₹</text>')
    s.add(moustache(160, hy + 34, 36, '#3A2418', .8))
    if cast:
        s.add(eye(140, hy + 8, 11, 12, 3, -2) + eye(180, hy + 8, 11, 12, 3, -2))
        s.add(brow(124, hy - 8, 152, hy - 2, 7, bend=-5) + brow(168, hy - 2, 196, hy - 8, 7, bend=-5))
        s.add(grin(160, hy + 46, 22, 9))
        s.add(f'<g transform="rotate(12 276 54)"><text x="276" y="64" text-anchor="middle" font-family="&quot;Baloo 2&quot;" font-weight="800" font-size="24" fill="#E0222E">SOLD</text>'
              f'<circle cx="252" cy="42" r="4" fill="{INKC}"/></g>')
        s.add(''.join(f'<path d="M{x1} {y1} L{x2} {y2}" stroke="#FFE14D" stroke-width="4" stroke-linecap="round"/>' for x1, y1, x2, y2 in [(300, 20, 312, 8), (306, 90, 318, 98), (232, 22, 222, 10)]))
    else:
        s.add(lidded(140, hy + 8, 11, 12, skin, .5, 4, 2) + lidded(180, hy + 8, 11, 12, skin, .5, 4, 2))
        s.add(brow(124, hy - 6, 152, hy - 8, 7) + brow(168, hy - 8, 196, hy - 6, 7))
        s.add(f'<path d="M146 {hy + 50} Q160 {hy + 58} 176 {hy + 48}" stroke="{INKC}" stroke-width="4.5" fill="none" stroke-linecap="round"/>')
        s.add(f'<text x="256" y="262" text-anchor="middle" font-family="&quot;Baloo 2&quot;" font-weight="800" font-size="26" fill="#FFE14D" stroke="{INKC}" stroke-width="5" paint-order="stroke">₹</text>')
    s.add(blush(120, hy + 30, 12) + blush(200, hy + 30, 12) + gloss(132, hy - 18, 18, 7, -10, .3) + gloss(120, 196, 24, 14, -20, .3))
    return s


def thug(frame):
    """集市恶霸 Thug Raja（第 50 关大 Boss）：宽肩膀，黑皮背心，红头巾，脸上一道疤，粗金链子，扛一根缠铜箍的大棍子；
    出招：棍子砸地，脚下冲击波。"""
    s = Svg(340, 340)
    skin, vest = '#B8703E', '#2A2438'
    cast = frame == 1
    s.add(f'<ellipse cx="170" cy="324" rx="130" ry="18" fill="{INKC}" opacity=".28" filter="url(#soft)"/>')
    stick = 'M260 210 L300 30' if not cast else 'M262 210 L318 300'
    parts = [P(R(118, 250, 40, 70, 12), '#3A3450', g='cyl'), P(R(182, 250, 40, 70, 12), '#3A3450', g='cyl'),
             P(E(136, 322, 30, 12), '#1D1828', g='rad'), P(E(204, 322, 30, 12), '#1D1828', g='rad'),
             P(smooth([(70, 150), (170, 128), (270, 150), (256, 262), (170, 274), (84, 262)]), skin, g='rad'),
             P(smooth([(74, 154), (128, 140), (140, 266), (86, 258)]), vest, g='lin'),
             P(smooth([(266, 154), (212, 140), (200, 266), (254, 258)]), vest, g='lin'),
             P(R(96, 240, 148, 22, 6), '#7A3A1A', g='cylh'),
             P(D('M84 166 Q36 210 62 252'), skin, line=40), P(C(64, 256, 20), skin, g='rad'),
             P(D(stick), '#6E3A1C', line=18)]
    parts += [P(D('M252 166 Q290 200 262 214'), skin, line=40), P(C(262, 212, 21), skin, g='rad')]
    hy = 96
    parts += [P(R(140, hy + 40, 60, 40, 16), skin, g='cyl'),
              P(blob(170, hy + 6, 58, 12, .03, 9, 1.04, .98), skin, g='rad'),
              P(E(112, hy + 12, 12, 16), skin, g='rad'), P(E(228, hy + 12, 12, 16), skin, g='rad'),
              P(smooth([(110, hy - 16), (126, hy - 52), (170, hy - 62), (214, hy - 52), (230, hy - 16), (170, hy - 30)]), '#C8102E', g='lin'),
              P(D(f'M222 {hy - 26} Q252 {hy - 16} 262 {hy + 14}'), '#C8102E', line=12),
              P(D(f'M226 {hy - 20} Q244 {hy} 246 {hy + 26}'), '#C8102E', line=10)]
    s.icon(parts)
    # 铜箍
    x0, y0, x1, y1 = (260, 210, 300, 30) if not cast else (262, 210, 318, 300)
    for t in (.2, .5, .8):
        x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
        s.add(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="11" fill="#E8A23A" stroke="{INKC}" stroke-width="3.5"/>')
    # 金链子
    s.add(''.join(f'<ellipse cx="{170 + math.cos(a) * 52:.1f}" cy="{150 + math.sin(a) * 30:.1f}" rx="7" ry="5" fill="#F2B92E" stroke="{INKC}" stroke-width="2.5"/>' for a in [math.radians(20 + i * 17) for i in range(9)]))
    s.add(f'<circle cx="170" cy="184" r="13" fill="#F2B92E" stroke="{INKC}" stroke-width="3.5"/><text x="170" y="191" text-anchor="middle" font-family="&quot;Baloo 2&quot;" font-weight="800" font-size="18" fill="#8A4A0A">T</text>')
    s.add(dots([(150, hy - 44), (170, hy - 50), (190, hy - 44)], 4, '#fff'))
    s.add(moustache(170, hy + 32, 40, '#1D1214', 1))
    s.add(f'<path d="M196 {hy - 10} L214 {hy + 24}" stroke="{INKC}" stroke-width="4"/><path d="M200 {hy + 2} L210 {hy - 2} M204 {hy + 12} L214 {hy + 8}" stroke="{INKC}" stroke-width="3"/>')
    if cast:
        s.add(eye(150, hy + 6, 11, 12, 0, 3, iris='#B81E2E') + eye(190, hy + 6, 11, 12, 0, 3, iris='#B81E2E'))
        s.add(brow(130, hy - 4, 158, hy + 6, 9) + brow(182, hy + 6, 210, hy - 4, 9))
        s.add(grin(170, hy + 46, 22, 8, tongue=False))
        s.add(f'<path d="M{318 - 70} 312 Q318 296 {318 + 30} 312" stroke="#FFE14D" stroke-width="5" fill="none" opacity=".9"/>'
              f'<path d="M{318 - 100} 324 Q318 300 {318 + 40} 326" stroke="#FFC93C" stroke-width="4" fill="none" opacity=".7"/>')
        s.add(''.join(f'<path d="M{x} {y} l{dx} {dy}" stroke="#FFE14D" stroke-width="5" stroke-linecap="round"/>' for x, y, dx, dy in [(300, 280, 14, -20), (324, 284, -2, -26), (286, 296, -18, -12)]))
    else:
        s.add(lidded(150, hy + 6, 11, 12, skin, .45, 2, 2) + lidded(190, hy + 6, 11, 12, skin, .45, 2, 2))
        s.add(brow(130, hy - 6, 160, hy + 2, 9) + brow(180, hy + 2, 210, hy - 6, 9))
        s.add(smirk(172, hy + 50, 16))
    s.add(gloss(146, hy - 26, 16, 7, -15, .28) + gloss(110, 196, 18, 12, -20, .25))
    return s


# ── 第二章（夜晚庙会）的 Boss
def chakri(frame):
    """鞭炮大叔 Chakri Chacha：头发被炸得根根竖起还冒烟，护目镜推在额头，围裙上插满鞭炮，手里点着一只花筒；出招：把花筒扔出去。"""
    s = Svg(320, 360, 0, -40)
    skin, apron = '#D99A6A', '#E0222E'
    cast = frame == 1
    boss_base(s, rx=96)
    parts = [P(E(130, 298, 22, 10), '#3A2418', g='rad'), P(E(190, 298, 22, 10), '#3A2418', g='rad'),
             P(smooth([(100, 160), (160, 148), (220, 160), (232, 292), (160, 296), (88, 292)]), '#F2E6C8', g='lin'),
             P(smooth([(112, 176), (208, 176), (214, 290), (106, 290)]), apron, g='lin'),
             P(D('M104 170 Q70 210 92 246'), '#F2E6C8', line=24), P(C(94, 248, 13), skin, g='rad')]
    hand = (258, 92) if cast else (230, 240)
    parts += [P(D('M216 170 ' + ('Q252 140 258 92' if cast else 'Q240 210 230 240')), '#F2E6C8', line=24),
              G([P(R(hand[0] - 12, hand[1] - 50, 24, 46, 6), '#FFC93C', g='cyl'), P(poly([(hand[0] - 14, hand[1] - 50), (hand[0], hand[1] - 66), (hand[0] + 14, hand[1] - 50)]), '#7B4FC9', g='flat')], ''),
              P(C(*hand, 13), skin, g='rad')]
    for i, x in enumerate((126, 146, 166, 186)):
        parts += [P(R(x, 196, 12, 34, 4), ['#FFC93C', '#5BBA47', '#7FD1F2', '#E84A7F'][i], g='cyl')]
    hy = 108
    parts += [P(blob(160, hy + 4, 46, 11, .04, 3), skin, g='rad'),
              P(E(114, hy + 8, 9, 13), skin, g='rad'), P(E(206, hy + 8, 9, 13), skin, g='rad')]
    s.icon(parts)
    # 炸开的头发
    for i in range(11):
        a = math.radians(-160 + i * 14)
        x1, y1 = 160 + math.cos(a) * 40, hy - 4 + math.sin(a) * 40
        x2, y2 = 160 + math.cos(a) * 74, hy - 4 + math.sin(a) * 70
        s.add(f'<path d="{zigzag(x1, y1, x2, y2, 4, 5)}" stroke="{INKC}" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
              f'<path d="{zigzag(x1, y1, x2, y2, 4, 5)}" stroke="#ECECF4" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>')
    s.add(''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#8A8AA0" opacity=".55"/>' for x, y, r in [(110, 28, 12), (128, 14, 9), (206, 24, 11), (224, 10, 8)]))
    # 护目镜
    s.add(f'<path d="M116 {hy - 28} L204 {hy - 28}" stroke="{INKC}" stroke-width="10"/><path d="M116 {hy - 28} L204 {hy - 28}" stroke="#6E3A1C" stroke-width="5"/>'
          f'<circle cx="142" cy="{hy - 28}" r="15" fill="#7FE0FF" stroke="{INKC}" stroke-width="5"/><circle cx="178" cy="{hy - 28}" r="15" fill="#7FE0FF" stroke="{INKC}" stroke-width="5"/>'
          f'<path d="M134 {hy - 34} q6 -4 10 0 M170 {hy - 34} q6 -4 10 0" stroke="#fff" stroke-width="3" fill="none"/>')
    # 花筒的火花
    fx, fy = hand[0], hand[1] - 70
    s.add(f'<path d="M{fx} {fy + 6} q6 -8 0 -16" stroke="#2A1A14" stroke-width="3" fill="none"/>' + sparkle(fx, fy - 12, 14, '#FFE14D') + sparkle(fx + 8, fy - 18, 7, '#FF7A3A'))
    if cast:
        s.add(magic(fx, fy - 10, 40, ('#FFE14D', '#FF7A3A', '#FF4A6A'), 8, 2))
        s.add(eye(146, hy + 6, 11, 13, 0, -2) + eye(174, hy + 6, 11, 13, 0, -2))
        s.add(grin(160, hy + 30, 20, 9))
        s.add(''.join(f'<path d="M{x} {y} q10 -10 20 0" stroke="#fff" stroke-width="3" fill="none" opacity=".6"/>' for x, y in [(220, 140), (232, 120)]))
    else:
        s.add(eye(146, hy + 6, 11, 13, -2, 1) + eye(174, hy + 6, 11, 13, 2, 1))
        s.add(brow(132, hy - 8, 156, hy - 2, 6, bend=-4) + brow(164, hy - 2, 188, hy - 8, 6, bend=-4))
        s.add(grin(160, hy + 30, 16, 7, tongue=False))
    s.add(f'<path d="M118 {hy + 30} Q132 {hy + 44} 142 {hy + 34}" stroke="{INKC}" stroke-width="3" fill="none" opacity=".5"/>')
    s.add(''.join(f'<circle cx="{x}" cy="{y}" r="4" fill="#3A3450" opacity=".5"/>' for x, y in [(136, hy + 26), (186, hy + 20), (150, hy + 40)]))
    s.add(blush(130, hy + 22, 9) + blush(190, hy + 22, 9) + gloss(140, hy - 14, 10, 5, -15, .3))
    return s


def kathputli(frame):
    """木偶王 Kathputli Maharaja：拉贾斯坦木偶，大白脸、粗黑眉、大眼、尖胡子，红金长袍和头巾；
    头顶一根木十字架，丝线连着两手；出招：双手被线提起来，线发光。"""
    s = Svg(320, 360, 0, -40)
    face, robe, gold = '#FFF0DA', '#C8102E', '#F2B92E'
    cast = frame == 1
    boss_base(s, rx=84)
    hands = ((70, 104), (250, 104)) if cast else ((84, 210), (236, 210))
    parts = [P(smooth([(110, 160), (160, 146), (210, 160), (246, 296), (160, 304), (74, 296)]), robe, g='lin'),
             P(smooth([(140, 160), (180, 160), (196, 300), (124, 300)]), gold, g='lin'),
             P(D(f'M112 172 Q{(112 + hands[0][0]) / 2 - 10} {(172 + hands[0][1]) / 2} {hands[0][0]} {hands[0][1]}'), robe, line=20),
             P(D(f'M208 172 Q{(208 + hands[1][0]) / 2 + 10} {(172 + hands[1][1]) / 2} {hands[1][0]} {hands[1][1]}'), robe, line=20),
             P(C(*hands[0], 12), face, g='rad'), P(C(*hands[1], 12), face, g='rad')]
    hy = 104
    parts += [P(E(160, hy + 8, 44, 52), face, g='rad'),
              P(smooth([(112, hy - 26), (130, hy - 66), (176, hy - 76), (210, hy - 50), (208, hy - 22), (160, hy - 36)]), '#FF9F1C', g='lin'),
              P(smooth([(110, hy - 24), (160, hy - 40), (210, hy - 24), (208, hy - 10), (160, hy - 26), (112, hy - 10)]), robe, g='cylh'),
              P(R(116, 6, 88, 12, 5), '#B9783F', g='cylh'), P(R(154, -6, 12, 34, 5), '#B9783F', g='cyl')]
    s.icon(parts)
    # 丝线
    glow = '#FFE14D' if cast else '#E8E0C8'
    for hx, hyy in hands:
        tx = 120 if hx < 160 else 200
        s.add(f'<path d="M{tx} 14 L{hx} {hyy - 10}" stroke="{glow}" stroke-width="{3 if cast else 2}" opacity=".95"/>')
    s.add(f'<path d="M160 18 L160 {hy - 72}" stroke="{glow}" stroke-width="2.5"/>')
    if cast:
        s.add(''.join(f'<path d="M{120 if hx < 160 else 200} 14 L{hx} {hyy - 10}" stroke="#FFE14D" stroke-width="10" opacity=".25"/>' for hx, hyy in hands))
    s.add(f'<path d="M150 {hy - 40} Q168 {hy - 70} 194 {hy - 60}" stroke="{INKC}" stroke-width="5" fill="none"/><circle cx="196" cy="{hy - 60}" r="7" fill="#1FA398" stroke="{INKC}" stroke-width="3"/>')
    s.add(dots([(150, 200), (170, 220), (150, 240), (170, 260), (150, 280)], 5, robe))
    # 画上去的大眼睛（描粗眼线）
    s.add(f'<path d="M126 {hy - 2} Q140 {hy - 16} 156 {hy - 4}" stroke="{INKC}" stroke-width="7" fill="none" stroke-linecap="round"/>'
          f'<path d="M164 {hy - 4} Q180 {hy - 16} 194 {hy - 2}" stroke="{INKC}" stroke-width="7" fill="none" stroke-linecap="round"/>')
    pyo = -3 if cast else 1
    s.add(eye(140, hy + 10, 11, 9, 2, pyo, iris='#1D2B53') + eye(180, hy + 10, 11, 9, 2, pyo, iris='#1D2B53'))
    s.add(f'<path d="M124 {hy + 12} L114 {hy + 8} M196 {hy + 12} L206 {hy + 8}" stroke="{INKC}" stroke-width="4" stroke-linecap="round"/>')
    s.add(moustache(160, hy + 30, 30, '#1D1214', 1.3))
    s.add(blush(130, hy + 30, 10, .6) + blush(190, hy + 30, 10, .6))
    if cast:
        s.add(grin(160, hy + 44, 14, 6, tongue=False))
        s.add(magic(70, 90, 26, ('#FFE14D', '#fff'), 5, 4) + magic(250, 90, 26, ('#FFE14D', '#fff'), 5, 6))
    else:
        s.add(f'<path d="M150 {hy + 46} Q160 {hy + 52} 170 {hy + 46}" stroke="#B81E2E" stroke-width="5" fill="none" stroke-linecap="round"/>')
    s.add(gloss(140, hy - 16, 12, 6, -15, .4))
    return s


def ullu(frame):
    """猫头鹰巫师 Ullu Master：圆滚滚的大猫头鹰，金黄大眼睛，戴星星尖帽，紫色长袍，手里一颗月亮珠；出招：张开翅膀，月亮珠放出黑雾。"""
    s = Svg(320, 360, 0, -40)
    feather, belly, robe = '#8A6A4A', '#E8D2A8', '#3A2E7A'
    cast = frame == 1
    boss_base(s, rx=100)
    parts = []
    if cast:
        parts += [P(smooth([(96, 160), (30, 110), (4, 150), (30, 170), (14, 196), (50, 206), (48, 230), (100, 220)]), feather, g='lin'),
                  P(smooth([(224, 160), (290, 110), (316, 150), (290, 170), (306, 196), (270, 206), (272, 230), (220, 220)]), feather, g='lin')]
    parts += [P(smooth([(100, 170), (160, 150), (220, 170), (246, 298), (160, 306), (74, 298)]), robe, g='lin'),
              P(E(160, 190, 70, 84), feather, g='rad', tex='noise'),
              P(E(160, 214, 46, 56), belly, g='rad')]
    if not cast:
        parts += [P(smooth([(96, 170), (78, 230), (110, 262), (122, 220)]), feather, g='lin'), P(smooth([(224, 170), (242, 230), (210, 262), (198, 220)]), feather, g='lin')]
    parts += [P(D('M136 292 L130 308 M146 292 L146 310'), '#E8A23A', line=7), P(D('M174 292 L174 310 M184 292 L190 308'), '#E8A23A', line=7),
              P(poly([(108, 82), (100, 40), (132, 70)]), feather, g='lin'), P(poly([(212, 82), (220, 40), (188, 70)]), feather, g='lin'),
              P(E(160, 112, 66, 56), feather, g='rad', tex='noise'),
              # 星星尖帽
              P(smooth([(110, 66), (160, -8), (176, -14), (170, 4), (210, 66), (160, 76)], k=.6), '#5A2E9C', g='lin'),
              P(E(160, 68, 56, 12), '#7B4FC9', g='cylh')]
    orb = (160, 250) if not cast else (160, 236)
    parts += [P(C(*orb, 24), '#F4F0D8', g='rad', lt='#FFFFFF')]
    s.icon(parts)
    for x, y, r in [(150, 30, 7), (176, 50, 5), (136, 54, 4)]:
        s.add(f'<polygon points="{" ".join(f"{f(a)},{f(b)}" for a, b in star_pts(x, y, r * 1.6, r * .6))}" fill="#FFE14D"/>')
    # 脸盘 + 大眼
    s.add(f'<path d="M100 112 Q130 80 160 108 Q190 80 220 112 Q190 150 160 140 Q130 150 100 112Z" fill="{belly}" stroke="{INKC}" stroke-width="3.5"/>')
    if cast:
        s.add(eye(132, 112, 20, 20, 0, 0, pr=9, iris='#1D1214', glow='#FFD43A') + eye(188, 112, 20, 20, 0, 0, pr=9, iris='#1D1214', glow='#FFD43A'))
        s.add(brow(108, 86, 150, 100, 7) + brow(170, 100, 212, 86, 7))
        s.add(f'<circle cx="{orb[0]}" cy="{orb[1]}" r="34" fill="#140E3A" opacity=".55" filter="url(#glow)"/>')
        s.add(''.join(f'<circle cx="{orb[0] + math.cos(a) * 48:.0f}" cy="{orb[1] + math.sin(a) * 30:.0f}" r="{10 + i % 3 * 4}" fill="#2A2050" opacity=".6"/>' for i, a in enumerate([k * .9 for k in range(7)])))
    else:
        s.add(eye(132, 112, 20, 20, 3, 2, pr=10, iris='#1D1214', glow='#FFD43A') + eye(188, 112, 20, 20, 3, 2, pr=10, iris='#1D1214', glow='#FFD43A'))
        s.add(lidded(132, 112, 20, 20, feather, .3, 3, 2, '#1D1214').replace('fill="#fff"', 'fill="#FFD43A"', 1) + lidded(188, 112, 20, 20, feather, .3, 3, 2, '#1D1214').replace('fill="#fff"', 'fill="#FFD43A"', 1))
    s.add(f'<path d="M152 128 L168 128 L160 146Z" fill="#F2B92E" stroke="{INKC}" stroke-width="3" stroke-linejoin="round"/>')
    s.add(f'<path d="M{orb[0] + 6} {orb[1] - 14} a14 14 0 1 0 8 22 a11 11 0 1 1 -8 -22Z" fill="#C8C0E8"/>')
    s.add(''.join(f'<path d="M{x} {y} q6 6 12 0" stroke="{dark(belly, .3)}" stroke-width="2.5" fill="none"/>' for x, y in [(144, 196), (164, 196), (134, 216), (154, 216), (174, 216), (144, 236), (164, 236)]))
    s.add(gloss(130, 80, 14, 6, -20, .3))
    return s


def mushak(frame):
    """鼠王 Chuha Raja：胖胖的灰老鼠站着，戴歪金冠，披红斗篷镶白毛边，长尾巴卷着一根奶酪权杖；出招：吹口哨，尾巴甩出一串小老鼠脚印。"""
    s = Svg(320, 360, 0, -40)
    fur, pink = '#8A90A8', '#FF9FB0'
    cast = frame == 1
    boss_base(s, rx=100)
    parts = [P(D('M206 270 Q296 290 290 220 Q284 170 250 190' if not cast else 'M206 270 Q300 300 304 240 Q306 196 280 196'), pink, line=10),
             P(smooth([(96, 150), (160, 136), (224, 150), (250, 296), (160, 306), (70, 296)]), '#C8102E', g='lin'),
             P(smooth([(96, 150), (160, 136), (224, 150), (224, 170), (160, 158), (96, 170)]), '#FFF8F0', g='flat'),
             P(E(160, 222, 60, 72), fur, g='rad', tex='noise'), P(E(160, 236, 38, 48), '#E8E8F2', g='rad'),
             P(E(130, 300, 22, 10), fur, g='rad'), P(E(190, 300, 22, 10), fur, g='rad'),
             P(D('M110 180 Q80 214 100 240'), fur, line=20), P(C(102, 242, 11), pink, g='rad')]
    sx, sy = (240, 110) if cast else (226, 226)
    parts += [P(D('M210 180 ' + ('Q236 150 240 110' if cast else 'Q236 206 226 226')), fur, line=20), P(R(sx - 4, sy - 70, 8, 80, 3), '#B9783F', g='cyl'),
              G([P(poly([(sx - 26, sy - 70), (sx + 26, sy - 70), (sx, sy - 106)]), '#FFD43A', g='lin')], ''),
              P(C(sx, sy, 11), pink, g='rad')]
    hy = 96
    parts += [P(C(104, hy - 14, 32), fur, g='rad'), P(C(216, hy - 14, 32), fur, g='rad'),
              P(C(104, hy - 14, 20), pink, g='rad', out=False), P(C(216, hy - 14, 20), pink, g='rad', out=False),
              P(smooth([(160, hy - 40), (116, hy - 24), (110, hy + 14), (136, hy + 44), (160, hy + 58), (184, hy + 44), (210, hy + 14), (204, hy - 24)]), fur, g='rad', tex='noise'),
              G([P(poly([(128, hy - 36), (132, hy - 74), (148, hy - 52), (162, hy - 82), (176, hy - 52), (192, hy - 74), (196, hy - 36)]), '#F2B92E', g='lin', lt='#FFF4A0')], f'rotate(-10 160 {hy - 50})')]
    s.icon(parts)
    s.add(''.join(f'<circle cx="{x}" cy="{y}" r="4" fill="#E0103A" stroke="{INKC}" stroke-width="2"/>' for x, y in [(150, hy - 50), (172, hy - 54)]))
    s.add(''.join(f'<circle cx="{sx + dx}" cy="{sy - 82 + dy}" r="4" fill="#E8A23A"/>' for dx, dy in [(-8, 0), (6, 4), (0, -12)]))
    s.add(''.join(f'<circle cx="{x}" cy="{y}" r="3" fill="{INKC}" opacity=".5"/>' for x, y in [(110, 196), (210, 196), (100, 230), (220, 230)]))
    s.add(f'<ellipse cx="160" cy="{hy + 34}" rx="12" ry="9" fill="{pink}" stroke="{INKC}" stroke-width="3.5"/>')
    s.add(''.join(f'<path d="M{x1} {y1} L{x2} {y2}" stroke="{INKC}" stroke-width="2.5" opacity=".7"/>' for x1, y1, x2, y2 in
                  [(142, hy + 34, 98, hy + 26), (142, hy + 40, 100, hy + 46), (178, hy + 34, 222, hy + 26), (178, hy + 40, 220, hy + 46)]))
    s.add(f'<rect x="150" y="{hy + 44}" width="10" height="14" rx="2" fill="#fff" stroke="{INKC}" stroke-width="2.5"/><rect x="160" y="{hy + 44}" width="10" height="14" rx="2" fill="#fff" stroke="{INKC}" stroke-width="2.5"/>')
    if cast:
        s.add(eye(140, hy + 10, 11, 12, 0, -3) + eye(180, hy + 10, 11, 12, 0, -3))
        s.add(brow(126, hy - 6, 152, hy - 2, 6, bend=-5) + brow(168, hy - 2, 194, hy - 6, 6, bend=-5))
        for i, (x, y) in enumerate([(40, 270), (64, 252), (30, 230), (54, 212), (24, 190)]):
            s.add(f'<g opacity="{.95 - i * .12:.2f}"><ellipse cx="{x}" cy="{y}" rx="6" ry="8" fill="{INKC}"/>' + ''.join(f'<circle cx="{x + dx}" cy="{y - 10}" r="2.5" fill="{INKC}"/>' for dx in (-5, 0, 5)) + '</g>')
    else:
        s.add(lidded(140, hy + 10, 11, 12, fur, .4, 3, 2) + lidded(180, hy + 10, 11, 12, fur, .4, 3, 2))
        s.add(brow(126, hy - 4, 152, hy - 6, 6) + brow(168, hy - 6, 194, hy - 2, 6))
    s.add(blush(124, hy + 32, 9) + blush(196, hy + 32, 9) + gloss(140, hy - 18, 12, 5, -15, .35))
    return s


def maha(frame):
    """最终 Boss Maha Thug：庙会的暗影大王。金冠中间一颗紫晶，黑紫斗篷上缀星点，戴金边面具只露发光的眼睛，
    手持一根顶着暗紫火焰灯笼的权杖；出招：斗篷张开，灯笼里的暗火喷出。"""
    s = Svg(360, 360)
    cloak, gold = '#2A1E4A', '#F2B92E'
    cast = frame == 1
    s.add(f'<ellipse cx="180" cy="344" rx="140" ry="20" fill="{INKC}" opacity=".3" filter="url(#soft)"/>')
    parts = []
    if cast:
        parts += [P(smooth([(110, 150), (20, 170), (6, 330), (110, 300)]), cloak, g='lin'), P(smooth([(250, 150), (340, 170), (354, 330), (250, 300)]), cloak, g='lin'),
                  P(smooth([(30, 186), (30, 320), (100, 296)]), '#5A2E9C', g='lin', out=False), P(smooth([(330, 186), (330, 320), (260, 296)]), '#5A2E9C', g='lin', out=False)]
    parts += [P(smooth([(110, 140), (180, 124), (250, 140), (286, 334), (180, 346), (74, 334)]), cloak, g='lin'),
              P(smooth([(140, 150), (220, 150), (236, 336), (124, 336)]), '#3E2E6E', g='lin'),
              P(R(126, 240, 108, 18, 6), gold, g='cylh')]
    staff = ((292, 70), 'M270 240 L292 90') if not cast else ((312, 62), 'M262 200 L312 80')
    parts += [P(D(staff[1]), '#4A3A2A', line=12),
              P(D('M240 160 ' + ('Q270 200 270 240' if not cast else 'Q256 180 262 200')), cloak, line=30),
              P(C(*((270, 240) if not cast else (262, 200)), 15), '#B88A6A', g='rad'),
              P(D('M120 160 Q86 210 104 250'), cloak, line=30), P(C(106, 252, 15), '#B88A6A', g='rad')]
    lx, ly = staff[0]
    parts += [P(R(lx - 20, ly - 26, 40, 46, 10), gold, g='cyl'), P(R(lx - 14, ly - 20, 28, 34, 6), '#2A1450', g='flat')]
    hy = 104
    parts += [P(smooth([(110, hy + 60), (116, hy - 20), (180, hy - 44), (244, hy - 20), (250, hy + 60)]), '#3E2E6E', g='lin'),
              P(blob(180, hy + 4, 48, 11, .03, 8), '#B88A6A', g='rad'),
              P(smooth([(126, hy + 22), (128, hy - 4), (180, hy - 16), (232, hy - 4), (234, hy + 22), (206, hy + 30), (180, hy + 20), (154, hy + 30)]), '#7B4FC9', g='lin', lt='#C39BFF'),
              P(poly([(126, hy - 26), (132, hy - 80), (154, hy - 50), (180, hy - 96), (206, hy - 50), (228, hy - 80), (234, hy - 26)]), gold, g='lin', lt='#FFF4A0')]
    s.icon(parts)
    # 面具上的金边和发光眼
    s.add(f'<path d="M128 {hy - 4} Q180 {hy - 18} 232 {hy - 4}" stroke="{gold}" stroke-width="4" fill="none"/>')
    glow_c = '#FF4AE0' if cast else '#C39BFF'
    for x in (156, 204):
        s.add(f'<ellipse cx="{x}" cy="{hy + 8}" rx="20" ry="13" fill="{glow_c}" opacity=".55" filter="url(#glow)"/>'
              f'<path d="M{x - 16} {hy + 10} Q{x} {hy - 4} {x + 16} {hy + 8} Q{x} {hy + 20} {x - 16} {hy + 10}Z" fill="#1D1430" stroke="{INKC}" stroke-width="3"/>'
              f'<ellipse cx="{x + 1}" cy="{hy + 8}" rx="6" ry="6" fill="{glow_c}"/><ellipse cx="{x + 1}" cy="{hy + 8}" rx="2.5" ry="3" fill="#fff"/>')
    s.add(f'<path d="M180 {hy - 14} L180 {hy + 18}" stroke="{gold}" stroke-width="3"/>')
    s.add(f'<path d="M150 {hy + 40} Q180 {hy + (54 if cast else 46)} 210 {hy + 40}" stroke="{INKC}" stroke-width="5" fill="none" stroke-linecap="round"/>')
    if cast:
        s.add(f'<path d="M156 {hy + 42} L164 {hy + 50} L172 {hy + 44} L180 {hy + 52} L188 {hy + 44} L196 {hy + 50} L204 {hy + 42}" stroke="#fff" stroke-width="3" fill="none"/>')
    s.add(f'<polygon points="{" ".join(f"{f(a)},{f(b)}" for a, b in [(180, hy - 74), (192, hy - 52), (180, hy - 34), (168, hy - 52)])}" fill="#9A3AE0" stroke="{INKC}" stroke-width="3.5"/>'
          f'<path d="M174 {hy - 60} L180 {hy - 68}" stroke="#fff" stroke-width="3"/>')
    s.add(''.join(f'<circle cx="{x}" cy="{y}" r="2.5" fill="#FFE14D" opacity=".85"/>' for x, y in [(130, 200), (226, 186), (150, 300), (214, 290), (100, 290), (258, 300), (180, 210)]))
    # 灯笼里的暗火
    fl = f'M{lx} {ly + 10} Q{lx - 14} {ly - 2} {lx - 4} {ly - 16} Q{lx} {ly - 6} {lx + 4} {ly - 18} Q{lx + 14} {ly - 2} {lx} {ly + 10}Z'
    s.add(f'<path d="{fl}" fill="#C34AFF" stroke="#FF9AF8" stroke-width="2"/>')
    if cast:
        s.add(f'<circle cx="{lx}" cy="{ly - 10}" r="40" fill="#9A3AE0" opacity=".45" filter="url(#glow)"/>')
        rnd = random.Random(11)
        for k in range(8):
            a = rnd.uniform(3.4, 5.6); d = rnd.uniform(40, 100)
            s.add(f'<circle cx="{lx + math.cos(a) * d:.0f}" cy="{ly - 10 + math.sin(a) * d:.0f}" r="{rnd.uniform(6, 14):.0f}" fill="#5A1E9C" opacity="{rnd.uniform(.4, .8):.2f}"/>')
        s.add(magic(180, 200, 160, ('#FF9AF8', '#C39BFF', '#FFE14D'), 10, 9))
    s.add(gloss(150, hy - 60, 12, 6, -20, .4) + gloss(140, 190, 16, 34, -8, .15))
    return s


BOSS_FN = {'billa': billa, 'rani': rani, 'jadugar': jadugar, 'seth': seth, 'thug': thug,
           'chakri': chakri, 'kathputli': kathputli, 'ullu': ullu, 'mushak': mushak, 'maha': maha}
CH1 = ['billa', 'rani', 'jadugar', 'seth', 'thug']
CH2 = ['chakri', 'kathputli', 'ullu', 'mushak', 'maha']


# ───────────────────────── 陷阱叠加（120×132，和牌一样大，叠在牌上）
TW, TH = 120, 132


def overlays():
    # 叶子：两片大叶子盖住牌面中间
    s = Svg(TW, TH)
    s.icon([G([P(smooth([(10, 60), (40, 18), (96, 22), (110, 60), (70, 92), (24, 88)]), '#5BBA47', g='lin')], 'rotate(-12 60 60)'),
            G([P(smooth([(30, 96), (60, 60), (104, 74), (100, 112), (60, 118)]), '#3E9A3A', g='lin')], 'rotate(8 60 90)')], outline=True, ow=4)
    s.add('<path d="M22 64 Q60 44 100 38 M44 100 Q70 84 98 84" stroke="#2E7A2A" stroke-width="3" fill="none" stroke-linecap="round"/>'
          '<path d="M40 54 L50 42 M60 48 L66 34 M76 42 L84 32" stroke="#2E7A2A" stroke-width="2" stroke-linecap="round"/>'
          + gloss(40, 40, 12, 5, -30, .4))
    s.save('foes', 'ov_leaf')
    # 煤灰：一团黑灰
    s = Svg(TW, TH)
    rnd = random.Random(4)
    s.add('<g opacity=".92">' + ''.join(f'<circle cx="{rnd.uniform(26, 94):.0f}" cy="{rnd.uniform(26, 98):.0f}" r="{rnd.uniform(14, 26):.0f}" fill="#2A2438"/>' for _ in range(14)) + '</g>'
          + ''.join(f'<circle cx="{rnd.uniform(20, 100):.0f}" cy="{rnd.uniform(20, 104):.0f}" r="{rnd.uniform(3, 7):.0f}" fill="#4A4060"/>' for _ in range(10))
          + '<circle cx="46" cy="52" r="5" fill="#fff" opacity=".85"/><circle cx="74" cy="52" r="5" fill="#fff" opacity=".85"/>'
          '<path d="M50 78 Q60 72 70 78" stroke="#fff" stroke-width="3" fill="none" opacity=".7" stroke-linecap="round"/>')
    s.save('foes', 'ov_soot')
    # 假货的破绽：右上角歪歪的小价签“₹?”（假货牌一直轻轻抖）
    s = Svg(64, 56)
    s.icon([G([P(poly([(10, 14), (44, 8), (58, 26), (46, 44), (12, 46)]), '#FFE14D', g='lin')], 'rotate(-10 34 28)')], outline=True, ow=3.5)
    s.add('<circle cx="18" cy="28" r="4" fill="#1D2B53"/>'
          '<text x="38" y="38" text-anchor="middle" font-family="&quot;Baloo 2&quot;" font-weight="800" font-size="24" fill="#C8102E" transform="rotate(-10 34 28)">₹?</text>')
    s.save('foes', 'ov_fake')
    # 鞭炮：一根红色 sutli 炮绑在牌的左上角，引线冒火星
    s = Svg(64, 72)
    s.icon([G([P(R(14, 22, 26, 40, 8), '#E0222E', g='cyl'), P(R(14, 30, 26, 6, 2), '#FFC93C', g='flat', out=False),
               P(R(14, 48, 26, 6, 2), '#FFC93C', g='flat', out=False), P(D('M27 22 Q24 10 34 4'), '#6E3A1C', line=4)], 'rotate(-14 27 40)')], outline=True, ow=3.5)
    s.add(sparkle(38, 6, 9, '#FFE14D') + sparkle(44, 2, 5, '#FF7A3A'))
    s.save('foes', 'ov_fuse')
    # 铁链：一节链环（游戏里沿两块牌之间平铺）
    s = Svg(40, 24)
    s.icon([P(ring(20, 12, 17, 9, 5), '#B9C4D2', g='cylh')], outline=True, ow=3)
    s.add('<path d="M8 8 Q20 3 32 8" stroke="#fff" stroke-width="2" fill="none" opacity=".7"/>')
    s.save('foes', 'chain_link')
    s = Svg(48, 48)
    s.icon([P(C(24, 26, 16), '#8A94A8', g='rad'), P(R(18, 4, 12, 14, 4), '#8A94A8', g='cyl')], outline=True, ow=3)
    s.add('<circle cx="24" cy="26" r="6" fill="#4A5068"/>')
    s.save('foes', 'chain_pin')
    # Boss 贴的“SOLD”价签锁
    s = Svg(80, 64)
    s.icon([G([P(poly([(6, 12), (60, 6), (76, 32), (60, 56), (8, 54)]), '#FFE14D', g='lin')], 'rotate(-8 40 32)')], outline=True, ow=4)
    s.add('<circle cx="18" cy="32" r="5" fill="#1D2B53"/>'
          '<text x="46" y="40" text-anchor="middle" font-family="&quot;Baloo 2&quot;" font-weight="800" font-size="22" fill="#C8102E" transform="rotate(-8 40 32)">SOLD</text>')
    s.save('foes', 'ov_sold')
    # 爆炸：一朵火花云（鞭炮炸时一闪）
    s = Svg(160, 160)
    s.add(''.join(f'<path d="M80 80 L{80 + math.cos(a) * 76:.0f} {80 + math.sin(a) * 76:.0f}" stroke="#FFE14D" stroke-width="8" stroke-linecap="round"/>' for a in [i * math.pi / 6 for i in range(12)]))
    s.icon([P(blob(80, 80, 46, 12, .25, 2), '#FF7A3A', g='rad', lt='#FFE14D')], outline=True, ow=4)
    s.add(sparkle(80, 80, 26, '#FFF8C0'))
    s.save('foes', 'fx_boom')


# ───────────────────────── 掉落的道具、血条、倒计时、对话气泡
def booster(col):
    s = Svg(120, 120)
    s.icon([P(C(60, 64, 52), dark(col, .35), g='v'), P(C(60, 58, 52), col, g='rad', sh=1.1)], shadow=(60, 112, 44, 7))
    s.add(f'<circle cx="60" cy="58" r="44" fill="none" stroke="#FFE58A" stroke-width="2.4" opacity=".9"/>'
          f'<circle cx="60" cy="58" r="40" fill="none" stroke="#FFE58A" stroke-width="1.2" stroke-dasharray="2 4" opacity=".8"/>'
          f'<path d="M24 34 Q40 14 64 12" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".55"/>')
    return s


def loot():
    # 灯笼（照出一切）
    s = booster('#2E3F9C')
    s.icon([P(R(52, 18, 16, 10, 3), '#E8A23A', g='cylh'), P(D('M50 22 Q60 6 70 22'), '#E8A23A', line=4),
            P(smooth([(40, 36), (60, 28), (80, 36), (84, 66), (60, 84), (36, 66)]), '#FFD43A', g='rad', lt='#FFFBE0'),
            P(R(46, 82, 28, 10, 3), '#E8A23A', g='cylh')])
    s.add('<path d="M44 46 Q60 40 76 46 M42 62 Q60 56 78 62" stroke="#E0222E" stroke-width="3" fill="none"/>'
          '<path d="M60 48 Q54 58 60 66 Q66 58 60 48Z" fill="#FF7A3A"/>' + sparkle(92, 30, 8) + sparkle(24, 80, 6))
    s.add('<circle cx="60" cy="56" r="40" fill="#FFE58A" opacity=".18" filter="url(#glow)"/>')
    s.save('foes', 'b_lantern')
    # 笼子（关小怪）
    s = booster('#B81E2E')
    s.icon([P(D('M34 50 Q60 14 86 50'), '#E8A23A', line=8), P(R(30, 48, 60, 10, 4), '#E8A23A', g='cylh'), P(R(30, 86, 60, 10, 4), '#E8A23A', g='cylh'),
            [P(D(f'M{x} 56 L{x} 88'), '#E8A23A', line=5) for x in (38, 50, 62, 74, 84)], P(C(60, 20, 6), '#E8A23A', g='rad')])
    s.add('<path d="M52 72 q8 -10 16 0" stroke="#fff" stroke-width="3" fill="none" opacity=".6"/>' + sparkle(94, 36, 7))
    s.save('foes', 'b_cage')
    # 小号的掉落图标（飘在怪头上、飞向按钮）：用同名按钮缩小即可，这里只要一圈光
    s = Svg(140, 140)
    s.defs.append('<radialGradient id="lg2"><stop offset=".3" stop-color="#FFF4C0"/><stop offset=".6" stop-color="#FFC93C" stop-opacity=".5"/><stop offset="1" stop-color="#FF9F1C" stop-opacity="0"/></radialGradient>')
    s.add('<circle cx="70" cy="70" r="70" fill="url(#lg2)"/>' + ''.join(f'<path d="M70 70 L{70 + math.cos(a) * 68:.0f} {70 + math.sin(a) * 68:.0f}" stroke="#FFF4C0" stroke-width="6" stroke-linecap="round" opacity=".5"/>' for a in [i * math.pi / 4 for i in range(8)]))
    s.save('foes', 'loot_glow')
    # 冷却遮罩：圆形深色（游戏里按比例画扇形，这张当底）
    s = Svg(120, 120)
    s.add('<circle cx="60" cy="58" r="52" fill="#140E3A" opacity=".55"/>')
    s.save('foes', 'b_cool')


def bars():
    # Boss 血条：木框 + 金边，中间槽 360×26（游戏里用 graphics 填红色进度）
    W, H = 420, 60
    s = Svg(W, H)
    s.icon([P(R(4, 10, W - 8, 42, 21), '#6E3A1C', g='cylh')], outline=True, ow=4)
    s.add(f'<rect x="26" y="20" width="{W - 52}" height="22" rx="11" fill="#1D1430"/>'
          f'<rect x="10" y="14" width="{W - 20}" height="34" rx="17" fill="none" stroke="#FFC93C" stroke-width="2" opacity=".8"/>'
          f'<path d="M28 16 Q{W / 2} 10 {W - 28} 16" stroke="#fff" stroke-width="2.5" fill="none" opacity=".4"/>')
    for x in (14, W - 14):
        s.add(f'<circle cx="{x}" cy="31" r="10" fill="#F2B92E" stroke="{INKC}" stroke-width="3"/><circle cx="{x - 3}" cy="28" r="3" fill="#fff"/>')
    s.save('foes', 'hp_frame')
    # 出招倒计时：一个小沙漏圆章
    s = Svg(64, 64)
    s.icon([P(C(32, 32, 26), '#7B4FC9', g='rad')], outline=True, ow=3.5)
    s.add(f'<path d="M22 16 L42 16 L32 32 L42 48 L22 48 L32 32Z" fill="#FFE14D" stroke="{INKC}" stroke-width="2.5" stroke-linejoin="round" opacity=".35"/>')
    s.save('foes', 'timer_badge')
    # 对话气泡（Boss 出场 / 出招喊一句）
    s = Svg(300, 120)
    s.icon([P(D('M20 16 L280 16 Q292 16 292 28 L292 80 Q292 92 280 92 L90 92 L60 114 L66 92 L20 92 Q8 92 8 80 L8 28 Q8 16 20 16Z'), '#FFF6E2', g='flat')], outline=True, ow=4)
    s.save('foes', 'bubble')
    # 阶段标记（血条上的小竖线）
    s = Svg(16, 40)
    s.add(f'<rect x="4" y="2" width="8" height="36" rx="4" fill="#FFE14D" stroke="{INKC}" stroke-width="3"/>')
    s.save('foes', 'hp_mark')


# ───────────────────────── 第二章牌面（夜晚庙会：深紫漆面 + 金边，盖布换成星空深蓝）
def mela_tiles():
    import ui
    s = Svg(TW, TH)
    gid = s.uid('mf')
    s.defs.append(f'<radialGradient id="{gid}" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#FFF4F0"/><stop offset=".62" stop-color="#F4E4FF"/><stop offset="1" stop-color="#D4C0F0"/></radialGradient>')
    s.add(ui.tile_body(s, f'url(#{gid})', '#B07AE0'))
    s.defs = [d.replace(ui.SIDE, '#7B4FC9').replace(dark(ui.SIDE, .35), '#3A1E6E') for d in s.defs]
    s.add('<rect x="2" y="2" width="116" height="116" rx="18" fill="none" stroke="#F2B92E" stroke-width="2" opacity=".9"/>')
    s.save('mela', 'tile_n')
    s = Svg(TW, TH)
    stars = ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#FFF4C0" opacity=".9"/>' for x, y, r in
                    [(22, 24, 2), (48, 18, 1.5), (90, 28, 2.4), (30, 60, 1.6), (70, 50, 2), (100, 70, 1.5), (40, 96, 2.2), (82, 100, 1.6), (60, 78, 1.2)])
    moon = '<path d="M74 38 a18 18 0 1 0 12 30 a14 14 0 1 1 -12 -30Z" fill="#FFE14D"/>'
    inner = (f'<clipPath id="cbn"><rect x="4" y="4" width="112" height="112" rx="16"/></clipPath>'
             f'<g clip-path="url(#cbn)"><rect width="120" height="120" fill="url(#cbgn)"/>{stars}{moon}'
             f'<rect x="4" y="4" width="112" height="112" rx="16" fill="none" stroke="#7B4FC9" stroke-width="7"/>'
             f'<rect x="4" y="4" width="112" height="112" rx="16" fill="none" stroke="#FFC93C" stroke-width="2" stroke-dasharray="3 3"/></g>')
    s.defs.append('<radialGradient id="cbgn" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#3A2E8A"/><stop offset=".6" stop-color="#241A5E"/><stop offset="1" stop-color="#140E3A"/></radialGradient>')
    s.add(ui.tile_body(s, '#241A5E', '#FFC93C', inner))
    s.defs = [d.replace(ui.SIDE, '#5A2E9C').replace(dark(ui.SIDE, .35), '#2A124E') for d in s.defs]
    s.save('mela', 'tile_back_n')


def build():
    for k in range(2):
        for name, fn in (('billi', billi), ('kauwa', kauwa), ('chuha', chuha), ('bakri', bakri)):
            fn(k).save('foes', f'{name}_{k}')
    for b in CH1:
        for k in range(2):
            BOSS_FN[b](k).save('foes', f'boss_{b}_{k}')
    for b in CH2:
        for k in range(2):
            BOSS_FN[b](k).save('mela', f'boss_{b}_{k}')
    overlays()
    loot()
    bars()
    mela_tiles()
