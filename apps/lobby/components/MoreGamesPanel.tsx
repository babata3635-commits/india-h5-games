"use client";
// 电脑端竖屏游戏右侧：6 个其他自研游戏的卡片（2 列 × 3 行），点了直接换游戏。左侧是挂屏广告。全屏时不显示。
import Link from "next/link";
import DeferImg from "@/components/DeferImg";
import type { GameDefinition } from "@/data/games";
import { useI18n } from "@/lib/i18n";

export default function MoreGamesPanel({ games, className = "" }: { games: GameDefinition[]; className?: string }) {
  const { lang } = useI18n();
  const hi = lang === "hi";
  return (
    <aside className={`relative rounded-2xl border border-[#2f4a82] bg-[#14234a] ${className}`} data-testid="more-games-panel" aria-label="More games">
      {/* 绝对定位：高度跟着游戏框走，海报图片不会把这一行撑高 */}
      <div className="absolute inset-0 flex flex-col p-2.5">
      <div className="mb-2 px-0.5 text-[11px] font-black uppercase tracking-widest text-[#8a9bc4]">{{ en: "More games", hi: "और गेम", hl: "Aur games" }[lang]}</div>
      <ul className="grid min-h-0 flex-1 grid-cols-2 grid-rows-3 gap-2">
        {games.map((g) => (
          <li key={g.slug} className="min-h-0">
            <Link prefetch={false} href={`${hi ? "/hi" : ""}/game/${g.slug}`} className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#253a68] bg-[#0f1a38] transition hover:border-[#ff8a1f]" data-game={g.slug}>
              <span className="block min-h-0 flex-1 overflow-hidden bg-[#1e3160]">
                {g.poster || g.thumb ? <DeferImg src={g.poster || g.thumb} loading="lazy" className="h-full w-full object-cover object-bottom transition group-hover:scale-105" /> : <span className="grid h-full place-items-center text-3xl">{g.emoji}</span>}
              </span>
              <span className="block shrink-0 truncate px-1.5 py-1 text-[11px] font-extrabold text-white">{hi && g.hindiTitle ? g.hindiTitle : g.title}</span>
            </Link>
          </li>
        ))}
      </ul>
      </div>
    </aside>
  );
}
