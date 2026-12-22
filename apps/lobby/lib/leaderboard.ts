"use client";
// 阳光消耗榜的名次奖励（sun-api /v1/me/rewards，规则见 docs/contracts/leaderboard.md）。
// 消耗榜本身已经停了、首页换成了游戏记录榜（lib/records.ts）；已经发出的奖励 Key 30 天内还能在个人中心领。
import { hasAccountToken, refreshWallet, SUN_API, sunApi } from "./server-wallet";

export type LeaderPeriod = "day" | "week";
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
