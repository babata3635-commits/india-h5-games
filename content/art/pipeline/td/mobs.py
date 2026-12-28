"""两款塔防 100 关的新角色：小怪（3 帧走路循环）、Boss（3 帧 + 施法姿势）、掉落道具、陷阱、技能特效、第二章背景。

由 art.py 末尾 exec 进来，共用 save / shade / hi / eyes / INK / snow 等。
风格按 content/art/style-guide-v2.md：左上光三段明暗（渐变：亮面偏暖黄、暗面偏紫）、外描边粗内线细、
左上高光、接触阴影。每种怪剪影不同、带道具，看造型就能猜到它的行为（见 /home/user/specs）。

Qila 的小怪朝右画（界面按路线方向 flipX）；Bagh 的害虫朝左画（从右往左爬）。
走路循环：phase = f / 3 * 2π，三帧首尾相接。
"""
import math


def _rgb(c):
    c = c.lstrip('#')
    return [int(c[i:i + 2], 16) for i in (0, 2, 4)]


def mix(a, b, t):
    A, B = _rgb(a), _rgb(b)
    return '#%02x%02x%02x' % tuple(int(A[i] + (B[i] - A[i]) * t) for i in range(3))


def lit(c, t=.38):
    """亮面：往暖黄偏。"""
    return mix(c, '#fff3c4', t)


def drk(c, t=.38):
    """暗面：往紫/深蓝偏，不加黑。"""
    return mix(c, '#3a2160', t)


class Pen:
    """一张图的 defs（渐变）收集器。"""

    def __init__(self):
        self.defs = {}

    def g(self, c, ang=0, k=.38):
        """左上亮 → 固有色 → 右下暗 的三段渐变。"""
        gid = f'g{c[1:]}{ang}{int(k * 100)}'
        if gid not in self.defs:
            x2, y2 = (.75, 1) if ang == 0 else (1, .35)
            self.defs[gid] = (f'<linearGradient id="{gid}" x1="0" y1="0" x2="{x2}" y2="{y2}">'
                              f'<stop offset="0" stop-color="{lit(c, k)}"/><stop offset=".48" stop-color="{c}"/>'
                              f'<stop offset="1" stop-color="{drk(c, k)}"/></linearGradient>')
        return f'url(#{gid})'

    def r(self, c, op=1.0):
        """径向发光。"""
        gid = f'r{c[1:]}{int(op * 100)}'
        if gid not in self.defs:
            self.defs[gid] = (f'<radialGradient id="{gid}"><stop offset="0" stop-color="#fff" stop-opacity="{op}"/>'
                              f'<stop offset=".35" stop-color="{c}" stop-opacity="{op * .85:.2f}"/>'
                              f'<stop offset="1" stop-color="{c}" stop-opacity="0"/></radialGradient>')
        return f'url(#{gid})'

    def out(self):
        return ''.join(self.defs.values())


def ln(pts, col=INK, w=4, close=False):
    d = 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in pts) + (' Z' if close else '')
    return f'<path d="{d}" stroke="{col}" stroke-width="{w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'


def stroke2(d, col, w, ink_w=None):
    """带深色外描边的线（四肢、棍子）。"""
    ink_w = ink_w or w + 5
    return (f'<path d="{d}" stroke="{INK}" stroke-width="{ink_w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
            f'<path d="{d}" stroke="{col}" stroke-width="{w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>')


def shadow(cx, cy, rx, op=.22):
    return f'<ellipse cx="{cx:.1f}" cy="{cy:.1f}" rx="{rx:.1f}" ry="{rx * .2:.1f}" fill="{INK}" opacity="{op}"/>'


def rim(d, col='#ffd9a0', w=2.5, op=.7):
    """右下反光边。"""
    return f'<path d="{d}" stroke="{col}" stroke-width="{w}" fill="none" stroke-linecap="round" opacity="{op}"/>'


def eye2(x, y, r, look=1, mood='angry', lid=0.0):
    """单只卡通眼：白底、黑瞳、高光；mood 决定眉毛。"""
    s = (f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{r:.1f}" ry="{r * 1.12:.1f}" fill="#fff" stroke="{INK}" stroke-width="2.4"/>'
         f'<circle cx="{x + look * r * .32:.1f}" cy="{y + r * .12:.1f}" r="{r * .52:.1f}" fill="{INK}"/>'
         f'<circle cx="{x + look * r * .32 - r * .2:.1f}" cy="{y - r * .14:.1f}" r="{r * .18:.1f}" fill="#fff"/>')
    if lid:
        s += f'<path d="M{x - r * 1.05:.1f} {y - r * .2:.1f} Q{x:.1f} {y - r * (1.3 - lid):.1f} {x + r * 1.05:.1f} {y - r * .2:.1f} Q{x:.1f} {y - r * 1.4:.1f} {x - r * 1.05:.1f} {y - r * .2:.1f}Z" fill="{INK}" opacity=".85"/>'
    return s


def brow(x, y, r, side, mood):
    """side: -1 左眼, 1 右眼（朝右的角色，鼻子在右）。"""
    if mood == 'angry':
        return ln([(x - r * 1.1, y - r * 1.25 - side * r * .35), (x + r * 1.1, y - r * 1.25 + side * r * .35)], INK, 3.2)
    if mood == 'sly':
        return ln([(x - r, y - r * 1.15), (x + r, y - r * 1.45)], INK, 3)
    if mood == 'worried':
        return ln([(x - r, y - r * 1.2 + side * r * .3), (x + r, y - r * 1.2 - side * r * .3)], INK, 3)
    return ''


def face_r(cx, cy, r, mood='angry', look=1, teeth=False, mouth=True):
    """朝右的脸：两只眼略偏右。"""
    gap = r * 1.05
    s = ''
    for side in (-1, 1):
        ex = cx + side * gap * .55 + look * r * .35
        s += eye2(ex, cy, r * .5, look, mood) + brow(ex, cy, r * .5, side * look, mood)
    if mouth:
        mx = cx + look * r * .45
        if mood == 'worried':
            s += f'<path d="M{mx - r * .35:.1f} {cy + r * .95:.1f} Q{mx:.1f} {cy + r * .7:.1f} {mx + r * .35:.1f} {cy + r * .95:.1f}" stroke="{INK}" stroke-width="2.6" fill="none" stroke-linecap="round"/>'
        elif mood == 'sly':
            s += f'<path d="M{mx - r * .4:.1f} {cy + r * .8:.1f} Q{mx + r * .1:.1f} {cy + r * 1.05:.1f} {mx + r * .45:.1f} {cy + r * .7:.1f}" stroke="{INK}" stroke-width="2.6" fill="none" stroke-linecap="round"/>'
        else:
            s += f'<path d="M{mx - r * .42:.1f} {cy + r * .95:.1f} Q{mx:.1f} {cy + r * .7:.1f} {mx + r * .42:.1f} {cy + r * .95:.1f}" stroke="{INK}" stroke-width="2.8" fill="none" stroke-linecap="round"/>'
            if teeth:
                s += f'<path d="M{mx - r * .25:.1f} {cy + r * .86:.1f} l{r * .08:.1f} {r * .22:.1f} l{r * .1:.1f} {-r * .2:.1f}" fill="#fff" stroke="{INK}" stroke-width="1.4"/>'
    return s


def ph(f, n=3):
    return f / n * 2 * math.pi


# ═══════════════════════════════════════════════ Qila：沙地"Dhool 帮"和雨夜"Kohra 帮"
# 小怪图块 112×112，脚底在 y≈102（离底 10px）；Boss 图块 220×220，脚底在 y≈206。
QM = 112
GROUND = 102


def leg(p, hx, hy, ang, length, col, foot, w=9):
    fx, fy = hx + math.sin(ang) * length, hy + math.cos(ang) * length
    return (stroke2(f'M{hx:.1f} {hy:.1f} L{fx:.1f} {fy:.1f}', col, w)
            + f'<ellipse cx="{fx + 3:.1f}" cy="{fy + 1:.1f}" rx="{w * .85:.1f}" ry="{w * .5:.1f}" fill="{p.g(foot)}" stroke="{INK}" stroke-width="3"/>')


def arm(p, sx, sy, ang, length, col, hand, w=8, bend=0.0):
    ex, ey = sx + math.sin(ang) * length * .55, sy + math.cos(ang) * length * .55
    hx, hy = ex + math.sin(ang + bend) * length * .5, ey + math.cos(ang + bend) * length * .5
    return (stroke2(f'M{sx:.1f} {sy:.1f} L{ex:.1f} {ey:.1f} L{hx:.1f} {hy:.1f}', col, w)
            + f'<circle cx="{hx:.1f}" cy="{hy:.1f}" r="{w * .62:.1f}" fill="{p.g(hand)}" stroke="{INK}" stroke-width="2.6"/>'), (hx, hy)


def gob_head(p, cx, cy, r, skin, mood='angry', ears=True, look=1, teeth=False, nose=True):
    s = ''
    if ears:  # 尖耳朵（小妖精）
        s += (f'<path d="M{cx - r * .7:.1f} {cy - r * .1:.1f} L{cx - r * 1.55:.1f} {cy - r * .55:.1f} L{cx - r * .82:.1f} {cy + r * .38:.1f}Z" fill="{p.g(skin)}" stroke="{INK}" stroke-width="3.2" stroke-linejoin="round"/>'
              f'<path d="M{cx - r * .82:.1f} {cy - r * .05:.1f} L{cx - r * 1.3:.1f} {cy - r * .4:.1f}" stroke="{drk(skin, .3)}" stroke-width="2" stroke-linecap="round"/>')
    s += (f'<ellipse cx="{cx:.1f}" cy="{cy:.1f}" rx="{r:.1f}" ry="{r * .94:.1f}" fill="{p.g(skin)}" stroke="{INK}" stroke-width="4"/>'
          + hi(cx - r * .42, cy - r * .48, r * .3, r * .16, .45)
          + rim(f'M{cx + r * .55:.1f} {cy + r * .62:.1f} Q{cx + r * .95:.1f} {cy + r * .2:.1f} {cx + r * .9:.1f} {cy - r * .25:.1f}'))
    if nose:
        s += f'<path d="M{cx + r * .82:.1f} {cy + r * .05:.1f} Q{cx + r * 1.32:.1f} {cy + r * .28:.1f} {cx + r * .86:.1f} {cy + r * .45:.1f}" fill="{p.g(shade(skin, -.05))}" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round"/>'
    s += face_r(cx - r * .08, cy - r * .02, r * .56, mood, look, teeth)
    return s


def torso(p, cx, cy, w, h, col, belt=None):
    s = (f'<path d="M{cx - w * .5:.1f} {cy - h * .35:.1f} Q{cx - w * .62:.1f} {cy + h * .55:.1f} {cx - w * .3:.1f} {cy + h * .52:.1f} '
         f'L{cx + w * .3:.1f} {cy + h * .52:.1f} Q{cx + w * .62:.1f} {cy + h * .55:.1f} {cx + w * .5:.1f} {cy - h * .35:.1f} '
         f'Q{cx:.1f} {cy - h * .62:.1f} {cx - w * .5:.1f} {cy - h * .35:.1f}Z" fill="{p.g(col)}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
         + hi(cx - w * .22, cy - h * .12, w * .12, h * .2, .3, 10))
    if belt:
        s += f'<path d="M{cx - w * .54:.1f} {cy + h * .2:.1f} Q{cx:.1f} {cy + h * .32:.1f} {cx + w * .54:.1f} {cy + h * .2:.1f}" stroke="{INK}" stroke-width="8" fill="none"/>' \
             f'<path d="M{cx - w * .54:.1f} {cy + h * .2:.1f} Q{cx:.1f} {cy + h * .32:.1f} {cx + w * .54:.1f} {cy + h * .2:.1f}" stroke="{belt}" stroke-width="4.5" fill="none"/>'
    return s


def goblin(f, skin, cloth, *, body_w=34, body_h=30, head_r=19, stride=.55, lean=0.0, mood='angry', back=None, front=None,
           arm_back=None, arm_front=None, leg_col=None, foot='#7a4a24', belt='#c99a5b', head_extra=None, bob_k=1.0, scale=1.0,
           ears=True, teeth=False, canvas=QM):
    """会走路的小妖精骨架（朝右）。back/front 是道具绘制回调：front(p, hand_xy, bob)。"""
    p = Pen()
    a = ph(f)
    bob = -abs(math.sin(a)) * 3.5 * bob_k
    cx = canvas / 2
    hip_y = GROUND - 22 * scale
    leg_len = 20 * scale
    leg_col = leg_col or shade(skin, -.12)
    s = shadow(cx, GROUND + 1, 26 * scale)
    tx = f'translate({cx:.1f} {GROUND:.1f}) rotate({lean:.1f}) translate({-cx:.1f} {-GROUND:.1f})'
    s += f'<g transform="{tx}">'
    if back:
        s += back(p, bob)
    # 后腿、后臂
    s += leg(p, cx - 5, hip_y + bob, math.sin(a) * stride, leg_len, shade(leg_col, -.15), shade(foot, -.15))
    sh_y = hip_y - body_h * .62 + bob
    ab = arm_back(p, cx, sh_y, a) if arm_back else arm(p, cx - 4, sh_y, -math.sin(a) * .7 + .2, 22 * scale, shade(skin, -.18), shade(skin, -.18))[0]
    s += ab
    s += leg(p, cx + 6, hip_y + bob, -math.sin(a) * stride, leg_len, leg_col, foot)
    s += torso(p, cx, hip_y - body_h * .32 + bob, body_w * scale, body_h * scale, cloth, belt)
    hy = sh_y - head_r * .72
    s += gob_head(p, cx + 3, hy, head_r * scale, skin, mood, ears, 1, teeth)
    if head_extra:
        s += head_extra(p, cx + 3, hy, head_r * scale, bob)
    if arm_front:
        s += arm_front(p, cx, sh_y, a)
    else:
        s += arm(p, cx + 3, sh_y + 2, math.sin(a) * .7 + .25, 22 * scale, skin, skin)[0]
    if front:
        s += front(p, bob)
    s += '</g>'
    return s, p.out()


# ── 1 grunt：拿竹棍（lathi）的沙地小妖精，戴头巾
def q_grunt(f):
    a = ph(f)

    def head(p, cx, cy, r, bob):
        return (f'<path d="M{cx - r * .95:.1f} {cy - r * .25:.1f} Q{cx - r:.1f} {cy - r * 1.15:.1f} {cx + r * .1:.1f} {cy - r * 1.05:.1f} Q{cx + r:.1f} {cy - r * 1.0:.1f} {cx + r * .95:.1f} {cy - r * .3:.1f} '
                f'Q{cx:.1f} {cy - r * .62:.1f} {cx - r * .95:.1f} {cy - r * .25:.1f}Z" fill="{p.g("#e8a33a")}" stroke="{INK}" stroke-width="3.4"/>'
                f'<path d="M{cx - r * .8:.1f} {cy - r * .55:.1f} Q{cx:.1f} {cy - r * .95:.1f} {cx + r * .8:.1f} {cy - r * .6:.1f}" stroke="#c2571a" stroke-width="2" fill="none"/>'
                f'<path d="M{cx - r * .9:.1f} {cy - r * .45:.1f} q-10 4 -14 14 q8 -2 12 -6" fill="{p.g("#e8a33a")}" stroke="{INK}" stroke-width="2.6"/>')

    def arm_f(p, sx, sy, a):
        ang = .9 + math.sin(a) * .18
        s, (hx, hy) = arm(p, sx + 4, sy + 2, ang, 20, '#9cc45a', '#9cc45a', bend=-1.3)
        stick = stroke2(f'M{hx - 22:.1f} {hy + 22:.1f} L{hx + 20:.1f} {hy - 34:.1f}', '#c99a5b', 4.5, 8)
        band = f'<path d="M{hx + 12:.1f} {hy - 22:.1f} l4 -4" stroke="#E84A7F" stroke-width="5" stroke-linecap="round"/>'
        return stick + band + s

    return goblin(f, '#9cc45a', '#8a5a2b', head_extra=head, arm_front=arm_f, mood='angry', teeth=True)


# ── 2 runner：瘦长、前倾、围巾往后飘，冲刺型
def q_runner(f):
    a = ph(f)

    def head(p, cx, cy, r, bob):
        wave = math.sin(a + 1) * 6
        return (f'<path d="M{cx - r * .7:.1f} {cy + r * .55:.1f} Q{cx - r * 2:.1f} {cy + r * .2 + wave:.1f} {cx - r * 2.9:.1f} {cy + r * .7 - wave:.1f} '
                f'L{cx - r * 2.6:.1f} {cy + r * 1.15 - wave:.1f} Q{cx - r * 1.8:.1f} {cy + r * .9 + wave:.1f} {cx - r * .5:.1f} {cy + r * .95:.1f}Z" fill="{p.g("#F2542D")}" stroke="{INK}" stroke-width="3"/>'
                f'<path d="M{cx - r * 2.2:.1f} {cy + r * .7:.1f} l-6 -3 M{cx - r * 2.3:.1f} {cy + r * 1.0:.1f} l-7 2" stroke="#ffd36b" stroke-width="2.4" stroke-linecap="round"/>'
                f'<path d="M{cx - r * .7:.1f} {cy - r * .7:.1f} Q{cx:.1f} {cy - r * 1.35:.1f} {cx + r * .75:.1f} {cy - r * .75:.1f}" stroke="{INK}" stroke-width="7" fill="none" stroke-linecap="round"/>'
                f'<path d="M{cx - r * .7:.1f} {cy - r * .7:.1f} Q{cx:.1f} {cy - r * 1.35:.1f} {cx + r * .75:.1f} {cy - r * .75:.1f}" stroke="#FFC93C" stroke-width="3.5" fill="none" stroke-linecap="round"/>')

    def back(p, bob):
        return ''.join(f'<path d="M{20 + i * 3} {52 + i * 12} l-14 0" stroke="#FFC93C" stroke-width="3" stroke-linecap="round" opacity="{.75 - i * .2:.2f}"/>' for i in range(3))

    return goblin(f, '#e0b25a', '#2f8f83', body_w=26, body_h=30, head_r=16, stride=.95, lean=14, mood='angry', back=back,
                  head_extra=head, belt='#FFC93C', foot='#5a3418', bob_k=1.6, scale=1.0)


# ── 3 swarm：沙尘小旋风精灵（没有腿，转着飘）
def q_swarm(f):
    p = Pen()
    a = ph(f)
    cx, base = 40, 66
    s = shadow(cx, 70, 14, .18)
    s += f'<g transform="translate({math.sin(a) * 2:.1f} {-abs(math.sin(a)) * 3:.1f})">'
    # 旋风锥：几条弧
    for i, (w, y, col) in enumerate([(26, 22, '#f0cf8a'), (22, 34, '#e3b56a'), (16, 46, '#d39a4a'), (9, 56, '#b97a3a')]):
        off = math.sin(a + i * 1.3) * 4
        s += f'<ellipse cx="{cx + off:.1f}" cy="{y}" rx="{w}" ry="{6 + (3 - i)}" fill="{p.g(col, 1)}" stroke="{INK}" stroke-width="3"/>'
    s += f'<path d="M{cx - 2} 58 Q{cx + 4} 64 {cx} 68" stroke="{INK}" stroke-width="3" fill="none" stroke-linecap="round"/>'
    # 眼睛
    s += eye2(cx - 5 + math.sin(a) * 2, 28, 4.6, 1) + eye2(cx + 7 + math.sin(a) * 2, 28, 4.6, 1)
    s += ln([(cx - 10, 21), (cx - 1, 24)], INK, 2.4) + ln([(cx + 12, 21), (cx + 3, 24)], INK, 2.4)
    # 沙粒
    for i in range(6):
        t = a + i * 1.05
        s += f'<circle cx="{cx + math.cos(t) * 30:.1f}" cy="{36 + math.sin(t) * 9:.1f}" r="{2 + i % 2}" fill="#d39a4a" stroke="{INK}" stroke-width="1"/>'
    s += hi(cx - 12, 18, 8, 3, .45, -10) + '</g>'
    return s, p.out()


# ── 4 brute：石头魔像，方块身体、苔藓、裂纹，跺着走
def q_brute(f):
    p = Pen()
    a = ph(f)
    W = 132
    cx = 66
    gy = 122
    bob = -abs(math.sin(a)) * 5
    rock = '#9a9488'
    s = shadow(cx, gy + 1, 40)
    sw = math.sin(a)
    # 腿：短粗石柱
    for side, k in ((-1, sw), (1, -sw)):
        x = cx + side * 18 + k * 7
        col = rock if side > 0 else shade(rock, -.15)
        s += (f'<rect x="{x - 11:.1f}" y="{gy - 26 + bob * .3 + (0 if k <= 0 else -k * 4):.1f}" width="22" height="26" rx="6" fill="{p.g(col)}" stroke="{INK}" stroke-width="4"/>')
    # 后臂
    s += f'<g transform="rotate({-sw * 14:.1f} {cx - 34} {gy - 70 + bob})"><path d="M{cx - 44} {gy - 76 + bob:.1f} q-14 24 -6 44 q12 6 20 -4 q-2 -22 6 -36Z" fill="{p.g(shade(rock, -.18))}" stroke="{INK}" stroke-width="4"/></g>'
    # 身体：圆角大石块
    by = gy - 30 + bob
    s += (f'<path d="M{cx - 40} {by:.1f} Q{cx - 50} {by - 40:.1f} {cx - 30} {by - 70:.1f} L{cx + 24} {by - 76:.1f} Q{cx + 50} {by - 60:.1f} {cx + 44} {by - 10:.1f} Q{cx + 30} {by + 6:.1f} {cx - 40} {by:.1f}Z" fill="{p.g(rock)}" stroke="{INK}" stroke-width="5"/>'
          f'<path d="M{cx - 30} {by - 70:.1f} Q{cx - 10} {by - 84:.1f} {cx + 24} {by - 76:.1f} Q{cx + 8} {by - 66:.1f} {cx - 30} {by - 70:.1f}Z" fill="#6fae4a" stroke="{INK}" stroke-width="3"/>'
          + ''.join(f'<circle cx="{cx - 26 + i * 12}" cy="{by - 72 + (i % 2) * 3:.1f}" r="3" fill="#8fd06a"/>' for i in range(4))
          + ln([(cx - 34, by - 30), (cx - 24, by - 38), (cx - 26, by - 50)], drk(rock, .5), 2.5)
          + ln([(cx + 30, by - 20), (cx + 22, by - 12), (cx + 26, by - 2)], drk(rock, .5), 2.5)
          + hi(cx - 26, by - 56, 12, 6, .35)
          + rim(f'M{cx + 40} {by - 50:.1f} Q{cx + 44} {by - 24:.1f} {cx + 30} {by - 2:.1f}'))
    # 脸：深陷的发光眼
    s += (f'<rect x="{cx - 4}" y="{by - 52:.1f}" width="40" height="14" rx="7" fill="{drk(rock, .6)}"/>'
          f'<circle cx="{cx + 6}" cy="{by - 45:.1f}" r="4.5" fill="#FFC93C"/><circle cx="{cx + 24}" cy="{by - 45:.1f}" r="4.5" fill="#FFC93C"/>'
          f'<circle cx="{cx + 6}" cy="{by - 45:.1f}" r="8" fill="{p.r("#FFC93C", .6)}"/><circle cx="{cx + 24}" cy="{by - 45:.1f}" r="8" fill="{p.r("#FFC93C", .6)}"/>'
          f'<path d="M{cx + 2} {by - 58:.1f} l14 4 M{cx + 34} {by - 58:.1f} l-12 4" stroke="{INK}" stroke-width="3.5" stroke-linecap="round"/>'
          f'<path d="M{cx + 8} {by - 26:.1f} q10 -6 20 0" stroke="{INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/>')
    # 前臂：大拳头
    s += (f'<g transform="rotate({sw * 14:.1f} {cx + 34} {by - 56:.1f})"><path d="M{cx + 30} {by - 62:.1f} q22 14 18 40 q-2 10 -14 10 q-14 -2 -12 -16 q2 -20 8 -34Z" fill="{p.g(rock)}" stroke="{INK}" stroke-width="4"/>'
          f'<circle cx="{cx + 42}" cy="{by - 16:.1f}" r="13" fill="{p.g(shade(rock, .05))}" stroke="{INK}" stroke-width="4"/>'
          + ln([(cx + 34, by - 20), (cx + 40, by - 12)], drk(rock, .5), 2) + '</g>')
    return s, p.out(), W


