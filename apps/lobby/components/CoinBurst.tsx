"use client";
// Gold-coin burst animation. Trigger anywhere with: window.dispatchEvent(new CustomEvent("k24:celebrate", { detail: { amount } }))
import { useEffect, useState } from "react";
import { SunMark } from "@/components/SunMark";

export function celebrate(amount?: number) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("k24:celebrate", { detail: { amount } }));
}

type Coin = { id: number; x: number; delay: number; drift: number; size: number };

export default function CoinBurst() {
  const [burst, setBurst] = useState<{ key: number; amount?: number; coins: Coin[] } | null>(null);
  useEffect(() => {
    const onCelebrate = (e: Event) => {
      const amount = (e as CustomEvent).detail?.amount as number | undefined;
      const coins = Array.from({ length: 24 }, (_, i) => ({ id: i, x: 10 + Math.random() * 80, delay: Math.random() * 0.4, drift: (Math.random() - 0.5) * 160, size: 18 + Math.random() * 18 }));
      const key = Date.now();
      setBurst({ key, amount, coins });
      window.setTimeout(() => setBurst((b) => (b && b.key === key ? null : b)), 2200);
    };
    window.addEventListener("k24:celebrate", onCelebrate);
    return () => window.removeEventListener("k24:celebrate", onCelebrate);
  }, []);
  if (!burst) return null;
  return (
    <div key={burst.key} className="pointer-events-none fixed inset-0 z-[70] overflow-hidden" aria-hidden>
      <style>{`@keyframes k24-coin{0%{transform:translate(0,0) scale(.6) rotate(0);opacity:0}15%{opacity:1}100%{transform:translate(var(--drift),-75vh) scale(1.1) rotate(540deg);opacity:0}}@keyframes k24-pop{0%{transform:translate(-50%,10px) scale(.7);opacity:0}20%{transform:translate(-50%,0) scale(1.05);opacity:1}80%{opacity:1}100%{transform:translate(-50%,-20px) scale(1);opacity:0}}`}</style>
      {burst.coins.map((c) => (
        <span key={c.id} className="absolute bottom-0 drop-shadow-[0_0_8px_rgba(246,196,83,.8)]" style={{ left: `${c.x}%`, fontSize: c.size, animation: `k24-coin 1.8s ${c.delay}s cubic-bezier(.2,.7,.3,1) forwards`, opacity: 0, ["--drift" as string]: `${c.drift}px` }}><SunMark /></span>
      ))}
      {burst.amount ? (
        <div className="absolute left-1/2 top-1/3 rounded-full bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-6 py-3 text-lg font-black text-white shadow-[0_0_40px_rgba(231,85,167,.6)]" style={{ animation: "k24-pop 2s ease-out forwards" }}>
          +<SunMark /> {burst.amount.toLocaleString("en-IN")} Sun
        </div>
      ) : null}
    </div>
  );
}
