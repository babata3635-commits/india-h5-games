# 短剧站对接文档：给用户发 khelo24 游戏 Key

给短剧站（Dramapx）开发同学看的。读完就能接，大约半天工作量。

## 1. 整体流程

```
用户在短剧站看剧 → 攒够阳光 → 点「兑换游戏 Key」
        │
        ▼
短剧站服务器：先扣掉用户的阳光，生成一个兑换单号
        │  POST /v1/partner/keys/issue   （服务器对服务器）
        ▼
khelo24 阳光服务：返回一个 Key，例如 7K2M-9QXD-4T0H
        │
        ▼
短剧站把 Key 显示给用户（带「复制」按钮和「去游戏兑换」链接）
        │
        ▼
用户打开 khelo24 → 兑换窗口输入 Key → 游戏里的 Sun 到账
```

- 两边**不需要打通账号**。Key 就是凭证：谁先在 khelo24 输入，Sun 就给谁，每个 Key 只能用一次。
- Key 的面额由 khelo24 这边限定（两档：`50000` 和 `100000` Sun），短剧站不能发别的面额。
- 用户在短剧站要花多少阳光换一个 Key，由短剧站自己定，khelo24 不管。

## 2. 两种接法

|      | 方式 A：接口实时领取（推荐）                 | 方式 B：批量导入                                                                                        |
| ---- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 做法 | 用户兑换时，短剧站服务器调一次接口拿一个 Key | khelo24 运营在后台生成一批 Key，导出 CSV 发给短剧站；短剧站导入自己的数据库当库存，用户兑换时发一个出去 |
| 优点 | 不用管库存；发多少、谁领的两边都有记录       | 不用写接口代码                                                                                          |
| 缺点 | 要写十几行代码                               | 要自己管库存、保证一个 Key 不发给两个人；库存用完要再要                                                 |

CSV 的格式（方式 B）：

```csv
code,amount,batch_id,source,expires_at
7K2M-9QXD-4T0H,100000,b_3f0e…,dramapx,
```

### 方式 B 怎么做（批量导入，现在就能上线）

khelo24 会给两个 CSV 文件：一个是 50,000 Sun 的 Key，一个是 100,000 Sun 的 Key。

1. **建一张库存表**，把 CSV 导进去：

   ```sql
   CREATE TABLE game_keys (
     code        VARCHAR(20) PRIMARY KEY,   -- CSV 的 code 列，例如 7K2M-9QXD-4T0H
     amount      INT NOT NULL,              -- CSV 的 amount 列：50000 或 100000
     batch_id    VARCHAR(64) NOT NULL,      -- CSV 的 batch_id 列，对账用
     expires_at  DATETIME NULL,             -- CSV 的 expires_at 列，空表示不过期
     user_id     VARCHAR(64) NULL,          -- 发给了谁；NULL 表示还没发
     issued_at   DATETIME NULL
   );
   ```

2. **用户兑换时，在一个数据库事务里**：扣用户的阳光，再「认领」一个还没发出去的 Key。认领必须是原子的，保证一个 Key 不会发给两个人：

   ```sql
   -- MySQL 8 / PostgreSQL
   START TRANSACTION;
   SELECT code FROM game_keys
    WHERE amount = 50000 AND user_id IS NULL
      AND (expires_at IS NULL OR expires_at > NOW())
    ORDER BY code LIMIT 1
    FOR UPDATE SKIP LOCKED;
   -- 没查到 → 库存用完了：回滚，提示用户稍后再试
   UPDATE game_keys SET user_id = :userId, issued_at = NOW() WHERE code = :code;
   -- 这里扣用户的阳光
   COMMIT;
   ```

3. **把 Key 显示给用户**（见第 6 节），并在「我的 Key」里能再次看到。

注意：

- CSV 文件等同于现金券，**不要放进代码仓库、聊天群或前端**，导入后删掉本地文件。
- 每档库存低于大约 20% 时找 khelo24 要下一批；库存用完时不要自己生成 Key，自己生成的在 khelo24 兑换不了。
- 已经发给用户的 Key 不要回收再发给别人。
- 如果 CSV 泄露或导错了，把 `batch_id` 告诉 khelo24，可以把这一批里还没被兑换的 Key 全部作废。

