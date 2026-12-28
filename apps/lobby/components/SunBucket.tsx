"use client";
// 顶栏阳光桶（改版第 7、8 条）：会自己恢复的阳光，开局先扣桶。
// 数据来自经营核心的 /v1/wallet（docs/contracts/economy-v2.md）：大厅每次拿到钱包都会发 window 事件 "sun:wallet"。
// 服务端还没上线这个字段时不会有 bucket，组件就不显示，所以可以先合并。
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { compactSun as short } from "@/lib/compact-sun";
import { useBackClose } from "@/lib/back-close";

type Bucket = { amount: number; cap: number; perMin: number; fullAt: number | null; serverNow: number };
type Wallet = { bucket?: Bucket; play?: { fee: number; freeLeft: number } };

const TEXT = {
  en: { title: "Sun Bucket", full: "Full", fullIn: "Full in {t}", rate: "+{n}/min", body: "Your bucket refills by itself, even when you are offline, until it is full.", fee: "Each round costs {fee} Sun. It comes from the bucket first, then from your wallet.", free: "Free rounds left: {n}", close: "Got it", tipFree: "This round is free. Later, each round takes {fee} Sun from this bucket. It refills by itself.", tipPaid: "This round took {fee} Sun from your bucket. It refills by itself. Wallet Sun is only used when the bucket is empty." },
  hi: { title: "Sun बाल्टी", full: "भरी हुई", fullIn: "{t} में भरेगी", rate: "+{n}/मिनट", body: "आपकी बाल्टी अपने-आप भरती है, ऑफ़लाइन रहने पर भी, जब तक भर न जाए।", fee: "हर राउंड {fee} Sun का है। पहले बाल्टी से, फिर वॉलेट से कटता है।", free: "बचे फ़्री राउंड: {n}", close: "ठीक है", tipFree: "यह राउंड मुफ़्त है। आगे हर राउंड में इस बाल्टी से {fee} Sun लगेगा। बाल्टी अपने-आप भरती है।", tipPaid: "इस राउंड में आपकी बाल्टी से {fee} Sun लगा। बाल्टी अपने-आप भरती है। वॉलेट का Sun तभी लगता है जब बाल्टी खाली हो।" },
  hl: { title: "Sun Bucket", full: "Full", fullIn: "{t} mein full", rate: "+{n}/min", body: "Tumhari bucket full hone tak apne aap bharti hai, offline ho tab bhi.", fee: "Har round {fee} Sun ka hai. Pehle bucket se katta hai, phir wallet se.", free: "Free rounds baaki: {n}", close: "Theek hai", tipFree: "Ye round free hai. Aage har round mein is bucket se {fee} Sun katega. Bucket apne aap bharti hai.", tipPaid: "Is round mein tumhari bucket se {fee} Sun kata. Bucket apne aap bharti hai. Wallet ka Sun tabhi use hota hai jab bucket khaali ho." },
};
const TIP_KEY = "k24_bucket_tip_seen";
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

/** 现在桶里该有多少：服务端给的数量 + 收到以后按每分钟速度自己走 */
function bucketNow(b: Bucket, receivedAt: number, now = Date.now()) {
  if (b.amount >= b.cap) return b.cap;
  return Math.min(b.cap, b.amount + Math.floor((Math.max(0, now - receivedAt) / 60000) * b.perMin));
}

// 阳光桶图标：装着太阳光的玻璃罐（用户 12-22 从玻璃罐/陶罐/宝石三个候选里定了玻璃罐；原来的桶像垃圾桶）。
// 罐里的光随存量升降，满了顶上冒出小太阳。
let uid = 0;

function Rays({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <g stroke="#fff7c2" strokeWidth={r * 0.28} strokeLinecap="round" opacity=".9">
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i * Math.PI) / 4;
        return <line key={i} x1={cx + Math.cos(a) * r * 1.35} y1={cy + Math.sin(a) * r * 1.35} x2={cx + Math.cos(a) * r * 1.8} y2={cy + Math.sin(a) * r * 1.8} />;
      })}
    </g>
  );
}


