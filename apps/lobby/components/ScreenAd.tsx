"use client";
// 游戏界面挂屏广告：手机端游戏上方的横幅（variant="bar"），电脑端竖屏游戏两侧的竖幅（variant="side"）。
// 多张按间隔轮播（淡入淡出），页面不在前台时不轮播。后台配的广告图点了在新窗口打开；自家游戏图点了进那款游戏。
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { newScope, promoHref, reportSeen, reportTap } from "@/lib/promo-stats";
import { useI18n } from "@/lib/i18n";
import { useAfterGameLoad } from "@/components/DeferImg";
import type { Slide } from "@/lib/screen-ads";

type Props = { slides: Slide[]; rotateSec: number; variant: "bar" | "side"; className?: string; testId?: string; onClose?: () => void };

export default function ScreenAd({ slides, rotateSec, variant, className = "", testId = "screen-ad", onClose }: Props) {
  const { t } = useI18n();
  const [i, setI] = useState(0);
  const ready = useAfterGameLoad();
  const n = slides.length;
  useEffect(() => {
    if (n < 2) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") setI((x) => (x + 1) % n);
    }, Math.max(2, rotateSec) * 1000);
    return () => window.clearInterval(id);
  }, [n, rotateSec]);
  // 给商家报数：后台配的广告图轮到它、图片开始加载、而且这个位置真的显示着（电脑端竖幅在手机上是隐藏的）时算一次展示。
  // 同一次进游戏页里同一张只算一次，轮播转回来不再算。
  const box = useRef<HTMLDivElement>(null);
  const [scope] = useState(newScope);
  const curSlide = n ? slides[i % n] : undefined;
  useEffect(() => {
    if (!ready || curSlide?.kind !== "image") return;
    const el = box.current;
    if (!el || !el.getClientRects().length || document.visibilityState !== "visible") return;
    reportSeen(variant, curSlide.id, scope, curSlide.pixel);
  }, [ready, curSlide, variant, scope]);
  if (n === 0) return null;
  const cur = i % n;
  const bar = variant === "bar";
  // 只给当前这张和下一张放图片：以前十几张轮播图进页面就一起下载（约 1MB），和游戏本身抢网速。
  // 下一张提前一个间隔开始下载，轮到它时已经加载好；上一张留着淡出；放过的图浏览器有缓存。
  // 游戏还在加载时一张都不下（ready），加载完才开始，不和游戏抢网速；这期间自家游戏的格子先只显示名字和按钮。
  const near = (k: number) => ready && (k === cur || k === (cur + 1) % n || k === (cur - 1 + n) % n);
  return (
    <div ref={box} className={`relative overflow-hidden border border-[#2f4a82] bg-[#14234a] ${bar ? "h-14 rounded-xl sm:h-[60px]" : "rounded-2xl"} ${className}`} data-testid={testId} data-index={cur}>
      {slides.map((s, k) => {
        const show = k === cur;
        const cls = `absolute inset-0 block transition-opacity duration-700 ${show ? "opacity-100" : "pointer-events-none opacity-0"}`;
        if (s.kind === "image") {
          const img = near(k) ? <img src={s.image} alt={t("adLabel")} loading="lazy" draggable={false} className="h-full w-full object-cover" /> : null;
          return s.link ? (
            <a key={s.id} href={promoHref(variant, s.id, s.link)} onClick={() => reportTap(variant, s.id, s.pixel)} target="_blank" rel="noopener noreferrer sponsored" tabIndex={show ? 0 : -1} aria-hidden={!show} className={cls}>{img}</a>
          ) : (
            <div key={s.id} aria-hidden={!show} className={cls}>{img}</div>
          );
        }
        return (
          <Link key={s.id} prefetch={false} href={s.href} tabIndex={show ? 0 : -1} aria-hidden={!show} className={cls} data-game={s.id}>
            {near(k) && <img src={s.image} alt="" loading="lazy" draggable={false} className={`h-full w-full object-cover ${bar ? "object-right" : "object-center"}`} />}
            {bar ? (
              <span className={`absolute inset-0 flex items-center justify-between gap-2 bg-gradient-to-r from-[#0f1a38] via-[#0f1a38]/80 to-transparent pl-3 ${onClose ? "pr-12" : "pr-2"}`}>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-black text-white">{s.title}</span>
                  {s.tagline && <span className="block truncate text-[10px] font-bold text-[#dbe3f4]">{s.tagline}</span>}
                </span>
                <span className="shrink-0 rounded-full bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-3 py-1 text-xs font-black text-white">▶ {t("adPlay")}</span>
              </span>
            ) : (
              // 竖版海报上已经画了游戏名，这里只加一个"开始玩"按钮
              <span className="absolute inset-x-0 bottom-0 flex flex-col items-center bg-gradient-to-t from-[#0f1a38]/90 to-transparent px-3 pb-4 pt-10 text-center" aria-label={s.title}>
                <span className="rounded-full bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-4 py-1.5 text-xs font-black text-white">▶ {t("adPlay")}</span>
              </span>
            )}
          </Link>
        );
      })}
      {slides[cur]?.kind === "image" && <span className="pointer-events-none absolute left-1 top-1 rounded bg-black/55 px-1 text-[9px] font-black uppercase leading-4 text-white/85">{t("adLabel")}</span>}
      {n > 1 && n <= 8 && (
        <span className={`pointer-events-none absolute flex gap-1 ${bar ? "bottom-1 left-1/2 -translate-x-1/2" : "left-1/2 top-2 -translate-x-1/2"}`}>
          {slides.map((s, k) => <i key={s.id} className={`block h-1.5 w-1.5 rounded-full ${k === cur ? "bg-white" : "bg-white/40"}`} />)}
        </span>
      )}
      {/* 关掉广告（用户 12-21 要求）：点了游戏自动占满屏幕，见 GameStage */}
      {/* 关闭键：32px、点按范围再外扩 6px；横条上竖直居中放最右边，Play 让开位置，免得想关却点进了广告 */}
      {onClose && (
        <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }} aria-label={t("adClose")} data-testid={`${testId}-close`} className={`absolute z-10 grid h-8 w-8 place-items-center rounded-full bg-black/65 text-base font-black leading-none text-white ring-1 ring-white/30 before:absolute before:-inset-1.5 before:content-[''] hover:bg-black/85 ${bar ? "right-1.5 top-1/2 -translate-y-1/2" : "right-1.5 top-1.5"}`}>×</button>
      )}
    </div>
  );
}