# ── 5 shield：举大圆盾的守卫（盾碎后另一套帧）
def q_shield(f, has_shield=True):
    a = ph(f)

    def head(p, cx, cy, r, bob):  # 铁盔
        return (f'<path d="M{cx - r * 1.02:.1f} {cy - r * .38:.1f} Q{cx - r:.1f} {cy - r * 1.3:.1f} {cx:.1f} {cy - r * 1.25:.1f} Q{cx + r:.1f} {cy - r * 1.3:.1f} {cx + r * 1.02:.1f} {cy - r * .38:.1f}Z" fill="{p.g("#9AA3B5")}" stroke="{INK}" stroke-width="3.6"/>'
                f'<path d="M{cx:.1f} {cy - r * 1.2:.1f} L{cx:.1f} {cy - r * 1.6:.1f}" stroke="{INK}" stroke-width="5" stroke-linecap="round"/><circle cx="{cx:.1f}" cy="{cy - r * 1.62:.1f}" r="4" fill="#E84A7F" stroke="{INK}" stroke-width="2"/>'
                + hi(cx - r * .45, cy - r * .8, r * .3, r * .1, .6, -15))

    def front(p, bob):
        if not has_shield:
            return ''
        x, y = 90, 72 + bob
        R = 28
        s = (f'<ellipse cx="{x + 4}" cy="{y}" rx="{R * .55:.1f}" ry="{R}" fill="{drk("#B07A45", .5)}" stroke="{INK}" stroke-width="4"/>'
             f'<ellipse cx="{x}" cy="{y}" rx="{R * .55:.1f}" ry="{R}" fill="{p.g("#c98a52")}" stroke="{INK}" stroke-width="4.5"/>'
             f'<ellipse cx="{x}" cy="{y}" rx="{R * .38:.1f}" ry="{R * .72:.1f}" fill="none" stroke="#FFC93C" stroke-width="3"/>'
             f'<circle cx="{x}" cy="{y}" r="6" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="2.5"/>')
        for k in range(4):
            t = k * math.pi / 2 + .6
            s += f'<circle cx="{x + math.cos(t) * R * .3:.1f}" cy="{y + math.sin(t) * R * .6:.1f}" r="2.6" fill="#FFC93C" stroke="{INK}" stroke-width="1.2"/>'
        s += hi(x - 6, y - 14, 3, 9, .45, 0)
        return s

    def arm_f(p, sx, sy, a):
        if has_shield:
            return arm(p, sx + 4, sy + 2, 1.4, 20, '#5fa8c9', '#5fa8c9', bend=.1)[0]
        # 盾碎了：两手抱头往前冲
        return arm(p, sx - 2, sy + 2, -2.3 + math.sin(a) * .35, 22, '#5fa8c9', '#5fa8c9', bend=.5)[0]

    return goblin(f, '#5fa8c9', '#5d4a8a', body_w=38, body_h=32, head_r=18, stride=.4 if has_shield else .8, head_extra=head,
                  front=front, arm_front=arm_f, mood='angry' if has_shield else 'worried', belt='#FFC93C', foot='#3a2d63',
                  lean=0 if has_shield else 8)


# ── 6 splitter：陶罐怪（matka 身体、罐口探出头、一路掉陶片）
def q_splitter(f):
    p = Pen()
    a = ph(f)
    cx = 56
    bob = -abs(math.sin(a)) * 3
    clay = '#c8643a'
    s = shadow(cx, GROUND + 1, 24)
    for side in (-1, 1):  # 短腿
        k = math.sin(a) * side
        s += leg(p, cx + side * 9, GROUND - 16 + bob, k * .6, 13, '#8a4a2a', '#6b3a1f', 8)
    by = GROUND - 40 + bob
    s += (f'<path d="M{cx - 18} {by - 26:.1f} Q{cx - 36} {by - 8:.1f} {cx - 30} {by + 12:.1f} Q{cx - 22} {by + 28:.1f} {cx} {by + 28:.1f} Q{cx + 22} {by + 28:.1f} {cx + 30} {by + 12:.1f} Q{cx + 36} {by - 8:.1f} {cx + 18} {by - 26:.1f}Z" fill="{p.g(clay)}" stroke="{INK}" stroke-width="4.5"/>'
          f'<path d="M{cx - 30} {by + 2:.1f} Q{cx} {by + 12:.1f} {cx + 30} {by + 2:.1f}" stroke="#fff4dc" stroke-width="4" fill="none" opacity=".85"/>'
          + ''.join(f'<circle cx="{cx - 20 + i * 10}" cy="{by + 9 + (abs(i - 2) * -1.5):.1f}" r="2.4" fill="#FFC93C"/>' for i in range(5))
          + ln([(cx + 14, by + 16), (cx + 20, by + 8), (cx + 16, by + 2)], drk(clay, .6), 2.4)
          + ln([(cx - 22, by - 6), (cx - 14, by - 2)], drk(clay, .6), 2.4)
          + hi(cx - 16, by - 10, 6, 10, .4, 20)
          + rim(f'M{cx + 26} {by - 6:.1f} Q{cx + 32} {by + 10:.1f} {cx + 22} {by + 22:.1f}'))
    # 罐口
    s += f'<ellipse cx="{cx}" cy="{by - 26:.1f}" rx="20" ry="6" fill="{p.g(shade(clay, -.1))}" stroke="{INK}" stroke-width="4"/>'
    # 从罐口探出来的小脑袋
    hy = by - 34 + math.sin(a) * 2
    s += f'<ellipse cx="{cx + 2}" cy="{hy:.1f}" rx="15" ry="11" fill="{p.g("#E84A7F")}" stroke="{INK}" stroke-width="3.5"/>'
    s += eye2(cx - 2, hy - 1, 4.2, 1) + eye2(cx + 9, hy - 1, 4.2, 1)
    s += ln([(cx - 7, hy - 8), (cx + 1, hy - 6)], INK, 2.4) + ln([(cx + 14, hy - 8), (cx + 6, hy - 6)], INK, 2.4)
    s += f'<ellipse cx="{cx}" cy="{by - 26:.1f}" rx="20" ry="6" fill="none" stroke="{INK}" stroke-width="4" stroke-dasharray="0 21 40 100"/>'
    # 掉下来的陶片
    s += f'<path d="M{cx - 34 - f * 4} {GROUND - 4} l6 -5 l4 5Z" fill="{clay}" stroke="{INK}" stroke-width="1.6"/>'
    return s, p.out()


# ── 7 healer：拄提灯杖的老小妖精，灯会摆，光晕回血
def q_healer(f):
    a = ph(f)

    def head(p, cx, cy, r, bob):  # 白胡子 + 小帽
        return (f'<path d="M{cx - r * .2:.1f} {cy + r * .55:.1f} Q{cx + r * .3:.1f} {cy + r * 1.9:.1f} {cx + r * .95:.1f} {cy + r * .5:.1f}Z" fill="{p.g("#f4f0e6")}" stroke="{INK}" stroke-width="3"/>'
                f'<path d="M{cx - r * .9:.1f} {cy - r * .55:.1f} Q{cx:.1f} {cy - r * 1.6:.1f} {cx + r * .9:.1f} {cy - r * .55:.1f}Z" fill="{p.g("#1FA398")}" stroke="{INK}" stroke-width="3.4"/>'
                f'<circle cx="{cx:.1f}" cy="{cy - r * 1.3:.1f}" r="4" fill="#FFC93C" stroke="{INK}" stroke-width="2"/>')

    def arm_f(p, sx, sy, a):
        s, (hx, hy) = arm(p, sx + 6, sy + 2, 1.9, 18, '#b6c97a', '#b6c97a', bend=-.6)
        top = (hx + 6, hy - 40)
        swing = math.sin(a) * 8
        lx, ly = top[0] + 10 + swing, top[1] + 14
        lamp = (stroke2(f'M{hx - 2:.1f} {hy + 30:.1f} L{top[0]:.1f} {top[1]:.1f} Q{top[0] + 10:.1f} {top[1] - 6:.1f} {top[0] + 14:.1f} {top[1] + 2:.1f}', '#8a5a2b', 4, 7.5)
                + ln([(top[0] + 14, top[1] + 2), (lx, ly - 8)], INK, 2)
                + f'<circle cx="{lx:.1f}" cy="{ly + 2:.1f}" r="20" fill="{p.r("#9cf29c", .7)}"/>'
                + f'<path d="M{lx - 7:.1f} {ly - 6:.1f} L{lx + 7:.1f} {ly - 6:.1f} L{lx + 9:.1f} {ly + 8:.1f} L{lx - 9:.1f} {ly + 8:.1f}Z" fill="#d8ffd0" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round"/>'
                + f'<path d="M{lx:.1f} {ly + 6:.1f} q-4 -6 0 -10 q4 4 0 10Z" fill="#5BBA47"/>'
                + f'<rect x="{lx - 9:.1f}" y="{ly - 10:.1f}" width="18" height="5" rx="2" fill="#c99a5b" stroke="{INK}" stroke-width="2"/>'
                + f'<path d="M{lx - 4:.1f} {ly - 22 - f * 3:.1f} l0 -6 M{lx - 7:.1f} {ly - 25 - f * 3:.1f} l6 0" stroke="#5BBA47" stroke-width="2.6" stroke-linecap="round" opacity=".8"/>')
        return lamp + s

    return goblin(f, '#b6c97a', '#6b4a8a', body_w=32, body_h=30, head_r=17, stride=.35, lean=-6, mood='', head_extra=head,
                  arm_front=arm_f, belt='#FFC93C', foot='#5a3418', ears=True)


# ── 8 digger：戴矿灯头盔、扛铲子的钻地兵
def q_digger(f):
    a = ph(f)

    def head(p, cx, cy, r, bob):
        return (f'<path d="M{cx - r * 1.05:.1f} {cy - r * .15:.1f} Q{cx - r:.1f} {cy - r * 1.3:.1f} {cx:.1f} {cy - r * 1.25:.1f} Q{cx + r:.1f} {cy - r * 1.3:.1f} {cx + r * 1.05:.1f} {cy - r * .15:.1f}Z" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="3.6"/>'
                f'<rect x="{cx - r * 1.2:.1f}" y="{cy - r * .28:.1f}" width="{r * 2.4:.1f}" height="5" rx="2.5" fill="{p.g("#e0a520")}" stroke="{INK}" stroke-width="2.4"/>'
                f'<circle cx="{cx + r * .35:.1f}" cy="{cy - r * .85:.1f}" r="5" fill="#fff8d0" stroke="{INK}" stroke-width="2.4"/>'
                f'<path d="M{cx + r * .6:.1f} {cy - r * .85:.1f} L{cx + r * 2.2:.1f} {cy - r * 1.4:.1f} L{cx + r * 2.2:.1f} {cy - r * .3:.1f}Z" fill="#fff8d0" opacity=".45"/>')

    def back(p, bob):  # 背着铲子
        return (stroke2(f'M30 {84 + bob:.1f} L58 {30 + bob:.1f}', '#8a5a2b', 4, 7.5)
                + f'<path d="M22 {80 + bob:.1f} Q16 {98 + bob:.1f} 28 {100 + bob:.1f} Q40 {98 + bob:.1f} 38 {84 + bob:.1f}Z" fill="{p.g("#9AA3B5")}" stroke="{INK}" stroke-width="3.4" transform="rotate(25 30 {90 + bob:.1f})"/>')

    def arm_f(p, sx, sy, a):  # 握小镐
        s, (hx, hy) = arm(p, sx + 4, sy + 2, 1.2 + math.sin(a) * .5, 20, '#a07a5a', '#a07a5a', bend=-.4)
        return (stroke2(f'M{hx:.1f} {hy:.1f} L{hx + 6:.1f} {hy - 16:.1f}', '#8a5a2b', 3.5, 6.5)
                + f'<path d="M{hx - 6:.1f} {hy - 18:.1f} Q{hx + 6:.1f} {hy - 24:.1f} {hx + 18:.1f} {hy - 14:.1f}" stroke="{INK}" stroke-width="6" fill="none" stroke-linecap="round"/>'
                f'<path d="M{hx - 6:.1f} {hy - 18:.1f} Q{hx + 6:.1f} {hy - 24:.1f} {hx + 18:.1f} {hy - 14:.1f}" stroke="#c9d6e8" stroke-width="3" fill="none" stroke-linecap="round"/>' + s)

    return goblin(f, '#a07a5a', '#4a4f63', body_w=34, body_h=28, head_r=17, stride=.6, lean=6, mood='angry', back=back,
                  head_extra=head, arm_front=arm_f, belt='#c99a5b', foot='#3a2d20', teeth=True)


def q_digger_under():
    """在地下钻的时候：地面鼓起的土包，头盔顶露出来，土块飞溅。"""
    p = Pen()
    cx = 56
    s = shadow(cx, GROUND + 1, 34, .25)
    s += (f'<path d="M{cx - 40} {GROUND} Q{cx - 30} {GROUND - 30} {cx} {GROUND - 34} Q{cx + 30} {GROUND - 30} {cx + 40} {GROUND}Z" fill="{p.g("#b07a45")}" stroke="{INK}" stroke-width="4"/>'
          + ''.join(f'<circle cx="{cx - 24 + i * 12}" cy="{GROUND - 10 - (i % 2) * 8}" r="{3 + i % 2}" fill="{drk("#b07a45", .4)}"/>' for i in range(5))
          + f'<path d="M{cx - 12} {GROUND - 32} Q{cx} {GROUND - 50} {cx + 12} {GROUND - 32}Z" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="3.4"/>'
          f'<circle cx="{cx + 3}" cy="{GROUND - 40}" r="3.6" fill="#fff8d0" stroke="{INK}" stroke-width="2"/>'
          + ''.join(f'<path d="M{cx + dx} {GROUND - 36 + dy} l{sx} {sy} l4 2Z" fill="#8a5a2b" stroke="{INK}" stroke-width="1.5"/>' for dx, dy, sx, sy in [(-26, -10, -8, -8), (24, -14, 8, -10), (-6, -26, -2, -12)])
          + hi(cx - 18, GROUND - 22, 8, 4, .35))
    return s, p.out()


# ── 9 kite（第二章）：挂在大风筝下面的小妖精，脚悬空
def q_kite(f):
    p = Pen()
    a = ph(f)
    tilt = math.sin(a) * 6
    cx, cy = 62, 30
    s = shadow(56, GROUND + 1, 18, .12)
    s += f'<g transform="rotate({tilt:.1f} {cx} {cy + 40})">'
    # 风筝尾巴（往左后方飘）
    pts = [(cx - 4, cy + 22)] + [(cx - 10 - i * 8, cy + 26 + i * 3 + math.sin(a + i * .9) * 5) for i in range(5)]
    s += ln(pts, INK, 2)
    for i in (1, 3, 5):
        tx, ty = pts[i]
        s += f'<path d="M{tx - 3.5:.1f} {ty - 3.5:.1f} L{tx + 3.5:.1f} {ty + 3.5:.1f} M{tx + 3.5:.1f} {ty - 3.5:.1f} L{tx - 3.5:.1f} {ty + 3.5:.1f}" stroke="#E84A7F" stroke-width="3.5" stroke-linecap="round"/>'
    # 风筝面（菱形，彩色拼块）
    w, h = 26, 28
    s += f'<path d="M{cx} {cy - h} L{cx + w} {cy} L{cx} {cy + h * .8:.1f} L{cx - w} {cy}Z" fill="{p.g("#7B4FC9")}"/>'
    s += f'<path d="M{cx} {cy - h} L{cx + w} {cy} L{cx} {cy}Z" fill="{p.g("#FFC93C")}"/><path d="M{cx} {cy} L{cx - w} {cy} L{cx} {cy + h * .8:.1f}Z" fill="{p.g("#E84A7F")}"/>'
    s += f'<path d="M{cx} {cy - h} L{cx + w} {cy} L{cx} {cy + h * .8:.1f} L{cx - w} {cy}Z" fill="none" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
    s += ln([(cx, cy - h), (cx, cy + h * .8)], INK, 2) + ln([(cx - w, cy), (cx + w, cy)], INK, 2)
    s += hi(cx - 8, cy - 14, 3.5, 7, .45, 40)
    # 吊着的小妖精：双手举过头抓横杆，脚悬空乱蹬
    gx, gy = cx + 2, cy + 50
    bar = gy - 26
    s += ln([(cx - w + 4, cy + 2), (gx - 13, bar)], INK, 1.6) + ln([(cx + w - 4, cy + 2), (gx + 15, bar)], INK, 1.6)
    s += stroke2(f'M{gx - 16} {bar} L{gx + 18} {bar}', '#8a5a2b', 4, 7)
    for side in (-1, 1):
        s += leg(p, gx + side * 5, gy + 14, math.sin(a + side * 1.5) * .6 + .1, 13, '#6aa8c0', '#2f3a5a', 7)
    s += arm(p, gx - 8, gy - 4, 3.35, 22, '#7fbcd4', '#7fbcd4', 7, bend=-.25)[0]
    s += arm(p, gx + 9, gy - 4, 2.95, 22, '#7fbcd4', '#7fbcd4', 7, bend=.25)[0]
    s += torso(p, gx, gy + 4, 24, 22, '#2f8f83', '#FFC93C')
    s += gob_head(p, gx + 2, gy - 10, 12, '#7fbcd4', 'angry', True, 1)
    # 头上的飞行帽
    s += f'<path d="M{gx - 10} {gy - 16} Q{gx + 2} {gy - 30} {gx + 13} {gy - 16}Z" fill="{p.g("#7a4a24")}" stroke="{INK}" stroke-width="2.6"/>'
    s += '</g>'
    return s, p.out()


# ── 10 bomber：背一大捆鞭炮的胖小妖精，引信滋滋冒火星
def q_bomber(f):
    a = ph(f)

    def back(p, bob):
        s = ''
        for i, (x, h, col) in enumerate([(24, 40, '#F2542D'), (34, 46, '#E84A7F'), (44, 42, '#F2542D'), (29, 34, '#FFC93C'), (39, 36, '#F2542D')]):
            y = 50 + bob + (8 if i >= 3 else 0)
            s += (f'<rect x="{x - 6}" y="{y - h / 2:.1f}" width="12" height="{h}" rx="4" fill="{p.g(col)}" stroke="{INK}" stroke-width="3"/>'
                  f'<rect x="{x - 6}" y="{y - h / 2 + 6:.1f}" width="12" height="4" fill="#FFC93C" opacity=".9"/>')
        s += stroke2(f'M20 {58 + bob:.1f} L50 {54 + bob:.1f}', '#8a5a2b', 3, 6)
        fx, fy = 36, 22 + bob
        s += f'<path d="M34 {28 + bob:.1f} q4 -6 {2 + f * 2} -10" stroke="{INK}" stroke-width="2.4" fill="none"/>'
        s += f'<circle cx="{fx + f * 2}" cy="{fy - 4:.1f}" r="9" fill="{p.r("#FFC93C", .9)}"/>'
        for k in range(5):
            t = k * 1.25 + f
            s += f'<path d="M{fx + f * 2:.1f} {fy - 4:.1f} l{math.cos(t) * 8:.1f} {math.sin(t) * 8:.1f}" stroke="#FFF27A" stroke-width="2" stroke-linecap="round"/>'
        return s

    return goblin(f, '#d18bd0', '#a3324f', body_w=44, body_h=34, head_r=18, stride=.45, mood='sly', back=back, belt='#FFC93C',
                  foot='#3a2d63', teeth=False, bob_k=1.3)


# ── 11 thief：蒙面、踮脚、背大麻袋（漏过去偷金币）
def q_thief(f):
    a = ph(f)

    def head(p, cx, cy, r, bob):  # 黑色蒙眼布 + 后面飘的结
        return (f'<path d="M{cx - r * .95:.1f} {cy - r * .35:.1f} Q{cx:.1f} {cy - r * .62:.1f} {cx + r * 1.0:.1f} {cy - r * .38:.1f} L{cx + r * .95:.1f} {cy + r * .12:.1f} Q{cx:.1f} {cy - r * .12:.1f} {cx - r * .95:.1f} {cy + r * .15:.1f}Z" fill="#2a2440" opacity=".92"/>'
                + eye2(cx + r * .05, cy - r * .12, r * .26, 1) + eye2(cx + r * .6, cy - r * .12, r * .26, 1)
                + f'<path d="M{cx - r * .9:.1f} {cy - r * .1:.1f} q-10 {-4 + math.sin(a) * 4:.1f} -16 {2 + math.sin(a) * 6:.1f} M{cx - r * .9:.1f} {cy - r * .1:.1f} q-8 6 -14 14" stroke="#2a2440" stroke-width="4" stroke-linecap="round" fill="none"/>')

    def back(p, bob):
        return (f'<path d="M14 {74 + bob:.1f} Q4 {40 + bob:.1f} 30 {30 + bob:.1f} Q50 {26 + bob:.1f} 50 {50 + bob:.1f} Q52 {78 + bob:.1f} 14 {74 + bob:.1f}Z" fill="{p.g("#c9a46a")}" stroke="{INK}" stroke-width="4"/>'
                f'<path d="M26 {36 + bob:.1f} q6 6 14 0" stroke="{INK}" stroke-width="3" fill="none"/>'
                + ''.join(f'<circle cx="{x}" cy="{y + bob:.1f}" r="5" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="2"/>' for x, y in [(30, 28), (38, 26), (34, 22)])
                + f'<path d="M20 {58 + bob:.1f} l3 5 l3 -5" stroke="{drk("#c9a46a", .5)}" stroke-width="2" fill="none"/>'
                + hi(22, 46 + bob, 5, 9, .35, 10))

    return goblin(f, '#8fa0c0', '#2a2440', body_w=26, body_h=28, head_r=16, stride=.75, lean=10, mood='sly', back=back,
                  head_extra=head, belt='#E84A7F', foot='#1d1a2e', bob_k=1.8)


# ── 12 fogger：裹兜帽长袍、提着冒雾陶罐的高个子
def q_fogger(f):
    p = Pen()
    a = ph(f)
    cx = 54
    bob = -abs(math.sin(a)) * 2
    robe = '#4a5d8a'
    s = shadow(cx, GROUND + 1, 26)
    # 雾气（在身后）
    for i in range(4):
        t = a + i * 1.6
        s += f'<circle cx="{cx - 26 + i * 8 + math.sin(t) * 4:.1f}" cy="{34 - i * 6 + math.cos(t) * 3:.1f}" r="{12 + i * 2}" fill="#dfe7f2" opacity="{.55 - i * .1:.2f}"/>'
    # 长袍（下摆左右摆）
    sw = math.sin(a) * 5
    s += (f'<path d="M{cx - 14} 30 Q{cx - 26} 70 {cx - 26 + sw:.1f} {GROUND - 2} L{cx + 28 + sw:.1f} {GROUND - 2} Q{cx + 24} 70 {cx + 14} 30Z" fill="{p.g(robe)}" stroke="{INK}" stroke-width="4.5" stroke-linejoin="round"/>'
          f'<path d="M{cx - 22 + sw:.1f} {GROUND - 12} Q{cx} {GROUND - 6} {cx + 25 + sw:.1f} {GROUND - 12}" stroke="#8FE3FF" stroke-width="3" fill="none" opacity=".7"/>'
          + ''.join(f'<path d="M{cx - 18 + i * 10 + sw:.1f} {GROUND - 2} l3 -5 l3 5" stroke="{drk(robe, .4)}" stroke-width="2" fill="none"/>' for i in range(5))
          + hi(cx - 12, 52, 4, 14, .3, 10))
    # 兜帽 + 只露发光的眼
    hy = 26 + bob
    s += (f'<path d="M{cx - 20} {hy + 12:.1f} Q{cx - 24} {hy - 22:.1f} {cx + 4} {hy - 24:.1f} Q{cx + 26} {hy - 18:.1f} {cx + 24} {hy + 14:.1f} Q{cx + 2} {hy + 20:.1f} {cx - 20} {hy + 12:.1f}Z" fill="{p.g(robe)}" stroke="{INK}" stroke-width="4"/>'
          f'<path d="M{cx - 12} {hy + 10:.1f} Q{cx - 10} {hy - 12:.1f} {cx + 8} {hy - 12:.1f} Q{cx + 20} {hy - 6:.1f} {cx + 18} {hy + 12:.1f}Z" fill="#1d1a2e"/>'
          f'<ellipse cx="{cx + 2}" cy="{hy:.1f}" rx="3.6" ry="2.6" fill="#8FE3FF"/><ellipse cx="{cx + 12}" cy="{hy:.1f}" rx="3.6" ry="2.6" fill="#8FE3FF"/>'
          f'<circle cx="{cx + 7}" cy="{hy:.1f}" r="12" fill="{p.r("#8FE3FF", .35)}"/>')
    # 伸出的手提着冒雾的罐子
    swing = math.sin(a) * 4
    px, py = cx + 30 + swing, 66
    s += stroke2(f'M{cx + 12} 46 Q{cx + 26} 50 {px:.1f} {py - 14}', robe, 7, 12)
    s += (f'<path d="M{px - 12:.1f} {py - 6} Q{px - 16:.1f} {py + 12} {px:.1f} {py + 14} Q{px + 16:.1f} {py + 12} {px + 12:.1f} {py - 6}Z" fill="{p.g("#7a8aa8")}" stroke="{INK}" stroke-width="3.4"/>'
          f'<ellipse cx="{px:.1f}" cy="{py - 6}" rx="12" ry="4" fill="#2a2440" stroke="{INK}" stroke-width="3"/>'
          + ln([(px - 10, py - 8), (px, py - 18), (px + 10, py - 8)], INK, 2.2)
          + ''.join(f'<circle cx="{px - 2 + k * 5 + math.sin(a + k) * 3:.1f}" cy="{py - 18 - k * 9:.1f}" r="{6 + k * 2}" fill="#eef3fb" stroke="#b8c6dc" stroke-width="1.5" opacity="{.95 - k * .2:.2f}"/>' for k in range(3)))
    return s, p.out()


