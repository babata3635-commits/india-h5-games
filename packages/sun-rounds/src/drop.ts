import { applyX100, checkStake, drawLucky, luckyEvBps } from './config';
import { badRound, type Rules, type Step, type WagerConfig } from './types';

/**
 * Gulal Drop（弹珠掉落）
 *
 * - 选押注额、风险档（low / mid / high）和球数（1–5），一次请求里服务端把每颗球的路径都抽好并立即结算。
 * - 每颗球经过 10 排钉子，每排独立地向左或向右（各 50%），落进 11 个桶之一；桶号 = 向右的次数。
 * - 每个桶的倍数 = 形状表 × 系数，系数让「按二项分布加权的期望」正好等于基础返奖率（向下取整，永远不多给）。
 *   风险档只改变形状：high 档中间很低、两边很高。
 * - 彩球：每颗球另外独立抽一次幸运加倍（概率见 lucky 表），这颗球的派奖再乘这个倍数；
 *   基础返奖率 = rtpBps ÷ 加倍期望，所以长期返奖率不变。
 */
export const DROP_ROWS = 10;
export const DROP_MAX_BALLS = 5;
export type DropRisk = 'low' | 'mid' | 'high';
export const DROP_RISKS: DropRisk[] = ['low', 'mid', 'high'];

// 11 个桶的相对倍数（对称）
const SHAPES: Record<DropRisk, number[]> = {
  low: [60, 22, 14, 11, 9, 5, 9, 11, 14, 22, 60],
  mid: [240, 55, 20, 12, 6, 3, 6, 12, 20, 55, 240],
  high: [1100, 150, 30, 9, 3, 2, 3, 9, 30, 150, 1100],
};
// C(10, i)
const WAYS = [1, 10, 45, 120, 210, 252, 210, 120, 45, 10, 1];
const TOTAL = 1024;

export interface DropBall {
  /** 每排的方向：0 = 左，1 = 右 */
  path: number[];
  slot: number;
  x100: number;
  /** 幸运加倍（没有 = 1） */
  boost: number;
  payout: number;
}

export interface DropState {
  stake: number;
  risk: DropRisk;
  balls: DropBall[];
  /** 本局用的倍数表（百分之一） */
  table: number[];
}
export type DropView = DropState;

/** 某个风险档的 11 个桶倍数（百分之一）。期望 × 加倍期望 ≤ rtpBps。 */
export function dropTable(risk: DropRisk, cfg: Pick<WagerConfig, 'rtpBps' | 'lucky'>): number[] {
  const shape = SHAPES[risk];
  const ev = shape.reduce((a, v, i) => a + v * WAYS[i]!, 0) / TOTAL;
  const base = (cfg.rtpBps * 10000) / luckyEvBps(cfg.lucky) / 10000;
  return shape.map((v) => Math.floor((v * base * 100) / ev));
}

/** 三个风险档的倍数表，给客户端在下注前显示。 */
export const dropTables = (cfg: Pick<WagerConfig, 'rtpBps' | 'lucky'>) =>
  Object.fromEntries(DROP_RISKS.map((r) => [r, dropTable(r, cfg)])) as Record<DropRisk, number[]>;

export const dropRules: Rules<DropState, DropView> = {
  gameId: 'drop',
  defaults: {
    enabled: true,
    minStake: 200,
    maxStake: 10_000,
    stakes: [200, 500, 1000, 2000, 5000],
    rtpBps: 9600,
    maxPayout: 2_000_000,
    // 约 8% 的球是彩球；加倍期望 ×1.106
    lucky: [
      [2, 600],
      [3, 150],
      [5, 40],
    ],
  },

  create(params, cfg, rng): Step<DropState> {
    const p = params as { stake?: unknown; risk?: unknown; balls?: unknown } | null;
    const stake = checkStake(p?.stake, cfg);
    const risk = p?.risk;
    if (risk !== 'low' && risk !== 'mid' && risk !== 'high') throw badRound('bad risk');
    const n = p?.balls ?? 1;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > DROP_MAX_BALLS)
      throw badRound(`balls must be 1-${DROP_MAX_BALLS}`);
    const table = dropTable(risk, cfg);
    const balls: DropBall[] = [];
    let payout = 0;
    for (let b = 0; b < n; b++) {
      const path = Array.from({ length: DROP_ROWS }, () => rng.int(2));
      const slot = path.reduce((a, v) => a + v, 0);
      const boost = drawLucky(cfg.lucky, rng);
      const x100 = table[slot]!;
      const win = applyX100(stake, x100) * boost;
      payout += win;
      balls.push({ path, slot, x100, boost, payout: win });
    }
    payout = Math.min(payout, cfg.maxPayout);
    return { state: { stake, risk, balls, table }, debit: stake * n, payout, done: true };
  },

  act(): Step<DropState> {
    throw badRound('round is over');
  },

  view: (s) => s,
};
