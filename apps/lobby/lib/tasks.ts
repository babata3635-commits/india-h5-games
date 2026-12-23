"use client";
// 任务大厅（改版第 4–6 条）：每日登录、看视频、邀请好友、注册。接口见 docs/contracts/tasks.md。
// 奖励都由 sun-api 发进钱包，这里只调接口、同步页头余额。
import { useEffect, useState } from "react";
import { SERVER_WALLET, currentToken, getHttpWallet, publishWallet, refreshWallet, setServerBalance, sunApi } from "@/lib/server-wallet";

export type InviteFriend = { name: string | null; status: "pending" | "ready" | "paid" | "rejected"; registered: boolean; plays: number; at: number };
export type VideoGoal = { count: number; reward: number; claimed: boolean; ready: boolean };
export type TaskList = {
  registered: boolean;
  /** 现在能领的任务数（入口红点） */
  claimable: number;
  daily: { amount: number; enabled: boolean; claimable: boolean; nextAt: number };
  /** longReward / shortReward：看长视频（≥ minSec 秒）/ 短视频各给多少，没有这类视频时为 null。goals：当天累计达标奖 */
  video: { enabled: boolean; longReward: number | null; shortReward: number | null; minSec: number; perDay: number; done: number; goals: VideoGoal[]; allowed: boolean; nextAt: number };
  invite: { enabled: boolean; reward: number; perDay: number; minPlays: number; code: string | null; ready: number; todayLeft: number; pending: number; paid: number; friends: InviteFriend[] };
  register: { amount: number; done: boolean };
};
export type TaskVideo = { id: string; url: string; poster: string; title: string; link: string };
export type VideoStart = { watchId: string; video: TaskVideo; minSec: number; claimAt: number; reward: number; done: number; perDay: number };
type Grant = { granted: boolean; amount?: number; balance?: number; reason?: string; waitMs?: number; /** 看视频：今天看满几次 */ done?: number };

const EVT = "k24:tasks";
let cache: TaskList | null = null;
/** cache 是哪个账号的（登录、登出后要重新拉） */
let cacheToken: string | null = null;

/** 设备摘要（防刷用：邀请双方是不是同一台设备）。只发摘要，不发游客账号的设备 ID 原文。 */
export async function deviceDigest(): Promise<string | undefined> {
  try {
    const id = localStorage.getItem("k24_device_id");
    if (!id || !crypto.subtle) return undefined;
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`k24dev|${id}`));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return undefined;
  }
}

function set(next: TaskList) {
  cache = next;
  cacheToken = currentToken();
  window.dispatchEvent(new CustomEvent(EVT, { detail: next }));
}

let inflight: Promise<TaskList | null> | null = null;
export function refreshTasks(): Promise<TaskList | null> {
  if (!SERVER_WALLET) return Promise.resolve(null);
  inflight ??= (async () => {
    try {
      const dev = await deviceDigest();
      const t = await sunApi<TaskList>("GET", `/tasks${dev ? `?dev=${dev}` : ""}`);
      set(t);
      return t;
    } catch (e) {
      console.warn("[sunqq] tasks refresh failed", e);
      return cache;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** 任务列表（打开页面拉一次，领完奖励自动更新） */
export function useTasks(): TaskList | null {
  const [t, setT] = useState<TaskList | null>(cache);
  useEffect(() => {
    const on = (e: Event) => setT((e as CustomEvent<TaskList>).detail);
    // 换了账号（注册、登录、登出）后钱包会重新拉一次，任务跟着更新
    const onWallet = () => { if (cache && currentToken() !== cacheToken) void refreshTasks(); };
    window.addEventListener(EVT, on);
    window.addEventListener("sun:wallet", onWallet);
    if (!cache) void refreshTasks();
    return () => { window.removeEventListener(EVT, on); window.removeEventListener("sun:wallet", onWallet); };
  }, []);
  return t;
}

function gotBalance(r: Grant) {
  if (typeof r.balance === "number") {
    setServerBalance(r.balance);
    publishWallet({ balance: r.balance });
  }
}

export async function claimDailyTask(): Promise<Grant> {
  const r = await sunApi<Grant & { nextAt: number }>("POST", "/tasks/daily/claim", {});
  gotBalance(r);
  void refreshWallet();
  void refreshTasks();
  return r;
}

/** 这次打开页面后放不出来的视频（文件失效、被拦截插件挡住），再挑片时跳过 */
const failedVideos = new Set<string>();
const requestVideo = () => sunApi<VideoStart>("POST", "/tasks/video/start", { skip: [...failedVideos] });

export async function startVideo(): Promise<VideoStart> {
  try {
    return await requestVideo();
  } catch (e) {
    if (!failedVideos.size) throw e;
    // 可能是全都放不出来过：清掉记录，从头再试一轮
    failedVideos.clear();
    return requestVideo();
  }
}

/** failedId 放不出来，换一条；没有别的可换（或断网）时抛错 */
export function nextVideo(failedId: string): Promise<VideoStart> {
  failedVideos.add(failedId);
  return requestVideo();
}

export async function claimVideo(watchId: string): Promise<Grant> {
  const r = await sunApi<Grant>("POST", "/tasks/video/claim", { watchId });
  gotBalance(r);
  void refreshTasks();
  return r;
}

/** 领当天累计看满 count 次的达标奖 */
export async function claimVideoGoal(count: number): Promise<Grant> {
  const r = await sunApi<Grant>("POST", "/tasks/video/goal", { count });
  gotBalance(r);
  void refreshTasks();
  return r;
}

export async function claimInvites(): Promise<{ granted: number; amount: number; rejected: number; waiting: number; balance?: number }> {
  const r = await sunApi<{ granted: number; amount: number; rejected: number; waiting: number; balance?: number }>("POST", "/tasks/invite/claim", {});
  if (typeof r.balance === "number") gotBalance({ granted: true, balance: r.balance });
  void refreshTasks();
  return r;
}

export function inviteUrl(origin: string, code: string) {
  const u = new URL("/", origin);
  u.searchParams.set("inv", code);
  u.searchParams.set("utm_source", "invite");
  u.searchParams.set("utm_medium", "friend");
  return u.toString();
}

// ---------- 被邀请人：落地时记下邀请码，登录游客后绑定 ----------

const INV = "k24_invite_code";
const INV_DONE = "k24_invite_done";

/** 打开页面时调：网址带 ?inv=<8 位玩家 ID> 就记下来，然后尝试绑定（游客也能先绑，注册后才算数）。 */
export async function captureInvite(): Promise<void> {
  if (!SERVER_WALLET || typeof window === "undefined") return;
  try {
    const q = new URLSearchParams(window.location.search).get("inv");
    if (q && /^[1-9]\d{7}$/.test(q) && !localStorage.getItem(INV_DONE)) localStorage.setItem(INV, q);
    const code = localStorage.getItem(INV);
    if (!code) return;
    await getHttpWallet().getWallet(); // 确保已有游客账号
    const r = await sunApi<{ bound: boolean; reason?: string }>("POST", "/tasks/invite/bind", { code, dev: await deviceDigest() });
    // 绑上了，或者以后也绑不上（自己、老账号、已绑过）：都不再试
    if (r.bound || r.reason !== "disabled") {
      localStorage.removeItem(INV);
      localStorage.setItem(INV_DONE, "1");
    }
  } catch {
    /* 网络错误：下次打开页面再试 */
  }
}
