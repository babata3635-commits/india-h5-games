"""把渲染好的 PNG 打成 Phaser 图集（carrom）+ 棋盘、背景 WebP。用法：python3 pack.py /tmp/carrom/png <仓库根>"""
import json, os, sys
from PIL import Image
png, repo = sys.argv[1], sys.argv[2]
items = json.load(open(os.path.join(png, '../svg/manifest.json')))


def atlas(pack, dst):
    ims = [(i['name'], Image.open(f"{png}/{pack}/{i['name']}.png").convert('RGBA')) for i in items if i['pack'] == pack]
    ims.sort(key=lambda t: -t[1].height)
    maxw, pad = 1024, 2
    x = y = rowh = 0; pos = {}
    for n, im in ims:
        w, h = im.size
        if x + w + pad * 2 > maxw: x = 0; y += rowh; rowh = 0
        pos[n] = (x + pad, y + pad); x += w + pad * 2; rowh = max(rowh, h + pad * 2)
    H = y + rowh; H2 = 1
    while H2 < H: H2 *= 2
    A = Image.new('RGBA', (maxw, H2)); frames = {}
    for n, im in ims:
        A.paste(im, pos[n])
        frames[n] = {"frame": {"x": pos[n][0], "y": pos[n][1], "w": im.width, "h": im.height}, "rotated": False, "trimmed": False,
                     "spriteSourceSize": {"x": 0, "y": 0, "w": im.width, "h": im.height}, "sourceSize": {"w": im.width, "h": im.height}}
    A.save(f'{repo}/{dst}.webp', 'WEBP', quality=90, method=6)
    json.dump({"frames": dict(sorted(frames.items())), "meta": {"app": "khelo24 art pipeline", "version": "1", "image": os.path.basename(dst) + ".webp", "format": "RGBA8888", "size": {"w": maxw, "h": H2}, "scale": "1"}},
              open(f'{repo}/{dst}.json', 'w'), indent=1)
    print(dst, os.path.getsize(f'{repo}/{dst}.webp') // 1024, 'KB', (maxw, H2))


atlas('carrom', 'games/carrom/assets/carrom')
os.makedirs(f'{repo}/games/carrom/assets/bg', exist_ok=True)
for pack, name, mode in [('carrom_bg', 'bg_carrom', 'RGB'), ('carrom_board', 'board', 'RGBA')]:
    f = f'{repo}/games/carrom/assets/bg/{name}.webp'
    Image.open(f'{png}/{pack}/{name}.png').convert(mode).save(f, 'WEBP', quality=90, method=6)
    print(f, os.path.getsize(f) // 1024, 'KB')
