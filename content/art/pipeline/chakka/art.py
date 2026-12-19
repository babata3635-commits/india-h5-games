"""Chakka Champs 美术：代码绘制 SVG → render.cjs 渲染 PNG → pack.py 打图集。全部原创。

用法：python3 art.py <out_svg_dir>
可染色的精灵（名字带 tint=True）会输出三份：<name>__a（明暗灰）、<name>__b（墨色）、<name>__c（纯白），
pack.py 据此算出底图 <name> 和遮罩 <name>_m。
"""
import json, math, os, sys
from rig import (INK, KEY, KEYD, bat, batter_back, BATTER_POSES, BATTER_W, BATTER_H, front_person,
                 BOWLER_W, BOWLER_H, BOWLER_GROUND, BOWLER_O, BOWLER_POSES,
                 FIELDER_W, FIELDER_H, FIELDER_GROUND, FIELDER_O, FIELDER_POSES,
                 UMPIRE_W, UMPIRE_H, UMPIRE_GROUND, UMPIRE_O, UMPIRE_POSES, face_front, shadow)
import venues

out = sys.argv[1]
items = []
FONT = '&quot;Baloo 2&quot;'


def save(pack, name, w, h, body, defs='', tint=False):
    os.makedirs(f'{out}/{pack}', exist_ok=True)
    variants = {'': (None, None)} if not tint else {'__a': ('#FFFFFF', '#A9A9A9'), '__b': (INK, INK), '__c': ('#FFFFFF', '#FFFFFF')}
    for suf, (k1, k2) in variants.items():
        b = body if k1 is None else body.replace(KEY, k1).replace(KEYD, k2)
        open(f'{out}/{pack}/{name}{suf}.svg', 'w').write(
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><defs>{defs}</defs>{b}</svg>')
        items.append({'pack': pack, 'name': name + suf, 'w': w, 'h': h})


def shade(hex_, k):
    h = hex_.lstrip('#'); r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    f = (lambda v: int(v + (255 - v) * k)) if k > 0 else (lambda v: int(v * (1 + k)))
    return '#%02x%02x%02x' % (f(r), f(g), f(b))


def star_pts(cx, cy, n, r1, r2, rot=-90):
    pts = []
    for i in range(n * 2):
        r = r1 if i % 2 == 0 else r2
        a = math.radians(rot + i * 180 / n)
        pts.append(f'{cx + r * math.cos(a):.1f},{cy + r * math.sin(a):.1f}')
    return ' '.join(pts)


# ═════════════ 角色
for name, pose in BATTER_POSES.items():
    save('chakka_bat', f'bat_{name}', BATTER_W, BATTER_H, batter_back(pose), tint=True)
for name, pose in BOWLER_POSES.items():
    o = dict(BOWLER_O, **({'mood': pose['mood']} if 'mood' in pose else {}))
    save('chakka', f'bowl_{name}', BOWLER_W, BOWLER_H, front_person(BOWLER_W, BOWLER_H, BOWLER_GROUND, pose, o), tint=True)
for name, pose in FIELDER_POSES.items():
    o = dict(FIELDER_O, **({'mood': pose['mood']} if 'mood' in pose else {}))
    save('chakka', f'fld_{name}', FIELDER_W, FIELDER_H, front_person(FIELDER_W, FIELDER_H, FIELDER_GROUND, pose, o), tint=True)
# 守场员扑球：横着的身体
dive = (shadow(70, 98, 56) +
        f'<g transform="rotate(-72 60 70)">' + front_person(120, 170, 160, dict(hip=(60, 110), feet=((48, 158), (76, 150)), hands=((40, 24), (64, 20)), lean=0, ball='L'), dict(FIELDER_O, mood='shout')).split('/>', 1)[1] + '</g>')
save('chakka', 'fld_dive', 150, 110, dive, tint=True)
for name, pose in UMPIRE_POSES.items():
    o = dict(UMPIRE_O, **({'mood': pose['mood']} if 'mood' in pose else {}))
    save('chakka', f'ump_{name}', UMPIRE_W, UMPIRE_H, front_person(UMPIRE_W, UMPIRE_H, UMPIRE_GROUND, pose, o))

# ═════════════ 三柱门（击球端，从背后看）和横木
def stumps(broken=False):
    s = shadow(40, 124, 34, 6)
    xs = (18, 40, 62)
    for i, x in enumerate(xs):
        rot = (-22, 6, 28)[i] if broken else 0
        s += (f'<g transform="rotate({rot} {x} 122)"><rect x="{x - 5}" y="18" width="10" height="106" rx="4" fill="#F5E6C8" stroke="{INK}" stroke-width="4"/>'
              f'<rect x="{x - 2}" y="24" width="3" height="94" rx="1.5" fill="#fff" opacity=".7"/>'
              f'<rect x="{x - 5}" y="40" width="10" height="7" fill="#E23B3B" opacity=".75"/></g>')
    if not broken:
        s += f'<rect x="13" y="11" width="29" height="8" rx="4" fill="#FF9F1C" stroke="{INK}" stroke-width="3.5"/><rect x="38" y="11" width="29" height="8" rx="4" fill="#FF9F1C" stroke="{INK}" stroke-width="3.5"/>'
    return s
save('chakka', 'stumps', 80, 130, stumps())
save('chakka', 'stumps_broken', 80, 130, stumps(True))
save('chakka', 'bail', 34, 14, f'<rect x="2" y="3" width="30" height="8" rx="4" fill="#FF9F1C" stroke="{INK}" stroke-width="3.5"/>')

# ═════════════ 球、影子、落点、时机圈、特效
save('chakka', 'ball', 40, 40,
     f'<circle cx="20" cy="20" r="16" fill="#D7263D" stroke="{INK}" stroke-width="4"/>'
     f'<path d="M9 9 q11 11 22 22" fill="none" stroke="#FFF4DC" stroke-width="2.4" stroke-dasharray="2.6 2.4"/>'
     f'<path d="M12 7 q12 11 22 21" fill="none" stroke="#FFF4DC" stroke-width="2.4" stroke-dasharray="2.6 2.4" opacity=".7"/>'
     f'<ellipse cx="14" cy="13" rx="5" ry="3.5" fill="#fff" opacity=".55" transform="rotate(-35 14 13)"/>')
save('chakka', 'ball_white', 40, 40,
     f'<circle cx="20" cy="20" r="16" fill="#FAFAF5" stroke="{INK}" stroke-width="4"/>'
     f'<path d="M9 9 q11 11 22 22" fill="none" stroke="#E23B3B" stroke-width="2.4" stroke-dasharray="2.6 2.4"/>'
     f'<ellipse cx="14" cy="13" rx="5" ry="3.5" fill="#fff" opacity=".9" transform="rotate(-35 14 13)"/>')
save('chakka', 'glow', 96, 96, '<circle cx="48" cy="48" r="46" fill="url(#g)"/>',
     '<radialGradient id="g"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset=".35" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>')
save('chakka', 'shadow', 64, 24, '<ellipse cx="32" cy="12" rx="30" ry="10" fill="url(#g)"/>',
     '<radialGradient id="g"><stop offset="0" stop-color="#0B1430" stop-opacity=".55"/><stop offset="1" stop-color="#0B1430" stop-opacity="0"/></radialGradient>')
save('chakka', 'marker', 160, 64,
     '<ellipse cx="80" cy="32" rx="74" ry="27" fill="none" stroke="#fff" stroke-width="7"/>'
     '<ellipse cx="80" cy="32" rx="52" ry="18" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="10 8"/>'
     '<ellipse cx="80" cy="32" rx="16" ry="6" fill="#fff"/>')
save('chakka', 'ring', 200, 200,
     '<circle cx="100" cy="100" r="92" fill="none" stroke="#fff" stroke-width="10"/>'
     '<circle cx="100" cy="100" r="92" fill="none" stroke="#FFC93C" stroke-width="4" stroke-dasharray="20 14"/>')
save('chakka', 'ring_core', 80, 80,
     '<circle cx="40" cy="40" r="32" fill="#FFC93C" fill-opacity=".28" stroke="#FFC93C" stroke-width="7"/>'
     f'<circle cx="40" cy="40" r="32" fill="none" stroke="{INK}" stroke-width="2" opacity=".5"/>')
save('chakka', 'spark', 64, 64, f'<polygon points="{star_pts(32, 32, 4, 30, 6)}" fill="#fff"/>')
save('chakka', 'puff', 64, 64, '<circle cx="32" cy="32" r="30" fill="url(#g)"/>',
     '<radialGradient id="g"><stop offset="0" stop-color="#E8D6B0" stop-opacity=".9"/><stop offset=".6" stop-color="#E8D6B0" stop-opacity=".5"/><stop offset="1" stop-color="#E8D6B0" stop-opacity="0"/></radialGradient>')
save('chakka', 'flame', 64, 96,
     f'<path d="M32 4 q8 22 22 34 q12 16 6 34 q-8 22 -28 22 q-20 0 -28 -22 q-6 -18 6 -32 q2 12 10 16 q-4 -24 12 -52Z" fill="#FF7B00" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>'
     f'<path d="M32 40 q6 14 14 22 q6 12 0 22 q-6 8 -14 8 q-10 0 -14 -10 q-4 -10 4 -20 q2 8 6 8 q-2 -14 4 -30Z" fill="#FFC93C"/>'
     f'<path d="M32 66 q6 8 4 16 q-2 6 -6 6 q-6 0 -6 -6 q0 -8 8 -16Z" fill="#FFF4DC"/>')

# 徽章：4 / 6 / 出局 / 热手
def burst_badge(col, inner):
    return (f'<polygon points="{star_pts(110, 110, 18, 104, 86)}" fill="{shade(col, -.25)}" stroke="{INK}" stroke-width="6" stroke-linejoin="round" transform="translate(0 6)"/>'
            f'<polygon points="{star_pts(110, 110, 18, 104, 86)}" fill="{col}" stroke="{INK}" stroke-width="6" stroke-linejoin="round"/>'
            f'<circle cx="110" cy="110" r="74" fill="#fff" opacity=".18"/>'
            f'<path d="M58 78 q18 -34 58 -40" stroke="#fff" stroke-width="10" stroke-linecap="round" fill="none" opacity=".5"/>' + inner)
num_txt = lambda s, size=150: f'<text x="110" y="{110 + size * .36:.0f}" text-anchor="middle" font-family="{FONT}" font-weight="800" font-size="{size}" fill="#fff" stroke="{INK}" stroke-width="9" paint-order="stroke">{s}</text>'
save('chakka', 'badge_four', 220, 230, burst_badge('#1FA398', num_txt('4')))
save('chakka', 'badge_six', 220, 230, burst_badge('#FF9F1C', num_txt('6')))
save('chakka', 'badge_out', 220, 230, burst_badge('#E23B3B',
     f'<path d="M72 72 L148 148 M148 72 L72 148" stroke="{INK}" stroke-width="32" stroke-linecap="round"/><path d="M72 72 L148 148 M148 72 L72 148" stroke="#fff" stroke-width="18" stroke-linecap="round"/>'))

# 局内金币（不是 Sun）：金色硬币 + 交叉球棒和球
coin = (f'<circle cx="32" cy="34" r="27" fill="#C98A12" stroke="{INK}" stroke-width="4"/>'
        f'<circle cx="32" cy="30" r="27" fill="#FFC93C" stroke="{INK}" stroke-width="4"/>'
        f'<circle cx="32" cy="30" r="19" fill="none" stroke="#E0A21F" stroke-width="3"/>'
        f'<path d="M22 42 L38 18" stroke="{INK}" stroke-width="8" stroke-linecap="round"/><path d="M22 42 L38 18" stroke="#FFF4DC" stroke-width="4" stroke-linecap="round"/>'
        f'<circle cx="41" cy="38" r="5" fill="#E23B3B" stroke="{INK}" stroke-width="2.5"/>'
        f'<path d="M15 20 q5 -9 14 -10" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".6"/>')
save('chakka', 'coin', 64, 66, coin)

# 小图标：球型提示（hint）
save('chakka', 'arrow', 64, 64, f'<path d="M32 4 L58 36 H42 V60 H22 V36 H6Z" fill="#FFC93C" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>')

# ═════════════ 击球手头像（菜单）：6 位原创击球手
BATTERS = {
    'veer': dict(skin='#C98B5E', hair='#2A1E1A', band=None, mood='smile', jersey='#2F80ED'),
    'chhotu': dict(skin='#A86F45', hair='#1B1410', band='#FF9F1C', mood='smile', jersey='#1FA398'),
    'tara': dict(skin='#D9A07A', hair='#2A1E1A', mood='smile', jersey='#E84A7F', braid=True),
    'bheem': dict(skin='#9C6440', hair='#1B1410', mood='focus', jersey='#E23B3B', mustache=True, big=True),
    'kabir': dict(skin='#B97A50', hair='#4A2E1E', band='#7FD1F2', mood='smile', jersey='#FF9F1C', curls=True),
    'zoya': dict(skin='#C98B5E', hair='#1B1410', mood='focus', jersey='#7B4FC9', braid=True, bun=True),
}
for bid, o in BATTERS.items():
    g = f'<circle cx="80" cy="80" r="76" fill="{shade(o["jersey"], .55)}" stroke="{INK}" stroke-width="5"/>'
    g += f'<clipPath id="c"><circle cx="80" cy="80" r="73"/></clipPath><g clip-path="url(#c)">'
    w = 64 if o.get('big') else 54
    g += f'<path d="M{80 - w} 168 q0 -42 {w} -44 q{w} 2 {w} 44Z" fill="{o["jersey"]}" stroke="{INK}" stroke-width="5"/>'
    g += f'<path d="M66 125 l14 16 l14 -16" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>'
    g += f'<rect x="70" y="104" width="20" height="22" fill="{o["skin"]}" stroke="{INK}" stroke-width="4"/>'
    if o.get('braid'):
        g += f'<path d="M50 70 q-16 40 -2 70" stroke="{INK}" stroke-width="18" stroke-linecap="round" fill="none"/><path d="M50 70 q-16 40 -2 70" stroke="{o["hair"]}" stroke-width="11" stroke-linecap="round" fill="none"/>'
    g += face_front(80, 78, 38, o)
    if o.get('curls'):
        for i in range(6):
            g += f'<circle cx="{52 + i * 11}" cy="{44 + (i % 2) * 4}" r="9" fill="{o["hair"]}" stroke="{INK}" stroke-width="3"/>'
    if o.get('bun'):
        g += f'<circle cx="80" cy="34" r="13" fill="{o["hair"]}" stroke="{INK}" stroke-width="4"/>'
    g += '</g>'
    save('chakka', f'face_{bid}', 160, 160, g)

# ═════════════ 标题 logo
logo = ('<g transform="rotate(-4 330 120)">'
        f'<text x="330" y="112" text-anchor="middle" font-family="{FONT}" font-weight="800" font-size="118" fill="#fff" stroke="{INK}" stroke-width="20" paint-order="stroke" stroke-linejoin="round">CHAKKA</text>'
        f'<text x="330" y="112" text-anchor="middle" font-family="{FONT}" font-weight="800" font-size="118" fill="url(#lg1)">CHAKKA</text>'
        f'<text x="352" y="214" text-anchor="middle" font-family="{FONT}" font-weight="800" font-size="104" fill="#fff" stroke="{INK}" stroke-width="20" paint-order="stroke" stroke-linejoin="round">CHAMPS</text>'
        f'<text x="352" y="214" text-anchor="middle" font-family="{FONT}" font-weight="800" font-size="104" fill="url(#lg2)">CHAMPS</text>'
        '</g>'
        f'<g transform="translate(70 158) rotate(-38)">{bat(0, 0, -90, 150, .9)}</g>'
        f'<circle cx="604" cy="52" r="30" fill="#D7263D" stroke="{INK}" stroke-width="6"/><path d="M586 36 q18 16 36 34" fill="none" stroke="#FFF4DC" stroke-width="3.5" stroke-dasharray="4 4"/>'
        f'<ellipse cx="594" cy="42" rx="8" ry="5" fill="#fff" opacity=".6" transform="rotate(-35 594 42)"/>'
        f'<path d="M548 70 q-20 6 -40 0 M552 86 q-26 12 -52 10" stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none" opacity=".8"/>')
save('chakka', 'logo', 660, 250, logo,
     '<linearGradient id="lg1" x1="0" y1="0" x2="0" y2="1"><stop offset=".15" stop-color="#FFFFFF"/><stop offset="1" stop-color="#FFE7A8"/></linearGradient>'
     '<linearGradient id="lg2" x1="0" y1="0" x2="0" y2="1"><stop offset=".1" stop-color="#FFD84D"/><stop offset="1" stop-color="#FF9F1C"/></linearGradient>')

# ═════════════ 场地背景（720×1280，含地面透视）
for vid in venues.VENUES:
    w, h, body, defs = venues.render(vid)
    save('chakka_bg', f'venue_{vid}', w, h, body, defs)

json.dump(items, open(f'{out}/manifest.json', 'w'))
print('svg', len(items))
