// 游戏详情页主体（英语 /game/<slug> 和印地语 /hi/game/<slug> 共用）。服务端组件。
import Link from "next/link";
import { allGames, type GameDefinition } from "@/data/games";
import GameStage from "@/components/GameStage";
import DeferImg from "@/components/DeferImg";
import GameInfoBlock from "@/components/GameInfoBlock";
import { GameRecordBoard } from "@/components/RecordBoardSlots";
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
    <main className="mx-auto max-w-6xl px-3 sm:px-6 md:pb-16">
      {gameJsonLd(game, lang).map((ld, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      ))}
      {isWager(game) && <AppShellGuard hi={hi} />}

      {/* First screen: items bar + stage — playable without scrolling.
          Everything else (back link, copy, poster, actions, FAQ) sits below. */}
      <GameStage game={game} />
      {/* 手机上游戏下面什么都不放（用户 2026-12-28 定），一屏只有游戏；内容留在 HTML 里给搜索引擎看。
          页脚在 GameStage 的样式里一起隐藏 */}
      <div className="hidden md:block" data-testid="below-stage">
      {/* 游戏记录榜（有记录榜的游戏才显示；手机折叠） */}
      {game.sdkGameId && <GameRecordBoard gameId={game.sdkGameId} />}

      {/* Below the stage: breadcrumb, actions, poster, copy, FAQ */}
      <nav aria-label="Breadcrumb" className="mx-auto max-w-6xl pt-2">
        <Link prefetch={false} href={hi ? "/hi" : "/"} className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-[#8a9bc4] hover:text-white">← {hi ? "सभी गेम" : "All games"}</Link>
        {cp && <Link prefetch={false} href={`${hi ? "/hi" : ""}/${cp.slug}`} className="mb-4 ml-4 inline-flex items-center text-sm font-bold text-[#8a9bc4] hover:text-white">{cp[lang].h1} →</Link>}
      </nav>
      <GameInfoBlock game={game} />

      {more.length > 0 && (
        <section className="mx-auto mt-8 max-w-6xl" aria-labelledby="more-games">
          <h2 id="more-games" className="mb-3 text-lg font-black text-white">{hi ? "और गेम खेलें" : "More games to play"}</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {more.map((g) => (
              <li key={g.slug}>
                <Link prefetch={false} href={link(g)} className="flex items-center gap-3 rounded-xl border border-[#253a68] bg-[#14234a] p-2 hover:border-[#ff8a1f]">
                  {g.thumb ? <DeferImg src={g.thumb} width={48} height={48} loading="lazy" className="h-12 w-12 shrink-0 rounded-lg object-cover" /> : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg text-2xl" style={{ background: `${g.accent}22` }}>{g.emoji}</span>}
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-extrabold text-white">{hi && hasHindi(g) ? g.hindiTitle : g.title}</span>
                    <span className="block truncate text-[10px] font-bold uppercase tracking-wider text-[#8a9bc4]">{g.category}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      </div>
    </main>
  );
}