# ── 13 dholak：肚子上挂大鼓、两手交替敲（给周围同伴加速）
def q_dholak(f):
    a = ph(f)

    def front(p, bob):
        x, y = 66, 76 + bob
        s = (f'<rect x="{x - 22}" y="{y - 14:.1f}" width="44" height="28" rx="12" fill="{p.g("#E84A7F")}" stroke="{INK}" stroke-width="4"/>'
             f'<ellipse cx="{x - 22}" cy="{y:.1f}" rx="7" ry="14" fill="{p.g("#f5e6c8")}" stroke="{INK}" stroke-width="3.4"/>'
             f'<ellipse cx="{x + 22}" cy="{y:.1f}" rx="7" ry="14" fill="{p.g("#f5e6c8")}" stroke="{INK}" stroke-width="3.4"/>'
             + ''.join(f'<path d="M{x - 16 + i * 8} {y - 12:.1f} L{x - 12 + i * 8} {y + 12:.1f}" stroke="#fff4dc" stroke-width="2"/>' for i in range(5))
             + hi(x - 10, y - 8, 9, 3, .4, 0))
        # 声波
        k = f
        s += f'<path d="M{x + 32 + k * 3} {y - 12:.1f} q8 12 0 24" stroke="#FFC93C" stroke-width="3" fill="none" stroke-linecap="round" opacity=".85"/>'
        s += f'<path d="M{x + 40 + k * 3} {y - 18:.1f} q12 18 0 36" stroke="#FFC93C" stroke-width="3" fill="none" stroke-linecap="round" opacity=".5"/>'
        return s

    def arm_f(p, sx, sy, a):
        out = ''
        for i, side in enumerate((-1, 1)):
            up = math.sin(a + i * math.pi) * .6
            s, (hx, hy) = arm(p, sx + side * 4, sy + 2, 1.6 + up, 18, '#c9a066', '#c9a066', bend=-.5)
            out += s + stroke2(f'M{hx:.1f} {hy:.1f} L{hx + 12:.1f} {hy + 8 - up * 10:.1f}', '#c99a5b', 3, 6)
        return out

    def head(p, cx, cy, r, bob):  # 彩色头带 + 两根羽毛似的布条
        return (f'<path d="M{cx - r * .92:.1f} {cy - r * .62:.1f} Q{cx:.1f} {cy - r * 1.12:.1f} {cx + r * .92:.1f} {cy - r * .66:.1f}" stroke="{INK}" stroke-width="8" fill="none"/>'
                f'<path d="M{cx - r * .92:.1f} {cy - r * .62:.1f} Q{cx:.1f} {cy - r * 1.12:.1f} {cx + r * .92:.1f} {cy - r * .66:.1f}" stroke="#FFC93C" stroke-width="4.5" fill="none"/>'
                f'<path d="M{cx - r * .8:.1f} {cy - r * .75:.1f} q-6 -14 -2 -24 q4 12 6 20Z" fill="#5BBA47" stroke="{INK}" stroke-width="2.4"/>')

    return goblin(f, '#c9a066', '#2f8f83', body_w=36, body_h=30, head_r=17, stride=.55, mood='angry', front=front,
                  arm_front=arm_f, head_extra=head, belt='#E84A7F', foot='#5a3418', teeth=True, bob_k=1.4)


# ═══════════════ Qila Boss（220×220，脚底 y≈206）
QBS = 220
BG = 206


def crown(p, cx, cy, w, col='#FFC93C', gem='#E84A7F'):
    pts = [(cx - w, cy), (cx - w * .9, cy - w * .7), (cx - w * .45, cy - w * .25), (cx, cy - w * .85), (cx + w * .45, cy - w * .25), (cx + w * .9, cy - w * .7), (cx + w, cy)]
    d = 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in pts) + 'Z'
    return (f'<path d="{d}" fill="{p.g(col)}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            f'<circle cx="{cx:.1f}" cy="{cy - w * .32:.1f}" r="{w * .16:.1f}" fill="{p.g(gem)}" stroke="{INK}" stroke-width="2.4"/>'
            + hi(cx - w * .5, cy - w * .2, w * .15, w * .06, .6, 0))


def b_ret(f, cast=False):
    """Ret Raja：沙王。胖胖的沙色大妖精，王冠、沙子披风、手里权杖，吼的时候张大嘴。"""
    p = Pen()
    a = ph(f)
    cx = 108
    bob = 0 if cast else -abs(math.sin(a)) * 5
    skin = '#d9a35a'
    s = shadow(cx, BG + 2, 64)
    # 披风（身后飘）
    sw = math.sin(a) * 8
    s += (f'<path d="M{cx - 30} {78 + bob:.1f} Q{cx - 80 - sw:.1f} {120} {cx - 70 - sw:.1f} {BG - 6} Q{cx - 30} {BG + 4} {cx + 10} {BG - 10} L{cx + 30} {84 + bob:.1f}Z" fill="{p.g("#a3324f")}" stroke="{INK}" stroke-width="5"/>'
          f'<path d="M{cx - 70 - sw:.1f} {BG - 8} Q{cx - 30} {BG} {cx + 6} {BG - 14}" stroke="#FFC93C" stroke-width="5" fill="none"/>')
    # 腿
    for side in (-1, 1):
        k = 0 if cast else math.sin(a) * side
        s += leg(p, cx + side * 22, BG - 40 + bob, k * .4, 32, shade(skin, -.2) if side < 0 else shade(skin, -.08), '#5a3418', 15)
    # 身体（大肚子 + 金腰带 + 沙纹）
    by = 130 + bob
    s += (f'<path d="M{cx - 58} {by - 30:.1f} Q{cx - 72} {by + 40:.1f} {cx - 30} {by + 58:.1f} L{cx + 34} {by + 58:.1f} Q{cx + 76} {by + 40:.1f} {cx + 58} {by - 30:.1f} Q{cx} {by - 66:.1f} {cx - 58} {by - 30:.1f}Z" fill="{p.g(skin)}" stroke="{INK}" stroke-width="6"/>'
          f'<path d="M{cx - 64} {by + 20:.1f} Q{cx} {by + 40:.1f} {cx + 66} {by + 20:.1f}" stroke="{INK}" stroke-width="14" fill="none"/>'
          f'<path d="M{cx - 64} {by + 20:.1f} Q{cx} {by + 40:.1f} {cx + 66} {by + 20:.1f}" stroke="{p.g("#FFC93C", 1)}" stroke-width="8" fill="none"/>'
          f'<circle cx="{cx + 2}" cy="{by + 30:.1f}" r="10" fill="{p.g("#E84A7F")}" stroke="{INK}" stroke-width="3"/>'
          + ''.join(ln([(cx - 40 + i * 22, by - 10 + i % 2 * 6), (cx - 30 + i * 22, by - 4)], drk(skin, .35), 2.4) for i in range(4))
          + hi(cx - 34, by - 26, 16, 8, .35)
          + rim(f'M{cx + 58} {by - 10:.1f} Q{cx + 64} {by + 20:.1f} {cx + 46} {by + 44:.1f}', '#ffe2a8', 3.5))
    # 头
    hy = 66 + bob
    s += (f'<ellipse cx="{cx + 6}" cy="{hy:.1f}" rx="44" ry="38" fill="{p.g(skin)}" stroke="{INK}" stroke-width="6"/>'
          f'<path d="M{cx - 34} {hy - 6:.1f} L{cx - 62} {hy - 22:.1f} L{cx - 38} {hy + 14:.1f}Z" fill="{p.g(skin)}" stroke="{INK}" stroke-width="4.5"/>'
          + hi(cx - 14, hy - 20, 14, 7, .4))
    look = 1
    s += eye2(cx + 2, hy - 4, 10, look) + eye2(cx + 28, hy - 4, 10, look)
    s += ln([(cx - 10, hy - 20), (cx + 12, hy - 14)], INK, 5) + ln([(cx + 40, hy - 20), (cx + 18, hy - 14)], INK, 5)
    # 小胡子
    s += f'<path d="M{cx + 2} {hy + 14:.1f} Q{cx + 16} {hy + 6:.1f} {cx + 30} {hy + 14:.1f} Q{cx + 42} {hy + 10:.1f} {cx + 48} {hy + 2:.1f}" stroke="{INK}" stroke-width="7" fill="none" stroke-linecap="round"/>'
    s += f'<path d="M{cx + 2} {hy + 14:.1f} Q{cx + 16} {hy + 6:.1f} {cx + 30} {hy + 14:.1f} Q{cx + 42} {hy + 10:.1f} {cx + 48} {hy + 2:.1f}" stroke="#5a3418" stroke-width="3.5" fill="none" stroke-linecap="round"/>'
    if cast:  # 大吼
        s += f'<ellipse cx="{cx + 22}" cy="{hy + 26:.1f}" rx="14" ry="12" fill="#5a1d2e" stroke="{INK}" stroke-width="4"/><path d="M{cx + 12} {hy + 18:.1f} l4 6 l4 -6 l4 6 l4 -6" fill="#fff" stroke="{INK}" stroke-width="1.6"/>'
        for k in range(3):
            s += f'<path d="M{cx + 52 + k * 12} {hy + 6 - k * 6:.1f} q10 20 0 40" stroke="#FFC93C" stroke-width="4" fill="none" stroke-linecap="round" opacity="{.9 - k * .25:.2f}"/>'
    else:
        s += f'<path d="M{cx + 12} {hy + 26:.1f} Q{cx + 22} {hy + 20:.1f} {cx + 32} {hy + 26:.1f}" stroke="{INK}" stroke-width="4" fill="none" stroke-linecap="round"/>'
    s += crown(p, cx + 6, hy - 32, 30)
    # 后臂 + 前臂拿权杖
    ang = 2.45 if cast else 1.0 + math.sin(a) * .2
    arm_s, (hx, hy2) = arm(p, cx + 46, by - 28, ang, 46, skin, skin, 15, bend=-.6 if not cast else -.15)
    tx, ty = hx + (10 if not cast else 6), hy2 - (44 if not cast else 40)
    staff = (stroke2(f'M{hx - 8:.1f} {hy2 + 34:.1f} L{tx:.1f} {ty:.1f}', '#8a5a2b', 6, 11)
             + f'<circle cx="{tx:.1f}" cy="{ty - 8:.1f}" r="14" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="4"/>'
             + f'<circle cx="{tx:.1f}" cy="{ty - 8:.1f}" r="6" fill="{p.g("#8FE3FF")}" stroke="{INK}" stroke-width="2"/>')
    if cast:
        staff += f'<circle cx="{tx:.1f}" cy="{ty - 8:.1f}" r="30" fill="{p.r("#FFC93C", .7)}"/>'
    s += staff + arm_s
    # 飘沙
    for k in range(5):
        t = a + k * 1.2
        s += f'<circle cx="{cx - 60 + k * 26 + math.sin(t) * 6:.1f}" cy="{BG - 6 - (k % 3) * 8}" r="{3 + k % 2}" fill="#e8c98f" stroke="{INK}" stroke-width="1"/>'
    return s, p.out()


def b_pathar(f, cast=False):
    """Pathar Dhol：背着大石鼓的石头巨人，跺脚让全场小怪加速。"""
    p = Pen()
    a = ph(f)
    cx = 106
    rock = '#8f8a95'
    bob = 6 if cast else -abs(math.sin(a)) * 6
    s = shadow(cx, BG + 2, 70)
    # 背后的大鼓
    dx, dy = cx - 40, 92 + bob
    s += (f'<rect x="{dx - 46}" y="{dy - 40:.1f}" width="92" height="80" rx="30" fill="{p.g("#a3324f")}" stroke="{INK}" stroke-width="5"/>'
          f'<ellipse cx="{dx - 44}" cy="{dy:.1f}" rx="14" ry="40" fill="{p.g("#f5e6c8")}" stroke="{INK}" stroke-width="5"/>'
          + ''.join(f'<path d="M{dx - 30 + i * 14} {dy - 36:.1f} L{dx - 22 + i * 14} {dy + 36:.1f}" stroke="#FFC93C" stroke-width="3"/>' for i in range(6)))
    # 腿
    sw = 0 if cast else math.sin(a)
    for side in (-1, 1):
        k = sw * side
        x = cx + side * 30 + k * 8
        lift = -k * 8 if k > 0 else 0
        s += f'<rect x="{x - 18:.1f}" y="{BG - 46 + lift + bob * .3:.1f}" width="36" height="46" rx="10" fill="{p.g(rock if side > 0 else shade(rock, -.15))}" stroke="{INK}" stroke-width="5"/>'
    # 身体：三块石头叠起来
    by = 132 + bob
    s += (f'<path d="M{cx - 56} {by + 30:.1f} Q{cx - 70} {by - 40:.1f} {cx - 30} {by - 70:.1f} L{cx + 40} {by - 72:.1f} Q{cx + 76} {by - 40:.1f} {cx + 62} {by + 30:.1f} Q{cx} {by + 50:.1f} {cx - 56} {by + 30:.1f}Z" fill="{p.g(rock)}" stroke="{INK}" stroke-width="6"/>'
          + ln([(cx - 40, by - 10), (cx - 20, by - 24), (cx - 26, by - 44)], drk(rock, .5), 3)
          + ln([(cx + 46, by + 4), (cx + 30, by + 18)], drk(rock, .5), 3)
          + f'<path d="M{cx - 30} {by - 70:.1f} Q{cx} {by - 92:.1f} {cx + 40} {by - 72:.1f} Q{cx + 10} {by - 60:.1f} {cx - 30} {by - 70:.1f}Z" fill="#6fae4a" stroke="{INK}" stroke-width="3.5"/>'
          + hi(cx - 34, by - 46, 18, 9, .35)
          + rim(f'M{cx + 62} {by - 30:.1f} Q{cx + 68} {by:.1f} {cx + 52} {by + 26:.1f}', '#ffe2a8', 3.5))
    # 脸
    fy = by - 38
    glow = '#ff8a3d' if cast else '#FFC93C'
    s += (f'<rect x="{cx - 4}" y="{fy - 10:.1f}" width="56" height="22" rx="11" fill="{drk(rock, .65)}"/>'
          f'<circle cx="{cx + 10}" cy="{fy + 1:.1f}" r="7" fill="{glow}"/><circle cx="{cx + 38}" cy="{fy + 1:.1f}" r="7" fill="{glow}"/>'
          f'<circle cx="{cx + 10}" cy="{fy + 1:.1f}" r="14" fill="{p.r(glow, .6)}"/><circle cx="{cx + 38}" cy="{fy + 1:.1f}" r="14" fill="{p.r(glow, .6)}"/>'
          f'<path d="M{cx} {fy - 16:.1f} l20 6 M{cx + 50} {fy - 16:.1f} l-18 6" stroke="{INK}" stroke-width="5" stroke-linecap="round"/>'
          f'<path d="M{cx + 10} {fy + 26:.1f} q14 {-10 if not cast else 8} 28 0" stroke="{INK}" stroke-width="5" fill="none" stroke-linecap="round"/>')
    # 手臂：大石拳，施法时高举砸地
    for side in (-1, 1):
        if cast:
            ang = -2.6 if side > 0 else 2.8
        else:
            ang = (1.0 if side > 0 else -0.7) + sw * side * .3
        ax, ay = (cx + 56, by - 50) if side > 0 else (cx - 50, by - 48)
        ex, ey = ax + math.sin(ang) * 36, ay + math.cos(ang) * 36
        col = rock if side > 0 else shade(rock, -.18)
        s += stroke2(f'M{ax} {ay:.1f} L{ex:.1f} {ey:.1f}', col, 22, 30)
        s += f'<circle cx="{ex:.1f}" cy="{ey:.1f}" r="20" fill="{p.g(col)}" stroke="{INK}" stroke-width="5"/>'
    if cast:  # 跺脚冲击波
        s += f'<ellipse cx="{cx}" cy="{BG}" rx="96" ry="14" fill="none" stroke="#FFC93C" stroke-width="5" opacity=".85"/>'
        s += ''.join(f'<path d="M{cx + dx} {BG - 4} l{dx * .2:.1f} -18" stroke="#c9b48a" stroke-width="5" stroke-linecap="round"/>' for dx in (-80, -50, 50, 80))
    return s, p.out()


def b_aandhi(f, cast=False):
    """Aandhi：沙暴战车。大轮子战车上站着戴头盔的军阀小妖精，车后卷着沙暴。大 Boss，图块 260。"""
    p = Pen()
    a = ph(f)
    W = 260
    gy = 244
    cx = 130
    s = shadow(cx, gy + 2, 100, .28)
    # 沙暴漩涡（车后）
    for k in range(5):
        t = a + k * .8
        r = 40 + k * 10
        s += f'<path d="M{cx - 60 - k * 8:.1f} {gy - 20 - k * 22:.1f} q{-r * .6:.1f} {-r * .3:.1f} {-r * .2:.1f} {-r * .7:.1f}" stroke="{["#e8c98f", "#d9b475", "#c9a46a", "#e3b56a", "#f0cf8a"][k]}" stroke-width="{12 - k:.0f}" fill="none" stroke-linecap="round" opacity="{.9 - k * .12:.2f}" transform="rotate({math.degrees(t) * .2:.1f} {cx - 60} {gy - 60})"/>'
    if cast:
        for k in range(8):
            t = k * .8 + f
            s += f'<circle cx="{cx - 20 + math.cos(t) * 110:.1f}" cy="{gy - 90 + math.sin(t) * 60:.1f}" r="{6 + k % 3 * 3}" fill="#e3b56a" stroke="{INK}" stroke-width="1.6" opacity=".9"/>'
    # 车身
    cy = gy - 70
    s += (f'<path d="M{cx - 90} {cy - 10} L{cx + 70} {cy - 18} Q{cx + 110} {cy - 14} {cx + 108} {cy + 20} L{cx - 92} {cy + 26}Z" fill="{p.g("#8a5a2b")}" stroke="{INK}" stroke-width="6" stroke-linejoin="round"/>'
          f'<path d="M{cx - 86} {cy + 2} L{cx + 100} {cy - 4}" stroke="#FFC93C" stroke-width="5"/>'
          + ''.join(f'<circle cx="{cx - 70 + i * 32}" cy="{cy + 12 - i * 1.2:.1f}" r="5" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="2"/>' for i in range(6))
          + f'<path d="M{cx + 104} {cy - 6} L{cx + 128} {cy + 4} L{cx + 104} {cy + 14}Z" fill="{p.g("#c9d6e8")}" stroke="{INK}" stroke-width="4"/>'  # 车头尖刺
          + hi(cx - 50, cy - 4, 30, 4, .35, 0))
    # 轮子（转）
    for wx in (cx - 60, cx + 60):
        s += f'<circle cx="{wx}" cy="{gy - 32}" r="32" fill="{p.g("#6b3f1f")}" stroke="{INK}" stroke-width="6"/><circle cx="{wx}" cy="{gy - 32}" r="10" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="3"/>'
        for k in range(6):
            t = k * math.pi / 3 + a / 3
            s += ln([(wx + math.cos(t) * 11, gy - 32 + math.sin(t) * 11), (wx + math.cos(t) * 28, gy - 32 + math.sin(t) * 28)], '#c99a5b', 4)
        for k in range(8):
            t = k * math.pi / 4 + a / 3
            s += f'<path d="M{wx + math.cos(t) * 30:.1f} {gy - 32 + math.sin(t) * 30:.1f} L{wx + math.cos(t + .12) * 40:.1f} {gy - 32 + math.sin(t + .12) * 40:.1f} L{wx + math.cos(t + .24) * 30:.1f} {gy - 32 + math.sin(t + .24) * 30:.1f}Z" fill="#c9d6e8" stroke="{INK}" stroke-width="2"/>'
    # 车上的军阀
    gx, gyy = cx + 10, cy - 20
    bob = -abs(math.sin(a)) * 3
    s += torso(p, gx, gyy - 26 + bob, 56, 46, '#7B4FC9', '#FFC93C')
    # 肩甲
    s += f'<ellipse cx="{gx - 26}" cy="{gyy - 46 + bob:.1f}" rx="16" ry="10" fill="{p.g("#c9d6e8")}" stroke="{INK}" stroke-width="4"/><ellipse cx="{gx + 28}" cy="{gyy - 46 + bob:.1f}" rx="16" ry="10" fill="{p.g("#c9d6e8")}" stroke="{INK}" stroke-width="4"/>'
    hy = gyy - 76 + bob
    s += gob_head(p, gx + 4, hy, 28, '#e0a85a', 'angry', True, 1, True)
    # 头盔 + 长缨
    s += (f'<path d="M{gx - 26} {hy - 6:.1f} Q{gx - 24} {hy - 42:.1f} {gx + 4} {hy - 42:.1f} Q{gx + 34} {hy - 42:.1f} {gx + 34} {hy - 6:.1f}Z" fill="{p.g("#c9d6e8")}" stroke="{INK}" stroke-width="5"/>'
          f'<path d="M{gx + 4} {hy - 42:.1f} q-30 {-16 - math.sin(a) * 6:.1f} -52 {4 + math.sin(a) * 8:.1f}" stroke="{INK}" stroke-width="12" fill="none" stroke-linecap="round"/>'
          f'<path d="M{gx + 4} {hy - 42:.1f} q-30 {-16 - math.sin(a) * 6:.1f} -52 {4 + math.sin(a) * 8:.1f}" stroke="#F2542D" stroke-width="7" fill="none" stroke-linecap="round"/>'
          + hi(gx - 10, hy - 30, 10, 4, .6))
    # 手：挥舞弯刀（施法时举起号角吹沙暴）
    if cast:
        arm_s, (hx, hy2) = arm(p, gx + 30, gyy - 46 + bob, 2.4, 40, '#e0a85a', '#e0a85a', 12, bend=-.2)
        s += arm_s + f'<path d="M{hx:.1f} {hy2:.1f} q10 -20 34 -16 l2 16 q-20 -4 -32 8Z" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="4"/>'
    else:
        ang = 1.6 + math.sin(a) * .5
        arm_s, (hx, hy2) = arm(p, gx + 26, gyy - 46 + bob, ang, 40, '#e0a85a', '#e0a85a', 12, bend=-1.2)
        s += f'<path d="M{hx:.1f} {hy2:.1f} q10 -30 40 -40 q-14 22 -34 44Z" fill="{p.g("#dfe7f2")}" stroke="{INK}" stroke-width="4"/>' + arm_s
    return s, p.out(), W


def b_kohra(f, cast=False):
    """Kohra：雾术师。飘在半空的兜帽法师，长袍下摆化成雾，手持雾球法杖，两只发光的眼。施法 = 瞬移 + 放雾。"""
    p = Pen()
    a = ph(f)
    cx = 110
    float_y = math.sin(a) * 6
    robe = '#3d4f7a'
    s = shadow(cx, BG + 2, 50, .18)
    # 雾气下摆
    for k in range(6):
        t = a + k * 1.1
        s += f'<circle cx="{cx - 40 + k * 16 + math.sin(t) * 5:.1f}" cy="{BG - 20 - (k % 2) * 8 + math.cos(t) * 3:.1f}" r="{20 + (k % 3) * 5}" fill="#dfe7f2" opacity="{.5 + (k % 2) * .15:.2f}"/>'
    by = 120 + float_y
    # 长袍
    s += (f'<path d="M{cx - 30} {by - 50:.1f} Q{cx - 64} {by + 20:.1f} {cx - 54} {by + 66:.1f} Q{cx - 30} {by + 50:.1f} {cx - 14} {by + 70:.1f} Q{cx} {by + 52:.1f} {cx + 16} {by + 72:.1f} Q{cx + 32} {by + 50:.1f} {cx + 56} {by + 64:.1f} Q{cx + 64} {by + 20:.1f} {cx + 30} {by - 50:.1f}Z" fill="{p.g(robe)}" stroke="{INK}" stroke-width="6"/>'
          f'<path d="M{cx - 4} {by - 40:.1f} L{cx - 4} {by + 54:.1f}" stroke="#8FE3FF" stroke-width="4" opacity=".7"/>'
          + ''.join(f'<circle cx="{cx - 4}" cy="{by - 26 + k * 22:.1f}" r="5" fill="{p.g("#8FE3FF")}" stroke="{INK}" stroke-width="2"/>' for k in range(4))
          + hi(cx - 30, by - 10, 6, 22, .3, 10))
    # 兜帽
    hy = by - 66
    s += (f'<path d="M{cx - 40} {hy + 24:.1f} Q{cx - 46} {hy - 34:.1f} {cx + 6} {hy - 44:.1f} Q{cx + 30} {hy - 40:.1f} {cx + 44} {hy - 10:.1f} Q{cx + 46} {hy + 26:.1f} {cx + 30} {hy + 34:.1f} Q{cx - 10} {hy + 40:.1f} {cx - 40} {hy + 24:.1f}Z" fill="{p.g(robe)}" stroke="{INK}" stroke-width="6"/>'
          f'<path d="M{cx + 6} {hy - 44:.1f} Q{cx - 20} {hy - 60:.1f} {cx - 34} {hy - 44:.1f}" stroke="{INK}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M{cx + 6} {hy - 44:.1f} Q{cx - 20} {hy - 60:.1f} {cx - 34} {hy - 44:.1f}" stroke="{robe}" stroke-width="5" fill="none" stroke-linecap="round"/>'
          f'<path d="M{cx - 22} {hy + 22:.1f} Q{cx - 24} {hy - 18:.1f} {cx + 8} {hy - 22:.1f} Q{cx + 32} {hy - 18:.1f} {cx + 32} {hy + 22:.1f}Z" fill="#14122a"/>')
    eye = '#bff6ff' if not cast else '#ffffff'
    for ex in (cx, cx + 20):
        s += f'<circle cx="{ex}" cy="{hy + 2:.1f}" r="16" fill="{p.r("#8FE3FF", .55)}"/><ellipse cx="{ex}" cy="{hy + 2:.1f}" rx="6" ry="4" fill="{eye}"/>'
    s += f'<path d="M{cx - 6} {hy - 8:.1f} l12 4 M{cx + 26} {hy - 8:.1f} l-12 4" stroke="#8FE3FF" stroke-width="3" stroke-linecap="round"/>'
    # 法杖 + 雾球
    if cast:
        ang = 2.5
    else:
        ang = 1.1 + math.sin(a) * .15
    arm_s, (hx, hy2) = arm(p, cx + 34, by - 36, ang, 44, robe, '#8fa0c0', 13, bend=-.3)
    tx, ty = (hx + 8, hy2 - 30) if cast else (hx + 12, hy2 - 52)
    s += stroke2(f'M{hx - 8:.1f} {hy2 + 40:.1f} L{tx:.1f} {ty:.1f}', '#5a4a3a', 5, 10)
    s += f'<circle cx="{tx:.1f}" cy="{ty - 12:.1f}" r="{34 if cast else 24}" fill="{p.r("#bfe8ff", .8)}"/><circle cx="{tx:.1f}" cy="{ty - 12:.1f}" r="13" fill="{p.g("#dff6ff")}" stroke="{INK}" stroke-width="4"/>'
    s += f'<path d="M{tx - 7:.1f} {ty - 14:.1f} q7 -6 14 0 q-7 8 -14 0" stroke="#8FE3FF" stroke-width="2" fill="none"/>'
    s += arm_s
    if cast:  # 瞬移的残影
        s += f'<g opacity=".3"><path d="M{cx - 90} {by - 40:.1f} Q{cx - 110} {by + 30:.1f} {cx - 96} {by + 64:.1f} L{cx - 50} {by + 64:.1f} Q{cx - 44} {by:.1f} {cx - 64} {by - 40:.1f}Z" fill="#8FE3FF"/></g>'
        for k in range(4):
            s += f'<path d="M{cx - 70 + k * 6} {by - 30 + k * 26:.1f} l-26 0" stroke="#8FE3FF" stroke-width="4" stroke-linecap="round" opacity=".7"/>'
    return s, p.out()


