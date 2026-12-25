"""货物图标统一尺寸：按不透明区域裁边，等比缩放进 BOX×BOX，居中放到 128×128（2 倍渲染后缩小，边缘更干净）。
这样每个货物在牌面上的视觉大小一致，也不会有被画布切掉的描边。
用法：python3 fit.py <png目录> [倍数，默认 1；高画质 2 倍图用 2]"""
import glob, os, sys
from PIL import Image
png = sys.argv[1]
S = int(sys.argv[2]) if len(sys.argv) > 2 else 1
OUT, BOX = 128 * S, 120 * S
for f in sorted(glob.glob(f'{png}/items_*/*.png')):
    im = Image.open(f).convert('RGBA')
    if im.size == (OUT, OUT):
        continue
    a = im.split()[3].point(lambda v: 255 if v > 10 else 0)
    bb = a.getbbox()
    im = im.crop(bb)
    w, h = im.size
    k = min(BOX / w, BOX / h)
    im = im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
    c = Image.new('RGBA', (OUT, OUT))
    c.alpha_composite(im, ((OUT - im.width) // 2, (OUT - im.height) // 2))
    c.save(f)
print('fit ok')
