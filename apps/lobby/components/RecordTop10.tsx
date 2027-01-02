'use client';
// 游戏页的前 10 名：点顶条上的名次（RecordPeek）弹出来。前三名站领奖台，其余一行只有名次、头像、名字、成绩；
// 我的成绩只出现一次（用户 2027-01-01 定，原来的"装太满了"）。等级看头像框，不再放徽章和头衔牌。
// 数据用 lib/round-record.ts 已经取到的那份，点开不再请求。
import { useEffect } from 'react';
import { useBackClose } from '@/lib/back-close';
import { useUI } from '@/lib/ui';
import { Face } from '@/components/BoardBits';
import { openPlayer } from '@/lib/friends';
import { useI18n, type Lang } from '@/lib/i18n';
import { formatRecord, shortName, type RecordBoard, type RecordEntry } from '@/lib/records';

const INK = '#1d2b53';
const FONT = '"Baloo 2",system-ui,sans-serif';
const TOP10 = { en: 'Top 10', hl: 'Top 10', hi: 'टॉप 10' } as const;
const YOU = { en: 'You', hl: 'Tum', hi: 'आप' } as const;

/** 领奖台三级：台面、正面、台高（px；电脑上三级都再加高 44）、头像大小 */
const STEPS = [
  { top: '#ffe48a', face: '#ffc93c', low: '#f0a21f', h: 92, avatar: 68 },
  { top: '#eef2f9', face: '#c9d3e6', low: '#a3b1cc', h: 74, avatar: 54 },
  { top: '#ffcfa6', face: '#eda06a', low: '#cf7c45', h: 60, avatar: 54 },
] as const;

type Common = { board: RecordBoard; lang: Lang };
const nameOf = (e: RecordEntry, lang: Lang) => (e.isMe ? YOU[lang] : shortName(e.name || 'Player'));

/** 标题丝带：和各游戏主页标题牌下面那条青色丝带同一个画法 */
function Ribbon({ text }: { text: string }) {
  return (
    <div className="relative mx-auto h-[46px] w-[212px]">
      <svg viewBox="0 0 212 46" className="absolute inset-0 h-full w-full" aria-hidden>
        <g stroke={INK} strokeWidth="3" strokeLinejoin="round">
          <path d="M3 14h38v28H3l10-14z" fill="#137a71" />
          <path d="M209 14h-38v28h38l-10-14z" fill="#137a71" />
          <path d="M26 42l10-7V14z" fill="#0b514b" />
          <path d="M186 42l-10-7V14z" fill="#0b514b" />
          <path d="M24 4h164v31H24z" fill="#1fa398" />
        </g>
        <path d="M27 8.5h158" stroke="#5fe0d2" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <h2
        className="absolute inset-x-0 top-[3px] text-center text-[21px] font-extrabold leading-[34px] text-white"
        style={{ fontFamily: FONT, textShadow: `0 2px 0 ${INK}` }}
      >
        {text}
      </h2>
    </div>
  );
}

function Winner({ e, board, lang }: Common & { e: RecordEntry }) {
  const s = STEPS[e.rank - 1]!;
  return (
    <li
      data-testid="rb-row"
      className="flex w-[104px] flex-col items-center"
      style={{ order: [1, 0, 2][e.rank - 1] }}
    >
      <button
        type="button"
        disabled={!e.playerId}
        onClick={() => e.playerId && openPlayer(e.playerId)}
        className="flex w-full flex-col items-center"
      >
        <Face entry={e} size={s.avatar} />
        <span
          className={`mb-1 mt-1.5 w-full truncate px-1 text-center text-[13px] font-bold leading-[18px] ${e.isMe ? 'text-[#ffc93c]' : 'text-white'}`}
        >
          {nameOf(e, lang)}
        </span>
      </button>
      <div
        className="relative w-full border-[3px] border-b-0 text-center"
        style={{
          height: `calc(${s.h}px + var(--lift, 0px))`,
          borderColor: INK,
          borderRadius: '12px 12px 0 0',
          background: `linear-gradient(180deg,${s.top} 0 9px,${s.face} 9px 62%,${s.low})`,
          fontFamily: FONT,
          color: INK,
        }}
      >
        <span className="mt-[11px] block text-[26px] font-extrabold leading-[24px]">{e.rank}</span>
        <span className="block truncate px-1 text-[13px] font-bold tabular-nums leading-[17px]">
          {formatRecord(board.game, board.by, e.value, lang)}
        </span>
      </div>
    </li>
  );
}

function Line({ e, board, lang }: Common & { e: RecordEntry }) {
  return (
    <li data-testid="rb-row">
      <button
        type="button"
        disabled={!e.playerId}
        onClick={() => e.playerId && openPlayer(e.playerId)}
        className={`flex h-11 w-full items-center gap-3 px-3 text-left ${e.isMe ? 'rounded-2xl bg-[#ffdf94]' : ''}`}
        style={{ color: INK }}
      >
        <span className="w-6 shrink-0 text-center text-[14px] font-bold tabular-nums text-[#6b7697]">
          {e.rank}
        </span>
        <Face entry={e} size={28} />
        <span
          className={`min-w-0 flex-1 truncate text-[15px] ${e.isMe ? 'font-black' : 'font-bold'}`}
        >
          {nameOf(e, lang)}
        </span>
        <span className="shrink-0 text-[15px] font-black tabular-nums">
          {formatRecord(board.game, board.by, e.value, lang)}
        </span>
      </button>
    </li>
  );
}

