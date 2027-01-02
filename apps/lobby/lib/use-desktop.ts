"use client";
import { useEffect, useState } from "react";

/** 屏幕宽度到没到 px。服务端渲染和第一帧返回 null（还不知道）。 */
export function useMinWidth(px: number): boolean | null {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${px}px)`);
    const on = () => setOk(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [px]);
  return ok;
}

/** 电脑端（≥ 1024px，Tailwind 的 lg） */
export const useDesktop = () => useMinWidth(1024);
