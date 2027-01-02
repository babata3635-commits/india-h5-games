"use client";
// 统一扣费确认弹窗：所有接了阳光 SDK 的游戏花 Sun 都经过这里。
// 价格来自钱包后端，不是游戏报的。
import { useEffect } from "react";
import type { SpendPrompt, SunItem } from "@khelo/sun-sdk";
import { useI18n, type Lang } from "@/lib/i18n";
import { SunMark, SunText } from "@/components/SunMark";
import { useBackClose } from "@/lib/back-close";

export const ITEM_ICON: Record<SunItem, string> = { revive: "💖", skip_level: "⏭️", extra_moves: "➕", hint: "💡", reroll: "🎲", shield: "🛡️", unlock: "✈️" };

export const ITEM_LABEL: Record<Lang, Record<SunItem, string>> = {
  en: { revive: "Revive", skip_level: "Skip level", extra_moves: "Extra moves", hint: "Hint", reroll: "Re-roll", shield: "Start shield", unlock: "Unlock" },
  hi: { revive: "रिवाइव", skip_level: "लेवल स्किप", extra_moves: "अतिरिक्त चालें", hint: "हिंट", reroll: "दोबारा पासा", shield: "शुरुआती शील्ड", unlock: "अनलॉक" },
  hl: { revive: "Revive", skip_level: "Level skip", extra_moves: "Extra moves", hint: "Hint", reroll: "Re-roll", shield: "Start shield", unlock: "Unlock" },
};

const TEXT: Record<Lang, { title: string; level: (n: number) => string; balance: string; after: string; cancel: string; confirm: (p: string) => string; get: string; watch: string; once: string; sunUsed: (n?: number) => string; adUsed: string }> = {
  en: { title: "Use Sun?", level: (n) => `Level ${n}`, balance: "Balance", after: "After", cancel: "Cancel", confirm: (p) => `Use ☀ ${p}`, get: "Get this item", watch: "Watch video", once: "Sun can buy this once per game. After that, watch a video.", sunUsed: (n) => `You already used Sun for this in this game. Watch a video to get ${n ?? "one"} more.`, adUsed: "No more videos in this game." },
  hi: { title: "Sun इस्तेमाल करें?", level: (n) => `लेवल ${n}`, balance: "बैलेंस", after: "बाद में", cancel: "रद्द करें", confirm: (p) => `☀ ${p} इस्तेमाल करें`, get: "यह आइटम पाएँ", watch: "वीडियो देखें", once: "एक गेम में Sun से यह सिर्फ़ एक बार मिलता है। उसके बाद वीडियो देखें।", sunUsed: (n) => `इस गेम में आप इसके लिए Sun इस्तेमाल कर चुके हैं। ${n ?? "एक"} और पाने के लिए वीडियो देखें।`, adUsed: "इस गेम में और वीडियो नहीं हैं।" },
  hl: { title: "Sun use karna hai?", level: (n) => `Level ${n}`, balance: "Balance", after: "Iske baad", cancel: "Cancel", confirm: (p) => `☀ ${p} use karo`, get: "Ye item lo", watch: "Video dekho", once: "Ek game mein Sun se ye sirf ek baar milta hai. Uske baad video dekho.", sunUsed: (n) => `Is game mein iske liye Sun use ho chuka hai. ${n ?? "Ek"} aur ke liye video dekho.`, adUsed: "Is game mein aur videos nahi hain." },
};

const fmt = (n: number) => n.toLocaleString("en-IN");

export default function SpendConfirmModal({ prompt, onClose }: { prompt: SpendPrompt; onClose: (ok: boolean | "ad") => void }) {
  useBackClose(true, () => onClose(false));
  const { lang } = useI18n();
  const T = TEXT[lang] ?? TEXT.en;
  // 也能看视频拿的道具（docs/contracts/item-ads.md）：左边放「看视频」，退出用右上角的 ×
  const ad = prompt.ad;
  // 两种拿法给的数量不一样时（游戏报了 gives 才有）：按钮上先写大大的「+2」「+1」
  const gives = prompt.gives;
  const plus = (n: number) => <span data-testid="spend-gives" className="block text-2xl leading-7">+{n}</span>;
  const title = ad ? T.get : T.title;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[70] grid place-items-end bg-black/75 backdrop-blur-sm sm:place-items-center sm:p-4" onClick={() => onClose(false)}>
      <div role="dialog" aria-modal="true" aria-label={title} data-testid="spend-modal" className="relative w-full max-w-md rounded-t-3xl border border-[#3d5c98] bg-gradient-to-b from-[#1c2c58] to-[#0f1a38] p-6 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => onClose(false)} aria-label="Close" className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-white/15 text-xl font-black leading-none text-white shadow-lg active:scale-95">×</button>
        <h2 className="text-xl font-black text-white">{title}</h2>
        <div className="mt-4 flex items-center gap-3 rounded-2xl bg-black/30 p-4">
          <span className="text-4xl" aria-hidden>{ITEM_ICON[prompt.item]}</span>
          <div>
            <div className="text-lg font-black text-white">{(ITEM_LABEL[lang] ?? ITEM_LABEL.en)[prompt.item]}</div>
            {prompt.level !== undefined && <div className="text-xs font-bold text-[#a8b5d6]">{T.level(prompt.level)}</div>}
          </div>
          <div className="ml-auto text-2xl font-black tabular-nums text-[#ffc93c]"><SunMark /> {fmt(prompt.price)}</div>
        </div>
        {ad && <p data-testid="spend-ad-note" className="mt-3 text-sm leading-5 text-[#c7d2ec]">{ad.sunUsed ? T.sunUsed(gives?.ad) : ad.adUsed ? T.adUsed : T.once}</p>}
        {!ad?.sunUsed && <dl className="mt-4 space-y-1.5 text-sm text-[#a8b5d6]">
          <div className="flex justify-between"><dt>{T.balance}</dt><dd className="font-bold tabular-nums text-white"><SunMark /> {fmt(prompt.balance)}</dd></div>
          {prompt.balance >= prompt.price && <div className="flex justify-between"><dt>{T.after}</dt><dd className="font-bold tabular-nums text-white"><SunMark /> {fmt(prompt.balance - prompt.price)}</dd></div>}
        </dl>}
        <div className="mt-5 flex gap-3">
          {ad ? (
            <button autoFocus={ad.sunUsed} disabled={ad.adUsed} onClick={() => onClose("ad")} data-testid="spend-watch" className="flex-1 rounded-xl border border-[#38d6b5] bg-[#12806f] px-2 py-3 text-sm font-black text-white disabled:opacity-40">{gives && plus(gives.ad)}▶ {T.watch}</button>
          ) : (
            <button onClick={() => onClose(false)} data-testid="spend-cancel" className="flex-1 rounded-xl border border-[#2f4a82] bg-[#1e3160] py-3 text-sm font-black text-white">{T.cancel}</button>
          )}
          <button autoFocus={!ad?.sunUsed} disabled={ad?.sunUsed} onClick={() => onClose(true)} data-testid="spend-confirm" className="flex-1 rounded-xl disabled:opacity-40 bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] py-3 text-sm font-black text-white">{gives && plus(gives.sun)}<SunText text={T.confirm(fmt(prompt.price))} /></button>
        </div>
      </div>
    </div>
  );
}
