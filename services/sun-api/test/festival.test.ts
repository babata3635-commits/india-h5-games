import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fallbackPrize, pickPrize } from '../src/festival';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup();
});
afterAll(() => t.dispose());

let ipN = 0;
const freshIp = () => `10.9.${Math.floor(ipN / 250)}.${ipN++ % 250}`;
let n = 0;
const cid = () => `fest-play-${n++}-${Math.random().toString(36).slice(2, 10)}`;
type G = { userId: string; token: string };

async function registered(): Promise<G> {
  const r = await t.call('POST', '/auth/password/register', {
    ip: freshIp(),
    body: { password: 'secret-pass-123' },
  });
  expect(r.status).toBe(200);
  return { userId: r.json.userId, token: r.json.token };
}
/** 玩完几局（把开始时间往前挪，算玩满了时长） */
async function play(g: G, times: number, gameId = 'jet', aged = true) {
  for (let i = 0; i < times; i++) {
    const r = await t.call('POST', '/play/start', {
      token: g.token,
      body: { gameId, clientPlayId: cid() },
    });
    expect(r.status).toBe(200);
    if (aged)
      await t.db
        .prepare('UPDATE plays SET started_at = started_at - 60000 WHERE id = ?')
        .bind(r.json.playId)
        .run();
    const e = await t.call('POST', '/play/end', {
      token: g.token,
      body: { playId: r.json.playId, score: 10, level: 1 },
    });
    expect(e.status).toBe(200);
  }
}
const sun = (id: string, amount: number, pct: number, more: Record<string, unknown> = {}) => ({
  id,
  nameEn: `${amount} Sun`,
  nameHi: `${amount} Sun`,
  kind: 'sun',
  amount,
  pct,
  stock: 0,
  big: false,
  ...more,
});
let ev = 0;
const BASE = () => ({
  enabled: true,
  eventId: `t${ev++}`,
  titleEn: 'Golden Egg',
  titleHi: 'सुनहरा अंडा',
  startAt: 0,
  endAt: 0,
  playsPerHammer: 1,
  freeHammers: 0,
  hammersPerDay: 3,
  registeredOnly: true,
  oneDevice: false,
  dailyBudget: 0,
  testIds: [] as string[],
  prizes: [sun('small', 5000, 100)],
});
const put = (patch: Record<string, unknown> = {}) =>
  t.call('PUT', '/admin/settings/festival', { token: ADMIN, body: { ...BASE(), ...patch } });
const state = (g: G, dev?: string) =>
  t.call('GET', `/festival${dev ? `?dev=${dev}` : ''}`, { token: g.token, ip: freshIp() });
const draw = (g: G) => t.call('POST', '/festival/draw', { token: g.token, ip: freshIp() });
const balance = async (g: G) => (await t.call('GET', '/wallet', { token: g.token })).json.balance;

beforeEach(async () => {
  await t.db.prepare(`DELETE FROM app_settings WHERE key = 'festival'`).run();
});

describe('开关和时间', () => {
  it('默认关：公开配置里没有活动，砸蛋被拒', async () => {
    const g = await registered();
    const promo = await t.call('GET', '/promo');
    expect(promo.json.festival).toEqual({ active: false, testers: false });
    expect((await state(g)).json).toMatchObject({ active: false, phase: 'off' });
    expect((await draw(g)).status).toBe(403);
  });

  it('没到时间、已结束都不算开着；到时间内才显示', async () => {
    const g = await registered();
    const now = Date.now();
    expect((await put({ startAt: now + 3600_000 })).status).toBe(200);
    expect((await state(g)).json).toMatchObject({ active: false, phase: 'soon' });
    expect((await draw(g)).status).toBe(403);
    await put({ endAt: now - 1000 });
    expect((await state(g)).json).toMatchObject({ active: false, phase: 'ended' });
    await put({ startAt: now - 1000, endAt: now + 3600_000 });
    expect((await t.call('GET', '/promo')).json.festival).toMatchObject({
      active: true,
      titleEn: 'Golden Egg',
    });
    expect((await state(g)).json).toMatchObject({ active: true, hammers: 0, perDay: 3 });
  });

  it('测试账号：活动关着也能看到并真的砸', async () => {
    const g = await registered();
    const other = await registered();
    const me = await t.call('GET', '/me', { token: g.token });
    const pid = String(me.json.playerId ?? me.json.profile?.playerId);
    expect(pid).toMatch(/^\d+$/);
    expect((await put({ enabled: false, testIds: [pid], freeHammers: 1 })).status).toBe(200);
    expect((await t.call('GET', '/promo')).json.festival).toEqual({ active: false, testers: true });
    expect((await state(g)).json).toMatchObject({ active: true, test: true, hammers: 1 });
    expect((await state(other)).json).toMatchObject({ active: false });
    expect((await draw(other)).status).toBe(403);
    expect((await draw(g)).json).toMatchObject({ ok: true, prize: { amount: 5000 } });
  });
});

