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
    H = y + rowh; H2 = (H + 15) // 16 * 16  # 高度只取 16 的倍数（Phaser 支持非 2 次幂纹理，省显存）
    A = Image.new('RGBA', (maxw, H2)); frames = {}
    for n, im in ims:
        A.paste(im, pos[n])
        frames[n] = {"frame": {"x": pos[n][0], "y": pos[n][1], "w": im.width, "h": im.height}, "rotated": False, "trimmed": False,
                     "spriteSourceSize": {"x": 0, "y": 0, "w": im.width, "h": im.height}, "sourceSize": {"w": im.width, "h": im.height}}
    A.save(f'{repo}/{dst}.webp', 'WEBP', quality=88, method=6)
    json.dump({"frames": dict(sorted(frames.items())), "meta": {"app": "khelo24 art pipeline", "version": "1", "image": os.path.basename(dst) + ".webp", "format": "RGBA8888", "size": {"w": maxw, "h": H2}, "scale": "1"}},
              open(f'{repo}/{dst}.json', 'w'), indent=1)
    print(dst, os.path.getsize(f'{repo}/{dst}.webp') // 1024, 'KB', (maxw, H2))
for g in ('qila', 'bagh'):
    os.makedirs(f'{repo}/games/{g}/assets/ch2', exist_ok=True)
atlas('qila', 'games/qila/assets/qila')
atlas('bagh', 'games/bagh/assets/bagh')
# 第二章（51 关起）：单独的图集和背景，进第二章时再懒加载
atlas('qila2', 'games/qila/assets/ch2/qila2')
atlas('bagh2', 'games/bagh/assets/ch2/bagh2')
for pack, name, sub in [('qila_bg', 'bg_qila', 'qila/assets/bg'), ('bagh_bg', 'bg_bagh', 'bagh/assets/bg'),
                        ('qila2_bg', 'bg_qila2', 'qila/assets/ch2'), ('bagh2_bg', 'bg_bagh2', 'bagh/assets/ch2')]:
    f = f'{repo}/games/{sub}/{name}.webp'
    Image.open(f'{png}/{pack}/{name}.png').convert('RGB').save(f, 'WEBP', quality=82, method=6)
    print(f, os.path.getsize(f) // 1024, 'KB')
