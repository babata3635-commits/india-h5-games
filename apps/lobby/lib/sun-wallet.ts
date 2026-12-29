"use client";
// 阳光 SDK 用的钱包后端（SunHost 通过它查余额、查价格、扣费）。
//
// - 设置了 NEXT_PUBLIC_SUN_API：ServerWallet，全部走 sun-api（HttpWallet）。
// - 没设置（本地开发）：StoreWallet，接浏览器本地账户（lib/store.ts），价格读 content/economy/prices.json（含分档价）。
// 两种情况下游戏都只报道具名，不能自己报价。
import {
  WalletError,
  findPrice,
  type PriceItem,
  type SpendRequest,
  type SpendResult,
  type EndPlayRequest,
  type StartPlayRequest,
  type WalletBackend,
} from "@khelo/sun-sdk";
import { localPrices } from "@/lib/local-prices";
import { SERVER_WALLET, getHttpWallet, publishWallet, refreshWallet, setServerBalance } from "@/lib/server-wallet";
import { getWalletSnapshot } from "@/lib/server-wallet";
export { bucketNow, getWalletSnapshot } from "@/lib/server-wallet";
import { addSun, getBalance, getUser, redeemKey, signIn } from "@/lib/store";

const ORDERS = "k24_sdk_orders";
const ITEM_NOTE: Record<string, string> = {
  revive: "Revive",
  skip_level: "Skip level",
  extra_moves: "Extra moves",
  hint: "Hint",
  reroll: "Re-roll",
  shield: "Start shield",
  unlock: "Unlock",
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
  /** 不传价格表时按游戏读 content/economy/prices.json（见 lib/local-prices.ts）。 */
  constructor(private prices?: PriceItem[]) {}

  private pricesFor(gameId: string) {
    return this.prices ?? localPrices(gameId);
  }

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

  async getPrices(gameId: string) {
    return this.pricesFor(gameId).map((p) => ({ ...p }));
  }

  async spend(req: SpendRequest): Promise<SpendResult> {
    const orders = loadOrders();
    const done = orders[req.clientOrderId];
    if (done) return { ...done, balance: getBalance() };

    const price = findPrice(this.pricesFor(req.gameId), req.item, req.level);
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

/** 服务端钱包：转给 HttpWallet，并把服务端返回的余额同步到页面上显示。 */
class ServerWallet implements WalletBackend {
  private api = getHttpWallet();

  async login() {
    // 昵称、头像、收藏这些不涉及钱的资料仍在本地，没有就建一个游客资料
    if (!getUser()) signIn("guest", "");
    return this.api.login();
  }
  async getWallet() {
    const w = await this.api.getWallet();
    setServerBalance(w.balance);
    publishWallet(w);
    return w;
  }
  /** 开一局：收开局费（先阳光桶、后钱包）。顶栏的桶和余额跟着更新。 */
  async startPlay(req: StartPlayRequest) {
    const r = await this.api.startPlay(req);
    setServerBalance(r.balance);
    const play = getWalletSnapshot()?.play;
    publishWallet({ balance: r.balance, bucket: r.bucket, ...(play ? { play: { ...play, freeLeft: r.freeLeft } } : {}) });
    if (r.xp.leveledUp) void refreshWallet();
    // 顶栏阳光桶第一次看到开局时冒一句说明（components/SunBucket.tsx）
    try { window.dispatchEvent(new CustomEvent("sun:play-fee", { detail: { fee: r.fee, free: r.free, party: r.party } })); } catch { /* 没有 window */ }
    return r;
  }
  async endPlay(req: EndPlayRequest) {
    const r = await this.api.endPlay(req);
    // 得了经验：军衔进度、桶上限可能变了，重新拉一次钱包
    if (r.xp.earned > 0) void refreshWallet();
    return r;
  }
  async refundPlay(playId: string) {
    const r = await this.api.refundPlay(playId);
    if (r.refunded) {
      setServerBalance(r.balance);
      const play = getWalletSnapshot()?.play;
      publishWallet({ balance: r.balance, bucket: r.bucket, ...(play ? { play: { ...play, freeLeft: r.freeLeft } } : {}) });
    }
    return r;
  }
  async redeem(code: string) {
    const r = await this.api.redeem(code);
    setServerBalance(r.balance);
    return r;
  }
  getPrices(gameId: string) {
    return this.api.getPrices(gameId);
  }
  async spend(req: SpendRequest) {
    const r = await this.api.spend(req);
    setServerBalance(r.balance);
    publishWallet({ balance: r.balance });
    return r;
  }
  startSession(gameId: string) {
    return this.api.startSession(gameId);
  }
  endSession(req: { sessionId: string; score: number; level: number; tickets: string[] }) {
    return this.api.endSession(req);
  }
  /** 看广告换道具：这个游戏开没开、哪些道具走广告（没开返回 null） */
  itemAds(gameId: string) {
    return this.api.itemAds(gameId);
  }
  /** 好友房间入场券（游戏凭它建房、连实时对战） */
  partyTicket() {
    return this.api.partyTicket();
  }
}

let backend: WalletBackend | null = null;
export function getWalletBackend(): WalletBackend {
  return (backend ??= SERVER_WALLET ? new ServerWallet() : new StoreWallet());
}
