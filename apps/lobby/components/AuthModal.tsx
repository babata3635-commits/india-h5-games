"use client";
import Link from "next/link";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { backend } from "@/lib/backend";
import { WELCOME_BONUS, type AuthMethod } from "@/lib/store";
import { SERVER_WALLET } from "@/lib/server-wallet";
import { celebrate } from "@/components/CoinBurst";
import ServerAuthModal from "@/components/ServerAuthModal";
import type { AuthOpen } from "@/lib/ui";
import { SunText } from "@/components/SunMark";
import { useBackClose } from "@/lib/back-close";

/** 有 sun-api 时用真实的验证码 / Google 登录；没有时（仅本地开发）沿用浏览器本地账号。 */
export default function AuthModal({ open, onClose }: { open: AuthOpen; onClose: () => void }) {
  return SERVER_WALLET ? <ServerAuthModal open={open} onClose={onClose} /> : <LocalAuthModal onClose={onClose} />;
}

function LocalAuthModal({ onClose }: { onClose: () => void }) {
  useBackClose(true, onClose);
  const { t } = useI18n();
  const { toast } = useUI();
  const [tab, setTab] = useState<"phone" | "email">("phone");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(method: AuthMethod) {
    setError("");
    let contact = "";
    if (method === "phone") {
      const digits = phone.replace(/\D/g, "");
      if (!/^[6-9]\d{9}$/.test(digits)) { setError(t("invalidPhone")); return; }
      contact = `+91${digits}`;
    } else if (method === "email") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError(t("invalidEmail")); return; }
      contact = email.trim();
    }
    setBusy(true);
    try {
      const res = await backend.signIn(method, contact);
      if (res.isNew && !SERVER_WALLET) { celebrate(WELCOME_BONUS); toast(t("welcomeToast")); } else toast(t("welcomeBack"));
      onClose();
    } finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-[60] grid place-items-end bg-black/75 backdrop-blur-sm sm:place-items-center sm:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={t("login")}>
      <div className="relative w-full max-w-md overflow-hidden rounded-t-3xl border border-[#3d5c98] bg-gradient-to-b from-[#1a2a55] to-[#0f1a38] p-6 shadow-[0_0_60px_rgba(255,138,31,.25)] sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[#ffc93c]/15 blur-3xl" />
        <div className="pointer-events-none absolute -left-16 bottom-0 h-40 w-40 rounded-full bg-[#ff8a1f]/15 blur-3xl" />
        <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-white/15 text-xl font-black leading-none text-white shadow-lg active:scale-95">×</button>
        <div className="relative">
          <div className="k24-logo text-2xl font-black tracking-[-.04em]">SunQQ</div>
          <h2 className="mt-3 text-xl font-black text-white">{t("authTitle")}</h2>
          {/* 服务端钱包默认不发注册奖励（游客号可以无限刷），所以不显示"注册送 Sun" */}
          {!SERVER_WALLET && <p className="mt-1 text-sm font-bold text-[#ffc93c]"><SunText text={t("authSub")} /></p>}

          <div className="mt-5 grid grid-cols-2 rounded-xl bg-[#0c1530] p-1">
            {(["phone", "email"] as const).map((m) => (
              <button key={m} onClick={() => { setTab(m); setError(""); }} className={`rounded-lg py-2 text-sm font-black ${tab === m ? "bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] text-white" : "text-[#a8b5d6]"}`}>{t(m)}</button>
            ))}
          </div>

          <form className="mt-4" onSubmit={(e) => { e.preventDefault(); submit(tab); }}>
            {tab === "phone" ? (
              <div className="flex overflow-hidden rounded-xl border border-[#2f4a82] bg-[#0c1530] focus-within:border-[#ff8a1f]">
                <span className="grid place-items-center border-r border-[#2f4a82] px-3 text-sm font-black text-white">🇮🇳 +91</span>
                <input inputMode="numeric" autoFocus value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d\s]/g, "").slice(0, 12))} placeholder={t("phonePh")} className="w-full bg-transparent px-3 py-3 text-sm text-white outline-none placeholder:text-[#7183ad]" />
              </div>
            ) : (
              <input type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("emailPh")} className="w-full rounded-xl border border-[#2f4a82] bg-[#0c1530] px-4 py-3 text-sm text-white outline-none placeholder:text-[#7183ad] focus:border-[#ff8a1f]" />
            )}
            {error && <p className="mt-2 text-xs font-bold text-[#ff7a9a]">{error}</p>}
            <button disabled={busy} className="mt-4 w-full rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] py-3 text-sm font-black text-white shadow-[0_6px_24px_rgba(255,138,31,.35)] disabled:opacity-60">{t("continue")}</button>
          </form>

          <div className="my-4 flex items-center gap-3 text-[10px] font-bold uppercase tracking-widest text-[#7183ad]"><span className="h-px flex-1 bg-[#253a68]" />{t("or")}<span className="h-px flex-1 bg-[#253a68]" /></div>
          <button disabled={busy} onClick={() => submit("guest")} className="w-full rounded-xl border border-[#2f4a82] bg-[#14234a] py-3 text-sm font-black text-white hover:border-[#ffc93c] disabled:opacity-60">🎮 {t("guest")}</button>
          <p className="mt-4 text-center text-[10px] leading-relaxed text-[#7183ad]">{t("termsPre")}<Link href="/terms" onClick={onClose} className="font-bold text-[#a8b5d6] underline hover:text-white">{t("termsOfService")}</Link>{t("termsAnd")}<Link href="/privacy" onClick={onClose} className="font-bold text-[#a8b5d6] underline hover:text-white">{t("privacyPolicy")}</Link>{t("termsPost")}</p>
        </div>
      </div>
    </div>
  );
}
