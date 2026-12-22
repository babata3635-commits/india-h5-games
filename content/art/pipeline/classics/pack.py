"""PNG → WebP 图集（Phaser JSON Hash）+ 背景 WebP。用法：python3 pack.py <png目录> <仓库根>
- pack `<game>`：直接进图集；pack `<game>_items`：先裁边、等比缩进 120、居中到 128 再进同一张图集；pack `<game>_bg`：单独存 WebP。
每帧 2px 间距 + 1px 外扩（防缩放出缝）。"""
import json, os, sys
from PIL import Image

png, repo = sys.argv[1], sys.argv[2]
items = json.load(open(os.path.join(png, '../svg/manifest.json')))


def extrude(im, e=1):
    w, h = im.size
    big = Image.new('RGBA', (w + 2 * e, h + 2 * e))
    big.paste(im, (e, e))
    big.paste(im.crop((0, 0, w, 1)).resize((w, e)), (e, 0)); big.paste(im.crop((0, h - 1, w, h)).resize((w, e)), (e, h + e))
    big.paste(big.crop((e, 0, e + 1, h + 2 * e)).resize((e, h + 2 * e)), (0, 0))
    big.paste(big.crop((w + e - 1, 0, w + e, h + 2 * e)).resize((e, h + 2 * e)), (w + e, 0))
    return big


def fit(im, out=128, box=120):
    a = im.split()[3].point(lambda v: 255 if v > 10 else 0)
    im = im.crop(a.getbbox())
    k = min(box / im.width, box / im.height)
    im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    c = Image.new('RGBA', (out, out))
    c.alpha_composite(im, ((out - im.width) // 2, (out - im.height) // 2))
    return c


def atlas(game, maxw=1024):
    out = f'{repo}/games/{game}/assets'
    ims = [(i['name'], Image.open(f"{png}/{i['pack']}/{i['name']}.png").convert('RGBA')) for i in items if i['pack'] == game]
    ims += [(i['name'], fit(Image.open(f"{png}/{i['pack']}/{i['name']}.png").convert('RGBA'))) for i in items if i['pack'] == game + '_items']
    if not ims:
        return
    if max(im.width for _, im in ims) + 4 > maxw:
        maxw = 2048
    ims.sort(key=lambda t: (-t[1].height, -t[1].width))
    pad, e = 2, 1
    x = y = rowh = 0; pos = {}
    for n, im in ims:
        w, h = im.size
        cw, ch = w + 2 * e + pad, h + 2 * e + pad
        if x + cw > maxw: x = 0; y += rowh; rowh = 0
        pos[n] = (x + e, y + e); x += cw; rowh = max(rowh, ch)
    H = (y + rowh + 3) // 4 * 4
    assert H <= 2048, (game, H)
    A = Image.new('RGBA', (maxw, H)); frames = {}
    for n, im in ims:
        px, py = pos[n]
        A.paste(extrude(im, e), (px - e, py - e))
        frames[n] = {"frame": {"x": px, "y": py, "w": im.width, "h": im.height}, "rotated": False, "trimmed": False,
                     "spriteSourceSize": {"x": 0, "y": 0, "w": im.width, "h": im.height}, "sourceSize": {"w": im.width, "h": im.height}}
    A.save(f'{out}/{game}.webp', 'WEBP', quality=90, method=6)
    json.dump({"frames": dict(sorted(frames.items())), "meta": {"app": "khelo24 art pipeline (classics v2)", "version": "2", "image": f"{game}.webp",
                                                              "format": "RGBA8888", "size": {"w": maxw, "h": H}, "scale": "1"}},
              open(f'{out}/{game}.json', 'w'), indent=1)
    print(f'{game}.webp', (maxw, H), len(ims), 'frames', os.path.getsize(f'{out}/{game}.webp') // 1024, 'KB')
    os.makedirs(f'{out}/bg', exist_ok=True)
    for i in items:
        if i['pack'] == game + '_bg':
            f = f"{out}/bg/{i['name']}.webp"
            Image.open(f"{png}/{i['pack']}/{i['name']}.png").convert('RGB').save(f, 'WEBP', quality=84, method=6)
            print(f, os.path.getsize(f) // 1024, 'KB')


for g in sorted({i['pack'].split('_')[0] for i in items}):
    atlas(g)
