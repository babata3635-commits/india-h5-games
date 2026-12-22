"""打包：WebP 图集（Phaser JSON Hash，每帧 2px 间距 + 1px 外扩）+ 背景 WebP + layout.json。
用法：python3 pack.py <png目录> <svg目录> <仓库根>"""
import json, os, shutil, sys
from PIL import Image
png, svg, repo = sys.argv[1:4]
items = json.load(open(f'{svg}/manifest.json'))
A = f'{repo}/games/shaadi/assets'
os.makedirs(f'{A}/bg', exist_ok=True); os.makedirs(f'{A}/venue', exist_ok=True)


def extrude(im):
    w, h = im.size
    e = Image.new('RGBA', (w + 2, h + 2))
    e.paste(im, (1, 1))
    e.paste(im.crop((0, 0, w, 1)), (1, 0)); e.paste(im.crop((0, h - 1, w, h)), (1, h + 1))
    e.paste(e.crop((1, 0, 2, h + 2)), (0, 0)); e.paste(e.crop((w, 0, w + 1, h + 2)), (w + 1, 0))
    return e


def shelf(ims, maxw):
    pad = 2; x = y = rowh = 0; pos = {}
    for n, im in ims:
        w, h = im.size
        if x + w + 2 + pad * 2 > maxw: x = 0; y += rowh; rowh = 0
        pos[n] = (x + pad + 1, y + pad + 1); x += w + 2 + pad * 2; rowh = max(rowh, h + 2 + pad * 2)
    return pos, y + rowh


def atlas(pack, dst, q=88, maxw=2048):
    ims, src = [], {}
    for i in items:
        if i['pack'] != pack: continue
        im = Image.open(f"{png}/{pack}/{i['name']}.png").convert('RGBA')
        bb = im.getchannel('A').point(lambda a: 255 if a > 2 else 0).getbbox() or (0, 0, 1, 1)
        src[i['name']] = (im.size, bb)
        ims.append((i['name'], im.crop(bb)))
    ims.sort(key=lambda t: (-t[1].height, t[0]))
    # 最窄的宽度：在不超过 2048 高的前提下尽量方
    best = None
    for mw in range(512, maxw + 1, 64):
        pos, H = shelf(ims, mw)
        if H <= 2048 and (best is None or mw * H < best[0]):
            best = (mw * H, mw, pos, H)
    assert best, f'{pack} 放不进 2048×2048'
    _, mw, pos, H = best
    H = (H + 3) // 4 * 4
    used = max(pos[n][0] + im.width + 3 for n, im in ims)
    mw = min(mw, (used + 3) // 4 * 4)
    S = Image.new('RGBA', (mw, H)); frames = {}
    for n, im in ims:
        S.paste(extrude(im), (pos[n][0] - 1, pos[n][1] - 1))
        (sw, sh), bb = src[n]
        frames[n] = {"frame": {"x": pos[n][0], "y": pos[n][1], "w": im.width, "h": im.height}, "rotated": False, "trimmed": (im.width, im.height) != (sw, sh),
                     "spriteSourceSize": {"x": bb[0], "y": bb[1], "w": im.width, "h": im.height}, "sourceSize": {"w": sw, "h": sh}}
    S.save(f'{dst}.webp', 'WEBP', quality=q, method=6)
    json.dump({"frames": dict(sorted(frames.items())), "meta": {"app": "shaadi art pipeline", "version": "1", "image": os.path.basename(dst) + ".webp",
                                                              "format": "RGBA8888", "size": {"w": mw, "h": H}, "scale": "1"}}, open(f'{dst}.json', 'w'), indent=1)
    print(f'{dst}.webp', os.path.getsize(f'{dst}.webp') // 1024, 'KB', (mw, H), len(frames), 'frames')


def bg(pack, name, dst, q=82):
    Image.open(f'{png}/{pack}/{name}.png').convert('RGB').save(dst, 'WEBP', quality=q, method=6)
    print(dst, os.path.getsize(dst) // 1024, 'KB')


atlas('main', f'{A}/shaadi')
bg('bg', 'bg_board', f'{A}/bg/bg_board.webp', 80)
for n in range(1, 8):
    bg('venue_bg', f'venue_{n}', f'{A}/bg/venue_{n}.webp', 78)
    atlas(f'c{n}', f'{A}/venue/c{n}', 74)
shutil.copy(f'{svg}/layout.json', f'{A}/venue/layout.json')
print('layout.json ok')
