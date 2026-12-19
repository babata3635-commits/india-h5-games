/**
 * 机器人玩家 + 模拟器：用来给关卡调目标分、验证难度曲线（tools/gen-levels.ts 和单测都用它）。
 *
 * 机器人模型：
 * - sigmaMs：时机误差的标准差（毫秒）；被慢速球骗的时候还会额外打早；
 * - shotSkill：读球能力 0..1 —— 多大概率看对落点/线路并选对击球、把球打向空当；
 * - loftRate：遇到合适的球时选择高吊的概率；
 * - pushRisk：run out 风险低于这个值才多抢一分。
 */
import {
  SHOT_CENTER,
  SHOT_KINDS,
  bestShots,
  suitability,
  type ShotInput,
  type ShotKind,
} from './batting';
import { batterStats, BATTERS, type BatterStats } from './batters';
import { LENGTHS, LINES, movement, type Delivery } from './delivery';
import { angleGap, type Fielder } from './field';
import type { LevelConfig } from './levels';
import { Match, type MatchMode } from './match';
import { clamp, gauss, hashSeed, makeRng, range, type Rng } from './rng';

export interface BotProfile {
  name: string;
  sigmaMs: number;
  shotSkill: number;
  loftRate: number;
  pushRisk: number;
}

export const BOTS = {
  rookie: { name: 'rookie', sigmaMs: 60, shotSkill: 0.35, loftRate: 0.3, pushRisk: 0.08 },
  mid: { name: 'mid', sigmaMs: 45, shotSkill: 0.6, loftRate: 0.4, pushRisk: 0.15 },
  pro: { name: 'pro', sigmaMs: 28, shotSkill: 0.9, loftRate: 0.5, pushRisk: 0.2 },
} satisfies Record<string, BotProfile>;

/** 在击球扇区里找离守场员最远的方向 */
export function gapAim(shot: ShotKind, fielders: readonly Fielder[]): number {
  const c = SHOT_CENTER[shot];
  let best = c;
  let bestGap = -1;
  for (let o = -18; o <= 18; o += 6) {
    const a = c + o;
    let gap = 180;
    for (const f of fielders) {
      if (f.role !== 'field') continue;
      gap = Math.min(gap, angleGap(Math.atan2(f.x, f.y) * (180 / Math.PI), a));
    }
    if (gap > bestGap) {
      bestGap = gap;
      best = a;
    }
  }
  return best;
}

/**
 * 这一球的推荐打法：最合适的击球 + 该扇区里的空当方向。
 * 教程箭头、hint（Read the ball）和自动化测试的 autoPlay('best') 都用它。
 */
export function recommendShot(
  d: Pick<Delivery, 'length' | 'line'>,
  fielders: readonly Fielder[],
): { shot: ShotKind; aimDeg: number; suit: number } {
  const top = bestShots(d)[0]!;
  return { shot: top.shot, aimDeg: gapAim(top.shot, fielders), suit: top.suit };
}

export function botShot(
  d: Delivery,
  fielders: readonly Fielder[],
  revealed: boolean,
  bot: BotProfile,
  rng: Rng,
): ShotInput | null {
  // 读球：读错时落点/线路各偏一档
  const read = revealed || rng() < bot.shotSkill;
  let length = d.length;
  let line = d.line;
  if (!read) {
    const li = LENGTHS.indexOf(length) + (rng() < 0.5 ? -1 : 1);
    length = LENGTHS[clamp(li, 0, LENGTHS.length - 1)]!;
    if (rng() < 0.5) {
      const xi = LINES.indexOf(line) + (rng() < 0.5 ? -1 : 1);
      line = LINES[clamp(xi, 0, LINES.length - 1)]!;
    }
  }
  const ranked = SHOT_KINDS.filter((s) => s !== 'block')
    .map((shot) => ({ shot, suit: suitability(shot, false, { length, line }) }))
    .sort((a, b) => b.suit - a.suit);
  const top = ranked[0]!;
  // 没有合适的击球：直线球挡一下，偏的球放掉
  if (top.suit < 0.42) {
    if (!d.hitsStumps && read) return null;
    return { aimDeg: 0, loft: 0, block: true, errMs: gauss(rng) * bot.sigmaMs };
  }
  // 前两名里挑一个（技术越好越稳定选第一）
  const choice =
    ranked[1] && ranked[1].suit > 0.6 && rng() > 0.5 + bot.shotSkill * 0.4 ? ranked[1] : top;
  const smart = rng() < bot.shotSkill;
  const aim = smart
    ? gapAim(choice.shot, fielders)
    : SHOT_CENTER[choice.shot] + range(rng, -15, 15);
  let wantLoft = choice.suit >= 0.7 && length !== 'yorker' && rng() < bot.loftRate;
  // 会看阵型的玩家：瞄的方向上有深位守场员就不高吊
  if (wantLoft && smart) {
    const guarded = fielders.some(
      (f) => f.deep && angleGap(Math.atan2(f.x, f.y) * (180 / Math.PI), aim) < 20,
    );
    if (guarded && rng() < 0.8) wantLoft = false;
  }

  // 时机：基础误差 + 横向变化让人犹豫 + 慢速球骗人打早
  let err =
    gauss(rng) * bot.sigmaMs * (1 + 0.3 * clamp(movement(d) / 0.6, 0, 1) * (revealed ? 0.3 : 1));
  if (d.kind === 'slower' && !revealed) err -= 60 * (1 - bot.shotSkill * 0.7);
  return { aimDeg: aim, loft: wantLoft ? range(rng, 0.5, 1) : 0, errMs: err };
}

