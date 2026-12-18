"use client";
// 阳光 SDK 用的钱包后端。
//
// 现在：StoreWallet 把 SDK 的 WalletBackend 接口接到本地账户（lib/store.ts）上。
// 价格由大厅这边的价格表决定，游戏只报道具名，不能自己报价。
// 以后：sun-api 上线后设置 NEXT_PUBLIC_SUN_API，这里改为返回 HttpWallet，
// 同时把 lib/store.ts 里的余额读写换成服务端（架构组）。在那之前余额仍在浏览器本地，
// 用户可以自己改，不能用于真实结算。
import {
  DEFAULT_PRICES,
  WalletError,
  findPrice,
  type PriceItem,
  type SpendRequest,
  type SpendResult,
  type WalletBackend,
} from "@khelo/sun-sdk";
import { addSun, getBalance, getUser, redeemKey, signIn } from "@/lib/store";

const ORDERS = "k24_sdk_orders";
const ITEM_NOTE: Record<string, string> = {
  revive: "Revive",
  skip_level: "Skip level",
  extra_moves: "Extra moves",
  hint: "Hint",
  reroll: "Re-roll",
  shield: "Start shield",
};

function rid(prefix: string) {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function loadOrders(): Record<string, SpendResult> {
  try {
    return JSON.parse(sessionStorage.getItem(ORDERS) || "{}") as Record<string, SpendResult>;
  } catch {
    return {};
  }
}

export class StoreWallet implements WalletBackend {
  constructor(private prices: PriceItem[] = DEFAULT_PRICES) {}

  /** 没登录就自动用游客账号登录，这样进游戏就有钱包。 */
  async login() {
    const user = getUser() ?? signIn("guest", "").user;
    return { userId: user.uid };
  }

  async getWallet() {
    return { balance: getBalance(), stars: 0 };
  }

  async redeem(code: string) {
    const res = redeemKey(code);
    if (!res.ok || !res.amount) throw new WalletError(/already/.test(res.reason ?? "") ? "KEY_USED" : "KEY_INVALID");
    return { credited: res.amount, balance: getBalance() };
  }

  async getPrices(_gameId: string) {
    return this.prices.map((p) => ({ ...p }));
  }

  async spend(req: SpendRequest): Promise<SpendResult> {
    const orders = loadOrders();
    const done = orders[req.clientOrderId];
    if (done) return { ...done, balance: getBalance() };

    const price = findPrice(this.prices, req.item, req.level);
    if (price === undefined) throw new WalletError("UNKNOWN", `no price for ${req.item}`);
    if (getBalance() < price) throw new WalletError("INSUFFICIENT");

    const balance = addSun(-price, {
      type: "item",
      note: `${req.gameId}: ${ITEM_NOTE[req.item] ?? req.item}${req.level !== undefined ? ` (level ${req.level})` : ""}`,
    });
    const result: SpendResult = { orderId: rid("ord-"), ticket: rid("local-ticket-"), balance };
    orders[req.clientOrderId] = result;
    try {
      sessionStorage.setItem(ORDERS, JSON.stringify(orders));
    } catch {
      /* 存不下就不做幂等记录 */
    }
    return result;
  }

  async startSession(_gameId: string) {
    return { sessionId: rid("sess-") };
  }

  async endSession(_req: { sessionId: string; score: number; level: number; tickets: string[] }) {
    return { ok: true };
  }
}

let backend: WalletBackend | null = null;
export function getWalletBackend(): WalletBackend {
  return (backend ??= new StoreWallet());
}
