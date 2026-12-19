/**
 * Goti Raja 生涯：段位、奖杯、单局得分（排行榜用）。纯逻辑，存档读写由外面做。
 */
import type { AiLevel, MatchState, SeatDef } from './rules';
import { homeCount, placements, playerOf } from './rules';

export interface RankDef {
  id: number;
  name: string;
  /** 达到该段位所需奖杯。 */
  trophies: number;
  /** 该段位匹配到的座位数与对手 AI 等级（长度 = seats-1）。 */
  seats: 2 | 4;
  rivals: AiLevel[];
}

export const RANKS: readonly RankDef[] = [
  { id: 0, name: 'Naya Khiladi', trophies: 0, seats: 2, rivals: ['easy'] },
  { id: 1, name: 'Gali Ka Sher', trophies: 40, seats: 2, rivals: ['easy'] },
  { id: 2, name: 'Mohalla Champ', trophies: 100, seats: 4, rivals: ['easy', 'easy', 'easy'] },
  { id: 3, name: 'Pasa Baaz', trophies: 180, seats: 4, rivals: ['easy', 'normal', 'easy'] },
  { id: 4, name: 'Chaal Baaz', trophies: 280, seats: 4, rivals: ['normal', 'normal', 'easy'] },
  { id: 5, name: 'Goti Ustad', trophies: 400, seats: 4, rivals: ['normal', 'normal', 'normal'] },
  { id: 6, name: 'Thakur', trophies: 550, seats: 4, rivals: ['normal', 'hard', 'normal'] },
  { id: 7, name: 'Nawab', trophies: 730, seats: 4, rivals: ['hard', 'normal', 'hard'] },
  { id: 8, name: 'Wazir', trophies: 950, seats: 4, rivals: ['hard', 'hard', 'hard'] },
  { id: 9, name: 'Senapati', trophies: 1200, seats: 4, rivals: ['hard', 'raja', 'hard'] },
  { id: 10, name: 'Maharaja', trophies: 1500, seats: 4, rivals: ['raja', 'hard', 'raja'] },
  { id: 11, name: 'Goti Raja', trophies: 1900, seats: 4, rivals: ['raja', 'raja', 'raja'] },
];

export const MAX_RANK = RANKS.length - 1;
export const MAX_MATCH_SCORE = 3000;

export function rankOf(trophies: number): RankDef {
  let r = RANKS[0]!;
  for (const x of RANKS) if (trophies >= x.trophies) r = x;
  return r;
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

/** 该段位排位赛的座位：人类拿 humanColor，对手按顺时针依次入座；2 人局坐对面。 */
export function seatsForRank(rankId: number, humanColor = 0): SeatDef[] {
  const r = RANKS[Math.min(MAX_RANK, Math.max(0, rankId))]!;
  const human: SeatDef = { color: humanColor, kind: 'human' };
  if (r.seats === 2)
    return [human, { color: (humanColor + 2) % 4, kind: 'ai', level: r.rivals[0]! }];
  return [
    human,
    ...r.rivals.map((level, i): SeatDef => ({
      color: (humanColor + i + 1) % 4,
      kind: 'ai',
      level,
    })),
  ];
}

const TROPHY_4 = [30, 12, -6, -16];
const TROPHY_2 = [24, -12];

/** 按名次（1 起）的奖杯增减。低段位（前两级）不扣杯，高段位扣得更多。 */
export function trophyDelta(rankId: number, place: number, seats: number): number {
  const table = seats <= 2 ? TROPHY_2 : TROPHY_4;
  const base = table[Math.min(table.length, Math.max(1, place)) - 1]!;
  if (base >= 0) return base;
  if (rankId <= 1) return 0;
  return Math.round(base * (1 + Math.max(0, rankId - 5) * 0.12));
}

export interface MatchResult {
  won: boolean;
  /** 1 起 */
  place: number;
  seats: number;
  tokensHome: number;
  captures: number;
}

/** 从结束（或中途放弃）的对局里取某颜色的战绩。 */
export function resultOf(s: MatchState, color: number): MatchResult {
  const p = playerOf(s, color);
  const place = placements(s).find((x) => x.color === color)!.place;
  return {
    won: s.winner === color,
    place,
    seats: s.players.length,
    tokensHome: homeCount(p),
    captures: p.captures,
  };
}

/** 单局得分：每个到家的子 100，每次吃子 40，获胜 +500，再乘 (1 + 0.05×段位)，封顶 3000。 */
export function matchScore(
  r: Pick<MatchResult, 'won' | 'tokensHome' | 'captures'>,
  rankId = 0,
): number {
  const base = 100 * Math.max(0, r.tokensHome) + 40 * Math.max(0, r.captures) + (r.won ? 500 : 0);
  const mult = 1 + 0.05 * Math.min(MAX_RANK, Math.max(0, rankId));
  return Math.min(MAX_MATCH_SCORE, Math.round(base * mult));
}

export interface GotiSave {
  v: 1;
  trophies: number;
  bestTrophies: number;
  matches: number;
  wins: number;
  captures: number;
  tokensHome: number;
  bestScore: number;
  totalScore: number;
  winStreak: number;
  bestStreak: number;
  /** 未打完的对局（续玩），没有为 null。 */
  resume: MatchState | null;
}

export function newSave(): GotiSave {
  return {
    v: 1,
    trophies: 0,
    bestTrophies: 0,
    matches: 0,
    wins: 0,
    captures: 0,
    tokensHome: 0,
    bestScore: 0,
    totalScore: 0,
    winStreak: 0,
    bestStreak: 0,
    resume: null,
  };
}

export interface ResultSummary {
  save: GotiSave;
  score: number;
  trophyDelta: number;
  rankBefore: RankDef;
  rankAfter: RankDef;
  promoted: boolean;
}

/** 结算一局：返回新存档（不改入参）和展示用的增量。ranked=false 时不动奖杯。 */
export function applyResult(save: GotiSave, r: MatchResult, ranked = true): ResultSummary {
  const rankBefore = rankOf(save.trophies);
  const score = matchScore(r, rankBefore.id);
  const delta = ranked ? trophyDelta(rankBefore.id, r.place, r.seats) : 0;
  const trophies = Math.max(0, save.trophies + delta);
  const winStreak = r.won ? save.winStreak + 1 : 0;
  const next: GotiSave = {
    ...save,
    trophies,
    bestTrophies: Math.max(save.bestTrophies, trophies),
    matches: save.matches + 1,
    wins: save.wins + (r.won ? 1 : 0),
    captures: save.captures + r.captures,
    tokensHome: save.tokensHome + r.tokensHome,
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
  };
}
