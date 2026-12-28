import json, os, sys
from PIL import Image
png, repo = sys.argv[1], sys.argv[2]
items = json.load(open(os.path.join(png, '../svg/manifest.json')))
def atlas(pack, dst):
    ims = [(i['name'], Image.open(f"{png}/{pack}/{i['name']}.png").convert('RGBA')) for i in items if i['pack'] == pack]
    ims.sort(key=lambda t: -t[1].height)
    maxw, pad = 2048, 2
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
atlas('jod', 'games/jod/assets/jod')
atlas('kancha', 'games/kancha/assets/kancha')
# 100 关改版：怪物/Boss/道具（进菜单后后台下载）和第二章（第 44 关起下载），都不进首次加载
for g in ('kancha', 'jod'):
    os.makedirs(f'{repo}/games/{g}/assets/late', exist_ok=True)
    atlas(f'{g}_mon', f'games/{g}/assets/late/{g}_mon')
    atlas(f'{g}_ch2', f'games/{g}/assets/late/{g}_ch2')
    for k in (2, 3, 4):
        f = f'{repo}/games/{g}/assets/late/bg_{g}_{k}.webp'
        Image.open(f'{png}/{g}_bg/bg_{g}_{k}.png').convert('RGB').save(f, 'WEBP', quality=82, method=6)
        print(f, os.path.getsize(f) // 1024, 'KB')
for pack, name, game in [('jod_bg', 'bg_jod', 'jod'), ('kancha_bg', 'bg_kancha', 'kancha')]:
    f = f'{repo}/games/{game}/assets/bg/{name}.webp'
    Image.open(f'{png}/{pack}/{name}.png').convert('RGB').save(f, 'WEBP', quality=82, method=6)
    print(f, os.path.getsize(f) // 1024, 'KB')
