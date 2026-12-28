"""黄金重型截击机（帧名沿用 garuda）：看广告解锁的第三架飞机（美术线程）。

12-28 用户否掉鸟形 Garuda，要"黄金喷气机、三条喷气"，三稿里选了方案二"金色重型截击机"。
由 art2.py 末尾 exec（文件存在才执行），共用 art.py 的 save / INK / grad / rgrad / hi / sparkle / token。P = 'jet'。
造型：鸭翼 + 大三角翼、绯红前缘、翼尖导弹、翼下双炮管、宽机身横向金属反光、蓝色座舱、三个钢喷口。
帧（1 倍图，游戏里飞机按 0.82 缩放）：
- ship_garuda 140×160 / ship_garuda_flash（纯白剪影）
- 三个喷口（140×160 原图像素，下沿）：中 x=70 y=154（宽 14）、左 x=54 y=152、右 x=86 y=152（宽 13）
  → 机身中心为原点、×0.82：中 (0, 61)、左右 (∓13, 59)。flame_garuda_0/1 40×80 三个共用，左右缩到 0.8。
- b_spark_garuda 24×52、b_spark2_garuda 40×72（金色光束弹）
- fx_garuda 24×24（尾迹金星）
- pu_garuda 64×64（关卡里掉的试驾道具：金币底 + 小金战机）
- fx_garuda_morph 160×160（变身时的金光爆环）
- icon_garuda 96×96（选飞机图标）、ui_lock 40×48（主页未解锁的小锁）、ui_ad_badge 64×64（看广告小图标）
弹窗大卡不进图集，用代码拼（深蓝卡、金边、慢转金光、ship_garuda 放大）。
"""
def sym(left, close=True):
    """左半边点列 → 整个对称多边形路径（从机头顺时针）"""
    pts = left + [(140 - x, y) for x, y in reversed(left)]
    return 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in pts) + ('Z' if close else '')


def mirror(svg):
    return svg + f'<g transform="translate(140 0) scale(-1 1)">{svg}</g>'


GOLD_DEFS = (
    # 机身：横向圆柱金属反光
    '<linearGradient id="gH" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#6a4206"/><stop offset=".16" stop-color="#c88a12"/><stop offset=".34" stop-color="#fff6cf"/>'
    '<stop offset=".46" stop-color="#ffd84f"/><stop offset=".72" stop-color="#b87c0e"/><stop offset="1" stop-color="#5a3604"/></linearGradient>'
    # 机翼：斜向拉丝金
    '<linearGradient id="gW" x1="0" y1="0" x2="1" y2="1">'
    '<stop offset="0" stop-color="#fff3c4"/><stop offset=".3" stop-color="#ffcf3a"/><stop offset=".55" stop-color="#e0a020"/>'
    '<stop offset=".75" stop-color="#ffe07a"/><stop offset="1" stop-color="#9a6408"/></linearGradient>'
    '<linearGradient id="gWr" x1="1" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#fff3c4"/><stop offset=".3" stop-color="#ffcf3a"/><stop offset=".55" stop-color="#e0a020"/>'
    '<stop offset=".75" stop-color="#ffe07a"/><stop offset="1" stop-color="#9a6408"/></linearGradient>'
    # 暗金
    '<linearGradient id="gD" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b07a12"/><stop offset="1" stop-color="#5a3604"/></linearGradient>'
    # 座舱玻璃
    '<linearGradient id="gC" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#bff6ff"/><stop offset=".35" stop-color="#3fb6e8"/><stop offset="1" stop-color="#0d2a5a"/></linearGradient>'
    # 喷口：黑钢 + 热光
    '<radialGradient id="gN" cx=".5" cy=".5"><stop offset="0" stop-color="#fff6c0"/><stop offset=".35" stop-color="#ffb02a"/><stop offset=".7" stop-color="#c2400e"/><stop offset="1" stop-color="#2a1a10"/></radialGradient>'
    '<linearGradient id="gS" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2a2f45"/><stop offset=".4" stop-color="#7a8098"/><stop offset="1" stop-color="#1d2133"/></linearGradient>'
    # 深蓝珐琅、绯红
    '<linearGradient id="gB" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a7fd0"/><stop offset="1" stop-color="#0b2a6a"/></linearGradient>'
    '<linearGradient id="gR" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5a6e"/><stop offset="1" stop-color="#9a0c2a"/></linearGradient>'
)
OUT = '#3a2404'  # 金色机体的描边：深褐金，比深蓝描边更"金属"


