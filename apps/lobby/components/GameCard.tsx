"use client";
import Link from "next/link";
import { useState } from "react";
import type { GameDefinition } from "@/data/games";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { getFavorites, recordPlay, toggleFavorite, useStore } from "@/lib/store";
import { SunMark } from "@/components/SunMark";
import { PlayingBadge } from "@/components/HypeBits";
import { isNewGame } from "@/lib/game-art";

/** 封面：有图用图，图缺失或加载失败时退回渐变加表情。 */
export function GameCover({ game, className = "", eager = false }: { game: GameDefinition; className?: string; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  const show = game.thumb && !failed;
  return (
    <div className={`relative overflow-hidden ${className}`} style={{ background: `radial-gradient(circle at 70% 20%, ${game.accent} 0%, #172850 72%)` }}>
      {show ? (
        <img
          src={game.thumb}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          ref={(el) => { if (el && el.complete && el.naturalWidth === 0) setFailed(true); }}
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      ) : (
        <span className="absolute inset-0 grid place-items-center text-6xl drop-shadow-lg">{game.emoji}</span>
      )}
    </div>
  );
}

export function OriginalBadge({ className = "" }: { className?: string }) {
  const { t } = useI18n();
  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#ffd76a] to-[#ff9a3d] px-2 py-[3px] text-[10px] font-black uppercase tracking-wide text-[#3a1d00] shadow-[0_2px_10px_rgba(255,170,60,.45)] ${className}`}>
      <SunIcon className="h-3 w-3" />{t("originalBadge")}
    </span>
  );
}

/** 新上架角标：和 Original 同尺寸同圆角，用站内粉色，跟金色 Original 并排时一眼能分开。 */
export function NewBadge({ className = "" }: { className?: string }) {
  const { t } = useI18n();
  return (
    <span className={`k24-new-badge inline-flex items-center rounded-full bg-gradient-to-r from-[#ff6b9a] to-[#e84a7f] px-2 py-[3px] text-[10px] font-black uppercase tracking-wide text-white shadow-[0_2px_10px_rgba(255,138,31,.5)] ${className}`}>
      {t("newBadge")}
    </span>
  );
}

/** 卡片左上角的角标组：Original 在上，New 在下。 */
export function CardBadges({ game, className = "", end = false }: { game: GameDefinition; className?: string; end?: boolean }) {
  const fresh = isNewGame(game.slug);
  if (!game.exclusive && !fresh) return null;
  return (
    <span className={`pointer-events-none flex flex-col gap-1 ${end ? "items-end" : "items-start"} ${className}`}>
      {game.exclusive && <OriginalBadge />}
      {fresh && <NewBadge />}
    </span>
  );
}

/** 封面上唯一的角标：新上架游戏左上角一个 New，不挡封面上的游戏名。 */
export function NewCorner({ game, className = "" }: { game: GameDefinition; className?: string }) {
  if (!isNewGame(game.slug)) return null;
  return <NewBadge className={`pointer-events-none ${className}`} />;
}

export function SunIcon({ className = "" }: { className?: string }) {
  return <SunMark className={className} />;
}

function FavButton({ game, className = "" }: { game: GameDefinition; className?: string }) {
  const { t } = useI18n();
  const { toast } = useUI();
  const favs = useStore(getFavorites, [] as string[]);
  const fav = favs.includes(game.slug);
  return (
    <button
      onClick={() => { const added = toggleFavorite(game.slug); toast(added ? t("favAdded") : t("favRemoved")); }}
      aria-label={t("fav")}
      aria-pressed={fav}
      title={t("fav")}
      className={`grid h-8 w-8 place-items-center rounded-full backdrop-blur transition-colors ${fav ? "bg-[#ff8a1f] text-white" : "bg-black/45 text-white/85 hover:bg-black/65"} ${className}`}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill={fav ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M12 20.5s-7.5-4.6-7.5-10.1A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.8c0 5.5-7.5 10.1-7.5 10.1Z" strokeLinejoin="round" /></svg>
    </button>
  );
}

type Props = { game: GameDefinition; /** grid：目录网格；feature：自研精品大卡 */ variant?: "grid" | "feature"; eager?: boolean };

export default function GameCard({ game, variant = "grid", eager }: Props) {
  const { lang, t, cat, href: localHref } = useI18n();
  const title = lang === "hi" ? game.hindiTitle : game.title;
  const href = localHref(`/game/${game.slug}`);
  const onPlay = () => recordPlay({ slug: game.slug, title: game.title, thumb: game.thumb });

  if (variant === "feature") {
    return (
      <div className="game-card group relative overflow-hidden rounded-2xl bg-[#172850] ring-1 ring-[#ffc93c]/35 shadow-[0_10px_34px_rgba(0,0,0,.45)]">
        <Link href={href} onClick={onPlay} className="block">
          <GameCover game={game} eager={eager} className="aspect-[4/3]" />
          <div className="px-3 pb-3 pt-2.5">
            <h3 className="truncate pr-8 text-[15px] font-black text-white">{title}</h3>
            <div className="mt-1 flex items-center justify-between gap-2">
              <p className="flex min-w-0 items-center gap-1 truncate text-[11px] font-semibold text-[#ffc93c]"><SunIcon className="h-3 w-3 shrink-0" /><span className="truncate">{cat(game.category)} · {t("sunPowered")}</span></p>
              <span className="k24-candy shrink-0 px-4 py-1.5 text-xs">{t("play")}</span>
            </div>
          </div>
        </Link>
        <NewCorner game={game} className="absolute left-2.5 top-2.5" />
        <FavButton game={game} className="absolute bottom-[46px] right-1.5 h-7 w-7 !bg-transparent hover:!bg-white/10" />
      </div>
    );
  }

  // 12-28 美术：封面上自带游戏名艺术字，角标/在玩人数/收藏按钮都挪到下面文字行，封面上只留 New（全站都是自研，Original 角标不再显示）
  return (
    <div className="game-card group relative overflow-hidden rounded-2xl bg-gradient-to-b from-[#1f3466] to-[#172a55] ring-2 ring-[#2f4a82] hover:ring-[#ffc93c]/80">
      <Link href={href} onClick={onPlay} className="block">
        <GameCover game={game} eager={eager} className="aspect-[4/3]" />
        <div className="px-2.5 pb-2.5 pt-2">
          <h3 className="truncate pr-7 text-[14px] leading-tight text-white sm:text-[15px]">{title}</h3>
          <div className="mt-1 flex items-center justify-between gap-2">
            <PlayingBadge game={game} inline fallback={<span className="truncate text-[10px] font-bold uppercase tracking-[.1em] text-[#8a9bc4]">{cat(game.category)}</span>} />
            <span className="k24-candy shrink-0 px-3 py-0.5 text-[11px]">{t("play")}</span>
          </div>
        </div>
      </Link>
      <NewCorner game={game} className="absolute left-2 top-2" />
      <FavButton game={game} className="absolute bottom-[38px] right-1.5 h-7 w-7 !bg-transparent hover:!bg-white/10" />
    </div>
  );
}
