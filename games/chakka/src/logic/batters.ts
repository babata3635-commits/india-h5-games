/**
 * 6 位原创击球手（Power / Timing / Running，1..10）+ 升级 0..5 级 + 金币经济。
 * 金币只在游戏内通过得分/星星获得，和 Sun 无关。
 */
import { clamp } from './rng';

export interface BatterStats {
  power: number;
  timing: number;
  running: number;
}

export interface BatterDef {
  /** i18n: chakka.batter.<id>.name / .tag */
  id: string;
  base: BatterStats;
  /** 每升一级各属性涨多少（5 级封顶，属性最高 10） */
  growth: BatterStats;
  unlockCost: number;
  /** 升级价格倍率 */
  tier: number;
}

export const MAX_UPGRADE = 5;

export const BATTERS: BatterDef[] = [
  // 全能新手
  {
    id: 'veer',
    base: { power: 4, timing: 4, running: 4 },
    growth: { power: 0.6, timing: 0.6, running: 0.6 },
    unlockCost: 0,
    tier: 1,
  },
  // 巷子里的小飞毛腿：跑得快
  {
    id: 'chhotu',
    base: { power: 3, timing: 4, running: 7 },
    growth: { power: 0.5, timing: 0.6, running: 0.6 },
    unlockCost: 300,
    tier: 1.2,
  },
  // 技术流：时机窗口大
  {
    id: 'tara',
    base: { power: 3, timing: 7, running: 4 },
    growth: { power: 0.5, timing: 0.6, running: 0.6 },
    unlockCost: 800,
    tier: 1.5,
  },
  // 大力士：一棒出界，但时机难
  {
    id: 'bheem',
    base: { power: 8, timing: 3, running: 2 },
    growth: { power: 0.4, timing: 0.6, running: 0.5 },
    unlockCost: 1500,
    tier: 1.8,
  },
  // 海边的潇洒哥：力量 + 跑动
  {
    id: 'kabir',
    base: { power: 6, timing: 5, running: 6 },
    growth: { power: 0.6, timing: 0.6, running: 0.6 },
    unlockCost: 2500,
    tier: 2.2,
  },
  // 传奇：全面
  {
    id: 'zoya',
    base: { power: 7, timing: 7, running: 6 },
    growth: { power: 0.6, timing: 0.6, running: 0.6 },
    unlockCost: 4000,
    tier: 2.8,
  },
];

export function batterById(id: string): BatterDef {
  return BATTERS.find((b) => b.id === id) ?? BATTERS[0]!;
}

export function batterStats(def: BatterDef, upgrade: number): BatterStats {
  const u = clamp(Math.floor(upgrade), 0, MAX_UPGRADE);
  const f = (b: number, g: number) => Math.min(10, Math.round((b + g * u) * 10) / 10);
  return {
    power: f(def.base.power, def.growth.power),
    timing: f(def.base.timing, def.growth.timing),
    running: f(def.base.running, def.growth.running),
  };
}

/** 从 level 升到 level+1 的金币价格；满级返回 null。 */
export function upgradeCost(def: BatterDef, level: number): number | null {
  if (level >= MAX_UPGRADE) return null;
  return Math.round((100 + 90 * level + 40 * level * level) * def.tier);
}

export interface CoinInput {
  mode: 'career' | 'super';
  runs: number;
  fours: number;
  sixes: number;
  won: boolean;
  levelId: number;
  /** 这次新拿到的星星数（之前最高星之上的增量） */
  newStars: number;
}

/**
 * 一局结束拿多少金币：
 * - 每分 1 金币，四分球 +1，六分球 +2；
 * - 生涯：过关 +15 + 关卡号/2，每颗新星 +20（星星奖励只发一次，防刷）；
 * - Super Over：没有过关奖励，但得分没有上限。
 */
export function coinsFor(i: CoinInput): number {
  let c = i.runs + i.fours + i.sixes * 2;
  if (i.mode === 'career') {
    if (i.won) c += 15 + Math.floor(i.levelId / 2);
    c += i.newStars * 20;
  }
  return Math.max(0, Math.round(c));
}
