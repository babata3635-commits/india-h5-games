'use client';
// 游戏顶条上的小入口：打完第一局才出现（lib/round-record.ts）。一个奖杯 + 一个词：名次，点开看前 10 名（RecordTop10）。
// 第一次出现、名次变好时弹一下，代替原来底部那条重复的提示。
import { useEffect, useRef, useState } from 'react';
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
  // 名次变好了：换一个 key 让小入口重新弹一下（第一次出现时本来就会弹）
  const rank = p?.rank ?? null;
  const last = useRef(rank);
  const [pops, setPops] = useState(0);
  useEffect(() => {
    if (rank !== null && last.current !== null && rank < last.current) setPops((n) => n + 1);
    last.current = rank;
  }, [rank]);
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
      key={pops}
      type="button"
      data-testid="record-peek"
      aria-haspopup="dialog"
      onClick={onOpen}
      className={`${box} k24-peek-pop bg-[#27407c] pl-1.5 pr-3 ring-1 ring-inset ring-[#4a68ae] hover:bg-[#31509a]`}
    >
      {body}
    </button>
  );
}
