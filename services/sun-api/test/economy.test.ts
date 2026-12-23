import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup();
});
afterAll(() => t.dispose());

let n = 0;
let ipN = 0;
const freshIp = () => `10.9.${Math.floor(ipN / 250)}.${ipN++ % 250}`;
const cid = () => `play-test-${n++}-${Math.random().toString(36).slice(2, 10)}`;

type G = { userId: string; token: string };

/** 直接注册一个账号（ID + 密码） */
async function registered(): Promise<G> {
  const r = await t.call('POST', '/auth/password/register', {
    ip: freshIp(),
    body: { password: 'secret-pass-123' },
  });
  expect(r.status).toBe(200);
  return { userId: r.json.userId, token: r.json.token };
}

const wallet = async (g: G) => (await t.call('GET', '/wallet', { token: g.token })).json;
const start = (g: G, gameId = 'jet', extra: Record<string, unknown> = {}) =>
  t.call('POST', '/play/start', {
    token: g.token,
    ip: freshIp(),
    body: { gameId, clientPlayId: cid(), ...extra },
  });
const end = (g: G, playId: string, score = 100, level = 1) =>
  t.call('POST', '/play/end', { token: g.token, body: { playId, score, level } });
const setUser = (userId: string, sql: string, ...args: unknown[]) =>
  t.db
    .prepare(`UPDATE users SET ${sql} WHERE id = ?`)
    .bind(...args, userId)
    .run();
/** 把一局的开始时间往前挪（模拟玩了多久） */
const agePlay = (playId: string, sec: number) =>
  t.db
    .prepare('UPDATE plays SET started_at = started_at - ? WHERE id = ?')
    .bind(sec * 1000, playId)
    .run();
const putEconomy = (patch: Record<string, unknown>) =>
  t.call('PUT', '/admin/settings/economy', { token: ADMIN, body: patch });

beforeEach(async () => {
  await t.db.prepare(`DELETE FROM app_settings WHERE key = 'economy'`).run();
});