以后想换成方式 A（实时领取）时，库存表可以保留，只是 Key 的来源从 CSV 换成接口。

下面第 3 到 5 节是方式 A 的接口说明，用方式 B 可以跳过，直接看第 6 节。

## 3. 接口

khelo24 会提供三样东西（上线时单独发，**不要写进前端代码或提交到公开仓库**）：

| 名称               | 示例                                  |
| ------------------ | ------------------------------------- |
| 接口地址 `SUN_API` | `https://sun-api.example.workers.dev` |
| 合作方 ID          | `dramapx`                             |
| 密钥 `SECRET`      | 一串 40 位以上的随机字符              |

所有请求都带请求头：

```
Authorization: Bearer dramapx.<SECRET>
Content-Type: application/json
```

> 只能从**短剧站的服务器**调用。不能从浏览器、App 里直接调用，否则密钥会泄露，任何人都能领 Key。

### 3.1 领一个 Key

`POST {SUN_API}/v1/partner/keys/issue`

请求：

```json
{ "requestId": "dx-order-20261218-000123", "amount": 100000, "userRef": "u_88231" }
```

| 字段        | 必填 | 说明                                                                                                                        |
| ----------- | ---- | --------------------------------------------------------------------------------------------------------------------------- |
| `requestId` | 是   | 短剧站这次兑换的**唯一单号**。8 到 100 个字符，只能有字母、数字和 `_ . : -`。同一个单号不管请求多少次，返回的都是同一个 Key |
| `amount`    | 是   | Key 的面额（Sun），只能是约定好的两档：`50000` 或 `100000`                                                                  |
| `userRef`   | 否   | 短剧站的用户 ID（最长 100 字符），只用于以后对账、查问题。不要传手机号等个人信息                                            |

响应（HTTP 200）：

```json
{
  "code": "7K2M-9QXD-4T0H",
  "amount": 100000,
  "requestId": "dx-order-20261218-000123",
  "expiresAt": 1774000000000,
  "redeemed": false
}
```

| 字段        | 说明                                      |
| ----------- | ----------------------------------------- |
| `code`      | 给用户看的 Key                            |
| `expiresAt` | 过期时间（毫秒时间戳）；`null` 表示不过期 |
| `redeemed`  | 这个 Key 是否已经在 khelo24 被兑换        |

### 3.2 查一个 Key 有没有被兑换（可选）

`GET {SUN_API}/v1/partner/keys/status?requestId=dx-order-20261218-000123`

```json
{
  "requestId": "dx-order-20261218-000123",
  "amount": 100000,
  "expiresAt": 1774000000000,
  "redeemed": true,
  "redeemedAt": 1766090000000
}
```

可以用来在「我的 Key」页面显示「已使用 / 未使用」。

### 3.3 错误

出错时 HTTP 状态码不是 200，响应是：

```json
{ "error": "RATE_LIMITED", "message": "daily issue cap reached" }
```

| HTTP       | `error`          | 含义                                               | 短剧站该怎么做                                                                             |
| ---------- | ---------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 400        | `BAD_REQUEST`    | 参数不对（面额不在约定范围、`requestId` 格式不对） | 改代码，重试没用                                                                           |
| 401        | `UNAUTHORIZED`   | 密钥不对                                           | 检查请求头。连续错 20 次会被临时限制                                                       |
| 409        | `ORDER_MISMATCH` | 这个 `requestId` 之前用别的面额领过                | 单号重复了，检查单号生成                                                                   |
| 429        | `RATE_LIMITED`   | 今天发的 Key 达到上限                              | 把阳光退给用户，提示稍后再试；联系 khelo24 调整上限。响应头 `Retry-After` 是建议等待的秒数 |
| 5xx / 超时 | —                | 服务临时故障或网络问题                             | **用同一个 `requestId` 重试**（见下一节）                                                  |

## 4. 一定要做对的三件事

1. **先落单，再调接口。** 用户点兑换后：在短剧站数据库里建一条兑换记录（生成 `requestId`、扣阳光），再调接口，把返回的 `code` 存进这条记录。
2. **超时或失败就用同一个 `requestId` 重试。** 这个接口是幂等的：同一个 `requestId` 永远返回同一个 Key，不会多发。所以网络超时后不要换单号，也不要直接给用户退阳光后让他再点一次（那样可能发出两个 Key）。重试几次仍失败再退阳光并把这条记录标记为失败。
3. **密钥只放在服务器的环境变量里。**

