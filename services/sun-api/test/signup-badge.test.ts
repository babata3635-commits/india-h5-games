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

  it('不合理的值不收', async () => {
    expect((await put({ enabled: true, every: 0 })).status).toBe(400);
    expect((await put({ enabled: true, look: 'nope' })).status).toBe(400);
    expect((await put({ enabled: true, textEn: 'x'.repeat(33) })).status).toBe(400);
  });
});
