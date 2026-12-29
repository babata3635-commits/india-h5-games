"use client";
import Link from "next/link";
import { PageBack } from "@/components/PageBack";
import { useEffect, useState, type FormEvent } from "react";
import { SERVER_WALLET, refreshLedger, refreshWallet, serverStars, type ServerTx, type ServerTxType } from "@/lib/server-wallet";
import { changePassword, deleteServerAccount, setUsername, ledgerPage, refreshFavorites, refreshHistory, refreshMe, saveProfile, serverMe } from "@/lib/account";
import { autoPassword, confirmLogout, forgetAutoPassword } from "@/lib/auto-password";
import { friendsText } from "@/lib/friends-text";
import { allGames as games } from "@/data/games";
import GameCard, { GameCover } from "@/components/GameCard";
import ScrollRow from "@/components/ScrollRow";
import { LANGS, useI18n, type Lang } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { backend } from "@/lib/backend";
import { VipAvatar, VipTag } from "@/components/VipBadge";
import { cleanUsername, passwordOk, usernameProblem } from "@/lib/auth-rules";
import { SafeInput } from "@/components/SafeInput";
import { RankCard } from "@/components/RankCard";
import { LeaderRewards } from "@/components/LeaderRewards";
import { getAccountUser, getBalance, getVip, getFavorites, getHistory, getTransactions, updateUser, useStore, type HistoryItem, type Transaction, type User } from "@/lib/store";
import { SunMark, SunText } from "@/components/SunMark";
import { PAY_ENABLED } from "@/lib/pay-flag";
import { useBackClose } from "@/lib/back-close";

const AVATARS = ["🏏", "🎮", "🦁", "🐯", "🚀", "👑", "⚡", "🎯", "🏎️", "🥷", "🦚", "🐘"];
const TX_ICON: Record<Transaction["type"], string> = { welcome: "🎉", recharge: "💳", redeem: "🎁", item: "🛒", bet: "🎮", win: "🏆", play: "🎮", gift: "🤝" };
const SERVER_ICON: Record<ServerTxType, string> = { redeem: "🎁", spend: "🛒", adjust: "🧾", bonus: "🎉", purchase: "💳", bet: "🎮", win: "🏆", transfer_out: "🎁", transfer_in: "🤝" };
const fmt = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
const card = "rounded-2xl border border-[#253a68] bg-[#14234a]";

type Tab = "favs" | "history" | "tx" | "keys" | "recharges";

function useDateFmt() {
  const { lang } = useI18n();
  return (ms: number, withTime = true) => new Date(ms).toLocaleString(lang === "hi" ? "hi-IN" : "en-IN", withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" });
}

function TxRow({ icon, title, at, id, sun, inr }: { icon: string; title: string; at: number; id: string; sun: number; inr?: number }) {
  const dateFmt = useDateFmt();
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#1e3160] text-xl">{icon}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-white">{title}</span><span className="block truncate text-[10px] text-[#7183ad]">{dateFmt(at)} · {id}</span></span>
      <span className="text-right"><span className={`block text-sm font-black ${sun < 0 ? "text-[#ff9aa8]" : "text-[#7ee2a8]"}`}>{sun < 0 ? "−" : "+"}<SunMark /> {Math.abs(sun).toLocaleString("en-IN")}</span>{inr ? <span className="text-[10px] text-[#a8b5d6]">₹{inr.toLocaleString("en-IN")}</span> : null}</span>
    </li>
  );
}

