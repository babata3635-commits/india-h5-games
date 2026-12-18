# games（玩法组 / 内容组）

每款自研游戏一个目录：`games/<slug>`。用 `pnpm new-game <slug> ["Title"]` 从模板创建。

- `games/<slug>/src`：玩法代码（玩法组）
- `games/<slug>/public/assets`、`games/<slug>/levels`：美术和关卡（内容组）

`pnpm build` 会把每个游戏的 `dist/` 拷到大厅的 `public/games/<slug>/`，再在 `apps/lobby/data/games.ts` 里登记。
