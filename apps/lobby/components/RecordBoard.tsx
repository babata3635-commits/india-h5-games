"use client";
// 游戏记录榜（改版第 5 批，取代阳光消耗榜）：每款游戏一个榜，按最高关或最高分排，只做荣誉不发奖。
// - 首页：电脑端在横幅右侧（一直展开，可切换游戏）；手机端在自研游戏下面，默认折叠成一条。
// - 游戏页：只显示这款游戏，手机默认折叠（只露"我的最好成绩 / 名次"），电脑默认展开。
// 一局结束（PLAY_END_EVENT）后自动刷新，弹一句我的名次或破纪录提示。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n, type Lang } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { openPlayer } from "@/lib/friends";
import { fetchRecordBoard, fetchRecordGames, formatRecord, PLAY_END_EVENT, recordGameDef, type PlayEndDetail, type RecordBoard as Board, type RecordEntry, type RecordGame, shortName } from "@/lib/records";
import { Face, Medal, MEDALS, Trophy } from "@/components/BoardBits";
import { VipTag } from "@/components/VipBadge";

const REFRESH_MS = 60_000;
const PICK_KEY = "k24_rb_game";
const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

type Props = {
  /** 固定显示这款游戏（游戏页）；不传 = 首页，可以切换 */
  gameId?: string;
  /** 可以折叠（手机） */
  collapsible?: boolean;
  defaultOpen?: boolean;
  /** 显示几行 */
  rows?: number;
  /** 行矮一点（首页横幅旁边，高度固定） */
  compact?: boolean;
  /** 在弹窗里：标题行右边显示关闭按钮；要登录时先关掉弹窗 */
  onClose?: () => void;
  className?: string;
};

