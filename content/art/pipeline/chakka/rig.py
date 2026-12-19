"""Chakka Champs 角色骨架：大头卡通、深蓝描边（对齐 content/art/style-guide.md）。全部原创、代码绘制。

需要按队伍换色的部位（球衣、头盔）用占位符 KEY / KEYD 填色，art.py 会把同一张图渲染三遍
（明暗灰 / 墨色 / 纯白），pack.py 用三张图的差算出「底图 + 可染色的遮罩」，游戏里给遮罩 setTint。
"""
import math

INK = '#1D2B53'
KEY = 'KEYFILL'    # 球衣亮面
KEYD = 'KEYSHADE'  # 球衣暗面


def P(x, y):
    return f'{x:.1f} {y:.1f}'


def seg(pts, col, w, ow=6):
    d = 'M' + ' L'.join(P(x, y) for x, y in pts)
    return (f'<path d="{d}" fill="none" stroke="{INK}" stroke-width="{w + ow}" stroke-linecap="round" stroke-linejoin="round"/>'
            f'<path d="{d}" fill="none" stroke="{col}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>')


def ik(a, b, l1, l2, bend=1):
    """两段骨骼 IK：从 a 到 b，返回关节位置。bend=±1 决定往哪边弯。"""
    dx, dy = b[0] - a[0], b[1] - a[1]
    d = max(1e-3, math.hypot(dx, dy))
    d2 = min(d, l1 + l2 - 0.01)
    k = (l1 * l1 - l2 * l2 + d2 * d2) / (2 * d2)
    h = math.sqrt(max(0, l1 * l1 - k * k))
    ux, uy = dx / d, dy / d
    return (a[0] + ux * k - uy * h * bend, a[1] + uy * k + ux * h * bend)


def shadow(cx, cy, rx, ry=None, op=.25):
    return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry or rx * .22:.1f}" fill="{INK}" opacity="{op}"/>'


# ───────────────────────────── 球棒
def bat(hx, hy, ang, length=128, scale=1.0):
    """球棒：握把在 (hx,hy)，沿 ang（屏幕角度，0=右、90=下）伸出。"""
    L = length * scale
    a = math.radians(ang)
    ux, uy = math.cos(a), math.sin(a)
    nx, ny = -uy, ux
    grip = 34 * scale
    w1, w2 = 6 * scale, 13 * scale
    p = lambda t, s: (hx + ux * t + nx * s, hy + uy * t + ny * s)
    # 握把（红色防滑胶）
    g = seg([p(-8 * scale, 0), p(grip, 0)], '#C0392B', 9 * scale, 5)
    for i in range(3):
        t = (4 + i * 10) * scale
        g += f'<path d="M{P(*p(t, -5 * scale))} L{P(*p(t + 5 * scale, 5 * scale))}" stroke="{INK}" stroke-width="{2 * scale:.1f}" opacity=".45"/>'
    # 球棒板
    pts = [p(grip - 2, -w1), p(grip + 10 * scale, -w2), p(L - 6 * scale, -w2), p(L, -w2 + 4 * scale),
           p(L, w2 - 4 * scale), p(L - 6 * scale, w2), p(grip + 10 * scale, w2), p(grip - 2, w1)]
    d = 'M' + ' L'.join(P(*q) for q in pts) + 'Z'
    g += f'<path d="{d}" fill="#F3D79A" stroke="{INK}" stroke-width="{5 * scale:.1f}" stroke-linejoin="round"/>'
    # 木纹 + 高光 + 贴纸
    g += f'<path d="M{P(*p(grip + 14 * scale, -w2 * .45))} L{P(*p(L - 8 * scale, -w2 * .45))}" stroke="#fff" stroke-width="{3.5 * scale:.1f}" stroke-linecap="round" opacity=".6"/>'
    g += f'<path d="M{P(*p(grip + 20 * scale, w2 * .4))} L{P(*p(L - 14 * scale, w2 * .4))}" stroke="#D4A85A" stroke-width="{2 * scale:.1f}" stroke-linecap="round" opacity=".7"/>'
    s0, s1 = p(L * .62, -w2 + 2), p(L * .78, w2 - 2)
    g += f'<path d="M{P(*p(L * .6, -w2 + 1.5))} L{P(*p(L * .74, -w2 + 1.5))} L{P(*p(L * .74, w2 - 1.5))} L{P(*p(L * .6, w2 - 1.5))}Z" fill="#FF9F1C" opacity=".9"/>'
    return g


