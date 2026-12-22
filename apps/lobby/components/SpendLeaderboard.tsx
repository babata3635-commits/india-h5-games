"use client";
// 阳光消耗排行榜前八（日榜 / 周榜）：电脑端在首页横幅右侧，手机端在横幅下面。
// 前三名是金/银/铜奖牌 + 对应底色，每行底下有一条按第一名比例走的光带；自己那一行粉色描边。
// 每个名次右边写着奖励；上一期得了奖还没领的，底部变成领奖条，一键兑换。
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { useStore } from "@/lib/store";
import { serverMe } from "@/lib/account";
import { openPlayer } from "@/lib/friends";
import { claimReward, compactSun, fetchLeaderboard, fetchMyRewards, LEADER_SIZE, timeLeft, type LeaderBoard, type LeaderEntry, type LeaderPeriod, type LeaderReward } from "@/lib/leaderboard";
import { SunMark } from "@/components/SunMark";
import { VipAvatar, VipTag } from "@/components/VipBadge";

const REFRESH_MS = 60_000;
const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

/** 礼盒小图标（奖励） */
export function GiftIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={`inline-block h-[1em] w-[1em] shrink-0 ${className}`} aria-hidden>
      <rect x="1.5" y="6" width="13" height="3" rx="1" fill="#ffd76a" />
      <rect x="2.5" y="9" width="11" height="5.5" rx="1" fill="#f6a23a" />
      <rect x="7" y="6" width="2" height="8.5" fill="#e8455f" />
      <path d="M8 6C6.5 3 3.5 3 4 5s4 1 4 1zm0 0c1.5-3 4.5-3 4-1s-4 1-4 1z" fill="none" stroke="#e8455f" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

/** 金、银、铜：奖牌金属渐变（亮 → 暗）、描边、行底色 */
const MEDALS = [
  { metal: ["#FFF6C2", "#FFD54A", "#E39B12", "#9A5D00"], edge: "#4A2A00", ribbon: ["#E8455F", "#A51D3A"], row: "rgba(255,196,60,.16)", bar: "#FFC93C", text: "#FFE07A" },
  { metal: ["#FFFFFF", "#E3E8F0", "#A9B4C6", "#68748A"], edge: "#2B3242", ribbon: ["#4D7CF0", "#2A4FB0"], row: "rgba(200,212,232,.11)", bar: "#C9D3E3", text: "#E6ECF4" },
  { metal: ["#FFE1C4", "#F0A56A", "#C0703F", "#7A3F1C"], edge: "#3D1D0C", ribbon: ["#2FB37E", "#1B7A55"], row: "rgba(232,150,96,.12)", bar: "#E99A62", text: "#FFC9A0" },
] as const;

function Medal({ rank }: { rank: number }) {
  const m = MEDALS[rank - 1]!;
  const id = `lbm${rank}`;
  return (
    <svg viewBox="0 0 32 36" className="h-[30px] w-[27px] shrink-0 drop-shadow-[0_2px_3px_rgba(0,0,0,.5)]" aria-label={`#${rank}`} role="img">
      <defs>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={m.metal[0]} /><stop offset=".35" stopColor={m.metal[1]} /><stop offset=".7" stopColor={m.metal[2]} /><stop offset="1" stopColor={m.metal[3]} /></linearGradient>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={m.metal[2]} /><stop offset="1" stopColor={m.metal[1]} /></linearGradient>
      </defs>
      {/* 绶带 */}
      <path d="M9 20 L5 34 L10 31 L13 35 L16 22Z" fill={m.ribbon[1]} />
      <path d="M23 20 L27 34 L22 31 L19 35 L16 22Z" fill={m.ribbon[0]} />
      {/* 奖牌：外圈斜面 + 内凹面 + 高光 */}
      <circle cx="16" cy="14" r="12.5" fill={`url(#${id}m)`} stroke={m.edge} strokeWidth="1.2" />
      <circle cx="16" cy="14" r="9" fill={`url(#${id}f)`} stroke={m.edge} strokeOpacity=".45" strokeWidth=".8" />
      <path d="M8.5 9.5 A9.5 9.5 0 0 1 20 5.2" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="1.4" strokeLinecap="round" />
      <text x="16" y="18.2" textAnchor="middle" fontSize="12" fontWeight="900" fill="#fff" stroke={m.edge} strokeWidth="2.2" paintOrder="stroke" fontFamily="Baloo 2, system-ui, sans-serif">{rank}</text>
    </svg>
  );
}

