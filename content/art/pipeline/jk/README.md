# Laddu Jod / Kancha Blast 美术管线

全部代码绘制、原创，风格沿用 `content/art/style-guide.md`（深蓝描边、扁平、左上高光）。
Laddu Jod 的升级感：12 级甜点一级一个样子（冰糖 → 奶饼 → 拉杜 → 炸麻花 → 奶糕 → 炸奶球 → 糖水白球 → 腰果千层 → 蜂窝饼 → 冰棍 → 拼盘 → 皇家礼盒），瓷砖底色越来越浓，8 级起金边，10 级起带光芒。
Kancha Blast：六种颜色的数字砖（按剩余血量换色）、炸药箱、横/竖闪电、+1 弹珠、六种弹珠皮肤、弹弓。

```bash
cd content/art/pipeline/jk
python3 art.py /tmp/jk/svg
NODE_PATH=$(npm root -g) node render.cjs /tmp/jk/svg /tmp/jk/png ../../fonts/Baloo2-Variable.woff2
python3 pack.py /tmp/jk/png ../../../..            # → games/{jod,kancha}/assets/*.{webp,json}、bg/*.webp
python3 sfx.py ../../../../games/jod/assets/audio jod
python3 sfx.py ../../../../games/kancha/assets/audio kancha
NODE_PATH=$(npm root -g) node lobby.cjs /tmp/jk/png ../../fonts/Baloo2-Variable.woff2 /tmp/jk/lobby   # 大厅封面/横幅/海报
```

大厅图出来是 PNG，转 WebP 后放到 `apps/lobby/public/{covers,banners,posters}/{jod,kancha}.webp`。