# ───────────────────────────── 击球手（背面，3/4 侧向投手）
# 画布 320×400，地面 y=372，身体中线 x≈150
BATTER_W, BATTER_H, BATTER_GROUND = 320, 400, 372


def pad_leg(hip, foot, bend=1, front=False):
    """护腿：大腿白裤 + 带横纹的护垫 + 鞋（背面）。"""
    knee = ik(hip, foot, 62, 66, bend)
    g = seg([hip, knee], '#F4F1E8', 30, 6)
    # 护腿：膝盖到脚踝的圆角柱
    ax, ay = foot[0], foot[1] - 14
    kx, ky = knee
    ang = math.degrees(math.atan2(ay - ky, ax - kx))
    ln = math.hypot(ax - kx, ay - ky)
    cx, cy = (kx + ax) / 2, (ky + ay) / 2
    g += (f'<g transform="translate({P(cx, cy)}) rotate({ang - 90:.1f})">'
          f'<rect x="-19" y="{-ln / 2 - 16:.1f}" width="38" height="{ln + 22:.1f}" rx="15" fill="#FFFFFF" stroke="{INK}" stroke-width="5"/>'
          + ''.join(f'<path d="M-12 {y:.1f} h24" stroke="#C8CCDA" stroke-width="3" stroke-linecap="round"/>' for y in (-ln / 2 + 2, -ln / 2 + 16, -ln / 2 + 30, -ln / 2 + 44) if y < ln / 2 - 4)
          + f'<rect x="-13" y="{-ln / 2 - 10:.1f}" width="9" height="{ln + 6:.1f}" rx="4" fill="#fff" opacity=".8"/>'
          '</g>')
    # 鞋（背面看到鞋跟）
    g += (f'<path d="M{foot[0] - 20} {foot[1] - 6} q0 -16 20 -16 q20 0 20 16 v6 h-40Z" fill="#F8F8F8" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
          f'<rect x="{foot[0] - 21}" y="{foot[1] - 2}" width="42" height="8" rx="3" fill="#2F80ED" stroke="{INK}" stroke-width="4"/>')
    return g


def glove(x, y, r=15):
    return (f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="#FFFFFF" stroke="{INK}" stroke-width="5"/>'
            f'<path d="M{x - r * .6:.1f} {y - r * .1:.1f} h{r * 1.2:.1f} M{x - r * .55:.1f} {y + r * .35:.1f} h{r * 1.1:.1f}" stroke="#2F80ED" stroke-width="3" stroke-linecap="round"/>')


