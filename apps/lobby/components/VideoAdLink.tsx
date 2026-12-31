"use client";
// 视频广告播放时的跳转：点画面任何地方或右下角的按钮，新窗口打开后台「看完跳转」填的网址。
// 跳走时视频暂停（不算观看时间），玩家回来后接着放，看满照样有奖励。没填网址就什么都不显示。
import { useEffect, useRef, type RefObject } from "react";
import { useI18n, type Lang } from "@/lib/i18n";
import { promoHref, reportTap } from "@/lib/promo-stats";
import type { TaskVideo } from "@/lib/tasks";

const VISIT: Record<Lang, string> = { en: "Visit site", hi: "साइट खोलें", hl: "Site kholo" };

export default function VideoAdLink({ video, player, onBlocked }: { video: TaskVideo; player: RefObject<HTMLVideoElement | null>; onBlocked: () => void }) {
  const { lang } = useI18n();
  const away = useRef(false);
  const blocked = useRef(onBlocked);
  blocked.current = onBlocked;
  useEffect(() => {
    const back = () => {
      if (!away.current || document.visibilityState !== "visible") return;
      away.current = false;
      const v = player.current;
      if (v?.paused) v.play().catch(() => blocked.current());
    };
    const change = () => {
      if (document.visibilityState !== "visible") { if (away.current) player.current?.pause(); }
      else back();
    };
    document.addEventListener("visibilitychange", change);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", change);
      window.removeEventListener("focus", back);
    };
  }, [player]);
  if (!video.link) return null;
  return (
    <a
      href={promoHref("video", video.id, video.link)}
      onClick={() => { away.current = true; reportTap("video", video.id, video.pixel); }}
      target="_blank"
      rel="noopener noreferrer sponsored"
      className="absolute inset-0 block"
      data-testid="video-ad-link"
    >
      <span className="k24-candy k24-candy-teal absolute bottom-3 right-3 px-4 py-2.5 text-sm">{VISIT[lang] ?? VISIT.en} ↗</span>
    </a>
  );
}
