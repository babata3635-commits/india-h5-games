"""大厅 PNG → apps/lobby/public/{covers,banners,posters}/<slug>.webp 和 og/<slug>.jpg
用法：python3 pack_lobby.py <lobby.cjs 的输出目录> <仓库根>"""
import os
import sys

from PIL import Image

src, repo = sys.argv[1], sys.argv[2]
for slug in sorted(os.listdir(src)):
    if not os.path.isdir(f'{src}/{slug}'):
        continue
    for name, d, ext in (('cover', 'covers', 'webp'), ('banner', 'banners', 'webp'), ('poster', 'posters', 'webp'), ('og', 'og', 'jpg')):
        f = f'{repo}/apps/lobby/public/{d}/{slug}.{ext}'
        im = Image.open(f'{src}/{slug}/{name}.png').convert('RGB')
        if ext == 'webp':
            im.save(f, 'WEBP', quality=72, method=6)
        else:
            im.save(f, 'JPEG', quality=82, optimize=True, progressive=True)
        print(f, im.size, os.path.getsize(f) // 1024, 'KB')
