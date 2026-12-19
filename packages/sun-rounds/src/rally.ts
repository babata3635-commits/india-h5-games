import { applyX100, baseBps, checkStake, drawLucky } from './config';
import { badRound, type Rng, type Rules, type Step } from './types';

/**
 * Rickshaw Rally（三轮车竞猜）
 *
 * - 开局（不扣费）：服务端给 4 辆车各定一个「实力」权重，并按权重算出所有玩法的赔率，公开给玩家。
 * - 下注：最多 MAX_BETS 注，三种玩法：
 *     win    猜冠军
 *     place  猜进前二
 *     exacta 猜冠军 + 亚军（顺序要对）
 * - 开奖：按权重不放回地依次抽出名次（第一名按权重抽，剩下的再按权重抽第二名……）。
 *   每种玩法的赔率 = 基础返奖率 ÷ 该结果的真实概率，向下取到 0.01。
 * - 节日加倍：下注锁定后，每场另外独立抽一次加倍（×2…×10，概率见 lucky 表），抽中时这一场所有中奖的注
 *   都再乘这个倍数。基础返奖率 = rtpBps ÷ 加倍期望，所以每一注的期望仍 ≤ 返奖率。
 *   基础赔率不到 ×1.01 的玩法不开放（避免「几乎必中 + 加倍」变成正期望）。
 * - 名次在下注请求里由服务端抽出并立即结算，客户端只是把结果演成一段比赛。
 */
export const RALLY_RUNNERS = 4;
export const RALLY_MAX_BETS = 4;

export type RallyBetKind = 'win' | 'place' | 'exacta';
export interface RallyBet {
  kind: RallyBetKind;
  /** 车号 0–3；exacta 时是冠军 */
  a: number;
  /** exacta 的亚军 */
  b?: number;
  stake: number;
}

export interface RallyOdds {
  /** win[i]：i 号车夺冠的倍数（百分之一） */
  win: number[];
  /** place[i]：i 号车进前二的倍数 */
  place: number[];
  /** exacta[i][j]：i 冠 j 亚的倍数（i = j 时为 0） */
  exacta: number[][];
}

export interface RallyState {
  rtpBps: number;
  /** 基础赔率用的返奖率（扣掉节日加倍的期望） */
  baseBps: number;
  lucky: Array<[number, number]>;
  /** 这一场的节日加倍；下注前为 1 */
  boost: number;
  /** 各车的权重（千分比，和为 1000） */
  weights: number[];
  odds: RallyOdds;
  bets: Array<RallyBet & { x100: number; won: boolean; payout: number }>;
  /** 名次：order[0] 是冠军的车号。下注前为 null */
  order: number[] | null;
  result: 'betting' | 'finished';
}

export type RallyView = RallyState & {
  /** 1–5 的状态星级，纯展示用（由权重换算） */
  form: number[];
};

// 几种「阵容」模板：有势均力敌的，也有一强三弱的。抽一个再打乱到四辆车上，并加一点抖动。
const TEMPLATES = [
  [400, 280, 200, 120],
  [340, 290, 220, 150],
  [300, 270, 240, 190],
  [450, 250, 180, 120],
  [360, 360, 160, 120],
  [330, 250, 250, 170],
];

export function rallyProbabilities(weights: number[]) {
  const total = weights.reduce((a, b) => a + b, 0);
  const p = weights.map((w) => w / total);
  const exacta = p.map((pi, i) => p.map((pj, j) => (i === j ? 0 : (pi * pj) / (1 - pi))));
  // 进前二 = 夺冠 + 别人夺冠且自己第二
  const place = p.map((pi, i) => pi + p.reduce((acc, _pj, j) => acc + (exacta[j]?.[i] ?? 0), 0));
  return { win: p, place, exacta };
}

/** 0 = 这种玩法本场不开放 */
const toX100 = (rtpBps: number, prob: number) => {
  if (prob <= 0) return 0;
  const x = Math.floor(rtpBps / prob / 100);
  return x >= 101 ? x : 0;
};

export function rallyOdds(weights: number[], rtpBps: number): RallyOdds {
  const pr = rallyProbabilities(weights);
  return {
    win: pr.win.map((p) => toX100(rtpBps, p)),
    place: pr.place.map((p) => toX100(rtpBps, p)),
    exacta: pr.exacta.map((row) => row.map((p) => toX100(rtpBps, p))),
  };
}

function lineup(rng: Rng): number[] {
  const t = [...TEMPLATES[rng.int(TEMPLATES.length)]!];
  // 抖动 ±20，再归一到 1000
  const j = t.map((w) => w + rng.int(41) - 20);
  for (let i = j.length - 1; i > 0; i--) {
    const k = rng.int(i + 1);
    [j[i], j[k]] = [j[k]!, j[i]!];
  }
  const sum = j.reduce((a, b) => a + b, 0);
  const out = j.map((w) => Math.round((w * 1000) / sum));
  out[0]! += 1000 - out.reduce((a, b) => a + b, 0);
  return out;
}

