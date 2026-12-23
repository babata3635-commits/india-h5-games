"use client";
// 记录榜放在哪：电脑端首页横幅右侧（展开）；手机端首页和任务大厅并排的入口（点开弹窗）；游戏页在游戏下面（手机折叠、电脑展开）。
// 用 useDesktop 只挂一个，免得两处同时请求。
import { useCallback, useEffect, useState } from "react";
import { Trophy } from "@/components/BoardBits";
import RecordBoard from "@/components/RecordBoard";
import { useI18n } from "@/lib/i18n";
import { useDesktop } from "@/lib/use-desktop";
import { useBackClose } from "@/lib/back-close";

/** 首页横幅右侧（电脑端）。占位尺寸固定，挂上之前不跳版面。 */
export function HeroRecordBoard() {
  const desk = useDesktop();
  return <div className="hidden lg:block lg:h-[396px]">{desk && <RecordBoard rows={7} compact className="h-full" />}</div>;
}

/** 首页入口（手机端，和任务大厅并排）：点开弹窗，关着时不请求 */
export function MobileRecordEntry() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button onClick={() => setOpen(true)} data-testid="record-entry" aria-haspopup="dialog" className="k24-panel relative flex w-full min-w-0 min-h-[60px] items-center gap-2 px-3 py-2.5 text-left transition-transform active:scale-[.99] sm:gap-3 sm:px-4 lg:hidden">
        <span className="h-[30px] w-[30px] shrink-0 sm:h-9 sm:w-9 drop-shadow-[0_2px_0_rgba(29,43,83,.6)]"><Trophy /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-black leading-tight text-white sm:truncate sm:text-lg" style={{ fontFamily: '"Baloo 2",system-ui,sans-serif' }}>{t("rbTitle")}</span>
          <span className="hidden truncate text-xs text-[#a8b5d6] sm:block">{t("rbSub")}</span>
        </span>
        <span aria-hidden className="hidden shrink-0 text-xl font-black text-[#ffc93c] sm:block">›</span>
      </button>
      {open && <RecordModal onClose={close} />}
    </>
  );
}

/** 层级比玩家资料卡、登录窗（z-60）低：点榜上的人，资料卡盖在上面 */
function RecordModal({ onClose }: { onClose: () => void }) {
  useBackClose(true, onClose);
  const { t } = useI18n();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[58] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={t("rbTitle")} data-testid="record-modal" className="w-full min-w-0 max-w-md" onClick={(e) => e.stopPropagation()}>
        <RecordBoard rows={10} onClose={onClose} className="max-h-[88vh] min-h-[min(440px,88vh)] !rounded-b-none pb-[env(safe-area-inset-bottom)] sm:!rounded-3xl" />
      </div>
    </div>
  );
}

/** 游戏页：游戏下面 */
export function GameRecordBoard({ gameId }: { gameId: string }) {
  const desk = useDesktop();
  if (desk === null) return null;
  return <RecordBoard key={desk ? "d" : "m"} gameId={gameId} collapsible defaultOpen={desk} rows={10} className="mt-3" />;
}
