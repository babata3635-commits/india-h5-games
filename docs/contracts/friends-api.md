# 好友与好友互转 Sun（sun-api）

代码：`services/sun-api/src/friends.ts`，迁移 `0008_friends.sql`，大厅页面 `/friends`，后台「好友互转」页。

Sun 不能提现、不能换钱。互转只是好友之间免费赠送，只能转给双方都同意了的好友。

## 玩家接口（需要登录 token）

| 接口                                                    | 说明                                                                                                 |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `GET /v1/friends`                                       | 我的好友码、好友（含 `canSendAt`）、收到/发出的申请、互转规则、今天已用额度、可转余额 `transferable` |
| `POST /v1/friends/request {code}`                       | 按好友码申请。对方已申请过我 → 直接成为好友（`status: friends`），否则 `requested`                   |
| `POST /v1/friends/respond {code, accept}`               | 同意 / 拒绝对方申请                                                                                  |
| `POST /v1/friends/remove {code}`                        | 删好友，或撤回我发出的申请                                                                           |
| `POST /v1/transfers {toCode, amount, clientTransferId}` | 转 Sun。按 `(转出方, clientTransferId)` 幂等，返回 `{transferId, amount, toCode, balance}`           |
| `GET /v1/transfers?limit&cursor`                        | 我的转账记录（`direction: in/out`）                                                                  |
| `GET /v1/players/:playerId`                             | 玩家资料卡：`{playerId, name, avatar, bio, level, registered, balance, relation, canSendAt}`         |

好友码就是**玩家 ID**：每人一个 8 位数字（首位非 0），和 `/v1/me` 的 `playerId`、ID + 密码登录用的 ID 是同一个（迁移 0011，见 account-api.md）。输入时空格、横线都能识别。对外只露玩家 ID，不露 userId。0011 之前发的 8 位字母好友码会在该用户下次打开大厅时换成数字 ID，旧码之后不能再用来加好友。
资料卡的 `relation` 为 `self` / `friend` / `requested`（我已申请）/ `incoming`（对方申请了我）/ `none`；`canSendAt` 只在好友时有值。余额公开展示（用户 12-19 定）。被封号或已注销的玩家返回 404。排行榜 `GET /v1/leaderboard` 每项带 `playerId`，大厅点头像打开资料卡。好友列表和转账记录每项带 `avatar`。
昵称取自账号模块的 `profiles` 表（PR #11）；表还不存在时 `name` 为 null，前端显示 `Player ABCD-2345`。

错误码：`NOT_FRIENDS` 403、`TRANSFER_TOO_SOON` 403（带 `availableAt`）、`TRANSFER_DISABLED` 403、
`TRANSFER_FUNDS` 402（充值的 Sun 不能转，带 `transferable`）、`INSUFFICIENT` 402、
`DAILY_LIMIT` 429（`reason`: `send_cap` / `send_count` / `receive_cap`）、`FRIEND_LIMIT` 409、`NOT_FOUND` 404。

## 防刷规则（后台可改，存在 `settings` 表，立即生效）

| 字段                              | 默认            | 说明                                                                                  |
| --------------------------------- | --------------- | ------------------------------------------------------------------------------------- |
| `enabled`                         | 1               | 0 = 关闭互转（好友功能照常）                                                          |
| `minAmount` / `maxAmount`         | 1,000 / 100,000 | 单笔范围                                                                              |
| `dailySendCap` / `dailySendCount` | 200,000 / 10    | 每人每天转出总额 / 笔数，0 = 不限                                                     |
| `dailyReceiveCap`                 | 300,000         | 每人每天最多收到，防止多个小号集中给一个号                                            |
| `friendMinHours`                  | 24              | 成为好友满多久才能转                                                                  |
| `accountMinHours`                 | 24              | 双方账号都要注册满多久                                                                |
| `maxFriends` / `requestsPerDay`   | 200 / 30        | 好友上限、每天申请数                                                                  |
| `paidSunTransferable`             | 0               | 0 = 充值买的 Sun 不能转（按"先花充值的"计算，和竞猜的 `wagerFreeSunOnly` 同一套算法） |

另有接口限频：好友接口每人每分钟 60 次；转账每人每分钟 10 次、每 IP 每 10 分钟 120 次。
「天」按统计时区（默认印度时间）。

## 后台接口

- `GET/PUT /v1/admin/transfer-settings`：PUT 传要改的字段，会记 `admin_audit`。
- `GET /v1/admin/transfers?userId=|code=&limit&cursor`：转账记录，带双方 userId 和好友码。
- `GET /v1/admin/transfers/top`：今天转出最多 / 收到最多的用户（含对端人数），用来发现集中收号和倒卖。

## 账本

一次转账在一个 D1 事务里写两笔：转出方 `transfer_out`（负数）、收款方 `transfer_in`（正数），`ref` 都是转账 id，`note` 是对方好友码。
**注意**：`0008` 重建了 ledger 表来加这两个类型。以后任何迁移再重建 ledger（例如支付的 0005），类型列表必须包含
`transfer_out`、`transfer_in`，否则复制旧数据会失败。

## 关闭好友互转（2026-12-29 起线上关闭）

- 后台「好友互转」页的开关（`settings.transfers.enabled` = 0）：`POST /v1/transfers` 返回 `TRANSFER_DISABLED`，大厅好友页和资料卡不显示任何赠送入口。加好友、对战照常。
- 重新打开时，除了拨开关，还要把写死的说明改回来：页脚 `footerNote`、注册提示 `createIdHint`、好友页 `sub`（三种语言），以及条款第 4 节（英语、印地语）。
