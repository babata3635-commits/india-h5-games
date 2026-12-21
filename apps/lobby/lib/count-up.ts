"use client";
// 数字滚动：余额变多时，从旧数字滚到新数字（约 1 秒），让玩家看到 Sun 加进来了。变少时直接跳。
import { useEffect, useRef, useState } from "react";

export function useCountUp(value: number, ms = 1000): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const born = useRef(0);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (!born.current) born.current = performance.now();
    // 刚打开页面时从缓存/服务器读到余额不算"加进来"，不滚动
    if (value <= start || performance.now() - born.current < 800 || typeof window === "undefined" || !window.requestAnimationFrame) { setShown(value); return; }
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      const eased = 1 - (1 - k) ** 3;
      setShown(Math.round(start + (value - start) * eased));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}
