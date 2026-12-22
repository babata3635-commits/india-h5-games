"use client";
import { useEffect, useState } from "react";

/** 电脑端（≥ 1024px，Tailwind 的 lg）。服务端渲染和第一帧返回 null（还不知道）。 */
export function useDesktop(): boolean | null {
  const [desk, setDesk] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setDesk(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return desk;
}
