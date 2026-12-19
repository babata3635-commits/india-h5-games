"use client";
// 服务端钱包（sun-api）。设置了 NEXT_PUBLIC_SUN_API 就启用：
// 余额、Key 兑换、扣费、流水全部走服务端，浏览器里只留一份"用来显示"的缓存，
// 前端不再自己加减余额。接口见 docs/contracts/wallet-api.md。
//
// 这个文件不能 import lib/store.ts（store 要 import 它）。
import { HttpWallet, WalletError, type WalletErrorCode } from "@khelo/sun-sdk";

export const SUN_API = (process.env.NEXT_PUBLIC_SUN_API ?? "").replace(/\/$/, "");
/** true：钱包走服务端；false：沿用浏览器本地钱包（仅供本地开发，没有后端时用） */
export const SERVER_WALLET = SUN_API !== "";

const DEVICE = "k24_device_id"; // 游客账号的"密码"：只发给 sun-api，不进 URL，不传给游戏 iframe
const TOKEN = "k24_sun_token";
const CACHE = "k24_sun_balance_cache"; // 只用于刷新页面时先显示上次的数字

export type ServerTx = { id: string; type: "redeem" | "spend" | "adjust" | "bonus" | "purchase" | "bet" | "win"; sun: number; note: string; at: number };

const ls = {
  get(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key: string, value: string) {
    try { localStorage.setItem(key, value); } catch { /* 无痕模式等：不存 */ }
  },
};

function deviceId(): string {
  let id = ls.get(DEVICE);
  if (!id) {
    id = crypto.randomUUID();
    ls.set(DEVICE, id);
  }
  return id;
}

let wallet: HttpWallet | null = null;
export function getHttpWallet(): HttpWallet {
  return (wallet ??= new HttpWallet({
    baseUrl: SUN_API,
    deviceId: deviceId(),
    tokenStore: { get: () => ls.get(TOKEN), set: (t) => ls.set(TOKEN, t) },
  }));
}

let balance: number | null = null;
let stars = 0;
let ledger: ServerTx[] = [];

function emit() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("k24:store"));
  window.dispatchEvent(new CustomEvent("sun:balance"));
}

/** 上次从服务端拿到的余额（只用于显示）。 */
export function serverBalance(): number {
  if (balance === null && typeof window !== "undefined") balance = Number(ls.get(CACHE) || 0) || 0;
  return balance ?? 0;
}
export function serverStars(): number { return stars; }
export function serverLedger(): ServerTx[] { return ledger; }

/** 服务端返回了新余额（兑换、扣费之后）时调用。 */
export function setServerBalance(next: number) {
  if (next === balance) return;
  balance = next;
  ls.set(CACHE, String(next));
  emit();
}

let inflight: Promise<void> | null = null;
/** 从服务端刷新余额和 Stars。失败时保留旧数字。 */
export function refreshWallet(): Promise<void> {
  if (!SERVER_WALLET) return Promise.resolve();
  inflight ??= getHttpWallet()
    .getWallet()
    .then((w) => { stars = w.stars; setServerBalance(w.balance); })
    .catch((e) => console.warn("[khelo24] wallet refresh failed", e))
    .finally(() => { inflight = null; });
  return inflight;
}

const LEDGER_NOTE: Record<ServerTx["type"], string> = { redeem: "Game Key", spend: "Game item", adjust: "Adjustment", bonus: "Bonus", purchase: "Recharge", bet: "Game play", win: "Game reward" };

/** 从服务端拉最近的流水（个人中心用）。 */
export async function refreshLedger(): Promise<void> {
  if (!SERVER_WALLET) return;
  try {
    const w = getHttpWallet();
    await w.getWallet(); // 确保已登录、token 有效（401 会自动重登）
    const res = await fetch(`${SUN_API}/v1/wallet/ledger?limit=50`, { headers: { authorization: `Bearer ${ls.get(TOKEN) ?? ""}` } });
    if (!res.ok) return;
    const data = (await res.json()) as { items?: Array<{ id: number; type: ServerTx["type"]; amount: number; gameId: string | null; item: string | null; note: string | null; createdAt: number }> };
    ledger = (data.items ?? []).map((it) => ({
      id: `L${it.id}`,
      type: it.type,
      sun: it.amount,
      note:
        it.type === "spend" && it.gameId ? `${it.gameId}: ${it.item ?? "item"}`
        : (it.type === "bet" || it.type === "win") && it.gameId ? `${it.gameId}: ${LEDGER_NOTE[it.type]}`
        : it.type === "purchase" ? LEDGER_NOTE.purchase
        : it.note || LEDGER_NOTE[it.type] || it.type,
      at: it.createdAt,
    }));
    emit();
  } catch (e) {
    console.warn("[khelo24] ledger refresh failed", e);
  }
}

/** 带登录 token 调 sun-api（钱包 SDK 没覆盖的接口用，例如充值）。token 过期会自动重登一次。 */
export async function sunApi<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const w = getHttpWallet();
  for (let attempt = 0; ; attempt++) {
    if (!ls.get(TOKEN) || attempt > 0) await w.login();
    const res = await fetch(`${SUN_API}/v1${path}`, {
      method,
      headers: { authorization: `Bearer ${ls.get(TOKEN) ?? ""}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 401 && attempt === 0) continue;
    const data = (await res.json().catch(() => ({}))) as T & { error?: string; message?: string };
    if (!res.ok) throw new WalletError("UNKNOWN", data.error ?? String(res.status));
    return data;
  }
}

export type ServerRedeem = { ok: true; amount: number } | { ok: false; code: WalletErrorCode };
export async function serverRedeem(code: string): Promise<ServerRedeem> {
  try {
    const r = await getHttpWallet().redeem(code.trim());
    setServerBalance(r.balance);
    return { ok: true, amount: r.credited };
  } catch (e) {
    return { ok: false, code: e instanceof WalletError ? e.code : "UNKNOWN" };
  }
}
