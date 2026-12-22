/**
 * Carrom Adda 生涯：段位、奖杯、单局得分（排行榜用）。纯逻辑，存档读写由外面做。
 * 做法和 Goti Raja 的生涯一致：12 个段位、每局奖杯增减、单局得分封顶 3000。
 *
 * 上报服务器：level = rankLevel(trophies)（1..12），score = matchScore(...)。
 * 单局得分公式：
 *   base = 100 × 自己打进的子数（经典 ≤9，快速 ≤5）
 *        + 300（皇后是自己盖的）
 *        + 获胜：500 + 40 × 胜方得分 points（经典 ≤12，快速 ≤8）
 *   score = min(3000, round(base × (1 + 0.05 × 段位序号 0..11)))
 *   base 最大 2180（经典）/ 1620（快速）；乘上最高段位系数 1.55 后经典会碰到 3000 的封顶。
 * 建议服务器限制：maxScoreBase = 3000，maxScorePerSec = 10，maxLevel = 12（和 goti 一样）。
 */
import type { AiLevel, MatchState, Mode } from './rules';

export interface RankDef {
  id: number;
  name: string;
  /** 达到该段位所需奖杯。 */
  trophies: number;
  /** 该段位排位赛的对手 AI 等级。 */
  rival: AiLevel;
}

export const RANKS: readonly RankDef[] = [
  { id: 0, name: 'Naya Khiladi', trophies: 0, rival: 'easy' },
  { id: 1, name: 'Gali Ka Sher', trophies: 40, rival: 'easy' },
  { id: 2, name: 'Mohalla Champ', trophies: 100, rival: 'normal' },
  { id: 3, name: 'Chai Tapri Star', trophies: 180, rival: 'normal' },
  { id: 4, name: 'Nishane Baaz', trophies: 280, rival: 'normal' },
  { id: 5, name: 'Adda Ka Dada', trophies: 400, rival: 'normal' },
  { id: 6, name: 'Pakka Khiladi', trophies: 550, rival: 'hard' },
  { id: 7, name: 'Rani Rakshak', trophies: 730, rival: 'hard' },
  { id: 8, name: 'Board Ka Badshah', trophies: 950, rival: 'hard' },
  { id: 9, name: 'Shehar Ka Sikandar', trophies: 1200, rival: 'ustad' },
  { id: 10, name: 'Carrom Nawab', trophies: 1500, rival: 'ustad' },
  { id: 11, name: 'Carrom Ustad', trophies: 1900, rival: 'ustad' },
];

export const MAX_RANK = RANKS.length - 1;
export const MAX_MATCH_SCORE = 3000;

export function rankOf(trophies: number): RankDef {
  let r = RANKS[0]!;
  for (const x of RANKS) if (trophies >= x.trophies) r = x;
  return r;
}

/** 上报服务器用的 level：1..12。 */
export function rankLevel(trophies: number): number {
  return rankOf(trophies).id + 1;
}

/** 到下一段位的进度 0..1 和下一段位（已满级 next=null）。 */
export function rankProgress(trophies: number): { rank: RankDef; next: RankDef | null; t: number } {
  const rank = rankOf(trophies);
  const next = RANKS[rank.id + 1] ?? null;
  if (!next) return { rank, next, t: 1 };
  return {
    rank,
    next,
    t: Math.min(1, Math.max(0, (trophies - rank.trophies) / (next.trophies - rank.trophies))),
  };
}

/** 该段位排位赛的对手等级。 */
export function rivalForRank(rankId: number): AiLevel {
  return RANKS[Math.min(MAX_RANK, Math.max(0, rankId))]!.rival;
}

/** 赢 / 输一局的基础奖杯，按对手等级。 */
export const TROPHY_WIN: Readonly<Record<AiLevel, number>> = {
  easy: 20,
  normal: 24,
  hard: 28,
  ustad: 32,
};
export const TROPHY_LOSS: Readonly<Record<AiLevel, number>> = {
  easy: -14,
  normal: -12,
  hard: -10,
  ustad: -8,
};
/** 快速局的奖杯打折。 */
export const QUICK_TROPHY_MUL = 0.6;

/**
 * 奖杯增减：赢了按对手等级加（对手越强加得越多），输了扣（输给越弱的扣得越多）。
 * 前两个段位不扣杯；段位 6 起每级多扣 12%。快速局 ×0.6。
 */
export function trophyDelta(
  rankId: number,
  won: boolean,
  rival: AiLevel,
  mode: Mode = 'classic',
): number {
  const mul = mode === 'quick' ? QUICK_TROPHY_MUL : 1;
  if (won) return Math.round(TROPHY_WIN[rival] * mul);
  if (rankId <= 1) return 0;
  return Math.round(TROPHY_LOSS[rival] * mul * (1 + Math.max(0, rankId - 5) * 0.12));
}

