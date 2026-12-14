"use client";
import Link from "next/link";
import type { GameDefinition } from "@/data/games";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { getFavorites, recordPlay, toggleFavorite, useStore } from "@/lib/store";

export default function GameCard({ game, rank }: { game: GameDefinition; rank?: number; hindi?: boolean }) {
  const { lang, t, cat } = useI18n();
  const { install, toast } = useUI();
  const favs = useStore(getFavorites, [] as string[]);
  const fav = favs.includes(game.slug);
  const title = lang === "hi" ? game.hindiTitle : game.title;

  async function share() {
    const url = `${window.location.origin}/game/${game.slug}`;
    const text = `${game.emoji} ${title} — play free on KHELO24!`;
    if (navigator.share) { try { await navigator.share({ title, text, url }); } catch { /* cancelled */ } return; }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener,noreferrer");
  }
  function favorite() { const added = toggleFavorite(game.slug); toast(added ? t("favAdded") : t("favRemoved")); }

  return (
    <div className="game-card group relative overflow-hidden rounded-xl border border-[#29233a] bg-[#17131f] transition-all hover:-translate-y-1 hover:border-[#e755a7] hover:shadow-[0_10px_30px_rgba(231,85,167,.2)]">
      <Link href={`/game/${game.slug}`} onClick={() => recordPlay({ slug: game.slug, title: game.title, thumb: game.thumb })} className="block">
        <div className="relative aspect-[1.35] overflow-hidden" style={{ background: `radial-gradient(circle at 75% 20%, ${game.accent} 0%, #17131f 68%)` }}>
          {game.thumb && <img src={game.thumb} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" loading="lazy" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />}
          <div className="absolute inset-0 bg-gradient-to-t from-[#17131f] via-transparent to-transparent" />
          <span className="absolute bottom-3 left-3 text-5xl drop-shadow-md transition-transform group-hover:scale-110">{game.emoji}</span>
          {rank && <span className="absolute left-3 top-2 text-3xl font-black italic text-white/90 drop-shadow">{rank}</span>}
          {game.exclusive && <span className="absolute left-1/2 top-2 -translate-x-1/2 rounded-full bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-2.5 py-1 text-[10px] font-black text-white shadow-lg">Exclusive · Sun VIP</span>}
          <span className="absolute right-3 top-3 rounded-full bg-[#2a2037]/90 px-2 py-1 text-[10px] font-bold text-[#f6c453]">● {game.views || "New"}</span>
        </div>
        <div className="px-3 pt-3">
          <div className="text-[10px] font-bold uppercase tracking-[.14em] text-[#8f83a8]">{cat(game.category)}</div>
          <h3 className="mt-1 truncate text-base font-black text-white">{title}</h3>
        </div>
      </Link>
      <div className="flex items-center justify-between gap-1 p-3">
        <div className="flex gap-1">
          <button onClick={favorite} aria-label={t("fav")} title={t("fav")} className={`grid h-8 w-8 place-items-center rounded-full border text-sm ${fav ? "border-[#e755a7] bg-[#e755a7]/20 text-[#ff6ec7]" : "border-[#3b2d60] text-[#aaa0bf] hover:text-white"}`}>{fav ? "♥" : "♡"}</button>
          <button onClick={share} aria-label={t("share")} title={t("share")} className="grid h-8 w-8 place-items-center rounded-full border border-[#3b2d60] text-sm text-[#aaa0bf] hover:text-[#25d366]">↗</button>
          <button onClick={install} aria-label={t("install")} title={t("install")} className="grid h-8 w-8 place-items-center rounded-full border border-[#3b2d60] text-sm text-[#aaa0bf] hover:text-[#38e1ff]">⤓</button>
        </div>
        <Link href={`/game/${game.slug}`} onClick={() => recordPlay({ slug: game.slug, title: game.title, thumb: game.thumb })} className="rounded-full bg-[#e755a7] px-3 py-1.5 text-xs font-black text-white">{t("play")}</Link>
      </div>
    </div>
  );
}
