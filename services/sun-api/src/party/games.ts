import { Game as BlocksGame } from '../../../../games/blocks/src/logic/blocks';

/**
 * 能开好友房间的游戏。
 * - race：同一个种子、同一段时间里各打各的，比分数。服务端按种子重放每一步，分数以服务端为准。
 * - ludo：Goti Raja 2–4 人轮流下棋，服务端掷骰、判定、超时代走。
 *
 * 新接一款比分游戏：实现 RaceRules（纯逻辑、给定种子完全确定），加到 PARTY_GAMES。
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

export type PartyKind = 'race' | 'ludo';

export interface PartyGameDef {
  kind: PartyKind;
  minPlayers: number;
  maxPlayers: number;
  race?: RaceRules<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** race：可选的时长（秒），第一个是默认 */
  durations?: number[];
}

export const PARTY_GAMES: Record<string, PartyGameDef> = {
  blocks: {
    kind: 'race',
    minPlayers: 2,
    maxPlayers: 6,
    race: blocksRules,
    durations: [120, 60, 180],
  },
  goti: { kind: 'ludo', minPlayers: 2, maxPlayers: 4 },
};
