import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setJwksSource } from '../src/google';
import { setup, type T } from './helpers';

let t: T;
const TEST = { OTP_TEST_MODE: 'true' };
beforeAll(async () => {
  t = await setup(TEST);
});
afterAll(() => t.dispose());

let n = 0;
const phone = () => `98${String(10_000_000 + n++).padStart(8, '0')}`; // 10 位，以 9 开头
let ipN = 0;
const freshIp = () => `10.9.${Math.floor(ipN / 250)}.${ipN++ % 250}`;

/** 走完整的发码 → 验码流程，返回 verify 的结果 */
async function otpLogin(channel: 'phone' | 'email', target: string, token?: string) {
  const env = { LIMITS_JSON: JSON.stringify({ otpResendSec: 0 }) };
  const s = await t.call('POST', '/auth/otp/send', {
    body: { channel, target },
    ip: freshIp(),
    env,
  });
  expect(s.status).toBe(200);
  return t.call('POST', '/auth/otp/verify', {
    token,
    body: { otpId: s.json.otpId, code: s.json.devCode },
    ip: freshIp(),
  });
}

describe('登录方式和验证码', () => {
  it('没配服务商、也没开测试模式时，手机号/邮箱登录不可用', async () => {
    const env = { OTP_TEST_MODE: undefined };
    const m = await t.call('GET', '/auth/methods', { env });
    expect(m.json).toEqual({ phone: false, email: false, googleClientId: null, testMode: false });
    const r = await t.call('POST', '/auth/otp/send', {
      body: { channel: 'phone', target: phone() },
      env,
    });
    expect(r.status).toBe(503);
    expect(r.json.error).toBe('OTP_UNAVAILABLE');
  });

  it('测试模式下返回 devCode；生产模式绝不返回', async () => {
    const r = await t.call('POST', '/auth/otp/send', {
      body: { channel: 'email', target: 'A.User@Example.com' },
    });
    expect(r.json.devCode).toMatch(/^\d{6}$/);
    const dump = JSON.stringify((await t.db.prepare('SELECT * FROM otp_codes').all()).results);
    expect(dump).toContain('a.user@example.com'); // 邮箱规范化成小写
    expect(dump).not.toContain(`"${r.json.devCode}"`); // 只存哈希
  });

  it('手机号格式：接受 +91 / 0 前缀和空格，拒绝非印度手机号', async () => {
    for (const ok of ['+91 98765 43210', '09876543210', '919876543211'])
      expect(
        (
          await t.call('POST', '/auth/otp/send', {
            body: { channel: 'phone', target: ok },
            ip: freshIp(),
          })
        ).status,
      ).not.toBe(400);
    for (const bad of ['12345', '5876543210', '+1 4155550100'])
      expect(
        (await t.call('POST', '/auth/otp/send', { body: { channel: 'phone', target: bad } }))
          .status,
      ).toBe(400);
  });

  it('60 秒内不能重发；错误验证码会扣次数，5 次后作废；用过的码不能再用', async () => {
    const target = phone();
    const s = await t.call('POST', '/auth/otp/send', { body: { channel: 'phone', target } });
    const again = await t.call('POST', '/auth/otp/send', { body: { channel: 'phone', target } });
    expect(again.status).toBe(429);
    expect(Number(again.headers.get('retry-after'))).toBeGreaterThan(0);

    const wrong = s.json.devCode === '000000' ? '111111' : '000000';
    const w1 = await t.call('POST', '/auth/otp/verify', {
      body: { otpId: s.json.otpId, code: wrong },
    });
    expect(w1.json).toMatchObject({ error: 'OTP_INVALID', attemptsLeft: 4 });
    for (let i = 0; i < 4; i++)
      await t.call('POST', '/auth/otp/verify', { body: { otpId: s.json.otpId, code: wrong } });
    const late = await t.call('POST', '/auth/otp/verify', {
      body: { otpId: s.json.otpId, code: s.json.devCode },
    });
    expect(late.json.error).toBe('OTP_EXPIRED');

    const s2 = await t.call('POST', '/auth/otp/send', {
      body: { channel: 'email', target: `once${n++}@x.in` },
    });
    const ok = await t.call('POST', '/auth/otp/verify', {
      body: { otpId: s2.json.otpId, code: s2.json.devCode },
    });
    expect(ok.status).toBe(200);
    const reuse = await t.call('POST', '/auth/otp/verify', {
      body: { otpId: s2.json.otpId, code: s2.json.devCode },
    });
    expect(reuse.json.error).toBe('OTP_INVALID');
  });

  it('过期的验证码不能用', async () => {
    const env = { ...TEST, LIMITS_JSON: JSON.stringify({ otpTtlSec: -1 }) };
    const s = await t.call('POST', '/auth/otp/send', {
      body: { channel: 'email', target: `exp${n++}@x.in` },
      env,
    });
    const r = await t.call('POST', '/auth/otp/verify', {
      body: { otpId: s.json.otpId, code: s.json.devCode },
      env,
    });
    expect(r.json.error).toBe('OTP_EXPIRED');
  });
});

