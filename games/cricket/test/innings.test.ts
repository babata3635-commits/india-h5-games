import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  Innings,
  ballPath,
  flightMs,
  judge,
  makeRng,
  pickDelivery,
  resolveBall,
  type CricketLevel,
  type Delivery,
  type Rng,
} from '../src/logic/innings';

const dir = path.join(__dirname, '../levels');
const LEVELS: CricketLevel[] = readdirSync(dir)
  .filter((f) => /^level-\d+\.json$/.test(f))
  .sort()
  .map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as CricketLevel);

const L1 = LEVELS[0]!;
const straight: Delivery = { type: 'straight', kmh: 105, flightMs: 1000, turn: 0 };

describe('timing judgement', () => {
  it('classifies taps by error', () => {
    const tm = { perfectMs: 50, goodMs: 100 };
    expect(judge(0, tm)).toBe('perfect');
    expect(judge(-50, tm)).toBe('perfect');
    expect(judge(80, tm)).toBe('good');
    expect(judge(-150, tm)).toBe('early');
    expect(judge(150, tm)).toBe('late');
    expect(judge(null, tm)).toBe('miss');
  });

  it('perfect hits never get out and score 6 when dead-on', () => {
    const rng = makeRng(1);
    for (let i = 0; i < 200; i++) {
      const o = resolveBall(5, straight, { timing: L1.timing, fielders: 9 }, rng);
      expect(o).toEqual({ judgement: 'perfect', runs: 6, out: null });
    }
    expect(resolveBall(L1.timing.perfectMs, straight, L1, rng).runs).toBe(2);
  });

  it('late good shots are safe; early good shots can be caught', () => {
    const rng = makeRng(2);
    let caught = 0;
    for (let i = 0; i < 2000; i++) {
      const late = resolveBall(
        L1.timing.goodMs - 1,
        straight,
        { timing: L1.timing, fielders: 9 },
        rng,
      );
      expect(late.out).toBeNull();
      expect(late.runs).toBeGreaterThan(0);
      if (
        resolveBall(-(L1.timing.goodMs - 1), straight, { timing: L1.timing, fielders: 9 }, rng).out
      )
        caught++;
    }
    expect(caught).toBeGreaterThan(150);
    expect(caught).toBeLessThan(400);
  });
});

describe('deliveries', () => {
  it('only bowls types the level allows, within speed limits', () => {
    const rng = makeRng(3);
    for (const lv of LEVELS) {
      for (let i = 0; i < 100; i++) {
        const d = pickDelivery(lv, rng);
        expect(lv.deliveries[d.type] ?? 0).toBeGreaterThan(0);
        expect(d.kmh).toBeLessThanOrEqual(lv.bowler.speedKmh[1] * 1.05);
        expect(d.flightMs).toBe(flightMs(d.kmh));
      }
    }
  });

  it('every ball path starts at the hand and reaches the contact point at u=1', () => {
    for (const type of ['straight', 'swing', 'spin', 'bouncer', 'yorker'] as const) {
      for (const turn of [-1, 1] as const) {
        const d: Delivery = { type, kmh: 120, flightMs: 875, turn: type === 'spin' ? turn : 0 };
        expect(ballPath(d, 0).p).toBeCloseTo(0);
        expect(ballPath(d, 0).h).toBeCloseTo(1);
        expect(ballPath(d, 1).p).toBeCloseTo(1);
        let prev = -1;
        for (let u = 0; u <= 1.0001; u += 0.02) {
          const { p, h } = ballPath(d, u);
          expect(p).toBeGreaterThan(prev);
          expect(h).toBeGreaterThanOrEqual(0);
          prev = p;
        }
      }
    }
  });
});

describe('Innings', () => {
  it('tracks runs, balls and wickets, and wins on reaching the target', () => {
    const inn = new Innings(L1);
    inn.apply({ judgement: 'perfect', runs: 6, out: null });
    inn.apply({ judgement: 'miss', runs: 0, out: 'bowled' });
    expect(inn.runs).toBe(6);
    expect(inn.ballsLeft).toBe(L1.balls - 2);
    expect(inn.wicketsLeft).toBe(L1.wickets - 1);
    expect(inn.history).toEqual([6, 'W']);
    while (inn.status === 'playing') inn.apply({ judgement: 'perfect', runs: 6, out: null });
    expect(inn.status).toBe('won');
    expect(inn.stars()).toBe(2); // 丢过门，拿不到 3 星
  });

  it('replay undoes exactly one ball', () => {
    const inn = new Innings(L1);
    inn.apply({ judgement: 'miss', runs: 0, out: 'bowled' });
    expect(inn.replayLast()).toBe(true);
    expect(inn.wicketsLeft).toBe(L1.wickets);
    expect(inn.ballsLeft).toBe(L1.balls);
    expect(inn.history).toEqual([]);
    expect(inn.replayLast()).toBe(false);
  });

  it('revive gives one wicket back, once', () => {
    const inn = new Innings({ ...L1, wickets: 1, balls: 12 });
    inn.apply({ judgement: 'miss', runs: 0, out: 'bowled' });
    expect(inn.status).toBe('all_out');
    expect(inn.revive()).toBe(true);
    expect(inn.status).toBe('playing');
    inn.apply({ judgement: 'miss', runs: 0, out: 'bowled' });
    expect(inn.canRevive()).toBe(false);
  });

  it('runs out of balls', () => {
    const inn = new Innings(L1);
    for (let i = 0; i < L1.balls; i++) inn.apply({ judgement: 'miss', runs: 0, out: null });
    expect(inn.status).toBe('out_of_balls');
    expect(inn.stars()).toBe(0);
  });
});

/** 正态分布的点击误差（Box–Muller） */
function gauss(rng: Rng, sigma: number) {
  const u = Math.max(1e-9, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()) * sigma;
}

describe('difficulty curve (simulated average player, σ≈42ms)', () => {
  const SIGMA: Record<string, number> = {
    straight: 1,
    swing: 1.25,
    spin: 1.2,
    bouncer: 1.15,
    yorker: 1.4,
  };
  function winRate(lv: CricketLevel, revive: boolean, n = 1500) {
    const rng = makeRng(lv.id * 977);
    let wins = 0;
    for (let i = 0; i < n; i++) {
      const inn = new Innings(lv);
      while (inn.status === 'playing' || (revive && inn.canRevive() && inn.revive())) {
        const d = pickDelivery(lv, rng);
        const err = gauss(rng, 42 * SIGMA[d.type]! * Math.pow(d.kmh / 120, 1.2));
        inn.apply(resolveBall(err, d, lv, rng));
      }
      if (inn.status === 'won') wins++;
    }
    return wins / n;
  }

  it('early levels are easy, no level needs Sun, and revive helps', () => {
    const rates = LEVELS.map((lv) => winRate(lv, false));
    for (let i = 0; i < 3; i++) expect(rates[i]!).toBeGreaterThan(0.9);
    for (const r of rates) expect(r).toBeGreaterThan(0.45);
    expect(rates[rates.length - 1]!).toBeLessThan(0.75);
    const last = LEVELS[LEVELS.length - 1]!;
    expect(winRate(last, true)).toBeGreaterThanOrEqual(rates[rates.length - 1]!);
    // 整体上越往后越难
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    expect(avg(rates.slice(0, 5))).toBeGreaterThan(avg(rates.slice(-5)));
    console.log('win rates', rates.map((r) => r.toFixed(2)).join(' '));
  });
});
