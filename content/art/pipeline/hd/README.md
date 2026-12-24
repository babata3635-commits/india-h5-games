# 高画质档的 2 倍美术

给 `games/_kit/src/hd.ts` 用：高配手机/高分屏电脑进游戏后，后台下载这些图替换 1 倍贴图。
**不重新排版**：照着已提交的 1 倍图集 JSON 把每帧的 2 倍渲染放到 2 倍坐标上，所以 1 倍素材、帧名、锚点都不动。
改了某款游戏的美术、重新打了 1 倍图集后，要按下面重新生成 2 倍图。

```bash
cd content/art/pipeline
F=$PWD/../fonts/Baloo2-Variable.woff2
R="node hd/render.cjs"; export NODE_PATH=$(npm root -g)

# 克朗棋
python3 carrom/art.py /tmp/carrom/svg && $R /tmp/carrom/svg /tmp/carrom/png2 $F 2
G=../../../games/carrom/assets
python3 hd/pack_hd.py atlas $G/carrom.json /tmp/carrom/png2/carrom $G/hd/carrom.webp 90
python3 hd/pack_hd.py image $G/bg/board.webp /tmp/carrom/png2/carrom_board/board.png $G/hd/board.webp 90
python3 hd/pack_hd.py image $G/bg/bg_carrom.webp /tmp/carrom/png2/carrom_bg/bg_carrom.png $G/hd/bg_carrom.webp 90

# Bhoot Bhagao
python3 bhoot/art.py /tmp/bh/svg && $R /tmp/bh/svg /tmp/bh/png2 $F 2
G=../../../games/bhoot/assets
python3 hd/pack_hd.py atlas $G/bhoot.json /tmp/bh/png2/bhoot $G/hd/bhoot.webp 82
python3 hd/pack_hd.py atlas $G/bhoot_ui.json /tmp/bh/png2/bhoot_ui $G/hd/bhoot_ui.webp 86
for f in $G/bg/*.webp; do n=$(basename $f .webp); python3 hd/pack_hd.py image $f /tmp/bh/png2/bg/$n.png $G/hd/$n.webp 80; done

# 共用 UI 图集
python3 art.py /tmp/ui/svg && $R /tmp/ui/svg /tmp/ui/png2 $F 2
python3 hd/pack_hd.py atlas ../ui/ui.json /tmp/ui/png2/ui ../ui/hd/ui.webp 88
```

新游戏要接：游戏的 `assets/hd/<贴图键>.webp` 放好，`main.ts` 里把它们作为 `hd` 传给 `startGame`（照抄 carrom/bhoot 的写法）。
整张背景（只有一帧的贴图）只在屏幕上用到时才下载、换上，不用时换回 1 倍。