describe('注册、游客升级、并入', () => {
  it('新号码直接注册：拿到 v2 token，个人资料显示已注册和打码后的手机号', async () => {
    const p = phone();
    const r = await otpLogin('phone', p);
    expect(r.json).toMatchObject({ isNew: true, upgraded: false, merged: 0 });
    expect(r.json.token).toMatch(/^v2\./);
    const me = await t.call('GET', '/me', { token: r.json.token });
    expect(me.json).toMatchObject({ registered: true, balance: 0, email: null, google: false });
    expect(me.json.phone).toBe(`+91 ${p.slice(0, 2)}•••••${p.slice(-3)}`);
    // 再登录一次是同一个账号
    const again = await otpLogin('phone', p);
    expect(again.json).toMatchObject({ userId: r.json.userId, isNew: false });
  });

  it('游客升级：余额原样保留；旧游客 token 作废；同一设备登出后得到新的游客', async () => {
    const deviceId = `device-upgrade-${Date.now()}-abcdef`;
    const g = (await t.call('POST', '/auth/guest', { body: { deviceId } })).json;
    const { keys } = await t.mintKeys(1, 50_000);
    await t.call('POST', '/keys/redeem', { token: g.token, body: { code: keys[0] } });

    const r = await otpLogin('email', `up${n++}@gmail.com`, g.token);
    expect(r.json).toMatchObject({ userId: g.userId, upgraded: true, isNew: false, merged: 0 });
    expect((await t.call('GET', '/wallet', { token: r.json.token })).json.balance).toBe(50_000);
    expect((await t.call('GET', '/wallet', { token: g.token })).status).toBe(401);

    const g2 = (await t.call('POST', '/auth/guest', { body: { deviceId } })).json;
    expect(g2.userId).not.toBe(g.userId);
    expect((await t.call('GET', '/wallet', { token: g2.token })).json.balance).toBe(0);
  });

  it('游客登录已有账号：游客余额、收藏、玩过的游戏并过去，账本两边对得上', async () => {
    const email = `acct${n++}@gmail.com`;
    const acct = (await otpLogin('email', email)).json;
    const { keys } = await t.mintKeys(2, 30_000);
    await t.call('POST', '/keys/redeem', { token: acct.token, body: { code: keys[0] } });

    const g = await t.guest();
    await t.call('POST', '/keys/redeem', { token: g.token, body: { code: keys[1] } });
    await t.call('PUT', '/me/favorites/runner', { token: g.token });
    await t.call('POST', '/me/history', { token: g.token, body: { slug: 'match3' } });

    const r = await otpLogin('email', email, g.token);
    expect(r.json).toMatchObject({ userId: acct.userId, merged: 30_000, upgraded: false });
    expect((await t.call('GET', '/wallet', { token: r.json.token })).json.balance).toBe(60_000);
    expect((await t.call('GET', '/wallet', { token: g.token })).status).toBe(401);
    const led = await t.call('GET', '/wallet/ledger?type=adjust', { token: r.json.token });
    expect(led.json.items).toHaveLength(1);
    expect(led.json.items[0]).toMatchObject({
      amount: 30_000,
      balanceAfter: 60_000,
      ref: `merge-in:${g.userId}`,
    });
    const out = await t.call('GET', `/admin/ledger?userId=${g.userId}`, {
      token: 'test-admin-token-0123456789abcdef',
    });
    expect(out.json.items[0]).toMatchObject({
      amount: -30_000,
      balanceAfter: 0,
      ref: `merge-out:${g.userId}`,
    });
    expect(
      (await t.call('GET', '/me/favorites', { token: r.json.token })).json.items.map(
        (f: { slug: string }) => f.slug,
      ),
    ).toEqual(['runner']);
    expect(
      (await t.call('GET', '/me/history', { token: r.json.token })).json.items[0],
    ).toMatchObject({ slug: 'match3', plays: 1 });
  });

  it('已登录账号可以绑定邮箱；别人已经用了的身份不能绑', async () => {
    const a = (await otpLogin('phone', phone())).json;
    const email = `bind${n++}@gmail.com`;
    const r = await otpLogin('email', email, a.token);
    expect(r.json).toMatchObject({ linked: true, userId: a.userId });
    expect(r.json.token).toBeUndefined();
    expect((await t.call('GET', '/me', { token: a.token })).json.email).toMatch(
      /^bi•••@gmail\.com$/,
    );
    // 用邮箱也能登录同一个账号
    expect((await otpLogin('email', email)).json.userId).toBe(a.userId);

    const b = (await otpLogin('phone', phone())).json;
    const taken = await otpLogin('email', email, b.token);
    expect(taken.status).toBe(409);
    expect(taken.json.error).toBe('IDENTITY_TAKEN');
  });
});

