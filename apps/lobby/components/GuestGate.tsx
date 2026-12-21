"use client";
// 游客试玩额度用完时盖在游戏上的提示：只能去注册/登录，或者回大厅换别的游戏。
// Sun 用完的情况还可以用 Key 兑换 Sun 接着玩。
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { GUEST_MAX_LEVELS, GUEST_SECONDS, type GateMode } from "@/lib/guest-gate";
import { useSignupBonus } from "@/lib/promo";

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

export default function GuestGate({ mode, onRedeem }: { mode: GateMode; onRedeem?: () => void }) {
  const { t } = useI18n();
  const { openAuth } = useUI();
  const signup = useSignupBonus();
  const text =
    mode === "levels" ? fill(t("gateLevels"), { n: GUEST_MAX_LEVELS })
    : mode === "sun" ? (signup > 0 ? fill(t("gateSun"), { n: signup.toLocaleString("en-IN") }) : t("gateSunPlain"))
    : fill(t("gateTime"), { m: Math.round(GUEST_SECONDS / 60) });
  return (
    <div className="absolute inset-0 z-30 grid place-items-center bg-[#0a070f]/90 p-5 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="k24-gate-title" data-testid="guest-gate" data-mode={mode}>
      <div className="w-full max-w-xs rounded-3xl border border-[#f6c453]/50 bg-gradient-to-b from-[#2a1840] to-[#17131f] p-6 text-center shadow-[0_10px_40px_rgba(231,85,167,.25)]">
        <div className="text-5xl">{mode === "levels" ? "🏆" : mode === "sun" ? "🎁" : "⏳"}</div>
        <h2 id="k24-gate-title" className="mt-3 text-lg font-black text-white">{t("gateTitle")}</h2>
        <p className="mt-2 text-sm leading-6 text-[#ddd5eb]">{text}</p>
        <button onClick={() => openAuth({ mode: "login" })} className="mt-5 w-full rounded-xl bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-5 py-3 text-sm font-black text-white shadow-[0_6px_24px_rgba(231,85,167,.35)]" data-testid="guest-gate-signup">
          {t("signUpNow")}
        </button>
        {mode === "sun" && onRedeem && (
          <button onClick={onRedeem} className="mt-3 w-full rounded-xl border border-[#f6c453]/40 px-5 py-2.5 text-xs font-black text-[#f6c453]" data-testid="guest-gate-redeem">
            {t("gateHaveKey")}
          </button>
        )}
        <Link href="/" className="mt-3 block text-xs font-bold text-[#aaa0bf] hover:text-white">{t("gateMore")}</Link>
      </div>
    </div>
  );
}
