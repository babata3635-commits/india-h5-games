import { describe, expect, it } from 'vitest';
import {
  HILO_MAX,
  LocalRounds,
  RALLY_RUNNERS,
  drawOrder,
  hiloOdds,
  hiloRules,
  mergeConfig,
  rallyOdds,
  rallyProbabilities,
  rallyRules,
  seededRng,
  cryptoRng,
  type HiloState,
  type RallyState,
} from '../src';

const cfgH = hiloRules.defaults;
const cfgR = rallyRules.defaults;

describe('Hi-Lo 赔率', () => {
  it('每一步猜对的期望 ≤ 返奖率（任何策略都不会赚）', () => {
    for (let c = 1; c <= HILO_MAX; c++) {
      for (const g of ['hi', 'lo'] as const) {
        const o = hiloOdds(c, g, cfgH.rtpBps);
        if (!o) {
          expect(g === 'hi' ? c === HILO_MAX : c === 1).toBe(true);
          continue;
        }
        expect(o.x100).toBeGreaterThanOrEqual(100);
        // 平局退回奖池（不赢不输），所以只看非平局的条件期望
        const ev = o.chance * (o.x100 / 100);
        // ×1 下限只出现在必中的猜法上（期望正好 1，且不计连胜）
        if (o.x100 === 100) expect(o.chance).toBe(1);
        else expect(ev).toBeLessThanOrEqual(cfgH.rtpBps / 10000 + 1e-9);
      }
    }
  });

  it('模拟 20 万局「猜概率大的一边、连对 3 次收手」，返奖率在 96% 附近且 < 100%', () => {
    const rng = seededRng(42);
    let staked = 0;
    let paid = 0;
    for (let i = 0; i < 200_000; i++) {
      let step = hiloRules.create({ stake: 1000 }, cfgH, rng);
      staked += step.debit;
      let s = step.state as HiloState;
      while (!step.done) {
        if (s.streak >= 3) step = hiloRules.act(s, { type: 'cashout' }, cfgH, rng);
        else {
          const guess = s.card <= 7 ? 'hi' : 'lo';
          step = hiloRules.act(s, { type: 'guess', guess }, cfgH, rng);
        }
        s = step.state as HiloState;
        paid += step.payout;
      }
    }
    const rtp = paid / staked;
    expect(rtp).toBeLessThan(1);
    expect(rtp).toBeGreaterThan(0.85);
  });

  it('校验：押注越界、没猜对就收手、不可能的猜法、结束后再操作都被拒绝', () => {
    const rng = seededRng(1);
    expect(() => hiloRules.create({ stake: 1 }, cfgH, rng)).toThrow();
    expect(() => hiloRules.create({ stake: 1e9 }, cfgH, rng)).toThrow();
    expect(() => hiloRules.create({ stake: 500.5 }, cfgH, rng)).toThrow();
    const s = hiloRules.create({ stake: 500 }, cfgH, rng).state as HiloState;
    expect(() => hiloRules.act(s, { type: 'cashout' }, cfgH, rng)).toThrow();
    expect(() =>
      hiloRules.act({ ...s, card: 13 }, { type: 'guess', guess: 'hi' }, cfgH, rng),
    ).toThrow();
    expect(() =>
      hiloRules.act({ ...s, card: 1 }, { type: 'guess', guess: 'lo' }, cfgH, rng),
    ).toThrow();
    expect(() => hiloRules.act({ ...s, result: 'lost' }, { type: 'skip' }, cfgH, rng)).toThrow();
    const sk = hiloRules.act(s, { type: 'skip' }, cfgH, rng).state as HiloState;
    expect(() => hiloRules.act(sk, { type: 'skip' }, cfgH, rng)).toThrow();
  });

  it('奖池到达上限自动收手', () => {
    const cfg = mergeConfig(cfgH, { maxPayout: 1200 });
    const rng = seededRng(3);
    let step = hiloRules.create({ stake: 1000 }, cfg, rng);
    for (let n = 0; n < 100 && !step.done; n++) {
      const s = step.state as HiloState;
      step = hiloRules.act(s, { type: 'guess', guess: s.card <= 7 ? 'hi' : 'lo' }, cfg, rng);
    }
    const s = step.state as HiloState;
    if (s.result === 'cashed') expect(step.payout).toBe(1200);
  });
});

