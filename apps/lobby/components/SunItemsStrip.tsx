"use client";
import { useEffect, useState } from "react";
import { SUN_ITEMS, type ItemAdsInfo, type PriceItem, type SunItem } from "@khelo/sun-sdk";
import { useI18n, type Lang } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { getWalletBackend } from "@/lib/sun-wallet";
import { ITEM_ICON, ITEM_LABEL } from "@/components/SpendConfirmModal";
import { SunMark } from "@/components/SunMark";

const TEXT: Partial<Record<Lang, { title: string; sub: string; from: string; redeem: string; ad: string; adOnly: string }>> = {
  en: { title: "Use Sun in this game", sub: "Tap the item inside the game. You always confirm the price before any Sun is spent.", from: "from", redeem: "Redeem a Key", ad: "once, then watch a video", adOnly: "Watch a video" },
  hi: { title: "इस गेम में Sun इस्तेमाल करें", sub: "गेम के अंदर आइटम पर टैप करें। Sun खर्च होने से पहले आप हमेशा कीमत की पुष्टि करते हैं।", from: "से", redeem: "Key रिडीम करें", ad: "एक बार, फिर वीडियो देखें", adOnly: "वीडियो देखें" },
  hl: { title: "Is game mein Sun use karo", sub: "Game ke andar item par tap karo. Sun kharch hone se pehle tum hamesha price confirm karte ho.", from: "se", redeem: "Key redeem karo", ad: "ek baar, phir video dekho", adOnly: "Video dekho" },
};

/** 自研游戏详情页：列出这款游戏里能用 Sun 买的道具和价格（价格来自钱包，和游戏里一致）。 */
export default function SunItemsStrip({ gameId, items }: { gameId: string; items?: string[] }) {
  const { lang } = useI18n();
  const { openRedeem } = useUI();
  const [prices, setPrices] = useState<PriceItem[] | null>(null);
  // 看广告换道具开着时（docs/contracts/item-ads.md），标出哪些只能看视频、哪些花 Sun 买过一次后要看视频
  const [ads, setAds] = useState<ItemAdsInfo | null>(null);
  useEffect(() => {
    let alive = true;
    const wallet = getWalletBackend();
    wallet.getPrices(gameId).then((p) => { if (alive) setPrices(p); }, () => { /* 拿不到价格就不显示 */ });
    wallet.itemAds?.(gameId).then((a) => { if (alive) setAds(a); }, () => { /* 查不到就按 Sun 价显示 */ });
    return () => { alive = false; };
  }, [gameId]);
  if (!prices?.length) return null;
  const tx = TEXT[lang] ?? TEXT.en!;
  const label = ITEM_LABEL[lang] ?? ITEM_LABEL.en;
  // 每个道具取最低价；有分档价时显示“xx 起”
  const rows = SUN_ITEMS.filter((item) => !items || items.includes(item)).map((item: SunItem) => {
    const list = prices.filter((p) => p.item === item).map((p) => p.price);
    return list.length ? { item, min: Math.min(...list), tiered: new Set(list).size > 1 } : null;
  }).filter((r): r is { item: SunItem; min: number; tiered: boolean } => !!r);
  return (
    <div data-testid="sun-items" className="mt-4 rounded-2xl border border-[#ffc93c]/30 bg-gradient-to-r from-[#2a1d12] via-[#201528] to-[#14234a] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-black text-[#ffc93c]"><SunMark /> {tx.title}</h2>
        <button onClick={openRedeem} className="rounded-full border border-[#ffc93c]/60 px-3 py-1.5 text-[11px] font-black text-[#ffc93c] hover:bg-[#ffc93c]/10">🎁 {tx.redeem}</button>
      </div>
      <p className="mt-1 text-xs leading-5 text-[#a8b5d6]">{tx.sub}</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {rows.map((r) => (
          <div key={r.item} className="flex items-center gap-2 rounded-xl border border-[#2f4a82] bg-[#14234a]/80 px-3 py-2">
            <span className="text-xl" aria-hidden>{ITEM_ICON[r.item]}</span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-black text-white">{label[r.item]}</span>
              {ads?.items.includes(r.item) && (ads.adOnly?.includes(r.item) || !ads.sunPerRun)
                ? <span className="block text-[11px] font-bold text-[#7fe3d8]" data-testid="sun-item-ad">▶ {tx.adOnly}</span>
                : <span className="block text-[11px] font-bold text-[#ffc93c]"><SunMark /> {r.min.toLocaleString("en-IN")}{r.tiered ? ` ${tx.from}` : ""}{ads?.items.includes(r.item) && <span className="text-[#7fe3d8]" data-testid="sun-item-ad"> {tx.ad}</span>}</span>}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
