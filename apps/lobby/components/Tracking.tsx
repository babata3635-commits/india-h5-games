"use client";
// 广告像素和埋点的启动点（见 lib/track.ts）：记归因、按后台配置加载像素、每次换页面发页面浏览。
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { loadPromo } from "@/lib/promo";
import { identify, initPixels, startTracking, trackPage } from "@/lib/track";
import { serverMe } from "@/lib/account";
import { useStore } from "@/lib/store";

export default function Tracking() {
  const pathname = usePathname();
  const userId = useStore(() => serverMe()?.userId ?? null, null);
  useEffect(() => {
    startTracking();
    void loadPromo().then((p) => initPixels(p.tracking));
  }, []);
  useEffect(() => { trackPage(pathname); }, [pathname]);
  useEffect(() => { identify(userId); }, [userId]);
  return null;
}