def batter_back(pose):
    """pose: dict(hands=(x,y), bat=deg, lean=deg, hipx, legs=((fx,fy),(bx,by)), head_tilt, look)"""
    hx, hy = pose['hands']
    hip = (pose.get('hipx', 150), 238)
    lean = pose.get('lean', 0)
    (ffx, ffy), (bfx, bfy) = pose['legs']
    g = [shadow(160, BATTER_GROUND + 2, 92)]
    bat_back = pose.get('bat_behind', False)
    if bat_back:
        g.append(bat(hx, hy, pose['bat']))
    # 腿：前腿（离投手近，画面上偏右上）后画在后面
    g.append(pad_leg((hip[0] + 22, hip[1] + 6), (ffx, ffy), -1, True))
    g.append(pad_leg((hip[0] - 22, hip[1] + 6), (bfx, bfy), 1))
    # 裤子臀部
    g.append(f'<path d="M{hip[0] - 46} {hip[1] - 14} q46 -10 92 0 l4 34 q-50 14 -100 0Z" fill="#F4F1E8" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>')
    # 躯干（球衣，可染色）：绕臀部旋转 lean
    sh_y = 140
    t = f'<g transform="rotate({lean:.1f} {hip[0]} {hip[1]})">'
    t += (f'<path d="M{hip[0] - 44} {hip[1] - 6} q-10 -60 -6 -86 q4 -16 22 -18 h56 q18 2 22 18 q4 26 -6 86 q-44 10 -88 0Z" fill="{KEY}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
          f'<path d="M{hip[0] + 18} {sh_y - 2} q22 4 22 18 q4 26 -6 86 q-12 3 -24 4 q12 -50 8 -108Z" fill="{KEYD}"/>'
          f'<path d="M{hip[0] - 44} {hip[1] - 6} q-10 -60 -6 -86 q4 -16 22 -18 h56 q18 2 22 18 q4 26 -6 86 q-44 10 -88 0Z" fill="none" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
          # 背后的号码牌和名字条（白色半透明，染色后仍然看得清）
          f'<rect x="{hip[0] - 26}" y="{sh_y + 14}" width="52" height="10" rx="5" fill="#fff" opacity=".75"/>'
          f'<text x="{hip[0]}" y="{sh_y + 70}" text-anchor="middle" font-family="&quot;Baloo 2&quot;" font-weight="800" font-size="46" fill="#fff" opacity=".85">6</text>'
          f'<path d="M{hip[0] - 40} {sh_y + 6} q-2 30 4 60" stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none" opacity=".35"/>')
    sl, sr = (hip[0] - 38, sh_y + 8), (hip[0] + 38, sh_y + 8)
    t += '</g>'
    # 肩膀位置跟着 lean 转
    def rot(p):
        a = math.radians(lean)
        dx, dy = p[0] - hip[0], p[1] - hip[1]
        return (hip[0] + dx * math.cos(a) - dy * math.sin(a), hip[1] + dx * math.sin(a) + dy * math.cos(a))
    sl, sr = rot(sl), rot(sr)
    g.append(t)
    neck = rot((hip[0], sh_y - 4))
    # 头盔（背面，可染色）+ 护颈
    tilt = pose.get('head_tilt', 0)
    look = pose.get('look', 1)  # 1 = 脸朝右上（投手方向）
    hcx, hcy = neck[0] + 6 * look, neck[1] - 40
    head = (f'<g transform="rotate({tilt:.1f} {P(hcx, hcy + 30)})">'
            f'<rect x="{hcx - 18}" y="{hcy + 20}" width="36" height="22" rx="8" fill="#C98B5E" stroke="{INK}" stroke-width="5"/>'
            # 面罩铁栏（从侧面露一点）
            f'<path d="M{hcx + 34 * look} {hcy - 4} q{14 * look} 14 {6 * look} 34" fill="none" stroke="#B8C2D6" stroke-width="7" stroke-linecap="round"/>'
            f'<path d="M{hcx + 34 * look} {hcy - 4} q{14 * look} 14 {6 * look} 34" fill="none" stroke="{INK}" stroke-width="2" stroke-linecap="round" opacity=".6"/>'
            f'<path d="M{hcx - 44} {hcy + 6} q-2 -52 44 -54 q46 2 44 54 q-4 14 -14 18 h-60 q-10 -4 -14 -18Z" fill="{KEY}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
            f'<path d="M{hcx + 16} {hcy - 44} q28 8 28 50 q-4 14 -14 18 h-14 q10 -30 0 -68Z" fill="{KEYD}"/>'
            f'<path d="M{hcx - 44} {hcy + 6} q-2 -52 44 -54 q46 2 44 54 q-4 14 -14 18 h-60 q-10 -4 -14 -18Z" fill="none" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
            # 护颈片
            f'<path d="M{hcx - 30} {hcy + 22} q30 12 60 0 l-4 14 q-26 8 -52 0Z" fill="#26324F" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
            # 头盔高光 + 中间加强筋
            f'<path d="M{hcx - 30} {hcy - 20} q8 -24 30 -26" stroke="#fff" stroke-width="7" stroke-linecap="round" fill="none" opacity=".55"/>'
            f'<path d="M{hcx} {hcy - 48} v54" stroke="{INK}" stroke-width="3" opacity=".25"/>'
            '</g>')
    # 手臂：后臂（右肩）先画，前臂后画
    eb = ik(sr, (hx + 10, hy + 2), 46, 46, pose.get('bendR', -1))
    ef = ik(sl, (hx - 10, hy - 2), 46, 46, pose.get('bendL', 1))
    arms_back = seg([sr, eb, (hx + 8, hy + 2)], '#C98B5E', 17, 6) + seg([sr, ((sr[0] + eb[0]) / 2, (sr[1] + eb[1]) / 2)], KEY, 24, 5)
    arms_front = seg([sl, ef, (hx - 8, hy - 2)], '#C98B5E', 17, 6) + seg([sl, ((sl[0] + ef[0]) / 2, (sl[1] + ef[1]) / 2)], KEY, 24, 5)
    if pose.get('head_front'):
        g.append(arms_back)
        if not bat_back:
            g.append(bat(hx, hy, pose['bat']))
        g.append(glove(hx + 8, hy + 2) + arms_front + glove(hx - 8, hy - 2))
        g.append(head)
    else:
        g.append(head)
        g.append(arms_back)
        if not bat_back:
            g.append(bat(hx, hy, pose['bat']))
        g.append(glove(hx + 8, hy + 2) + arms_front + glove(hx - 8, hy - 2))
    return ''.join(g)