def nozzle(x, y, w, h):
    """朝下的喷口：钢套 + 金环 + 热光"""
    return (f'<rect x="{x - w / 2:.1f}" y="{y}" width="{w}" height="{h}" rx="{w * .22:.1f}" fill="url(#gS)" stroke="{INK}" stroke-width="2.4"/>'
            f'<rect x="{x - w / 2 - 1:.1f}" y="{y + h * .25:.1f}" width="{w + 2}" height="{h * .14:.1f}" rx="1" fill="url(#gH)" stroke="{OUT}" stroke-width="1"/>'
            f'<ellipse cx="{x}" cy="{y + h - 1.5:.1f}" rx="{w * .38:.1f}" ry="{w * .2:.1f}" fill="url(#gN)"/>')


def canopy(cx, cy, rx, ry):
    return (f'<ellipse cx="{cx}" cy="{cy}" rx="{rx + 2.5}" ry="{ry + 2.5}" fill="url(#gD)" stroke="{OUT}" stroke-width="1.6"/>'
            f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="url(#gC)" stroke="{INK}" stroke-width="1.8"/>'
            f'<path d="M{cx - rx * .45:.1f} {cy - ry * .55:.1f} Q{cx - rx * .6:.1f} {cy:.1f} {cx - rx * .35:.1f} {cy + ry * .45:.1f}" stroke="#fff" stroke-width="2.2" fill="none" opacity=".85" stroke-linecap="round"/>'
            f'<circle cx="{cx + rx * .3:.1f}" cy="{cy - ry * .45:.1f}" r="1.4" fill="#fff" opacity=".9"/>')


def missile(x, y, ln=26):
    return (f'<rect x="{x - 3}" y="{y}" width="6" height="{ln}" rx="3" fill="#f2f4fa" stroke="{INK}" stroke-width="1.6"/>'
            f'<path d="M{x - 3} {y + 4} Q{x} {y - 5} {x + 3} {y + 4}" fill="#e0233e" stroke="{INK}" stroke-width="1.4"/>'
            f'<path d="M{x - 3} {y + ln - 5} L{x - 6} {y + ln} L{x - 3} {y + ln}Z M{x + 3} {y + ln - 5} L{x + 6} {y + ln} L{x + 3} {y + ln}Z" fill="#9aa0b8" stroke="{INK}" stroke-width="1"/>')


def spec(x1, y1, x2, y2, w=2.4, op=.8):
    """镜面高光条"""
    return f'<path d="M{x1} {y1} L{x2} {y2}" stroke="#fff" stroke-width="{w}" opacity="{op}" stroke-linecap="round"/>'



