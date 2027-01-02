'use client';
// 设计稿：游戏顶条上的小入口。一个奖杯 + 一个词，说明见同目录 README.md。
import { Trophy } from '@/components/BoardBits';
import { useI18n } from '@/lib/i18n';
import { formatRecord, recordPeek, type RecordBoard } from '@/lib/records';

const TOP10 = { en: 'Top 10', hl: 'Top 10', hi: 'टॉप 10' } as const;

export default function RecordPeek({
  board,
  onOpen,
}: {
  board: RecordBoard | null;
  onOpen: () => void;
}) {
  const { lang } = useI18n();
  const p = recordPeek(board);
  if (!p || !board) return null;
  const text =
    p.board || p.best === null
      ? p.rank
        ? `#${p.rank}`
        : TOP10[lang]
      : formatRecord(board.game, board.by, p.best, lang);
  const body = (
    <>
      <span aria-hidden className="h-[21px] w-[21px] shrink-0">
        <Trophy />
      </span>
      <span
        data-testid="peek-text"
        className="truncate text-[14px] font-extrabold leading-none tabular-nums text-white"
        style={{ fontFamily: '"Baloo 2",system-ui,sans-serif' }}
      >
        {text}
      </span>
    </>
  );
  const box = 'flex h-7 max-w-full items-center gap-1.5 rounded-full';
  // 上榜的人还不够 10 个：只显示自己的最好成绩，没有底色，也不能点
  if (!p.board)
    return (
      <div data-testid="record-peek" className={box}>
        {body}
      </div>
    );
  return (
    <button
      type="button"
      data-testid="record-peek"
      aria-haspopup="dialog"
      onClick={onOpen}
      className={`${box} bg-[#27407c] pl-1.5 pr-3 ring-1 ring-inset ring-[#4a68ae] hover:bg-[#31509a]`}
    >
      {body}
    </button>
  );
}
