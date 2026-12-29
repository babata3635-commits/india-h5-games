import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, setup, type T } from './helpers';
import { ipKey } from '../src/bonus';

let t: T;
beforeAll(async () => {
  t = await setup({ OTP_TEST_MODE: 'true' });
  await t.db.prepare(`DELETE FROM app_settings WHERE key = 'bonus'`).run(); // 用默认金额
});
afterAll(() => t.dispose());

let ipN = 0;
const freshIp = () => `10.42.${Math.floor(ipN / 250)}.${ipN++ % 250}`;
const balance = async (token: string) => (await t.call('GET', '/wallet', { token })).json.balance;

describe('新人奖励', () => {
  it('游客第一次启动游戏送 10,000，只送一次', async () => {
    const ip = freshIp();
    const g = await t.guest(ip);
    const r = await t.call('POST', '/bonus/guest-start', { token: g.token, ip, body: {} });
    expect(r.json).toEqual({ granted: true, amount: 10_000, balance: 10_000 });
    const again = await t.call('POST', '/bonus/guest-start', { token: g.token, ip, body: {} });
    expect(again.json).toEqual({ granted: false, reason: 'already' });
    expect(await balance(g.token)).toBe(10_000);
    const led = await t.call('GET', '/wallet/ledger', { token: g.token });
    expect(led.json.items[0]).toMatchObject({
      type: 'bonus',
      amount: 10_000,
      ref: `guest-start:${g.userId}`,
    });
  });

  it('同一个 IP 每天最多 3 个游客领到', async () => {
    const ip = freshIp();
    const results = [];
    for (let i = 0; i < 4; i++) {
      const g = await t.guest(ip);
      results.push(
        (await t.call('POST', '/bonus/guest-start', { token: g.token, ip, body: {} })).json,
      );
    }
    expect(results.map((r) => r.granted)).toEqual([true, true, true, false]);
    expect(results[3].reason).toBe('ip_limit');
  });

  it('IPv6 按 /64 段算：手机换临时地址也算同一个 IP', async () => {
    const results = [];
    for (let i = 0; i < 4; i++) {
      const ip = `2a00:f29:1050:9227:${(0x1000 + i).toString(16)}:533b:94e4:7f40`;
      const g = await t.guest(ip);
      results.push(
        (await t.call('POST', '/bonus/guest-start', { token: g.token, ip, body: {} })).json,
      );
    }
    expect(results.map((r) => r.granted)).toEqual([true, true, true, false]);
    expect(ipKey('2a00:0f29:1050:9227:5d1c:533b:94e4:7f40')).toBe('2a00:f29:1050:9227::/64');
    expect(ipKey('2a00:f29::1')).toBe('2a00:f29:0:0::/64');
    expect(ipKey('2a00:f29:1050:9227::')).toBe('2a00:f29:1050:9227::/64');
    expect(ipKey('::ffff:10.1.2.3')).toBe('::ffff:10.1.2.3');
    expect(ipKey('10.1.2.3')).toBe('10.1.2.3');
  });

  it('并发重复请求只发一次', async () => {
    const ip = freshIp();
    const g = await t.guest(ip);
    await Promise.all(
      Array.from({ length: 6 }, () =>
        t.call('POST', '/bonus/guest-start', { token: g.token, ip, body: {} }),
      ),
    );
    expect(await balance(g.token)).toBe(10_000);
  });

  it('游客注册送 50,000（升级后余额 60,000），注册账号不再领游客奖励', async () => {
    const ip = freshIp();
    const g = await t.guest(ip);
    await t.call('POST', '/bonus/guest-start', { token: g.token, ip, body: {} });
    const r = await t.call('POST', '/auth/password/register', {
      token: g.token,
      ip,
      body: { password: 'secret-pass-123' },
    });
    expect(r.status).toBe(200);
    expect(r.json.upgraded).toBe(true);
    expect(r.json.bonus).toEqual({ granted: true, amount: 50_000, balance: 60_000 });
    const s = await t.call('POST', '/bonus/guest-start', { token: r.json.token, ip, body: {} });
    expect(s.json).toEqual({ granted: false, reason: 'not_guest' });
    expect(await balance(r.json.token)).toBe(60_000);
  });

  it('直接注册新账号也送 50,000；登录已有账号不送', async () => {
    const ip = freshIp();
    const r = await t.call('POST', '/auth/password/register', {
      ip,
      body: { password: 'secret-pass-456' },
    });
    expect(r.json.bonus).toMatchObject({ granted: true, amount: 50_000 });
    const login = await t.call('POST', '/auth/password/login', {
      ip,
      body: { login: r.json.loginId, password: 'secret-pass-456' },
    });
    expect(login.status).toBe(200);
    expect(login.json.bonus).toBeUndefined();
    expect(await balance(login.json.token)).toBe(50_000);
  });

  it('被封禁的游客不发', async () => {
    const ip = freshIp();
    const g = await t.guest(ip);
    await t.call('POST', `/admin/users/${g.userId}/ban`, { token: ADMIN, body: { reason: 'x' } });
    const r = await t.call('POST', '/bonus/guest-start', { token: g.token, ip, body: {} });
    expect(r.json.error).toBe('ACCOUNT_BANNED');
  });

  it('后台能改金额和 IP 上限，0 = 不发', async () => {
    const put = await t.call('PUT', '/admin/settings/bonus', {
      token: ADMIN,
      body: { guestStart: 0, register: 5000, perIpPerDay: 1 },
    });
    expect(put.json).toEqual({
      guestStart: 0,
      register: 5000,
      perIpPerDay: 1,
      pwSignupPerDevice: 2,
      pwSignupPerIp: 0,
    });
    const ip = freshIp();
    const g = await t.guest(ip);
    expect(
      (await t.call('POST', '/bonus/guest-start', { token: g.token, ip, body: {} })).json.reason,
    ).toBe('disabled');
    expect(
      (await t.call('PUT', '/admin/settings/bonus', { token: ADMIN, body: { perIpPerDay: -1 } }))
        .status,
    ).toBe(400);
    await t.call('PUT', '/admin/settings/bonus', {
      token: ADMIN,
      body: { guestStart: 10_000, register: 20_000, perIpPerDay: 3 },
    });
  });
});

