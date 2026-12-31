"use client";
// 任务大厅（改版第 4–6 条）：首页入口条 + 弹窗。每日登录、看视频、邀请好友、注册。
// 样式按游戏内面板（k24-panel、糖果按钮）。接口见 docs/contracts/tasks.md，数据在 lib/tasks.ts。
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { SunMark } from "@/components/SunMark";
import { claimDailyTask, claimInvites, claimVideo, claimVideoGoal, inviteUrl, nextVideo, refreshTasks, startVideo, useTasks, type TaskList, type VideoGoal, type VideoStart } from "@/lib/tasks";
import { useBackClose } from "@/lib/back-close";
import { promoHref, reportTap, videoPlaying } from "@/lib/promo-stats";
import VideoAdLink from "@/components/VideoAdLink";

const TEXT = {
  en: {
    hall: "Task Hall", hallSub: "Daily reward · Watch videos · Invite friends", ready: (n: number) => `${n} ready`, close: "Close",
    daily: "Daily login", dailySub: "Come back every day for free Sun", claim: "Claim", claimed: "Claimed", nextIn: (t: string) => `Next in ${t}`,
    signupFirst: "Sign up first", video: "Watch a video", videoLong: (s: number, n: string) => `${s}s video: ${n}`, videoShort: (n: string) => `Short video: ${n}`, goal: (n: number) => `Watch ${n} video${n === 1 ? "" : "s"} today`, watch: "Watch", doneToday: "Done for today",
    invite: "Invite friends", inviteSub: (n: number) => `Your friend signs up and plays ${n} games`, copy: "Copy link", copied: "Link copied", share: "Share",
    inviteNote: (n: number) => `Up to ${n} rewards a day. A second account on the same phone does not count.`, claimAll: (n: number) => `Claim ${n}`,
    friends: "Your invites", st: { pending: "Playing", ready: "Ready", paid: "Paid", rejected: "Not counted" } as Record<string, string>,
    noName: "New player", signup: "Sign up", signupSub: "Create an account, keep your Sun safe", got: (n: string) => `+${n} Sun!`,
    rewardIn: (s: number) => `Reward in ${s}s`, rewardReady: "Reward unlocked!", fullDrama: "See more", tapPlay: "Tap to play",
    leave: "Leave now?", leaveSub: (s: number, n: string) => `The video isn't finished. Watch ${s}s more to get ${n} Sun. If you leave now, you get nothing.`, stay: "Keep watching", quit: "Leave",
    wellDone: "Reward received!", today: (a: number, b: number) => `Today ${a}/${b}`, next: "Next video", back: "Back to tasks", settling: "Adding your reward…", tomorrow: "Come back tomorrow", waiting: (n: number) => `${n} more tomorrow`, error: "Something went wrong. Try again.", retry: "Try again", cantPlay: "Videos can't play right now", cantPlaySub: "Check your internet. If you use an ad blocker, turn it off for SunQQ.",
    shareText: (n: number) => `Play free games on SunQQ with me!${n > 0 ? ` Sign up with my link and get ☀${fmt(n)} Sun.` : ""}`,
  },
  hi: {
    hall: "टास्क हॉल", hallSub: "रोज़ का इनाम · वीडियो देखें · दोस्त बुलाएँ", ready: (n: number) => `${n} तैयार`, close: "बंद करें",
    daily: "रोज़ लॉगिन", dailySub: "हर दिन आएँ, मुफ़्त Sun पाएँ", claim: "लें", claimed: "ले लिया", nextIn: (t: string) => `${t} में अगला`,
    signupFirst: "पहले साइन अप करें", video: "वीडियो देखें", videoLong: (s: number, n: string) => `${s} सेकंड का वीडियो: ${n}`, videoShort: (n: string) => `छोटा वीडियो: ${n}`, goal: (n: number) => `आज ${n} वीडियो देखें`, watch: "देखें", doneToday: "आज के लिए पूरा",
    invite: "दोस्त बुलाएँ", inviteSub: (n: number) => `दोस्त साइन अप करे और ${n} गेम खेले`, copy: "लिंक कॉपी करें", copied: "लिंक कॉपी हो गया", share: "शेयर",
    inviteNote: (n: number) => `रोज़ ज़्यादा से ज़्यादा ${n} इनाम। एक ही फ़ोन पर बना दूसरा अकाउंट नहीं गिना जाता।`, claimAll: (n: number) => `${n} लें`,
    friends: "आपके बुलाए दोस्त", st: { pending: "खेल रहे हैं", ready: "तैयार", paid: "मिल गया", rejected: "नहीं गिना" } as Record<string, string>,
    noName: "नया खिलाड़ी", signup: "साइन अप", signupSub: "अकाउंट बनाएँ, अपना Sun सुरक्षित रखें", got: (n: string) => `+${n} Sun!`,
    rewardIn: (s: number) => `${s} सेकंड में इनाम`, rewardReady: "इनाम खुल गया!", fullDrama: "और देखें", tapPlay: "चलाने के लिए टैप करें",
    leave: "अभी छोड़ें?", leaveSub: (s: number, n: string) => `वीडियो पूरा नहीं हुआ। ${n} Sun के लिए ${s} सेकंड और देखें। अभी छोड़ेंगे तो कुछ नहीं मिलेगा।`, stay: "देखते रहें", quit: "छोड़ें",
    wellDone: "इनाम मिल गया!", today: (a: number, b: number) => `आज ${a}/${b}`, next: "अगला वीडियो", back: "टास्क पर वापस", settling: "इनाम जोड़ा जा रहा है…", tomorrow: "कल फिर आएँ", waiting: (n: number) => `${n} कल मिलेंगे`, error: "कुछ गड़बड़ हुई। फिर कोशिश करें।", retry: "फिर कोशिश करें", cantPlay: "वीडियो अभी नहीं चल रहा", cantPlaySub: "इंटरनेट जाँचें। ऐड ब्लॉकर हो तो SunQQ के लिए बंद करें।",
    shareText: (n: number) => `मेरे साथ SunQQ पर मुफ़्त गेम खेलें!${n > 0 ? ` मेरे लिंक से साइन अप करें और ☀${fmt(n)} Sun पाएँ।` : ""}`,
  },
  hl: {
    hall: "Task Hall", hallSub: "Daily reward · Video dekho · Dost bulao", ready: (n: number) => `${n} ready`, close: "Band karo",
    daily: "Daily login", dailySub: "Roz aao, free Sun lo", claim: "Claim", claimed: "Claimed", nextIn: (t: string) => `Agla ${t} mein`,
    signupFirst: "Pehle Sign up", video: "Video dekho", videoLong: (s: number, n: string) => `${s}s ka video: ${n}`, videoShort: (n: string) => `Chhota video: ${n}`, goal: (n: number) => `Aaj ${n} video${n === 1 ? "" : "s"} dekho`, watch: "Dekho", doneToday: "Aaj ka ho gaya",
    invite: "Dost bulao", inviteSub: (n: number) => `Dost Sign up kare aur ${n} games khele`, copy: "Link copy karo", copied: "Link copy ho gaya", share: "Share",
    inviteNote: (n: number) => `Ek din mein max ${n} rewards. Same phone par doosra account count nahi hota.`, claimAll: (n: number) => `${n} claim karo`,
    friends: "Tumhare bulaye dost", st: { pending: "Playing", ready: "Ready", paid: "Mil gaya", rejected: "Count nahi hua" } as Record<string, string>,
    noName: "Naya player", signup: "Sign up", signupSub: "Account banao, apna Sun safe rakho", got: (n: string) => `+${n} Sun!`,
    rewardIn: (s: number) => `${s}s mein reward`, rewardReady: "Reward unlock ho gaya!", fullDrama: "Aur dekho", tapPlay: "Play karne ke liye tap karo",
    leave: "Abhi chhodna hai?", leaveSub: (s: number, n: string) => `Video poora nahi hua. ${n} Sun ke liye ${s}s aur dekho. Abhi chhodoge to kuch nahi milega.`, stay: "Dekhte raho", quit: "Chhodo",
    wellDone: "Reward mil gaya!", today: (a: number, b: number) => `Aaj ${a}/${b}`, next: "Agla video", back: "Tasks par wapas", settling: "Reward add ho raha hai…", tomorrow: "Kal phir aao", waiting: (n: number) => `${n} aur kal milenge`, error: "Kuch gadbad ho gayi. Phir try karo.", retry: "Phir try karo", cantPlay: "Video abhi nahi chal raha", cantPlaySub: "Internet check karo. Ad blocker use karte ho to SunQQ ke liye band karo.",
    shareText: (n: number) => `Mere saath SunQQ par free games khelo!${n > 0 ? ` Mere link se Sign up karo aur ☀${fmt(n)} Sun pao.` : ""}`,
  },
};
type Tx = (typeof TEXT)["en"];

