/**
 * 可复现的随机数（mulberry32）和几个小工具。逻辑层所有随机都从这里来，
 * 同一个种子 + 同样的输入 = 完全一样的一局（单测、模拟器、防作弊复盘都靠这一点）。
 */
export type Rng = () => number;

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

/** 把几个整数混成一个种子（关卡号 + 尝试序号 等）。 */
export function hashSeed(...parts: number[]): number {
  let h = 0x811c9dc5;
  for (const p of parts) {
    h ^= p >>> 0;
    h = Math.imul(h, 0x01000193);
    h ^= h >>> 13;
  }
  return h >>> 0;
}

export function weighted<T>(entries: ReadonlyArray<readonly [T, number]>, rng: Rng): T {
  let total = 0;
  for (const [, w] of entries) total += Math.max(0, w);
  let r = rng() * total;
  for (const [v, w] of entries) {
    r -= Math.max(0, w);
    if (r <= 0) return v;
  }
  return entries[entries.length - 1]![0];
}

/** 标准正态（Box–Muller）。 */
export function gauss(rng: Rng): number {
  const u = Math.max(1e-9, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export const range = (rng: Rng, lo: number, hi: number) => lo + rng() * (hi - lo);
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const pick = <T>(arr: readonly T[], rng: Rng): T => arr[Math.floor(rng() * arr.length)]!;
