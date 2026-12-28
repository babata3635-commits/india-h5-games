"use client";
// 节日活动·砸金蛋：首页 logo 旁的入口（FestivalEntry）和弹窗（默认导出，Providers 里挂一份，ui.openFestival() 打开）。
// 活动在后台「节日活动」里开关；关着时入口不渲染，页面和平时完全一样。接口见 docs/contracts/festival.md。
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import FestivalPrizes, { Gift, needsDetails } from "@/components/FestivalPrizes";
import { EggBelt, EggHat, HammerTrim, ModalSnow, StageDecor } from "@/components/FestivalXmas";
import { SunMark } from "@/components/SunMark";
import { useBackClose } from "@/lib/back-close";
import { drawFestival, refreshFestival, shareFestival, useFestivalEntry, useFestivalState, type FestivalPrize } from "@/lib/festival";
import { useI18n } from "@/lib/i18n";
import { usePromo } from "@/lib/promo";
import { currentToken } from "@/lib/server-wallet";
import { useUI } from "@/lib/ui";

const fmt = (n: number) => n.toLocaleString("en-IN");
const TEXT = {
  en: {
    close: "Close", tap: "Pick any egg and smash it!", hammers: (n: number) => `${n} hammer${n === 1 ? "" : "s"}`,
    playMore: (n: number, v: number, sh: boolean) => `${[n > 0 ? `Play ${n} more game${n === 1 ? "" : "s"}` : "", v > 0 ? `${n > 0 ? "watch" : "Watch"} ${v} more video${v === 1 ? "" : "s"}` : "", sh ? (n > 0 || v > 0 ? "share" : "Share") : ""].filter(Boolean).join(" or ")} to get a hammer`, play: "Play a game", watch: "Watch videos", today: (a: number, b: number) => `Today ${a}/${b}`,
    tomorrow: "All done for today. Come back tomorrow!", signup: "Sign up to smash the egg", signupBtn: "Sign up",
    won: "You won:", congrats: "Badhaai Ho!", inWallet: "Added to your Sun wallet", claim: "Claim Now", details: "Fill in my details", again: (n: number) => `Smash again (${n} left)`, more: "Get more hammers", ok: "OK", ends: (t: string) => `Ends in ${t}`,
    rPlay: (n: number, sec: number, cap: number, first = false) => `${first && n > 1 ? `Your 1st game, then every ${n} games` : `Finish ${n} game${n === 1 ? "" : "s"}`}${sec > 0 ? ` (${sec}s+ each)` : ""}: 1 hammer${cap > 0 ? `, up to ${cap} a day` : ""}`,
    rVideo: (v: number, cap: number) => `Watch ${v === 1 ? "a video" : `${v} videos`} in Tasks: 1 hammer${cap > 0 ? `, up to ${cap} a day` : ""}`,
    howTitle: "How to get hammers",
    rShare: (k: number) => `Share on WhatsApp: ${k} hammer${k === 1 ? "" : "s"}, once a day`,
    share: (k: number) => `Share on WhatsApp +${k}`, shareText: "Smash the Golden Egg on SunQQ and win prizes! 🥚🔨", shared: (k: number) => `Thanks for sharing! +${k} hammer${k === 1 ? "" : "s"}`,
    device: "Another account on this phone already played today.", busy: "Please try again.", error: "Something went wrong. Try again.", retry: "Try again",
    test: "Test mode: only test accounts can see this",
    mine: "My prizes", addAddress: "Add delivery details", addAccount: "Add account details", later: "Later", itemHint: "We will send it to you. Tell us where.", digitalHint: "Tell us which number to recharge.", autoHint: "Nothing to fill in. We will send it to you in My prizes.",
  },
  hi: {
    close: "बंद करें", tap: "कोई भी अंडा चुनें और फोड़ें!", hammers: (n: number) => `${n} हथौड़ा`,
    playMore: (n: number, v: number, sh: boolean) => `हथौड़ा पाने के लिए ${[n > 0 ? `${n} गेम और खेलें` : "", v > 0 ? `${v} वीडियो और देखें` : "", sh ? "शेयर करें" : ""].filter(Boolean).join(" या ")}`, play: "गेम खेलें", watch: "वीडियो देखें", today: (a: number, b: number) => `आज ${a}/${b}`,
    tomorrow: "आज के लिए पूरा। कल फिर आएँ!", signup: "अंडा फोड़ने के लिए साइन अप करें", signupBtn: "साइन अप",
    won: "आपने जीता:", congrats: "बधाई हो!", inWallet: "आपके Sun वॉलेट में जुड़ गया", claim: "इनाम लें", details: "मेरी जानकारी भरें", again: (n: number) => `फिर फोड़ें (${n} बाकी)`, more: "और हथौड़े पाएँ", ok: "ठीक है", ends: (t: string) => `${t} में ख़त्म`,
    rPlay: (n: number, sec: number, cap: number, first = false) => `${first && n > 1 ? `पहला गेम, फिर हर ${n} गेम` : `${n} गेम पूरा करें`}${sec > 0 ? ` (हर गेम ${sec} सेकंड+)` : ""}: 1 हथौड़ा${cap > 0 ? `, रोज़ ${cap} तक` : ""}`,
    rVideo: (v: number, cap: number) => `टास्क में ${v} वीडियो देखें: 1 हथौड़ा${cap > 0 ? `, रोज़ ${cap} तक` : ""}`,
    howTitle: "हथौड़े कैसे पाएँ",
    rShare: (k: number) => `WhatsApp पर शेयर करें: ${k} हथौड़ा, रोज़ एक बार`,
    share: (k: number) => `WhatsApp पर शेयर +${k}`, shareText: "SunQQ पर सुनहरा अंडा फोड़ें और इनाम जीतें! 🥚🔨", shared: (k: number) => `शेयर के लिए धन्यवाद! +${k} हथौड़ा`,
    device: "इस फ़ोन पर आज दूसरा अकाउंट खेल चुका है।", busy: "फिर कोशिश करें।", error: "कुछ गड़बड़ हुई। फिर कोशिश करें।", retry: "फिर कोशिश करें",
    test: "टेस्ट मोड: सिर्फ़ टेस्ट अकाउंट को दिखता है",
    mine: "मेरे इनाम", addAddress: "डिलीवरी की जानकारी भरें", addAccount: "अकाउंट की जानकारी भरें", later: "बाद में", itemHint: "हम इसे आपके पास भेजेंगे। बताएँ कहाँ।", digitalHint: "बताएँ कि किस नंबर पर रिचार्ज करना है।", autoHint: "कुछ भरना नहीं है। इनाम “मेरे इनाम” में मिलेगा।",
  },
  hl: {
    close: "Band karo", tap: "Koi bhi egg chuno aur phodo!", hammers: (n: number) => `${n} hammer${n === 1 ? "" : "s"}`,
    playMore: (n: number, v: number, sh: boolean) => `Hammer paane ke liye ${[n > 0 ? `${n} game${n === 1 ? "" : "s"} aur khelo` : "", v > 0 ? `${v} video${v === 1 ? "" : "s"} aur dekho` : "", sh ? "share karo" : ""].filter(Boolean).join(" ya ")}`, play: "Game khelo", watch: "Video dekho", today: (a: number, b: number) => `Aaj ${a}/${b}`,
    tomorrow: "Aaj ka ho gaya. Kal phir aao!", signup: "Egg phodne ke liye Sign up karo", signupBtn: "Sign up",
    won: "Tumne jeeta:", congrats: "Badhaai Ho!", inWallet: "Tumhare Sun wallet mein add ho gaya", claim: "Claim karo", details: "Meri details bharo", again: (n: number) => `Phir se phodo (${n} baaki)`, more: "Aur hammers lo", ok: "Theek hai", ends: (t: string) => `${t} mein khatam`,
    rPlay: (n: number, sec: number, cap: number, first = false) => `${first && n > 1 ? `Pehla game, phir har ${n} games` : n === 1 ? "1 game poora karo" : `${n} games poore karo`}${sec > 0 ? ` (har game ${sec}s+)` : ""}: 1 hammer${cap > 0 ? `, ek din mein max ${cap}` : ""}`,
    rVideo: (v: number, cap: number) => `Tasks mein ${v} video${v === 1 ? "" : "s"} dekho: 1 hammer${cap > 0 ? `, ek din mein max ${cap}` : ""}`,
    howTitle: "Hammers kaise milenge",
    rShare: (k: number) => `WhatsApp par share karo: ${k} hammer${k === 1 ? "" : "s"}, din mein ek baar`,
    share: (k: number) => `WhatsApp par share +${k}`, shareText: "SunQQ par Golden Egg phodo aur prizes jeeto! 🥚🔨", shared: (k: number) => `Share karne ke liye thanks! +${k} hammer${k === 1 ? "" : "s"}`,
    device: "Is phone par aaj doosra account khel chuka hai.", busy: "Phir try karo.", error: "Kuch gadbad ho gayi. Phir try karo.", retry: "Phir try karo",
    test: "Test mode: sirf test accounts ko dikhta hai",
    mine: "Mere prizes", addAddress: "Delivery details bharo", addAccount: "Account details bharo", later: "Baad mein", itemHint: "Hum ise tumhe bhejenge. Batao kahan.", digitalHint: "Batao kis number par recharge karna hai.", autoHint: "Kuch bharna nahi hai. Prize “Mere prizes” mein milega.",
  },
};
function useTx() {
  const { lang } = useI18n();
  return { tx: TEXT[lang], hi: lang === "hi" };
}
function left(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m % 60}m` : `${Math.max(1, m)}m`;
}

const STYLES = `
@keyframes fz-bob{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-2px) rotate(5deg)}}
@keyframes fz-rays{to{transform:rotate(360deg)}}
@keyframes fz-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
@keyframes fz-shake{0%,100%{transform:rotate(0)}20%{transform:rotate(-7deg)}40%{transform:rotate(6deg)}60%{transform:rotate(-4deg)}80%{transform:rotate(3deg)}}
@keyframes fz-swing{0%{transform:rotate(38deg)}55%{transform:rotate(52deg)}100%{transform:rotate(-34deg)}}
@keyframes fz-top{to{transform:translate(-26px,-44px) rotate(-38deg);opacity:0}}
@keyframes fz-bottom{to{transform:translateY(10px)}}
@keyframes fz-pop{0%{transform:scale(.2);opacity:0}60%{transform:scale(1.15);opacity:1}100%{transform:scale(1);opacity:1}}
@keyframes fz-spark{0%{transform:rotate(var(--a)) translateY(0) scale(1);opacity:1}100%{transform:rotate(var(--a)) translateY(-90px) scale(.3);opacity:0}}
@keyframes fz-flash{0%{opacity:.95}100%{opacity:0}}
.fz-entry-egg{animation:fz-bob 2.4s ease-in-out infinite;transform-origin:50% 90%}
.fz-pill{overflow:visible}.fz-pill:after{content:"";position:absolute;inset:0;border-radius:999px;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.55) 50%,transparent 65%);background-size:250% 100%;animation:fz-shine 3.2s ease-in-out infinite;pointer-events:none}
@keyframes fz-shine{0%,55%{background-position:120% 0}100%{background-position:-120% 0}}
.fz-rays{background:repeating-conic-gradient(from 0deg,rgba(255,214,90,.34) 0 9deg,transparent 9deg 22deg);-webkit-mask:radial-gradient(circle,#000 22%,transparent 68%);mask:radial-gradient(circle,#000 22%,transparent 68%);animation:fz-rays 22s linear infinite}
.fz-float{animation:fz-float 2.8s ease-in-out infinite}
.fz-shake{animation:fz-shake .45s ease-in-out infinite;transform-origin:50% 88%}
.fz-swing{transform-origin:86% 88%;animation:fz-swing .62s cubic-bezier(.5,0,.9,.4) forwards}
.fz-top{animation:fz-top .7s cubic-bezier(.2,.7,.3,1) forwards}
.fz-bottom{animation:fz-bottom .4s ease-out forwards}
.fz-pop{animation:fz-pop .5s cubic-bezier(.2,1.4,.4,1) both}
.fz-spark i{position:absolute;left:50%;top:50%;width:8px;height:16px;margin:-8px 0 0 -4px;border-radius:4px;animation:fz-spark .9s ease-out forwards}
.fz-flash{animation:fz-flash .5s ease-out forwards}
@keyframes fz-glow{0%,100%{box-shadow:0 0 0 2px rgba(255,201,60,.75),0 0 18px 4px rgba(255,201,60,.55)}50%{box-shadow:0 0 0 3px rgba(255,236,150,.95),0 0 30px 10px rgba(255,201,60,.85)}}
.fz-glow{background:radial-gradient(circle,rgba(255,214,90,.34),rgba(255,214,90,.08) 70%);animation:fz-glow 1.1s ease-in-out infinite}
@keyframes fz-congrats{0%{transform:scale(.5) translateY(30px);opacity:0}65%{transform:scale(1.06) translateY(0);opacity:1}100%{transform:scale(1);opacity:1}}
@keyframes fz-dim{from{opacity:0}to{opacity:1}}
@keyframes fz-fall{0%{transform:translateY(-12vh) rotate(0);opacity:1}100%{transform:translateY(105vh) rotate(720deg);opacity:.9}}
.fz-dim{animation:fz-dim .3s ease-out .35s both}
.fz-congrats{animation:fz-congrats .55s cubic-bezier(.2,1.3,.4,1) .4s both}
.fz-confetti i{position:absolute;top:0;width:9px;height:15px;border-radius:3px;animation:fz-fall linear infinite both}
@media (prefers-reduced-motion: reduce){.fz-confetti{display:none}.fz-congrats,.fz-dim{animation-duration:.01s;animation-delay:0s}}
@keyframes fz-snow{from{transform:translate3d(0,0,0)}50%{transform:translate3d(10px,130px,0)}to{transform:translate3d(-4px,262px,0)}}
.fz-snow{animation:fz-snow linear infinite}
html[data-xmas] .fz-card{background:linear-gradient(180deg,#7c1533 0%,#3d1548 42%,#0f3b44 100%)}
.fz-pill{}
@media (prefers-reduced-motion: reduce){.fz-pill:after,.fz-entry-egg,.fz-rays,.fz-float,.fz-shake{animation:none}.fz-snow{display:none}}
`;

/** 金蛋。part：whole 整颗；top / bottom 砸开后的两半（锯齿裂口）。 */
function Egg({ part = "whole", className = "" }: { part?: "whole" | "top" | "bottom"; className?: string }) {
  const id = useId().replace(/:/g, "");
  const crack = "0,84 14,72 28,88 44,70 60,86 76,70 92,88 106,72 120,84";
  return (
    <svg viewBox="0 0 120 150" className={`overflow-visible ${className}`} aria-hidden>
      <defs>
        <radialGradient id={`g${id}`} cx="38%" cy="28%" r="80%">
          <stop offset="0" stopColor="#fffbe0" /><stop offset=".22" stopColor="#ffe27a" /><stop offset=".58" stopColor="#ffb81f" /><stop offset="1" stopColor="#c46f00" />
        </radialGradient>
        <linearGradient id={`b${id}`} x1="0" x2="1"><stop offset="0" stopColor="#ff4d8d" /><stop offset=".5" stopColor="#ff7a3c" /><stop offset="1" stopColor="#ff4d8d" /></linearGradient>
        <clipPath id={`e${id}`}><path d="M60 6C91 6 111 60 111 96c0 31-23 48-51 48S9 127 9 96C9 60 29 6 60 6Z" /></clipPath>
        <clipPath id={`p${id}`}>
          {part === "top" ? <polygon points={`0,0 120,0 120,84 ${crack.split(" ").reverse().join(" ")}`} />
            : part === "bottom" ? <polygon points={`${crack} 120,150 0,150`} />
            : <rect width="120" height="150" />}
        </clipPath>
      </defs>
      <g clipPath={`url(#p${id})`}>
        <g clipPath={`url(#e${id})`}>
          <rect width="120" height="150" fill={`url(#g${id})`} />
          {/* 腰带：一圈菱形和小圆点，像节日的 rangoli 花边 */}
          <rect y="92" width="120" height="24" fill={`url(#b${id})`} opacity=".92" />
          <path d="M0 92h120M0 116h120" stroke="#fff3b0" strokeWidth="2.5" />
          {Array.from({ length: 7 }, (_, i) => <path key={i} d={`M${i * 20 - 2} 104l10-8 10 8-10 8Z`} fill="#fff3b0" />)}
          {Array.from({ length: 7 }, (_, i) => <circle key={i} cx={i * 20 + 8} cy="104" r="2.6" fill="#b5179e" />)}
          <EggBelt />
          {Array.from({ length: 6 }, (_, i) => <circle key={i} cx={i * 22 + 5} cy={i % 2 ? 126 : 130} r="2.2" fill="#fff6c8" opacity=".85" />)}
          <path d="M22 60c6-14 15-26 25-33" stroke="#fff" strokeWidth="2" strokeLinecap="round" fill="none" opacity=".35" />
          <ellipse cx="42" cy="44" rx="13" ry="20" fill="#fff" opacity=".5" transform="rotate(-24 42 44)" />
          <ellipse cx="36" cy="34" rx="4" ry="7" fill="#fff" opacity=".85" transform="rotate(-24 36 34)" />
          <path d="M60 6C91 6 111 60 111 96c0 31-23 48-51 48S9 127 9 96C9 60 29 6 60 6Z" fill="none" stroke="#8a4b00" strokeWidth="3" opacity=".55" />
        </g>
      </g>
      {part !== "bottom" && <EggHat />}
    </svg>
  );
}

function WhatsAppIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.08-.3-.15-1.26-.46-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.53.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.91-2.2-.24-.59-.49-.5-.67-.51l-.57-.01c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2.01-1.42.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.34M12.05 21.79h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.9-9.88a9.83 9.83 0 0 1 6.99 2.9 9.83 9.83 0 0 1 2.89 7c0 5.44-4.44 9.87-9.89 9.87m8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.69 1.45c6.55 0 11.89-5.34 11.89-11.9a11.82 11.82 0 0 0-3.48-8.41" />
    </svg>
  );
}

function Hammer({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <rect x="45" y="30" width="10" height="64" rx="5" fill="#a5642a" stroke="#5d3310" strokeWidth="2.5" />
      <rect x="12" y="8" width="76" height="34" rx="9" fill="#ff4d8d" stroke="#8c1247" strokeWidth="3" />
      <rect x="12" y="8" width="16" height="34" rx="7" fill="#ffc93c" stroke="#8a4b00" strokeWidth="2.5" />
      <rect x="72" y="8" width="16" height="34" rx="7" fill="#ffc93c" stroke="#8a4b00" strokeWidth="2.5" />
      <rect x="32" y="13" width="34" height="6" rx="3" fill="#fff" opacity=".45" />
      <HammerTrim />
    </svg>
  );
}

/** 首页 logo 旁的入口。活动没开时不渲染任何东西。 */
/**
 * 金蛋入口。pill：做成"金蛋 + 活动名"的金色小胶囊（游戏页顶上窄条用，不盖在游戏画面上；12-28 美术调整）。
 */
export function FestivalEntry({ className = "", pill = false }: { className?: string; pill?: boolean }) {
  const e = useFestivalEntry();
  const ui = useUI();
  const { tx, hi } = useTx();
  if (!e.show) return null;
  const title = e.onlyClaims ? tx.mine : (hi ? e.titleHi : e.titleEn) || e.titleEn || "Golden Egg";
  const dot = (e.hammers > 0 || e.claims > 0) && (
    <span data-testid="festival-dot" className={`absolute grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-[#0c1530] bg-[#ff3b5c] px-1 text-[10px] font-black leading-none text-white ${pill ? "-right-2 -top-0.5" : "-right-0.5 -top-0.5"}`}>{e.hammers > 0 ? e.hammers : "!"}</span>
  );
  if (pill)
    return (
      <button type="button" onClick={() => ui.openFestival()} aria-label={title} title={title} data-testid="festival-entry"
        className={`fz-pill relative flex h-6 min-w-0 max-w-[46vw] shrink items-center gap-1 rounded-full bg-gradient-to-b from-[#ffe08a] via-[#ffc93c] to-[#ff9a3d] py-0 pl-1 pr-2.5 text-[12px] leading-none text-[#3a1d00] shadow-[inset_0_1px_0_rgba(255,255,255,.7),0_2px_0_#c2571a,0_0_12px_rgba(255,190,60,.55)] transition-transform active:scale-95 ${className}`}>
        <style>{STYLES}</style>
        <Egg className="fz-entry-egg h-[20px] w-[16px] shrink-0 -translate-y-[1px] drop-shadow-[0_1px_2px_rgba(120,60,0,.5)]" />
        <span className="truncate" style={{ fontFamily: '"Baloo 2",system-ui,sans-serif', fontWeight: 800 }}>{title}</span>
        {dot}
      </button>
    );
  return (
    <button type="button" onClick={() => ui.openFestival()} aria-label={title} title={title} data-testid="festival-entry"
      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[radial-gradient(circle_at_50%_40%,rgba(255,201,60,.38),rgba(255,201,60,0)_70%)] transition-transform active:scale-90 ${className}`}>
      <style>{STYLES}</style>
      <Egg className="fz-entry-egg h-[34px] w-[27px] drop-shadow-[0_2px_6px_rgba(255,180,30,.7)]" />
      {dot}
    </button>
  );
}

/** 弹窗里摆几个金蛋 */
const EGGS = 6;
/** 六个蛋揭晓后，过多久再弹恭喜贺卡 */
const REVEAL_MS = 1500;
type Showcase = { kind: "sun" | "gift"; nameEn: string; nameHi: string; amount: number }[];
/**
 * 揭晓时六个蛋里各放什么：砸的那个放真正中的奖。其余五个：后台填了「未砸中展示奖品」就从那张表里随机挑，
 * 没填就放奖池里别的奖（大奖、实物排前面）。不够五种就循环。
 * 中什么奖是服务器定的，其余五个只是展示。
 */
function boardOf(prizes: FestivalPrize[], won: FestivalPrize, at: number, showcase: Showcase = []): FestivalPrize[] {
  let rest: FestivalPrize[];
  if (showcase.length) {
    rest = showcase.map((x, i): FestivalPrize => ({ id: `show${i}`, nameEn: x.nameEn, nameHi: x.nameHi, kind: x.kind === "sun" ? "sun" : "digital", amount: x.amount, big: false }));
    for (let i = rest.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [rest[i], rest[k]] = [rest[k]!, rest[i]!]; }
  } else {
    rest = prizes.filter((p) => p.id !== won.id)
      .sort((a, b) => Number(b.big) - Number(a.big) || Number(b.kind !== "sun") - Number(a.kind !== "sun") || b.amount - a.amount);
  }
  const pool = rest.length ? rest : [won];
  let k = 0;
  return Array.from({ length: EGGS }, (_, i) => (i === at ? won : pool[k++ % pool.length]!));
}

const SPARKS = ["#ffc93c", "#ff6ec7", "#38e1ff", "#7c5cff", "#ff7a3c", "#7dff9a"];

export default function FestivalModal({ onClose }: { onClose: () => void }) {
  const { tx, hi } = useTx();
  const ui = useUI();
  const s = useFestivalState(0);
  const [failed, setFailed] = useState(false);
  // idle 等着砸；swing 锤子落下（同时在等服务器结果）；open 蛋壳裂开、亮出奖品
  const [stage, setStage] = useState<"idle" | "swing" | "open">("idle");
  const [prize, setPrize] = useState<FestivalPrize | null>(null);
  // 砸的是第几个蛋；board = 揭晓时六个蛋里各放什么；card = 揭晓一会儿后再弹贺卡，先让人看清六个蛋
  const [picked, setPicked] = useState<number | null>(null);
  const [board, setBoard] = useState<FestivalPrize[]>([]);
  const [card, setCard] = useState(false);
  // 中了实物时的领奖记录；view = claims 时弹窗换成「我的奖品」
  const [claimId, setClaimId] = useState<string | null>(null);
  const [view, setView] = useState<"egg" | "claims">("egg");
  const [focus, setFocus] = useState<{ id: string; prizeEn: string; prizeHi: string; kind: "item" | "digital" } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const busy = useRef(false);
  useBackClose(true, onClose);
  const load = useCallback(() => { setFailed(false); void refreshFestival().then((r) => setFailed(!r)); }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => { window.clearInterval(id); window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  const live = s?.active ? s : null;
  const name = (p: FestivalPrize) => (hi ? p.nameHi : p.nameEn) || p.nameEn || `${fmt(p.amount)} Sun`;
  const signup = () => { onClose(); ui.openAuth({ mode: "login", quick: true }); };
  const smash = async (i: number) => {
    if (busy.current || !live || live.hammers <= 0 || stage !== "idle") return;
    busy.current = true;
    setPicked(i);
    setStage("swing");
    try {
      // 锤子落下的动画至少放完，再亮结果
      const [r] = await Promise.all([drawFestival(), new Promise((ok) => setTimeout(ok, 640))]);
      if (r.ok) {
        setPrize(r.prize);
        setBoard(boardOf(live.prizes, r.prize, i, live.showcase));
        setClaimId(r.prize.kind !== "sun" ? (r.claimId ?? null) : null);
        setStage("open");
      } else {
        setStage("idle");
        if (r.reason === "sign_up") signup();
        else { ui.toast(r.reason === "device" ? tx.device : tx.busy); void refreshFestival(); }
      }
    } catch {
      setStage("idle");
      ui.toast(tx.error);
    } finally {
      busy.current = false;
    }
  };
  // 转发：按钮是直接打开 WhatsApp 的链接；点了就算，今天第一次多给几把锤子
  const shareUrl = typeof window === "undefined" ? "" : `https://wa.me/?text=${encodeURIComponent(`${tx.shareText} ${location.origin}/?utm_source=share&utm_medium=festival`)}`;
  const share = async () => {
    if (!live?.canShare) return;
    const k = live.shareHammers ?? 0;
    if (await shareFestival()) ui.toast(tx.shared(k));
  };
  const reset = () => { setPrize(null); setClaimId(null); setPicked(null); setBoard([]); setStage("idle"); };
  useEffect(() => {
    if (stage !== "open") { setCard(false); return; }
    const id = window.setTimeout(() => setCard(true), REVEAL_MS);
    return () => window.clearTimeout(id);
  }, [stage]);
  const openClaims = (f: typeof focus = null) => { setFocus(f); setView("claims"); };
  const fillNow = () => { if (prize && claimId) { openClaims({ id: claimId, prizeEn: prize.nameEn, prizeHi: prize.nameHi, kind: prize.kind === "digital" ? "digital" : "item" }); reset(); } };
  // 活动已经结束（或关了），但我还有实物奖没完结：弹窗里只有「我的奖品」
  const onlyClaims = !!s && !s.active && (s.openClaims ?? 0) > 0;

  // 第一次来、还没有账号（连游客账号都没有）的人：接口问不到状态，直接请他注册，不能卡在"重试"
  const flag = usePromo()?.festival;
  const noAccount = !live && !currentToken() && !!flag?.active;
  const title = onlyClaims ? tx.mine : live ? ((hi ? live.titleHi : live.titleEn) || live.titleEn) : noAccount ? ((hi ? flag?.titleHi : flag?.titleEn) || flag?.titleEn || "") : "";
  // 只认 https 链接（服务端也校验过）
  const claimLink = prize?.claimUrl && /^https:\/\//.test(prize.claimUrl) ? prize.claimUrl : "";
  // 只有话费充值要填手机号、实物要填收货地址；其他奖品什么都不用填
  const fill = !!prize && !!claimId && needsDetails(prize.kind === "digital" ? "digital" : "item", prize);
  // 贺卡上的「继续砸」：还有锤子就接着砸；没有但今天还能再拿，就回到金蛋那页看怎么拿；今天真的没了才是 OK
  const canGetMore = !!live && live.drawn < live.perDay && (live.playsToNext > 0 || (live.videosToNext ?? 0) > 0 || !!live.canShare);
  const nextLabel = !live ? tx.ok : live.hammers > 0 ? tx.again(live.hammers) : canGetMore ? tx.more : tx.ok;
  const nextAct = live && (live.hammers > 0 || canGetMore) ? reset : onClose;
  const canSmash = !!live && live.allowed && live.hammers > 0 && stage === "idle";
  return (
    <div className="fixed inset-0 z-[70] grid place-items-end bg-black/80 backdrop-blur-sm sm:place-items-center sm:p-4" onClick={onClose}>
      <style>{STYLES}</style>
      <div role="dialog" aria-modal="true" aria-label={title || "Golden Egg"} data-testid="festival-modal" onClick={(e) => e.stopPropagation()}
        className="fz-card relative max-h-[94vh] w-full max-w-md overflow-y-auto rounded-t-[26px] bg-[linear-gradient(180deg,#3a1560_0%,#1d1650_45%,#101a44_100%)] p-5 pb-6 shadow-[inset_0_0_0_2px_rgba(255,201,60,.55),0_18px_50px_rgba(0,0,0,.6)] sm:rounded-[26px]">
        <ModalSnow />
        <div className="flex items-center gap-3">
          <h2 className="flex-1 truncate text-2xl text-[#ffe58a]" style={{ fontFamily: '"Baloo 2",system-ui,sans-serif', fontWeight: 800, textShadow: "0 2px 0 #7a3d00" }}>{title || "…"}</h2>
          <button onClick={onClose} aria-label={tx.close} className="k24-round-btn relative z-10 text-lg">×</button>
        </div>
        {live?.test && <p className="mt-1 text-[11px] font-bold text-[#ff9db5]">{tx.test}</p>}
        {onlyClaims ? (
          <FestivalPrizes />
        ) : live && view === "claims" ? (
          <FestivalPrizes key={focus?.id ?? "list"} focus={focus} onBack={() => { setView("egg"); void refreshFestival(); }} />
        ) : noAccount ? (
          <div className="pb-2 pt-4 text-center" data-testid="festival-status">
            <Egg className="mx-auto h-[150px] w-[120px] opacity-70 saturate-50" />
            <p className="mt-3 text-sm font-bold text-white">{tx.signup}</p>
            <button onClick={signup} data-testid="festival-signup" className="mt-2 rounded-full bg-[linear-gradient(180deg,#ffd95a,#ff9f1c)] px-8 py-3 font-black text-[#4a2500] shadow-[0_4px_0_#a85a00]"><span className="text-base font-black">{tx.signupBtn}</span></button>
          </div>
        ) : !live ? (
          <div className="py-16 text-center text-sm text-[#b9c3e6]">
            {failed || s ? <button onClick={load} className="rounded-full border border-[#ffc93c]/60 px-5 py-2 font-bold text-[#ffc93c]"><span>{tx.retry}</span></button> : "…"}
          </div>
        ) : (
          <>
            <div className="mt-1 flex items-center justify-between text-xs font-bold text-[#d7c8ff]">
              <span data-testid="festival-today">{tx.today(live.drawn, live.perDay)}</span>
              {(live.openClaims ?? 0) > 0 && stage === "idle" && (
                <button type="button" onClick={() => openClaims()} data-testid="festival-mine" className="relative z-10 rounded-full border border-[#ffc93c]/70 px-3 py-1 text-[#ffe58a]">
                  <span className="text-xs font-bold">🎁 {tx.mine}{(live.pendingClaims ?? 0) > 0 ? ` (${live.pendingClaims})` : ""}</span>
                </button>
              )}
              {live.endAt && <span>{tx.ends(left(live.endAt - (live.serverNow + (now - live.serverNow))))}</span>}
            </div>

            {/* 舞台：六个金蛋，挑一个砸。砸开后六个一起揭晓：砸中的亮着，其余五个暗色亮出别的奖品 */}
            <div className="relative mx-auto mt-2 w-full max-w-[330px] pb-3 pt-5" data-testid="festival-board">
              <div className="fz-rays pointer-events-none absolute left-1/2 top-1/2 h-[330px] w-[330px] -translate-x-1/2 -translate-y-1/2 rounded-full" aria-hidden />
              <StageDecor />
              <div className="relative grid grid-cols-3 gap-x-1.5 gap-y-2">
                {Array.from({ length: EGGS }, (_, i) => {
                  const mine = picked === i;
                  const shown = stage === "open" ? board[i] : undefined;
                  return (
                    <div key={i} className="relative h-[124px]">
                      {mine && stage === "open" && <div className="fz-flash pointer-events-none absolute -inset-3 rounded-full bg-[radial-gradient(circle,#fff_0%,rgba(255,230,140,.7)_35%,transparent_70%)]" aria-hidden />}
                      {shown && mine && <div className="fz-glow pointer-events-none absolute -inset-2 rounded-[22px]" aria-hidden />}
                      <div className="absolute bottom-[3px] left-1/2 h-[16px] w-[76px] -translate-x-1/2 rounded-[50%] bg-[linear-gradient(180deg,#e03a6f,#8f1747)] shadow-[inset_0_2px_0_rgba(255,255,255,.35),0_3px_0_#5c0c2c]" aria-hidden />
                      <button type="button" onClick={() => void smash(i)} disabled={!canSmash} aria-label={tx.tap} data-testid="festival-egg" data-won={shown ? String(mine) : undefined}
                        className={`absolute bottom-[10px] left-1/2 h-[104px] w-[83px] -translate-x-1/2 ${canSmash ? "cursor-pointer" : "cursor-default"}`}>
                        {shown ? (
                          <span className={`absolute inset-0 block ${mine ? "" : "opacity-55 saturate-[.35]"}`}>
                            <Egg part="bottom" className="fz-bottom absolute inset-0 h-full w-full" />
                            <Egg part="top" className="fz-top absolute inset-0 h-full w-full" />
                          </span>
                        ) : (
                          <span className={`absolute inset-0 block ${mine && stage === "swing" ? "fz-shake" : canSmash ? "fz-float" : ""}`} style={canSmash ? { animationDelay: `${-i * 0.45}s` } : undefined}>
                            <Egg className={`h-full w-full drop-shadow-[0_5px_12px_rgba(255,170,20,.5)] ${canSmash || stage === "swing" ? "" : "opacity-60 saturate-50"}`} />
                          </span>
                        )}
                      </button>
                      {mine && stage === "swing" && <Hammer className="fz-swing pointer-events-none absolute right-[-8px] top-[-12px] z-10 h-[70px] w-[70px]" />}
                      {/* 这个蛋里的奖品：砸中的金色发亮，没中的调暗 */}
                      {shown && (
                        <div data-testid="festival-egg-prize" data-won={String(mine)} style={{ animationDelay: mine ? "0s" : `${0.25 + i * 0.07}s` }}
                          className={`fz-pop pointer-events-none absolute inset-x-0 top-[6px] z-[5] flex flex-col items-center ${mine ? "" : "opacity-60"}`}>
                          <span className={`grid h-[52px] w-[52px] place-items-center rounded-full ${mine ? "bg-[radial-gradient(circle_at_40%_30%,#fff8cf,#ffc93c_55%,#ff9f1c)] shadow-[0_0_0_3px_#fff3b0,0_0_22px_6px_rgba(255,201,60,.85)]" : "bg-[#262a52] shadow-[0_0_0_2px_rgba(255,255,255,.18)]"}`}>
                            {shown.kind !== "sun" ? <Gift className={`h-[34px] w-[34px] ${mine ? "" : "saturate-[.3]"}`} /> : <SunMark className={`text-[26px] ${mine ? "text-[#b35c00]" : "text-[#8f95bd]"}`} />}
                          </span>
                          <span className={`mt-1 line-clamp-2 w-full rounded-lg px-1 py-0.5 text-center text-[11px] font-extrabold leading-[1.15] ${mine ? "bg-[#ffc93c] text-[#4a2500] shadow-[0_2px_0_#a85a00]" : "bg-black/55 text-[#aeb4d6]"}`}>{shown.kind === "sun" ? fmt(shown.amount) : name(shown)}</span>
                        </div>
                      )}
                      {mine && shown && (
                        <div className="fz-spark pointer-events-none absolute left-1/2 top-[60px] z-10" aria-hidden>
                          {Array.from({ length: shown.big ? 22 : 12 }, (_, k) => <i key={k} style={{ ["--a" as string]: `${(360 / (shown.big ? 22 : 12)) * k}deg`, background: SPARKS[k % SPARKS.length], animationDelay: `${(k % 4) * 0.05}s` }} />)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 恭喜中奖：蛋壳裂开后，屏幕正中弹出一张贺卡，亮出奖品和下一步按钮 */}
            {stage === "open" && prize && card && createPortal(
              <div data-testid="festival-congrats" className="fz-dim fixed inset-0 z-[75] grid place-items-center overflow-hidden bg-black/70 p-6" onClick={(e) => e.stopPropagation()}>
                <div className="fz-confetti pointer-events-none absolute inset-0" aria-hidden>
                  {Array.from({ length: prize.big || prize.kind !== "sun" ? 44 : 26 }, (_, i) => <i key={i} style={{ left: `${(i * 37 + 11) % 100}%`, background: SPARKS[i % SPARKS.length], animationDuration: `${2.6 + (i % 5) * 0.45}s`, animationDelay: `${0.3 + (i % 9) * 0.22}s`, width: i % 3 ? 9 : 7, height: i % 3 ? 15 : 9 }} />)}
                </div>
                <div className="fz-congrats relative w-full max-w-[340px]">
                  <div className="relative rounded-[30px] bg-[linear-gradient(180deg,#fff3b0,#ffc93c_40%,#ff9f1c)] p-[5px] shadow-[0_18px_50px_rgba(0,0,0,.65),0_0_40px_rgba(255,201,60,.45)]">
                    <div className="rounded-[26px] bg-[linear-gradient(180deg,#4b1a80_0%,#2a1a66_55%,#16194c_100%)] px-5 pb-6 pt-12 text-center">
                      <div className="absolute left-1/2 top-[-20px] w-max max-w-[92%] -translate-x-1/2 rounded-full bg-[linear-gradient(180deg,#ff6b9d,#e0245e)] px-7 py-2 shadow-[0_4px_0_#8c1247,inset_0_2px_0_rgba(255,255,255,.4)]">
                        <span data-testid="festival-congrats-title" className="block truncate text-[22px] leading-tight text-white" style={{ fontFamily: '"Baloo 2",system-ui,sans-serif', fontWeight: 800, textShadow: "0 2px 0 #8c1247" }}>🎉 {tx.congrats}</span>
                      </div>
                      <div data-testid="festival-prize">
                        <div className="text-sm font-extrabold text-[#ffe58a]">{tx.won}</div>
                        {prize.kind !== "sun" ? (
                          <>
                            <Gift className="mx-auto mt-2 h-[84px] w-[84px] drop-shadow-[0_4px_14px_rgba(255,201,60,.8)]" />
                            <div className="mt-2 text-[26px] font-black leading-tight text-white" style={{ fontFamily: '"Baloo 2",system-ui,sans-serif', textShadow: "0 3px 0 #b35c00,0 0 22px rgba(255,201,60,.9)" }}>{name(prize)}</div>
                          </>
                        ) : (
                          <>
                            <div className={`mt-1 flex items-center justify-center gap-1.5 font-black text-white ${prize.big ? "text-[46px]" : "text-[40px]"}`} style={{ fontFamily: '"Baloo 2",system-ui,sans-serif', textShadow: "0 3px 0 #b35c00,0 0 22px rgba(255,201,60,.9)" }}>
                              <SunMark className="text-[#ffc93c]" />+{fmt(prize.amount)}
                            </div>
                            {name(prize).replace(/\D/g, "") !== String(prize.amount) && <div className="text-sm font-bold text-[#ffe9b0]">{name(prize)}</div>}
                          </>
                        )}
                      </div>
                      {/* 领奖：后台给这个奖配了兑奖链接就打开链接；没配的实物、线上奖品打开填写表单；阳光已经自动到账 */}
                      {prize.kind === "sun" && <p className="mt-1 text-sm font-bold text-[#d7c8ff]">{tx.inWallet}</p>}
                      {prize.kind !== "sun" && claimId && !claimLink && <p data-testid="festival-hint" className="mt-3 text-sm font-bold text-white">{!fill ? tx.autoHint : prize.kind === "digital" ? tx.digitalHint : tx.itemHint}</p>}
                      {claimLink ? (
                        <a href={claimLink} target="_blank" rel="noopener noreferrer" data-testid="festival-claim-link" className="mt-3 block w-full rounded-full bg-[linear-gradient(180deg,#ffd95a,#ff9f1c)] px-6 py-3 text-center font-black text-[#4a2500] shadow-[0_4px_0_#a85a00] active:translate-y-[2px]"><span className="text-base font-black">{tx.claim}</span></a>
                      ) : fill ? (
                        <button onClick={fillNow} data-testid="festival-fill" className="mt-3 block w-full rounded-full bg-[linear-gradient(180deg,#ffd95a,#ff9f1c)] px-6 py-3 text-center font-black text-[#4a2500] shadow-[0_4px_0_#a85a00] active:translate-y-[2px]"><span className="text-base font-black">{tx.claim}</span></button>
                      ) : null}
                      {claimLink && fill && (
                        <div><button onClick={fillNow} data-testid="festival-fill" className="mt-2 px-4 py-1 text-[#ffe58a] underline"><span className="text-sm font-bold">{tx.details}</span></button></div>
                      )}
                      {claimLink || fill ? (
                        <button onClick={nextAct} data-testid="festival-next" className="mt-3 w-full rounded-full border-2 border-[#ffc93c]/80 px-6 py-2.5 font-black text-[#ffe58a] active:translate-y-[1px]"><span className="text-base font-black">🔨 {nextLabel}</span></button>
                      ) : (
                        <button onClick={nextAct} data-testid="festival-next" className="mt-4 w-full rounded-full bg-[linear-gradient(180deg,#ffd95a,#ff9f1c)] px-8 py-3 font-black text-[#4a2500] shadow-[0_4px_0_#a85a00] active:translate-y-[2px]">
                          <span className="text-base font-black">{nextLabel}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>,
              document.body,
            )}

            {/* 状态和按钮 */}
            <div className="relative z-10 mt-1 text-center" data-testid="festival-status">
              {stage === "open" ? (
                <p className="py-3 text-base font-extrabold text-[#ffe58a]">&nbsp;</p>
              ) : stage === "swing" ? (
                <p className="py-3 text-base font-extrabold text-[#ffe58a]">…</p>
              ) : !live.allowed ? (
                <>
                  <p className="text-sm font-bold text-white">{tx.signup}</p>
                  <button onClick={signup} data-testid="festival-signup" className="mt-2 rounded-full bg-[linear-gradient(180deg,#ffd95a,#ff9f1c)] px-8 py-3 font-black text-[#4a2500] shadow-[0_4px_0_#a85a00]"><span className="text-base font-black">{tx.signupBtn}</span></button>
                </>
              ) : live.hammers > 0 ? (
                <>
                  <p className="text-base font-extrabold text-white">{tx.tap}</p>
                  <p className="mt-0.5 text-sm font-bold text-[#ffc93c]" data-testid="festival-hammers">🔨 {tx.hammers(live.hammers)}</p>
                </>
              ) : live.drawn >= live.perDay || (live.playsToNext <= 0 && (live.videosToNext ?? 0) <= 0 && !live.canShare) ? (
                <p className="text-sm font-bold text-[#d7c8ff]">{tx.tomorrow}</p>
              ) : (
                <>
                  <p className="text-sm font-bold text-white">{tx.playMore(live.playsToNext, live.videosToNext ?? 0, !!live.canShare)}</p>
                  <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
                    {live.playsToNext > 0 && <button onClick={onClose} data-testid="festival-play" className="rounded-full bg-[linear-gradient(180deg,#ffd95a,#ff9f1c)] px-7 py-3 font-black text-[#4a2500] shadow-[0_4px_0_#a85a00]"><span className="text-base font-black">{tx.play}</span></button>}
                    {(live.videosToNext ?? 0) > 0 && <button onClick={() => { onClose(); ui.openTasks(); }} data-testid="festival-watch" className="rounded-full border-2 border-[#ffc93c]/70 px-6 py-[10px] font-black text-[#ffe58a]"><span className="text-base font-black">{tx.watch}</span></button>}
                  </div>
                </>
              )}
            </div>

            {/* 转发拿锤子：今天还没转过时一直放着 */}
            {stage === "idle" && live.canShare && (
              <div className="relative z-10 mt-3 text-center">
                <a href={shareUrl} target="_blank" rel="noopener noreferrer" onClick={() => void share()} data-testid="festival-share" className="inline-flex items-center gap-2 rounded-full bg-[#25d366] px-6 py-2.5 text-[#063d1c] shadow-[0_4px_0_#128c4a] active:translate-y-[2px]">
                  <WhatsAppIcon className="h-5 w-5 shrink-0" />
                  <span className="text-sm font-black">{tx.share(live.shareHammers ?? 0)} 🔨</span>
                </a>
              </div>
            )}
            {/* 怎么得锤子：玩游戏、看视频、转发各一行。默认收起，点标题展开（用户 2026-12-28 定） */}
            <details className="group mt-4 rounded-2xl bg-black/25 text-left text-xs leading-snug text-[#c9d2f0]" data-testid="festival-how">
              <summary data-testid="festival-how-toggle" className="flex cursor-pointer list-none items-center justify-center gap-1.5 px-4 py-2.5 font-bold [&::-webkit-details-marker]:hidden">
                {tx.howTitle}
                <span aria-hidden className="text-[10px] transition-transform group-open:rotate-180">▼</span>
              </summary>
              <ul className="space-y-1 px-4 pb-2.5">
              <li>🎮 {tx.rPlay(live.playsPerHammer, live.minPlaySec ?? 0, live.playHammersPerDay ?? 0, !!live.firstPlayHammer)}</li>
              {(live.videosPerHammer ?? 0) > 0 && <li>📺 {tx.rVideo(live.videosPerHammer ?? 0, live.videoHammersPerDay ?? 0)}</li>}
              {(live.shareHammers ?? 0) > 0 && <li><WhatsAppIcon className="mr-1 inline h-3.5 w-3.5 align-[-2px] text-[#25d366]" />{tx.rShare(live.shareHammers ?? 0)}</li>}
              </ul>
            </details>
          </>
        )}
      </div>
    </div>
  );
}
