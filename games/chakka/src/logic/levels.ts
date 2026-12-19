/**
 * 关卡配置：60 关生涯（6 个场地 × 10 关，每个场地最后一关是 boss）+ 无尽 Super Over 的逐 over 难度。
 * buildLevel() 是确定性的生成规则；target（追分目标）由 tools/gen-levels.ts 用模拟器调出来后写进
 * levels/levels.json，游戏运行时读 JSON。
 */
import type { TimingWindows } from './batting';
import type { BowlerSpec, BowlerType } from './delivery';
import { VENUE_ORDER, type VenueId } from './field';
import { clamp, lerp } from './rng';

export interface LevelConfig {
  id: number;
  venue: VenueId;
  boss: boolean;
  balls: number;
  wickets: number;
  /** 追分目标：达到即过关 */
  target: number;
  /** 每个 over 轮换的投手 */
  bowlers: BowlerSpec[];
  /** 基础时机窗口（毫秒，真实时间） */
  timing: TimingWindows;
  /** 来球慢放倍率（游戏时间/物理时间） */
  timeScale: number;
  speedFactor: number;
  /** 守备水平 0..1 */
  fieldSkill: number;
  /** 圈外最多几个守场员 */
  maxDeep: number;
  /** AI 针对玩家倾向调整的力度 0..1 */
  adapt: number;
  /** 2 星需要剩余的球数（3 星 = 2 星条件 + 不丢门） */
  starBalls: number;
  /** 教程提示的 i18n key */
  tutorial?: string;
  /** 模拟器调参记录（只做参考） */
  sim?: { bot: string; runs: number; pass: number; avg: number; upgrade: number };
}

export const LEVEL_COUNT = 60;

const SPEED: Record<BowlerType, [number, number]> = {
  pace: [128, 148],
  swing: [120, 136],
  seam: [124, 140],
  offspin: [80, 92],
  legspin: [78, 90],
  mystery: [86, 100],
};

/** 每类投手两个原创名字（i18n: chakka.bowler.<id>） */
const NAMES: Record<BowlerType, [string, string]> = {
  pace: ['toofan', 'bijli'],
  swing: ['lehar', 'hawa'],
  seam: ['seedha', 'patthar'],
  offspin: ['chakri', 'lattoo'],
  legspin: ['firki', 'jalebi'],
  mystery: ['jadoo', 'paheli'],
};

/** 各场地出现的投手类型（按出场顺序轮换）和 boss 的类型 */
const VENUE_BOWLERS: Record<VenueId, { pool: BowlerType[]; boss: BowlerType }> = {
  gully: { pool: ['pace', 'offspin'], boss: 'offspin' },
  maidan: { pool: ['pace', 'swing', 'offspin', 'seam'], boss: 'swing' },
  rooftop: { pool: ['swing', 'legspin', 'pace', 'offspin'], boss: 'legspin' },
  coastal: { pool: ['swing', 'pace', 'legspin', 'seam'], boss: 'pace' },
  hill: { pool: ['seam', 'swing', 'pace', 'legspin', 'offspin'], boss: 'seam' },
  stadium: { pool: ['pace', 'mystery', 'legspin', 'swing', 'seam', 'offspin'], boss: 'mystery' },
};

const TUTORIALS: Record<number, string> = {
  1: 'chakka.tut.swipe',
  2: 'chakka.tut.loft',
  3: 'chakka.tut.match',
  4: 'chakka.tut.run',
  6: 'chakka.tut.hot',
  11: 'chakka.tut.swing',
  21: 'chakka.tut.spin',
};

function bowlerSpec(
  type: BowlerType,
  variant: number,
  accuracy: number,
  variety: number,
): BowlerSpec {
  return {
    id: NAMES[type][variant % 2]!,
    type,
    speedKmh: SPEED[type],
    accuracy: Math.round(clamp(accuracy, 0, 1) * 100) / 100,
    variety: Math.round(clamp(variety, 0, 1) * 100) / 100,
  };
}

