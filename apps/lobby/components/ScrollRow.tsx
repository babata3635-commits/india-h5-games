"use client";
// 横排游戏卡：手机上可以滑，也可以点两侧的 < > 箭头翻一屏。到头的那一侧箭头隐藏。
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

export default function ScrollRow({ children, className = "", testId }: { children: ReactNode; className?: string; testId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }, []);
  useEffect(() => {
    measure();
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);
  const go = (d: -1 | 1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: d * Math.max(160, el.clientWidth * 0.8), behavior: "smooth" });
  };
  return (
    <div className="relative" data-testid={testId}>
      <div ref={ref} onScroll={measure} className={`hide-scrollbar -mx-3 flex snap-x scroll-px-3 gap-3 overflow-x-auto px-3 pb-2 sm:-mx-6 sm:scroll-px-6 sm:px-6 ${className}`}>{children}</div>
      {([-1, 1] as const).map((d) => {
        const hidden = d < 0 ? edge.start : edge.end;
        return (
          <button
            key={d}
            type="button"
            onClick={() => go(d)}
            aria-label={d < 0 ? "Scroll left" : "Scroll right"}
            data-testid={`row-${d < 0 ? "prev" : "next"}`}
            tabIndex={hidden ? -1 : 0}
            className={`k24-round-btn absolute top-[42%] z-10 -translate-y-1/2 ${d < 0 ? "-left-1 sm:-left-3" : "-right-1 sm:-right-3"} ${hidden ? "pointer-events-none opacity-0" : "opacity-100"} transition-opacity`}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 sm:h-5 sm:w-5" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={d < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
            </svg>
          </button>
        );
      })}
    </div>
  );
}
