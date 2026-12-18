"use client";
// 充值（服务端钱包模式）。接口见 docs/contracts/wallet-api.md 的「充值支付」一节。
// 前端只传档位 id 和支付方式；金额、Sun 数量都由 sun-api 决定。
// 付款后跳回 /recharge?order=…&pay=return，这里轮询订单状态：只有服务端确认收到钱才会显示到账。
import { refreshLedger, refreshWallet, sunApi } from "./server-wallet";

export type PayMethodId = "upi" | "card" | "google_pay" | "apple_pay" | "paypal" | "crypto" | "test";
export type PayMethod = { id: PayMethodId; currency: "INR" | "USD"; minMinor: number; available: boolean };
export type PayPackage = { id: string; inr: number; usd: number; sun: number; bonus: number; firstOnly: boolean; best: boolean; available: boolean };
export type PayCatalog = { testMode: boolean; methods: PayMethod[]; packages: PayPackage[] };
export type PayOrder = { orderId: string; status: "created" | "paid" | "failed" | "expired" | "refunded"; sun: number; amount: number; currency: string; checkoutUrl: string | null; balance?: number };

export const METHOD_INFO: Record<PayMethodId, { label: string; hint: string; icon: string }> = {
  upi: { label: "UPI", hint: "Google Pay · PhonePe · Paytm · BHIM", icon: "⚡" },
  card: { label: "Credit / Debit card", hint: "Visa · Mastercard and more", icon: "💳" },
  google_pay: { label: "Google Pay", hint: "Cards saved in Google Pay", icon: "🟢" },
  apple_pay: { label: "Apple Pay", hint: "iPhone · iPad · Mac (Safari)", icon: "" },
  paypal: { label: "PayPal", hint: "Charged in USD", icon: "🅿️" },
  crypto: { label: "Crypto", hint: "USDT · USDC · BTC · ETH and more (USD price)", icon: "🪙" },
  test: { label: "Test payment", hint: "Sandbox only · no real money", icon: "🧪" },
};

/** Apple Pay 只在苹果设备的 Safari 里能用，其他设备不显示这个选项。 */
export function canShowMethod(id: PayMethodId): boolean {
  if (id !== "apple_pay" || typeof navigator === "undefined") return true;
  return /iPhone|iPad|Macintosh/.test(navigator.userAgent) && "ApplePaySession" in window;
}

export const getCatalog = () => sunApi<PayCatalog>("GET", "/pay/packages");

export function createOrder(packageId: string, method: PayMethodId) {
  const clientOrderId = `pay-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 12)}`;
  return sunApi<PayOrder>("POST", "/pay/orders", { packageId, method, clientOrderId });
}

export const getOrder = (orderId: string) => sunApi<PayOrder>("GET", `/pay/orders/${encodeURIComponent(orderId)}`);

/** 等订单到账：最多等 timeoutMs。UPI、数字货币有时要几分钟，超时不代表失败。 */
export async function waitForOrder(orderId: string, timeoutMs = 90_000, onTick?: (o: PayOrder) => void): Promise<PayOrder> {
  const start = Date.now();
  let delay = 1500;
  for (;;) {
    const o = await getOrder(orderId);
    onTick?.(o);
    if (o.status !== "created" || Date.now() - start > timeoutMs) {
      if (o.status === "paid") await Promise.all([refreshWallet(), refreshLedger()]);
      return o;
    }
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(delay * 1.5, 6000);
  }
}
