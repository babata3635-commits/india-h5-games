"use client";
// 游客玩到一定程度时盖在游戏上的注册提示：一键注册，或者继续以游客身份玩（见 lib/guest-gate.ts）。
// Sun 用完的情况还可以用 Key 兑换 Sun。
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import type { GateReason } from "@/lib/guest-gate";
import { useSignupBonus } from "@/lib/promo";
import { useBackClose } from "@/lib/back-close";

export default function GuestGate({ mode, onSkip, onRedeem }: { mode: GateReason; onSkip: () => void; onRedeem?: () => void }) {
  const { t } = useI18n();
  const { openAuth } = useUI();
  const signup = useSignupBonus();
  useBackClose(true, onSkip);
  return (
    <div className="absolute inset-0 z-30 grid place-items-center overflow-y-auto bg-[#0a070f]/90 p-5 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="k24-gate-title" data-testid="guest-gate" data-mode={mode}>
      <div className="w-full max-w-xs rounded-3xl border border-[#ffc93c]/50 bg-gradient-to-b from-[#1d2f60] to-[#14234a] p-6 text-center shadow-[0_10px_40px_rgba(255,138,31,.25)]">
        <div className="text-5xl">{mode === "sun" || mode === "items" ? "🎁" : "🏆"}</div>
        <h2 id="k24-gate-title" className="mt-3 text-lg font-black text-white">{t(mode === "sun" ? "gateSunTitle" : mode === "items" ? "gateItemsTitle" : "gateTitle")}</h2>
        <p className="mt-2 text-sm leading-6 text-[#dbe3f4]">{t("gateText")}</p>
        {signup > 0 && <p className="mt-2 text-sm font-black text-[#ffc93c]">{t("gateBonus").replace("{n}", signup.toLocaleString("en-IN"))}</p>}
        <button onClick={() => openAuth({ mode: "login", quick: true })} className="mt-5 w-full rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-5 py-3 text-sm font-black text-white shadow-[0_6px_24px_rgba(255,138,31,.35)]" data-testid="guest-gate-quick">
          ⚡ {t("gateQuick")}
        </button>
        <button onClick={onSkip} className="mt-3 w-full rounded-xl border border-white/25 px-5 py-2.5 text-sm font-black text-white" data-testid="guest-gate-skip">
          {t("gateSkip")}
        </button>
        {mode === "sun" && onRedeem && (
          <button onClick={onRedeem} className="mt-3 w-full rounded-xl border border-[#ffc93c]/40 px-5 py-2.5 text-xs font-black text-[#ffc93c]" data-testid="guest-gate-redeem">
            {t("gateHaveKey")}
          </button>
        )}
        <button onClick={() => openAuth({ mode: "login" })} className="mt-3 text-xs font-bold text-[#a8b5d6] underline hover:text-white" data-testid="guest-gate-signup">{t("gateLogin")}</button>
        <p className="mt-3 text-[10px] leading-4 text-[#7183ad]">{t("termsPre")}<Link href="/terms" target="_blank" className="underline">{t("termsOfService")}</Link>{t("termsAnd")}<Link href="/privacy" target="_blank" className="underline">{t("privacyPolicy")}</Link>{t("termsPost")}</p>
      </div>
    </div>
  );
}
