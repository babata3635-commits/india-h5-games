import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { normalizeFriendCode } from '../src/friends';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup();
});
afterAll(() => t.dispose());

const DAY = 86_400_000;
let n = 0;
const tid = () => `tr-${Date.now()}-${n++}-abcdef`;

/** 把账号和好友关系都「变老」，跳过新账号/新好友等待期 */
async function age(...userIds: string[]) {
  for (const id of userIds) {
    await t.db
      .prepare('UPDATE users SET created_at = created_at - ? WHERE id = ?')
      .bind(3 * DAY, id)
      .run();
    await t.db
      .prepare('UPDATE friends SET since = since - ? WHERE user_id = ?')
      .bind(3 * DAY, id)
      .run();
  }
}

type G = { token: string; userId: string };
const code = async (g: G) =>
  (await t.call('GET', '/friends', { token: g.token })).json.code as string;

/** 两个人互加好友（a 申请，b 同意） */
async function befriend(a: G, b: G) {
  const r1 = await t.call('POST', '/friends/request', {
    token: a.token,
    body: { code: await code(b) },
  });
  expect(r1.json.status).toBe('requested');
  const r2 = await t.call('POST', '/friends/respond', {
    token: b.token,
    body: { code: await code(a), accept: true },
  });
  expect(r2.json.status).toBe('friends');
}

const send = (from: G, toCode: string, amount: number, clientTransferId = tid()) =>
  t.call('POST', '/transfers', { token: from.token, body: { toCode, amount, clientTransferId } });

const balance = async (g: G) =>
  (await t.call('GET', '/wallet', { token: g.token })).json.balance as number;

beforeEach(async () => {
  // 每个用例从默认设置开始
  await t.db
    .prepare(
      `INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('transfers', '{"senderMinHours":0,"senderMinPlays":0}', 0)`,
    )
    .run();
});