describe('阳光桶和开局费', () => {
  it('新用户桶是满的；前 3 局免费，不动桶和钱包', async () => {
    const g = await t.guest();
    const w = await wallet(g);
    expect(w).toMatchObject({
      balance: 0,
      bucket: { amount: 30_000, cap: 30_000, perMin: 100, fullAt: null },
      play: { fee: 5000, freeLeft: 3, refundSec: 15 },
      daily: { amount: 10_000, claimable: false },
      vip: null,
    });
    for (let i = 0; i < 3; i++) {
      const r = await start(g);
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({
        fee: 0,
        free: true,
        fromBucket: 0,
        fromWallet: 0,
        freeLeft: 2 - i,
        bucket: { amount: 30_000 },
        xp: { earned: 0 },
      });
    }
    expect((await wallet(g)).play.freeLeft).toBe(0);
  });

  it('桶恢复到半路（不是整数阳光）时开局，钱包、桶、流水仍是整数', async () => {
    const g = await t.fundedGuest(7_000);
    // 过了 12.3456 分钟：恢复 1234.56，只能算 1234
    await setUser(
      g.userId,
      'free_plays_used = 3, bucket = 0.75, bucket_at = ?',
      Date.now() - 740_736,
    );
    const r = await start(g);
    expect(r.status).toBe(200);
    expect(r.json.fromBucket + r.json.fromWallet).toBe(5000);
    for (const n of [r.json.fromBucket, r.json.fromWallet, r.json.balance, r.json.bucket.amount])
      expect(Number.isInteger(n)).toBe(true);
    const row = await t.db
      .prepare('SELECT typeof(balance) b, typeof(bucket) k, typeof(xp) x FROM users WHERE id = ?')
      .bind(g.userId)
      .first();
    expect(row).toEqual({ b: 'integer', k: 'integer', x: 'integer' });
  });

  it('第 4 局起每局 5000：先扣桶，桶不够扣钱包（记一笔 spend / play），都不够是 INSUFFICIENT', async () => {
    const g = await t.fundedGuest(7_000);
    await setUser(g.userId, 'free_plays_used = 3');
    const now = Date.now();
    const r1 = await start(g);
    expect(r1.json).toMatchObject({
      fee: 5000,
      free: false,
      fromBucket: 5000,
      fromWallet: 0,
      balance: 7_000,
      bucket: { amount: 25_000, cap: 30_000 },
      xp: { earned: 50, total: 50, level: 1, leveledUp: false },
    });
    expect(r1.json.bucket.fullAt).toBeGreaterThan(now + 49 * 60_000);
    expect(r1.json.bucket.fullAt).toBeLessThan(now + 51 * 60_000);

    // 桶里只剩 2000：桶 2000 + 钱包 3000
    await setUser(g.userId, 'bucket = 2000, bucket_at = ?', Date.now() + 60_000);
    const r2 = await start(g);
    expect(r2.json).toMatchObject({ fromBucket: 2000, fromWallet: 3000, balance: 4_000 });
    expect(r2.json.bucket.amount).toBeLessThan(5);
    const led = await t.call('GET', `/admin/ledger?userId=${g.userId}`, { token: ADMIN });
    expect(led.json.items[0]).toMatchObject({
      type: 'spend',
      amount: -3000,
      balanceAfter: 4_000,
      item: 'play',
      gameId: 'jet',
    });

    // 桶 0 + 钱包 4000 < 5000
    await setUser(g.userId, 'bucket = 0, bucket_at = ?', Date.now() + 60_000);
    const r3 = await start(g);
    expect(r3.status).toBe(402);
    expect(r3.json.error).toBe('INSUFFICIENT');
    expect(r3.json).toMatchObject({ fee: 5000, balance: 4_000 });
    // 还差 1000，每分钟 100 → 约 10 分钟后
    expect(r3.json.nextPlayAt - Date.now()).toBeGreaterThan(9 * 60_000);
    expect(r3.json.nextPlayAt - Date.now()).toBeLessThan(11 * 60_000);
    expect((await wallet(g)).balance).toBe(4_000);
  });

  it('桶按时间恢复，每分钟 100，到上限为止；离线也恢复', async () => {
    const g = await t.guest();
    await setUser(g.userId, 'bucket = 1000, bucket_at = ?', Date.now() - 30 * 60_000);
    expect((await wallet(g)).bucket.amount).toBeGreaterThanOrEqual(4000);
    expect((await wallet(g)).bucket.amount).toBeLessThan(4010);
    await setUser(g.userId, 'bucket = 1000, bucket_at = ?', Date.now() - 3 * 86_400_000);
    expect((await wallet(g)).bucket).toMatchObject({ amount: 30_000, fullAt: null });
  });

  it('同一个 clientPlayId 重发不重复扣；并发开局不会把桶扣成负数', async () => {
    const g = await t.guest();
    await setUser(
      g.userId,
      'free_plays_used = 3, bucket = 12000, bucket_at = ?',
      Date.now() + 60_000,
    );
    const body = { gameId: 'jet', clientPlayId: cid() };
    const a = await t.call('POST', '/play/start', { token: g.token, body });
    const b = await t.call('POST', '/play/start', { token: g.token, body });
    expect(b.json.playId).toBe(a.json.playId);
    expect((await wallet(g)).bucket.amount).toBeLessThan(7_010);
    expect(
      (await t.call('POST', '/play/start', { token: g.token, body: { ...body, gameId: 'sadak' } }))
        .status,
    ).toBe(409);

    // 桶里约 7000，钱包 0：6 个并发只有 1 个能成
    const rs = await Promise.all(Array.from({ length: 6 }, () => start(g)));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    expect(rs.filter((r) => r.status === 402)).toHaveLength(5);
    const w = await wallet(g);
    expect(w.bucket.amount).toBeGreaterThanOrEqual(2000);
    expect(w.bucket.amount).toBeLessThan(2010);
    expect(w.balance).toBe(0);
  });

  it('竞猜游戏不收开局费（不能开局）；封禁账号不能开局', async () => {
    const g = await t.guest();
    expect((await start(g, 'hilo')).status).toBe(400);
    expect((await start(g, 'mines-max')).status).toBe(400);
    await setUser(g.userId, `status = 'banned'`);
    expect((await start(g)).status).toBe(403);
  });

  it('15 秒内可以退还：桶、钱包、免费次数、经验都原路退回；超时或已结束不退', async () => {
    const g = await t.fundedGuest(10_000);
    // 免费局退免费次数
    const f = await start(g);
    const rf = await t.call('POST', '/play/refund', {
      token: g.token,
      body: { playId: f.json.playId },
    });
    expect(rf.json).toMatchObject({ refunded: true, freeLeft: 3 });

    await setUser(
      g.userId,
      'free_plays_used = 3, bucket = 2000, bucket_at = ?',
      Date.now() + 60_000,
    );
    const p = await start(g);
    expect(p.json).toMatchObject({ fromBucket: 2000, fromWallet: 3000, balance: 7_000 });
    expect((await wallet(g)).vip).toBeNull();
    const r = await t.call('POST', '/play/refund', {
      token: g.token,
      body: { playId: p.json.playId },
    });
    expect(r.json).toMatchObject({ refunded: true, balance: 10_000 });
    expect(r.json.bucket.amount).toBeGreaterThanOrEqual(2000);
    expect(r.json.bucket.amount).toBeLessThan(2010);
    const row = await t.db
      .prepare('SELECT xp FROM users WHERE id = ?')
      .bind(g.userId)
      .first<{ xp: number }>();
    expect(row?.xp).toBe(0);
    const led = await t.call('GET', `/admin/ledger?userId=${g.userId}`, { token: ADMIN });
    expect(led.json.items[0]).toMatchObject({ type: 'adjust', amount: 3000, balanceAfter: 10_000 });
    // 退过的局不能再退、不能结算出经验
    expect(
      (await t.call('POST', '/play/refund', { token: g.token, body: { playId: p.json.playId } }))
        .json.refunded,
    ).toBe(false);
    expect((await end(g, p.json.playId)).json.xp.earned).toBe(0);

    // 超过 15 秒不退
    const late = await start(g);
    await agePlay(late.json.playId, 16);
    expect(
      (await t.call('POST', '/play/refund', { token: g.token, body: { playId: late.json.playId } }))
        .json.refunded,
    ).toBe(false);
    // 别人的局不能退
    const other = await t.guest();
    const mine = await start(g);
    expect(
      (
        await t.call('POST', '/play/refund', {
          token: other.token,
          body: { playId: mine.json.playId },
        })
      ).json.refunded,
    ).toBe(false);
  });
});

