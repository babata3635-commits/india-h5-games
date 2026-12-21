"""自检总览图：把一组 PNG 排成网格（可指定缩放），存 PNG。用法：python3 sheet.py <png目录> <输出.png> <pack> [前缀,...] [--scale 0.5] [--cols N] [--bg #hex]"""
import sys, os, glob, json
from PIL import Image, ImageDraw, ImageFont
a = sys.argv[1:]
png, dst, pack = a[0], a[1], a[2]
rest = a[3:]
scale, cols, bg, prefixes = 1.0, 8, '#F6E3C4', None
i = 0
while i < len(rest):
    if rest[i] == '--scale': scale = float(rest[i + 1]); i += 2
    elif rest[i] == '--cols': cols = int(rest[i + 1]); i += 2
    elif rest[i] == '--bg': bg = rest[i + 1]; i += 2
    else: prefixes = rest[i].split(','); i += 1
man = json.load(open(os.path.join(png, '../svg/manifest.json')))
names = [m['name'] for m in man if m['pack'] == pack and (not prefixes or any(m['name'].startswith(p) for p in prefixes))]
ims = [(n, Image.open(f'{png}/{pack}/{n}.png').convert('RGBA')) for n in names]
cw = int(max(im.width for _, im in ims) * scale) + 12; ch = int(max(im.height for _, im in ims) * scale) + 26
rows = (len(ims) + cols - 1) // cols
S = Image.new('RGBA', (cw * cols, ch * rows), bg)
d = ImageDraw.Draw(S)
try: f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 12)
except Exception: f = ImageFont.load_default()
for k, (n, im) in enumerate(ims):
    if scale != 1: im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
    x, y = (k % cols) * cw, (k // cols) * ch
    S.alpha_composite(im, (x + 6 + (cw - 12 - im.width) // 2, y + 4 + (ch - 30 - im.height) // 2))
    d.text((x + 6, y + ch - 18), n, fill='#1D2B53', font=f)
os.makedirs(os.path.dirname(dst), exist_ok=True)
S.convert('RGB').save(dst)
print(dst, S.size)
