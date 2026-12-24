import { accessSettings } from '../src/access';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup();
});
afterAll(() => t.dispose());

let n = 0;
const rid = () => `cr-${Date.now()}-${n++}-abcdef`;

async function invariant() {
  const u = await t.db
    .prepare('SELECT COALESCE(SUM(balance),0) AS b FROM users')
    .first<{ b: number }>();
  const l = await t.db
    .prepare('SELECT COALESCE(SUM(amount),0) AS a FROM ledger')
    .first<{ a: number }>();
  expect(u!.b).toBe(l!.a);
}

const start = (
  token: string,
  gameId: string,
  params: unknown,
  clientRoundId = rid(),
  env?: object,
) => t.call('POST', '/rounds/start', { token, body: { gameId, clientRoundId, params }, env });
const act = (
  token: string,
  round: { roundId: string; seq: number; gameId: string },
  action: unknown,
  actionId = rid(),
  env?: object,
) =>
  t.call('POST', '/rounds/act', {
    token,
    body: { gameId: round.gameId, roundId: round.roundId, seq: round.seq, actionId, action },
    env,
  });

describe('Hi-Lo', () => {
  it('开局扣押注；重复的 clientRoundId 不重复扣；有未结束的局时开新局返回原局', async () => {
    const g = await t.fundedGuest(100_000);
    const id = rid();
    const a = await start(g.token, 'hilo', { stake: 1000 }, id);
    expect(a.status).toBe(200);
    expect(a.json.round).toMatchObject({ status: 'open', stake: 1000, balance: 99_000, seq: 0 });
    expect(a.json.round.state.card).toBeGreaterThanOrEqual(1);
    const b = await start(g.token, 'hilo', { stake: 1000 }, id);
    expect(b.json.round.roundId).toBe(a.json.round.roundId);
    const c = await start(g.token, 'hilo', { stake: 5000 });
    expect(c.json.round).toMatchObject({
      roundId: a.json.round.roundId,
      resumed: true,
      balance: 99_000,
    });
    const cur = await t.call('GET', '/rounds/current?gameId=hilo', { token: g.token });
    expect(cur.json.round.roundId).toBe(a.json.round.roundId);
    await invariant();
  });

  it('一直猜到结束：派奖进余额，流水有 bet 和 win，余额 = 流水之和', async () => {
    const g = await t.fundedGuest(100_000);
    let r = (await start(g.token, 'hilo', { stake: 2000 })).json.round;
    for (let i = 0; i < 60 && r.status === 'open'; i++) {
      const s = r.state;
      const action =
        s.canCashOut && s.streak >= 2
          ? { type: 'cashout' }
          : { type: 'guess', guess: s.card <= 7 ? 'hi' : 'lo' };
      const res = await act(g.token, r, action);
      expect(res.status).toBe(200);
      r = res.json.round;
    }
    expect(r.status).toBe('settled');
    const w = await t.call('GET', '/wallet', { token: g.token });
    expect(w.json.balance).toBe(100_000 - 2000 + r.payout);
    const led = await t.call('GET', '/wallet/ledger', { token: g.token });
    const types = led.json.items.map((x: { type: string }) => x.type);
    expect(types).toContain('bet');
    if (r.payout > 0) expect(types).toContain('win');
    await invariant();
  });

  it('同一个 actionId 重试不会再走一步；过期的 seq 是 ROUND_CONFLICT', async () => {
    const g = await t.fundedGuest(100_000);
    const r0 = (await start(g.token, 'hilo', { stake: 1000 })).json.round;
    const aid = rid();
    const a = await act(g.token, r0, { type: 'skip' }, aid);
    const b = await act(g.token, r0, { type: 'skip' }, aid);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(b.json.round.seq).toBe(1);
    expect(b.json.round.state.card).toBe(a.json.round.state.card);
    const stale = await act(g.token, r0, { type: 'guess', guess: 'hi' });
    expect(stale.status).toBe(409);
    expect(stale.json.error).toBe('ROUND_CONFLICT');
  });

  it('并发的同一步只成功一次', async () => {
    const g = await t.fundedGuest(100_000);
    const r0 = (await start(g.token, 'hilo', { stake: 1000 })).json.round;
    const guess = r0.state.card <= 7 ? 'hi' : 'lo';
    const res = await Promise.all(
      Array.from({ length: 6 }, () => act(g.token, r0, { type: 'guess', guess })),
    );
    expect(res.filter((x) => x.status === 200)).toHaveLength(1);
    const { results } = await t.db
      .prepare('SELECT * FROM round_actions WHERE round_id = ?')
      .bind(r0.roundId)
      .all();
    expect(results).toHaveLength(1);
    await invariant();
  });

  it('非法押注/操作是 400；余额不足是 INSUFFICIENT 且不建局', async () => {
    const g = await t.fundedGuest(100_000);
    expect((await start(g.token, 'hilo', { stake: 10 })).status).toBe(400);
    expect((await start(g.token, 'hilo', { stake: '1000' })).status).toBe(400);
    const r0 = (await start(g.token, 'hilo', { stake: 1000 })).json.round;
    expect((await act(g.token, r0, { type: 'cashout' })).status).toBe(400);
    expect((await act(g.token, r0, { type: 'nope' })).status).toBe(400);

    const poor = await t.fundedGuest(300);
    const p = await start(poor.token, 'hilo', { stake: 500 });
    expect(p.status).toBe(402);
    expect(p.json.error).toBe('INSUFFICIENT');
    const cur = await t.call('GET', '/rounds/current?gameId=hilo', { token: poor.token });
    expect(cur.json.round).toBeNull();
  });

  it('别人的局不能操作；不是竞猜游戏是 404', async () => {
    const a = await t.fundedGuest(10_000);
    const b = await t.fundedGuest(10_000);
    const r0 = (await start(a.token, 'hilo', { stake: 1000 })).json.round;
    expect((await act(b.token, r0, { type: 'skip' })).status).toBe(404);
    expect((await start(a.token, 'runner', {})).status).toBe(404);
  });
});

