"use client";
// 阳光消耗排行榜前八 + 名次奖励（sun-api /v1/leaderboard/spend、/v1/me/rewards，规则见 docs/contracts/leaderboard.md）。
// 榜单是公开接口：不登录也能看；带着注册账号的 token 会多返回自己的名次。
import { currentToken, hasAccountToken, refreshWallet, SUN_API, sunApi } from "./server-wallet";

export type LeaderPeriod = "day" | "week";
export type LeaderEntry = { rank: number; playerId: string | null; name: string | null; avatar: string | null; level: number | null; spent: number; reward: number; isMe: boolean };
export type LeaderBoard = {
  period: LeaderPeriod;
  since: number;
  endsAt: number;
  updatedAt: number;
  rewards: number[];
  top: LeaderEntry[];
  me: { rank: number | null; spent: number } | null;
};
export type LeaderReward = {
  id: string;
  period: LeaderPeriod;
  periodStart: number;
  rank: number;
  spent: number;
  amount: number;
  code: string;
  expiresAt: number;
  createdAt: number;
  status: "ready" | "redeemed" | "expired";
  redeemedAt: number | null;
};

export const LEADER_SIZE = 8;

export async function fetchLeaderboard(period: LeaderPeriod): Promise<LeaderBoard | null> {
  if (!SUN_API) return null;
  const headers: Record<string, string> = {};
  // 只带注册账号的 token（游客没有名次，也不用为了看榜单去游客登录）
  const tok = currentToken();
  if (tok && hasAccountToken()) headers.authorization = `Bearer ${tok}`;
  try {
    const res = await fetch(`${SUN_API}/v1/leaderboard/spend?period=${period}`, { headers });
    if (!res.ok) return null;
    return (await res.json()) as LeaderBoard;
  } catch {
    return null;
  }
}

/** 我的排行榜奖励（只有注册账号会有） */
export async function fetchMyRewards(): Promise<LeaderReward[]> {
  if (!SUN_API || !hasAccountToken()) return [];
  try {
    return (await sunApi<{ rewards: LeaderReward[] }>("GET", "/me/rewards")).rewards;
  } catch {
    return [];
  }
}

/** 一键领取：服务端用这条奖励的专属 Key 兑换。返回到账的 Sun；失败返回 null。 */
export async function claimReward(id: string): Promise<number | null> {
  try {
    const r = await sunApi<{ credited: number; balance: number }>("POST", `/me/rewards/${id}/claim`);
    void refreshWallet();
    return r.credited;
  } catch {
    return null;
  }
}

/** 12,34,567 → "12.3L"，1,23,45,678 → "1.23Cr"（印度计数），10 万以下照常写 */
export function compactSun(n: number): string {
  if (n >= 1e7) return `${+(n / 1e7).toFixed(n >= 1e8 ? 1 : 2)}Cr`;
  if (n >= 1e5) return `${+(n / 1e5).toFixed(n >= 1e6 ? 1 : 2)}L`;
  return n.toLocaleString("en-IN");
}

/** 剩余时间 "5h 12m" / "2d 4h" / "12m" */
export function timeLeft(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${String(mm).padStart(2, "0")}m`;
  return `${mm}m`;
}
