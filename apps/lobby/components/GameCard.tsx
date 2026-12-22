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
    <div className={`relative overflow-hidden ${className}`} style={{ background: `radial-gradient(circle at 70% 20%, ${game.accent} 0%, #1c1528 72%)` }}>
      {show ? (
        <img
          src={game.thumb}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          ref={(el) => { if (el && el.complete && el.naturalWidth === 0) setFailed(true); }}
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.06]"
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
    <span className={`k24-new-badge inline-flex items-center rounded-full bg-gradient-to-r from-[#ff7eb6] to-[#e755a7] px-2 py-[3px] text-[10px] font-black uppercase tracking-wide text-white shadow-[0_2px_10px_rgba(231,85,167,.5)] ${className}`}>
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
      className={`grid h-8 w-8 place-items-center rounded-full backdrop-blur transition-colors ${fav ? "bg-[#e755a7] text-white" : "bg-black/45 text-white/85 hover:bg-black/65"} ${className}`}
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
      <div className="game-card group relative overflow-hidden rounded-2xl bg-[#1a1426] ring-1 ring-[#f6c453]/35 shadow-[0_10px_34px_rgba(0,0,0,.45)]">
        <Link href={href} onClick={onPlay} className="block">
          <GameCover game={game} eager={eager} className="aspect-[4/3]" />
          <div className="flex items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-[15px] font-black text-white">{title}</h3>
              <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-semibold text-[#f6c453]"><SunIcon className="h-3 w-3 shrink-0" /><span className="truncate">{cat(game.category)} · {t("sunPowered")}</span></p>
            </div>
            <span className="shrink-0 rounded-full bg-gradient-to-r from-[#ffd76a] to-[#ff8f3a] px-4 py-2 text-xs font-black text-[#3a1d00] shadow-[0_4px_16px_rgba(255,160,60,.4)]">{t("play")}</span>
          </div>
        </Link>
        <CardBadges game={game} className="absolute left-2.5 top-2.5" />
        <FavButton game={game} className="absolute right-2.5 top-2.5" />
      </div>
    );
  }

  return (
    <div className="game-card group relative overflow-hidden rounded-2xl bg-[#17131f] ring-1 ring-[#29233a] hover:ring-[#e755a7]/70">
      <Link href={href} onClick={onPlay} className="block">
        <span className="relative block">
          <GameCover game={game} eager={eager} className="aspect-[4/3]" />
          <PlayingBadge game={game} className="absolute bottom-1.5 left-1.5" />
        </span>
        <div className="px-2.5 pb-2.5 pt-2">
          <h3 className="truncate text-[13px] font-extrabold text-white sm:text-sm">{title}</h3>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="truncate text-[10px] font-bold uppercase tracking-[.1em] text-[#8f83a8]">{cat(game.category)}</span>
            <span className="shrink-0 rounded-full bg-[#e755a7] px-2.5 py-1 text-[10px] font-black text-white">{t("play")}</span>
          </div>
        </div>
      </Link>
      <CardBadges game={game} className="absolute left-2 top-2" />
      <FavButton game={game} className="absolute right-2 top-2 h-7 w-7" />
    </div>
  );
}
