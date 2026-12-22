# 三消关卡（90 关，格式 v1）

- 格式：`level.schema.json`；清单：`index.json`；每关 `level-NNN.json`。
- 棋盘 7 列 × 8 行；`grid` 字符：`.` 普通、`#` 空洞、`j` 果冻、`b` 1 血木箱、`B` 2 血木箱。
- 目标类型：`score` / `collect` / `jelly` / `crate`，可组合。
- `stars`：三个分数阈值，过关至少 1 星。
- 计分假设（玩法组可改）：3 消 60、4 消 120、5 消 200，连锁第 n 层 ×n。

## 难度是怎么定的
`content/art/pipeline/m3.py` 用一个"贪心机器人"每关模拟 200 局（**不用特殊块、不用任何道具**），按目标胜率反推步数：

| 关卡 | 标签 | 机器人胜率 |
|---|---|---|
| 1–6 | easy（含 4 个新手引导关） | 95–100% |
| 7–19 | normal，10/15 为 hard 小高峰 | 78–94% |
| 20–29 | normal/hard 交替 | 66–84% |
| 30 | super_hard | 61% |

真人会做出直线/炸弹等特殊块，实际胜率会比机器人高，所以**所有关卡都能免费通过**；+5 步、提示、跳关只是让卡关的人少重试几次。步数范围 9–37 步。玩法组定了计分和特殊块规则后，重新跑 `python3 m3.py games/match3/levels` 即可整体重调。

## 第 31–90 关

由 `games/match3/tools/gen-levels.ts` 生成（`pnpm --filter @khelo/game-match3 gen-levels`）：固定种子摆棋盘和目标，用游戏自己的 `Board` + `bestMove` 机器人模拟，按 easy 92% / normal 80% / hard 65% / super_hard 52% 的目标胜率反推步数，并重写 `index.json`。改了 Board 规则或计分后要重跑。
