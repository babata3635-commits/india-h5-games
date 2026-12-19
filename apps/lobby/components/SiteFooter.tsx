"use client";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { LEGAL_VALUES } from "@/data/legal/config";

// 全站页脚：法律页面入口 + 18+ / Sun 无现金价值的提示
export default function SiteFooter() {
  const { t } = useI18n();
  const year = new Date().getFullYear();
  return (
    <footer className="mt-8 border-t border-[#221b30] bg-[#0c0912]" data-site-footer>
      <div className="mx-auto max-w-5xl px-4 py-6 text-xs text-[#8f83a8] sm:px-6">
        <nav className="flex flex-wrap gap-x-5 gap-y-2 font-bold">
          <Link href="/terms" className="text-[#d9cfee] hover:text-[#f6c453]">{t("termsOfService")}</Link>
          <Link href="/privacy" className="text-[#d9cfee] hover:text-[#f6c453]">{t("privacyPolicy")}</Link>
          <Link href="/terms#responsible" className="text-[#d9cfee] hover:text-[#f6c453]">{t("responsiblePlay")}</Link>
          <Link href="/terms#refunds" className="text-[#d9cfee] hover:text-[#f6c453]">{t("termsRefunds")}</Link>
          <a href={`mailto:${LEGAL_VALUES.SUPPORT_EMAIL.replace(/^\[|\]$/g, "")}`} className="text-[#d9cfee] hover:text-[#f6c453]">{t("footerContact")}</a>
        </nav>
        <p className="mt-4 flex items-start gap-2 leading-relaxed">
          <span className="shrink-0 rounded-md border border-[#e755a7]/50 px-1.5 py-0.5 text-[10px] font-black text-[#ff8fd3]">18+</span>
          <span>{t("footerNote")}</span>
        </p>
        <p className="mt-3 text-[11px] text-[#6c6280]">© {year} KHELO24</p>
      </div>
    </footer>
  );
}
