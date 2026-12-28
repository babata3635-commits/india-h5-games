"use client";
// 个人中心的军衔卡（经营核心 v2，取代 VipCard）：军衔按经验值升级，军衔越高阳光桶上限越大。
// 规则见 @khelo/sun-vip 的 RANKS 和 docs/contracts/economy-v2.md。游客没有军衔，显示登录引导。
import { useState } from "react";
import { RANKS, rankOf } from "@khelo/sun-vip";
import { useI18n } from "@/lib/i18n";
import { VIP_LOOKS, VipBadge } from "./VipBadge";
import { SunMark } from "./SunMark";

const fmt = (n: number) => n.toLocaleString("en-IN");
const short = (n: number) => (n >= 100_000 ? `${n / 100_000} L` : n >= 1000 ? `${n / 1000}K` : String(n));

const TEXT = {
  en: {
    title: "Rank",
    locked: "Log in to earn XP and rank up",
    login: "Log in",
    xp: "XP",
    toNext: (n: string, name: string) => `${n} XP more to reach ${name}`,
    maxed: "Top rank reached. Hail the Emperor!",
    bucket: "Sun bucket holds up to",
    keyBonus: (p: number) => `+${p}% bonus Sun on every Game Key`,
    howTitle: "How to rank up",
    how: "Play to earn XP: every round you finish, every new level or personal best, your first round each day, and every Sun you spend in games. A higher rank gives you a bigger Sun bucket.",
    all: "All ranks",
    you: "You",
    start: "Start",
  },
  hi: {
    title: "रैंक",
    locked: "XP कमाने और रैंक बढ़ाने के लिए लॉग इन करें",
    login: "लॉग इन",
    xp: "XP",
    toNext: (n: string, name: string) => `${name} बनने के लिए ${n} XP और चाहिए`,
    maxed: "सबसे ऊँची रैंक! सम्राट की जय!",
    bucket: "Sun बकेट की सीमा",
    keyBonus: (p: number) => `हर Game Key पर +${p}% बोनस Sun`,
    howTitle: "रैंक कैसे बढ़ाएँ",
    how: "खेलकर XP कमाएँ: हर पूरा राउंड, हर नया लेवल या अपना नया रिकॉर्ड, रोज़ का पहला राउंड, और गेम में खर्च किया हर Sun। रैंक जितनी ऊँची, Sun बकेट उतनी बड़ी।",
    all: "सभी रैंक",
    you: "आप",
    start: "शुरुआत",
  },
  hl: {
    title: "Rank",
    locked: "XP kamane aur rank badhane ke liye Login karo",
    login: "Login karo",
    xp: "XP",
    toNext: (n: string, name: string) => `${name} banne ke liye ${n} XP aur chahiye`,
    maxed: "Top rank mil gayi. Emperor ki jai!",
    bucket: "Sun bucket ki limit",
    keyBonus: (p: number) => `Har Game Key par +${p}% bonus Sun`,
    howTitle: "Rank aise badhao",
    how: "Khelkar XP kamao: har poora round, har naya level ya personal best, din ka pehla round, aur games mein kharch kiya har Sun. Rank jitni upar, Sun bucket utni badi.",
    all: "Sab ranks",
    you: "Tum",
    start: "Start",
  },
} as const;

export interface RankView {
  level: number;
  xp?: number;
  nextAt: number | null;
  progress: number;
  bucketCap?: number;
  redeemBonusPct?: number;
}

