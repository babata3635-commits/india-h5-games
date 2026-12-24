"use client";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { LEGAL_VALUES, SUPPORT_MAILTO } from "@/data/legal/config";

// 全站页脚：法律页面入口 + 18+ / Sun 无现金价值的提示
export default function SiteFooter() {
  const { t } = useI18n();
  const year = new Date().getFullYear();
  return (
    <footer className="mt-8 border-t border-[#253a68] bg-[#0a1228]" data-site-footer>
      <div className="mx-auto max-w-7xl px-4 py-6 text-xs text-[#8a9bc4] sm:px-6">
        <nav className="flex flex-wrap gap-x-5 gap-y-2 font-bold">
          <Link href="/terms" className="text-[#d5def2] hover:text-[#ffc93c]">{t("termsOfService")}</Link>
          <Link href="/privacy" className="text-[#d5def2] hover:text-[#ffc93c]">{t("privacyPolicy")}</Link>
          <Link href="/terms#responsible" className="text-[#d5def2] hover:text-[#ffc93c]">{t("responsiblePlay")}</Link>
          <Link href="/terms#refunds" className="text-[#d5def2] hover:text-[#ffc93c]">{t("termsRefunds")}</Link>
          <a href={SUPPORT_MAILTO} className="text-[#d5def2] hover:text-[#ffc93c]">{t("footerContact")}</a>
        </nav>
        {/* 帮助与反馈：邮箱直接写出来，玩家不用猜 */}
        <a href={SUPPORT_MAILTO} data-testid="footer-support" className="mt-4 flex items-center gap-3 rounded-2xl border border-[#ffc93c]/30 bg-[#14234a] px-4 py-3 hover:border-[#ffc93c]/70">
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#ffd76a] to-[#ff9a3d] text-base">✉️</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-black text-white">{t("helpFeedback")}</span>
            <span className="block text-[11px] text-[#a8b5d6]">{t("helpFeedbackSub")}</span>
          </span>
          <span className="shrink-0 text-xs font-black text-[#ffc93c] sm:text-sm">{LEGAL_VALUES.SUPPORT_EMAIL}</span>
        </a>
        <p className="mt-4 flex items-start gap-2 leading-relaxed">
          <span className="shrink-0 rounded-md border border-[#ff8a1f]/50 px-1.5 py-0.5 text-[10px] font-black text-[#ff8fd3]">18+</span>
          <span>{t("footerNote")}</span>
        </p>
        {/* 页面是提前生成的，跨年后年份和浏览器算出来的不同；不放过这处差异，React 会整页重画，把 <html> 上的 data-xmas / data-app 抹掉 */}
        <p suppressHydrationWarning className="mt-3 text-[11px] text-[#7183ad]">{`© ${year} SunQQ`}</p>
      </div>
    </footer>
  );
}
