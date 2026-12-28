"use client";
// 按国家限制访问：sun-api 判断这位访客所在国家不在放行名单里时，盖住整个页面。
// 真正的限制在 sun-api（登录、兑换、扣费都会被拒），这里只是把原因告诉访客，免得页面看着像坏了。
// 页面本身（HTML）照常下发，所以搜索引擎收录、广告平台审核落地页不受影响。
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import { SUN_API } from "@/lib/server-wallet";

interface Access { allowed: boolean; country: string; ip: string }

const BOT = /bot\b|spider|crawl|facebookexternalhit|lighthouse|whatsapp|preview/i;

const TEXT = {
  en: {
    title: "Not available in your region",
    body: "SunQQ is currently open only in India, Pakistan, Bangladesh, the United States and the United Kingdom.",
    hint: "Using a VPN? Turn it off and reload.",
    retry: "Reload",
  },
  hi: {
    title: "आपके क्षेत्र में उपलब्ध नहीं",
    body: "SunQQ अभी केवल भारत, पाकिस्तान, बांग्लादेश, अमेरिका और यूनाइटेड किंगडम में उपलब्ध है।",
    hint: "VPN चालू है? उसे बंद करके पेज दोबारा खोलें।",
    retry: "दोबारा खोलें",
  },
  hl: {
    title: "Tumhare region mein available nahi",
    body: "SunQQ abhi sirf India, Pakistan, Bangladesh, United States aur United Kingdom mein open hai.",
    hint: "VPN on hai? Band karke reload karo.",
    retry: "Reload karo",
  },
};

export default function RegionGate() {
  const { lang } = useI18n();
  const pathname = usePathname();
  const [blocked, setBlocked] = useState<Access | null>(null);

  useEffect(() => {
    if (BOT.test(navigator.userAgent)) return;
    let gone = false;
    // 查不到（断网、服务器出错）就当没限制：宁可不挡，也不误挡正常玩家
    fetch(`${SUN_API}/v1/access`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Access>) : null))
      .then((a) => { if (!gone && a && a.allowed === false) setBlocked(a); })
      .catch(() => {});
    return () => { gone = true; };
  }, []);

  // 条款和隐私政策谁都可以看
  if (!blocked || /^(\/hi)?\/(terms|privacy)\/?$/.test(pathname)) return null;
  const t = TEXT[lang];
  return (
    <div data-testid="region-gate" role="alertdialog" aria-modal="true" aria-labelledby="region-gate-title"
      className="fixed inset-0 z-[200] flex items-center justify-center bg-[#0b1430] p-6 text-center">
      <div className="w-full max-w-sm">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-[#1e3160] text-3xl" aria-hidden>🌍</div>
        <h1 id="region-gate-title" className="text-xl font-black text-white">{t.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-[#b9c6e6]">{t.body}</p>
        <p className="mt-2 text-xs text-[#8a9bc4]">{t.hint}</p>
        <button type="button" onClick={() => window.location.reload()}
          className="mt-6 min-h-11 rounded-full bg-[#ffc93c] px-8 text-sm font-black text-[#1b2a4e]">{t.retry}</button>
        <p className="mt-6 select-all break-all text-[11px] text-[#6f81ad]" data-testid="region-gate-ip">
          IP {blocked.ip}{blocked.country ? ` · ${blocked.country}` : ""}
        </p>
      </div>
    </div>
  );
}
