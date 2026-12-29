"use client";
// 服务端钱包（sun-api）。设置了 NEXT_PUBLIC_SUN_API 就启用：
// 余额、Key 兑换、扣费、流水全部走服务端，浏览器里只留一份"用来显示"的缓存，
// 前端不再自己加减余额。接口见 docs/contracts/wallet-api.md。
//
// 这个文件不能 import lib/store.ts（store 要 import 它）。
import { HttpWallet, WalletError, type WalletErrorCode, type WalletInfo } from "@khelo/sun-sdk";
import { takeEarlyBoot } from "@/lib/early-boot";

export const SUN_API = (process.env.NEXT_PUBLIC_SUN_API ?? "").replace(/\/$/, "");
/** true：钱包走服务端；false：沿用浏览器本地钱包（仅供本地开发，没有后端时用） */
export const SERVER_WALLET = SUN_API !== "";

const DEVICE = "k24_device_id"; // 游客账号的"密码"：只发给 sun-api，不进 URL，不传给游戏 iframe
const TOKEN = "k24_sun_token";
const CACHE = "k24_sun_balance_cache"; // 只用于刷新页面时先显示上次的数字

export type ServerTxType = "redeem" | "spend" | "adjust" | "bonus" | "purchase" | "bet" | "win" | "transfer_out" | "transfer_in";
export type ServerTx = { id: string; type: ServerTxType; sun: number; note: string; at: number; ref?: string };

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

/** 当前 token 是注册账号（v2，可吊销）还是游客（v1）。 */
export function hasAccountToken(): boolean {
  return (ls.get(TOKEN) ?? "").startsWith("v2.");
}
export function currentToken(): string | null { return ls.get(TOKEN); }

/** 注册账号的 token 被服务端拒绝（登出、注销、在别处被吊销）时广播，lib/account.ts 据此回到游客状态。 */
export const ACCOUNT_LOST = "k24:account-lost";

let wallet: HttpWallet | null = null;
export function getHttpWallet(): HttpWallet {
  return (wallet ??= new HttpWallet({
    baseUrl: SUN_API,
    deviceId: deviceId(),
    tokenStore: { get: () => ls.get(TOKEN), set: (t) => ls.set(TOKEN, t) },
    // 游戏页 HTML 里的抢跑脚本已经把登录、余额、价格这些请求发出去了（lib/early-boot.ts）：直接用它们的结果
    early: takeEarlyBoot(),
    onUnauthorized: (t) => {
      try { localStorage.removeItem(TOKEN); } catch { /* ignore */ }
      if (t?.startsWith("v2.") && typeof window !== "undefined") window.dispatchEvent(new CustomEvent(ACCOUNT_LOST));
    },
  }));
}

/** 换成注册账号的 token；传 null 回到游客（下次请求时自动游客登录）。 */
export function setSessionToken(token: string | null) {
  if (token) ls.set(TOKEN, token);
  else { try { localStorage.removeItem(TOKEN); } catch { /* ignore */ } }
  getHttpWallet().setToken(token);
  snapshot = null; // 换了账号：旧账号的桶、军衔不能留着
  ledger = [];
  stars = 0;
}

let balance: number | null = null;
let stars = 0;
let ledger: ServerTx[] = [];
let vip: NonNullable<WalletInfo["vip"]> | null = null;
const VIP_CACHE = "k24_sun_vip_cache";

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
/** 服务端算的 VIP 状态（按累计消耗）；还没拉到时用上次缓存。 */
export function serverVip(): NonNullable<WalletInfo["vip"]> | null {
  if (vip === null && typeof window !== "undefined") {
    try { vip = JSON.parse(ls.get(VIP_CACHE) || "null"); } catch { vip = null; }
  }
  return vip;
}
function setServerVip(next: WalletInfo["vip"]) {
  if (!next) return;
  const changed = JSON.stringify(next) !== JSON.stringify(vip);
  vip = next;
  if (changed) { ls.set(VIP_CACHE, JSON.stringify(next)); emit(); }
}
export function serverLedger(): ServerTx[] { return ledger; }

/** 服务端返回了新余额（兑换、扣费之后）时调用。 */
export function setServerBalance(next: number) {
  if (next === balance) return;
  const spent = balance !== null && next < balance;
  balance = next;
  ls.set(CACHE, String(next));
  emit();
  // 花了 Sun 之后 VIP 等级可能变了：稍等合并几笔扣费，再拉一次钱包（带 vip），头像和等级图标随之更新
  if (spent) scheduleVipRefresh();
}

let vipTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleVipRefresh() {
  if (typeof window === "undefined") return;
  if (vipTimer) clearTimeout(vipTimer);
  vipTimer = setTimeout(() => { vipTimer = null; void refreshWallet(); }, 1500);
}

// ---------- 经营核心 v2：钱包快照（阳光桶、开局费、每日登录、军衔），见 docs/contracts/economy-v2.md ----------

let snapshot: WalletInfo | null = null;
/** 快照是在本机什么时候收到的（配合 bucket.perMin 自己走秒，不用每秒问服务器） */
let snapshotAt = 0;

/** 最近一次从服务端拿到的钱包（含 bucket / play / daily / vip）；还没拿到是 null。 */
export function getWalletSnapshot(): WalletInfo | null { return snapshot; }

/**
 * 服务端返回了新的钱包数据（整份或一部分）时调用：合并进快照，广播 window 事件 "sun:wallet"
 * （detail = 最新整份快照）。首页顶栏的阳光桶等界面只听这个事件。
 */
