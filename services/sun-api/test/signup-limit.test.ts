import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup({});
});
afterAll(() => t.dispose());

let n = 0;
const ip = () => `10.77.0.${n++}`;
const dev = (c: string) => c.repeat(64);
const register = async (d: string | undefined, at = ip(), guest = true) => {
  const g = guest ? await t.guest(at) : null;
  return t.call('POST', '/auth/password/register', {
    token: g?.token,
    ip: at,
    body: { password: 'secret-123', ...(d ? { dev: d } : {}) },
  });
};

describe('用户名注册次数限制', () => {
  it('同一台设备最多用用户名建 2 个号（游客升级、直接新建都算），换设备不受影响', async () => {
    const d = dev('a');
    expect((await register(d)).status).toBe(200);
    expect((await register(d, ip(), false)).status).toBe(200);
    const third = await register(d);
    expect(third.status).toBe(429);
    expect(third.json.error).toBe('SIGNUP_LIMIT');
    expect((await register(dev('b'))).status).toBe(200);
    // 没带设备摘要的老页面不查设备
    expect((await register(undefined)).status).toBe(200);
  });

  it('已登录账号加一个密码登录方式不算建号', async () => {
    const d = dev('c');
    const first = await register(d);
    await register(d);
    const link = await t.call('POST', '/auth/password/register', {
      token: first.json.token,
      body: { password: 'secret-456', dev: d },
    });
    expect(link.status).not.toBe(429);
  });

  it('后台可调：设备上限改 0 不限；IP 上限默认关，打开后按 IPv6 /64 每天计', async () => {
    const put = await t.call('PUT', '/admin/settings/bonus', {
      token: ADMIN,
      body: { pwSignupPerDevice: 0, pwSignupPerIp: 2 },
    });
    expect(put.json).toMatchObject({ pwSignupPerDevice: 0, pwSignupPerIp: 2 });
    const d = dev('a'); // 上面已经满 2 个，现在不限设备
    const net = (i: number) => `2a00:f29:1050:9227:${(0x100 + i).toString(16)}::1`;
    expect((await register(d, net(1))).status).toBe(200);
    expect((await register(d, net(2))).status).toBe(200);
    expect((await register(d, net(3))).json.error).toBe('SIGNUP_LIMIT');
    expect((await register(d, '2a00:f29:1050:aaaa::1')).status).toBe(200);
    await t.call('PUT', '/admin/settings/bonus', {
      token: ADMIN,
      body: { pwSignupPerDevice: 2, pwSignupPerIp: 0 },
    });
  });
});