BATTER_POSES = {
    # 预备：球棒点地在后脚旁，头转向投手
    'stance': dict(hands=(186, 236), bat=96, lean=-4, legs=((196, 356), (112, 372)), bendR=1, bendL=1, bat_behind=False),
    # 引拍：球棒举到右肩后上方
    'backlift': dict(hands=(206, 150), bat=-62, lean=4, legs=((200, 352), (112, 372)), bendR=1, bendL=1, bat_behind=True),
    # off 侧抽击：球棒甩向右上
    'drive_off': dict(hands=(238, 188), bat=-28, lean=12, hipx=158, legs=((222, 344), (116, 372)), bendR=1, bendL=1),
    # 直线抽击：高收拍
    'drive_straight': dict(hands=(170, 112), bat=-96, lean=2, legs=((198, 340), (114, 372)), bendR=-1, bendL=1, head_front=True),
    # leg 侧拉球：球棒横扫向左
    'pull_leg': dict(hands=(88, 168), bat=192, lean=-16, hipx=144, legs=((190, 358), (106, 368)), bendR=1, bendL=-1),
    # 高飞大挥：球棒越过左肩
    'loft': dict(hands=(110, 96), bat=-150, lean=-8, legs=((204, 336), (110, 372)), bendR=-1, bendL=-1, head_front=True),
    # 防守挡球：球棒竖在身前
    'block': dict(hands=(176, 238), bat=86, lean=8, legs=((206, 344), (118, 372)), bendR=1, bendL=1),
    # 出局：低头、球棒拖地
    'out': dict(hands=(172, 262), bat=112, lean=-2, legs=((182, 364), (118, 372)), bendR=1, bendL=1, head_tilt=-14, look=-1),
}


