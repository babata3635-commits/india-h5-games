import { applyX100, baseBps, checkStake, drawLucky } from './config';
import { badRound, type Rng, type Rules, type Step, type WagerConfig } from './types';

/**
 * Patang Hi-Lo（风筝猜大小）
 *
 * - 开局押一注，亮出一只 1–13 的风筝。每次都从 1–13 里独立均匀地抽（不是一副会抽完的牌）。
 * - 猜下一只「更大」或「更小」。数字相同算平：奖池不变，继续。
 * - 猜对：奖池 × 倍数。倍数 = 基础返奖率 ÷ 猜中概率（去掉平局后的条件概率），向下取到 0.01，最低 ×1。
 * - 幸运风筝：每次开奖另外独立抽一次幸运加倍（×2…×25，概率见 lucky 表）。猜对且飞出来的是幸运风筝时，
 *   奖池再乘这个倍数。加倍在猜之前看不到，和输赢独立；基础返奖率 = rtpBps ÷ 加倍期望，
 *   所以每一步的期望仍 ≤ 返奖率，任何策略（包括换风筝）的期望回报都不会超过押注。
 *   几乎必中的猜法按完整返奖率算倍数，不出幸运加倍（见 hiloOdds）。
 * - 猜错：本局结束，派奖 0。
 * - 至少猜对一次（倍数大于 ×1 的）后可以随时收手，拿走奖池。奖池到达 maxPayout 自动收手。
 * - 每局可以换一次风筝（重新抽当前这只），不花钱。
 */
export const HILO_MAX = 13;
export const HILO_SKIPS = 1;
const HISTORY = 12;

export type HiloGuess = 'hi' | 'lo';

export interface HiloState {
  stake: number;
  rtpBps: number;
  /** 基础赔率用的返奖率（扣掉幸运加倍的期望） */
  baseBps: number;
  lucky: Array<[number, number]>;
  maxPayout: number;
  card: number;
  pot: number;
  streak: number;
  skipsLeft: number;
  /** 最近若干步：from → to，guess 为 'skip' 表示换风筝 */
  history: Array<{
    from: number;
    to: number;
    guess: HiloGuess | 'skip';
    x100: number;
    /** 幸运风筝的加倍（只在猜对时出现） */
    boost?: number;
  }>;
  result: 'playing' | 'cashed' | 'lost';
}

export interface HiloView extends HiloState {
  /** 当前这只风筝两种猜法的倍数；null = 不能这么猜（1 不能猜更小，13 不能猜更大） */
  hi: { x100: number; chance: number; lucky: boolean } | null;
  lo: { x100: number; chance: number; lucky: boolean } | null;
  canCashOut: boolean;
}

/**
 * 某只风筝下，一种猜法的倍数（百分之一）。
 * 按基础返奖率算出来 ≥ ×1.01 的猜法可以出幸运风筝（lucky = true）；
 * 几乎必中的猜法按基础返奖率会不到 ×1.01，这类改按完整返奖率算、且不出幸运风筝，免得白白亏奖池。
 */
export function hiloOdds(card: number, guess: HiloGuess, rtpBps: number, baseBps = rtpBps) {
  const wins = guess === 'hi' ? HILO_MAX - card : card - 1;
  if (wins <= 0) return null;
  // 平局不算输赢，所以按 12 种「不同」的结果算概率
  const chance = wins / (HILO_MAX - 1);
  const at = (bps: number) => Math.floor((bps * (HILO_MAX - 1)) / wins / 100);
  const base = at(baseBps);
  if (base >= 101 && baseBps < rtpBps) return { x100: base, chance, lucky: true };
  return { x100: Math.max(100, at(rtpBps)), chance, lucky: false };
}

const draw = (rng: Rng) => 1 + rng.int(HILO_MAX);

function push(s: HiloState, h: HiloState['history'][number]) {
  s.history = [...s.history, h].slice(-HISTORY);
}