describe('好友', () => {
  it('每人一个固定的 8 位数字好友码（玩家 ID）；输入时空格和横线都能识别', async () => {
    const a = await t.guest();
    const c1 = await code(a);
    expect(c1).toMatch(/^[1-9]\d{7}$/);
    expect(await code(a)).toBe(c1);
    expect(normalizeFriendCode(`${c1.slice(0, 4)}-${c1.slice(4)}`)).toBe(c1);
    expect(normalizeFriendCode(`${c1.slice(0, 4)} ${c1.slice(4)}`)).toBe(c1);
    expect(normalizeFriendCode('ABCD-2345')).toBeNull();
    expect(normalizeFriendCode('0123-4567')).toBeNull();
  });

  it('申请 → 对方看到 → 同意后双方都是好友；拒绝和删除都生效', async () => {
    const a = await t.guest();
    const b = await t.guest();
    const cb = await code(b);
    const ca = await code(a);
    await t.call('POST', '/friends/request', { token: a.token, body: { code: cb } });
    expect((await t.call('GET', '/friends', { token: a.token })).json.outgoing).toMatchObject([
      { code: cb },
    ]);
    expect((await t.call('GET', '/friends', { token: b.token })).json.incoming).toMatchObject([
      { code: ca },
    ]);

    // 拒绝
    const d = await t.call('POST', '/friends/respond', {
      token: b.token,
      body: { code: ca, accept: false },
    });
    expect(d.json.status).toBe('declined');
    expect((await t.call('GET', '/friends', { token: a.token })).json.outgoing).toEqual([]);

    await befriend(a, b);
    const fa = (await t.call('GET', '/friends', { token: a.token })).json;
    expect(fa.friends).toMatchObject([{ code: cb, name: null, level: null }]);
    expect(fa.friends[0].canSendAt).toBeGreaterThan(Date.now());
    expect((await t.call('GET', '/friends', { token: b.token })).json.friends).toMatchObject([
      { code: ca },
    ]);

    await t.call('POST', '/friends/remove', { token: b.token, body: { code: ca } });
    expect((await t.call('GET', '/friends', { token: a.token })).json.friends).toEqual([]);
    // 对方是注册账号 → 显示昵称和 VIP 等级（注册后对方的游客 token 会失效，所以放在最后）
    const c = await t.guest();
    await befriend(a, c);
    await t.db
      .prepare(
        `INSERT INTO profiles (user_id, nickname, registered_at, updated_at) VALUES (?, 'Ravi', ?, ?)`,
      )
      .bind(c.userId, Date.now(), Date.now())
      .run();
    const fa2 = (await t.call('GET', '/friends', { token: a.token })).json;
    expect(fa2.friends[0].name).toBe('Ravi');
    expect(typeof fa2.friends[0].level).toBe('number');
  });

  it('双方互相申请 → 自动成为好友', async () => {
    const a = await t.guest();
    const b = await t.guest();
    await t.call('POST', '/friends/request', { token: a.token, body: { code: await code(b) } });
    const r = await t.call('POST', '/friends/request', {
      token: b.token,
      body: { code: await code(a) },
    });
    expect(r.json.status).toBe('friends');
  });

  it('好友码就是 8 位数字玩家 ID，和 /me 一致；旧字母好友码会换成数字 ID', async () => {
    const a = await t.guest();
    const c = await code(a);
    expect(c).toMatch(/^[1-9]\d{7}$/);
    expect((await t.call('GET', '/me', { token: a.token })).json).toMatchObject({
      playerId: c,
      shortId: c,
    });
    const b = await t.guest();
    await t.db
      .prepare('INSERT OR REPLACE INTO friend_codes (user_id, code, created_at) VALUES (?, ?, 0)')
      .bind(b.userId, 'ABCD2345')
      .run();
    const nb = await code(b);
    expect(nb).toMatch(/^[1-9]\d{7}$/);
    expect(await code(b)).toBe(nb);
  });

  it('不能加自己、好友码不存在是 404、格式不对是 400、没登录是 401', async () => {
    const a = await t.guest();
    expect(
      (await t.call('POST', '/friends/request', { token: a.token, body: { code: await code(a) } }))
        .status,
    ).toBe(400);
    expect(
      (await t.call('POST', '/friends/request', { token: a.token, body: { code: '1111-1111' } }))
        .status,
    ).toBe(404);
    expect(
      (await t.call('POST', '/friends/request', { token: a.token, body: { code: 'x' } })).status,
    ).toBe(400);
    expect((await t.call('GET', '/friends')).status).toBe(401);
  });

  it('好友数和每天申请数有上限', async () => {
    await t.call('PUT', '/admin/transfer-settings', {
      token: ADMIN,
      body: { maxFriends: 1, requestsPerDay: 3 },
    });
    const a = await t.guest();
    const b = await t.guest();
    const c = await t.guest();
    await befriend(a, b);
    const full = await t.call('POST', '/friends/request', {
      token: a.token,
      body: { code: await code(c) },
    });
    expect(full.status).toBe(409);
    expect(full.json.error).toBe('FRIEND_LIMIT');

    const d = await t.guest();
    const others = [await t.guest(), await t.guest(), await t.guest(), await t.guest()];
    const res = [];
    for (const o of others)
      res.push(
        (
          await t.call('POST', '/friends/request', {
            token: d.token,
            body: { code: await code(o) },
          })
        ).status,
      );
    expect(res).toEqual([200, 200, 200, 429]);
  });

  it('被封号的玩家不会出现在好友列表里，也加不了', async () => {
    const a = await t.guest();
    const b = await t.guest();
    await befriend(a, b);
    await t.call('POST', `/admin/users/${b.userId}/status`, {
      token: ADMIN,
      body: { status: 'banned' },
    });
    expect((await t.call('GET', '/friends', { token: a.token })).json.friends).toEqual([]);
    const c = await t.guest();
    expect(
      (await t.call('POST', '/friends/request', { token: c.token, body: { code: await code(b) } }))
        .status,
    ).toBe(404);
  });
});

