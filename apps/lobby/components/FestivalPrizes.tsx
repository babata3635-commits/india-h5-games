"use client";
// 节日活动·实物奖：「我的奖品」列表和收货信息表单（嵌在砸金蛋弹窗里）。
// 中了实物不进钱包，服务端记一条领奖记录（绑定账号，不能转给别人）；玩家在这里填地址，后台「实物发放」里发货。
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { SafeInput } from "@/components/SafeInput";
import { fetchClaims, submitAddress, type ClaimAddress, type FestivalClaim } from "@/lib/festival";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";

const TEXT = {
  en: {
    mine: "My prizes", back: "Back", empty: "No prizes yet.", retry: "Try again", error: "Something went wrong. Try again.",
    pending: "Tell us where to send it", submitted: "Details received. We will send it soon.", shipped: "Sent", rejected: "Not approved",
    claim: "Claim", claimed: "Claimed", review: "Under review", tracking: "Tracking", add: "Add delivery details", edit: "Edit details", form: "Delivery details",
    dPending: "Tell us which number to recharge", dAuto: "Nothing to fill in. We will send it here.", dSubmitted: "Details received. We will top it up soon.", dShipped: "Done", code: "Code", dAdd: "Add account details", dForm: "Account details",
    mobile: "Mobile number to recharge (10 digits after +91)", badMobile: "Please enter a valid 10-digit Indian mobile number.", jio: "Jio numbers are supported right now. Recharge on other operators may not go through. Sorry for the inconvenience.",
    account: "Account ID, phone number or email to top up", remark: "Note (optional), e.g. Jio prepaid", badAccount: "Please enter the account, phone number or email.", badRemark: "The note is too long.", dSaved: "Saved. We will top it up soon.",
    name: "Full name", phone: "Phone number", line1: "House no., street", line2: "Area, landmark (optional)", city: "City", state: "State", pin: "PIN code",
    save: "Save", saving: "Saving…", saved: "Saved. We will send your prize soon.", locked: "This prize can no longer be changed.",
    bad: { name: "Please enter your full name.", phone: "Please enter a valid phone number.", line1: "Please enter your address.", line2: "The second address line is too long.", city: "Please enter your city.", state: "Please enter your state.", pin: "Please enter a valid PIN code." },
    privacyPre: "We use these details only to deliver your prize. See our ", privacy: "Privacy Policy", privacyPost: ".",
  },
  hi: {
    mine: "मेरे इनाम", back: "वापस", empty: "अभी कोई इनाम नहीं।", retry: "फिर कोशिश करें", error: "कुछ गड़बड़ हुई। फिर कोशिश करें।",
    pending: "बताएँ कि इसे कहाँ भेजना है", submitted: "जानकारी मिल गई। हम इसे जल्द भेजेंगे।", shipped: "भेज दिया गया", rejected: "मंज़ूर नहीं हुआ",
    claim: "इनाम लें", claimed: "मिल गया", review: "जाँच जारी है", tracking: "ट्रैकिंग", add: "डिलीवरी की जानकारी भरें", edit: "जानकारी बदलें", form: "डिलीवरी की जानकारी",
    dPending: "बताएँ कि किस नंबर पर रिचार्ज करना है", dAuto: "कुछ भरना नहीं है। इनाम यहीं मिलेगा।", dSubmitted: "जानकारी मिल गई। हम जल्द रिचार्ज करेंगे।", dShipped: "हो गया", code: "कोड", dAdd: "अकाउंट की जानकारी भरें", dForm: "अकाउंट की जानकारी",
    mobile: "रिचार्ज के लिए मोबाइल नंबर (+91 के बाद 10 अंक)", badMobile: "सही 10 अंकों का भारतीय मोबाइल नंबर लिखें।", jio: "अभी Jio नंबर पर रिचार्ज होता है। दूसरे ऑपरेटर पर रिचार्ज सफल होने की गारंटी नहीं है। असुविधा के लिए क्षमा करें।",
    account: "रिचार्ज के लिए अकाउंट ID, फ़ोन नंबर या ईमेल", remark: "नोट (वैकल्पिक), जैसे Jio प्रीपेड", badAccount: "अकाउंट, फ़ोन नंबर या ईमेल लिखें।", badRemark: "नोट बहुत लंबा है।", dSaved: "सेव हो गया। हम जल्द रिचार्ज करेंगे।",
    name: "पूरा नाम", phone: "फ़ोन नंबर", line1: "मकान नं., गली", line2: "इलाक़ा, लैंडमार्क (वैकल्पिक)", city: "शहर", state: "राज्य", pin: "पिन कोड",
    save: "सेव करें", saving: "सेव हो रहा है…", saved: "सेव हो गया। हम आपका इनाम जल्द भेजेंगे।", locked: "यह इनाम अब बदला नहीं जा सकता।",
    bad: { name: "अपना पूरा नाम लिखें।", phone: "सही फ़ोन नंबर लिखें।", line1: "अपना पता लिखें।", line2: "पते की दूसरी लाइन बहुत लंबी है।", city: "अपना शहर लिखें।", state: "अपना राज्य लिखें।", pin: "सही पिन कोड लिखें।" },
    privacyPre: "यह जानकारी सिर्फ़ आपका इनाम पहुँचाने के लिए इस्तेमाल होगी। देखें हमारी ", privacy: "प्राइवेसी पॉलिसी", privacyPost: "।",
  },
  hl: {
    mine: "Mere prizes", back: "Back", empty: "Abhi koi prize nahi.", retry: "Phir try karo", error: "Kuch gadbad ho gayi. Phir try karo.",
    pending: "Batao ise kahan bhejna hai", submitted: "Details mil gayi. Hum ise jaldi bhejenge.", shipped: "Bhej diya", rejected: "Approve nahi hua",
    claim: "Claim", claimed: "Claimed", review: "Under review", tracking: "Tracking", add: "Delivery details bharo", edit: "Details badlo", form: "Delivery details",
    dPending: "Batao kis number par recharge karna hai", dAuto: "Kuch bharna nahi hai. Prize yahin milega.", dSubmitted: "Details mil gayi. Hum jaldi recharge karenge.", dShipped: "Ho gaya", code: "Code", dAdd: "Account details bharo", dForm: "Account details",
    mobile: "Recharge ke liye mobile number (+91 ke baad 10 digits)", badMobile: "Sahi 10-digit Indian mobile number daalo.", jio: "Abhi Jio numbers supported hain. Doosre operators par recharge shayad na ho paye. Pareshani ke liye sorry.",
    account: "Recharge ke liye account ID, phone number ya email", remark: "Note (optional), jaise Jio prepaid", badAccount: "Account, phone number ya email daalo.", badRemark: "Note bahut lamba hai.", dSaved: "Save ho gaya. Hum jaldi recharge karenge.",
    name: "Poora naam", phone: "Phone number", line1: "House no., street", line2: "Area, landmark (optional)", city: "City", state: "State", pin: "PIN code",
    save: "Save karo", saving: "Save ho raha hai…", saved: "Save ho gaya. Hum tumhara prize jaldi bhejenge.", locked: "Ye prize ab badla nahi ja sakta.",
    bad: { name: "Apna poora naam daalo.", phone: "Sahi phone number daalo.", line1: "Apna address daalo.", line2: "Address ki doosri line bahut lambi hai.", city: "Apni city daalo.", state: "Apna state daalo.", pin: "Sahi PIN code daalo." },
    privacyPre: "Ye details sirf tumhara prize pahunchane ke liye use hoti hain. Dekho hamari ", privacy: "Privacy Policy", privacyPost: ".",
  },
};
type Tx = typeof TEXT.en;
const FIELDS = ["name", "phone", "line1", "line2", "city", "state", "pin"] as const;