export function BucketIcon({ ratio, className = "h-7 w-7" }: { ratio: number; className?: string }) {
  const [id] = useState(() => `k24b${uid++}`);
  const r = Math.max(0, Math.min(1, ratio));
  const ink = "#1d2b53";
  const glow = (
    <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#fff6b0" /><stop offset=".45" stopColor="#ffd23f" /><stop offset="1" stopColor="#ff8a1f" />
    </linearGradient>
  );
  // 玻璃罐：金色盖子 + 透明罐身，里面是会发光的太阳液体，满了顶上冒出小太阳
  const jar = "M7 8.2h10c1.2 0 2 .9 2 2v8.2c0 1.6-1.3 2.8-2.8 2.8H7.8C6.3 21.2 5 20 5 18.4v-8.2c0-1.1.9-2 2-2z";
  const top = 21.2 - r * 12.4;
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden>
      <defs>{glow}<clipPath id={`${id}k`}><path d={jar} /></clipPath>
        <radialGradient id={`${id}s`} cx=".4" cy=".35" r=".7"><stop offset="0" stopColor="#fffbe0" /><stop offset="1" stopColor="#ffc93c" /></radialGradient>
      </defs>
      <path d={jar} fill="#203a6e" fillOpacity=".75" />
      <g clipPath={`url(#${id}k)`}>
        <rect x="4" y={top} width="16" height="14" fill={`url(#${id}g)`} />
        <path d={`M4 ${top}q2 -1 4 0t4 0 4 0 4 0`} fill="none" stroke="#fff7c2" strokeWidth=".9" opacity=".9" />
        {r > 0.2 && <circle cx="12" cy={Math.min(18.6, top + 4.4)} r="2.1" fill={`url(#${id}s)`} />}
      </g>
      <path d={jar} fill="none" stroke={ink} strokeWidth="1.5" />
      <path d="M6.8 10.6v6.4" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" opacity=".55" />
      <rect x="6.4" y="5.2" width="11.2" height="3.4" rx="1.1" fill="#ffc93c" stroke={ink} strokeWidth="1.4" />
      <path d="M8 6.4h8" stroke="#fff4b0" strokeWidth=".8" strokeLinecap="round" />
      {r >= 0.999 && (<><circle cx="12" cy="2.9" r="1.3" fill="#fff6b0" stroke={ink} strokeWidth=".6" /><Rays cx={12} cy={2.9} r={1} /></>)}
    </svg>
  );
}

