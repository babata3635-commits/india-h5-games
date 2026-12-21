"use client";
// 全站弹窗（注册、兑换、花 Sun 确认、分享、提示条…）的挂载点。
// 手机上游戏真全屏时，浏览器只显示全屏元素里面的内容；弹窗挂在页面其他地方会"打开了但看不见"。
// 所以弹窗都放进同一个 div，全屏时把这个 div 搬进全屏元素里，退出时搬回 body（搬 div 不会清掉已输入的内容）。
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export default function PopupLayer({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const div = document.createElement("div");
    div.dataset.testid = "popup-layer";
    const place = () => {
      const full = document.fullscreenElement;
      // iframe、video 里放不进东西，留在 body
      const parent = full && full !== document.documentElement && !/^(IFRAME|VIDEO|CANVAS)$/.test(full.tagName) ? full : document.body;
      if (div.parentElement !== parent) parent.appendChild(div);
    };
    place();
    setHost(div);
    document.addEventListener("fullscreenchange", place);
    return () => {
      document.removeEventListener("fullscreenchange", place);
      div.remove();
    };
  }, []);
  return host && createPortal(children, host);
}
