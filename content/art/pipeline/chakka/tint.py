"""可染色精灵的三份渲染拆成底图和遮罩。pack.py 和高画质档共用。
单独用：python3 tint.py <png 目录>/<包名>   # 目录里所有 __a/__b/__c 都拆好
"""
import glob, sys
import numpy as np
from PIL import Image


def split_tint(d, base):
    """a = 球衣画成明暗灰，b = 画成墨色，c = 画成纯白。遮罩 alpha = 覆盖率，颜色 = 明暗。"""
    a, b, c = (np.asarray(Image.open(f'{d}/{base}__{s}.png').convert('RGBA')).astype(np.float32) for s in 'abc')
    cov = np.clip((c[..., :3] - b[..., :3]).mean(-1) / (255 - np.array([0x1D, 0x2B, 0x53]).mean()), 0, 1)
    shade = np.clip((a[..., :3] - b[..., :3]).mean(-1) / np.maximum(1, (c[..., :3] - b[..., :3]).mean(-1)), 0, 1)
    m = np.zeros(a.shape, np.uint8)
    m[..., 0] = m[..., 1] = m[..., 2] = (shade * 255).astype(np.uint8)
    m[..., 3] = (cov * a[..., 3]).clip(0, 255).astype(np.uint8)
    m[cov < .02] = 0
    base_im, mask_im = Image.fromarray(b.astype(np.uint8)), Image.fromarray(m)
    # 大厅图（lobby.cjs）也要用拆好的两层
    base_im.save(f'{d}/{base}.png'); mask_im.save(f'{d}/{base}_m.png')
    return base_im, mask_im


if __name__ == '__main__':
    for f in sorted(glob.glob(f'{sys.argv[1]}/*__a.png')):
        split_tint(sys.argv[1], f.split('/')[-1][:-len('__a.png')])
