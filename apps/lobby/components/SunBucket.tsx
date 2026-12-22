"use client";
// 顶栏阳光桶（改版第 7、8 条）：会自己恢复的阳光，开局先扣桶。
// 数据来自经营核心的 /v1/wallet（docs/contracts/economy-v2.md）：大厅每次拿到钱包都会发 window 事件 "sun:wallet"。
// 服务端还没上线这个字段时不会有 bucket，组件就不显示，所以可以先合并。
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";

type Bucket = { amount: number; cap: number; perMin: number; fullAt: number | null; serverNow: number };
type Wallet = { bucket?: Bucket; play?: { fee: number; freeLeft: number } };

const TEXT = {
  en: { title: "Sun Bucket", full: "Full", fullIn: "Full in {t}", rate: "+{n}/min", body: "Your bucket refills by itself, even when you are offline, until it is full.", fee: "Each round costs {fee} Sun. It comes from the bucket first, then from your wallet.", free: "Free rounds left: {n}", close: "Got it" },
  hi: { title: "Sun बाल्टी", full: "भरी हुई", fullIn: "{t} में भरेगी", rate: "+{n}/मिनट", body: "आपकी बाल्टी अपने-आप भरती है, ऑफ़लाइन रहने पर भी, जब तक भर न जाए।", fee: "हर राउंड {fee} Sun का है। पहले बाल्टी से, फिर वॉलेट से कटता है।", free: "बचे फ़्री राउंड: {n}", close: "ठीक है" },
};
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const short = (n: number) => (n >= 1000 ? `${(Math.floor(n / 100) / 10).toLocaleString("en-IN")}k` : String(n));

/** 现在桶里该有多少：服务端给的数量 + 收到以后按每分钟速度自己走 */
function bucketNow(b: Bucket, receivedAt: number, now = Date.now()) {
  if (b.amount >= b.cap) return b.cap;
  return Math.min(b.cap, b.amount + Math.floor(((now - receivedAt) / 60000) * b.perMin));
}

function BucketIcon({ ratio }: { ratio: number }) {
  // 黄铜小桶，里面的阳光按满的程度升高
  const top = 9 + (1 - ratio) * 11;
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden>
      <defs>
        <clipPath id="k24-bk"><path d="M5 8h14l-1.6 11.2a2 2 0 0 1-2 1.8H8.6a2 2 0 0 1-2-1.8z" /></clipPath>
        <linearGradient id="k24-bk-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff0a0" /><stop offset="1" stopColor="#ff9f1c" /></linearGradient>
      </defs>
      <path d="M5 8h14l-1.6 11.2a2 2 0 0 1-2 1.8H8.6a2 2 0 0 1-2-1.8z" fill="#2a3f74" />
      <rect x="4" y={top} width="16" height="14" fill="url(#k24-bk-sun)" clipPath="url(#k24-bk)" />
      <path d="M5 8h14l-1.6 11.2a2 2 0 0 1-2 1.8H8.6a2 2 0 0 1-2-1.8z" fill="none" stroke="#1d2b53" strokeWidth="1.6" strokeLinejoin="round" />
      <rect x="3.6" y="6.4" width="16.8" height="2.6" rx="1.3" fill="#ffc93c" stroke="#1d2b53" strokeWidth="1.4" />
      <path d="M7 6.4C7 3.6 17 3.6 17 6.4" fill="none" stroke="#ffc93c" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export default function SunBucket() {
  const { lang } = useI18n();
  const tx = TEXT[lang === "hi" ? "hi" : "en"];
  const [w, setW] = useState<{ wallet: Wallet; at: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const on = (e: Event) => {
      const wallet = (e as CustomEvent).detail as Wallet | undefined;
      if (wallet?.bucket) setW({ wallet, at: Date.now() });
    };
    window.addEventListener("sun:wallet", on);
    return () => window.removeEventListener("sun:wallet", on);
  }, []);
  const b = w?.wallet.bucket;
  const full = !b || bucketNow(b, w.at, now) >= b.cap;
  useEffect(() => {
    if (full) return;
    const id = window.setInterval(() => { if (document.visibilityState === "visible") setNow(Date.now()); }, 5000);
    return () => window.clearInterval(id);
  }, [full]);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  if (!b || !w) return null;

  const amount = bucketNow(b, w.at, now);
  const ratio = b.cap > 0 ? amount / b.cap : 1;
  const mins = Math.ceil((b.cap - amount) / Math.max(1, b.perMin));
  const left = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
  const play = w.wallet.play;

  return (
    <div ref={boxRef} className="relative min-w-0">
      <button type="button" onClick={() => setOpen((o) => !o)} data-testid="sun-bucket" aria-label={`${tx.title} ${amount}/${b.cap}`} className="flex min-w-0 items-center gap-1.5 rounded-full border border-[#2f4a82] bg-[#14234a] py-1 pl-1 pr-2.5">
        <BucketIcon ratio={ratio} />
        <span className="min-w-0">
          <span className="block h-1.5 w-12 overflow-hidden rounded-full bg-[#0c1530] ring-1 ring-[#2f4a82] sm:w-20">
            <span className="block h-full rounded-full bg-gradient-to-r from-[#ffd166] to-[#ff9f1c] transition-[width] duration-700" style={{ width: `${Math.round(ratio * 100)}%` }} />
          </span>
          <span className="mt-0.5 block whitespace-nowrap text-[10px] font-black leading-none text-[#ffc93c]">
            {short(amount)}<span className="hidden text-[#8a9bc4] sm:inline">/{short(b.cap)}</span>
            {!full && <span className="ml-1 hidden text-[#7ee2a8] sm:inline">{fill(tx.rate, { n: b.perMin })}</span>}
          </span>
        </span>
      </button>
      {open && (
        <div role="dialog" aria-label={tx.title} className="fixed inset-x-3 top-[68px] z-50 sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+10px)] sm:w-[280px]">
          <div className="k24-panel relative p-4 text-left">
            <div className="flex items-center gap-2"><BucketIcon ratio={ratio} /><span className="k24-title text-lg text-white">{tx.title}</span></div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-[#0c1530] ring-1 ring-[#2f4a82]"><div className="h-full rounded-full bg-gradient-to-r from-[#ffd166] to-[#ff9f1c]" style={{ width: `${Math.round(ratio * 100)}%` }} /></div>
            <div className="mt-1.5 flex justify-between text-xs font-black"><span className="text-[#ffc93c]">☀ {amount.toLocaleString("en-IN")} / {b.cap.toLocaleString("en-IN")}</span><span className="text-[#7ee2a8]">{full ? tx.full : fill(tx.fullIn, { t: left })}</span></div>
            <p className="mt-3 text-xs leading-relaxed text-[#dbe3f4]">{fill(tx.rate, { n: b.perMin })} · {tx.body}</p>
            {play && <p className="mt-2 text-xs leading-relaxed text-[#dbe3f4]">{fill(tx.fee, { fee: play.fee.toLocaleString("en-IN") })}</p>}
            {play && play.freeLeft > 0 && <p className="mt-2 text-xs font-black text-[#7ee2a8]">{fill(tx.free, { n: play.freeLeft })}</p>}
            <button type="button" onClick={() => setOpen(false)} className="k24-candy mt-3 w-full py-1.5 text-sm">{tx.close}</button>
          </div>
        </div>
      )}
    </div>
  );
}