# ───────────────────────────── 正面小人（投手、守场员、裁判）
def face_front(cx, cy, r, o):
    skin = o.get('skin', '#C98B5E')
    hair = o.get('hair', '#2A1E1A')
    g = ''
    g += f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{skin}" stroke="{INK}" stroke-width="5"/>'
    # 耳朵
    g += f'<circle cx="{cx - r}" cy="{cy + 3}" r="{r * .22:.1f}" fill="{skin}" stroke="{INK}" stroke-width="4"/><circle cx="{cx + r}" cy="{cy + 3}" r="{r * .22:.1f}" fill="{skin}" stroke="{INK}" stroke-width="4"/>'
    g += f'<circle cx="{cx}" cy="{cy}" r="{r - 2.5}" fill="{skin}"/>'
    hat = o.get('hat')
    if hat == 'umpire':
        g += (f'<ellipse cx="{cx}" cy="{cy - r * .45:.1f}" rx="{r * 1.55:.1f}" ry="{r * .34:.1f}" fill="#F7F2E2" stroke="{INK}" stroke-width="5"/>'
              f'<path d="M{cx - r * .8:.1f} {cy - r * .45:.1f} q0 -{r * .9:.1f} {r * .8:.1f} -{r * .9:.1f} q{r * .8:.1f} 0 {r * .8:.1f} {r * .9:.1f}Z" fill="#F7F2E2" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
              f'<path d="M{cx - r * .8:.1f} {cy - r * .62:.1f} h{r * 1.6:.1f}" stroke="#1D2B53" stroke-width="5"/>')
    elif hat == 'cap':
        g += (f'<path d="M{cx - r} {cy - r * .2:.1f} q0 -{r:.1f} {r} -{r:.1f} q{r} 0 {r} {r:.1f}Z" fill="{KEY}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
              f'<path d="M{cx - r * .9:.1f} {cy - r * .25:.1f} q{r * .9:.1f} {r * .35:.1f} {r * 1.8:.1f} 0 l{r * .1:.1f} {r * .25:.1f} q-{r:.1f} {r * .35:.1f} -{r * 2:.1f} 0Z" fill="{KEYD}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>')
    else:
        g += f'<path d="M{cx - r - 1} {cy - 2} q-2 -{r * 1.2:.1f} {r + 1} -{r * 1.1:.1f} q{r + 3} 0 {r + 1} {r * 1.1:.1f} q-{r * .4:.1f} -{r * .55:.1f} -{r:.1f} -{r * .5:.1f} q-{r * .6:.1f} {r * .1:.1f} -{r + 1} {r * .5:.1f}Z" fill="{hair}" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
        if o.get('band'):
            g += f'<path d="M{cx - r + 1} {cy - r * .45:.1f} q{r - 1} -{r * .3:.1f} {2 * r - 2} 0" stroke="{o["band"]}" stroke-width="{r * .22:.1f}" fill="none"/>'
    # 眼睛 + 嘴
    ey = cy + r * .08
    g += f'<ellipse cx="{cx - r * .36:.1f}" cy="{ey:.1f}" rx="{r * .14:.1f}" ry="{r * .19:.1f}" fill="{INK}"/><ellipse cx="{cx + r * .36:.1f}" cy="{ey:.1f}" rx="{r * .14:.1f}" ry="{r * .19:.1f}" fill="{INK}"/>'
    g += f'<circle cx="{cx - r * .32:.1f}" cy="{ey - r * .07:.1f}" r="{r * .06:.1f}" fill="#fff"/><circle cx="{cx + r * .40:.1f}" cy="{ey - r * .07:.1f}" r="{r * .06:.1f}" fill="#fff"/>'
    mood = o.get('mood', 'focus')
    if mood == 'shout':
        g += f'<ellipse cx="{cx}" cy="{cy + r * .5:.1f}" rx="{r * .2:.1f}" ry="{r * .16:.1f}" fill="{INK}"/>'
    elif mood == 'smile':
        g += f'<path d="M{cx - r * .25:.1f} {cy + r * .42:.1f} q{r * .25:.1f} {r * .25:.1f} {r * .5:.1f} 0" stroke="{INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/>'
    else:
        g += f'<path d="M{cx - r * .18:.1f} {cy + r * .5:.1f} h{r * .36:.1f}" stroke="{INK}" stroke-width="3.5" stroke-linecap="round"/>'
    if o.get('mustache'):
        g += f'<path d="M{cx - r * .32:.1f} {cy + r * .36:.1f} q{r * .32:.1f} -{r * .16:.1f} {r * .64:.1f} 0" stroke="{INK}" stroke-width="5" fill="none" stroke-linecap="round"/>'
    g += f'<ellipse cx="{cx - r * .55:.1f}" cy="{cy + r * .35:.1f}" rx="{r * .14:.1f}" ry="{r * .08:.1f}" fill="#F2542D" opacity=".3"/><ellipse cx="{cx + r * .55:.1f}" cy="{cy + r * .35:.1f}" rx="{r * .14:.1f}" ry="{r * .08:.1f}" fill="#F2542D" opacity=".3"/>'
    return g


