"use client";
// Info block under the stage: action bar, poster, title, description, FAQ.
// (The game stage itself sits above this at the top of the page.)
import { useEffect, useState } from "react";
import type { GameDefinition } from "@/data/games";
import { getFavorites, toggleFavorite, useStore } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import PosterImage from "@/components/PosterImage";
import SunItemsStrip from "@/components/SunItemsStrip";

const LIKES_KEY = "k24_game_likes";
function getLikes(): string[] { if (typeof window === "undefined") return []; try { return JSON.parse(localStorage.getItem(LIKES_KEY) || "[]"); } catch { return []; } }

export default function GameInfoBlock({ game }: { game: GameDefinition }) {
  const { t, cat, lang } = useI18n();
  const { toast } = useUI();
  const favs = useStore(getFavorites, [] as string[]);
  const [likes, setLikes] = useState<string[]>([]);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => { setLikes(getLikes()); setMounted(true); }, []);
  const fav = favs.includes(game.slug);
  const liked = likes.includes(game.slug);
  // 自研游戏有印地语标题和简介；第三方游戏只有英文
  const hindi = lang === "hi" && !!game.exclusive;
  const title = hindi ? game.hindiTitle : game.title;
  const description = hindi ? game.hindiDescription : game.description;
  const tagline = hindi ? "" : game.tagline || game.description;
  const tag = `${cat(game.category)} · ${game.tags?.[0] || game.category}`;

  function like() {
    const next = liked ? likes.filter((s) => s !== game.slug) : [...likes, game.slug];
    setLikes(next); localStorage.setItem(LIKES_KEY, JSON.stringify(next));
    toast(liked ? "Like removed" : "Thanks for the like ♥");
  }
  function favorite() { const added = toggleFavorite(game.slug); toast(added ? t("favAdded") : t("favRemoved")); }
  async function share() {
    const url = `${window.location.origin}/game/${game.slug}`;
    const text = `${game.emoji} ${title} — play free on KHELO24!`;
    if (navigator.share) { try { await navigator.share({ title, text, url }); } catch { return; } return; }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener,noreferrer");
  }

  const FAQS = [
    { q: "Is the game free to play?", a: `Yes. ${title} runs free in your browser on KHELO24 — no download, no install. Optional Sun-value items are the only purchases, and Sun is a virtual currency.` },
    { q: "Which devices and platforms are supported?", a: "Any modern browser: Android phones and tablets, iPhone Safari, and desktop Chrome/Edge/Firefox. Low-end phones are fine — the game streams instantly over 4G." },
    { q: "How do I control the game?", a: "On phones use touch taps and swipes; on desktop use the mouse or keyboard. Most games show an on-screen guide for the first round." },
    { q: "Portrait or landscape?", a: "Both work. The stage auto-fits your screen, and the Full Screen button gives you a distraction-free view." },
    game.sdkGameId
      ? { q: "How do I use Sun in this game?", a: "Redeem a Key from the short-drama site with the 🎁 Key button to get Sun. Inside the game, tap an item such as Revive; you see the price and confirm before any Sun is spent." }
      : { q: "How does the Sun reward work?", a: "Keep playing in the tab — every 5 minutes of active play adds Sun to your wallet automatically. Top up to earn +15 Sun per 5-minute streak." },
  ];

  return (
    <section className="mt-5">
      {/* action bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#29233a] bg-[#17131f] p-4">
        <button onClick={like} aria-pressed={liked} className={`flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-xs font-black transition-colors ${liked ? "border-[#e755a7] bg-[#e755a7]/15 text-[#ff6ec7]" : "border-[#3b2d60] text-[#aaa0bf] hover:text-white"}`}>👍 {mounted && liked ? "Liked" : "Like"}</button>
        <button onClick={favorite} aria-pressed={fav} className={`flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-xs font-black transition-colors ${fav ? "border-[#f6c453] bg-[#2a1d12] text-[#f6c453]" : "border-[#3b2d60] text-[#aaa0bf] hover:text-white"}`}>{fav ? "♥" : "♡"} {t("tabFavs")}</button>
        <button onClick={share} className="flex items-center gap-1.5 rounded-full border border-[#3b2d60] px-4 py-2.5 text-xs font-black text-[#aaa0bf] hover:border-[#25d366] hover:text-[#25d366]">↗ WhatsApp</button>
        <span className="ml-auto hidden text-[10px] font-bold text-[#756b88] sm:block">{game.provider} · {game.views || "New"} plays</span>
      </div>

      {/* poster + title + copy */}
      <div className="mt-4 grid gap-5 sm:grid-cols-[220px_1fr]">
        <div className="mx-auto w-44 shrink-0 overflow-hidden rounded-2xl border-2 border-[#3b2d60] shadow-[0_20px_60px_rgba(0,0,0,.6)] transition-all hover:-translate-y-1 hover:border-[#e755a7] hover:shadow-[0_0_50px_rgba(231,85,167,.35)] sm:mx-0 sm:w-full">
          <div className="aspect-[9/16] w-full">
            {/* 自研游戏：竖版海报按 slug 放在 public/posters，没有就退回封面 */}
            <PosterImage srcs={[game.exclusive ? `/posters/${game.slug}.webp` : undefined, game.poster, game.exclusive ? `/covers/${game.slug}.webp` : undefined, game.thumb]} alt={title} className="h-full w-full object-cover" fallback={<div className="grid h-full place-items-center text-7xl" style={{ background: `${game.accent}22` }}>{game.emoji}</div>} />
          </div>
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest" style={{ background: `${game.accent}2e`, color: game.accent }}>{tag}</span>
            {game.compliance && <span className="rounded-full border border-[#3b2d60] px-3 py-1 text-[10px] font-bold text-[#8f83a8]">{game.compliance}</span>}
          </div>
          <h1 className="mt-3 text-3xl font-black leading-[1.02] tracking-[-.04em] text-white sm:text-4xl">{title}</h1>
          {tagline && <p className="mt-2 text-sm font-bold leading-6 text-[#c5bbd4]">{tagline}</p>}
          <p className="mt-2 text-xs leading-5 text-[#8f83a8]">{description}</p>
          {!game.sdkGameId && <p className="mt-3 rounded-xl border border-[#f6c453]/25 bg-[#f6c453]/5 px-4 py-2.5 text-xs font-bold text-[#f6c453]">⚡ Play right in your browser, no download · After a top-up, earn +15 Sun for every 5 minutes of play</p>}
        </div>
      </div>

      {game.sdkGameId && <SunItemsStrip gameId={game.sdkGameId} items={game.sunItems} />}

      {/* FAQ */}
      <div className="mt-5 rounded-2xl border border-[#29233a] bg-[#17131f] p-5">
        <h2 className="text-sm font-black uppercase tracking-widest text-[#8f83a8]">FAQ</h2>
        <div className="mt-3 divide-y divide-[#29233a]">
          {FAQS.map((f, i) => (
            <div key={f.q}>
              <button onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} className="flex w-full items-center justify-between gap-3 py-3.5 text-left">
                <span className="text-sm font-black text-white">{f.q}</span>
                <span className={`shrink-0 text-[#e755a7] transition-transform ${open === i ? "rotate-45" : ""}`}>✚</span>
              </button>
              {open === i && <p className="pb-4 text-xs leading-6 text-[#aaa0bf]">{f.a}</p>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