describe('弹窗广告配置', () => {
  it('默认关闭；后台打开并配图片广告后大厅能读到启用的那几条', async () => {
    const promo = (await t.call('GET', '/promo')).json;
    expect(promo.bonus).toEqual({ guestStart: 10_000, register: 20_000 });
    expect(promo.ads).toEqual({ enabled: false });
    const put = await t.call('PUT', '/admin/settings/ads', {
      token: ADMIN,
      body: {
        enabled: true,
        creatives: [
          { image: 'https://cdn.example.com/a.webp', link: 'https://example.com/a' },
          { id: 'off', image: 'https://cdn.example.com/b.webp', link: '', enabled: false },
        ],
      },
    });
    expect(put.status).toBe(200);
    const ads = (await t.call('GET', '/promo')).json.ads;
    expect(ads).toMatchObject({
      enabled: true,
      source: 'images',
      onEnterGame: true,
      closeAfterSec: 5,
    });
    expect(ads.creatives.map((c: { id: string }) => c.id)).toEqual(['ad1']);
    expect(ads.code).toBe('');
  });

  it('图片和链接必须是 https；未知设置项 404；要管理员', async () => {
    const bad = await t.call('PUT', '/admin/settings/ads', {
      token: ADMIN,
      body: { creatives: [{ image: 'javascript:alert(1)' }] },
    });
    expect(bad.status).toBe(400);
    expect((await t.call('PUT', '/admin/settings/nope', { token: ADMIN, body: {} })).status).toBe(
      404,
    );
    expect((await t.call('PUT', '/admin/settings/ads', { body: { enabled: true } })).status).toBe(
      401,
    );
    const all = await t.call('GET', '/admin/settings', { token: ADMIN });
    expect(Object.keys(all.json)).toEqual([
      'access',
      'bonus',
      'economy',
      'tasks',
      'itemAds',
      'ads',
      'signupBadge',
      'popups',
      'hype',
      'notice',
      'siteNotice',
      'tracking',
      'records',
      'banner',
      'festival',
    ]);
  });

  it('第三方广告代码模式', async () => {
    await t.call('PUT', '/admin/settings/ads', {
      token: ADMIN,
      body: {
        enabled: true,
        source: 'code',
        code: '<div id="ad"></div><script src="https://ads.example.com/x.js"></script>',
      },
    });
    const ads = (await t.call('GET', '/promo')).json.ads;
    expect(ads.creatives).toEqual([]);
    expect(ads.code).toContain('ads.example.com');
  });
});

