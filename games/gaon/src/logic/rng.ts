/** 可存档的种子随机数（mulberry32）和一个小顶堆。纯逻辑，不依赖 Phaser。 */

/** 推进一步：返回 [新状态, 0..1 的随机数]。状态是一个 uint32，可以直接写进存档。 */
export function rngStep(state: number): [number, number] {
  const a = (state + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [a, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}

export class Rng {
  s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    const [s, v] = rngStep(this.s);
    this.s = s;
    return v;
  }
  int(n: number) {
    return Math.floor(this.next() * n);
  }
  range(lo: number, hi: number) {
    return lo + this.next() * (hi - lo);
  }
  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length)]!;
  }
  /** 按权重抽一个下标。 */
  weighted(weights: readonly number[]) {
    let total = 0;
    for (const w of weights) total += w;
    let r = this.next() * total;
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i]!;
      if (r < 0) return i;
    }
    return weights.length - 1;
  }
  shuffle<T>(list: T[]): T[] {
    for (let i = list.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      const t = list[i]!;
      list[i] = list[j]!;
      list[j] = t;
    }
    return list;
  }
}

/** 把两个整数混成一个种子。 */
export function mixSeed(a: number, b: number) {
  let h = (a * 0x9e3779b1) ^ (b * 0x85ebca6b) ^ 0x1b873593;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

/** 小顶堆（键是 number，值是格子下标）。同键时先进先出不保证，调用方自己处理并列。 */
export class MinHeap {
  private keys: number[] = [];
  private vals: number[] = [];
  get size() {
    return this.keys.length;
  }
  clear() {
    this.keys.length = 0;
    this.vals.length = 0;
  }
  push(key: number, val: number) {
    const k = this.keys;
    const v = this.vals;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p]! < key || (k[p] === key && v[p]! <= val)) break;
      k[i] = k[p]!;
      v[i] = v[p]!;
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  /** 弹出最小的；键放在 this.topKey。 */
  topKey = 0;
  pop(): number {
    const k = this.keys;
    const v = this.vals;
    const outK = k[0]!;
    const outV = v[0]!;
    const lastK = k.pop()!;
    const lastV = v.pop()!;
    const n = k.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && (k[c + 1]! < k[c]! || (k[c + 1] === k[c] && v[c + 1]! < v[c]!))) c++;
        if (lastK < k[c]! || (lastK === k[c] && lastV <= v[c]!)) break;
        k[i] = k[c]!;
        v[i] = v[c]!;
        i = c;
      }
      k[i] = lastK;
      v[i] = lastV;
    }
    this.topKey = outK;
    return outV;
  }
}
