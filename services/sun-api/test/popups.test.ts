import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup();
});
afterAll(() => t.dispose());

const put = (body: object) =>
  t.call('PUT', '/admin/settings/popups', { token: ADMIN, body: body as never });

describe('自动弹窗开关', () => {
  it('默认全关', async () => {
    const r = await t.call('GET', '/promo');
    expect(r.json.popups).toEqual({ howto: false, guestGate: false });
  });

  it('可以单独打开一处，大厅马上拿到', async () => {
    expect((await put({ howto: false, guestGate: true })).status).toBe(200);
    const r = await t.call('GET', '/promo');
    expect(r.json.popups).toEqual({ howto: false, guestGate: true });
  });

  it('不是真假值就拒绝', async () => {
    expect((await put({ howto: 'yes', guestGate: true })).status).toBe(400);
  });
});
