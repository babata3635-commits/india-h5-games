import { applyX100, checkStake, drawLucky, luckyEvBps } from './config';
import { badRound, type Rng, type Rules, type Step } from './types';

/**
 * Mithai Box（翻格子）
 *
 * - 5×5 的点心盒，开局押一注并选辣椒数量（3 / 5 / 8 / 12）。服务端把辣椒藏进格子里，位置只存在服务端。
 * - 每翻开一格点心，奖池按「公平倍数」增长：第 k 次翻对的概率是 (安全格剩余 ÷ 未翻格剩余)，倍数是它的倒数。
 *   返奖率在第一次翻对时一次性乘上，所以任何时候收手，期望回报都 ≤ 返奖率 × 押注。
 * - 金色点心：每次翻格另外独立抽一次幸运加倍（概率见 lucky 表），翻对时奖池再乘这个倍数。
 *   每一步的基础倍数都除以加倍的期望，所以加倍不会抬高长期返奖率。
 * - 翻到辣椒：本局结束，奖池清零。翻对至少一格后可以随时收手；全部点心翻完或到达 maxPayout 自动收手。
 */
export const MINES_CELLS = 25;
export const MINES_CHOICES = [3, 5, 8, 12] as const;

export interface MinesState {
  stake: number;
  rtpBps: number;
  lucky: Array<[number, number]>;
  maxPayout: number;
  /** 辣椒数量 */
  count: number;
  /** 辣椒位置（0–24）。只在服务端；对局结束后才随视图公开 */
  mines: number[];
  /** 已翻开的格子，按顺序 */
  picks: number[];
  /** 每次翻对时的幸运加倍（没有 = 1），和 picks 一一对应 */
  boosts: number[];
  pot: number;
  result: 'playing' | 'cashed' | 'lost';
}

export interface MinesView extends Omit<MinesState, 'mines'> {
  /** 对局进行中为 null */
  mines: number[] | null;
  /** 下一格翻对的概率和基础倍数（百分之一，相对当前奖池）；没有可翻的格子时为 null */
  next: { chance: number; x100: number } | null;
  /** 下一格翻对后的奖池（不含幸运加倍） */
  nextPot: number;
  canCashOut: boolean;
}

/** 已经翻对 k 格之后，再翻一格的概率和基础倍数（百分之一）。 */
export function minesStep(
  count: number,
  k: number,
  rtpBps: number,
  lucky: Array<[number, number]>,
) {
  const left = MINES_CELLS - k;
  const safe = MINES_CELLS - count - k;
  if (safe <= 0) return null;
  const chance = safe / left;
  // 返奖率只在第一步乘一次；每一步都除以加倍期望
  const bps = ((k === 0 ? rtpBps : 10000) * 10000) / luckyEvBps(lucky);
  const x100 = Math.floor((bps * left) / safe / 100);
  return { chance, x100 };
}

function place(count: number, rng: Rng): number[] {
  const cells = Array.from({ length: MINES_CELLS }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [cells[i], cells[j]] = [cells[j]!, cells[i]!];
  }
  return cells.slice(0, count).sort((a, b) => a - b);
}

export const minesRules: Rules<MinesState, MinesView> = {
  gameId: 'mines',
  defaults: {
    enabled: true,
    minStake: 500,
    maxStake: 20_000,
    stakes: [500, 1000, 2000, 5000, 10_000],
    rtpBps: 9600,
    maxPayout: 2_000_000,
    // 约 3.5% 的点心是金色的；加倍期望 ×1.055
    lucky: [
      [2, 300],
      [5, 40],
      [10, 10],
    ],
  },

  create(params, cfg, rng): Step<MinesState> {
    const p = params as { stake?: unknown; count?: unknown } | null;
    const stake = checkStake(p?.stake, cfg);
    const count = p?.count;
    if (!MINES_CHOICES.includes(count as (typeof MINES_CHOICES)[number]))
      throw badRound(`count must be one of ${MINES_CHOICES.join(', ')}`);
    const state: MinesState = {
      stake,
      rtpBps: cfg.rtpBps,
      lucky: cfg.lucky,
      maxPayout: cfg.maxPayout,
      count: count as number,
      mines: place(count as number, rng),
      picks: [],
      boosts: [],
      pot: stake,
      result: 'playing',
    };
    return { state, debit: stake, payout: 0, done: false };
  },

  act(prev, action, _cfg, rng): Step<MinesState> {
    const s: MinesState = { ...prev, picks: [...prev.picks], boosts: [...prev.boosts] };
    if (s.result !== 'playing') throw badRound('round is over');
    const a = action as { type?: unknown; cell?: unknown } | null;

    if (a?.type === 'cashout') {
      if (s.picks.length < 1) throw badRound('open at least one box before collecting');
      s.result = 'cashed';
      return { state: s, debit: 0, payout: s.pot, done: true };
    }

    if (a?.type === 'pick') {
      const cell = a.cell;
      if (typeof cell !== 'number' || !Number.isInteger(cell) || cell < 0 || cell >= MINES_CELLS)
        throw badRound('bad cell');
      if (s.picks.includes(cell)) throw badRound('already opened');
      const step = minesStep(s.count, s.picks.length, s.rtpBps, s.lucky)!;
      // 不管输赢都抽，保证加倍和结果独立
      const luck = drawLucky(s.lucky, rng);
      s.picks.push(cell);
      if (s.mines.includes(cell)) {
        s.boosts.push(1);
        s.result = 'lost';
        s.pot = 0;
        return { state: s, debit: 0, payout: 0, done: true };
      }
      s.boosts.push(luck);
      s.pot = Math.min(s.maxPayout, applyX100(s.pot, step.x100) * luck);
      const cleared = s.picks.length >= MINES_CELLS - s.count;
      if (cleared || s.pot >= s.maxPayout) {
        s.result = 'cashed';
        return { state: s, debit: 0, payout: s.pot, done: true };
      }
      return { state: s, debit: 0, payout: 0, done: false };
    }

    throw badRound('unknown action');
  },

  view(s): MinesView {
    const playing = s.result === 'playing';
    const next = playing ? minesStep(s.count, s.picks.length, s.rtpBps, s.lucky ?? []) : null;
    return {
      ...s,
      mines: playing ? null : s.mines,
      next,
      nextPot: next ? Math.min(s.maxPayout, applyX100(s.pot, next.x100)) : s.pot,
      canCashOut: playing && s.picks.length >= 1,
    };
  },
};
