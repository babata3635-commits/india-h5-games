"use client";
import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { PageBack } from "@/components/PageBack";
import { useUI } from "@/lib/ui";
import { SERVER_WALLET } from "@/lib/server-wallet";
import { friendsText } from "@/lib/friends-text";
import {
  FriendsError, formatCode, getFriends, getTransfers, openPlayer, parseCode, removeFriend, respondFriend,
  type Friend, type FriendsOverview, type TransferItem,
} from "@/lib/friends";
import { SunMark, SunText } from "@/components/SunMark";
import { VipTag } from "@/components/VipBadge";
import { Avatar, GiftModal, btnGhost, btnMain, fmt, waitText } from "@/components/FriendBits";

const card = "rounded-3xl border border-[#2f4a82] bg-[#14234a] p-5";

export default function FriendsPage() {
  const { lang } = useI18n();
  const tx = friendsText(lang);
  const { toast } = useUI();
  const [data, setData] = useState<FriendsOverview | null>(null);
  const [recent, setRecent] = useState<TransferItem[]>([]);
  const [loadErr, setLoadErr] = useState("");
  const [addInput, setAddInput] = useState("");
  const [addMsg, setAddMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [gift, setGift] = useState<Friend | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const errText = useCallback((e: unknown) => {
    const code = e instanceof FriendsError ? e.code : "other";
    if (code === "DAILY_LIMIT" && e instanceof FriendsError && e.data.reason === "receive_cap") return tx.errors.RECEIVER_FULL!;
    return tx.errors[code] ?? tx.errors.other!;
  }, [tx]);

  const load = useCallback(async () => {
    try {
      const [ov, tr] = await Promise.all([getFriends(), getTransfers(10)]);
      setData(ov);
      setRecent(tr.items);
      setNow(Date.now());
      setLoadErr("");
    } catch (e) {
      setLoadErr(errText(e));
    }
  }, [errText]);

  useEffect(() => {
    if (!SERVER_WALLET) return;
    void load();
    // 资料卡里加好友、送阳光之后刷新列表
    const on = () => void load();
    window.addEventListener("k24:friends-changed", on);
    // 分享链接 /friends?add=12345678：直接打开这个人的资料卡
    const add = new URLSearchParams(window.location.search).get("add");
    if (add && parseCode(add)) { setAddInput(formatCode(parseCode(add)!)); openPlayer(parseCode(add)); }
    return () => window.removeEventListener("k24:friends-changed", on);
  }, [load]);

  if (!SERVER_WALLET) {
    return <main className="mx-auto max-w-md px-4 py-20 text-center text-sm text-[#a8b5d6]"><div className="text-5xl">🤝</div><p className="mt-4">{tx.needServer}</p></main>;
  }

  const name = (p: { name: string | null; code: string }) => p.name ?? `${tx.player} ${formatCode(p.code)}`;

  async function act(fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    try { await fn(); await load(); } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  }

  /** 按玩家 ID 找人：打开资料卡，在卡上点「+好友」 */
  function find() {
    const code = parseCode(addInput);
    if (!code) { setAddMsg({ ok: false, text: tx.addInvalid }); return; }
    setAddMsg(null);
    openPlayer(code);
  }

  const shareUrl = data ? `${window.location.origin}/friends?add=${data.code}` : "";
  const rules = data?.transfer;
  const accountWait = rules ? rules.accountReadyAt - now : 0;
  const playsLeft = rules ? Math.max(0, (rules.minPlays ?? 0) - (rules.plays ?? 0)) : 0;

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-4 sm:px-6 sm:pt-6">
      <PageBack />
      <h1 className="text-2xl font-black text-white">🤝 {tx.title}</h1>
      <p className="mt-1 text-sm text-[#a8b5d6]">{tx.sub}</p>
      {loadErr && <p className="mt-4 text-sm font-bold text-[#ff7a9a]">{loadErr}</p>}

      {/* 我的好友码 */}
      <section className="relative mt-5 overflow-hidden rounded-3xl border border-[#3d5c98] bg-gradient-to-br from-[#1d2f60] via-[#142250] to-[#0f1a38] p-5">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[#ffc93c]/15 blur-3xl" />
        <div className="text-xs font-bold uppercase tracking-wider text-[#a8b5d6]">{tx.myCode}</div>
        <div data-testid="my-friend-code" className="mt-1 font-mono text-3xl font-black tracking-[0.2em] text-[#ffc93c]">{data ? formatCode(data.code) : "···· ····"}</div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className={btnGhost} disabled={!data} onClick={async () => {
            try { await navigator.clipboard.writeText(formatCode(data!.code)); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* 不支持剪贴板 */ }
          }}>{copied ? tx.copied : tx.copy}</button>
          <a className={`${btnGhost} ${data ? "" : "pointer-events-none opacity-50"}`} target="_blank" rel="noopener noreferrer"
            href={data ? `https://wa.me/?text=${encodeURIComponent(tx.shareText(formatCode(data.code), shareUrl))}` : undefined}>{tx.share}</a>
        </div>
      </section>

      {/* 加好友 */}
      <section className={`${card} mt-4`}>
        <h2 className="text-sm font-black text-white">{tx.addTitle}</h2>
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); find(); }}>
          <input data-testid="friend-add-input" value={addInput} maxLength={10} inputMode="numeric" autoComplete="off" spellCheck={false}
            onChange={(e) => { setAddInput(e.target.value.replace(/[^\d\s-]/g, "")); setAddMsg(null); }} placeholder={tx.addPh}
            className="w-full rounded-xl border border-[#2f4a82] bg-[#0c1530] px-4 py-2.5 font-mono text-sm tracking-widest text-white outline-none placeholder:font-sans placeholder:tracking-normal placeholder:text-[#7183ad] focus:border-[#ff8a1f]" />
          <button data-testid="friend-add-submit" className={`${btnMain} shrink-0`}>🔍 {tx.search}</button>
        </form>
        {addMsg && <p data-testid={addMsg.ok ? "friend-add-ok" : "friend-add-error"} className={`mt-2 text-xs font-bold ${addMsg.ok ? "text-[#7ee2a8]" : "text-[#ff7a9a]"}`}>{addMsg.text}</p>}
      </section>

      {/* 收到的申请 */}
      {data && data.incoming.length > 0 && (
        <section className={`${card} mt-4 border-[#ffc93c]/40`}>
          <h2 className="text-sm font-black text-white">{tx.incoming} <span className="ml-1 rounded-full bg-[#ff3d7f] px-2 text-[11px]">{data.incoming.length}</span></h2>
          <ul className="mt-3 space-y-2">
            {data.incoming.map((p) => (
              <li key={p.code} data-testid="friend-incoming" className="flex items-center gap-3">
                <button onClick={() => openPlayer(p.code)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <Avatar code={p.code} level={p.level} avatar={p.avatar} />
                  <span className="min-w-0 flex-1 truncate text-sm font-bold text-white">{name(p)}</span>
                </button>
                <button className={btnMain} disabled={busy} onClick={() => act(() => respondFriend(p.code, true))}>{tx.accept}</button>
                <button className={btnGhost} disabled={busy} onClick={() => act(() => respondFriend(p.code, false))}>{tx.decline}</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 好友列表 */}
      <section className={`${card} mt-4`}>
        <h2 className="text-sm font-black text-white">{tx.list} {data && <span className="text-[#7183ad]">({data.friends.length})</span>}</h2>
        {rules && !rules.enabled && <p className="mt-2 rounded-xl bg-[#ff7a9a]/10 p-3 text-xs font-bold text-[#ff7a9a]">{tx.disabled}</p>}
        {rules && rules.enabled && playsLeft > 0 && <p data-testid="gift-need-plays" className="mt-2 rounded-xl bg-[#ffc93c]/10 p-3 text-xs font-bold text-[#ffc93c]">{tx.needPlays(playsLeft)}</p>}
        {rules && rules.enabled && accountWait > 0 && <p className="mt-2 rounded-xl bg-[#ffc93c]/10 p-3 text-xs font-bold text-[#ffc93c]">{tx.newAccount(waitText(accountWait))}</p>}
        {data && data.friends.length === 0 && <p className="mt-3 text-sm text-[#a8b5d6]">{tx.empty}</p>}
        <ul className="mt-3 divide-y divide-[#253a68]">
          {data?.friends.map((f) => {
            const wait = Math.max(f.canSendAt, rules?.accountReadyAt ?? 0) - now;
            return (
              <li key={f.code} data-testid="friend-row" className="flex items-center gap-3 py-2.5">
                <button data-testid="friend-open" onClick={() => openPlayer(f.code)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <Avatar code={f.code} level={f.level} avatar={f.avatar} />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5"><span className="truncate text-sm font-bold text-white">{name(f)}</span>{f.level != null && <VipTag level={f.level} height={14} />}</div>
                  {f.name && <div className="font-mono text-[11px] text-[#7183ad]">{formatCode(f.code)}</div>}
                </div>
                </button>
                {removing === f.code ? (
                  <button className={`${btnGhost} text-[#ff7a9a]`} disabled={busy} onClick={() => { setRemoving(null); void act(() => removeFriend(f.code)); }}>{tx.removeConfirm}</button>
                ) : (
                  <button className="px-1 text-lg text-[#7183ad] hover:text-white" aria-label={tx.remove} title={tx.remove} onClick={() => setRemoving(f.code)}>×</button>
                )}
                {wait > 0 ? (
                  <span className="shrink-0 text-[11px] font-bold text-[#7183ad]">{tx.waitUntil(waitText(wait))}</span>
                ) : (
                  <button data-testid="friend-gift" aria-label={tx.send} title={tx.send} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#ffc93c] to-[#ff8a1f] text-xl shadow-[0_0_14px_rgba(255,201,60,.45)] disabled:opacity-40" disabled={!rules?.enabled || playsLeft > 0} onClick={() => setGift(f)}>🎁</button>
                )}
              </li>
            );
          })}
        </ul>
        {rules && rules.enabled && (
          <p className="mt-3 text-[11px] text-[#7183ad]"><SunText text={tx.rules(fmt(rules.minAmount), fmt(rules.maxAmount), rules.dailySendCap ? fmt(rules.dailySendCap) : "∞")} /></p>
        )}
      </section>

      {/* 发出的申请 */}
      {data && data.outgoing.length > 0 && (
        <section className={`${card} mt-4`}>
          <h2 className="text-sm font-black text-white">{tx.outgoing}</h2>
          <ul className="mt-3 space-y-2">
            {data.outgoing.map((p) => (
              <li key={p.code} data-testid="friend-outgoing" className="flex items-center gap-3">
                <button onClick={() => openPlayer(p.code)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <Avatar code={p.code} level={p.level} avatar={p.avatar} />
                  <span className="min-w-0 flex-1 truncate text-sm text-[#dbe3f4]">{name(p)}</span>
                </button>
                <button className={btnGhost} disabled={busy} onClick={() => act(() => removeFriend(p.code))}>{tx.cancel}</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 最近转账 */}
      {recent.length > 0 && (
        <section className={`${card} mt-4`}>
          <h2 className="text-sm font-black text-white">{tx.recent}</h2>
          <ul className="mt-2 divide-y divide-[#253a68]">
            {recent.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="text-lg">{r.direction === "out" ? "🎁" : "🤝"}</span>
                <span className="min-w-0 flex-1 truncate text-[#dbe3f4]">{r.direction === "out" ? tx.to : tx.from} {r.code ? name({ name: r.name, code: r.code }) : "—"}</span>
                <span className={`font-black ${r.direction === "out" ? "text-[#ff7a9a]" : "text-[#7ee2a8]"}`}>{r.direction === "out" ? "−" : "+"}<SunMark />{fmt(r.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {gift && rules && (
        <GiftModal
          friend={gift}
          friendName={name(gift)}
          rules={rules}
          onClose={(sent) => {
            setGift(null);
            if (sent) void load();
          }}
        />
      )}
    </main>
  );
}
