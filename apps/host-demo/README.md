# @khelo/host-demo

SDK 联调用的**演示宿主页**，不是正式大厅。正式大厅是现有的 khelo24 代码，迁入后放在 `apps/lobby`；这里的做法届时移植过去：

| 要移植的部分                           | 位置                                   |
| -------------------------------------- | -------------------------------------- |
| 用 `SunHost` 接游戏 iframe             | `src/components/PlayView.tsx`          |
| 钱包状态、游客登录、Mock/Http 后端切换 | `src/lib/wallet.tsx`                   |
| 统一扣费确认弹窗                       | `src/components/SpendConfirmModal.tsx` |
| Key 兑换窗口（含"余额不足"引导）       | `src/components/RedeemModal.tsx`       |

```bash
pnpm dev                                  # 在仓库根目录：宿主页 :3000 + 模板游戏 :5174
pnpm build && pnpm --filter @khelo/host-demo e2e   # 冒烟测试
```

- 不设置 `NEXT_PUBLIC_SUN_API` 时用浏览器本地的模拟钱包（测试 Key：`DEMO-100K`、`DEMO-200K`）。
- 设置后改用 sun-api（见 `.env.example`）。
- 充值页只做展示，没有接支付。
