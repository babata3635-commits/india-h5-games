"use client";
// 游戏页：打完一局后去拿这款游戏的记录榜（我的最好成绩、名次、上榜人数）。
// 第一局结束之前不发任何请求：广告进来的新玩家先把游戏加载完。
import { useEffect, useRef, useState } from "react";
import { fetchRecordBoard, PLAY_END_EVENT, type PlayEndDetail, type RecordBoard } from "@/lib/records";

/** 还没打完第一局、这款游戏没有记录榜、或没取到：null */
export function useRoundRecord(gameId: string | undefined, isGuest: boolean): RecordBoard | null {
  const [board, setBoard] = useState<RecordBoard | null>(null);

  const turn = useRef(0); // 只认最后一次请求的结果

  useEffect(() => {
    setBoard(null);
    if (!gameId) return;
    const onEnd = (ev: Event) => {
      const d = (ev as CustomEvent<PlayEndDetail>).detail;
      if (d?.gameId !== gameId) return;
      const n = ++turn.current;
      void fetchRecordBoard(gameId).then((b) => {
        if (!b || n !== turn.current) return; // 取不到就保留原来的
        setBoard(b);
      });
    };
    window.addEventListener(PLAY_END_EVENT, onEnd);
    return () => { turn.current++; window.removeEventListener(PLAY_END_EVENT, onEnd); };
  }, [gameId]);

  // 已经显示着、这时注册或登录了：名次马上就有，重新取一次
  const shown = useRef(false);
  shown.current = board !== null;
  const was = useRef(isGuest);
  useEffect(() => {
    if (was.current === isGuest) return;
    was.current = isGuest;
    if (!gameId || !shown.current) return;
    const n = ++turn.current;
    void fetchRecordBoard(gameId).then((b) => { if (b && n === turn.current) setBoard(b); });
  }, [isGuest, gameId]);

  return board;
}
