"use client";
// 开局费不够（阳光桶和钱包加起来都不够）时显示。
// 告诉玩家桶多久恢复够，并给出马上能补上的办法：领每日奖励、注册领奖励、兑换 Key。
// 规则见 docs/contracts/economy-v2.md。
import { useEffect, useState } from "react";
import type { OutOfSunInfo } from "@khelo/sun-sdk";
import { useI18n, type Lang } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { SunMark } from "@/components/SunMark";
import { useSignupBonus } from "@/lib/promo";
import { TASK_HALL } from "@/lib/features";
import { bucketNow, claimDaily, getWalletSnapshot, hasAccountToken, refreshWallet, serverBalance } from "@/lib/server-wallet";
import { useBackClose } from "@/lib/back-close";

const TEXT: Record<Lang, { title: string; need: string; bucket: string; wallet: string; ready: string; wait: (t: string) => string; daily: string; tasks: string; signup: string; redeem: string; later: string; play: string }> = {
  en: { title: "Not enough Sun", need: "One game costs", bucket: "Sun bucket", wallet: "Wallet", ready: "Your bucket has refilled. You can play now!", wait: (t) => `Your bucket refills by itself. Enough for a game in ${t}.`, daily: "Claim daily reward", tasks: "Earn Sun in the Task Hall", signup: "Sign up and get", redeem: "I have a Game Key", later: "Maybe later", play: "Play now" },
  hi: { title: "Sun कम है", need: "एक गेम की कीमत", bucket: "Sun बाल्टी", wallet: "वॉलेट", ready: "आपकी बाल्टी भर गई है। अब खेल सकते हैं!", wait: (t) => `बाल्टी अपने आप भरती है। ${t} में एक गेम लायक हो जाएगी।`, daily: "रोज़ का इनाम लें", tasks: "टास्क हॉल में Sun कमाएँ", signup: "साइन अप करें और पाएँ", redeem: "मेरे पास Game Key है", later: "बाद में", play: "अभी खेलें" },
  hl: { title: "Sun kam hai", need: "Ek game ka price", bucket: "Sun bucket", wallet: "Wallet", ready: "Tumhari bucket bhar gayi hai. Ab khel sakte ho!", wait: (t) => `Bucket apne aap bharti hai. ${t} mein ek game ke liye kaafi Sun hoga.`, daily: "Daily reward claim karo", tasks: "Task Hall mein Sun kamao", signup: "Sign up karo aur pao", redeem: "Mere paas Game Key hai", later: "Baad mein", play: "Abhi khelo" },
};

const fmt = (n: number) => n.toLocaleString("en-IN");
function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}:${String(s % 60).padStart(2, "0")}`;
}

export default function OutOfSunModal({ info, onClose }: { info: OutOfSunInfo; onClose: (retry: boolean) => void }) {
  useBackClose(true, () => onClose(false));
  const { t, lang } = useI18n();
  const T = TEXT[lang] ?? TEXT.en;
  const ui = useUI();
  const registerBonus = useSignupBonus();
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose(false);
    window.addEventListener("keydown", onKey);
    return () => { window.clearInterval(id); window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  const snap = getWalletSnapshot();
  const bucket = bucketNow(snap, now) ?? info.bucket;
  const balance = snap ? serverBalance() : info.balance;
  const enough = bucket + balance >= info.fee;
  const guest = !hasAccountToken();
  const daily = !guest && snap?.daily?.claimable ? snap.daily.amount : 0;

  const claim = async () => {
    setBusy(true);
    const got = await claimDaily();
    setBusy(false);
    if (got > 0) onClose(true);
  };
  const redeem = async () => {
    const ok = await ui.promptRedeem({ gameId: info.gameId, item: "revive", price: info.fee, balance });
    if (ok) onClose(true);
  };
  const signup = () => {
    onClose(false);
    ui.openAuth({ mode: "login", quick: true });
  };

  return (
    <div className="fixed inset-0 z-[70] grid place-items-end bg-black/75 backdrop-blur-sm sm:place-items-center sm:p-4" onClick={() => onClose(false)}>
      <div role="dialog" aria-modal="true" aria-label={T.title} data-testid="out-of-sun" className="relative w-full max-w-md rounded-t-3xl border border-[#4a3770] bg-gradient-to-b from-[#241634] to-[#120d19] p-6 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => onClose(false)} aria-label="Close" className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-white/15 text-xl font-black leading-none text-white shadow-lg active:scale-95">×</button>
        <h2 className="text-xl font-black text-white">{T.title}</h2>
        <p className="mt-1 text-sm text-[#cbbfe0]">{T.need} <b className="text-[#ffd76a]"><SunMark /> {fmt(info.fee)}</b></p>
        <div className="mt-4 grid grid-cols-2 gap-3 text-center">
          <div className="rounded-2xl bg-black/30 p-3">
            <div className="text-[11px] font-bold text-[#aaa0bf]">{T.bucket}</div>
            <div className="mt-1 text-lg font-black text-[#ffd76a]" data-testid="out-of-sun-bucket"><SunMark /> {fmt(bucket)}</div>
          </div>
          <div className="rounded-2xl bg-black/30 p-3">
            <div className="text-[11px] font-bold text-[#aaa0bf]">{T.wallet}</div>
            <div className="mt-1 text-lg font-black text-white"><SunMark /> {fmt(balance)}</div>
          </div>
        </div>
        <p className="mt-4 rounded-2xl bg-[#f6c453]/10 p-3 text-sm font-bold text-[#f6c453]">
          {enough ? T.ready : info.nextPlayAt ? T.wait(clock(info.nextPlayAt - now)) : T.need}
        </p>
        <div className="mt-4 grid gap-2">
          {enough && <button onClick={() => onClose(true)} className="rounded-full bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-5 py-3 text-sm font-black text-white">{T.play}</button>}
          {!enough && daily > 0 && <button disabled={busy} onClick={claim} className="rounded-full bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-5 py-3 text-sm font-black text-white disabled:opacity-60">{T.daily} · <SunMark /> {fmt(daily)}</button>}
          {!enough && TASK_HALL && <button onClick={() => { onClose(false); ui.openTasks(); }} data-testid="out-of-sun-tasks" className="rounded-full border border-[#3cc4b8]/70 px-5 py-3 text-sm font-black text-[#7fe3d8]">{T.tasks}</button>}
          {!enough && guest && <button onClick={signup} className="rounded-full bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-5 py-3 text-sm font-black text-white">{T.signup}{registerBonus > 0 && <> <SunMark /> {fmt(registerBonus)}</>}</button>}
          {!enough && <button onClick={redeem} className="rounded-full border border-[#f6c453]/60 px-5 py-3 text-sm font-black text-[#ffd76a]">{T.redeem}</button>}
          <button onClick={() => { void refreshWallet(); onClose(false); }} className="px-5 py-2 text-xs font-bold text-[#8f83a8]">{T.later}</button>
        </div>
        <p data-testid="out-of-sun-note" className="mt-2 text-center text-[11px] leading-4 text-[#aaa0bf]">{t("sunNote")}</p>
      </div>
    </div>
  );
}
