# Rangoli Blocks / Gulal Sort 美术管线

全部代码绘制、原创，风格沿用 `content/art/style-guide.md`（深蓝描边、扁平、左上高光）。

```bash
cd content/art/pipeline/blocks-gulal
python3 art.py /tmp/bg/svg                         # 两款游戏的 SVG（方块、棋盘、彩粉层、玻璃瓶、背景……）
NODE_PATH=$(npm root -g) node render.cjs /tmp/bg/svg /tmp/bg/png ../../fonts/Baloo2-Variable.woff2
python3 pack.py /tmp/bg/png ../../../..            # → games/{blocks,gulal}/assets/*.{webp,json}、bg/*.webp
python3 sfx.py ../../../../games/blocks/assets/audio blocks
python3 sfx.py ../../../../games/gulal/assets/audio gulal
NODE_PATH=$(npm root -g) node lobby.cjs /tmp/bg/png ../../fonts/Baloo2-Variable.woff2 /tmp/bg/lobby   # 大厅封面/横幅/海报
```

大厅图出来是 PNG，转 WebP 后放到 `apps/lobby/public/{covers,banners,posters}/{blocks,gulal}.webp`。
