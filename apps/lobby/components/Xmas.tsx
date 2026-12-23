"use client";
// 圣诞装饰（lib/xmas.ts 按日期开关）：圣诞帽、彩灯串、积雪、飘雪、祝福条。
// 全部是 SVG + CSS 动画，不加载图片；除了祝福条，其他都不接收点击。
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { allGames } from "@/data/games";
import { forShell } from "@/lib/app-shell";
import { useI18n } from "@/lib/i18n";
import { recordPlay } from "@/lib/store";
import { SunBuddy } from "@/components/InstallCloud";

const INK = "#1d2b53";
const o = { stroke: INK, strokeWidth: 3, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

/** 圣诞帽。位置和大小由 className 决定。 */
export function SantaHat({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 72 54" className={`xmas-only pointer-events-none ${className}`} aria-hidden>
      <path d="M9 42C10 20 24 5 42 6c13 1 20 11 20 23-6-6-11-7-14-5 3 6 4 12 4 18Z" fill="#e23b4e" {...o} />
      <path d="M40 12c9 1 14 6 16 11-5-2-9-1-12 1-1-5-2-9-4-12Z" fill="#b3223a" />
      <path d="M18 30c2-8 7-14 13-17" fill="none" stroke="#ff8d8d" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M9 37q5-4 10-1 5-4 11-1 5-3 11 0 6-3 11 1c7 0 7 12 0 13-15 3-30 3-44 0-7-1-6-12 1-12Z" fill="#fff" {...o} />
      <path d="M10 46c13 2.5 27 2.5 42 0" fill="none" stroke="#c9dcf5" strokeWidth="3" strokeLinecap="round" />
      <circle cx="62" cy="31" r="7.5" fill="#fff" {...o} />
    </svg>
  );
}

const BULBS = ["#ff5a6e", "#ffc93c", "#3cc4b8", "#6cb6ff", "#ff9f1c"];
/** 一段彩灯：两个弧，中间挂一盏印度圣诞常见的纸星灯。横向重复铺满。 */
function LightSpan({ n }: { n: number }) {
  const y = (x: number) => 3 + 13 * (1 - ((x - 65) / 65) ** 2);
  return (
    <svg viewBox="0 0 130 40" className="h-10 w-[130px] shrink-0" aria-hidden>
      <path d="M0 3Q65 29 130 3" fill="none" stroke="#0a1230" strokeWidth="3" />
      <path d="M0 3Q65 29 130 3" fill="none" stroke="#3f7d5c" strokeWidth="1.6" />
      {[14, 39, 91, 116].map((x, i) => {
        const c = BULBS[(n * 4 + i) % BULBS.length];
        return (
          <g key={x} transform={`translate(${x} ${y(x).toFixed(1)})`}>
            <circle className={`xmas-glow xmas-glow-${(n + i) % 3}`} cy="8" r="9" fill={c} />
            <path d="M0 2c5 3 5.5 11 0 13.5-5.5-2.5-5-10.5 0-13.500Z" fill={c} stroke={INK} strokeWidth="1.8" />
            <rect x="-2.5" y="-1" width="5" height="4.5" rx="1" fill="#3f7d5c" stroke={INK} strokeWidth="1.4" />
          </g>
        );
      })}
      <g className="xmas-swing" style={{ transformOrigin: "65px 16px" }}>
        <circle className="xmas-glow xmas-glow-1" cx="65" cy="27" r="12" fill="#ffd166" />
        <path d="M65 16v2" stroke={INK} strokeWidth="1.6" />
        <path d="m65 17 2.9 6.3 6.9.8-5.1 4.7 1.4 6.8-6.1-3.4-6.1 3.4 1.4-6.8-5.1-4.7 6.9-.8Z" fill={n % 2 ? "#ff5a6e" : "#ffc93c"} stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
        <circle cx="65" cy="27" r="2.2" fill="#fff4dc" />
      </g>
    </svg>
  );
}

/** 页头下面的一排彩灯（跟着页面滚走，不吸顶）。 */
export function XmasLights() {
  return (
    <div className="xmas-only pointer-events-none absolute inset-x-0 top-0 z-[25] overflow-hidden" data-testid="xmas-lights" aria-hidden>
      <div className="flex justify-center"><div className="flex shrink-0">{Array.from({ length: 16 }, (_, i) => <LightSpan key={i} n={i} />)}</div></div>
    </div>
  );
}

/** 轮播上沿的积雪。 */
export function SnowCap() {
  return (
    <svg viewBox="0 0 400 34" preserveAspectRatio="none" className="xmas-only pointer-events-none absolute inset-x-0 top-0 z-10 h-[26px] w-full sm:h-[34px]" aria-hidden>
      <path d="M0 0H400V24q-5 8-11 1-6-9-17-10-14-1-20 5-4 6-9 0-8-8-22-7-13 1-19 4-3 9-8 9t-8-9q-10-6-25-4-13 2-18 7-4 5-9 0-12-8-29-6-10 1-14 5-3 10-8 10t-8-10q-9-6-26-4-11 1-15 6-4 5-9 0-10-7-25-6-13 1-18 6-5 6-10 0-7-7-20-6-11 1-15 6-4 9-8 9t-7-9Q7 14 0 17Z" fill="#a9c9f2" transform="translate(0 3)" />
      <path d="M0 0H400V24q-5 8-11 1-6-9-17-10-14-1-20 5-4 6-9 0-8-8-22-7-13 1-19 4-3 9-8 9t-8-9q-10-6-25-4-13 2-18 7-4 5-9 0-12-8-29-6-10 1-14 5-3 10-8 10t-8-10q-9-6-26-4-11 1-15 6-4 5-9 0-10-7-25-6-13 1-18 6-5 6-10 0-7-7-20-6-11 1-15 6-4 9-8 9t-7-9Q7 14 0 17Z" fill="#fff" />
    </svg>
  );
}

// 位置写死（不用随机数），服务端和浏览器渲染一致。[左边 %, 大小 px, 下落秒数, 起始延迟, 透明度]
const FLAKES = [
  [4, 5, 13, 0, 0.7], [13, 9, 17, 6, 0.55], [22, 4, 11, 3, 0.8], [31, 7, 15, 9, 0.6], [40, 5, 12, 1, 0.7], [48, 10, 19, 12, 0.45], [57, 4, 11, 7, 0.8],
  [65, 7, 16, 4, 0.6], [73, 5, 13, 10, 0.7], [82, 9, 18, 2, 0.5], [90, 4, 12, 5, 0.8], [96, 6, 14, 8, 0.6],
  [9, 6, 15, 11, 0.6], [27, 5, 13, 7, 0.7], [45, 7, 17, 5, 0.55], [61, 5, 14, 13, 0.7], [78, 6, 16, 9, 0.6], [87, 5, 12, 12, 0.7],
] as const;
/** 很稀的飘雪。手机 12 片，电脑 18 片。 */
export function Snowfall() {
  return (
    <div className="xmas-only pointer-events-none fixed inset-0 z-[31] overflow-hidden" data-testid="xmas-snow" aria-hidden>
      {FLAKES.map(([x, s, dur, delay, op], i) => (
        <i key={i} className={`xmas-flake absolute -top-3 rounded-full bg-white ${i > 11 ? "hidden lg:block" : ""}`} style={{ left: `${x}%`, width: s, height: s, opacity: op, animationDuration: `${dur}s`, animationDelay: `-${delay}s` }} />
      ))}
    </div>
  );
}

function Tree({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 90 112" className={className} aria-hidden>
      <rect x="38" y="90" width="14" height="18" rx="3" fill="#8a4b22" {...o} />
      <path d="M45 50 77 92q-32 9-64 0Z" fill="#178a5c" {...o} />
      <path d="M45 32 71 69q-26 8-52 0Z" fill="#1fa36c" {...o} />
      <path d="M45 15 64 46q-19 7-38 0Z" fill="#35bd80" {...o} />
      <path d="M22 84q24 9 44-3M27 62q20 7 33-4" fill="none" stroke="#ffd166" strokeWidth="3" strokeLinecap="round" />
      {([[34, 40, "#ff5a6e"], [52, 42, "#ffc93c"], [31, 61, "#6cb6ff"], [57, 62, "#ff5a6e"], [27, 84, "#ffc93c"], [47, 80, "#ff5a6e"], [64, 85, "#6cb6ff"]] as const).map(([x, y, c], i) => (
        <circle key={i} className={`xmas-bauble xmas-glow-${i % 3}`} cx={x} cy={y} r="4.2" fill={c} stroke={INK} strokeWidth="2" />
      ))}
      <path d="m45 3 4.1 8.6 9.4 1.2-6.9 6.5 1.7 9.3-8.3-4.5-8.3 4.5 1.7-9.3-6.9-6.5 9.4-1.200Z" fill="#ffc93c" {...o} strokeWidth="2.6" />
    </svg>
  );
}

function Gift({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 90 90" className={`h-[62px] w-[62px] overflow-visible sm:h-[76px] sm:w-[76px] ${open ? "" : "xmas-gift"}`} aria-hidden>
      <ellipse cx="45" cy="84" rx="34" ry="4" fill="#0a1230" opacity=".3" />
      {open && ["#ffc93c", "#ff5a6e", "#3cc4b8", "#6cb6ff", "#fff", "#ff9f1c", "#ffc93c"].map((c, i) => (
        <circle key={i} className="xmas-pop" cx="45" cy="38" r="4.5" fill={c} stroke={INK} strokeWidth="1.5" style={{ ["--dx" as string]: `${(i - 3) * 13}px`, ["--dy" as string]: `${-44 + Math.abs(i - 3) * 9}px` }} />
      ))}
      <rect x="15" y="42" width="60" height="42" rx="6" fill="#e23b4e" {...o} />
      <path d="M17 74h56v5q0 3-4 3H21q-4 0-4-3Z" fill="#b3223a" />
      <rect x="38" y="42" width="14" height="42" fill="#ffc93c" {...o} strokeWidth="2.6" />
      <g className={open ? "xmas-lid" : ""} style={{ transformOrigin: "78px 42px" }}>
        <path d="M45 27C35 8 17 10 20 20c2 7 15 8 25 7Zm0 0C55 8 73 10 70 20c-2 7-15 8-25 7Z" fill="#ffc93c" {...o} />
        <rect x="10" y="27" width="70" height="17" rx="5" fill="#ff5a6e" {...o} />
        <rect x="37" y="27" width="16" height="17" fill="#ffd166" {...o} strokeWidth="2.6" />
        <path d="M16 32h14" stroke="#ffb3b9" strokeWidth="3" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** 祝福条：点礼物，随机打开一款自研游戏（不含竞猜）。不发 Sun。 */
export function XmasGreeting() {
  const { t, href } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const go = () => {
    if (open) return;
    const list = forShell(allGames, true).filter((g) => g.exclusive);
    const g = list[Math.floor(Math.random() * list.length)];
    if (!g) return;
    setOpen(true);
    router.prefetch(href(`/game/${g.slug}`));
    timer.current = window.setTimeout(() => {
      recordPlay({ slug: g.slug, title: g.title, thumb: g.thumb });
      router.push(href(`/game/${g.slug}`));
    }, 750);
  };
  return (
    <button type="button" onClick={go} data-testid="xmas-greeting" className="xmas-only relative mt-3 w-full overflow-hidden rounded-3xl bg-[linear-gradient(180deg,#1b3f7d,#2f6aa8)] text-left ring-2 ring-[#ffc93c]/45">
      <svg viewBox="0 0 400 90" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
        <path d="M0 74q50-18 110-1t150 3 140-10v24H0Z" fill="#8fb8ee" />
        <path d="M0 80q60-10 140 1t160-1 100-3v13H0Z" fill="#fff" />
      </svg>
      <span className="relative flex h-[92px] items-end gap-2 pl-2 pr-3 sm:h-[108px] sm:gap-4 sm:px-8">
        <span className="relative h-full w-[92px] shrink-0 sm:w-[120px]">
          <Tree className="absolute bottom-1 left-0 h-[84px] sm:h-[98px]" />
          <span className="absolute bottom-0.5 left-[42px] h-[50px] w-[50px] sm:left-[56px] sm:h-[58px] sm:w-[58px]">
            <SunBuddy className="h-full w-full" />
            <SantaHat className="absolute left-[18%] top-[-15%] w-[72%] rotate-[8deg]" />
          </span>
        </span>
        <span className="min-w-0 flex-1 self-center pb-3">
          <span className="k24-title block text-[19px] font-extrabold leading-[1.1] text-white drop-shadow-[0_2px_0_#1d2b53] sm:text-[28px]">{t("xmasTitle")}</span>
          <span className="mt-1 block text-[12px] font-bold leading-[1.25] text-[#fff4dc] sm:text-sm">{t("xmasSub")}</span>
        </span>
        <span className="shrink-0 pb-1.5"><Gift open={open} /></span>
      </span>
    </button>
  );
}