describe('经验和个人成绩', () => {
  it('玩完一局 +50、破纪录 +50、每日首局 +200；不满 15 秒不给"玩完"经验', async () => {
    const g = await t.guest();
    await setUser(g.userId, 'free_plays_used = 3');
    const p1 = await start(g);
    expect(p1.json.xp.earned).toBe(50); // 开局费 5000 → 50
    await agePlay(p1.json.playId, 60);
    const e1 = await end(g, p1.json.playId, 500, 2);
    expect(e1.json).toEqual({
      ok: true,
      best: { score: 500, level: 2, time: null, newBest: true },
      xp: {
        earned: 300,
        total: 350,
        level: 2,
        leveledUp: true,
        parts: { finish: 50, record: 50, firstOfDay: 200 },
      },
    });
    // 重复结算只生效一次
    expect((await end(g, p1.json.playId, 900, 3)).json).toMatchObject({
      best: { score: 500, level: 2, time: null, newBest: false },
      xp: { earned: 0, total: 350 },
    });

    // 第二局：没破纪录、不是首局
    const p2 = await start(g);
    await agePlay(p2.json.playId, 60);
    expect((await end(g, p2.json.playId, 400, 2)).json).toMatchObject({
      best: { score: 500, level: 2, time: null, newBest: false },
      xp: { earned: 50, total: 450, parts: { finish: 50, record: 0, firstOfDay: 0 } },
    });

    // 第三局：5 秒就结束，但破了纪录 → 只有破纪录的 50
    const p3 = await start(g);
    await agePlay(p3.json.playId, 5);
    expect((await end(g, p3.json.playId, 600, 2)).json).toMatchObject({
      best: { score: 600, level: 2, time: null, newBest: true },
      xp: { earned: 50, parts: { finish: 0, record: 50, firstOfDay: 0 } },
    });
    const best = await t.db
      .prepare('SELECT best_score, best_level, plays FROM game_bests WHERE user_id = ?')
      .bind(g.userId)
      .first();
    expect(best).toEqual({ best_score: 600, best_level: 2, plays: 3 });
  });

  it('分数超出该游戏上限的局：不记成绩、不给经验', async () => {
    const g = await t.guest();
    const p = await start(g);
    await agePlay(p.json.playId, 60);
    const e = await end(g, p.json.playId, Number.MAX_SAFE_INTEGER, 1);
    expect(e.json).toMatchObject({
      ok: false,
      best: { score: 0, time: null, newBest: false },
      xp: { earned: 0 },
    });
    expect((await end(g, 'p_nope')).status).toBe(404);
  });

  it('买道具和竞猜下注同样给经验：每 1000 得 10，不设上限', async () => {
    const g = await t.fundedGuest(1_000_000);
    await t.call('PUT', '/admin/prices', {
      token: ADMIN,
      body: { gameId: 'jet', items: [{ item: 'revive', price: 12_000 }] },
    });
    const s = await t.call('POST', '/spend', {
      token: g.token,
      body: { gameId: 'jet', item: 'revive', clientOrderId: cid() },
    });
    expect(s.status).toBe(200);
    expect(s.json.xp).toEqual({ earned: 120, total: 120, level: 1, leveledUp: false });

    const stake = 5000;
    const r = await t.call('POST', '/rounds/start', {
      token: g.token,
      body: { gameId: 'hilo', clientRoundId: cid(), params: { stake } },
    });
    expect(r.status).toBe(200);
    const row = await t.db
      .prepare('SELECT xp FROM users WHERE id = ?')
      .bind(g.userId)
      .first<{ xp: number }>();
    expect(row?.xp).toBe(120 + Math.floor(stake / 100));
  });
});

