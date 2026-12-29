"use client";
import { useEffect, useState } from "react";
import { addSun, getBalance, getRedeemedKeys, getUser, isFirstRechargeUsed, markFirstRechargeUsed, redeemKeyAsync, useStore } from "@/lib/store";
import { SERVER_WALLET } from "@/lib/server-wallet";
import { PAY_ENABLED } from "@/lib/pay-flag";
import { METHOD_INFO, canShowMethod, createOrder, getCatalog, waitForOrder, type PayCatalog, type PayMethodId, type PayPackage } from "@/lib/pay";
import { KEY_PLACEHOLDER, redeemErrorText } from "@/lib/redeem-text";
import { SafeInput } from "@/components/SafeInput";
import { celebrate } from "@/components/CoinBurst";
import { useI18n } from "@/lib/i18n";
import { SunMark, SunText } from "@/components/SunMark";
import { useBackClose } from "@/lib/back-close";

const TIERS = [
  { inr: 50, sun: 150000, tag: "300% Bonus · 1x only", first: true },
  { inr: 100, sun: 100000, tag: "Drama Key tier" },
  { inr: 200, sun: 200000, tag: "Drama Key tier" },
  { inr: 500, sun: 600000, tag: "+100,000 Bonus" },
  { inr: 1000, sun: 1000000 },
  { inr: 2000, sun: 2000000 },
  { inr: 5000, sun: 10000000, tag: "2X Double Sun", best: true },
] as const;
type Tier = (typeof TIERS)[number];
const GATEWAYS = [
  { id: "upi", label: "UPI", hint: "GPay · BHIM · any UPI app" },
  { id: "paytm", label: "Paytm", hint: "Wallet / UPI" },
  { id: "phonepe", label: "PhonePe", hint: "UPI / Wallet" },
  { id: "razorpay", label: "Razorpay", hint: "Cards · NetBanking · UPI" },
];

const PAY_TEXT: Record<string, Record<string, string>> = {
  en: { getSun: "Get Sun", getSunSub: "Redeem a Game Key from Dramapx to get Sun, then use it in games.", soon2: "Coming soon", soon: "Payments are not open yet. Redeem a Game Key to get Sun.", waiting: "Confirming your payment…", pending: "Payment not confirmed yet. If you paid, your Sun will arrive automatically within a few minutes.", cancelled: "Payment cancelled.", failed: "Payment failed or expired. You were not charged Sun.", error: "Could not start the payment. Please try again.", test: "TEST MODE · no real money is charged", usd: "Charged in USD", min: "Not available for this pack" },
  hi: { getSun: "Sun पाएं", getSunSub: "Dramapx से मिली Game Key रिडीम करके Sun पाएं और गेम में इस्तेमाल करें।", soon2: "जल्द आ रहा है", soon: "भुगतान अभी शुरू नहीं हुआ है। Sun पाने के लिए Game Key रिडीम करें।", waiting: "आपका भुगतान कन्फ़र्म हो रहा है…", pending: "भुगतान अभी कन्फ़र्म नहीं हुआ। अगर आपने भुगतान किया है तो कुछ मिनटों में Sun अपने आप आ जाएगा।", cancelled: "भुगतान रद्द किया गया।", failed: "भुगतान विफल या समाप्त हो गया।", error: "भुगतान शुरू नहीं हो सका। फिर से कोशिश करें।", test: "टेस्ट मोड · कोई असली पैसा नहीं कटेगा", usd: "USD में चार्ज होगा", min: "इस पैक के लिए उपलब्ध नहीं" },
  hl: { getSun: "Sun lo", getSunSub: "Dramapx se mili Game Key redeem karke Sun lo, phir games mein use karo.", soon2: "Jaldi aa raha hai", soon: "Payments abhi shuru nahi hue hain. Sun paane ke liye Game Key redeem karo.", waiting: "Tumhara payment confirm ho raha hai…", pending: "Payment abhi confirm nahi hua. Agar tumne pay kiya hai, to Sun kuch minute mein apne aap aa jayega.", cancelled: "Payment cancel ho gaya.", failed: "Payment fail ya expire ho gaya. Tumhara Sun nahi kata.", error: "Payment start nahi ho paya. Phir try karo.", test: "TEST MODE · koi real paisa nahi katega", usd: "USD mein charge hoga", min: "Is pack ke liye available nahi" },
};

