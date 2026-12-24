"use client";
// 手机首页底部的"安装到桌面"提示：一条云朵，小太阳扒着云边探头。
// 往下滑时缩下去、往回滑再出来，不挡内容；点 × 当天不再出现；装好了或从桌面图标 / 安卓 App 打开时不显示。
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { SantaHat, Tree } from "@/components/Xmas";
import { useUI } from "@/lib/ui";
import { isInApp } from "@/lib/use-in-app";
import { endOfToday, hideInstallUntil, inOneYear, installHidden, isStandalone } from "@/lib/install";

const INK = "#1d2b53";
const RAYS = Array.from({ length: 12 }, (_, i) => {
  const p = (r: number, deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(50 + r * Math.cos(a)).toFixed(1)} ${(50 + r * Math.sin(a)).toFixed(1)}`;
  };
  return `M${p(31, i * 30 - 11)}L${p(46, i * 30)}L${p(31, i * 30 + 11)}Z`;
}).join("");

/**
 * 小太阳角色（和品牌标志同一套金色圆盘 + 橙色光芒）。
 * 光芒、脸、眼睛各是一张叠在一起的图：转动和眨眼只动整张图，由 GPU 合成。
 * 原来是给一张 SVG 里面的光芒做旋转动画，浏览器每一帧都要重排重画。
 */
export function SunBuddy({ className = "" }: { className?: string }) {
  const layer = "absolute inset-0 h-full w-full";
  return (
    <span className={`relative block ${className}`} aria-hidden>
      <svg viewBox="0 0 100 100" className={`k24-sun-rays ${layer}`}>
        <path d={RAYS} fill="#ff9f1c" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
      </svg>
      <svg viewBox="0 0 100 100" className={layer}>
        <circle cx="50" cy="50" r="31" fill="#ffc93c" stroke={INK} strokeWidth="4" />
        <path d="M27 60a25 25 0 0 0 46 0 27 27 0 0 1-46 0Z" fill="#ff9f1c" opacity=".55" />
        <ellipse cx="37" cy="32" rx="8" ry="4.5" fill="#fff" opacity=".6" transform="rotate(-32 37 32)" />
        <circle cx="31.5" cy="55" r="4" fill="#ff6b5e" opacity=".55" /><circle cx="68.5" cy="55" r="4" fill="#ff6b5e" opacity=".55" />
        <path d="M41 55h18a9 9 0 0 1-18 0Z" fill="#a8323e" stroke={INK} strokeWidth="2.8" strokeLinejoin="round" />
      </svg>
      <svg viewBox="0 0 100 100" className={`k24-sun-eyes ${layer}`} fill={INK}>
        <ellipse cx="40" cy="46" rx="4.2" ry="5.6" /><ellipse cx="60" cy="46" rx="4.2" ry="5.6" />
        <circle cx="41.5" cy="43.8" r="1.6" fill="#fff" /><circle cx="61.5" cy="43.8" r="1.6" fill="#fff" />
      </svg>
    </span>
  );
}

// 云边：一串大小不一的圆弧。横向随屏宽拉伸，描边粗细不变。
const EDGE = "M-6 26a60 24 0 0 1 102-8 24 17 0 0 1 42 2 36 25 0 0 1 66-3 25 17 0 0 1 44 3 33 24 0 0 1 60-3 26 18 0 0 1 44 6 24 18 0 0 1 46 12";
const BACK = "M-6 24a30 20 0 0 1 52-9 28 17 0 0 1 48 0 38 23 0 0 1 68-2 26 16 0 0 1 48 2 36 23 0 0 1 64-2 30 18 0 0 1 54 2 34 22 0 0 1 72 10";

export default function InstallCloud() {
  const { t } = useI18n();
  const { install, modalOpen } = useUI();
  const [on, setOn] = useState(false);
  const [tucked, setTucked] = useState(false);
  const lastY = useRef(0);

  useEffect(() => {
    // 从桌面图标 / 安卓 App 打开 = 已经装了。安卓上它们和 Chrome 共用存储，记下来，以后在浏览器里打开也不再提示
    if (isStandalone() || isInApp()) { hideInstallUntil(inOneYear()); return; }
    if (installHidden()) return;
    const id = window.setTimeout(() => setOn(true), 1500); // 先让人看清首页
    const done = () => { hideInstallUntil(inOneYear()); setOn(false); };
    window.addEventListener("appinstalled", done);
    return () => { window.clearTimeout(id); window.removeEventListener("appinstalled", done); };
  }, []);

  useEffect(() => {
    if (!on) return;
    lastY.current = window.scrollY;
    const onScroll = () => {
      const y = Math.max(0, window.scrollY);
      if (Math.abs(y - lastY.current) < 12) return;
      setTucked(y > lastY.current && y > 40);
      lastY.current = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [on]);

  if (!on) return null;
  const away = tucked || modalOpen;
  return (
    <aside
      data-testid="install-cloud"
      aria-label={t("installTitle")}
      inert={away}
      className={`k24-cloud pointer-events-none fixed inset-x-0 bottom-0 z-[35] lg:hidden ${away ? "k24-cloud-away" : ""}`}
    >
      <svg viewBox="0 0 390 100" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 overflow-visible h-[calc(100%-26px)] w-full" aria-hidden>
        <path d={`${BACK}V110H-6Z`} fill="#8fb8ee" stroke={INK} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="k24-sun-peek absolute left-3 -top-2.5 h-[70px] w-[70px]">
        <SunBuddy className="h-full w-full" />
        <SantaHat className="absolute left-[13px] top-[-9px] w-[50px] rotate-[8deg]" />
      </span>
      <Tree className="absolute right-[88px] top-[2px] h-[52px]" />
      <svg viewBox="0 0 390 100" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 overflow-visible h-[calc(100%-34px)] w-full" aria-hidden>
        <defs><linearGradient id="k24-cloud-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#cfe2fb" /></linearGradient></defs>
        <path d={`${EDGE}V110H-6Z`} fill="url(#k24-cloud-fill)" stroke={INK} strokeWidth="3" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* 扒着云边的两只小手 */}
      <span aria-hidden className="absolute left-[21px] top-[39px] h-[13px] w-[15px] rounded-full border-[2.5px] border-[#1d2b53] bg-[#ffc93c]" />
      <span aria-hidden className="absolute left-[59px] top-[37px] h-[13px] w-[15px] rounded-full border-[2.5px] border-[#1d2b53] bg-[#ffc93c]" />

      <button type="button" onClick={install} data-testid="install-cloud-go" className="pointer-events-auto relative mt-[60px] flex w-full items-center gap-2.5 px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-1 text-left">
        <span className="min-w-0 flex-1">
          <span className="k24-title block text-[15px] font-extrabold leading-[1.15] text-[#1d2b53]">{t("installCloud")}</span>
          <span className="mt-0.5 block text-[11px] font-bold leading-tight text-[#48609a]">{t("installCloudSub")}</span>
        </span>
        <span className="k24-candy k24-cloud-cta shrink-0 whitespace-nowrap px-4 py-2 text-[15px] leading-tight">{t("installCloudGo")}</span>
      </button>
      <button type="button" onClick={() => { hideInstallUntil(endOfToday()); setOn(false); }} aria-label={t("installCloudClose")} data-testid="install-cloud-close" className="pointer-events-auto absolute right-0 top-[18px] grid h-11 w-11 place-items-center">
        <span className="grid h-6 w-6 place-items-center rounded-full border-2 border-[#1d2b53] bg-white text-[#1d2b53]">
          <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" /></svg>
        </span>
      </button>
    </aside>
  );
}
