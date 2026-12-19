import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { weekStart } from '../src/leaderboard';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup({ OTP_TEST_MODE: 'true', LEADERBOARD_CACHE_SEC: '0' });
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
    .run();

describe('消耗排行榜', () => {
  it('本周起点是印度时间周一 00:00', () => {
    // 2026-12-19 是周六；IST 周一 12-14 00:00 = UTC 12-13 18:30
    expect(weekStart(Date.UTC(2026, 11, 19, 9, 0))).toBe(Date.UTC(2026, 11, 13, 18, 30));
    // 周一凌晨 IST 01:00（UTC 周日 19:30）算新的一周
    expect(weekStart(Date.UTC(2026, 11, 20, 19, 30))).toBe(Date.UTC(2026, 11, 20, 18, 30));
  });

  it('按消耗 + 竞猜净输排前八，排除游客和被封禁用户，返回自己的名次', async () => {
    const users = [];
    for (let i = 0; i < 10; i++) {
      const u = await registered(`P${i}`);
      await add(u.userId, 'spend', -(i + 1) * 10_000);
      users.push(u);
    }
    // P0 竞猜净输 200k → 210k 第一；P1 竞猜净赢不抵消道具消耗
    await add(users[0]!.userId, 'bet', -300_000);
    await add(users[0]!.userId, 'win', 100_000);
    await add(users[1]!.userId, 'bet', -10_000);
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
    // 上周的消耗只算总榜
    const old = await registered('Old');
    await add(old.userId, 'spend', -1_000_000, weekStart(Date.now()) - 1000);

    const w = await t.call('GET', '/leaderboard/spend?period=week', { token: users[1]!.token });
    expect(w.status).toBe(200);
    expect(w.json.top).toHaveLength(8);
    expect(w.json.top.map((e: { name: string }) => e.name)).toEqual([
      'P0',
      'P9',
      'P8',
      'P7',
      'P6',
      'P5',
      'P4',
      'P3',
    ]);
    expect(w.json.top[0]).toEqual({
      rank: 1,
      name: 'P0',
      avatar: '🦁',
      level: 3,
      spent: 210_000,
      isMe: false,
    });
    expect(JSON.stringify(w.json)).not.toContain('u_');
    // P1 只算 20k 道具消耗，排第 10
    expect(w.json.me).toEqual({ rank: 10, spent: 20_000 });

    const all = await t.call('GET', '/leaderboard/spend?period=all', { token: old.token });
    expect(all.json.top[0]).toMatchObject({ name: 'Old', spent: 1_000_000, isMe: true });
    expect(all.json.me).toEqual({ rank: 1, spent: 1_000_000 });

    // 不登录也能看，没有 me；游客 token 也没有 me
    expect((await t.call('GET', '/leaderboard/spend')).json.me).toBeNull();
    expect((await t.call('GET', '/leaderboard/spend', { token: g.token })).json.me).toBeNull();
    // 注册了但没消耗：me 有，名次为 null
    const idle = await registered('Idle');
    expect((await t.call('GET', '/leaderboard/spend', { token: idle.token })).json.me).toEqual({
      rank: null,
      spent: 0,
    });
  });
});