def b_garaj(f, cast=False):
    """Garaj：雷鸣石像。深色石头身体布满发蓝光的裂纹，头顶一朵小雷云；施法时双臂举起召雷。"""
    p = Pen()
    a = ph(f)
    cx = 108
    stone = '#5a5f7a'
    bob = -abs(math.sin(a)) * 5 if not cast else 0
    s = shadow(cx, BG + 2, 66)
    sw = 0 if cast else math.sin(a)
    for side in (-1, 1):
        x = cx + side * 28 + sw * side * 8
        lift = -sw * side * 8 if sw * side > 0 else 0
        s += f'<path d="M{x - 18:.1f} {BG - 2} L{x - 14:.1f} {BG - 44 + lift:.1f} L{x + 14:.1f} {BG - 44 + lift:.1f} L{x + 20:.1f} {BG - 2}Z" fill="{p.g(stone if side > 0 else shade(stone, -.15))}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
    by = 152 + bob
    # 身体：倒梯形石块
    s += (f'<path d="M{cx - 66} {by - 62:.1f} L{cx + 66} {by - 62:.1f} L{cx + 46} {by + 40:.1f} L{cx - 46} {by + 40:.1f}Z" fill="{p.g(stone)}" stroke="{INK}" stroke-width="6" stroke-linejoin="round"/>'
          + ''.join(f'<path d="M{x0} {by + y0:.1f} l{dx} {dy} l{dx2} {dy2}" stroke="#8FE3FF" stroke-width="3.5" fill="none" stroke-linejoin="round"/>' for x0, y0, dx, dy, dx2, dy2 in [(cx - 40, -40, 14, 18, -6, 14), (cx + 30, -30, -10, 22, 10, 14), (cx - 6, 10, 8, 14, -10, 10)])
          + f'<circle cx="{cx}" cy="{by - 14:.1f}" r="16" fill="{p.r("#8FE3FF", .8)}"/><path d="M{cx - 4} {by - 26:.1f} L{cx + 6} {by - 16:.1f} L{cx - 2} {by - 12:.1f} L{cx + 6} {by:.1f}" stroke="#FFF27A" stroke-width="4" fill="none" stroke-linejoin="round"/>'
          + hi(cx - 40, by - 44, 18, 8, .3, -10)
          + rim(f'M{cx + 60} {by - 50:.1f} L{cx + 44} {by + 30:.1f}', '#bfe8ff', 3))
    # 头：方石块 + 雷云
    hy = by - 84
    s += (f'<rect x="{cx - 32}" y="{hy - 28:.1f}" width="66" height="58" rx="12" fill="{p.g(shade(stone, .05))}" stroke="{INK}" stroke-width="6"/>'
          f'<rect x="{cx - 18}" y="{hy - 6:.1f}" width="48" height="14" rx="7" fill="#1d1a2e"/>'
          f'<circle cx="{cx - 4}" cy="{hy + 1:.1f}" r="5" fill="#bff6ff"/><circle cx="{cx + 18}" cy="{hy + 1:.1f}" r="5" fill="#bff6ff"/>'
          f'<circle cx="{cx - 4}" cy="{hy + 1:.1f}" r="12" fill="{p.r("#8FE3FF", .6)}"/><circle cx="{cx + 18}" cy="{hy + 1:.1f}" r="12" fill="{p.r("#8FE3FF", .6)}"/>'
          f'<path d="M{cx - 16} {hy - 14:.1f} l14 6 M{cx + 30} {hy - 14:.1f} l-14 6" stroke="{INK}" stroke-width="5" stroke-linecap="round"/>'
          f'<path d="M{cx - 6} {hy + 20:.1f} h26" stroke="{INK}" stroke-width="5" stroke-linecap="round"/>')
    cyy = hy - 46 + math.sin(a) * 3
    s += ''.join(f'<circle cx="{cx + dx}" cy="{cyy + dy:.1f}" r="{r}" fill="{p.g("#7a84a3")}" stroke="{INK}" stroke-width="4"/>' for dx, dy, r in [(-20, 6, 13), (0, -2, 17), (20, 6, 12)])
    s += f'<path d="M{cx - 34} {cyy + 10:.1f} L{cx + 34} {cyy + 10:.1f}" stroke="#7a84a3" stroke-width="10"/>'
    for k in range(3):
        y0 = cyy + 18
        s += f'<path d="M{cx - 16 + k * 16} {y0:.1f} l3 {6 + (f + k) % 3 * 2}" stroke="#8FE3FF" stroke-width="2.6" stroke-linecap="round"/>'
    # 手臂
    for side in (-1, 1):
        if cast:
            ang = 2.7 if side > 0 else -2.7
        else:
            ang = (.5 if side > 0 else -.5) + sw * side * .25
        ax = cx + side * 64
        ay = by - 52
        ex, ey = ax + math.sin(ang) * 46, ay + math.cos(ang) * 46
        col = stone if side > 0 else shade(stone, -.18)
        s += stroke2(f'M{ax} {ay:.1f} L{ex:.1f} {ey:.1f}', col, 20, 28)
        s += f'<rect x="{ex - 17:.1f}" y="{ey - 15:.1f}" width="34" height="30" rx="9" fill="{p.g(col)}" stroke="{INK}" stroke-width="5"/>'
        if cast:
            s += f'<path d="M{ex:.1f} {ey - 18:.1f} l-8 -18 l10 2 l-6 -18" stroke="#FFF27A" stroke-width="5" fill="none" stroke-linejoin="round"/>'
    if cast:
        s += f'<circle cx="{cx}" cy="{cyy:.1f}" r="58" fill="{p.r("#bfe8ff", .5)}"/>'
    return s, p.out()


def b_ghanghor(f, cast=False):
    """Ghanghor：最终 Boss。巨大的暴风云巨人：云做的身体和手臂、闪电王冠、雨从下摆落下、中间一颗发光的心。图块 280。"""
    p = Pen()
    a = ph(f)
    W = 280
    gy = 266
    cx = 140
    s = shadow(cx, gy, 90, .28)
    fl = math.sin(a) * 6
    cloud = '#4a4f7a'
    by = 150 + fl
    # 雨
    for k in range(14):
        x = cx - 90 + k * 14
        y0 = by + 60 + ((k * 7 + f * 9) % 24)
        s += f'<path d="M{x} {y0:.1f} l-4 16" stroke="#8FE3FF" stroke-width="2.6" stroke-linecap="round" opacity=".75"/>'
    # 云手臂
    for side in (-1, 1):
        if cast:
            ax, ay = cx + side * 96, by - 96
        else:
            ax, ay = cx + side * 104, by + 6 + math.sin(a + side) * 10
        s += ''.join(f'<circle cx="{cx + side * 50 + (ax - cx - side * 50) * t:.1f}" cy="{by - 30 + (ay - by + 30) * t:.1f}" r="{22 - t * 4:.1f}" fill="{p.g(shade(cloud, -.1 if side < 0 else 0))}" stroke="{INK}" stroke-width="5"/>' for t in (0, .35, .7))
        s += f'<circle cx="{ax:.1f}" cy="{ay:.1f}" r="24" fill="{p.g(cloud)}" stroke="{INK}" stroke-width="5"/>'
        if cast:
            s += f'<path d="M{ax:.1f} {ay - 22:.1f} l-10 -22 l12 4 l-8 -24" stroke="#FFF27A" stroke-width="6" fill="none" stroke-linejoin="round"/>'
            s += f'<circle cx="{ax:.1f}" cy="{ay - 40:.1f}" r="26" fill="{p.r("#FFF27A", .55)}"/>'
    # 云身体（一圈圆）
    blobs = [(-60, 20, 40), (60, 20, 40), (-36, -30, 46), (36, -30, 46), (0, -56, 50), (0, 30, 54), (-74, -18, 30), (74, -18, 30)]
    for dx, dy, r in blobs:
        s += f'<circle cx="{cx + dx}" cy="{by + dy:.1f}" r="{r}" fill="{p.g(cloud)}" stroke="{INK}" stroke-width="6"/>'
    for dx, dy, r in blobs:  # 盖住内部描边
        s += f'<circle cx="{cx + dx}" cy="{by + dy:.1f}" r="{r - 5}" fill="{p.g(cloud)}"/>'
    s += hi(cx - 50, by - 70, 26, 10, .25, -15)
    # 发光的心
    s += f'<circle cx="{cx}" cy="{by + 26:.1f}" r="{30 if cast else 22}" fill="{p.r("#FFF27A", .8)}"/>'
    s += f'<path d="M{cx - 8} {by + 10:.1f} L{cx + 6} {by + 24:.1f} L{cx - 4} {by + 28:.1f} L{cx + 8} {by + 44:.1f}" stroke="#FFF27A" stroke-width="5" fill="none" stroke-linejoin="round"/>'
    # 脸
    fy = by - 40
    for ex in (cx - 22, cx + 22):
        s += f'<ellipse cx="{ex}" cy="{fy:.1f}" rx="13" ry="10" fill="#fffbe0" stroke="{INK}" stroke-width="3.5"/><circle cx="{ex + 3}" cy="{fy + 1:.1f}" r="5" fill="{INK}"/>'
        s += f'<circle cx="{ex}" cy="{fy:.1f}" r="22" fill="{p.r("#FFF27A", .35)}"/>'
    s += f'<path d="M{cx - 40} {fy - 20:.1f} l26 10 M{cx + 40} {fy - 20:.1f} l-26 10" stroke="{INK}" stroke-width="7" stroke-linecap="round"/>'
    if cast:
        s += f'<ellipse cx="{cx}" cy="{fy + 30:.1f}" rx="20" ry="14" fill="#1d1a2e" stroke="{INK}" stroke-width="4"/>'
    else:
        s += f'<path d="M{cx - 20} {fy + 30:.1f} Q{cx} {fy + 18:.1f} {cx + 20} {fy + 30:.1f}" stroke="{INK}" stroke-width="6" fill="none" stroke-linecap="round"/>'
    # 闪电王冠
    ky = by - 100
    for k in range(5):
        x = cx - 40 + k * 20
        h = 30 + (k == 2) * 16 + (k in (1, 3)) * 6
        s += f'<path d="M{x - 7} {ky + 8:.1f} L{x + 3} {ky - h * .5:.1f} L{x - 3} {ky - h * .5:.1f} L{x + 7} {ky - h:.1f} L{x + 2} {ky - h * .45:.1f} L{x + 8} {ky - h * .45:.1f} L{x + 2} {ky + 8:.1f}Z" fill="{p.g("#FFF27A")}" stroke="{INK}" stroke-width="3.4" stroke-linejoin="round"/>'
    s += f'<rect x="{cx - 50}" y="{ky + 4:.1f}" width="100" height="14" rx="7" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="4"/>'
    s += f'<circle cx="{cx}" cy="{ky + 11:.1f}" r="6" fill="{p.g("#8FE3FF")}" stroke="{INK}" stroke-width="2"/>'
    return s, p.out(), W


# ═══════════════════════════════════════════════ Bagh：害虫（朝左画，从右往左爬）
# 图块 104×104，脚底 y≈92；Boss 220（大 Boss 260，最终 280），脚底离底 14px。
BM = 104
BGR = 92


def ileg(x, y, ang, l1, l2, knee=.9, col=INK, w=3.4):
    """虫腿：两节，ang 是向下偏的角度（0 = 竖直向下，正 = 往右）。"""
    kx, ky = x + math.sin(ang) * l1 * .3 - knee * 4, y + l1 * .55
    fx, fy = x + math.sin(ang) * (l1 + l2) * .6, y + l1 * .55 + l2 * .75
    return ln([(x, y), (kx, ky), (fx, fy)], col, w)


def legs6(cx, y, span, a, l1=10, l2=10, col=INK, w=3.4, near=True):
    """三对腿，三脚架步态：0、2 号和 1 号交替。"""
    s = ''
    for i in range(3):
        x = cx - span / 2 + i * span / 2
        k = math.sin(a + (i % 2) * math.pi) * .55
        s += ileg(x, y, k, l1, l2, col=col if near else drk(col, .2), w=w)
    return s


def antenna(x, y, ang, length, a, col=INK, tip=None, curl=6):
    wob = math.sin(a) * .12
    ex, ey = x + math.cos(ang + wob) * length, y + math.sin(ang + wob) * length
    mx, my = x + math.cos(ang + wob) * length * .5 - curl, y + math.sin(ang + wob) * length * .5 - curl * .6
    s = f'<path d="M{x:.1f} {y:.1f} Q{mx:.1f} {my:.1f} {ex:.1f} {ey:.1f}" stroke="{col}" stroke-width="3" fill="none" stroke-linecap="round"/>'
    if tip:
        s += f'<circle cx="{ex:.1f}" cy="{ey:.1f}" r="3.4" fill="{tip}" stroke="{INK}" stroke-width="1.8"/>'
    return s


def bug_eyes(x, y, r, mood='angry', look=-1, gap=None):
    gap = gap if gap is not None else r * 1.9
    s = eye2(x, y, r, look) + eye2(x + gap, y, r, look)
    if mood == 'angry':
        s += ln([(x - r, y - r * 1.4), (x + r * .9, y - r * .9)], INK, 2.6) + ln([(x + gap + r, y - r * 1.4), (x + gap - r * .9, y - r * .9)], INK, 2.6)
    elif mood == 'sly':
        s += ln([(x - r, y - r * 1.1), (x + r, y - r * 1.3)], INK, 2.4) + ln([(x + gap - r, y - r * 1.3), (x + gap + r, y - r * 1.1)], INK, 2.4)
    return s


def x_beetle(f):
    """甲虫：圆圆的亮紫硬壳，中缝 + 斑点，小颚。"""
    p = Pen()
    a = ph(f)
    bob = -abs(math.sin(a)) * 2
    cx = 56
    shell = '#6b45b0'
    s = shadow(cx, BGR + 1, 30)
    s += legs6(cx - 2, 68 + bob, 34, a + .4, col=drk(INK, 0), near=False)
    s += f'<ellipse cx="{cx + 4}" cy="{58 + bob:.1f}" rx="32" ry="24" fill="{p.g(shell)}" stroke="{INK}" stroke-width="4"/>'
    s += f'<path d="M{cx + 4} {35 + bob:.1f} L{cx + 4} {81 + bob:.1f}" stroke="{drk(shell, .5)}" stroke-width="2.6"/>'
    s += ''.join(f'<circle cx="{cx + dx}" cy="{58 + dy + bob:.1f}" r="{r}" fill="{lit(shell, .5)}" opacity=".55"/>' for dx, dy, r in [(-12, -8, 4), (16, -10, 3.5), (-8, 8, 3), (20, 6, 4)])
    s += hi(cx - 10, 44 + bob, 12, 5, .5) + rim(f'M{cx + 30} {58 + bob:.1f} Q{cx + 30} {72 + bob:.1f} {cx + 18} {80 + bob:.1f}', '#d0b8ff')
    s += legs6(cx + 2, 72 + bob, 30, a)
    # 头
    hx, hy = cx - 30, 60 + bob
    s += f'<ellipse cx="{hx}" cy="{hy:.1f}" rx="15" ry="13" fill="{p.g("#3a2560")}" stroke="{INK}" stroke-width="4"/>'
    s += f'<path d="M{hx - 12} {hy + 6:.1f} q-8 2 -10 -4 M{hx - 10} {hy + 10:.1f} q-8 6 -12 2" stroke="{INK}" stroke-width="3.4" fill="none" stroke-linecap="round"/>'
    s += bug_eyes(hx - 7, hy - 2, 4.4, 'angry', -1, 9)
    s += antenna(hx - 2, hy - 12, -2.2, 18, a) + antenna(hx + 6, hy - 12, -1.8, 16, a + 1)
    return s, p.out()


def x_locust(f):
    """蝗虫：细长黄绿身体、折起的翅膀带脉纹、粗后腿，跑得快（一蹦一蹦）。"""
    p = Pen()
    a = ph(f)
    bob = -abs(math.sin(a)) * 5
    cx = 54
    body = '#a8c83a'
    s = shadow(cx, BGR + 1, 30)
    # 后腿（大）
    k = math.sin(a) * .4
    s += stroke2(f'M{cx + 16} {62 + bob:.1f} L{cx + 30} {40 + bob - k * 8:.1f} L{cx + 38 + k * 6:.1f} {BGR - 2}', '#8aa82a', 4, 8)
    s += legs6(cx - 6, 70 + bob, 22, a, 8, 9)
    s += f'<path d="M{cx - 28} {62 + bob:.1f} Q{cx - 10} {48 + bob:.1f} {cx + 36} {60 + bob:.1f} Q{cx + 40} {70 + bob:.1f} {cx + 30} {74 + bob:.1f} Q{cx - 8} {80 + bob:.1f} {cx - 28} {62 + bob:.1f}Z" fill="{p.g(body)}" stroke="{INK}" stroke-width="4"/>'
    s += ''.join(f'<path d="M{cx + i * 8} {70 + bob:.1f} l3 6" stroke="{drk(body, .4)}" stroke-width="2"/>' for i in range(4))
    # 翅膀（微微抖）
    wt = math.sin(a * 2) * 5
    s += f'<path d="M{cx - 12} {58 + bob:.1f} Q{cx + 20} {40 + bob - wt:.1f} {cx + 48} {52 + bob - wt * .5:.1f} Q{cx + 20} {62 + bob:.1f} {cx - 12} {60 + bob:.1f}Z" fill="#e8f0b0" stroke="{INK}" stroke-width="3" opacity=".95"/>'
    s += ''.join(f'<path d="M{cx - 6 + i * 12} {56 + bob:.1f} q8 -6 14 -4" stroke="#b8c86a" stroke-width="1.6" fill="none"/>' for i in range(4))
    s += stroke2(f'M{cx + 12} {64 + bob:.1f} L{cx + 26} {48 + bob - k * 6:.1f} L{cx + 32 - k * 6:.1f} {BGR - 1}', body, 4, 8)
    # 头
    hx, hy = cx - 30, 60 + bob
    s += f'<ellipse cx="{hx}" cy="{hy:.1f}" rx="13" ry="12" fill="{p.g(body)}" stroke="{INK}" stroke-width="4"/>'
    s += bug_eyes(hx - 6, hy - 3, 4.2, 'angry', -1, 8)
    s += f'<path d="M{hx - 10} {hy + 6:.1f} q-4 4 0 6" stroke="{INK}" stroke-width="2.4" fill="none"/>'
    s += antenna(hx - 2, hy - 10, -2.4, 26, a, curl=2) + antenna(hx + 4, hy - 10, -2.1, 24, a + 1, curl=2)
    # 速度线
    s += ''.join(f'<path d="M{cx + 48 + i * 4} {50 + i * 10 + bob:.1f} l12 0" stroke="#FFC93C" stroke-width="2.6" stroke-linecap="round" opacity=".7"/>' for i in range(3))
    return s, p.out()


def x_hopper(f):
    """蚱蜢：青绿色，超大的弯折后腿；三帧 = 蹲下蓄力 → 弹起 → 落地（第一次碰到作物会跳过去）。"""
    p = Pen()
    a = ph(f)
    cx = 54
    body = '#1FA398'
    lift = [0, 14, 4][f]
    crouch = [1, 0, .5][f]
    s = shadow(cx, BGR + 1, 30 - lift * .6, .22 - lift * .006)
    by = 62 - lift + crouch * 4
    # 大后腿：膝盖高高翘起
    kx, ky = cx + 26, by - 26 + crouch * 6
    fx, fy = cx + 34 + (1 - crouch) * 8, BGR - 2 - lift + (lift > 0) * 6
    s += stroke2(f'M{cx + 14} {by + 2:.1f} L{kx} {ky:.1f} L{fx:.1f} {fy:.1f}', '#18877e', 5, 10)
    s += legs6(cx - 6, by + 8, 20, a, 8, 8 - lift * .2)
    s += f'<ellipse cx="{cx + 4}" cy="{by:.1f}" rx="24" ry="17" fill="{p.g(body)}" stroke="{INK}" stroke-width="4"/>'
    s += ''.join(f'<path d="M{cx + 4 + i * 8} {by - 15:.1f} q3 15 0 30" stroke="{drk(body, .3)}" stroke-width="2" fill="none"/>' for i in range(3))
    s += ''.join(f'<circle cx="{cx - 8 + i * 9}" cy="{by + 6:.1f}" r="2.6" fill="#FFC93C"/>' for i in range(3))
    s += hi(cx - 4, by - 7, 10, 3, .45, -5)
    s += stroke2(f'M{cx + 12} {by + 4:.1f} L{kx - 6} {ky + 6:.1f} L{fx - 8:.1f} {fy:.1f}', '#4fd0c0', 5, 10)
    hx, hy = cx - 24, by - 6
    s += f'<ellipse cx="{hx}" cy="{hy:.1f}" rx="16" ry="16" fill="{p.g(body)}" stroke="{INK}" stroke-width="4"/>'
    s += bug_eyes(hx - 8, hy - 3, 5.4, '' if f != 0 else 'angry', -1, 8)
    s += f'<path d="M{hx - 8} {hy + 6:.1f} q4 3 8 0" stroke="{INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
    s += antenna(hx, hy - 12, -2.0, 24, a, curl=8) + antenna(hx + 6, hy - 12, -1.7, 22, a + 1, curl=8)
    return s, p.out()


def x_snail(f):
    """蜗牛：带铆钉的盔甲壳（有护甲）、身体伸缩、眼柄晃，身后拖一条亮晶晶的黏液。"""
    p = Pen()
    a = ph(f)
    cx = 54
    st = math.sin(a) * 4
    s = shadow(cx, BGR + 1, 36)
    # 黏液带（身后，右边）
    s += f'<path d="M{cx + 10} {BGR - 1} L{BM} {BGR - 1}" stroke="#bfefb0" stroke-width="7" stroke-linecap="round" opacity=".75"/>'
    s += ''.join(f'<circle cx="{cx + 20 + i * 14}" cy="{BGR - 2}" r="1.8" fill="#fff" opacity=".9"/>' for i in range(4))
    # 身体
    body = '#d9c48a'
    s += f'<path d="M{cx - 38 - st:.1f} {BGR - 2} Q{cx - 40 - st:.1f} {BGR - 22} {cx - 26 - st:.1f} {BGR - 24} L{cx + 30} {BGR - 10} Q{cx + 36} {BGR - 2} {cx + 26} {BGR}Z" fill="{p.g(body)}" stroke="{INK}" stroke-width="4"/>'
    s += hi(cx - 28 - st, BGR - 18, 6, 3, .5)
    # 眼柄
    for k, dx in enumerate((-30, -20)):
        ex, ey = cx + dx - st + math.sin(a + k) * 3, BGR - 46
        s += ln([(cx + dx - st + 4, BGR - 22), (ex, ey)], INK, 3.6) + ln([(cx + dx - st + 4, BGR - 22), (ex, ey)], body, 1.6)
        s += eye2(ex, ey, 5, -1)
    s += f'<path d="M{cx - 40 - st:.1f} {BGR - 12} q4 4 8 0" stroke="{INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
    # 壳：盔甲螺旋 + 铆钉
    shy = BGR - 38 + math.sin(a) * 1.5
    cx += 10
    s += f'<circle cx="{cx + 8}" cy="{shy:.1f}" r="28" fill="{p.g("#b06a3a")}" stroke="{INK}" stroke-width="4.5"/>'
    s += f'<path d="M{cx + 8} {shy:.1f} m0 -18 a18 18 0 1 1 -18 18 a12 12 0 1 1 12 -12 a6 6 0 1 1 -6 6" stroke="{drk("#b06a3a", .5)}" stroke-width="3" fill="none"/>'
    s += f'<path d="M{cx - 18} {shy + 10:.1f} Q{cx + 8} {shy + 30:.1f} {cx + 34} {shy + 8:.1f}" stroke="#9AA3B5" stroke-width="7" fill="none"/>'
    s += ''.join(f'<circle cx="{cx - 14 + i * 12}" cy="{shy + 15 + (abs(i - 2) * -2):.1f}" r="2.6" fill="#dfe7f2" stroke="{INK}" stroke-width="1.2"/>' for i in range(5))
    s += hi(cx - 2, shy - 14, 9, 5, .5)
    return s, p.out()


