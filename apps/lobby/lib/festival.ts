"use client";
// 节日活动·砸金蛋（docs/contracts/festival.md）。后台「节日活动」开着时首页 logo 旁出现入口，关着时什么都不显示。
// 结果由 sun-api 决定并直接发进钱包，这里只调接口、同步页头余额。
import { useEffect, useState } from "react";
import { usePromo } from "@/lib/promo";
import { SERVER_WALLET, currentToken, publishWallet, refreshWallet, setServerBalance, sunApi } from "@/lib/server-wallet";
import { deviceDigest } from "@/lib/tasks";

export type FestivalPrize = { id: string; nameEn: string; nameHi: string; kind: "sun" | "item" | "digital"; amount: number; pct?: number; big: boolean; /** 兑奖链接：只在砸中时由服务端带回来 */ claimUrl?: string };
export type FestivalState =
  | { active: false; phase?: string; /** 等填地址的实物奖 */ pendingClaims?: number; /** 还没完结（或刚发货）的实物奖，>0 时活动关了入口也留着 */ openClaims?: number }
  | {
      active: true; test?: boolean; eventId: string; titleEn: string; titleHi: string; endAt: number | null; serverNow: number;
      registered: boolean; allowed: boolean; hammers: number; drawn: number; perDay: number; playsPerHammer: number; /** 当天第 1 局先给 1 把 */ firstPlayHammer?: boolean; /** 每天靠玩游戏、看视频各最多几把（0 = 不限）；一局至少几秒才算 */ playHammersPerDay?: number; videoHammersPerDay?: number; minPlaySec?: number; /** 转发一次给几把；今天转过没有；现在转发还能不能多拿 */ shareHammers?: number; shared?: boolean; canShare?: boolean; playsToNext: number; /** 旧服务端没有这两项 */ videosPerHammer?: number; videosToNext?: number; nextAt: number;
      pendingClaims?: number; openClaims?: number;
      prizes: FestivalPrize[];
      /** 未砸中展示奖品：砸开后其余五个蛋里显示的东西（后台填；空或旧服务端没有时用奖池里别的奖） */
      showcase?: { kind: "sun" | "gift"; nameEn: string; nameHi: string; amount: number }[];
    };
export type DrawResult =
  | { ok: true; prize: FestivalPrize; /** 中了实物时的领奖记录 */ claimId?: string | null; balance: number; hammers: number; drawn: number; perDay: number }
  | { ok: false; reason: "sign_up" | "no_hammer" | "limit" | "device" | "busy" };

export type ClaimAddress = { name: string; phone: string; line1: string; line2: string; city: string; state: string; pin: string };
/** kind = digital（会员、话费等线上奖品）时只填充值账号：name 是账号，line1 是玩家备注 */
export type FestivalClaim = Partial<ClaimAddress> & {
  id: string; kind?: "item" | "digital" | null; prizeEn: string; prizeHi: string; status: "pending" | "submitted" | "shipped" | "rejected";
  tracking?: string | null; note?: string | null; at: number; /** 后台给这个奖配的兑奖链接 */ claimUrl?: string;
};

const EVT = "k24:festival";
let cache: FestivalState | null = null;
let cacheToken: string | null = null;
let fetchedAt = 0;
let inflight: Promise<FestivalState | null> | null = null;

function set(next: FestivalState) {
  cache = next;
  cacheToken = currentToken();
  fetchedAt = Date.now();
  window.dispatchEvent(new CustomEvent(EVT, { detail: next }));
}

