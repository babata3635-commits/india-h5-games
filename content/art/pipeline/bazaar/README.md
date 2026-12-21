# Bazaar Jodi 美术 / 音效 / 音乐管线

全部代码绘制、原创合成，风格照 `content/art/style-guide-v2.md`（左上光三段明暗、高光、反光边、接触阴影、材质语言、3 层背景 + 花纹）。

## 一键重建

```bash
cd content/art/pipeline/bazaar
bash build.sh /tmp/bazaar-art        # 全部：SVG → PNG → 图集/背景 → 音效 → 音乐 → 大厅图 → 自检图
```

分步（和 build.sh 一样）：

```bash
python3 art.py /tmp/bazaar-art/svg                                   # 代码画 SVG（manifest.json）
node render.cjs /tmp/bazaar-art/svg /tmp/bazaar-art/png ../../fonts   # Playwright 渲染 PNG（滤镜/字体烘焙）
python3 fit.py /tmp/bazaar-art/png                                    # 货物 2 倍图裁边、等比缩进 120×120、居中到 128×128
python3 pack.py /tmp/bazaar-art/png ../../../..                       # → games/bazaar/assets/{bazaar,items_a,items_b}.{webp,json}、bg/*.webp
python3 sfx.py ../../../../games/bazaar/assets/audio                  # 19 个音效 OGG+MP3
python3 ../music.py ../../../.. bazaar                                # 背景音乐 → games/bazaar/assets/audio/music.{ogg,mp3}
node lobby.cjs /tmp/bazaar-art/png ../../fonts /tmp/bazaar-art/lobby  # 大厅封面/横幅/海报 PNG
python3 pack_lobby.py /tmp/bazaar-art/lobby ../../../..               # → apps/lobby/public/{covers,banners,posters}/bazaar.webp
python3 preview.py /tmp/bazaar-art/png ../../../.. /tmp/bazaar-art/preview   # 自检：主题总览、mockup、通用件总览
```

需要：Python3（Pillow、numpy、scipy）、Node + Playwright（chromium）、ffmpeg（libvorbis、libmp3lame）。

## 文件

| 文件 | 内容 |
|---|---|
| `kit.py` | 底层：部件 `P`（自动三段渐变 + 内阴影/反光边/左上柔光滤镜 + 细内线）、外粗描边、接触阴影、高光/闪光/花纹工具 |
| `props.py` | 通用容器：碗、堆、罐、麻袋、盘、斜看的盒子、叶子、花纹带 |
| `th_<theme>.py` | 12 个主题各 16 个货物，文件头注释写了每个的颜色 + 轮廓分配 |
| `ui.py` | 牌面、冰、锁、货槽、推车、篮子、道具、挂牌、星星、金币、主题图标、Logo、环境动画小件 |
| `bg.py` | 4 张 720×1280 背景（白天/黄昏/夜市/节庆） |
| `sfx.py` | 音效合成 |
| `lobby.cjs` / `pack_lobby.py` | 大厅图 |
| `preview.py` | 自检图 |

改某个货物：改对应 `th_*.py` 的函数，重跑 build.sh。字体在 SVG 里要写成 `font-family="&quot;Baloo 2&quot;"`（不加引号的 `Baloo 2` 是非法 CSS 名，会回退成衬线体）。