/** 服务端流水（可按类型筛选），带"加载更多"。 */
function ServerLedger({ type, empty }: { type: ServerTxType | null; empty: string }) {
  const { t } = useI18n();
  const [items, setItems] = useState<ServerTx[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  async function load(more: boolean) {
    setLoading(true);
    const r = await ledgerPage(type, more ? cursor : null);
    setLoading(false);
    if (!r) { if (!more) setItems([]); return; }
    setItems((prev) => (more && prev ? [...prev, ...r.items] : r.items));
    setCursor(r.nextCursor);
  }
  useEffect(() => { setItems(null); void load(false); }, [type]);
  if (items === null) return <div className={`${card} h-40 animate-pulse`} />;
  if (!items.length) return <p className="py-12 text-center text-sm text-[#8a9bc4]">{empty}</p>;
  return (
    <>
      <ul className={`divide-y divide-[#253a68] ${card}`} data-testid={`ledger-${type ?? "all"}`}>
        {items.map((tx) => <TxRow key={tx.id} icon={SERVER_ICON[tx.type] ?? "🧾"} title={tx.note} at={tx.at} id={tx.ref && tx.type === "purchase" ? tx.ref : tx.id} sun={tx.sun} />)}
      </ul>
      {cursor && <button disabled={loading} onClick={() => void load(true)} className="mt-3 w-full rounded-xl border border-[#2f4a82] py-2.5 text-xs font-black text-[#dbe3f4] disabled:opacity-60">{loading ? "…" : t("loadMore")}</button>}
    </>
  );
}

function DeleteDialog({ balance, onClose }: { balance: number; onClose: () => void }) {
  useBackClose(true, onClose);
  const { t } = useI18n();
  const { toast } = useUI();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  async function confirm() {
    setBusy(true);
    const ok = await deleteServerAccount();
    setBusy(false);
    if (!ok) { toast(t("netError")); return; }
    toast(t("deleteDone"));
    onClose();
  }
  return (
    <div className="fixed inset-0 z-[60] grid place-items-end bg-black/75 backdrop-blur-sm sm:place-items-center sm:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={t("deleteTitle")}>
      <div className="relative w-full max-w-md rounded-t-3xl border border-[#6b2a3f] bg-gradient-to-b from-[#2a1320] to-[#0f1a38] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-white/15 text-xl font-black leading-none text-white shadow-lg active:scale-95">×</button>
        <div className="text-4xl">⚠️</div>
        <h2 className="mt-2 text-lg font-black text-white">{t("deleteTitle")}</h2>
        <p className="mt-2 text-sm leading-6 text-[#dbe3f4]"><SunText text={fmt(t("deleteWarn"), { n: balance.toLocaleString("en-IN") })} /></p>
        <label className="mt-4 block text-xs font-bold text-[#a8b5d6]">{t("deleteType")}
          <input value={text} onChange={(e) => setText(e.target.value)} autoCapitalize="characters" autoComplete="off" className="mt-1 w-full rounded-xl border border-[#6b2a3f] bg-[#0c1530] px-4 py-3 font-mono text-base text-white outline-none focus:border-[#ff7a9a]" />
        </label>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button onClick={onClose} className="rounded-xl border border-[#2f4a82] py-3 text-sm font-black text-white">{t("cancel")}</button>
          <button disabled={text.trim().toUpperCase() !== "DELETE" || busy} onClick={() => void confirm()} className="rounded-xl bg-[#e0445f] py-3 text-sm font-black text-white disabled:opacity-40">{busy ? "…" : t("deleteAccount")}</button>
        </div>
      </div>
    </div>
  );
}

function UsernameDialog({ onClose }: { onClose: () => void }) {
  useBackClose(true, onClose);
  const { t } = useI18n();
  const { toast } = useUI();
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const v = cleanUsername(name);
    const problem = usernameProblem(v);
    if (problem) { setErr(t(problem)); return; }
    setBusy(true);
    const r = await setUsername(v);
    setBusy(false);
    if (!r.ok) { setErr(r.code === "USERNAME_TAKEN" ? t("usernameTaken") : r.code === "BAD_REQUEST" ? t("usernameRule") : t("netError")); return; }
    toast(t("usernameSaved"));
    onClose();
  }
  return (
    <div className="fixed inset-0 z-[60] grid place-items-end bg-black/75 backdrop-blur-sm sm:place-items-center sm:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={t("setUsername")}>
      <form onSubmit={submit} className="relative w-full max-w-md rounded-t-3xl border border-[#3d5c98] bg-gradient-to-b from-[#1a2a55] to-[#0f1a38] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-white/15 text-xl font-black leading-none text-white shadow-lg active:scale-95">×</button>
        <h2 className="text-lg font-black text-white">👤 {t("setUsername")}</h2>
        <p className="mt-1 text-xs leading-5 text-[#a8b5d6]">{t("usernameHint")}</p>
        <SafeInput name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus onText={(v) => { setName(v); setErr(""); }} placeholder={t("usernamePh")} className="mt-4 w-full rounded-xl border border-[#2f4a82] bg-[#0c1530] px-4 py-3 text-base text-white outline-none placeholder:text-[#7183ad] focus:border-[#ff8a1f]" />
        {err && <p role="alert" className="mt-2 text-xs font-bold text-[#ff7a9a]">{err}</p>}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button type="button" onClick={onClose} className="rounded-xl border border-[#2f4a82] py-3 text-sm font-black text-white">{t("cancel")}</button>
          <button disabled={busy || !name} className="rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] py-3 text-sm font-black text-white disabled:opacity-50">{busy ? "…" : t("save")}</button>
        </div>
      </form>
    </div>
  );
}