describe('登出和注销', () => {
  it('登出后这个 token 立刻失效，别的设备上的登录不受影响', async () => {
    const p = phone();
    const a = (await otpLogin('phone', p)).json;
    const b = (await otpLogin('phone', p)).json;
    expect((await t.call('POST', '/auth/logout', { token: a.token })).status).toBe(200);
    expect((await t.call('GET', '/me', { token: a.token })).status).toBe(401);
    expect((await t.call('GET', '/me', { token: b.token })).status).toBe(200);
  });

  it('注销：所有登录失效，号码释放后可以重新注册成全新账号，流水保留', async () => {
    const p = phone();
    const a = (await otpLogin('phone', p)).json;
    const { keys } = await t.mintKeys(1, 10_000);
    await t.call('POST', '/keys/redeem', { token: a.token, body: { code: keys[0] } });
    expect((await t.call('POST', '/me/delete', { token: a.token, body: {} })).status).toBe(400);
    expect(
      (await t.call('POST', '/me/delete', { token: a.token, body: { confirm: 'DELETE' } })).status,
    ).toBe(200);
    expect((await t.call('GET', '/me', { token: a.token })).status).toBe(401);
    const again = (await otpLogin('phone', p)).json;
    expect(again.userId).not.toBe(a.userId);
    expect(again.isNew).toBe(true);
    expect((await t.call('GET', '/wallet', { token: again.token })).json.balance).toBe(0);
    const old = await t.call('GET', `/admin/ledger?userId=${a.userId}`, {
      token: 'test-admin-token-0123456789abcdef',
    });
    expect(old.json.items).toHaveLength(1);
  });
});