export default function SunBucket({ wide = false }: { wide?: boolean }) {
  const { lang } = useI18n();
  const tx = TEXT[lang];
  const [w, setW] = useState<{ wallet: Wallet; at: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [popTop, setPopTop] = useState<number | undefined>(undefined);
  const boxRef = useRef<HTMLDivElement>(null);
  // 第一次开局时在桶下面冒一句话：新玩家顶上同时看到「桶 30K」和「钱包 0」两个数，不点开分不清。每台设备只说一次。
  const [tip, setTip] = useState<{ text: string; top: number; left: number } | null>(null);
  const walletRef = useRef<Wallet | null>(null);
  walletRef.current = w?.wallet ?? null;
  useEffect(() => {
    let hide = 0;
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail as { fee: number; free: boolean; party: boolean } | undefined;
      const box = boxRef.current;
      // 好友对战不收费不用讲；这个桶没显示出来（电脑/手机各渲染一份，全屏时整条顶栏收起）就留到下次
      if (!d || d.party || !box || box.offsetParent === null) return;
      try { if (localStorage.getItem(TIP_KEY)) return; localStorage.setItem(TIP_KEY, "1"); } catch { return; }
      const fee = d.free ? walletRef.current?.play?.fee ?? 0 : d.fee;
      if (fee <= 0) return;
      const r = box.getBoundingClientRect();
      setTip({ text: fill(d.free ? tx.tipFree : tx.tipPaid, { fee: fee.toLocaleString("en-IN") }), top: Math.round(r.bottom + 8), left: Math.max(8, Math.round(r.left)) });
      hide = window.setTimeout(() => setTip(null), 9000);
    };
    window.addEventListener("sun:play-fee", on);
    return () => { window.removeEventListener("sun:play-fee", on); window.clearTimeout(hide); };
  }, [tx]);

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
  useBackClose(open, () => setOpen(false));
  if (!b || !w) return null;

  const amount = bucketNow(b, w.at, now);
  const ratio = b.cap > 0 ? amount / b.cap : 1;
  const mins = Math.ceil((b.cap - amount) / Math.max(1, b.perMin));
  const left = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
  const play = w.wallet.play;

  return (
    <div ref={boxRef} className={`relative min-w-0 ${wide ? "flex-1" : ""}`}>
      <button type="button" onClick={(e) => { setPopTop(window.innerWidth < 640 ? Math.round(e.currentTarget.getBoundingClientRect().bottom + 8) : undefined); setOpen((o) => !o); }} data-testid="sun-bucket" aria-label={`${tx.title} ${amount}/${b.cap}`} className={`flex min-w-0 items-center gap-1.5 rounded-full border border-[#2f4a82] bg-[#14234a] py-1 pl-1 pr-2.5 ${wide ? "w-full" : ""}`}>
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full sm:h-8 sm:w-8 bg-[radial-gradient(circle_at_50%_55%,rgba(255,201,60,.35),rgba(255,201,60,0)_70%)]"><BucketIcon ratio={ratio} className="h-6 w-6 sm:h-7 sm:w-7" /></span>
        <span className={`min-w-0 ${wide ? "@container flex-1" : ""}`}>
          <span className={`block h-1.5 overflow-hidden rounded-full bg-[#0c1530] ring-1 ring-[#2f4a82] ${wide ? "w-full" : "w-9 sm:w-20"}`}>
            <span className="block h-full rounded-full bg-gradient-to-r from-[#ffd166] to-[#ff9f1c] transition-[width] duration-700" style={{ width: `${Math.round(ratio * 100)}%` }} />
          </span>
          <span className="mt-0.5 block whitespace-nowrap text-[10px] font-black leading-none text-[#ffc93c]">
            {short(amount)}<span className={`text-[#8a9bc4] ${wide ? "hidden @[64px]:inline" : "hidden sm:inline"}`}>/{short(b.cap)}</span>
            {/* 手机第二行按剩余宽度决定写不写上限和恢复速度，窄屏只写数量 */}
            {!full && <span className={`ml-1 text-[#7ee2a8] ${wide ? "hidden @[120px]:inline" : "hidden sm:inline"}`}>{fill(tx.rate, { n: b.perMin })}</span>}
          </span>
        </span>
      </button>
      {tip && !open && (
        <button type="button" role="status" data-testid="bucket-tip" onClick={() => { setTip(null); setPopTop(window.innerWidth < 640 ? tip.top : undefined); setOpen(true); }} style={{ top: tip.top, left: tip.left }} className="k24-bucket-tip fixed z-50 max-w-[min(300px,calc(100vw-16px))] rounded-xl border-2 border-[#1d2b53] bg-[#fff4dc] px-3 py-2 text-left text-xs font-black leading-snug text-[#1d2b53] shadow-[0_4px_0_rgba(29,43,83,.35)]">{tip.text}</button>
      )}
      {open && (
        <div role="dialog" aria-label={tx.title} style={popTop === undefined ? undefined : { top: popTop }} className="fixed inset-x-3 top-[68px] z-50 sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+10px)] sm:w-[280px]">
          <div className="k24-panel relative p-4 text-left">
            <div className="flex items-center gap-2"><BucketIcon ratio={ratio} className="h-12 w-12" /><span className="k24-title text-lg text-white">{tx.title}</span></div>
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