function PasswordDialog({ onClose }: { onClose: () => void }) {
  useBackClose(true, onClose);
  const { t } = useI18n();
  const { toast } = useUI();
  // 一键注册的号：当前密码是自动生成的，本机记着就直接填好
  const [oldPw, setOldPw] = useState(() => autoPassword(serverMe()?.loginId)?.password ?? "");
  const [newPw, setNewPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr("");
    if (!passwordOk(newPw)) { setErr(t("pwLength")); return; }
    setBusy(true);
    const r = await changePassword(oldPw, newPw);
    setBusy(false);
    if (!r.ok) {
      setErr(r.code === "PASSWORD_WRONG" ? t("pwOldWrong") : r.code === "RATE_LIMITED" ? t("tooMany") : r.code === "BAD_REQUEST" ? t("pwLength") : t("netError"));
      return;
    }
    forgetAutoPassword(); // 自己设了密码：本机不再记自动生成的那个
    toast(t("passwordChanged"));
    onClose();
  }
  const input = "mt-1 w-full rounded-xl border border-[#2f4a82] bg-[#0c1530] px-4 py-3 text-base text-white outline-none focus:border-[#ff8a1f]";
  return (
    <div className="fixed inset-0 z-[60] grid place-items-end bg-black/75 backdrop-blur-sm sm:place-items-center sm:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={t("changePassword")}>
      <form onSubmit={submit} className="relative w-full max-w-md rounded-t-3xl border border-[#3d5c98] bg-gradient-to-b from-[#1a2a55] to-[#0f1a38] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-white/15 text-xl font-black leading-none text-white shadow-lg active:scale-95">×</button>
        <h2 className="text-lg font-black text-white">🔑 {t("changePassword")}</h2>
        <label className="mt-4 block text-xs font-bold text-[#a8b5d6]">{t("currentPassword")}
          <input name="current-password" type="password" autoComplete="current-password" autoFocus maxLength={64} value={oldPw} onChange={(e) => setOldPw(e.target.value)} className={input} />
        </label>
        <label className="mt-3 block text-xs font-bold text-[#a8b5d6]">{t("newPassword")}
          <input name="new-password" type="password" autoComplete="new-password" maxLength={64} value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder={t("passwordPh")} className={`${input} placeholder:text-[#7183ad]`} />
        </label>
        {err && <p role="alert" className="mt-2 text-xs font-bold text-[#ff7a9a]">{err}</p>}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button type="button" onClick={onClose} className="rounded-xl border border-[#2f4a82] py-3 text-sm font-black text-white">{t("cancel")}</button>
          <button disabled={busy || !oldPw || !newPw} className="rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] py-3 text-sm font-black text-white disabled:opacity-50">{busy ? "…" : t("save")}</button>
        </div>
      </form>
    </div>
  );
}

