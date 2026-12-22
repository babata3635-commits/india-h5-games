// 游戏详情页主体（英语 /game/<slug> 和印地语 /hi/game/<slug> 共用）。服务端组件。
import Link from "next/link";
import { allGames, type GameDefinition } from "@/data/games";
import GameStage from "@/components/GameStage";
import GameInfoBlock from "@/components/GameInfoBlock";
import PlayProgress from "@/components/PlayProgress";
import PlayTimer from "@/components/PlayTimer";
import AppShellGuard from "@/components/AppShellGuard";
import { isWager } from "@/lib/app-shell";
import { gameJsonLd, hasHindi, isIndexable, type SeoLang } from "@/lib/seo";
import { categoryPageFor } from "@/lib/categories";

/** 自研优先、同类其次的相关游戏（竞猜类只和竞猜类互相推荐） */
function related(game: GameDefinition, n = 8) {
  const wager = (g: GameDefinition) => g.category === "Prediction";
  const pool = allGames.filter((g) => g.slug !== game.slug && wager(g) === wager(game));
  const score = (g: GameDefinition) => (g.exclusive ? 2 : 0) + (g.category === game.category ? 1 : 0);
  return [...pool].sort((a, b) => score(b) - score(a)).slice(0, n);
}

export default function GamePageView({ game, lang }: { game: GameDefinition; lang: SeoLang }) {
  const hi = lang === "hi";
  const link = (g: GameDefinition) => (hi && hasHindi(g) ? `/hi/game/${g.slug}` : `/game/${g.slug}`);
  const more = related(game);
  const cp = isIndexable(game) ? categoryPageFor(game.category) : undefined;
  return (
    <main className="mx-auto max-w-6xl px-3 pb-16 sm:px-6">
      {gameJsonLd(game, lang).map((ld, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      ))}
      <PlayTimer />
      {isWager(game) && <AppShellGuard hi={hi} />}

      {/* First screen: items bar + stage — playable without scrolling.
          Everything else (back link, copy, poster, actions, FAQ) sits below. */}
      <GameStage game={game} />

      {/* Below the stage: breadcrumb, actions, poster, copy, FAQ */}
      <nav aria-label="Breadcrumb" className="mx-auto max-w-6xl pt-2">
        <Link href={hi ? "/hi" : "/"} className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-[#8f83a8] hover:text-white">← {hi ? "सभी गेम" : "All games"}</Link>
        {cp && <Link href={`${hi ? "/hi" : ""}/${cp.slug}`} className="mb-4 ml-4 inline-flex items-center text-sm font-bold text-[#8f83a8] hover:text-white">{cp[lang].h1} →</Link>}
      </nav>
      {/* Sun 奖励进度紧跟在 All games 这行下面 */}
      <div className="mx-auto mb-5 max-w-6xl"><PlayProgress /></div>
      <GameInfoBlock game={game} />

      {more.length > 0 && (
        <section className="mx-auto mt-8 max-w-6xl" aria-labelledby="more-games">
          <h2 id="more-games" className="mb-3 text-lg font-black text-white">{hi ? "और गेम खेलें" : "More games to play"}</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {more.map((g) => (
              <li key={g.slug}>
                <Link href={link(g)} className="flex items-center gap-3 rounded-xl border border-[#29233a] bg-[#17131f] p-2 hover:border-[#e755a7]">
                  {g.thumb ? <img src={g.thumb} alt="" width={48} height={48} loading="lazy" className="h-12 w-12 shrink-0 rounded-lg object-cover" /> : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg text-2xl" style={{ background: `${g.accent}22` }}>{g.emoji}</span>}
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-extrabold text-white">{hi && hasHindi(g) ? g.hindiTitle : g.title}</span>
                    <span className="block truncate text-[10px] font-bold uppercase tracking-wider text-[#8f83a8]">{g.category}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