describe('人气展示设置', () => {
  it('默认关；打开后大厅能读到范围；下限不能大于上限；不影响排行榜', async () => {
    await t.db.prepare(`DELETE FROM app_settings WHERE key = 'hype'`).run();
    expect((await t.call('GET', '/promo')).json.hype).toEqual({ enabled: false });
    const bad = await t.call('PUT', '/admin/settings/hype', {
      token: ADMIN,
      body: { enabled: true, onlineMin: 500, onlineMax: 100 },
    });
    expect(bad.status).toBe(400);
    const put = await t.call('PUT', '/admin/settings/hype', {
      token: ADMIN,
      body: { enabled: true, onlineMin: 1200, onlineMax: 4800, ticker: false },
    });
    expect(put.status).toBe(200);
    expect((await t.call('GET', '/promo')).json.hype).toEqual({
      enabled: true,
      onlineMin: 1200,
      onlineMax: 4800,
      perGame: true,
      ticker: false,
    });
    expect((await t.call('PUT', '/admin/settings/hype', { body: { enabled: true } })).status).toBe(
      401,
    );
    await t.db.prepare(`DELETE FROM app_settings WHERE key = 'hype'`).run();
  });
});

describe('游戏界面挂屏广告配置', () => {
  it('默认开、没配图（大厅放自家游戏图）；配图后只给启用的；关掉只回 enabled:false', async () => {
    expect((await t.call('GET', '/promo')).json.banner).toEqual({
      enabled: true,
      showToRegistered: true,
      rotateSec: 5,
      creatives: [],
      side: [],
    });
    const img = (id: string, enabled = true) => ({
      id,
      image: `https://cdn.example.com/${id}.gif`,
      link: 'https://example.com/go',
      enabled,
    });
    const put = await t.call('PUT', '/admin/settings/banner', {
      token: ADMIN,
      body: { rotateSec: 4, creatives: [img('b1'), img('b2', false)], side: [img('s1')] },
    });
    expect(put.status).toBe(200);
    const banner = (await t.call('GET', '/promo')).json.banner;
    expect(banner).toMatchObject({ enabled: true, rotateSec: 4 });
    expect(banner.creatives.map((c: { id: string }) => c.id)).toEqual(['b1']);
    expect(banner.side.map((c: { id: string }) => c.id)).toEqual(['s1']);
    expect(
      (await t.call('PUT', '/admin/settings/banner', { token: ADMIN, body: { rotateSec: 1 } }))
        .status,
    ).toBe(400);
    expect(
      (
        await t.call('PUT', '/admin/settings/banner', {
          token: ADMIN,
          body: { side: [{ image: 'http://x/a.png' }] },
        })
      ).status,
    ).toBe(400);
    await t.call('PUT', '/admin/settings/banner', { token: ADMIN, body: { enabled: false } });
    expect((await t.call('GET', '/promo')).json.banner).toEqual({ enabled: false });
  });
});