describe('Rally 赔率与开奖', () => {
  it('每种玩法的期望 ≤ 返奖率', () => {
    const rng = seededRng(7);
    for (let n = 0; n < 50; n++) {
      const st = rallyRules.create({}, cfgR, rng).state as RallyState;
      expect(st.weights.reduce((a, b) => a + b, 0)).toBe(1000);
      const pr = rallyProbabilities(st.weights);
      const od = rallyOdds(st.weights, cfgR.rtpBps);
      const rtp = cfgR.rtpBps / 10000;
      for (let i = 0; i < RALLY_RUNNERS; i++) {
        expect(pr.win[i]! * (od.win[i]! / 100)).toBeLessThanOrEqual(rtp + 1e-9);
        // place 在大热门时可能被 ×1.01 下限托底；只要 < 1 就没有正期望
        expect(pr.place[i]! * (od.place[i]! / 100)).toBeLessThan(1);
        for (let j = 0; j < RALLY_RUNNERS; j++)
          if (i !== j)
            expect(pr.exacta[i]![j]! * (od.exacta[i]![j]! / 100)).toBeLessThanOrEqual(rtp + 1e-9);
      }
      const placeSum = pr.place.reduce((a, b) => a + b, 0);
      expect(placeSum).toBeCloseTo(2, 9);
    }
  });

  it('名次按权重抽：大量模拟的夺冠频率接近理论概率', () => {
    const rng = seededRng(11);
    const w = [400, 300, 200, 100];
    const wins = [0, 0, 0, 0];
    const N = 100_000;
    for (let i = 0; i < N; i++) {
      const o = drawOrder(w, rng);
      expect(new Set(o).size).toBe(4);
      wins[o[0]!]!++;
    }
    w.forEach((x, i) => expect(wins[i]! / N).toBeCloseTo(x / 1000, 2));
  });

  it('模拟 5 万场随机下注，返奖率 < 100%', () => {
    const rng = seededRng(5);
    let staked = 0;
    let paid = 0;
    for (let n = 0; n < 50_000; n++) {
      const st = rallyRules.create({}, cfgR, rng).state as RallyState;
      const a = rng.int(4);
      const b = (a + 1 + rng.int(3)) % 4;
      const kinds = ['win', 'place', 'exacta'] as const;
      const kind = kinds[rng.int(3)]!;
      const step = rallyRules.act(
        st,
        { type: 'bet', bets: [{ kind, a, b: kind === 'exacta' ? b : undefined, stake: 1000 }] },
        cfgR,
        rng,
      );
      staked += step.debit;
      paid += step.payout;
    }
    expect(paid / staked).toBeLessThan(1);
    expect(paid / staked).toBeGreaterThan(0.85);
  });

  it('校验：重复注、超额、同一辆车的 exacta、比赛结束后再下注都被拒绝', () => {
    const rng = seededRng(9);
    const st = rallyRules.create({}, cfgR, rng).state as RallyState;
    const bet = (bets: unknown) => () => rallyRules.act(st, { type: 'bet', bets }, cfgR, rng);
    expect(bet([])).toThrow();
    expect(
      bet([
        { kind: 'win', a: 0, stake: 500 },
        { kind: 'win', a: 0, stake: 500 },
      ]),
    ).toThrow();
    expect(bet([{ kind: 'win', a: 4, stake: 500 }])).toThrow();
    expect(bet([{ kind: 'exacta', a: 1, b: 1, stake: 500 }])).toThrow();
    expect(
      bet([
        { kind: 'win', a: 0, stake: 20_000 },
        { kind: 'win', a: 1, stake: 500 },
      ]),
    ).toThrow();
    const done = rallyRules.act(
      st,
      { type: 'bet', bets: [{ kind: 'win', a: 0, stake: 500 }] },
      cfgR,
      rng,
    );
    expect(done.done).toBe(true);
    expect(() =>
      rallyRules.act(
        done.state as RallyState,
        { type: 'bet', bets: [{ kind: 'win', a: 0, stake: 500 }] },
        cfgR,
        rng,
      ),
    ).toThrow();
  });
});

describe('配置', () => {
  it('返奖率不能超过 99%，未知字段报错', () => {
    expect(() => mergeConfig(cfgH, { rtpBps: 10000 })).toThrow();
    expect(() => mergeConfig(cfgH, { foo: 1 })).toThrow();
    expect(mergeConfig(cfgH, { maxStake: 1000 }).stakes).toEqual([500, 1000]);
  });

  it('cryptoRng 范围正确', () => {
    const r = cryptoRng();
    for (let i = 0; i < 1000; i++) {
      const x = r.int(13);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(13);
      const f = r.float();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
    }
  });
});

describe('本地对局引擎', () => {
  it('扣押注、派奖、幂等', async () => {
    let bal = 10_000;
    const lr = new LocalRounds({
      getBalance: () => bal,
      addBalance: (d) => (bal += d),
    });
    const a = await lr.handle({
      op: 'start',
      gameId: 'hilo',
      clientRoundId: 'c-12345678',
      params: { stake: 1000 },
    });
    expect(bal).toBe(9000);
    const again = await lr.handle({
      op: 'start',
      gameId: 'hilo',
      clientRoundId: 'c-12345678',
      params: { stake: 1000 },
    });
    expect(again.op === 'start' && again.round.roundId).toBe(a.op === 'start' && a.round.roundId);
    expect(bal).toBe(9000);
  });
});