function Row({ e, gameId, by, lang, you, compact }: { e: RecordEntry; gameId: string; by: Board["by"]; lang: Lang; you: string; compact: boolean }) {
  const m = e.rank <= 3 ? MEDALS[e.rank - 1] : null;
  return (
    <li
      data-testid="rb-row"
      className={`relative flex ${compact ? "min-h-[29px]" : "min-h-[34px]"} shrink-0 items-center gap-2 overflow-hidden rounded-xl px-2 ${e.isMe ? "ring-1 ring-[#ffa94d]" : m ? "ring-1 ring-white/10" : ""}`}
      style={{ background: m ? `linear-gradient(90deg, ${m.row}, rgba(255,255,255,.02) 75%)` : "rgba(255,255,255,.03)" }}
    >
      <span className="grid w-[27px] shrink-0 place-items-center">
        {m ? <span className={compact ? "scale-[.85]" : ""}><Medal rank={e.rank} /></span> : <span className="text-[15px] font-black italic text-[#7183ad]">{e.rank}</span>}
      </span>
      <button type="button" data-testid="rb-open" onClick={() => e.playerId && openPlayer(e.playerId)} disabled={!e.playerId} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <Face entry={e} size={compact ? 22 : e.rank === 1 ? 28 : 24} />
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className={`truncate text-[13px] font-extrabold ${e.isMe ? "text-[#ffb35c]" : e.rank === 1 ? "text-white" : "text-[#e2e8f6]"}`}>{shortName(e.name || "Player")}</span>
          {e.level != null && <VipTag level={e.level} height={14} />}
          {e.isMe && <span className="shrink-0 rounded-full bg-[#ffa94d] px-1.5 py-px text-[9px] font-black uppercase text-[#1d2b53]">{you}</span>}
        </span>
      </button>
      <span className="shrink-0 text-right text-[12.5px] font-black tabular-nums" style={{ color: m?.text ?? "#cfd9ef" }}>{formatRecord(gameId, by, e.value, lang)}</span>
    </li>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export default function RecordBoard({ gameId: fixed, collapsible = false, defaultOpen = true, rows = 10, compact = false, onClose, className = "" }: Props) {
  const { t, lang } = useI18n();
  const { openAuth, toast } = useUI();
  const [games, setGames] = useState<RecordGame[] | null>(null);
  const [picked, setPicked] = useState<string | null>(fixed ?? null);
  const [board, setBoard] = useState<Board | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(!collapsible || defaultOpen);

  // 有记录榜、大厅里也有的游戏
  useEffect(() => {
    let alive = true;
    void fetchRecordGames().then((list) => {
      if (!alive) return;
      const ok = list.filter((g) => recordGameDef(g.id));
      setGames(ok);
      if (fixed) return;
      let saved: string | null = null;
      try { saved = localStorage.getItem(PICK_KEY); } catch { /* 无痕模式 */ }
      setPicked((cur) => cur ?? (ok.find((g) => g.id === saved) ?? ok[0])?.id ?? null);
    });
    return () => { alive = false; };
  }, [fixed]);

  const gameId = fixed ?? picked;
  const listed = !!gameId && !!games?.some((g) => g.id === gameId);
  const gameRef = useRef(gameId);
  gameRef.current = gameId;
  // 取不到就保留原来的；切游戏时先发后到的旧结果丢掉
  const load = useCallback(async () => {
    if (!gameId || !listed) return null;
    const b = await fetchRecordBoard(gameId);
    if (!b || gameRef.current !== b.game) return null;
    setBoard(b);
    setLoaded(true);
    return b;
  }, [gameId, listed]);

  // 首页折叠时不请求；游戏页折叠时也取（标题行要显示"我的最好成绩 · 名次"）
  const active = open || !!fixed;
  useEffect(() => {
    if (!active || !listed) return;
    setLoaded(false);
    void load();
    const id = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [active, listed, load]);

  // 一局结束：刷新这款游戏的榜；游戏页的榜负责提示我的名次 / 破纪录
  useEffect(() => {
    const onEnd = (ev: Event) => {
      const d = (ev as CustomEvent<PlayEndDetail>).detail;
      if (!d || d.gameId !== gameId || !listed) return;
      void load().then((b) => {
        const mine = b?.me;
        if (!fixed || !b || !mine || mine.value <= 0) return;
        const broke = d.best.newBest && (b.by === "level" ? d.best.level : b.by === "time" ? d.best.time : d.best.score) === mine.value;
        // 游客没有名次：只在破纪录时提示，免得每局都弹
        if (!mine.rank && !broke) return;
        const v = formatRecord(b.game, b.by, mine.value, lang);
        const def = recordGameDef(b.game);
        const name = def ? (lang === "hi" ? def.hindiTitle : def.title) : b.game;
        const text = !mine.rank ? fill(t("rbNewRecord"), { v }) : fill(t(broke ? "rbNewRank" : "rbEndRank"), { v, r: mine.rank, g: name });
        // 同时升了军衔：先让升级提示显示完
        window.setTimeout(() => toast(text), d.leveledUp ? 3000 : 0);
      });
    };
    window.addEventListener(PLAY_END_EVENT, onEnd);
    return () => window.removeEventListener(PLAY_END_EVENT, onEnd);
  }, [gameId, listed, fixed, lang, t, toast, load]);

  function pick(id: string) {
    setPicked(id);
    try { localStorage.setItem(PICK_KEY, id); } catch { /* 无痕模式 */ }
  }

  const def = gameId ? recordGameDef(gameId) : undefined;
  const cur = board?.game === gameId ? board : null;
  const by = cur?.by ?? games?.find((g) => g.id === gameId)?.by ?? "level";
  const top = (cur?.top ?? []).slice(0, rows);
  const me = cur?.me;
  const myLine = me && me.value > 0 ? formatRecord(gameId!, by, me.value, lang) : null;
  const gameName = def ? (lang === "hi" ? def.hindiTitle : def.title) : "";
  const pickerGames = useMemo(() => (fixed ? [] : games ?? []), [fixed, games]);

  // 游戏页：这款游戏没有记录榜就不显示
  if (fixed && games && !listed) return null;

  return (
    <section
      data-testid="record-board"
      aria-label={t("rbTitle")}
      className={`relative flex flex-col overflow-hidden rounded-3xl ring-1 ring-[#ffc93c]/30 shadow-[0_18px_50px_rgba(5,10,30,.45)] ${className}`}
      style={{ background: "radial-gradient(120% 60% at 15% -10%, rgba(255,201,60,.2), transparent 60%), linear-gradient(180deg,#1f3466,#172a55)" }}
    >
      {/* 游戏内面板那样的金色点线内框 */}
      <span aria-hidden className="pointer-events-none absolute inset-[5px] rounded-[20px] border-2 border-dotted border-[#ffc93c]/30" />

      <header className="relative flex items-center gap-2.5 px-3.5 pb-2 pt-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#3a2408] to-[#1d2b53] p-1 ring-1 ring-[#ffc93c]/50 shadow-[0_0_18px_rgba(255,201,60,.35)]"><Trophy /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-['Baloo_2',system-ui,sans-serif] text-[16px] font-extrabold leading-tight text-[#ffd76a]">{fixed ? `${t("rbTitle")} · ${gameName}` : t("rbTitle")}</span>
          <span className="block truncate text-[10.5px] font-bold text-[#93a3c9]">
            {!open && myLine
              ? `${t("rbYourBest")} ${myLine}${me?.rank ? ` · #${me.rank}` : ""}`
              : by === "time" ? `${fixed ? "" : `${gameName} · `}${t(gameId === "sadak" ? "rbLapSub" : "rbTimeSub")}`
              : cur && cur.players > 0 ? `${fixed ? "" : `${gameName} · `}${fill(t("rbPlayers"), { n: cur.players.toLocaleString("en-IN") })}` : t("rbSub")}
          </span>
        </span>
        {collapsible && (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="rb-toggle" aria-label={open ? t("rbHide") : t("rbShow")} className="k24-round-btn !h-8 !w-8 shrink-0">
            <Chevron open={open} />
          </button>
        )}
        {onClose && <button type="button" onClick={onClose} data-testid="rb-close" aria-label={t("rbHide")} className="k24-round-btn shrink-0 text-lg">×</button>}
      </header>

      {open && (
        <>
          {/* 选游戏：横排游戏图标 */}
          {pickerGames.length > 1 && (
            <div role="tablist" aria-label="Games" className="hide-scrollbar relative flex shrink-0 gap-1.5 overflow-x-auto px-3 pb-2">
              {pickerGames.map((g) => {
                const d = recordGameDef(g.id)!;
                const on = g.id === gameId;
                return (
                  <button key={g.id} role="tab" aria-selected={on} data-testid="rb-game" data-game={g.id} onClick={() => pick(g.id)} title={lang === "hi" ? d.hindiTitle : d.title}
                    className={`relative h-9 w-9 shrink-0 overflow-hidden rounded-xl transition ${on ? "ring-2 ring-[#ffc93c] shadow-[0_0_12px_rgba(255,201,60,.55)]" : "opacity-60 ring-1 ring-white/10 hover:opacity-100"}`}>
                    {d.thumb ? <img src={d.thumb} alt="" width={36} height={36} loading="lazy" className="h-full w-full object-cover" /> : <span className="grid h-full w-full place-items-center bg-[#172850] text-lg">{d.emoji}</span>}
                  </button>
                );
              })}
            </div>
          )}

          <ol data-testid="rb-list" aria-busy={!loaded} className="relative flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2.5">
            {top.map((e) => <Row key={`${cur?.game}-${e.rank}`} e={e} gameId={gameId!} by={by} lang={lang} you={{ en: "You", hi: "आप", hl: "Tum" }[lang]} compact={compact} />)}
            {loaded && top.length === 0 && (
              <li className="grid flex-1 place-items-center rounded-xl border border-dashed border-white/10 px-3 py-6 text-center text-xs font-bold text-[#8a9bc4]">{t("rbEmpty")}</li>
            )}
            {!loaded && top.length === 0 && Array.from({ length: Math.min(rows, 5) }, (_, i) => <li key={i} className="min-h-[34px] animate-pulse rounded-xl bg-white/[.04]" />)}
          </ol>

          <footer className="relative mx-2.5 mb-2.5 mt-2 flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2 ring-1 ring-white/[.06]">
            {me && me.value > 0 && me.registered ? (
              <>
                <span className="text-[11px] font-bold text-[#93a3c9]">{t("rbYourBest")}</span>
                <span data-testid="rb-my-best" className="text-xs font-black text-white">{myLine}</span>
                <span className="ml-auto text-[11px] font-bold text-[#93a3c9]">{t("rbYourRank")}</span>
                <span data-testid="rb-my-rank" className="text-sm font-black text-[#ffb35c]">{me.rank ? `#${me.rank}` : "—"}</span>
              </>
            ) : me && !me.registered ? (
              <>
                <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-[#b5c1de]">{myLine ? `${t("rbYourBest")} ${myLine} · ` : ""}{t("rbJoin")}</span>
                <button onClick={() => { onClose?.(); openAuth({ mode: "login", quick: true }); }} className="k24-candy shrink-0 px-3 py-1 !text-[11px]">{t("rbRegister")}</button>
              </>
            ) : (
              <span className="min-w-0 flex-1 truncate text-center text-[11px] font-bold text-[#93a3c9]">{t(by !== "time" ? "rbNotPlayed" : gameId === "sadak" ? "rbLapNone" : "rbTimeNone")}</span>
            )}
          </footer>
        </>
      )}
    </section>
  );
}
