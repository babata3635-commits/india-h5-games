# services/sun-api（架构组）

阳光服务：Cloudflare Workers + Hono + D1。钱包账本、Key 生成与核销、扣费、对局记录。

接口见 `docs/contracts/wallet-api.md`。前端通过 `@khelo/sun-sdk` 里的 `HttpWallet` 调用，服务上线前用 `MockWallet` 代替，两者实现同一个 `WalletBackend` 接口（`packages/sun-sdk/src/types.ts`）。