describe('Mithai Box 和 Gulal Drop', () => {
  it('翻格子：辣椒位置不下发，翻到结束后公开；收手派奖进余额', async () => {
    const g = await t.fundedGuest(100_000);
    let r = (await start(g.token, 'mines', { stake: 1000, count: 3 })).json.round;
    expect(r).toMatchObject({ status: 'open', stake: 1000, balance: 99_000 });
    expect(r.state.mines).toBeNull();
    const row = await t.db
      .prepare('SELECT state FROM rounds WHERE id = ?')
      .bind(r.roundId)
      .first<{ state: string }>();
    const mines: number[] = JSON.parse(row!.state).mines;
    expect(mines).toHaveLength(3);
    const safe = [...Array(25).keys()].filter((c) => !mines.includes(c));
    r = (await act(g.token, r, { type: 'pick', cell: safe[0] })).json.round;
    expect(r.state.pot).toBeGreaterThan(1000);
    expect(r.state.mines).toBeNull();
    const pot = r.state.pot;
    r = (await act(g.token, r, { type: 'cashout' })).json.round;
    expect(r).toMatchObject({ status: 'settled', payout: pot, balance: 99_000 + pot });
    expect(r.state.mines).toEqual(mines);

    let r2 = (await start(g.token, 'mines', { stake: 500, count: 12 })).json.round;
    const row2 = await t.db
      .prepare('SELECT state FROM rounds WHERE id = ?')
      .bind(r2.roundId)
      .first<{ state: string }>();
    r2 = (await act(g.token, r2, { type: 'pick', cell: JSON.parse(row2!.state).mines[0] })).json
      .round;
    expect(r2).toMatchObject({ status: 'settled', payout: 0 });
    await invariant();
  });

  it('弹珠：一次请求结算多颗球，重复请求不重复扣', async () => {
    const g = await t.fundedGuest(100_000);
    const id = rid();
    const a = await start(g.token, 'drop', { stake: 1000, risk: 'mid', balls: 3 }, id);
    expect(a.status).toBe(200);
    const r = a.json.round;
    expect(r.status).toBe('settled');
    expect(r.stake).toBe(3000);
    expect(r.state.balls).toHaveLength(3);
    expect(r.balance).toBe(100_000 - 3000 + r.payout);
    const b = await start(g.token, 'drop', { stake: 1000, risk: 'mid', balls: 3 }, id);
    expect(b.json.round.roundId).toBe(r.roundId);
    expect(b.json.round.balance).toBe(r.balance);
    expect((await start(g.token, 'drop', { stake: 1000, risk: 'mid', balls: 9 })).status).toBe(400);
    const cur = await t.call('GET', '/rounds/current?gameId=drop', { token: g.token });
    expect(cur.json.round).toBeNull();
    await invariant();
  });
});