function RecordTop10({
  board,
  onClose,
  onRegister,
}: {
  board: RecordBoard;
  onClose: () => void;
  onRegister: () => void;
}) {
  const { t, lang } = useI18n();
  const top = board.top.slice(0, 10);
  const me = board.me && board.me.value > 0 ? board.me : null;
  // 我已经在前 10 里：名单里那一行就是我，底下不再写一遍
  const mine = me && !top.some((e) => e.isMe) ? me : null;
  // 比用时的游戏要说清楚比的是什么；分数、关卡一看就懂，不写
  const sub = board.by === 'time' ? t(board.game === 'sadak' ? 'rbLapSub' : 'rbTimeSub') : null;
  return (
    <section
      data-testid="record-board"
      aria-label={TOP10[lang]}
      className="relative flex max-h-[88dvh] w-full flex-col rounded-t-[28px] border-[3px] border-b-0 bg-[#fff4dc] sm:max-h-[min(560px,88dvh)] sm:flex-row sm:rounded-[28px] sm:border-b-[3px]"
      style={{ borderColor: INK, boxShadow: '0 18px 50px rgba(5,10,30,.5)' }}
    >
      <button
        type="button"
        onClick={onClose}
        data-testid="rb-close"
        aria-label={t('rbHide')}
        className="k24-round-btn absolute -top-3 right-3 z-10 text-lg font-black sm:-right-4 sm:-top-4"
      >
        ×
      </button>

      {/* 前三名：夜空 + 光芒 + 领奖台 */}
      <div
        className="relative flex shrink-0 flex-col justify-end rounded-t-[24px] border-b-[3px] sm:w-[356px] sm:rounded-l-[24px] sm:rounded-tr-none sm:border-b-0 sm:border-r-[3px]"
        style={{
          borderColor: INK,
          background: 'linear-gradient(180deg,#27407c,#3c5ca6)',
        }}
      >
        <span
          aria-hidden
          className="absolute inset-0 overflow-hidden rounded-[inherit]"
          style={{
            background:
              'repeating-conic-gradient(from 0deg at 50% 58%,rgba(255,228,138,.13) 0 9deg,transparent 9deg 20deg)',
            WebkitMask: 'radial-gradient(75% 75% at 50% 58%,#000 20%,transparent)',
            mask: 'radial-gradient(75% 75% at 50% 58%,#000 20%,transparent)',
          }}
        />
        <div className="relative -mt-4 sm:absolute sm:inset-x-0 sm:top-0">
          <Ribbon text={TOP10[lang]} />
          {sub && (
            <p className="mt-1 px-4 text-center text-[12px] font-bold text-[#dbe5ff]">{sub}</p>
          )}
        </div>
        <ol className="relative mt-4 flex items-end justify-center px-3 sm:mt-16 sm:[--lift:44px]">
          {top.slice(0, 3).map((e) => (
            <Winner key={e.rank} e={e} board={board} lang={lang} />
          ))}
        </ol>
      </div>

      {/* 第 4 到 10 名 */}
      <div className="flex min-h-0 flex-1 flex-col pb-[env(safe-area-inset-bottom)]">
        <ol
          data-testid="rb-list"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 pt-2 sm:px-4 sm:py-4"
        >
          {top.slice(3).map((e) => (
            <Line key={e.rank} e={e} board={board} lang={lang} />
          ))}
        </ol>
        {mine && (
          <div
            className="mx-3 flex h-[60px] shrink-0 items-center gap-3 border-t-2 border-dotted px-3 sm:mx-4"
            style={{ borderColor: '#d9bf86', color: INK }}
          >
            {mine.rank && (
              <span
                data-testid="rb-my-rank"
                className="min-w-6 shrink-0 text-center text-[14px] font-bold tabular-nums text-[#6b7697]"
              >
                {mine.rank}
              </span>
            )}
            <span className="text-[15px] font-black">{YOU[lang]}</span>
            <span
              data-testid="rb-my-best"
              className={`text-[15px] font-black tabular-nums ${mine.registered ? 'ml-auto' : ''}`}
            >
              {formatRecord(board.game, board.by, mine.value, lang)}
            </span>
            {!mine.registered && (
              <button
                type="button"
                onClick={onRegister}
                className="k24-candy ml-auto shrink-0 px-5 py-1.5 !text-[15px]"
              >
                {t('rbPeekJoin')}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** 层级比玩家资料卡、登录窗（z-60）低：点榜上的人，资料卡盖在上面 */
export default function RecordTop10Modal({
  board,
  onClose,
}: {
  board: RecordBoard;
  onClose: () => void;
}) {
  useBackClose(true, onClose);
  const { lang } = useI18n();
  const { openAuth } = useUI();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[58] flex items-end justify-center bg-[#0c1530]/70 sm:items-center sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={TOP10[lang]}
        data-testid="record-modal"
        className="w-full min-w-0 max-w-md sm:max-w-[760px]"
        onClick={(e) => e.stopPropagation()}
      >
        <RecordTop10
          board={board}
          onClose={onClose}
          onRegister={() => {
            onClose();
            openAuth({ mode: 'login', quick: true });
          }}
        />
      </div>
    </div>
  );
}
