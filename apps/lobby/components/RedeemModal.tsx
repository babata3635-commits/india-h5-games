"use client";
import Link from "next/link";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { redeemKeyAsync } from "@/lib/store";
import { PAY_ENABLED } from "@/lib/pay-flag";
import { SERVER_WALLET } from "@/lib/server-wallet";
import { KEY_PLACEHOLDER, redeemErrorText } from "@/lib/redeem-text";
import { celebrate } from "@/components/CoinBurst";
import { ITEM_LABEL } from "@/components/SpendConfirmModal";
import type { SpendPrompt } from "@khelo/sun-sdk";
import { SafeInput } from "@/components/SafeInput";
import { SunText } from "@/components/SunMark";
import { useBackClose } from "@/lib/back-close";

const NEED: Record<string, (item: string, price: string, balance: string) => string> = {
  en: (item, price, balance) => `You need ☀ ${price} for ${item}. Your balance is ☀ ${balance}. Redeem a Game Key to continue.`,
  hi: (item, price, balance) => `${item} के लिए ☀ ${price} चाहिए। आपका बैलेंस ☀ ${balance} है। जारी रखने के लिए Game Key रिडीम करें।`,
  hl: (item, price, balance) => `${item} ke liye ☀ ${price} chahiye. Tumhara balance ☀ ${balance} hai. Jaari rakhne ke liye Game Key redeem karo.`,
};

// need 有值：玩家在游戏里花 Sun 时余额不足，被引导到这里。onClose(true) 表示兑换成功过。
export default function RedeemModal({ onClose, need }: { onClose: (redeemed: boolean) => void; need?: SpendPrompt }) {
  const { t, lang } = useI18n();
  const [redeemed, setRedeemed] = useState(false);
  const close = () => onClose(redeemed);
  useBackClose(true, close);
  const [key, setKey] = useState("");
  const [round, setRound] = useState(0); // 兑换成功后 +1，让输入框重新挂载清空
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [busy, setBusy] = useState(false);
  async function submit() {
    if (!key.trim() || busy) return;
    setBusy(true);
    const res = await redeemKeyAsync(key.trim().toUpperCase());
    setBusy(false);
    if (!res.ok || !res.amount) { setMsg({ ok: false, text: redeemErrorText(lang, res.code) }); return; }
    celebrate(res.amount + (res.vipBonus ?? 0));
    setRedeemed(true);
    setKey("");
    setRound((n) => n + 1);
    setMsg({ ok: true, text: `+☀ ${res.amount.toLocaleString("en-IN")}${res.vipBonus ? ` + ☀ ${res.vipBonus.toLocaleString("en-IN")} ${t("vipRedeemBonus")}` : ""} — ${t("redeemOk")}` });
  }

  return (
    <div className="fixed inset-0 z-[60] grid place-items-end bg-black/75 backdrop-blur-sm sm:place-items-center sm:p-4" onClick={close}>
      <div data-testid="redeem-modal" className="relative w-full max-w-md rounded-t-3xl border border-[#3d5c98] bg-gradient-to-b from-[#1c2c58] to-[#0f1a38] p-6 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <button onClick={close} aria-label="Close" data-testid="redeem-close" className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-white/15 text-xl font-black leading-none text-white shadow-lg active:scale-95">×</button>
        <div className="text-4xl">🎁</div>
        <h2 className="mt-2 text-xl font-black text-white">{t("redeemTitle")}</h2>
        {need && <p data-testid="redeem-need" className="mt-3 rounded-xl border border-[#ffc93c]/40 bg-[#ffc93c]/10 p-3 text-xs font-bold leading-5 text-[#ffc93c]"><SunText text={(NEED[lang] ?? NEED.en)((ITEM_LABEL[lang] ?? ITEM_LABEL.en)[need.item], need.price.toLocaleString("en-IN"), need.balance.toLocaleString("en-IN"))} /></p>}
        <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <SafeInput key={round} autoFocus data-testid="redeem-input" autoCapitalize="characters" autoComplete="off" spellCheck={false} onText={setKey} placeholder={SERVER_WALLET ? KEY_PLACEHOLDER.server : KEY_PLACEHOLDER.local} className="w-full rounded-xl border border-[#2f4a82] bg-[#0c1530] px-4 py-3 font-mono text-sm uppercase tracking-widest text-white outline-none placeholder:text-[#7183ad] focus:border-[#ff8a1f]" />
          <button data-testid="redeem-submit" disabled={busy} className="shrink-0 disabled:opacity-60 rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-5 text-sm font-black text-white">{t("redeemBtn")}</button>
        </form>
        {msg && <p data-testid={msg.ok ? "redeem-ok" : "redeem-error"} className={`mt-3 text-xs font-bold ${msg.ok ? "text-[#7ee2a8]" : "text-[#ff7a9a]"}`}><SunText text={msg.text} /></p>}
        <p data-testid="redeem-sun-note" className="mt-4 text-[11px] leading-4 text-[#a8b5d6]">{t("sunNote")}</p>
        {PAY_ENABLED && <Link href="/recharge#redeem" onClick={close} className="mt-5 block text-center text-xs font-bold text-[#a8b5d6] hover:text-white">{t("openRechargeCenter")}</Link>}
      </div>
    </div>
  );
}
