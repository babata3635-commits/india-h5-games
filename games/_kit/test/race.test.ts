import { describe, expect, it } from 'vitest';
import { raceLevelAt } from '../src/racelevel';

describe('raceLevelAt（连闯关比分挑关）', () => {
  it('同一个种子所有人得到同一串关卡，都在范围内、相邻不重复', () => {
    for (const seed of [1, 42, 2435126793, 0xffffffff]) {
      const a = Array.from({ length: 30 }, (_, i) => raceLevelAt(seed, i, 8, 30));
      const b = Array.from({ length: 30 }, (_, i) => raceLevelAt(seed, i, 8, 30));
      expect(a).toEqual(b);
      for (const lv of a) expect(lv >= 8 && lv <= 30).toBe(true);
      for (let i = 1; i < a.length; i++) expect(a[i]).not.toBe(a[i - 1]);
    }
  });
  it('不同种子关卡不同', () => {
    const s1 = Array.from({ length: 8 }, (_, i) => raceLevelAt(1, i, 6, 30));
    const s2 = Array.from({ length: 8 }, (_, i) => raceLevelAt(2, i, 6, 30));
    expect(s1).not.toEqual(s2);
  });
});
