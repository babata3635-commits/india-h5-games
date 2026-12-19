import { describe, expect, it } from 'vitest';
import { RULES, rulesFor, maxGameId } from '../src';

describe('Max 版', () => {
  it('四款竞猜游戏都有 -max 版：押注档位翻倍，赔率、返奖率、幸运加倍不变', () => {
    for (const base of ['hilo', 'rally', 'mines', 'drop']) {
      const b = rulesFor(base)!;
      const m = rulesFor(maxGameId(base))!;
      expect(m.gameId).toBe(`${base}-max`);
      expect(m.defaults.minStake).toBe(b.defaults.minStake * 2);
      expect(m.defaults.maxStake).toBe(b.defaults.maxStake * 2);
      expect(m.defaults.stakes).toEqual(b.defaults.stakes.map((s) => s * 2));
      expect(m.defaults.maxPayout).toBe(b.defaults.maxPayout * 2);
      expect(m.defaults.rtpBps).toBe(b.defaults.rtpBps);
      expect(m.defaults.lucky).toEqual(b.defaults.lucky);
      expect(m.create).toBe(b.create);
      expect(m.act).toBe(b.act);
    }
    expect(Object.keys(RULES)).toHaveLength(8);
  });
});
