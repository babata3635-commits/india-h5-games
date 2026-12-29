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
  firstPlayHammer: false,
  playHammersPerDay: 0,
  videoHammersPerDay: 0,
  shareHammers: 0,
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

  it('首局先给一把，之后每 2 局一把（第 1、3、5 局）；游客不注册也能砸', async () => {
    await put({
      playsPerHammer: 2,
      firstPlayHammer: true,
      registeredOnly: false,
      hammersPerDay: 3,
    });
    const g = await t.guest();
    expect((await state(g)).json).toMatchObject({ allowed: true, hammers: 0, playsToNext: 1 });
    await play(g, 1);
    expect((await state(g)).json).toMatchObject({
      hammers: 1,
      playsToNext: 2,
      firstPlayHammer: true,
    });
    expect((await draw(g)).json.ok).toBe(true);
    await play(g, 1);
    expect((await state(g)).json).toMatchObject({ hammers: 0, playsToNext: 1 });
    await play(g, 1);
    expect((await state(g)).json).toMatchObject({ hammers: 1, playsToNext: 2 });
    await play(g, 2);
    expect((await state(g)).json).toMatchObject({ hammers: 2, playsToNext: 0 });
  });

  it('新装的默认值：游客能砸、首局先给、每 2 局一把', async () => {
    const d = (await t.call('GET', '/admin/settings', { token: ADMIN })).json.festival;
    expect(d).toMatchObject({ registeredOnly: false, firstPlayHammer: true, playsPerHammer: 2 });
    expect(d).toMatchObject({ prizesPerDay: 1, ipPrizes: 2, ipPrizeDays: 2 });
    expect(d).toMatchObject({
      videosPerHammer: 1,
      playHammersPerDay: 5,
      videoHammersPerDay: 3,
      shareHammers: 2,
      hammersPerDay: 10,
    });
  });

  it('未砸中展示奖品：后台填什么大厅拿到什么；默认空；不影响中奖', async () => {
    await put({ freeHammers: 1 });
    const g = await registered();
    expect((await state(g)).json.showcase).toEqual([]);
    const showcase = [
      { kind: 'gift', nameEn: 'Amazon Prime', nameHi: 'अमेज़न प्राइम' },
      { kind: 'sun', nameEn: '', nameHi: '', amount: 500000 },
    ];
    expect((await put({ freeHammers: 1, showcase })).status).toBe(200);
    expect((await state(g)).json.showcase).toEqual([
      { kind: 'gift', nameEn: 'Amazon Prime', nameHi: 'अमेज़न प्राइम', amount: 0 },
      { kind: 'sun', nameEn: '', nameHi: '', amount: 500000 },
    ]);
    // 中的还是奖池里的奖
    expect((await draw(g)).json.prize.id).toBe('small');
    // 礼品要有名字，阳光要有数量，最多 20 条
    expect((await put({ showcase: [{ kind: 'gift', nameEn: '' }] })).status).toBe(400);
    expect((await put({ showcase: [{ kind: 'sun', amount: 0 }] })).status).toBe(400);
    expect((await put({ showcase: Array(21).fill(showcase[0]) })).status).toBe(400);
  });

  it('次数规则：玩游戏每天最多 5 把、看视频 1 条 1 把每天最多 3 把、转发一次给 2 把', async () => {
    await put({
      playsPerHammer: 2,
      videosPerHammer: 1,
      playHammersPerDay: 5,
      videoHammersPerDay: 3,
      shareHammers: 2,
      hammersPerDay: 10,
    });
    const g = await registered();
    const watched = async (k: number) => {
      for (let i = 0; i < k; i++)
        await t.db
          .prepare(
            `INSERT INTO ledger (user_id, type, amount, balance_after, ref, note, created_at)
             SELECT id, 'bonus', 100, balance + 100, ?2, 'task-video', ?3 FROM users WHERE id = ?1`,
          )
          .bind(g.userId, `task-video:${g.userId}:y:${Math.random()}`, Date.now())
          .run();
    };
    // 开局要扣阳光，先给够
    await t.db.prepare(`UPDATE users SET balance = 1000000 WHERE id = ?1`).bind(g.userId).run();
    // 玩游戏：2 局 1 把；玩再多也只有 5 把
    await play(g, 4);
    expect((await state(g)).json).toMatchObject({ hammers: 2, playsToNext: 2, minPlaySec: 15 });
    await play(g, 10);
    let st = (await state(g)).json;
    expect(st).toMatchObject({ hammers: 5, playsToNext: 0, playHammersPerDay: 5 });
    // 看视频：1 条 1 把，最多 3 把
    await watched(1);
    expect((await state(g)).json).toMatchObject({ hammers: 6, videosToNext: 1 });
    await watched(4);
    st = (await state(g)).json;
    expect(st).toMatchObject({ hammers: 8, videosToNext: 0, canShare: true, shared: false });
    // 转发：给 2 把，一天只算一次
    const sh = await t.call('POST', '/festival/share', { token: g.token, ip: freshIp() });
    expect(sh.json).toMatchObject({ hammers: 10, shared: true, canShare: false });
    await t.call('POST', '/festival/share', { token: g.token, ip: freshIp() });
    expect((await state(g)).json.hammers).toBe(10);
    // 别人转发不影响我，也不会被当成同一台设备
    const other = await registered();
    expect(
      (await t.call('POST', '/festival/share', { token: other.token, ip: freshIp() })).json.hammers,
    ).toBe(2);
    // 第二天重新算
    await t.db
      .prepare(
        `UPDATE user_marks SET value = replace(value, ?1, ?2) WHERE user_id = ?3 AND value LIKE 'fz-share:%'`,
      )
      .bind(`:${g.userId}`, `:old:${g.userId}`, g.userId)
      .run();
    expect((await state(g)).json).toMatchObject({ shared: false, canShare: true, hammers: 8 });
    // 关掉转发奖励
    await put({ shareHammers: 0, freeHammers: 1, eventId: 'noshare' });
    const n = await registered();
    const off = await t.call('POST', '/festival/share', { token: n.token, ip: freshIp() });
    expect(off.json).toMatchObject({ hammers: 1, shared: false, canShare: false });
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

  it('实物和线上奖品每人每天最多中 1 个（可改），阳光不限，第二天重新算', async () => {
    const prizes = [
      { ...sun('prime', 0, 60), kind: 'digital', stock: 50 },
      { ...sun('toy', 0, 40), kind: 'item', stock: 50 },
      sun('small', 5000, 0),
    ];
    await put({ freeHammers: 4, hammersPerDay: 10, prizes });
    const a = await registered();
    const first = (await draw(a)).json;
    expect(['prime', 'toy']).toContain(first.prize.id);
    // 今天已经中过 1 个奖品：之后只出保底阳光，阳光照常进钱包
    const before = await balance(a);
    for (let i = 0; i < 3; i++) expect((await draw(a)).json.prize.id).toBe('small');
    expect(await balance(a)).toBe(before + 15_000);
    // 别人不受影响
    const b = await registered();
    expect(['prime', 'toy']).toContain((await draw(b)).json.prize.id);
    // 把今天的记录挪到昨天 = 到了第二天，又能中
    await t.db
      .prepare(`UPDATE festival_draws SET day = day - 1 WHERE user_id = ?1`)
      .bind(a.userId)
      .run();
    expect(['prime', 'toy']).toContain((await draw(a)).json.prize.id);

    // 后台改成 2 个 / 不限
    await put({ freeHammers: 4, hammersPerDay: 10, prizes, prizesPerDay: 2, eventId: 'cap2' });
    const c = await registered();
    const ids = [];
    for (let i = 0; i < 4; i++) ids.push((await draw(c)).json.prize.id);
    expect(ids.filter((x) => x !== 'small')).toHaveLength(2);
    await put({ freeHammers: 4, hammersPerDay: 10, prizes, prizesPerDay: 0, eventId: 'cap0' });
    const e = await registered();
    for (let i = 0; i < 4; i++) expect((await draw(e)).json.prize.id).not.toBe('small');
    expect((await put({ prizesPerDay: -1 })).status).toBe(400);
  });

  it('同一个 IP 最多中 N 个奖品（换账号也算），最后一次中奖满 N 天后重置；阳光不限', async () => {
    const prizes = [{ ...sun('prime', 0, 100), kind: 'digital', stock: 50 }, sun('small', 5000, 0)];
    const drawAt = (g: G, ip: string) => t.call('POST', '/festival/draw', { token: g.token, ip });
    await put({ freeHammers: 1, prizes });
    const ip = '10.77.1.9';
    // 默认：2 个
    expect((await drawAt(await registered(), ip)).json.prize.id).toBe('prime');
    expect((await drawAt(await registered(), ip)).json.prize.id).toBe('prime');
    // 这个 IP 已经中了 2 个：别的账号只出阳光，而且照常到账
    const c = await registered();
    const before = await balance(c);
    expect((await drawAt(c, ip)).json.prize.id).toBe('small');
    expect(await balance(c)).toBe(before + 5000);
    // 换一个 IP 的人不受影响
    expect((await draw(await registered())).json.prize.id).toBe('prime');

    const age = (ms: number) =>
      t.db
        .prepare(
          `UPDATE user_marks SET seen_at = seen_at - ?1 WHERE kind = 'ip' AND value LIKE 'fz:%'`,
        )
        .bind(ms)
        .run();
    // 过了 1 天半：还没到 2 天，仍然只出阳光
    await age(36 * 3_600_000);
    expect((await drawAt(await registered(), ip)).json.prize.id).toBe('small');
    // 最后一次中奖满 2 天：清零，又能中 2 个
    await age(13 * 3_600_000);
    expect((await drawAt(await registered(), ip)).json.prize.id).toBe('prime');
    expect((await drawAt(await registered(), ip)).json.prize.id).toBe('prime');
    expect((await drawAt(await registered(), ip)).json.prize.id).toBe('small');

    // IPv6 按 /64 算同一个网络；个数可改
    await put({ freeHammers: 1, prizes, ipPrizes: 1, eventId: 'ip6' });
    expect((await drawAt(await registered(), '2401:4900:1c2b:55::1')).json.prize.id).toBe('prime');
    expect((await drawAt(await registered(), '2401:4900:1c2b:55:abcd::9')).json.prize.id).toBe(
      'small',
    );
    // 0 = 不限
    await put({ freeHammers: 1, prizes, ipPrizes: 0, eventId: 'ip0' });
    for (let i = 0; i < 3; i++)
      expect((await drawAt(await registered(), ip)).json.prize.id).toBe('prime');
    expect((await put({ ipPrizes: -1 })).status).toBe(400);
    expect((await put({ ipPrizeDays: 0 })).status).toBe(400);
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

describe('实物奖', () => {
  const item = (id: string, pct: number, stock = 1) => ({
    id,
    nameEn: 'Plush toy',
    nameHi: 'खिलौना',
    kind: 'item',
    amount: 0,
    pct,
    stock,
    big: true,
  });
  const ADDR = {
    name: 'Asha Verma',
    phone: '+91 98765-43210',
    line1: '12 MG Road, Flat 4B',
    line2: '',
    city: 'Pune',
    state: 'Maharashtra',
    pin: '411001',
  };
  const claims = (g: G) => t.call('GET', '/festival/claims', { token: g.token });
  const fill = (g: G, id: string, body: Record<string, unknown> = ADDR) =>
    t.call('POST', `/festival/claims/${id}/address`, { token: g.token, ip: freshIp(), body });

  it('实物必须限量、要有名字；保底奖必须是不限量的阳光奖', async () => {
    expect((await put({ prizes: [item('toy', 1, 0), sun('small', 5000, 99)] })).status).toBe(400);
    expect(
      (await put({ prizes: [{ ...item('toy', 1), nameEn: '' }, sun('small', 5000, 99)] })).status,
    ).toBe(400);
    expect((await put({ prizes: [item('toy', 100, 5)] })).status).toBe(400);
    const ok = await put({ prizes: [{ ...item('toy', 1), amount: 999 }, sun('small', 5000, 99)] });
    expect(ok.status).toBe(200);
    // 实物的阳光数固定 0，不会顺带发阳光
    expect(ok.json.prizes[0]).toMatchObject({ kind: 'item', amount: 0, stock: 1 });
  });

  it('旧数据里写成阳光奖的"手机"仍按阳光发，不会生成实物领取记录', async () => {
    await put({
      freeHammers: 1,
      prizes: [{ ...sun('p6', 1, 100), nameEn: 'One Xiaomi 12 mobile phone' }],
    });
    const g = await registered();
    const r = await draw(g);
    expect(r.json).toMatchObject({ ok: true, claimId: null, prize: { kind: 'sun', amount: 1 } });
    expect((await claims(g)).json.items).toHaveLength(0);
  });

  it('砸中实物：不动钱包，生成绑定账号的领取记录；库存出完换保底奖', async () => {
    await put({ freeHammers: 2, prizes: [item('toy', 100, 1), sun('small', 5000, 0)] });
    const a = await registered();
    const b = await registered();
    const before = await balance(a);
    const r = await draw(a);
    expect(r.json).toMatchObject({ ok: true, prize: { id: 'toy', kind: 'item', amount: 0 } });
    expect(r.json.claimId).toBeTruthy();
    expect(r.json.balance).toBe(before);
    expect(await balance(a)).toBe(before);
    expect((await state(a)).json).toMatchObject({ pendingClaims: 1 });
    const mine = await claims(a);
    expect(mine.json.items).toHaveLength(1);
    expect(mine.json.items[0]).toMatchObject({
      id: r.json.claimId,
      prizeEn: 'Plush toy',
      status: 'pending',
      name: null,
    });
    // 只有 1 个：别人再砸只能拿保底奖，也看不到、填不了别人的领取记录
    expect((await draw(b)).json.prize).toMatchObject({ id: 'small', kind: 'sun' });
    expect((await claims(b)).json.items).toHaveLength(0);
    expect((await fill(b, r.json.claimId)).status).toBe(404);
  });

  it('填收货信息：校验、可改；发货后锁定；后台能看到、能发货和拒绝', async () => {
    await put({ freeHammers: 1, prizes: [item('toy', 100, 3), sun('small', 5000, 0)] });
    const g = await registered();
    const id = (await draw(g)).json.claimId as string;
    expect((await fill(g, id, { ...ADDR, phone: 'abc' })).status).toBe(400);
    expect((await fill(g, id, { ...ADDR, line1: 'x' })).status).toBe(400);
    expect((await fill(g, id, { ...ADDR, name: '' })).status).toBe(400);
    // 没填地址的不能标记发货
    const early = await t.call('PUT', `/admin/festival/claims/${id}`, {
      token: ADMIN,
      body: { status: 'shipped' },
    });
    expect(early.status).toBe(400);

    expect((await fill(g, id)).json).toMatchObject({ ok: true, status: 'submitted' });
    expect((await state(g)).json).toMatchObject({ pendingClaims: 0 });
    expect((await fill(g, id, { ...ADDR, city: 'Mumbai' })).json.ok).toBe(true);
    expect((await claims(g)).json.items[0]).toMatchObject({
      status: 'submitted',
      phone: '+919876543210',
      city: 'Mumbai',
    });

    // 后台列表：要管理员；能按状态筛
    expect((await t.call('GET', '/admin/festival/claims')).status).toBe(401);
    const list = await t.call('GET', '/admin/festival/claims?status=submitted', { token: ADMIN });
    const row = list.json.items.find((x: { id: string }) => x.id === id);
    expect(row).toMatchObject({
      name: 'Asha Verma',
      city: 'Mumbai',
      pin: '411001',
      prizeEn: 'Plush toy',
    });
    expect(String(row.playerId)).toMatch(/^\d+$/);
    expect(list.json.counts.submitted).toBeGreaterThanOrEqual(1);

    const ship = await t.call('PUT', `/admin/festival/claims/${id}`, {
      token: ADMIN,
      body: { status: 'shipped', tracking: 'DTDC 12345' },
    });
    expect(ship.json).toMatchObject({ ok: true, status: 'shipped' });
    expect((await claims(g)).json.items[0]).toMatchObject({
      status: 'shipped',
      tracking: 'DTDC 12345',
    });
    // 发货后玩家不能再改地址
    expect((await fill(g, id, { ...ADDR, city: 'Delhi' })).json).toMatchObject({
      ok: false,
      reason: 'locked',
    });
    expect((await claims(g)).json.items[0].city).toBe('Mumbai');
    // 审计日志不记收货信息
    const log = await t.db
      .prepare(
        `SELECT detail FROM admin_audit WHERE action = 'festival.claim' ORDER BY id DESC LIMIT 1`,
      )
      .first<{ detail: string }>();
    expect(log?.detail).not.toContain('Asha');
    const bad = await t.call('PUT', `/admin/festival/claims/${id}`, {
      token: ADMIN,
      body: { status: 'whatever' },
    });
    expect(bad.status).toBe(400);
  });

  it('注销账号后收货信息被清空', async () => {
    await put({ freeHammers: 1, prizes: [item('toy', 100, 3), sun('small', 5000, 0)] });
    const g = await registered();
    const id = (await draw(g)).json.claimId as string;
    await fill(g, id);
    const del = await t.call('POST', '/me/delete', { token: g.token, body: { confirm: 'DELETE' } });
    expect(del.status).toBe(200);
    const row = await t.db
      .prepare('SELECT name, phone, line1, pin, status, note FROM festival_claims WHERE id = ?')
      .bind(id)
      .first();
    expect(row).toEqual({
      name: null,
      phone: null,
      line1: null,
      pin: null,
      status: 'rejected',
      note: 'account deleted',
    });
  });

  it('活动结束或关掉后，中了实物的人还能进来填地址', async () => {
    await put({ freeHammers: 1, prizes: [item('toy', 100, 3), sun('small', 5000, 0)] });
    const g = await registered();
    const other = await registered();
    const id = (await draw(g)).json.claimId as string;
    const cur = (await t.call('GET', '/admin/settings', { token: ADMIN })).json.festival;
    await t.call('PUT', '/admin/settings/festival', {
      token: ADMIN,
      body: { ...cur, enabled: false },
    });
    // 公开配置提示大厅去问一下；只有中奖的人有未完结的奖
    expect((await t.call('GET', '/promo')).json.festival).toEqual({ active: false, testers: true });
    expect((await state(g)).json).toMatchObject({ active: false, pendingClaims: 1, openClaims: 1 });
    expect((await state(other)).json).toMatchObject({
      active: false,
      pendingClaims: 0,
      openClaims: 0,
    });
    expect((await draw(g)).status).toBe(403);
    expect((await fill(g, id)).json.ok).toBe(true);
    expect((await state(g)).json).toMatchObject({ pendingClaims: 0, openClaims: 1 });
  });

  it('线上奖品（会员、话费）：只填充值账号，后台填兑换码后玩家看得到', async () => {
    const card = { ...item('prime', 100, 2), nameEn: 'Prime 1 month', kind: 'digital' };
    expect((await put({ prizes: [{ ...card, stock: 0 }, sun('small', 5000, 0)] })).status).toBe(
      400,
    );
    await put({ freeHammers: 1, prizes: [card, sun('small', 5000, 0)] });
    const g = await registered();
    const before = (await t.call('GET', '/wallet', { token: g.token })).json.balance;
    const r = await draw(g);
    expect(r.json).toMatchObject({ ok: true, prize: { kind: 'digital', amount: 0 } });
    const id = r.json.claimId as string;
    expect((await t.call('GET', '/wallet', { token: g.token })).json.balance).toBe(before);
    // 不用地址，只要账号；太短不收
    expect((await fill(g, id, { account: 'a' })).status).toBe(400);
    expect((await fill(g, id, { account: ' 98765 43210 ', remark: 'Jio' })).json.ok).toBe(true);
    const mine = (await t.call('GET', '/festival/claims', { token: g.token })).json.items[0];
    expect(mine).toMatchObject({
      kind: 'digital',
      status: 'submitted',
      name: '98765 43210',
      line1: 'Jio',
    });
    const list = (await t.call('GET', '/admin/festival/claims?status=submitted', { token: ADMIN }))
      .json;
    expect(list.items[0]).toMatchObject({ id, kind: 'digital', name: '98765 43210' });
    await t.call('PUT', `/admin/festival/claims/${id}`, {
      token: ADMIN,
      body: { status: 'shipped', tracking: 'CODE-1234' },
    });
    expect(
      (await t.call('GET', '/festival/claims', { token: g.token })).json.items[0],
    ).toMatchObject({
      status: 'shipped',
      tracking: 'CODE-1234',
    });
  });

  it('兑奖链接：只收 https 网址；只告诉中奖的人，公开奖品表里没有', async () => {
    const link = 'https://example.com/claim?p=1';
    const card = { ...item('prime', 100, 2), kind: 'digital' };
    for (const bad of ['http://example.com', 'javascript:alert(1)', 'example.com', 5])
      expect(
        (await put({ prizes: [{ ...card, claimUrl: bad }, sun('small', 5000, 0)] })).status,
      ).toBe(400);
    await put({ freeHammers: 1, prizes: [{ ...card, claimUrl: link }, sun('small', 5000, 0)] });
    const g = await registered();
    const st = (await state(g)).json;
    expect(JSON.stringify(st.prizes)).not.toContain('example.com');
    const r = await draw(g);
    expect(r.json.prize).toMatchObject({ id: 'prime', claimUrl: link });
    expect(
      (await t.call('GET', '/festival/claims', { token: g.token })).json.items[0],
    ).toMatchObject({
      claimUrl: link,
    });
    // 阳光奖也可以带链接；没填就是空
    await put({
      eventId: 'egg-link',
      freeHammers: 1,
      prizes: [sun('small', 5000, 100, { claimUrl: link })],
    });
    expect((await draw(await registered())).json.prize.claimUrl).toBe(link);
    await put({ eventId: 'egg-nolink', freeHammers: 1, prizes: [sun('small', 5000, 100)] });
    expect((await draw(await registered())).json.prize.claimUrl).toBe('');
  });

  it('游客中的奖：关掉再回来还在；注册后还在；登录到已有账号后跟着走', async () => {
    await put({
      freeHammers: 1,
      registeredOnly: false,
      prizes: [item('toy', 100, 5), sun('small', 5000, 0)],
    });
    // 游客中奖，没填地址就走了：状态里一直有未领的奖
    const g = await t.guest();
    const id = (await draw(g)).json.claimId as string;
    expect((await state(g)).json).toMatchObject({ pendingClaims: 1, openClaims: 1 });
    expect((await t.call('GET', '/festival/claims', { token: g.token })).json.items[0].id).toBe(id);
    // 原地注册（游客升级）：还是同一个账号
    const up = await t.call('POST', '/auth/password/register', {
      token: g.token,
      ip: freshIp(),
      body: { password: 'secret-pass-123' },
    });
    expect(up.json.userId).toBe(g.userId);
    expect(
      (await t.call('GET', '/festival/claims', { token: up.json.token })).json.items,
    ).toHaveLength(1);

    // 另一个游客中奖后，登录到已有的账号：奖品并过去
    const old = await t.call('POST', '/auth/password/register', {
      ip: freshIp(),
      body: { password: 'secret-pass-123' },
    });
    const g2 = await t.guest();
    const id2 = (await draw(g2)).json.claimId as string;
    const login = await t.call('POST', '/auth/password/login', {
      token: g2.token,
      ip: freshIp(),
      body: { loginId: old.json.loginId, password: 'secret-pass-123' },
    });
    expect(login.status).toBe(200);
    expect(login.json.userId).toBe(old.json.userId);
    const mine = (await t.call('GET', '/festival/claims', { token: login.json.token })).json.items;
    expect(mine.map((c: { id: string }) => c.id)).toEqual([id2]);
    expect((await fill({ userId: login.json.userId, token: login.json.token }, id2)).json.ok).toBe(
      true,
    );
  });

  it('连点时实物也只出一个', async () => {
    await put({
      freeHammers: 1,
      hammersPerDay: 1,
      prizes: [item('toy', 100, 5), sun('small', 5000, 0)],
    });
    const g = await registered();
    const rs = await Promise.all(Array.from({ length: 8 }, () => draw(g)));
    expect(rs.filter((r) => r.json.ok).length).toBe(1);
    expect((await claims(g)).json.items).toHaveLength(1);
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
