/**
 * 第 1–999 关的生成：只看关卡号，同一关永远一样。
 *
 * 难度的来源：
 *  - 步数宽裕度：每 10 关一个小循环，越靠后越紧，第 10 关是“大关”，过了回落；长期也慢慢收紧。
 *  - 目标：从“做出 1 块 5 级”一路涨到“做出 9、10 级”，中间穿插“做 k 块”、双目标、敲冰。
 *  - 棋盘：4×4 为主，隔几章换 5×5；石臼占格子，冰块要靠旁边合成敲碎。
 * 步数 = 理论最少步数（目标需要的“1 级块数” ÷ 每步平均长出的块数）+ 一段富余。
 * 富余的大小用 bot 模拟调过（pnpm --filter @khelo/game-jod sim），保证不花钱也过得去。
 */
import { makeRng, mixSeed } from '../../../_kit/src/td';
import { MAX_TIER, unitsOf, type Goal, type StageDef } from './board';

export const MAX_STAGE = 999;
/** 调难度用：富余步数整体乘这个数。 */
export const tune = { pad: 1 };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 0..1：这一关在它的 10 关小循环里有多紧。 */
export function tension(n: number) {
  if (n <= 3) return 0;
  const phase = (n - 1) % 10;
  const long = Math.min(1, n / 500);
  const saw = phase === 9 ? 1 : phase / 12;
  return Math.min(1, saw * 0.75 + long * 0.25);
}

export function makeStage(n: number): StageDef {
  const rng = makeRng(mixSeed(n, 0x10d));
  const chapter = Math.floor((n - 1) / 10);
  const phase = (n - 1) % 10;
  const boss = phase === 9;
  const depth = Math.min(1, n / 400);

  const size = n > 20 && chapter % 3 === 2 ? 5 : 4;
  const cellsN = size * size;

  // 新甜点的级数分布：隔章换“大块多”的配方，目标也跟着高
  const rich = n > 30 && chapter % 4 === 1;
  const spawn = n <= 5 ? [1] : rich ? [6, 3, 1] : [9, 1];
  const total = spawn.reduce((s, w) => s + w, 0);
  const perMove = spawn.reduce((s, w, i) => s + (w / total) * unitsOf(i + 1), 0);
  const wild = n < 20 ? 0 : rng.pick([0, 0.01, 0.02, 0.03]);

  // 占格子的东西
  const taken = new Set<number>();
  const place = (count: number) => {
    const out: number[] = [];
    let guard = 0;
    while (out.length < count && guard++ < 200) {
      const at = rng.int(cellsN);
      if (taken.has(at)) continue;
      taken.add(at);
      out.push(at);
    }
    return out;
  };
  const stoneN = n < 8 ? 0 : size === 5 ? 2 + rng.int(3) : rng.int(n < 40 ? 2 : 3);
  // 4×4 上石臼放中间很容易把棋盘堵死：最多一块在中间，其余贴边
  const inner = (at: number) => {
    const r = Math.floor(at / size);
    const c = at % size;
    return r > 0 && c > 0 && r < size - 1 && c < size - 1;
  };
  const stones: number[] = [];
  for (let guard = 0; stones.length < stoneN && guard < 200; guard++) {
    const at = rng.int(cellsN);
    if (taken.has(at)) continue;
    if (size === 4 && inner(at) && (stoneN > 1 || stones.some(inner))) continue;
    taken.add(at);
    stones.push(at);
  }
  const innerStones = stones.filter(inner).length;
  const iceStage = n >= 15 && !boss && rng.next() < 0.3;
  const ice = iceStage ? place(size === 5 ? 3 + rng.int(3) : 2 + rng.int(2)) : [];

  // 目标：先定这关打算让玩家走多少步，再换算成要做出的级数
  const want = lerp(22, 85, depth) + phase * 3 + (boss ? 14 : 0) + (size === 5 ? 20 : 0);
  let top = Math.round(Math.log2(Math.max(8, want * perMove))) + 1;
  const cap = size === 5 ? (stoneN >= 4 ? 9 : 10) : stoneN >= 2 || innerStones ? 7 : stoneN ? 8 : 9;
  top = Math.max(n <= 2 ? 4 : 5, Math.min(cap, top, MAX_TIER - 1));
  if (n <= 5) top = Math.min(top, 3 + Math.ceil(n / 2));

  const goals: Goal[] = [];
  const style = n <= 6 ? 0 : boss ? 2 : rng.weighted([4, 3, 2]);
  if (style === 0) {
    goals.push({ kind: 'make', tier: top, count: 1 });
  } else if (style === 1) {
    // 做 k 块低一两级的：总量和“1 块 top”差不多，但不用把它们并到一起
    const down = 1 + rng.int(2);
    goals.push({ kind: 'make', tier: top - down, count: 2 ** down - rng.int(2) });
  } else {
    goals.push({ kind: 'make', tier: top, count: 1 });
    const down = 2 + rng.int(2);
    goals.push({
      kind: 'make',
      tier: Math.max(2, top - down),
      count: 2 ** down + 1 + rng.int(2 ** (down - 1)),
    });
  }
  if (ice.length) goals.push({ kind: 'ice' });

  // 开局摆两三块
  const start = place(n <= 3 ? 2 : 2 + rng.int(2)).map((at) => ({
    at,
    tier: rng.next() < 0.75 ? 1 : 2,
  }));

  let need = 0;
  for (const g of goals) if (g.kind === 'make') need = Math.max(need, g.count * unitsOf(g.tier));
  const have = start.reduce((s, t) => s + unitsOf(t.tier), 0);
  const least = Math.max(1, (need - have) / perMove);
  const tight = tension(n);
  // 富余：目标越高、棋盘越挤，需要的周转步数越多
  const free = cellsN - stones.length - ice.length;
  const crowd =
    (size === 5 ? 0.85 + innerStones * 0.12 : 1 + innerStones * 0.25) * (16 / free) ** 0.5;
  const pad =
    (lerp(16, 7, tight) + top * lerp(2.2, 1.2, tight) + ice.length * 3) * crowd * tune.pad;
  const moves = Math.ceil(least * lerp(1.12, 1.05, tight) + pad);

  return { n, size, stones, ice, start, spawn, wild, goals, moves };
}

/** 第 attempt 次打第 n 关时，新甜点用哪个种子（每次重试不一样，但可复现）。 */
export function stageSeed(n: number, attempt: number) {
  return mixSeed(n * 7919 + 13, attempt);
}

export const ENDLESS_FROM = 10;
export const ENDLESS_SIZE = 5;
