"use client";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { LEGAL_VALUES, SUPPORT_MAILTO } from "@/data/legal/config";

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
          <a href={SUPPORT_MAILTO} className="text-[#d9cfee] hover:text-[#f6c453]">{t("footerContact")}</a>
        </nav>
        {/* 帮助与反馈：邮箱直接写出来，玩家不用猜 */}
        <a href={SUPPORT_MAILTO} data-testid="footer-support" className="mt-4 flex items-center gap-3 rounded-2xl border border-[#f6c453]/30 bg-[#17121f] px-4 py-3 hover:border-[#f6c453]/70">
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#ffd76a] to-[#ff9a3d] text-base">✉️</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-black text-white">{t("helpFeedback")}</span>
            <span className="block text-[11px] text-[#aaa0bf]">{t("helpFeedbackSub")}</span>
          </span>
          <span className="shrink-0 text-xs font-black text-[#f6c453] sm:text-sm">{LEGAL_VALUES.SUPPORT_EMAIL}</span>
        </a>
        <p className="mt-4 flex items-start gap-2 leading-relaxed">
          <span className="shrink-0 rounded-md border border-[#e755a7]/50 px-1.5 py-0.5 text-[10px] font-black text-[#ff8fd3]">18+</span>
          <span>{t("footerNote")}</span>
        </p>
        <p className="mt-3 text-[11px] text-[#6c6280]">© {year} SunQQ</p>
      </div>
    </footer>
  );
}