def front_person(W, H, ground, pose, o):
    """正面小人。pose: hip(x,y), feet((lx,ly),(rx,ry)), hands((lx,ly),(rx,ry)), lean, ball=None|'L'|'R', head_dy"""
    hipx, hipy = pose['hip']
    lean = pose.get('lean', 0)
    shirt_long = o.get('shirt_long', False)
    trouser = o.get('trouser', '#F4F1E8')
    skin = o.get('skin', '#C98B5E')
    shoe = o.get('shoe', '#FFFFFF')
    g = [shadow(W / 2, ground + 2, W * .3)]
    (lfx, lfy), (rfx, rfy) = pose['feet']
    hl, hr = (hipx - 13, hipy), (hipx + 13, hipy)
    for hip, foot, b in ((hl, (lfx, lfy), -1), (hr, (rfx, rfy), 1)):
        k = ik(hip, foot, 34, 34, b * pose.get('knee', 1))
        g.append(seg([hip, k, (foot[0], foot[1] - 6)], trouser, 17, 6))
        g.append(f'<ellipse cx="{foot[0]}" cy="{foot[1] - 4}" rx="11" ry="7" fill="{shoe}" stroke="{INK}" stroke-width="4"/>')
    # 躯干
    a = math.radians(lean)
    def rot(px, py):
        dx, dy = px - hipx, py - hipy
        return (hipx + dx * math.cos(a) - dy * math.sin(a), hipy + dx * math.sin(a) + dy * math.cos(a))
    th = 56
    body = (f'<g transform="rotate({lean:.1f} {hipx} {hipy})">'
            f'<path d="M{hipx - 24} {hipy + 6} q-6 -36 -2 -{th - 4} q2 -8 12 -8 h28 q10 0 12 8 q4 {th - 24} -2 {th - 4} Z" fill="{o.get("body", KEY)}" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
            f'<path d="M{hipx + 6} {hipy - th + 4} h8 q10 0 12 8 q4 {th - 24} -2 {th - 4} h-12 q6 -30 -6 -{th - 4}Z" fill="{o.get("bodyd", KEYD)}"/>'
            f'<path d="M{hipx - 24} {hipy + 6} q-6 -36 -2 -{th - 4} q2 -8 12 -8 h28 q10 0 12 8 q4 {th - 24} -2 {th - 4} Z" fill="none" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>'
            + o.get('chest', f'<path d="M{hipx - 8} {hipy - th + 4} l8 10 l8 -10" fill="none" stroke="#fff" stroke-width="3.5" stroke-linejoin="round" opacity=".7"/>')
            + '</g>')
    g.append(body)
    sl, sr = rot(hipx - 20, hipy - th + 8), rot(hipx + 20, hipy - th + 8)
    neck = rot(hipx, hipy - th)
    head = face_front(neck[0], neck[1] - 22 + pose.get('head_dy', 0), 24, o)
    (lhx, lhy), (rhx, rhy) = pose['hands']
    arms = ''
    for sh, hand, b, side in ((sl, (lhx, lhy), 1, 'L'), (sr, (rhx, rhy), -1, 'R')):
        e = ik(sh, hand, 26, 26, b * pose.get('elbow', 1))
        sleeve_end = e if shirt_long else ((sh[0] + e[0]) / 2, (sh[1] + e[1]) / 2)
        arms += seg([sh, e, hand], skin, 11, 6) + seg([sh, sleeve_end], o.get('sleeve', KEY), 15, 5)
        hand_col = o.get('glove', skin)
        arms += f'<circle cx="{hand[0]:.1f}" cy="{hand[1]:.1f}" r="7" fill="{hand_col}" stroke="{INK}" stroke-width="4"/>'
        if pose.get('ball') == side:
            arms += f'<circle cx="{hand[0]:.1f}" cy="{hand[1] - 6:.1f}" r="6" fill="#E23B3B" stroke="{INK}" stroke-width="3"/>'
        if pose.get('finger') == side:
            arms += f'<path d="M{hand[0]:.1f} {hand[1] - 4:.1f} v-16" stroke="{INK}" stroke-width="10" stroke-linecap="round"/><path d="M{hand[0]:.1f} {hand[1] - 4:.1f} v-16" stroke="{skin}" stroke-width="5" stroke-linecap="round"/>'
    if pose.get('arms_back'):
        g.insert(1, arms)
        g.append(head)
    else:
        g.append(head)
        g.append(arms)
    return ''.join(g)


