"use client";
import { createContext, useContext } from "react";
import type { ShareRequest, SpendPrompt } from "@khelo/sun-sdk";

/** 登录窗口：login = 登录/注册（游客会被升级）；bind = 已登录账号绑定手机号/邮箱/Google。 */
export type AuthOpen = { mode: "login" | "bind"; channel?: "password" | "phone" | "email" | "google"; /** 一键注册：自动生成密码直接建号，然后显示 ID 和密码让玩家保存 */ quick?: boolean };
export type UIContext = {
  openAuth: (opts?: AuthOpen) => void;
  openRedeem: () => void;
  install: () => void;
  toast: (message: string) => void;
  /** 统一扣费确认弹窗（阳光 SDK 用）。true = 玩家确认。 */
  confirmSpend: (prompt: SpendPrompt) => Promise<boolean>;
  /** 余额不足时打开 Key 兑换窗口。true = 兑换成功过。 */
  promptRedeem: (prompt: SpendPrompt) => Promise<boolean>;
  /** 游戏要分享（邀请进房间 / 晒分数）：弹出分享面板 */
  share: (req: ShareRequest & { gameId: string }) => void;
  /** 有弹窗开着（游戏页据此暂停游戏） */
  modalOpen: boolean;
};
export const UICtx = createContext<UIContext>({
  openAuth: () => {},
  openRedeem: () => {},
  install: () => {},
  toast: () => {},
  confirmSpend: async () => false,
  promptRedeem: async () => false,
  share: () => {},
  modalOpen: false,
});
export const useUI = () => useContext(UICtx);
