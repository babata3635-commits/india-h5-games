import json, os, sys
from PIL import Image
png, game = sys.argv[1], sys.argv[2]
items = json.load(open(os.path.join(png, '../svg/manifest.json')))
ims = [(i['name'], Image.open(f"{png}/diya/{i['name']}.png").convert('RGBA')) for i in items if i['pack'] == 'diya']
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
    px, py = pos[n]
    A.paste(im, (px, py))
    frames[n] = {"frame": {"x": px, "y": py, "w": im.width, "h": im.height}, "rotated": False, "trimmed": False,
                 "spriteSourceSize": {"x": 0, "y": 0, "w": im.width, "h": im.height}, "sourceSize": {"w": im.width, "h": im.height}}
A.save(f'{game}/assets/diya.webp', 'WEBP', quality=88, method=6)
json.dump({"frames": dict(sorted(frames.items())), "meta": {"app": "diya art pipeline", "version": "1", "image": "diya.webp", "format": "RGBA8888", "size": {"w": maxw, "h": H2}, "scale": "1"}},
          open(f'{game}/assets/diya.json', 'w'), indent=1)
Image.open(f'{png}/diya_bg/bg_night.png').convert('RGB').save(f'{game}/assets/bg/bg_night.webp', 'WEBP', quality=82, method=6)
for f in ('diya.webp', 'bg/bg_night.webp'): print(f, os.path.getsize(f'{game}/assets/{f}') // 1024, 'KB')
