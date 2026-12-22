"use client";
// 顶栏阳光桶（改版第 7、8 条）：会自己恢复的阳光，开局先扣桶。
// 数据来自经营核心的 /v1/wallet（docs/contracts/economy-v2.md）：大厅每次拿到钱包都会发 window 事件 "sun:wallet"。
// 服务端还没上线这个字段时不会有 bucket，组件就不显示，所以可以先合并。
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { compactSun as short } from "@/lib/compact-sun";

type Bucket = { amount: number; cap: number; perMin: number; fullAt: number | null; serverNow: number };
type Wallet = { bucket?: Bucket; play?: { fee: number; freeLeft: number } };

const TEXT = {
  en: { title: "Sun Bucket", full: "Full", fullIn: "Full in {t}", rate: "+{n}/min", body: "Your bucket refills by itself, even when you are offline, until it is full.", fee: "Each round costs {fee} Sun. It comes from the bucket first, then from your wallet.", free: "Free rounds left: {n}", close: "Got it" },
  hi: { title: "Sun बाल्टी", full: "भरी हुई", fullIn: "{t} में भरेगी", rate: "+{n}/मिनट", body: "आपकी बाल्टी अपने-आप भरती है, ऑफ़लाइन रहने पर भी, जब तक भर न जाए।", fee: "हर राउंड {fee} Sun का है। पहले बाल्टी से, फिर वॉलेट से कटता है।", free: "बचे फ़्री राउंड: {n}", close: "ठीक है" },
};
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

/** 现在桶里该有多少：服务端给的数量 + 收到以后按每分钟速度自己走 */
function bucketNow(b: Bucket, receivedAt: number, now = Date.now()) {
  if (b.amount >= b.cap) return b.cap;
  return Math.min(b.cap, b.amount + Math.floor(((now - receivedAt) / 60000) * b.perMin));
}

// 阳光桶图标（用户 12-22 说原来的桶像垃圾桶，重画）。三个候选，里面的光随存量升降：
// jar = 装着太阳光的玻璃罐（默认）、matka = 印度陶罐、gem = 太阳能量宝石。
// 候选定下来之前可在浏览器控制台 localStorage.k24_bucket_icon = "matka" 预览，定了以后删掉其余两个。
type IconKind = "jar" | "matka" | "gem";
const DEFAULT_ICON: IconKind = "jar";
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

