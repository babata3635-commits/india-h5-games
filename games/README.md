# games（玩法组 / 内容组）

每款自研游戏一个目录：`games/<slug>`。用 `pnpm new-game <slug> ["Title"]` 从模板创建。

- `games/<slug>/src`：玩法代码（玩法组）
- `games/<slug>/public/assets`、`games/<slug>/levels`：美术和关卡（内容组）

`pnpm build` 会把每个游戏的 `dist/` 拷到大厅的 `public/games/<slug>/`，再在 `apps/lobby/data/games.ts` 里登记。

## 首批游戏（玩法组）

| 目录            | 游戏                               | dev 端口 | Sun 道具                                                                                                  |
| --------------- | ---------------------------------- | -------- | --------------------------------------------------------------------------------------------------------- |
| `games/runner`  | Tiffin Dash（跑酷）                | 5181     | `revive`（递增价）、`shield`                                                                              |
| `games/match3`  | Masala Match（三消）               | 5182     | `extra_moves`、`hint`、`skip_level`                                                                       |
| `games/cricket` | Gully Sixes（板球）                | 5183     | `reroll`、`revive`、`skip_level`                                                                          |
| `games/diya`    | Diya Glow（益智）                  | 5184     | `hint`、`extra_moves`、`skip_level`                                                                       |
| `games/blocks`  | Rangoli Blocks（方块拼放）         | 5189     | `reroll`、`revive`（递增价）                                                                              |
| `games/rang`    | Rang Sort（颜色排序）              | 5190     | `hint`、`extra_moves`（+1 空瓶）、`skip_level`                                                            |
| `games/chakka`  | Chakka Champs（精品板球）          | 5193     | `hint`、`reroll`、`revive`（递增价）、`skip_level`                                                        |
| `games/qila`    | Qila Guard（合成塔防）             | 5191     | `revive`（递增价）、`extra_moves`（补给箱）、`skip_level`                                                 |
| `games/bagh`    | Bagh Bachao（合成守菜园）          | 5192     | `revive`（递增价）、`extra_moves`（水桶）、`skip_level`                                                   |
| `games/jod`     | Laddu Jod（滑动合成）              | 5194     | `revive`（递增价）、`extra_moves`（+5 步）、`skip_level`                                                  |
| `games/kancha`  | Kancha Blast（弹珠打砖）           | 5195     | `revive`（递增价）、`extra_moves`（+5 弹珠）、`skip_level`                                                |
| `games/bazaar`  | Bazaar Jodi（叠牌三消）            | 5200     | `hint`（吸铁石）、`reroll`（洗牌）、`extra_moves`（移出到推车）、`revive`（递增价）、`skip_level`         |
| `games/bhoot`   | Bhoot Bhagao（肉鸽守城射击）       | 5201     | `extra_moves`（补给箱）、`shield`（护墙）、`reroll`（换技能卡，递增价）、`revive`（递增价）、`skip_level` |
| `games/shaadi`  | Shaadi Sajao（合成 + 订单 + 装修） | 5203     | `extra_moves`（+100 体力）、`hint`（魔法棒）、`reroll`（换订单）、`skip_level`（直接完成装修）            |
| `games/jet`     | Jugaad Jet（竖版飞机射击）         | 5197     | `revive`（递增价）、`extra_moves`（+2 烟花筒炸弹）、`skip_level`                                          |
| `games/sadak`   | Sadak Rush（伪 3D 摩托竞速）       | 5198     | `shield`（防撞一次）、`extra_moves`（氮气加满）、`revive`（无尽模式加 20 秒，递增价）、`skip_level`       |
| `games/gaon`    | Gaon Raste（村庄画路轻策略）       | 5202     | `extra_moves`（+25 路砖）、`shield`（季风护堤）、`revive`（村长调解，递增价）、`skip_level`               |
| `games/carrom`  | Carrom Adda（克朗棋 1 对 1）       | 5199     | `hint`（高手瞄准线）、`reroll`（重打上一杆）、`revive`（输了把对方最后一子摆回，递增价）                  |
| `games/goti`    | Goti Raja（Ludo 棋盘）             | 5196     | `reroll`、`shield`、`revive`（递增价）                                                                    |
| `games/_kit`    | 三款游戏共用的代码                 | —        | —                                                                                                         |

- 独立开发：`pnpm --filter @khelo/game-runner dev`（开发模式自动用假钱包；`?lang=hi` 切印地语，`?balance=0` 测余额不足）。
- 玩法规则都在各游戏的 `src/logic/`，是不依赖 Phaser 的纯逻辑，单测在 `test/`。
- 美术和关卡用的是 `games/<slug>/assets`、`games/<slug>/levels`（内容组约定的目录，不是 `public/assets`），由 Vite 按引用打包。
- 价格和数值说明：`content/economy/`，约定见 `docs/contracts/economy.md`。

## 竞猜游戏

| 目录          | 游戏           | gameId  | 端口 | 说明                                                                         |
| ------------- | -------------- | ------- | ---- | ---------------------------------------------------------------------------- |
| `games/hilo`  | Patang Hi-Lo   | `hilo`  | 5186 | 风筝猜大小：猜下一只风筝的数字更大还是更小，连对奖池涨，随时收手             |
| `games/rally` | Rickshaw Rally | `rally` | 5185 | 三轮车竞猜：4 辆车，押冠军 / 前二 / 冠亚军顺序，最多 4 注，看比赛开奖        |
| `games/mines` | Mithai Box     | `mines` | 5187 | 翻格子：5×5 点心盒藏 3/5/8/12 个辣椒，翻到点心奖池涨，翻到辣椒清零，随时收手 |
| `games/drop`  | Gulal Drop     | `drop`  | 5188 | 弹珠掉落：彩粉球穿过 10 排钉子落进 11 个陶罐，三档风险，一次 1/3/5 颗球      |

- 规则和赔率在 `packages/sun-rounds`（服务端开奖用的同一份代码），游戏里只做演出。接口见 `docs/contracts/wallet-api.md` 2.5 节。
- 共用的 18+ 提示、规则弹窗、押注条、错误提示在 `games/_kit/src/wager.ts`。
- 美术：`content/art/pipeline/wager.py`（SVG）→ `render.js` → `wager_pack.py`；音效：`wager_sfx.py`。都是原创、代码绘制/合成。
- 本地试玩：`pnpm --filter @khelo/game-hilo dev`，打开 `http://localhost:5186/?sdk=mock`（假钱包，规则同服务端）。
