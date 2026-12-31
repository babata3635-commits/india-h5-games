import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, setup, type T } from './helpers';
import { landingUrl } from '../src/promo-stats';
import { istDay } from '../src/tracking';

let t: T;
const V1 = 'viewer-aaaaaaaa';
const V2 = 'viewer-bbbbbbbb';
beforeAll(async () => {
  t = await setup();
  await t.call('PUT', '/admin/settings/ads', {
    token: ADMIN,
    body: {
      enabled: true,
      onEnterGame: true,
      onGameOver: true,
      showToRegistered: true,
      minIntervalSec: 0,
      maxPerDay: 10,
      closeAfterSec: 3,
      source: 'images',
      code: '',
      creatives: [
        {
          id: 'pop1',
          image: 'https://img.example.com/a.webp',
          link: 'https://shop.example.com/join?ref=x',
          weight: 1,
          advertiser: 'Acme Rummy',
        },
        { id: 'pop2', image: 'https://img.example.com/b.webp', link: '', weight: 1 },
      ],
    },
  });
  await t.call('PUT', '/admin/settings/banner', {
    token: ADMIN,
    body: {
      enabled: true,
      showToRegistered: true,
      rotateSec: 5,
      creatives: [
        {
          id: 'bar1',
          image: 'https://img.example.com/c.webp',
          link: 'https://shop.example.com/?c={click_id}',
          weight: 1,
          advertiser: 'Acme Rummy',
        },
      ],
      side: [],
    },
  });
  await t.call('PUT', '/admin/settings/tasks', {
    token: ADMIN,
    body: {
      videoGuests: true,
      videos: [
        {
          id: 'vid1',
          url: 'https://video.example.com/a.mp4',
          title: 'A',
          sec: 12,
          link: 'https://shop.example.com/v',
          advertiser: 'Acme Rummy',
        },
      ],
    },
  });
});
afterAll(() => t.dispose());

const seen = (v: string, items: unknown[], ip = '10.0.0.1') =>
  t.call('POST', '/promo/seen', { body: { v, items }, ip });
const stat = (p: string, c: string) =>
  t.db
    .prepare('SELECT * FROM promo_stats_daily WHERE day = ? AND placement = ? AND creative_id = ?')
    .bind(istDay(Date.now()), p, c)
    .first<Record<string, number | string>>();

