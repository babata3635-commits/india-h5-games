"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n, type TKey } from "@/lib/i18n";

type Slide = { badge: TKey; title: TKey; sub: TKey; cta: TKey; href: string; bg: string; glow: string; art: string[] };
const SLIDES: Slide[] = [
  { badge: "heroFirstBadge", title: "heroFirstTitle", sub: "heroFirstSub", cta: "heroFirstCta", href: "/recharge", bg: "linear-gradient(120deg,#3a1f0c 0%,#6b2a3f 45%,#1a1024 100%)", glow: "#f6c453", art: ["☀️", "💰", "✨"] },
  { badge: "heroDramaBadge", title: "heroDramaTitle", sub: "heroDramaSub", cta: "heroDramaCta", href: "/recharge#redeem", bg: "linear-gradient(120deg,#2a0f3d 0%,#5a1f6e 45%,#120d19 100%)", glow: "#ff6ec7", art: ["🎬", "🎁", "🔑"] },
  { badge: "heroCupBadge", title: "heroCupTitle", sub: "heroCupSub", cta: "heroCupCta", href: "/game/super-ipl-cricket", bg: "linear-gradient(120deg,#0c2a3a 0%,#1f3f7a 45%,#120d19 100%)", glow: "#38e1ff", art: ["🏏", "🏎️", "🏆"] },
];

function Art({ slide }: { slide: Slide }) {
  return (
    <svg viewBox="0 0 400 300" className="absolute right-0 top-0 h-full w-[70%] max-w-[560px] opacity-90 sm:w-[55%]" aria-hidden>
      <defs>
        <radialGradient id={`g-${slide.glow}`} cx="60%" cy="45%" r="60%">
          <stop offset="0%" stopColor={slide.glow} stopOpacity=".55" />
          <stop offset="100%" stopColor={slide.glow} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="400" height="300" fill={`url(#g-${slide.glow})`} />
      {[70, 110, 150].map((r, i) => <circle key={r} cx="250" cy="140" r={r} fill="none" stroke={slide.glow} strokeOpacity={0.35 - i * 0.1} strokeWidth="2" strokeDasharray={i === 1 ? "6 10" : undefined} />)}
      <text x="250" y="170" fontSize="96" textAnchor="middle">{slide.art[0]}</text>
      <text x="130" y="90" fontSize="44" textAnchor="middle">{slide.art[1]}</text>
      <text x="350" y="250" fontSize="40" textAnchor="middle">{slide.art[2]}</text>
    </svg>
  );
}

export default function HeroBanner() {
  const { t } = useI18n();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchX = useRef<number | null>(null);
  const go = (d: number) => setIndex((i) => (i + d + SLIDES.length) % SLIDES.length);

  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => go(1), 5000);
    return () => window.clearInterval(id);
  }, [paused, index]);

  return (
    <section
      className="relative overflow-hidden rounded-3xl border border-[#3b2d60]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { if (touchX.current === null) return; const dx = e.changedTouches[0].clientX - touchX.current; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); touchX.current = null; }}
    >
      <div className="flex transition-transform duration-700 ease-out" style={{ transform: `translateX(-${index * 100}%)` }}>
        {SLIDES.map((s, i) => (
          <div key={s.title} className="relative min-h-[240px] w-full shrink-0 sm:min-h-[340px]" style={{ background: s.bg }} aria-hidden={i !== index}>
            <Art slide={s} />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0f0b15]/85 via-[#0f0b15]/40 to-transparent" />
            <div className="relative z-10 flex min-h-[240px] max-w-xl flex-col justify-end p-5 sm:min-h-[340px] sm:p-10">
              <span className="mb-3 w-fit rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[#1a1024]" style={{ background: s.glow }}>{t(s.badge)}</span>
              <h2 className="text-2xl font-black leading-[1.05] tracking-[-.04em] text-white sm:text-5xl">{t(s.title)}</h2>
              <p className="mt-3 max-w-md text-xs leading-5 text-[#ddd5eb] sm:text-base">{t(s.sub)}</p>
              <Link href={s.href} tabIndex={i === index ? 0 : -1} className="mt-5 w-fit rounded-xl bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-5 py-3 text-sm font-black text-white shadow-[0_8px_30px_rgba(231,85,167,.45)] transition-transform hover:scale-105">{t(s.cta)} →</Link>
            </div>
          </div>
        ))}
      </div>
      <button onClick={() => go(-1)} aria-label="Previous" className="absolute left-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-xl text-white backdrop-blur hover:bg-black/60 sm:grid">‹</button>
      <button onClick={() => go(1)} aria-label="Next" className="absolute right-3 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-xl text-white backdrop-blur hover:bg-black/60 sm:grid">›</button>
      <div className="absolute bottom-4 right-5 z-20 flex gap-2">
        {SLIDES.map((s, i) => <button key={s.title} onClick={() => setIndex(i)} aria-label={`Slide ${i + 1}`} className={`h-2 rounded-full transition-all ${i === index ? "w-7 bg-[#f6c453]" : "w-2 bg-white/40"}`} />)}
      </div>
    </section>
  );
}