def x_cater(f):
    """毛毛虫：一节一节、波浪蠕动，背上有小刺毛（死后会爬出幼虫）。"""
    p = Pen()
    a = ph(f)
    s = shadow(52, BGR + 1, 40)
    n = 5
    pts = []
    for i in range(n):
        x = 84 - i * 13
        y = BGR - 13 - max(0, math.sin(a - i * 1.1)) * 9
        pts.append((x, y))
    for i in range(n - 1, -1, -1):
        x, y = pts[i]
        col = '#ff7aa8' if i % 2 else '#E84A7F'
        s += f'<path d="M{x - 3} {y + 10:.1f} l-2 5 M{x + 4} {y + 10:.1f} l2 5" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>'
        s += f'<circle cx="{x}" cy="{y:.1f}" r="12" fill="{p.g(col)}" stroke="{INK}" stroke-width="3.6"/>'
        s += f'<circle cx="{x - 2}" cy="{y - 3:.1f}" r="3" fill="#FFC93C"/>'
        s += f'<path d="M{x} {y - 12:.1f} l-2 -6 M{x + 4} {y - 11:.1f} l2 -6" stroke="{INK}" stroke-width="2" stroke-linecap="round"/>'
    hx, hy = 22, pts[-1][1] - 6
    s += f'<circle cx="{hx}" cy="{hy:.1f}" r="15" fill="{p.g("#E84A7F")}" stroke="{INK}" stroke-width="4"/>'
    s += hi(hx - 5, hy - 7, 5, 3, .5)
    s += bug_eyes(hx - 6, hy - 2, 4.4, 'angry', -1, 9)
    s += f'<path d="M{hx - 6} {hy + 8:.1f} q4 3 8 0" stroke="{INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
    s += antenna(hx - 2, hy - 13, -2.0, 12, a, tip='#FFC93C', curl=2) + antenna(hx + 6, hy - 13, -1.4, 12, a + 1, tip='#FFC93C', curl=2)
    return s, p.out()


def x_moth(f):
    """飞蛾：毛茸茸、羽状触角，翅膀上下扇（三帧 上 / 平 / 下），飞着越过作物。"""
    p = Pen()
    a = ph(f)
    cx, cy = 54, 58 + math.sin(a) * 3
    s = shadow(54, BGR + 1, 16, .13)
    flap = [-.7, .05, .5][f]
    wing = '#c8a4f0'
    # 后翅
    s += f'<path d="M{cx + 4} {cy:.1f} Q{cx + 30} {cy - 40 - flap * 22:.1f} {cx + 50} {cy - 22 - flap * 18:.1f} Q{cx + 40} {cy - 4:.1f} {cx + 6} {cy + 4:.1f}Z" fill="{p.g(shade(wing, -.15))}" stroke="{INK}" stroke-width="3.4"/>'
    # 身体
    s += f'<ellipse cx="{cx + 6}" cy="{cy + 6:.1f}" rx="24" ry="10" fill="{p.g("#7B4FC9")}" stroke="{INK}" stroke-width="4"/>'
    s += ''.join(f'<path d="M{cx + 2 + i * 8} {cy - 2:.1f} l0 16" stroke="{drk("#7B4FC9", .3)}" stroke-width="1.8"/>' for i in range(3))
    # 前翅（带眼斑）
    s += f'<path d="M{cx - 4} {cy:.1f} Q{cx + 10} {cy - 46 - flap * 26:.1f} {cx + 42} {cy - 34 - flap * 22:.1f} Q{cx + 30} {cy - 6:.1f} {cx - 2} {cy + 6:.1f}Z" fill="{p.g(wing)}" stroke="{INK}" stroke-width="3.6"/>'
    ex, ey = cx + 18, cy - 22 - flap * 18
    s += f'<circle cx="{ex:.1f}" cy="{ey:.1f}" r="6" fill="#FFC93C" stroke="{INK}" stroke-width="2"/><circle cx="{ex:.1f}" cy="{ey:.1f}" r="2.4" fill="{INK}"/>'
    # 头（毛绒）
    hx, hy = cx - 20, cy + 2
    s += f'<circle cx="{hx}" cy="{hy:.1f}" r="12" fill="{p.g("#9b6fd9")}" stroke="{INK}" stroke-width="4"/>'
    s += f'<path d="M{hx + 8} {hy - 8:.1f} q4 -2 6 2 q2 -4 6 -2" stroke="#e8d8ff" stroke-width="2.4" fill="none"/>'
    s += bug_eyes(hx - 6, hy - 1, 4, '', -1, 8)
    for k, (ang, ln_) in enumerate([(-2.3, 18), (-1.9, 16)]):
        x0, y0 = hx - 2 + k * 6, hy - 10
        x1, y1 = x0 + math.cos(ang) * ln_, y0 + math.sin(ang) * ln_
        s += ln([(x0, y0), (x1, y1)], INK, 2.4)
        s += ''.join(ln([(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t), (x0 + (x1 - x0) * t - 4, y0 + (y1 - y0) * t + 2)], INK, 1.6) for t in (.4, .6, .8))
    # 腿缩在肚子下
    s += ''.join(ln([(cx - 4 + i * 8, cy + 14), (cx - 6 + i * 8, cy + 20)], INK, 2.4) for i in range(3))
    return s, p.out()


def x_aphid(f):
    """蚜虫：胖嘟嘟梨形小绿虫，背后两根小管，一边爬一边生（繁殖）。图块 72。"""
    p = Pen()
    a = ph(f)
    W = 72
    cx, gy = 38, 62
    bob = -abs(math.sin(a)) * 2
    puff = 1 + math.sin(a) * .04
    s = shadow(cx, gy + 1, 20)
    s += legs6(cx, gy - 10 + bob, 18, a, 5, 6, w=2.6)
    s += f'<g transform="translate({cx} {gy - 18 + bob:.1f}) scale({puff:.3f}) translate({-cx} {-(gy - 18 + bob):.1f})">'
    s += f'<path d="M{cx - 18} {gy - 16 + bob:.1f} Q{cx - 14} {gy - 34 + bob:.1f} {cx + 4} {gy - 32 + bob:.1f} Q{cx + 24} {gy - 30 + bob:.1f} {cx + 24} {gy - 14 + bob:.1f} Q{cx + 20} {gy - 4 + bob:.1f} {cx} {gy - 6 + bob:.1f} Q{cx - 18} {gy - 6 + bob:.1f} {cx - 18} {gy - 16 + bob:.1f}Z" fill="{p.g("#7fd46a")}" stroke="{INK}" stroke-width="3.4"/>'
    s += f'<path d="M{cx + 14} {gy - 28 + bob:.1f} l8 -8 M{cx + 18} {gy - 24 + bob:.1f} l9 -5" stroke="{INK}" stroke-width="3.4" stroke-linecap="round"/>'
    s += hi(cx - 6, gy - 26 + bob, 6, 3, .55)
    s += '</g>'
    s += bug_eyes(cx - 14, gy - 20 + bob, 3.4, '', -1, 7)
    s += f'<path d="M{cx - 14} {gy - 12 + bob:.1f} q3 2 6 0" stroke="{INK}" stroke-width="2" fill="none" stroke-linecap="round"/>'
    s += antenna(cx - 12, gy - 28 + bob, -2.2, 10, a, curl=2) + antenna(cx - 6, gy - 30 + bob, -1.8, 10, a + 1, curl=2)
    # 背上冒出的小宝宝（繁殖的提示）
    if f == 2:
        s += f'<circle cx="{cx + 22}" cy="{gy - 40}" r="6" fill="{p.g("#a8ec90")}" stroke="{INK}" stroke-width="2"/><circle cx="{cx + 20}" cy="{gy - 41}" r="1.4" fill="{INK}"/>'
    return s, p.out(), W


def x_larva(f):
    """幼虫：毛毛虫死后爬出来的小虫。图块 64。"""
    p = Pen()
    a = ph(f)
    W = 64
    gy = 56
    s = shadow(32, gy + 1, 20)
    for i in range(3, -1, -1):
        x = 46 - i * 9
        y = gy - 9 - max(0, math.sin(a - i * 1.2)) * 6
        s += f'<circle cx="{x}" cy="{y:.1f}" r="8" fill="{p.g("#ff9ec0")}" stroke="{INK}" stroke-width="3"/>'
    hy = gy - 12 - max(0, math.sin(a - 4.8)) * 5
    s += f'<circle cx="14" cy="{hy:.1f}" r="9.5" fill="{p.g("#ff7aa8")}" stroke="{INK}" stroke-width="3"/>'
    s += eye2(10, hy - 1, 3, -1) + eye2(16, hy - 1, 3, -1)
    return s, p.out(), W


# ── 第二章害虫
def x_parrot(f, peck=False):
    """鹦鹉：绿身红嘴，翅膀扇三帧；啄的姿势单独一帧（落在作物上啄）。"""
    p = Pen()
    a = ph(f)
    cx = 54
    cy = 58 + (0 if peck else math.sin(a) * 4)
    s = shadow(cx, BGR + 1, 18 if not peck else 24, .14 if not peck else .22)
    green = '#3fae5a'
    if peck:
        cy = 60
    flap = [-.7, 0, .5][f] if not peck else -.8
    # 尾巴
    s += f'<path d="M{cx + 18} {cy + 4:.1f} L{cx + 50} {cy + 20 + (8 if peck else 0):.1f} L{cx + 46} {cy + 28 + (8 if peck else 0):.1f} L{cx + 14} {cy + 14:.1f}Z" fill="{p.g("#2f6fd0")}" stroke="{INK}" stroke-width="3.4" stroke-linejoin="round"/>'
    s += f'<path d="M{cx + 20} {cy + 8:.1f} L{cx + 50} {cy + 22 + (8 if peck else 0):.1f}" stroke="#E84A7F" stroke-width="2.4"/>'
    # 后翅
    s += f'<path d="M{cx + 6} {cy - 2:.1f} Q{cx + 24} {cy - 26 - flap * 22:.1f} {cx + 46} {cy - 18 - flap * 24:.1f} Q{cx + 30} {cy + 2:.1f} {cx + 10} {cy + 8:.1f}Z" fill="{p.g(shade(green, -.2))}" stroke="{INK}" stroke-width="3.2"/>'
    # 身体
    s += f'<ellipse cx="{cx}" cy="{cy + 4:.1f}" rx="22" ry="17" fill="{p.g(green)}" stroke="{INK}" stroke-width="4" transform="rotate({-10 if not peck else 25} {cx} {cy + 4:.1f})"/>'
    s += f'<ellipse cx="{cx - 6}" cy="{cy + 10:.1f}" rx="10" ry="8" fill="#c8f08a" opacity=".7"/>'
    # 前翅
    s += f'<path d="M{cx - 2} {cy - 2:.1f} Q{cx + 14} {cy - 34 - flap * 26:.1f} {cx + 40} {cy - 26 - flap * 26:.1f} Q{cx + 26} {cy + 6:.1f} {cx + 4} {cy + 10:.1f}Z" fill="{p.g(green)}" stroke="{INK}" stroke-width="3.4"/>'
    s += f'<path d="M{cx + 16} {cy - 20 - flap * 18:.1f} Q{cx + 28} {cy - 20 - flap * 20:.1f} {cx + 36} {cy - 24 - flap * 24:.1f}" stroke="#FFC93C" stroke-width="3" fill="none"/>'
    # 头
    hx, hy = (cx - 22, cy - 8) if not peck else (cx - 24, cy + 6)
    s += f'<circle cx="{hx}" cy="{hy:.1f}" r="14" fill="{p.g("#5bd06a")}" stroke="{INK}" stroke-width="4"/>'
    s += f'<path d="M{hx - 12} {hy - 2:.1f} Q{hx - 26} {hy:.1f} {hx - 20} {hy + 12:.1f} Q{hx - 14} {hy + 8:.1f} {hx - 8} {hy + 6:.1f}Z" fill="{p.g("#F2542D")}" stroke="{INK}" stroke-width="3.2" stroke-linejoin="round"/>'
    s += eye2(hx - 2, hy - 4, 4.6, -1) + ln([(hx - 8, hy - 11), (hx + 3, hy - 8)], INK, 2.6)
    s += f'<path d="M{hx + 4} {hy - 13:.1f} q4 -10 12 -8" stroke="#E84A7F" stroke-width="4" fill="none" stroke-linecap="round"/>'
    # 脚爪
    if peck:
        s += ln([(cx - 4, cy + 20), (cx - 6, BGR - 2)], '#F2542D', 3.4) + ln([(cx + 6, cy + 20), (cx + 6, BGR - 2)], '#F2542D', 3.4)
        s += ''.join(f'<path d="M{hx - 26 + k * 6} {hy + 18 + k * 4:.1f} l-5 4" stroke="#8a5a2b" stroke-width="2.6" stroke-linecap="round"/>' for k in range(2))
    else:
        s += ln([(cx - 2, cy + 20), (cx + 4, cy + 28)], '#F2542D', 3) + ln([(cx + 6, cy + 20), (cx + 12, cy + 27)], '#F2542D', 3)
    return s, p.out()


def x_mole(f):
    """鼹鼠：天鹅绒棕色、粉色大爪子、小眼睛戴着小矿灯头盔，挖着往前走。"""
    p = Pen()
    a = ph(f)
    cx = 56
    fur = '#6b4a3a'
    bob = -abs(math.sin(a)) * 3
    s = shadow(cx, BGR + 1, 32)
    s += f'<ellipse cx="{cx + 8}" cy="{BGR - 4}" rx="10" ry="5" fill="{p.g("#f0a0a8")}" stroke="{INK}" stroke-width="3"/>'
    s += f'<path d="M{cx + 36} {BGR - 22 + bob:.1f} q12 -2 14 8" stroke="{INK}" stroke-width="3" fill="none" stroke-linecap="round"/>'
    s += f'<path d="M{cx - 28} {BGR - 20 + bob:.1f} Q{cx - 30} {BGR - 54 + bob:.1f} {cx + 6} {BGR - 54 + bob:.1f} Q{cx + 40} {BGR - 52 + bob:.1f} {cx + 38} {BGR - 20 + bob:.1f} Q{cx + 30} {BGR - 4 + bob:.1f} {cx} {BGR - 4 + bob:.1f} Q{cx - 26} {BGR - 4 + bob:.1f} {cx - 28} {BGR - 20 + bob:.1f}Z" fill="{p.g(fur)}" stroke="{INK}" stroke-width="4"/>'
    s += hi(cx - 6, BGR - 44 + bob, 12, 5, .35)
    s += f'<ellipse cx="{cx - 30}" cy="{BGR - 28 + bob:.1f}" rx="10" ry="8" fill="{p.g("#f0a0a8")}" stroke="{INK}" stroke-width="3.4"/>'
    s += f'<circle cx="{cx - 38}" cy="{BGR - 30 + bob:.1f}" r="4" fill="#E84A7F" stroke="{INK}" stroke-width="2"/>'
    s += f'<path d="M{cx - 34} {BGR - 22 + bob:.1f} l-10 2 M{cx - 34} {BGR - 26 + bob:.1f} l-10 -2" stroke="{INK}" stroke-width="1.6"/>'
    s += f'<circle cx="{cx - 18}" cy="{BGR - 38 + bob:.1f}" r="3" fill="{INK}"/><circle cx="{cx - 8}" cy="{BGR - 40 + bob:.1f}" r="3" fill="{INK}"/>'
    s += f'<path d="M{cx - 22} {BGR - 46 + bob:.1f} Q{cx - 6} {BGR - 66 + bob:.1f} {cx + 14} {BGR - 48 + bob:.1f}Z" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="3.2"/>'
    s += f'<circle cx="{cx - 8}" cy="{BGR - 55 + bob:.1f}" r="3.6" fill="#fff8d0" stroke="{INK}" stroke-width="1.6"/>'
    for k, side in enumerate((1, -1)):
        sw = math.sin(a + k * math.pi) * 8
        x, y = cx - 16 + sw, BGR - 14 + bob
        s += f'<path d="M{x} {y:.1f} l-10 -4 M{x} {y:.1f} l-12 2 M{x} {y:.1f} l-10 8" stroke="{INK}" stroke-width="5.5" stroke-linecap="round"/>'
        s += f'<path d="M{x} {y:.1f} l-10 -4 M{x} {y:.1f} l-12 2 M{x} {y:.1f} l-10 8" stroke="#f0a0a8" stroke-width="2.8" stroke-linecap="round"/>'
        s += f'<ellipse cx="{x + 2}" cy="{y:.1f}" rx="7" ry="6" fill="{p.g("#f0a0a8")}" stroke="{INK}" stroke-width="3"/>'
    if f != 1:
        s += ''.join(f'<circle cx="{cx - 46 - k * 6}" cy="{BGR - 6 - k * 6 - f * 2}" r="{3 - k * .6:.1f}" fill="#8a5a2b"/>' for k in range(3))
    return s, p.out()


def x_mole_under():
    p = Pen()
    cx = 54
    s = shadow(cx, BGR + 1, 34, .25)
    s += f'<path d="M{cx - 36} {BGR} Q{cx - 24} {BGR - 26} {cx} {BGR - 30} Q{cx + 24} {BGR - 26} {cx + 36} {BGR}Z" fill="{p.g("#8a5a2b")}" stroke="{INK}" stroke-width="4"/>'
    s += ''.join(f'<circle cx="{cx - 22 + i * 11}" cy="{BGR - 8 - (i % 2) * 8}" r="{2.6 + i % 2}" fill="{drk("#8a5a2b", .45)}"/>' for i in range(5))
    s += f'<ellipse cx="{cx - 8}" cy="{BGR - 30}" rx="8" ry="6" fill="{p.g("#f0a0a8")}" stroke="{INK}" stroke-width="3"/><circle cx="{cx - 14}" cy="{BGR - 31}" r="3" fill="#E84A7F"/>'
    s += f'<path d="M{cx + 2} {BGR - 30} Q{cx + 10} {BGR - 42} {cx + 18} {BGR - 30}Z" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="2.6"/>'
    s += ''.join(f'<path d="M{cx + dx} {BGR - 34 + dy} l{sx} {sy} l4 2Z" fill="#8a5a2b" stroke="{INK}" stroke-width="1.5"/>' for dx, dy, sx, sy in [(-24, -6, -8, -8), (22, -10, 8, -10)])
    return s, p.out()


def x_stink(f):
    """臭虫：盾形（五边形）橄榄绿背甲 + 橙色花纹，头顶飘一缕绿臭气（死时放毒气）。"""
    p = Pen()
    a = ph(f)
    cx = 56
    bob = -abs(math.sin(a)) * 2
    col = '#7a8a3a'
    s = shadow(cx, BGR + 1, 30)
    s += legs6(cx, 74 + bob, 32, a + .5, near=False)
    y0 = 40 + bob
    s += f'<path d="M{cx - 22} {y0 + 6:.1f} L{cx + 28} {y0:.1f} L{cx + 36} {y0 + 24:.1f} L{cx + 8} {y0 + 44:.1f} L{cx - 22} {y0 + 34:.1f}Z" fill="{p.g(col)}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
    s += f'<path d="M{cx - 14} {y0 + 10:.1f} L{cx + 24} {y0 + 6:.1f} L{cx + 8} {y0 + 24:.1f}Z" fill="{p.g("#FF9F1C")}" stroke="{INK}" stroke-width="2.4" stroke-linejoin="round"/>'
    s += ''.join(f'<circle cx="{cx + dx}" cy="{y0 + dy:.1f}" r="2.6" fill="#FFC93C"/>' for dx, dy in [(-12, 28), (26, 20), (10, 34)])
    s += hi(cx - 8, y0 + 14, 8, 3, .45)
    s += legs6(cx + 2, 76 + bob, 28, a)
    hx, hy = cx - 30, y0 + 22
    s += f'<path d="M{hx - 10} {hy:.1f} L{hx + 6} {hy - 10:.1f} L{hx + 10} {hy + 8:.1f} L{hx - 2} {hy + 14:.1f}Z" fill="{p.g(shade(col, -.1))}" stroke="{INK}" stroke-width="3.6" stroke-linejoin="round"/>'
    s += bug_eyes(hx - 4, hy - 1, 3.8, 'sly', -1, 8)
    s += antenna(hx, hy - 10, -2.1, 18, a, curl=3) + antenna(hx + 6, hy - 10, -1.7, 16, a + 1, curl=3)
    # 臭气
    for k in range(3):
        t = a + k
        s += f'<path d="M{cx + 10 + k * 8} {y0 - 6 - k * 6:.1f} q{4 + math.sin(t) * 3:.1f} -6 0 -12 q-4 -6 0 -12" stroke="#9bd04a" stroke-width="3" fill="none" stroke-linecap="round" opacity="{.85 - k * .2:.2f}"/>'
    return s, p.out()


def x_termite(f):
    """白蚁兵：奶白色软身、橙色大头配一对超大的颚（会在旁边行放小螨虫）。"""
    p = Pen()
    a = ph(f)
    cx = 58
    bob = -abs(math.sin(a)) * 2
    s = shadow(cx, BGR + 1, 32)
    s += legs6(cx, 72 + bob, 28, a + .5, near=False)
    for i, (dx, r) in enumerate([(26, 13), (12, 14), (-2, 12)]):
        s += f'<ellipse cx="{cx + dx}" cy="{64 + bob - (i == 1) * 1:.1f}" rx="{r}" ry="{r * .8:.1f}" fill="{p.g("#f3e2c0")}" stroke="{INK}" stroke-width="3.6"/>'
        s += f'<path d="M{cx + dx - r * .4:.1f} {57 + bob:.1f} l0 14" stroke="#d9c49a" stroke-width="2"/>'
    s += legs6(cx + 2, 74 + bob, 24, a)
    hx, hy = cx - 22, 60 + bob
    s += f'<ellipse cx="{hx}" cy="{hy:.1f}" rx="16" ry="13" fill="{p.g("#e08a3a")}" stroke="{INK}" stroke-width="4"/>'
    s += hi(hx - 4, hy - 7, 6, 3, .5)
    open_ = [0, .25, .1][f]
    for side in (-1, 1):
        s += f'<path d="M{hx - 12} {hy + side * 4:.1f} Q{hx - 30} {hy + side * (6 + open_ * 20):.1f} {hx - 36} {hy - side * (2 - open_ * 8):.1f}" stroke="{INK}" stroke-width="7" fill="none" stroke-linecap="round"/>'
        s += f'<path d="M{hx - 12} {hy + side * 4:.1f} Q{hx - 30} {hy + side * (6 + open_ * 20):.1f} {hx - 36} {hy - side * (2 - open_ * 8):.1f}" stroke="#8a4a1a" stroke-width="3.4" fill="none" stroke-linecap="round"/>'
    s += bug_eyes(hx - 4, hy - 3, 3.6, 'angry', -1, 8)
    s += antenna(hx + 2, hy - 12, -2.2, 14, a, curl=2) + antenna(hx + 8, hy - 12, -1.8, 13, a + 1, curl=2)
    return s, p.out()


def x_mite(f):
    """小螨虫：圆滚滚的小红点，八条短腿。图块 56。"""
    p = Pen()
    a = ph(f)
    W = 56
    cx, gy = 28, 48
    bob = -abs(math.sin(a)) * 2
    s = shadow(cx, gy + 1, 13)
    for i in range(4):
        k = math.sin(a + i * 1.4) * 3
        s += ln([(cx - 8 + i * 5, gy - 10 + bob), (cx - 12 + i * 6 + k, gy)], INK, 2.4)
    s += f'<circle cx="{cx}" cy="{gy - 13 + bob:.1f}" r="11" fill="{p.g("#E84A3A")}" stroke="{INK}" stroke-width="3.2"/>'
    s += hi(cx - 4, gy - 18 + bob, 4, 2, .6)
    s += eye2(cx - 6, gy - 14 + bob, 3, -1) + eye2(cx, gy - 14 + bob, 3, -1)
    return s, p.out(), W


def x_frostbug(f):
    """霜虫：冰蓝色甲虫，背上长冰晶，嘴里呼白气（让旁边的作物变慢）。"""
    p = Pen()
    a = ph(f)
    cx = 56
    bob = -abs(math.sin(a)) * 2
    shell = '#5fb6e0'
    s = shadow(cx, BGR + 1, 30)
    s += f'<circle cx="{cx}" cy="{60 + bob:.1f}" r="40" fill="{p.r("#bfefff", .35)}"/>'
    s += legs6(cx - 2, 70 + bob, 32, a + .4, near=False)
    s += f'<ellipse cx="{cx + 4}" cy="{60 + bob:.1f}" rx="30" ry="22" fill="{p.g(shell)}" stroke="{INK}" stroke-width="4"/>'
    for dx, h, w in [(-10, 18, 7), (4, 26, 8), (18, 16, 6)]:
        x0 = cx + dx
        y0 = 42 + bob
        s += f'<path d="M{x0 - w} {y0 + 4:.1f} L{x0} {y0 - h:.1f} L{x0 + w} {y0 + 4:.1f}Z" fill="{p.g("#e8f8ff")}" stroke="{INK}" stroke-width="2.8" stroke-linejoin="round"/>'
        s += ln([(x0 - 1, y0 - 2), (x0 - 1, y0 - h * .6)], '#ffffff', 1.6)
    s += hi(cx - 8, 52 + bob, 10, 4, .55) + rim(f'M{cx + 30} {60 + bob:.1f} Q{cx + 28} {74 + bob:.1f} {cx + 16} {80 + bob:.1f}', '#e0f8ff')
    s += legs6(cx + 2, 72 + bob, 28, a)
    hx, hy = cx - 28, 62 + bob
    s += f'<ellipse cx="{hx}" cy="{hy:.1f}" rx="14" ry="12" fill="{p.g("#3a7fb0")}" stroke="{INK}" stroke-width="4"/>'
    s += bug_eyes(hx - 6, hy - 2, 4.2, 'angry', -1, 8)
    s += antenna(hx - 2, hy - 11, -2.2, 16, a, tip='#e8f8ff') + antenna(hx + 4, hy - 11, -1.8, 14, a + 1, tip='#e8f8ff')
    # 白气
    for k in range(3):
        s += f'<circle cx="{hx - 18 - k * 8 - f * 2}" cy="{hy + 4 - k * 2}" r="{4 + k * 1.5}" fill="#eef8ff" stroke="#b8d8ec" stroke-width="1.4" opacity="{.9 - k * .25:.2f}"/>'
    s += ''.join(snow(hx - 30 + k * 14, hy - 22 + k * 6, 4, '#ffffff') for k in range(2))
    return s, p.out()


