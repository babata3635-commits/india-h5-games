"""自检图：每个主题的货物总览 + 模拟游戏画面 mockup + 通用件总览。
用法：python3 preview.py <png目录> <仓库根> <输出目录>"""
import json, os, random, re, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

png, repo, out = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(out, exist_ok=True)
FONT = f'{repo}/content/art/fonts/Baloo2-Variable.woff2'
THEMES = ['spice', 'sweets', 'bangles', 'toys', 'flowers', 'fruits', 'festival', 'textiles', 'kitchen', 'music', 'pottery', 'chai']
# 题材避讳替换（和 stage.ts 的 THEME_ITEMS 对齐时用）
RENAME = {'toys_13': 'kathputli puppet', 'pottery_16': 'clay teapot', 'music_11': 'tambourine', 'music_14': 'khartal',
          'festival_10': 'balloons', 'festival_11': 'mehndi cone', 'festival_15': 'fairy lights', 'flowers_14': 'neem sprig'}


def font(sz, wght=800):
    f = ImageFont.truetype(FONT, sz)
    try:
        f.set_variation_by_axes([wght])
    except Exception:
        pass
    return f


def names():
    src = open(f'{repo}/games/bazaar/src/logic/stage.ts').read()
    blk = src[src.index('THEME_ITEMS'):]
    out_ = {}
    for th in THEMES:
        m = re.search(th + r': \[(.*?)\]', blk, re.S)
        arr = re.findall(r"'([^']+)'", m.group(1))
        for i, n in enumerate(arr):
            k = f'{th}_{i + 1:02d}'
            out_[k] = RENAME.get(k, n)
    return out_


def img(pack, name):
    return Image.open(f'{png}/{pack}/{name}.png').convert('RGBA')


def item_pack(k):
    return 'items_a' if THEMES.index(k.rsplit('_', 1)[0]) < 6 else 'items_b'


TILE = img('bazaar', 'tile'); BACK = img('bazaar', 'tile_back'); MASK = img('bazaar', 'tile_mask'); SHADOW = img('bazaar', 'shadow')
ITEM_SCALE = .82   # 货物画在牌面中心，缩放 0.82（128 → 105px）


