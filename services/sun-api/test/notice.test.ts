import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup();
});
afterAll(() => t.dispose());

const put = (body: unknown, token: string | undefined = ADMIN) =>
  t.call('PUT', '/admin/settings/notice', { token, body: body as Record<string, unknown> });
const pub = async () => (await t.call('GET', '/notice')).json.home;

describe('系统通知', () => {
  it('默认关；大厅不用登录就能读', async () => {
    expect(await pub()).toEqual({ enabled: false });
  });

  it('只下发启用的；没开弹窗的不带弹窗内容；关掉总开关后内容还留在后台', async () => {
    const items = [
      { id: 'a', textEn: ' Hello ', textHi: 'नमस्ते', holdSec: 8, bodyEn: 'draft popup' },
      { id: 'b', textEn: 'Off', enabled: false },
      {
        id: 'c',
        textEn: 'Big news',
        cutIn: true,
        popup: true,
        titleEn: 'News',
        imageEn: 'https://img.example.com/a.png',
        link: 'https://sunqq.app/',
      },
    ];
    const r = await put({ enabled: true, intervalSec: 30, items });
    expect(r.status).toBe(200);
    const on = await pub();
    expect(on.intervalSec).toBe(30);
    expect(on.items).toHaveLength(2);
    expect(on.items[0]).toEqual({
      id: 'a',
      cutIn: false,
      textEn: 'Hello',
      textHi: 'नमस्ते',
      holdSec: 8,
      popup: null,
    });
    expect(on.items[1]).toMatchObject({
      id: 'c',
      cutIn: true,
      popup: { titleEn: 'News', imageEn: 'https://img.example.com/a.png' },
    });

    await put({ ...r.json, enabled: false });
    expect(await pub()).toEqual({ enabled: false });
    const all = (await t.call('GET', '/admin/settings', { token: ADMIN })).json;
    expect(all.notice.items).toHaveLength(3);
  });

  it('全站通知单独开关，和首页系统通知互不影响', async () => {
    const site = async () => (await t.call('GET', '/notice')).json.site;
    const home = await pub();
    expect(await site()).toEqual({ enabled: false });
    const r = await t.call('PUT', '/admin/settings/siteNotice', {
      token: ADMIN,
      // 全站通知不能点：就算传了弹窗也不生效
      body: {
        enabled: true,
        items: [{ textEn: 'All', holdSec: 20, popup: true, bodyEn: 'x' }],
      },
    });
    expect(r.status).toBe(200);
    expect(await site()).toMatchObject({
      enabled: true,
      intervalSec: 300,
      items: [{ holdSec: 20, popup: null }],
    });
    expect(await pub()).toEqual(home);
  });

  it('不合格的内容存不进去', async () => {
    const one = (x: Record<string, unknown>) => put({ enabled: true, items: [x] });
    expect((await one({ textEn: '' })).status).toBe(400);
    expect((await one({ textEn: 'x'.repeat(201) })).status).toBe(400);
    expect((await one({ textEn: 'x', holdSec: 1 })).status).toBe(400);
    expect((await one({ textEn: 'x', popup: true })).status).toBe(400);
    expect((await one({ textEn: 'x', link: 'javascript:alert(1)' })).status).toBe(400);
    expect((await one({ textEn: 'x', imageEn: 'http://a.com/a.png' })).status).toBe(400);
    expect((await put({ enabled: true, intervalSec: -1 })).status).toBe(400);
    // 没启用的草稿可以先存
    expect((await one({ enabled: false, popup: true })).status).toBe(200);
  });

  it('要管理员登录；改通知不影响人气、广告和奖励配置', async () => {
    const before = (await t.call('GET', '/promo')).json;
    expect((await put({ enabled: true, items: [] }, 'wrong')).status).toBe(401);
    await put({ enabled: true, items: [{ textEn: 'Hi' }] });
    expect((await t.call('GET', '/promo')).json).toEqual(before);
  });

  it('保存首页通知和全站通知不写后台操作记录', async () => {
    await put({ enabled: true, items: [{ textEn: 'No log' }] });
    await t.call('PUT', '/admin/settings/siteNotice', {
      token: ADMIN,
      body: { enabled: true, items: [{ textEn: 'No log either' }] },
    });
    const row = await t.db
      .prepare(
        `SELECT COUNT(*) AS n FROM admin_audit WHERE action IN ('settings.notice', 'settings.siteNotice')`,
      )
      .first<{ n: number }>();
    expect(row?.n).toBe(0);
  });
});