def gold_interceptor():
    s = ''
    canard = sym([(70, 34), (52, 40), (40, 50), (54, 52)])
    wing = sym([(70, 56), (46, 66), (4, 118), (6, 124), (46, 122), (56, 128)])
    s += f'<path d="{wing}" fill="url(#gW)" stroke="{OUT}" stroke-width="3" stroke-linejoin="round"/>'
    s += mirror(f'<path d="M46 67 L6 117" stroke="#c8102e" stroke-width="4" stroke-linecap="round"/>'
                f'<path d="M40 86 L22 112 M48 96 L34 118" stroke="{OUT}" stroke-width="1" opacity=".55"/>'
                + spec(44, 74, 18, 108, 2, .55))
    # 翼尖导弹 + 翼下大炮
    s += missile(5, 96, 30) + missile(135, 96, 30)
    s += mirror(f'<rect x="31" y="96" width="7" height="30" rx="2" fill="url(#gS)" stroke="{INK}" stroke-width="1.6"/>'
                f'<rect x="30" y="122" width="9" height="5" rx="1.5" fill="url(#gH)" stroke="{OUT}" stroke-width="1"/>')
    s += f'<path d="{canard}" fill="url(#gW)" stroke="{OUT}" stroke-width="2.4" stroke-linejoin="round"/>'
    # 单垂尾（俯视是一条）
    s += nozzle(70, 134, 14, 20) + nozzle(54, 132, 13, 20) + nozzle(86, 132, 13, 20)
    body = sym([(70, 4), (76, 16), (82, 36), (88, 60), (90, 100), (90, 132), (84, 138)])
    s += f'<path d="{body}" fill="url(#gH)" stroke="{OUT}" stroke-width="3" stroke-linejoin="round"/>'
    s += f'<path d="M66 98 L70 140 L74 98Z" fill="url(#gD)" stroke="{OUT}" stroke-width="1.6"/>'
    # 机腹大进气口（俯视两侧）
    s += mirror(f'<path d="M53 62 L58 58 L58 90 L52 92Z" fill="#141a30" stroke="{OUT}" stroke-width="1.6"/>')
    s += f'<path d="M58 80 Q70 86 82 80 L82 88 Q70 94 58 88Z" fill="url(#gR)" stroke="{OUT}" stroke-width="1.4"/>'
    s += f'<path d="M70 4 L75 14 L65 14Z" fill="#c8102e" stroke="{OUT}" stroke-width="1"/>'
    s += f'<path d="M60 104 H80 M60 118 H80" stroke="{OUT}" stroke-width="1" opacity=".6"/>'
    s += ''.join(f'<circle cx="{x}" cy="{y}" r="1.2" fill="#fff3c4" stroke="{OUT}" stroke-width=".6"/>' for x, y in [(62, 70), (78, 70), (62, 112), (78, 112), (64, 126), (76, 126)])
    s += canopy(70, 40, 7, 16)
    s += spec(62, 62, 61, 128, 2.8, .7)
    return s




_gb = gold_interceptor()
_gd = GOLD_DEFS
save(P, 'ship_garuda', 140, 160, _gb, _gd)
save(P, 'ship_garuda_flash', 140, 160, f'<g filter="url(#wh)">{_gb}</g>',
     _gd + '<filter id="wh"><feFlood flood-color="#fff"/><feComposite in2="SourceAlpha" operator="in"/></filter>')

# 尾焰：白芯 → 金 → 橙红，两帧（三个喷口共用，喷口宽 13–14 → 图里焰根宽约 20）
for i, k in enumerate((1, .8)):
    save(P, f'flame_garuda_{i}', 40, 80,
         f'<path d="M10 2 Q4 {34 * k:.0f} 20 {78 * k:.0f} Q36 {34 * k:.0f} 30 2Z" fill="url(#gfl)"/>'
         f'<path d="M13 2 Q10 {26 * k:.0f} 20 {56 * k:.0f} Q30 {26 * k:.0f} 27 2Z" fill="url(#gfl2)"/>'
         f'<path d="M16 2 Q15 {16 * k:.0f} 20 {34 * k:.0f} Q25 {16 * k:.0f} 24 2Z" fill="#fff" opacity=".95"/>',
         '<linearGradient id="gfl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9a2a"/><stop offset=".6" stop-color="#ff5a1c" stop-opacity=".75"/><stop offset="1" stop-color="#ff3a1c" stop-opacity="0"/></linearGradient>'
         '<linearGradient id="gfl2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6c0"/><stop offset=".55" stop-color="#ffc93c"/><stop offset="1" stop-color="#ff9f1c" stop-opacity="0"/></linearGradient>')


def gold_bolt(w, h):
    """金色光束弹：外光晕 + 金身 + 白芯，尖朝上"""
    cx = w / 2
    return (f'<ellipse cx="{cx}" cy="{h / 2:.1f}" rx="{w * .5:.1f}" ry="{h * .5:.1f}" fill="#FFD84F" opacity=".35"/>'
            f'<rect x="{w * .22:.1f}" y="3" width="{w * .56:.1f}" height="{h - 6}" rx="{w * .28:.1f}" fill="url(#gbb)" stroke="#a8680a" stroke-width="1.4"/>'
            f'<rect x="{w * .4:.1f}" y="6" width="{w * .2:.1f}" height="{h - 14}" rx="{w * .1:.1f}" fill="#fff"/>')


BB = grad('gbb', '#fff6c0', '#ffae1c')
save(P, 'b_spark_garuda', 24, 52, gold_bolt(24, 52), BB)
save(P, 'b_spark2_garuda', 40, 72, gold_bolt(40, 72) + sparkle(20, 14, 9), BB)
save(P, 'fx_garuda', 24, 24, sparkle(12, 12, 11, '#FFE07A') + sparkle(12, 12, 6, '#fff'))

