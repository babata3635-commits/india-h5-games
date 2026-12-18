"use client";
import { createContext, useContext } from "react";

export type UIContext = {
  openAuth: () => void;
  openRedeem: () => void;
  install: () => void;
  toast: (message: string) => void;
};
export const UICtx = createContext<UIContext>({ openAuth: () => {}, openRedeem: () => {}, install: () => {}, toast: () => {} });
export const useUI = () => useContext(UICtx);
