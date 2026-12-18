"use client";
import { useEffect, useState } from "react";
import { SUN_ITEMS, type PriceItem, type SunItem } from "@khelo/sun-sdk";
import { useI18n, type Lang } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { getWalletBackend } from "@/lib/sun-wallet";
import { ITEM_ICON, ITEM_LABEL } from "@/components/SpendConfirmModal";

const TEXT: Record<Lang, { title: string; sub: string; from: string; redeem: string }> = {
  en: { title: "Use Sun in this game", sub: "Tap the item inside the game. You always confirm the price before any Sun is spent.", from: "from", redeem: "Redeem a Key" },
  hi: { title: "इस गेम में Sun इस्तेमाल करें", sub: "गेम के अंदर आइटम पर टैप करें। Sun खर्च होने से पहले आप हमेशा कीमत की पुष्टि करते हैं।", from: "से", redeem: "Key रिडीम करें" },
  zh: { title: "在这款游戏里使用阳光", sub: "在游戏里点道具即可。每次扣阳光前都会先让你确认价格。", from: "起", redeem: "兑换 Key" },
};

/** 自研游戏详情页：列出这款游戏里能用 Sun 买的道具和价格（价格来自钱包，和游戏里一致）。 */
export default function SunItemsStrip({ gameId, items }: { gameId: string; items?: string[] }) {
  const { lang } = useI18n();
  const { openRedeem } = useUI();
  const [prices, setPrices] = useState<PriceItem[] | null>(null);
  useEffect(() => {
    let alive = true;
    getWalletBackend().getPrices(gameId).then((p) => { if (alive) setPrices(p); }, () => { /* 拿不到价格就不显示 */ });
    return () => { alive = false; };
  }, [gameId]);
  if (!prices?.length) return null;
  const tx = TEXT[lang] ?? TEXT.en;
  const label = ITEM_LABEL[lang] ?? ITEM_LABEL.en;
  // 每个道具取最低价；有分档价时显示“xx 起”
  const rows = SUN_ITEMS.filter((item) => !items || items.includes(item)).map((item: SunItem) => {
    const list = prices.filter((p) => p.item === item).map((p) => p.price);
    return list.length ? { item, min: Math.min(...list), tiered: new Set(list).size > 1 } : null;
  }).filter((r): r is { item: SunItem; min: number; tiered: boolean } => !!r);
  return (
    <div data-testid="sun-items" className="mt-4 rounded-2xl border border-[#f6c453]/30 bg-gradient-to-r from-[#2a1d12] via-[#201528] to-[#17131f] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-black text-[#f6c453]">☀️ {tx.title}</h2>
        <button onClick={openRedeem} className="rounded-full border border-[#f6c453]/60 px-3 py-1.5 text-[11px] font-black text-[#f6c453] hover:bg-[#f6c453]/10">🎁 {tx.redeem}</button>
      </div>
      <p className="mt-1 text-xs leading-5 text-[#aaa0bf]">{tx.sub}</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {rows.map((r) => (
          <div key={r.item} className="flex items-center gap-2 rounded-xl border border-[#3b2d60] bg-[#17131f]/80 px-3 py-2">
            <span className="text-xl" aria-hidden>{ITEM_ICON[r.item]}</span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-black text-white">{label[r.item]}</span>
              <span className="block text-[11px] font-bold text-[#f6c453]">☀️ {r.min.toLocaleString("en-IN")}{r.tiered ? ` ${tx.from}` : ""}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