describe('好友互转 Sun', () => {
  async function pair(amount = 500_000) {
    const a = await t.fundedGuest(amount);
    const b = await t.guest();
    await befriend(a, b);
    await age(a.userId, b.userId);
    return { a, b, cb: await code(b), ca: await code(a) };
  }

  it('转账成功：双方余额和流水都对，备注是对方好友码', async () => {
    const { a, b, ca, cb } = await pair(500_000);
    const r = await send(a, cb, 50_000);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ amount: 50_000, toCode: cb, balance: 450_000 });
    expect(await balance(b)).toBe(50_000);

    const la = (await t.call('GET', '/wallet/ledger', { token: a.token })).json.items[0];
    expect(la).toMatchObject({
      type: 'transfer_out',
      amount: -50_000,
      balanceAfter: 450_000,
      note: cb,
    });
    const lb = (await t.call('GET', '/wallet/ledger', { token: b.token })).json.items[0];
    expect(lb).toMatchObject({
      type: 'transfer_in',
      amount: 50_000,
      balanceAfter: 50_000,
      note: ca,
    });

    const ha = (await t.call('GET', '/transfers', { token: a.token })).json.items;
    expect(ha).toMatchObject([{ direction: 'out', amount: 50_000, code: cb }]);
    const hb = (await t.call('GET', '/transfers', { token: b.token })).json.items;
    expect(hb).toMatchObject([{ direction: 'in', amount: 50_000, code: ca }]);

    const ov = (await t.call('GET', '/friends', { token: a.token })).json.transfer;
    expect(ov.today).toEqual({ sent: 50_000, sentCount: 1, received: 0 });
    expect(ov.transferable).toBe(450_000);
  });

  it('同一个 clientTransferId 重试只转一次；换金额重用会被拒绝', async () => {
    const { a, b, cb } = await pair();
    const id = tid();
    const [r1, r2] = await Promise.all([send(a, cb, 10_000, id), send(a, cb, 10_000, id)]);
    expect(r1.json.transferId).toBe(r2.json.transferId);
    expect(await balance(b)).toBe(10_000);
    expect((await send(a, cb, 20_000, id)).status).toBe(409);
  });

  it('并发转账不会超出余额', async () => {
    const { a, b, cb } = await pair(100_000);
    const rs = await Promise.all(Array.from({ length: 5 }, () => send(a, cb, 30_000)));
    const ok = rs.filter((r) => r.status === 200).length;
    expect(ok).toBe(3);
    expect(await balance(a)).toBe(10_000);
    expect(await balance(b)).toBe(90_000);
    expect(rs.filter((r) => r.status !== 200).every((r) => r.json.error === 'INSUFFICIENT')).toBe(
      true,
    );
  });

  it('只能转给好友', async () => {
    const a = await t.fundedGuest(100_000);
    const c = await t.guest();
    await age(a.userId, c.userId);
    const r = await send(a, await code(c), 5_000);
    expect(r.status).toBe(403);
    expect(r.json.error).toBe('NOT_FRIENDS');
  });

  it('新好友、新账号要等够时间', async () => {
    const a = await t.fundedGuest(100_000);
    const b = await t.guest();
    await befriend(a, b);
    let r = await send(a, await code(b), 5_000);
    expect(r.json.error).toBe('TRANSFER_TOO_SOON');
    expect(r.json.availableAt).toBeGreaterThan(Date.now());
    // 好友关系够久了，但账号还是新的
    await t.db
      .prepare('UPDATE friends SET since = since - ?')
      .bind(3 * DAY)
      .run();
    r = await send(a, await code(b), 5_000);
    expect(r.json.error).toBe('TRANSFER_TOO_SOON');
    await age(a.userId, b.userId);
    expect((await send(a, await code(b), 5_000)).status).toBe(200);
  });

  it('单笔金额范围、每日转出总额/次数、每日收到总额都有上限', async () => {
    const { a, cb } = await pair(1_000_000);
    expect((await send(a, cb, 999)).status).toBe(400);
    expect((await send(a, cb, 100_001)).status).toBe(400);
    expect((await send(a, cb, 100_000)).status).toBe(200);
    expect((await send(a, cb, 100_000)).status).toBe(200);
    const r = await send(a, cb, 1_000); // 默认每天最多转出 20 万
    expect(r.status).toBe(429);
    expect(r.json).toMatchObject({ error: 'DAILY_LIMIT', reason: 'send_cap' });

    await t.call('PUT', '/admin/transfer-settings', {
      token: ADMIN,
      body: { dailySendCount: 1, dailySendCap: 0 },
    });
    const p2 = await pair(1_000_000);
    expect((await send(p2.a, p2.cb, 1_000)).status).toBe(200);
    expect((await send(p2.a, p2.cb, 1_000)).json.reason).toBe('send_count');

    // 收款方：三个人各转 10 万给同一个人，默认每天最多收 30 万
    await t.call('PUT', '/admin/transfer-settings', {
      token: ADMIN,
      body: { dailySendCount: 10, dailySendCap: 200_000 },
    });
    const sink = await t.guest();
    const senders = [
      await t.fundedGuest(200_000),
      await t.fundedGuest(200_000),
      await t.fundedGuest(200_000),
      await t.fundedGuest(200_000),
    ];
    for (const s of senders) await befriend(s, sink);
    await age(sink.userId, ...senders.map((s) => s.userId));
    const cs = await code(sink);
    const st = [];
    for (const s of senders) st.push(await send(s, cs, 100_000));
    expect(st.map((r) => r.status)).toEqual([200, 200, 200, 429]);
    expect(st[3]!.json).toMatchObject({ reason: 'receive_cap', receiverRoom: 0 });
    expect(await balance(sink)).toBe(300_000);
  });

  it('充值买的 Sun 默认不能转；后台打开 paidSunTransferable 后可以', async () => {
    const a = await t.guest();
    const b = await t.guest();
    await befriend(a, b);
    await age(a.userId, b.userId);
    // 模拟一笔充值入账
    await t.db.batch([
      t.db.prepare('UPDATE users SET balance = balance + 50000 WHERE id = ?').bind(a.userId),
      t.db
        .prepare(
          `INSERT INTO ledger (user_id, type, amount, balance_after, ref, created_at) VALUES (?, 'purchase', 50000, 50000, ?, ?)`,
        )
        .bind(a.userId, `p_${a.userId}`, Date.now()),
    ]);
    const r = await send(a, await code(b), 10_000);
    expect(r.status).toBe(402);
    expect(r.json).toMatchObject({ error: 'TRANSFER_FUNDS', transferable: 0 });
    await t.call('PUT', '/admin/transfer-settings', {
      token: ADMIN,
      body: { paidSunTransferable: 1 },
    });
    expect((await send(a, await code(b), 10_000)).status).toBe(200);
  });

  it('后台一键关闭互转；好友功能照常', async () => {
    const { a, b, cb, ca } = await pair();
    const put = await t.call('PUT', '/admin/transfer-settings', {
      token: ADMIN,
      body: { enabled: 0 },
    });
    expect(put.json.settings.enabled).toBe(0);
    const r = await send(a, cb, 5_000);
    expect(r.status).toBe(403);
    expect(r.json.error).toBe('TRANSFER_DISABLED');
    expect((await t.call('GET', '/friends', { token: b.token })).json).toMatchObject({
      friends: [{ code: ca }],
      transfer: { enabled: false },
    });
  });

  it('后台设置校验、审计；能按好友码查转账和今日排行', async () => {
    expect(
      (await t.call('PUT', '/admin/transfer-settings', { token: ADMIN, body: { nope: 1 } })).status,
    ).toBe(400);
    expect(
      (await t.call('PUT', '/admin/transfer-settings', { token: ADMIN, body: { enabled: 2 } }))
        .status,
    ).toBe(400);
    expect(
      (
        await t.call('PUT', '/admin/transfer-settings', {
          token: ADMIN,
          body: { minAmount: 500, maxAmount: 100 },
        })
      ).status,
    ).toBe(400);
    expect((await t.call('GET', '/admin/transfer-settings')).status).toBe(401);

    const { a, b, cb } = await pair();
    await send(a, cb, 7_000);
    const list = await t.call('GET', `/admin/transfers?code=${cb}`, { token: ADMIN });
    expect(list.json.userId).toBe(b.userId);
    expect(list.json.items[0]).toMatchObject({
      fromUser: a.userId,
      toUser: b.userId,
      toCode: cb,
      amount: 7_000,
    });
    const top = await t.call('GET', '/admin/transfers/top', { token: ADMIN });
    expect(top.json.today.n).toBeGreaterThan(0);
    expect(top.json.topSenders.length).toBeGreaterThan(0);
    const audit = await t.db
      .prepare(`SELECT COUNT(*) AS n FROM admin_audit WHERE action = 'transfer-settings.put'`)
      .first<{ n: number }>();
    expect(audit!.n).toBeGreaterThan(0);
  });

  it('被封号的人不能转出，也收不到', async () => {
    const { a, b, ca, cb } = await pair();
    await t.call('POST', `/admin/users/${b.userId}/status`, {
      token: ADMIN,
      body: { status: 'banned' },
    });
    expect((await send(a, cb, 5_000)).status).toBe(404);
    await t.call('POST', `/admin/users/${b.userId}/status`, {
      token: ADMIN,
      body: { status: 'active' },
    });
    await t.call('POST', `/admin/users/${a.userId}/status`, {
      token: ADMIN,
      body: { status: 'banned' },
    });
    expect((await send(b, ca, 1_000)).status).toBe(404); // 对 b 来说 a 已不存在
    expect((await send(a, cb, 5_000)).status).toBe(403);
  });
});

