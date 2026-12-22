# Shaadi Sajao 美术 / 音效 / 音乐管线

全部原创、代码绘制：Python 生成 SVG → Playwright 渲染 PNG → 打包 WebP 图集（Phaser JSON Hash）。
风格按 `/mnt/project-files/new-games/art-bible.md`（左上光源三段明暗、高光、右下反光边、接触阴影、材质语言、mehndi 花边、3 层背景 + 四角压暗）。

## 一键重跑

```bash
cd content/art/pipeline/shaadi
bash build.sh /tmp/shaadi-art                               # 全部产物写进 games/shaadi/assets 和 apps/lobby/public/*/shaadi.webp
bash build.sh /tmp/shaadi-art /mnt/project-files/shaadi/art # 同上，并输出自检总览图
```

依赖：python3（numpy、scipy、Pillow、mido）、node + playwright（已预装 Chromium）、ffmpeg、fluidsynth + FluidR3_GM.sf2
（`sudo apt-get install fluidsynth fluid-soundfont-gm && pip install mido scipy`）。整套约 1.5 分钟。

## 分步

```bash
python3 art.py /tmp/s/svg [items board people ui venues]   # SVG + manifest.json + layout.json（只出部分模块时 manifest 也只含这些）
node render.cjs /tmp/s/svg /tmp/s/png ../../fonts/Baloo2-Variable.woff2 [pack,...]
python3 pack.py /tmp/s/png /tmp/s/svg ../../../..         # 图集 / 背景 / layout.json
python3 sfx.py ../../../../games/shaadi/assets/audio        # 23 个音效（ogg + mp3）
python3 music.py ../../../..                               # music / music_venue（调用上级 music_sf.py，-18 LUFS + 3 kHz 凹陷）
python3 compose.py /tmp/s/png /tmp/s/svg /tmp/s/comp mix   # 场景摆满效果图
node lobby.cjs /tmp/s/png /tmp/s/comp ../../fonts/Baloo2-Variable.woff2 /tmp/s/lobby
python3 check.py /tmp/s /mnt/project-files/shaadi/art      # 自检图
```

## 文件

| 文件 | 内容 |
|---|---|
| lib.py | 体积/材质工具：`vol()`（三段渐变 + 反光边 + 边缘高光 + 外描边）、高光、接触阴影、金属、花纹、mehndi 花边、金盏花/玫瑰/叶子 |
| items.py | 64 个物品 `<chain>_<tier>`（128×128） |
| board.py | 8 个生成器 `gen_<chain>`（160×160 带底座）、`cell` `cell_hi` `wrap` `lock`、道具/资源图标（96×96） |
| people.py | 7 个头像 `p_<id>` + `p_<id>_happy`（160×160 圆框） |
| ui.py | `card` `card_ready` `dialog` `title_board` `tick` `slot` |
| venues.py | `bg_board`、`venue_1..7`、装修件 `c<章>_<件>_<风格>`、`layout.json`（章节表 `CH`、配色 `PAL`、环境动画 `AMBIENT`） |

## 产物

- `games/shaadi/assets/shaadi.webp/.json`：主图集（物品、生成器、棋盘、图标、头像、UI），首屏加载
- `games/shaadi/assets/bg/bg_board.webp`、`bg/venue_<n>.webp`（720×1280）
- `games/shaadi/assets/venue/c<n>.webp/.json`（每章 24 帧，已裁透明边，trimmed 帧带 spriteSourceSize/sourceSize，Phaser 自动还原）
- `games/shaadi/assets/venue/layout.json`
- `games/shaadi/assets/audio/*.{ogg,mp3}`
- `apps/lobby/public/{covers,banners,posters}/shaadi.webp`

## layout.json

```jsonc
{
  "size": [720, 1280],
  "board": { "stage": [x, y, w, h],          // bg_board 里地毯（棋盘舞台）的矩形
             "ambient": [...] },
  "chapters": { "1": {
      "bg": "venue_1", "atlas": "c1",
      "pieces": [ { "id": "c1_1", "key": "toran", "x": 360, "y": 356,   // 中心点（场景坐标）
                    "depth": 20,                                          // 越大越靠前，按它排序/setDepth
                    "scale": 1, "w": 260, "h": 150,                       // 原尺寸（帧 sourceSize）
                    "mirror": { "x": 650, "y": 450 } } ],                 // 可选：同一帧水平翻转再摆一份（柱子花环、灯杆、灯台、座椅）
      "ambient": [ { "type": "lights|petals|flame|fireworks|bunting|...", "rect": [x,y,w,h] | "points": [[x,y],...] | "target": "c1_8", "note": "说明" } ] } }
}
```
帧名 = `id + "_" + 风格(0-2)`。所有件都按显示尺寸绘制（scale=1），任意子集摆上去都不会穿帮。
