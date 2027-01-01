"use client";
// 游戏页：打完一局后去拿这款游戏的记录榜（我的最好成绩、名次、上榜人数），并弹一句我的名次或破纪录提示。
// 第一局结束之前不发任何请求：广告进来的新玩家先把游戏加载完。
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { fetchRecordBoard, formatRecord, PLAY_END_EVENT, recordGameDef, type PlayEndDetail, type RecordBoard } from "@/lib/records";

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

/** 还没打完第一局、这款游戏没有记录榜、或没取到：null */
export function useRoundRecord(gameId: string | undefined, isGuest: boolean): RecordBoard | null {
  const { t, lang } = useI18n();
  const { toast } = useUI();
  const [board, setBoard] = useState<RecordBoard | null>(null);

  // 提示用当时的语言，换语言不用重新监听
  const say = (b: RecordBoard, d: PlayEndDetail) => {
    const mine = b.me;
    if (!mine || mine.value <= 0) return;
    const broke = d.best.newBest && (b.by === "level" ? d.best.level : b.by === "time" ? d.best.time : d.best.score) === mine.value;
    // 游客没有名次：只在破纪录时提示，免得每局都弹
    if (!mine.rank && !broke) return;
    const v = formatRecord(b.game, b.by, mine.value, lang);
    const def = recordGameDef(b.game);
    const name = def ? (lang === "hi" ? def.hindiTitle : def.title) : b.game;
    const text = !mine.rank ? fill(t("rbNewRecord"), { v }) : fill(t(broke ? "rbNewRank" : "rbEndRank"), { v, r: mine.rank, g: name });
    // 同时升了军衔：先让升级提示显示完
    window.setTimeout(() => toast(text), d.leveledUp ? 3000 : 0);
  };
  const sayRef = useRef(say);
  sayRef.current = say;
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
        sayRef.current(b, d);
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
