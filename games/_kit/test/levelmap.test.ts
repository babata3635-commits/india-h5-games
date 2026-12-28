import { describe, expect, it } from 'vitest';
import { chapterStars, levelState } from '../src/levelstate';

describe('分章选关', () => {
  const p = { unlocked: 4, stars: { 1: 3, 2: 0, 3: 2 } };
  it('打过的（跳过、0 星也算）/ 当前 / 未解锁', () => {
    expect([1, 2, 3, 4, 5].map((n) => levelState(n, p))).toEqual([
      'done',
      'done',
      'done',
      'now',
      'lock',
    ]);
  });
  it('最后一关打过后不再是"当前"', () => {
    expect(levelState(30, { unlocked: 30, stars: {} })).toBe('now');
    expect(levelState(30, { unlocked: 30, stars: { 30: 1 } })).toBe('done');
  });
  it('每章星星只算自己这 10 关，不满 10 关按实际关数算', () => {
    const q = { unlocked: 13, stars: { 9: 3, 10: 2, 11: 1, 12: 3 } };
    expect(chapterStars(0, 25, q)).toEqual({ got: 5, max: 30 });
    expect(chapterStars(1, 25, q)).toEqual({ got: 4, max: 30 });
    expect(chapterStars(2, 25, q)).toEqual({ got: 0, max: 15 });
  });
});