/** 头像：用户选的 emoji 头像放在渐变底上；没设头像用名字首字母 */
function Face({ entry, size }: { entry: LeaderEntry; size: number }) {
  const seed = (entry.name ?? "?") + entry.rank;
  const hue = [...seed].reduce((a, c) => a + c.charCodeAt(0) * 7, 0) % 360;
  const face = (
    <span className="grid h-full w-full place-items-center rounded-full font-black text-white" style={{ background: `linear-gradient(135deg, hsl(${hue} 65% 52%), hsl(${(hue + 50) % 360} 70% 34%))`, fontSize: size * 0.5 }}>
      {entry.avatar ?? (entry.name ?? "?").slice(0, 1).toUpperCase()}
    </span>
  );
  return entry.level == null
    ? <span className="shrink-0" style={{ width: size, height: size }}>{face}</span>
    : <VipAvatar level={entry.level} size={size}>{face}</VipAvatar>;
}

function Row({ entry, max, you, player }: { entry: LeaderEntry; max: number; you: string; player: string }) {
  const m = entry.rank <= 3 ? MEDALS[entry.rank - 1] : null;
  const pct = max > 0 ? Math.max(6, Math.round((entry.spent / max) * 100)) : 0;
  return (
    <li
      data-testid="lb-row"
      className={`relative flex min-h-[40px] flex-1 items-center gap-2 overflow-hidden rounded-xl px-2 lg:min-h-[32px] ${entry.isMe ? "ring-1 ring-[#ffa94d]" : m ? "ring-1 ring-white/10" : ""}`}
      style={{ background: m ? `linear-gradient(90deg, ${m.row}, rgba(255,255,255,.02) 75%)` : "rgba(255,255,255,.03)" }}
    >
      {/* 和第一名比的光带 */}
      <span aria-hidden className="pointer-events-none absolute bottom-0 left-0 h-[2px] rounded-full" style={{ width: `${pct}%`, background: `linear-gradient(90deg, transparent, ${m?.bar ?? "#8f6fd8"})`, opacity: m ? 0.9 : 0.55 }} />
      <span className="grid w-[27px] shrink-0 place-items-center">
        {m ? <Medal rank={entry.rank} /> : <span className="text-[15px] font-black italic text-[#7d7196]">{entry.rank}</span>}
      </span>
      {/* 点头像或名字：打开玩家资料卡 */}
      <button type="button" data-testid="lb-open" onClick={() => openPlayer(entry.playerId)} disabled={!entry.playerId} className="relative flex min-w-0 flex-1 items-center gap-2 text-left">
        <Face entry={entry} size={entry.rank === 1 ? 30 : 26} />
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className={`truncate text-[13px] font-extrabold ${entry.isMe ? "text-[#ff8fd3]" : entry.rank === 1 ? "text-white" : "text-[#e2e8f6]"}`} title={entry.isMe ? you : undefined}>{entry.name || player}</span>
          {entry.level != null && <VipTag level={entry.level} height={14} />}
          {entry.isMe && <span className="shrink-0 rounded-full bg-[#ffa94d] px-1.5 py-px text-[9px] font-black uppercase text-[#1d2b53] lg:hidden">{you}</span>}
        </span>
      </button>
      {entry.reward > 0 && <Prize amount={entry.reward} />}
      <span className="flex w-[58px] shrink-0 items-center justify-end gap-1 text-[12.5px] font-black tabular-nums" style={{ color: m?.text ?? "#cdbfe6" }}>
        <SunMark className={m ? "text-[#ffc93c]" : "text-[#a98be0]"} />{compactSun(entry.spent)}
      </span>
    </li>
  );
}

/** 名次奖励：礼盒 + 金额 */
function Prize({ amount, dim = false }: { amount: number; dim?: boolean }) {
  return (
    <span title="Prize" className={`flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-[2px] text-[10px] font-extrabold tabular-nums ${dim ? "bg-white/[.03] text-[#6f6488]" : "bg-[#7ee2a8]/10 text-[#7ee2a8] ring-1 ring-[#7ee2a8]/25"}`}>
      <GiftIcon className={dim ? "opacity-50 grayscale" : ""} />{amount < 1e5 && amount % 1000 === 0 ? `${amount / 1000}K` : compactSun(amount)}
    </span>
  );
}

