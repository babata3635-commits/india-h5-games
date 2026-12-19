"use client";
// Cricket Super Over Predictor — a Sun-value prediction game with realistic
// T20 outcome probabilities. Bet, pick an outcome, watch the ball resolve.
import { useEffect, useRef, useState } from "react";
import { getBalance, getUser, addSun, spendSun } from "@/lib/store";
import { celebrate } from "@/components/CoinBurst";
import { useUI } from "@/lib/ui";
import { SunMark } from "@/components/SunMark";

type Outcome = "four" | "six" | "single" | "wicket";
// Rough T20 ball-by-ball distribution, varied by bowler type.
const SCENARIOS: { name: string; emoji: string; weights: Record<Outcome, number> }[] = [
  { name: "Fast bowler · pace on", emoji: "🔥", weights: { four: 0.16, six: 0.09, single: 0.63, wicket: 0.12 } },
  { name: "Spin · middle overs", emoji: "🌀", weights: { four: 0.12, six: 0.07, single: 0.72, wicket: 0.09 } },
  { name: "Death overs · yorkers", emoji: "💀", weights: { four: 0.14, six: 0.12, single: 0.55, wicket: 0.19 } },
];
const OPTIONS: { id: Outcome; label: string; odds: number; color: string }[] = [
  { id: "six", label: "SIX 🚀", odds: 8.5, color: "#e755a7" },
  { id: "four", label: "BOUNDARY 4", odds: 5.0, color: "#38e1ff" },
  { id: "single", label: "SINGLE 1", odds: 1.6, color: "#7ee2a8" },
  { id: "wicket", label: "WICKET 💥", odds: 7.0, color: "#ff7a45" },
];
const BETS = [1000, 5000, 10000];

function weightedPick(w: Record<Outcome, number>): Outcome {
  const r = Math.random();
  let acc = 0;
  for (const k of ["four", "six", "single", "wicket"] as Outcome[]) { acc += w[k]; if (r <= acc) return k; }
  return "single";
}

export default function SuperOverPredictor() {
  const { toast } = useUI();
  const balanceRef = useRef(0);
  const [balance, setBalance] = useState(0);
  const [bet, setBet] = useState(1000);
  const [pick, setPick] = useState<Outcome | null>(null);
  const [ball, setBall] = useState<{ n: number; scenario: (typeof SCENARIOS)[number]; result: Outcome; won: boolean; payout: number } | null>(null);
  const [rolling, setRolling] = useState(false);
  const [form, setForm] = useState<{ n: number; result: Outcome; won: boolean }[]>([]);

  useEffect(() => { setBalance(getBalance()); const s = () => setBalance(getBalance()); window.addEventListener("k24:store", s); return () => window.removeEventListener("k24:store", s); }, []);
  balanceRef.current = balance;

  function play() {
    if (!pick || rolling) return;
    if (!spendSun(bet, `Bet ₹${bet >= 1000 ? bet / 1000 : bet}k Super Over — ${pick}`)) { toast("Not enough Sun. Top up first."); return; }
    setRolling(true);
    const scenario = SCENARIOS[Math.floor(Math.random() * SCENARIOS.length)];
    window.setTimeout(() => {
      const result = weightedPick(scenario.weights);
      const opt = OPTIONS.find((o) => o.id === pick)!;
      const won = result === pick;
      const payout = won ? Math.round(bet * opt.odds) : 0;
      if (won) { addSun(payout, { type: "win", note: `Super Over win — ${pick} @ ${opt.odds}x` }); celebrate(payout); }
      setBall({ n: Date.now(), scenario, result, won, payout });
      setForm((f) => [{ n: f.length + 1, result, won }, ...f].slice(0, 8));
      setRolling(false);
    }, 1400);
  }

  const resultLabel: Record<Outcome, string> = { four: "BOUNDARY +4", six: "SIX!", single: "SINGLE", wicket: "WICKET!" };

  return (
    <div className="mx-auto max-w-lg rounded-3xl border border-[#3b2d60] bg-gradient-to-b from-[#141a33] to-[#0f0b15] p-5 text-white">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-black"> Cricket Super Over Predictor</h2>
        <span className="rounded-full bg-[#0f0b15] px-3 py-1 text-xs font-black text-[#f6c453]"><SunMark /> {balance.toLocaleString("en-IN")}</span>
      </div>
      <p className="mt-1 text-xs text-[#8f83a8]">Pick the next ball and play your Sun · odds follow real T20 chances</p>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {OPTIONS.map((o) => (
          <button key={o.id} onClick={() => setPick(o.id)} disabled={rolling} className={`rounded-xl border px-2 py-3 text-center transition-all ${pick === o.id ? "scale-[1.03] border-transparent shadow-lg" : "border-[#3b2d60] hover:border-[#e755a7]"}`} style={pick === o.id ? { background: `${o.color}22`, borderColor: o.color } : undefined}>
            <span className="block text-xs font-black">{o.label}</span>
            <span className="block text-[10px] font-bold" style={{ color: o.color }}>{o.odds}x</span>
          </button>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {BETS.map((b) => (
          <button key={b} onClick={() => setBet(b)} disabled={rolling} className={`rounded-xl border py-2 text-xs font-black ${bet === b ? "border-[#f6c453] bg-[#2a1d12] text-[#f6c453]" : "border-[#3b2d60] text-[#aaa0bf]"}`}><SunMark /> {b.toLocaleString("en-IN")}</button>
        ))}
      </div>

      <button onClick={play} disabled={!pick || rolling} className="mt-4 w-full rounded-2xl bg-gradient-to-r from-[#f6c453] to-[#e755a7] py-4 text-sm font-black text-white disabled:opacity-50">
        {rolling ? "Bowling…" : pick ? <>Play <SunMark /> {bet.toLocaleString("en-IN")} · Bowl</> : "Pick an outcome first"}
      </button>

      {ball && !rolling && (
        <div className={`mt-4 rounded-2xl border p-4 text-center ${ball.won ? "border-[#7ee2a8] bg-[#12291c]" : "border-[#ff7a9a]/50 bg-[#2a1219]"}`}>
          <div className="text-3xl">{ball.scenario.emoji}</div>
          <div className="mt-1 text-xs font-bold text-[#8f83a8]">{ball.scenario.name}</div>
          <div className="mt-2 text-2xl font-black">{resultLabel[ball.result]}</div>
          <div className={`mt-1 text-sm font-black ${ball.won ? "text-[#7ee2a8]" : "text-[#ff7a9a]"}`}>{ball.won ? <>YOU WIN +<SunMark /> {ball.payout.toLocaleString("en-IN")}</> : "Missed this one. Try the next ball."}</div>
        </div>
      )}

      {form.length > 0 && (
        <div className="mt-4 flex items-center gap-1.5">
          <span className="mr-1 text-[10px] font-bold text-[#8f83a8]">History</span>
          {form.map((f) => <span key={f.n} title={`#${f.n} ${resultLabel[f.result]}`} className={`grid h-6 w-6 place-items-center rounded-full text-[10px] font-black ${f.won ? "bg-[#12291c] text-[#7ee2a8] ring-1 ring-[#7ee2a8]" : "bg-[#2a1219] text-[#ff7a9a]"}`}>{f.result === "six" ? "6" : f.result === "four" ? "4" : f.result === "wicket" ? "W" : "1"}</span>)}
        </div>
      )}
      <p className="mt-4 text-center text-[10px] text-[#756b88]">Free-to-Play · Virtual Sun only · No real-money play</p>
    </div>
  );
}
