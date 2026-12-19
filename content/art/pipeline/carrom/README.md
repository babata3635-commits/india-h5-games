# Carrom Adda 美术管线

全部代码绘制、原创，风格沿用 `content/art/style-guide.md`（深蓝描边、扁平、左上高光）。
棋盘：深色抛光木框 + 浅色桦木台面（台面 1000 = 逻辑坐标，木框 56），四角网兜洞、四边底线双线红圈、四角斜箭头、中心几何花环。
子：象牙白子、乌木黑子、红色皇后（同心刻槽），母子带蓝环（玩家）/ 红环（对手）。对手头像沿用 goti 的街坊角色画法。
背景：夜晚街角的 adda（茶摊屋檐下），吊灯光圈 + 彩灯串。

```bash
cd content/art/pipeline/carrom
python3 art.py /tmp/carrom/svg
NODE_PATH=$(npm root -g) node render.cjs /tmp/carrom/svg /tmp/carrom/png ../../fonts/Baloo2-Variable.woff2
python3 pack.py /tmp/carrom/png ../../../..               # → games/carrom/assets/carrom.{webp,json}、bg/*.webp
python3 sfx.py ../../../../games/carrom/assets/audio      # 音效（程序合成）
python3 ../music.py ../../../.. carrom                    # 背景音乐（曲目定义在 music.py 的 TRACKS）
NODE_PATH=$(npm root -g) node lobby.cjs /tmp/carrom/png ../../fonts/Baloo2-Variable.woff2 /tmp/carrom/lobby   # 大厅封面/横幅/海报
```

大厅图出来是 PNG，转 WebP 后放到 `apps/lobby/public/{covers,banners,posters}/carrom.webp`。
