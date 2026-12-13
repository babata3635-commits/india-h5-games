"use client";
import Link from "next/link";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { redeemKey } from "@/lib/store";
import { celebrate } from "@/components/CoinBurst";

export default function RedeemModal({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function submit() {
    if (!key.trim()) return;
    const res = redeemKey(key);
    if (!res.ok || !res.amount) { setMsg({ ok: false, text: res.reason || "Invalid key." }); return; }
    celebrate(res.amount);
    setKey("");
    setMsg({ ok: true, text: `+☀ ${res.amount.toLocaleString("en-IN")} — ${t("redeemOk")}` });
  }

  return (
    <div className="fixed inset-0 z-[60] grid place-items-end bg-black/75 backdrop-blur-sm sm:place-items-center sm:p-4" onClick={onClose}>
      <div className="relative w-full max-w-md rounded-t-3xl border border-[#4a3770] bg-gradient-to-b from-[#241634] to-[#120d19] p-6 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} aria-label="Close" className="absolute right-4 top-3 text-2xl text-[#756b88] hover:text-white">×</button>
        <div className="text-4xl">🎁</div>
        <h2 className="mt-2 text-xl font-black text-white">{t("redeemTitle")}</h2>
        <p className="mt-1 text-xs font-bold text-[#f6c453]">{t("redeemHint")}</p>
        <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <input autoFocus value={key} maxLength={10} onChange={(e) => setKey(e.target.value.toUpperCase())} placeholder="KH100-XXXX" className="w-full rounded-xl border border-[#3b2d60] bg-[#0f0b15] px-4 py-3 font-mono text-sm tracking-widest text-white outline-none placeholder:text-[#756b88] focus:border-[#e755a7]" />
          <button className="shrink-0 rounded-xl bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-5 text-sm font-black text-white">{t("redeemBtn")}</button>
        </form>
        {msg && <p className={`mt-3 text-xs font-bold ${msg.ok ? "text-[#7ee2a8]" : "text-[#ff7a9a]"}`}>{msg.text}</p>}
        <Link href="/recharge#redeem" onClick={onClose} className="mt-5 block text-center text-xs font-bold text-[#aaa0bf] hover:text-white">{t("openRechargeCenter")}</Link>
      </div>
    </div>
  );
}
