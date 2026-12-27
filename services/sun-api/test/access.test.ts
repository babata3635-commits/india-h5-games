// 按国家限制访问（src/access.ts）
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { clearAccessCache, ipMatches, isCrawler } from '../src/access';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup();
});
afterAll(() => t.dispose());
afterEach(async () => {
  vi.unstubAllGlobals();
  await t.db.prepare(`DELETE FROM app_settings WHERE key = 'access'`).run();
  clearAccessCache(t.db);
});

const device = () => ({ deviceId: `device-access-${Math.random().toString(36).slice(2)}-abcdef` });
const putAccess = (value: unknown, country?: string) =>
  t.call('PUT', '/admin/settings/access', { token: ADMIN, body: value, country });

describe('白名单 IP 写法', () => {
  it('完整地址、IPv4 网段、IPv6 按 /64', () => {
    expect(ipMatches('203.0.113.7', '203.0.113.7')).toBe(true);
    expect(ipMatches('203.0.113.7', '203.0.113.8')).toBe(false);
    expect(ipMatches('203.0.113.0/24', '203.0.113.200')).toBe(true);
    expect(ipMatches('203.0.113.0/24', '203.0.114.1')).toBe(false);
    expect(ipMatches('203.0.113.7', '::ffff:203.0.113.7')).toBe(true);
    expect(ipMatches('2401:4900:1c2b:3d4e::1', '2401:4900:1c2b:3d4e:aaaa:bbbb:cccc:dddd')).toBe(
      true,
    );
    expect(ipMatches('2401:4900:1c2b:3d4e::1', '2401:4900:1c2b:3d4f::1')).toBe(false);
    expect(ipMatches('not-an-ip', '203.0.113.7')).toBe(false);
    expect(ipMatches('203.0.113.0/40', '203.0.113.7')).toBe(false);
  });
  it('认得搜索引擎和广告平台的抓取程序', () => {
    expect(
      isCrawler('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'),
    ).toBe(true);
    expect(
      isCrawler('facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'),
    ).toBe(true);
    expect(isCrawler('AdsBot-Google (+http://www.google.com/adsbot.html)')).toBe(true);
    expect(isCrawler('Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile Safari/537.36')).toBe(
      false,
    );
    expect(isCrawler(undefined)).toBe(false);
  });
});

describe('按国家限制', () => {
  it('默认只放行印度、巴基斯坦、孟加拉、美国、英国', async () => {
    for (const country of ['IN', 'PK', 'BD', 'US', 'GB']) {
      const r = await t.call('POST', '/auth/guest', { body: device(), country });
      expect(r.status, country).toBe(200);
    }
    for (const country of ['JP', 'CN', 'AE', 'NP', 'T1']) {
      const r = await t.call('POST', '/auth/guest', { body: device(), country });
      expect(r.status, country).toBe(403);
      expect(r.json).toMatchObject({ error: 'REGION_BLOCKED', country });
    }
  });

  it('被拦的人拿着以前的登录也用不了', async () => {
    const g = await t.guest();
    expect((await t.call('GET', '/wallet', { token: g.token, country: 'IN' })).status).toBe(200);
    expect((await t.call('GET', '/wallet', { token: g.token, country: 'JP' })).json.error).toBe(
      'REGION_BLOCKED',
    );
  });

  it('/access 告诉大厅能不能用，并回访客自己的 IP 和国家', async () => {
    const no = await t.call('GET', '/access', { country: 'JP', ip: '198.51.100.9' });
    expect(no.status).toBe(200);
    expect(no.json).toEqual({
      allowed: false,
      reason: 'blocked',
      country: 'JP',
      ip: '198.51.100.9',
    });
    expect(no.headers.get('cache-control')).toBe('no-store');
    const yes = await t.call('GET', '/access', { country: 'IN' });
    expect(yes.json).toMatchObject({ allowed: true, reason: 'country' });
  });

  it('白名单里的 IP 在哪个国家都放行', async () => {
    const ip = '198.51.100.77';
    expect(
      (await t.call('POST', '/auth/guest', { body: device(), country: 'JP', ip })).status,
    ).toBe(403);
    // 管理员人就在名单外的国家：后台不受限，能把自己的 IP 加进去
    const put = await putAccess({ allowIps: [ip, '2401:4900:1C2B:3D4E::1'] }, 'JP');
    expect(put.status).toBe(200);
    expect(put.json.allowIps).toEqual([ip, '2401:4900:1c2b:3d4e::1']);
    expect(
      (await t.call('POST', '/auth/guest', { body: device(), country: 'JP', ip })).status,
    ).toBe(200);
    expect((await t.call('GET', '/access', { country: 'JP', ip })).json).toMatchObject({
      allowed: true,
      reason: 'ip',
    });
    // 别的 IP 还是拦
    expect((await t.call('POST', '/auth/guest', { body: device(), country: 'JP' })).status).toBe(
      403,
    );
  });

  it('后台可以改国家名单，也可以整个关掉', async () => {
    await putAccess({ countries: ['in', 'NP'] });
    expect((await t.call('POST', '/auth/guest', { body: device(), country: 'NP' })).status).toBe(
      200,
    );
    expect((await t.call('POST', '/auth/guest', { body: device(), country: 'US' })).status).toBe(
      403,
    );
    await putAccess({ enabled: false });
    expect((await t.call('POST', '/auth/guest', { body: device(), country: 'JP' })).status).toBe(
      200,
    );
  });

  it('后台拒绝写错的名单', async () => {
    expect((await putAccess({ countries: ['India'] })).status).toBe(400);
    expect((await putAccess({ countries: [] })).status).toBe(400);
    expect((await putAccess({ allowIps: ['my home'] })).status).toBe(400);
    expect((await putAccess({ enabled: false, countries: [] })).status).toBe(200);
  });

  it('没有国家信息（本地开发）不拦', async () => {
    expect((await t.call('POST', '/auth/guest', { body: device() })).status).toBe(200);
  });
});

