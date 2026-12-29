"use client";
// 玩家资料卡：任何地方调用 openPlayer(playerId) 就会弹出（排行榜、好友列表、按 ID 搜索）。
// 显示头像/VIP、名字、8 位 ID、阳光余额、个人签名；按关系显示「+好友」「接受」「🎁 赠送」。
import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { friendsText } from "@/lib/friends-text";
import { FriendsError, formatCode, getFriends, getPlayer, requestFriend, respondFriend, type FriendsOverview, type PlayerCard } from "@/lib/friends";
import { SunMark } from "@/components/SunMark";
import { VipTag } from "@/components/VipBadge";
import { Avatar, GiftModal, btnMain, fmt, waitText } from "@/components/FriendBits";
import { useBackClose } from "@/lib/back-close";

export default function PlayerCardHost() {
  const [pid, setPid] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: Event) => setPid(String((e as CustomEvent<string>).detail));
    window.addEventListener("k24:player", on);
    return () => window.removeEventListener("k24:player", on);
  }, []);
  if (!pid) return null;
  return <PlayerCardModal key={pid} playerId={pid} onClose={() => setPid(null)} />;
}

function PlayerCardModal({ playerId, onClose }: { playerId: string; onClose: () => void }) {
  useBackClose(true, onClose);
  const { lang } = useI18n();
  const tx = friendsText(lang);
  const { toast } = useUI();
  const [card, setCard] = useState<PlayerCard | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [rules, setRules] = useState<FriendsOverview["transfer"] | null>(null);

  const errText = useCallback((e: unknown) => tx.errors[e instanceof FriendsError ? e.code : "other"] ?? tx.errors.other!, [tx]);
  const load = useCallback(async () => {
    try { setCard(await getPlayer(playerId)); setErr(""); } catch (e) { setErr(errText(e)); }
  }, [playerId, errText]);
  useEffect(() => { void load(); }, [load]);
  // 后台关了好友互转就不显示赠送按钮；查到开着才显示
  const [canGift, setCanGift] = useState(false);
  const isFriend = card?.relation === "friend";
  useEffect(() => {
    if (!isFriend) return;
    let alive = true;
    getFriends().then((d) => { if (alive) setCanGift(d.transfer.enabled); }, () => { /* 查不到就不显示 */ });
    return () => { alive = false; };
  }, [isFriend]);

  async function act(fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    try { await fn(); await load(); window.dispatchEvent(new CustomEvent("k24:friends-changed")); } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  }
  async function openGift() {
    if (busy) return;
    setBusy(true);
    try { setRules((await getFriends()).transfer); } catch (e) { toast(errText(e)); } finally { setBusy(false); }
  }

  const name = card ? card.name ?? (card.registered ? `${tx.player} ${formatCode(card.playerId)}` : tx.cardGuest) : "";
  const wait = card?.canSendAt ? card.canSendAt - Date.now() : 0;

  return (
    <>
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose} role="dialog" aria-modal="true">
      <div data-testid="player-card" className="relative w-full max-w-sm overflow-hidden rounded-t-3xl border border-[#3d5c98] bg-gradient-to-b from-[#1d2f60] via-[#142250] to-[#0f1a38] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[#ffc93c]/15 blur-3xl" />
        <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-white/15 text-xl font-black leading-none text-white shadow-lg active:scale-95">×</button>
        {err && <p className="py-10 text-center text-sm font-bold text-[#ff7a9a]">{err}</p>}
        {!card && !err && <div className="h-48 animate-pulse rounded-2xl bg-[#1e3160]" />}
        {card && (
          <>
            <div className="relative flex flex-col items-center text-center">
              <Avatar code={card.playerId} level={card.level} avatar={card.avatar} size={76} />
              <div className="mt-3 flex max-w-full items-center gap-1.5">
                <span data-testid="player-card-name" className="truncate text-lg font-black text-white">{name}</span>
                {card.level != null && <VipTag level={card.level} height={16} />}
              </div>
              <div className="mt-0.5 font-mono text-xs tracking-widest text-[#8a9bc4]">{tx.cardId} {formatCode(card.playerId)}</div>
              <div className="mt-3 rounded-full border border-[#ffc93c]/40 bg-[#0c1530]/70 px-4 py-1.5 text-base font-black text-[#ffc93c]" data-testid="player-card-balance">
                <SunMark /> {fmt(card.balance)}
              </div>
              <p className={`mt-3 max-w-full whitespace-pre-line break-words text-sm leading-5 ${card.bio ? "text-[#dbe3f4]" : "text-[#7183ad]"}`}>{card.bio || tx.cardNoBio}</p>
            </div>
            <div className="relative mt-5 flex justify-center gap-2">
              {card.relation === "self" && <span className="text-xs font-bold text-[#8a9bc4]">{tx.cardYou}</span>}
              {card.relation === "closed" && <span className="text-xs font-bold text-[#8a9bc4]">{tx.cardClosed}</span>}
              {card.relation === "none" && (
                <button data-testid="player-card-add" disabled={busy} onClick={() => act(() => requestFriend(card.playerId))} className={`${btnMain} flex items-center gap-1.5`}>
                  <span aria-hidden className="text-base leading-none">+</span>👤 {tx.cardAdd}
                </button>
              )}
              {card.relation === "requested" && <span className="cursor-default rounded-xl border border-[#2f4a82] px-4 py-2.5 text-sm font-bold text-[#7ee2a8]">✓ {tx.cardRequested}</span>}
              {card.relation === "incoming" && (
                <button disabled={busy} onClick={() => act(() => respondFriend(card.playerId, true))} className={btnMain}>{tx.cardAccept}</button>
              )}
              {card.relation === "friend" && (
                <>
                  <span className="cursor-default rounded-xl border border-[#2f4a82] px-4 py-2.5 text-sm font-bold text-[#dbe3f4]">🤝 {tx.cardFriend}</span>
                  {!canGift ? null : wait > 0 ? (
                    <span className="self-center text-[11px] font-bold text-[#7183ad]">{tx.waitUntil(waitText(wait))}</span>
                  ) : (
                    <button data-testid="player-card-gift" disabled={busy} onClick={() => void openGift()} className={`${btnMain} flex items-center gap-1.5`} aria-label={tx.send}>
                      🎁 {tx.cardGift}
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
      {card && rules && (
        <GiftModal
          friend={{ code: card.playerId, level: card.level, avatar: card.avatar }}
          friendName={name}
          rules={rules}
          onClose={(sent) => { setRules(null); if (sent) { void load(); window.dispatchEvent(new CustomEvent("k24:friends-changed")); } }}
        />
      )}
    </>
  );
}