# 投手（正面跑向镜头）：画布 180×240，地面 228
BOWLER_W, BOWLER_H, BOWLER_GROUND = 180, 240, 228
BOWLER_O = dict(hair='#2A1E1A', band='#FFC93C', mood='focus')
BOWLER_POSES = {
    'run_0': dict(hip=(90, 168), feet=((70, 226), (112, 206)), hands=((58, 150), (124, 116)), lean=4, ball='R'),
    'run_1': dict(hip=(90, 168), feet=((68, 206), (110, 226)), hands=((52, 120), (122, 150)), lean=-4, ball='R'),
    'leap': dict(hip=(90, 150), feet=((74, 200), (108, 192)), hands=((70, 102), (104, 100)), lean=0, ball='R', knee=-1),
    'release': dict(hip=(90, 166), feet=((76, 226), (112, 218)), hands=((48, 160), (112, 46)), lean=8, ball='R'),
    'follow': dict(hip=(92, 176), feet=((70, 222), (120, 226)), hands=((44, 160), (62, 196)), lean=-14, head_dy=6, mood='shout'),
    'appeal': dict(hip=(90, 168), feet=((70, 226), (110, 226)), hands=((52, 64), (128, 64)), lean=0, mood='shout'),
}

# 守场员：画布 120×170，地面 160
FIELDER_W, FIELDER_H, FIELDER_GROUND = 120, 170, 160
FIELDER_O = dict(hat='cap', mood='focus')
FIELDER_POSES = {
    'ready': dict(hip=(60, 112), feet=((40, 158), (80, 158)), hands=((44, 118), (76, 118)), lean=0, knee=-1),
    'run_0': dict(hip=(60, 106), feet=((44, 158), (76, 140)), hands=((34, 92), (88, 70)), lean=6),
    'run_1': dict(hip=(60, 106), feet=((44, 140), (76, 158)), hands=((32, 70), (86, 92)), lean=-6),
    'catch': dict(hip=(60, 108), feet=((44, 158), (76, 158)), hands=((52, 24), (68, 24)), lean=0, ball='L', mood='shout'),
    'throw': dict(hip=(60, 108), feet=((40, 158), (84, 154)), hands=((26, 96), (100, 34)), lean=10, ball='R'),
    'cheer': dict(hip=(60, 108), feet=((44, 158), (76, 158)), hands=((28, 30), (92, 30)), lean=0, mood='shout'),
}

# 裁判：画布 140×200，地面 190
UMPIRE_W, UMPIRE_H, UMPIRE_GROUND = 140, 200, 190
UMPIRE_O = dict(hat='umpire', body='#FBF8EF', bodyd='#E3DDCB', sleeve='#FBF8EF', trouser='#2B2F3A', shoe='#1D2B53',
                shirt_long=True, mustache=True, skin='#B97A50',
                chest=f'<path d="M62 92 l8 16 l8 -16" fill="#1D2B53" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>')
UMPIRE_POSES = {
    'stand': dict(hip=(70, 140), feet=((56, 188), (84, 188)), hands=((58, 134), (82, 134)), lean=0),
    'four': dict(hip=(70, 140), feet=((56, 188), (84, 188)), hands=((22, 126), (122, 98)), lean=0, mood='smile'),
    'six': dict(hip=(70, 140), feet=((56, 188), (84, 188)), hands=((40, 28), (100, 28)), lean=0, mood='smile'),
    'out': dict(hip=(70, 140), feet=((56, 188), (84, 188)), hands=((50, 134), (96, 46)), lean=0, finger='R'),
}
