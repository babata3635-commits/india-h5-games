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

const addLedger = (userId: string, type: string, amount: number) =>
  t.db
    .prepare(
      `INSERT INTO ledger (user_id, type, amount, balance_after, ref, created_at) VALUES (?, ?, ?, 0, ?, ?)`,
    )
    .bind(userId, type, amount, `vip-test-${Math.random()}`, Date.now())
    .run();

describe('VIP 等级', () => {
  it('游客没有等级，也没有兑换加赠', async () => {
    const g = await t.guest();
    await addLedger(g.userId, 'spend', -500_000);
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

  it('注册账号按道具消耗 + 竞猜下注定级（赢回的不抵扣）；兑换 Key 按等级加赠并单独记流水', async () => {
    const u = await registered();
    expect((await t.call('GET', '/wallet', { token: u.token })).json.vip).toMatchObject({
      level: 1,
      spent: 0,
    });
    await addLedger(u.userId, 'spend', -90_000);
    await addLedger(u.userId, 'bet', -30_000);
    await addLedger(u.userId, 'win', 15_000);
    const w = await t.call('GET', '/wallet', { token: u.token });
    expect(w.json.vip).toMatchObject({
      level: 3,
      spent: 120_000, // 90k 道具 + 30k 下注，赢回的 15k 不抵扣
      redeemBonusPct: 4,
      nextAt: 500_000,
    });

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

  it('竞猜赢了也照样按下注额算消耗；1 亿封顶 VIP10；批量查等级时游客为 null', async () => {
    const u = await registered();
    const guest = await t.guest();
    await addLedger(u.userId, 'bet', -10_000);
    await addLedger(u.userId, 'win', 20_000);
    expect((await t.call('GET', '/wallet', { token: u.token })).json.vip).toMatchObject({
      level: 1,
      spent: 10_000,
    });
    await addLedger(u.userId, 'spend', -100_000_000);
    expect((await t.call('GET', '/wallet', { token: u.token })).json.vip).toMatchObject({
      level: 10,
      nextAt: null,
      redeemBonusPct: 25,
    });
    const lv = await t.call('GET', `/vip/levels?ids=${u.userId},${guest.userId},u_nobody`, {
      token: u.token,
    });
    expect(lv.json.levels).toEqual({ [u.userId]: 10, [guest.userId]: null, u_nobody: null });
  });

  it('在线游戏产出 Sun：游客基础值，VIP 按等级加成，每日上限同样放大，可疑对局不发', async () => {
    const play = async (token: string, sec: number, score = 0) => {
      const s = await t.call('POST', '/sessions/start', { token, body: { gameId: 'sun-runner' } });
      await t.db
        .prepare('UPDATE sessions SET started_at = started_at - ? WHERE id = ?')
        .bind(sec * 1000, s.json.sessionId)
        .run();
      return t.call('POST', '/sessions/end', {
        token,
        body: { sessionId: s.json.sessionId, score, level: 1, tickets: [] },
      });
    };
    // 游客：11 分钟 = 2 档 × 2500
    const g = await t.guest();
    expect((await play(g.token, 11 * 60)).json).toEqual({ ok: true, sunEarned: 5000 });
    expect((await t.call('GET', '/wallet', { token: g.token })).json.balance).toBe(5000);
    // 可疑对局不发
    expect((await play(g.token, 11 * 60, Number.MAX_SAFE_INTEGER)).json).toEqual({
      ok: false,
      sunEarned: 0,
    });
    // 游客每日上限 25000
    expect((await play(g.token, 5 * 3600)).json.sunEarned).toBe(20000);
    expect((await play(g.token, 11 * 60)).json.sunEarned).toBe(0);

    // VIP7：+100%，每档 5000，上限 50000
    const u = await registered();
    await addLedger(u.userId, 'spend', -10_000_000);
    const before = (await t.call('GET', '/wallet', { token: u.token })).json.balance;
    expect((await play(u.token, 11 * 60)).json.sunEarned).toBe(10000);
    expect((await play(u.token, 5 * 3600)).json.sunEarned).toBe(40000);
    expect((await t.call('GET', '/wallet', { token: u.token })).json.balance).toBe(before + 50000);
    const led = await t.call('GET', `/admin/ledger?userId=${u.userId}`, { token: ADMIN });
    expect(led.json.items[0]).toMatchObject({
      type: 'bonus',
      amount: 40000,
      item: 'play',
      gameId: 'sun-runner',
    });
  });
});