export default function RechargePage() {
  const { t, lang } = useI18n();
  const balance = useStore(getBalance, 0);
  const firstUsed = useStore(isFirstRechargeUsed, false);
  const redeemed = useStore(getRedeemedKeys, [] as string[]);
  const [selected, setSelected] = useState<Tier | null>(null);
  const [gateway, setGateway] = useState("upi");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [keyRound, setKeyRound] = useState(0); // 兑换成功后 +1，让输入框重新挂载清空
  const [keyMsg, setKeyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [catalog, setCatalog] = useState<PayCatalog | null>(null);
  const [pkg, setPkg] = useState<PayPackage | null>(null);
  const [method, setMethod] = useState<PayMethodId | null>(null);
  useBackClose(!!pkg || !!selected, () => { setPkg(null); setSelected(null); });
  const [payNote, setPayNote] = useState("");
  const tx = PAY_TEXT[lang] ?? PAY_TEXT.en!;

  // 服务端钱包：档位和支付方式都从 sun-api 取；从支付页跳回来时等服务端确认到账
  useEffect(() => {
    if (!SERVER_WALLET || !PAY_ENABLED) return;
    const loadCatalog = () => getCatalog().then(setCatalog).catch((e) => console.warn("[khelo24] pay catalog failed", e));
    void loadCatalog();
    const q = new URLSearchParams(window.location.search);
    const orderId = q.get("order");
    const back = q.get("pay");
    if (!orderId || !back) return;
    window.history.replaceState(null, "", "/recharge");
    if (back === "cancel") { notify(tx.cancelled); return; }
    setPayNote(tx.waiting);
    waitForOrder(orderId)
      .then((o) => {
        if (o.status === "paid") { setPayNote(""); celebrate(o.sun); notify(`${t("paySuccess")} +☀ ${o.sun.toLocaleString("en-IN")} ${t("sunUnit")}`); void loadCatalog(); }
        else setPayNote(o.status === "created" ? tx.pending : tx.failed);
      })
      .catch(() => setPayNote(tx.pending));
    // 只在进入页面时执行一次
  }, []);

  async function startPay(p: PayPackage, m: PayMethodId) {
    if (busy) return;
    setBusy(true);
    try {
      const o = await createOrder(p.id, m);
      if (o.checkoutUrl) { window.location.assign(o.checkoutUrl); return; }
      notify(tx.error);
    } catch {
      notify(tx.error);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (window.location.hash === "#redeem") window.setTimeout(() => document.getElementById("redeem")?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
  }, []);
  function notify(text: string) { setToast(text); window.setTimeout(() => setToast(""), 2800); }

  async function pay(tier: Tier) {
    if (("first" in tier && tier.first && firstUsed) || busy) return;
    // 服务端钱包走 startPay；这里只剩没有后端时的本地演示
    if (SERVER_WALLET) { setSelected(null); notify(tx.soon); return; }
    setBusy(true);
    try {
      let orderId = "SIM";
      try {
        const res = await fetch("/api/payment/create-order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ amount: tier.inr, gateway, uid: getUser()?.uid }) });
        const order = await res.json().catch(() => ({}));
        if (order?.orderId) orderId = order.orderId;
      } catch { /* gateway not connected yet — demo credit continues */ }
      addSun(tier.sun, { type: "recharge", inr: tier.inr, note: `₹${tier.inr} via ${GATEWAYS.find((g) => g.id === gateway)?.label} · ${orderId}` });
      if ("first" in tier && tier.first) markFirstRechargeUsed();
      setSelected(null);
      celebrate(tier.sun);
      notify(`${t("paySuccess")} +☀ ${tier.sun.toLocaleString("en-IN")} ${t("sunUnit")}`);
    } finally { setBusy(false); }
  }

  async function redeem() {
    const key = keyInput.trim().toUpperCase();
    if (!key || busy) return;
    setBusy(true);
    const result = await redeemKeyAsync(key);
    setBusy(false);
    if (!result.ok || !result.amount) { setKeyMsg({ ok: false, text: redeemErrorText(lang, result.code) }); return; }
    setKeyInput("");
    setKeyRound((n) => n + 1);
    celebrate(result.amount + (result.vipBonus ?? 0));
    setKeyMsg({ ok: true, text: `+☀ ${result.amount.toLocaleString("en-IN")}${result.vipBonus ? ` + ☀ ${result.vipBonus.toLocaleString("en-IN")} ${t("vipRedeemBonus")}` : ""} — ${t("redeemOk")}` });
  }

  return (
    <main className="mx-auto max-w-5xl px-4 pb-16 pt-8 sm:px-6">
      {toast && <div className="fixed inset-x-0 top-20 z-[70] mx-auto w-fit rounded-full border border-[#2f4a82] bg-[#1e3160] px-5 py-3 text-xs font-bold text-[#ffc93c] shadow-xl"><SunText text={toast} /></div>}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {PAY_ENABLED ? (
            <>
              <h1 className="text-3xl font-black tracking-[-.05em] text-white sm:text-4xl">Recharge Center</h1>
              <p className="mt-2 text-sm text-[#a8b5d6]">Standard rate <span className="font-black text-white">1 INR = 1,000 Sun</span> · bonus tiers add extra Sun.</p>
            </>
          ) : (
            <>
              <h1 className="text-3xl font-black tracking-[-.05em] text-white sm:text-4xl">{tx.getSun}</h1>
              <p className="mt-2 text-sm text-[#a8b5d6]">{tx.getSunSub}</p>
              <p data-testid="recharge-sun-note" className="mt-2 text-[11px] leading-4 text-[#a8b5d6]">{t("sunNote")}</p>
            </>
          )}
        </div>
        <div className="rounded-2xl border border-[#2f4a82] bg-[#14234a] px-5 py-3">
          <div className="text-[10px] font-bold uppercase tracking-widest text-[#7183ad]">Wallet</div>
          <div className="text-2xl font-black text-[#ffc93c]"><SunMark /> {balance.toLocaleString("en-IN")}</div>
        </div>
      </div>

      {SERVER_WALLET && catalog?.testMode && <p data-testid="pay-test-mode" className="mt-4 w-fit rounded-full bg-[#ffc93c] px-3 py-1 text-[10px] font-black text-[#241426]">{tx.test}</p>}
      {payNote && <p data-testid="pay-note" className="mt-4 rounded-xl border border-[#2f4a82] bg-[#14234a] px-4 py-3 text-xs font-bold text-[#ffc93c]">{payNote}</p>}

      {!PAY_ENABLED ? null : SERVER_WALLET ? (
        <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(catalog?.packages ?? []).map((p) => {
            const claimed = !p.available;
            return (
              <button key={p.id} data-testid="recharge-tier" disabled={claimed || !catalog} onClick={() => { setPkg(p); setMethod(null); }} className={`relative overflow-hidden rounded-2xl border p-5 text-left transition-all disabled:cursor-not-allowed ${claimed ? "border-[#253a68] bg-[#141019] opacity-60" : p.firstOnly ? "border-[#ffc93c] bg-gradient-to-br from-[#2a1d12] to-[#14234a] hover:-translate-y-1 shadow-[0_0_24px_rgba(255,201,60,.25)]" : "border-[#2f4a82] bg-[#14234a] hover:-translate-y-1 hover:border-[#ff8a1f]"}`}>
                {p.best && !claimed && <span className="absolute right-3 top-3 rounded-full bg-[#ff8a1f] px-2 py-1 text-[10px] font-black text-white">Best value</span>}
                {p.bonus > 0 && !claimed && <span className="absolute left-3 top-3 rounded-full bg-[#ffc93c] px-2 py-1 text-[10px] font-black text-[#241426]">+{p.bonus.toLocaleString("en-IN")} Bonus{p.firstOnly ? " · 1x only" : ""}</span>}
                {claimed && <span className="absolute left-3 top-3 rounded-full bg-[#253a68] px-2 py-1 text-[10px] font-black text-[#a8b5d6]">Claimed</span>}
                <div className="mt-8 text-2xl font-black text-white">₹{p.inr.toLocaleString("en-IN")}</div>
                <div className="mt-1 text-sm font-bold text-[#ffc93c]">☀ {p.sun.toLocaleString("en-IN")} Sun</div>
                <div className="mt-4 text-xs font-bold text-[#a8b5d6]">{claimed ? "First top-up already used" : p.firstOnly ? "First top-up only" : "Tap to recharge"}</div>
              </button>
            );
          })}
        </section>
      ) : (
      <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {TIERS.map((tier) => {
          const isFirst = "first" in tier && tier.first;
          const claimed = isFirst && firstUsed;
          return (
            <button key={tier.inr} data-testid="recharge-tier" disabled={claimed} onClick={() => setSelected(tier)} className={`relative overflow-hidden rounded-2xl border p-5 text-left transition-all ${claimed ? "cursor-not-allowed border-[#253a68] bg-[#141019] opacity-60" : isFirst ? "border-[#ffc93c] bg-gradient-to-br from-[#2a1d12] to-[#14234a] hover:-translate-y-1 shadow-[0_0_24px_rgba(255,201,60,.25)]" : "border-[#2f4a82] bg-[#14234a] hover:-translate-y-1 hover:border-[#ff8a1f]"}`}>
              {"best" in tier && tier.best && !claimed && <span className="absolute right-3 top-3 rounded-full bg-[#ff8a1f] px-2 py-1 text-[10px] font-black text-white">Best value</span>}
              {"tag" in tier && tier.tag && !claimed && <span className="absolute left-3 top-3 rounded-full bg-[#ffc93c] px-2 py-1 text-[10px] font-black text-[#241426]">{tier.tag}</span>}
              {claimed && <span className="absolute left-3 top-3 rounded-full bg-[#253a68] px-2 py-1 text-[10px] font-black text-[#a8b5d6]">Claimed</span>}
              <div className="mt-8 text-2xl font-black text-white">₹{tier.inr.toLocaleString("en-IN")}</div>
              <div className="mt-1 text-sm font-bold text-[#ffc93c]"><SunMark /> {tier.sun.toLocaleString("en-IN")} Sun</div>
              <div className="mt-4 text-xs font-bold text-[#a8b5d6]">{claimed ? "First top-up already used" : isFirst ? "First top-up only" : "Tap to recharge"}</div>
            </button>
          );
        })}
      </section>
      )}

      <section id="redeem" className="mt-8 scroll-mt-28 rounded-2xl border border-[#2f4a82] bg-gradient-to-br from-[#1d1430] to-[#14234a] p-5 sm:p-6">
        <h2 className="text-lg font-black text-[#ffc93c]">🎁 {t("redeemTitle")}</h2>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <SafeInput key={keyRound} onText={setKeyInput} onKeyDown={(e) => { if (e.key === "Enter") void redeem(); }} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder={SERVER_WALLET ? KEY_PLACEHOLDER.server : KEY_PLACEHOLDER.local} className="w-full rounded-xl border border-[#2f4a82] bg-[#0c1530] px-4 py-3 font-mono text-sm uppercase tracking-widest text-white outline-none placeholder:text-[#7183ad] focus:border-[#ff8a1f]" />
          <button onClick={redeem} className="rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-6 py-3 text-sm font-black text-white">{t("redeemBtn")}</button>
        </div>
        {keyMsg && <p className={`mt-3 text-xs font-bold ${keyMsg.ok ? "text-[#7ee2a8]" : "text-[#ff7a9a]"}`}><SunText text={keyMsg.text} /></p>}
        {redeemed.length > 0 && <p className="mt-2 text-[10px] text-[#7183ad]">Redeemed on this device: {redeemed.join(", ")}</p>}
      </section>

      {pkg && catalog && (
        <div className="fixed inset-0 z-[60] grid place-items-end bg-black/70 p-0 sm:place-items-center sm:p-4" onClick={() => setPkg(null)}>
          <div data-testid="pay-sheet" className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-t-3xl border border-[#2f4a82] bg-[#14234a] p-6 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-black text-white">{t("pay")} ₹{pkg.inr.toLocaleString("en-IN")}</h3>
                <p className="mt-1 text-xs text-[#a8b5d6]">{t("receive")} ☀ {pkg.sun.toLocaleString("en-IN")} {t("sunUnit")}</p>
              </div>
              <button onClick={() => setPkg(null)} className="text-xl text-[#7183ad]" aria-label="Close">×</button>
            </div>
            <div className="mt-4 space-y-2">
              {catalog.methods.filter((m) => canShowMethod(m.id)).map((m) => {
                const info = METHOD_INFO[m.id];
                const price = m.currency === "USD" ? pkg.usd : pkg.inr;
                const tooSmall = Math.round(price * 100) < m.minMinor;
                const off = !m.available || tooSmall;
                const active = method === m.id && !off;
                return (
                  <button key={m.id} data-testid={`pay-method-${m.id}`} disabled={off} aria-disabled={off} onClick={() => setMethod(m.id)} className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left disabled:cursor-not-allowed disabled:opacity-40 disabled:grayscale ${active ? "border-[#ff8a1f] bg-[#1e3160]" : "border-[#2f4a82] bg-[#0c1530]"}`}>
                    <span className="w-6 text-center text-lg">{info.icon}</span>
                    <span className="min-w-0 flex-1"><span className="block text-sm font-black text-white">{info.label}</span><span className="text-[10px] text-[#7183ad]">{!m.available ? tx.soon2 : tooSmall ? tx.min : info.hint}</span></span>
                    <span className="text-right text-xs font-black text-[#ffc93c]">{m.currency === "USD" ? `$${pkg.usd.toFixed(2)}` : `₹${pkg.inr.toLocaleString("en-IN")}`}</span>
                  </button>
                );
              })}
            </div>
            {catalog.testMode && <p className="mt-3 text-[10px] font-bold text-[#ffc93c]">{tx.test}</p>}
            <button data-testid="recharge-pay" disabled={busy || !method || !catalog.methods.some((m) => m.id === method && m.available)} onClick={() => method && startPay(pkg, method)} className="mt-5 w-full rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-5 py-4 text-sm font-black text-white disabled:opacity-60">{busy ? t("payProcessing") : t("pay")}</button>
          </div>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-[60] grid place-items-end bg-black/70 p-0 sm:place-items-center sm:p-4" onClick={() => setSelected(null)}>
          <div className="w-full max-w-sm rounded-t-3xl border border-[#2f4a82] bg-[#14234a] p-6 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-black text-white">{t("pay")} ₹{selected.inr.toLocaleString("en-IN")} INR</h3>
                <p className="mt-1 text-xs text-[#a8b5d6]">{t("receive")} <SunMark /> {selected.sun.toLocaleString("en-IN")} {t("sunUnit")}</p>
              </div>
              <button onClick={() => setSelected(null)} className="text-xl text-[#7183ad]" aria-label="Close">×</button>
            </div>
            <div className="mt-4 space-y-2">
              {GATEWAYS.map((g) => (
                <button key={g.id} onClick={() => setGateway(g.id)} className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left ${gateway === g.id ? "border-[#ff8a1f] bg-[#1e3160]" : "border-[#2f4a82] bg-[#0c1530]"}`}>
                  <span><span className="block text-sm font-black text-white">{g.label}</span><span className="text-[10px] text-[#7183ad]">{g.hint}</span></span>
                  <span className={`h-4 w-4 rounded-full border-2 ${gateway === g.id ? "border-[#ff8a1f] bg-[#ff8a1f]" : "border-[#2f4a82]"}`} />
                </button>
              ))}
            </div>
            <button data-testid="recharge-pay" disabled={busy} onClick={() => pay(selected)} className="mt-5 w-full rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-5 py-4 text-sm font-black text-white disabled:opacity-60">{busy ? t("payProcessing") : t("pay")}</button>
          </div>
        </div>
      )}
    </main>
  );
}
