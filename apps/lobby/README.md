# @khelo/lobby — khelo24 游戏大厅

Next.js 15（App Router）+ Tailwind 4。由原来的 khelo24 单仓库整体迁入，提交历史保留。

```bash
pnpm dev                                   # 在仓库根目录：大厅 :3000 + 模板游戏 :5174
pnpm build && pnpm --filter @khelo/lobby e2e   # 冒烟测试（Playwright）
```

## 游戏怎么接进来

| 类型 | 说明 | 能不能花 Sun |
|---|---|---|
| 自研游戏（`sdkGameId` 有值） | `games/<slug>` 构建后自托管在 `/games/<slug>/`，用 `components/SunGameFrame.tsx` 加载 | 能，通过阳光 SDK |
| GameMonetize（`type: "external"`） | iframe 嵌入第三方地址 | 不能 |

自研游戏在 `data/games.ts` 的 `exclusiveGames` 里登记。

## 阳光 SDK 在大厅这一侧

| 文件 | 作用 |
|---|---|
| `components/SunGameFrame.tsx` | 游戏 iframe + `SunHost`：处理游戏发来的 `khelo24:*` 消息，推送余额和语言，大厅有弹窗时暂停游戏 |
| `lib/sun-wallet.ts` | `WalletBackend` 实现。现在接本地账户（`lib/store.ts`），价格用大厅的价格表；sun-api 上线后换成 `HttpWallet` |
| `components/SpendConfirmModal.tsx` | 统一扣费确认弹窗 |
| `components/RedeemModal.tsx` | Key 兑换窗口；余额不足时由 SDK 流程带着"还差多少"打开 |
| `lib/ui.ts`、`components/Providers.tsx` | `confirmSpend` / `promptRedeem` / `modalOpen` |

它们取代了原来的 `GameBridge.tsx` 和 `public/games/khelo-bridge.js`。旧桥接由游戏自己报要扣多少 Sun，游戏可以报任意价格；现在游戏只报道具名，价格由钱包后端决定。消息仍然用 `khelo24:` 前缀，协议见 `docs/contracts/sdk-protocol.md`。

## 这次迁移改了什么

- 下线 `cricket-3d`、`ludo-3d`、`sniper-arena`（来源许可证问题），换成自研的 Sun Runner。
- "Super IPL Cricket" 改名为 "Super Six Cricket"（IPL 是注册商标）。
- 自研游戏页不再显示站外道具栏（复活卡等），因为道具在游戏里通过 SDK 购买。
- 包管理从 npm 换成 pnpm workspace。

## 还没解决的（需要 sun-api，架构组）

- 余额、流水、已兑换的 Key 都在 `localStorage`，可以被用户修改。
- Key 校验在前端，校验位只依赖前 3 个字符，任何人都能编出有效 Key。
- 充值是模拟的。
- 双倍阳光卡、24 小时 VIP、bet/win 流水在钱包 API v1 里不支持，接服务端时要一起处理。

## 部署（Cloudflare Pages）

仓库变成 monorepo 后，Pages 项目的构建设置需要跟着改，见 PR 说明。