describe('参数校验', () => {
  it('概率加起来不是 100% 不能保存', async () => {
    const r = await put({ prizes: [sun('a', 5000, 60), sun('b', 9000, 30)] });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain('100%');
    expect((await put({ prizes: [sun('a', 5000, 99.93), sun('b', 9000, 0.07)] })).status).toBe(200);
  });
  it('奖品编号重复、没有不限量的奖、三位小数都拒绝', async () => {
    expect((await put({ prizes: [sun('a', 5000, 50), sun('a', 9000, 50)] })).status).toBe(400);
    expect((await put({ prizes: [sun('a', 5000, 100, { stock: 5 })] })).status).toBe(400);
    expect((await put({ prizes: [sun('a', 5000, 99.999), sun('b', 1, 0.001)] })).status).toBe(400);
    expect((await put({ startAt: 2000, endAt: 1000 })).status).toBe(400);
    expect((await put({ eventId: 'has space' })).status).toBe(400);
  });
  it('保存失败时原来的参数不变', async () => {
    await put({ hammersPerDay: 7 });
    await put({ hammersPerDay: 9, prizes: [sun('a', 5000, 10)] });
    const all = await t.call('GET', '/admin/settings', { token: ADMIN });
    expect(all.json.festival.hammersPerDay).toBe(7);
  });
});

describe('锤子', () => {
  it('每玩完几局得一把，不够时长的局不算，每天有上限', async () => {
    await put({ playsPerHammer: 2, hammersPerDay: 2 });
    const g = await registered();
    await play(g, 1);
    expect((await state(g)).json).toMatchObject({ hammers: 0, playsToNext: 1 });
    await play(g, 1, 'jet', false); // 没玩满时长
    expect((await state(g)).json).toMatchObject({ hammers: 0 });
    await play(g, 1);
    expect((await state(g)).json).toMatchObject({ hammers: 1, playsToNext: 2 });
    await play(g, 3);
    expect((await state(g)).json).toMatchObject({ hammers: 2, playsToNext: 0 });
  });

  it('看视频也给锤子：每看几条一把，和玩游戏的合起来算，设 0 就不给', async () => {
    await put({ playsPerHammer: 2, videosPerHammer: 2, hammersPerDay: 3 });
    const g = await registered();
    const watched = async (k: number) => {
      for (let i = 0; i < k; i++)
        await t.db
          .prepare(
            `INSERT INTO ledger (user_id, type, amount, balance_after, ref, note, created_at)
             SELECT id, 'bonus', 100, balance + 100, ?2, 'task-video', ?3 FROM users WHERE id = ?1`,
          )
          .bind(g.userId, `task-video:${g.userId}:x:${Math.random()}`, Date.now())
          .run();
    };
    await watched(1);
    expect((await state(g)).json).toMatchObject({
      hammers: 0,
      videosPerHammer: 2,
      videosToNext: 1,
      playsToNext: 2,
    });
    await watched(1);
    expect((await state(g)).json).toMatchObject({ hammers: 1, videosToNext: 2 });
    await play(g, 2);
    expect((await state(g)).json).toMatchObject({ hammers: 2 });
    expect((await draw(g)).json).toMatchObject({ ok: true, hammers: 1 });
    await watched(6);
    // 每天上限 3 把：已砸 1 次，最多还剩 2 把
    expect((await state(g)).json).toMatchObject({ hammers: 2, videosToNext: 0, playsToNext: 0 });
    // 关掉「看视频给锤子」后只算玩游戏的那一把；已经砸过 1 次，所以没有了
    const cur = (await t.call('GET', '/admin/settings', { token: ADMIN })).json.festival;
    await t.call('PUT', '/admin/settings/festival', {
      token: ADMIN,
      body: { ...cur, videosPerHammer: 0 },
    });
    expect((await state(g)).json).toMatchObject({
      hammers: 0,
      videosPerHammer: 0,
      videosToNext: 0,
    });
    expect((await draw(g)).json).toMatchObject({ ok: false, reason: 'no_hammer' });
  });

  it('没锤子砸不了；砸完阳光到账、流水可查；到上限后停', async () => {
    await put({ hammersPerDay: 2 });
    const g = await registered();
    expect((await draw(g)).json).toMatchObject({ ok: false, reason: 'no_hammer' });
    await play(g, 5);
    const before = await balance(g);
    const r = await draw(g);
    expect(r.json).toMatchObject({ ok: true, prize: { id: 'small', amount: 5000 }, hammers: 1 });
    expect(r.json.balance).toBe(before + 5000);
    expect((await draw(g)).json).toMatchObject({ ok: true, hammers: 0, drawn: 2 });
    expect((await draw(g)).json).toMatchObject({ ok: false, reason: 'limit' });
    expect(await balance(g)).toBe(before + 10_000);
    const led = await t.db
      .prepare(
        `SELECT COUNT(*) AS n, SUM(amount) AS s FROM ledger WHERE user_id = ? AND note = 'festival'`,
      )
      .bind(g.userId)
      .first<{ n: number; s: number }>();
    expect(led).toEqual({ n: 2, s: 10_000 });
  });

  it('游客要先注册', async () => {
    await put({ freeHammers: 1 });
    const g = await t.guest();
    expect((await state(g)).json).toMatchObject({ active: true, allowed: false, hammers: 0 });
    expect((await draw(g)).json).toMatchObject({ ok: false, reason: 'sign_up' });
  });

  it('连点 10 下只有一把锤子时只成一次', async () => {
    await put({ freeHammers: 1, hammersPerDay: 1 });
    const g = await registered();
    const before = await balance(g);
    const rs = await Promise.all(Array.from({ length: 10 }, () => draw(g)));
    expect(rs.filter((r) => r.json.ok).length).toBe(1);
    expect(await balance(g)).toBe(before + 5000);
  });
});

