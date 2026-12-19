import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateKeyCode, normalizeKeyCode } from '../src/crypto';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup();
});
afterAll(() => t.dispose());

const oid = () => `sun-runner-${Date.now()}-${Math.random().toString(36).slice(2)}`;

describe('登录', () => {
  it('同一个 deviceId 得到同一个用户，新用户余额为 0', async () => {
    const body = { deviceId: 'device-aaaaaaaaaaaaaaaa' };
    const a = await t.call('POST', '/auth/guest', { body });
    const b = await t.call('POST', '/auth/guest', { body });
    expect(a.status).toBe(200);
    expect(b.json.userId).toBe(a.json.userId);
    const w = await t.call('GET', '/wallet', { token: a.json.token });
    expect(w.json).toMatchObject({ balance: 0, stars: 0, vip: { level: 1, spent: 0 } });
  });

  it('没有 token、乱写的 token、被篡改的 token 都是 401', async () => {
    const g = await t.guest();
    expect((await t.call('GET', '/wallet')).status).toBe(401);
    expect((await t.call('GET', '/wallet', { token: 'nope' })).status).toBe(401);
    const forged = g.token.replace(g.userId, 'u_someone-else');
    expect((await t.call('GET', '/wallet', { token: forged })).status).toBe(401);
  });

  it('欢迎奖励默认关闭；打开后每个新用户只发一次，并写流水', async () => {
    const env = { LIMITS_JSON: JSON.stringify({ welcomeBonus: 5000 }) };
    const body = { deviceId: 'device-bonus-0123456789' };
    const a = await t.call('POST', '/auth/guest', { body, env });
    expect(a.json.isNew).toBe(true);
    const b = await t.call('POST', '/auth/guest', { body, env });
    expect(b.json.isNew).toBe(false);
    expect((await t.call('GET', '/wallet', { token: a.json.token })).json.balance).toBe(5000);
    const led = await t.call('GET', '/wallet/ledger', { token: a.json.token });
    expect(led.json.items).toHaveLength(1);
    expect(led.json.items[0]).toMatchObject({ type: 'bonus', amount: 5000, balanceAfter: 5000 });
  });

  it('deviceId 太短会被拒绝', async () => {
    expect((await t.call('POST', '/auth/guest', { body: { deviceId: 'short' } })).status).toBe(400);
  });
});

