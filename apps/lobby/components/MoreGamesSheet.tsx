"use client";
// 游戏主页左上角「更多游戏」打开的列表：盖在游戏画面上（放在游戏框里，真全屏时也看得见），点封面直接换游戏。
import Link from "next/link";
import type { GameDefinition } from "@/data/games";
import { useI18n } from "@/lib/i18n";

export default function MoreGamesSheet({ games, onClose }: { games: GameDefinition[]; onClose: () => void }) {
  const { lang, href } = useI18n();
  const hi = lang === "hi";
  const title = { en: "More games", hi: "और गेम", hl: "Aur games" }[lang];
  return (
    <div role="dialog" aria-modal="true" aria-label={title} data-testid="more-games-sheet" className="absolute inset-0 z-30 flex touch-auto flex-col bg-[#0c1530]">
      <div className="flex shrink-0 items-center justify-between px-4 pb-2 pt-3">
        <h2 className="font-display text-xl font-black text-[#ffc93c]">{title}</h2>
        <button type="button" autoFocus onClick={onClose} aria-label={{ en: "Close", hi: "बंद करें", hl: "Band karo" }[lang]} data-testid="more-games-close" className="k24-round-btn text-lg font-black">×</button>
      </div>
      <ul className="mx-auto grid min-h-0 w-full max-w-3xl flex-1 auto-rows-max grid-cols-3 gap-2.5 overflow-y-auto overscroll-contain px-3 pb-3 sm:grid-cols-4">
        {games.map((g) => (
          <li key={g.slug}>
            <Link prefetch={false} href={href(`/game/${g.slug}`)} onClick={onClose} data-game={g.slug} className="block overflow-hidden rounded-2xl border border-[#2f4a82] bg-[#14234a] active:scale-95">
              <span className="block aspect-[3/4] overflow-hidden bg-[#1e3160]">
                {g.poster || g.thumb ? <img src={g.poster || g.thumb} alt="" loading="lazy" className="h-full w-full object-cover object-bottom" /> : <span className="grid h-full place-items-center text-3xl">{g.emoji}</span>}
              </span>
              <span className="block truncate px-1.5 py-1.5 text-center text-xs font-extrabold text-white">{hi && g.hindiTitle ? g.hindiTitle : g.title}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="shrink-0 px-3 pb-3 pt-1">
        <Link href={href("/")} data-testid="more-games-home" className="mx-auto block max-w-sm rounded-full bg-[linear-gradient(180deg,#ffd95a,#ff9f1c)] py-3 text-center text-base font-black text-[#4a2500]">{hi ? "होम पेज" : "Home page"}</Link>
      </div>
    </div>
  );
}
