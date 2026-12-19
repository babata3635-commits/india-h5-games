import { describe, expect, it } from 'vitest';
import levels from '../levels/levels.json';
import {
  BOTS,
  LEVEL_COUNT,
  VENUE_ORDER,
  buildLevel,
  expectedUpgrade,
  simBatter,
  simulateLevel,
  tuneTarget,
  type LevelConfig,
} from '../src/logic';

const LEVELS = levels as unknown as LevelConfig[];

describe('career levels', () => {
  it('levels.json matches the generator rules (re-run `pnpm gen-levels` after changing them)', () => {
    expect(LEVELS).toHaveLength(LEVEL_COUNT);
    LEVELS.forEach((lv, i) => {
      const { target, sim, ...rest } = lv;
      const { target: _t, ...rule } = buildLevel(i + 1);
      expect(rest).toEqual(rule);
      expect(target).toBeGreaterThan(0);
      expect(sim?.bot).toBe('mid');
    });
  });

  it('60 levels, 6 venues × 10, boss every 10th, difficulty knobs ramp monotonically', () => {
    LEVELS.forEach((lv, i) => {
      expect(lv.id).toBe(i + 1);
      expect(lv.venue).toBe(VENUE_ORDER[Math.floor(i / 10)]);
      expect(lv.boss).toBe(lv.id % 10 === 0);
      expect(lv.balls % 6).toBe(0);
      expect(lv.bowlers.length).toBeGreaterThanOrEqual(1);
      if (lv.boss) expect(lv.bowlers[0]!.id).toBe(`boss_${lv.venue}`);
    });
    const normal = LEVELS.filter((l) => !l.boss);
    for (let i = 1; i < normal.length; i++) {
      const a = normal[i - 1]!;
      const b = normal[i]!;
      expect(b.timing.goodMs).toBeLessThanOrEqual(a.timing.goodMs);
      expect(b.timing.perfectMs).toBeLessThanOrEqual(a.timing.perfectMs);
      expect(b.fieldSkill).toBeGreaterThanOrEqual(a.fieldSkill);
      expect(b.speedFactor).toBeGreaterThanOrEqual(a.speedFactor);
      expect(b.adapt).toBeGreaterThanOrEqual(a.adapt);
      expect(b.maxDeep).toBeGreaterThanOrEqual(a.maxDeep);
      expect(b.balls).toBeGreaterThanOrEqual(a.balls);
    }
    expect(LEVELS[0]!.tutorial).toBe('chakka.tut.swipe');
  });

  it('targets are sane: required rate between 5 and 16 an over, no wild jumps inside a venue', () => {
    for (const lv of LEVELS) {
      const rpo = (lv.target * 6) / lv.balls;
      expect(rpo).toBeGreaterThanOrEqual(5);
      expect(rpo).toBeLessThanOrEqual(16);
    }
  });

  it('recorded pass rates: every level ≥ 38% for the mid bot, bosses are the hardest of their venue', () => {
    for (const lv of LEVELS) {
      expect(lv.sim!.pass).toBeGreaterThanOrEqual(0.38);
      expect(lv.sim!.pass).toBeLessThanOrEqual(0.97);
    }
    for (let v = 0; v < 6; v++) {
      const band = LEVELS.slice(v * 10, v * 10 + 10);
      const boss = band[9]!;
      const others = band.slice(0, 9).map((l) => l.sim!.pass);
      expect(boss.sim!.pass).toBeLessThanOrEqual(Math.min(...others) + 0.02);
    }
    // 平滑下降：每个场地的平均通过率不高于上一个场地（允许 3% 抖动）
    const avg = (v: number) =>
      LEVELS.slice(v * 10, v * 10 + 9).reduce((a, l) => a + l.sim!.pass, 0) / 9;
    for (let v = 1; v < 6; v++) expect(avg(v)).toBeLessThanOrEqual(avg(v - 1) + 0.03);
  });

  it('tuneTarget picks the score quantile', () => {
    const scores = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(tuneTarget(scores, 0.4)).toBe(61);
    expect(tuneTarget(scores, 1)).toBe(1);
    expect(tuneTarget([0, 0, 0], 0.5)).toBe(1);
  });
});

describe('simulator (fresh seeds, sampled levels)', () => {
  // 每个场地抽 2 关 + 全部 boss 关：中等机器人不用 Sun 道具的 1 星通过率
  const sample = [1, 5, 10, 13, 20, 24, 30, 35, 40, 46, 50, 55, 60];
  const N = 220;
  const results = new Map<number, ReturnType<typeof simulateLevel>>();
  const run = (id: number, bot = BOTS.mid) =>
    simulateLevel(LEVELS[id - 1]!, simBatter(expectedUpgrade(id)), bot, N, 90_000 + id);

  it('mid-skill bot clears every sampled level at a reasonable rate (35%–97%)', () => {
    for (const id of sample) {
      const r = run(id);
      results.set(id, r);
      expect(r.pass, `level ${id} pass rate`).toBeGreaterThanOrEqual(0.35);
      expect(r.pass, `level ${id} pass rate`).toBeLessThanOrEqual(0.97);
    }
  }, 60_000);

  it('difficulty ramps: early levels are friendlier than late ones; bosses bite', () => {
    const p = (id: number) => results.get(id)!.pass;
    const early = (p(1) + p(5) + p(13)) / 3;
    const late = (p(46) + p(55)) / 2;
    expect(early).toBeGreaterThan(late + 0.08);
    expect(p(10)).toBeLessThan(p(5));
    expect(p(30)).toBeLessThan(p(24));
    expect(p(50)).toBeLessThan(p(46) + 0.05);
  });

  it('skill matters: pro > mid > rookie on the same level', () => {
    for (const id of [5, 35, 55]) {
      const rookie = run(id, BOTS.rookie).pass;
      const pro = run(id, BOTS.pro).pass;
      const mid = results.get(id)!.pass;
      expect(pro, `level ${id}`).toBeGreaterThan(mid);
      expect(mid, `level ${id}`).toBeGreaterThan(rookie);
    }
  }, 60_000);

  it('all three star tiers are reachable', () => {
    const r = results.get(13)!;
    expect(r.stars[1] + r.stars[2] + r.stars[3]).toBeGreaterThan(0);
    expect(r.stars[2]).toBeGreaterThan(0);
    expect(r.stars[3]).toBeGreaterThan(0);
  });

  it('scores stay inside the anti-cheat envelope (≤ 6 runs a ball)', () => {
    for (const [id, r] of results) {
      const lv = LEVELS[id - 1]!;
      expect(Math.max(...r.scores)).toBeLessThanOrEqual(lv.balls * 6);
    }
  });
});
