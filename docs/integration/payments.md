# 充值支付对接说明

- 主写：支付线程　状态：代码已完成，**充值总开关默认关闭**（2026-12-19 用户决定关掉充值入口，Sun 只在生态内流转）；还没有任何真实商户账号
- 代码：`services/sun-api/src/pay.ts`（下单、入账）、`src/pay-providers.ts`（各渠道适配）、迁移 `0005_payments.sql`、大厅 `apps/lobby/app/recharge` + `lib/pay.ts`
- 接口：`docs/contracts/wallet-api.md` 2.6 节

## 0. 总开关（默认关闭）

- sun-api：`PAY_ENABLED`，只有 `"true"` 才开放。关闭时 `GET /v1/pay/packages` 返回 `{ enabled: false, methods: [], packages: [] }`，下单返回 `PAY_UNAVAILABLE`，回调地址和模拟收银台都是 404。
- 大厅：构建变量 `NEXT_PUBLIC_PAY_ENABLED`，只有 `"true"` 才显示充值入口（页头充值按钮、菜单、首充横幅、个人中心链接、充值档位）。关闭时 `/recharge` 只剩 Game Key 兑换，道具栏的 Top up 变成 Get Sun（跳到兑换）。 关闭时 `/recharge` 临时跳到 `/profile`（`next.config.ts`），个人中心的充值记录标签和兑换窗口里的充值中心链接也不显示；打开后自动恢复。
- 两边都要打开才能充值。数字货币同样受这个开关控制。重新开放前要先过法务（见第 4 节）。

## 1. 渠道组合（推荐）

| 充值页上的选项                                    | 走哪家                                    | 币种        | 说明                                                                                                                         |
| ------------------------------------------------- | ----------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| UPI（印度的 Google Pay / PhonePe / Paytm / BHIM） | Razorpay                                  | INR         | 印度玩家最主要的付款方式。印度人说的「Google Pay」基本就是 UPI                                                               |
| 信用卡/借记卡                                     | Stripe（没配 Stripe 时自动改走 Razorpay） | INR         | Razorpay 才支持 RuPay 卡                                                                                                     |
| Google Pay（卡）                                  | Stripe Checkout                           | INR         | Checkout 页面自动显示 Google Pay 按钮                                                                                        |
| Apple Pay                                         | Stripe Checkout                           | INR         | 只在苹果设备 Safari 上显示。印度 2026-09 才上线，目前只支持 Axis Bank 的 Visa/Mastercard 卡，不支持 RuPay 和 UPI，用户会很少 |
| PayPal                                            | PayPal Orders v2                          | USD         | PayPal 2021 年起不做印度境内收款，印度买家只能付给**境外**商户，所以按美元收                                                 |
| 数字货币（USDT/USDC/BTC/ETH 等）                  | NOWPayments 托管发票                      | 按 USD 标价 | 手续费约 0.5%。Coinbase Commerce 已于 2026-03-31 关闭，其替代品 Coinbase Business 只对美国/新加坡公司、只收 USDC，所以不选   |
| Test payment                                      | 内置模拟渠道                              | INR         | 只在测试模式出现，不连任何平台，用来联调和自动化测试                                                                         |

**关键前提：收款主体在哪里注册。**

- 如果用**印度公司**：Razorpay 正常开户（需 PAN、GSTIN、印度银行账户、网站审核）。Stripe 在印度是邀请制，PayPal 不能收印度境内的钱，这两家基本用不了。
- 如果用**境外公司**（如新加坡/香港/美国）：Stripe、PayPal、NOWPayments 都能开；UPI 走 Razorpay 的跨境收款（PA-CB 牌照，不需要印度实体，结算到境外账户）。这是能把上面全部渠道都开起来的方案。

费率以各家官网最新报价为准。

## 2. 需要你（用户）去做的事

每家都先开**测试/沙箱账号**（都免费），把测试密钥交给部署线程设进 Cloudflare（`wrangler secret put`，不要发在聊天里）。正式上线时再走各家的 KYC。

