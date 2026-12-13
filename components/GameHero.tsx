"use client";
// OpenDrama-style game detail: 9:16 hero poster, play CTA, like/fav/share bar,
// live Sun-earn hint, info grid and collapsible FAQ.
import Link from "next/link";
import { useEffect, useState } from "react";
import type { GameDefinition } from "@/data/games";
import { POSTERS } from "@/lib/posters";
import { getFavorites, toggleFavorite, useStore } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";

const LIKES_KEY = "k24_game_likes";
function getLikes(): string[] { if (typeof window === "undefined") return []; try { return JSON.parse(localStorage.getItem(LIKES_KEY) || "[]"); } catch { return []; } }

export default function GameHero({ game }: { game: GameDefinition }) {
  const { t, cat } = useI18n();
  const { toast } = useUI();
  const favs = useStore(getFavorites, [] as string[]);
  const [likes, setLikes] = useState<string[]>([]);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setLikes(getLikes()); setMounted(true); }, []);
  const fav = favs.includes(game.slug);
  const liked = likes.includes(game.slug);
  const poster = game.thumb || POSTERS[game.slug];
  const title = game.title;
  const tagline = game.tagline || game.description;
  const tag = `${cat(game.category)} · ${game.tags?.[0] || game.category}`;

  function like() {
    const next = liked ? likes.filter((s) => s !== game.slug) : [...likes, game.slug];
    setLikes(next); localStorage.setItem(LIKES_KEY, JSON.stringify(next));
    toast(liked ? "已取消点赞" : "感谢点赞 ♥");
  }
  function favorite() { const added = toggleFavorite(game.slug); toast(added ? t("favAdded") : t("favRemoved")); }
  async function share() {
    const url = `${window.location.origin}/game/${game.slug}`;
    const text = `${game.emoji} ${title} — play free on KHELO24!`;
    if (navigator.share) { try { await navigator.share({ title, text, url }); } catch { return; } return; }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener,noreferrer");
  }

  return (
    <section className="relative overflow-hidden rounded-3xl border border-[#29233a]" style={{ background: `radial-gradient(120% 90% at 85% 0%, ${game.accent}26 0%, #120d19 55%)` }}>
      <div className="flex flex-col gap-5 p-5 sm:flex-row sm:p-8">
        {/* 9:16 vertical poster with hover glow */}
        <div className="group relative mx-auto w-44 shrink-0 overflow-hidden rounded-2xl border-2 border-[#3b2d60] shadow-[0_20px_60px_rgba(0,0,0,.6)] transition-all hover:-translate-y-1 hover:border-[#e755a7] hover:shadow-[0_0_50px_rgba(231,85,167,.35)] sm:mx-0 sm:w-52">
          <div className="aspect-[9/16] w-full">
            {poster ? <img src={poster} alt={title} className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-7xl" style={{ background: `${game.accent}22` }}>{game.emoji}</div>}
          </div>
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
          <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-1 text-[10px] font-black text-[#f6c453]">● {game.views || "New"}</span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest" style={{ background: `${game.accent}2e`, color: game.accent }}>{tag}</span>
            {game.compliance && <span className="rounded-full border border-[#3b2d60] px-3 py-1 text-[10px] font-bold text-[#8f83a8]">{game.compliance}</span>}
          </div>
          <h1 className="mt-3 text-3xl font-black leading-[1.02] tracking-[-.04em] text-white sm:text-5xl">{title}</h1>
          <p className="mt-2 max-w-xl text-sm font-bold leading-6 text-[#c5bbd4] sm:text-base">{tagline}</p>
          <p className="mt-1 max-w-xl text-xs leading-5 text-[#8f83a8]">{game.description}</p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Link href="#play" className="rounded-2xl bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-8 py-3.5 text-sm font-black text-white shadow-[0_10px_30px_rgba(231,85,167,.4)] transition-transform hover:scale-105">{t("play")} Now ▸</Link>
            <button onClick={like} aria-pressed={liked} className={`flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-xs font-black transition-colors ${liked ? "border-[#e755a7] bg-[#e755a7]/15 text-[#ff6ec7]" : "border-[#3b2d60] text-[#aaa0bf] hover:text-white"}`}>👍 {mounted && liked ? "Liked" : "Like"}</button>
            <button onClick={favorite} aria-pressed={fav} className={`flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-xs font-black transition-colors ${fav ? "border-[#f6c453] bg-[#2a1d12] text-[#f6c453]" : "border-[#3b2d60] text-[#aaa0bf] hover:text-white"}`}>{fav ? "♥" : "♡"} {t("tabFavs")}</button>
            <button onClick={share} className="flex items-center gap-1.5 rounded-full border border-[#3b2d60] px-4 py-2.5 text-xs font-black text-[#aaa0bf] hover:border-[#25d366] hover:text-[#25d366]">↗ WhatsApp</button>
          </div>

          <p className="mt-4 rounded-xl border border-[#f6c453]/25 bg-[#f6c453]/5 px-4 py-2.5 text-xs font-bold text-[#f6c453]">⚡ 浏览器里直接玩，免下载 · 充值后每玩 5 分钟 +15 阳光</p>
        </div>
      </div>
    </section>
  );
}