describe('商家广告统计', () => {
  it('商家名只收安全字符', async () => {
    const r = await t.call('PUT', '/admin/settings/banner', {
      token: ADMIN,
      body: {
        enabled: true,
        showToRegistered: true,
        rotateSec: 5,
        side: [],
        creatives: [
          { image: 'https://a.example.com/x.webp', link: '', weight: 1, advertiser: '<script>' },
        ],
      },
    });
    expect(r.status).toBe(400);
  });

  it('展示：只认后台开着的广告，按人去重，每人每天有上限', async () => {
    let r = await seen(V1, [
      { p: 'popup', c: 'pop1' },
      { p: 'popup', c: 'nope' },
      { p: 'video', c: 'vid1' },
    ]);
    expect(r.json.counted).toBe(1);
    await seen(V1, [{ p: 'popup', c: 'pop1' }]);
    await seen(V2, [
      { p: 'popup', c: 'pop1' },
      { p: 'bar', c: 'bar1' },
    ]);
    let s = await stat('popup', 'pop1');
    expect(s).toMatchObject({ views: 3, viewers: 2, advertiser: 'Acme Rummy' });
    for (let i = 0; i < 25; i++) await seen(V1, [{ p: 'popup', c: 'pop1' }]);
    s = await stat('popup', 'pop1');
    expect(s!.views).toBe(21); // V1 最多 20 + V2 1
    r = await seen('bad', []);
    expect(r.status).toBe(400);
  });

  it('点击：302 跳商家链接并带 utm 和点击 ID，计数并记点击', async () => {
    const r = await t.call('GET', `/go?p=popup&c=pop1&v=${V1}`);
    expect(r.status).toBe(302);
    const u = new URL(r.headers.get('location')!);
    expect(u.origin + u.pathname).toBe('https://shop.example.com/join');
    expect(u.searchParams.get('ref')).toBe('x');
    expect(u.searchParams.get('utm_source')).toBe('sunqq');
    expect(u.searchParams.get('utm_medium')).toBe('popup');
    expect(u.searchParams.get('utm_campaign')).toBe('pop1');
    const id = u.searchParams.get('sqclid')!;
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    const row = await t.db.prepare('SELECT * FROM promo_clicks WHERE id = ?').bind(id).first();
    expect(row).toMatchObject({
      placement: 'popup',
      creative_id: 'pop1',
      advertiser: 'Acme Rummy',
    });
    expect(await stat('popup', 'pop1')).toMatchObject({ clicks: 1, clickers: 1 });
    // {click_id} 占位符
    const b = await t.call('GET', `/go?p=bar&c=bar1&v=${V2}`);
    const bu = new URL(b.headers.get('location')!);
    expect(bu.searchParams.get('c')).toBe(bu.searchParams.get('sqclid'));
  });

  it('点击：没链接/没这条跳首页；爬虫只跳不记；一人一天最多算 5 次', async () => {
    expect((await t.call('GET', `/go?p=popup&c=pop2&v=${V1}`)).headers.get('location')).toBe(
      'https://sunqq.app/',
    );
    expect((await t.call('GET', '/go?p=xx&c=pop1')).headers.get('location')).toBe(
      'https://sunqq.app/',
    );
    for (let i = 0; i < 8; i++) await t.call('GET', `/go?p=popup&c=pop1&v=${V2}`);
    expect(await stat('popup', 'pop1')).toMatchObject({ clicks: 6, clickers: 2 });
  });

  it('视频：服务端开始播放计展示、领奖计看完', async () => {
    const g = await t.guest();
    const st = await t.call('POST', '/tasks/video/start', { token: g.token, body: {} });
    expect(st.status).toBe(200);
    await t.db
      .prepare('UPDATE task_watches SET started_at = started_at - 60000 WHERE id = ?')
      .bind(st.json.watchId)
      .run();
    const cl = await t.call('POST', '/tasks/video/claim', {
      token: g.token,
      body: { watchId: st.json.watchId },
    });
    expect(cl.json.granted).toBe(true);
    expect(await stat('video', 'vid1')).toMatchObject({
      views: 1,
      viewers: 1,
      completes: 1,
      advertiser: 'Acme Rummy',
    });
  });

  it('后台汇总和商家报数链接', async () => {
    const d = istDay(Date.now());
    const r = await t.call('GET', `/admin/promo-stats?from=${d}&to=${d}`, { token: ADMIN });
    expect(r.status).toBe(200);
    expect(r.json.rows.find((x: { creativeId: string }) => x.creativeId === 'pop1')).toMatchObject({
      advertiser: 'Acme Rummy',
      views: 21,
    });
    const link = r.json.advertisers.find(
      (x: { advertiser: string }) => x.advertiser === 'Acme Rummy',
    ).reportUrl as string;
    const q = new URL(link).search;
    const page = await t.call('GET', `/report${q}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('Acme Rummy');
    expect(page.text).toContain('pop1');
    expect(page.text).not.toContain('pop2');
    const bad = await t.call('GET', `/report?a=${encodeURIComponent('Acme Rummy')}&k=00`);
    expect(bad.status).toBe(403);
    // 别的商家名用这个签名不行
    const other = await t.call('GET', q.replace('Acme', 'Other'));
    expect(other.status).not.toBe(200);
  });

  it('视频的跳转链接带商家自己的像素参数：能存下，跳过去原样保留', async () => {
    const link =
      'https://shop.example.com/?utm_source=ai1&utm_campaign=sunqq&utm_ad=sunqq&pixelid=1234567890123456';
    const old = (await t.call('GET', '/admin/settings', { token: ADMIN })).json.tasks;
    const put = await t.call('PUT', '/admin/settings/tasks', {
      token: ADMIN,
      body: { ...old, videos: [{ ...old.videos[0], link }] },
    });
    expect(put.json.videos[0].link).toBe(link);
    const r = await t.call('GET', `/go?p=video&c=vid1&v=${V1}`);
    const u = new URL(r.headers.get('location')!);
    expect(u.href.startsWith(`${link}&`)).toBe(true);
    expect([...u.searchParams.keys()].slice(4)).toEqual(['utm_medium', 'sqclid']);
    // 参数写在 # 后面的单页网站也不动
    const h = landingUrl('https://x.example.com/#/reg?pixelid=9', 'video', 'v', 'abc');
    expect(new URL(h).hash).toBe('#/reg?pixelid=9');
  });

  it('landingUrl 不覆盖商家自己写的 utm', () => {
    const u = new URL(landingUrl('https://x.example.com/?utm_source=mine', 'bar', 'b1', 'abc'));
    expect(u.searchParams.get('utm_source')).toBe('mine');
    expect(u.searchParams.get('sqclid')).toBe('abc');
  });
});

describe('统计表出错时', () => {
  it('点击照样跳商家网站，展示接口不报 500', async () => {
    const t2 = await setup();
    await t2.call('PUT', '/admin/settings/ads', {
      token: ADMIN,
      body: {
        enabled: true,
        onEnterGame: true,
        onGameOver: true,
        showToRegistered: true,
        minIntervalSec: 0,
        maxPerDay: 10,
        closeAfterSec: 3,
        source: 'images',
        code: '',
        creatives: [
          {
            id: 'pop1',
            image: 'https://img.example.com/a.webp',
            link: 'https://shop.example.com/j',
            weight: 1,
          },
        ],
      },
    });
    await t2.db.prepare('DROP TABLE promo_seen').run();
    const r = await t2.call('GET', `/go?p=popup&c=pop1&v=${V1}`);
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toMatch(/^https:\/\/shop\.example\.com\/j\?/);
    const s = await t2.call('POST', '/promo/seen', {
      body: { v: V1, items: [{ p: 'popup', c: 'pop1' }] },
    });
    expect(s.status).toBe(200);
    await t2.dispose();
  });
});
