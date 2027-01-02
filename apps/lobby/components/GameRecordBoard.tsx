"use client";
// 游戏页、游戏下面的记录榜。进来时游戏是全屏的，看不到这里：打完第一局或退出全屏后才下载、才请求，不和游戏抢网速。
// 手机上游戏下面什么都不显示（GamePageView），所以根本不加载；手机看榜点顶条的成绩（RecordPeek）。
import { useEffect, useState, type ComponentType } from "react";
import { useAfterGameLoad } from "@/components/DeferImg";
import type RecordBoard from "@/components/RecordBoard";
import { PLAY_END_EVENT, STAGE_WINDOWED_EVENT } from "@/lib/records";
import { useDesktop, useMinWidth } from "@/lib/use-desktop";

type Board = ComponentType<Parameters<typeof RecordBoard>[0]>;

export default function GameRecordBoard({ gameId }: { gameId: string }) {
  const visible = useMinWidth(768); // 和 GamePageView 的 md:block 一致
  const desk = useDesktop();
  const loaded = useAfterGameLoad();
  const [wanted, setWanted] = useState(false);
  const [Board, setBoard] = useState<Board | null>(null);
  useEffect(() => {
    const want = () => setWanted(true);
    window.addEventListener(PLAY_END_EVENT, want);
    window.addEventListener(STAGE_WINDOWED_EVENT, want);
    return () => { window.removeEventListener(PLAY_END_EVENT, want); window.removeEventListener(STAGE_WINDOWED_EVENT, want); };
  }, []);
  const go = wanted && loaded && !!visible;
  useEffect(() => {
    if (go) void import("@/components/RecordBoard").then((m) => setBoard(() => m.default), () => undefined);
  }, [go]);
  if (!go || !Board || desk === null) return null;
  return <Board key={desk ? "d" : "m"} gameId={gameId} collapsible defaultOpen={desk} rows={10} className="mt-3" />;
}
