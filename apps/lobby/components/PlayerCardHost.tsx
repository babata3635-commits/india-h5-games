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
      <div data-testid="player-card" className="relative w-full max-w-sm overflow-hidden rounded-t-3xl border border-[#4a3770] bg-gradient-to-b from-[#2a1840] via-[#1a1226] to-[#120d19] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[#f6c453]/15 blur-3xl" />
        <button onClick={onClose} aria-label="Close" className="absolute right-4 top-3 text-2xl text-[#756b88] hover:text-white">×</button>
        {err && <p className="py-10 text-center text-sm font-bold text-[#ff7a9a]">{err}</p>}
        {!card && !err && <div className="h-48 animate-pulse rounded-2xl bg-[#241d31]" />}
        {card && (
          <>
            <div className="relative flex flex-col items-center text-center">
              <Avatar code={card.playerId} level={card.level} avatar={card.avatar} size={76} />
              <div className="mt-3 flex max-w-full items-center gap-1.5">
                <span data-testid="player-card-name" className="truncate text-lg font-black text-white">{name}</span>
                {card.level != null && <VipTag level={card.level} height={16} />}
              </div>
              <div className="mt-0.5 font-mono text-xs tracking-widest text-[#8f83a8]">{tx.cardId} {formatCode(card.playerId)}</div>
              <div className="mt-3 rounded-full border border-[#f6c453]/40 bg-[#0f0b15]/70 px-4 py-1.5 text-base font-black text-[#f6c453]" data-testid="player-card-balance">
                <SunMark /> {fmt(card.balance)}
              </div>
              <p className={`mt-3 max-w-full whitespace-pre-line break-words text-sm leading-5 ${card.bio ? "text-[#ddd5eb]" : "text-[#756b88]"}`}>{card.bio || tx.cardNoBio}</p>
            </div>
            <div className="relative mt-5 flex justify-center gap-2">
              {card.relation === "self" && <span className="text-xs font-bold text-[#8f83a8]">{tx.cardYou}</span>}
              {card.relation === "closed" && <span className="text-xs font-bold text-[#8f83a8]">{tx.cardClosed}</span>}
              {card.relation === "none" && (
                <button data-testid="player-card-add" disabled={busy} onClick={() => act(() => requestFriend(card.playerId))} className={`${btnMain} flex items-center gap-1.5`}>
                  <span aria-hidden className="text-base leading-none">+</span>👤 {tx.cardAdd}
                </button>
              )}
              {card.relation === "requested" && <span className="cursor-default rounded-xl border border-[#3b2d60] px-4 py-2.5 text-sm font-bold text-[#7ee2a8]">✓ {tx.cardRequested}</span>}
              {card.relation === "incoming" && (
                <button disabled={busy} onClick={() => act(() => respondFriend(card.playerId, true))} className={btnMain}>{tx.cardAccept}</button>
              )}
              {card.relation === "friend" && (
                <>
                  <span className="cursor-default rounded-xl border border-[#3b2d60] px-4 py-2.5 text-sm font-bold text-[#ddd5eb]">🤝 {tx.cardFriend}</span>
                  {wait > 0 ? (
                    <span className="self-center text-[11px] font-bold text-[#756b88]">{tx.waitUntil(waitText(wait))}</span>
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
