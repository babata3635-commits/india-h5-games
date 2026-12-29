"""把渲染好的 PNG 打成 Sadak Rush 的图集和远景。用法：python3 pack.py <png 目录> <仓库根>"""
import json, os, sys
from PIL import Image
png, repo = sys.argv[1], sys.argv[2]
items = json.load(open(os.path.join(png, '../svg/manifest.json')))


def atlas(packs, dst):
    ims = []
    for i in items:
        if i['pack'] not in packs: continue
        im = Image.open(f"{png}/{i['pack']}/{i['name']}.png").convert('RGBA')
        # 大件（楼房、广告牌、拱门、饭馆）画得很细，缩一半放进图集，省显存；游戏里按世界尺寸缩放
        if im.width >= 300: im = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
        ims.append((i['name'], im))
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
    json.dump({"frames": dict(sorted(frames.items())), "meta": {"app": "SunQQ art pipeline", "version": "1", "image": os.path.basename(dst) + ".webp", "format": "RGBA8888", "size": {"w": maxw, "h": H2}, "scale": "1"}},
              open(f'{repo}/{dst}.json', 'w'), indent=1)
    print(dst, os.path.getsize(f'{repo}/{dst}.webp') // 1024, 'KB', (maxw, H2))


atlas(('sadak', 'sadak_gate'), 'games/sadak/assets/sadak')
os.makedirs(f'{repo}/games/sadak/assets/bg', exist_ok=True)
for name in ('fields', 'city', 'coast', 'ghat', 'desert', 'night'):
    f = f'{repo}/games/sadak/assets/bg/bg_{name}.webp'
    Image.open(f'{png}/sadak_bg/bg_{name}.png').convert('RGB').save(f, 'WEBP', quality=82, method=6)
    print(f, os.path.getsize(f) // 1024, 'KB')
# 第 2–5 章的素材：开局后后台下载（src/packs.ts）
os.makedirs(f'{repo}/games/sadak/assets/x', exist_ok=True)
atlas(('sadakx',), 'games/sadak/assets/x/sadakx')
# 第 51 关起的素材（art2.py 的 sadak2 / sadak_bg2）：单独一张图集 + 四张远景，游戏里按需下载（src/packs.ts）
os.makedirs(f'{repo}/games/sadak/assets/p2', exist_ok=True)
atlas(('sadak2',), 'games/sadak/assets/p2/sadak2')
for name in ('monsoon', 'snow', 'diwali', 'neon'):
    f = f'{repo}/games/sadak/assets/p2/bg_{name}.webp'
    Image.open(f'{png}/sadak_bg2/bg_{name}.png').convert('RGB').save(f, 'WEBP', quality=82, method=6)
    print(f, os.path.getsize(f) // 1024, 'KB')
