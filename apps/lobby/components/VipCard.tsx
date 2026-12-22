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

/** 等级图标墙：10 个徽章，已达到的点亮，没达到的灰暗 + 锁，下面写需要消耗多少 Sun。 */
function BadgeWall({ level }: { level: number }) {
  const { t } = useI18n();
  return (
    <ul className="grid grid-cols-5 gap-x-1 gap-y-3" data-testid="vip-wall">
      {VIP_TIERS.map((tier) => {
        const lit = tier.level <= level;
        const me = tier.level === level;
        return (
          <li key={tier.level} className="flex flex-col items-center text-center" aria-label={`VIP${tier.level} ${lit ? "✓" : "🔒"}`}>
            <div className={`relative grid h-14 w-14 place-items-center rounded-full ${me ? "bg-[#ffc93c]/15 ring-1 ring-[#ffc93c]/70" : ""}`}>
              <div className={lit ? "" : "opacity-35 grayscale"}>
                <VipBadge level={tier.level} size={me ? 50 : 44} />
              </div>
              {!lit && <span aria-hidden className="absolute bottom-0 right-0 text-[11px]">🔒</span>}
            </div>
            <div className={`mt-0.5 text-[10px] font-black ${lit ? "text-white" : "text-[#7183ad]"}`}>VIP{tier.level}</div>
            <div className={`text-[9px] ${lit ? "text-[#ffc93c]" : "text-[#7183ad]"}`}>{tier.minSpent === 0 ? t("vipStart") : <><SunMark /> {short(tier.minSpent)}</>}</div>
          </li>
        );
      })}
    </ul>
  );
}

export function VipCard({ vip, onLogin }: { vip: VipStatus | null; onLogin?: () => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  if (!vip) {
    return (
      <section className="mt-5 flex flex-wrap items-center gap-4 rounded-2xl border border-[#253a68] bg-[#14234a] p-4" data-testid="vip-card">
        <div className="opacity-50 grayscale"><VipBadge level={1} size={56} /></div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-[#a8b5d6]">{t("vipStatus")}</div>
          <div className="text-sm font-black text-[#dbe3f4]">{t("vipLocked")}</div>
        </div>
        {onLogin && <button onClick={onLogin} className="shrink-0 whitespace-nowrap rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-3 py-2 text-xs font-black text-white">{t("login")}</button>}
        <div className="mt-4 w-full"><BadgeWall level={0} /></div>
      </section>
    );
  }

  const look = VIP_LOOKS[vip.level]!;
  const pct = Math.round(Math.min(1, Math.max(0, vip.progress)) * 100);
  return (
    <section
      className="relative mt-5 overflow-hidden rounded-2xl border p-4 sm:p-5"
      style={{ borderColor: `${look.metal[2]}99`, background: `linear-gradient(135deg, ${look.metal[2]}33, #14234a 55%)` }}
      data-testid="vip-card"
    >
      <div className="flex items-center gap-4">
        <VipBadge level={vip.level} size={84} label />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-[#a8b5d6]">{t("vipStatus")}</div>
          <div className="text-2xl font-black" style={{ color: look.metal[1] }} data-testid="vip-level">VIP {vip.level}</div>
          <div className="text-xs text-[#a8b5d6]">{t("vipSpent")}: <b className="text-white"><SunMark /> {fmt(vip.spent)}</b></div>
        </div>
      </div>

      <div className="mt-4">
        <div className="h-2.5 overflow-hidden rounded-full bg-[#0c1530]">
          <div className="h-full rounded-full" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${look.metal[2]}, ${look.metal[1]})` }} />
        </div>
        <div className="mt-1.5 text-xs font-bold text-[#dbe3f4]">
          {vip.nextAt === null ? t("vipMaxed") : <SunText text={t("vipToNext").replace("{n}", fmt(vip.nextAt - vip.spent)).replace("{l}", String(vip.level + 1))} />}
        </div>
      </div>

      {/* 等级图标：消耗到了就点亮 */}
      <div className="mt-4 rounded-xl bg-[#0c1530]/60 p-3">
        <BadgeWall level={vip.level} />
      </div>

      {/* 当前等级的特权 */}
      <div className="mt-4 text-[11px] font-black uppercase tracking-widest text-[#8a9bc4]">{t("vipPerks")}</div>
      <ul className="mt-2 grid gap-2 sm:grid-cols-3">
        <li className="rounded-xl bg-[#0c1530]/70 px-3 py-2 text-xs font-black text-[#ffc93c]">🎮 {vip.playBonusPct > 0 ? t("vipPlayBonus").replace("{p}", String(vip.playBonusPct)) : t("vipPlayBase")}</li>
        <li className="rounded-xl bg-[#0c1530]/70 px-3 py-2 text-xs font-black text-[#ffc93c]">🎁 {vip.redeemBonusPct > 0 ? t("vipBonus").replace("{p}", String(vip.redeemBonusPct)) : t("vipNoBonus")}</li>
        <li className="rounded-xl bg-[#0c1530]/70 px-3 py-2 text-xs font-black text-[#ffc93c]">👑 {t("vipFrame")}</li>
      </ul>

      {/* 介绍 */}
      <div className="mt-4 rounded-xl border border-[#253a68] bg-[#0c1530]/50 p-3">
        <div className="text-xs font-black text-white">{t("vipIntroTitle")}</div>
        <p className="mt-1 text-xs leading-5 text-[#a8b5d6]"><SunText text={t("vipHow")} /></p>
      </div>

      <button onClick={() => setOpen((o) => !o)} className="mt-3 text-xs font-black text-[#ff6ec7]" aria-expanded={open}>
        {t("vipAll")} {open ? "▴" : "▾"}
      </button>
      {open && (
        <div className="mt-3">
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {VIP_TIERS.map((tier) => {
              const me = tier.level === vip.level;
              return (
                <li key={tier.level} className={`flex flex-col items-center rounded-xl border p-2 text-center ${me ? "border-[#ffc93c] bg-[#2a2010]" : "border-[#253a68] bg-[#0c1530]/60"}`}>
                  <div className="mt-1 text-xs font-black text-white">VIP{tier.level}{me && <span className="ml-1 text-[10px] text-[#ffc93c]">· {t("vipYou")}</span>}</div>
                  <div className="text-[10px] text-[#a8b5d6]">{t("vipNeed")} <SunMark /> {short(tier.minSpent)}</div>
                  <div className="text-[10px] font-bold text-[#7ee2a8]">{t("vipPlayShort")} +{tier.playBonusPct}%</div>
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
