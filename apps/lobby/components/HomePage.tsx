"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { allGames as games, type GameDefinition } from "@/data/games";
import GameCard, { GameCover, OriginalBadge } from "@/components/GameCard";
import HeroBanner from "@/components/HeroBanner";
import PlayProgress from "@/components/PlayProgress";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { getHistory, recordPlay, useStore, type HistoryItem } from "@/lib/store";
import { featuredFirst } from "@/lib/game-art";

const categories = ["All", "Prediction", "Cricket", "Ludo & Board", "Action", "Racing", "Puzzle", "Shooting"] as const;
const ROW_LIMIT = 12;

const ICONS: Record<string, ReactNode> = {
  All: <><rect x="4" y="4" width="7" height="7" rx="2" /><rect x="13" y="4" width="7" height="7" rx="2" /><rect x="4" y="13" width="7" height="7" rx="2" /><rect x="13" y="13" width="7" height="7" rx="2" /></>,
  Cricket: <><path d="m13.5 4.5 3 3-8 8-3-3z" /><path d="m6 14-2.5 2.5" /><circle cx="17.5" cy="17.5" r="2.5" /></>,
  "Ludo & Board": <><rect x="4" y="4" width="16" height="16" rx="4" /><circle cx="9" cy="9" r="1" fill="currentColor" /><circle cx="15" cy="15" r="1" fill="currentColor" /><circle cx="15" cy="9" r="1" fill="currentColor" /><circle cx="9" cy="15" r="1" fill="currentColor" /></>,
  Action: <path d="M13 3 5 13.5h6L10 21l8-10.5h-6z" />,
  Racing: <><path d="M5 21V4" /><path d="M5 5c5-3 8 3 13 0v8c-5 3-8-3-13 0" /></>,
  Puzzle: <path d="M9 4h6v3a2 2 0 1 0 4 0h1v6h-3a2 2 0 1 0 0 4h3v3H4v-6h3a2 2 0 1 0 0-4H4V7h5z" transform="translate(1.5 1.5) scale(.86)" />,
  Prediction: <><path d="M12 3 4 12l8 9 8-9z" /><path d="M12 3v18M4 12h16" /></>,
  Shooting: <><circle cx="12" cy="12" r="7.5" /><circle cx="12" cy="12" r="2.5" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /></>,
};
function CatIcon({ name }: { name: string }) {
  return <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ICONS[name]}</svg>;
}

