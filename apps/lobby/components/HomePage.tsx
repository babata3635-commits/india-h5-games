"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { allGames, type GameDefinition } from "@/data/games";
import { forShell } from "@/lib/app-shell";
import { useInApp } from "@/lib/use-in-app";
import GameCard, { GameCover, NewCorner } from "@/components/GameCard";
import InstallCloud from "@/components/InstallCloud";
import { Snowfall, XmasLights } from "@/components/Xmas";
import HeroBanner from "@/components/HeroBanner";
import { OnlineBadge, PlayingBadge } from "@/components/HypeBits";
import NoticeBar from "@/components/NoticeBar";
import ScrollRow from "@/components/ScrollRow";
import { MobileRecordEntry } from "@/components/RecordBoardSlots";
import { TaskHallChip, TaskHallEntry } from "@/components/TaskHall";
import { TASK_HALL, RECORD_BOARD } from "@/lib/features";
import { useI18n } from "@/lib/i18n";
import { recordPlay } from "@/lib/store";
import { featuredFirst } from "@/lib/game-art";

// 竞猜类全部下架时（12-29 起）不显示 Prediction 分类
const hasWager = allGames.some((g) => g.category === "Prediction");
const categories = ["All", "Prediction", "Cricket", "Ludo & Board", "Action", "Racing", "Puzzle", "Shooting"] as const;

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
        <h2 className="flex items-center gap-2.5 text-xl text-white sm:text-2xl"><span className="k24-gem shrink-0" aria-hidden />{title}</h2>
        {sub && <p className="mt-1 truncate pl-3.5 text-xs text-[#93a3c9]">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

function RankCard({ game, rank }: { game: GameDefinition; rank: number }) {
  const { lang, cat, href } = useI18n();
  const title = lang === "hi" ? game.hindiTitle : game.title;
  return (
    <Link href={href(`/game/${game.slug}`)} onClick={() => recordPlay({ slug: game.slug, title: game.title, thumb: game.thumb })} className="group relative block w-[222px] shrink-0 snap-start pl-[50px] sm:w-[260px] xl:w-0 xl:flex-1">
      <span className="relative block overflow-hidden rounded-2xl ring-1 ring-white/10 shadow-[0_10px_30px_rgba(0,0,0,.45)]">
        <GameCover game={game} className="aspect-[4/3]" eager />
        <NewCorner game={game} className="absolute right-2 top-2" />
      </span>
      {/* 名次压在封面左下角，不挡标题 */}
      <span className={`k24-rank pointer-events-none absolute bottom-[50px] left-0 w-[48px] text-center text-[72px]`}>{rank}</span>
      <span className="mt-2 block truncate pl-1 text-sm font-extrabold text-white">{title}</span>
      <PlayingBadge game={game} inline className="pl-1" fallback={<span className="block truncate pl-1 text-[10px] font-bold uppercase tracking-[.1em] text-[#8a9bc4]">{cat(game.category)}</span>} />
    </Link>
  );
}

export default function Home() {
  const { t, cat } = useI18n();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("All");
  // 安卓 App 里不列竞猜类游戏
  const inApp = useInApp();
  const games = useMemo(() => forShell(allGames, inApp), [inApp]);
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
  }, [category, query, games]);

  const originals = useMemo(() => featuredFirst(games.filter((g) => g.exclusive)), [games]);
  // Top 5：只放自研游戏（主推排最前）
  const top = useMemo(() => originals.slice(0, 5), [originals]);
  // 外接（第三方）游戏默认收起，点"全部游戏"才显示
  const external = useMemo(() => games.filter((g) => !g.exclusive), [games]);
  const [showExternal, setShowExternal] = useState(false);

  const browsing = !query && category === "All";
  function pick(c: string) {
    setCategory(c);
    if (c !== "All") requestAnimationFrame(() => document.getElementById("games")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  return (
    <>
    <div className="relative"><XmasLights /></div>
    <main className="mx-auto max-w-7xl px-3 pb-16 pt-3 sm:px-6 sm:pt-6">
      {!query && <HeroBanner />}

      {/* 任务大厅（只在接了 sun-api 时显示，见 lib/features.ts）和记录榜：手机上同一行各一半，点开弹窗；
          电脑上这一行不显示：记录榜在横幅右侧，任务大厅缩成分类条右边的按钮 */}
      {!query && (TASK_HALL || RECORD_BOARD) && (
        <div className="mt-3 grid auto-cols-fr grid-flow-col gap-2.5 lg:hidden" data-testid="home-entries">
          {TASK_HALL && <TaskHallEntry />}
          {RECORD_BOARD && <MobileRecordEntry />}
        </div>
      )}
      {!query && <NoticeBar />}

      {/* 分类：吸顶，随时切换 */}
      <nav id="games" aria-label="Categories" style={{ top: headerH, scrollMarginTop: headerH }} className="sticky z-30 -mx-3 mt-3 bg-[#0c1530]/80 px-3 py-2.5 backdrop-blur-md sm:-mx-6 sm:px-6 lg:flex lg:items-center lg:gap-4">
        <div className="hide-scrollbar flex gap-2 overflow-x-auto lg:min-w-0 lg:gap-1.5 xl:gap-2 lg:flex-1 lg:pb-1">
          {categories.filter((c) => c !== "Prediction" || (!inApp && hasWager)).map((c) => (
            <button key={c} onClick={() => pick(c)} aria-pressed={category === c} className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold transition-colors lg:px-3 lg:text-[13px] xl:px-3.5 ${category === c ? "k24-candy !text-xs lg:!text-[13px]" : "bg-[#172850] text-[#b5c1de] ring-1 ring-[#2f4a82] hover:text-white"}`}>
              <CatIcon name={c} />{cat(c)}
            </button>
          ))}
        </div>
        {TASK_HALL && <TaskHallChip />}
      </nav>

      {browsing ? (
        <>

          <section className="mt-4" data-testid="top5">
            <SectionHead title={t("topToday")} action={<OnlineBadge />} />
            <ScrollRow className="gap-2 pt-1">{top.map((g, i) => <RankCard key={g.slug} game={g} rank={i + 1} />)}</ScrollRow>
          </section>

          {/* 自研游戏：一排两个往下排 */}
          <section className="mt-7" data-testid="originals">
            <SectionHead title={t("originals")} sub={t("originalsSub")} />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{originals.map((g, i) => <GameCard key={g.slug} game={g} eager={i < 6} />)}</div>
          </section>

          {/* 外接游戏：默认收起 */}
          {external.length > 0 && (
            <section className="mt-8" data-testid="external">
              {showExternal ? (
                <>
                  <SectionHead title={t("allGames")} action={<span className="text-xs text-[#8a9bc4]">{external.length} {t("titles")}</span>} />
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{external.map((g) => <GameCard key={g.slug} game={g} />)}</div>
                </>
              ) : (
                <button onClick={() => setShowExternal(true)} data-testid="show-external" className="mx-auto flex items-center gap-2 rounded-full bg-[#172850] px-6 py-3 text-sm font-extrabold text-[#e2e8f6] ring-1 ring-[#ffc93c]/50 hover:text-white">
                  {t("allGames")} · {external.length} {t("titles")} <span aria-hidden>▾</span>
                </button>
              )}
            </section>
          )}
        </>
      ) : (
        <section className="mt-4 min-h-[60vh]">
          <SectionHead title={query ? `“${query}”` : cat(category)} action={<span className="text-xs text-[#8a9bc4]">{filtered.length} {t("titles")}</span>} />
          {filtered.length === 0 ? (
            <p className="mt-10 text-center text-sm text-[#8a9bc4]">{t("noResults")}</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{filtered.map((g, i) => <GameCard key={g.slug} game={g} eager={i < 6} />)}</div>
          )}
        </section>
      )}
      <InstallCloud />
      <Snowfall />
    </main>
    </>
  );
}
