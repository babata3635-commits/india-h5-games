# Goti Raja 美术管线

全部代码绘制、原创，风格沿用 `content/art/style-guide.md`（深蓝描边、扁平、左上高光）。
棋盘（象牙纸面、四色院子、万寿菊安全格、中心王冠）、四色棋子、骰子与滚动帧、6 个街坊头像、傍晚院子背景、音效。

```bash
cd content/art/pipeline/goti
python3 art.py /tmp/goti/svg
NODE_PATH=$(npm root -g) node render.cjs /tmp/goti/svg /tmp/goti/png ../../fonts/Baloo2-Variable.woff2
python3 pack.py /tmp/goti/png ../../../..            # → games/goti/assets/goti.{webp,json}、bg/{bg_goti,board}.webp
python3 sfx.py ../../../../games/goti/assets/audio
python3 ../music.py ../../../.. goti                 # 背景音乐 → games/goti/assets/audio/music.{ogg,mp3}
NODE_PATH=$(npm root -g) node lobby.cjs /tmp/goti/png ../../fonts/Baloo2-Variable.woff2 /tmp/goti/lobby   # 大厅封面/横幅/海报
```

棋盘几何必须和 `games/goti/src/logic/board.ts` 一致（15×15、颜色 0 红左下、顺时针）。
大厅图出来是 PNG，转 WebP 后放到 `apps/lobby/public/{covers,banners,posters}/goti.webp`。