function Trophy() {
  return (
    <svg viewBox="0 0 40 40" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="lbt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFF6C2" /><stop offset=".4" stopColor="#FFD54A" /><stop offset="1" stopColor="#C77A00" /></linearGradient>
      </defs>
      <g stroke="#4A2A00" strokeWidth="1.6" strokeLinejoin="round">
        <path d="M11 9h18v6c0 6-4 10-9 10s-9-4-9-10z" fill="url(#lbt)" />
        <path d="M11 11H6c0 5 2.5 8 6.5 8.5M29 11h5c0 5-2.5 8-6.5 8.5" fill="none" />
        <path d="M17.5 25h5l1 5h-7z" fill="url(#lbt)" />
        <rect x="12.5" y="30" width="15" height="4.5" rx="1.5" fill="url(#lbt)" />
      </g>
      <path d="M20 12.5l1.3 2.7 3 .4-2.2 2 .6 3-2.7-1.5-2.7 1.5.6-3-2.2-2 3-.4z" fill="#fff" opacity=".9" />
      <path d="M13.5 11.5c0 4 1 7 3 9" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export default function SpendLeaderboard({ className = "" }: { className?: string }) {
  const { t } = useI18n();
  const { openAuth, toast } = useUI();
  const [period, setPeriod] = useState<LeaderPeriod>("day");
  const [board, setBoard] = useState<LeaderBoard | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [reward, setReward] = useState<LeaderReward | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [more, setMore] = useState(false);
  const registered = useStore(() => !!serverMe()?.registered, false);

  useEffect(() => {
    let alive = true;
    const load = () => fetchLeaderboard(period).then((b) => { if (alive) { setBoard(b); setLoaded(true); setNow(Date.now()); } });
    load();
    const id = window.setInterval(() => { if (document.visibilityState === "visible") load(); else setNow(Date.now()); }, REFRESH_MS);
    return () => { alive = false; window.clearInterval(id); };
  }, [period, registered]);

  // 上一期得奖、还没领的奖励（最新一条）
  useEffect(() => {
    if (!registered) { setReward(null); return; }
    let alive = true;
    fetchMyRewards().then((list) => { if (alive) setReward(list.find((r) => r.status === "ready") ?? null); });
    return () => { alive = false; };
  }, [registered, board?.since]);

  async function claim() {
    if (!reward || claiming) return;
    setClaiming(true);
    const credited = await claimReward(reward.id);
    setClaiming(false);
    if (credited == null) { toast(t("lbClaimFail")); return; }
    toast(fill(t("lbClaimed"), { n: credited.toLocaleString("en-IN") }));
    const list = await fetchMyRewards();
    setReward(list.find((r) => r.status === "ready") ?? null);
  }

  const top = board?.period === period ? board.top : [];
  const prizes = board?.period === period ? board.rewards : [];
  const max = top[0]?.spent ?? 0;
  const empty = Math.max(0, LEADER_SIZE - top.length);
  const me = board?.me;

  return (
    <section
      data-testid="spend-leaderboard"
      aria-label={t("lbTitle")}
      className={`relative flex flex-col overflow-hidden rounded-3xl ring-1 ring-[#ffc93c]/25 shadow-[0_18px_50px_rgba(0,0,0,.45)] ${className}`}
      style={{ background: "radial-gradient(120% 60% at 15% -10%, rgba(255,201,60,.22), transparent 60%), radial-gradient(90% 50% at 110% 0%, rgba(255,138,31,.18), transparent 60%), linear-gradient(180deg,#1f3466,#172a55)" }}
    >
      {/* 背景里淡淡的太阳光芒 */}
      <svg aria-hidden viewBox="0 0 200 200" className="pointer-events-none absolute -left-16 -top-20 h-56 w-56 opacity-[.13]">
        {Array.from({ length: 18 }, (_, i) => <path key={i} d="M100 100 L96 0 L104 0Z" fill="#ffd76a" transform={`rotate(${i * 20} 100 100)`} />)}
      </svg>

      <header className="relative flex items-center gap-2.5 px-3.5 pb-2 pt-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#3a2408] to-[#1d2b53] p-1 ring-1 ring-[#ffc93c]/50 shadow-[0_0_18px_rgba(255,201,60,.35)]"><Trophy /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate bg-gradient-to-r from-[#fff1b8] via-[#ffd76a] to-[#ff9a3d] bg-clip-text text-[15px] font-black tracking-[-.01em] text-transparent">{t("lbTitle")}</span>
          <span className="flex items-center gap-1 truncate text-[10px] font-bold text-[#93a3c9]">
            {board?.period === period ? (
              <>
                <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[#7ee2a8]" />
                <span className="truncate">{fill(t("lbEnds"), { t: timeLeft(board.endsAt - now) })}</span>
              </>
            ) : t("lbSub")}
          </span>
        </span>
        <span role="tablist" className="flex shrink-0 rounded-full bg-black/35 p-0.5 ring-1 ring-white/10">
          {(["day", "week"] as const).map((p) => (
            <button key={p} role="tab" aria-selected={period === p} onClick={() => setPeriod(p)} className={`whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-black transition-colors ${period === p ? "bg-gradient-to-r from-[#ffd76a] to-[#ff9a3d] text-[#3a1d00] shadow-[0_2px_10px_rgba(255,170,60,.4)]" : "text-[#b5c1de] hover:text-white"}`}>
              {p === "day" ? t("lbDay") : t("lbWeek")}
            </button>
          ))}
        </span>
      </header>

      {/* 手机端默认只露前三，点开看全部八名（电脑端一直全部显示） */}
      <ol className={`relative flex min-h-0 flex-1 flex-col gap-1 px-2.5 ${more ? "" : "max-lg:[&>li:nth-child(n+4)]:hidden"}`} aria-busy={!loaded} data-testid="lb-list">
        {top.map((e) => <Row key={`${period}-${e.rank}`} entry={e} max={max} you={t("lbYou")} player={t("lbPlayer")} />)}
        {Array.from({ length: empty }, (_, i) => {
          const rank = top.length + i + 1;
          const prize = prizes[rank - 1] ?? 0;
          return (
            <li key={`e${rank}`} className={`flex min-h-[40px] flex-1 items-center gap-2 rounded-xl border border-dashed border-white/[.07] px-2 lg:min-h-[32px] ${loaded ? "" : "animate-pulse"}`}>
              <span className="grid w-[27px] shrink-0 place-items-center">{rank <= 3 ? <span className="opacity-30 grayscale"><Medal rank={rank} /></span> : <span className="text-[15px] font-black italic text-[#4b4260]">{rank}</span>}</span>
              <span className="h-[26px] w-[26px] shrink-0 rounded-full bg-white/[.05]" />
              <span className="flex-1 text-[11px] font-bold text-[#5f5578]">{loaded ? t("lbEmpty") : ""}</span>
              {prize > 0 && <Prize amount={prize} dim />}
              <span className="w-[58px] shrink-0" />
            </li>
          );
        })}
      </ol>

      <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} data-testid="lb-more" className="relative mx-auto mt-1 flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-black text-[#ffc93c] lg:hidden">
        {more ? "▲" : `▼ Top ${LEADER_SIZE}`}
      </button>

      <footer className={`relative mx-2.5 mb-2.5 mt-2 flex items-center gap-2 rounded-xl px-3 py-2 ring-1 ${reward ? "k24-shimmer bg-gradient-to-r from-[#3a2408] via-[#2a1030] to-[#172850] ring-[#ffc93c]/60" : "bg-black/30 ring-white/[.06]"}`}>
        {reward ? (
          <>
            <GiftIcon className="text-lg" />
            <span data-testid="lb-reward" className="min-w-0 flex-1 truncate text-[11px] font-black text-[#ffd76a]">
              {fill(t("lbWon"), { r: reward.rank, p: reward.period === "day" ? t("lbDay") : t("lbWeek") })}
            </span>
            <button onClick={claim} disabled={claiming} className="flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-[#ffd76a] to-[#ff9a3d] px-3 py-1 text-[11px] font-black text-[#3a1d00] shadow-[0_2px_12px_rgba(255,170,60,.45)] disabled:opacity-60">
              {t("lbClaim")} <SunMark />{compactSun(reward.amount)}
            </button>
          </>
        ) : registered ? (
          <>
            <span className="text-[11px] font-bold text-[#93a3c9]">{t("lbYourRank")}</span>
            <span data-testid="lb-my-rank" className="text-sm font-black text-[#ff8fd3]">{me?.rank ? `#${me.rank}` : "—"}</span>
            <span className="ml-auto flex items-center gap-1 truncate text-xs font-black text-[#e2e8f6]">
              {me?.rank ? <><SunMark className="text-[#ffc93c]" />{me.spent.toLocaleString("en-IN")}</> : <span className="truncate text-[11px] font-bold text-[#93a3c9]">{t("lbUnranked")}</span>}
            </span>
          </>
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-[#b5c1de]">{t("lbJoin")}</span>
            <button onClick={() => openAuth({ mode: "login" })} className="shrink-0 rounded-full bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-3 py-1 text-[11px] font-black text-white">{t("lbLogin")}</button>
          </>
        )}
      </footer>
    </section>
  );
}
