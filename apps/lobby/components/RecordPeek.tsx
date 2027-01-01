"use client";
// 游戏界面顶条上的"我的最好成绩 · 名次"：打完第一局才出现（lib/round-record.ts），点开看前 10 名。
// 手机全屏条上只有 150px 左右，字要短，成绩不能被截断。
// 上榜人数不够的游戏只显示自己的最好成绩，不能点（lib/records.ts 的 PEEK_MIN_PLAYERS）。
import { useI18n } from "@/lib/i18n";
import { formatRecord, recordPeek, type RecordBoard } from "@/lib/records";

export default function RecordPeek({ board, onOpen }: { board: RecordBoard | null; onOpen: () => void }) {
  const { t, lang } = useI18n();
  const p = recordPeek(board);
  if (!p || !board) return null;
  const text = (
    <>
      <span aria-hidden className="text-[13px] leading-none">🏆</span>
      <span className="min-w-0 text-left text-[10px] font-bold leading-[12px] text-[#a8b5d6]">
        <span className="block truncate">{p.best === null ? t("rbTitle") : <>{t("rbPeekBest")} <b data-testid="peek-best" className="font-black tabular-nums text-white">{formatRecord(board.game, board.by, p.best, lang)}</b></>}</span>
        {p.board && <span data-testid="peek-rank" className="block truncate font-black text-[#ffc93c]">{p.rank ? `${t("rbPeekRank")} #${p.rank}` : t(p.join ? "rbPeekJoin" : "rbShow")}</span>}
      </span>
    </>
  );
  const box = "flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-full px-2.5";
  if (!p.board) return <div data-testid="record-peek" className={box}>{text}</div>;
  return (
    <button type="button" data-testid="record-peek" aria-haspopup="dialog" onClick={onOpen} className={`${box} bg-[#1e3160] hover:bg-[#243a6e]`}>
      {text}
      <span aria-hidden className="text-sm font-black leading-none text-[#ffc93c]">›</span>
    </button>
  );
}