function SectionHead({ title, sub, action }: { title: ReactNode; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-lg font-black tracking-[-.02em] text-white sm:text-xl"><span className="h-5 w-1.5 shrink-0 rounded-full bg-gradient-to-b from-[#ffd76a] to-[#e755a7]" />{title}</h2>
        {sub && <p className="mt-1 truncate pl-3.5 text-xs text-[#9b8fb5]">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/** 横向滑动的一行；手机上出血到屏幕边缘 */
function Row({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`hide-scrollbar -mx-3 flex snap-x scroll-px-3 gap-3 overflow-x-auto px-3 pb-2 sm:-mx-6 sm:scroll-px-6 sm:px-6 ${className}`}>{children}</div>;
}

function RankCard({ game, rank }: { game: GameDefinition; rank: number }) {
  const { lang, cat, href } = useI18n();
  const title = lang === "hi" ? game.hindiTitle : game.title;
  return (
    <Link href={href(`/game/${game.slug}`)} onClick={() => recordPlay({ slug: game.slug, title: game.title, thumb: game.thumb })} className="group relative block w-[214px] shrink-0 snap-start pl-[42px] sm:w-[250px]">
      <span className="relative block overflow-hidden rounded-2xl ring-1 ring-white/10 shadow-[0_10px_30px_rgba(0,0,0,.45)]">
        <GameCover game={game} className="aspect-[4/3]" eager />
        {game.exclusive && <OriginalBadge className="absolute right-2 top-2" />}
      </span>
      {/* 名次压在封面左下角，不挡标题 */}
      <span className={`k24-rank ${rank === 1 ? "k24-rank-1" : ""} pointer-events-none absolute bottom-[46px] left-0 w-[58px] text-center text-[84px]`}>{rank}</span>
      <span className="mt-2 block truncate pl-1 text-sm font-extrabold text-white">{title}</span>
      <span className="block truncate pl-1 text-[10px] font-bold uppercase tracking-[.1em] text-[#8f83a8]">{cat(game.category)}</span>
    </Link>
  );
}

export default function Home() {
  const { t, cat, lang, href } = useI18n();
  const { openRedeem } = useUI();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("All");
  const history = useStore(getHistory, [] as HistoryItem[]);
  // 分类条吸在页头下面：页头高度随屏宽变化，量出来
  const [headerH, setHeaderH] = useState(0);
  useEffect(() => {
    const header = document.querySelector("header");
    if (!header) return;
    const measure = () => setHeaderH(header.getBoundingClientRect().height);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(header);
    return () => ro.disconnect();
  }, []);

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

  const originals = useMemo(() => featuredFirst(games.filter((g) => g.exclusive)), []);
  // Top 5：自研和第三方交替，榜单不至于全是同一类
  const top = useMemo(() => {
    const rest = games.filter((g) => !g.exclusive);
    const mixed: GameDefinition[] = [];
    for (let i = 0; mixed.length < 5 && (originals[i] || rest[i]); i++) {
      if (originals[i]) mixed.push(originals[i]);
      if (rest[i]) mixed.push(rest[i]);
    }
    return mixed.slice(0, 5);
  }, [originals]);
  const rows = useMemo(() => categories.slice(1).map((c) => ({ name: c, list: games.filter((g) => g.category === c) })).filter((r) => r.list.length >= 2), []);
  const recent = useMemo(() => history.map((h) => games.find((g) => g.slug === h.slug)).filter((g): g is GameDefinition => !!g).slice(0, 10), [history]);

  const browsing = !query && category === "All";
  function pick(c: string) {
    setCategory(c);
    if (c !== "All") requestAnimationFrame(() => document.getElementById("games")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  return (
    <main className="mx-auto max-w-7xl px-3 pb-16 pt-3 sm:px-6 sm:pt-6">
      {!query && <HeroBanner />}

      {/* Key 兑换 + 游玩奖励：紧跟轮播 */}
      {!query && (
        <section className="mt-3 grid gap-3 lg:grid-cols-2" data-testid="sun-strip">
          <button onClick={openRedeem} className="k24-shimmer flex w-full items-center gap-3 rounded-2xl bg-gradient-to-r from-[#3a2408] via-[#2a1030] to-[#1b1527] p-3 text-left ring-1 ring-[#f6c453]/60">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#ffd76a] to-[#ff9a3d] text-[#4a2500]">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="8" cy="15" r="4.5" /><path d="m11.5 11.5 8-8M16 7l3 3M13.5 9.5l2 2" /></svg>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-black text-[#ffd76a]">{t("redeemTitle")}</span>
              <span className="block truncate text-[11px] text-[#cbbfe0]">{t("redeemSub")}</span>
            </span>
            <span className="shrink-0 rounded-full bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-4 py-2 text-xs font-black text-white">{t("redeemBtn")}</span>
          </button>
          <PlayProgress />
        </section>
      )}

      {/* 分类：吸顶，随时切换 */}
      <nav id="games" aria-label="Categories" style={{ top: headerH, scrollMarginTop: headerH }} className="sticky z-30 -mx-3 mt-3 bg-[#120d1a]/80 px-3 py-2.5 backdrop-blur-md sm:-mx-6 sm:px-6">
        <div className="hide-scrollbar flex gap-2 overflow-x-auto">
          {categories.map((c) => (
            <button key={c} onClick={() => pick(c)} aria-pressed={category === c} className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold transition-colors ${category === c ? "bg-gradient-to-r from-[#ffd76a] to-[#ff7eb6] text-[#2a0f24] shadow-[0_4px_18px_rgba(255,126,182,.35)]" : "bg-[#1b1527] text-[#b9aed0] ring-1 ring-[#2f2644] hover:text-white"}`}>
              <CatIcon name={c} />{cat(c)}
            </button>
          ))}
        </div>
      </nav>

      {browsing ? (
        <>
          {originals.length > 0 && (
            <section className="mt-4" data-testid="originals">
              <SectionHead title={t("originals")} sub={t("originalsSub")} />
              <Row className="lg:grid lg:grid-cols-4 lg:overflow-visible">
                {originals.map((g) => <div key={g.slug} className={`shrink-0 snap-start lg:w-auto ${originals.length === 1 ? "w-full sm:w-[340px]" : "w-[78%] max-w-[330px] sm:w-[300px]"}`}><GameCard game={g} variant="feature" eager /></div>)}
              </Row>
            </section>
          )}

          <section className="mt-7" data-testid="top5">
            <SectionHead title={t("topToday")} action={<span className="flex items-center gap-1.5 rounded-full bg-[#ff6ec7]/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-[#ff8fd3]"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff6ec7]" />Live</span>} />
            <Row className="gap-2 pt-1">{top.map((g, i) => <RankCard key={g.slug} game={g} rank={i + 1} />)}</Row>
          </section>

          {recent.length > 0 && (
            <section className="mt-7">
              <SectionHead title={t("continuePlaying")} />
              <Row>{recent.map((g) => (
                <Link key={g.slug} href={href(`/game/${g.slug}`)} className="group w-[104px] shrink-0 snap-start">
                  <GameCover game={g} className="aspect-square rounded-2xl ring-1 ring-white/10" />
                  <span className="mt-1.5 block truncate text-xs font-bold text-[#e6dff2]">{lang === "hi" ? g.hindiTitle : g.title}</span>
                </Link>
              ))}</Row>
            </section>
          )}

          {rows.map((r) => (
            <section key={r.name} className="mt-7" data-row={r.name}>
              <SectionHead
                title={<><span className="text-[#ff8fd3]"><CatIcon name={r.name} /></span>{cat(r.name)}</>}
                action={<button onClick={() => pick(r.name)} className="shrink-0 rounded-full bg-[#1b1527] px-3 py-1.5 text-[11px] font-extrabold text-[#d9cfee] ring-1 ring-[#2f2644] hover:text-white">{t("seeAll")} {r.list.length} ›</button>}
              />
              <Row>{r.list.slice(0, ROW_LIMIT).map((g) => <div key={g.slug} className="w-[150px] shrink-0 snap-start sm:w-[190px]"><GameCard game={g} /></div>)}</Row>
            </section>
          ))}

          <section className="mt-8">
            <SectionHead title={t("allGames")} action={<span className="text-xs text-[#8f83a8]">{games.length} {t("titles")}</span>} />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{games.map((g) => <GameCard key={g.slug} game={g} />)}</div>
          </section>
        </>
      ) : (
        <section className="mt-4 min-h-[60vh]">
          <SectionHead title={query ? `“${query}”` : cat(category)} action={<span className="text-xs text-[#8f83a8]">{filtered.length} {t("titles")}</span>} />
          {filtered.length === 0 ? (
            <p className="mt-10 text-center text-sm text-[#8f83a8]">{t("noResults")}</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{filtered.map((g, i) => <GameCard key={g.slug} game={g} eager={i < 6} />)}</div>
          )}
        </section>
      )}
    </main>
  );
}
