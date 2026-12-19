# Mithai Box / Gulal Drop 的大厅封面(800x600，带标题字)、横幅(1600x800，不带字、主体靠右)、详情海报(720x1280)。
# 先跑 wager2.py + wager_pack.py 生成图集，再跑：python3 content/art/pipeline/wager2_lobby.py（需要 Pillow）
import json, math, os, random
from PIL import Image, ImageDraw, ImageFont

R = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../..')) + '/'
FONTP = R + 'content/art/fonts/Baloo2-Variable.woff2'
INK = (29, 43, 83, 255)
OUT = R + 'apps/lobby/public/'


def atlas(g):
    im = Image.open(f'{R}games/{g}/assets/{g}.webp').convert('RGBA')
    fr = json.load(open(f'{R}games/{g}/assets/{g}.json'))['frames']

    def get(n, scale=1.0, rot=0, tint=None):
        f = fr[n]['frame']
        c = im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))
        if tint:
            # 和 Phaser 的 setTint 一样：乘法着色
            r, g_, b, a = c.split()
            r = r.point(lambda v: v * tint[0] // 255); g_ = g_.point(lambda v: v * tint[1] // 255); b = b.point(lambda v: v * tint[2] // 255)
            c = Image.merge('RGBA', (r, g_, b, a))
        if scale != 1:
            c = c.resize((max(1, int(c.width * scale)), max(1, int(c.height * scale))), Image.LANCZOS)
        if rot:
            c = c.rotate(rot, expand=True, resample=Image.BICUBIC)
        return c
    return get


def fill(p, W, H, ay=0.5):
    im = Image.open(p).convert('RGBA')
    s = max(W / im.width, H / im.height)
    im = im.resize((int(im.width * s) + 1, int(im.height * s) + 1), Image.LANCZOS)
    x = (im.width - W) // 2
    y = int((im.height - H) * ay)
    return im.crop((x, y, x + W, y + H))


def paste(base, img, cx, cy):
    base.alpha_composite(img, (int(cx - img.width / 2), int(cy - img.height / 2)))


def title(base, text, cx, cy, size, fill=(255, 201, 60, 255)):
    f = ImageFont.truetype(FONTP, size)
    f.set_variation_by_name('ExtraBold')
    d = ImageDraw.Draw(base)
    d.text((cx + 4, cy + 7), text, font=f, fill=INK, anchor='mm', stroke_width=size // 7, stroke_fill=INK)
    d.text((cx, cy), text, font=f, fill=fill, anchor='mm', stroke_width=size // 7, stroke_fill=INK)


def hex2(c):
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))


# ------------------------------------------------------------------ Mithai Box
m = atlas('mines')


def mines_grid(base, cx, cy, cell, layout):
    """layout: 字符串列表，L=盒盖 0-3=点心 G=金色 C=辣椒"""
    rows = len(layout); cols = len(layout[0])
    w = cols * cell + cell * 0.3
    x0 = cx - w / 2; y0 = cy - (rows * cell + cell * 0.3) / 2
    layer = Image.new('RGBA', base.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).rounded_rectangle((x0 + 6, y0 + 12, x0 + w + 6, y0 + rows * cell + cell * 0.3 + 12), radius=int(cell * .28), fill=(29, 43, 83, 90))
    base.alpha_composite(layer)
    d = ImageDraw.Draw(base)
    d.rounded_rectangle((x0, y0, x0 + w, y0 + rows * cell + cell * 0.3), radius=int(cell * .28), fill=(122, 47, 88, 255), outline=INK, width=6)
    d.rounded_rectangle((x0 + 10, y0 + 10, x0 + w - 10, y0 + rows * cell + cell * 0.3 - 10), radius=int(cell * .22), outline=(255, 201, 60, 255), width=4)
    s = cell / 132
    for r, line in enumerate(layout):
        for c, ch in enumerate(line):
            x = x0 + cell * 0.15 + cell * (c + 0.5); y = y0 + cell * 0.15 + cell * (r + 0.5)
            if ch == 'L':
                paste(base, m('lid', s), x, y)
            else:
                tint = (255, 241, 176) if ch == 'G' else (255, 179, 168) if ch == 'C' else None
                paste(base, m('cell', s, tint=tint), x, y)
                fr = {'G': 'sweet_gold', 'C': 'chili'}.get(ch, f'sweet_{ch}')
                paste(base, m(fr, s * .92), x, y)


def mines_art(W, H, kind):
    b = fill(R + 'games/mines/assets/bg/bg.webp', W, H, 0.35 if kind != 'poster' else 0.5)
    if kind == 'banner':
        mines_grid(b, W * 0.62, H * 0.52, 118, ['L0LL1', '2GLLC', 'LL3L0', 'C1LL2'])
        paste(b, m('halwai', 1.5), W * 0.9, H - 170)
    elif kind == 'cover':
        mines_grid(b, W * 0.5, H * 0.6, 92, ['L0L1L', '2LGLC', 'L3LL0'])
        title(b, 'Mithai Box', W / 2, 92, 96)
    else:
        mines_grid(b, W * 0.5, H * 0.5, 120, ['L0LL1', '2GLLC', 'LL3L0', 'C1LL2', 'L2L0L'])
        paste(b, m('halwai', 1.3), W * 0.8, H - 150)
    return b.convert('RGB')


# ------------------------------------------------------------------ Gulal Drop
d_ = atlas('drop')
POT_COLS = ['#F2542D', '#FF7E5F', '#FFB347', '#FFE27A', '#8BE06F', '#6FE0D2']


def drop_board(base, cx, top, dx, dy, rows, balls, mults=None):
    layer = Image.new('RGBA', base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    w = (rows + 3) * dx + 20
    d.rounded_rectangle((cx - w / 2, top - 40, cx + w / 2, top + rows * dy), radius=40, fill=(29, 43, 83, 80), outline=(255, 255, 255, 150), width=5)
    base.alpha_composite(layer)
    peg = d_('peg', dx / 58 * 0.78)
    for r in range(rows):
        n = r + 3
        for j in range(n):
            paste(base, peg, cx + (j - (n - 1) / 2) * dx, top + r * dy)
    slots = rows + 1
    for s in range(slots):
        dist = abs(s - rows / 2)
        col = hex2(POT_COLS[5 - min(5, int(round(dist * 5 / (rows / 2))))])
        paste(base, d_('pot', (dx + 4) / 60, tint=col), cx + (s - rows / 2) * dx, top + rows * dy + 34)
    for (frame, r, off) in balls:
        paste(base, d_(frame, dx / 58 * 0.95), cx + off * dx, top + r * dy - dx * 0.4)


def drop_art(W, H, kind):
    b = fill(R + 'games/drop/assets/bg/bg.webp', W, H, 0.5 if kind == 'poster' else 0.1)
    balls = [('ball_0', 2, 0.5), ('ball_gold', 5, -0.5), ('ball_2', 7, 1.5), ('ball_3', 3, -1.5)]
    if kind == 'banner':
        drop_board(b, W * 0.68, 150, 50, 46, 10, balls)
        paste(b, d_('pichkari', 0.55), W * 0.68, 90)
        sp = d_('splat', 2.2, tint=(255, 126, 182)); paste(b, sp, W * 0.36, H * 0.72)
        sp = d_('splat', 1.5, tint=(111, 224, 210)); paste(b, sp, W * 0.2, H * 0.4)
    elif kind == 'cover':
        drop_board(b, W * 0.5, 210, 40, 34, 8, [('ball_0', 1, 0.5), ('ball_gold', 4, 0), ('ball_2', 6, 1)])
        title(b, 'Gulal Drop', W / 2, 92, 96)
    else:
        drop_board(b, W * 0.5, 320, 56, 56, 10, balls)
        paste(b, d_('pichkari', 0.6), W * 0.5, 240)
    return b.convert('RGB')


for name, fn in (('mines', mines_art), ('drop', drop_art)):
    fn(800, 600, 'cover').save(f'{OUT}covers/{name}.webp', quality=86)
    fn(1600, 800, 'banner').save(f'{OUT}banners/{name}.webp', quality=86)
    fn(720, 1280, 'poster').save(f'{OUT}posters/{name}.webp', quality=86)
print('ok')