const fmt = (n: number) => n.toLocaleString("en-IN");
function clock(ms: number) {
  const m = Math.max(0, Math.ceil(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

function useTx(): Tx {
  const { lang } = useI18n();
  return TEXT[lang];
}

function Icon({ kind, className = "h-9 w-9" }: { kind: "gift" | "cal" | "play" | "friends" | "star"; className?: string }) {
  const p: Record<string, React.ReactNode> = {
    gift: <><rect x="3.5" y="9" width="17" height="11" rx="2" fill="#ff8a1f" /><rect x="2.5" y="6.5" width="19" height="4" rx="1.5" fill="#ffc93c" /><rect x="10.7" y="6.5" width="2.6" height="13.5" fill="#e23d5b" /><path d="M12 6.5C9 2 5.5 4.5 8 6.5M12 6.5c3-4.5 6.5-2 4 0" stroke="#e23d5b" strokeWidth="1.8" fill="none" strokeLinecap="round" /></>,
    cal: <><rect x="3.5" y="5" width="17" height="15" rx="3" fill="#3cc4b8" /><rect x="3.5" y="5" width="17" height="5" rx="2.5" fill="#1fa398" /><path d="M8 3v4M16 3v4" stroke="#1d2b53" strokeWidth="2" strokeLinecap="round" /><path d="m9 14.5 2 2 4-4" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>,
    play: <><rect x="2.5" y="4.5" width="19" height="15" rx="4" fill="#e755a7" /><path d="M10 9v6l5-3z" fill="#fff" /></>,
    friends: <><circle cx="8.5" cy="9" r="3.3" fill="#ffc93c" /><circle cx="16" cy="9.5" r="2.8" fill="#3cc4b8" /><path d="M2.5 19c.6-3.6 3-5.5 6-5.5s5.4 1.9 6 5.5z" fill="#ffc93c" /><path d="M13.2 19c.3-2.4 1.4-4.4 3-4.8 2.4.1 4.6 1.9 5.3 4.8z" fill="#3cc4b8" /></>,
    star: <path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z" fill="#ffc93c" stroke="#1d2b53" strokeWidth="1.4" strokeLinejoin="round" />,
  };
  return <svg viewBox="0 0 24 24" className={`${className} shrink-0 drop-shadow-[0_2px_0_rgba(29,43,83,.6)]`} aria-hidden>{p[kind]}</svg>;
}

function Reward({ n }: { n: number }) {
  return <span className="inline-flex items-center gap-1 rounded-full bg-[#0c1530]/70 px-2 py-0.5 text-xs font-black text-[#ffd76a] ring-1 ring-[#ffc93c]/40"><SunMark /> {fmt(n)}</span>;
}

/** 首页入口条：手机上和记录榜并排、各占一半（只放图标和名字，可领数量缩成右上角红点）；电脑上整条 */
export function TaskHallEntry() {
  const tx = useTx();
  const ui = useUI();
  const t = useTasks();
  const n = t?.claimable ?? 0;
  return (
    <button onClick={() => ui.openTasks()} data-testid="task-hall-entry" className="k24-panel relative flex w-full min-w-0 min-h-[60px] items-center gap-2 px-3 py-2.5 text-left transition-transform active:scale-[.99] sm:gap-3 sm:px-4">
      <Icon kind="gift" className="h-[30px] w-[30px] sm:h-9 sm:w-9" />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-black leading-tight text-white sm:truncate sm:text-lg" style={{ fontFamily: '"Baloo 2",system-ui,sans-serif' }}>{tx.hall}</span>
        <span className="hidden truncate text-xs text-[#a8b5d6] sm:block">{tx.hallSub}</span>
      </span>
      {n > 0 && (
        <span className="absolute -right-1 -top-1.5 z-10 grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-[#e23d5b] px-1.5 text-[11px] font-black text-white shadow-[0_0_12px_rgba(226,61,91,.6)] lg:static lg:h-auto lg:px-2.5 lg:py-1" data-testid="task-hall-ready">
          <span className="lg:hidden" aria-label={tx.ready(n)}>{n}</span>
          <span className="hidden lg:inline">{tx.ready(n)}</span>
        </span>
      )}
      <span aria-hidden className="hidden shrink-0 sm:block text-xl font-black text-[#ffc93c]">›</span>
    </button>
  );
}

/** 电脑端首页：分类条右边的小按钮（原来占一整条，用户 12-22 说太长） */
export function TaskHallChip() {
  const tx = useTx();
  const ui = useUI();
  const n = useTasks()?.claimable ?? 0;
  return (
    <button onClick={() => ui.openTasks()} title={tx.hallSub} data-testid="task-hall-entry" className="hidden shrink-0 items-center gap-2 rounded-full bg-[#172850] py-1 pl-2 pr-4 text-[13px] font-extrabold text-white ring-1 ring-[#ffc93c]/60 transition-colors hover:bg-[#1e3160] lg:flex">
      <Icon kind="gift" className="h-7 w-7" />{tx.hall}
      {n > 0 && <span aria-label={tx.ready(n)} data-testid="task-hall-ready" className="grid h-5 min-w-5 place-items-center rounded-full bg-[#e23d5b] px-1.5 text-[11px] font-black text-white">{n}</span>}
    </button>
  );
}

function Row({ icon, title, sub, reward, children, testId }: { icon: Parameters<typeof Icon>[0]["kind"]; title: string; sub: string; reward?: number; children: React.ReactNode; testId: string }) {
  return (
    <li data-testid={testId} className="rounded-2xl bg-[#0f1d40]/80 p-3 ring-1 ring-[#2f4a82]">
      <div className="flex items-center gap-3">
        <Icon kind={icon} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-black text-white">{title}</span>
            {reward !== undefined && reward > 0 && <Reward n={reward} />}
          </div>
          <p className="mt-0.5 text-[11px] leading-4 text-[#93a3c9]">{sub}</p>
        </div>
        <div className="shrink-0">{children}</div>
      </div>
    </li>
  );
}

const btn = "k24-candy px-4 py-2 text-xs disabled:opacity-50 disabled:active:translate-y-0";
const btnOff = "rounded-full bg-[#172850] px-3 py-2 text-[11px] font-extrabold text-[#8a9bc4] ring-1 ring-[#2f4a82]";
/** 灰色次要按钮。globals.css 里 button { font:inherit } 会盖过字号类，所以字号放在里面的 span 上 */
function OffBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <button onClick={onClick} className="rounded-full bg-[#172850] px-3 py-2 ring-1 ring-[#2f4a82]"><span className="block whitespace-nowrap text-[11px] font-extrabold leading-4 text-[#a8b5d6]">{children}</span></button>;
}

function InviteBlock({ t, tx, busy, run }: { t: TaskList; tx: Tx; busy: boolean; run: (f: () => Promise<void>) => void }) {
  const ui = useUI();
  const inv = t.invite;
  if (!inv.code) return null;
  const url = inviteUrl(window.location.origin, inv.code);
  const text = `${tx.shareText(t.register.amount)} ${url}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); ui.toast(tx.copied); } catch { ui.toast(url); }
  };
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: "SunQQ", text: tx.shareText(t.register.amount), url }); return; } catch { return; }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };
  return (
    <div className="mt-3 space-y-2">
      <div className="flex items-center gap-2 rounded-xl bg-[#0c1530] px-3 py-2 ring-1 ring-[#2f4a82]">
        <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[#c7d2ec]" data-testid="invite-link">{url}</span>
      </div>
      <div className="flex gap-2">
        <button onClick={copy} className="k24-candy k24-candy-teal flex-1 py-2 text-xs">{tx.copy}</button>
        <button onClick={share} className="k24-candy flex-1 py-2 text-xs">{tx.share}</button>
      </div>
      {inv.ready > 0 && (
        <button disabled={busy || inv.todayLeft <= 0} data-testid="invite-claim" onClick={() => run(async () => {
          const r = await claimInvites();
          if (r.amount > 0) ui.toast(tx.got(fmt(r.amount)));
          else if (r.waiting > 0) ui.toast(tx.waiting(r.waiting));
        })} className={`${btn} w-full py-2.5`}>
          {inv.todayLeft > 0 ? <>{tx.claimAll(Math.min(inv.ready, inv.todayLeft))} · <SunMark /> {fmt(Math.min(inv.ready, inv.todayLeft) * inv.reward)}</> : tx.tomorrow}
        </button>
      )}
      <p className="text-[10px] leading-4 text-[#7183ad]">{tx.inviteNote(inv.perDay)}</p>
      {inv.friends.length > 0 && (
        <div>
          <div className="mb-1 text-[11px] font-black text-[#a8b5d6]">{tx.friends}</div>
          <ul className="max-h-36 space-y-1 overflow-y-auto pr-1">
            {inv.friends.map((f, i) => (
              <li key={i} className="flex items-center justify-between gap-2 rounded-lg bg-[#0c1530]/70 px-2.5 py-1.5 text-[11px]">
                <span className="min-w-0 truncate font-bold text-white">{f.name || tx.noName}</span>
                <span className="shrink-0 text-[#93a3c9]">{f.status === "pending" ? `${f.registered ? "" : "· "}${f.plays}/${inv.minPlays}` : ""}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 font-black ${f.status === "ready" ? "bg-[#ffc93c] text-[#1d2b53]" : f.status === "paid" ? "bg-[#1fa398]/30 text-[#7fe3d8]" : f.status === "rejected" ? "bg-[#e23d5b]/20 text-[#ff8aa0]" : "bg-[#172850] text-[#a8b5d6]"}`}>{tx.st[f.status]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** 看视频任务：次数、长短视频奖励，下面是当天累计达标奖（达标后自动出现领取按钮） */
function VideoBlock({ t, tx, busy, now, run, signup, onStart }: { t: TaskList; tx: Tx; busy: boolean; now: number; run: (f: () => Promise<void>) => void; signup: () => void; onStart: (v: VideoStart) => void }) {
  const ui = useUI();
  const v = t.video;
  const full = v.done >= v.perDay;
  const rates = [v.longReward !== null && tx.videoLong(v.minSec, fmt(v.longReward)), v.shortReward !== null && tx.videoShort(fmt(v.shortReward))].filter(Boolean).join(" · ");
  return (
    <li data-testid="task-video-row" className="rounded-2xl bg-[#0f1d40]/80 p-3 ring-1 ring-[#2f4a82]">
      <div className="flex items-center gap-3">
        <Icon kind="play" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-sm font-black text-white">{tx.video}</span><span className="rounded-full bg-[#1fa398]/25 px-2 py-0.5 text-xs font-black text-[#7fe3d8]" data-testid="task-video-count">{tx.today(v.done, v.perDay)}</span></div>
          <p className="mt-0.5 text-[11px] font-bold leading-4 text-[#ffd76a]">{full ? tx.nextIn(clock(v.nextAt - now)) : rates}</p>
        </div>
        <div className="shrink-0">
          {!v.allowed ? <OffBtn onClick={signup}>{tx.signupFirst}</OffBtn>
            : full ? <span className={btnOff}>✓ {tx.doneToday}</span>
            : <button disabled={busy} data-testid="task-video-start" onClick={() => run(async () => onStart(await startVideo()))} className={btn}>▶ {tx.watch}</button>}
        </div>
      </div>
      {v.goals.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {v.goals.map((g) => (
            <li key={g.count} data-testid={`task-goal-${g.count}`} className={`flex min-h-11 items-center gap-2 rounded-xl px-3 py-1.5 ring-1 ${g.ready ? "bg-[#ffc93c]/10 ring-[#ffc93c]/60" : "bg-[#0c1530]/70 ring-[#2f4a82]/60"}`}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-[11px] font-bold text-white">{tx.goal(g.count)}</span><Reward n={g.reward} /></div>
                {!g.claimed && !g.ready && <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-[#ffd166] to-[#ff9f1c]" style={{ width: `${Math.min(1, v.done / g.count) * 100}%` }} /></div>}
              </div>
              {g.claimed ? <span className="shrink-0 text-[11px] font-black text-[#7fe3d8]">✓ {tx.claimed}</span>
                : g.ready ? <button disabled={busy} onClick={() => run(async () => { const r = await claimVideoGoal(g.count); if (r.granted) ui.toast(tx.got(fmt(r.amount ?? g.reward))); })} className={`${btn} shrink-0`}>{tx.claim}</button>
                : <span className="shrink-0 text-[11px] font-black text-[#93a3c9]">{Math.min(v.done, g.count)}/{g.count}</span>}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** 这么久连视频信息都没读到，就当放不出来（有的拦截方式不报错，只是一直没有回应） */
const LOAD_TIMEOUT_MS = 20_000;

/** 看视频：按视频本身的比例完整显示（竖版、横版、方形都不裁切），播放满规定秒数（start.minSec）自动结算奖励。放不出来时自动换下一条，都不行才提示。 */
function VideoWatch({ start, tx, goals, onNext, onClose }: { start: VideoStart; tx: Tx; goals: VideoGoal[]; onNext: (v: VideoStart) => void; onClose: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [watched, setWatched] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  /** 结算结果：今天看满几次；null = 还没到账 */
  const [doneNow, setDoneNow] = useState<number | null>(null);
  const claimed = doneNow !== null;
  const [err, setErr] = useState("");
  const [warn, setWarn] = useState(false);
  const [dead, setDead] = useState(false);
  const last = useRef<number | null>(null);
  const mounted = useRef(false);
  const switching = useRef(false);
  const need = start.minSec;
  const left = Math.max(0, Math.ceil(need - watched));

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.play().catch(() => {
      // 浏览器不让带声音自动播：先静音播，再不行就等玩家点
      v.muted = true;
      v.play().catch(() => setBlocked(true));
    });
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const swap = async (get: () => Promise<VideoStart>) => {
    if (switching.current) return;
    switching.current = true;
    try {
      const next = await get();
      if (mounted.current) onNext(next); // 等的时候玩家已经关掉了就算了
    } catch {
      if (mounted.current) setDead(true);
    }
    switching.current = false;
  };
  const onFail = () => {
    if (claimed || left === 0) return; // 已经看满了，照样能领
    void swap(() => nextVideo(start.video.id));
  };
  const failRef = useRef(onFail);
  failRef.current = onFail;
  useEffect(() => {
    const id = window.setTimeout(() => {
      if ((ref.current?.readyState ?? 0) < HTMLMediaElement.HAVE_METADATA) failRef.current();
    }, LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, []);
  // 只累计真正在播放的时间（暂停、切到后台、拖进度都不算）
  const onTime = () => {
    const v = ref.current;
    if (!v) return;
    const cur = v.currentTime;
    if (last.current !== null && !v.paused) {
      const d = cur - last.current;
      if (d > 0 && d < 1.5) setWatched((w) => Math.min(need + 1, w + d));
    }
    last.current = cur;
  };

  const claim = async () => {
    setBusy(true);
    setErr("");
    try {
      const r = await claimVideo(start.watchId);
      if (r.granted) {
        setDoneNow(r.done ?? start.done + 1);
        setWarn(false);
        ref.current?.pause();
      } else if (r.reason === "too_soon" && r.waitMs) setErr(tx.rewardIn(Math.ceil(r.waitMs / 1000)));
      else setErr(tx.error);
    } catch { setErr(tx.error); }
    setBusy(false);
  };

  // 看满就自动结算；没成功（断网等）底部留着领取按钮，可以手动再点
  const claimRef = useRef(claim);
  claimRef.current = claim;
  const finished = left === 0;
  useEffect(() => { if (finished) void claimRef.current(); }, [finished]);

  const close = () => {
    if (claimed || finished || dead) return onClose();
    ref.current?.pause();
    setWarn(true);
  };
  // 返回键：没看完先提醒，再按一次才离开
  useBackClose(true, onClose);
  useBackClose(!warn && !claimed && !finished && !dead, close);
  const stay = () => {
    setWarn(false);
    ref.current?.play().catch(() => setBlocked(true));
  };

  const pct = Math.min(1, watched / need);
  return (
    <div className="fixed inset-0 z-[75] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label={start.video.title || tx.video} data-testid="task-video">
      <div className="flex items-center gap-3 px-3 pb-2 pt-[max(.75rem,env(safe-area-inset-top))]">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-black text-white">{start.video.title || tx.video}</div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-gradient-to-r from-[#ffd166] to-[#ff9f1c] transition-[width] duration-300" style={{ width: `${pct * 100}%` }} /></div>
        </div>
        <button onClick={close} aria-label={tx.close} data-testid="task-video-close" className="k24-round-btn shrink-0 text-lg">×</button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {/* 用绝对定位撑满：放在 grid/流式布局里竖版视频会按原高溢出，盖住下面的领取按钮 */}
        <video
          ref={ref}
          src={start.video.url}
          poster={start.video.poster || undefined}
          playsInline
          loop
          preload="auto"
          onPlaying={() => videoPlaying(start.video.id, start.watchId, start.video.pixel)}
          onTimeUpdate={onTime}
          onError={onFail}
          onSeeking={() => { last.current = null; }}
          className="absolute inset-0 h-full w-full object-contain"
          data-testid="task-video-el"
        />
        {!claimed && !dead && <VideoAdLink video={start.video} player={ref} onBlocked={() => setBlocked(true)} />}
        {dead && (
          <div className="absolute inset-0 grid place-items-center bg-black px-6 text-center" role="alert" data-testid="task-video-failed">
            <div>
              <p className="text-base font-black text-white">{tx.cantPlay}</p>
              <p className="mt-1 text-xs font-bold text-[#a8b5d6]">{tx.cantPlaySub}</p>
              <button onClick={() => void swap(startVideo)} className={`${btn} mt-4 px-6 py-3`}>{tx.retry}</button>
            </div>
          </div>
        )}
        {warn && !claimed && !finished && !dead && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-black/75 p-5" data-testid="task-video-leave">
            <div role="alertdialog" aria-label={tx.leave} className="k24-panel relative w-full max-w-xs p-5 text-center">
              <p className="relative text-lg font-black text-white">{tx.leave}</p>
              <p className="relative mt-2 text-sm leading-5 text-[#c7d2ec]">{tx.leaveSub(left, fmt(start.reward))}</p>
              <button onClick={stay} className="k24-candy relative mt-4 w-full py-3 text-sm">▶ {tx.stay}</button>
              <button onClick={onClose} className="relative mt-2 w-full py-2"><span className="text-sm font-bold text-[#a8b5d6] underline">{tx.quit}</span></button>
            </div>
          </div>
        )}
        {doneNow !== null && <VideoResult start={start} tx={tx} done={doneNow} goals={goals} onNext={() => void swap(startVideo)} onClose={onClose} />}
        {blocked && !dead && !warn && (
          <button onClick={() => { const v = ref.current; if (v) { v.muted = false; void v.play().then(() => setBlocked(false)).catch(() => {}); } }} className="absolute inset-0 grid place-items-center bg-black/50 text-sm font-black text-white">
            <span className="k24-candy px-5 py-3">▶ {tx.tapPlay}</span>
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        {claimed || dead ? null : left > 0 ? (
          <span className="rounded-full bg-white/10 px-4 py-2 text-sm font-black text-white" data-testid="task-video-left">{tx.rewardIn(left)}</span>
        ) : (
          <button disabled={busy} onClick={claim} data-testid="task-video-claim" className={`${btn} px-6 py-3 text-sm`}>{busy ? tx.settling : <>{tx.rewardReady} · <SunMark /> {fmt(start.reward)}</>}</button>
        )}
        {err && <span className="w-full text-center text-xs font-bold text-[#ff8aa0]">{err}</span>}
      </div>
    </div>
  );
}

/** 看完后的结算：到账数、今日次数、离下一个达标奖还差几次（达标了可以直接领） */
function VideoResult({ start, tx, done, goals, onNext, onClose }: { start: VideoStart; tx: Tx; done: number; goals: VideoGoal[]; onNext: () => void; onClose: () => void }) {
  const ui = useUI();
  const [busy, setBusy] = useState(false);
  const goal = goals.find((g) => !g.claimed);
  const goalReady = !!goal && done >= goal.count;
  const claimGoal = async () => {
    if (!goal) return;
    setBusy(true);
    try {
      const r = await claimVideoGoal(goal.count);
      if (r.granted) ui.toast(tx.got(fmt(r.amount ?? goal.reward)));
    } catch { ui.toast(tx.error); }
    setBusy(false);
  };
  return (
    <div className="absolute inset-0 z-10 grid place-items-center overflow-y-auto bg-black/75 p-5">
      <div role="dialog" aria-label={tx.wellDone} data-testid="task-video-result" className="k24-panel relative w-full max-w-xs p-5 text-center">
        <div className="relative">
          <p className="text-lg font-black text-white">{tx.wellDone}</p>
          <p className="mt-2 text-3xl font-black text-[#ffd76a]"><SunMark /> +{fmt(start.reward)}</p>
          <p className="mt-3 text-sm font-black text-[#7fe3d8]" data-testid="task-video-progress">{tx.today(done, start.perDay)}</p>
          {goal && (
            <div className="mt-3 rounded-xl bg-[#0c1530]/70 p-3 ring-1 ring-[#2f4a82]">
              <div className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-white">{tx.goal(goal.count)}</span><Reward n={goal.reward} /></div>
              {goalReady ? <button disabled={busy} onClick={claimGoal} className={`${btn} mt-2 w-full`}>{tx.claim}</button> : (
                <div className="mt-2 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-[#ffd166] to-[#ff9f1c]" style={{ width: `${(done / goal.count) * 100}%` }} /></div>
                  <span className="text-[11px] font-black text-[#93a3c9]">{done}/{goal.count}</span>
                </div>
              )}
            </div>
          )}
          {start.video.link && <a href={promoHref("video", start.video.id, start.video.link)} onClick={() => reportTap("video", start.video.id, start.video.pixel)} target="_blank" rel="noopener" className="k24-candy k24-candy-teal mt-3 block py-2.5 text-sm">{tx.fullDrama}</a>}
          {done < start.perDay && <button onClick={onNext} className="k24-candy mt-3 w-full py-3 text-sm">▶ {tx.next}</button>}
          <button onClick={onClose} className="mt-2 w-full py-2"><span className="text-sm font-bold text-[#a8b5d6] underline">{tx.back}</span></button>
        </div>
      </div>
    </div>
  );
}

/** 任务大厅弹窗（Providers 里挂一份，ui.openTasks() 打开） */
export default function TaskHallModal({ onClose }: { onClose: () => void }) {
  const tx = useTx();
  const ui = useUI();
  const t = useTasks();
  const [busy, setBusy] = useState(false);
  const [video, setVideo] = useState<VideoStart | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [failed, setFailed] = useState(false);
  useBackClose(true, onClose);
  const load = useCallback(() => { setFailed(false); void refreshTasks().then((r) => setFailed(!r)); }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !video && onClose();
    window.addEventListener("keydown", onKey);
    return () => { window.clearInterval(id); window.removeEventListener("keydown", onKey); };
  }, [onClose, video]);

  const run = (f: () => Promise<void>) => {
    setBusy(true);
    f().catch(() => ui.toast(tx.error)).finally(() => setBusy(false));
  };
  const signup = () => { onClose(); ui.openAuth({ mode: "login", quick: true }); };

  return (
    <>
      <div className="fixed inset-0 z-[70] grid place-items-end bg-black/75 backdrop-blur-sm sm:place-items-center sm:p-4" onClick={onClose}>
        <div role="dialog" aria-modal="true" aria-label={tx.hall} data-testid="task-hall" className="k24-panel relative max-h-[92vh] w-full max-w-md overflow-y-auto !rounded-b-none p-5 sm:!rounded-[22px]" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center gap-3">
            <span className="k24-gem" aria-hidden />
            <h2 className="flex-1 text-2xl text-white" style={{ fontFamily: '"Baloo 2",system-ui,sans-serif', fontWeight: 800 }}>{tx.hall}</h2>
            <button onClick={onClose} aria-label={tx.close} className="k24-round-btn relative z-10 text-lg">×</button>
          </div>
          {!t ? (
            <div className="relative z-10 py-12 text-center text-sm text-[#93a3c9]">{failed ? <OffBtn onClick={load}>{tx.retry}</OffBtn> : "…"}</div>
          ) : (
            <ul className="relative z-10 mt-4 space-y-2.5">
              {t.daily.enabled && (
                <Row testId="task-daily" icon="cal" title={tx.daily} sub={t.daily.claimable || !t.registered ? tx.dailySub : tx.nextIn(clock(t.daily.nextAt - now))} reward={t.daily.amount}>
                  {!t.registered ? <OffBtn onClick={signup}>{tx.signupFirst}</OffBtn>
                    : t.daily.claimable ? <button disabled={busy} onClick={() => run(async () => { const r = await claimDailyTask(); if (r.granted) ui.toast(tx.got(fmt(r.amount ?? t.daily.amount))); })} className={btn}>{tx.claim}</button>
                    : <span className={btnOff}>✓ {tx.claimed}</span>}
                </Row>
              )}
              {t.video.enabled && <VideoBlock t={t} tx={tx} busy={busy} now={now} run={run} signup={signup} onStart={setVideo} />}
              {t.invite.enabled && (
                <li data-testid="task-invite" className="rounded-2xl bg-[#0f1d40]/80 p-3 ring-1 ring-[#2f4a82]">
                  <div className="flex items-center gap-3">
                    <Icon kind="friends" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-sm font-black text-white">{tx.invite}</span><Reward n={t.invite.reward} /></div>
                      <p className="mt-0.5 text-[11px] leading-4 text-[#93a3c9]">{tx.inviteSub(t.invite.minPlays)}</p>
                    </div>
                    {!t.registered && <OffBtn onClick={signup}>{tx.signupFirst}</OffBtn>}
                  </div>
                  {t.registered && <InviteBlock t={t} tx={tx} busy={busy} run={run} />}
                </li>
              )}
              {!t.registered && t.register.amount > 0 && (
                <Row testId="task-register" icon="star" title={tx.signup} sub={tx.signupSub} reward={t.register.amount}>
                  <button onClick={signup} className={btn}>{tx.signup}</button>
                </Row>
              )}
            </ul>
          )}
        </div>
      </div>
      {video && <VideoWatch key={video.watchId} start={video} tx={tx} goals={t?.video.goals ?? []} onNext={setVideo} onClose={() => { setVideo(null); void refreshTasks(); }} />}
    </>
  );
}
