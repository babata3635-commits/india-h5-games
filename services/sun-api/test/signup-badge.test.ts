import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup();
});
afterAll(() => t.dispose());

const put = (body: object) =>
  t.call('PUT', '/admin/settings/signupBadge', { token: ADMIN, body: body as never });

describe('注册好礼按钮设置', () => {
  it('默认关：大厅只拿到 enabled:false', async () => {
    const r = await t.call('GET', '/promo');
    expect(r.json.signupBadge).toEqual({ enabled: false });
  });

  it('打开、改字、换样式后大厅拿到新的；清空的文字用默认的', async () => {
    const r = await put({
      enabled: true,
      every: 3,
      look: 'neon',
      textEn: ' Join now ',
      textHl: '',
    });
    expect(r.status).toBe(200);
    const p = await t.call('GET', '/promo');
    expect(p.json.signupBadge).toMatchObject({
      enabled: true,
      every: 3,
      look: 'neon',
      textEn: 'Join now',
      textHl: 'Sign up karo, gift pao!',
    });
  });

  it('可以填跳转链接，第二行小字能改也能清空', async () => {
    const link = 'https://shop.example.com/join?ref=1';
    expect((await put({ enabled: true, link, subEn: ' Free entry ', subHl: '' })).status).toBe(200);
    const p = await t.call('GET', '/promo');
    expect(p.json.signupBadge).toMatchObject({ link, subEn: 'Free entry', subHl: '' });
    expect((await put({ link: 'javascript:alert(1)' })).status).toBe(400);
    expect((await put({ link: 'http://shop.example.com' })).status).toBe(400);
    expect((await put({ link: '' })).status).toBe(200);
  });

  it('填了链接就是商家广告：统计认它的编号，换商家就换编号，点击跳到商家', async () => {
    const link = 'https://shop.example.com/join';
    const pixel = {
      meta: '123456789012',
      clickEvent: 'Lead',
      params: 'src=sunqq&slot={placement}',
    };
    await put({ enabled: true, link, advertiser: 'Acme', pixel });
    const a = (await t.call('GET', '/promo')).json.signupBadge;
    expect(a).toMatchObject({ advertiser: 'Acme', pixel });
    expect(a.id).toMatch(/^btn-/);
    const seen = await t.call('POST', '/promo/seen', {
      body: {
        v: 'viewer-aaaaaaaa',
        items: [
          { p: 'badge', c: a.id },
          { p: 'badge', c: 'btn-x' },
        ],
      },
    });
    expect(seen.json).toMatchObject({ counted: 1 });
    await put({ advertiser: 'Other', pixel });
    const b = (await t.call('GET', '/promo')).json.signupBadge;
    expect(b.id).not.toBe(a.id);
    expect((await put({ pixel: { meta: 'abc' } })).status).toBe(400);
    expect((await put({ pixel: { params: 'nope' } })).status).toBe(400);
    expect((await put({ pixel: { viewUrl: 'http://x.example.com' } })).status).toBe(400);
  });

  it('不合理的值不收', async () => {
    expect((await put({ enabled: true, every: 0 })).status).toBe(400);
    expect((await put({ enabled: true, look: 'nope' })).status).toBe(400);
    expect((await put({ enabled: true, textEn: 'x'.repeat(33) })).status).toBe(400);
  });
});