export interface SimResult {
  runs: number;
  won: boolean;
  stars: number;
  balls: number;
  wicketsLost: number;
  fours: number;
  sixes: number;
}

export interface SimOptions {
  mode?: MatchMode;
  /** true = 打满所有球（忽略 target），用来取得分分布 */
  batThrough?: boolean;
  /** Super Over 模拟的最多 over 数 */
  maxOvers?: number;
}

/** 模拟一整局。 */
export function simulateInnings(
  level: LevelConfig | undefined,
  batter: BatterStats,
  bot: BotProfile,
  seed: number,
  o: SimOptions = {},
): SimResult {
  const mode = o.mode ?? 'career';
  const lv = level && o.batThrough ? { ...level, target: 1e9 } : level;
  const m = new Match({ mode, level: lv, batter, seed });
  const rng = makeRng(hashSeed(seed, 0xb07));
  const maxBalls = mode === 'super' ? (o.maxOvers ?? 40) * 6 : Infinity;
  while (m.status === 'playing' && m.ballsBowled < maxBalls) {
    const d = m.nextDelivery();
    const play = m.playShot(botShot(d, m.fielders, m.revealed, bot, rng));
    let choice = 0;
    if (play.options.length > 1 && play.options[1]!.risk <= bot.pushRisk) choice = 1;
    m.commit(choice);
  }
  const won = level ? m.runs >= level.target : false;
  return {
    runs: m.runs,
    won,
    stars: o.batThrough ? 0 : m.stars(),
    balls: m.ballsBowled,
    wicketsLost: m.wicketsLost,
    fours: m.fours,
    sixes: m.sixes,
  };
}

export interface SimStats {
  n: number;
  pass: number;
  avgRuns: number;
  avgBalls: number;
  stars: [number, number, number, number];
  scores: number[];
}

/** 同一关模拟 n 局，返回通过率、平均分、星级分布、得分列表（升序）。 */
export function simulateLevel(
  level: LevelConfig,
  batter: BatterStats,
  bot: BotProfile,
  n: number,
  seed: number,
  o: SimOptions = {},
): SimStats {
  const stars: [number, number, number, number] = [0, 0, 0, 0];
  const scores: number[] = [];
  let pass = 0;
  let balls = 0;
  for (let i = 0; i < n; i++) {
    const r = simulateInnings(level, batter, bot, hashSeed(seed, level.id, i), o);
    scores.push(r.runs);
    balls += r.balls;
    if (r.won) pass += 1;
    stars[r.stars as 0 | 1 | 2 | 3] += 1;
  }
  scores.sort((a, b) => a - b);
  return {
    n,
    pass: pass / n,
    avgRuns: scores.reduce((a, b) => a + b, 0) / n,
    avgBalls: balls / n,
    stars,
    scores,
  };
}

/** 调参用的默认击球手：初始角色，按关卡进度假设的升级等级 */
export function simBatter(upgrade: number): BatterStats {
  return batterStats(BATTERS[0]!, upgrade);
}

/**
 * 用“打满全场”的得分分布反推目标分：P(得分 ≥ target) ≈ passRate。
 * （得分只增不减，所以“打满后总分 ≥ target” 等价于 “追分成功”。）
 */
export function tuneTarget(scoresAsc: readonly number[], passRate: number): number {
  const n = scoresAsc.length;
  const idx = clamp(Math.floor(n * (1 - passRate)), 0, n - 1);
  return Math.max(1, scoresAsc[idx]!);
}
