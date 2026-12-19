import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expireBans } from '../src/moderation';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup({ OTP_TEST_MODE: 'true' });
});
afterAll(() => t.dispose());

let n = 0;
const oid = () => `order-mod-${Date.now()}-${n++}`;
const admin = (method: string, path: string, body?: unknown) =>
  t.call(method, path, { token: ADMIN, body });

describe('禁用和拉黑', () => {
  it('禁用后写操作返回 ACCOUNT_BANNED，读操作照常，并能看到原因和到期时间', async () => {
    const g = await t.fundedGuest(20_000);
    const r = await admin('POST', `/admin/users/${g.userId}/ban`, { days: 3, reason: '刷分' });
    expect(r.status).toBe(200);
    expect(r.json.ban).toMatchObject({ kind: 'suspended', reason: '刷分' });

    const s = await t.call('POST', '/spend', {
      token: g.token,
      body: { gameId: 'sun-runner', item: 'hint', clientOrderId: oid() },
    });
    expect(s.status).toBe(403);
    expect(s.json.error).toBe('ACCOUNT_BANNED');
    expect(s.json.ban.until).toBeGreaterThan(Date.now() + 2 * 86_400_000);

    const { keys } = await t.mintKeys(1, 100);
    const k = await t.call('POST', '/keys/redeem', { token: g.token, body: { code: keys[0] } });
    expect(k.json.error).toBe('ACCOUNT_BANNED');
    const st = await t.call('POST', '/sessions/start', {
      token: g.token,
      body: { gameId: 'sun-runner' },
    });
    expect(st.json.error).toBe('ACCOUNT_BANNED');
    const p = await t.call('PUT', '/me', { token: g.token, body: { bio: 'hi' } });
    expect(p.json.error).toBe('ACCOUNT_BANNED');

    const w = await t.call('GET', '/wallet', { token: g.token });
    expect(w.json.balance).toBe(20_000);
    const me = await t.call('GET', '/me', { token: g.token });
    expect(me.json.status).toBe('banned');
    expect(me.json.ban).toMatchObject({ kind: 'suspended', reason: '刷分' });
  });

  it('禁用到期自动解除，并记一条处理记录', async () => {
    const g = await t.fundedGuest(5_000);
    await admin('POST', `/admin/users/${g.userId}/ban`, { days: 1, reason: '测试' });
    // 把到期时间改到过去
    await t.db
      .prepare('UPDATE users SET ban_until = ? WHERE id = ?')
      .bind(Date.now() - 1000, g.userId)
      .run();
    const s = await t.call('POST', '/spend', {
      token: g.token,
      body: { gameId: 'sun-runner', item: 'hint', clientOrderId: oid() },
    });
    expect(s.status).toBe(200);
    const d = await admin('GET', `/admin/users/${g.userId}/detail`);
    expect(d.json.ban).toBeNull();
    expect(d.json.actions.map((a: { action: string }) => a.action)).toEqual(['expire', 'suspend']);
  });

  it('cron 批量解除到期的禁用', async () => {
    const g = await t.guest();
    await admin('POST', `/admin/users/${g.userId}/ban`, { days: 1, reason: 'x' });
    await t.db.prepare('UPDATE users SET ban_until = 1 WHERE id = ?').bind(g.userId).run();
    await expireBans(t.db, Date.now());
    const row = await t.db
      .prepare('SELECT status, ban_until FROM users WHERE id = ?')
      .bind(g.userId)
      .first();
    expect(row).toEqual({ status: 'active', ban_until: null });
  });

  it('拉黑是永久的，重新游客登录也还是封禁状态；解除后恢复', async () => {
    const deviceId = `device-ban-${Date.now()}-abcdef`;
    const g = (await t.call('POST', '/auth/guest', { body: { deviceId } })).json;
    const r = await admin('POST', `/admin/users/${g.userId}/ban`, { reason: '辱骂' });
    expect(r.json.ban).toMatchObject({ kind: 'blacklisted', until: null });

    const again = await t.call('POST', '/auth/guest', { body: { deviceId } });
    expect(again.status).toBe(200);
    expect(again.json.userId).toBe(g.userId);
    const me = await t.call('GET', '/me', { token: again.json.token });
    expect(me.json.ban.kind).toBe('blacklisted');
    const s = await t.call('POST', '/sessions/start', {
      token: again.json.token,
      body: { gameId: 'sun-runner' },
    });
    expect(s.json.error).toBe('ACCOUNT_BANNED');

    expect(
      (await admin('POST', `/admin/users/${g.userId}/unban`, { reason: '申诉通过' })).status,
    ).toBe(200);
    const ok = await t.call('POST', '/sessions/start', {
      token: g.token,
      body: { gameId: 'sun-runner' },
    });
    expect(ok.status).toBe(200);
    const d = await admin('GET', `/admin/users/${g.userId}/detail`);
    expect(d.json.actions[0]).toMatchObject({ action: 'unban', reason: '申诉通过' });
  });

  it('封禁必须写原因，天数有范围', async () => {
    const g = await t.guest();
    expect((await admin('POST', `/admin/users/${g.userId}/ban`, { days: 1 })).status).toBe(400);
    expect(
      (await admin('POST', `/admin/users/${g.userId}/ban`, { days: 0, reason: 'x' })).status,
    ).toBe(400);
    expect((await admin('POST', '/admin/users/u_nope/ban', { reason: 'x' })).status).toBe(404);
    expect(
      (await t.call('POST', `/admin/users/${g.userId}/ban`, { body: { reason: 'x' } })).status,
    ).toBe(401);
  });

  it('旧的 status 接口仍可用', async () => {
    const g = await t.guest();
    await admin('POST', `/admin/users/${g.userId}/status`, { status: 'banned' });
    expect((await admin('GET', `/admin/users/${g.userId}`)).json.ban.kind).toBe('blacklisted');
    await admin('POST', `/admin/users/${g.userId}/status`, { status: 'active' });
    expect((await admin('GET', `/admin/users/${g.userId}`)).json.status).toBe('active');
  });
});

