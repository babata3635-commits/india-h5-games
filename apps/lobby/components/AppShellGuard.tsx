"use client";
// 竞猜游戏页：在安卓 App 里打开（比如好友分享的链接）时直接回首页，App 内不提供竞猜。
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useInApp } from "@/lib/use-in-app";

export default function AppShellGuard({ hi = false }: { hi?: boolean }) {
  const inApp = useInApp();
  const router = useRouter();
  useEffect(() => {
    if (inApp) router.replace(hi ? "/hi" : "/");
  }, [inApp, hi, router]);
  return null;
}