describe('Max 版', () => {
  it('-max 是独立的竞猜游戏：押注翻倍，基础版的押注额在 Max 版不收；后台单独可关', async () => {
    const g = await t.fundedGuest(100_000);
    const cfg = await t.call('GET', '/rounds/config?gameId=hilo-max', { token: g.token });
    expect(cfg.status).toBe(200);
    expect(cfg.json.info).toMatchObject({ gameId: 'hilo-max', minStake: 1000, maxStake: 40_000 });
    expect((await start(g.token, 'hilo-max', { stake: 500 })).status).toBe(400);
    const r = (await start(g.token, 'hilo-max', { stake: 2000 })).json.round;
    expect(r).toMatchObject({ gameId: 'hilo-max', stake: 2000, balance: 98_000 });
    // 基础版不受影响，也没有未结束的对局
    const cur = await t.call('GET', '/rounds/current?gameId=hilo', { token: g.token });
    expect(cur.json.round).toBeNull();
    const d = (await start(g.token, 'drop-max', { stake: 400, risk: 'low', balls: 1 })).json.round;
    expect(d).toMatchObject({ gameId: 'drop-max', status: 'settled', stake: 400 });
    await invariant();
  });
});

describe('Rally', () => {
  it('开局不扣钱；下注后当场出名次并结算；比赛结束后不能再下', async () => {
    const g = await t.fundedGuest(100_000);
    const r0 = (await start(g.token, 'rally', {})).json.round;
    expect(r0).toMatchObject({ status: 'open', stake: 0, balance: 100_000 });
    expect(r0.state.order).toBeNull();
    expect(r0.state.odds.win).toHaveLength(4);
    const res = await act(g.token, r0, {
      type: 'bet',
      bets: [
        { kind: 'win', a: 0, stake: 1000 },
        { kind: 'place', a: 1, stake: 1000 },
        { kind: 'exacta', a: 2, b: 3, stake: 500 },
      ],
    });
    expect(res.status).toBe(200);
    const r1 = res.json.round;
    expect(r1.status).toBe('settled');
    expect(r1.stake).toBe(2500);
    expect(r1.state.order).toHaveLength(4);
    const expected = r1.state.bets.reduce((a: number, b: { payout: number }) => a + b.payout, 0);
    expect(r1.payout).toBe(expected);
    expect(r1.balance).toBe(100_000 - 2500 + expected);
    expect(
      (await act(g.token, r1, { type: 'bet', bets: [{ kind: 'win', a: 0, stake: 500 }] })).status,
    ).toBe(409);
    await invariant();
  });
});

