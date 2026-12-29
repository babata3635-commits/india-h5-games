"use client";
// 弹窗广告：后台「运营设置」里配的图片广告（点击打开广告链接）或第三方广告代码。
// 第三方代码放进沙箱 iframe（不同源、不能读大厅的登录信息和余额），只允许运行脚本和打开新窗口。
// 显示 closeAfterSec 秒后才能关。显示期间游戏暂停（GameStage 传 paused）。
import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/lib/i18n";
import type { AdsConfig } from "@/lib/promo";
import { pickCreative } from "@/lib/ads";
import { useBackClose } from "@/lib/back-close";
import { newScope, promoHref, reportSeen, reportTap } from "@/lib/promo-stats";

type On = Extract<AdsConfig, { enabled: true }>;

export default function PopupAd({ cfg, onClose }: { cfg: On; onClose: () => void }) {
  const { t } = useI18n();
  const [left, setLeft] = useState(Math.max(0, Math.round(cfg.closeAfterSec)));
  const creative = useMemo(() => (cfg.source === "images" ? pickCreative(cfg.creatives) : null), [cfg]);
  // 倒计时走完、能点关闭了，返回键才等于关闭（倒计时不能靠返回键跳过）
  useBackClose(left <= 0, onClose);
  useEffect(() => {
    if (left <= 0) return;
    const id = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(id);
  }, [left]);
  useEffect(() => {
    if (cfg.source === "images" && !creative) onClose();
  }, [cfg.source, creative, onClose]);
  // 给商家报数：这次弹窗显示了哪条（每次弹窗算一次）
  const [scope] = useState(newScope);
  useEffect(() => {
    if (creative) reportSeen("popup", creative.id, scope, creative.pixel);
  }, [creative, scope]);

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-label={t("adLabel")} data-testid="popup-ad">
      <div className="relative w-full max-w-[360px] overflow-hidden rounded-2xl border border-white/15 bg-[#14234a] shadow-2xl">
        <div className="flex items-center justify-between px-3 py-2">
          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#c2cce2]">{t("adLabel")}</span>
          <button
            onClick={onClose}
            disabled={left > 0}
            className="rounded-full bg-white/10 px-3 py-1 text-xs font-black text-white disabled:opacity-60"
            data-testid="popup-ad-close"
          >
            {left > 0 ? t("adCloseIn").replace("{s}", String(left)) : `${t("adClose")} ✕`}
          </button>
        </div>
        {creative ? (
          creative.link ? (
            <a href={promoHref("popup", creative.id, creative.link)} onClick={() => reportTap("popup", creative.id, creative.pixel)} target="_blank" rel="noopener noreferrer sponsored" className="block">
              <img src={creative.image} alt={t("adLabel")} className="block max-h-[70dvh] w-full object-contain" />
            </a>
          ) : (
            <img src={creative.image} alt={t("adLabel")} className="block max-h-[70dvh] w-full object-contain" />
          )
        ) : cfg.source === "code" ? (
          <iframe
            title={t("adLabel")}
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="no-referrer"
            srcDoc={`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:#14234a;color:#fff;display:flex;justify-content:center;align-items:center;min-height:100%}</style></head><body>${cfg.code}</body></html>`}
            className="block h-[min(60dvh,420px)] w-full border-0"
          />
        ) : null}
      </div>
    </div>
  );
}
