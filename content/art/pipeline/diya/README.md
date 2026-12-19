# Diya Glow 美术管线

和其他游戏一样全部是代码绘制、原创：Python 写 SVG → Playwright 渲染 PNG → 打包 WebP 图集。

```bash
cd content/art/pipeline/diya
python3 art.py /tmp/diya/svg                                  # 地砖、灯串、油灯、铜灯、夜景背景（SVG）
NODE_PATH=$(npm root -g) node render.cjs /tmp/diya/svg /tmp/diya/png
python3 pack.py /tmp/diya/png ../../../../games/diya           # → games/diya/assets/diya.{webp,json}、bg/bg_night.webp
python3 sfx.py ../../../../games/diya/assets/audio             # 合成音效（ogg + mp3）
# 大厅封面/横幅/海报（用一关的解拼一个全亮棋盘）
NODE_PATH=$(npm root -g) node lobby.cjs /tmp/diya/png ../../fonts/Baloo2-Variable.woff2 ../../../../games/diya/levels/level-004.json /tmp/diya/lobby
```

`pack.py` 读取 PNG 目录旁边的 `svg/manifest.json`。
大厅图出来是 PNG，转成 WebP 放到 `apps/lobby/public/{covers,banners,posters}/diya.webp`。
