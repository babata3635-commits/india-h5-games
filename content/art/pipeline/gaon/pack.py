"""打包 Gaon Raste 图集和背景。用法：python3 pack.py <png 目录> <仓库根>"""
import json, os, sys
from PIL import Image
png, repo = sys.argv[1], sys.argv[2]
items = json.load(open(os.path.join(png, '../svg/manifest.json')))
# 屏幕上一格最大约 80px；素材按 ~2 倍画，这里统一缩到 0.75 省体积
SCALE = {'card_bg': 1, 'cloud': .8}


def atlas(pack, dst, k=.75):
    ims = []
    for i in items:
        if i['pack'] != pack: continue
        im = Image.open(f"{png}/{pack}/{i['name']}.png").convert('RGBA')
        s = SCALE.get(i['name'], k)
        if s != 1: im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
        ims.append((i['name'], im))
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
    A.save(f'{repo}/{dst}.webp', 'WEBP', quality=88, method=6)
    json.dump({"frames": dict(sorted(frames.items())), "meta": {"app": "khelo24 art pipeline", "version": "1", "image": os.path.basename(dst) + ".webp", "format": "RGBA8888", "size": {"w": maxw, "h": H2}, "scale": "1"}},
              open(f'{repo}/{dst}.json', 'w'), indent=1)
    print(dst, os.path.getsize(f'{repo}/{dst}.webp') // 1024, 'KB', (maxw, H2))


os.makedirs(f'{repo}/games/gaon/assets/bg', exist_ok=True)
atlas('gaon', 'games/gaon/assets/gaon')
for n, mode, q in [('bg_gaon', 'RGB', 80), ('grass', 'RGB', 85), ('near', 'RGBA', 85)]:
    f = f'{repo}/games/gaon/assets/bg/{n}.webp'
    Image.open(f'{png}/gaon_bg/{n}.png').convert(mode).save(f, 'WEBP', quality=q, method=6)
    print(f, os.path.getsize(f) // 1024, 'KB')
