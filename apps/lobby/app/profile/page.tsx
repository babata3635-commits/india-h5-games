"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { refreshLedger, refreshWallet, SERVER_WALLET } from "@/lib/server-wallet";
import { friendsText } from "@/lib/friends-text";
import { allGames as games } from "@/data/games";
import GameCard from "@/components/GameCard";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { getBalance, getFavorites, getHistory, getTransactions, getUser, updateUser, useStore, type HistoryItem, type Transaction, type User } from "@/lib/store";
import { SunMark } from "@/components/SunMark";

const AVATARS = ["🏏", "🎮", "🦁", "🐯", "🚀", "👑", "⚡", "🎯", "🏎️", "🥷", "🦚", "🐘"];
const TX_ICON: Record<Transaction["type"], string> = { welcome: "🎉", recharge: "💳", redeem: "🎁", item: "🛒", bet: "🎲", win: "🏆", play: "🎮", gift: "🤝" };

export default function ProfilePage() {
  const { t, lang } = useI18n();
  const { openAuth } = useUI();
  const mounted = useStore(() => true, false);
  const user = useStore<User | null>(getUser, null);
  const balance = useStore(getBalance, 0);
  const favs = useStore(getFavorites, [] as string[]);
  const history = useStore(getHistory, [] as HistoryItem[]);
  const txs = useStore(getTransactions, [] as Transaction[]);
  // 服务端钱包：进个人中心时拉最新余额和流水（本地钱包时这两个调用什么都不做）
  useEffect(() => { void refreshWallet(); void refreshLedger(); }, []);
  const [tab, setTab] = useState<"favs" | "history" | "tx">("favs");
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [picker, setPicker] = useState(false);

  if (!mounted) return <main className="mx-auto max-w-5xl px-4 py-16"><div className="h-40 animate-pulse rounded-3xl bg-[#17131f]" /></main>;
  if (!user) {
    return (
      <main className="mx-auto grid max-w-md place-items-center px-4 py-20 text-center">
        <div className="text-5xl">👤</div>
        <p className="mt-4 text-sm text-[#aaa0bf]">{t("loginRequired")}</p>
        <button onClick={openAuth} className="mt-6 rounded-xl bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-6 py-3 text-sm font-black text-white">{t("login")}</button>
      </main>
    );
  }

  const favGames = favs.map((s) => games.find((g) => g.slug === s)).filter(Boolean) as typeof games;
  const dateFmt = (ms: number) => new Date(ms).toLocaleString(lang === "hi" ? "hi-IN" : "en-IN", { dateStyle: "medium", timeStyle: "short" });
  const saveName = () => { const n = name.trim().slice(0, 20); if (n) updateUser({ nickname: n }); setEditing(false); };

  return (
    <main className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-6">
      <section className="relative overflow-hidden rounded-3xl border border-[#3b2d60] bg-gradient-to-br from-[#2a1840] via-[#1a1226] to-[#120d19] p-5 sm:p-8">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-[#e755a7]/20 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-5">
          <div className="relative">
            <button onClick={() => setPicker((p) => !p)} title={t("changeAvatar")} className="grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-[#7c5cff] to-[#e755a7] text-4xl ring-4 ring-[#f6c453]/40">{user.avatar}</button>
            <span className="absolute -bottom-1 -right-1 grid h-7 w-7 place-items-center rounded-full bg-[#17131f] text-xs">✎</span>
            {picker && (
              <div className="absolute left-0 top-24 z-10 grid w-56 grid-cols-6 gap-1 rounded-xl border border-[#3b2d60] bg-[#17131f] p-2 shadow-2xl">
                {AVATARS.map((a) => <button key={a} onClick={() => { updateUser({ avatar: a }); setPicker(false); }} className={`grid h-8 w-8 place-items-center rounded-lg text-lg hover:bg-[#241d31] ${user.avatar === a ? "bg-[#241d31]" : ""}`}>{a}</button>)}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            {editing ? (
              <form onSubmit={(e) => { e.preventDefault(); saveName(); }} className="flex gap-2">
                <input autoFocus value={name} maxLength={20} onChange={(e) => setName(e.target.value)} className="w-full max-w-xs rounded-lg border border-[#3b2d60] bg-[#0f0b15] px-3 py-2 text-sm text-white outline-none focus:border-[#e755a7]" />
                <button className="rounded-lg bg-[#e755a7] px-4 text-xs font-black text-white">{t("save")}</button>
              </form>
            ) : (
              <div className="flex items-center gap-2">
                <h1 className="truncate text-2xl font-black text-white">{user.nickname}</h1>
                {user.vip && <span className="rounded bg-gradient-to-r from-[#f6c453] to-[#ffdf8a] px-2 py-0.5 text-[10px] font-black text-[#3a2400]">👑 VIP</span>}
                <button onClick={() => { setName(user.nickname); setEditing(true); }} className="text-xs font-bold text-[#aaa0bf] hover:text-white">✎ {t("edit")}</button>
              </div>
            )}
            <div className="mt-1 font-mono text-xs text-[#8f83a8]">{t("uid")}: {user.uid} · {user.method === "guest" ? "Guest" : user.contact}</div>
          </div>
          <div className="rounded-2xl border border-[#f6c453]/40 bg-[#0f0b15]/60 px-5 py-3">
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#8f83a8]">{t("balance")}</div>
            <div className="text-2xl font-black text-[#f6c453]"><SunMark /> {balance.toLocaleString("en-IN")}</div>
            <Link href="/recharge" className="mt-1 block text-xs font-black text-[#ff6ec7]">{t("recharge")}</Link>
            {SERVER_WALLET && <Link href="/friends" data-testid="profile-friends" className="mt-1 block text-xs font-black text-[#7ee2a8]">🤝 {friendsText(lang).send}</Link>}
          </div>
        </div>
      </section>

      <section className="mt-5">
        <h2 className="mb-3 text-sm font-black uppercase tracking-widest text-[#8f83a8]">🎒 {t("backpack")}</h2>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-[#29233a] bg-[#17131f] p-4">
            <div className="text-2xl">❤️‍🔥</div>
            <div className="mt-2 text-xs font-bold text-[#aaa0bf]">{t("reviveCards")}</div>
            <div className="text-2xl font-black text-white">× {user.reviveCards}</div>
          </div>
          <div className={`rounded-2xl border p-4 ${user.vip ? "border-[#f6c453]/60 bg-gradient-to-br from-[#3a2a0c] to-[#17131f]" : "border-[#29233a] bg-[#17131f]"}`}>
            <div className={`text-2xl ${user.vip ? "" : "grayscale"}`}>👑</div>
            <div className="mt-2 text-xs font-bold text-[#aaa0bf]">{t("vipStatus")}</div>
            <div className={`text-sm font-black ${user.vip ? "text-[#f6c453]" : "text-[#756b88]"}`}>{user.vip ? t("vipActive") : t("vipLocked")}</div>
          </div>
        </div>
      </section>

      <div className="mt-7 flex gap-1 rounded-xl border border-[#29233a] bg-[#17131f] p-1">
        {([["favs", t("tabFavs"), favs.length], ["history", t("tabHistory"), history.length], ["tx", t("tabTx"), txs.length]] as const).map(([id, label, n]) => (
          <button key={id} onClick={() => setTab(id)} className={`flex-1 rounded-lg py-2.5 text-xs font-black sm:text-sm ${tab === id ? "bg-gradient-to-r from-[#f6c453] to-[#e755a7] text-white" : "text-[#aaa0bf]"}`}>{label} <span className="opacity-70">({n})</span></button>
        ))}
      </div>

      <section className="mt-4">
        {tab === "favs" && (favGames.length ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{favGames.map((g) => <GameCard key={g.slug} game={g} />)}</div>
        ) : <p className="py-12 text-center text-sm text-[#8f83a8]">{t("emptyFavs")}</p>)}

        {tab === "history" && (history.length ? (
          <ul className="divide-y divide-[#29233a] rounded-2xl border border-[#29233a] bg-[#17131f]">
            {history.map((h) => {
              const g = games.find((x) => x.slug === h.slug);
              return (
                <li key={h.slug}>
                  <Link href={`/game/${h.slug}`} className="flex items-center gap-3 px-4 py-3 hover:bg-[#241d31]">
                    <span className="grid h-10 w-10 place-items-center rounded-lg text-2xl" style={{ background: g?.accent || "#241d31" }}>{g?.emoji || "🎮"}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-black text-white">{lang === "hi" && g ? g.hindiTitle : h.title}</span><span className="text-[10px] text-[#756b88]">{dateFmt(h.at)}</span></span>
                    <span className="text-xs font-black text-[#e755a7]">{t("play")} →</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : <p className="py-12 text-center text-sm text-[#8f83a8]">{t("emptyHistory")}</p>)}

        {tab === "tx" && (txs.length ? (
          <ul className="divide-y divide-[#29233a] rounded-2xl border border-[#29233a] bg-[#17131f]">
            {txs.map((tx) => (
              <li key={tx.id} className="flex items-center gap-3 px-4 py-3">
                <span className="text-xl">{TX_ICON[tx.type]}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-white">{tx.note}</span><span className="text-[10px] text-[#756b88]">{dateFmt(tx.at)} · {tx.id}</span></span>
                <span className="text-right"><span className={`block text-sm font-black ${tx.sun < 0 ? "text-[#ff9aa8]" : "text-[#7ee2a8]"}`}>{tx.sun < 0 ? "−" : "+"}<SunMark /> {Math.abs(tx.sun).toLocaleString("en-IN")}</span>{tx.inr ? <span className="text-[10px] text-[#aaa0bf]">₹{tx.inr.toLocaleString("en-IN")}</span> : null}</span>
              </li>
            ))}
          </ul>
        ) : <p className="py-12 text-center text-sm text-[#8f83a8]">{t("emptyTx")}</p>)}
      </section>
    </main>
  );
}