describe('库存、预算、设备', () => {
  it('限量奖出完后换保底奖，并记下原来抽到的', async () => {
    await put({
      freeHammers: 3,
      prizes: [sun('rare', 900_000, 100, { stock: 1, big: true }), sun('small', 5000, 0)],
    });
    const a = await registered();
    const b = await registered();
    expect((await draw(a)).json.prize).toMatchObject({ id: 'rare', big: true });
    expect((await draw(b)).json.prize).toMatchObject({ id: 'small', amount: 5000 });
    expect((await draw(a)).json.prize).toMatchObject({ id: 'small' });
    const stats = await t.call('GET', '/admin/festival/stats', { token: ADMIN });
    expect(stats.json.byPrize).toEqual({ rare: 1, small: 2 });
    expect(stats.json.today).toMatchObject({ draws: 3, players: 2, sun: 910_000 });
    const rows = await t.call('GET', '/admin/festival/draws?big=1', { token: ADMIN });
    expect(rows.json.items).toHaveLength(1);
    expect(rows.json.items[0]).toMatchObject({ prizeId: 'rare', amount: 900_000 });
    const all = await t.call('GET', '/admin/festival/draws', { token: ADMIN });
    expect(
      all.json.items.filter((x: { rolled: string | null }) => x.rolled === 'rare'),
    ).toHaveLength(2);
  });

  it('全站当天预算用完后只出保底奖', async () => {
    await put({
      freeHammers: 3,
      dailyBudget: 120_000,
      prizes: [sun('mid', 100_000, 100), sun('small', 5000, 0)],
    });
    const a = await registered();
    expect((await draw(a)).json.prize.id).toBe('mid');
    expect((await draw(a)).json.prize.id).toBe('small');
    expect((await draw(a)).json.prize.id).toBe('small');
  });

  it('同一台设备当天只有一个账号能砸', async () => {
    await put({ freeHammers: 2, oneDevice: true });
    const dev = 'cd'.repeat(16);
    const a = await registered();
    const b = await registered();
    const c = await registered();
    await state(a, dev);
    await state(b, dev);
    await state(c, 'ef'.repeat(16));
    expect((await draw(a)).json.ok).toBe(true);
    expect((await draw(a)).json.ok).toBe(true);
    expect((await draw(b)).json).toMatchObject({ ok: false, reason: 'device' });
    expect((await draw(c)).json.ok).toBe(true);
  });

  it('换一期活动后次数和库存从头算', async () => {
    await put({ freeHammers: 1, hammersPerDay: 1 });
    const g = await registered();
    expect((await draw(g)).json.ok).toBe(true);
    expect((await draw(g)).json).toMatchObject({ ok: false, reason: 'limit' });
    await put({ freeHammers: 1, hammersPerDay: 1 });
    expect((await draw(g)).json.ok).toBe(true);
  });

  it('被封的账号砸不了', async () => {
    await put({ freeHammers: 1 });
    const g = await registered();
    await t.db.prepare(`UPDATE users SET status = 'banned' WHERE id = ?`).bind(g.userId).run();
    expect((await draw(g)).status).toBeGreaterThanOrEqual(401);
  });
});

describe('抽奖算法', () => {
  const prizes = [sun('a', 1, 50), sun('b', 2, 49.5), sun('c', 3, 0.5)] as never;
  it('按概率落在对应区间', () => {
    expect(pickPrize(prizes, 0).id).toBe('a');
    expect(pickPrize(prizes, 0.4999).id).toBe('a');
    expect(pickPrize(prizes, 0.5).id).toBe('b');
    expect(pickPrize(prizes, 0.9949).id).toBe('b');
    expect(pickPrize(prizes, 0.995).id).toBe('c');
    expect(pickPrize(prizes, 0.999999).id).toBe('c');
  });
  it('概率为 0 的奖抽不到；保底奖是不限量里最小的', () => {
    const p = [sun('x', 9, 0), sun('y', 5, 100), sun('z', 1, 0, { stock: 3 })] as never;
    for (let i = 0; i < 200; i++) expect(pickPrize(p, i / 200).id).toBe('y');
    expect(fallbackPrize({ prizes: p } as never).id).toBe('y');
  });
});
