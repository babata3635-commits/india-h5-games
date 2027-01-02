"""把渲染好的 PNG 打成图集。可染色精灵（__a/__b/__c 三份）由 tint.py 拆成底图 <name> 和遮罩 <name>_m。"""
import json, os, sys
from PIL import Image
from tint import split_tint
png, repo = sys.argv[1], sys.argv[2]
items = json.load(open(os.path.join(png, '../svg/manifest.json')))


def atlas(pack, dst, maxw=1024):
    ims = []
    names = sorted({i['name'] for i in items if i['pack'] == pack})
    for n in names:
        if n.endswith('__a'):
            base, mask = split_tint(f'{png}/{pack}', n[:-3])
            ims += [(n[:-3], base), (n[:-3] + '_m', mask)]
        elif n.endswith('__b') or n.endswith('__c'):
            continue
        else:
            ims.append((n, Image.open(f'{png}/{pack}/{n}.png').convert('RGBA')))
    ims.sort(key=lambda t: (-t[1].height, t[0]))
    pad = 2
    x = y = rowh = 0; pos = {}
    for n, im in ims:
        w, h = im.size
        if x + w + pad * 2 > maxw: x = 0; y += rowh; rowh = 0
        pos[n] = (x + pad, y + pad); x += w + pad * 2; rowh = max(rowh, h + pad * 2)
    H = y + rowh
    A = Image.new('RGBA', (maxw, H)); frames = {}
    for n, im in ims:
        A.paste(im, pos[n])
        frames[n] = {"frame": {"x": pos[n][0], "y": pos[n][1], "w": im.width, "h": im.height}, "rotated": False, "trimmed": False,
                     "spriteSourceSize": {"x": 0, "y": 0, "w": im.width, "h": im.height}, "sourceSize": {"w": im.width, "h": im.height}}
    os.makedirs(os.path.dirname(f'{repo}/{dst}'), exist_ok=True)
    A.save(f'{repo}/{dst}.webp', 'WEBP', quality=90, method=6)
    json.dump({"frames": dict(sorted(frames.items())), "meta": {"app": "khelo24 art pipeline", "version": "1", "image": os.path.basename(dst) + ".webp", "format": "RGBA8888", "size": {"w": maxw, "h": H}, "scale": "1"}},
              open(f'{repo}/{dst}.json', 'w'), indent=1)
    print(dst, os.path.getsize(f'{repo}/{dst}.webp') // 1024, 'KB', (maxw, H))


atlas('chakka', 'games/chakka/assets/chakka')
atlas('chakka_bat', 'games/chakka/assets/batter')
os.makedirs(f'{repo}/games/chakka/assets/bg', exist_ok=True)
for i in items:
    if i['pack'] == 'chakka_bg':
        f = f'{repo}/games/chakka/assets/bg/{i["name"]}.webp'
        Image.open(f'{png}/chakka_bg/{i["name"]}.png').convert('RGB').save(f, 'WEBP', quality=80, method=6)
        print(f, os.path.getsize(f) // 1024, 'KB')
