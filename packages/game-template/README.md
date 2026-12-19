# @khelo/game-template

Phaser 3 + Vite + TypeScript 游戏模板，自带一款示例游戏 **Sun Runner**（无尽跑酷）。新游戏用 `pnpm new-game <slug>` 从这里复制。

```bash
pnpm --filter @khelo/game-template dev   # http://localhost:5174 ，开发时独立运行会用模拟钱包
```

## 模板里已经做好的

| 功能                                                                | 位置                                                      |
| ------------------------------------------------------------------- | --------------------------------------------------------- |
| 加载进度条、SDK 初始化                                              | `src/scenes/BootScene.ts`                                 |
| 横竖屏自适应（Scale.FIT，设计分辨率随屏幕比例伸缩，长屏手机无黑边） | `src/main.ts`                                             |
| 阳光 SDK 接入：死亡 → 复活面板 → `requestSpend('revive')` → 继续    | `src/scenes/GameScene.ts` 的 `showRevivePanel` / `revive` |
| 暂停/恢复（大厅弹窗、切后台、手动暂停）                             | `GameScene.create`、`src/scenes/PauseScene.ts`            |
| 关卡 JSON                                                           | `levels/level-*.json`、`src/core/levels.ts`               |
| 多语言（读 `content/i18n`）                                         | `src/core/i18n.ts`                                        |
| 合成音效（无音频文件）、静音记忆                                    | `src/core/sfx.ts`                                         |
| 果冻按钮、面板、弹出动画                                            | `src/core/ui.ts`                                          |
| 粒子贴图、飘字、场景淡入淡出                                        | `src/core/fx.ts`                                          |
| 多层视差背景                                                        | `src/core/backdrop.ts`                                    |
| 结算页（分数滚动、最高分、下一关）                                  | `src/scenes/ResultScene.ts`                               |

## 做新游戏时

1. 改 `game.config.ts` 里的 `gameId` 和 `title`（`pnpm new-game` 会自动改）。
2. 保留 Boot / Pause / Result 和 `src/core/`，重写 `GameScene` 的玩法部分。
3. 所有布局都按 `this.scale.width / height` 相对计算，不要写死 720×1280。
4. 手感清单：每个操作都要有反馈（音效 + 形变或粒子），死亡要有震屏和停顿，场景切换用 `goto()` 淡出。
5. 美术放 `public/art/`（`assets/` 留给构建产物：里面的文件名带哈希，线上会被长期缓存）。首包（含 Phaser）控制在 3MB 以内，现在约 1.3MB。

## 调试

- `?lang=hi` 切换语言；`?sdk=mock&balance=0` 测试余额不足。
- 控制台里 `__game` 是 Phaser.Game 实例。
