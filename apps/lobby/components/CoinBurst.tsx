"use client";
// Gold-coin burst animation. Trigger anywhere with: window.dispatchEvent(new CustomEvent("k24:celebrate", { detail: { amount } }))
import { useEffect, useState } from "react";
import { SunMark } from "@/components/SunMark";
import { useI18n, type TKey } from "@/lib/i18n";

/** label：金额下面的一行说明（文案键），例如"游客见面礼"。 */
export function celebrate(amount?: number, label?: TKey) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("k24:celebrate", { detail: { amount, label } }));
}

type Coin = { id: number; x: number; delay: number; drift: number; size: number };

export default function CoinBurst() {
  const { t } = useI18n();
  const [burst, setBurst] = useState<{ key: number; amount?: number; label?: TKey; coins: Coin[] } | null>(null);
  useEffect(() => {
    const onCelebrate = (e: Event) => {
      const amount = (e as CustomEvent).detail?.amount as number | undefined;
      const label = (e as CustomEvent).detail?.label as TKey | undefined;
      const coins = Array.from({ length: 24 }, (_, i) => ({ id: i, x: 10 + Math.random() * 80, delay: Math.random() * 0.4, drift: (Math.random() - 0.5) * 160, size: 18 + Math.random() * 18 }));
      const key = Date.now();
      setBurst({ key, amount, label, coins });
      window.setTimeout(() => setBurst((b) => (b && b.key === key ? null : b)), label ? 3200 : 2200);
    };
    window.addEventListener("k24:celebrate", onCelebrate);
    return () => window.removeEventListener("k24:celebrate", onCelebrate);
  }, []);
  if (!burst) return null;
  return (
    <div key={burst.key} className="pointer-events-none fixed inset-0 z-[70] overflow-hidden" aria-hidden>
      <style>{`@keyframes k24-coin{0%{transform:translate(0,0) scale(.6) rotate(0);opacity:0}15%{opacity:1}100%{transform:translate(var(--drift),-75vh) scale(1.1) rotate(540deg);opacity:0}}@keyframes k24-pop{0%{transform:translate(-50%,10px) scale(.7);opacity:0}20%{transform:translate(-50%,0) scale(1.05);opacity:1}80%{opacity:1}100%{transform:translate(-50%,-20px) scale(1);opacity:0}}`}</style>
      {burst.coins.map((c) => (
        <span key={c.id} className="absolute bottom-0 drop-shadow-[0_0_8px_rgba(255,201,60,.8)]" style={{ left: `${c.x}%`, fontSize: c.size, animation: `k24-coin 1.8s ${c.delay}s cubic-bezier(.2,.7,.3,1) forwards`, opacity: 0, ["--drift" as string]: `${c.drift}px` }}><SunMark /></span>
      ))}
      {burst.amount ? (
        <div className="absolute left-1/2 top-1/3 whitespace-nowrap rounded-3xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-6 py-3 text-center text-lg font-black text-white shadow-[0_0_40px_rgba(255,138,31,.6)]" style={{ animation: `k24-pop ${burst.label ? 3 : 2}s ease-out forwards` }} data-testid="coin-burst">
          {burst.label && <div className="text-xs font-black uppercase tracking-wider text-white/90">🎁 {t(burst.label)}</div>}
          +<SunMark /> {burst.amount.toLocaleString("en-IN")} Sun
        </div>
      ) : null}
    </div>
  );
}
