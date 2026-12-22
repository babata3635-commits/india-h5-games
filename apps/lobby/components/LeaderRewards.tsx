"use client";
// 个人中心「排行榜奖励」：消耗榜（已停，改成游戏记录榜）日榜 / 周榜前八名拿到的专属兑换 Key，可一键领取或复制 Key。
// 消耗榜停了以后不会再有新奖励：没有奖励的人不显示这一块。
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { claimReward, fetchMyRewards, type LeaderReward } from "@/lib/leaderboard";
import { SunMark } from "@/components/SunMark";
import { GiftIcon } from "@/components/BoardBits";

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
const MEDAL = ["#FFD54A", "#C9D3E3", "#E99A62"];

export function LeaderRewards() {
  const { t, lang } = useI18n();
  const { toast } = useUI();
  const [list, setList] = useState<LeaderReward[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const date = (ms: number) => new Date(ms).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

  useEffect(() => { void fetchMyRewards().then(setList); }, []);

  async function claim(r: LeaderReward) {
    setBusy(r.id);
    const credited = await claimReward(r.id);
    setBusy(null);
    toast(credited == null ? t("lbClaimFail") : fill(t("lbClaimed"), { n: credited.toLocaleString("en-IN") }));
    setList(await fetchMyRewards());
  }
  async function copy(code: string) {
    try { await navigator.clipboard.writeText(code); toast(t("lbCopied")); } catch { /* 不支持剪贴板：Key 本来就显示着 */ }
  }

  if (list === null || list.length === 0) return null;
  return (
    <section className="mt-4 rounded-3xl border border-[#2f4a82] bg-[#14234a] p-4 sm:p-5" data-testid="leader-rewards">
      <h2 className="flex items-center gap-2 text-sm font-black text-white"><GiftIcon className="text-lg" />{t("lbRewardsTitle")}</h2>
      <p className="mt-1 text-xs leading-5 text-[#93a3c9]">{t("lbRewardsNote")}</p>
      {list.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-white/10 p-3 text-center text-xs text-[#8a9bc4]">{t("lbRewardsEmpty")}</p>
      ) : (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {list.map((r) => (
            <li key={r.id} className={`flex items-center gap-3 rounded-2xl p-3 ring-1 ${r.status === "ready" ? "bg-gradient-to-r from-[#3a2408] to-[#1e3160] ring-[#ffc93c]/50" : "bg-white/[.03] ring-white/[.06]"}`}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-black text-[#2a1600]" style={{ background: MEDAL[r.rank - 1] ?? "#8f6fd8", color: r.rank <= 3 ? "#2a1600" : "#fff" }}>#{r.rank}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-sm font-black text-white"><SunMark className="text-[#ffc93c]" />{r.amount.toLocaleString("en-IN")}</span>
                <span className="block truncate text-[11px] text-[#93a3c9]">
                  {r.period === "day" ? t("lbBoardDay") : t("lbBoardWeek")} · {date(r.periodStart)}
                  {r.status === "ready" && ` · ${fill(t("lbExpires"), { d: date(r.expiresAt) })}`}
                </span>
                {r.status === "ready" && (
                  <button onClick={() => copy(r.code)} title={t("lbCopy")} className="mt-1 font-mono text-[11px] font-bold tracking-wider text-[#d5def2] hover:text-white">{r.code} ⧉</button>
                )}
              </span>
              {r.status === "ready" ? (
                <button onClick={() => claim(r)} disabled={busy === r.id} className="shrink-0 rounded-full bg-gradient-to-r from-[#ffd76a] to-[#ff9a3d] px-4 py-2 text-xs font-black text-[#3a1d00] disabled:opacity-60">{t("lbClaim")}</button>
              ) : (
                <span className="shrink-0 text-[11px] font-bold text-[#8a9bc4]">{r.status === "redeemed" ? `✓ ${t("lbStatusRedeemed")}` : t("lbStatusExpired")}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
