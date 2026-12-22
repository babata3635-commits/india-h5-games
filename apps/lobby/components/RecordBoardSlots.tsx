"use client";
// 记录榜放在哪：电脑端首页横幅右侧（展开）；手机端首页自研游戏下面（折叠）；游戏页在游戏下面（手机折叠、电脑展开）。
// 用 useDesktop 只挂一个，免得两处同时请求。
import RecordBoard from "@/components/RecordBoard";
import { useDesktop } from "@/lib/use-desktop";

/** 首页横幅右侧（电脑端）。占位尺寸固定，挂上之前不跳版面。 */
export function HeroRecordBoard() {
  const desk = useDesktop();
  return <div className="hidden lg:block lg:h-[396px]">{desk && <RecordBoard rows={7} compact className="h-full" />}</div>;
}

/** 首页自研游戏下面（手机端），默认折叠 */
export function MobileRecordBoard() {
  const desk = useDesktop();
  return <div className="mt-7 lg:hidden">{desk === false && <RecordBoard collapsible defaultOpen={false} rows={10} />}</div>;
}

/** 游戏页：游戏下面 */
export function GameRecordBoard({ gameId }: { gameId: string }) {
  const desk = useDesktop();
  if (desk === null) return null;
  return <RecordBoard key={desk ? "d" : "m"} gameId={gameId} collapsible defaultOpen={desk} rows={10} className="mt-3" />;
}