## 5. 示例代码

### curl

```bash
curl -X POST "$SUN_API/v1/partner/keys/issue" \
  -H "Authorization: Bearer dramapx.$SUN_PARTNER_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"requestId":"dx-order-20261218-000123","amount":100000,"userRef":"u_88231"}'
```

### Node.js（18 以上）

```js
// 环境变量：SUN_API、SUN_PARTNER_SECRET
async function issueGameKey(requestId, amount, userRef) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    try {
      const res = await fetch(`${process.env.SUN_API}/v1/partner/keys/issue`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer dramapx.${process.env.SUN_PARTNER_SECRET}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requestId, amount, userRef }),
        signal: AbortSignal.timeout(8000),
      });
      const data = await res.json();
      if (res.ok) return data; // { code, amount, requestId, expiresAt, redeemed }
      // 4xx 是请求本身有问题，重试没用
      if (res.status < 500) throw Object.assign(new Error(data.error), { fatal: true, data });
      lastError = new Error(`sun-api ${res.status}`);
    } catch (e) {
      if (e.fatal) throw e;
      lastError = e; // 超时/网络错误：用同一个 requestId 再试
    }
  }
  throw lastError;
}

// 用法（伪代码）
// const order = await db.createExchangeOrder(user.id, { cost: 500, amount: 100000 }); // 同时扣阳光
// try {
//   const key = await issueGameKey(order.id, order.amount, user.id);
//   await db.saveKey(order.id, key.code, key.expiresAt);
// } catch (e) {
//   await db.refundExchangeOrder(order.id); // 退回阳光
// }
```

### PHP

```php
<?php
function issueGameKey(string $requestId, int $amount, ?string $userRef = null): array {
    $payload = json_encode(['requestId' => $requestId, 'amount' => $amount, 'userRef' => $userRef]);
    for ($attempt = 0; $attempt < 4; $attempt++) {
        if ($attempt > 0) usleep(500000 * (2 ** $attempt));
        $ch = curl_init(getenv('SUN_API') . '/v1/partner/keys/issue');
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 8,
            CURLOPT_HTTPHEADER => [
                'Authorization: Bearer dramapx.' . getenv('SUN_PARTNER_SECRET'),
                'Content-Type: application/json',
            ],
        ]);
        $body = curl_exec($ch);
        $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($body === false || $status >= 500) continue;      // 超时/服务故障：同一个 requestId 重试
        $data = json_decode($body, true);
        if ($status === 200) return $data;                     // ['code' => '7K2M-9QXD-4T0H', ...]
        throw new RuntimeException($data['error'] ?? 'sun-api error'); // 4xx：重试没用
    }
    throw new RuntimeException('sun-api unavailable');
}
```

## 6. 给用户看什么

- 把 Key 原样显示出来（例如 `7K2M-9QXD-4T0H`），旁边放「复制」按钮。
- 放一个「去 khelo24 兑换」的链接，指向 khelo24 的兑换入口（地址由 khelo24 提供）。
- 提示语建议：「打开 khelo24，在兑换窗口输入这个 Key，即可获得 100,000 Sun。每个 Key 只能使用一次，请不要分享给别人。」
- 在「我的 Key」里保留历史记录，用户弄丢了可以再看。
- 如果有过期时间，显示「有效期至 …」。

用户输入时大小写、有没有连字符都可以；Key 里不会出现容易看错的字母 `I`、`L`、`O`、`U`。

## 7. 上线前自测清单

- [ ] 正常领取：拿到 Key，在 khelo24 兑换窗口能兑换成功
- [ ] 同一个 `requestId` 调两次，两次返回的 Key 一样
- [ ] 把密钥故意写错，返回 401
- [ ] 面额传一个没约定的值，返回 400，用户的阳光被退回
- [ ] 模拟接口超时，确认会用同一个单号重试，最终失败时阳光被退回
- [ ] 前端代码和网络请求里搜不到密钥