describe('每日登录和注册奖励', () => {
  it('每日登录 1 万：只给注册账号，印度时间每天一次', async () => {
    const guest = await t.guest();
    expect(
      (await t.call('POST', '/daily/claim', { token: guest.token, body: {} })).json,
    ).toMatchObject({ granted: false, reason: 'guest' });

    const u = await registered();
    expect((await wallet(u)).daily).toMatchObject({ amount: 10_000, claimable: true });
    const c = await t.call('POST', '/daily/claim', { token: u.token, body: {} });
    expect(c.json).toMatchObject({ granted: true, amount: 10_000, balance: 10_000 });
    expect(c.json.nextAt).toBeGreaterThan(Date.now());
    expect(c.json.nextAt - Date.now()).toBeLessThanOrEqual(86_400_000);
    // 印度时间 0 点 = UTC 18:30
    expect(new Date(c.json.nextAt).toISOString()).toMatch(/T18:30:00\.000Z$/);
    expect((await wallet(u)).daily.claimable).toBe(false);
    const again = await Promise.all(
      Array.from({ length: 4 }, () => t.call('POST', '/daily/claim', { token: u.token, body: {} })),
    );
    expect(again.every((r) => r.json.granted === false && r.json.reason === 'already')).toBe(true);
    expect((await wallet(u)).balance).toBe(10_000);

    // 昨天领过的不影响今天
    const v = await registered();
    const day = Math.floor((Date.now() + 330 * 60_000) / 86_400_000);
    await t.db
      .prepare(
        `INSERT INTO ledger (user_id, type, amount, balance_after, ref, created_at) VALUES (?, 'bonus', 10000, 0, ?, 0)`,
      )
      .bind(v.userId, `daily:${v.userId}:${day - 1}`)
      .run();
    expect((await t.call('POST', '/daily/claim', { token: v.token, body: {} })).json.granted).toBe(
      true,
    );
  });

  it('注册奖励默认 5 万', async () => {
    await t.db.prepare(`DELETE FROM app_settings WHERE key = 'bonus'`).run();
    const r = await t.call('POST', '/auth/password/register', {
      ip: freshIp(),
      body: { password: 'secret-pass-123' },
    });
    expect(r.json.bonus).toMatchObject({ granted: true, amount: 50_000, balance: 50_000 });
    await t.db
      .prepare(
        `INSERT INTO app_settings (key, value, updated_at) VALUES ('bonus', '{"guestStart":0,"register":0}', 0)`,
      )
      .run();
  });
});

