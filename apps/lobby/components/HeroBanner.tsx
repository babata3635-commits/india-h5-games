"use client";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { allGames, type GameDefinition } from "@/data/games";
import { forShell } from "@/lib/app-shell";
import { useInApp } from "@/lib/use-in-app";
import { useI18n } from "@/lib/i18n";
import { recordPlay } from "@/lib/store";
import { SunIcon } from "@/components/GameCard";
import { PAY_ENABLED } from "@/lib/pay-flag";
import SpendLeaderboard from "@/components/SpendLeaderboard";
import { FEATURED_SLUGS, HERO_HIDDEN_SLUGS, featuredFirst, isNewGame } from "@/lib/game-art";

type Slide = {
  key: string;
  badge: string;
  title: string;
  sub: string;
  cta: string;
  href: string;
  glow: string;
  /** 横幅图（自研游戏）；活动页没有图，用 art 画 */
  image?: string;
  thumb?: string;
  bg?: string;
  art?: ReactNode;
  onClick?: () => void;
};

const DURATION = 5500;

/** 活动横幅的插画：Key 换阳光 */
function KeyArt() {
  return (
    <svg viewBox="0 0 400 300" className="h-full w-full" aria-hidden>
      <defs>
        <radialGradient id="ka-glow" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#ff6ec7" stopOpacity=".6" /><stop offset="1" stopColor="#ff6ec7" stopOpacity="0" /></radialGradient>
        <linearGradient id="ka-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff2b0" /><stop offset=".5" stopColor="#ffc93d" /><stop offset="1" stopColor="#f08a1c" /></linearGradient>
        <linearGradient id="ka-card" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7c3bd6" /><stop offset="1" stopColor="#e755a7" /></linearGradient>
      </defs>
      <circle cx="230" cy="150" r="150" fill="url(#ka-glow)" />
      <g transform="rotate(-10 230 150)">
        <rect x="120" y="78" width="220" height="140" rx="18" fill="url(#ka-card)" stroke="#2a0f3d" strokeWidth="5" />
        <rect x="120" y="104" width="220" height="26" fill="#2a0f3d" opacity=".55" />
        <rect x="140" y="150" width="96" height="12" rx="6" fill="#fff" opacity=".85" />
        <rect x="140" y="172" width="150" height="10" rx="5" fill="#fff" opacity=".45" />
        <rect x="140" y="190" width="60" height="10" rx="5" fill="#fff" opacity=".45" />
      </g>
      <g transform="rotate(28 250 170)" stroke="#5a2a00" strokeWidth="5" strokeLinejoin="round">
        <path d="M262 160h92v18h-14v16h-18v-16h-14v16h-18v-16h-28z" fill="url(#ka-gold)" />
        <circle cx="232" cy="169" r="38" fill="url(#ka-gold)" />
        <circle cx="222" cy="169" r="12" fill="#2a0f3d" />
      </g>
      {[[108, 62, 20], [338, 232, 24], [92, 222, 15]].map(([x, y, r]) => (
        <g key={`${x}`} stroke="#5a2a00" strokeWidth="3.5">
          <circle cx={x} cy={y} r={r} fill="url(#ka-gold)" />
          <circle cx={x} cy={y} r={r * 0.45} fill="#fff6c8" stroke="none" />
        </g>
      ))}
      {[[70, 130], [360, 90], [300, 40], [180, 258]].map(([x, y]) => <path key={`${x}`} d={`M${x} ${y - 9}l3 6 6 3-6 3-3 6-3-6-6-3 6-3z`} fill="#fff" opacity=".9" />)}
    </svg>
  );
}

