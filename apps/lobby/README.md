# @khelo/lobby — khelo24 游戏大厅

Next.js 15（App Router）+ Tailwind 4。由原来的 khelo24 单仓库整体迁入，提交历史保留。

```bash
pnpm dev                                   # 在仓库根目录：大厅 :3000 + 模板游戏 :5174 + games/ 下所有游戏
pnpm build && pnpm --filter @khelo/lobby e2e   # 冒烟测试（Playwright）
```

## 游戏怎么接进来

| 类型 | 说明 | 能不能花 Sun |
|---|---|---|
| 自研游戏（`sdkGameId` 有值） | `games/<slug>` 构建后自托管在 `/games/<slug>/`，用 `components/SunGameFrame.tsx` 加载 | 能，通过阳光 SDK |

目录里只有自研游戏，在 `data/games.ts` 的 `exclusiveGames` 里登记（50 款 GameMonetize 外接游戏已在 12-22 删除）。下架一款游戏：把 slug 加进 `data/retired.json` 的 `games`，旧网址会自动跳回首页，构建也不再发布它。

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

## 钱包：两种模式

构建时由环境变量 `NEXT_PUBLIC_SUN_API` 决定（见 `.env.example`）。

| | 设置了 `NEXT_PUBLIC_SUN_API`（上线用） | 没设置（只供本地开发） |
|---|---|---|
| 余额 | `GET /v1/wallet`，浏览器里只有显示用的缓存 | `localStorage`，可以被改 |
| Key 兑换 | `POST /v1/keys/redeem`，前端不校验，Key 形如 `7K2M-9QXD-4T0H` | 旧的 `KH100-XXXX` 前端校验 |
| 游戏内扣费 | `POST /v1/spend`，价格以服务端为准 | 大厅默认价格表 |
| 流水 | `GET /v1/wallet/ledger` | `localStorage` |
| 登录 | 设备游客账号（`POST /v1/auth/guest`） | 本地账号 |
| `addSun` / `spendSun` / 模拟充值 / 玩游戏送 Sun | **全部不生效** | 生效 |
| 站外道具栏（复活卡、双倍卡、24h VIP） | 不显示（钱包 API v1 不支持） | 显示 |
| "注册送 5,000 Sun" | 不显示（服务端默认不发） | 显示并发放 |

相关代码：`lib/server-wallet.ts`（服务端钱包和显示缓存）、`lib/store.ts`（按模式分流）、`lib/sun-wallet.ts`（给阳光 SDK 用的 `WalletBackend`）。

服务端模式下还没做的：

- 手机号/邮箱登录在 sun-api v1 里没有，现在只是本地资料，钱包跟设备走。换浏览器或清数据会换成新的游客钱包。
- Stars 和"玩 5 分钟 +10 Stars"进度条仍是本地显示，没有接服务端的 `stars`。
- 充值页只展示档位，点支付会提示"暂未开通"。
- Super Over Predictor 这类用 Sun 下注的玩法不在目录里，服务端也不支持。

## 冒烟测试

```bash
pnpm build && pnpm --filter @khelo/lobby e2e          # 本地钱包
# 服务端钱包：先起 sun-api（services/sun-api），再
NEXT_PUBLIC_SUN_API=http://127.0.0.1:8787 pnpm build
SUN_API_E2E=http://127.0.0.1:8787 pnpm --filter @khelo/lobby e2e
```

## 部署（Cloudflare Pages）

仓库变成 monorepo 后，Pages 项目的构建设置需要跟着改，见 PR 说明。