/** 和服务端 parseAddress 一样的检查，先在本地拦一遍。返回第一个不合格的字段。 */
export function checkAddress(a: ClaimAddress): keyof ClaimAddress | null {
  const t = (s: string) => s.replace(/\s+/g, " ").trim();
  const len = (k: keyof ClaimAddress, min: number, max: number) => t(a[k]).length >= min && t(a[k]).length <= max;
  if (!len("name", 2, 60)) return "name";
  if (!/^\+?\d{7,15}$/.test(t(a.phone).replace(/[\s().-]/g, ""))) return "phone";
  if (!len("line1", 5, 120)) return "line1";
  if (!len("line2", 0, 120)) return "line2";
  if (!len("city", 2, 60)) return "city";
  if (!len("state", 2, 60)) return "state";
  if (!len("pin", 3, 12) || !/^[A-Za-z0-9 -]+$/.test(t(a.pin))) return "pin";
  return null;
}

export function Gift({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect x="8" y="26" width="48" height="32" rx="5" fill="#ff4d8d" stroke="#8c1247" strokeWidth="3" />
      <rect x="4" y="16" width="56" height="14" rx="5" fill="#ff6ea3" stroke="#8c1247" strokeWidth="3" />
      <rect x="27" y="16" width="10" height="42" fill="#ffc93c" stroke="#8a4b00" strokeWidth="2.5" />
      <path d="M32 16c-4-10-16-12-17-5s9 7 17 5Zm0 0c4-10 16-12 17-5s-9 7-17 5Z" fill="#ffc93c" stroke="#8a4b00" strokeWidth="2.5" strokeLinejoin="round" />
    </svg>
  );
}