/** 第 id 关（1..60）的配置，target 先填 0，等模拟器来定。 */
export function buildLevel(id: number): LevelConfig {
  const d = clamp((id - 1) / (LEVEL_COUNT - 1), 0, 1);
  const vIdx = Math.min(VENUE_ORDER.length - 1, Math.floor((id - 1) / 10));
  const venue = VENUE_ORDER[vIdx]!;
  const k = (id - 1) % 10;
  const boss = k === 9;

  const balls =
    id <= 3
      ? 6
      : id <= 10
        ? 12
        : id <= 20
          ? boss
            ? 18
            : 12
          : id <= 40
            ? boss
              ? 24
              : 18
            : boss
              ? 30
              : 24;
  const wickets = 3;
  const accuracy = lerp(0.35, 0.9, d) + (boss ? 0.06 : 0);
  const variety = id <= 2 ? 0 : lerp(0.1, 0.8, d) + (boss ? 0.1 : 0);

  const { pool, boss: bossType } = VENUE_BOWLERS[venue];
  const count = id <= 3 ? 1 : id <= 20 ? 2 : 3;
  const bowlers: BowlerSpec[] = [];
  for (let j = 0; j < count; j++) {
    const type = id <= 2 ? 'pace' : pool[(k + j) % pool.length]!;
    bowlers.push(bowlerSpec(type, k + j + vIdx, accuracy, variety));
  }
  if (boss) {
    // boss 投第 1、3、5… 个 over
    const b = bowlerSpec(bossType, 0, accuracy + 0.04, variety + 0.1);
    b.id = `boss_${venue}`;
    b.speedKmh = [b.speedKmh[0] + 2, b.speedKmh[1] + 4];
    bowlers.splice(0, 1, b);
    if (bowlers.length > 2) bowlers.splice(2, 0, b);
  }

  return {
    id,
    venue,
    boss,
    balls,
    wickets,
    target: 0,
    bowlers,
    timing: {
      perfectMs: Math.round(lerp(38, 28, d) - (boss ? 1 : 0)),
      goodMs: Math.round(lerp(100, 74, d) - (boss ? 3 : 0)),
    },
    timeScale: Math.round(lerp(1.7, 1.3, d) * 100) / 100,
    speedFactor: Math.round(lerp(0.74, 1, d) * 100) / 100,
    fieldSkill: Math.round(clamp(lerp(0.15, 0.7, d) + (boss ? 0.08 : 0), 0, 1) * 100) / 100,
    maxDeep: id < 6 ? 1 : id < 15 ? 2 : id < 30 ? 3 : id < 45 ? 4 : 5,
    adapt: id < 5 ? 0 : Math.round(clamp(lerp(0.05, 0.85, d) + (boss ? 0.1 : 0), 0, 1) * 100) / 100,
    starBalls: Math.max(1, Math.round(balls * 0.14)),
    ...(TUTORIALS[id] ? { tutorial: TUTORIALS[id] } : {}),
  };
}

/** 模拟器/调参时假设玩家打到第 id 关时初始击球手已经升到几级 */
export function expectedUpgrade(id: number): number {
  return Math.min(4, Math.floor((id - 1) / 12));
}

const SUPER_TYPES: BowlerType[] = ['pace', 'offspin', 'swing', 'legspin', 'seam', 'mystery'];

/**
 * Super Over 无尽模式：第 over 个 over（0 起）的难度。前 14 个 over 从约第 7 关爬到第 59 关的强度，
 * 之后时机窗口和守备继续缓慢收紧（有下限），可以一直打下去。
 */
export function superOverLevel(over: number, venue: VenueId = 'stadium'): LevelConfig {
  // 7, 11, 15 … 59：避开每 10 关一个的 boss 关，保证难度单调
  const eq = Math.min(LEVEL_COUNT - 1, 7 + over * 4);
  const base = buildLevel(eq);
  const extra = Math.max(0, over - 13);
  const type = SUPER_TYPES[over % SUPER_TYPES.length]!;
  const b = bowlerSpec(
    type,
    Math.floor(over / SUPER_TYPES.length),
    base.bowlers[0]!.accuracy + extra * 0.005,
    base.bowlers[0]!.variety,
  );
  return {
    ...base,
    id: over + 1,
    venue,
    boss: false,
    balls: 6,
    wickets: 3,
    target: 0,
    bowlers: [b],
    timing: {
      perfectMs: Math.max(20, base.timing.perfectMs - Math.round(extra * 0.5)),
      goodMs: Math.max(50, base.timing.goodMs - extra),
    },
    timeScale: Math.max(1.15, base.timeScale - extra * 0.01),
    fieldSkill: clamp(base.fieldSkill + extra * 0.01, 0, 1),
    adapt: clamp(base.adapt + extra * 0.01, 0, 1),
    tutorial: undefined,
  };
}
