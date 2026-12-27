import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup({});
});
afterAll(() => t.dispose());

describe('后台重置密码', () => {
  it('一键注册后忘了随机密码：后台重置后能用新密码登录，旧密码和旧登录失效', async () => {
    const g = await t.guest('10.88.0.1');
    const reg = await t.call('POST', '/auth/password/register', {
      token: g.token,
      ip: '10.88.0.1',
      body: { password: 'forgot-it' },
    });
    expect(reg.status).toBe(200);
    const loginId: string = reg.json.loginId;

    const noAuth = await t.call('POST', `/admin/users/${g.userId}/password`, { body: {} });
    expect(noAuth.status).toBe(401);

    const r = await t.call('POST', `/admin/users/${g.userId}/password`, { token: ADMIN, body: {} });
    expect(r.status).toBe(200);
    expect(r.json.loginId).toBe(loginId);
    expect(r.json.password).toMatch(/^[a-z2-9]{8}$/);

    // 旧登录被踢下线
    expect((await t.call('GET', '/me', { token: reg.json.token })).status).toBe(401);
    const old = await t.call('POST', '/auth/password/login', {
      ip: '10.88.0.2',
      body: { login: loginId, password: 'forgot-it' },
    });
    expect(old.json.error).toBe('PASSWORD_WRONG');
    const ok = await t.call('POST', '/auth/password/login', {
      ip: '10.88.0.3',
      body: { login: loginId, password: r.json.password },
    });
    expect(ok.json.userId).toBe(g.userId);
  });

  it('没有 ID + 密码登录的号不能重置', async () => {
    const g = await t.guest('10.88.0.9');
    const r = await t.call('POST', `/admin/users/${g.userId}/password`, { token: ADMIN, body: {} });
    expect(r.status).toBe(404);
  });
});
