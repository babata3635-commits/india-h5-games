"""按 layout.json 把装修件摆进场景，出效果图（自检用，也给大厅封面用）。
用法：python3 compose.py <png目录> <svg目录(含layout.json)> <输出目录> [风格0-2|mix] [只摆前N件]"""
import json, os, sys
from PIL import Image, ImageOps
png = svg = None
_L = {}


def layout():
    if svg not in _L:
        _L[svg] = json.load(open(f'{svg}/layout.json'))
    return _L[svg]


def scene(n, style='0', upto=8):
    ch = layout()['chapters'][str(n)]
    S = Image.open(f'{png}/venue_bg/venue_{n}.png').convert('RGBA')
    ps = sorted(ch['pieces'][:upto], key=lambda p: p['depth'])
    for k, p in enumerate(ps):
        st = (int(p['id'].split('_')[1]) % 3) if style == 'mix' else int(style)
        im = Image.open(f'{png}/c{n}/{p["id"]}_{st}.png').convert('RGBA')
        for (x, y, flip) in [(p['x'], p['y'], False)] + ([(p['mirror']['x'], p['mirror']['y'], True)] if 'mirror' in p else []):
            i2 = ImageOps.mirror(im) if flip else im
            S.alpha_composite(i2, (int(x - i2.width / 2), int(y - i2.height / 2)))
    return S


if __name__ == '__main__':
    png, svg, dst = sys.argv[1:4]
    style = sys.argv[4] if len(sys.argv) > 4 else '0'
    upto = int(sys.argv[5]) if len(sys.argv) > 5 else 8
    os.makedirs(dst, exist_ok=True)
    for n in range(1, 8):
        scene(n, style, upto).convert('RGB').save(f'{dst}/venue_{n}_full_{style}.png')
    print('ok')
