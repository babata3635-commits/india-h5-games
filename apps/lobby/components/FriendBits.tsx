"use client";
// 好友相关的共用小组件：头像、送阳光弹窗（好友页和玩家资料卡都用）。
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { friendsText } from "@/lib/friends-text";
import { FriendsError, sendSun, type FriendsOverview } from "@/lib/friends";
import { celebrate } from "@/components/CoinBurst";
import { SunMark, SunText } from "@/components/SunMark";
import { VipAvatar } from "@/components/VipBadge";
import { useBackClose } from "@/lib/back-close";

export const fmt = (n: number) => n.toLocaleString("en-IN");
export const btnMain = "rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-4 py-2.5 text-sm font-black text-white disabled:opacity-50";
export const btnGhost = "rounded-xl border border-[#2f4a82] px-3 py-2 text-xs font-bold text-[#dbe3f4] hover:bg-[#1e3160] disabled:opacity-50";

export function waitText(ms: number) {
  const h = Math.ceil(ms / 3_600_000);
  return h >= 24 ? `${Math.ceil(h / 24)}d` : `${h}h`;
}

/** 头像：用户选的 emoji；没有就用玩家 ID 算一个固定颜色 + 前两位。注册账号带 VIP 头像框 */
export function Avatar({ code, level, avatar, size = 40 }: { code: string; level?: number | null; avatar?: string | null; size?: number }) {
  const hue = [...code].reduce((a, c) => a + c.charCodeAt(0) * 7, 0) % 360;
  const face = (px: number | string) => (
    <span className="grid shrink-0 place-items-center rounded-full font-black text-white" style={{ width: px, height: px, fontSize: avatar ? size * 0.5 : size * 0.32, background: `linear-gradient(135deg, hsl(${hue} 70% 55%), hsl(${(hue + 50) % 360} 70% 40%))` }}>
      {avatar || code.slice(0, 2)}
    </span>
  );
  // 注册账号带 VIP 头像框；游客是普通头像
  return level == null ? face(size) : <VipAvatar level={level} size={size}>{face("100%")}</VipAvatar>;
}

/** 送阳光弹窗：输入数量 → 确认 → 直接赠送。rules 来自 GET /v1/friends 的 transfer。 */
export function GiftModal({ friend, friendName, rules, onClose }: {
  friend: { code: string; level?: number | null; avatar?: string | null };
  friendName: string;
  rules: FriendsOverview["transfer"];
  onClose: (sent: boolean) => void;
}) {
  useBackClose(true, () => onClose(false));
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
    <div className="fixed inset-0 z-[70] grid place-items-end bg-black/75 backdrop-blur-sm sm:place-items-center sm:p-4" onClick={() => onClose(false)}>
      <div data-testid="gift-modal" className="relative w-full max-w-md rounded-t-3xl border border-[#3d5c98] bg-gradient-to-b from-[#1c2c58] to-[#0f1a38] p-6 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => onClose(false)} aria-label="Close" className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-white/15 text-xl font-black leading-none text-white shadow-lg active:scale-95">×</button>
        <div className="flex items-center gap-3">
          <Avatar code={friend.code} level={friend.level} avatar={friend.avatar} />
          <h2 className="text-lg font-black text-white">{tx.giftTitle(friendName)}</h2>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 text-center text-xs">
          <div className="rounded-xl bg-[#0c1530] p-2"><div className="text-[#7183ad]">{tx.canGift}</div><div className="font-black text-[#ffc93c]"><SunMark /> {fmt(rules.transferable)}</div></div>
          <div className="rounded-xl bg-[#0c1530] p-2"><div className="text-[#7183ad]">{tx.leftToday}</div><div className="font-black text-white">{Number.isFinite(leftToday) ? <><SunMark /> {fmt(leftToday)}</> : "∞"}</div></div>
        </div>
        {Number.isFinite(giftsLeft) && <p className="mt-2 text-center text-[11px] text-[#a8b5d6]">{tx.giftsLeft(giftsLeft)}</p>}
        <label className="mt-4 block text-xs font-bold text-[#a8b5d6]">{tx.amount}</label>
        <div className="mt-1 flex items-center rounded-xl border border-[#2f4a82] bg-[#0c1530] px-4 focus-within:border-[#ff8a1f]">
          <span className="text-lg text-[#ffc93c]"><SunMark /></span>
          <input data-testid="gift-amount" inputMode="numeric" value={amount ? String(amount) : ""} onChange={(e) => setAmount(Number(e.target.value.replace(/\D/g, "").slice(0, 10)) || 0)}
            className="w-full bg-transparent px-2 py-3 text-lg font-black text-white outline-none" />
        </div>
        {presets.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {presets.map((v) => (
              <button key={v} onClick={() => setAmount(v)} className={`rounded-full border px-3 py-1 text-xs font-bold ${amount === v ? "border-[#ffc93c] text-[#ffc93c]" : "border-[#2f4a82] text-[#dbe3f4]"}`}>{fmt(v)}</button>
            ))}
            {max >= rules.minAmount && !presets.includes(max) && (
              <button onClick={() => setAmount(max)} className={`rounded-full border px-3 py-1 text-xs font-bold ${amount === max ? "border-[#ffc93c] text-[#ffc93c]" : "border-[#2f4a82] text-[#dbe3f4]"}`}>MAX</button>
            )}
          </div>
        )}
        <p className="mt-2 text-[11px] text-[#7183ad]"><SunText text={tx.rules(fmt(rules.minAmount), fmt(rules.maxAmount), rules.dailySendCap ? fmt(rules.dailySendCap) : "∞")} /></p>
        {err && <p data-testid="gift-error" className="mt-3 text-xs font-bold text-[#ff7a9a]">{err}</p>}
        <button data-testid="gift-submit" disabled={!valid || busy} onClick={() => void submit()} className={`${btnMain} mt-4 w-full py-3`}><SunText text={tx.confirm(fmt(amount || 0))} /></button>
        <p className="mt-3 text-[11px] leading-4 text-[#7183ad]">{tx.giftNote}{rules.paidSunTransferable ? "" : ` ${tx.paidNote}`}</p>
      </div>
    </div>
  );
}