| 平台        | 开户                                                           | 要的密钥（Worker secret）                                                                               | 回调地址（在平台后台填）                                         | 订阅的事件                                                                                                                                                                                                                                           |
| ----------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stripe      | dashboard.stripe.com，开测试模式                               | `STRIPE_SECRET_KEY`（`sk_test_…`）、`STRIPE_WEBHOOK_SECRET`（`whsec_…`）                                | `https://sun-api.ziggyrz0206.workers.dev/v1/pay/webhooks/stripe` | `checkout.session.completed`、`checkout.session.async_payment_succeeded`、`checkout.session.async_payment_failed`、`checkout.session.expired`、`charge.refunded`。另外在 Payment methods 里打开 Apple Pay、Google Pay，并在 Apple Pay 里登记大厅域名 |
| Razorpay    | dashboard.razorpay.com，Test Mode                              | `RAZORPAY_KEY_ID`（`rzp_test_…`）、`RAZORPAY_KEY_SECRET`、`RAZORPAY_WEBHOOK_SECRET`（自己设的回调密钥） | `…/v1/pay/webhooks/razorpay`                                     | `payment_link.paid`、`payment_link.expired`、`payment_link.cancelled`                                                                                                                                                                                |
| PayPal      | developer.paypal.com 建 Sandbox App                            | `PAYPAL_CLIENT_ID`、`PAYPAL_CLIENT_SECRET`、`PAYPAL_WEBHOOK_ID`（建 webhook 后得到）                    | `…/v1/pay/webhooks/paypal`                                       | `CHECKOUT.ORDER.APPROVED`、`PAYMENT.CAPTURE.COMPLETED`、`PAYMENT.CAPTURE.DENIED`、`PAYMENT.CAPTURE.REFUNDED`                                                                                                                                         |
| NOWPayments | account-sandbox.nowpayments.io（正式：account.nowpayments.io） | `NOWPAYMENTS_API_KEY`、`NOWPAYMENTS_IPN_SECRET`                                                         | 下单时自动带上，无需填                                           | —                                                                                                                                                                                                                                                    |

还要设：`PAY_MOCK_SECRET`（≥24 位随机串，开启 Test payment）。`PAY_MODE` 不设就是测试模式。

注意：NOWPayments 官方说沙箱已不再维护，行为可能和正式环境不同，正式开通后要用小额真币再验一次。

## 3. 安全设计（已实现，有测试）

- 前端只传档位 id 和支付方式；金额、币种、Sun 数量在下单时由服务端按 `pay_packages` 表写进订单。
- 只有两种情况会入账：验签通过的支付平台回调；或服务器自己向支付平台查到「已付款」（Stripe 查会话、PayPal 捕获）。浏览器跳回大厅本身不会加钱。
- 入账前核对：订单号、支付平台单号、币种、金额都要和订单一致，否则记 `mismatch` 不入账。
- 幂等：订单只会从未付款变成 `paid` 一次，加余额、写账本（类型 `purchase`）在同一个 D1 事务里；回调事件按事件 id 去重；并发回调测过只入账一次。
- 验签：Stripe `Stripe-Signature`（HMAC-SHA256，5 分钟时间窗）；Razorpay `X-Razorpay-Signature`（HMAC-SHA256）；PayPal 调官方 `verify-webhook-signature`；NOWPayments `x-nowpayments-sig`（HMAC-SHA512，键排序 JSON）。
- 测试/正式隔离：测试模式只认 `sk_test_` / `rzp_test_` 密钥、PayPal/NOWPayments 走 sandbox 地址；`PAY_MODE=live` 时模拟渠道和模拟收银台自动关闭。每笔订单记录 `test` 标记。
- 首充档位每人一次；如果玩家在首充到账前又下了第二笔首充单并付了钱，第二笔照常到账但不给赠送。
- 退款：只把订单标成 `refunded`，是否扣回 Sun 由运营在后台用调账处理（玩家可能已经花掉了）。
- 付款后跳回地址只认 `ALLOWED_ORIGINS` 里的大厅地址。
- **没有任何提现、转账、Sun 换回现金的接口**，也不要加：Sun 只能在游戏里消耗。

## 3.5 灰色显示与单独上线数字货币

充值页列出全部支付方式，没配密钥的显示灰色「Coming soon」，不能选。用户 2026-12-18 定：暂时没有公司，卡/PayPal/UPI 先只做测试；**数字货币先接通**。
只上数字货币时 Worker 的设置：`PAY_MODE=live`、`NOWPAYMENTS_API_KEY`、`NOWPAYMENTS_IPN_SECRET`，不设 `PAY_MOCK_SECRET`。其他渠道自动是灰色。

## 4. 上线前清单

1. 用户确定收款主体（印度公司还是境外公司），按上表开户并完成 KYC。
2. 法务确认：印度《网络游戏促进与监管法》（2025）禁止真钱游戏，Sun 必须保持「只进不出、不能转让、不能换现金」；数字货币收款在印度有 30% 税和 1% TDS，并且监管不明朗，建议先只对海外用户开放或暂缓。
3. 按实际汇率调整 `pay_packages.usd_cents`（目前按 1 USD ≈ 90 INR 取整）。
4. 部署线程：跑迁移 0005，设正式密钥，`PAY_MODE=live`，去掉 `PAY_MOCK_SECRET`。
5. 每个渠道小额真实付一笔，核对到账、流水、后台订单。
