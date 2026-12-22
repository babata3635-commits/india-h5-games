import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dayStart, settleDue, weekStart } from '../src/leaderboard';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup({ OTP_TEST_MODE: 'true', LEADERBOARD_CACHE_SEC: '0' });
  // 迁移 0028 把消耗榜停止时间设成了跑迁移当天结束；这里测停止前的老行为
  await t.db.prepare(`DELETE FROM app_settings WHERE key = 'records'`).run();
});
afterAll(() => t.dispose());

let n = 0;
let ipN = 0;
const freshIp = () => `10.9.${Math.floor(ipN / 250)}.${ipN++ % 250}`;

async function registered(nickname?: string) {
  const g = await t.guest();
  const env = { LIMITS_JSON: JSON.stringify({ otpResendSec: 0 }) };
  const s = await t.call('POST', '/auth/otp/send', {
    body: { channel: 'email', target: `lb${n++}@example.com` },
    ip: freshIp(),
    env,
  });
  const v = await t.call('POST', '/auth/otp/verify', {
    token: g.token,
    body: { otpId: s.json.otpId, code: s.json.devCode },
    ip: freshIp(),
  });
  expect(v.status).toBe(200);
  const token = v.json.token as string;
  if (nickname) await t.call('PUT', '/me', { token, body: { nickname, avatar: '🦁' } });
  return { userId: g.userId, token };
}

const add = (userId: string, type: string, amount: number, at = Date.now()) =>
  t.db
    .prepare(
      `INSERT INTO ledger (user_id, type, amount, balance_after, ref, created_at) VALUES (?, ?, ?, 0, ?, ?)`,
    )
    .bind(userId, type, amount, `lb-${Math.random()}`, at)
    .run()
    // 花 Sun 给经验（每 1000 得 10），军衔按经验定
    .then(() =>
      type === 'spend' || type === 'bet'
        ? t.db
            .prepare('UPDATE users SET xp = xp + ? WHERE id = ?')
            .bind(Math.floor(-amount / 100), userId)
            .run()
        : undefined,
    );