/** 拉一次我的活动状态。出错返回 null（入口照旧，不弹错）。 */
export function refreshFestival(): Promise<FestivalState | null> {
  if (!SERVER_WALLET || !currentToken()) return Promise.resolve(null);
  inflight ??= (async () => {
    try {
      const dev = await deviceDigest();
      const s = await sunApi<FestivalState>("GET", `/festival${dev ? `?dev=${dev}` : ""}`);
      set(s);
      return s;
    } catch (e) {
      console.warn("[sunqq] festival refresh failed", e);
      return null;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export async function drawFestival(): Promise<DrawResult> {
  const r = await sunApi<DrawResult>("POST", "/festival/draw", {});
  if (r.ok) {
    setServerBalance(r.balance);
    publishWallet({ balance: r.balance });
    if (cache?.active) {
      const won = r.claimId ? 1 : 0;
      set({ ...cache, hammers: r.hammers, drawn: r.drawn, pendingClaims: (cache.pendingClaims ?? 0) + won, openClaims: (cache.openClaims ?? 0) + won });
    }
    void refreshWallet();
  }
  return r;
}

/** 告诉服务端我点了转发：今天第一次会多给几把锤子。失败不打扰玩家。 */
export async function shareFestival(): Promise<FestivalState | null> {
  if (!SERVER_WALLET || !currentToken() || !cache?.active || !cache.canShare) return null;
  try {
    const s = await sunApi<FestivalState>("POST", "/festival/share", {});
    set(s);
    return s;
  } catch (e) {
    console.warn("[sunqq] festival share failed", e);
    return null;
  }
}

/** 我中过的实物奖（活动结束后也能看）。 */
export async function fetchClaims(): Promise<FestivalClaim[]> {
  return (await sunApi<{ items: FestivalClaim[] }>("GET", "/festival/claims")).items;
}

/** 填或改收货信息。发货、拒绝之后服务端不让再改（ok:false）。 */
export async function submitAddress(id: string, a: ClaimAddress | { account: string; remark: string }): Promise<{ ok: boolean; status: string }> {
  const r = await sunApi<{ ok: boolean; status: string }>("POST", `/festival/claims/${encodeURIComponent(id)}/address`, a);
  void refreshFestival();
  return r;
}

/** 我的活动状态（没登录、没开活动时为 null）。stale 秒内不重复拉。 */
export function useFestivalState(staleSec = 20): FestivalState | null {
  const [s, setS] = useState<FestivalState | null>(cache);
  useEffect(() => {
    const on = (e: Event) => setS((e as CustomEvent<FestivalState>).detail);
    const onWallet = () => { if (currentToken() !== cacheToken) void refreshFestival(); };
    window.addEventListener(EVT, on);
    window.addEventListener("sun:wallet", onWallet);
    if (!cache || currentToken() !== cacheToken || Date.now() - fetchedAt > staleSec * 1000) void refreshFestival();
    return () => { window.removeEventListener(EVT, on); window.removeEventListener("sun:wallet", onWallet); };
  }, [staleSec]);
  return s;
}

/**
 * 首页入口要不要显示、显示什么。活动开着：所有人都看得到（没登录也看得到，点开提示注册）。
 * 活动关着但后台填了测试账号：登录的人去问一下，只有测试账号拿到 active。
 * 活动结束了但我还有没完结的实物奖：入口留着，点开只有「我的奖品」。
 */
export function useFestivalEntry(): { show: false } | { show: true; titleEn: string; titleHi: string; hammers: number; claims: number; /** 只剩「我的奖品」：名字由界面按语言写 */ onlyClaims?: boolean } {
  const flag = usePromo()?.festival;
  const need = SERVER_WALLET && !!flag && (flag.active || !!flag.testers);
  const [s, setS] = useState<FestivalState | null>(cache);
  useEffect(() => {
    if (!need) return;
    const on = (e: Event) => setS((e as CustomEvent<FestivalState>).detail);
    const onWallet = () => { if (currentToken() !== cacheToken) void refreshFestival(); };
    // 看完一条视频（任务列表更新）后锤子可能多了一把
    const onTasks = () => { if (Date.now() - fetchedAt > 3000) void refreshFestival(); };
    window.addEventListener(EVT, on);
    window.addEventListener("sun:wallet", onWallet);
    window.addEventListener("k24:tasks", onTasks);
    // 玩完一局后锤子可能多了一把：马上问一次，游戏页上的金蛋红点才会立刻亮
    const onPlayEnd = () => void refreshFestival();
    window.addEventListener("k24:play-end", onPlayEnd);
    if (!cache || currentToken() !== cacheToken || Date.now() - fetchedAt > 20_000) void refreshFestival();
    return () => { window.removeEventListener(EVT, on); window.removeEventListener("sun:wallet", onWallet); window.removeEventListener("k24:tasks", onTasks); window.removeEventListener("k24:play-end", onPlayEnd); };
  }, [need]);
  if (!need) return { show: false };
  if (s?.active) return { show: true, titleEn: s.titleEn, titleHi: s.titleHi, hammers: s.hammers, claims: s.pendingClaims ?? 0 };
  if (flag.active) return { show: true, titleEn: flag.titleEn ?? "", titleHi: flag.titleHi ?? "", hammers: 0, claims: 0 };
  if (s && (s.openClaims ?? 0) > 0) return { show: true, titleEn: "", titleHi: "", hammers: 0, claims: s.pendingClaims ?? 0, onlyClaims: true };
  return { show: false };
}
