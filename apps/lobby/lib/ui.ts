"use client";
import { createContext, useContext } from "react";
import type { SpendPrompt } from "@khelo/sun-sdk";

export type UIContext = {
  openAuth: () => void;
  openRedeem: () => void;
  install: () => void;
  toast: (message: string) => void;
  /** 统一扣费确认弹窗（阳光 SDK 用）。true = 玩家确认。 */
  confirmSpend: (prompt: SpendPrompt) => Promise<boolean>;
  /** 余额不足时打开 Key 兑换窗口。true = 兑换成功过。 */
  promptRedeem: (prompt: SpendPrompt) => Promise<boolean>;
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
  modalOpen: false,
});
export const useUI = () => useContext(UICtx);
