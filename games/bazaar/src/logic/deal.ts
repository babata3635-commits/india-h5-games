/**
 * “发牌”：给一堆已经定好位置的牌分配种类，并保证至少有一条解。
 *
 * 做法：模拟一个人从头拿到尾——每一步在“当前拿得到的牌”里随便挑一块，再决定它是什么种类：
 * 要么给货槽里已经开了头的某一种续上一张（凑满 3 张就消掉），要么新开一种。
 * 只要一直遵守“货槽里最多同时放 cap 张”，这串操作本身就是一条解（返回的 order）。
 *
 * 难度来自两个旋钮：
 *  - cap（3→5）：参考解把货槽用得多满。越满，玩家偏离参考解时越容易被卡死。
 *  - open（0→1）：有机会就新开一种的概率。越大，同一种的三张在拿牌顺序上隔得越远（越“交错”）。
 *
 * 关卡生成和“洗牌”道具都用它：洗牌时货槽里已有的牌、推车里的牌（种类固定）也算进去。
 */
import type { Rng } from '../../../_kit/src/td';
import { buildLinks } from './geo';

export interface DealTile {
  id: number;
  x: number;
  y: number;
  z: number;
  basket: number;
  /** 铜锁还要消几组（露出来以后才开始数）。 */
  lock: number;
  /** ≥0：种类已经定死、随时可拿的牌（推车里的）；-1：等着分配。 */
  fixed: number;
}

export interface DealOpts {
  /** need[k]：还要发出去多少张第 k 种（不含 fixed 的）。 */
  need: number[];
  /** 货槽里现在每种有几张。 */
  tray?: number[];
  /** 参考解里货槽最多同时放几张（不含凑满第三张的那一瞬间）。 */
  cap: number;
  /** 能新开一种时，新开的概率。 */
  open: number;
  rng: Rng;
  /** 生成关卡时：全被锁住走不下去了，就把锁改松（返回的 locks 是改过的值）。 */
  fixLocks?: boolean;
}

export interface DealResult {
  /** id → 种类。 */
  kind: Map<number, number>;
  /** 参考解（包含 fixed 的牌）。 */
  order: number[];
  /** id → 修正后的锁值（只有被改过的才在里面）。 */
  locks: Map<number, number>;
  /** 参考解里货槽的最高占用。 */
  peak: number;
}

export function deal(tiles: readonly DealTile[], o: DealOpts): DealResult | null {
  const n = tiles.length;
  const K = o.need.length;
  const need = o.need.slice();
  const tray = (o.tray ?? []).slice();
  while (tray.length < K) tray.push(0);
  const onBoard = (i: number) => tiles[i]!.basket < 0 && tiles[i]!.fixed < 0;
  const { above, below } = buildLinks(tiles, (i) => !onBoard(i));
  const cover = above.map((a) => a.length);
  const alive = tiles.map(() => true);
  const lockLeft = tiles.map((t) => (t.fixed < 0 && t.basket < 0 ? t.lock : 0));
  const lockDef = lockLeft.slice();
  // 篮子：从底到顶
  const stacks = new Map<number, number[]>();
  tiles.forEach((t, i) => {
    if (t.fixed >= 0 || t.basket < 0) return;
    let s = stacks.get(t.basket);
    if (!s) stacks.set(t.basket, (s = []));
    s.push(i);
  });
  for (const s of stacks.values()) s.sort((a, b) => tiles[a]!.z - tiles[b]!.z);
  const fixedOf: number[][] = Array.from({ length: K }, () => []);
  tiles.forEach((t, i) => {
    if (t.fixed >= 0) fixedOf[t.fixed]!.push(i);
  });

  const out: DealResult = { kind: new Map(), order: [], locks: new Map(), peak: 0 };
  let occ = tray.reduce((s, c) => s + c, 0);
  let left = n;
  let guard = n * 4 + 16;
  while (left > 0) {
    if (guard-- < 0) return null;
    // 现在拿得到、种类还没定的牌
    const pick: number[] = [];
    for (let i = 0; i < n; i++) {
      if (!alive[i] || tiles[i]!.fixed >= 0) continue;
      if (tiles[i]!.basket >= 0) {
        const s = stacks.get(tiles[i]!.basket)!;
        if (s[s.length - 1] === i) pick.push(i);
      } else if (cover[i] === 0 && lockLeft[i] === 0) pick.push(i);
    }
    const has = (k: number) => fixedOf[k]!.length > 0 || (need[k]! > 0 && pick.length > 0);
    const extend: number[] = [];
    const fresh: number[] = [];
    for (let k = 0; k < K; k++) {
      if (!has(k)) continue;
      if (tray[k]! > 0) {
        if (tray[k] === 2 || occ + 1 <= o.cap) extend.push(k);
      } else if (occ + 2 <= o.cap) fresh.push(k);
    }
    if (!extend.length && !fresh.length) {
      // 走不动了：多半是露出来的牌全锁着
      const locked: number[] = [];
      for (let i = 0; i < n; i++)
        if (alive[i] && onBoard(i) && cover[i] === 0 && lockLeft[i]! > 0) locked.push(i);
      if (!o.fixLocks || !locked.length) return null;
      const i = o.rng.pick(locked);
      lockDef[i] = lockDef[i]! - lockLeft[i]!;
      lockLeft[i] = 0;
      out.locks.set(tiles[i]!.id, lockDef[i]!);
      continue;
    }
    let k: number;
    if (fresh.length && (!extend.length || o.rng.next() < o.open)) {
      // 新开一种：剩得多的更容易被挑中
      k = fresh[o.rng.weighted(fresh.map((f) => need[f]! + fixedOf[f]!.length))]!;
    } else {
      k = o.rng.pick(extend);
    }
    let i: number;
    if (fixedOf[k]!.length) {
      i = fixedOf[k]!.pop()!;
    } else {
      i = o.rng.pick(pick);
      need[k] = need[k]! - 1;
      out.kind.set(tiles[i]!.id, k);
    }
    alive[i] = false;
    left--;
    out.order.push(tiles[i]!.id);
    if (tiles[i]!.fixed < 0) {
      if (tiles[i]!.basket >= 0) stacks.get(tiles[i]!.basket)!.pop();
      else for (const b of below[i]!) cover[b] = cover[b]! - 1;
    }
    tray[k] = tray[k]! + 1;
    occ++;
    if (tray[k] === 3) {
      tray[k] = 0;
      occ -= 3;
      for (let j = 0; j < n; j++)
        if (alive[j] && lockLeft[j]! > 0 && cover[j] === 0) lockLeft[j] = lockLeft[j]! - 1;
    }
    if (occ > out.peak) out.peak = occ;
  }
  return occ === 0 ? out : null;
}
