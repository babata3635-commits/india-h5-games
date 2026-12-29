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

## 100 关改版的素材（`art2.py`，由 `art.py` 末尾一起跑）

- `pack.py` 另外打包到 `games/{jod,kancha}/assets/late/`，不进首次下载，由 `_kit/src/latepack.ts` 按关卡后台下：
  - `{g}_mon`：小怪、陷阱、Boss、道具图标（第 6 关起必须有）；
  - `{g}_ch2`：第 51 关起的砖块、弹珠、甜点砖和强化 Boss；
  - `bg_{g}_2/3/4`：第 26、51、76 关起的背景。
- 每种小怪单独画，不是换色；51 关后的强化 Boss 才是换色加角加光芒。
- `sfx.py` 新增 block、gulp、roar、bosshit、bossdie、item、use、alarm、squeak。
- 改完图后重跑两款的 `pnpm test` 不够，要实际开第 6、10、30、55、80、100 关看一眼。