describe('不该被国家限制误伤的环节', () => {
  const from = (country: string, path: string, init: RequestInit & { ua?: string } = {}) =>
    t.app.request(
      `http://api.test/v1${path}`,
      {
        ...init,
        headers: {
          'cf-connecting-ip': '198.51.100.50',
          'cf-ipcountry': country,
          ...(init.ua ? { 'user-agent': init.ua } : {}),
          ...(init.headers as Record<string, string> | undefined),
        },
      },
      t.env,
    );

  it('邮箱验证码：印度用户请求，邮件经国外的邮件服务商发出，照常发', async () => {
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      sent.push(String(url));
      return new Response('{"id":"x"}', { status: 200 });
    });
    const env = { RESEND_API_KEY: 're_test', EMAIL_FROM: 'SunQQ <login@sunqq.app>' };
    const ok = await t.call('POST', '/auth/otp/send', {
      body: { channel: 'email', target: 'player@example.com' },
      country: 'IN',
      env,
    });
    expect(ok.status).toBe(200);
    expect(sent).toEqual(['https://api.resend.com/emails']);
    // 名单外国家的人来要验证码：拦住，不会发邮件
    const no = await t.call('POST', '/auth/otp/send', {
      body: { channel: 'email', target: 'other@example.com' },
      country: 'JP',
      env,
    });
    expect(no.json.error).toBe('REGION_BLOCKED');
    expect(sent).toHaveLength(1);
  });

  it('谷歌登录：只看玩家所在国家，和谷歌服务器在哪无关', async () => {
    const env = { GOOGLE_CLIENT_ID: 'x.apps.googleusercontent.com' };
    const body = { idToken: 'not-a-real-token' };
    // 走到了校验谷歌令牌这一步（令牌是假的所以 401），说明没被国家限制拦
    const inIndia = await t.call('POST', '/auth/google', { body, country: 'IN', env });
    expect(inIndia.json.error).toBe('GOOGLE_INVALID');
    const inJapan = await t.call('POST', '/auth/google', { body, country: 'JP', env });
    expect(inJapan.json.error).toBe('REGION_BLOCKED');
  });

  it('运营后台、合作方接口、支付回调、健康检查不看国家', async () => {
    const admin = await t.call('GET', '/admin/settings', { token: ADMIN, country: 'JP' });
    expect(admin.status).toBe(200);
    expect(admin.json.access.countries).toEqual(['IN', 'PK', 'BD', 'US', 'GB']);
    // 没带对密钥是 401/404（各自的校验），不是 REGION_BLOCKED
    const partner = await t.call('POST', '/partner/keys/issue', {
      token: 'nope',
      body: {},
      country: 'JP',
    });
    expect(partner.json.error).not.toBe('REGION_BLOCKED');
    const hook = await from('SG', '/pay/webhooks/stripe', { method: 'POST', body: '{}' });
    expect(((await hook.json()) as { error?: string }).error).not.toBe('REGION_BLOCKED');
    expect((await from('JP', '/health')).status).toBe(200);
  });

  it('跨域预检照常回，被拦的回复浏览器也读得到', async () => {
    const pre = await from('JP', '/wallet', {
      method: 'OPTIONS',
      headers: { origin: 'https://lobby.test', 'access-control-request-method': 'GET' },
    });
    expect(pre.status).toBe(204);
    const blocked = await from('JP', '/wallet', { headers: { origin: 'https://lobby.test' } });
    expect(blocked.status).toBe(403);
    expect(blocked.headers.get('access-control-allow-origin')).toBe('https://lobby.test');
  });

  it('搜索引擎和广告平台的抓取：读可以，写不行', async () => {
    const ua = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
    expect((await from('IE', '/promo', { ua })).status).toBe(200);
    expect((await from('IE', '/promo')).status).toBe(403);
    const write = await from('IE', '/auth/guest', {
      ua,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(device()),
    });
    expect(write.status).toBe(403);
  });
});