describe('个人资料、收藏、最近玩过、流水筛选', () => {
  it('昵称/头像/语言校验', async () => {
    const g = await t.guest();
    const ok = await t.call('PUT', '/me', {
      token: g.token,
      body: { nickname: '  Raj  Kumar ', avatar: '🦁', lang: 'hi' },
    });
    expect(ok.json).toMatchObject({
      nickname: 'Raj Kumar',
      avatar: '🦁',
      lang: 'hi',
      registered: false,
    });
    for (const body of [
      { nickname: 'x' },
      { nickname: 'a'.repeat(21) },
      { avatar: '💩' },
      { lang: 'zh' },
      {},
    ])
      expect((await t.call('PUT', '/me', { token: g.token, body })).status).toBe(400);
    const xss = await t.call('PUT', '/me', { token: g.token, body: { nickname: '<b>hi</b>' } });
    expect(xss.json.nickname).toBe('bhi/b');
  });

  it('收藏增删、slug 校验；最近玩过按时间倒序并计数', async () => {
    const g = await t.guest();
    await t.call('PUT', '/me/favorites/cricket', { token: g.token });
    await t.call('PUT', '/me/favorites/cricket', { token: g.token });
    await t.call('PUT', '/me/favorites/runner', { token: g.token });
    await t.call('DELETE', '/me/favorites/cricket', { token: g.token });
    expect(
      (await t.call('GET', '/me/favorites', { token: g.token })).json.items.map(
        (f: { slug: string }) => f.slug,
      ),
    ).toEqual(['runner']);
    expect((await t.call('PUT', '/me/favorites/Bad_Slug', { token: g.token })).status).toBe(400);
    await t.call('POST', '/me/history', { token: g.token, body: { slug: 'runner' } });
    await t.call('POST', '/me/history', { token: g.token, body: { slug: 'runner' } });
    const h = await t.call('GET', '/me/history', { token: g.token });
    expect(h.json.items[0]).toMatchObject({ slug: 'runner', plays: 2 });
  });

  it('流水可以按类型筛选（兑换记录、充值记录）', async () => {
    const g = await t.fundedGuest(20_000);
    const r = await t.call('GET', '/wallet/ledger?type=redeem', { token: g.token });
    expect(r.json.items).toHaveLength(1);
    expect(
      (await t.call('GET', '/wallet/ledger?type=purchase', { token: g.token })).json.items,
    ).toHaveLength(0);
    expect((await t.call('GET', '/wallet/ledger?type=x;drop', { token: g.token })).status).toBe(
      400,
    );
  });

  it('没有 token 访问个人中心是 401', async () => {
    expect((await t.call('GET', '/me')).status).toBe(401);
  });
});

describe('Google 登录', () => {
  const CLIENT = 'test-client.apps.googleusercontent.com';
  let priv: CryptoKey;
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const sign = async (claims: Record<string, unknown>, kid = 'k1') => {
    const head = `${b64({ alg: 'RS256', kid, typ: 'JWT' })}.${b64(claims)}`;
    const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', priv, new TextEncoder().encode(head));
    return `${head}.${Buffer.from(sig).toString('base64url')}`;
  };
  beforeAll(async () => {
    const kp = (await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;
    priv = kp.privateKey;
    const jwk = (await crypto.subtle.exportKey('jwk', kp.publicKey)) as JsonWebKey;
    setJwksSource(async () => [{ ...jwk, kid: 'k1', alg: 'RS256', use: 'sig' }]);
  });
  const claims = (o: Record<string, unknown> = {}) => ({
    iss: 'https://accounts.google.com',
    aud: CLIENT,
    sub: 'g-123',
    email: 'p@gmail.com',
    exp: Math.floor(Date.now() / 1000) + 600,
    ...o,
  });
  const env = { GOOGLE_CLIENT_ID: CLIENT };

  it('没配 client id 时不可用', async () => {
    expect((await t.call('POST', '/auth/google', { body: { idToken: 'x' } })).json.error).toBe(
      'GOOGLE_UNAVAILABLE',
    );
  });

  it('签名、aud、过期都核对；正确的 token 注册并能再次登录', async () => {
    const ok = await t.call('POST', '/auth/google', {
      body: { idToken: await sign(claims()) },
      env,
    });
    expect(ok.status).toBe(200);
    expect(ok.json.isNew).toBe(true);
    expect((await t.call('GET', '/me', { token: ok.json.token, env })).json.google).toBe(true);
    const again = await t.call('POST', '/auth/google', {
      body: { idToken: await sign(claims()) },
      env,
    });
    expect(again.json.userId).toBe(ok.json.userId);

    for (const bad of [claims({ aud: 'other' }), claims({ exp: 1 }), claims({ iss: 'evil.com' })])
      expect(
        (await t.call('POST', '/auth/google', { body: { idToken: await sign(bad) }, env })).status,
      ).toBe(401);
    const tampered = (await sign(claims())).replace(
      /\.[^.]+\./,
      `.${b64(claims({ sub: 'g-evil' }))}.`,
    );
    expect(
      (await t.call('POST', '/auth/google', { body: { idToken: tampered }, env })).status,
    ).toBe(401);
  });
});
