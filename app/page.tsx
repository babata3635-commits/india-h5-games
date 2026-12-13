"use client";
import { useEffect, useMemo, useState } from "react";
import { games } from "@/data/games";
import GameCard from "@/components/GameCard";
import HeroBanner from "@/components/HeroBanner";
import PlayProgress from "@/components/PlayProgress";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";

const categories = ["All", "Cricket", "Ludo & Board", "Action", "Racing", "Puzzle", "Shooting"] as const;

export default function Home() {
  const { t, cat } = useI18n();
  const { openRedeem } = useUI();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("All");

  useEffect(() => {
    setQuery(new URLSearchParams(window.location.search).get("q") || "");
    const onSearch = (e: Event) => setQuery(String((e as CustomEvent).detail || ""));
    window.addEventListener("k24:search", onSearch);
    return () => window.removeEventListener("k24:search", onSearch);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return games.filter((g) => (category === "All" || g.category === category) && `${g.title} ${g.category} ${g.hindiTitle} ${(g.tags || []).join(" ")}`.toLowerCase().includes(q));
  }, [category, query]);
  const top = games.slice(0, 5);

  return (
    <main className="mx-auto max-w-7xl px-3 pb-14 pt-4 sm:px-6 sm:pt-6">
      <HeroBanner />

      <button onClick={openRedeem} className="k24-shimmer mt-4 flex w-full items-center gap-3 rounded-2xl border-2 border-[#f6c453]/80 bg-gradient-to-r from-[#3a2408] via-[#2a1030] to-[#17131f] p-4 text-left shadow-[0_0_28px_rgba(246,196,83,.3)]">
        <span className="text-3xl">🎁</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-black text-[#f6c453] sm:text-base">{t("redeemTitle")}</span>
          <span className="block text-xs text-[#ddd5eb]">{t("redeemHint")}</span>
        </span>
        <span className="shrink-0 rounded-xl bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-4 py-2 text-xs font-black text-white sm:px-5 sm:py-2.5">{t("redeemBtn")} →</span>
      </button>

      <div className="mt-5"><PlayProgress /></div>

      {!query && (
        <section className="mt-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xl font-black tracking-[-.03em] text-white">🔥 {t("topToday")}</h2>
            <span className="flex items-center gap-1 text-xs font-bold text-[#ff6ec7]"><span className="h-2 w-2 animate-pulse rounded-full bg-[#ff6ec7]" />Live</span>
          </div>
          <div className="hide-scrollbar -mx-3 flex snap-x gap-3 overflow-x-auto px-3 pb-2 sm:mx-0 sm:px-0">
            {top.map((g, i) => <div key={g.slug} className="w-[200px] shrink-0 snap-start sm:w-[230px]"><GameCard game={g} rank={i + 1} /></div>)}
          </div>
        </section>
      )}

      <div className="hide-scrollbar mt-7 flex gap-2 overflow-x-auto pb-2">
        {categories.map((c) => (
          <button key={c} onClick={() => setCategory(c)} className={`shrink-0 rounded-full border px-4 py-2 text-xs font-bold transition-colors ${category === c ? "border-[#e755a7] bg-[#e755a7] text-white" : "border-[#3b2d60] bg-[#17131f] text-[#aaa0bf] hover:text-white"}`}>{cat(c)}</button>
        ))}
      </div>

      <div className="mt-6 flex items-end justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[.18em] text-[#e755a7]">{t("freshDrops")}</p>
          <h2 className="mt-1 text-2xl font-black tracking-[-.04em] text-white">{query ? `“${query}”` : t("popular")}</h2>
        </div>
        <span className="text-xs text-[#8f83a8]">{filtered.length} {t("titles")}</span>
      </div>
      {filtered.length === 0 ? (
        <p className="mt-10 text-center text-sm text-[#8f83a8]">{t("noResults")}</p>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {filtered.map((g) => <GameCard key={g.slug} game={g} />)}
        </div>
      )}
    </main>
  );
}