export function BucketIcon({ ratio, kind, className = "h-7 w-7" }: { ratio: number; kind?: IconKind; className?: string }) {
  const [id] = useState(() => `k24b${uid++}`);
  const [picked, setPicked] = useState<IconKind>(kind ?? DEFAULT_ICON);
  useEffect(() => {
    if (kind) return;
    try { const k = localStorage.getItem("k24_bucket_icon"); if (k === "jar" || k === "matka" || k === "gem") setPicked(k); } catch { /* private mode */ }
  }, [kind]);
  const r = Math.max(0, Math.min(1, ratio));
  const ink = "#1d2b53";
  const glow = (
    <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#fff6b0" /><stop offset=".45" stopColor="#ffd23f" /><stop offset="1" stopColor="#ff8a1f" />
    </linearGradient>
  );
  if (picked === "matka") {
    // 陶罐：赭红圆肚 + 窄口 + 白色花纹带；罐口往外冒光，罐肚上的"光窗"随存量升降
    const body = "M7.2 9.2C4.2 10.6 3.4 13.6 4.2 16.4c.9 3 3.9 4.8 7.8 4.8s6.9-1.8 7.8-4.8c.8-2.8 0-5.8-3-7.2z";
    const top = 21 - r * 11.6;
    return (
      <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden>
        <defs>{glow}
          <radialGradient id={`${id}c`} cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#e8875a" /><stop offset=".55" stopColor="#c2571a" /><stop offset="1" stopColor="#7a2e2a" /></radialGradient>
          <clipPath id={`${id}k`}><path d={body} /></clipPath>
          <radialGradient id={`${id}h`} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#ffe27a" stopOpacity=".95" /><stop offset="1" stopColor="#ffb02e" stopOpacity="0" /></radialGradient>
        </defs>
        {r > 0.05 && <ellipse cx="12" cy="6.6" rx={4 + r * 3} ry={2.4 + r * 2} fill={`url(#${id}h)`} />}
        <path d={body} fill={`url(#${id}c)`} />
        <g clipPath={`url(#${id}k)`}>
          <rect x="3" y={top} width="18" height="14" fill={`url(#${id}g)`} opacity=".92" />
          <path d="M3 13.6h18" stroke="#fff4dc" strokeWidth="1.3" strokeDasharray="1.4 1.2" opacity=".85" />
          <path d="M3 15.5h18" stroke="#7a2e2a" strokeWidth=".7" opacity=".5" />
        </g>
        <path d={body} fill="none" stroke={ink} strokeWidth="1.5" />
        <path d="M8 6.4h8l-.8 2.8H8.8z" fill="#b14d22" stroke={ink} strokeWidth="1.4" strokeLinejoin="round" />
        <rect x="7.2" y="5.2" width="9.6" height="1.9" rx=".95" fill="#e8875a" stroke={ink} strokeWidth="1.3" />
        <ellipse cx="7.8" cy="12.6" rx="1.2" ry="2" fill="#fff" opacity=".35" transform="rotate(25 7.8 12.6)" />
      </svg>
    );
  }
  if (picked === "gem") {
    // 太阳宝石：六边形水晶，切面 + 里面的光从下往上填
    const out = "M12 2.6 19.6 7v10L12 21.4 4.4 17V7z";
    const top = 21.4 - r * 18.8;
    return (
      <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden>
        <defs>{glow}<clipPath id={`${id}k`}><path d={out} /></clipPath></defs>
        <path d={out} fill="#2a4a8a" />
        <g clipPath={`url(#${id}k)`}><rect x="3" y={top} width="18" height="20" fill={`url(#${id}g)`} /></g>
        <path d="M12 2.6 15.6 9H8.4zM8.4 9 4.4 7M15.6 9l4-2M8.4 9 12 21.4 15.6 9M8.4 9 4.4 17M15.6 9l4 8" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth=".8" strokeLinejoin="round" />
        <path d="M12 2.6 15.6 9H8.4z" fill="#fff" opacity=".28" />
        <path d={out} fill="none" stroke={ink} strokeWidth="1.5" strokeLinejoin="round" />
        {r > 0.95 && <path d="M19.6 2.4l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5z" fill="#fff7c2" />}
      </svg>
    );
  }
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
  const tx = TEXT[lang === "hi" ? "hi" : "en"];
  const [w, setW] = useState<{ wallet: Wallet; at: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [popTop, setPopTop] = useState<number | undefined>(undefined);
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
    <div ref={boxRef} className={`relative min-w-0 ${wide ? "flex-1" : ""}`}>
      <button type="button" onClick={(e) => { setPopTop(window.innerWidth < 640 ? Math.round(e.currentTarget.getBoundingClientRect().bottom + 8) : undefined); setOpen((o) => !o); }} data-testid="sun-bucket" aria-label={`${tx.title} ${amount}/${b.cap}`} className={`flex min-w-0 items-center gap-1.5 rounded-full border border-[#2f4a82] bg-[#14234a] py-1 pl-1 pr-2.5 ${wide ? "w-full" : ""}`}>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[radial-gradient(circle_at_50%_55%,rgba(255,201,60,.35),rgba(255,201,60,0)_70%)]"><BucketIcon ratio={ratio} className="h-7 w-7" /></span>
        <span className={`min-w-0 ${wide ? "flex-1" : ""}`}>
          <span className={`block h-1.5 overflow-hidden rounded-full bg-[#0c1530] ring-1 ring-[#2f4a82] ${wide ? "w-full" : "w-12 sm:w-20"}`}>
            <span className="block h-full rounded-full bg-gradient-to-r from-[#ffd166] to-[#ff9f1c] transition-[width] duration-700" style={{ width: `${Math.round(ratio * 100)}%` }} />
          </span>
          <span className="mt-0.5 block whitespace-nowrap text-[10px] font-black leading-none text-[#ffc93c]">
            {short(amount)}<span className={`text-[#8a9bc4] ${wide ? "" : "hidden sm:inline"}`}>/{short(b.cap)}</span>
            {!full && <span className={`ml-1 text-[#7ee2a8] ${wide ? "" : "hidden sm:inline"}`}>{fill(tx.rate, { n: b.perMin })}</span>}
          </span>
        </span>
      </button>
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
