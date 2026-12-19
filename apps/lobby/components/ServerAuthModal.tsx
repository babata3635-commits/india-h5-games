"use client";
// 注册 / 登录（sun-api）：手机号或邮箱验证码，可选 Google。
// 游客打开它登录时，服务端会把游客账号升级成注册账号（余额不变），或把游客余额并入已有账号。
// mode=bind：已登录账号绑定 / 更换手机号、邮箱、Google。
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useI18n } from "@/lib/i18n";
import { useUI, type AuthOpen } from "@/lib/ui";
import { authMethods, googleSignIn, sendOtp, verifyOtp, type ApiFail, type AuthMethods, type OtpChannel, type SignIn } from "@/lib/account";
import { celebrate } from "@/components/CoinBurst";
import { SunMark } from "@/components/SunMark";

type GoogleId = {
  accounts: { id: {
    initialize(o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string; context?: string }): void;
    renderButton(el: HTMLElement, o: Record<string, unknown>): void;
  } };
};

function loadGoogle(): Promise<GoogleId | null> {
  const w = window as unknown as { google?: GoogleId };
  if (w.google?.accounts?.id) return Promise.resolve(w.google);
  return new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve(w.google ?? null);
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
}

const fmt = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

export default function ServerAuthModal({ open, onClose }: { open: AuthOpen; onClose: () => void }) {
  const { t } = useI18n();
  const { toast } = useUI();
  const bind = open.mode === "bind";
  const [methods, setMethods] = useState<AuthMethods | null | undefined>(undefined);
  const [channel, setChannel] = useState<OtpChannel>(open.channel === "email" ? "email" : "phone");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<"enter" | "code">("enter");
  const [otp, setOtp] = useState<{ id: string; target: string; devCode?: string } | null>(null);
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const googleBox = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => { void authMethods().then((m) => {
    setMethods(m);
    if (m && !m.phone && m.email) setChannel("email");
  }); }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  useEffect(() => {
    const clientId = methods?.googleClientId;
    if (!clientId || step !== "enter" || !googleBox.current) return;
    let cancelled = false;
    void loadGoogle().then((g) => {
      if (!g || cancelled || !googleBox.current) return;
      g.accounts.id.initialize({ client_id: clientId, ux_mode: "popup", context: "signin", callback: (r) => void finish(googleSignIn(r.credential)) });
      g.accounts.id.renderButton(googleBox.current, { theme: "filled_black", shape: "pill", size: "large", text: "continue_with", width: Math.min(googleBox.current.offsetWidth || 320, 400) });
    });
    return () => { cancelled = true; };
  }, [methods, step]);

  function errorText(f: ApiFail): string {
    switch (f.code) {
      case "OTP_INVALID": return f.attemptsLeft !== undefined ? fmt(t("codeWrong"), { n: f.attemptsLeft }) : t("codeExpired");
      case "OTP_EXPIRED": return t("codeExpired");
      case "RATE_LIMITED": return f.retryAfter && f.retryAfter < 120 ? fmt(t("resendIn"), { s: f.retryAfter }) : t("tooMany");
      case "NETWORK": return t("netError");
      case "OTP_UNAVAILABLE": case "GOOGLE_UNAVAILABLE": return t("loginUnavailable");
      case "IDENTITY_TAKEN": return t("identityTaken");
      case "BAD_REQUEST": return channel === "phone" ? t("invalidPhone") : t("invalidEmail");
      default: return f.message || t("netError");
    }
  }

  async function finish(p: Promise<SignIn | ApiFail>) {
    setBusy(true);
    setError("");
    const r = await p;
    setBusy(false);
    if (!r.ok) {
      setError(errorText(r));
      if (r.code === "OTP_EXPIRED") { setCode(""); }
      else if (r.code === "OTP_INVALID") { setCode(""); codeRef.current?.focus(); }
      return;
    }
    if (r.linked) toast(t("authLinked"));
    else if (r.merged > 0) { celebrate(r.merged); toast(fmt(t("authMerged"), { n: r.merged.toLocaleString("en-IN") })); }
    else if (r.upgraded) toast(t("authUpgraded"));
    else if (r.isNew) toast(t("authCreated"));
    else toast(t("welcomeBack"));
    onClose();
  }

  async function send(e?: FormEvent) {
    e?.preventDefault();
    setError("");
    let target = "";
    if (channel === "phone") {
      const digits = phone.replace(/\D/g, "");
      if (!/^[6-9]\d{9}$/.test(digits)) { setError(t("invalidPhone")); return; }
      target = `+91${digits}`;
    } else {
      const v = email.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { setError(t("invalidEmail")); return; }
      target = v;
    }
    setBusy(true);
    const r = await sendOtp(channel, target);
    setBusy(false);
    if (!r.ok) {
      setError(errorText(r));
      if (r.code === "RATE_LIMITED" && r.retryAfter && r.retryAfter < 120) setCooldown(r.retryAfter);
      return;
    }
    setOtp({ id: r.data.otpId, target: channel === "phone" ? `+91 ${target.slice(3, 8)} ${target.slice(8)}` : target, devCode: r.data.devCode });
    setCode("");
    setCooldown(r.data.resendAfter);
    setStep("code");
    window.setTimeout(() => codeRef.current?.focus(), 50);
  }

  function onCode(v: string) {
    const d = v.replace(/\D/g, "").slice(0, 6);
    setCode(d);
    setError("");
    if (d.length === 6 && otp && !busy) void finish(verifyOtp(otp.id, d));
  }

  const otpReady = methods && (methods.phone || methods.email);
  const tabs = (["phone", "email"] as const).filter((m) => !methods || methods[m]);
  const primaryBtn = "mt-4 w-full rounded-xl bg-gradient-to-r from-[#f6c453] to-[#e755a7] py-3 text-sm font-black text-white shadow-[0_6px_24px_rgba(231,85,167,.35)] disabled:opacity-60";

  return (
    <div className="fixed inset-0 z-[60] grid place-items-end bg-black/75 backdrop-blur-sm sm:place-items-center sm:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={bind ? t("bindTitle") : t("authTitle")}>
      <div className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[#4a3770] bg-gradient-to-b from-[#1f1730] to-[#120d19] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_0_60px_rgba(231,85,167,.25)] sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[#f6c453]/15 blur-3xl" />
        <div className="pointer-events-none absolute -left-16 bottom-0 h-40 w-40 rounded-full bg-[#e755a7]/15 blur-3xl" />
        <button onClick={onClose} aria-label="Close" className="absolute right-4 top-3 z-10 text-2xl text-[#756b88] hover:text-white">×</button>
        <div className="relative">
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[#3b2d60] sm:hidden" />
          <div className="k24-logo text-2xl font-black tracking-[-.04em]">KHELO24</div>
          <h2 className="mt-3 text-xl font-black text-white">{bind ? t("bindTitle") : t("authTitle")}</h2>
          {!bind && <p className="mt-1 text-sm font-bold text-[#f6c453]"><SunMark /> {t("authSubServer")}</p>}

          {methods === undefined && <div className="mt-6 h-28 animate-pulse rounded-2xl bg-[#17131f]" />}
          {methods !== undefined && !otpReady && !methods?.googleClientId && (
            <p className="mt-6 rounded-xl border border-[#3b2d60] bg-[#0f0b15] p-4 text-sm text-[#aaa0bf]">{methods === null ? t("netError") : t("loginUnavailable")}</p>
          )}

          {step === "enter" && otpReady && open.channel !== "google" && (
            <>
              {tabs.length > 1 && (
                <div className="mt-5 grid grid-cols-2 rounded-xl bg-[#0f0b15] p-1" role="tablist">
                  {tabs.map((m) => (
                    <button key={m} role="tab" aria-selected={channel === m} onClick={() => { setChannel(m); setError(""); }} className={`rounded-lg py-2 text-sm font-black transition ${channel === m ? "bg-gradient-to-r from-[#f6c453] to-[#e755a7] text-white" : "text-[#aaa0bf]"}`}>{m === "phone" ? "📱 " : "✉️ "}{t(m)}</button>
                  ))}
                </div>
              )}
              <form className="mt-4" onSubmit={send}>
                {channel === "phone" ? (
                  <div className="flex overflow-hidden rounded-xl border border-[#3b2d60] bg-[#0f0b15] focus-within:border-[#e755a7]">
                    <span className="grid place-items-center border-r border-[#3b2d60] px-3 text-sm font-black text-white">🇮🇳 +91</span>
                    <input name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" autoFocus value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d\s]/g, "").slice(0, 12))} placeholder={t("phonePh")} className="w-full bg-transparent px-3 py-3 text-base text-white outline-none placeholder:text-[#756b88]" />
                  </div>
                ) : (
                  <input name="email" type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("emailPh")} className="w-full rounded-xl border border-[#3b2d60] bg-[#0f0b15] px-4 py-3 text-base text-white outline-none placeholder:text-[#756b88] focus:border-[#e755a7]" />
                )}
                {error && <p role="alert" className="mt-2 text-xs font-bold text-[#ff7a9a]">{error}</p>}
                <button disabled={busy || cooldown > 0} className={primaryBtn}>{busy ? "…" : cooldown > 0 ? fmt(t("resendIn"), { s: cooldown }) : t("sendCode")}</button>
              </form>
            </>
          )}

          {step === "code" && otp && (
            <div className="mt-5">
              <p className="text-sm text-[#aaa0bf]">{t("otpSentTo")} <span className="font-black text-white">{otp.target}</span> <button onClick={() => { setStep("enter"); setError(""); }} className="ml-1 text-xs font-black text-[#ff6ec7]">{t("changeContact")}</button></p>
              {otp.devCode && (
                <button type="button" onClick={() => onCode(otp.devCode!)} className="mt-3 w-full rounded-lg border border-dashed border-[#f6c453]/60 bg-[#3a2408]/40 px-3 py-2 text-left text-xs font-bold text-[#f6c453]">🧪 {t("testModeCode")} <span className="font-mono text-sm tracking-[.3em] text-white">{otp.devCode}</span></button>
              )}
              <label className="relative mt-4 block" onClick={() => codeRef.current?.focus()}>
                <span className="sr-only">{t("otpSentTo")}</span>
                <input ref={codeRef} data-testid="otp-input" value={code} onChange={(e) => onCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="absolute inset-0 h-full w-full opacity-0" aria-invalid={!!error} />
                <span className="grid grid-cols-6 gap-2" aria-hidden>
                  {Array.from({ length: 6 }, (_, i) => (
                    <span key={i} className={`grid h-14 place-items-center rounded-xl border-2 bg-[#0f0b15] text-2xl font-black text-white transition ${error ? "border-[#ff7a9a]" : i === code.length ? "border-[#e755a7] shadow-[0_0_14px_rgba(231,85,167,.45)]" : code[i] ? "border-[#f6c453]/70" : "border-[#3b2d60]"}`}>{code[i] ?? ""}</span>
                  ))}
                </span>
              </label>
              {error && <p role="alert" className="mt-2 text-xs font-bold text-[#ff7a9a]">{error}</p>}
              <button disabled={busy || code.length !== 6} onClick={() => void finish(verifyOtp(otp.id, code))} className={primaryBtn}>{busy ? "…" : t("verify")}</button>
              <button disabled={busy || cooldown > 0} onClick={() => void send()} className="mt-3 w-full text-center text-xs font-black text-[#aaa0bf] disabled:opacity-60">{cooldown > 0 ? fmt(t("resendIn"), { s: cooldown }) : `↻ ${t("resend")}`}</button>
            </div>
          )}

          {step === "enter" && methods?.googleClientId && (open.channel === "google" || !bind || !open.channel) && (
            <>
              {otpReady && open.channel !== "google" && <div className="my-4 flex items-center gap-3 text-[10px] font-bold uppercase tracking-widest text-[#756b88]"><span className="h-px flex-1 bg-[#29233a]" />{t("or")}<span className="h-px flex-1 bg-[#29233a]" /></div>}
              <div ref={googleBox} className="flex min-h-11 w-full justify-center" aria-label={t("googleContinue")} />
            </>
          )}

          <p className="mt-5 text-center text-[11px] leading-5 text-[#756b88]">
            {t("termsPre")}<Link href="/terms" onClick={onClose} className="font-bold text-[#aaa0bf] underline">{t("termsOfService")}</Link>{t("termsAnd")}<Link href="/privacy" onClick={onClose} className="font-bold text-[#aaa0bf] underline">{t("privacyPolicy")}</Link>{t("termsPost")}
          </p>
        </div>
      </div>
    </div>
  );
}