const SMALL = "rounded-full bg-[linear-gradient(180deg,#ffd95a,#ff9f1c)] px-4 py-1.5 font-black text-[#4a2500] shadow-[0_3px_0_#a85a00] active:translate-y-[1px]";
/** 后台给这个奖配的兑奖链接（只认 https） */
const link = (c: FestivalClaim) => (c.claimUrl && /^https:\/\//.test(c.claimUrl) ? c.claimUrl : "");
const INPUT = "mt-1 w-full rounded-xl border border-white/20 bg-black/35 px-3 py-2.5 text-base text-white outline-none placeholder:text-white/30 focus:border-[#ffc93c]";
const GOLD = "rounded-full bg-[linear-gradient(180deg,#ffd95a,#ff9f1c)] px-8 py-3 font-black text-[#4a2500] shadow-[0_4px_0_#a85a00] active:translate-y-[2px] disabled:opacity-60";

/** 线上奖品（会员、话费）：只要一个充值账号和一句可选备注。 */
/** 话费充值类的奖（名字里带 recharge / top-up / रिचार्ज）：填写页只要手机号 */
export const isRecharge = (c: { prizeEn: string; prizeHi: string }) => /recharge|top[\s-]?up|रिचार्ज|रीचार्ज/i.test(`${c.prizeEn} ${c.prizeHi}`);
/** 这个奖要不要玩家填资料：话费充值要手机号，实物要收货地址，其他都不用填（用户 2026-12-28 定） */
export const needsDetails = (kind: "item" | "digital" | null | undefined, c: { prizeEn?: string; prizeHi?: string; nameEn?: string; nameHi?: string }) =>
  kind !== "digital" || isRecharge({ prizeEn: c.prizeEn ?? c.nameEn ?? "", prizeHi: c.prizeHi ?? c.nameHi ?? "" });
/** 印度手机号：去掉空格、横线和 +91 / 0 前缀后是 6–9 开头的 10 位数。不对返回空串 */
export function indianMobile(s: string): string {
  const d = s.replace(/[\s().-]/g, "").replace(/^(\+?91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(d) ? d : "";
}

function AccountForm({ claim, tx, hi, onDone }: { claim: FestivalClaim; tx: Tx; hi: boolean; onDone: (saved: boolean) => void }) {
  const ui = useUI();
  const phone = isRecharge(claim);
  // 话费：栏里只填后面 10 位，前面固定 +91；以前存过带 +91 的，回填时去掉
  const v = useRef({ account: phone ? indianMobile(claim.name ?? "") || (claim.name ?? "") : (claim.name ?? ""), remark: claim.line1 ?? "" });
  const [bad, setBad] = useState<"account" | "remark" | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    const t = (s: string) => s.replace(/\s+/g, " ").trim();
    const ten = phone ? indianMobile(v.current.account) : "";
    const a = phone ? (ten ? `+91${ten}` : "") : t(v.current.account), r = t(v.current.remark);
    const wrong = a.length < 3 || a.length > 120 ? "account" : r.length > 120 ? "remark" : null;
    setBad(wrong);
    if (wrong) return;
    setBusy(true);
    try {
      const res = await submitAddress(claim.id, { account: a, remark: r });
      if (res.ok) { ui.toast(tx.dSaved); onDone(true); }
      else { ui.toast(tx.locked); onDone(false); }
    } catch {
      ui.toast(tx.error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form data-testid="festival-account" className="mt-3" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
      <div className="flex items-center gap-3 rounded-2xl bg-black/25 px-3 py-2.5">
        <Gift className="h-10 w-10 shrink-0" />
        <div className="min-w-0">
          <div className="text-xs font-bold text-[#d7c8ff]">{tx.dForm}</div>
          <div className="truncate font-extrabold text-[#ffe58a]">{(hi ? claim.prizeHi : claim.prizeEn) || claim.prizeEn}</div>
        </div>
      </div>
      {(["account", "remark"] as const).map((k) => (
        <label key={k} className="mt-3 block text-xs font-bold text-[#d7c8ff]">
          {phone && k === "account" ? tx.mobile : tx[k]}
          {phone && k === "account" ? (
            <span className={`mt-1 flex items-center rounded-xl border bg-black/35 focus-within:border-[#ffc93c] ${bad === k ? "border-[#ff6b86]" : "border-white/20"}`}>
              <span data-testid="festival-addr-cc" className="shrink-0 border-r border-white/20 px-3 py-2.5 text-base font-extrabold text-[#ffe58a]">+91</span>
              <SafeInput name={k} data-testid={`festival-addr-${k}`} initial={v.current[k]} onText={(s) => { v.current[k] = s; }} autoComplete="tel-national" aria-invalid={bad === k}
                type="tel" inputMode="tel" placeholder="98765 43210" className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-base text-white outline-none placeholder:text-white/30" />
            </span>
          ) : (
            <SafeInput name={k} data-testid={`festival-addr-${k}`} initial={v.current[k]} onText={(s) => { v.current[k] = s; }} autoComplete="off" autoCapitalize="none" aria-invalid={bad === k}
              className={`${INPUT} ${bad === k ? "border-[#ff6b86]" : ""}`} />
          )}
        </label>
      ))}
      {bad && <p role="alert" data-testid="festival-addr-error" className="mt-2 text-sm font-bold text-[#ff9db5]">{bad === "account" ? (phone ? tx.badMobile : tx.badAccount) : tx.badRemark}</p>}
      {phone && <p data-testid="festival-jio-note" className="mt-2 rounded-xl bg-black/25 px-3 py-2 text-[11px] leading-relaxed text-[#ffe9b0]">ⓘ {tx.jio}</p>}
      <p className="mt-3 text-[11px] leading-relaxed text-[#b9c3e6]">{tx.privacyPre}<Link href="/privacy" target="_blank" className="font-bold underline">{tx.privacy}</Link>{tx.privacyPost}</p>
      <div className="mt-3 text-center">
        <button type="submit" disabled={busy} data-testid="festival-addr-save" className={GOLD}><span className="text-base font-black">{busy ? tx.saving : tx.save}</span></button>
      </div>
    </form>
  );
}

function AddressForm({ claim, tx, hi, onDone }: { claim: FestivalClaim; tx: Tx; hi: boolean; onDone: (saved: boolean) => void }) {
  const ui = useUI();
  const v = useRef<ClaimAddress>({ name: claim.name ?? "", phone: claim.phone ?? "", line1: claim.line1 ?? "", line2: claim.line2 ?? "", city: claim.city ?? "", state: claim.state ?? "", pin: claim.pin ?? "" });
  const [bad, setBad] = useState<keyof ClaimAddress | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    const wrong = checkAddress(v.current);
    setBad(wrong);
    if (wrong) return;
    setBusy(true);
    try {
      const r = await submitAddress(claim.id, v.current);
      if (r.ok) { ui.toast(tx.saved); onDone(true); }
      else { ui.toast(tx.locked); onDone(false); }
    } catch {
      ui.toast(tx.error);
    } finally {
      setBusy(false);
    }
  };
  const auto: Record<keyof ClaimAddress, string> = { name: "name", phone: "tel", line1: "address-line1", line2: "address-line2", city: "address-level2", state: "address-level1", pin: "postal-code" };
  return (
    <form data-testid="festival-address" className="mt-3" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
      <div className="flex items-center gap-3 rounded-2xl bg-black/25 px-3 py-2.5">
        <Gift className="h-10 w-10 shrink-0" />
        <div className="min-w-0">
          <div className="text-xs font-bold text-[#d7c8ff]">{tx.form}</div>
          <div className="truncate font-extrabold text-[#ffe58a]">{(hi ? claim.prizeHi : claim.prizeEn) || claim.prizeEn}</div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5">
        {FIELDS.map((k) => (
          <label key={k} className={`block text-xs font-bold text-[#d7c8ff] ${k === "city" || k === "state" || k === "pin" || k === "phone" ? "" : "col-span-2"}`}>
            {tx[k]}
            <SafeInput name={k} data-testid={`festival-addr-${k}`} initial={v.current[k]} onText={(s) => { v.current[k] = s; }} autoComplete={auto[k]}
              inputMode={k === "phone" ? "tel" : undefined} type={k === "phone" ? "tel" : "text"} aria-invalid={bad === k}
              className={`${INPUT} ${bad === k ? "border-[#ff6b86]" : ""}`} />
          </label>
        ))}
      </div>
      {bad && <p role="alert" data-testid="festival-addr-error" className="mt-2 text-sm font-bold text-[#ff9db5]">{tx.bad[bad]}</p>}
      <p className="mt-3 text-[11px] leading-relaxed text-[#b9c3e6]">{tx.privacyPre}<Link href="/privacy" target="_blank" className="font-bold underline">{tx.privacy}</Link>{tx.privacyPost}</p>
      <div className="mt-3 text-center">
        <button type="submit" disabled={busy} data-testid="festival-addr-save" className={GOLD}><span className="text-base font-black">{busy ? tx.saving : tx.save}</span></button>
      </div>
    </form>
  );
}

/**
 * 「我的奖品」：列表，点一条填或改收货信息。
 * focus：刚砸中的那一条，直接打开表单（列表还没拉回来时用它先顶上）。
 */
export default function FestivalPrizes({ focus, onBack }: { focus?: { id: string; prizeEn: string; prizeHi: string; kind?: "item" | "digital" } | null; onBack?: () => void }) {
  const { lang } = useI18n();
  const hi = lang === "hi";
  const tx = TEXT[lang];
  const [items, setItems] = useState<FestivalClaim[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<FestivalClaim | null>(focus ? { id: focus.id, kind: focus.kind ?? "item", prizeEn: focus.prizeEn, prizeHi: focus.prizeHi, status: "pending", at: Date.now() } : null);
  const load = useCallback(() => {
    setFailed(false);
    fetchClaims().then(setItems, () => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);
  const back = editing ? () => setEditing(null) : onBack;
  return (
    <div data-testid="festival-claims">
      <div className="mt-2 flex items-center gap-2">
        {back && <button type="button" onClick={back} data-testid="festival-claims-back" className="rounded-full border border-white/25 px-3 py-1 text-xs font-bold text-white"><span>‹ {tx.back}</span></button>}
        <h3 className="text-base font-extrabold text-white">{tx.mine}</h3>
      </div>
      {editing?.kind === "digital" ? (
        <AccountForm key={editing.id} claim={editing} tx={tx} hi={hi} onDone={() => { setEditing(null); load(); }} />
      ) : editing ? (
        <AddressForm key={editing.id} claim={editing} tx={tx} hi={hi} onDone={() => { setEditing(null); load(); }} />
      ) : failed ? (
        <div className="py-10 text-center"><button onClick={load} className="rounded-full border border-[#ffc93c]/60 px-5 py-2 font-bold text-[#ffc93c]"><span>{tx.retry}</span></button></div>
      ) : !items ? (
        <p className="py-10 text-center text-sm text-[#b9c3e6]">…</p>
      ) : items.length === 0 ? (
        <p className="py-10 text-center text-sm text-[#b9c3e6]">{tx.empty}</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {items.map((c) => (
            <li key={c.id} data-testid="festival-claim" data-status={c.status} className="rounded-2xl bg-black/25 p-3">
              <div className="flex items-center gap-3">
                <Gift className="h-10 w-10 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-extrabold text-[#ffe58a]">{(hi ? c.prizeHi : c.prizeEn) || c.prizeEn}</div>
                  <div className={`text-xs font-bold ${c.status === "shipped" ? "text-[#7dff9a]" : c.status === "rejected" ? "text-[#ff9db5]" : "text-[#d7c8ff]"}`}>{c.kind === "digital" && c.status !== "rejected" ? { pending: needsDetails(c.kind, c) ? tx.dPending : link(c) ? "" : tx.dAuto, submitted: tx.dSubmitted, shipped: tx.dShipped }[c.status] : tx[c.status]}</div>
                </div>
                {/* 右边的小按钮：没兑换是金色「兑换」；后台标记发放后变灰色「已兑换」。点链接不算兑换完成，以后台标记为准 */}
                {c.status === "shipped" ? (
                  <span data-testid="festival-claim-done" aria-disabled className="shrink-0 cursor-default rounded-full bg-white/10 px-4 py-1.5 text-xs font-black text-white/45">✓ {tx.claimed}</span>
                ) : c.status === "rejected" ? null : link(c) ? (
                  <a href={link(c)} target="_blank" rel="noopener noreferrer" data-testid="festival-claim-link" className={`shrink-0 ${SMALL}`}><span className="text-xs font-black">{tx.claim}</span></a>
                ) : c.status === "pending" && needsDetails(c.kind, c) ? (
                  <button type="button" onClick={() => setEditing(c)} data-testid="festival-claim-edit" className={`shrink-0 ${SMALL}`}><span className="text-xs font-black">{tx.claim}</span></button>
                ) : (
                  <span data-testid="festival-claim-review" className="shrink-0 rounded-full border border-[#ffc93c]/50 px-3 py-1.5 text-xs font-bold text-[#ffe58a]">{tx.review}</span>
                )}
              </div>
              {c.status === "shipped" && c.tracking && <p className="mt-2 break-all text-xs text-white">{c.kind === "digital" ? tx.code : tx.tracking}: <b>{c.tracking}</b></p>}
              {c.status === "rejected" && c.note && <p className="mt-2 text-xs text-white">{c.note}</p>}
              {c.status === "submitted" && <p className="mt-2 text-xs leading-relaxed text-[#b9c3e6]">{[c.name, c.phone, c.line1, c.line2, c.city, c.state, c.pin].filter(Boolean).join(", ")}</p>}
              {/* 已填过资料可以改；配了链接又还没填资料的，也能在站内留资料 */}
              {needsDetails(c.kind, c) && (c.status === "submitted" || (c.status === "pending" && link(c))) && (
                <button type="button" onClick={() => setEditing(c)} data-testid="festival-claim-edit" className="mt-2 rounded-full border border-[#ffc93c]/60 px-4 py-1.5 font-bold text-[#ffe58a]">
                  <span className="text-xs font-bold">{c.status === "pending" ? (c.kind === "digital" ? tx.dAdd : tx.add) : tx.edit}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
