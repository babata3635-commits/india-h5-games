"use client";
// 浏览器没有安装弹窗时（iPhone、App 内置浏览器、部分安卓浏览器）按环境给步骤。
import { useI18n, type TKey } from "@/lib/i18n";
import { installEnv, type InstallEnv } from "@/lib/install";
import { SunBuddy } from "@/components/InstallCloud";
import { useBackClose } from "@/lib/back-close";

const STEPS: Record<InstallEnv, TKey[]> = {
  ios: ["installIos1", "installIos2", "installIos3"],
  android: ["installAnd1", "installAnd2", "installAnd3"],
  "inapp-ios": ["installApp1", "installApp2", "installApp3"],
  "inapp-android": ["installApp1", "installApp2", "installApp3"],
};

export default function InstallGuide({ onClose }: { onClose: () => void }) {
  useBackClose(true, onClose);
  const { t } = useI18n();
  const env = installEnv(navigator.userAgent, navigator.maxTouchPoints);
  const chrome = `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end`;
  return (
    <div className="fixed inset-0 z-[65] grid place-items-end bg-black/70 sm:place-items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={t("installTitle")} data-testid="install-guide" className="k24-panel relative w-full max-w-sm p-6 pb-[calc(24px+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <SunBuddy className="h-14 w-14 shrink-0" />
          <h3 className="text-xl text-white">{t("installTitle")}</h3>
        </div>
        <ol className="mt-4 space-y-3">
          {STEPS[env].map((k, i) => (
            <li key={k} className="flex items-start gap-3 text-sm leading-6 text-[#d5def2]">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#ffc93c] text-xs font-black text-[#1d2b53]">{i + 1}</span>
              <span>
                {t(k)}
                {k === "installIos1" && (
                  <svg viewBox="0 0 24 24" className="ml-1.5 inline h-5 w-5 align-[-4px] text-[#6cb6ff]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 15V3M8 6.5 12 3l4 3.5M8 10H6v11h12V10h-2" /></svg>
                )}
              </span>
            </li>
          ))}
        </ol>
        {/* z-10：盖在面板的点线框上面，保证能点 */}
        {env === "inapp-android" && <a href={chrome} className="k24-candy k24-candy-teal relative z-10 mt-5 block w-full py-3 text-center text-sm">{t("installOpenChrome")}</a>}
        <button onClick={onClose} className="k24-candy relative z-10 mt-4 w-full py-3 text-sm">{t("gotIt")}</button>
      </div>
    </div>
  );
}
