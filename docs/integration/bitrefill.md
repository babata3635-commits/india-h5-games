# Bitrefill：用余额发金蛋的线上奖品

金蛋（节日活动）的线上奖品（话费充值、礼品卡）可以在运营后台直接用 Bitrefill 下单发放。
代码：`services/sun-api/src/bitrefill.ts`，后台 `apps/admin/src/pages/Festival.tsx`，迁移 `0033_bitrefill_orders.sql` 和 `0034_bitrefill_two_step.sql`。

## 规则

- 仍是**人工审核后发放**：只有后台运营点「用 Bitrefill 发放」才会下单，玩家那边不能触发，没有全自动模式。
- 分两步，照 DramaPX 项目实测的做法：
  1. **报价**：在 Bitrefill 建一张**未付款**订单（`auto_pay: false`、`balance_currency: "USD"`），不花钱。
     核对商品对得上、按美元计价、价格不超过 `BITREFILL_MAX_USD`（默认 50 美元），存下订单号。
     话费商品顺便用 `check_phone_number` 查号码运营商，和商品对不上时弹窗里警告。
  2. **确认**：只给这一张订单 `POST /invoices/{id}/pay` 一次。报价 30 分钟内有效。
- 一条领奖记录最多一笔订单（`bitrefill_orders.claim_id` 主键；`quoted → paying` 是条件更新），连点只付一次。
  - 建单失败或被拒：没扣钱，可以重新报价。
  - 付款被明确拒绝且订单仍未付款：标失败，没扣钱，可以重新报价。
  - 付款没收到回答：只查这张订单，绝不新建；10 分钟后仍未付款才算没付。
  - Bitrefill 收了付款、订单却仍显示未付款：不自动作废，提示去 Bitrefill 后台核对。
  - 付款中满 1 小时还没结果：运营核对 Bitrefill 后台没扣钱后，可以「作废这笔」再重新报价。
  - 运营商没充上（订单 failed/refunded）：标失败，钱退回 Bitrefill 余额，不自动重试。
- 到账（订单 delivered）后：兑换码（Code / PIN / 链接）写进领奖记录的「快递单号 / 兑换码」，并标记已发放，
  玩家「我的奖品」里自动变灰色 Claimed。话费没有兑换码，写 `Recharged via Bitrefill to +91…`。
- 没到账就点「查到账」（不做 webhook，免得多一个要对外放行的回调接口）。
- 给后台看的 Bitrefill 错误会去掉手机号。

## DramaPX 实测的接口细节（12-27，真实个人密钥）

- 账户有 BTC/EUR/USD 几种余额，默认 BTC；不带 `balance_currency: "USD"` 会按 BTC 计价。
- 未付款订单：`status: "not_delivered"` 加 `payment.status: "unpaid"`（文档写 `status: "unpaid"`，两种都认）。
- `balances[]` 里 USD 单位是美分；订单 `payment.price` 单位是美元。
- 商品列表价格是比特币最小单位（`price_currency`/`price_decimals`），后台只把美元列表价当参考，以订单价为准。
- 面额看 `packages[].amount`（卢比），`value` 是文字。Jio ₹10 在 `reliance-jio-india-bundles`，写作
  “₹7.47 Talktime Top-Up”，玩家实际到账约 ₹7.47。
- 个人账户接口上只有 Jio 有 ₹10；Airtel ₹199 起，Vi 只有 ₹500，BSNL ₹58 起；`jio-india`、`vodafone-india` 返回 403。
- 号码要 `+91` 加 10 位；错误返回 `{error_code, message}`；商家密钥写成 `ID:SECRET` 用 Basic。
- 频率限制：建单/付款/查单 10 分钟 60 次，查号码 1 分钟 10 次。

## 接口（都要 ADMIN_TOKEN）

| 接口                                                                    | 作用                           |
| ----------------------------------------------------------------------- | ------------------------------ |
| `GET /v1/admin/bitrefill/status`                                        | 是否配了密钥、账户余额         |
| `GET /v1/admin/bitrefill/products?q=&country=IN`                        | 搜索/浏览 Bitrefill 商品       |
| `POST /v1/admin/festival/claims/:id/bitrefill/quote`                    | 报价（不花钱）                 |
| `POST /v1/admin/festival/claims/:id/bitrefill` `{confirm:true, phone?}` | 下单（花钱）                   |
| `POST /v1/admin/festival/claims/:id/bitrefill/refresh`                  | 查到账，到账自动标记已发放     |
| `DELETE /v1/admin/festival/claims/:id/bitrefill`                        | 清掉 unknown/failed 的订单记录 |

奖品设置（`settings.festival.prizes[]`，只对 `kind = digital`）多两项：`bitrefillProduct`（如 `reliance-jio-india-bundles`）、
`bitrefillPackage`（固定面额的 package_id，或卢比面额数字，如 `10`，按 `packages[].amount` 匹配）。不出现在玩家能看到的奖品表里。

## 上线

1. 线上 D1 先跑 `0033_bitrefill_orders.sql`（只新建表）和 `0034_bitrefill_two_step.sql`（只加两列），再合并代码。
2. Cloudflare → Workers → sun-api → 设置 → 变量和机密，加「机密」类型的 `BITREFILL_API_KEY`（Bitrefill 后台 Developers 页生成）。
   不要发到聊天里。没配时后台显示"还没配置"，其他功能不受影响。
3. 后台「节日活动」：在线上奖品那一行填 Bitrefill 商品和面额（可在「Bitrefill 商品」里搜索后点面额一键填入），保存。

## 待核对

- 真实付款还没跑通过（DramaPX 只验证到"能建美元计价的未付款订单"）。付款成功后的真实返回、到账时间要在第一笔真单时核对。
- 建议游戏项目用单独的 Bitrefill 账户（共用会抢余额、可能合并频率限制）；能否开两个账户、个人账户能否用于发奖，要问 Bitrefill。
- 先等 DramaPX 第一笔真充值成功，再给玩家开放。
