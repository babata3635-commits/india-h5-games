"use client";
// 个人中心的 VIP 等级卡：当前等级大徽章、累计消耗、到下一级的进度、Key 加赠比例，可展开看全部 10 级。
// 游客没有等级（用户定），显示登录引导。
import { useState } from "react";
import { VIP_TIERS, type VipStatus } from "@khelo/sun-vip";
import { useI18n } from "@/lib/i18n";
import { VIP_LOOKS, VipBadge } from "./VipBadge";
import { SunMark, SunText } from "./SunMark";

const fmt = (n: number) => n.toLocaleString("en-IN");
const short = (n: number) => (n >= 10_000_000 ? `${n / 10_000_000} Cr` : n >= 100_000 ? `${n / 100_000} L` : fmt(n));

export function VipCard({ vip, onLogin }: { vip: VipStatus | null; onLogin?: () => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  if (!vip) {
    return (
      <section className="mt-5 flex items-center gap-4 rounded-2xl border border-[#29233a] bg-[#17131f] p-4" data-testid="vip-card">
        <div className="opacity-50 grayscale"><VipBadge level={1} size={56} /></div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-[#aaa0bf]">{t("vipStatus")}</div>
          <div className="text-sm font-black text-[#ddd5eb]">{t("vipLocked")}</div>
        </div>
        {onLogin && <button onClick={onLogin} className="shrink-0 whitespace-nowrap rounded-xl bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-3 py-2 text-xs font-black text-white">{t("login")}</button>}
      </section>
    );
  }

  const look = VIP_LOOKS[vip.level]!;
  const pct = Math.round(Math.min(1, Math.max(0, vip.progress)) * 100);
  return (
    <section
      className="relative mt-5 overflow-hidden rounded-2xl border p-4 sm:p-5"
      style={{ borderColor: `${look.fill[1]}99`, background: `linear-gradient(135deg, ${look.fill[1]}33, #17131f 55%)` }}
      data-testid="vip-card"
    >
      <div className="flex items-center gap-4">
        <VipBadge level={vip.level} size={84} label />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-[#aaa0bf]">{t("vipStatus")}</div>
          <div className="text-2xl font-black" style={{ color: look.fill[0] }} data-testid="vip-level">VIP {vip.level}</div>
          <div className="text-xs text-[#aaa0bf]">{t("vipSpent")}: <b className="text-white"><SunMark /> {fmt(vip.spent)}</b></div>
        </div>
      </div>

      <div className="mt-4">
        <div className="h-2.5 overflow-hidden rounded-full bg-[#0f0b15]">
          <div className="h-full rounded-full" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${look.fill[1]}, ${look.fill[0]})` }} />
        </div>
        <div className="mt-1.5 text-xs font-bold text-[#ddd5eb]">
          {vip.nextAt === null ? t("vipMaxed") : <SunText text={t("vipToNext").replace("{n}", fmt(vip.nextAt - vip.spent)).replace("{l}", String(vip.level + 1))} />}
        </div>
      </div>

      <div className="mt-3 rounded-xl bg-[#0f0b15]/70 px-3 py-2 text-xs font-black text-[#f6c453]">
        🎁 {vip.redeemBonusPct > 0 ? t("vipBonus").replace("{p}", String(vip.redeemBonusPct)) : t("vipNoBonus")}
      </div>

      <button onClick={() => setOpen((o) => !o)} className="mt-3 text-xs font-black text-[#ff6ec7]" aria-expanded={open}>
        {t("vipAll")} {open ? "▴" : "▾"}
      </button>
      {open && (
        <div className="mt-3">
          <p className="mb-3 text-xs leading-5 text-[#aaa0bf]">{t("vipHow")}</p>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {VIP_TIERS.map((tier) => {
              const me = tier.level === vip.level;
              return (
                <li key={tier.level} className={`flex flex-col items-center rounded-xl border p-2 text-center ${me ? "border-[#f6c453] bg-[#2a2010]" : "border-[#29233a] bg-[#0f0b15]/60"}`}>
                  <VipBadge level={tier.level} size={52} />
                  <div className="mt-1 text-xs font-black text-white">VIP{tier.level}{me && <span className="ml-1 text-[10px] text-[#f6c453]">· {t("vipYou")}</span>}</div>
                  <div className="text-[10px] text-[#aaa0bf]">{t("vipNeed")} <SunMark /> {short(tier.minSpent)}</div>
                  <div className="text-[10px] font-bold text-[#7ee2a8]">{t("vipKeyBonus")} +{tier.redeemBonusPct}%</div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