export function publishWallet(patch: Partial<WalletInfo>) {
  if (!snapshot && patch.balance === undefined) return; // 还没有整份数据时，零碎的更新先不发
  snapshot = { ...(snapshot ?? { balance: 0, stars: 0 }), ...patch } as WalletInfo;
  if (patch.bucket || !snapshotAt) snapshotAt = Date.now();
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("sun:wallet", { detail: snapshot }));
}

/** 阳光桶现在有多少（按收到快照后过去的时间推算，封顶在上限）。没有桶数据返回 null。 */
export function bucketNow(w: WalletInfo | null = snapshot, now = Date.now()): number | null {
  const b = w?.bucket;
  if (!b) return null;
  const since = w === snapshot ? snapshotAt : now;
  return Math.max(0, Math.min(b.cap, b.amount + Math.floor(((now - since) * b.perMin) / 60_000)));
}

/** 领每日登录奖励（只有注册账号能领）。返回领到的数额，没领到返回 0。 */
export async function claimDaily(): Promise<number> {
  if (!SERVER_WALLET) return 0;
  try {
    const r = await getHttpWallet().claimDaily();
    if (!r.granted || !r.amount) return 0;
    if (typeof r.balance === "number") setServerBalance(r.balance);
    publishWallet({ ...(typeof r.balance === "number" ? { balance: r.balance } : {}), daily: { amount: r.amount, claimable: false, nextAt: r.nextAt } });
    return r.amount;
  } catch (e) {
    console.warn("[khelo24] daily claim failed", e);
    return 0;
  }
}

let inflight: Promise<void> | null = null;
/** 从服务端刷新余额和 Stars。失败时保留旧数字。 */
export function refreshWallet(): Promise<void> {
  if (!SERVER_WALLET) return Promise.resolve();
  inflight ??= getHttpWallet()
    .getWallet()
    .then((w) => { stars = w.stars; setServerVip(w.vip); setServerBalance(w.balance); publishWallet(w); })
    .catch((e) => console.warn("[khelo24] wallet refresh failed", e))
    .finally(() => { inflight = null; });
  return inflight;
}

export const LEDGER_NOTE: Record<ServerTxType, string> = { redeem: "Game Key", spend: "Game item", adjust: "Adjustment", bonus: "Bonus", purchase: "Recharge", bet: "Game play", win: "Game reward", transfer_out: "Gift to friend", transfer_in: "Gift from friend" };

export type LedgerRow = { id: number; type: ServerTxType; amount: number; balanceAfter: number; ref: string; gameId: string | null; item: string | null; note: string | null; createdAt: number };
export function toServerTx(it: LedgerRow): ServerTx {
  let note = it.note || LEDGER_NOTE[it.type] || it.type;
  if (it.type === "spend" && it.gameId) note = `${it.gameId}: ${it.item ?? "item"}`;
  else if ((it.type === "bet" || it.type === "win") && it.gameId) note = `${it.gameId}: ${LEDGER_NOTE[it.type]}`;
  if (it.type === "adjust" && it.ref.startsWith("merge-in:")) note = "Guest Sun moved to account";
  // 好友互转：服务端 note 是对方好友码 → "Gift to ABCD-2345"
  if ((it.type === "transfer_out" || it.type === "transfer_in") && it.note && /^[2-9A-HJKMNP-Z]{8}$/.test(it.note))
    note = `${LEDGER_NOTE[it.type]} ${it.note.slice(0, 4)}-${it.note.slice(4)}`;
  return { id: `L${it.id}`, type: it.type, sun: it.amount, note, at: it.createdAt, ref: it.ref };
}

/** 从服务端拉最近的流水（个人中心用）。 */
export async function refreshLedger(): Promise<void> {
  if (!SERVER_WALLET) return;
  try {
    const w = getHttpWallet();
    await w.getWallet(); // 确保已登录、token 有效（401 会自动重登）
    const res = await fetch(`${SUN_API}/v1/wallet/ledger?limit=50`, { headers: { authorization: `Bearer ${ls.get(TOKEN) ?? ""}` } });
    if (!res.ok) return;
    const data = (await res.json()) as { items?: LedgerRow[] };
    ledger = (data.items ?? []).map(toServerTx);
    emit();
  } catch (e) {
    console.warn("[khelo24] ledger refresh failed", e);
  }
}

/** 带登录 token 调 sun-api（钱包 SDK 没覆盖的接口用，例如充值）。登录、token 失效的处理都交给 HttpWallet。 */
export async function sunApi<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const w = getHttpWallet();
  for (let attempt = 0; ; attempt++) {
    if (!ls.get(TOKEN) || attempt > 0) await w.getWallet();
    // 写请求会改余额：页面打开时抢跑拿到的那份余额不能再用了
    if (method !== "GET") w.dropEarly();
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

export type ServerRedeem = { ok: true; amount: number; vipBonus: number; redemptionId?: string } | { ok: false; code: WalletErrorCode };
export async function serverRedeem(code: string): Promise<ServerRedeem> {
  try {
    const r = await getHttpWallet().redeem(code.trim());
    setServerBalance(r.balance);
    void refreshWallet();
    return { ok: true, amount: r.credited, vipBonus: r.vipBonus ?? 0, redemptionId: r.redemptionId };
  } catch (e) {
    return { ok: false, code: e instanceof WalletError ? e.code : "UNKNOWN" };
  }
}