/** 活动横幅的插画：首充阳光堆 */
function CoinArt() {
  const coin = (x: number, y: number, r: number, k: string) => (
    <g key={k} stroke="#6b3200" strokeWidth="4">
      <ellipse cx={x} cy={y + r * 0.28} rx={r} ry={r * 0.42} fill="#d97a12" />
      <ellipse cx={x} cy={y} rx={r} ry={r * 0.42} fill="url(#ca-gold)" />
      <ellipse cx={x} cy={y} rx={r * 0.6} ry={r * 0.24} fill="#fff3b8" stroke="none" opacity=".8" />
    </g>
  );
  return (
    <svg viewBox="0 0 400 300" className="h-full w-full" aria-hidden>
      <defs>
        <radialGradient id="ca-glow" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#f6c453" stopOpacity=".65" /><stop offset="1" stopColor="#f6c453" stopOpacity="0" /></radialGradient>
        <linearGradient id="ca-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff2b0" /><stop offset=".5" stopColor="#ffc93d" /><stop offset="1" stopColor="#f08a1c" /></linearGradient>
      </defs>
      <circle cx="235" cy="150" r="155" fill="url(#ca-glow)" />
      <g opacity=".5" stroke="#ffd76a" strokeWidth="3" strokeLinecap="round">
        {Array.from({ length: 16 }, (_, i) => <line key={i} x1="235" y1="20" x2="235" y2="46" transform={`rotate(${i * 22.5} 235 140)`} />)}
      </g>
      {[0, 1, 2, 3].map((i) => coin(170, 236 - i * 22, 50, `a${i}`))}
      {[0, 1, 2, 3, 4, 5].map((i) => coin(282, 244 - i * 22, 54, `b${i}`))}
      <g stroke="#6b3200" strokeWidth="5">
        <circle cx="228" cy="92" r="52" fill="url(#ca-gold)" />
        <circle cx="228" cy="92" r="36" fill="#ffe27a" strokeWidth="3" />
      </g>
      <g transform="translate(204 68) scale(2)" color="#c96a00"><SunIcon className="!h-6 !w-6 !align-top" /></g>
      <g transform="rotate(-12 110 80)">
        <path d="M110 40l12 22 25-6-14 21 18 18-25 3 1 26-17-19-17 19 1-26-25-3 18-18-14-21 25 6z" fill="#ff4f9a" stroke="#4a0a2a" strokeWidth="4" strokeLinejoin="round" />
        <text x="110" y="92" textAnchor="middle" fontSize="26" fontWeight="900" fill="#fff" fontFamily="Arial, sans-serif">×3</text>
      </g>
    </svg>
  );
}

