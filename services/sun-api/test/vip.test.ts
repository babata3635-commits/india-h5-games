import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup({ OTP_TEST_MODE: 'true' });
});
afterAll(() => t.dispose());

let n = 0;
let ipN = 0;
const freshIp = () => `10.8.${Math.floor(ipN / 250)}.${ipN++ % 250}`;

/** 新建游客并用邮箱验证码注册（游客升级），返回注册后的 token */
async function registered() {
  const g = await t.guest();
  const env = { LIMITS_JSON: JSON.stringify({ otpResendSec: 0 }) };
  const target = `vip${n++}@example.com`;
  const s = await t.call('POST', '/auth/otp/send', {
    body: { channel: 'email', target },
    ip: freshIp(),
    env,
  });
  const v = await t.call('POST', '/auth/otp/verify', {
    token: g.token,
    body: { otpId: s.json.otpId, code: s.json.devCode },
    ip: freshIp(),
  });
  expect(v.status).toBe(200);
  return { userId: g.userId, token: v.json.token as string };
}

const setXp = (userId: string, xp: number) =>
  t.db.prepare('UPDATE users SET xp = ? WHERE id = ?').bind(xp, userId).run();

describe('军衔（原 VIP）', () => {
  it('游客没有等级，也没有兑换加赠', async () => {
    const g = await t.guest();
    await setXp(g.userId, 5_000);
    expect((await t.call('GET', '/wallet', { token: g.token })).json.vip).toBeNull();
    const { keys } = await t.mintKeys(1, 50_000);
    const r = await t.call('POST', '/keys/redeem', { token: g.token, body: { code: keys[0] } });
    expect(r.json).toEqual({
      redemptionId: expect.any(String),
      credited: 50_000,
      vipBonus: 0,
      vipLevel: null,
      balance: 50_000,
    });
  });

  it('注册账号按经验定军衔；兑换 Key 按军衔加赠并单独记流水', async () => {
    const u = await registered();
    expect((await t.call('GET', '/wallet', { token: u.token })).json.vip).toMatchObject({
      level: 1,
      key: 'soldier',
      xp: 0,
      nextAt: 300,
      bucketCap: 30_000,
    });
    await setXp(u.userId, 1_200);
    const w = await t.call('GET', '/wallet', { token: u.token });
    expect(w.json.vip).toMatchObject({
      level: 3,
      key: 'knight',
      xp: 1_200,
      redeemBonusPct: 4,
      nextAt: 3_000,
      progress: 0.1,
      bucketCap: 35_000,
    });
    expect(w.json.bucket).toMatchObject({ amount: 35_000, cap: 35_000, fullAt: null });

    const { keys } = await t.mintKeys(1, 50_000);
    const r = await t.call('POST', '/keys/redeem', { token: u.token, body: { code: keys[0] } });
    expect(r.json).toEqual({
      redemptionId: expect.any(String),
      credited: 50_000,
      vipBonus: 2_000,
      vipLevel: 3,
      balance: 52_000,
    });
    const led = await t.call('GET', `/admin/ledger?userId=${u.userId}`, { token: ADMIN });
    expect(led.json.items[0]).toMatchObject({ type: 'bonus', amount: 2_000, balanceAfter: 52_000 });
    expect(led.json.items[1]).toMatchObject({
      type: 'redeem',
      amount: 50_000,
      balanceAfter: 50_000,
    });
  });

  it('60 万经验封顶皇帝；批量查等级时游客为 null', async () => {
    const u = await registered();
    const guest = await t.guest();
    await setXp(guest.userId, 5_000);
    await setXp(u.userId, 600_000);
    expect((await t.call('GET', '/wallet', { token: u.token })).json.vip).toMatchObject({
      level: 10,
      key: 'emperor',
      nextAt: null,
      progress: 1,
      redeemBonusPct: 25,
      bucketCap: 100_000,
    });
    const lv = await t.call('GET', `/vip/levels?ids=${u.userId},${guest.userId},u_nobody`, {
      token: u.token,
    });
    expect(lv.json.levels).toEqual({ [u.userId]: 10, [guest.userId]: null, u_nobody: null });
  });

  it('在线时长产出已取消：对局照常结算，sunEarned 恒为 0', async () => {
    const g = await t.guest();
    const s = await t.call('POST', '/sessions/start', {
      token: g.token,
      body: { gameId: 'sun-runner' },
    });
    await t.db
      .prepare('UPDATE sessions SET started_at = started_at - ? WHERE id = ?')
      .bind(11 * 60 * 1000, s.json.sessionId)
      .run();
    const r = await t.call('POST', '/sessions/end', {
      token: g.token,
      body: { sessionId: s.json.sessionId, score: 0, level: 1, tickets: [] },
    });
    expect(r.json).toEqual({ ok: true, sunEarned: 0 });
    expect((await t.call('GET', '/wallet', { token: g.token })).json.balance).toBe(0);
  });
});
