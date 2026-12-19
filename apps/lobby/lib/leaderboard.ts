"use client";
// 阳光消耗排行榜前八（sun-api GET /v1/leaderboard/spend，规则见 services/sun-api/src/leaderboard.ts）。
// 公开接口：不登录也能看；带着注册账号的 token 会多返回自己的名次。
import { currentToken, hasAccountToken, SUN_API } from "./server-wallet";

export type LeaderPeriod = "week" | "all";
export type LeaderEntry = { rank: number; name: string | null; avatar: string | null; level: number | null; spent: number; isMe: boolean };
export type LeaderBoard = { period: LeaderPeriod; since: number; updatedAt: number; top: LeaderEntry[]; me: { rank: number | null; spent: number } | null };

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

/** 12,34,567 → "12.3L"，1,23,45,678 → "1.23Cr"（印度计数），10 万以下照常写 */
export function compactSun(n: number): string {
  if (n >= 1e7) return `${+(n / 1e7).toFixed(n >= 1e8 ? 1 : 2)}Cr`;
  if (n >= 1e5) return `${+(n / 1e5).toFixed(n >= 1e6 ? 1 : 2)}L`;
  return n.toLocaleString("en-IN");
}
