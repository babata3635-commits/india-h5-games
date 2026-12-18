# @khelo/sun-sdk

阳光（Sun）SDK。协议见 `docs/contracts/sdk-protocol.md`。

## 游戏里怎么用

```ts
import { SunSDK } from '@khelo/sun-sdk';

await SunSDK.init({ gameId: 'my-game', allowMock: import.meta.env.DEV });

// 玩家死亡后点"复活"
const r = await SunSDK.requestSpend('revive', { level: 3 });
if (r.ok) revivePlayer();
else if (r.reason === 'insufficient') showToast('Not enough Sun');

SunSDK.onPause(() => scene.pause());
SunSDK.onResume(() => scene.resume());
SunSDK.gameOver({ level: 3, score: 1500 });
```

- `requestSpend` 不会抛异常；确认弹窗由大厅显示，游戏不要自己再弹一次确认。
- 价格只用来展示：`SunSDK.getPrice('revive', level)`。真正扣多少由服务端决定。
- 模拟模式（本地假钱包，初始 100,000 Sun）只用于开发，要显式打开：`SunSDK.init({ gameId, allowMock: import.meta.env.DEV })`。打开后，不在 iframe 里或 URL 带 `?sdk=mock` 时生效；`?sdk=mock&balance=0` 可以测试余额不足。正式包里不开，没有大厅时 `init` 会失败，游戏应照常可玩。

不用打包工具的游戏可以用 `<script src="sun-sdk.umd.js">`，全局变量是 `SunSDKLib.SunSDK`。

## 大厅里怎么用

```ts
import { SunHost, iframeChannel, MockWallet } from '@khelo/sun-sdk';

const host = new SunHost({
  gameId: 'my-game',
  channel: iframeChannel(iframe, gameOrigin),
  wallet, // MockWallet 或 HttpWallet
  ui: { confirmSpend, promptRedeem }, // 大厅自己的弹窗
});
iframe.src = gameUrl; // 先建 SunHost 再加载游戏
```

完整例子见 `apps/lobby/components/SunGameFrame.tsx`。

## 目录

| 文件                 | 内容                                           |
| -------------------- | ---------------------------------------------- |
| `src/client.ts`      | 游戏端 `SunSDK`                                |
| `src/host.ts`        | 大厅端 `SunHost`（扣费流程、余额不足引导兑换） |
| `src/protocol.ts`    | 消息格式、超时、版本号                         |
| `src/mock-wallet.ts` | 本地假钱包 `MockWallet`                        |
| `src/http-wallet.ts` | 钱包 API v1 客户端 `HttpWallet`                |
