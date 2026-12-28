"""Bazaar Jodi 美术总入口：代码绘制 SVG（风格照 content/art/style-guide-v2.md）。

用法：python3 art.py <svg输出目录>
输出 pack：
  items_a  货物 spice/sweets/bangles/toys/flowers/fruits（帧名 = kind id，如 spice_03）
  items_b  货物 festival/textiles/kitchen/music/pottery/chai
  bazaar   牌面、货槽、推车、篮子、道具、挂牌、星星、金币、主题小图标、Logo、环境动画小件
  bg       四张 720×1280 背景（单独 WebP，不进图集）
"""
import importlib, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit

THEMES = ['spice', 'sweets', 'bangles', 'toys', 'flowers', 'fruits', 'festival', 'textiles', 'kitchen', 'music', 'pottery', 'chai']

if __name__ == '__main__':
    kit.setup(sys.argv[1])
    for ti, th in enumerate(THEMES):
        m = importlib.import_module('th_' + th)
        assert len(m.ITEMS) == 16, th
        for i, fn in enumerate(m.ITEMS):
            s = kit.Svg(168, 168, -20, -20, 2)  # 四周留 20 余量、2 倍渲染，之后 fit.py 统一裁边缩放到 128
            fn(s)
            s.save('items_a' if ti < 6 else 'items_b', f'{th}_{i + 1:02d}')
    import ui, bg, foes
    ui.build()
    bg.build()
    foes.build()
    bg.build_mela()
    kit.manifest()
    print(len(kit.ITEMS), 'sprites')
