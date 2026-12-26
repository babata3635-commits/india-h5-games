"use client";
// 注册 / 登录（sun-api）：随机 ID + 密码（不依赖服务商），手机号（短信 / WhatsApp）或邮箱验证码，可选 Google。
// 游客打开它登录时，服务端会把游客账号升级成注册账号（余额不变），或把游客余额并入已有账号。
// mode=bind：已登录账号绑定 / 更换手机号、邮箱、Google，或加一个 ID + 密码登录方式。
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useI18n } from "@/lib/i18n";
import { useUI, type AuthOpen } from "@/lib/ui";
import { authMethods, googleSignIn, passwordLogin, passwordRegister, sendOtp, verifyOtp, type ApiFail, type AuthMethods, type OtpChannel, type SignIn } from "@/lib/account";
import { celebrate } from "@/components/CoinBurst";
import { cleanLogin, cleanUsername, passwordOk, usernameProblem } from "@/lib/auth-rules";
import { SafeInput } from "@/components/SafeInput";
import { SunMark } from "@/components/SunMark";
import { useBackClose } from "@/lib/back-close";
import { lastAccount } from "@/lib/last-account";
import { autoPassword, rememberAutoPassword } from "@/lib/auto-password";
import { useSignupBonus } from "@/lib/promo";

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

type Channel = OtpChannel | "password";
type Via = "sms" | "whatsapp";
const formatId = (id: string) => `${id.slice(0, 4)} ${id.slice(4)}`;
const inputCls = "w-full rounded-xl border border-[#2f4a82] bg-[#0c1530] px-4 py-3 text-base text-white outline-none placeholder:text-[#7183ad] focus:border-[#ff8a1f]";

/** 手机键盘弹出时窗口很矮，出错提示可能在下面看不到：一出现就滚进来 */
const reveal = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

function PasswordInput({ onText, placeholder, autoComplete, name, autoFocus, initial, t }: { onText: (v: string) => void; placeholder: string; autoComplete: string; name: string; autoFocus?: boolean; initial?: string; t: (k: "showPw" | "hidePw") => string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="flex overflow-hidden rounded-xl border border-[#2f4a82] bg-[#0c1530] focus-within:border-[#ff8a1f]">
      <SafeInput name={name} initial={initial} type={show ? "text" : "password"} autoComplete={autoComplete} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus={autoFocus} onText={onText} placeholder={placeholder} className="w-full bg-transparent px-4 py-3 text-base text-white outline-none placeholder:text-[#7183ad]" />
      <button type="button" onClick={() => setShow((v) => !v)} className="px-3 text-xs font-black text-[#a8b5d6] hover:text-white">{show ? t("hidePw") : t("showPw")}</button>
    </div>
  );
}

/** 一键注册用的随机密码：8 位小写字母和数字，去掉容易看错的 0 o 1 l i */
function randomPassword(): string {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint32Array(8)), (n) => abc[n % abc.length]).join("");
}

const fmt = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

