"""把渲染好的 PNG 打成图集。可染色精灵（__a/__b/__c 三份）在这里拆成底图 <name> 和遮罩 <name>_m。"""
import json, os, sys
import numpy as np
from PIL import Image
png, repo = sys.argv[1], sys.argv[2]
items = json.load(open(os.path.join(png, '../svg/manifest.json')))


def split_tint(pack, base):
    """a = 球衣画成明暗灰，b = 画成墨色，c = 画成纯白。遮罩 alpha = 覆盖率，颜色 = 明暗。"""
    a, b, c = (np.asarray(Image.open(f'{png}/{pack}/{base}__{s}.png').convert('RGBA')).astype(np.float32) for s in 'abc')
    cov = np.clip((c[..., :3] - b[..., :3]).mean(-1) / (255 - np.array([0x1D, 0x2B, 0x53]).mean()), 0, 1)
    shade = np.clip((a[..., :3] - b[..., :3]).mean(-1) / np.maximum(1, (c[..., :3] - b[..., :3]).mean(-1)), 0, 1)
    m = np.zeros(a.shape, np.uint8)
    m[..., 0] = m[..., 1] = m[..., 2] = (shade * 255).astype(np.uint8)
    m[..., 3] = (cov * a[..., 3]).clip(0, 255).astype(np.uint8)
    m[cov < .02] = 0
    base_im, mask_im = Image.fromarray(b.astype(np.uint8)), Image.fromarray(m)
    # 大厅图（lobby.cjs）也要用拆好的两层
    base_im.save(f'{png}/{pack}/{base}.png'); mask_im.save(f'{png}/{pack}/{base}_m.png')
    return base_im, mask_im


def atlas(pack, dst, maxw=1024):
    ims = []
    names = sorted({i['name'] for i in items if i['pack'] == pack})
    for n in names:
        if n.endswith('__a'):
            base, mask = split_tint(pack, n[:-3])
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