export interface MatchResult {
  won: boolean;
  mode: Mode;
  rival: AiLevel;
  /** 自己名下进洞的子数。 */
  coins: number;
  /** 皇后是不是自己盖的。 */
  queen: boolean;
  /** 胜方得分（输了为 0）。 */
  points: number;
  fouls: number;
  shots: number;
}

/** 从结束（或中途认输后）的对局里取某玩家的战绩。 */
export function resultOf(s: MatchState, player = 0): MatchResult {
  const me = s.players[player as 0 | 1];
  const won = s.winner === player;
  return {
    won,
    mode: s.mode,
    rival: s.players[(1 - player) as 0 | 1].level ?? 'normal',
    coins: me.bag.length,
    queen: me.queen,
    points: won ? s.points : 0,
    fouls: me.fouls,
    shots: me.shots,
  };
}

/** 单局得分，公式见文件头。入参会被夹到合法范围，所以结果一定在 0..3000。 */
export function matchScore(
  r: Pick<MatchResult, 'won' | 'coins' | 'queen' | 'points'>,
  rankId = 0,
): number {
  const coins = Math.min(9, Math.max(0, Math.floor(r.coins)));
  const points = Math.min(12, Math.max(0, Math.floor(r.points)));
  const base = 100 * coins + (r.queen ? 300 : 0) + (r.won ? 500 + 40 * points : 0);
  const mult = 1 + 0.05 * Math.min(MAX_RANK, Math.max(0, rankId));
  return Math.min(MAX_MATCH_SCORE, Math.round(base * mult));
}

export interface CarromSave {
  v: 1;
  trophies: number;
  bestTrophies: number;
  matches: number;
  wins: number;
  coins: number;
  queens: number;
  bestScore: number;
  totalScore: number;
  winStreak: number;
  bestStreak: number;
  /** 未打完的对局（续玩），没有为 null。 */
  resume: MatchState | null;
  /** 玩家在主页选的难度；没选过为 undefined（按段位给默认）。 */
  difficulty?: Difficulty;
  /** 第一次玩时已经自己打出过一杆：之后不再演示拉杆。 */
  aimed?: boolean;
  /** 第二杆的“左右滑母子”演示已经看过（滑过或直接出杆）。 */
  slid?: boolean;
}

/** 主页的难度：低 / 中 / 高。 */
export type Difficulty = 'low' | 'mid' | 'high';
export const DIFFICULTIES: readonly Difficulty[] = ['low', 'mid', 'high'];

/** 没选过难度时按段位给默认：和 RANKS 的对手等级一致。 */
export function defaultDifficulty(rankId: number): Difficulty {
  const lv = rivalForRank(rankId);
  return lv === 'easy' ? 'low' : lv === 'normal' ? 'mid' : 'high';
}

/** 难度 → 对手等级：低 easy、中 normal、高 ustad。奖杯按对手等级给（TROPHY_WIN）。 */
export function rivalFor(rankId: number, d: Difficulty = defaultDifficulty(rankId)): AiLevel {
  return d === 'low' ? 'easy' : d === 'mid' ? 'normal' : 'ustad';
}

export function newSave(): CarromSave {
  return {
    v: 1,
    trophies: 0,
    bestTrophies: 0,
    matches: 0,
    wins: 0,
    coins: 0,
    queens: 0,
    bestScore: 0,
    totalScore: 0,
    winStreak: 0,
    bestStreak: 0,
    resume: null,
  };
}

export interface ResultSummary {
  save: CarromSave;
  score: number;
  trophyDelta: number;
  rankBefore: RankDef;
  rankAfter: RankDef;
  promoted: boolean;
  demoted: boolean;
}

/** 结算一局：返回新存档（不改入参）和展示用的增量。ranked=false 时不动奖杯。 */
export function applyResult(save: CarromSave, r: MatchResult, ranked = true): ResultSummary {
  const rankBefore = rankOf(save.trophies);
  const score = matchScore(r, rankBefore.id);
  const delta = ranked ? trophyDelta(rankBefore.id, r.won, r.rival, r.mode) : 0;
  const trophies = Math.max(0, save.trophies + delta);
  const winStreak = r.won ? save.winStreak + 1 : 0;
  const next: CarromSave = {
    ...save,
    trophies,
    bestTrophies: Math.max(save.bestTrophies, trophies),
    matches: save.matches + 1,
    wins: save.wins + (r.won ? 1 : 0),
    coins: save.coins + r.coins,
    queens: save.queens + (r.queen ? 1 : 0),
    bestScore: Math.max(save.bestScore, score),
    totalScore: save.totalScore + score,
    winStreak,
    bestStreak: Math.max(save.bestStreak, winStreak),
    resume: null,
  };
  const rankAfter = rankOf(trophies);
  return {
    save: next,
    score,
    trophyDelta: delta,
    rankBefore,
    rankAfter,
    promoted: rankAfter.id > rankBefore.id,
    demoted: rankAfter.id < rankBefore.id,
  };
}