describe('个人签名', () => {
  it('能设置、修改、删除，最多 50 个字符', async () => {
    const g = await t.guest();
    const a = await t.call('PUT', '/me', {
      token: g.token,
      body: { bio: '  Cricket   fan <3 \n' },
    });
    expect(a.status).toBe(200);
    expect(a.json.bio).toBe('Cricket fan 3');
    const fifty = '🏏'.repeat(50);
    expect((await t.call('PUT', '/me', { token: g.token, body: { bio: fifty } })).json.bio).toBe(
      fifty,
    );
    const tooLong = await t.call('PUT', '/me', { token: g.token, body: { bio: 'x'.repeat(51) } });
    expect(tooLong.status).toBe(400);
    // 只改昵称不影响签名
    const nick = await t.call('PUT', '/me', { token: g.token, body: { nickname: 'Raju' } });
    expect(nick.json.bio).toBe(fifty);
    expect((await t.call('PUT', '/me', { token: g.token, body: { bio: '' } })).json.bio).toBeNull();
  });

  it('后台能清除违规签名和昵称，原内容记在处理记录里', async () => {
    const g = await t.guest();
    await t.call('PUT', '/me', {
      token: g.token,
      body: { bio: 'bad words here', nickname: 'BadName' },
    });
    const c = await admin('POST', `/admin/users/${g.userId}/clear`, {
      field: 'bio',
      reason: '广告',
    });
    expect(c.json).toEqual({ cleared: true });
    await admin('POST', `/admin/users/${g.userId}/clear`, { field: 'nickname' });
    const me = await t.call('GET', '/me', { token: g.token });
    expect([me.json.bio, me.json.nickname]).toEqual([null, null]);
    const d = await admin('GET', `/admin/users/${g.userId}/detail`);
    expect(
      d.json.actions.map((a: { action: string; detail: string }) => [a.action, a.detail]),
    ).toEqual([
      ['clear_nickname', 'BadName'],
      ['clear_bio', 'bad words here'],
    ]);
    expect(
      (await admin('POST', `/admin/users/${g.userId}/clear`, { field: 'bio' })).json.cleared,
    ).toBe(false);
  });
});

describe('后台用户列表', () => {
  it('按 ID、短号、昵称/签名搜索，按状态筛选，分页', async () => {
    const a = await t.guest();
    const b = await t.guest();
    await t.call('PUT', '/me', {
      token: a.token,
      body: { nickname: 'Zebra_100%', bio: 'loves kites' },
    });
    await admin('POST', `/admin/users/${b.userId}/ban`, { days: 7, reason: 'spam' });

    const byId = await admin('GET', `/admin/users?q=${a.userId}`);
    expect(byId.json.items.map((u: { userId: string }) => u.userId)).toEqual([a.userId]);
    const short = byId.json.items[0].shortId as string;
    expect((await admin('GET', `/admin/users?q=${short}`)).json.items[0].userId).toBe(a.userId);
    expect((await admin('GET', '/admin/users?q=kites')).json.items[0].userId).toBe(a.userId);
    expect(
      (await admin('GET', `/admin/users?q=${encodeURIComponent('_100%')}`)).json.items[0].nickname,
    ).toBe('Zebra_100%');

    const susp = await admin('GET', '/admin/users?filter=suspended');
    expect(susp.json.items.map((u: { userId: string }) => u.userId)).toContain(b.userId);
    expect(
      susp.json.items.every((u: { ban: { kind: string } }) => u.ban.kind === 'suspended'),
    ).toBe(true);
    const bios = await admin('GET', '/admin/users?filter=bio');
    expect(bios.json.items.every((u: { bio: string }) => !!u.bio)).toBe(true);
    expect((await admin('GET', '/admin/users?filter=nope')).status).toBe(400);

    const p1 = await admin('GET', '/admin/users?limit=2');
    expect(p1.json.items).toHaveLength(2);
    const p2 = await admin('GET', `/admin/users?limit=2&cursor=${p1.json.nextCursor}`);
    expect(p2.json.items[0].userId).not.toBe(p1.json.items[0].userId);
    expect(p1.json.items[0].userId).toBe(b.userId); // 最新的在前
  });

  it('按手机号和邮箱搜索注册账号', async () => {
    const send = await t.call('POST', '/auth/otp/send', {
      body: { channel: 'email', target: 'Mod.Test@Example.com' },
      ip: '10.77.0.1',
    });
    const v = await t.call('POST', '/auth/otp/verify', {
      body: { otpId: send.json.otpId, code: send.json.devCode },
      ip: '10.77.0.2',
    });
    expect(v.status).toBe(200);
    const r = await admin('GET', `/admin/users?q=${encodeURIComponent('mod.test@example.com')}`);
    expect(r.json.items).toHaveLength(1);
    expect(r.json.items[0]).toMatchObject({ registered: true, email: 'mod.test@example.com' });

    const ps = await t.call('POST', '/auth/otp/send', {
      body: { channel: 'phone', target: '9876500011' },
      ip: '10.77.0.3',
    });
    await t.call('POST', '/auth/otp/verify', {
      body: { otpId: ps.json.otpId, code: ps.json.devCode },
      ip: '10.77.0.4',
    });
    const byPhone = await admin('GET', '/admin/users?q=98765%2000011');
    expect(byPhone.json.items[0].phone).toBe('+919876500011');
  });
});
