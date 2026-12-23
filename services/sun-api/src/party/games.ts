import { Game as BlocksGame } from '../../../../games/blocks/src/logic/blocks';
import { RACE_MAX_MOVES, RaceGame as ShaadiRace } from '../../../../games/shaadi/src/logic/race';
import { carromRules } from './carrom';

/**
 * 能开好友房间的游戏。
 * - race：同一个种子、同一段时间里各打各的，比分数。服务端按种子重放每一步，分数以服务端为准。
 * - ludo：Goti Raja 2–4 人轮流下棋，服务端掷骰、判定、超时代走。
 * - turns：两人轮流出手（carrom），服务端跑规则（TurnRules），超时 / 掉线托管代打。
 *
 * 新接一款比分游戏，二选一：
 * - 实现 RaceRules（纯逻辑、给定种子完全确定），服务端重放每一步算分（blocks）；
 * - 动作类游戏没法逐步重放：给 scoreCap，客户端自己报分（race:score 消息 {t:'score'}），
 *   服务端只做合理性检查（分数只增不减、不超过 base + perSec × 已过秒数）。好友对战不发奖励，
 *   这一档够用。
 */
export interface RaceRules<G = unknown> {
  create(seed: number): G;
  /** 走一步；不合法返回 false（棋盘不变）。move 是游戏自己定义的小数组。 */
  apply(game: G, move: number[]): boolean;
  score(game: G): number;
  /** 这块棋盘已经走不下去了（提前结束） */
  over(game: G): boolean;
  /** 一局最多几步（防止刷消息） */
  maxMoves: number;
}

const blocksRules: RaceRules<BlocksGame> = {
  create: (seed) => new BlocksGame(seed),
  apply(g, m) {
    if (m.length !== 3 || !m.every((x) => Number.isInteger(x))) return false;
    const [slot, r, c] = m as [number, number, number];
    if (slot < 0 || slot > 2) return false;
    return g.place(slot, r, c) !== null;
  },
  score: (g) => g.score,
  over: (g) => g.over,
  maxMoves: 600,
};

/**
 * Shaadi Sajao（合成 + 订单）：同种子同棋盘同订单序列，生成器按步数冷却，比交付订单得分。
 * move：[0, from, to] 拖动 / [1, cell] 点生成器 / [2, slot] 交订单 / [3, cell] 卖掉。
 * 合法性（整数、范围、长度）都在 RaceGame.apply 里查。
 */
const shaadiRules: RaceRules<ShaadiRace> = {
  create: (seed) => new ShaadiRace(seed),
  apply: (g, m) => g.apply(m),
  score: (g) => g.score,
  over: (g) => g.over,
  maxMoves: RACE_MAX_MOVES,
};

/**
 * 两人轮流出手、服务端判定的游戏（carrom）：服务器跑规则，客户端只发这一步，收到结果后本地播动画。
 */
export interface TurnRules<S = unknown> {
  create(seed: number, opts: { tokens: 2 | 4; first: number }): S;
  /** 现在轮到哪个座位 */
  turn(s: S): number;
  over(s: S): boolean;
  /** 走一步（已确认轮到他）。不合法返回 null；合法时改 s，返回规范后的这一步和客户端播放要多久 */
  play(s: S, mv: unknown): { mv: unknown; ms: number } | null;
  /** 托管 / 超时代打的一步 */
  bot(s: S): unknown;
  results(s: S): Array<{ seat: number; score: number; place: number }>;
}

export type PartyKind = 'race' | 'ludo' | 'turns';

export interface PartyGameDef {
  kind: PartyKind;
  minPlayers: number;
  maxPlayers: number;
  race?: RaceRules<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  turns?: TurnRules<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** race：可选的时长（秒），第一个是默认 */
  durations?: number[];
  /** race 且没有 RaceRules：客户端报分的上限 */
  scoreCap?: { perSec: number; base: number };
}

/** 客户端报分的比分游戏：2–6 人，默认 2 分钟 */
const scored = (perSec: number, base: number, durations = [120, 60, 180]): PartyGameDef => ({
  kind: 'race',
  minPlayers: 2,
  maxPlayers: 6,
  durations,
  scoreCap: { perSec, base },
});

export const PARTY_GAMES: Record<string, PartyGameDef> = {
  blocks: {
    kind: 'race',
    minPlayers: 2,
    maxPlayers: 6,
    race: blocksRules,
    durations: [120, 60, 180],
  },
  shaadi: {
    kind: 'race',
    minPlayers: 2,
    maxPlayers: 6,
    race: shaadiRules,
    durations: [120, 60, 180],
  },
  goti: { kind: 'ludo', minPlayers: 2, maxPlayers: 4 },
  carrom: { kind: 'turns', minPlayers: 2, maxPlayers: 2, turns: carromRules },
  // 客户端报分（上限按 game_limits 放宽一倍；好友对战不发奖励）
  kancha: scored(80, 8000),
  jod: scored(800, 40000),
  bazaar: scored(240, 8000),
  jet: scored(200, 2000),
  bhoot: scored(120, 7000, [180, 120, 60]),
  sadak: scored(80, 4000),
  gaon: scored(12, 400),
  chakka: scored(4, 80),
  runner: scored(180, 4000),
  match3: scored(1200, 6000),
  cricket: scored(8, 24),
  diya: scored(400, 16000),
  rang: scored(300, 10000),
  qila: scored(60, 8000, [180, 120, 60]),
  bagh: scored(60, 8000, [180, 120, 60]),
};
