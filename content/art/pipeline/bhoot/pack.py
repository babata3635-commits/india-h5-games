"""把渲染好的 PNG 打成图集和背景。用法：python3 pack.py <png 目录> <仓库根>

bhoot.webp    对局用（小鬼、Boss、炮车、墙、子弹、特效）
bhoot_ui.webp 界面用（技能图标、卡框、道具、工坊）
"""
import json, os, sys
from PIL import Image
png, repo = sys.argv[1], sys.argv[2]
items = json.load(open(os.path.join(png, '../svg/manifest.json')))
A = f'{repo}/games/bhoot/assets'
os.makedirs(f'{A}/bg', exist_ok=True)


def place(ims, maxw, pad):
    """天际线装箱（最低最左），返回位置和高度。"""
    sky = [(0, 0, maxw)]; pos = {}; H = 0
    for n, im in ims:
        w, h = im.width + pad * 2, im.height + pad * 2; best = None
        for i, (x, _, _) in enumerate(sky):
            if x + w > maxw: continue
            y, need, j = 0, w, i
            while need > 0: y = max(y, sky[j][1]); need -= sky[j][2]; j += 1
            if best is None or (y + h, x) < best[:2]: best = (y + h, x, y)
        top, x, y = best; pos[n] = (x + pad, y + pad); H = max(H, top); new = []
        for sx, sy, sw in sky:
            if sx + sw <= x or sx >= x + w: new.append((sx, sy, sw)); continue
            if sx < x: new.append((sx, sy, x - sx))
            if sx + sw > x + w: new.append((x + w, sy, sx + sw - x - w))
        new.append((x, top, w)); sky = sorted(new)
    return pos, H


def atlas(pack, q):
    ims = [(i['name'], Image.open(f"{png}/{pack}/{i['name']}.png").convert('RGBA')) for i in items if i['pack'] == pack]
    ims.sort(key=lambda t: (-t[1].height, -t[1].width))
    maxw, pad = 2048, 2
    pos, H = place(ims, maxw, pad); H = (H + 3) // 4 * 4
    assert H <= 2048, (pack, H)
    sheet = Image.new('RGBA', (maxw, H)); frames = {}
    for n, im in ims:
        sheet.paste(im, pos[n])
        frames[n] = {"frame": {"x": pos[n][0], "y": pos[n][1], "w": im.width, "h": im.height}, "rotated": False, "trimmed": False,
                     "spriteSourceSize": {"x": 0, "y": 0, "w": im.width, "h": im.height}, "sourceSize": {"w": im.width, "h": im.height}}
    sheet.save(f'{A}/{pack}.webp', 'WEBP', quality=q, method=6)
    json.dump({"frames": dict(sorted(frames.items())), "meta": {"app": "khelo24 art pipeline", "version": "1", "image": f"{pack}.webp", "format": "RGBA8888", "size": {"w": maxw, "h": H}, "scale": "1"}},
              open(f'{A}/{pack}.json', 'w'), indent=1)
    print(pack, os.path.getsize(f'{A}/{pack}.webp') // 1024, 'KB', (maxw, H), len(ims), '帧')


atlas('bhoot', 82)
atlas('bhoot_ui', 86)
for i in items:
    if i['pack'] != 'bg': continue
    f = f"{A}/bg/{i['name']}.webp"; im = Image.open(f"{png}/bg/{i['name']}.png")
    if i['name'].startswith('bg_'): im.convert('RGB').save(f, 'WEBP', quality=80, method=6)
    else: im.save(f, 'WEBP', quality=80, method=6)
    print(i['name'], os.path.getsize(f) // 1024, 'KB')
