# games（玩法组 / 内容组）

每款自研游戏一个目录：`games/<slug>`。用 `pnpm new-game <slug> ["Title"]` 从模板创建。

- `games/<slug>/src`：玩法代码（玩法组）
- `games/<slug>/public/assets`、`games/<slug>/levels`：美术和关卡（内容组）

`pnpm build` 会把每个游戏的 `dist/` 拷到大厅的 `public/games/<slug>/`，再在 `apps/lobby/data/games.ts` 里登记。

## 首批游戏（玩法组）

| 目录            | 游戏                 | dev 端口 | Sun 道具                            |
| --------------- | -------------------- | -------- | ----------------------------------- |
| `games/runner`  | Tiffin Dash（跑酷）  | 5181     | `revive`（递增价）、`shield`        |
| `games/match3`  | Masala Match（三消） | 5182     | `extra_moves`、`hint`、`skip_level` |
| `games/cricket` | Gully Sixes（板球）  | 5183     | `reroll`、`revive`、`skip_level`    |
| `games/diya`    | Diya Glow（益智）    | 5184     | `hint`、`extra_moves`、`skip_level` |
| `games/_kit`    | 三款游戏共用的代码   | —        | —                                   |

- 独立开发：`pnpm --filter @khelo/game-runner dev`（开发模式自动用假钱包；`?lang=hi` 切印地语，`?balance=0` 测余额不足）。
- 玩法规则都在各游戏的 `src/logic/`，是不依赖 Phaser 的纯逻辑，单测在 `test/`。
- 美术和关卡用的是 `games/<slug>/assets`、`games/<slug>/levels`（内容组约定的目录，不是 `public/assets`），由 Vite 按引用打包。
- 价格和数值说明：`content/economy/`，约定见 `docs/contracts/economy.md`。
