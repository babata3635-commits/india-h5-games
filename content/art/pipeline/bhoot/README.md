# Bhoot Bhagao 美术管线

全部代码绘制、原创，按 `content/art/style-guide-v2.md`：每个部件只画轮廓和固有色，三段明暗、反光边、描边由 `lib.py` 的 SVG 滤镜统一烘焙（光源左上 45°）。
`ghosts.py` 小鬼和 Boss、`props.py` 主角/炮车/院墙/子弹/特效、`icons.py` 技能图标/卡框/道具、`scenes.py` 五章背景和前景遮挡层。

```bash
cd content/art/pipeline/bhoot
F=$PWD/../../fonts/Baloo2-Variable.woff2
python3 art.py /tmp/bh/svg && node render.cjs /tmp/bh/svg /tmp/bh/png $F
python3 pack.py /tmp/bh/png ../../../..                # → games/bhoot/assets/{bhoot,bhoot_ui}.{webp,json}、bg/*.webp
python3 sfx.py ../../../../games/bhoot/assets/audio    # 音效（程序合成）
python3 ../music_sf.py ../../../.. bhoot               # 背景音乐
node lobby.cjs /tmp/bh/png $F /tmp/bh/lobby            # 大厅封面/横幅/海报
```

大厅图是 PNG，转 WebP 放 `apps/lobby/public/{covers,banners,posters}/bhoot.webp`；`og/bhoot.jpg` 由横幅缩到 1260×630 后裁右侧 1200。

锚点：`barrel_*` 转轴在 (50,104)/(100×132)；`cart` 上炮管转轴落在 (90,34)；`wall`、`wall_crack_*` 的第 12 行像素对齐墙线 y=1060；
卡框 224×336，图标中心 (112,100)，文字区 y 186–300。`salt_line` 宽 240 可横向平铺，`lance` 可纵向拉伸。
