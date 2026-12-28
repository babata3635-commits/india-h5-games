"use client";
// 人气展示（后台「运营设置 → 人气展示」开关）：在线人数徽标、游戏卡「N 人在玩」、首页动态滚动条。
// 数字规则见 lib/hype.ts。后台没开时这些组件什么都不显示。
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { rankOf } from "@khelo/sun-vip";
import { allGames, type GameDefinition } from "@/data/games";
import { FEATURED_SLUGS } from "@/lib/game-art";
import { gamePlaying, hypeEvent, onlineCount, type HypeEvent } from "@/lib/hype";
import { useI18n } from "@/lib/i18n";
import { useHype } from "@/lib/promo";

/** 每隔 ms 刷新一次的当前时间（首次渲染前为 0，避免服务端和浏览器渲染不一致） */
function useNow(ms: number): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

const fmtN = (n: number) => n.toLocaleString("en-IN");
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

/** 首页 Top 5 旁的「● 2,134 online」；没开人气展示时显示原来的 Live */
export function OnlineBadge() {
  const hype = useHype();
  const { t } = useI18n();
  const now = useNow(20_000);
  const n = hype.enabled && now ? onlineCount(hype, now) : 0;
  return (
    <span data-testid="hype-online" className="flex items-center gap-1.5 rounded-full bg-[#ff6ec7]/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-[#ff8fd3]">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff6ec7]" />
      {n > 0 ? <span className="tabular-nums normal-case">{fill(t("hypeOnline"), { n: fmtN(n) })}</span> : "Live"}
    </span>
  );
}

/**
 * 游戏卡上的「● 128 playing」（竞猜游戏不显示）。
 * inline：放在卡片文字行里（浅色、无底），不压封面；没开人气展示时显示 fallback（一般是分类名）。
 */
export function PlayingBadge({ game, className = "", inline = false, fallback = null }: { game: GameDefinition; className?: string; inline?: boolean; fallback?: ReactNode }) {
  const hype = useHype();
  const { t } = useI18n();
  const now = useNow(30_000);
  if (!hype.enabled || !hype.perGame || !now || !game.exclusive || game.category === "Prediction") return <>{fallback}</>;
  const n = gamePlaying(hype, game.slug, now, FEATURED_SLUGS.includes(game.slug));
  return (
    <span
      data-testid="hype-playing"
      className={`pointer-events-none inline-flex min-w-0 items-center gap-1 text-[10px] font-extrabold tabular-nums ${inline ? "text-[#8ee6a8]" : "rounded-full bg-black/55 px-2 py-[3px] text-white backdrop-blur"} ${className}`}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#4ade80] shadow-[0_0_6px_#4ade80]" />
      <span className="truncate">{fill(t("hypePlaying"), { n: fmtN(n) })}</span>
    </span>
  );
}

const TICK_MS = 4_000;

/** 首页动态滚动条：每 4 秒换一条（同一时刻所有人看到的一样） */
export function HypeTicker() {
  const hype = useHype();
  const { t, lang } = useI18n();
  const now = useNow(TICK_MS);
  const games = useMemo(() => allGames.filter((g) => g.exclusive && g.category !== "Prediction"), []);
  if (!hype.enabled || !hype.ticker || !now) return null;
  const slot = Math.floor(now / TICK_MS);
  const e = hypeEvent(slot, games);
  if (!e) return null;
  const title = (g: GameDefinition) => (lang === "hi" ? g.hindiTitle : g.title);
  const text = (x: HypeEvent) =>
    x.kind === "level"
      ? fill(t("hypeLevel"), { name: x.name, level: x.level, game: title(x.game) })
      : x.kind === "rank"
        ? fill(t("hypeRank"), { name: x.name, rank: lang === "hi" ? rankOf(x.level).hi : rankOf(x.level).en })
        : fill(t("hypeJoined"), { name: x.name, game: title(x.game) });
  const icon = e.kind === "rank" ? "👑" : e.kind === "level" ? "🏆" : "🎮";
  return (
    <div data-testid="hype-ticker" aria-live="off" className="mt-3 flex h-9 items-center gap-2 overflow-hidden rounded-xl bg-[#172850]/80 px-3 ring-1 ring-white/[.06]">
      <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[#4ade80] shadow-[0_0_6px_#4ade80]" />
      <span key={slot} className="hype-in flex min-w-0 items-center gap-1.5 text-xs font-semibold text-[#d5def2]">
        <span aria-hidden>{icon}</span>
        <span className="truncate">{text(e)}</span>
      </span>
    </div>
  );
}