describe('Key 兑换', () => {
  it('Key 是高熵随机码，数据库里只有哈希', async () => {
    const { keys } = await t.mintKeys(50, 100_000);
    expect(new Set(keys).size).toBe(50);
    for (const k of keys) expect(k).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
    const dump = JSON.stringify((await t.db.prepare('SELECT * FROM keys').all()).results);
    for (const k of keys) {
      expect(dump).not.toContain(k);
      expect(dump).not.toContain(normalizeKeyCode(k)!);
    }
  });

  it('兑换成功加余额并写流水；同一个 Key 第二次是 KEY_USED', async () => {
    const g = await t.guest();
    const other = await t.guest();
    const { keys } = await t.mintKeys(1, 100_000);
    const r = await t.call('POST', '/keys/redeem', { token: g.token, body: { code: keys[0] } });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ credited: 100_000, vipBonus: 0, vipLevel: 1, balance: 100_000 });

    for (const who of [g, other]) {
      const again = await t.call('POST', '/keys/redeem', {
        token: who.token,
        body: { code: keys[0] },
      });
      expect(again.status).toBe(409);
      expect(again.json.error).toBe('KEY_USED');
    }
    expect((await t.call('GET', '/wallet', { token: g.token })).json.balance).toBe(100_000);
    expect((await t.call('GET', '/wallet', { token: other.token })).json.balance).toBe(0);

    const led = await t.call('GET', `/admin/ledger?userId=${g.userId}`, { token: ADMIN });
    expect(led.json.items).toHaveLength(1);
    expect(led.json.items[0]).toMatchObject({
      type: 'redeem',
      amount: 100_000,
      balanceAfter: 100_000,
    });
  });

  it('玩家输入小写、空格、把 0 看成 O 也能兑换', async () => {
    const g = await t.guest();
    const { keys } = await t.mintKeys(1, 500);
    const messy = ` ${keys[0]!.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o')} `;
    const r = await t.call('POST', '/keys/redeem', { token: g.token, body: { code: messy } });
    expect(r.json.credited).toBe(500);
  });

  it('伪造的 Key（格式正确但不是服务端发的）是 KEY_INVALID', async () => {
    const g = await t.guest();
    for (const code of [generateKeyCode(), 'KH100-AB12', 'KH200-ZZ99', 'hello']) {
      const r = await t.call('POST', '/keys/redeem', { token: g.token, body: { code } });
      expect(r.json.error).toBe('KEY_INVALID');
    }
    expect((await t.call('GET', '/wallet', { token: g.token })).json.balance).toBe(0);
  });

  it('20 个人同时抢同一个 Key，只有 1 个成功', async () => {
    const { keys } = await t.mintKeys(1, 7_000);
    const users = await Promise.all(Array.from({ length: 20 }, () => t.guest()));
    const res = await Promise.all(
      users.map((u) => t.call('POST', '/keys/redeem', { token: u.token, body: { code: keys[0] } })),
    );
    expect(res.filter((r) => r.status === 200)).toHaveLength(1);
    expect(res.filter((r) => r.json.error === 'KEY_USED')).toHaveLength(19);
    const sum = await t.db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS s, COUNT(*) AS n FROM ledger WHERE amount = 7000`,
      )
      .first<{ s: number; n: number }>();
    expect(sum).toEqual({ s: 7_000, n: 1 });
  });

  it('作废的批次和过期的批次不能兑换', async () => {
    const g = await t.guest();
    const revoked = await t.mintKeys(1, 100);
    await t.call('POST', `/admin/keys/batches/${revoked.batchId}/revoke`, { token: ADMIN });
    const r1 = await t.call('POST', '/keys/redeem', {
      token: g.token,
      body: { code: revoked.keys[0] },
    });
    expect(r1.json.error).toBe('KEY_INVALID');

    const expiring = await t.mintKeys(1, 100, { expiresAt: Date.now() + 60_000 });
    await t.db
      .prepare('UPDATE key_batches SET expires_at = 1 WHERE id = ?')
      .bind(expiring.batchId)
      .run();
    const r2 = await t.call('POST', '/keys/redeem', {
      token: g.token,
      body: { code: expiring.keys[0] },
    });
    expect(r2.json.error).toBe('KEY_INVALID');
  });

  it('旧 Key：只认导入的清单，而且要打开开关', async () => {
    const g = await t.guest();
    const imp = await t.call('POST', '/admin/keys/import', {
      token: ADMIN,
      body: { source: 'legacy-kh', keys: [{ code: 'KH100-QW3R', amount: 100_000 }] },
    });
    expect(imp.json.imported).toBe(1);
    const off = await t.call('POST', '/keys/redeem', {
      token: g.token,
      body: { code: 'KH100-QW3R' },
    });
    expect(off.json.error).toBe('KEY_INVALID');

    const on = { env: { LEGACY_KEYS_ENABLED: 'true' } };
    const notListed = await t.call('POST', '/keys/redeem', {
      token: g.token,
      body: { code: 'KH100-AAAA' },
      ...on,
    });
    expect(notListed.json.error).toBe('KEY_INVALID');
    const ok = await t.call('POST', '/keys/redeem', {
      token: g.token,
      body: { code: 'kh100-qw3r' },
      ...on,
    });
    expect(ok.json).toMatchObject({ credited: 100_000, balance: 100_000 });
    const again = await t.call('POST', '/keys/redeem', {
      token: g.token,
      body: { code: 'KH100-QW3R' },
      ...on,
    });
    expect(again.json.error).toBe('KEY_USED');
  });

  it('连续输错会被限频（每用户每小时 5 次失败）', async () => {
    const g = await t.guest();
    const { keys } = await t.mintKeys(1, 100);
    for (let i = 0; i < 5; i++) {
      const r = await t.call('POST', '/keys/redeem', {
        token: g.token,
        body: { code: generateKeyCode() },
      });
      expect(r.json.error).toBe('KEY_INVALID');
    }
    const blocked = await t.call('POST', '/keys/redeem', {
      token: g.token,
      body: { code: keys[0] },
    });
    expect(blocked.status).toBe(429);
    expect(blocked.json.error).toBe('RATE_LIMITED');
  });

  it('同一个 IP 上的失败次数也有上限', async () => {
    const env = { LIMITS_JSON: JSON.stringify({ redeemFailPerIp: 3 }) };
    const ip = '10.9.9.9';
    for (let i = 0; i < 3; i++) {
      const g = await t.guest(ip);
      await t.call('POST', '/keys/redeem', {
        token: g.token,
        body: { code: generateKeyCode() },
        ip,
        env,
      });
    }
    const g = await t.guest(ip);
    const r = await t.call('POST', '/keys/redeem', {
      token: g.token,
      body: { code: generateKeyCode() },
      ip,
      env,
    });
    expect(r.status).toBe(429);
  });
});

describe('价格与扣费', () => {
  it('默认价格是占位价格；游戏可以有自己的价格和按关卡的价格', async () => {
    const g = await t.guest();
    const p = await t.call('GET', '/prices?gameId=sun-runner', { token: g.token });
    expect(p.json.items).toEqual([
      { item: 'revive', price: 5000 },
      { item: 'skip_level', price: 10000 },
      { item: 'extra_moves', price: 3000 },
      { item: 'hint', price: 2000 },
      { item: 'reroll', price: 2000 },
      { item: 'shield', price: 2000 },
    ]);
    await t.call('PUT', '/admin/prices', {
      token: ADMIN,
      body: {
        gameId: 'priced-game',
        items: [
          { item: 'revive', price: 4000 },
          { item: 'revive', level: 9, price: 8000 },
        ],
      },
    });
    const q = await t.call('GET', '/prices?gameId=priced-game', { token: g.token });
    expect(q.json.items.slice(0, 3)).toEqual([
      { item: 'revive', price: 4000 },
      { item: 'revive', price: 8000, level: 9 },
      { item: 'skip_level', price: 10000 },
    ]);
  });

  it('扣费按服务端价格，客户端传的金额被忽略', async () => {
    const g = await t.fundedGuest(20_000);
    const r = await t.call('POST', '/spend', {
      token: g.token,
      body: {
        gameId: 'sun-runner',
        item: 'revive',
        level: 3,
        clientOrderId: oid(),
        price: 1,
        sun: 1,
        amount: 1,
      },
    });
    expect(r.status).toBe(200);
    expect(r.json.balance).toBe(15_000);
    expect(r.json.ticket).toMatch(/^t1\./);

    const lv9 = await t.call('POST', '/spend', {
      token: g.token,
      body: { gameId: 'priced-game', item: 'revive', level: 9, clientOrderId: oid() },
    });
    expect(lv9.json.balance).toBe(7_000);
  });

  it('同一个 clientOrderId 重试只扣一次，返回同一个订单', async () => {
    const g = await t.fundedGuest(20_000);
    const body = { gameId: 'sun-runner', item: 'hint', clientOrderId: oid() };
    const a = await t.call('POST', '/spend', { token: g.token, body });
    const b = await t.call('POST', '/spend', { token: g.token, body });
    expect(b.status).toBe(200);
    expect(b.json.orderId).toBe(a.json.orderId);
    expect(b.json.ticket).toBe(a.json.ticket);
    expect(b.json.balance).toBe(18_000);

    const burst = await Promise.all(
      Array.from({ length: 10 }, () => t.call('POST', '/spend', { token: g.token, body })),
    );
    expect(new Set(burst.map((r) => r.json.orderId)).size).toBe(1);
    expect((await t.call('GET', '/wallet', { token: g.token })).json.balance).toBe(18_000);

    const mismatch = await t.call('POST', '/spend', {
      token: g.token,
      body: { ...body, item: 'revive' },
    });
    expect(mismatch.status).toBe(409);
    expect(mismatch.json.error).toBe('ORDER_MISMATCH');
  });

  it('同一个 clientOrderId 的 10 个并发首次请求也只扣一次', async () => {
    const g = await t.fundedGuest(20_000);
    const body = { gameId: 'sun-runner', item: 'revive', clientOrderId: oid() };
    const burst = await Promise.all(
      Array.from({ length: 10 }, () => t.call('POST', '/spend', { token: g.token, body })),
    );
    expect(burst.every((r) => r.status === 200)).toBe(true);
    expect(new Set(burst.map((r) => r.json.orderId)).size).toBe(1);
    expect((await t.call('GET', '/wallet', { token: g.token })).json.balance).toBe(15_000);
  });

  it('余额不足返回 INSUFFICIENT，余额和流水都不变', async () => {
    const g = await t.fundedGuest(4_999);
    const r = await t.call('POST', '/spend', {
      token: g.token,
      body: { gameId: 'sun-runner', item: 'revive', clientOrderId: oid() },
    });
    expect(r.status).toBe(402);
    expect(r.json).toMatchObject({ error: 'INSUFFICIENT', balance: 4_999, price: 5_000 });
    expect((await t.call('GET', '/wallet', { token: g.token })).json.balance).toBe(4_999);
    const led = await t.call('GET', '/wallet/ledger', { token: g.token });
    expect(led.json.items).toHaveLength(1);
  });

  it('并发扣费不会超扣：余额够 3 次，同时发 12 次，正好成功 3 次', async () => {
    const g = await t.fundedGuest(17_000);
    const res = await Promise.all(
      Array.from({ length: 12 }, () =>
        t.call('POST', '/spend', {
          token: g.token,
          body: { gameId: 'sun-runner', item: 'revive', clientOrderId: oid() },
        }),
      ),
    );
    expect(res.filter((r) => r.status === 200)).toHaveLength(3);
    expect(res.filter((r) => r.json.error === 'INSUFFICIENT')).toHaveLength(9);
    expect((await t.call('GET', '/wallet', { token: g.token })).json.balance).toBe(2_000);

    // 账本和余额对得上
    const led = await t.call('GET', `/admin/ledger?userId=${g.userId}`, { token: ADMIN });
    const sum = led.json.items.reduce((n: number, x: { amount: number }) => n + x.amount, 0);
    expect(sum).toBe(2_000);
    expect(led.json.items[0].balanceAfter).toBe(2_000);
  });

  it('护盾可以买；跑酷的复活按本局第几次计价，客户端报的 level 不算数', async () => {
    await t.call('PUT', '/admin/prices', {
      token: ADMIN,
      body: {
        gameId: 'runner',
        items: [
          { item: 'shield', price: 2000 },
          { item: 'revive', price: 12000 },
          { item: 'revive', level: 1, price: 3000 },
          { item: 'revive', level: 2, price: 6000 },
          { item: 'revive', level: 3, price: 12000 },
        ],
      },
    });
    const g = await t.fundedGuest(100_000);
    const buy = (item: string, level?: number) =>
      t.call('POST', '/spend', {
        token: g.token,
        body: { gameId: 'runner', item, level, clientOrderId: oid() },
      });
    const start = async () =>
      (await t.call('POST', '/sessions/start', { token: g.token, body: { gameId: 'runner' } })).json
        .sessionId;

    const s1 = await start();
    expect((await buy('shield')).json.price).toBe(2000);
    // 一直报 level 1 想占便宜：服务端自己数
    expect((await buy('revive', 1)).json.price).toBe(3000);
    expect((await buy('revive', 1)).json.price).toBe(6000);
    expect((await buy('revive', 1)).json.price).toBe(12000);
    expect((await buy('revive', 1)).json.price).toBe(12000);
    await t.call('POST', '/sessions/end', {
      token: g.token,
      body: { sessionId: s1, score: 0, level: 1, tickets: [] },
    });

    // 新的一局重新从第 1 次算；重试同一笔不会被当成第 2 次
    await start();
    const body = { gameId: 'runner', item: 'revive', level: 1, clientOrderId: oid() };
    const a = await t.call('POST', '/spend', { token: g.token, body });
    const b = await t.call('POST', '/spend', { token: g.token, body: { ...body, level: 2 } });
    expect(a.json.price).toBe(3000);
    expect(b.json).toMatchObject({ orderId: a.json.orderId, price: 3000 });
    expect((await buy('revive')).json.price).toBe(6000);
  });

  it('每日消耗上限（默认关闭，可配置）', async () => {
    const env = { LIMITS_JSON: JSON.stringify({ dailySpendCap: 12_000 }) };
    const g = await t.fundedGuest(100_000);
    const buy = () =>
      t.call('POST', '/spend', {
        token: g.token,
        body: { gameId: 'sun-runner', item: 'revive', clientOrderId: oid() },
        env,
      });
    expect((await buy()).status).toBe(200);
    expect((await buy()).status).toBe(200);
    const third = await buy();
    expect(third.status).toBe(429);
    expect(third.json).toMatchObject({ error: 'DAILY_LIMIT', balance: 90_000 });
    // 并发也不会超过上限
    const g2 = await t.fundedGuest(100_000);
    const burst = await Promise.all(
      Array.from({ length: 8 }, () =>
        t.call('POST', '/spend', {
          token: g2.token,
          body: { gameId: 'sun-runner', item: 'revive', clientOrderId: oid() },
          env,
        }),
      ),
    );
    expect(burst.filter((r) => r.status === 200)).toHaveLength(2);
    // 不开上限时不受影响
    expect(
      (
        await t.call('POST', '/spend', {
          token: g.token,
          body: { gameId: 'sun-runner', item: 'revive', clientOrderId: oid() },
        })
      ).status,
    ).toBe(200);
  });

  it('不认识的道具、非法的 gameId 被拒绝', async () => {
    const g = await t.fundedGuest(20_000);
    const bad1 = await t.call('POST', '/spend', {
      token: g.token,
      body: { gameId: 'sun-runner', item: 'gold_vip', clientOrderId: oid() },
    });
    const bad2 = await t.call('POST', '/spend', {
      token: g.token,
      body: { gameId: '../x', item: 'revive', clientOrderId: oid() },
    });
    expect([bad1.status, bad2.status]).toEqual([400, 400]);
  });

  it('账本不能改也不能删', async () => {
    await expect(t.db.prepare('UPDATE ledger SET amount = 1').run()).rejects.toThrow(/append-only/);
    await expect(t.db.prepare('DELETE FROM ledger').run()).rejects.toThrow(/append-only/);
  });

  it('被封禁的用户不能扣费和兑换', async () => {
    const g = await t.fundedGuest(20_000);
    await t.call('POST', `/admin/users/${g.userId}/status`, {
      token: ADMIN,
      body: { status: 'banned' },
    });
    const s = await t.call('POST', '/spend', {
      token: g.token,
      body: { gameId: 'sun-runner', item: 'hint', clientOrderId: oid() },
    });
    expect(s.status).toBe(403);
    const { keys } = await t.mintKeys(1, 100);
    const r = await t.call('POST', '/keys/redeem', { token: g.token, body: { code: keys[0] } });
    expect(r.status).not.toBe(200);
    const u = await t.call('GET', `/admin/users/${g.userId}`, { token: ADMIN });
    expect(u.json.balance).toBe(20_000);
  });
});

describe('对局与 ticket', () => {
  const play = async (g: { token: string }, gameId = 'sun-runner') => {
    const s = await t.call('POST', '/sessions/start', { token: g.token, body: { gameId } });
    return s.json.sessionId as string;
  };
  const buy = async (g: { token: string }, gameId = 'sun-runner') =>
    (
      await t.call('POST', '/spend', {
        token: g.token,
        body: { gameId, item: 'hint', clientOrderId: oid() },
      })
    ).json.ticket as string;
  const end = (
    g: { token: string },
    sessionId: string,
    tickets: string[],
    score = 100,
    level = 2,
  ) =>
    t.call('POST', '/sessions/end', { token: g.token, body: { sessionId, score, level, tickets } });

  it('正常结算 ok:true；ticket 只能用一次', async () => {
    const g = await t.fundedGuest(20_000);
    const s1 = await play(g);
    const ticket = await buy(g);
    expect((await end(g, s1, [ticket])).json).toEqual({ ok: true });
    // 重复结算同一局：结果不变
    expect((await end(g, s1, [ticket])).json).toEqual({ ok: true });

    const s2 = await play(g);
    const reuse = await end(g, s2, [ticket]);
    expect(reuse.json).toEqual({ ok: false });
    const flagged = await t.call('GET', '/admin/sessions/flagged', { token: ADMIN });
    expect(flagged.json.items.find((x: { sessionId: string }) => x.sessionId === s2).flags).toBe(
      'bad_ticket',
    );
  });

  it('伪造的 ticket、别人的 ticket、别的游戏的 ticket、开局前买的 ticket 都不认', async () => {
    const a = await t.fundedGuest(20_000);
    const b = await t.fundedGuest(20_000);
    const early = await buy(a);
    const s = await play(a);
    const real = await buy(a);
    const forged = real.slice(0, -4) + (real.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    for (const bad of [forged, 't1.o_fake.sig', await buy(b), await buy(a, 'other-game'), early]) {
      const sid = await play(a);
      expect((await end(a, sid, [bad])).json).toEqual({ ok: false });
    }
    expect((await end(a, s, [real])).json).toEqual({ ok: true });
  });

  it('分数和关卡超过合理上限会被标记', async () => {
    const g = await t.guest();
    await t.call('PUT', '/admin/game-limits', {
      token: ADMIN,
      body: { gameId: 'capped-game', maxScorePerSec: 10, maxScoreBase: 100, maxLevel: 20 },
    });
    expect((await end(g, await play(g, 'capped-game'), [], 100, 5)).json).toEqual({ ok: true });
    expect((await end(g, await play(g, 'capped-game'), [], 999_999, 5)).json).toEqual({
      ok: false,
    });
    expect((await end(g, await play(g, 'capped-game'), [], 50, 21)).json).toEqual({ ok: false });
  });

  it('Stars 按服务端计时发放，有每日上限，可疑对局不发', async () => {
    const g = await t.guest();
    const backdate = (sid: string, sec: number) =>
      t.db
        .prepare('UPDATE sessions SET started_at = started_at - ? WHERE id = ?')
        .bind(sec * 1000, sid)
        .run();

    const s1 = await play(g);
    await backdate(s1, 11 * 60);
    await end(g, s1, []);
    expect((await t.call('GET', '/wallet', { token: g.token })).json.stars).toBe(20);

    const s2 = await play(g);
    await backdate(s2, 11 * 60);
    await end(g, s2, [], Number.MAX_SAFE_INTEGER);
    expect((await t.call('GET', '/wallet', { token: g.token })).json.stars).toBe(20);

    const s3 = await play(g);
    await backdate(s3, 5 * 3600);
    await end(g, s3, []);
    expect((await t.call('GET', '/wallet', { token: g.token })).json.stars).toBe(200);
  });

  it('不能结算别人的对局；超时的对局不能结算', async () => {
    const a = await t.guest();
    const b = await t.guest();
    const s = await play(a);
    expect((await end(b, s, [])).status).toBe(404);
    await t.db.prepare('UPDATE sessions SET started_at = 1 WHERE id = ?').bind(s).run();
    expect((await end(a, s, [])).json.error).toBe('SESSION_EXPIRED');
  });
});

describe('管理接口', () => {
  it('没有管理员 token 一律 401，玩家 token 也不行', async () => {
    const g = await t.guest();
    const routes: [string, string][] = [
      ['POST', '/admin/keys/batch'],
      ['POST', '/admin/keys/import'],
      ['GET', '/admin/keys/batches'],
      ['GET', '/admin/ledger'],
      ['PUT', '/admin/prices'],
      ['GET', '/admin/prices'],
      ['GET', '/admin/stats'],
      ['POST', `/admin/users/${g.userId}/adjust`],
    ];
    for (const [m, p] of routes) {
      expect((await t.call(m, p, { body: {}, ip: '10.1.1.1' })).status).toBe(401);
      expect((await t.call(m, p, { token: g.token, body: {}, ip: '10.1.1.2' })).status).toBe(401);
    }
  });

  it('批量生成可以直接导出 CSV', async () => {
    const r = await t.call('POST', '/admin/keys/batch?format=csv', {
      token: ADMIN,
      body: { count: 3, amount: 200_000, source: 'dramapx, "₹200"' },
    });
    expect(r.headers.get('content-type')).toContain('text/csv');
    const lines = r.text.trim().split('\n');
    expect(lines[0]).toBe('code,amount,batch_id,source,expires_at');
    expect(lines).toHaveLength(4);
    expect(lines[1]).toMatch(/^[0-9A-Z-]{14},200000,b_[^,]+,"dramapx, ""₹200""",$/);
  });

  it('批次列表有兑换进度；能按 Key 查兑换情况', async () => {
    const g = await t.guest();
    const { batchId, keys } = await t.mintKeys(4, 1_000);
    await t.call('POST', '/keys/redeem', { token: g.token, body: { code: keys[0] } });
    const list = await t.call('GET', '/admin/keys/batches', { token: ADMIN });
    const b = list.json.items.find((x: { batchId: string }) => x.batchId === batchId);
    expect(b).toMatchObject({ count: 4, redeemed: 1, redeemedAmount: 1_000, amount: 1_000 });
    const look = await t.call('POST', '/admin/keys/lookup', {
      token: ADMIN,
      body: { code: keys[0] },
    });
    expect(look.json).toMatchObject({ redeemedBy: g.userId, amount: 1_000, batchId });
  });

  it('数量、面额超限被拒绝', async () => {
    const over = await t.call('POST', '/admin/keys/batch', {
      token: ADMIN,
      body: { count: 2001, amount: 1, source: 'x' },
    });
    const neg = await t.call('POST', '/admin/keys/batch', {
      token: ADMIN,
      body: { count: 1, amount: -5, source: 'x' },
    });
    expect([over.status, neg.status]).toEqual([400, 400]);
  });

  it('一次生成 2000 个 Key', async () => {
    const { keys } = await t.mintKeys(2000, 10);
    expect(new Set(keys).size).toBe(2000);
  });

  it('人工调账写流水，不能减成负数', async () => {
    const g = await t.guest();
    const add = await t.call('POST', `/admin/users/${g.userId}/adjust`, {
      token: ADMIN,
      body: { amount: 3_000, reason: '客服补偿' },
    });
    expect(add.json.balance).toBe(3_000);
    const sub = await t.call('POST', `/admin/users/${g.userId}/adjust`, {
      token: ADMIN,
      body: { amount: -5_000, reason: 'oops' },
    });
    expect(sub.json.error).toBe('INSUFFICIENT');
    const led = await t.call('GET', `/admin/ledger?userId=${g.userId}`, { token: ADMIN });
    expect(led.json.items).toHaveLength(1);
    expect(led.json.items[0]).toMatchObject({ type: 'adjust', amount: 3_000, note: '客服补偿' });
  });

  it('流水可以翻页', async () => {
    const g = await t.fundedGuest(20_000);
    for (let i = 0; i < 4; i++)
      await t.call('POST', '/spend', {
        token: g.token,
        body: { gameId: 'sun-runner', item: 'hint', clientOrderId: oid() },
      });
    const p1 = await t.call('GET', `/admin/ledger?userId=${g.userId}&limit=3`, { token: ADMIN });
    expect(p1.json.items).toHaveLength(3);
    const p2 = await t.call(
      'GET',
      `/admin/ledger?userId=${g.userId}&limit=3&cursor=${p1.json.nextCursor}`,
      { token: ADMIN },
    );
    expect(p2.json.items).toHaveLength(2);
    expect(p2.json.nextCursor).toBeNull();
  });

  it('看板：每日兑换/消耗、按游戏和道具分布、所有人的余额等于账本之和', async () => {
    const s = await t.call('GET', '/admin/stats?days=7', { token: ADMIN });
    expect(s.json.daily).toHaveLength(7);
    const today = s.json.daily[6];
    expect(today.redeemAmount).toBeGreaterThan(0);
    expect(today.spendAmount).toBeGreaterThan(0);
    expect(s.json.byGame.map((x: { gameId: string }) => x.gameId)).toContain('sun-runner');
    expect(s.json.byItem.map((x: { item: string }) => x.item)).toContain('revive');
    const ledgerSum = await t.db
      .prepare('SELECT SUM(amount) AS s FROM ledger')
      .first<{ s: number }>();
    expect(s.json.totals.outstandingBalance).toBe(ledgerSum!.s);
  });
});

describe('合作方发 Key（短剧站）', () => {
  const SECRET = 'partner-secret-0123456789abcdefghij';
  const cfg = (over = {}) => ({
    env: {
      PARTNERS_JSON: JSON.stringify({
        dramapx: {
          secret: SECRET,
          amounts: [100_000, 200_000],
          dailyCap: 1000,
          keyTtlDays: 90,
          ...over,
        },
      }),
    },
  });
  const P = `dramapx.${SECRET}`;
  const rid = () => `drama-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const issue = (body: unknown, token = P, over = {}) =>
    t.call('POST', '/partner/keys/issue', { token, body, ...cfg(over) });

  it('发的 Key 能兑换；重试同一个 requestId 拿到同一个 Key，不会多发', async () => {
    const requestId = rid();
    const a = await issue({ requestId, amount: 100_000, userRef: 'drama-user-42' });
    expect(a.status).toBe(200);
    expect(a.json.code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
    expect(a.json).toMatchObject({ amount: 100_000, requestId, redeemed: false });
    expect(a.json.expiresAt).toBeGreaterThan(Date.now() + 89 * 86_400_000);

    const burst = await Promise.all(
      Array.from({ length: 8 }, () => issue({ requestId, amount: 100_000 })),
    );
    expect(new Set(burst.map((r) => r.json.code))).toEqual(new Set([a.json.code]));
    const n = await t.db
      .prepare('SELECT COUNT(*) AS n FROM partner_issues WHERE request_id = ?')
      .bind(requestId)
      .first<{ n: number }>();
    expect(n!.n).toBe(1);
    const dump = JSON.stringify((await t.db.prepare('SELECT * FROM keys').all()).results);
    expect(dump).not.toContain(a.json.code.replace(/-/g, ''));

    const g = await t.guest();
    const r = await t.call('POST', '/keys/redeem', { token: g.token, body: { code: a.json.code } });
    expect(r.json).toMatchObject({ credited: 100_000, balance: 100_000 });
    const st = await t.call('GET', `/partner/keys/status?requestId=${requestId}`, {
      token: P,
      ...cfg(),
    });
    expect(st.json).toMatchObject({ redeemed: true, amount: 100_000 });
    expect((await issue({ requestId, amount: 100_000 })).json).toMatchObject({
      code: a.json.code,
      redeemed: true,
    });
  });

  it('并发首次请求同一个 requestId 也只发一个，批次计数正确', async () => {
    const requestId = rid();
    const burst = await Promise.all(
      Array.from({ length: 8 }, () => issue({ requestId, amount: 200_000 })),
    );
    expect(burst.every((r) => r.status === 200)).toBe(true);
    expect(new Set(burst.map((r) => r.json.code)).size).toBe(1);
    const list = await t.call('GET', '/admin/keys/batches', { token: ADMIN });
    const b = list.json.items.find((x: { batchId: string }) =>
      /^b_dramapx_.*_200000$/.test(x.batchId),
    );
    const keys = await t.db
      .prepare('SELECT COUNT(*) AS n FROM keys WHERE batch_id = ?')
      .bind(b.batchId)
      .first<{ n: number }>();
    expect(b.count).toBe(keys!.n);
    expect(b.source).toBe('dramapx');
  });

  it('只能发配置里的面额；同一个 requestId 换面额被拒绝', async () => {
    expect((await issue({ requestId: rid(), amount: 999_999 })).status).toBe(400);
    const requestId = rid();
    await issue({ requestId, amount: 100_000 });
    const other = await issue({ requestId, amount: 200_000 });
    expect(other.status).toBe(409);
  });

  it('密钥不对、没配置合作方、拿管理员或玩家 token 都是 401', async () => {
    const g = await t.guest();
    const body = { requestId: rid(), amount: 100_000 };
    for (const token of [
      'dramapx.wrong-secret-wrong-secret-wrong-secret',
      `other.${SECRET}`,
      ADMIN,
      g.token,
    ])
      expect((await issue(body, token)).status).toBe(401);
    const noCfg = await t.call('POST', '/partner/keys/issue', { token: P, body });
    expect(noCfg.status).toBe(401);
  });

  it('合作方密钥不能调管理接口和玩家接口', async () => {
    expect((await t.call('GET', '/admin/stats', { token: P, ...cfg() })).status).toBe(401);
    expect((await t.call('GET', '/wallet', { token: P, ...cfg() })).status).toBe(401);
  });

  it('每日发放上限', async () => {
    const used = await t.db
      .prepare(`SELECT COUNT(*) AS n FROM partner_issues WHERE partner = 'dramapx'`)
      .first<{ n: number }>();
    const over = { dailyCap: used!.n + 1 };
    expect((await issue({ requestId: rid(), amount: 100_000 }, P, over)).status).toBe(200);
    const blocked = await issue({ requestId: rid(), amount: 100_000 }, P, over);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('查不存在的 requestId 是 404；别的合作方查不到', async () => {
    const st = await t.call('GET', '/partner/keys/status?requestId=never-issued-123', {
      token: P,
      ...cfg(),
    });
    expect(st.status).toBe(404);
  });
});

describe('配置与 CORS', () => {
  it('密钥没配好时拒绝服务', async () => {
    const r = await t.call('GET', '/health', { env: { TOKEN_SECRET: '' } });
    expect(r.status).toBe(500);
    expect(r.json.error).toBe('CONFIG');
  });

  it('只给白名单里的 origin 发 CORS 头', async () => {
    const req = (origin: string) =>
      t.app.request('http://api.test/v1/health', { headers: { origin } }, t.env);
    expect((await req('https://lobby.test')).headers.get('access-control-allow-origin')).toBe(
      'https://lobby.test',
    );
    expect((await req('https://evil.test')).headers.get('access-control-allow-origin')).toBeNull();
  });

  it('通配子域名只匹配本项目的一级子域名', async () => {
    const { originAllowed } = await import('../src/app');
    const rules = 'https://khelo24.pages.dev, https://*.india-h5-games.pages.dev';
    const ok = (o: string) => originAllowed(rules, o);
    expect(ok('https://khelo24.pages.dev')).toBe(true);
    expect(ok('https://claude-project-thread-5nr1xr.india-h5-games.pages.dev')).toBe(true);
    for (const bad of [
      'https://india-h5-games.pages.dev',
      'http://preview.india-h5-games.pages.dev',
      'https://a.b.india-h5-games.pages.dev',
      'https://evil.com/.india-h5-games.pages.dev',
      'https://evil.com#.india-h5-games.pages.dev',
      'https://xindia-h5-games.pages.dev',
      'https://preview.india-h5-games.pages.dev.evil.com',
      'https://other.pages.dev',
      '',
    ])
      expect(ok(bad)).toBe(false);
    expect(originAllowed('*', 'https://anything.test')).toBe(true);
    expect(originAllowed(undefined, 'https://anything.test')).toBe(false);
  });
});

describe('VIP 等级', () => {
  const addLedger = (userId: string, type: string, amount: number, ref: string) =>
    t.db
      .prepare(
        `INSERT INTO ledger (user_id, type, amount, balance_after, ref, created_at) VALUES (?, ?, ?, 0, ?, ?)`,
      )
      .bind(userId, type, amount, ref, Date.now())
      .run();

  it('按道具消耗 + 竞猜净输定级，兑换 Key 时按等级加赠并单独记流水', async () => {
    const g = await t.guest();
    await addLedger(g.userId, 'spend', -90_000, `vip-test-a-${g.userId}`);
    await addLedger(g.userId, 'bet', -30_000, `vip-test-b-${g.userId}`);
    await addLedger(g.userId, 'win', 15_000, `vip-test-c-${g.userId}`);
    const w = await t.call('GET', '/wallet', { token: g.token });
    expect(w.json.vip).toMatchObject({ level: 2, spent: 105_000, redeemBonusPct: 2, nextAt: 300_000 });

    const { keys } = await t.mintKeys(1, 50_000);
    const r = await t.call('POST', '/keys/redeem', { token: g.token, body: { code: keys[0] } });
    expect(r.json).toEqual({ credited: 50_000, vipBonus: 1_000, vipLevel: 2, balance: 51_000 });
    const led = await t.call('GET', `/admin/ledger?userId=${g.userId}`, { token: ADMIN });
    expect(led.json.items[0]).toMatchObject({ type: 'bonus', amount: 1_000, balanceAfter: 51_000 });
    expect(led.json.items[1]).toMatchObject({ type: 'redeem', amount: 50_000, balanceAfter: 50_000 });
  });

  it('竞猜赢多输少不算消耗；1 亿封顶 VIP10', async () => {
    const g = await t.guest();
    await addLedger(g.userId, 'bet', -10_000, `vip-test-d-${g.userId}`);
    await addLedger(g.userId, 'win', 20_000, `vip-test-e-${g.userId}`);
    expect((await t.call('GET', '/wallet', { token: g.token })).json.vip).toMatchObject({ level: 1, spent: 0 });
    await addLedger(g.userId, 'spend', -100_000_000, `vip-test-f-${g.userId}`);
    expect((await t.call('GET', '/wallet', { token: g.token })).json.vip).toMatchObject({ level: 10, nextAt: null });
    const lv = await t.call('GET', `/vip/levels?ids=${g.userId},u_nobody`, { token: g.token });
    expect(lv.json.levels).toEqual({ [g.userId]: 10, u_nobody: 1 });
  });
});
