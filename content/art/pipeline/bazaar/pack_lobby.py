"""大厅 PNG → WebP：apps/lobby/public/{covers,banners,posters}/bazaar.webp
用法：python3 pack_lobby.py <lobby png目录> <仓库根>"""
import os, sys
from PIL import Image
src, repo = sys.argv[1], sys.argv[2]
for name, d in (('cover', 'covers'), ('banner', 'banners'), ('poster', 'posters')):
    f = f'{repo}/apps/lobby/public/{d}/bazaar.webp'
    Image.open(f'{src}/{name}.png').convert('RGB').save(f, 'WEBP', quality=72, method=6)
    print(f, Image.open(f).size, os.path.getsize(f) // 1024, 'KB')
