# Sadak Rush 美术管线

全部代码绘制、原创，风格沿用 `content/art/style-guide.md`（深蓝描边、扁平、左上高光）。
摩托和车流都是从背后看（伪 3D 公路只需要背面）：玩家和对手的摩托各有直行/压弯两帧，按车手配色换头盔和外套；
车流是印度公路常见的车型（出租车、三轮 auto、tempo、卡车彩绘 HORN OK PLEASE、大巴、拖拉机）。
路边物件按地区分（田野、城市、海边、山路、沙漠、夜晚），远景是六张可横向平铺的天空。

```bash
cd content/art/pipeline/sadak
python3 art2.py /tmp/sadak/svg
NODE_PATH=$(npm root -g) node render.cjs /tmp/sadak/svg /tmp/sadak/png ../../fonts/Baloo2-Variable.woff2
python3 pack.py /tmp/sadak/png ../../../..              # → games/sadak/assets/sadak.{webp,json}、bg/*.webp
python3 sfx.py ../../../../games/sadak/assets/audio     # 音效（程序合成，engine 是循环的引擎声）
python3 ../music.py ../../../.. sadak                   # 背景音乐（曲目定义在 music.py 的 TRACKS）
NODE_PATH=$(npm root -g) node lobby.cjs /tmp/sadak/png ../../fonts/Baloo2-Variable.woff2 /tmp/sadak/lobby   # 大厅封面/横幅/海报
```

大厅图出来是 PNG，转 WebP 后放到 `apps/lobby/public/{covers,banners,posters}/sadak.webp`。