describe('上限和开关', () => {
  it('每日净亏损上限：把押注算作可能全输，超了就是 DAILY_LIMIT', async () => {
    const env = { LIMITS_JSON: JSON.stringify({ wagerDailyLossCap: 1500 }) };
    const g = await t.fundedGuest(100_000);
    const r0 = (await start(g.token, 'rally', {}, rid(), env)).json.round;
    const ok = await act(
      g.token,
      r0,
      { type: 'bet', bets: [{ kind: 'win', a: 0, stake: 1000 }] },
      rid(),
      env,
    );
    expect(ok.status).toBe(200);
    const lost = 1000 - ok.json.round.payout;
    const r1 = (await start(g.token, 'rally', {}, rid(), env)).json.round;
    const res = await act(
      g.token,
      r1,
      { type: 'bet', bets: [{ kind: 'win', a: 0, stake: 1000 }] },
      rid(),
      env,
    );
    if (lost + 1000 > 1500) {
      expect(res.status).toBe(429);
      expect(res.json.error).toBe('DAILY_LIMIT');
    } else expect(res.status).toBe(200);
    const info = await t.call('GET', '/rounds/config?gameId=rally', { token: g.token, env });
    expect(info.json.info).toMatchObject({
      dailyLossCap: 1500,
      cashOut: false,
      transferable: false,
      minAge: 18,
    });
    await invariant();
  });

  it('总开关关掉后不能开新局；后台可改单个游戏参数，返奖率不能超过 99%', async () => {
    const g = await t.fundedGuest(100_000);
    const off = { LIMITS_JSON: JSON.stringify({ wagerEnabled: 0 }) };
    const r = await start(g.token, 'hilo', { stake: 1000 }, rid(), off);
    expect(r.status).toBe(403);
    expect(r.json.error).toBe('WAGER_DISABLED');

    expect(
      (await t.call('PUT', '/admin/wager-games/hilo', { token: ADMIN, body: { rtpBps: 10000 } }))
        .status,
    ).toBe(400);
    expect(
      (await t.call('PUT', '/admin/wager-games/hilo', { token: g.token, body: { maxStake: 1000 } }))
        .status,
    ).toBe(401);
    const put = await t.call('PUT', '/admin/wager-games/hilo', {
      token: ADMIN,
      body: { maxStake: 1000, enabled: true },
    });
    expect(put.status).toBe(200);
    expect(put.json.config.stakes).toEqual([500, 1000]);
    // 幸运加倍表可调：非法的被拒绝，设成空表则关掉加倍
    expect(
      (
        await t.call('PUT', '/admin/wager-games/hilo', {
          token: ADMIN,
          body: { lucky: [[1, 100]] },
        })
      ).status,
    ).toBe(400);
    const plain = await t.call('PUT', '/admin/wager-games/hilo', {
      token: ADMIN,
      body: { maxStake: 1000, lucky: [] },
    });
    expect(plain.json.config.lucky).toEqual([]);
    const cfg = await t.call('GET', '/rounds/config?gameId=hilo', { token: g.token });
    expect(cfg.json.info.lucky).toEqual([]);
    expect((await start(g.token, 'hilo', { stake: 2000 })).status).toBe(400);
    await t.call('PUT', '/admin/wager-games/hilo', { token: ADMIN, body: { enabled: false } });
    expect((await start(g.token, 'hilo', { stake: 500 })).json.error).toBe('WAGER_DISABLED');
    await t.call('PUT', '/admin/wager-games/hilo', { token: ADMIN, body: {} });
  });

  it('迁移后 ledger 仍然只能追加', async () => {
    await expect(t.db.prepare('DELETE FROM ledger').run()).rejects.toThrow();
  });
});

describe('充值的 Sun 不能押注', () => {
  /** 模拟一笔充值（支付模块会写 type='purchase' 的流水） */
  async function purchase(userId: string, amount: number) {
    await t.db.batch([
      t.db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?').bind(amount, userId),
      t.db
        .prepare(
          `INSERT INTO ledger (user_id, type, amount, balance_after, ref, created_at)
           SELECT id, 'purchase', ?, balance, ?, ? FROM users WHERE id = ?`,
        )
        .bind(amount, `p-${Math.random()}`, Date.now(), userId),
    ]);
  }

  const FREE = { LIMITS_JSON: JSON.stringify({ wagerFreeSunOnly: 1 }) };
  it('只有充值余额时押注被拒（WAGER_FUNDS）；Key 兑换的可以；道具先花充值的', async () => {
    const g = await t.guest();
    await purchase(g.userId, 2000);
    const r = await start(g.token, 'hilo', { stake: 1000 }, rid(), FREE);
    expect(r.status).toBe(402);
    expect(r.json.error).toBe('WAGER_FUNDS');
    const info = await t.call('GET', '/rounds/config?gameId=hilo', { token: g.token, env: FREE });
    expect(info.json.info).toMatchObject({ wagerable: 0, freeSunOnly: true });

    // 买道具（hint 2000）花掉充值 Sun 之后，再兑换 Key：Key 的 Sun 可以押注
    const spend = await t.call('POST', '/spend', {
      token: g.token,
      body: { gameId: 'match3', item: 'hint', clientOrderId: `ord-${Date.now()}-x` },
    });
    expect(spend.status).toBe(200);
    const { keys } = await t.mintKeys(1, 3000);
    await t.call('POST', '/keys/redeem', { token: g.token, body: { code: keys[0] } });
    const ok = await start(g.token, 'hilo', { stake: 1000 }, rid(), FREE);
    expect(ok.status).toBe(200);
    await invariant();
  });

  it('默认关闭：充值 Sun 也能押注', async () => {
    const g = await t.guest();
    await purchase(g.userId, 5000);
    expect((await start(g.token, 'hilo', { stake: 1000 })).status).toBe(200);
  });
});