describe('玩家资料卡', () => {
  it('能看到对方昵称、头像、签名、VIP、阳光余额和关系；关系随加好友变化', async () => {
    const a = await t.guest();
    const b = await t.fundedGuest(123_000);
    const cb = await code(b);
    await t.db
      .prepare(
        `INSERT INTO profiles (user_id, nickname, avatar, bio, registered_at, updated_at) VALUES (?, 'Asha', '🦚', 'Cricket fan', ?, ?)`,
      )
      .bind(b.userId, Date.now(), Date.now())
      .run();
    const card = async (g: G, pid: string) => t.call('GET', `/players/${pid}`, { token: g.token });

    let r = await card(a, cb);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({
      playerId: cb,
      name: 'Asha',
      avatar: '🦚',
      bio: 'Cricket fan',
      registered: true,
      balance: 123_000,
      relation: 'none',
      canSendAt: null,
    });
    expect(typeof r.json.level).toBe('number');
    expect(r.json).not.toHaveProperty('userId');

    const ca = await code(a);
    await t.call('POST', '/friends/request', { token: a.token, body: { code: cb } });
    expect((await card(a, cb)).json.relation).toBe('requested');
    // b 注册后游客 token 失效，用 a 的视角看 b、用 DB 模拟 b 同意
    await t.db
      .prepare('INSERT INTO friends (user_id, friend_id, since) VALUES (?1, ?2, ?3), (?2, ?1, ?3)')
      .bind(a.userId, b.userId, Date.now())
      .run();
    r = await card(a, cb);
    expect(r.json.relation).toBe('friend');
    expect(r.json.canSendAt).toBeGreaterThan(Date.now());

    const self = await card(a, ca);
    expect(self.json).toMatchObject({ relation: 'self', registered: false, name: null });
  });

  it('对方给我发了申请 → incoming；封号的人 404；格式不对 400；没登录 401', async () => {
    const a = await t.guest();
    const b = await t.guest();
    await t.call('POST', '/friends/request', { token: b.token, body: { code: await code(a) } });
    const cb = await code(b);
    expect((await t.call('GET', `/players/${cb}`, { token: a.token })).json.relation).toBe(
      'incoming',
    );
    expect((await t.call('GET', '/players/abc', { token: a.token })).status).toBe(400);
    expect((await t.call('GET', `/players/${cb}`)).status).toBe(401);
    await t.call('POST', `/admin/users/${b.userId}/status`, {
      token: ADMIN,
      body: { status: 'banned' },
    });
    expect((await t.call('GET', `/players/${cb}`, { token: a.token })).status).toBe(404);
  });
});
