"use client";
import { createContext, useContext } from "react";
import type { EndPlayResult, ItemAdOutcome, ItemAdRequest, OutOfSunInfo, ShareRequest, SpendPrompt } from "@khelo/sun-sdk";
import type { Lang } from "@/lib/i18n";

/** 登录窗口：login = 登录/注册（游客会被升级）；bind = 已登录账号绑定手机号/邮箱/Google。 */
export type AuthOpen = { mode: "login" | "bind"; channel?: "password" | "phone" | "email" | "google"; /** 一键注册：自动生成密码直接建号，然后显示 ID 和密码让玩家保存 */ quick?: boolean };
export type UIContext = {
  openAuth: (opts?: AuthOpen) => void;
  openRedeem: () => void;
  /** 打开任务大厅（每日登录、看视频、邀请好友） */
  openTasks: () => void;
  /** 节日活动·砸金蛋弹窗 */
  openFestival: () => void;
  install: () => void;
  toast: (message: string) => void;
  /** 统一扣费确认弹窗（阳光 SDK 用）。true = 玩家确认。 */
  confirmSpend: (prompt: SpendPrompt) => Promise<boolean | "ad">;
  /** 余额不足时打开 Key 兑换窗口。true = 兑换成功过。 */
  promptRedeem: (prompt: SpendPrompt) => Promise<boolean>;
  /** 开局费不够：显示「阳光不够」面板（桶多久恢复够、每日奖励、注册、兑换 Key）。true = 玩家补上了，可以再试。 */
  outOfSun: (info: OutOfSunInfo) => Promise<boolean>;
  /** 看广告换道具：在游戏上面放一条视频，看满才算 ok（docs/contracts/item-ads.md） */
  watchItemAd: (req: ItemAdRequest) => Promise<ItemAdOutcome>;
  /** 一局结束（经验、升级、破纪录）：升级时提示 */
  playEnded: (r: EndPlayResult, lang: Lang) => void;
  /** 游戏要分享（邀请进房间 / 晒分数）：弹出分享面板 */
  share: (req: ShareRequest & { gameId: string }) => void;
  /** 有弹窗开着（游戏页据此暂停游戏） */
  modalOpen: boolean;
};
export const UICtx = createContext<UIContext>({
  openAuth: () => {},
  openRedeem: () => {},
  openTasks: () => {},
  openFestival: () => {},
  install: () => {},
  toast: () => {},
  confirmSpend: async () => false,
  promptRedeem: async () => false,
  outOfSun: async () => false,
  watchItemAd: async () => "error",
  playEnded: () => {},
  share: () => {},
  modalOpen: false,
});
export const useUI = () => useContext(UICtx);
