"use client";
// 新人奖励（大厅这一侧）：游客第一次启动游戏时向 sun-api 领一次"游客见面礼"，
// 领到就把 Sun 动态加到余额上（金币动画 + 页头数字滚动），让游客知道送了多少。
// 注册奖励在登录接口的返回里（bonus 字段），由 lib/account.ts 转交 announceBonus。
// 金额、每个 IP 每天能领几次都在运营后台「运营设置」里改，服务端说了算。
import { celebrate } from "@/components/CoinBurst";
import { SERVER_WALLET, hasAccountToken, setServerBalance, sunApi } from "@/lib/server-wallet";

const DONE = "k24_guest_bonus"; // 这台设备已经问过了（领到、领过、IP 超限、活动关闭）：不再每次开游戏都问

export type BonusReply = { granted: true; amount: number; balance: number } | { granted: false; reason: string };

/** 领到奖励后：更新余额并放动画。kind 决定动画上的说明文字。 */
export function announceBonus(b: BonusReply | null | undefined, kind: "guest" | "register") {
  if (!b || !b.granted) return;
  setServerBalance(b.balance);
  celebrate(b.amount, kind === "guest" ? "bonusGuest" : "bonusRegister");
}

let asking: Promise<boolean> | null = null;
/** 游客启动游戏时调用。每台设备只问一次服务端；注册账号不领。返回这次是否领到了（领到会放动画）。 */
export function claimGuestStartBonus(): Promise<boolean> {
  if (!SERVER_WALLET || typeof window === "undefined") return Promise.resolve(false);
  try { if (localStorage.getItem(DONE)) return Promise.resolve(false); } catch { return Promise.resolve(false); }
  if (hasAccountToken()) return Promise.resolve(false);
  asking ??= sunApi<BonusReply>("POST", "/bonus/guest-start")
    .then((r) => {
      try { localStorage.setItem(DONE, "1"); } catch { /* ignore */ }
      announceBonus(r, "guest");
      return r.granted;
    })
    .catch((e) => { console.warn("[khelo24] guest bonus failed", e); return false; }) // 网络错误：下次开游戏再试
    .finally(() => { asking = null; });
  return asking;
}