describe('消耗排行榜', () => {
  it('日榜从印度时间 0 点、周榜从周一 0 点开始', () => {
    // 2026-12-19 是周六；IST 周一 12-14 00:00 = UTC 12-13 18:30
    expect(weekStart(Date.UTC(2026, 11, 19, 9, 0))).toBe(Date.UTC(2026, 11, 13, 18, 30));
    // 周一凌晨 IST 01:00（UTC 周日 19:30）算新的一周
    expect(weekStart(Date.UTC(2026, 11, 20, 19, 30))).toBe(Date.UTC(2026, 11, 20, 18, 30));
    expect(dayStart(Date.UTC(2026, 11, 19, 9, 0))).toBe(Date.UTC(2026, 11, 18, 18, 30));
    expect(dayStart(Date.UTC(2026, 11, 19, 18, 29))).toBe(Date.UTC(2026, 11, 18, 18, 30));
    expect(dayStart(Date.UTC(2026, 11, 19, 18, 30))).toBe(Date.UTC(2026, 11, 19, 18, 30));
  });

  it('按道具消耗 + 竞猜下注（赢回的不抵扣）排前八，排除游客和被封禁用户，带名次奖励和自己的名次', async () => {
    const users = [];
    for (let i = 0; i < 10; i++) {
      const u = await registered(`P${i}`);
      await add(u.userId, 'spend', -(i + 1) * 10_000);
      users.push(u);
    }
    // P0 下注 300k（赢回 100k 不抵扣）→ 310k 第一；P1 下注 5k、赢回 500k → 25k
    await add(users[0]!.userId, 'bet', -300_000);
    await add(users[0]!.userId, 'win', 100_000);
    await add(users[1]!.userId, 'bet', -5_000);
    await add(users[1]!.userId, 'win', 500_000);
    // 游客消耗再多也不上榜
    const g = await t.guest();
    await add(g.userId, 'spend', -9_000_000);
    // 被拉黑的不上榜
    const bad = await registered('Bad');
    await add(bad.userId, 'spend', -5_000_000);
    expect(
      (
        await t.call('POST', `/admin/users/${bad.userId}/ban`, {
          token: ADMIN,
          body: { reason: '刷' },
        })
      ).status,
    ).toBe(200);
    // 昨天的消耗不算今天的日榜（如果今天是周一，也不算本周）
    const old = await registered('Old');
    await add(old.userId, 'spend', -1_000_000, dayStart(Date.now()) - 1000);

    const d = await t.call('GET', '/leaderboard/spend?period=day', { token: users[1]!.token });
    expect(d.status).toBe(200);
    expect(d.json.rewards).toEqual([
      500_000, 200_000, 100_000, 50_000, 50_000, 50_000, 50_000, 50_000,
    ]);
    expect(d.json.top.map((e: { name: string }) => e.name)).toEqual([
      'P0',
      'P9',
      'P8',
      'P7',
      'P6',
      'P5',
      'P4',
      'P3',
    ]);
    expect(d.json.top[0]).toEqual({
      rank: 1,
      playerId: expect.stringMatching(/^[1-9]\d{7}$/),
      name: 'P0',
      avatar: '🦁',
      level: 4, // 31 万消耗 = 3100 经验
      spent: 310_000,
      reward: 500_000,
      isMe: false,
    });
    expect(d.json.endsAt - d.json.since).toBe(86_400_000);
    expect(JSON.stringify(d.json)).not.toContain('u_');
    // P1 = 20k 道具 + 5k 下注，排第 10
    expect(d.json.me).toEqual({ rank: 10, spent: 25_000 });

    const w = await t.call('GET', '/leaderboard/spend?period=week', { token: old.token });
    expect(w.json.top[1]).toMatchObject({ reward: 2_000_000 });
    expect(w.json.rewards[0]).toBe(3_000_000);

    // 不登录也能看，没有 me；游客 token 也没有 me
    expect((await t.call('GET', '/leaderboard/spend')).json).toMatchObject({
      period: 'day',
      me: null,
    });
    expect((await t.call('GET', '/leaderboard/spend', { token: g.token })).json.me).toBeNull();
    // 注册了但没消耗：me 有，名次为 null
    const idle = await registered('Idle');
    expect((await t.call('GET', '/leaderboard/spend', { token: idle.token })).json.me).toEqual({
      rank: null,
      spent: 0,
    });
  });

  it('周期结束后给前八名发专属 Key：只结算一次、只有本人能兑换、不加 VIP 赠送', async () => {
    const now = Date.now();
    const yStart = dayStart(now) - 86_400_000;
    const a = await registered('Winner');
    const b = await registered('Second');
    // 让 a 有 VIP 等级（累计消耗），但奖励 Key 不享受加赠
    await add(a.userId, 'spend', -2_000_000, yStart + 1000);
    await add(b.userId, 'spend', -1_500_000, yStart + 2000);
    // 用一个干净的环境结算，避开前面测试里写的昨天的数据
    await t.db.prepare(`DELETE FROM leaderboard_rewards`).run();
    await t.db.prepare(`DELETE FROM leaderboard_settlements`).run();
    const r1 = await settleDue(t.env, now);
    expect(r1.find((r) => r.period === 'day')).toMatchObject({ settled: true });
    const again = await settleDue(t.env, now);
    expect(again.every((r) => !r.settled)).toBe(true);

    const mine = await t.call('GET', '/me/rewards', { token: a.token });
    const dayReward = mine.json.rewards.find((r: { period: string }) => r.period === 'day');
    expect(dayReward).toMatchObject({
      rank: 1,
      amount: 500_000,
      spent: 2_000_000,
      status: 'ready',
    });
    expect(dayReward.code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(dayReward.periodStart).toBe(yStart);

    // 别人拿到这个 Key 也兑换不了
    const r = await t.call('POST', '/keys/redeem', {
      token: b.token,
      body: { code: dayReward.code },
    });
    expect(r.json.error).toBe('KEY_INVALID');
    // 别人也领不了这条奖励
    expect(
      (await t.call('POST', `/me/rewards/${dayReward.id}/claim`, { token: b.token })).status,
    ).toBe(404);

    const before = (await t.call('GET', '/wallet', { token: a.token })).json;
    expect(before.vip.redeemBonusPct).toBeGreaterThan(0);
    const claim = await t.call('POST', `/me/rewards/${dayReward.id}/claim`, { token: a.token });
    expect(claim.json).toMatchObject({ credited: 500_000 });
    expect(claim.status).toBe(200);
    expect(claim.json.credited).toBe(500_000);
    expect(claim.json.balance).toBe(before.balance + 500_000); // 没有 VIP 加赠
    const second = await t.call('POST', `/me/rewards/${dayReward.id}/claim`, { token: a.token });
    expect(second.json.error).toBe('KEY_USED');
    const after = await t.call('GET', '/me/rewards', { token: a.token });
    expect(after.json.rewards.find((x: { id: string }) => x.id === dayReward.id).status).toBe(
      'redeemed',
    );

    // 第二名 20 万
    const bR = (await t.call('GET', '/me/rewards', { token: b.token })).json.rewards;
    expect(bR.find((x: { period: string }) => x.period === 'day')).toMatchObject({
      rank: 2,
      amount: 200_000,
    });

    // 后台：发奖记录只显示 Key 末 4 位
    const adm = await t.call('GET', '/admin/leaderboard/rewards', { token: ADMIN });
    expect(adm.status).toBe(200);
    expect(adm.json.rewards.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(adm.json.rewards)).not.toContain(dayReward.code);
    expect(adm.json.settlements.find((s: { period: string }) => s.period === 'day')).toMatchObject({
      winners: expect.any(Number),
    });
  });

  it('后台可以改奖励额度', async () => {
    const put = await t.call('PUT', '/admin/leaderboard/rewards', {
      token: ADMIN,
      body: { day: [1000, 500] },
    });
    expect(put.json.table.day).toEqual([1000, 500]);
    expect(put.json.table.week[0]).toBe(3_000_000);
    expect(
      (await t.call('PUT', '/admin/leaderboard/rewards', { token: ADMIN, body: { day: [1, -2] } }))
        .status,
    ).toBe(400);
    const d = await t.call('GET', '/leaderboard/spend?period=day');
    expect(d.json.rewards).toEqual([1000, 500]);
    expect(d.json.top[2]?.reward ?? 0).toBe(0);
  });
});

describe('排行榜人气（虚拟玩家）', () => {
  it('打开后混进前八显示、自己的名次跟着变；不参加结算；关掉就没了', async () => {
    const me = await registered('RealOne');
    await add(me.userId, 'spend', -50_000_000);
    const before = (await t.call('GET', '/leaderboard/spend?period=day', { token: me.token })).json;
    const put = await t.call('PUT', '/admin/settings/hype', {
      token: ADMIN,
      body: { leaderboard: true, leaderboardBots: 8, leaderboardTopDay: 1_000_000_000 },
    });
    expect(put.status).toBe(200);
    // 大厅公开配置里不带榜单参数
    expect((await t.call('GET', '/promo')).json.hype).toEqual({ enabled: false });
    const on = (await t.call('GET', '/leaderboard/spend?period=day', { token: me.token })).json;
    const bots = on.top.filter((e: { playerId: string }) => e.playerId.startsWith('999'));
    expect(bots.length).toBeGreaterThan(0);
    // 虚拟玩家能点开资料卡，但不收好友申请
    const card = await t.call('GET', `/players/${bots[0].playerId}`, { token: me.token });
    expect(card.status).toBe(200);
    expect(card.json).toMatchObject({ name: bots[0].name, relation: 'closed', registered: true });
    expect(
      (
        await t.call('POST', '/friends/request', {
          token: me.token,
          body: { code: bots[0].playerId },
        })
      ).status,
    ).toBe(404);
    expect(on.top).toHaveLength(8);
    expect(on.top.map((e: { rank: number }) => e.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const spends = on.top.map((e: { spent: number }) => e.spent);
    expect([...spends].sort((a, b) => b - a)).toEqual(spends);
    expect(on.me.rank).toBeGreaterThan(before.me.rank);
    // 结算只看真实账本：结算出来的名单里没有虚拟玩家
    const now = Date.now() + 86_400_000;
    await t.db.prepare(`DELETE FROM leaderboard_rewards`).run();
    await t.db.prepare(`DELETE FROM leaderboard_settlements`).run();
    await settleDue(t.env, now);
    const won = await t.db
      .prepare(
        `SELECT rank, user_id FROM leaderboard_rewards WHERE period = 'day' AND period_start = ? ORDER BY rank`,
      )
      .bind(dayStart(Date.now()))
      .all<{ rank: number; user_id: string }>();
    // 真实玩家按真实名次领奖（第一名是真实第一，不会被虚拟玩家挤掉）
    expect(won.results.length).toBeGreaterThan(0);
    expect(won.results[0]!.rank).toBe(1);
    expect(won.results[0]!.user_id).toBe(me.userId);
    expect(before.me.rank).toBe(1);

    await t.call('PUT', '/admin/settings/hype', { token: ADMIN, body: { leaderboard: false } });
    const off = (await t.call('GET', '/leaderboard/spend?period=day', { token: me.token })).json;
    expect(off.top.every((e: { playerId: string }) => !e.playerId.startsWith('999'))).toBe(true);
    expect((await t.call('GET', `/players/${bots[0].playerId}`, { token: me.token })).status).toBe(
      404,
    );
    await t.db.prepare(`DELETE FROM app_settings WHERE key = 'hype'`).run();
  });
});

describe('虚拟玩家等级', () => {
  it('等级不低于本周期消耗对应的 VIP 等级', async () => {
    const { hypeBots } = await import('../src/hype');
    const { vipLevelFor } = await import('@khelo/sun-vip');
    for (const top of [50_000, 800_000, 10_000_000]) {
      const since = Date.UTC(2026, 11, 20, 18, 30);
      for (const p of [0, 0.5, 1]) {
        const bots = hypeBots(
          { leaderboardBots: 8, leaderboardTopDay: top },
          'day',
          since,
          86_400_000,
          since + p * 86_400_000,
        );
        for (const b of bots) expect(b.level).toBeGreaterThanOrEqual(vipLevelFor(b.spent));
        // 同一周期内等级不变
        const later = hypeBots(
          { leaderboardBots: 8, leaderboardTopDay: top },
          'day',
          since,
          86_400_000,
          since + 86_400_000,
        );
        expect(later.map((b) => b.level)).toEqual(bots.map((b) => b.level));
      }
    }
  });
});