export function RankCard({ rank, onLogin }: { rank: RankView | null; onLogin?: () => void }) {
  const { lang } = useI18n();
  const T = TEXT[lang];
  const name = (level: number) => rankOf(level)[lang === "hi" ? "hi" : "en"];
  const [open, setOpen] = useState(false);

  if (!rank) {
    return (
      <section className="mt-5 flex flex-wrap items-center gap-4 rounded-2xl border border-[#253a68] bg-[#14234a] p-4" data-testid="vip-card">
        <div className="opacity-50 grayscale"><VipBadge level={1} size={56} /></div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-[#a8b5d6]">{T.title}</div>
          <div className="text-sm font-black text-[#dbe3f4]">{T.locked}</div>
        </div>
        {onLogin && <button onClick={onLogin} className="shrink-0 whitespace-nowrap rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-3 py-2 text-xs font-black text-white">{T.login}</button>}
      </section>
    );
  }

  const me = rankOf(rank.level);
  const look = VIP_LOOKS[me.level]!;
  const xp = rank.xp ?? me.minXp;
  const pct = Math.round(Math.min(1, Math.max(0, rank.progress)) * 100);
  const cap = rank.bucketCap ?? 30_000 + me.bucketBonus;
  const bonus = rank.redeemBonusPct ?? me.redeemBonusPct;
  return (
    <section
      className="relative mt-5 overflow-hidden rounded-2xl border p-4 sm:p-5"
      style={{ borderColor: `${look.metal[2]}99`, background: `linear-gradient(135deg, ${look.metal[2]}33, #14234a 55%)` }}
      data-testid="vip-card"
    >
      <div className="flex items-center gap-4">
        <VipBadge level={me.level} size={84} />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-[#a8b5d6]">{T.title} {me.level}</div>
          <div className="text-2xl font-black" style={{ color: look.metal[1] }} data-testid="vip-level">{name(me.level)}</div>
          <div className="text-xs text-[#a8b5d6]">{T.xp}: <b className="text-white" data-testid="rank-xp">{fmt(xp)}</b></div>
        </div>
      </div>

      <div className="mt-4">
        <div className="h-2.5 overflow-hidden rounded-full bg-[#0c1530]">
          <div className="h-full rounded-full" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${look.metal[2]}, ${look.metal[1]})` }} />
        </div>
        <div className="mt-1.5 text-xs font-bold text-[#dbe3f4]">
          {rank.nextAt === null ? T.maxed : T.toNext(fmt(Math.max(0, rank.nextAt - xp)), name(me.level + 1))}
        </div>
      </div>

      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        <li className="rounded-xl bg-[#0c1530]/70 px-3 py-2 text-xs font-black text-[#ffc93c]">🪣 {T.bucket} <SunMark /> {fmt(cap)}</li>
        {bonus > 0 && <li className="rounded-xl bg-[#0c1530]/70 px-3 py-2 text-xs font-black text-[#ffc93c]">🎁 {T.keyBonus(bonus)}</li>}
      </ul>

      <div className="mt-4 rounded-xl border border-[#253a68] bg-[#0c1530]/50 p-3">
        <div className="text-xs font-black text-white">{T.howTitle}</div>
        <p className="mt-1 text-xs leading-5 text-[#a8b5d6]">{T.how}</p>
      </div>

      <button onClick={() => setOpen((o) => !o)} className="mt-3 text-xs font-black text-[#ffc93c]" aria-expanded={open}>
        {T.all} {open ? "▴" : "▾"}
      </button>
      {open && (
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5" data-testid="rank-list">
          {RANKS.map((r) => {
            const mine = r.level === me.level;
            const lit = r.level <= me.level;
            return (
              <li key={r.level} className={`flex flex-col items-center rounded-xl border p-2 text-center ${mine ? "border-[#ffc93c] bg-[#2a2010]" : "border-[#253a68] bg-[#0c1530]/60"}`}>
                <div className={lit ? "" : "opacity-40 grayscale"}><VipBadge level={r.level} size={40} /></div>
                <div className="mt-1 text-xs font-black text-white">{name(r.level)}{mine && <span className="ml-1 text-[10px] text-[#ffc93c]">· {T.you}</span>}</div>
                <div className="text-[10px] text-[#a8b5d6]">{r.minXp === 0 ? T.start : `${short(r.minXp)} XP`}</div>
                <div className="text-[10px] font-bold text-[#7ee2a8]">🪣 <SunMark /> {short(30_000 + r.bucketBonus)}</div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
