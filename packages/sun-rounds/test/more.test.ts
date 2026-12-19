import { describe, expect, it } from 'vitest';
import {
  DROP_RISKS,
  MINES_CELLS,
  MINES_CHOICES,
  dropRules,
  dropTable,
  luckyEvBps,
  minesRules,
  minesStep,
  seededRng,
  type DropState,
  type MinesState,
} from '../src';

const cfgM = minesRules.defaults;
const cfgD = dropRules.defaults;

describe('Mithai Box（翻格子）', () => {
  it('每一步的期望（含金色点心）≤ 1，第一步 ≤ 返奖率', () => {
    const luck = luckyEvBps(cfgM.lucky) / 10000;
    for (const count of MINES_CHOICES) {
      for (let k = 0; k < MINES_CELLS - count; k++) {
        const st = minesStep(count, k, cfgM.rtpBps, cfgM.lucky)!;
        const ev = st.chance * (st.x100 / 100) * luck;
        expect(ev).toBeLessThanOrEqual((k === 0 ? cfgM.rtpBps / 10000 : 1) + 1e-9);
        expect(st.x100).toBeGreaterThan(100);
      }
      expect(minesStep(count, MINES_CELLS - count, cfgM.rtpBps, cfgM.lucky)).toBeNull();
    }
  });

  it('模拟：各种辣椒数和收手时机，返奖率都 < 100% 且不离谱', () => {
    const rng = seededRng(101);
    for (const count of MINES_CHOICES) {
      for (const target of [1, 3]) {
        let staked = 0;
        let paid = 0;
        for (let n = 0; n < 60_000; n++) {
          let step = minesRules.create({ stake: 1000, count }, cfgM, rng);
          staked += step.debit;
          let cell = 0;
          while (!step.done) {
            const s = step.state as MinesState;
            step =
              s.picks.length >= target
                ? minesRules.act(s, { type: 'cashout' }, cfgM, rng)
                : minesRules.act(s, { type: 'pick', cell: cell++ }, cfgM, rng);
            paid += step.payout;
          }
        }
        const rtp = paid / staked;
        expect(rtp).toBeLessThan(1);
        expect(rtp).toBeGreaterThan(0.8);
      }
    }
  });

  it('辣椒位置在对局中不外泄，结束后公开；校验非法操作', () => {
    const rng = seededRng(5);
    const s = minesRules.create({ stake: 500, count: 5 }, cfgM, rng).state as MinesState;
    expect(s.mines).toHaveLength(5);
    expect(new Set(s.mines).size).toBe(5);
    const v = minesRules.view(s);
    expect(v.mines).toBeNull();
    expect(JSON.stringify(v)).not.toContain(JSON.stringify(s.mines));
    expect(() => minesRules.act(s, { type: 'cashout' }, cfgM, rng)).toThrow();
    expect(() => minesRules.act(s, { type: 'pick', cell: 25 }, cfgM, rng)).toThrow();
    expect(() => minesRules.create({ stake: 500, count: 4 }, cfgM, rng)).toThrow();
    const safe = [...Array(25).keys()].find((c) => !s.mines.includes(c))!;
    const ok = minesRules.act(s, { type: 'pick', cell: safe }, cfgM, rng);
    expect(ok.done).toBe(false);
    expect((ok.state as MinesState).pot).toBeGreaterThan(500);
    expect(() =>
      minesRules.act(ok.state as MinesState, { type: 'pick', cell: safe }, cfgM, rng),
    ).toThrow();
    const boom = minesRules.act(
      ok.state as MinesState,
      { type: 'pick', cell: s.mines[0] },
      cfgM,
      rng,
    );
    expect(boom.done).toBe(true);
    expect(boom.payout).toBe(0);
    expect(minesRules.view(boom.state as MinesState).mines).toEqual(s.mines);
  });

  it('翻完所有点心自动收手', () => {
    const rng = seededRng(9);
    let step = minesRules.create({ stake: 500, count: 12 }, cfgM, rng);
    const mines = (step.state as MinesState).mines;
    for (let c = 0; c < 25 && !step.done; c++)
      if (!mines.includes(c))
        step = minesRules.act(step.state as MinesState, { type: 'pick', cell: c }, cfgM, rng);
    expect(step.done).toBe(true);
    expect((step.state as MinesState).result).toBe('cashed');
    expect(step.payout).toBeGreaterThan(500);
  });
});

describe('Gulal Drop（弹珠掉落）', () => {
  const WAYS = [1, 10, 45, 120, 210, 252, 210, 120, 45, 10, 1];
  it('三个风险档的期望（含彩球）都 ≤ 返奖率，且接近', () => {
    const luck = luckyEvBps(cfgD.lucky) / 10000;
    for (const r of DROP_RISKS) {
      const t = dropTable(r, cfgD);
      expect(t).toHaveLength(11);
      const ev = (t.reduce((a, v, i) => a + v * WAYS[i]!, 0) / 1024 / 100) * luck;
      expect(ev).toBeLessThanOrEqual(cfgD.rtpBps / 10000 + 1e-9);
      expect(ev).toBeGreaterThan(0.93);
    }
  });

  it('模拟 20 万颗球：桶的分布是二项分布，返奖率 < 100%', () => {
    const rng = seededRng(33);
    const hits = new Array(11).fill(0);
    let staked = 0;
    let paid = 0;
    for (let n = 0; n < 40_000; n++) {
      const step = dropRules.create({ stake: 1000, risk: DROP_RISKS[n % 3], balls: 5 }, cfgD, rng);
      expect(step.done).toBe(true);
      staked += step.debit;
      paid += step.payout;
      const s = step.state as DropState;
      let sum = 0;
      for (const b of s.balls) {
        hits[b.slot]++;
        expect(b.slot).toBe(b.path.reduce((a, v) => a + v, 0));
        expect(b.payout).toBe(Math.floor((1000 * b.x100) / 100) * b.boost);
        sum += b.payout;
      }
      expect(step.payout).toBe(sum);
    }
    expect(staked).toBe(40_000 * 5000);
    expect(hits[5] / 200_000).toBeCloseTo(252 / 1024, 2);
    expect(hits[0] / 200_000).toBeLessThan(0.003);
    expect(paid / staked).toBeLessThan(1);
    expect(paid / staked).toBeGreaterThan(0.85);
  });

  it('校验参数；对局一步结算，不能再操作', () => {
    const rng = seededRng(2);
    expect(() => dropRules.create({ stake: 1000, risk: 'x', balls: 1 }, cfgD, rng)).toThrow();
    expect(() => dropRules.create({ stake: 1000, risk: 'low', balls: 6 }, cfgD, rng)).toThrow();
    expect(() => dropRules.create({ stake: 1, risk: 'low' }, cfgD, rng)).toThrow();
    const s = dropRules.create({ stake: 200, risk: 'low' }, cfgD, rng);
    expect((s.state as DropState).balls).toHaveLength(1);
    expect(() => dropRules.act(s.state as DropState, {}, cfgD, rng)).toThrow();
  });
});