def tile_with(kind, dim=0.0, back=False, extra=None):
    """一张牌（含货物），返回 RGBA 120×132。dim：被压住的暗度（0..1）。"""
    t = (BACK if back else TILE).copy()
    if not back:
        it = img(item_pack(kind), kind)
        sz = int(128 * ITEM_SCALE)
        it = it.resize((sz, sz), Image.LANCZOS)
        t.alpha_composite(it, ((120 - sz) // 2, (120 - sz) // 2 + 1))
    if extra:
        for e in extra:
            ov = img('bazaar', e)
            if e == 'lock':
                ov = ov.resize((54, 63), Image.LANCZOS)
                t.alpha_composite(ov, (33, 28))
            else:
                t.alpha_composite(ov, (0, 0))
    if dim:
        m = MASK.copy()
        a = m.split()[3].point(lambda v: int(v * dim))
        m.putalpha(a)
        t.alpha_composite(m)
    return t


def overview(nm):
    big = font(30); small = font(15, 600); tiny = font(13, 600)
    for th in THEMES:
        W, Hh = 8 * 140 + 40, 2 * 190 + 210
        im = Image.new('RGBA', (W, Hh), '#F4E6C8')
        bg = Image.open(f'{png}/bg/bg_bazaar_0.png').convert('RGBA').crop((24, 300, 24 + W, 300 + Hh)) if False else None
        d = ImageDraw.Draw(im)
        d.rectangle((0, 0, W, 56), fill='#1D2B53')
        d.text((20, 8), f'Bazaar Jodi · {th}  (16 kinds)', font=big, fill='#FFC93C')
        for i in range(16):
            k = f'{th}_{i + 1:02d}'
            x, y = 20 + (i % 8) * 140, 70 + (i // 8) * 190
            im.alpha_composite(SHADOW, (x - 12 + 10, y - 12 + 4))
            im.alpha_composite(tile_with(k), (x + 10, y))
            d.text((x + 70, y + 140), k, font=small, fill='#1D2B53', anchor='ma')
            d.text((x + 70, y + 158), nm[k][:20], font=tiny, fill='#6E3A1C', anchor='ma')
        # 60px 缩略行（游戏里最小显示尺寸），再加一行压暗版
        y0 = 70 + 2 * 190 + 4
        d.text((20, y0 - 4), '60px:', font=small, fill='#1D2B53')
        for i in range(16):
            k = f'{th}_{i + 1:02d}'
            t = tile_with(k).resize((60, 66), Image.LANCZOS)
            im.alpha_composite(t, (80 + i * 66, y0))
            t2 = tile_with(k, dim=.45).resize((60, 66), Image.LANCZOS)
            im.alpha_composite(t2, (80 + i * 66, y0 + 74))
        d.text((20, y0 + 74), 'dim:', font=small, fill='#1D2B53')
        im.convert('RGB').save(f'{out}/items_{th}.png', optimize=True)


def mockup(bgi, th, level, fname, boss=False):
    rnd = random.Random(bgi * 7 + 3)
    im = Image.open(f'{png}/bg/bg_bazaar_{bgi}.png').convert('RGBA')
    d = ImageDraw.Draw(im)
    kinds = [f'{th}_{i:02d}' for i in rnd.sample(range(1, 17), 12)]
    S = .64
    tw, th_ = int(120 * S), int(132 * S)
    face = int(120 * S)
    # 布局：3 层（底层 7×7 菱形+中间满，上两层错半格逐层收小）
    layers = []
    base = ['..###..', '.#####.', '#######', '#######', '#######', '.#####.', '..###..']
    layers.append([(c, r) for r, row in enumerate(base) for c, ch in enumerate(row) if ch == '#'])
    layers.append([(c + .5, r + .5) for r in range(1, 5) for c in range(1, 5)] + [(.5, 2.5), (5.5, 2.5), (.5, 3.5), (5.5, 3.5)])
    layers.append([(c + 1, r + 1) for r in range(1, 4) for c in range(1, 4) if (c, r) != (2, 2)])
    layers.append([(2.5, 2.5), (1.5, 1.5), (3.5, 3.5)])
    x0 = (720 - 7 * face) / 2; y0 = 300
    placed = []
    for li, L in enumerate(layers):
        for (c, r) in L:
            placed.append((li, c, r, rnd.choice(kinds)))

    def covered(li, c, r):
        return any(l2 > li and abs(c2 - c) < 1 and abs(r2 - r) < 1 for l2, c2, r2, _ in placed)
    specials = {(1, 1.5, 1.5): ['tile_gold'], (1, 4.5, 4.5): ['ice'], (2, 3, 2): ['lock'], (0, 0, 3): ['ice_crack']}
    sh = SHADOW.resize((int(SHADOW.width * S), int(SHADOW.height * S)), Image.LANCZOS)
    for li, c, r, k in placed:
        x = int(x0 + c * face); y = int(y0 + r * face - li * 6)
        cov = covered(li, c, r)
        back = cov and li == 0 and rnd.random() < .3
        t = tile_with(k, dim=.42 if cov else 0, back=back, extra=specials.get((li, c, r)))
        t = t.resize((tw, th_), Image.LANCZOS)
        im.alpha_composite(sh, (x - int(12 * S) + 3, y - int(12 * S) + 4))
        im.alpha_composite(t, (x, y))
    # 顶部挂牌 + 关卡文字 + 金币
    sign = img('bazaar', 'boss_sign' if boss else 'sign')
    if boss:
        sign = sign.resize((int(sign.width * .82), int(sign.height * .82)), Image.LANCZOS)
        im.alpha_composite(sign, ((720 - sign.width) // 2, 56))
        d.text((360, 56 + int(150 * .82)), f'Level {level}', font=font(46), fill='#FFF4DC', anchor='mm', stroke_width=6, stroke_fill='#1D2B53')
    else:
        sign = sign.resize((int(sign.width * .8), int(sign.height * .8)), Image.LANCZOS)
        im.alpha_composite(sign, ((720 - sign.width) // 2, 128))
        d.text((360, 128 + int(76 * .8)), f'Level {level}', font=font(40), fill='#FFF4DC', anchor='mm', stroke_width=6, stroke_fill='#1D2B53')
    coin = img('bazaar', 'coin').resize((48, 48), Image.LANCZOS)
    d.rounded_rectangle((548, 30, 700, 78), 24, fill='#1D2B53')
    im.alpha_composite(coin, (544, 30))
    d.text((626, 54), '1,250', font=font(30), fill='#FFC93C', anchor='mm')
    th_icon = img('bazaar', f'th_{th}').resize((64, 64), Image.LANCZOS)
    im.alpha_composite(th_icon, (24, 22))
    # 货槽：3 张同类刚好 + 另外几张
    tray = img('bazaar', 'tray')
    ty = 1018
    if not boss:
        warn = img('bazaar', 'tray_warn')
        im.alpha_composite(warn, (10 - 20, ty - 20))
    im.alpha_composite(tray, (10, ty))
    slot_k = [kinds[0], kinds[0], kinds[1], kinds[1], kinds[2], kinds[3]] if not boss else [kinds[0], kinds[0], kinds[4]]
    sx0 = 10 + (700 - 7 * 90 - 6 * 6) / 2
    for i, k in enumerate(slot_k):
        t = tile_with(k).resize((86, 95), Image.LANCZOS)
        im.alpha_composite(t, (int(sx0 + i * 96 + 2), ty + 22))
    # 道具栏
    bf = ['b_magnet', 'b_shuffle', 'b_out', 'b_undo', 'b_revive']
    cnt = ['2', '1', '3', '0', '1']
    for i, b in enumerate(bf):
        bi = img('bazaar', b if cnt[i] != '0' else 'b_disabled')
        if cnt[i] == '0':
            bi2 = img('bazaar', b)
            bi2 = ImageEnhance.Color(bi2).enhance(0.1)
            bi2 = ImageEnhance.Brightness(bi2).enhance(.8)
            bi = bi2
        bi = bi.resize((104, 104), Image.LANCZOS)
        bx = 40 + i * 132; by = 1168
        im.alpha_composite(bi, (bx, by))
        badge = img('bazaar', 'b_plus_badge' if cnt[i] == '0' else 'b_lock_badge').resize((40, 40), Image.LANCZOS)
        im.alpha_composite(badge, (bx + 70, by + 64))
        if cnt[i] != '0':
            d.text((bx + 90, by + 84), cnt[i], font=font(26), fill='#1D2B53', anchor='mm')
    im.convert('RGB').save(f'{out}/{fname}.png', optimize=True)


def ui_sheet():
    items = [i for i in json.load(open(f'{png}/../svg/manifest.json')) if i['pack'] == 'bazaar']
    W = 1500; x = y = 0; rowh = 0; pos = []
    for it in items:
        w, h = it['w'], it['h']
        if x + w > W: x = 0; y += rowh + 12; rowh = 0
        pos.append((x + 10, y + 10)); x += w + 12; rowh = max(rowh, h)
    im = Image.new('RGBA', (W + 20, y + rowh + 20), '#6E8A5E')
    for it, p in zip(items, pos):
        im.alpha_composite(img('bazaar', it['name']), p)
    im.convert('RGB').save(f'{out}/ui_sheet.png', optimize=True)


def bg_sheet():
    im = Image.new('RGB', (4 * 360 + 30, 640))
    for i in range(4):
        t = Image.open(f'{png}/bg/bg_bazaar_{i}.png').convert('RGB').resize((360, 640), Image.LANCZOS)
        im.paste(t, (i * 370, 0))
    im.save(f'{out}/backgrounds.png', optimize=True)


if __name__ == '__main__':
    nm = names()
    overview(nm)
    mockup(0, 'spice', 3, 'mockup_day')
    mockup(1, 'sweets', 17, 'mockup_dusk')
    mockup(2, 'bangles', 26, 'mockup_night')
    mockup(3, 'festival', 70, 'mockup_fest_boss', boss=True)
    ui_sheet()
    bg_sheet()
    print('ok', out)
