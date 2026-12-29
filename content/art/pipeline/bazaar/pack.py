"""PNG → WebP 图集（Phaser JSON Hash）+ 背景 WebP。
用法：python3 pack.py <png目录> <仓库根>
每帧 2px 间距 + 1px 外扩（边缘像素复制一圈，防止缩放时出缝）。"""
import json, os, sys
from PIL import Image

png, repo = sys.argv[1], sys.argv[2]
items = json.load(open(os.path.join(png, '../svg/manifest.json')))
OUT = f'{repo}/games/bazaar/assets'
os.makedirs(f'{OUT}/bg', exist_ok=True)


def extrude(im, e=1):
    w, h = im.size
    big = Image.new('RGBA', (w + 2 * e, h + 2 * e))
    big.paste(im, (e, e))
    big.paste(im.crop((0, 0, w, 1)).resize((w, e)), (e, 0)); big.paste(im.crop((0, h - 1, w, h)).resize((w, e)), (e, h + e))
    big.paste(big.crop((e, 0, e + 1, h + 2 * e)).resize((e, h + 2 * e)), (0, 0))
    big.paste(big.crop((w + e - 1, 0, w + e, h + 2 * e)).resize((e, h + 2 * e)), (w + e, 0))
    return big


def atlas(pack, name, maxw=2048):
    ims = [(i['name'], Image.open(f"{png}/{pack}/{i['name']}.png").convert('RGBA')) for i in items if i['pack'] == pack]
    ims.sort(key=lambda t: (-t[1].height, -t[1].width))
    pad, e = 2, 1
    x = y = rowh = 0; pos = {}
    for n, im in ims:
        w, h = im.size
        cw, ch = w + 2 * e + pad, h + 2 * e + pad
        if x + cw > maxw: x = 0; y += rowh; rowh = 0
        pos[n] = (x + e, y + e); x += cw; rowh = max(rowh, ch)
    H = y + rowh
    H = (H + 3) // 4 * 4
    assert H <= 2048, (name, H)
    A = Image.new('RGBA', (maxw, H)); frames = {}
    for n, im in ims:
        px, py = pos[n]
        A.paste(extrude(im, e), (px - e, py - e))
        frames[n] = {"frame": {"x": px, "y": py, "w": im.width, "h": im.height}, "rotated": False, "trimmed": False,
                     "spriteSourceSize": {"x": 0, "y": 0, "w": im.width, "h": im.height}, "sourceSize": {"w": im.width, "h": im.height}}
    A.save(f'{OUT}/{name}.webp', 'WEBP', quality=88, method=6)
    json.dump({"frames": dict(sorted(frames.items())), "meta": {"app": "khelo24 art pipeline (bazaar)", "version": "1", "image": f"{os.path.basename(name)}.webp",
                                                              "format": "RGBA8888", "size": {"w": maxw, "h": H}, "scale": "1"}},
              open(f'{OUT}/{name}.json', 'w'), indent=1)
    print(f'{name}.webp', (maxw, H), len(ims), 'frames', os.path.getsize(f'{OUT}/{name}.webp') // 1024, 'KB')


atlas('bazaar', 'bazaar')
atlas('items_a', 'items_a')
atlas('items_b', 'items_b')
atlas('foes', 'foes')
# 第二章（第 51 关起）单独一个文件夹，游戏第 44 关起后台下载
os.makedirs(f'{OUT}/mela', exist_ok=True)
atlas('mela', 'mela/mela')
for i in items:
    if i['pack'] == 'bg_mela':
        f = f"{OUT}/mela/{i['name']}.webp"
        Image.open(f"{png}/bg_mela/{i['name']}.png").convert('RGB').save(f, 'WEBP', quality=82, method=6)
        print(f, os.path.getsize(f) // 1024, 'KB')
for i in items:
    if i['pack'] == 'bg':
        f = f"{OUT}/bg/{i['name']}.webp"
        Image.open(f"{png}/bg/{i['name']}.png").convert('RGB').save(f, 'WEBP', quality=82, method=6)
        print(f, os.path.getsize(f) // 1024, 'KB')
