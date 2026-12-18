/**
 * 跑道生成（纯逻辑，可单测）：按距离分段选难度，从 patterns.json 里挑障碍组合，一段接一段地往前铺。
 * 位置单位是米；场景里按 PX_PER_M 换算成像素。
 */
export interface PatternItem {
  t: string;
  x: number;
  y?: number;
  act?: 'jump' | 'slide';
  moves?: { speed: number };
}
export interface Pattern {
  len: number;
  tier: number;
  items: PatternItem[];
  maxPerRun?: number;
}
export interface Stage {
  fromM: number;
  speed: number;
  gapM: [number, number];
  tiers: Record<string, number>;
  coinMult: number;
}
export interface StagesFile {
  player: { jumpHeightM: number; jumpTimeS: number; slideTimeS: number };
  reviveSafeZoneM: number;
  stages: Stage[];
}
export interface PatternsFile {
  patterns: Record<string, Pattern>;
}

export interface Spawn extends PatternItem {
  /** 绝对位置（米） */
  atM: number;
  pattern: string;
}

export type Rng = () => number;

/** 可复现的随机数（mulberry32），测试和每日挑战都能用同一个种子。 */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function stageAt(stages: Stage[], distM: number): Stage {
  let cur = stages[0]!;
  for (const s of stages) if (distM >= s.fromM) cur = s;
  return cur;
}

export function stageIndexAt(stages: Stage[], distM: number): number {
  let idx = 0;
  stages.forEach((s, i) => {
    if (distM >= s.fromM) idx = i;
  });
  return idx;
}

function weighted<T>(entries: Array<[T, number]>, rng: Rng): T {
  const total = entries.reduce((a, [, w]) => a + w, 0);
  let r = rng() * total;
  for (const [v, w] of entries) {
    r -= w;
    if (r <= 0) return v;
  }
  return entries[entries.length - 1]![0];
}

export class Course {
  /** 下一段组合的起点（米） */
  cursorM: number;
  private used: Record<string, number> = {};
  private last = '';

  constructor(
    private stages: Stage[],
    private patterns: Record<string, Pattern>,
    private rng: Rng,
    startM = 12,
  ) {
    this.cursorM = startM;
  }

  /** 把起点往后推（教学、复活后的安全区）。 */
  skipTo(m: number) {
    this.cursorM = Math.max(this.cursorM, m);
  }

  private pick(stage: Stage): [string, Pattern] {
    const tiers = Object.entries(stage.tiers).map(([k, w]) => [Number(k), w] as [number, number]);
    for (let attempt = 0; attempt < 8; attempt++) {
      const tier = weighted(tiers, this.rng);
      const pool = Object.entries(this.patterns).filter(
        ([name, p]) =>
          p.tier === tier &&
          name !== this.last &&
          (p.maxPerRun === undefined || (this.used[name] ?? 0) < p.maxPerRun),
      );
      if (pool.length) return pool[Math.floor(this.rng() * pool.length)]!;
    }
    // 兜底：任何一个还能用的组合
    const any = Object.entries(this.patterns).filter(
      ([name, p]) => p.maxPerRun === undefined && name !== this.last,
    );
    return any[Math.floor(this.rng() * any.length)]!;
  }

  /** 生成下一段组合，返回里面所有物件的绝对位置。 */
  next(): Spawn[] {
    const stage = stageAt(this.stages, this.cursorM);
    const [name, p] = this.pick(stage);
    this.used[name] = (this.used[name] ?? 0) + 1;
    this.last = name;
    const base = this.cursorM;
    const [g0, g1] = stage.gapM;
    this.cursorM = base + p.len + g0 + this.rng() * (g1 - g0);
    return p.items.map((it) => ({ ...it, atM: base + it.x, pattern: name }));
  }
}

/** 跳跃物理：给定最高点和滞空时间，算初速度和重力（米制）。 */
export function jumpParams(heightM: number, timeS: number) {
  return { v0: (4 * heightM) / timeS, g: (8 * heightM) / (timeS * timeS) };
}

export interface RunStats {
  meters: number;
  coins: number;
  bonus: number;
}

export const COIN_SCORE = 10;
export const TIFFIN_BONUS = 500;
export const NEAR_MISS_BONUS = 25;
export const DELIVERY_EVERY_M = 250;

export function totalScore(s: RunStats) {
  return Math.floor(s.meters) + s.coins * COIN_SCORE + s.bonus;
}

/** 第 n 次送达的奖励：越跑越值钱，封顶 1000。 */
export function deliveryBonus(n: number) {
  return Math.min(1000, 100 * n);
}

/** 本局最多可以复活几次（价格逐次递增，见 content/economy/prices.json）。 */
export const MAX_REVIVES = 3;