export default function ProfilePage() {
  const { t, lang, setLang } = useI18n();
  const { openAuth, openRedeem, toast } = useUI();
  const mounted = useStore(() => true, false);
  const user = useStore<User | null>(getAccountUser, null);
  const me = useStore(serverMe, null);
  const balance = useStore(getBalance, 0);
  const vip = useStore(getVip, null);
  const stars = useStore(() => (SERVER_WALLET ? serverMe()?.stars ?? serverStars() : 0), 0);
  const favs = useStore(getFavorites, [] as string[]);
  const history = useStore(getHistory, [] as HistoryItem[]);
  const txs = useStore(getTransactions, [] as Transaction[]);
  const recentGames = history.map((h) => games.find((g) => g.slug === h.slug)).filter((g): g is (typeof games)[number] => !!g).slice(0, 12);
  useEffect(() => {
    void refreshWallet();
    if (SERVER_WALLET) { void refreshMe(); void refreshFavorites(); void refreshHistory(); } else void refreshLedger();
  }, []);
  const [tab, setTab] = useState<Tab>("favs");
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [nameErr, setNameErr] = useState("");
  const [editingBio, setEditingBio] = useState(false);
  const [bio, setBio] = useState("");
  const [bioErr, setBioErr] = useState("");
  const [picker, setPicker] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [changingPw, setChangingPw] = useState(false);
  const [settingName, setSettingName] = useState(false);
  const dateFmt = useDateFmt();

  if (!mounted || (SERVER_WALLET && !user)) return <main className="mx-auto max-w-5xl px-4 py-16"><div className="h-40 animate-pulse rounded-3xl bg-[#14234a]" /></main>;
  if (!user) {
    return (
      <main className="mx-auto max-w-md px-4 pb-20 pt-4 text-center">
        <PageBack />
        <div className="grid place-items-center pt-12">
        <div className="text-5xl">👤</div>
        <p className="mt-4 text-sm text-[#a8b5d6]">{t("loginRequired")}</p>
        <button onClick={() => openAuth()} className="mt-6 rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-6 py-3 text-sm font-black text-white">{t("login")}</button>
        </div>
      </main>
    );
  }

  const guest = user.method === "guest";
  const registered = SERVER_WALLET ? !!me?.registered : !guest;
  const favGames = favs.map((s) => games.find((g) => g.slug === s)).filter(Boolean) as typeof games;

  async function saveName() {
    const n = name.trim().replace(/\s+/g, " ");
    if ([...n].length < 2 || [...n].length > 20) { setNameErr(t("nicknameInvalid")); return; }
    if (SERVER_WALLET) {
      const r = await saveProfile({ nickname: n });
      if (!r.ok) { setNameErr(r.code === "BAD_REQUEST" ? t("nicknameInvalid") : r.code === "ACCOUNT_BANNED" ? t("accountBanned") : t("saveFailed")); return; }
    } else updateUser({ nickname: n });
    setNameErr("");
    setEditing(false);
  }
  async function saveBio() {
    const b = bio.trim().replace(/\s+/g, " ");
    if ([...b].length > 50) { setBioErr(t("bioInvalid")); return; }
    const r = await saveProfile({ bio: b });
    if (!r.ok) { setBioErr(r.code === "BAD_REQUEST" ? t("bioInvalid") : r.code === "ACCOUNT_BANNED" ? t("accountBanned") : t("saveFailed")); return; }
    setBioErr("");
    setEditingBio(false);
  }
  async function pickAvatar(a: string) {
    setPicker(false);
    if (SERVER_WALLET) { const r = await saveProfile({ avatar: a }); if (!r.ok) toast(r.code === "ACCOUNT_BANNED" ? t("accountBanned") : t("saveFailed")); }
    else updateUser({ avatar: a });
  }
  function chooseLang(l: Lang) {
    setLang(l);
    if (SERVER_WALLET) void saveProfile({ lang: l });
  }
  // 一键注册的自动密码（本机记着，直到自己改密码）：显示出来，免得忘了登不回去
  const savedPw = mounted && me?.loginId ? autoPassword(me.loginId)?.password ?? null : null;
  async function signOut() {
    if (!confirmLogout(me?.loginId, lang, t("logoutConfirm"))) return;
    await backend.signOut();
    toast(t("loggedOut"));
  }

  const tabs: [Tab, string, number | null][] = SERVER_WALLET
    ? [["favs", t("tabFavs"), favs.length], ["history", t("tabHistory"), history.length], ["tx", t("tabAllTx"), null], ["keys", t("tabKeys"), null], ...(PAY_ENABLED ? [["recharges", t("tabRecharges"), null] as [Tab, string, null]] : [])]
    : [["favs", t("tabFavs"), favs.length], ["history", t("tabHistory"), history.length], ["tx", t("tabTx"), txs.length]];
  const methodLabel = user.method === "phone" ? t("viaPhone") : user.method === "email" ? t("viaEmail") : user.method === "google" ? t("viaGoogle") : user.method === "id" ? t("viaId") : t("guestBadge");

  return (
    <main className="mx-auto max-w-5xl px-4 pb-16 pt-4 sm:px-6 sm:pt-6">
      <PageBack />
      <section className="relative overflow-hidden rounded-3xl border border-[#2f4a82] bg-gradient-to-br from-[#1d2f60] via-[#142250] to-[#0f1a38] p-5 sm:p-8">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-[#ff8a1f]/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-10 h-56 w-56 rounded-full bg-[#7c5cff]/20 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-5">
          <div className="relative">
            {vip ? (
              <VipAvatar level={vip.level} size={84} onClick={() => setPicker((p) => !p)} title={t("changeAvatar")} className="transition hover:scale-105">{user.avatar}</VipAvatar>
            ) : (
              <button onClick={() => setPicker((p) => !p)} title={t("changeAvatar")} aria-label={t("changeAvatar")} className="grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-[#7c5cff] to-[#ff8a1f] text-4xl ring-4 ring-[#ffc93c]/40 transition hover:scale-105">{user.avatar}</button>
            )}
            <span className="pointer-events-none absolute -right-1 -top-1 grid h-7 w-7 place-items-center rounded-full bg-[#14234a] text-xs">✎</span>
            {picker && (
              <div className="absolute left-0 top-24 z-10 grid w-60 grid-cols-6 gap-1 rounded-xl border border-[#2f4a82] bg-[#14234a] p-2 shadow-2xl">
                {AVATARS.map((a) => <button key={a} onClick={() => void pickAvatar(a)} className={`grid h-9 w-9 place-items-center rounded-lg text-xl hover:bg-[#1e3160] ${user.avatar === a ? "bg-[#1e3160] ring-1 ring-[#ffc93c]" : ""}`}>{a}</button>)}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            {editing ? (
              <form onSubmit={(e) => { e.preventDefault(); void saveName(); }}>
                <div className="flex gap-2">
                  <input autoFocus value={name} maxLength={20} onChange={(e) => { setName(e.target.value); setNameErr(""); }} aria-label={t("nickname")} className="w-full max-w-xs rounded-lg border border-[#2f4a82] bg-[#0c1530] px-3 py-2 text-base text-white outline-none focus:border-[#ff8a1f]" />
                  <button className="rounded-lg bg-[#ff8a1f] px-4 text-xs font-black text-white">{t("save")}</button>
                  <button type="button" onClick={() => { setEditing(false); setNameErr(""); }} className="px-1 text-xs font-bold text-[#a8b5d6]">{t("cancel")}</button>
                </div>
                {nameErr && <p className="mt-1 text-xs font-bold text-[#ff7a9a]">{nameErr}</p>}
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h1 className="min-w-0 max-w-full truncate text-2xl font-black text-white" data-testid="profile-name">{user.nickname}</h1>
                {vip && <VipTag level={vip.level} height={18} className="shrink-0" />}
                <button onClick={() => { setName(user.nickname); setEditing(true); }} className="shrink-0 text-xs font-bold text-[#a8b5d6] hover:text-white">✎ {t("edit")}</button>
              </div>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#8a9bc4]">
              {SERVER_WALLET && me?.playerId ? (
                <button type="button" data-testid="player-id" title={t("copy")} onClick={() => { void navigator.clipboard?.writeText(me.playerId!).then(() => toast(t("copied")), () => {}); }} className="rounded-md bg-[#1e3160] px-2 py-0.5 font-mono font-black text-[#ffc93c] hover:bg-[#2f2640]">ID {me.playerId.slice(0, 4)} {me.playerId.slice(4)} ⧉</button>
              ) : <span className="font-mono">{t("uid")}: {user.uid}</span>}
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${guest ? "bg-[#2f4a82] text-[#dbe3f4]" : "bg-[#173a2a] text-[#7ee2a8]"}`} data-testid="account-badge">{guest ? `👤 ${methodLabel}` : `✓ ${methodLabel}`}</span>
              {!guest && user.contact && <span className="truncate">{user.contact}</span>}
            </div>
            {SERVER_WALLET && me && (editingBio ? (
              <form className="mt-2" onSubmit={(e) => { e.preventDefault(); void saveBio(); }}>
                <div className="flex flex-wrap gap-2">
                  <input autoFocus value={bio} maxLength={60} onChange={(e) => { setBio(e.target.value); setBioErr(""); }} placeholder={t("bioPlaceholder")} aria-label={t("bio")} data-testid="bio-input" className="w-full min-w-0 basis-full rounded-lg border border-[#2f4a82] bg-[#0c1530] px-3 py-2 text-sm text-white sm:max-w-sm sm:basis-auto sm:flex-1 outline-none focus:border-[#ff8a1f]" />
                  <button className="rounded-lg bg-[#ff8a1f] px-4 py-2 text-xs font-black text-white">{t("save")}</button>
                  <button type="button" onClick={() => { setEditingBio(false); setBioErr(""); }} className="px-1 text-xs font-bold text-[#a8b5d6]">{t("cancel")}</button>
                </div>
                <div className={`mt-1 text-[10px] ${[...bio.trim()].length > 50 ? "font-bold text-[#ff7a9a]" : "text-[#7183ad]"}`}>{[...bio.trim()].length}/50</div>
                {bioErr && <p className="mt-1 text-xs font-bold text-[#ff7a9a]">{bioErr}</p>}
              </form>
            ) : me.ban ? (
              me.bio ? <p className="mt-2 max-w-md break-words text-sm text-[#dbe3f4]" data-testid="profile-bio">“{me.bio}”</p> : null
            ) : (
              <button onClick={() => { setBio(me.bio ?? ""); setEditingBio(true); }} className="mt-2 block max-w-md text-left text-sm text-[#dbe3f4] hover:text-white" data-testid="profile-bio">
                {me.bio ? <span className="break-words">“{me.bio}” <span className="text-xs text-[#8a9bc4]">✎</span></span> : <span className="text-xs font-bold text-[#8a9bc4]">✎ {t("bioEmpty")}</span>}
              </button>
            ))}
            {SERVER_WALLET && me?.registeredAt && <div className="mt-1 text-[10px] text-[#7183ad]">{t("memberSince")} {dateFmt(me.registeredAt, false)}</div>}
          </div>
          <div className="flex w-full gap-3 sm:w-auto">
            <div className="flex-1 rounded-2xl border border-[#ffc93c]/40 bg-[#0c1530]/60 px-5 py-3 sm:flex-none">
              <div className="text-[10px] font-bold uppercase tracking-widest text-[#8a9bc4]">{t("balance")}</div>
              <div className="text-2xl font-black text-[#ffc93c]" data-testid="profile-balance"><SunMark /> {balance.toLocaleString("en-IN")}</div>
              <div className="mt-1 flex gap-3 text-xs font-black">{PAY_ENABLED && <Link href="/recharge" className="text-[#ff6ec7]">{t("recharge")}</Link>}<button onClick={openRedeem} className="text-[#ffc93c]">🎁 {t("redeemNow")}</button></div>
              {SERVER_WALLET && <Link href="/friends" data-testid="profile-friends" className="mt-1 block text-xs font-black text-[#7ee2a8]">🤝 {friendsText(lang).menu}</Link>}
            </div>
            {SERVER_WALLET && (
              <div className="rounded-2xl border border-[#2f4a82] bg-[#0c1530]/60 px-4 py-3">
                <div className="text-[10px] font-bold uppercase tracking-widest text-[#8a9bc4]">{t("stars")}</div>
                <div className="text-2xl font-black text-white">⭐ {stars.toLocaleString("en-IN")}</div>
              </div>
            )}
          </div>
        </div>
      </section>

      {SERVER_WALLET && me?.ban && (
        <section className="mt-4 flex gap-4 rounded-2xl border border-[#ff7a9a]/60 bg-gradient-to-r from-[#3a0f1c] to-[#1e3160] p-4 sm:p-5" data-testid="ban-banner" role="alert">
          <div className="text-3xl">⛔</div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-black text-white">{me.ban.kind === "blacklisted" ? t("blacklistedTitle") : t("bannedTitle")}</div>
            <p className="mt-0.5 text-xs leading-5 text-[#dbe3f4]">{me.ban.kind === "blacklisted" || !me.ban.until ? t("blacklistedBody") : fmt(t("bannedUntil"), { t: dateFmt(me.ban.until) })}</p>
            {me.ban.reason && <p className="mt-1 text-xs text-[#ffb3c2]">{t("bannedReason")}: {me.ban.reason}</p>}
          </div>
        </section>
      )}

      <RankCard rank={vip} onLogin={guest ? () => openAuth({ mode: "login" }) : undefined} />

      {SERVER_WALLET && registered && <LeaderRewards />}

      {SERVER_WALLET && guest && (
        <section className="mt-4 flex flex-wrap items-center gap-4 rounded-2xl border border-[#ffc93c]/50 bg-gradient-to-r from-[#3a2408] to-[#1e3160] p-4 sm:p-5" data-testid="guest-banner">
          <div className="text-3xl">🛡️</div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-black text-white">{t("guestBannerTitle")}</div>
            <p className="mt-0.5 text-xs leading-5 text-[#dbe3f4]">{t("guestBannerSub")}</p>
          </div>
          <button onClick={() => openAuth({ mode: "login" })} className="w-full rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-5 py-2.5 text-sm font-black text-white shadow-[0_6px_24px_rgba(255,138,31,.35)] sm:w-auto">{t("signUpNow")}</button>
        </section>
      )}

      {!SERVER_WALLET && (
        <section className="mt-5">
          <h2 className="mb-3 text-sm font-black uppercase tracking-widest text-[#8a9bc4]">🎒 {t("backpack")}</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className={`${card} p-4`}>
              <div className="text-2xl">❤️‍🔥</div>
              <div className="mt-2 text-xs font-bold text-[#a8b5d6]">{t("reviveCards")}</div>
              <div className="text-2xl font-black text-white">× {user.reviveCards}</div>
            </div>
          </div>
        </section>
      )}

      {/* 最近玩过：首页不再显示"继续游玩"，挪到这里放大显示 */}
      {recentGames.length > 0 && (
        <section className="mt-7" data-testid="recent-played">
          <h2 className="k24-title mb-3 text-lg text-white">{t("continuePlaying")}</h2>
          <ScrollRow>{recentGames.map((g) => (
            <Link key={g.slug} href={`${lang === "hi" ? "/hi" : ""}/game/${g.slug}`} className="group w-[148px] shrink-0 snap-start sm:w-[180px]">
              <GameCover game={g} className="aspect-[4/3] rounded-2xl ring-2 ring-[#ffc93c]/40" />
              <span className="mt-1.5 block truncate text-sm font-extrabold text-white">{lang === "hi" ? g.hindiTitle : g.title}</span>
            </Link>
          ))}</ScrollRow>
        </section>
      )}

      <div className="mt-7 flex gap-1 overflow-x-auto rounded-xl border border-[#253a68] bg-[#14234a] p-1 [scrollbar-width:none]" role="tablist">
        {tabs.map(([id, label, n]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2.5 text-xs font-black sm:text-sm ${tab === id ? "bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] text-white" : "text-[#a8b5d6]"}`}>{label}{n !== null && <span className="opacity-70"> ({n})</span>}</button>
        ))}
      </div>

      <section className="mt-4">
        {tab === "favs" && (favGames.length ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{favGames.map((g) => <GameCard key={g.slug} game={g} />)}</div>
        ) : <p className="py-12 text-center text-sm text-[#8a9bc4]">{t("emptyFavs")}</p>)}

        {tab === "history" && (history.length ? (
          <ul className={`divide-y divide-[#253a68] ${card}`}>
            {history.map((h) => {
              const g = games.find((x) => x.slug === h.slug);
              if (!g && SERVER_WALLET) return null; // 已下架的游戏
              const plays = h.plays ?? 0;
              return (
                <li key={h.slug}>
                  <Link href={`/game/${h.slug}`} className="flex items-center gap-3 px-4 py-3 hover:bg-[#1e3160]">
                    {g?.thumb ? <img src={g.thumb} alt="" className="h-11 w-11 rounded-xl object-cover" loading="lazy" /> : <span className="grid h-11 w-11 place-items-center rounded-xl text-2xl" style={{ background: g?.accent || "#1e3160" }}>{g?.emoji || "🎮"}</span>}
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-black text-white">{lang === "hi" && g ? g.hindiTitle : g?.title ?? h.title}</span><span className="text-[10px] text-[#7183ad]">{dateFmt(h.at)}{plays > 1 ? ` · ${plays} ${t("plays")}` : ""}</span></span>
                    <span className="text-xs font-black text-[#ff8a1f]">{t("play")} →</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : <p className="py-12 text-center text-sm text-[#8a9bc4]">{t("emptyHistory")}</p>)}

        {tab === "tx" && SERVER_WALLET && <ServerLedger type={null} empty={t("emptyTx")} />}
        {tab === "keys" && <ServerLedger type="redeem" empty={t("emptyKeys")} />}
        {tab === "recharges" && <ServerLedger type="purchase" empty={t("emptyRecharges")} />}
        {tab === "tx" && !SERVER_WALLET && (txs.length ? (
          <ul className={`divide-y divide-[#253a68] ${card}`}>
            {txs.map((tx) => <TxRow key={tx.id} icon={TX_ICON[tx.type]} title={tx.note} at={tx.at} id={tx.id} sun={tx.sun} inr={tx.inr} />)}
          </ul>
        ) : <p className="py-12 text-center text-sm text-[#8a9bc4]">{t("emptyTx")}</p>)}
      </section>

      {SERVER_WALLET && registered && me && (
        <section className="mt-8">
          <h2 className="mb-3 text-sm font-black uppercase tracking-widest text-[#8a9bc4]">🔐 {t("loginMethods")}</h2>
          <ul className={`divide-y divide-[#253a68] ${card}`} data-testid="login-methods">
            <li className="flex items-center gap-3 px-4 py-3" data-testid="login-id-row">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#1e3160] text-lg">🔑</span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-black text-white">{t("viaId")}</span><span className={`block truncate font-mono text-xs ${me.loginId ? "text-[#7ee2a8]" : "text-[#7183ad]"}`}>{me.loginId ? `✓ ${me.username ? `@${me.username} · ` : ""}${me.loginId.slice(0, 4)} ${me.loginId.slice(4)}` : t("notLinked")}</span>{savedPw && <span data-testid="saved-password" className="mt-0.5 block text-xs text-[#ffd75e]">{t("passwordLabel")}: <span className="font-mono font-black">{savedPw}</span> · {t("savedPwHint")}</span>}</span>
              {me.loginId
                ? <span className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row">
                    {!me.username && <button onClick={() => setSettingName(true)} className="rounded-lg border border-[#2f4a82] px-3 py-1.5 text-xs font-black text-[#dbe3f4] hover:border-[#ffc93c]">{t("setUsername")}</button>}
                    <button onClick={() => setChangingPw(true)} className="rounded-lg border border-[#2f4a82] px-3 py-1.5 text-xs font-black text-[#dbe3f4] hover:border-[#ffc93c]">{t("changePassword")}</button>
                  </span>
                : <button onClick={() => openAuth({ mode: "bind", channel: "password" })} className="rounded-lg border border-[#2f4a82] px-3 py-1.5 text-xs font-black text-[#dbe3f4] hover:border-[#ffc93c]">{t("setUp")}</button>}
            </li>
            {([["phone", "📱", t("viaPhone"), me.phone], ["email", "✉️", t("viaEmail"), me.email], ["google", "🟢", t("viaGoogle"), me.google ? "Google" : null]] as const).map(([ch, icon, label, value]) => (
              <li key={ch} className="flex items-center gap-3 px-4 py-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#1e3160] text-lg">{icon}</span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-black text-white">{label}</span><span className={`block truncate text-xs ${value ? "text-[#7ee2a8]" : "text-[#7183ad]"}`}>{value ? `✓ ${value}` : t("notLinked")}</span></span>
                {!(ch === "google" && value) && <button onClick={() => openAuth({ mode: "bind", channel: ch })} className="rounded-lg border border-[#2f4a82] px-3 py-1.5 text-xs font-black text-[#dbe3f4] hover:border-[#ffc93c]">{value ? t("change") : t("link")}</button>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-3 text-sm font-black uppercase tracking-widest text-[#8a9bc4]">⚙️ {t("settings")}</h2>
        <div className={`${card} divide-y divide-[#253a68]`}>
          <div className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="flex-1 text-sm font-bold text-white">🌐 {t("language")}</span>
            <div className="flex rounded-lg bg-[#0c1530] p-1" role="radiogroup" aria-label={t("language")}>
              {LANGS.map((l) => <button key={l.id} role="radio" aria-checked={lang === l.id} onClick={() => chooseLang(l.id)} className={`rounded-md px-3 py-1.5 text-xs font-black ${lang === l.id ? "bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] text-white" : "text-[#a8b5d6]"}`}>{l.id === "hi" ? "हिन्दी" : l.label}</button>)}
            </div>
          </div>
          <div className="flex gap-4 px-4 py-3 text-xs font-bold text-[#a8b5d6]">
            <Link href="/terms" className="hover:text-white">{t("termsOfService")}</Link>
            <Link href="/privacy" className="hover:text-white">{t("privacyPolicy")}</Link>
          </div>
          {registered && <button onClick={() => void signOut()} className="block w-full px-4 py-3 text-left text-sm font-black text-[#ff7a9a] hover:bg-[#1e3160]">↪ {t("logout")}</button>}
          {SERVER_WALLET && registered && <button onClick={() => setDeleting(true)} className="block w-full px-4 py-3 text-left text-xs font-bold text-[#8a9bc4] hover:bg-[#1e3160] hover:text-[#ff7a9a]">🗑 {t("deleteAccount")}</button>}
        </div>
      </section>
      {settingName && <UsernameDialog onClose={() => setSettingName(false)} />}
      {changingPw && <PasswordDialog onClose={() => setChangingPw(false)} />}
      {deleting && <DeleteDialog balance={balance} onClose={() => setDeleting(false)} />}
    </main>
  );
}