describe('后台经营参数', () => {
  it('改了立即生效；校验范围；要管理员', async () => {
    expect((await putEconomy({ playFee: -1 })).status).toBe(400);
    expect((await putEconomy({ feeExempt: ['Bad Id'] })).status).toBe(400);
    expect((await t.call('PUT', '/admin/settings/economy', { body: { playFee: 1 } })).status).toBe(
      401,
    );
    const put = await putEconomy({
      playFee: 2000,
      freeRounds: 0,
      bucketCap: 10_000,
      bucketPerMin: 50,
      dailyLogin: 0,
      xpPer1000: 20,
    });
    expect(put.status).toBe(200);
    const g = await t.guest();
    expect(await wallet(g)).toMatchObject({
      bucket: { amount: 10_000, cap: 10_000, perMin: 50 },
      play: { fee: 2000, freeLeft: 0 },
      daily: { amount: 0, claimable: false },
    });
    const r = await start(g);
    expect(r.json).toMatchObject({ fee: 2000, fromBucket: 2000, xp: { earned: 40 } });
    // 把某个游戏设成免开局费
    await putEconomy({ feeExempt: ['jet'] });
    expect((await start(g, 'jet')).status).toBe(400);
  });
});

describe('好友互转的转出门槛', () => {
  it('转出方账号要满 7 天且玩满 20 局', async () => {
    await t.db.prepare(`DELETE FROM settings WHERE key = 'transfers'`).run();
    const a = await t.fundedGuest(100_000);
    const b = await t.guest();
    const codeOf = async (g: G) =>
      (await t.call('GET', '/friends', { token: g.token })).json.code as string;
    const cb = await codeOf(b);
    await t.call('POST', '/friends/request', { token: a.token, body: { code: cb } });
    await t.call('POST', '/friends/respond', {
      token: b.token,
      body: { code: await codeOf(a), accept: true },
    });
    const old = Date.now() - 2 * 86_400_000;
    await t.db.prepare('UPDATE friends SET since = ?').bind(old).run();
    await setUser(a.userId, 'created_at = ?', old);
    await setUser(b.userId, 'created_at = ?', old);
    const send = () =>
      t.call('POST', '/transfers', {
        token: a.token,
        body: { toCode: cb, amount: 10_000, clientTransferId: cid() },
      });
    // 账号才 2 天
    const r1 = await send();
    expect(r1.json.error).toBe('TRANSFER_TOO_SOON');
    expect(r1.json.availableAt).toBeGreaterThan(Date.now() + 4 * 86_400_000);
    // 满 7 天但没玩够
    await setUser(a.userId, 'created_at = ?', Date.now() - 8 * 86_400_000);
    const r2 = await send();
    expect(r2.json.error).toBe('TRANSFER_TOO_SOON');
    expect(r2.json).toMatchObject({ reason: 'plays', plays: 0, minPlays: 20 });
    const ov = await t.call('GET', '/friends', { token: a.token });
    expect(ov.json.transfer).toMatchObject({ minPlays: 20, plays: 0 });
    // 玩满 20 局
    for (let i = 0; i < 20; i++)
      await t.db
        .prepare(
          `INSERT INTO plays (id, user_id, client_play_id, game_id, started_at, ended_at) VALUES (?, ?, ?, 'jet', 1, 2)`,
        )
        .bind(`p_seed_${i}`, a.userId, `seed-${i}`)
        .run();
    const r3 = await send();
    expect(r3.status).toBe(200);
    expect(r3.json.balance).toBe(90_000);
    await t.db
      .prepare(
        `INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('transfers', '{"senderMinHours":0,"senderMinPlays":0}', 0)`,
      )
      .run();
  });
});

describe('迁移 0026 的老玩家换算', () => {
  it('经验 = 累计消耗 ÷ 100，各级旧门槛换算后都不低于新门槛（不降级）', async () => {
    const { RANKS, rankLevelFor, vipLevelFor, VIP_TIERS } = await import('@khelo/sun-vip');
    for (const tier of VIP_TIERS)
      expect(rankLevelFor(tier.minSpent / 100)).toBeGreaterThanOrEqual(vipLevelFor(tier.minSpent));
    expect(RANKS.map((r) => 30_000 + r.bucketBonus)).toEqual([
      30_000, 32_000, 35_000, 40_000, 45_000, 50_000, 60_000, 70_000, 80_000, 100_000,
    ]);
  });
});
