"use client";
import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { SERVER_WALLET } from "@/lib/server-wallet";
import { friendsText } from "@/lib/friends-text";
import {
  FriendsError, formatCode, getFriends, getTransfers, parseCode, removeFriend, requestFriend, respondFriend, sendSun,
  type Friend, type FriendsOverview, type TransferItem,
} from "@/lib/friends";
import { celebrate } from "@/components/CoinBurst";
import { SunMark, SunText } from "@/components/SunMark";
import { VipAvatar, VipTag } from "@/components/VipBadge";

const fmt = (n: number) => n.toLocaleString("en-IN");
const card = "rounded-3xl border border-[#3b2d60] bg-[#17131f] p-5";
const btnMain = "rounded-xl bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50";
const btnGhost = "rounded-xl border border-[#3b2d60] px-3 py-2 text-xs font-bold text-[#ddd5eb] hover:bg-[#241d31] disabled:opacity-50";

function waitText(ms: number) {
  const h = Math.ceil(ms / 3_600_000);
  return h >= 24 ? `${Math.ceil(h / 24)}d` : `${h}h`;
}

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
    // 分享链接 /friends?add=ABCD2345：直接填好
    const add = new URLSearchParams(window.location.search).get("add");
    if (add && parseCode(add)) setAddInput(formatCode(parseCode(add)!));
  }, [load]);

  if (!SERVER_WALLET) {
    return <main className="mx-auto max-w-md px-4 py-20 text-center text-sm text-[#aaa0bf]"><div className="text-5xl">🤝</div><p className="mt-4">{tx.needServer}</p></main>;
  }

  const name = (p: { name: string | null; code: string }) => p.name ?? `${tx.player} ${formatCode(p.code)}`;

  async function act(fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    try { await fn(); await load(); } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  }

  async function add() {
    const code = parseCode(addInput);
    if (!code) { setAddMsg({ ok: false, text: tx.addInvalid }); return; }
    if (busy) return;
    setBusy(true);
    try {
      const r = await requestFriend(code);
      setAddMsg({ ok: true, text: r.status === "friends" ? tx.addFriends : tx.addSent });
      setAddInput("");
      await load();
    } catch (e) {
      setAddMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  }

  const shareUrl = data ? `${window.location.origin}/friends?add=${data.code}` : "";
  const rules = data?.transfer;
  const accountWait = rules ? rules.accountReadyAt - now : 0;

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-6 sm:px-6">
      <h1 className="text-2xl font-black text-white">🤝 {tx.title}</h1>
      <p className="mt-1 text-sm text-[#aaa0bf]">{tx.sub}</p>
      {loadErr && <p className="mt-4 text-sm font-bold text-[#ff7a9a]">{loadErr}</p>}

      {/* 我的好友码 */}
      <section className="relative mt-5 overflow-hidden rounded-3xl border border-[#4a3770] bg-gradient-to-br from-[#2a1840] via-[#1a1226] to-[#120d19] p-5">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[#f6c453]/15 blur-3xl" />
        <div className="text-xs font-bold uppercase tracking-wider text-[#aaa0bf]">{tx.myCode}</div>
        <div data-testid="my-friend-code" className="mt-1 font-mono text-3xl font-black tracking-[0.2em] text-[#f6c453]">{data ? formatCode(data.code) : "···· ····"}</div>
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
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <input data-testid="friend-add-input" value={addInput} maxLength={10} inputMode="numeric" autoComplete="off" spellCheck={false}
            onChange={(e) => { setAddInput(e.target.value.replace(/[^\d\s-]/g, "")); setAddMsg(null); }} placeholder={tx.addPh}
            className="w-full rounded-xl border border-[#3b2d60] bg-[#0f0b15] px-4 py-2.5 font-mono text-sm tracking-widest text-white outline-none placeholder:font-sans placeholder:tracking-normal placeholder:text-[#756b88] focus:border-[#e755a7]" />
          <button data-testid="friend-add-submit" disabled={busy} className={`${btnMain} shrink-0`}>{tx.add}</button>
        </form>
        {addMsg && <p data-testid={addMsg.ok ? "friend-add-ok" : "friend-add-error"} className={`mt-2 text-xs font-bold ${addMsg.ok ? "text-[#7ee2a8]" : "text-[#ff7a9a]"}`}>{addMsg.text}</p>}
      </section>

      {/* 收到的申请 */}
      {data && data.incoming.length > 0 && (
        <section className={`${card} mt-4 border-[#f6c453]/40`}>
          <h2 className="text-sm font-black text-white">{tx.incoming} <span className="ml-1 rounded-full bg-[#ff3d7f] px-2 text-[11px]">{data.incoming.length}</span></h2>
          <ul className="mt-3 space-y-2">
            {data.incoming.map((p) => (
              <li key={p.code} data-testid="friend-incoming" className="flex items-center gap-3">
                <Avatar code={p.code} level={p.level} />
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-white">{name(p)}</span>
                <button className={btnMain} disabled={busy} onClick={() => act(() => respondFriend(p.code, true))}>{tx.accept}</button>
                <button className={btnGhost} disabled={busy} onClick={() => act(() => respondFriend(p.code, false))}>{tx.decline}</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 好友列表 */}
      <section className={`${card} mt-4`}>
        <h2 className="text-sm font-black text-white">{tx.list} {data && <span className="text-[#756b88]">({data.friends.length})</span>}</h2>
        {rules && !rules.enabled && <p className="mt-2 rounded-xl bg-[#ff7a9a]/10 p-3 text-xs font-bold text-[#ff7a9a]">{tx.disabled}</p>}
        {rules && rules.enabled && accountWait > 0 && <p className="mt-2 rounded-xl bg-[#f6c453]/10 p-3 text-xs font-bold text-[#f6c453]">{tx.newAccount(waitText(accountWait))}</p>}
        {data && data.friends.length === 0 && <p className="mt-3 text-sm text-[#aaa0bf]">{tx.empty}</p>}
        <ul className="mt-3 divide-y divide-[#29233a]">
          {data?.friends.map((f) => {
            const wait = Math.max(f.canSendAt, rules?.accountReadyAt ?? 0) - now;
            return (
              <li key={f.code} data-testid="friend-row" className="flex items-center gap-3 py-2.5">
                <Avatar code={f.code} level={f.level} />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5"><span className="truncate text-sm font-bold text-white">{name(f)}</span>{f.level != null && <VipTag level={f.level} height={14} />}</div>
                  {f.name && <div className="font-mono text-[11px] text-[#756b88]">{formatCode(f.code)}</div>}
                </div>
                {removing === f.code ? (
                  <button className={`${btnGhost} text-[#ff7a9a]`} disabled={busy} onClick={() => { setRemoving(null); void act(() => removeFriend(f.code)); }}>{tx.removeConfirm}</button>
                ) : (
                  <button className="px-1 text-lg text-[#756b88] hover:text-white" aria-label={tx.remove} title={tx.remove} onClick={() => setRemoving(f.code)}>×</button>
                )}
                {wait > 0 ? (
                  <span className="shrink-0 text-[11px] font-bold text-[#756b88]">{tx.waitUntil(waitText(wait))}</span>
                ) : (
                  <button data-testid="friend-gift" className={`${btnMain} shrink-0`} disabled={!rules?.enabled} onClick={() => setGift(f)}><SunMark /> {tx.send}</button>
                )}
              </li>
            );
          })}
        </ul>
        {rules && rules.enabled && (
          <p className="mt-3 text-[11px] text-[#756b88]"><SunText text={tx.rules(fmt(rules.minAmount), fmt(rules.maxAmount), rules.dailySendCap ? fmt(rules.dailySendCap) : "∞")} /></p>
        )}
      </section>

      {/* 发出的申请 */}
      {data && data.outgoing.length > 0 && (
        <section className={`${card} mt-4`}>
          <h2 className="text-sm font-black text-white">{tx.outgoing}</h2>
          <ul className="mt-3 space-y-2">
            {data.outgoing.map((p) => (
              <li key={p.code} data-testid="friend-outgoing" className="flex items-center gap-3">
                <Avatar code={p.code} level={p.level} />
                <span className="min-w-0 flex-1 truncate text-sm text-[#ddd5eb]">{name(p)}</span>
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
          <ul className="mt-2 divide-y divide-[#29233a]">
            {recent.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="text-lg">{r.direction === "out" ? "🎁" : "🤝"}</span>
                <span className="min-w-0 flex-1 truncate text-[#ddd5eb]">{r.direction === "out" ? tx.to : tx.from} {r.code ? name({ name: r.name, code: r.code }) : "—"}</span>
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

/** 用好友码算出一个固定的颜色和字母当头像 */
function Avatar({ code, level }: { code: string; level?: number | null }) {
  const hue = [...code].reduce((a, c) => a + c.charCodeAt(0) * 7, 0) % 360;
  const face = (px: number | string) => (
    <span className="grid shrink-0 place-items-center rounded-full text-sm font-black text-white" style={{ width: px, height: px, background: `linear-gradient(135deg, hsl(${hue} 70% 55%), hsl(${(hue + 50) % 360} 70% 40%))` }}>
      {code.slice(0, 2)}
    </span>
  );
  // 注册账号带 VIP 头像框；游客是普通头像
  return level == null ? face(40) : <VipAvatar level={level} size={40} title={`VIP ${level}`}>{face("100%")}</VipAvatar>;
}

function GiftModal({ friend, friendName, rules, onClose }: {
  friend: Friend;
  friendName: string;
  rules: FriendsOverview["transfer"];
  onClose: (sent: boolean) => void;
}) {
  const { lang } = useI18n();
  const tx = friendsText(lang);
  const { toast } = useUI();
  const leftToday = rules.dailySendCap ? Math.max(0, rules.dailySendCap - rules.today.sent) : Infinity;
  const giftsLeft = rules.dailySendCount ? Math.max(0, rules.dailySendCount - rules.today.sentCount) : Infinity;
  const max = Math.max(0, Math.min(rules.maxAmount, rules.transferable, leftToday));
  const presets = [1_000, 5_000, 10_000, 50_000].filter((v) => v >= rules.minAmount && v <= max);
  const [amount, setAmount] = useState(presets[0] ?? rules.minAmount);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // 一次弹窗一个 id：网络重试不会重复转
  const [clientId] = useState(() => `gift-${crypto.randomUUID()}`);
  const valid = Number.isInteger(amount) && amount >= rules.minAmount && amount <= max && giftsLeft > 0;

  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await sendSun(friend.code, amount, clientId);
      celebrate(r.amount);
      toast(tx.giftOk(fmt(r.amount), friendName));
      onClose(true);
    } catch (e) {
      const code = e instanceof FriendsError ? e.code : "other";
      setErr(code === "DAILY_LIMIT" && e instanceof FriendsError && e.data.reason === "receive_cap" ? tx.errors.RECEIVER_FULL! : tx.errors[code] ?? tx.errors.other!);
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] grid place-items-end bg-black/75 backdrop-blur-sm sm:place-items-center sm:p-4" onClick={() => onClose(false)}>
      <div data-testid="gift-modal" className="relative w-full max-w-md rounded-t-3xl border border-[#4a3770] bg-gradient-to-b from-[#241634] to-[#120d19] p-6 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => onClose(false)} aria-label="Close" className="absolute right-4 top-3 text-2xl text-[#756b88] hover:text-white">×</button>
        <div className="flex items-center gap-3">
          <Avatar code={friend.code} level={friend.level} />
          <h2 className="text-lg font-black text-white">{tx.giftTitle(friendName)}</h2>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 text-center text-xs">
          <div className="rounded-xl bg-[#0f0b15] p-2"><div className="text-[#756b88]">{tx.canGift}</div><div className="font-black text-[#f6c453]"><SunMark /> {fmt(rules.transferable)}</div></div>
          <div className="rounded-xl bg-[#0f0b15] p-2"><div className="text-[#756b88]">{tx.leftToday}</div><div className="font-black text-white">{Number.isFinite(leftToday) ? <><SunMark /> {fmt(leftToday)}</> : "∞"}</div></div>
        </div>
        {Number.isFinite(giftsLeft) && <p className="mt-2 text-center text-[11px] text-[#aaa0bf]">{tx.giftsLeft(giftsLeft)}</p>}
        <label className="mt-4 block text-xs font-bold text-[#aaa0bf]">{tx.amount}</label>
        <div className="mt-1 flex items-center rounded-xl border border-[#3b2d60] bg-[#0f0b15] px-4 focus-within:border-[#e755a7]">
          <span className="text-lg text-[#f6c453]"><SunMark /></span>
          <input data-testid="gift-amount" inputMode="numeric" value={amount ? String(amount) : ""} onChange={(e) => setAmount(Number(e.target.value.replace(/\D/g, "").slice(0, 10)) || 0)}
            className="w-full bg-transparent px-2 py-3 text-lg font-black text-white outline-none" />
        </div>
        {presets.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {presets.map((v) => (
              <button key={v} onClick={() => setAmount(v)} className={`rounded-full border px-3 py-1 text-xs font-bold ${amount === v ? "border-[#f6c453] text-[#f6c453]" : "border-[#3b2d60] text-[#ddd5eb]"}`}>{fmt(v)}</button>
            ))}
            {max >= rules.minAmount && !presets.includes(max) && (
              <button onClick={() => setAmount(max)} className={`rounded-full border px-3 py-1 text-xs font-bold ${amount === max ? "border-[#f6c453] text-[#f6c453]" : "border-[#3b2d60] text-[#ddd5eb]"}`}>MAX</button>
            )}
          </div>
        )}
        <p className="mt-2 text-[11px] text-[#756b88]"><SunText text={tx.rules(fmt(rules.minAmount), fmt(rules.maxAmount), rules.dailySendCap ? fmt(rules.dailySendCap) : "∞")} /></p>
        {err && <p data-testid="gift-error" className="mt-3 text-xs font-bold text-[#ff7a9a]">{err}</p>}
        <button data-testid="gift-submit" disabled={!valid || busy} onClick={() => void submit()} className={`${btnMain} mt-4 w-full py-3`}><SunText text={tx.confirm(fmt(amount || 0))} /></button>
        <p className="mt-3 text-[11px] leading-4 text-[#756b88]">{tx.giftNote}{rules.paidSunTransferable ? "" : ` ${tx.paidNote}`}</p>
      </div>
    </div>
  );
}