describe('按地区屏蔽', () => {
  it('默认不屏蔽；配置 IN 后印度 IP 不能开局/加注，但能收尾已有的局', async () => {
    const g = await t.fundedGuest(100_000);
    const r0 = (
      await t.call('POST', '/rounds/start', {
        token: g.token,
        body: { gameId: 'hilo', clientRoundId: rid(), params: { stake: 1000 } },
        country: 'IN',
      })
    ).json.round;
    expect(r0.status).toBe('open');

    const env = { WAGER_BLOCKED_COUNTRIES: 'IN, pk' };
    const blocked = await t.call('POST', '/rounds/start', {
      token: g.token,
      body: { gameId: 'rally', clientRoundId: rid(), params: {} },
      env,
      country: 'IN',
    });
    expect(blocked.status).toBe(451);
    expect(blocked.json.error).toBe('WAGER_REGION');
    const info = await t.call('GET', '/rounds/config?gameId=rally', {
      token: g.token,
      env,
      country: 'IN',
    });
    expect(info.json.info.regionBlocked).toBe(true);
    const other = await t.call('GET', '/rounds/config?gameId=rally', {
      token: g.token,
      env,
      country: 'US',
    });
    expect(other.json.info.regionBlocked).toBe(false);
    // 已开的 Hi-Lo 局：不加注的操作（换风筝）可以继续
    const sk = await t.call('POST', '/rounds/act', {
      token: g.token,
      body: {
        gameId: 'hilo',
        roundId: r0.roundId,
        seq: 0,
        actionId: rid(),
        action: { type: 'skip' },
      },
      env,
      country: 'IN',
    });
    expect(sk.status).toBe(200);
  });
});

/** 包一层 D1，数一共往数据库跑了几趟（一次 batch 算一趟）。 */
function countingDb(db: D1Database) {
  const real = new WeakMap<object, D1PreparedStatement>();
  let trips = 0;
  const wrap = (st: D1PreparedStatement): D1PreparedStatement => {
    const w = {
      bind: (...a: unknown[]) => wrap(st.bind(...a)),
      first: (...a: unknown[]) => (trips++, (st.first as (...x: unknown[]) => unknown)(...a)),
      run: () => (trips++, st.run()),
      all: () => (trips++, st.all()),
      raw: (...a: unknown[]) => (trips++, (st.raw as (...x: unknown[]) => unknown)(...a)),
    } as unknown as D1PreparedStatement;
    real.set(w, st);
    return w;
  };
  const proxy = {
    prepare: (sql: string) => wrap(db.prepare(sql)),
    batch: (list: D1PreparedStatement[]) => (trips++, db.batch(list.map((s) => real.get(s) ?? s))),
  } as unknown as D1Database;
  return { db: proxy, trips: () => trips, reset: () => (trips = 0) };
}

describe('走一步要跑几趟数据库', () => {
  it('Hi-Lo 猜一次：登录校验 1 趟（两条同时发）+ 限频 + 读 + 写，一共不超过 5 趟', async () => {
    const g = await t.fundedGuest(50_000);
    const r0 = (await start(g.token, 'hilo', { stake: 1000 })).json.round;
    const c = countingDb(t.db);
    // 地区限制的设置在内存里记 30 秒（access.ts），平时不占一趟：先读一次再开始数
    await accessSettings(c.db, Date.now());
    c.reset();
    // 牌面是最大点时猜不了「大」（会返回 400）：按牌面选一个一定能猜的方向，避免测试偶发失败
    const guess = r0.state.card <= 7 ? 'hi' : 'lo';
    const res = await act(g.token, r0, { type: 'guess', guess }, rid(), { DB: c.db });
    expect(res.status).toBe(200);
    expect(res.json.round.seq).toBe(1);
    // 以前是 9 趟，一条接一条
    expect(c.trips()).toBeLessThanOrEqual(5);
    await invariant();
  });
});