def x_leafcut(f, leaf=True):
    """切叶蚁：红棕色，头顶举着一片大叶子当盾；叶子没了另一套帧（慌）。"""
    p = Pen()
    a = ph(f)
    cx = 58
    bob = -abs(math.sin(a)) * 2
    ant = '#b0452a'
    s = shadow(cx, BGR + 1, 30)
    s += legs6(cx, 72 + bob, 30, a + .5, near=False)
    s += f'<ellipse cx="{cx + 22}" cy="{64 + bob:.1f}" rx="16" ry="12" fill="{p.g(ant)}" stroke="{INK}" stroke-width="3.8"/>'
    s += f'<ellipse cx="{cx + 2}" cy="{64 + bob:.1f}" rx="10" ry="8" fill="{p.g(ant)}" stroke="{INK}" stroke-width="3.6"/>'
    s += hi(cx + 16, 58 + bob, 6, 3, .5)
    s += legs6(cx + 2, 74 + bob, 26, a)
    hx, hy = cx - 18, 60 + bob
    s += f'<circle cx="{hx}" cy="{hy:.1f}" r="12" fill="{p.g(ant)}" stroke="{INK}" stroke-width="4"/>'
    s += f'<path d="M{hx - 10} {hy + 6:.1f} q-6 2 -8 -2 M{hx - 10} {hy + 8:.1f} q-6 6 -8 2" stroke="{INK}" stroke-width="2.6" fill="none" stroke-linecap="round"/>'
    s += bug_eyes(hx - 6, hy - 2, 3.8, 'angry' if leaf else 'worried', -1, 7)
    if leaf:
        # 举着叶子（用两只前腿顶在头上）
        ly = 24 + bob + math.sin(a) * 1.5
        s += ln([(hx + 4, hy - 8), (hx - 2, ly + 14)], INK, 3) + ln([(hx + 10, hy - 6), (hx + 16, ly + 14)], INK, 3)
        s += f'<path d="M{hx - 32} {ly + 10:.1f} Q{hx - 20} {ly - 20:.1f} {hx + 18} {ly - 16:.1f} Q{hx + 44} {ly - 8:.1f} {hx + 46} {ly + 12:.1f} Q{hx + 6} {ly + 22:.1f} {hx - 32} {ly + 10:.1f}Z" fill="{p.g("#5BBA47")}" stroke="{INK}" stroke-width="4"/>'
        s += f'<path d="M{hx - 28} {ly + 9:.1f} Q{hx + 6} {ly:.1f} {hx + 44} {ly + 10:.1f}" stroke="#3f8f3a" stroke-width="2.6" fill="none"/>'
        s += ''.join(f'<path d="M{hx - 16 + k * 14} {ly + 5 - k * .5:.1f} l6 -10" stroke="#3f8f3a" stroke-width="1.8"/>' for k in range(4))
        s += hi(hx - 10, ly - 4, 10, 4, .45, -15)
    else:
        s += antenna(hx - 2, hy - 10, -2.3, 16, a * 2, curl=1) + antenna(hx + 4, hy - 10, -1.6, 14, a * 2 + 1, curl=1)
        s += f'<path d="M{hx + 10} {hy - 16:.1f} q2 -6 6 -4" stroke="#8FE3FF" stroke-width="2.4" fill="none"/>'  # 汗
    return s, p.out()


# ═══════════════ Bagh Boss（朝左；220，大 Boss 260，最终 280；脚底离底 14px）
def bx_stag(f, cast=False):
    """大锹甲：深紫亮甲、一对金色大颚、金色小冠；冲锋 = 低头前冲，身后速度线。"""
    p = Pen()
    a = ph(f)
    W = 220
    gy = 206
    cx = 128
    shell = '#3a2d6b'
    tilt = -10 if cast else 0
    bob = 0 if cast else -abs(math.sin(a)) * 4
    s = shadow(cx, gy + 2, 72)
    if cast:
        s += ''.join(f'<path d="M{cx + 80 + k * 10} {110 + k * 24} l36 0" stroke="#FFC93C" stroke-width="5" stroke-linecap="round" opacity=".7"/>' for k in range(4))
    s += f'<g transform="rotate({tilt} {cx} {gy})">'
    s += legs6(cx + 8, 150 + bob, 80, a + .4, 20, 22, w=6, near=False)
    s += f'<ellipse cx="{cx + 14}" cy="{120 + bob:.1f}" rx="60" ry="46" fill="{p.g(shell)}" stroke="{INK}" stroke-width="6"/>'
    s += f'<path d="M{cx + 20} {74 + bob:.1f} L{cx + 20} {166 + bob:.1f}" stroke="{drk(shell, .5)}" stroke-width="4"/>'
    s += ''.join(f'<path d="M{cx + dx} {120 + dy + bob:.1f} q16 -8 30 0" stroke="{lit(shell, .4)}" stroke-width="3" fill="none" opacity=".6"/>' for dx, dy in [(-30, -20), (24, -24), (-26, 14), (28, 12)])
    s += hi(cx - 8, 94 + bob, 22, 10, .45) + rim(f'M{cx + 84} {116 + bob:.1f} Q{cx + 80} {148 + bob:.1f} {cx + 54} {162 + bob:.1f}', '#b8a8ff', 4)
    s += legs6(cx + 12, 156 + bob, 70, a, 18, 22, w=6)
    # 头 + 大颚
    hx, hy = cx - 44, 122 + bob
    for side in (-1, 1):
        o = (8 if cast else math.sin(a) * 4) * side
        d = f'M{hx - 18} {hy + side * 10:.1f} Q{hx - 50} {hy + side * 34 + o:.1f} {hx - 70} {hy + side * 6 + o * .5:.1f}'
        s += f'<path d="{d}" stroke="{INK}" stroke-width="17" fill="none" stroke-linecap="round"/>'
        s += f'<path d="{d}" stroke="#d9a62a" stroke-width="10" fill="none" stroke-linecap="round"/>'
        s += f'<path d="M{hx - 38} {hy + side * 22 + o * .7:.1f} l2 {-side * 12}" stroke="{INK}" stroke-width="9" stroke-linecap="round"/><path d="M{hx - 38} {hy + side * 22 + o * .7:.1f} l2 {-side * 12}" stroke="#d9a62a" stroke-width="4" stroke-linecap="round"/>'
        s += f'<path d="M{hx - 30} {hy + side * 20 + o * .5:.1f} Q{hx - 50} {hy + side * 28:.1f} {hx - 62} {hy + side * 10:.1f}" stroke="#ffe9a0" stroke-width="2.4" fill="none" opacity=".8"/>'
    s += f'<ellipse cx="{hx}" cy="{hy:.1f}" rx="30" ry="26" fill="{p.g("#2e2350")}" stroke="{INK}" stroke-width="5"/>'
    s += hi(hx - 8, hy - 14, 10, 5, .4)
    s += bug_eyes(hx - 14, hy - 4, 8, 'angry', -1, 16)
    s += crown(p, hx + 2, hy - 24, 16)
    s += '</g>'
    return s, p.out(), W


def bx_ghonga(f, cast=False):
    """巨蜗牛：华丽花纹的大壳（rangoli 风点纹）、黏糊糊的身体；施法 = 缩进壳里，壳发光（无敌）。"""
    p = Pen()
    a = ph(f)
    W = 220
    gy = 206
    cx = 116
    st = 0 if cast else math.sin(a) * 6
    body = '#d9c48a'
    s = shadow(cx, gy + 2, 84)
    s += f'<path d="M{cx - 20} {gy - 2} L{W} {gy - 2}" stroke="#bfefb0" stroke-width="12" stroke-linecap="round" opacity=".8"/>'
    if not cast:
        s += f'<path d="M{cx - 96 - st:.1f} {gy - 4} Q{cx - 100 - st:.1f} {gy - 50} {cx - 66 - st:.1f} {gy - 56} L{cx + 70} {gy - 26} Q{cx + 86} {gy - 4} {cx + 62} {gy}Z" fill="{p.g(body)}" stroke="{INK}" stroke-width="6"/>'
        s += hi(cx - 74 - st, gy - 40, 12, 6, .5)
        for k, dx in enumerate((-82, -60)):
            ex, ey = cx + dx - st + math.sin(a + k) * 5, gy - 112
            s += ln([(cx + dx - st + 8, gy - 52), (ex, ey)], INK, 8) + ln([(cx + dx - st + 8, gy - 52), (ex, ey)], body, 4)
            s += eye2(ex, ey, 11, -1) + ln([(ex - 12, ey - 16), (ex + 10, ey - 10)], INK, 4)
        s += f'<path d="M{cx - 100 - st:.1f} {gy - 26} q10 8 20 0" stroke="{INK}" stroke-width="4" fill="none" stroke-linecap="round"/>'
    # 壳
    shy = gy - 92 + (0 if cast else math.sin(a) * 2)
    shell = '#c26a2a'
    if cast:
        s += f'<circle cx="{cx + 16}" cy="{shy:.1f}" r="92" fill="{p.r("#FFC93C", .55)}"/>'
    s += f'<circle cx="{cx + 16}" cy="{shy:.1f}" r="72" fill="{p.g(shell)}" stroke="{INK}" stroke-width="7"/>'
    s += f'<path d="M{cx + 16} {shy:.1f} m0 -46 a46 46 0 1 1 -46 46 a30 30 0 1 1 30 -30 a15 15 0 1 1 -15 15" stroke="{drk(shell, .5)}" stroke-width="6" fill="none"/>'
    s += ''.join(f'<circle cx="{cx + 16 + math.cos(t) * 58:.1f}" cy="{shy + math.sin(t) * 58:.1f}" r="5" fill="#FFC93C" stroke="{INK}" stroke-width="2"/>' for t in [k * math.pi / 6 for k in range(12)])
    s += f'<path d="M{cx - 50} {shy + 30:.1f} Q{cx + 16} {shy + 84:.1f} {cx + 84} {shy + 26:.1f}" stroke="{INK}" stroke-width="14" fill="none"/><path d="M{cx - 50} {shy + 30:.1f} Q{cx + 16} {shy + 84:.1f} {cx + 84} {shy + 26:.1f}" stroke="#E84A7F" stroke-width="8" fill="none"/>'
    s += hi(cx - 12, shy - 40, 22, 12, .5)
    s += crown(p, cx + 20, shy - 70, 22)
    if cast:
        s += f'<path d="M{cx - 40} {gy - 20} Q{cx + 16} {gy - 4} {cx + 72} {gy - 20}" stroke="{INK}" stroke-width="5" fill="none"/>'
        s += ''.join(f'<path d="M{cx + 16 + math.cos(t) * 86:.1f} {shy + math.sin(t) * 86:.1f} l{math.cos(t) * 14:.1f} {math.sin(t) * 14:.1f}" stroke="#FFC93C" stroke-width="5" stroke-linecap="round"/>' for t in [k * math.pi / 4 - .4 for k in range(8)])
    return s, p.out(), W


def bx_tiddi(f, cast=False):
    """蝗虫女王：大 Boss。金冠、透明大翅膀上下扇、长长的身子带斑纹；施法 = 翅膀全张开召唤蝗群。图块 260。"""
    p = Pen()
    a = ph(f)
    W = 260
    gy = 246
    cx = 140
    body = '#9cba2a'
    bob = math.sin(a) * 5
    s = shadow(cx, gy + 2, 90)
    flap = [-.8, 0, .55][f] if not cast else .8
    wing = '#e8f4c0'
    by = 160 + bob
    # 后翅
    s += f'<path d="M{cx} {by - 20:.1f} Q{cx + 40} {by - 110 - flap * 30:.1f} {cx + 120} {by - 80 - flap * 34:.1f} Q{cx + 100} {by - 20:.1f} {cx + 10} {by:.1f}Z" fill="{wing}" stroke="{INK}" stroke-width="5" opacity=".9"/>'
    s += ''.join(f'<path d="M{cx + 10} {by - 10:.1f} Q{cx + 50 + k * 14} {by - 60 - flap * 20 - k * 6:.1f} {cx + 90 + k * 8} {by - 70 - flap * 28:.1f}" stroke="#b8c86a" stroke-width="2.4" fill="none"/>' for k in range(3))
    # 后腿
    k = 0 if cast else math.sin(a) * .3
    s += stroke2(f'M{cx + 40} {by + 18:.1f} L{cx + 76} {by - 30:.1f} L{cx + 94} {gy - 4}', '#7a9a20', 9, 16)
    s += legs6(cx - 20, by + 34, 60, a, 18, 20, w=5.5, near=False)
    # 腹部
    s += f'<path d="M{cx - 50} {by + 10:.1f} Q{cx - 20} {by - 26:.1f} {cx + 100} {by + 6:.1f} Q{cx + 112} {by + 30:.1f} {cx + 90} {by + 40:.1f} Q{cx} {by + 56:.1f} {cx - 50} {by + 10:.1f}Z" fill="{p.g(body)}" stroke="{INK}" stroke-width="6"/>'
    s += ''.join(f'<path d="M{cx + 10 + i * 18} {by - 4 + i:.1f} q4 20 0 40" stroke="{drk(body, .35)}" stroke-width="3" fill="none"/>' for i in range(5))
    s += ''.join(f'<circle cx="{cx + 20 + i * 18}" cy="{by + 30:.1f}" r="4" fill="#FFC93C"/>' for i in range(4))
    s += hi(cx - 10, by - 6, 20, 6, .45)
    # 前翅
    s += f'<path d="M{cx - 20} {by - 10:.1f} Q{cx + 20} {by - 120 - flap * 34:.1f} {cx + 100} {by - 110 - flap * 38:.1f} Q{cx + 70} {by - 30:.1f} {cx - 10} {by + 6:.1f}Z" fill="{wing}" stroke="{INK}" stroke-width="5" opacity=".95"/>'
    s += ''.join(f'<path d="M{cx - 6} {by - 10:.1f} Q{cx + 30 + q * 14} {by - 70 - flap * 22 - q * 8:.1f} {cx + 70 + q * 8} {by - 96 - flap * 32:.1f}" stroke="#b8c86a" stroke-width="2.4" fill="none"/>' for q in range(3))
    s += stroke2(f'M{cx + 30} {by + 22:.1f} L{cx + 60} {by - 18:.1f} L{cx + 74} {gy - 4}', body, 9, 16)
    s += legs6(cx - 16, by + 36, 56, a + math.pi, 18, 20, w=5.5)
    # 头 + 冠
    hx, hy = cx - 62, by - 2
    s += f'<ellipse cx="{hx}" cy="{hy:.1f}" rx="32" ry="30" fill="{p.g(body)}" stroke="{INK}" stroke-width="6"/>'
    s += hi(hx - 10, hy - 16, 10, 5, .5)
    s += bug_eyes(hx - 16, hy - 4, 9, 'angry', -1, 18)
    s += f'<path d="M{hx - 24} {hy + 16:.1f} q8 6 16 0" stroke="{INK}" stroke-width="4" fill="none" stroke-linecap="round"/>'
    s += antenna(hx - 6, hy - 28, -2.3, 46, a, curl=6) + antenna(hx + 6, hy - 28, -1.9, 42, a + 1, curl=6)
    s += crown(p, hx + 2, hy - 28, 22)
    if cast:  # 身边一群小蝗虫
        for q in range(6):
            t = q * 1.05 + .4
            x, y = cx + math.cos(t) * 110, by - 40 + math.sin(t) * 70
            s += f'<g transform="translate({x:.1f} {y:.1f}) scale(.32) translate(-54 -62)">' + x_locust(q % 3)[0].replace('url(#', 'url(#') + '</g>'
        s_defs_extra = x_locust(0)[1]
        return s, p.out() + s_defs_extra, W
    return s, p.out(), W


def bx_surang(f, cast=False):
    """鼹鼠头领：大号鼹鼠，戴矿工头盔 + 矿灯、围着工具腰带、超大粉爪；施法 = 一头扎进土里震地，土块飞溅。"""
    p = Pen()
    a = ph(f)
    W = 220
    gy = 206
    cx = 112
    fur = '#5a3d30'
    bob = -abs(math.sin(a)) * 4 if not cast else 10
    s = shadow(cx, gy + 2, 76)
    if cast:
        s += f'<path d="M{cx - 96} {gy} Q{cx - 70} {gy - 40} {cx - 30} {gy - 36} Q{cx + 10} {gy - 48} {cx + 40} {gy - 24} Q{cx + 70} {gy - 30} {cx + 90} {gy}Z" fill="{p.g("#8a5a2b")}" stroke="{INK}" stroke-width="5"/>'
        s += ''.join(f'<path d="M{cx + dx} {gy - 60 + dy} l{sx} {sy} l8 4Z" fill="#8a5a2b" stroke="{INK}" stroke-width="2"/>' for dx, dy, sx, sy in [(-70, -10, -14, -14), (-30, -40, -4, -18), (20, -36, 10, -16), (60, -14, 16, -12)])
    by = gy - 64 + bob
    s += f'<path d="M{cx + 70} {by + 10:.1f} q26 0 30 20" stroke="{INK}" stroke-width="5" fill="none" stroke-linecap="round"/>'
    for side in (-1, 1):
        k = 0 if cast else math.sin(a) * side
        s += f'<ellipse cx="{cx + side * 30 + k * 10:.1f}" cy="{gy - 8}" rx="22" ry="11" fill="{p.g("#f0a0a8")}" stroke="{INK}" stroke-width="4"/>'
    s += f'<path d="M{cx - 72} {by + 20:.1f} Q{cx - 80} {by - 70:.1f} {cx + 6} {by - 76:.1f} Q{cx + 82} {by - 70:.1f} {cx + 78} {by + 20:.1f} Q{cx + 60} {by + 58:.1f} {cx} {by + 58:.1f} Q{cx - 60} {by + 58:.1f} {cx - 72} {by + 20:.1f}Z" fill="{p.g(fur)}" stroke="{INK}" stroke-width="6"/>'
    s += f'<path d="M{cx - 70} {by + 22:.1f} Q{cx} {by + 38:.1f} {cx + 76} {by + 22:.1f}" stroke="{INK}" stroke-width="14" fill="none"/><path d="M{cx - 70} {by + 22:.1f} Q{cx} {by + 38:.1f} {cx + 76} {by + 22:.1f}" stroke="#8a5a2b" stroke-width="8" fill="none"/>'
    s += ''.join(f'<rect x="{cx - 30 + k * 24}" y="{by + 24:.1f}" width="10" height="16" rx="2" fill="{p.g(["#9AA3B5", "#FFC93C", "#c9d6e8"][k])}" stroke="{INK}" stroke-width="2.4"/>' for k in range(3))
    s += hi(cx - 30, by - 50, 22, 10, .3)
    # 脸
    fx, fy = cx - 58, by - 20
    s += f'<ellipse cx="{fx}" cy="{fy:.1f}" rx="26" ry="20" fill="{p.g("#f0a0a8")}" stroke="{INK}" stroke-width="5"/>'
    s += f'<circle cx="{fx - 18}" cy="{fy - 4:.1f}" r="9" fill="#E84A7F" stroke="{INK}" stroke-width="3"/>'
    s += ''.join(f'<path d="M{fx - 10} {fy + 6 + k * 5:.1f} l-24 {k * 4 - 2}" stroke="{INK}" stroke-width="2"/>' for k in range(3))
    s += f'<circle cx="{fx + 22}" cy="{fy - 26:.1f}" r="5" fill="{INK}"/><circle cx="{fx + 40}" cy="{fy - 30:.1f}" r="5" fill="{INK}"/>'
    s += ln([(fx + 14, fy - 38), (fx + 28, fy - 32)], INK, 4) + ln([(fx + 48, fy - 42), (fx + 36, fy - 36)], INK, 4)
    # 头盔
    hx, hy = cx - 4, by - 66
    s += f'<path d="M{hx - 50} {hy + 16:.1f} Q{hx - 46} {hy - 40:.1f} {hx + 6} {hy - 42:.1f} Q{hx + 54} {hy - 40:.1f} {hx + 56} {hy + 16:.1f}Z" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="5"/>'
    s += f'<rect x="{hx - 60}" y="{hy + 10:.1f}" width="124" height="12" rx="6" fill="{p.g("#e0a520")}" stroke="{INK}" stroke-width="4"/>'
    s += f'<circle cx="{hx - 18}" cy="{hy - 14:.1f}" r="12" fill="#fff8d0" stroke="{INK}" stroke-width="4"/>'
    s += f'<path d="M{hx - 28} {hy - 14:.1f} L{hx - 90} {hy - 40:.1f} L{hx - 90} {hy + 14:.1f}Z" fill="#fff8d0" opacity="{.6 if cast else .35}"/>'
    s += hi(hx - 30, hy - 26, 10, 5, .55)
    # 爪
    for k in range(2):
        sw = (math.sin(a + k * math.pi) * 14) if not cast else (-20 + k * 40)
        x, y = cx - 50 + sw * .4 + k * 26, by + 40
        s += f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="18" ry="15" fill="{p.g("#f0a0a8")}" stroke="{INK}" stroke-width="4"/>'
        s += ''.join(f'<path d="M{x - 14:.1f} {y + dy:.1f} l-16 {dy * .4:.1f}" stroke="{INK}" stroke-width="8" stroke-linecap="round"/><path d="M{x - 14:.1f} {y + dy:.1f} l-16 {dy * .4:.1f}" stroke="#fbe8ea" stroke-width="4" stroke-linecap="round"/>' for dy in (-8, 0, 8))
    return s, p.out(), W


def bx_pala(f, cast=False):
    """霜甲虫王：冰蓝大甲虫，背上一圈冰晶王冠一样的冰柱，呼出寒气；施法 = 冰晶发亮、周身寒雾。"""
    p = Pen()
    a = ph(f)
    W = 220
    gy = 206
    cx = 116
    shell = '#4a9fd0'
    bob = -abs(math.sin(a)) * 4 if not cast else 0
    s = shadow(cx, gy + 2, 76)
    if cast:
        s += f'<circle cx="{cx}" cy="{gy - 80}" r="110" fill="{p.r("#bfefff", .55)}"/>'
    s += legs6(cx + 8, 150 + bob, 80, a + .4, 20, 22, w=6, near=False)
    s += f'<ellipse cx="{cx + 16}" cy="{124 + bob:.1f}" rx="68" ry="50" fill="{p.g(shell)}" stroke="{INK}" stroke-width="6"/>'
    for dx, h, w in [(-34, 30, 10), (-14, 46, 12), (10, 58, 14), (34, 44, 12), (54, 28, 9)]:
        x0, y0 = cx + 16 + dx, 82 + bob + abs(dx) * .25
        s += f'<path d="M{x0 - w} {y0 + 6:.1f} L{x0} {y0 - h:.1f} L{x0 + w} {y0 + 6:.1f}Z" fill="{p.g("#e8f8ff")}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
        s += ln([(x0 - 2, y0), (x0 - 2, y0 - h * .6)], '#ffffff', 2.6)
        if cast:
            s += f'<circle cx="{x0}" cy="{y0 - h:.1f}" r="10" fill="{p.r("#ffffff", .9)}"/>'
    s += ''.join(snow(cx + dx, 124 + dy + bob, 7, '#e8f8ff') for dx, dy in [(-20, 10), (30, 18), (50, -8)])
    s += hi(cx - 10, 106 + bob, 22, 8, .5) + rim(f'M{cx + 82} {120 + bob:.1f} Q{cx + 78} {150 + bob:.1f} {cx + 50} {166 + bob:.1f}', '#e0f8ff', 4)
    s += legs6(cx + 12, 160 + bob, 70, a, 18, 22, w=6)
    hx, hy = cx - 50, 130 + bob
    s += f'<ellipse cx="{hx}" cy="{hy:.1f}" rx="32" ry="28" fill="{p.g("#2f6f9e")}" stroke="{INK}" stroke-width="5"/>'
    s += bug_eyes(hx - 16, hy - 4, 8, 'angry', -1, 16)
    s += f'<path d="M{hx - 22} {hy + 14:.1f} q10 6 20 0" stroke="{INK}" stroke-width="4" fill="none" stroke-linecap="round"/>'
    s += antenna(hx - 6, hy - 26, -2.3, 30, a, tip='#e8f8ff', curl=4) + antenna(hx + 6, hy - 26, -1.9, 28, a + 1, tip='#e8f8ff', curl=4)
    br = 3 if cast else 1
    for k in range(3 * br):
        s += f'<circle cx="{hx - 40 - k * 12 - f * 3}" cy="{hy + 8 - k * 3 + (k % 2) * 6}" r="{7 + k * 1.6:.1f}" fill="#eef8ff" stroke="#b8d8ec" stroke-width="2" opacity="{max(.2, .9 - k * .12):.2f}"/>'
    return s, p.out(), W


