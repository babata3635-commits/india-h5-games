"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAfterGameLoad } from "@/components/DeferImg";

/**
 * 按顺序尝试几张图，全都加载失败时显示 fallback。
 * 自研游戏的图按 slug 约定放在 public/posters、public/covers，缺图时退回占位。
 * 这张海报在游戏下方（首屏看不到），等游戏加载完再下，不和游戏抢网速。
 */
export default function PosterImage({ srcs, alt, className, fallback }: { srcs: (string | undefined)[]; alt: string; className?: string; fallback: ReactNode }) {
  const list = srcs.filter((s): s is string => !!s);
  const [i, setI] = useState(0);
  const ref = useRef<HTMLImageElement>(null);
  const ok = useAfterGameLoad();
  // 图片可能在 React 接管前就加载失败了，这时 onError 不会触发，补查一次
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.naturalWidth === 0) setI((n) => n + 1);
  }, [i, ok]);
  if (i >= list.length) return <>{fallback}</>;
  return <img ref={ref} key={list[i]} src={ok ? list[i] : undefined} alt={alt} className={className} onError={() => setI((n) => n + 1)} />;
}