export default function ServerAuthModal({ open, onClose }: { open: AuthOpen; onClose: () => void }) {
  const { t } = useI18n();
  const { toast } = useUI();
  const bind = open.mode === "bind";
  // 注册奖励（后台「运营设置」里的数额）：直接写在弹窗里，不用点开任务大厅才知道
  const signupBonus = useSignupBonus();
  const [methods, setMethods] = useState<AuthMethods | null | undefined>(undefined);
  // 这台设备上次登录过的号：先让玩家登录回去，不要一键新建（登出后点"注册"会误建新号，见 lib/last-account.ts）
  const [last] = useState(() => (bind ? null : lastAccount()));
  const quick = !!open.quick && !bind && !last;
  const [channel, setChannel] = useState<Channel>(quick || last ? "password" : open.channel === "email" ? "email" : open.channel === "password" ? "password" : "phone");
  const [pwMode, setPwMode] = useState<"login" | "create">(last ? "login" : "create");
  const [loginId, setLoginId] = useState(last ? formatId(last.loginId) : "");
  const [username, setUsername] = useState("");
  // 上次是一键注册的号、这台设备还记着自动密码：登录页直接填好（见 lib/auto-password.ts）
  const [savedPw] = useState(() => (last ? autoPassword(last.loginId)?.password ?? "" : ""));
  const [password, setPassword] = useState(savedPw);
  const [created, setCreated] = useState<{ id: string; username: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [via, setVia] = useState<Via>("sms");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<"enter" | "code">("enter");
  const [otp, setOtp] = useState<{ id: string; target: string; devCode?: string } | null>(null);
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const googleBox = useRef<HTMLDivElement>(null);
  // 这台设备用用户名建号满了（服务端 SIGNUP_LIMIT）：有邮箱注册就切过去，谷歌按钮一直在下面
  const [limited, setLimited] = useState(false);
  useEffect(() => {
    if (!limited || !methods) return;
    if (methods.email) setChannel("email");
    else if (!methods.googleClientId) { setPwMode("login"); setError(t("signupLimitNoAlt")); }
  }, [limited, methods]);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => { void authMethods().then((m) => {
    setMethods(m);
    if (!m || open.channel || quick) return;
    if (last && m.password) { setChannel("password"); return; }
    // 默认：有手机 / 邮箱验证码就用它，否则用 ID + 密码（不依赖服务商，总是可用）
    if (m.phone || m.whatsapp) setChannel("phone");
    else if (m.email) setChannel("email");
    else if (m.password) setChannel("password");
  }); }, []);

  // 一键注册：打开就建号；失败（例如没网、注册太频繁）退回普通注册表单并显示原因
  const quickSent = useRef(false);
  useEffect(() => {
    if (!quick || quickSent.current) return;
    quickSent.current = true;
    const pw = randomPassword();
    void finish(passwordRegister(pw), pw, true);
  }, [quick]);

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
      case "IDENTITY_TAKEN": return channel === "password" ? t("idAlreadySet") : t("identityTaken");
      case "PASSWORD_WRONG": return t("pwWrong");
      case "USERNAME_TAKEN": return t("usernameTaken");
      case "SIGNUP_LIMIT": return t("signupLimit");
      case "BAD_REQUEST":
        if (channel === "password") {
          if (f.message?.includes("player id")) return t("usernameLikeId");
          if (f.message?.startsWith("username")) return t("usernameRule");
          if (f.message?.startsWith("enter")) return t("idInvalid");
          return t("pwLength");
        }
        return channel === "phone" ? t("invalidPhone") : t("invalidEmail");
      default: return f.message || t("netError");
    }
  }

  async function finish(p: Promise<SignIn | ApiFail>, pw = password, auto = false) {
    setBusy(true);
    setError("");
    const r = await p;
    setBusy(false);
    if (!r.ok) {
      setError(errorText(r));
      if (r.code === "SIGNUP_LIMIT") setLimited(true);
      if (r.code === "OTP_EXPIRED") { setCode(""); }
      else if (r.code === "OTP_INVALID") { setCode(""); codeRef.current?.focus(); }
      return;
    }
    if (r.loginId && channel === "password") {
      // 新建了 ID：先让玩家记下 ID 再关窗口
      setCreated({ id: r.loginId, username: cleanUsername(username), password: pw });
      // 自动生成的密码只显示这一次：本机记下，退出前再提醒、登录页自动填（玩家自己设的密码不记）
      if (auto) rememberAutoPassword(r.loginId, pw);
      if (r.merged > 0) celebrate(r.merged);
      toast(r.linked ? t("authLinked") : r.upgraded ? t("authUpgraded") : t("authCreated"));
      return;
    }
    if (r.linked) toast(t("authLinked"));
    else if (r.merged > 0) { celebrate(r.merged); toast(fmt(t("authMerged"), { n: r.merged.toLocaleString("en-IN") })); }
    else if (r.upgraded) toast(t("authUpgraded"));
    else if (r.isNew) toast(t("authCreated"));
    else toast(t("welcomeBack"));
    onClose();
  }

  function submitPassword(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (pwMode === "login") {
      const login = cleanLogin(loginId);
      if (!login) { setError(t("idInvalid")); return; }
      if (!password) { setError(t("pwWrong")); return; }
      void finish(passwordLogin(login, password));
      return;
    }
    const name = cleanUsername(username);
    const problem = usernameProblem(name);
    if (problem) { setError(t(problem)); return; }
    if (!passwordOk(password)) { setError(t("pwLength")); return; }
    void finish(passwordRegister(password, name));
  }

  async function copyId() {
    if (!created) return;
    try { await navigator.clipboard.writeText(`SunQQ\n${t("loginIdLabel")}: ${created.id}\n${t("passwordLabel")}: ${created.password}`); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  }

  async function send(e?: FormEvent, how: Via = via) {
    e?.preventDefault();
    setVia(how);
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
    const r = await sendOtp(channel as OtpChannel, target, how);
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

  const phoneReady = !!methods && (methods.phone || !!methods.whatsapp);
  const otpReady = !!methods && (phoneReady || methods.email);
  const formReady = otpReady || !!methods?.password;
  // 绑定时：加 ID 单独一页；绑手机 / 邮箱时不显示 ID 页
  const tabs = (["password", "phone", "email"] as const)
    .filter((m) => methods && (m === "password" ? !!methods.password : m === "phone" ? phoneReady : methods.email))
    .filter((m) => !bind || (open.channel === "password" ? m === "password" : m !== "password"));
  // 正在一键建号时不能关：关了就看不到自动生成的密码了
  const quickBusy = quick && !created && !error;
  useBackClose(true, () => (created || quickBusy ? false : onClose()));
  const primaryBtn = "mt-4 w-full rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] py-3 text-sm font-black text-white shadow-[0_6px_24px_rgba(255,138,31,.35)] disabled:opacity-60";

  return (
    <div className="fixed inset-0 z-[60] grid place-items-end bg-black/75 backdrop-blur-sm sm:place-items-center sm:p-4" onClick={created || quickBusy ? undefined : onClose} role="dialog" aria-modal="true" aria-label={bind ? t("bindTitle") : t("authTitle")}>
      <div className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[#3d5c98] bg-gradient-to-b from-[#1a2a55] to-[#0f1a38] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_0_60px_rgba(255,138,31,.25)] sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[#ffc93c]/15 blur-3xl" />
        <div className="pointer-events-none absolute -left-16 bottom-0 h-40 w-40 rounded-full bg-[#ff8a1f]/15 blur-3xl" />
        <button onClick={onClose} disabled={quickBusy} aria-label="Close" className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-white/15 text-xl font-black leading-none text-white shadow-lg active:scale-95">×</button>
        <div className="relative">
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[#2f4a82] sm:hidden" />
          <div className="k24-logo text-2xl font-black tracking-[-.04em]">SunQQ</div>
          <h2 className="mt-3 text-xl font-black text-white">{bind ? t("bindTitle") : t("authTitle")}</h2>
          {!bind && !created && !last && signupBonus > 0 && (
            <p data-testid="signup-bonus" className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#ffc93c]/50 bg-[#3a2408]/50 px-3 py-1 text-sm font-black text-[#ffd75e]">🎁 {t("gateBonus").replace("{n}", signupBonus.toLocaleString("en-IN"))}</p>
          )}
          {!bind && <p className="mt-1 text-sm font-bold text-[#ffc93c]"><SunMark /> {t("authSubServer")}</p>}

          {(methods === undefined || quickBusy) && <div className="mt-6 h-28 animate-pulse rounded-2xl bg-[#14234a]" />}
          {methods !== undefined && !formReady && !methods?.googleClientId && (
            <p className="mt-6 rounded-xl border border-[#2f4a82] bg-[#0c1530] p-4 text-sm text-[#a8b5d6]">{methods === null ? t("netError") : t("loginUnavailable")}</p>
          )}

          {created && (
            <div className="mt-5" data-testid="id-created">
              <p className="text-sm font-black text-white">🎉 {t("idCreatedTitle")}</p>
              <div className="mt-3 rounded-2xl border border-[#ffc93c]/50 bg-[#3a2408]/30 p-4 text-center">
                {created.username && <div className="mb-3 text-lg font-black text-white" data-testid="created-username">@{created.username}</div>}
                <div className="text-[11px] font-bold uppercase tracking-widest text-[#a8b5d6]">{t("loginIdLabel")}</div>
                <div data-testid="created-id" className="mt-1 font-mono text-3xl font-black tracking-[.2em] text-white">{formatId(created.id)}</div>
                <div className="mt-3 text-sm text-[#a8b5d6]">{t("passwordLabel")}: <span className="break-all font-mono font-black text-white" data-testid="created-password">{created.password}</span></div>
                <button type="button" onClick={() => void copyId()} className="mt-3 rounded-full border border-[#ffc93c]/60 px-4 py-1.5 text-xs font-black text-[#ffc93c]">{copied ? `✓ ${t("copied")}` : t("copy")}</button>
              </div>
              <p className="mt-3 rounded-xl bg-[#2a1220] p-3 text-xs font-bold leading-5 text-[#ffb3c7]">⚠️ {t("idCreatedWarn")}</p>
              <button onClick={onClose} className={primaryBtn}>{t("savedIt")}</button>
            </div>
          )}

          {!created && !quickBusy && step === "enter" && formReady && open.channel !== "google" && (
            <>
              {tabs.length > 1 && (
                <div className={`mt-5 grid rounded-xl bg-[#0c1530] p-1 ${tabs.length === 3 ? "grid-cols-3" : "grid-cols-2"}`} role="tablist">
                  {tabs.map((m) => (
                    <button key={m} role="tab" aria-selected={channel === m} onClick={() => { setChannel(m); setError(""); }} className={`rounded-lg py-2 text-sm font-black transition ${channel === m ? "bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] text-white" : "text-[#a8b5d6]"}`}>{m === "password" ? "🔑 " : m === "phone" ? "📱 " : "✉️ "}{m === "password" ? t("tabId") : t(m)}</button>
                  ))}
                </div>
              )}
              {channel === "password" ? (
                <form key={pwMode} className="mt-4 space-y-3" onSubmit={submitPassword}>
                  {!bind && (
                    <div className="grid grid-cols-2 border-b border-[#2f4a82]" role="tablist">
                      {(["create", "login"] as const).map((m) => (
                        <button key={m} type="button" role="tab" aria-selected={pwMode === m} data-testid={`pw-mode-${m}`} onClick={() => { if (m === pwMode) return; setPwMode(m); setError(""); setPassword(""); }} className={`-mb-px border-b-2 py-2.5 text-sm font-black ${pwMode === m ? "border-[#ffc93c] text-white" : "border-transparent text-[#8a9bc4]"}`}>{m === "create" ? t("signUpNow") : t("logIn")}</button>
                      ))}
                    </div>
                  )}
                  {pwMode === "login" ? (
                    <>
                      {last && cleanLogin(loginId) === last.loginId && (
                        <p data-testid="last-account-hint" className="rounded-xl border border-[#ffc93c]/40 bg-[#3a2408]/30 p-3 text-xs font-bold leading-5 text-[#ffe08a]">{fmt(t("lastAccountHint"), { id: last.username ? `@${last.username} (${formatId(last.loginId)})` : formatId(last.loginId) })}</p>
                      )}
                      <SafeInput name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus initial={loginId} onText={(v) => { setLoginId(v); setError(""); }} placeholder={t("loginPh")} className={inputCls} />
                      <PasswordInput name="password" autoComplete="current-password" initial={password} onText={(v) => { setPassword(v); setError(""); }} placeholder={t("passwordLabel")} t={t} />
                    </>
                  ) : (
                    <>
                      <p className="text-xs leading-5 text-[#a8b5d6]">{bind ? t("addIdHint") : t("createIdHint")}</p>
                      <SafeInput name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus initial={username} onText={(v) => { setUsername(v); setError(""); }} placeholder={t("usernamePh")} className={inputCls} />
                      <PasswordInput name="new-password" autoComplete="new-password" onText={(v) => { setPassword(v); setError(""); }} placeholder={t("passwordPh")} t={t} />
                    </>
                  )}
                  {error && <p role="alert" ref={reveal} className="text-xs font-bold text-[#ff7a9a]">{error}</p>}
                  <button disabled={busy} className={primaryBtn}>{busy ? "…" : pwMode === "login" ? t("logIn") : t("createIdBtn")}</button>
                </form>
              ) : (
              <form className="mt-4" onSubmit={(e) => void send(e, channel === "phone" && !methods?.phone ? "whatsapp" : "sms")}>
                {channel === "phone" ? (
                  <div className="flex overflow-hidden rounded-xl border border-[#2f4a82] bg-[#0c1530] focus-within:border-[#ff8a1f]">
                    <span className="grid place-items-center border-r border-[#2f4a82] px-3 text-sm font-black text-white">🇮🇳 +91</span>
                    <SafeInput name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" autoFocus initial={phone} onText={setPhone} placeholder={t("phonePh")} className="w-full bg-transparent px-3 py-3 text-base text-white outline-none placeholder:text-[#7183ad]" />
                  </div>
                ) : (
                  <SafeInput name="email" type="email" autoComplete="email" autoFocus initial={email} onText={setEmail} placeholder={t("emailPh")} className="w-full rounded-xl border border-[#2f4a82] bg-[#0c1530] px-4 py-3 text-base text-white outline-none placeholder:text-[#7183ad] focus:border-[#ff8a1f]" />
                )}
                {error && <p role="alert" ref={reveal} className="mt-2 text-xs font-bold text-[#ff7a9a]">{error}</p>}
                {channel === "phone" && methods?.phone && methods.whatsapp ? (
                  <>
                    <button disabled={busy || cooldown > 0} className={primaryBtn}>{busy ? "…" : cooldown > 0 ? fmt(t("resendIn"), { s: cooldown }) : t("sendSms")}</button>
                    <button type="button" disabled={busy || cooldown > 0} onClick={() => void send(undefined, "whatsapp")} className="mt-3 w-full rounded-xl border border-[#25d366]/60 bg-[#0f2418] py-3 text-sm font-black text-[#5ef08f] disabled:opacity-60">🟢 {t("sendWhatsApp")}</button>
                  </>
                ) : (
                  <button disabled={busy || cooldown > 0} className={primaryBtn}>{busy ? "…" : cooldown > 0 ? fmt(t("resendIn"), { s: cooldown }) : channel === "phone" && !methods?.phone ? t("sendWhatsApp") : t("sendCode")}</button>
                )}
              </form>
              )}
            </>
          )}

          {step === "code" && otp && (
            <div className="mt-5">
              <p className="text-sm text-[#a8b5d6]">{channel === "phone" && via === "whatsapp" ? t("otpSentWa") : t("otpSentTo")} <span className="font-black text-white">{otp.target}</span> <button onClick={() => { setStep("enter"); setError(""); }} className="ml-1 text-xs font-black text-[#ff6ec7]">{t("changeContact")}</button></p>
              {otp.devCode && (
                <button type="button" onClick={() => onCode(otp.devCode!)} className="mt-3 w-full rounded-lg border border-dashed border-[#ffc93c]/60 bg-[#3a2408]/40 px-3 py-2 text-left text-xs font-bold text-[#ffc93c]">🧪 {t("testModeCode")} <span className="font-mono text-sm tracking-[.3em] text-white">{otp.devCode}</span></button>
              )}
              <label className="relative mt-4 block" onClick={() => codeRef.current?.focus()}>
                <span className="sr-only">{t("otpSentTo")}</span>
                <input ref={codeRef} data-testid="otp-input" value={code} onChange={(e) => onCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="absolute inset-0 h-full w-full opacity-0" aria-invalid={!!error} />
                <span className="grid grid-cols-6 gap-2" aria-hidden>
                  {Array.from({ length: 6 }, (_, i) => (
                    <span key={i} className={`grid h-14 place-items-center rounded-xl border-2 bg-[#0c1530] text-2xl font-black text-white transition ${error ? "border-[#ff7a9a]" : i === code.length ? "border-[#ff8a1f] shadow-[0_0_14px_rgba(255,138,31,.45)]" : code[i] ? "border-[#ffc93c]/70" : "border-[#2f4a82]"}`}>{code[i] ?? ""}</span>
                  ))}
                </span>
              </label>
              {error && <p role="alert" ref={reveal} className="mt-2 text-xs font-bold text-[#ff7a9a]">{error}</p>}
              <button disabled={busy || code.length !== 6} onClick={() => void finish(verifyOtp(otp.id, code))} className={primaryBtn}>{busy ? "…" : t("verify")}</button>
              <button disabled={busy || cooldown > 0} onClick={() => void send()} className="mt-3 w-full text-center text-xs font-black text-[#a8b5d6] disabled:opacity-60">{cooldown > 0 ? fmt(t("resendIn"), { s: cooldown }) : `↻ ${t("resend")}`}</button>
            </div>
          )}

          {!created && step === "enter" && methods?.googleClientId && (open.channel === "google" || !bind || !open.channel) && (
            <>
              {formReady && open.channel !== "google" && <div className="my-4 flex items-center gap-3 text-[10px] font-bold uppercase tracking-widest text-[#7183ad]"><span className="h-px flex-1 bg-[#253a68]" />{t("or")}<span className="h-px flex-1 bg-[#253a68]" /></div>}
              <div ref={googleBox} className="flex min-h-11 w-full justify-center" aria-label={t("googleContinue")} />
            </>
          )}

          <p className="mt-5 text-center text-[11px] leading-5 text-[#7183ad]">
            {t("termsPre")}<Link href="/terms" onClick={onClose} className="font-bold text-[#a8b5d6] underline">{t("termsOfService")}</Link>{t("termsAnd")}<Link href="/privacy" onClick={onClose} className="font-bold text-[#a8b5d6] underline">{t("privacyPolicy")}</Link>{t("termsPost")}
          </p>
        </div>
      </div>
    </div>
  );
}