export const hiloRules: Rules<HiloState, HiloView> = {
  gameId: 'hilo',
  defaults: {
    enabled: true,
    minStake: 500,
    maxStake: 20_000,
    stakes: [500, 1000, 2000, 5000, 10_000],
    rtpBps: 9600,
    maxPayout: 2_000_000,
    // 约 12% 的风筝是幸运风筝；加倍期望 ×1.219，基础返奖率约 78.8%
    lucky: [
      [2, 800],
      [3, 300],
      [5, 100],
      [10, 30],
      [25, 5],
    ],
  },

  create(params, cfg, rng): Step<HiloState> {
    const stake = checkStake((params as { stake?: unknown } | null)?.stake, cfg);
    const state: HiloState = {
      stake,
      rtpBps: cfg.rtpBps,
      baseBps: baseBps(cfg),
      lucky: cfg.lucky,
      maxPayout: cfg.maxPayout,
      card: draw(rng),
      pot: stake,
      streak: 0,
      skipsLeft: HILO_SKIPS,
      history: [],
      result: 'playing',
    };
    return { state, debit: stake, payout: 0, done: false };
  },

  act(prev, action, _cfg: WagerConfig, rng): Step<HiloState> {
    // 兼容加幸运风筝之前存下的对局
    const s: HiloState = {
      ...prev,
      baseBps: prev.baseBps ?? prev.rtpBps,
      lucky: prev.lucky ?? [],
      history: [...prev.history],
    };
    if (s.result !== 'playing') throw badRound('round is over');
    const type = (action as { type?: unknown } | null)?.type;

    if (type === 'cashout') {
      if (s.streak < 1) throw badRound('guess right at least once before cashing out');
      s.result = 'cashed';
      return { state: s, debit: 0, payout: s.pot, done: true };
    }

    if (type === 'skip') {
      if (s.skipsLeft < 1) throw badRound('no swaps left');
      const to = draw(rng);
      push(s, { from: s.card, to, guess: 'skip', x100: 100 });
      s.card = to;
      s.skipsLeft -= 1;
      return { state: s, debit: 0, payout: 0, done: false };
    }

    if (type === 'guess') {
      const guess = (action as { guess?: unknown }).guess;
      if (guess !== 'hi' && guess !== 'lo') throw badRound('guess must be hi or lo');
      const odds = hiloOdds(s.card, guess, s.rtpBps, s.baseBps);
      if (!odds) throw badRound('that guess is not possible for this kite');
      const to = draw(rng);
      // 不管输赢都抽，保证幸运加倍和结果独立
      const luck = drawLucky(s.lucky, rng);
      const from = s.card;
      s.card = to;
      if (to === from) {
        push(s, { from, to, guess, x100: 100 });
        return { state: s, debit: 0, payout: 0, done: false };
      }
      const won = guess === 'hi' ? to > from : to < from;
      if (!won) {
        push(s, { from, to, guess, x100: 0 });
        s.result = 'lost';
        s.pot = 0;
        return { state: s, debit: 0, payout: 0, done: true };
      }
      // ×1 的猜法不算连胜，不能靠它零风险解锁收手；只有 lucky 的猜法出幸运加倍
      const boost = odds.lucky && luck > 1 ? luck : undefined;
      push(
        s,
        boost ? { from, to, guess, x100: odds.x100, boost } : { from, to, guess, x100: odds.x100 },
      );
      if (odds.x100 > 100) s.streak += 1;
      s.pot = Math.min(s.maxPayout, applyX100(s.pot, odds.x100) * (boost ?? 1));
      if (s.pot >= s.maxPayout) {
        s.result = 'cashed';
        return { state: s, debit: 0, payout: s.pot, done: true };
      }
      return { state: s, debit: 0, payout: 0, done: false };
    }

    throw badRound('unknown action');
  },

  view(prev): HiloView {
    const s = { ...prev, baseBps: prev.baseBps ?? prev.rtpBps, lucky: prev.lucky ?? [] };
    const playing = s.result === 'playing';
    return {
      ...s,
      hi: playing ? hiloOdds(s.card, 'hi', s.rtpBps, s.baseBps) : null,
      lo: playing ? hiloOdds(s.card, 'lo', s.rtpBps, s.baseBps) : null,
      canCashOut: playing && s.streak >= 1,
    };
  },
};
