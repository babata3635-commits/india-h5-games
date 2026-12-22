"""UI：订单卡 card / card_ready、对话框 dialog（mehndi 花边）、标题挂牌 title_board、勾 tick、布袋格 slot。"""
import math
from lib import *
from items import marigold, rose, leaf, ORANGE, YEL, RED, GREEN, PINK, WOOD


def panel(w, h, c=CREAM, r=24, edge=True, s=1.0, inset=8):
    gid = nid('g')
    o = (f'<defs><linearGradient id="{gid}" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="#FFFBEF"/><stop offset=".55" stop-color="{c}"/><stop offset="1" stop-color="#F2D9AE"/></linearGradient></defs>'
         f'<rect x="4" y="10" width="{w - 8}" height="{h - 14}" rx="{r}" fill="#7A3A2A" opacity=".3"/>'
         f'<rect x="4" y="4" width="{w - 8}" height="{h - 12}" rx="{r}" fill="url(#{gid})" stroke="{INK}" stroke-width="5"/>'
         f'<rect x="10" y="10" width="{w - 20}" height="{h - 24}" rx="{r - 6}" fill="none" stroke="{GOLD}" stroke-width="3"/>'
         f'<path d="M14 {h * .5} L14 {r + 10} Q14 14 {r + 10} 14 L{w * .6} 14" fill="none" stroke="#fff" stroke-width="3" opacity=".8"/>')
    if edge:
        o += mehndi_edge(4, 4, w - 8, h - 12, '#D9963A', s, inset + 6)
    return o


def card(ready=False):
    w, h = 216, 184
    o = ''
    if ready:
        o += f'<rect x="0" y="0" width="{w}" height="{h}" rx="30" fill="#8CF07A" opacity=".55" filter="url(#b4)"/>'
    o += panel(w, h, '#FFF1D6' if not ready else '#EFFFD8', 24, True, .62, 2)
    o += f'<rect x="22" y="{h - 70}" width="{w - 44}" height="48" rx="16" fill="#E9C99A" opacity=".45"/>'
    if ready:
        o += f'<rect x="4" y="4" width="{w - 8}" height="{h - 12}" rx="24" fill="none" stroke="#5BBA47" stroke-width="6"/>'
        o += f'<rect x="12" y="12" width="{w - 24}" height="{h - 28}" rx="18" fill="none" stroke="#C8F5A8" stroke-width="2.4"/>'
        o += sparkle(w - 18, 18, 7) + sparkle(18, h - 26, 5)
    return o


def dialog():
    w, h = 680, 260
    o = panel(w, h, '#FFF1D6', 30, True, 1.1, 6)
    # 顶部中间的小花饰
    o += f'<g transform="translate({w / 2} 10)">' + marigold(0, 0, 13, ORANGE, 3, 2.6, 2) + marigold(-24, 2, 9, YEL, 4, 2.2, 2) + marigold(24, 2, 9, YEL, 5, 2.2, 2) + '</g>'
    return o


def title_board():
    w, h = 460, 160
    o = ''
    # 绳子 + 钉
    for x in (96, w - 96):
        o += line(f'M{x} 0 L{x} 40', '#7A4A2A', 4) + line(f'M{x} 0 L{x} 40', '#C8913E', 2)
    o += shadow(w / 2, h - 10, w * .42, 8, .25)
    sh = f'M20 46 Q{w / 2} 30 {w - 20} 46 L{w - 12} {h - 34} Q{w / 2} {h - 20} 12 {h - 34}Z'
    o += vol(path(sh), '#B5462E', sw=5, inner=wood_lines(20, 50, w - 40, h - 90, drk('#B5462E', .3), 4, 3) + zari(f'M30 56 Q{w / 2} 42 {w - 30} 56', GOLD, 3) + zari(f'M24 {h - 44} Q{w / 2} {h - 30} {w - 24} {h - 44}', GOLD, 3))
    o += f'<path d="M40 64 Q{w / 2} 52 {w - 40} 64 L{w - 36} {h - 54} Q{w / 2} {h - 42} 36 {h - 54}Z" fill="#8E2F1E" opacity=".45"/>'
    for x in (96, w - 96):
        o += vol(circ(x, 46, 7), GOLD, 'rad', sw=2.6)
    # 两端花串
    for x in (22, w - 22):
        for k in range(4):
            o += marigold(x, 56 + k * 18, 9, ORANGE if k % 2 else YEL, x + k, 2.2, 2)
    o += leaf(20, 46, 22, 7, 200, GREEN) + leaf(w - 20, 46, 22, 7, -20, GREEN)
    return o


def tick():
    return shadow(32, 58, 22, 4) + vol(circ(32, 30, 26), '#5BBA47', 'rad', sw=4) + \
        f'<path d="M19 31 L28 40 L46 20" fill="none" stroke="{INK}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>' + \
        f'<path d="M19 31 L28 40 L46 20" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>' + hl(22, 16, 6, 3, .5)


def slot():
    pid, pd = pattern_def('dots', '#E9C08A', '#F5D9AC', 12)
    return f'<defs>{pd}</defs>' + f'<rect x="6" y="8" width="100" height="100" rx="22" fill="#7A3A2A" opacity=".25"/>' + \
        vol(rect(6, 6, 100, 98, 22), '#E9C08A', sw=4, grad=f'url(#{pid})', inner=f'<rect x="6" y="6" width="100" height="98" fill="#5B2A6E" opacity=".08"/>' + f'<rect x="12" y="12" width="88" height="86" rx="17" fill="none" stroke="#B5702E" stroke-width="2" stroke-dasharray="5 4"/>')


def build(out):
    out.save('main', 'card', 216, 184, card())
    out.save('main', 'card_ready', 216, 184, card(True))
    out.save('main', 'dialog', 680, 260, dialog())
    out.save('main', 'title_board', 460, 160, title_board())
    out.save('main', 'tick', 64, 64, tick())
    out.save('main', 'slot', 112, 112, slot())
