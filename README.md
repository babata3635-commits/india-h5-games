# india-h5-games

khelo24 游戏大厅、阳光（Sun）SDK 和自研 H5 小游戏的 monorepo。

玩家在短剧站 Dramapx 看剧得到 Sun → 拿到 Key → 在 khelo24 兑换成 Sun → 在自研小游戏里用 Sun 复活、跳关、加步数等。

## 目录

| 目录                     | 内容                                                  | 负责            |
| ------------------------ | ----------------------------------------------------- | --------------- |
| `apps/lobby`             | 游戏大厅（现有 khelo24 代码迁入后放这里）             | 引擎组          |
| `apps/host-demo`         | SDK 联调用的演示宿主页：余额、Key 兑换、扣费确认弹窗  | 引擎组          |
| `apps/admin`             | 运营后台                                              | 架构组          |
| `services/sun-api`       | 阳光服务：钱包账本、Key 核销、扣费                    | 架构组          |
| `packages/sun-sdk`       | 阳光 SDK：游戏端 `SunSDK`、大厅端 `SunHost`、模拟钱包 | 引擎组          |
| `packages/game-template` | Phaser 3 + Vite 游戏模板，内含示例游戏 Sun Runner     | 引擎组          |
| `games/<slug>`           | 每款自研游戏一个目录                                  | 玩法组 / 内容组 |
| `content/`               | 数值表、多语言文案、共享美术                          | 玩法组 / 内容组 |
| `docs/contracts/`        | 接口约定（SDK 协议、钱包 API、经济数值）              | 见各文件        |

## 开始

需要 Node 20+ 和 pnpm 10。

```bash
pnpm install
pnpm dev        # 同时启动演示宿主页 http://localhost:3000 和模板游戏 http://localhost:5174
```

打开 http://localhost:3000 ，进入 Sun Runner，撞到障碍后点 Revive，就能看到完整的"死亡 → 花 Sun 复活 → 继续"流程（用的是浏览器本地的模拟钱包，测试 Key：`DEMO-100K`、`DEMO-200K`）。

直接打开 http://localhost:5174 则是游戏独立运行，SDK 自动进入 mock 模式。

## 常用命令

```bash
pnpm lint            # ESLint
pnpm format          # Prettier
pnpm typecheck       # 所有包的类型检查
pnpm test            # 所有包的单元测试（Vitest）
pnpm build           # 构建所有包；游戏产物会被拷进宿主页的 public/games/
pnpm --filter @khelo/host-demo e2e    # 冒烟测试（Playwright，需先 pnpm build）
pnpm new-game <slug> ["Title"]        # 用模板新建一款游戏到 games/<slug>
```

## 做一款新游戏

1. `pnpm new-game my-game "My Game"`，然后 `pnpm install`。
2. 在 `games/my-game/src/scenes/` 里改玩法；SDK、暂停、音效、多语言的用法见 `packages/game-template/README.md`。
3. 在宿主的游戏注册表里加一条（现在是 `apps/host-demo/src/lib/games.ts`）。

## 约定

- 接口约定在 `docs/contracts/`，改约定必须同时改文档并通知依赖方。
- 只引用 MIT / Apache-2.0 / BSD / CC0 / OFL 许可证的开源代码，并登记到 `THIRD_PARTY_NOTICES.md`。
- 所有游戏必须原创，不复刻现有商业游戏的名称、角色、美术、音乐或关卡。
