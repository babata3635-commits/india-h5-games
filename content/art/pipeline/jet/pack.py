"""把渲染好的 PNG 打成 Jugaad Jet 的图集和背景。用法：python3 pack.py <png 目录> <仓库根>"""
import json, os, sys
from PIL import Image
png, repo = sys.argv[1], sys.argv[2]
items = json.load(open(os.path.join(png, '../svg/manifest.json')))
# 同名帧（art3.py / art_armor.py 覆盖重画的）只留最后一张
items = list({(i['pack'], i['name']): i for i in items}.values())


# 头两关用不到的图：单独打成 jet1b，进菜单后才在后台下载（见 games/jet/src/late.ts）。
# 改这张名单要同步改 GameScene 的 FALLBACK，并保证这些帧只通过 texOf 取。
LATE = {'boss_pankha', 'boss_genset', 'boss_tanker', 'boss_kabaad', 'e_carrier', 'e_tank', 'e_spinner', 'e_mine', 'e_kite'}


def atlas(pack, dst, keep=lambda n: True):
    ims = [(i['name'], Image.open(f"{png}/{pack}/{i['name']}.png").convert('RGBA')) for i in items if i['pack'] == pack and keep(i['name'])]
    ims.sort(key=lambda t: -t[1].height)
    maxw, pad = 2048, 2
    x = y = rowh = 0; pos = {}
    for n, im in ims:
        w, h = im.size
        if x + w + pad * 2 > maxw: x = 0; y += rowh; rowh = 0
        pos[n] = (x + pad, y + pad); x += w + pad * 2; rowh = max(rowh, h + pad * 2)
    # 高度只取到 8 的倍数（不必是 2 的幂）：显存按实际像素算，2048×600 比 2048×1024 省一半
    H = y + rowh; H2 = (H + 7) // 8 * 8
    A = Image.new('RGBA', (maxw, H2)); frames = {}
    for n, im in ims:
        A.paste(im, pos[n])
        frames[n] = {"frame": {"x": pos[n][0], "y": pos[n][1], "w": im.width, "h": im.height}, "rotated": False, "trimmed": False,
                     "spriteSourceSize": {"x": 0, "y": 0, "w": im.width, "h": im.height}, "sourceSize": {"w": im.width, "h": im.height}}
    A.save(f'{repo}/{dst}.webp', 'WEBP', quality=88, method=6)
    json.dump({"frames": dict(sorted(frames.items())), "meta": {"app": "khelo24 art pipeline", "version": "1", "image": os.path.basename(dst) + ".webp", "format": "RGBA8888", "size": {"w": maxw, "h": H2}, "scale": "1"}},
              open(f'{repo}/{dst}.json', 'w'), indent=1)
    print(dst, os.path.getsize(f'{repo}/{dst}.webp') // 1024, 'KB', (maxw, H2))


atlas('jet', 'games/jet/assets/jet', lambda n: n not in LATE)
os.makedirs(f'{repo}/games/jet/assets/bg', exist_ok=True)
os.makedirs(f'{repo}/games/jet/assets/late', exist_ok=True)
atlas('jet', 'games/jet/assets/late/jet1b', lambda n: n in LATE)
for i in range(4):  # 傍晚、夜晚（2、3）头两关用不到，和 jet1b 一起后台下
    f = f'{repo}/games/jet/assets/{"bg" if i < 2 else "late"}/bg_jet_{i}.webp'
    Image.open(f'{png}/jet_bg/bg_jet_{i}.png').convert('RGB').save(f, 'WEBP', quality=82, method=6)
    print(f, os.path.getsize(f) // 1024, 'KB')
for i in range(2):  # 云层带透明通道，缩一半省体积，游戏里放大显示
    f = f'{repo}/games/jet/assets/bg/clouds_{i}.webp'
    Image.open(f'{png}/jet_bg/clouds_{i}.png').resize((360, 640)).save(f, 'WEBP', quality=80, method=6)
    print(f, os.path.getsize(f) // 1024, 'KB')

# 第二章（太空）：单独的图集和背景，打到后半段才下载，不进首次加载
os.makedirs(f'{repo}/games/jet/assets/space', exist_ok=True)
atlas('jet2', 'games/jet/assets/space/jet2')
for i in range(2):
    f = f'{repo}/games/jet/assets/space/bg_space_{i}.webp'
    Image.open(f'{png}/jet_bg/bg_space_{i}.png').convert('RGB').save(f, 'WEBP', quality=82, method=6)
    print(f, os.path.getsize(f) // 1024, 'KB')
for i in range(2):
    f = f'{repo}/games/jet/assets/space/stars_{i}.webp'
    Image.open(f'{png}/jet_bg/stars_{i}.png').resize((360, 640)).save(f, 'WEBP', quality=80, method=6)
    print(f, os.path.getsize(f) // 1024, 'KB')