/** 按权重不放回抽出完整名次。 */
export function drawOrder(weights: number[], rng: Rng): number[] {
  const left = weights.map((w, i) => ({ i, w }));
  const order: number[] = [];
  while (left.length > 1) {
    const total = left.reduce((a, r) => a + r.w, 0);
    let x = rng.float() * total;
    let pick = left.length - 1;
    for (let k = 0; k < left.length; k++) {
      x -= left[k]!.w;
      if (x < 0) {
        pick = k;
        break;
      }
    }
    order.push(left.splice(pick, 1)[0]!.i);
  }
  order.push(left[0]!.i);
  return order;
}

const isRunner = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < RALLY_RUNNERS;

export function betWins(bet: RallyBet, order: number[]): boolean {
  if (bet.kind === 'win') return order[0] === bet.a;
  if (bet.kind === 'place') return order[0] === bet.a || order[1] === bet.a;
  return order[0] === bet.a && order[1] === bet.b;
}

export const rallyRules: Rules<RallyState, RallyView> = {
  gameId: 'rally',
  defaults: {
    enabled: true,
    minStake: 500,
    maxStake: 20_000,
    stakes: [500, 1000, 2000, 5000],
    rtpBps: 9600,
    maxPayout: 2_000_000,
    // 约 14% 的比赛是节日加倍；加倍期望 ×1.21，基础返奖率约 79.3%
    lucky: [
      [2, 1000],
      [3, 300],
      [5, 80],
      [10, 20],
    ],
  },

  create(_params, cfg, rng): Step<RallyState> {
    const weights = lineup(rng);
    const base = baseBps(cfg);
    const state: RallyState = {
      rtpBps: cfg.rtpBps,
      baseBps: base,
      lucky: cfg.lucky,
      boost: 1,
      weights,
      odds: rallyOdds(weights, base),
      bets: [],
      order: null,
      result: 'betting',
    };
    return { state, debit: 0, payout: 0, done: false };
  },

  act(prev, action, cfg, rng): Step<RallyState> {
    if (prev.result !== 'betting') throw badRound('race is over');
    const a = action as { type?: unknown; bets?: unknown } | null;
    if (a?.type !== 'bet') throw badRound('unknown action');
    if (!Array.isArray(a.bets) || a.bets.length < 1 || a.bets.length > RALLY_MAX_BETS)
      throw badRound(`place 1-${RALLY_MAX_BETS} bets`);

    const seen = new Set<string>();
    const bets: RallyBet[] = a.bets.map((raw: unknown) => {
      const o = raw as Record<string, unknown> | null;
      const kind = o?.kind;
      if (kind !== 'win' && kind !== 'place' && kind !== 'exacta') throw badRound('bad bet kind');
      if (!isRunner(o!.a)) throw badRound('bad runner');
      const bet: RallyBet = { kind, a: o!.a, stake: checkStake(o!.stake, cfg) };
      if (kind === 'exacta') {
        if (!isRunner(o!.b) || o!.b === o!.a) throw badRound('exacta needs two different runners');
        bet.b = o!.b;
      }
      const key = `${kind}:${bet.a}:${bet.b ?? ''}`;
      if (seen.has(key)) throw badRound('duplicate bet');
      seen.add(key);
      return bet;
    });
    const debit = bets.reduce((sum, b) => sum + b.stake, 0);
    if (debit > cfg.maxStake) throw badRound(`total stake must not exceed ${cfg.maxStake}`);

    const order = drawOrder(prev.weights, rng);
    const boost = drawLucky(prev.lucky ?? [], rng);
    let payout = 0;
    const settled = bets.map((b) => {
      const x100 =
        b.kind === 'win'
          ? prev.odds.win[b.a]!
          : b.kind === 'place'
            ? prev.odds.place[b.a]!
            : prev.odds.exacta[b.a]![b.b!]!;
      if (!x100) throw badRound('that bet is not offered in this race');
      const won = betWins(b, order);
      const p = won ? applyX100(b.stake, x100) * boost : 0;
      payout += p;
      return { ...b, x100, won, payout: p };
    });
    payout = Math.min(payout, cfg.maxPayout);
    const state: RallyState = { ...prev, boost, bets: settled, order, result: 'finished' };
    return { state, debit, payout, done: true };
  },

  view(s): RallyView {
    const max = Math.max(...s.weights);
    const min = Math.min(...s.weights);
    const form = s.weights.map((w) =>
      max === min ? 3 : 1 + Math.round(((w - min) / (max - min)) * 4),
    );
    return { ...s, form };
  },
};
