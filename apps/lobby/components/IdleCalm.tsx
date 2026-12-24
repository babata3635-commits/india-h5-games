"use client";
// 挂机省电：一分钟没人碰屏幕，或页面切到后台时，给 <html> 加 data-calm，globals.css 据此暂停装饰动画；
// 一有操作立刻去掉。只是暂停（停在当前画面），不隐藏任何东西。
import { useEffect } from "react";

const IDLE_MS = 60_000;
const EVENTS = ["pointerdown", "pointermove", "touchstart", "keydown", "wheel", "scroll"] as const;

export default function IdleCalm() {
  useEffect(() => {
    const root = document.documentElement;
    let last = Date.now();
    let timer = 0;
    const calm = (on: boolean) => { if (on) root.setAttribute("data-calm", "1"); else root.removeAttribute("data-calm"); };
    // 操作很频繁（滚动、移动手指），所以事件里只记时间；定时器到点再看够不够一分钟
    const check = () => {
      const left = IDLE_MS - (Date.now() - last);
      if (left <= 0) { timer = 0; calm(true); return; }
      timer = window.setTimeout(check, left);
    };
    const active = () => {
      last = Date.now();
      if (document.hidden) return;
      if (root.hasAttribute("data-calm")) calm(false);
      if (!timer) timer = window.setTimeout(check, IDLE_MS);
    };
    const visibility = () => {
      if (document.hidden) { window.clearTimeout(timer); timer = 0; calm(true); } else active();
    };
    for (const e of EVENTS) window.addEventListener(e, active, { passive: true, capture: true });
    document.addEventListener("visibilitychange", visibility);
    visibility();
    return () => {
      for (const e of EVENTS) window.removeEventListener(e, active, { capture: true });
      document.removeEventListener("visibilitychange", visibility);
      window.clearTimeout(timer);
      calm(false);
    };
  }, []);
  return null;
}
