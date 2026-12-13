"use client";
import { useEffect, useState } from "react";
import { addSun, getBalance, isFirstRechargeUsed, markFirstRechargeUsed, validateRedeemKey, getRedeemedKeys, rememberRedeemedKey } from "@/lib/sun";

const TIERS = [
  { inr: 50, sun: 150000, tag: "300% Bonus", first: true },
  { inr: 100, sun: 100000, tag: "1:1000" },
  { inr: 200, sun: 200000, tag: "1:1000" },
  { inr: 500, sun: 600000, tag: "+100,000 Bonus" },
  { inr: 1000, sun: 1000000 },
  { inr: 2000, sun: 2000000 },
  { inr: 5000, sun: 10000000, tag: "2X Double Sun", best: true }
];
const GATEWAYS = ["UPI", "Paytm", "PhonePe", "Razorpay", "Cashfree"];

export default function RechargePage() {
  const [balance, setBalance] = useState(0);
  const [firstUsed, setFirstUsed] = useState(false);
  const [selected, setSelected] = useState<typeof TIERS[number] | null>(null);
  const [gateway, setGateway] = useState<string>("UPI");
  const [toast, setToast] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [keyMsg, setKeyMsg] = useState("");
  const [celebrate, setCelebrate] = useState(0);

  useEffect(() => { setBalance(getBalance()); setFirstUsed(isFirstRechargeUsed()); }, []);
  function notify(text: string) { setToast(text); window.setTimeout(() => setToast(""), 2600); }

  async function pay(tier: typeof TIERS[number]) {
    if (tier.first && firstUsed) return;
    await fetch("/api/payment/create-order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ amount: tier.inr, gateway }) });
    const next = addSun(tier.sun);
    if (tier.first) { markFirstRechargeUsed(); setFirstUsed(true); }
    setBalance(next); setSelected(null); setCelebrate(c => c + 1);
    notify(`Payment simulated — ${tier.sun.toLocaleString("en-IN")} Sun added to your wallet.`);
  }

  function redeem() {
    const key = keyInput.trim().toUpperCase();
    if (getRedeemedKeys().includes(key)) { setKeyMsg("This key has already been redeemed on this device."); return; }
    const result = validateRedeemKey(key);
    if (!result.ok) { setKeyMsg(result.reason || "Invalid key."); return; }
    rememberRedeemedKey(key);
    const next = addSun(result.amount!);
    setBalance(next); setKeyInput(""); setCelebrate(c => c + 1);
    setKeyMsg(`Success — ${result.amount!.toLocaleString("en-IN")} Sun credited.`);
  }

  return (
    <main className="mx-auto max-w-4xl px-4 pb-16 pt-8 sm:px-6">
      {celebrate > 0 && <div key={celebrate} className="pointer-events-none fixed inset-x-0 top-16 z-50 mx-auto w-fit rounded-full bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-6 py-3 text-sm font-black text-white shadow-2xl">☀ Sun credited!</div>}
      {toast && <div className="fixed inset-x-0 top-16 z-50 mx-auto w-fit rounded-full bg-[#241d31] px-5 py-3 text-xs font-bold text-[#f6c453] shadow-xl">{toast}</div>}

      <h1 className="text-3xl font-black tracking-[-.05em] text-white sm:text-4xl">Recharge Center</h1>
      <p className="mt-2 text-sm text-[#aaa0bf]">Current balance: <span className="font-black text-[#f6c453]">☀ {balance.toLocaleString("en-IN")} Sun</span></p>

      <section className="mt-6 rounded-2xl border border-[#3b2d60] bg-[#17131f] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-[#f6c453]">Redeem Short Drama Sun Key</h2>
            <p className="mt-1 text-xs text-[#aaa0bf]">Only ₹100 (KH100, 100,000 Sun) and ₹200 (KH200, 200,000 Sun) keys from the drama site are accepted.</p>
          </div>
        </div>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input value={keyInput} onChange={(e) => setKeyInput(e.target.value)} placeholder="KH100-XXXX / KH200-XXXX" className="w-full rounded-xl border border-[#3b2d60] bg-[#0f0b15] px-4 py-3 text-sm text-white outline-none placeholder:text-[#756b88]" />
          <button onClick={redeem} className="rounded-xl bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-6 py-3 text-sm font-black text-white">Redeem</button>
        </div>
        {keyMsg && <p className="mt-3 text-xs font-bold text-[#e755a7]">{keyMsg}</p>}
        {getRedeemedKeys().length > 0 && <p className="mt-2 text-[10px] text-[#756b88]">Redeemed on this device: {getRedeemedKeys().join(", ")}</p>}
      </section>

      <section className="mt-6 rounded-2xl border border-[#29233a] bg-[#17131f] p-5">
        <h2 className="text-lg font-black text-white">Exchange rate</h2>
        <p className="mt-1 text-sm text-[#aaa0bf]">Standard rate: <span className="font-black text-white">1 INR = 1,000 Sun</span>. Bonus tiers add extra Sun on top.</p>
      </section>

      <section className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TIERS.map((tier) => {
          const claimed = tier.first && firstUsed;
          return (
            <button key={tier.inr} disabled={claimed} onClick={() => setSelected(tier)} className={`relative overflow-hidden rounded-2xl border p-5 text-left transition-transform ${claimed ? "cursor-not-allowed border-[#29233a] bg-[#141019] opacity-60" : "border-[#3b2d60] bg-[#17131f] hover:-translate-y-1 hover:border-[#e755a7]"}`}>
              {tier.best && !claimed && <span className="absolute right-3 top-3 rounded-full bg-[#e755a7] px-2 py-1 text-[10px] font-black text-white">Best value</span>}
              {tier.tag && !claimed && <span className="absolute left-3 top-3 rounded-full bg-[#f6c453] px-2 py-1 text-[10px] font-black text-[#241426]">{tier.tag}</span>}
              {claimed && <span className="absolute left-3 top-3 rounded-full bg-[#29233a] px-2 py-1 text-[10px] font-black text-[#aaa0bf]">Claimed</span>}
              <div className="mt-8 text-2xl font-black text-white">₹{tier.inr.toLocaleString("en-IN")} INR</div>
              <div className="mt-1 text-sm font-bold text-[#f6c453]">☀ {tier.sun.toLocaleString("en-IN")} Sun</div>
              <div className="mt-4 text-xs font-bold text-[#aaa0bf]">{claimed ? "First top-up already used" : tier.first ? "First top-up only" : "Tap to recharge"}</div>
            </button>
          );
        })}
      </section>

      {selected && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={() => setSelected(null)}>
          <div className="w-full max-w-sm rounded-2xl border border-[#3b2d60] bg-[#17131f] p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-black text-white">Pay ₹{selected.inr.toLocaleString("en-IN")} INR</h3>
            <p className="mt-1 text-xs text-[#aaa0bf]">Receive ☀ {selected.sun.toLocaleString("en-IN")} Sun</p>
            <div className="mt-4 space-y-2">
              {GATEWAYS.map((g) => <button key={g} onClick={() => setGateway(g)} className={`w-full rounded-xl border px-4 py-3 text-left text-sm font-bold ${gateway === g ? "border-[#e755a7] bg-[#241d31] text-white" : "border-[#3b2d60] bg-[#0f0b15] text-[#aaa0bf]"}`}>{g}</button>)}
            </div>
            <button onClick={() => pay(selected)} className="mt-5 w-full rounded-xl bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-5 py-4 text-sm font-black text-white">Simulate Payment Success</button>
            <p className="mt-3 text-[10px] leading-4 text-[#756b88]">Dev test button — real UPI / Paytm / PhonePe / Razorpay / Cashfree checkout plugs into POST /api/payment/create-order.</p>
          </div>
        </div>
      )}
    </main>
  );
}
