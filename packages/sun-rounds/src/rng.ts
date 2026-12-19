import type { Rng } from './types';

/**
 * 用 Web Crypto 的随机源（Workers、浏览器、Node 20+ 都有）。
 * int(n) 用拒绝采样，没有取模偏差。
 */
export function cryptoRng(): Rng {
  const buf = new Uint32Array(1);
  // 不依赖 DOM 类型（sun-api 的 tsconfig 只有 Workers 类型）
  const c = (globalThis as unknown as { crypto: { getRandomValues(a: Uint32Array): unknown } })
    .crypto;
  const u32 = () => {
    c.getRandomValues(buf);
    return buf[0]!;
  };
  return {
    int(n) {
      if (!Number.isInteger(n) || n < 1 || n > 2 ** 32) throw new Error('bad range');
      const limit = 2 ** 32 - (2 ** 32 % n);
      for (;;) {
        const x = u32();
        if (x < limit) return x % n;
      }
    },
    float() {
      // 53 位精度
      return (u32() * 2 ** 21 + (u32() >>> 11)) / 2 ** 53;
    },
  };
}

/** 可复现的伪随机（mulberry32），只给测试和模拟器用。 */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { int: (n) => Math.floor(next() * n), float: next };
}
