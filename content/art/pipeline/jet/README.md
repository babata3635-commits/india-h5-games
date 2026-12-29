# Jugaad Jet 美术管线

全部代码绘制、原创，风格沿用 `content/art/style-guide.md`（深蓝描边、扁平、左上高光）。
主角是卡车彩绘风的拼装小飞机（翼尖吊舱按武器换色，4 级挂一对、7 级挂两对）；敌人是虚构的“雾霾机器人”（灰紫铁皮 + 绿色独眼）；
五个 Boss：烟囱大爷、风暴大风扇、发电机大王、油罐车大叔、破烂王。子弹是烟花：火花棒、风火轮、窜天猴。
背景是四个时段的天空（早晨/正午/傍晚/夜晚，按关卡轮换）+ 两层可上下平铺的云。

100 关改版新增的图在 `art2.py`（被 art.py 末尾 exec）：第 50 关大 Boss、10 档大道具宝箱和子弹、第二章（太空）的敌人 / Boss / 武器 / 背景。
第二章的图单独打成 `games/jet/assets/space/jet2.{webp,json}` + `bg_space_*`、`stars_*`，游戏里打到第 44 关起才在后台下载（见 games/jet/src/space.ts），不进首包。
头两关用不到的第一章图（后面四个小 Boss、第 3 关以后才出的五种敌机，名单在 `pack.py` 的 `LATE`）单独打成 `games/jet/assets/late/jet1b.{webp,json}`，和傍晚、夜晚两张天空一起在菜单出来后才后台下载（见 games/jet/src/late.ts），不进首包；改名单要同步改 GameScene 的 `FALLBACK`。
图集高度只取到 8 的倍数（不必是 2 的幂），省显存。

```bash
cd content/art/pipeline/jet
python3 art.py /tmp/jet/svg
NODE_PATH=$(npm root -g) node render.cjs /tmp/jet/svg /tmp/jet/png ../../fonts/Baloo2-Variable.woff2
python3 pack.py /tmp/jet/png ../../../..             # → games/jet/assets/jet.{webp,json}、bg/*.webp
python3 sfx.py ../../../../games/jet/assets/audio    # 音效（程序合成）
python3 ../music.py ../../../.. jet                  # 背景音乐（曲目定义在 music.py 的 TRACKS）
NODE_PATH=$(npm root -g) node lobby.cjs /tmp/jet/png ../../fonts/Baloo2-Variable.woff2 /tmp/jet/lobby   # 大厅封面/横幅/海报
```

大厅图出来是 PNG，转 WebP 后放到 `apps/lobby/public/{covers,banners,posters}/jet.webp`。