export default function HeroBanner() {
  const { t, lang, cat, href } = useI18n();
  const inApp = useInApp();
  const [index, setIndex] = useState(0);
  const touchX = useRef<number | null>(null);

  const gameSlide = (g: GameDefinition): Slide => ({
    key: g.slug,
    badge: `${isNewGame(g.slug) ? `${t("newBadge")} · ` : ""}SunQQ ${t("originalBadge")} · ${cat(g.category)}`,
    title: lang === "hi" ? g.hindiTitle : g.title,
    sub: lang === "en" ? g.tagline || g.description : lang === "hi" ? g.hindiDescription : g.tagline || g.description,
    cta: t("heroCupCta"),
    href: href(`/game/${g.slug}`),
    glow: g.accent,
    image: g.banner,
    thumb: g.thumb,
    onClick: () => recordPlay({ slug: g.slug, title: g.title, thumb: g.thumb }),
  });
  const originals = featuredFirst(forShell(allGames, inApp).filter((g) => g.exclusive && g.banner && !HERO_HIDDEN_SLUGS.includes(g.slug))).map(gameSlide);
  const promos: Slide[] = [
    { key: "drama", badge: t("heroDramaBadge"), title: t("heroDramaTitle"), sub: t("heroDramaSub"), cta: t("heroDramaCta"), href: "/recharge#redeem", glow: "#ff6ec7", bg: "linear-gradient(120deg,#2a0f3d 0%,#5a1f6e 50%,#1a0f2b 100%)", art: <KeyArt /> },
    { key: "first", badge: t("heroFirstBadge"), title: t("heroFirstTitle"), sub: t("heroFirstSub"), cta: t("heroFirstCta"), href: "/recharge", glow: "#f6c453", bg: "linear-gradient(120deg,#3a1f0c 0%,#7a2f3a 50%,#1a1024 100%)", art: <CoinArt /> },
  ];
  // 自研游戏在前，短剧 Key 活动插在第二张之后，首充放最后
  // 主推游戏连续排在最前，短剧 Key 活动插在前三张后面（主推多于 3 款时不把活动挤到太后）
  const lead = Math.min(3, Math.max(2, FEATURED_SLUGS.length));
  const slides: Slide[] = [...originals.slice(0, lead), promos[0], ...originals.slice(lead), ...(PAY_ENABLED ? [promos[1]] : [])];
  const n = slides.length;
  const go = (d: number) => setIndex((i) => (i + d + n) % n);

  return (
    <section className="k24-hero grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]" aria-roledescription="carousel">
      <div
        className="k24-hero-stage relative overflow-hidden rounded-3xl ring-1 ring-white/10 shadow-[0_18px_50px_rgba(0,0,0,.5)]"
        onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => { if (touchX.current === null) return; const dx = e.changedTouches[0].clientX - touchX.current; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); touchX.current = null; }}
      >
        <div className="flex transition-transform duration-700 ease-out" style={{ transform: `translateX(-${index * 100}%)` }}>
          {slides.map((s, i) => (
            <div key={s.key} data-slide={s.key} className="relative h-[228px] w-full shrink-0 sm:h-[340px] lg:h-[396px]" style={{ background: s.bg || "#150f20" }} aria-hidden={i !== index}>
              {s.image ? (
                <img src={s.image} alt="" loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "auto"} className="absolute inset-0 h-full w-full object-cover object-[68%_center]" />
              ) : (
                <div className="absolute inset-y-0 right-0 w-[62%] sm:w-[50%]">{s.art}</div>
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-[#0f0b15] via-[#0f0b15]/55 to-transparent" style={{ width: "72%" }} />
              <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#0f0b15]/80 to-transparent" />
              <div className="absolute inset-0 flex max-w-[66%] flex-col justify-end p-4 pb-9 pl-11 sm:max-w-[56%] sm:p-9 sm:pb-12 sm:pl-[4.5rem]">
                <span className="mb-2 w-fit max-w-full truncate rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-[#1a1024] sm:text-[11px]" style={{ background: s.image ? "linear-gradient(90deg,#ffd76a,#ff9a3d)" : s.glow }}>{s.badge}</span>
                <h2 className="text-[26px] font-black leading-[1.05] tracking-[-.03em] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,.6)] sm:text-5xl">{s.title}</h2>
                <p className="mt-1.5 line-clamp-2 text-xs leading-[1.45] text-[#e6dff2] sm:mt-3 sm:text-base">{s.sub}</p>
                <Link href={s.href} onClick={s.onClick} tabIndex={i === index ? 0 : -1} className="mt-3 flex w-fit items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ffd76a] to-[#ff7eb6] px-5 py-2.5 text-sm font-black text-[#2a0f24] shadow-[0_8px_28px_rgba(255,126,182,.45)] transition-transform hover:scale-105 sm:mt-5 sm:px-7 sm:py-3 sm:text-base">
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden><path d="M7 4.5v15l13-7.5z" /></svg>{s.cta}
                </Link>
              </div>
            </div>
          ))}
        </div>
        {/* 左右箭头：手机和电脑都显示，点一下翻一张（循环） */}
        {n > 1 && ([-1, 1] as const).map((d) => (
          <button
            key={d}
            onClick={() => go(d)}
            aria-label={d < 0 ? "Previous slide" : "Next slide"}
            className={`absolute top-1/2 z-20 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white ring-1 ring-white/25 backdrop-blur transition hover:scale-110 hover:bg-black/65 active:scale-95 sm:h-11 sm:w-11 ${d < 0 ? "left-1.5 sm:left-3" : "right-1.5 sm:right-3"}`}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 sm:h-5 sm:w-5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={d < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
            </svg>
          </button>
        ))}
        {/* 进度条式指示器：当前这一格走满就翻到下一张 */}
        <div className="absolute inset-x-4 bottom-3.5 z-20 flex gap-1.5 sm:inset-x-9 sm:bottom-5">
          {slides.map((s, i) => (
            <button key={s.key} onClick={() => setIndex(i)} aria-label={`Slide ${i + 1}`} className="h-1 flex-1 overflow-hidden rounded-full bg-white/25">
              {i === index && <span key={index} className="k24-hero-bar block h-full rounded-full bg-[#ffd76a]" style={{ animationDuration: `${DURATION}ms` }} onAnimationEnd={() => go(1)} />}
              {i < index && <span className="block h-full bg-white/70" />}
            </button>
          ))}
        </div>
      </div>

      {/* 右侧（手机在横幅下面）：阳光消耗排行榜前八 */}
      <SpendLeaderboard className="lg:h-[396px]" />
    </section>
  );
}
