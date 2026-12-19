import { describe, expect, it } from 'vitest';
import { seededRng } from '@khelo/sun-rounds';
import { planRace, progress } from '../src/race';

describe('比赛演出', () => {
  it('冲线顺序和服务端名次一致，进度单调', () => {
    const rng = seededRng(3);
    for (let n = 0; n < 300; n++) {
      const order = [0, 1, 2, 3].sort(() => rng.float() - 0.5);
      const lanes = planRace(order, rng.float);
      const cross = lanes.map((l) => {
        let t = 0;
        while (progress(l, t) < 1) t += 0.001;
        return t;
      });
      const byTime = [0, 1, 2, 3].sort((a, b) => cross[a]! - cross[b]!);
      expect(byTime).toEqual(order);
      for (const l of lanes) {
        let prev = -1;
        for (let t = 0; t <= 1.3; t += 0.01) {
          const p = progress(l, t);
          expect(p).toBeGreaterThan(prev);
          prev = p;
        }
      }
    }
  });
});
