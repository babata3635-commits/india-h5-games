"""高画质档的 2 倍贴图。不重新排版：照着已经提交的 1 倍图集 JSON，把每帧的 2 倍 PNG 放到 2 倍坐标上，
所以游戏里只要把贴图内容换掉，帧坐标、UV、锚点全都不用动（见 games/_kit/src/hd.ts）。

用法：
  python3 pack_hd.py atlas <1倍图集.json> <2倍png目录> <输出.webp> [质量]
  python3 pack_hd.py image <1倍图.webp> <2倍.png> <输出.webp> [质量]
"""
import hashlib, json, os, sys
from PIL import Image

S = 2


def atlas(js, pngdir, out, q):
    meta = json.load(open(js))
    W, H = meta['meta']['size']['w'], meta['meta']['size']['h']
    sheet = Image.new('RGBA', (W * S, H * S))
    for name, f in meta['frames'].items():
        fr = f['frame']
        im = Image.open(os.path.join(pngdir, name + '.png')).convert('RGBA')
        src, off = f['sourceSize'], f['spriteSourceSize']
        if (fr['w'], fr['h']) != (src['w'], src['h']) and im.size == (src['w'] * S, src['h'] * S):
            # 1 倍打包时裁掉过透明边的帧（shaadi）：按同样的位置裁
            x0, y0 = off['x'] * S, off['y'] * S
            im = im.crop((x0, y0, x0 + fr['w'] * S, y0 + fr['h'] * S))
        if im.width > fr['w'] * S:
            # 1 倍打包时缩过一半的大件（sadak 的楼房、拱门）
            im = im.resize((fr['w'] * S, fr['h'] * S), Image.LANCZOS)
        assert im.size == (fr['w'] * S, fr['h'] * S), (name, im.size, fr)
        x, y = fr['x'] * S, fr['y'] * S
        # 边缘像素往外扩 S 像素（1 倍下的 1 像素），线性采样时帧边不会混进旁边的透明色或别的帧
        w, h = im.size
        sheet.paste(im.crop((0, 0, w, 1)).resize((w, S)), (x, y - S))
        sheet.paste(im.crop((0, h - 1, w, h)).resize((w, S)), (x, y + h))
        sheet.paste(im.crop((0, 0, 1, h)).resize((S, h)), (x - S, y))
        sheet.paste(im.crop((w - 1, 0, w, h)).resize((S, h)), (x + w, y))
        sheet.paste(im, (x, y))
    save(sheet, out, q)
    remember(out, meta)


def layout_hash(meta):
    """1 倍图集里每帧的位置。games/_kit/test/hdassets.test.ts 用同样的算法核对"""
    rows = [f"{n}:{f['frame']['x']},{f['frame']['y']},{f['frame']['w']},{f['frame']['h']}" for n, f in sorted(meta['frames'].items())]
    return hashlib.sha1('\n'.join(rows).encode()).hexdigest()[:12]


def remember(out, meta):
    """记下这张 2 倍图是照哪一版 1 倍图集排的：1 倍图集重新打包后忘了重做 2 倍图，测试会报错"""
    path = os.path.join(os.path.dirname(out), 'layout.json')
    known = json.load(open(path)) if os.path.exists(path) else {}
    known[os.path.basename(out)[:-len('.webp')]] = layout_hash(meta)
    with open(path, 'w') as f:
        json.dump(dict(sorted(known.items())), f, indent=2)
        f.write('\n')


def image(src, png, out, q):
    one = Image.open(src)
    im = Image.open(png)
    if im.width > one.width * S:  # 1 倍时缩过的（jet 的云层）
        im = im.resize((one.width * S, one.height * S), Image.LANCZOS)
    assert im.size == (one.width * S, one.height * S), (png, im.size, one.size)
    save(im.convert('RGBA' if 'A' in one.getbands() else 'RGB'), out, q)


def save(im, out, q):
    os.makedirs(os.path.dirname(out), exist_ok=True)
    im.save(out, 'WEBP', quality=q, method=6)
    print(out, im.size, os.path.getsize(out) // 1024, 'KB')


if __name__ == '__main__':
    kind, a, b, out = sys.argv[1:5]
    q = int(sys.argv[5]) if len(sys.argv) > 5 else 82
    (atlas if kind == 'atlas' else image)(a, b, out, q)
