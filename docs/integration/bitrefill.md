# Bitrefill：用余额发金蛋的线上奖品

金蛋（节日活动）的线上奖品（话费充值、礼品卡）可以在运营后台直接用 Bitrefill 下单发放。
代码：`services/sun-api/src/bitrefill.ts`，后台 `apps/admin/src/pages/Festival.tsx`，迁移 `0033_bitrefill_orders.sql`。

## 规则

- 仍是**人工审核后发放**：只有后台运营点「用 Bitrefill 发放」才会下单，玩家那边不能触发。
- 下单前先报价（不花钱），弹窗显示商品、面额、价格、充值号码，确认后才下单。
- 付款固定 `payment_method: balance` + `auto_pay: true`：从 Bitrefill 账户余额扣，不用加密钱包。
- 一条领奖记录最多一笔订单（`bitrefill_orders.claim_id` 主键，先插行再请求 Bitrefill），连点不会重复花钱。
  - Bitrefill 明确拒绝（余额不足、号码不对）：没扣钱，订单行删掉，可以重试。
  - 请求超时/连不上：状态记为 unknown，挡住重下。运营去 Bitrefill 后台核对，没扣钱再点「清掉订单记录」。
- 到账（订单 delivered）后：兑换码（Code / PIN / 链接）写进领奖记录的「快递单号 / 兑换码」，并标记已发放，
  玩家「我的奖品」里自动变灰色 Claimed。话费没有兑换码，写 `Recharged via Bitrefill to +91…`。
- 没到账就点「查到账」（不做 webhook，免得多一个要对外放行的回调接口）。

## 接口（都要 ADMIN_TOKEN）

| 接口                                                                    | 作用                           |
| ----------------------------------------------------------------------- | ------------------------------ |
| `GET /v1/admin/bitrefill/status`                                        | 是否配了密钥、账户余额         |
| `GET /v1/admin/bitrefill/products?q=&country=IN`                        | 搜索/浏览 Bitrefill 商品       |
| `POST /v1/admin/festival/claims/:id/bitrefill/quote`                    | 报价（不花钱）                 |
| `POST /v1/admin/festival/claims/:id/bitrefill` `{confirm:true, phone?}` | 下单（花钱）                   |
| `POST /v1/admin/festival/claims/:id/bitrefill/refresh`                  | 查到账，到账自动标记已发放     |
| `DELETE /v1/admin/festival/claims/:id/bitrefill`                        | 清掉 unknown/failed 的订单记录 |

奖品设置（`settings.festival.prizes[]`，只对 `kind = digital`）多两项：`bitrefillProduct`（如 `jio-india`）、
`bitrefillPackage`（固定面额的 package_id，如 `jio-india<&>199`；任意面额的商品填数字）。不出现在玩家能看到的奖品表里。

## 上线

1. 线上 D1 先跑 `0033_bitrefill_orders.sql`（只新建表），再合并代码。
2. Cloudflare → Workers → sun-api → 设置 → 变量和机密，加「机密」类型的 `BITREFILL_API_KEY`（Bitrefill 后台 Developers 页生成）。
   不要发到聊天里。没配时后台显示"还没配置"，其他功能不受影响。
3. 后台「节日活动」：在线上奖品那一行填 Bitrefill 商品和面额（可在「Bitrefill 商品」里搜索后点面额一键填入），保存。

## 待核对

Bitrefill 官方文档站在开发环境里打不开，接口路径和字段按 Bitrefill 官方 MCP 服务器源码
（github.com/bitrefill/bitrefill-mcp-server，v2，Bearer）写；订单返回里的 `redemption_info`、状态值做了兜底解析。
拿到真实密钥后先用一笔最小面额的真单核对兑换码是否正确显示，再大量发。