def bx_deemak(f, cast=False):
    """白蚁女王：最终 Boss。巨大的一节一节奶白色肚子（一呼一吸地鼓）、小小的橙色头戴金冠、细腿；施法 = 肚子发光、身边冒出小螨虫。图块 280。"""
    p = Pen()
    a = ph(f)
    W = 280
    gy = 266
    cx = 160
    s = shadow(cx - 10, gy + 2, 110, .26)
    pulse = 1 + math.sin(a) * .03 + (.06 if cast else 0)
    by = 170
    # 肚子
    s += f'<g transform="translate({cx + 22} {by}) scale({pulse:.3f}) translate({-cx - 22} {-by})">'
    s += f'<ellipse cx="{cx + 22}" cy="{by}" rx="88" ry="62" fill="{p.g("#f3e2c0")}" stroke="{INK}" stroke-width="7"/>'
    for k in range(6):
        x = cx - 46 + k * 27
        h = 58 - abs(k - 2.5) * 8
        s += f'<path d="M{x} {by - h:.1f} Q{x + 8} {by:.1f} {x} {by + h:.1f}" stroke="#d9b880" stroke-width="5" fill="none"/>'
    s += ''.join(f'<circle cx="{cx - 30 + k * 30}" cy="{by + 30 - (k % 2) * 8}" r="5" fill="#FFC93C" opacity=".8"/>' for k in range(6))
    if cast:
        s += f'<ellipse cx="{cx + 22}" cy="{by}" rx="70" ry="44" fill="{p.r("#FFC93C", .45)}"/>'
    s += hi(cx - 20, by - 40, 40, 14, .45, -5)
    s += rim(f'M{cx + 104} {by - 20} Q{cx + 108} {by + 20} {cx + 82} {by + 48}', '#ffe9c0', 5)
    s += '</g>'
    # 腿
    s += legs6(cx - 70, by + 24, 60, a, 20, 26, w=6)
    # 胸 + 头
    tx, ty = cx - 78, by - 6
    s += f'<ellipse cx="{tx}" cy="{ty}" rx="30" ry="24" fill="{p.g("#e8c890")}" stroke="{INK}" stroke-width="5"/>'
    hx, hy = tx - 28, ty - 14 + math.sin(a) * 2
    s += f'<ellipse cx="{hx}" cy="{hy:.1f}" rx="30" ry="26" fill="{p.g("#e08a3a")}" stroke="{INK}" stroke-width="6"/>'
    s += hi(hx - 8, hy - 14, 10, 5, .5)
    for side in (-1, 1):
        d = f'M{hx - 22} {hy + 8 + side * 6:.1f} Q{hx - 38} {hy + 12 + side * 18:.1f} {hx - 46} {hy + 4 + side * 4:.1f}'
        s += f'<path d="{d}" stroke="{INK}" stroke-width="11" fill="none" stroke-linecap="round"/><path d="{d}" stroke="#8a4a1a" stroke-width="5" fill="none" stroke-linecap="round"/>'
    s += bug_eyes(hx - 16, hy - 4, 8, 'angry', -1, 16)
    s += antenna(hx - 4, hy - 24, -2.3, 30, a, curl=4) + antenna(hx + 8, hy - 24, -1.9, 28, a + 1, curl=4)
    s += crown(p, hx + 4, hy - 24, 22)
    if cast:
        for q in range(4):
            t = q * 1.4 + .3
            x, y = cx + 30 + math.cos(t) * 120, gy - 20 - abs(math.sin(t)) * 40
            body, d = x_mite(q % 3)[:2]
            s += f'<g transform="translate({x:.1f} {y:.1f}) scale(.8) translate(-28 -48)">{body}</g>'
        return s, p.out() + d, W
    return s, p.out(), W


# ═══════════════ 掉落道具（72×72，中心对齐）：底下一圈光晕 + 亮色图标，一眼看出能点
DS = 72


def drop_base(p, col):
    return (f'<circle cx="36" cy="36" r="34" fill="{p.r(col, .75)}"/>'
            f'<circle cx="36" cy="36" r="27" fill="#fff8e6" opacity=".55" stroke="{col}" stroke-width="3"/>'
            + ''.join(f'<path d="M{36 + math.cos(t) * 30:.1f} {36 + math.sin(t) * 30:.1f} l{math.cos(t) * 5:.1f} {math.sin(t) * 5:.1f}" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".9"/>' for t in [k * math.pi / 4 + .39 for k in range(8)]))


def d_pouch():
    p = Pen()
    s = drop_base(p, '#FFC93C')
    s += f'<path d="M22 34 Q16 58 36 58 Q56 58 50 34 Q44 28 36 28 Q28 28 22 34Z" fill="{p.g("#c98a52")}" stroke="{INK}" stroke-width="3.4"/>'
    s += f'<path d="M26 30 Q36 34 46 30" stroke="#E84A7F" stroke-width="4" fill="none" stroke-linecap="round"/>'
    s += f'<path d="M28 26 L24 16 L32 22 L36 14 L40 22 L48 16 L44 26Z" fill="{p.g("#c98a52")}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
    s += ''.join(f'<circle cx="{x}" cy="{y}" r="6" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="2.2"/>' for x, y in [(30, 46), (42, 48)])
    s += hi(28, 40, 3, 6, .45, 15)
    return s, p.out()


def d_josh():
    """加速灯：黄铜提灯 + 火苗 + 上箭头。"""
    p = Pen()
    s = drop_base(p, '#FF9F1C')
    s += f'<path d="M26 26 L46 26 L50 54 L22 54Z" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="3.4" stroke-linejoin="round"/>'
    s += f'<path d="M36 50 Q26 42 34 32 Q36 40 40 36 Q46 44 36 50Z" fill="{p.g("#F2542D")}" stroke="{INK}" stroke-width="2"/>'
    s += f'<path d="M36 47 Q32 43 36 38 Q40 43 36 47Z" fill="#FFF27A"/>'
    s += f'<rect x="22" y="20" width="28" height="7" rx="3" fill="{p.g("#c9962a")}" stroke="{INK}" stroke-width="2.6"/><path d="M28 20 Q36 10 44 20" stroke="{INK}" stroke-width="3" fill="none"/>'
    s += f'<path d="M52 30 l5 -7 l5 7 M57 23 l0 14" stroke="#5BBA47" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
    return s, p.out()


def d_chill():
    """冰罐：蓝色陶罐冒寒气、结霜。"""
    p = Pen()
    s = drop_base(p, '#8FE3FF')
    s += f'<path d="M26 28 Q16 40 22 52 Q28 60 36 60 Q44 60 50 52 Q56 40 46 28Z" fill="{p.g("#4fb7d9")}" stroke="{INK}" stroke-width="3.4"/>'
    s += f'<rect x="26" y="22" width="20" height="8" rx="3" fill="{p.g("#2f7fb0")}" stroke="{INK}" stroke-width="2.6"/>'
    s += snow(36, 44, 8, '#ffffff')
    s += ''.join(f'<circle cx="{30 + k * 7}" cy="{16 - k * 3}" r="{4 + k}" fill="#eef8ff" stroke="#b8d8ec" stroke-width="1.4"/>' for k in range(3))
    s += hi(28, 38, 3, 7, .5, 15)
    return s, p.out()


def d_patakha():
    """鞭炮：三根红鞭炮捆一起，引信冒火星。"""
    p = Pen()
    s = drop_base(p, '#F2542D')
    for k, (x, rot) in enumerate([(28, -12), (36, 0), (44, 12)]):
        s += f'<g transform="rotate({rot} {x} 50)"><rect x="{x - 6}" y="26" width="12" height="32" rx="4" fill="{p.g("#E84A3A")}" stroke="{INK}" stroke-width="3"/><rect x="{x - 6}" y="32" width="12" height="4" fill="#FFC93C"/></g>'
    s += f'<path d="M24 46 L48 46" stroke="#c99a5b" stroke-width="4"/>'
    s += f'<path d="M36 26 q2 -6 -2 -12" stroke="{INK}" stroke-width="2.4" fill="none"/>'
    s += ''.join(f'<path d="M34 13 l{math.cos(t) * 7:.1f} {math.sin(t) * 7:.1f}" stroke="#FFF27A" stroke-width="2.4" stroke-linecap="round"/>' for t in [k * 1.26 for k in range(5)])
    s += f'<circle cx="34" cy="13" r="3" fill="#fff"/>'
    return s, p.out()


def d_bijli():
    """闪电瓶：玻璃瓶里关着一道闪电。"""
    p = Pen()
    s = drop_base(p, '#FFF27A')
    s += f'<path d="M30 20 L30 28 Q18 36 20 48 Q22 60 36 60 Q50 60 52 48 Q54 36 42 28 L42 20Z" fill="#dff6ff" fill-opacity=".85" stroke="{INK}" stroke-width="3.4"/>'
    s += f'<rect x="27" y="15" width="18" height="7" rx="3" fill="{p.g("#8a5a2b")}" stroke="{INK}" stroke-width="2.4"/>'
    s += f'<path d="M38 30 L28 44 L36 44 L32 56 L46 40 L38 40Z" fill="{p.g("#FFF27A")}" stroke="{INK}" stroke-width="2.4" stroke-linejoin="round"/>'
    s += hi(25, 42, 3, 8, .7, 10)
    return s, p.out()


def d_dawa():
    """药：红色心形药瓶（+1 心）。"""
    p = Pen()
    s = drop_base(p, '#E84A7F')
    s += f'<rect x="30" y="14" width="12" height="10" rx="3" fill="{p.g("#9AA3B5")}" stroke="{INK}" stroke-width="2.6"/>'
    s += f'<path d="M36 60 C14 46 14 30 24 26 C30 23 36 28 36 30 C36 28 42 23 48 26 C58 30 58 46 36 60Z" fill="{p.g("#E84A7F")}" stroke="{INK}" stroke-width="3.4" stroke-linejoin="round"/>'
    s += f'<path d="M36 36 L36 50 M29 43 L43 43" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>'
    s += hi(27, 33, 4, 3, .6)
    return s, p.out()


def d_bori():
    """沙袋：两袋叠起来（堵路）。"""
    p = Pen()
    s = drop_base(p, '#d9a066')
    for x, y in [(26, 46), (46, 46), (36, 32)]:
        s += f'<path d="M{x - 13} {y + 6} Q{x - 15} {y - 8} {x} {y - 8} Q{x + 15} {y - 8} {x + 13} {y + 6} Q{x} {y + 12} {x - 13} {y + 6}Z" fill="{p.g("#d9b475")}" stroke="{INK}" stroke-width="3"/>'
        s += f'<path d="M{x - 6} {y - 7} l3 4 l3 -4 l3 4" stroke="{drk("#d9b475", .4)}" stroke-width="1.8" fill="none"/>'
    return s, p.out()


def d_magnet():
    """磁铁：红色马蹄磁铁 + 吸过来的金币。"""
    p = Pen()
    s = drop_base(p, '#FFC93C')
    s += f'<path d="M22 22 L22 40 Q22 58 38 58 Q54 58 54 40 L54 22 L44 22 L44 40 Q44 48 38 48 Q32 48 32 40 L32 22Z" fill="{p.g("#E84A3A")}" stroke="{INK}" stroke-width="3.2" stroke-linejoin="round"/>'
    s += f'<rect x="22" y="16" width="10" height="8" fill="#dfe7f2" stroke="{INK}" stroke-width="2.4"/><rect x="44" y="16" width="10" height="8" fill="#dfe7f2" stroke="{INK}" stroke-width="2.4"/>'
    s += f'<circle cx="58" cy="12" r="6" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="2"/><path d="M48 14 l-4 1 M49 9 l-4 -1" stroke="#FFC93C" stroke-width="2" stroke-linecap="round"/>'
    s += hi(25, 36, 2.5, 6, .5, 0)
    return s, p.out()


def d_scroll():
    """卷轴：金边卷轴 + 红色蜡封 + 上箭头（武器升一级）。"""
    p = Pen()
    s = drop_base(p, '#7B4FC9')
    s += f'<rect x="18" y="22" width="36" height="30" rx="4" fill="{p.g("#fff4dc")}" stroke="{INK}" stroke-width="3"/>'
    s += f'<rect x="14" y="18" width="8" height="38" rx="4" fill="{p.g("#c9962a")}" stroke="{INK}" stroke-width="2.6"/><rect x="50" y="18" width="8" height="38" rx="4" fill="{p.g("#c9962a")}" stroke="{INK}" stroke-width="2.6"/>'
    s += f'<path d="M29 40 l7 -10 l7 10 M36 30 l0 16" stroke="#7B4FC9" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
    s += f'<circle cx="44" cy="50" r="6" fill="{p.g("#E84A3A")}" stroke="{INK}" stroke-width="2"/>'
    return s, p.out()


def d_bucket():
    p = Pen()
    s = drop_base(p, '#7FD1F2')
    s += f'<path d="M20 30 L26 58 L46 58 L52 30Z" fill="{p.g("#9AA3B5")}" stroke="{INK}" stroke-width="3.2" stroke-linejoin="round"/>'
    s += f'<ellipse cx="36" cy="30" rx="16" ry="5" fill="{p.g("#7FD1F2")}" stroke="{INK}" stroke-width="3"/>'
    s += f'<path d="M20 30 Q36 6 52 30" stroke="{INK}" stroke-width="3" fill="none"/>'
    s += f'<path d="M50 26 Q58 30 56 40 Q54 46 50 44 Q48 38 50 26Z" fill="#7FD1F2" stroke="{INK}" stroke-width="2"/>'
    s += hi(27, 42, 2.5, 7, .45, 0)
    return s, p.out()


def d_khaad():
    """肥料袋：麻袋 + 绿叶标 + 冒出小芽。"""
    p = Pen()
    s = drop_base(p, '#5BBA47')
    s += f'<path d="M20 26 Q16 54 24 60 L48 60 Q56 54 52 26 Q36 20 20 26Z" fill="{p.g("#c9a46a")}" stroke="{INK}" stroke-width="3.2"/>'
    s += f'<path d="M36 52 Q26 46 30 36 Q40 40 36 52Z" fill="{p.g("#5BBA47")}" stroke="{INK}" stroke-width="2.2"/><path d="M36 52 Q46 46 44 38 Q36 42 36 52Z" fill="{p.g("#7fd46a")}" stroke="{INK}" stroke-width="2.2"/>'
    s += f'<path d="M30 22 q-2 -8 4 -10 M42 22 q2 -8 -4 -10" stroke="#5BBA47" stroke-width="3" fill="none" stroke-linecap="round"/>'
    s += f'<path d="M22 26 Q36 32 50 26" stroke="{INK}" stroke-width="2.4" fill="none"/>'
    return s, p.out()


def d_spray():
    """杀虫喷雾：喷壶 + 喷出的雾。"""
    p = Pen()
    s = drop_base(p, '#9bd04a')
    s += f'<rect x="28" y="28" width="20" height="32" rx="6" fill="{p.g("#5BBA47")}" stroke="{INK}" stroke-width="3.2"/>'
    s += f'<rect x="31" y="20" width="14" height="10" rx="3" fill="{p.g("#9AA3B5")}" stroke="{INK}" stroke-width="2.6"/>'
    s += f'<path d="M31 22 L20 18 L20 24 L31 26" fill="{p.g("#9AA3B5")}" stroke="{INK}" stroke-width="2.4" stroke-linejoin="round"/>'
    s += f'<path d="M45 24 Q52 26 50 34" stroke="{INK}" stroke-width="3" fill="none"/>'
    s += ''.join(f'<circle cx="{16 - k * 3}" cy="{20 + (k - 1) * 6}" r="{3 + k}" fill="#d8f0b0" stroke="#9bd04a" stroke-width="1.4"/>' for k in range(3))
    s += f'<path d="M33 40 l10 10 M43 40 l-10 10" stroke="#fff" stroke-width="3" stroke-linecap="round"/>'
    return s, p.out()


def d_scare():
    """稻草人：草帽 + 布袋脸 + 横杆。"""
    p = Pen()
    s = drop_base(p, '#FF9F1C')
    s += stroke2('M36 34 L36 62', '#8a5a2b', 4, 7) + stroke2('M16 44 L56 44', '#8a5a2b', 4, 7)
    s += f'<path d="M20 40 l-6 6 M52 40 l6 6" stroke="#e8c070" stroke-width="3" stroke-linecap="round"/>'
    s += f'<circle cx="36" cy="30" r="12" fill="{p.g("#e8d0a0")}" stroke="{INK}" stroke-width="3"/>'
    s += f'<path d="M31 28 l3 3 m0 -3 l-3 3 M39 28 l3 3 m0 -3 l-3 3" stroke="{INK}" stroke-width="2"/><path d="M31 35 q5 3 10 0" stroke="{INK}" stroke-width="2" fill="none"/>'
    s += f'<path d="M18 22 Q36 26 54 22 L46 20 Q36 4 26 20Z" fill="{p.g("#e8c070")}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
    return s, p.out()


def d_rain():
    """雨云：一朵白云下着雨。"""
    p = Pen()
    s = drop_base(p, '#7FD1F2')
    s += ''.join(f'<path d="M{x} 46 l-3 9" stroke="#4fb7d9" stroke-width="3.4" stroke-linecap="round"/>' for x in (26, 36, 46))
    s += ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{p.g("#ffffff")}" stroke="{INK}" stroke-width="3"/>' for x, y, r in [(26, 36, 10), (38, 30, 13), (50, 37, 9)])
    s += f'<rect x="20" y="34" width="34" height="11" rx="5" fill="#ffffff"/><path d="M17 40 Q17 46 26 46 L50 46 Q58 46 58 40" stroke="{INK}" stroke-width="3" fill="none"/>'
    return s, p.out()


def d_thanda():
    """冰露：一颗结冰的大水滴。"""
    p = Pen()
    s = drop_base(p, '#8FE3FF')
    s += f'<path d="M36 12 Q20 34 20 44 Q20 60 36 60 Q52 60 52 44 Q52 34 36 12Z" fill="{p.g("#bfefff")}" stroke="{INK}" stroke-width="3.4"/>'
    s += snow(36, 44, 9, '#4fb7d9')
    s += hi(29, 38, 3, 7, .7, 15)
    return s, p.out()


def d_golden():
    """金种子：发光的金色种子（作物升一级）。"""
    p = Pen()
    s = drop_base(p, '#FFC93C')
    s += f'<path d="M36 14 Q54 30 48 50 Q42 60 36 60 Q30 60 24 50 Q18 30 36 14Z" fill="{p.g("#FFC93C")}" stroke="{INK}" stroke-width="3.4"/>'
    s += f'<path d="M36 22 Q40 40 36 56" stroke="#e0a520" stroke-width="2.4" fill="none"/>'
    s += f'<path d="M50 14 l2 5 l5 1 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -1Z" fill="#fff"/>'
    s += hi(30, 32, 3, 8, .6, 15)
    return s, p.out()


# ═══════════════ 陷阱、预警、技能特效
def t_net():
    """网：罩住武器的绳网（120×120，盖在炮位上）。"""
    p = Pen()
    s = ''
    for k in range(-3, 4):
        s += f'<path d="M{60 + k * 14} 10 Q{60 + k * 18} 60 {60 + k * 15} 112" stroke="{INK}" stroke-width="5.5" fill="none"/><path d="M{60 + k * 14} 10 Q{60 + k * 18} 60 {60 + k * 15} 112" stroke="#d9b475" stroke-width="3" fill="none"/>'
        s += f'<path d="M8 {60 + k * 14} Q60 {60 + k * 18} 112 {60 + k * 15}" stroke="{INK}" stroke-width="5.5" fill="none"/><path d="M8 {60 + k * 14} Q60 {60 + k * 18} 112 {60 + k * 15}" stroke="#d9b475" stroke-width="3" fill="none"/>'
    s += ''.join(f'<circle cx="{x}" cy="{y}" r="6" fill="{p.g("#9AA3B5")}" stroke="{INK}" stroke-width="2.4"/>' for x, y in [(14, 14), (106, 14), (14, 106), (106, 106)])
    return f'<g clip-path="url(#nc)">{s}</g>', p.out() + '<clipPath id="nc"><rect x="6" y="6" width="108" height="108" rx="22"/></clipPath>', 120


def t_rock():
    """落石：大圆石，带裂纹和碎屑（占住空炮位）。"""
    p = Pen()
    s = shadow(50, 88, 38, .3)
    s += f'<path d="M14 72 Q8 38 34 24 Q58 12 80 30 Q96 46 88 74 Q78 92 50 90 Q22 90 14 72Z" fill="{p.g("#9a9488")}" stroke="{INK}" stroke-width="5"/>'
    s += ln([(40, 36), (48, 50), (42, 62)], drk('#9a9488', .5), 3) + ln([(70, 58), (62, 70)], drk('#9a9488', .5), 3)
    s += hi(36, 38, 12, 6, .4)
    s += ''.join(f'<path d="M{x} {y} l6 -4 l4 5Z" fill="#9a9488" stroke="{INK}" stroke-width="1.8"/>' for x, y in [(6, 88), (88, 90), (20, 94)])
    return s, p.out(), 100


def t_mark():
    """预警圈：红色虚线圈 + 感叹号（128×128，可缩放）。"""
    p = Pen()
    s = f'<circle cx="64" cy="64" r="56" fill="#F2542D" opacity=".18"/>'
    s += f'<circle cx="64" cy="64" r="56" fill="none" stroke="#F2542D" stroke-width="7" stroke-dasharray="18 10"/>'
    s += f'<circle cx="64" cy="64" r="20" fill="#F2542D" stroke="{INK}" stroke-width="3.5"/><path d="M64 52 L64 67" stroke="#fff" stroke-width="5.5" stroke-linecap="round"/><circle cx="64" cy="75" r="3.2" fill="#fff"/>'
    return s, p.out(), 128


def t_fog():
    """一团雾（160×100，可平铺叠在路上）。"""
    p = Pen()
    s = ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#eef3fb" opacity="{o}"/>' for x, y, r, o in [(40, 60, 34, .7), (80, 46, 40, .75), (122, 60, 32, .7), (60, 70, 30, .6), (104, 72, 28, .6)])
    s += ''.join(f'<path d="M{x} {y} q14 -8 28 0" stroke="#ffffff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/>' for x, y in [(40, 50), (84, 38), (108, 58)])
    return f'<g filter="url(#fb)">{s}</g>', p.out() + '<filter id="fb"><feGaussianBlur stdDeviation="3"/></filter>', 160, 100


def t_mud():
    """泥水坑（140×70，铺在路上，敌人走上去变快 = 滑）。"""
    p = Pen()
    s = f'<path d="M8 38 Q10 12 46 14 Q70 4 98 14 Q134 16 132 40 Q130 62 92 60 Q66 68 40 60 Q6 62 8 38Z" fill="{p.g("#6b4a2a")}" stroke="{INK}" stroke-width="3.6" opacity=".92"/>'
    s += f'<path d="M24 32 Q60 22 112 30" stroke="#a87a4a" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/>'
    s += ''.join(f'<ellipse cx="{x}" cy="{y}" rx="{r}" ry="{r * .45:.1f}" fill="none" stroke="#c99a6a" stroke-width="2" opacity=".8"/>' for x, y, r in [(46, 44, 10), (90, 40, 8), (110, 50, 6)])
    s += hi(40, 28, 12, 3, .45, 0)
    return s, p.out(), 140, 70


def t_weed():
    """杂草：一丛乱长的野草 + 小刺花（88×112，长在菜园格子里）。"""
    p = Pen()
    s = shadow(44, 96, 30, .25)
    for k in range(9):
        x = 16 + k * 7
        h = 40 + (k * 37 % 30)
        lean = (k - 4) * 3
        col = ['#3f8f3a', '#5BBA47', '#2f7a2f'][k % 3]
        s += f'<path d="M{x} 96 Q{x + lean * .5} {96 - h * .6} {x + lean} {96 - h}" stroke="{INK}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M{x} 96 Q{x + lean * .5} {96 - h * .6} {x + lean} {96 - h}" stroke="{col}" stroke-width="3.5" fill="none" stroke-linecap="round"/>'
    for x, y in [(30, 46), (58, 40)]:
        s += f'<circle cx="{x}" cy="{y}" r="7" fill="{p.g("#9b4fd6")}" stroke="{INK}" stroke-width="2.4"/>' + ''.join(f'<path d="M{x} {y} l{math.cos(t) * 10:.1f} {math.sin(t) * 10:.1f}" stroke="#9b4fd6" stroke-width="2" stroke-linecap="round"/>' for t in [k * math.pi / 3 for k in range(6)])
    return s, p.out(), 88, 112


def t_hole():
    """地洞：作物底下裂开的黑洞，边上土块（88×60，压在格子下半部）。"""
    p = Pen()
    s = f'<ellipse cx="44" cy="34" rx="36" ry="18" fill="{p.g("#8a5a2b")}" stroke="{INK}" stroke-width="4"/>'
    s += f'<ellipse cx="44" cy="36" rx="26" ry="11" fill="#1d1a2e"/>'
    s += f'<path d="M22 38 Q44 50 66 38" stroke="#3a2a20" stroke-width="3" fill="none"/>'
    s += ''.join(f'<path d="M{x} {y} l7 -5 l4 6Z" fill="#a87a4a" stroke="{INK}" stroke-width="1.8"/>' for x, y in [(8, 30), (74, 26), (40, 16)])
    s += f'<circle cx="38" cy="36" r="2.6" fill="#FFC93C"/><circle cx="46" cy="36" r="2.6" fill="#FFC93C"/>'
    return s, p.out(), 88, 60


def t_frost():
    """结冰盖：半透明冰块罩（88×112，盖在作物上）。"""
    p = Pen()
    s = f'<path d="M10 104 L8 34 L26 12 L62 10 L80 30 L80 104Z" fill="#bfefff" opacity=".6" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"/>'
    s += f'<path d="M10 104 L8 34 L26 12 L62 10 L80 30 L80 104Z" fill="none" stroke="#5fb6e0" stroke-width="2" stroke-linejoin="round"/>'
    s += ln([(26, 12), (34, 40), (28, 70)], '#ffffff', 3) + ln([(62, 10), (56, 44)], '#ffffff', 2.4)
    s += hi(24, 34, 6, 18, .7, 10)
    s += snow(64, 80, 8, '#ffffff')
    return s, p.out(), 88, 112


