"use client";
// 是否在安卓 App（TWA）里，见 lib/app-shell.ts。
import { useSyncExternalStore } from "react";

export function isInApp(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.getAttribute("data-app") === "android";
}

const noop = () => () => {};
/** 是否在安卓 App 里。服务端和首帧为 false，挂载后才是真实值。 */
export function useInApp(): boolean {
  return useSyncExternalStore(noop, isInApp, () => false);
}