# 试驾道具：金币底（和 k_* 道具同一套）+ 小金战机 + 外圈光
_mini = f'<g transform="translate(32 33) scale(.27) translate(-70 -80)">{_gb}</g>'
save(P, 'pu_garuda', 64, 64,
     f'<circle cx="32" cy="32" r="30" fill="#FFD84F" opacity=".35"/>'
     f'<circle cx="32" cy="32" r="24" fill="url(#pug)" stroke="{INK}" stroke-width="3.5"/>'
     f'<circle cx="32" cy="32" r="19.5" fill="none" stroke="#fff6cf" stroke-width="1.6" opacity=".8"/>'
     + _mini + hi(23, 20, 6, 3, .6) + sparkle(52, 12, 5) + sparkle(11, 50, 3.5),
     _gd + rgrad('pug', '#3f62b8', '#141c44', .45, .4))

# 变身爆环：金光放射 + 双环（ADD 混合放大淡出）
rays = ''.join(f'<path d="M80 80 L{80 + math.cos(math.radians(a - 4)) * 78:.1f} {80 + math.sin(math.radians(a - 4)) * 78:.1f} L{80 + math.cos(math.radians(a + 4)) * 78:.1f} {80 + math.sin(math.radians(a + 4)) * 78:.1f}Z" fill="url(#mr)"/>'
               for a in range(0, 360, 30))
save(P, 'fx_garuda_morph', 160, 160,
     rays + '<circle cx="80" cy="80" r="56" fill="none" stroke="#FFE07A" stroke-width="7" opacity=".9"/>'
     '<circle cx="80" cy="80" r="44" fill="none" stroke="#fff" stroke-width="3" opacity=".8"/>'
     '<circle cx="80" cy="80" r="34" fill="url(#mc)"/>'
     + sparkle(80, 20, 9) + sparkle(134, 86, 7) + sparkle(30, 120, 7),
     '<radialGradient id="mr" cx=".5" cy=".5"><stop offset="0" stop-color="#fff6c0"/><stop offset="1" stop-color="#ffc93c" stop-opacity="0"/></radialGradient>'
     '<radialGradient id="mc"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#ffd84f" stop-opacity="0"/></radialGradient>')

# 选飞机图标：深蓝圆底 + 金边 + 机身
save(P, 'icon_garuda', 96, 96,
     f'<circle cx="48" cy="48" r="45" fill="url(#gib)" stroke="{INK}" stroke-width="4"/>'
     f'<circle cx="48" cy="48" r="40" fill="none" stroke="url(#gW)" stroke-width="3"/>'
     f'<g transform="translate(48 49) scale(.5) translate(-70 -80)">{_gb}</g>',
     _gd + rgrad('gib', '#3a5aa8', '#16224a', .5, .4))

# 未解锁小锁（金锁）
save(P, 'ui_lock', 40, 48,
     f'<path d="M11 22 V15 Q11 5 20 5 Q29 5 29 15 V22" stroke="{INK}" stroke-width="9" fill="none" stroke-linecap="round"/>'
     f'<path d="M11 22 V15 Q11 5 20 5 Q29 5 29 15 V22" stroke="url(#gS)" stroke-width="4.5" fill="none" stroke-linecap="round"/>'
     f'<rect x="4" y="20" width="32" height="25" rx="6" fill="url(#gW)" stroke="{INK}" stroke-width="3"/>'
     f'<circle cx="20" cy="30" r="3.6" fill="{INK}"/><path d="M20 31 V38" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>'
     + hi(11, 26, 3, 2, .6, 0), _gd)

# 看广告小图标：红色小电视 + 白色播放三角
save(P, 'ui_ad_badge', 64, 64,
     f'<path d="M24 6 L32 14 L40 6" stroke="{INK}" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
     f'<rect x="4" y="14" width="56" height="42" rx="12" fill="url(#gad)" stroke="{INK}" stroke-width="4"/>'
     f'<path d="M26 25 L42 35 L26 45Z" fill="#fff" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>'
     + hi(16, 22, 7, 3, .5, -10),
     grad('gad', '#ff6b7d', '#c8102e'))
