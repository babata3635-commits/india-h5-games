"use client";
// Sun-value consumables bar shown above every game. Items deduct from the
// player's Sun wallet; insufficient balance jumps to /recharge.
import Link from "next/link";
import { useEffect, useState } from "react";
import { getBalance, spendSun, useStore, type User } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { PAY_ENABLED } from "@/lib/pay-flag";
import { SunMark } from "@/components/SunMark";

export type ItemId = "revive" | "double" | "vip24";
const ITEMS: { id: ItemId; icon: string; price: number; labelEn: string }[] = [
  { id: "revive", icon: "❤️‍🔥", price: 5000, labelEn: "Revive Card" },
  { id: "double", icon: "✨", price: 10000, labelEn: "Double Sun Card" },
  { id: "vip24", icon: "👑", price: 30000, labelEn: "24h Golden VIP" },
];

function activeUntilKey(id: ItemId) { return `k24_item_${id}_until`; }

export default function ItemBar() {
  const { toast } = useUI();
  const balance = useStore(getBalance, 0);
  const user = useStore<User | null>(getUserSafe, null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 30000); return () => window.clearInterval(t); }, []);

  function isActive(id: ItemId) { if (typeof window === "undefined") return false; const until = Number(localStorage.getItem(activeUntilKey(id)) || 0); return until > now; }
  function hoursLeft(id: ItemId) { const until = Number(localStorage.getItem(activeUntilKey(id)) || 0); return Math.max(0, Math.ceil((until - now) / 3600000)); }

  function buy(item: (typeof ITEMS)[number]) {
    if (spendSun(item.price, `Item: ${item.labelEn}`)) {
      if (item.id === "vip24") localStorage.setItem(activeUntilKey("vip24"), String(now + 86400000));
      if (item.id === "revive" && user) {
        // revive cards also land in the backpack on /profile
        const users = JSON.parse(localStorage.getItem("k24_users") || "{}");
        if (users[user.uid]) { users[user.uid].reviveCards = (users[user.uid].reviveCards || 0) + 1; localStorage.setItem("k24_users", JSON.stringify(users)); }
      }
      toast(`${item.labelEn} purchased · −☀ ${item.price.toLocaleString("en-IN")}`);
    } else {
      toast("Not enough Sun. Top up or redeem a Game Key →");
    }
  }

  return (
    <div className="flex items-center gap-2 overflow-x-auto rounded-2xl border border-[#2f4a82] bg-[#14234a] p-2 hide-scrollbar">
      <span className="shrink-0 pl-1 text-lg"><SunMark /> <span className="align-middle text-xs font-black text-[#ffc93c]">{balance.toLocaleString("en-IN")}</span></span>
      {ITEMS.map((item) => {
        const active = item.id === "vip24" && isActive("vip24");
        return (
          <button key={item.id} disabled={active} onClick={() => buy(item)} className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-black transition-colors ${active ? "border-[#ffc93c] bg-[#2a1d12] text-[#ffc93c]" : "border-[#2f4a82] bg-[#0c1530] text-[#dbe3f4] hover:border-[#ff8a1f]"}`}>
            <span className="text-base">{item.icon}</span>
            <span className="whitespace-nowrap">{item.labelEn}</span>
            {active ? <span className="text-[10px] text-[#ffc93c]">{hoursLeft("vip24")}h</span> : <span className="text-[10px] font-bold text-[#ffc93c]"><SunMark />{item.price / 1000}k</span>}
          </button>
        );
      })}
      {balance < 5000 && <Link href={PAY_ENABLED ? "/recharge" : "/recharge#redeem"} className="ml-auto shrink-0 rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-3 py-2 text-xs font-black text-white">{PAY_ENABLED ? "Top up" : "Get Sun"}</Link>}
    </div>
  );
}
function getUserSafe() { if (typeof window === "undefined") return null; const uid = localStorage.getItem("k24_session"); if (!uid) return null; return JSON.parse(localStorage.getItem("k24_users") || "{}")[uid] || null; }