def t_hail():
    """冰雹粒（32×32）。"""
    p = Pen()
    s = f'<path d="M16 3 L27 10 L28 22 L16 29 L5 22 L4 10Z" fill="{p.g("#dff6ff")}" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round"/>' + hi(12, 11, 3, 2, .8)
    return s, p.out(), 32


def fx_bolt():
    """一道从天而降的闪电（60×200，底部是落点）。"""
    p = Pen()
    d = 'M34 0 L18 70 L34 70 L14 140 L30 140 L22 200 L48 118 L32 118 L50 52 L34 52 L44 0Z'
    s = f'<path d="{d}" fill="#FFF27A" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
    s += f'<path d="M34 4 L24 66" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>'
    return f'<g filter="url(#gl)">{s}</g>', p.out() + '<filter id="gl" x="-50%" y="-10%" width="200%" height="120%"><feGaussianBlur in="SourceAlpha" stdDeviation="4" result="b"/><feFlood flood-color="#8FE3FF"/><feComposite in2="b" operator="in" result="g"/><feMerge><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge></filter>', 60, 200


def fx_sand():
    """沙暴一团（120×120，旋着的沙）。"""
    p = Pen()
    s = ''
    for k in range(5):
        r = 18 + k * 9
        s += f'<path d="M{60 - r} 60 A{r} {r * .6:.1f} 0 1 1 {60 + r * .7:.1f} {60 + r * .4:.1f}" stroke="{["#f0cf8a", "#e3b56a", "#d9b475", "#c9a46a", "#e8c98f"][k]}" stroke-width="{9 - k}" fill="none" stroke-linecap="round" opacity="{.95 - k * .12:.2f}"/>'
    s += ''.join(f'<circle cx="{60 + math.cos(t) * 50:.1f}" cy="{60 + math.sin(t) * 30:.1f}" r="3" fill="#c9a46a"/>' for t in [k * .9 for k in range(7)])
    return s, p.out(), 120


def fx_gas():
    """臭气团（96×96，黄绿）。"""
    p = Pen()
    s = ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#b8e070" opacity="{o}"/>' for x, y, r, o in [(48, 50, 34, .55), (30, 40, 20, .6), (66, 38, 22, .6), (48, 30, 18, .55)])
    s += ''.join(f'<path d="M{x} {y} q6 -6 0 -12 q-6 -6 0 -12" stroke="#7a9a20" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/>' for x, y in [(36, 62), (56, 58)])
    return f'<g filter="url(#gb)">{s}</g>', p.out() + '<filter id="gb"><feGaussianBlur stdDeviation="2"/></filter>', 96


def fx_slime():
    """黏液一滩（88×40，蜗牛留在格子上的）。"""
    p = Pen()
    s = f'<path d="M6 22 Q8 8 30 10 Q50 4 70 10 Q86 14 82 26 Q76 36 46 34 Q10 36 6 22Z" fill="#bfefb0" opacity=".75" stroke="#8fd080" stroke-width="2"/>'
    s += ''.join(f'<circle cx="{x}" cy="{y}" r="2.4" fill="#fff" opacity=".9"/>' for x, y in [(24, 18), (50, 14), (66, 22)])
    return s, p.out(), 88, 40


def fx_fog():
    """一小团雾（64×64，飘起来用）。"""
    p = Pen()
    s = f'<circle cx="32" cy="32" r="28" fill="{p.r("#eef3fb", .9)}"/>'
    return s, p.out(), 64


# ═══════════════ 第二章背景（720×1280，几何和第一章完全一致）
def bg_qila2():
    """雨夜山城：深蓝夜空 + 月亮 + 远山剪影；湿石板路（路线 QPATH 不变）+ 路边灯笼；城墙换深色石墙，城门两侧挂灯笼；雨丝。"""
    W_, H_ = 720, 1280
    rnd = random.Random(52)
    road = 'M' + ' L'.join(f'{x} {y}' for x, y in QPATH)
    s = f'<rect width="{W_}" height="{H_}" fill="url(#sky2)"/>'
    # 月亮 + 云
    s += f'<circle cx="560" cy="70" r="70" fill="url(#moonglow)"/><circle cx="560" cy="70" r="30" fill="#f4f0d8"/><circle cx="548" cy="62" r="6" fill="#e0dcc0"/><circle cx="570" cy="80" r="4" fill="#e0dcc0"/>'
    s += ''.join(f'<g opacity=".85"><ellipse cx="{x}" cy="{y}" rx="60" ry="14" fill="#3a4a78"/><ellipse cx="{x + 24}" cy="{y - 9}" rx="34" ry="14" fill="#3a4a78"/></g>' for x, y in [(160, 60), (470, 104), (650, 40)])
    # 远山（两层）
    s += '<path d="M0 170 L60 120 L130 150 L210 96 L300 146 L380 110 L470 150 L560 104 L640 140 L720 116 L720 200 L0 200Z" fill="#26355e"/>'
    s += '<path d="M0 190 L90 150 L170 176 L260 140 L350 178 L450 146 L540 180 L630 150 L720 172 L720 220 L0 220Z" fill="#2c4068"/>'
    # 远处山上的小城楼剪影 + 窗灯
    s += '<path d="M600 150 L600 122 L612 122 L612 112 L624 112 L624 122 L640 122 L640 150Z" fill="#1d2b4e"/><rect x="616" y="130" width="6" height="7" fill="#FFC93C"/>'
    # 地面（湿草地）
    s += f'<rect y="140" width="{W_}" height="560" fill="url(#grass2)"/>'
    s += ''.join(f'<path d="M{x:.0f} {y:.0f} q3 -10 6 0 q3 -8 6 0" stroke="#4a7a5a" stroke-width="2.5" fill="none" opacity=".55"/>' for x, y in ((rnd.uniform(0, W_), rnd.uniform(200, 680)) for _ in range(90)))
    # 石板路：深色描边 + 湿石板 + 石缝 + 积水反光
    s += f'<path d="{road}" stroke="#141a33" stroke-width="96" fill="none" stroke-linejoin="round" opacity=".95"/>'
    s += f'<path d="{road}" stroke="#6f7a98" stroke-width="86" fill="none" stroke-linejoin="round"/>'
    s += f'<path d="{road}" stroke="#5c6688" stroke-width="86" fill="none" stroke-linejoin="round" stroke-dasharray="40 4"/>'
    s += f'<path d="{road}" stroke="#4d5778" stroke-width="2" fill="none" stroke-linejoin="round" stroke-dasharray="3 26" transform="translate(0 -22)"/>'
    s += f'<path d="{road}" stroke="#4d5778" stroke-width="2" fill="none" stroke-linejoin="round" stroke-dasharray="3 26" transform="translate(0 22)"/>'
    for x, y, w in [(150, 236, 60), (430, 240, 50), (590, 330, 20), (350, 412, 70), (130, 500, 20), (250, 588, 54)]:
        s += f'<ellipse cx="{x}" cy="{y}" rx="{w / 2}" ry="7" fill="#a8b8e0" opacity=".45"/><ellipse cx="{x - w * .15:.0f}" cy="{y - 1}" rx="{w * .2:.0f}" ry="2" fill="#ffe9b0" opacity=".6"/>'
    # 松树（暗色）
    for x, y in [(60, 330), (680, 330), (40, 500), (690, 520), (260, 500), (470, 330), (520, 520)]:
        s += (f'<ellipse cx="{x}" cy="{y + 34}" rx="30" ry="7" fill="#0f1530" opacity=".35"/>'
              f'<rect x="{x - 5}" y="{y + 8}" width="10" height="26" rx="3" fill="#4a3a3a" stroke="#141a33" stroke-width="3"/>'
              f'<path d="M{x} {y - 50} L{x + 28} {y + 12} L{x - 28} {y + 12}Z" fill="#2f5a4a" stroke="#141a33" stroke-width="4" stroke-linejoin="round"/>'
              f'<path d="M{x} {y - 50} L{x + 22} {y - 8} L{x - 22} {y - 8}Z" fill="#3a6e58" stroke="#141a33" stroke-width="3" stroke-linejoin="round"/>'
              f'<path d="M{x - 4} {y - 40} L{x - 14} {y - 14}" stroke="#7ab8a0" stroke-width="3" stroke-linecap="round" opacity=".6"/>')
    # 路边灯笼柱（暖光）
    for x, y in [(40, 290), (320, 290), (650, 300), (200, 360), (480, 470), (70, 640), (290, 650), (420, 640)]:
        s += (f'<circle cx="{x}" cy="{y - 26}" r="46" fill="url(#lamp)"/>'
              f'<rect x="{x - 3}" y="{y - 20}" width="6" height="34" fill="#2a2440" stroke="#141a33" stroke-width="2"/>'
              f'<path d="M{x - 9} {y - 36} L{x + 9} {y - 36} L{x + 7} {y - 18} L{x - 7} {y - 18}Z" fill="#FFC93C" stroke="#141a33" stroke-width="3" stroke-linejoin="round"/>'
              f'<rect x="{x - 11}" y="{y - 41}" width="22" height="6" rx="2" fill="#a3324f" stroke="#141a33" stroke-width="2"/>')
    # 城墙：深色石块
    s += f'<rect y="700" width="{W_}" height="580" fill="#4a5070"/>'
    for row, y in enumerate(range(700, 1280, 44)):
        off = 0 if row % 2 == 0 else 44
        for x in range(-44 + off, W_ + 44, 88):
            s += f'<rect x="{x + 3}" y="{y + 3}" width="82" height="38" rx="6" fill="#5c6488" opacity="{rnd.uniform(.5, .95):.2f}"/>'
            if rnd.random() < .25:
                s += f'<path d="M{x + 10} {y + 6} q20 -4 40 0" stroke="#3f8f6a" stroke-width="3" fill="none" opacity=".6"/>'
    s += f'<rect y="700" width="{W_}" height="12" fill="#141a33" opacity=".45"/>'
    s += ''.join(f'<rect x="{x}" y="664" width="56" height="44" rx="6" fill="#6a7398" stroke="#141a33" stroke-width="4"/><rect x="{x + 6}" y="668" width="44" height="6" rx="3" fill="#a8b8e0" opacity=".5"/>' for x in range(-20, W_, 84) if not 300 < x + 28 < 420)
    # 城门（同位置）+ 两盏灯笼
    s += (f'<path d="M296 720 L296 650 Q360 590 424 650 L424 720Z" fill="#3a2418" stroke="#141a33" stroke-width="6"/>'
          f'<path d="M312 720 L312 656 Q360 612 408 656 L408 720Z" fill="#5a3a24"/>'
          + ''.join(f'<path d="M{x} 640 L{x} 720" stroke="#141a33" stroke-width="3" opacity=".5"/>' for x in (336, 360, 384))
          + ''.join(f'<circle cx="{x}" cy="{y}" r="4" fill="#FFC93C" stroke="#141a33" stroke-width="1.5"/>' for x in (324, 396) for y in (672, 700))
          + f'<path d="M280 650 Q360 560 440 650" stroke="#6a7398" stroke-width="16" fill="none"/><path d="M280 650 Q360 560 440 650" stroke="#141a33" stroke-width="4" fill="none"/>'
          + f'<path d="M340 584 L360 556 L380 584" fill="#a3324f" stroke="#141a33" stroke-width="3"/><path d="M360 556 L360 530" stroke="#141a33" stroke-width="3"/><path d="M360 530 L384 538 L360 546Z" fill="#8FE3FF" stroke="#141a33" stroke-width="2"/>')
    for x in (270, 450):
        s += (f'<circle cx="{x}" cy="650" r="40" fill="url(#lamp)"/><path d="M{x} 618 L{x} 630" stroke="#141a33" stroke-width="2"/>'
              f'<ellipse cx="{x}" cy="648" rx="13" ry="18" fill="#F2542D" stroke="#141a33" stroke-width="3"/><path d="M{x - 13} 648 h26" stroke="#FFC93C" stroke-width="2"/><rect x="{x - 6}" y="628" width="12" height="5" fill="#FFC93C" stroke="#141a33" stroke-width="1.5"/>')
    # 雨丝（整张图）
    s += ''.join(f'<path d="M{x:.0f} {y:.0f} l-6 22" stroke="#bfd4ff" stroke-width="2" stroke-linecap="round" opacity="{rnd.uniform(.25, .55):.2f}"/>' for x, y in ((rnd.uniform(0, W_ + 40), rnd.uniform(0, 1140)) for _ in range(170)))
    # 墙上的雨水溅点
    s += ''.join(f'<ellipse cx="{rnd.uniform(0, W_):.0f}" cy="{rnd.uniform(720, 1130):.0f}" rx="3" ry="1.2" fill="#bfd4ff" opacity=".4"/>' for _ in range(40))
    s += f'<rect y="1140" width="{W_}" height="140" fill="#0f1530" opacity=".6"/>'
    s += f'<rect width="{W_}" height="{H_}" fill="url(#vig)"/>'
    defs = ('<linearGradient id="sky2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#121a3c"/><stop offset=".16" stop-color="#2a3a6e"/><stop offset=".3" stop-color="#2c4068"/></linearGradient>'
            '<linearGradient id="grass2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f5a4e"/><stop offset="1" stop-color="#3a6a50"/></linearGradient>'
            '<radialGradient id="moonglow"><stop offset=".3" stop-color="#f4f0d8" stop-opacity=".6"/><stop offset="1" stop-color="#f4f0d8" stop-opacity="0"/></radialGradient>'
            '<radialGradient id="lamp"><stop offset="0" stop-color="#FFC93C" stop-opacity=".75"/><stop offset=".5" stop-color="#FF9F1C" stop-opacity=".25"/><stop offset="1" stop-color="#FF9F1C" stop-opacity="0"/></radialGradient>'
            '<radialGradient id="vig" cx=".5" cy=".45" r=".75"><stop offset=".6" stop-color="#0f1530" stop-opacity="0"/><stop offset="1" stop-color="#0f1530" stop-opacity=".45"/></radialGradient>')
    save('qila2_bg', 'bg_qila2', W_, H_, s, defs)


def bg_bagh2():
    """冬天傍晚的芥菜花田：橙紫晚霞、远处一片黄色芥菜花田、地块边开芥菜花、薄雾、左边砖房亮着暖窗。网格 GX/GY/CW/RH 不变。"""
    W_, H_ = 720, 1280
    rnd = random.Random(77)
    s = f'<rect width="{W_}" height="{H_}" fill="url(#dusk)"/>'
    s += f'<circle cx="560" cy="150" r="90" fill="url(#sunglow)"/><circle cx="560" cy="150" r="36" fill="#ffd07a"/>'
    s += ''.join(f'<path d="M{x} {y} q14 -6 28 0 q14 -6 28 0" stroke="#3a2160" stroke-width="2.4" fill="none" opacity=".5"/>' for x, y in [(180, 70), (240, 92)])  # 飞鸟
    # 远处的树线 + 芥菜花田（黄）
    s += '<path d="M0 156 Q40 128 80 150 Q120 120 170 146 Q230 116 290 148 Q350 124 410 150 Q470 118 520 150 Q600 128 660 148 Q700 130 720 140 L720 200 L0 200Z" fill="#6a4a7a" opacity=".85"/>'
    s += f'<rect y="170" width="{W_}" height="70" fill="url(#mustard)"/>'
    s += ''.join(f'<circle cx="{rnd.uniform(0, W_):.0f}" cy="{rnd.uniform(176, 232):.0f}" r="{rnd.uniform(1.5, 3):.1f}" fill="#fff27a" opacity=".85"/>' for _ in range(140))
    # 草地
    s += f'<rect y="226" width="{W_}" height="{H_}" fill="url(#field2)"/>'
    # 竹篱笆
    s += ''.join(f'<rect x="{x}" y="168" width="12" height="64" rx="5" fill="#c9a46a" stroke="{INK}" stroke-width="3"/><path d="M{x + 1} {186 + (x % 3) * 8} h10" stroke="#8a6a3a" stroke-width="2"/>' for x in range(80, W_, 30))
    s += f'<rect x="70" y="186" width="{W_}" height="8" rx="4" fill="#a87a4a" stroke="{INK}" stroke-width="3"/><rect x="70" y="212" width="{W_}" height="8" rx="4" fill="#a87a4a" stroke="{INK}" stroke-width="3"/>'
    # 地块（位置同 bg_bagh），土色偏冷、边上结霜
    for r in range(5):
        y = GY + r * RH
        col = '#7a5236' if r % 2 == 0 else '#6e4a31'
        s += f'<rect x="{GX - 6}" y="{y + 4}" width="{7 * CW + 12}" height="{RH - 8}" rx="18" fill="{col}" stroke="{INK}" stroke-width="3" stroke-opacity=".45"/>'
        for c in range(7):
            x = GX + c * CW
            s += f'<rect x="{x + 8}" y="{y + 14}" width="{CW - 16}" height="{RH - 28}" rx="12" fill="{shade(col, -.08) if (r + c) % 2 else shade(col, .06)}"/>'
        s += f'<rect x="{GX - 4}" y="{y + 6}" width="{7 * CW + 8}" height="5" rx="2.5" fill="#e8f0ff" opacity=".35"/>'
        s += ''.join(f'<ellipse cx="{rnd.uniform(GX, GX + 7 * CW):.0f}" cy="{rnd.uniform(y + 14, y + RH - 14):.0f}" rx="{rnd.uniform(2, 4):.1f}" ry="{rnd.uniform(1, 2):.1f}" fill="#4a3020" opacity=".6"/>' for _ in range(22))
        # 地块之间的芥菜花（只在行缝里，不挡格子）
        if r < 4:
            for k in range(12):
                fx = GX + 10 + k * 52 + rnd.uniform(-8, 8)
                fy = y + RH - 2
                s += f'<path d="M{fx:.0f} {fy + 6} l0 -8" stroke="#5a8a3a" stroke-width="2"/>' + ''.join(f'<circle cx="{fx + dx:.0f}" cy="{fy - 4 + dy}" r="2.6" fill="#ffd93c" stroke="#c99a1a" stroke-width=".8"/>' for dx, dy in [(-3, 0), (3, 0), (0, -3)])
    # 下方前景：大片芥菜花
    s += f'<rect y="830" width="{W_}" height="450" fill="#5a7a3a"/>'
    for k in range(260):
        x, y = rnd.uniform(-10, W_ + 10), rnd.uniform(840, 1280)
        h = 14 + (y - 840) / 18
        s += f'<path d="M{x:.0f} {y:.0f} l{rnd.uniform(-3, 3):.1f} {-h:.0f}" stroke="#4a7a2a" stroke-width="2"/><circle cx="{x:.0f}" cy="{y - h:.0f}" r="{2.5 + (y - 840) / 160:.1f}" fill="#ffd93c" opacity=".95"/>'
    # 左边的砖房（位置同小屋）
    s += f'<rect x="-10" y="180" width="86" height="640" rx="10" fill="#b05a3a" stroke="{INK}" stroke-width="5"/>'
    for row, y in enumerate(range(186, 820, 22)):
        off = 0 if row % 2 else 14
        s += ''.join(f'<rect x="{x}" y="{y}" width="26" height="18" rx="3" fill="#c46a46" opacity=".8"/>' for x in range(-6 + off, 76, 30))
    s += f'<path d="M-10 200 L40 140 L90 200Z" fill="#5a3a5a" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
    s += f'<rect x="20" y="430" width="50" height="120" rx="20" fill="#5a3418" stroke="{INK}" stroke-width="4"/><circle cx="60" cy="494" r="4" fill="#FFC93C"/>'
    for wy in (270, 660):
        s += (f'<circle cx="40" cy="{wy + 22}" r="44" fill="url(#win)"/>'
              f'<rect x="18" y="{wy}" width="44" height="44" rx="8" fill="#FFC93C" stroke="{INK}" stroke-width="4"/><path d="M40 {wy} L40 {wy + 44} M18 {wy + 22} L62 {wy + 22}" stroke="{INK}" stroke-width="3"/>')
    s += f'<path d="M30 140 L30 112 L46 112 L46 128" fill="#8a4a3a" stroke="{INK}" stroke-width="4"/>'
    s += ''.join(f'<circle cx="{38 + k * 6}" cy="{100 - k * 14}" r="{6 + k * 2}" fill="#d8d0e0" opacity="{.6 - k * .15:.2f}"/>' for k in range(3))
    # 薄雾带
    for y in (238, 520, 800):
        s += f'<rect y="{y}" width="{W_}" height="60" fill="url(#mist)"/>'
    s += f'<rect width="{W_}" height="{H_}" fill="url(#vig2)"/>'
    defs = ('<linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a3a7a"/><stop offset=".08" stop-color="#b0507a"/><stop offset=".15" stop-color="#ff9a5a"/><stop offset=".2" stop-color="#ffc27a"/></linearGradient>'
            '<radialGradient id="sunglow"><stop offset=".3" stop-color="#ffd07a" stop-opacity=".8"/><stop offset="1" stop-color="#ff9a5a" stop-opacity="0"/></radialGradient>'
            '<linearGradient id="mustard" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8b830"/><stop offset="1" stop-color="#c9a020"/></linearGradient>'
            '<linearGradient id="field2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6a8a3a"/><stop offset="1" stop-color="#5a7a3a"/></linearGradient>'
            '<radialGradient id="win"><stop offset="0" stop-color="#FFC93C" stop-opacity=".6"/><stop offset="1" stop-color="#FF9F1C" stop-opacity="0"/></radialGradient>'
            '<linearGradient id="mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0e8ff" stop-opacity="0"/><stop offset=".5" stop-color="#f0e8ff" stop-opacity=".22"/><stop offset="1" stop-color="#f0e8ff" stop-opacity="0"/></linearGradient>'
            '<radialGradient id="vig2" cx=".5" cy=".45" r=".75"><stop offset=".6" stop-color="#3a2160" stop-opacity="0"/><stop offset="1" stop-color="#3a2160" stop-opacity=".35"/></radialGradient>')
    save('bagh2_bg', 'bg_bagh2', W_, H_, s, defs)


# ═══════════════ 登记到图集
def emit(pack, name, res, size):
    """res = (svg, defs) | (svg, defs, W) | (svg, defs, W, H)；没给尺寸就用 size。"""
    s, d = res[0], res[1]
    w = res[2] if len(res) > 2 else size
    h = res[3] if len(res) > 3 else w
    save(pack, name, w, h, s, d)


def walk(pack, name, fn, size, **kw):
    for f in range(3):
        emit(pack, f'e_{name}_{f}', fn(f, **kw), size)


def boss(pack, name, fn):
    for f in range(3):
        emit(pack, f'b_{name}_{f}', fn(f), QBS)
    emit(pack, f'b_{name}_cast', fn(1, cast=True), QBS)


# Qila 第一章 → 主图集
for n, fn in [('grunt', q_grunt), ('runner', q_runner), ('swarm', q_swarm), ('brute', q_brute), ('splitter', q_splitter),
              ('healer', q_healer), ('digger', q_digger)]:
    walk('qila', n, fn, QM)
walk('qila', 'shield', q_shield, QM)
walk('qila', 'shieldless', q_shield, QM, has_shield=False)
emit('qila', 'e_digger_under', q_digger_under(), QM)
for n, fn in [('ret', b_ret), ('pathar', b_pathar), ('aandhi', b_aandhi)]:
    boss('qila', n, fn)
for n in ['pouch', 'josh', 'chill', 'patakha', 'bijli', 'dawa', 'bori', 'magnet', 'scroll']:
    emit('qila', f'd_{n}', globals()[f'd_{n}'](), DS)
for n, fn in [('t_net', t_net), ('t_rock', t_rock), ('t_mark', t_mark), ('t_fog', t_fog), ('t_mud', t_mud),
              ('fx_bolt', fx_bolt), ('fx_sand', fx_sand), ('fx_fog', fx_fog)]:
    emit('qila', n, fn(), 64)
# Qila 第二章 → ch2 图集
for n, fn in [('kite', q_kite), ('bomber', q_bomber), ('thief', q_thief), ('fogger', q_fogger), ('dholak', q_dholak)]:
    walk('qila2', n, fn, QM)
for n, fn in [('kohra', b_kohra), ('garaj', b_garaj), ('ghanghor', b_ghanghor)]:
    boss('qila2', n, fn)
bg_qila2()

# Bagh 第一章 → 主图集
for n, fn in [('beetle', x_beetle), ('locust', x_locust), ('hopper', x_hopper), ('snail', x_snail), ('cater', x_cater),
              ('moth', x_moth), ('aphid', x_aphid), ('larva', x_larva)]:
    walk('bagh', n, fn, BM)
for n, fn in [('stag', bx_stag), ('ghonga', bx_ghonga), ('tiddi', bx_tiddi)]:
    boss('bagh', n, fn)
for n in ['bucket', 'khaad', 'spray', 'scare', 'rain', 'thanda', 'dawa', 'golden']:
    emit('bagh', f'd_{n}', globals()[f'd_{n}'](), DS)
for n, fn in [('t_weed', t_weed), ('t_hole', t_hole), ('t_mark', t_mark), ('t_frost', t_frost), ('t_hail', t_hail),
              ('fx_gas', fx_gas), ('fx_slime', fx_slime)]:
    emit('bagh', n, fn(), 64)
# Bagh 第二章 → ch2 图集
for n, fn in [('parrot', x_parrot), ('mole', x_mole), ('stink', x_stink), ('termite', x_termite), ('mite', x_mite),
              ('frostbug', x_frostbug), ('leafcut', x_leafcut)]:
    walk('bagh2', n, fn, BM)
walk('bagh2', 'leafcutless', x_leafcut, BM, leaf=False)
emit('bagh2', 'e_parrot_peck', x_parrot(1, peck=True), BM)
emit('bagh2', 'e_mole_under', x_mole_under(), BM)
for n, fn in [('surang', bx_surang), ('pala', bx_pala), ('deemak', bx_deemak)]:
    boss('bagh2', n, fn)
bg_bagh2()
