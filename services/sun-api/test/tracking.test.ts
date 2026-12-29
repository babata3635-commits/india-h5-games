import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, setup, type T } from './helpers';
import { DEFAULTS } from '../src/settings';
import {
  buildConversionRequests,
  istDay,
  parseAttribution,
  sendConversions,
  type ConversionInput,
} from '../src/tracking';

let t: T;
beforeAll(async () => {
  t = await setup();
});
afterAll(() => t.dispose());

const FB_ATTR = {
  source: 'facebook',
  medium: 'paid_social',
  campaign: 'diwali_cricket',
  content: 'v3_chai',
  clickType: 'fbclid',
  clickId: 'IwAR0abc',
  fbp: 'fb.1.1766300000000.123456789',
  fbc: 'fb.1.1766300000000.IwAR0abc',
  gaCid: '1234567.1766300000',
  ttp: 'ttp_abc',
  landing: 'https://sunqq.app/game/chakka?utm_source=facebook',
};

const tracking = {
  enabled: true,
  metaPixelId: '123456789012345',
  ga4Id: 'G-ABC123XYZ',
  googleAdsId: 'AW-123456789',
  googleAdsSignupLabel: 'AbCdEf12',
  tiktokPixelId: 'C1ABCDEF2GHIJK3LMNOP',
  serverSide: true,
};

describe('投放设置', () => {
  it('后台能保存像素 ID，格式不对会拒绝', async () => {
    const bad = await t.call('PUT', '/admin/settings/tracking', {
      token: ADMIN,
      body: { ...tracking, ga4Id: 'UA-123' },
    });
    expect(bad.status).toBe(400);
    const ok = await t.call('PUT', '/admin/settings/tracking', { token: ADMIN, body: tracking });
    expect(ok.status).toBe(200);
    expect(ok.json.metaPixelId).toBe('123456789012345');
  });

  it('/promo 下发像素 ID，但不下发测试代码', async () => {
    await t.call('PUT', '/admin/settings/tracking', {
      token: ADMIN,
      body: { ...tracking, metaTestCode: 'TEST123' },
    });
    const r = await t.call('GET', '/promo');
    expect(r.json.tracking).toMatchObject({ enabled: true, ga4Id: 'G-ABC123XYZ' });
    expect(r.json.tracking.metaTestCode).toBeUndefined();
    await t.call('PUT', '/admin/settings/tracking', { token: ADMIN, body: tracking });
  });
});

describe('归因与埋点', () => {
  it('游客的首次来源只记一次，计数按首次来源', async () => {
    const g = await t.guest();
    const r = await t.call('POST', '/track', {
      token: g.token,
      body: {
        attribution: FB_ATTR,
        events: [
          { name: 'first_open' },
          { name: 'game_start', game: 'chakka' },
          { name: 'real_play', game: 'chakka' },
          { name: 'howto_done' },
          { name: 'step_play' },
          { name: 'step_move1' },
          { name: 'step_move5' },
        ],
      },
    });
    expect(r.json).toEqual({ ok: true, counted: 7 });
    // 第二次带了别的来源：不覆盖
    await t.call('POST', '/track', {
      token: g.token,
      body: { attribution: { source: 'google', campaign: 'x' }, events: [{ name: 'game_start' }] },
    });
    const a = await t.db
      .prepare('SELECT source, campaign, fbc, ga_cid FROM attribution WHERE user_id = ?')
      .bind(g.userId)
      .first();
    expect(a).toMatchObject({
      source: 'facebook',
      campaign: 'diwali_cricket',
      ga_cid: '1234567.1766300000',
    });
    const row = await t.db
      .prepare(
        `SELECT count FROM track_daily WHERE event = 'game_start' AND source = 'facebook' AND campaign = 'diwali_cricket'`,
      )
      .first<{ count: number }>();
    expect(row?.count).toBe(2);
  });

  it('像素 ID 晚到可以补上，来源和已有的 ID 不改，别的点击不能补', async () => {
    const g = await t.guest();
    const send = (a: object) =>
      t.call('POST', '/track', { token: g.token, body: { attribution: a, events: [] } });
    const row = () =>
      t.db
        .prepare('SELECT source, campaign, fbp, ttp FROM attribution WHERE user_id = ?')
        .bind(g.userId)
        .first();
    await send({ ...FB_ATTR, fbp: '', ttp: '' });
    await send({ ...FB_ATTR, clickId: 'another-click', ttp: '' });
    expect(await row()).toMatchObject({ fbp: '', ttp: '' });
    await send({ ...FB_ATTR, campaign: 'other', ttp: '' });
    expect(await row()).toEqual({
      source: 'facebook',
      campaign: 'diwali_cricket',
      fbp: FB_ATTR.fbp,
      ttp: '',
    });
    await send({ ...FB_ATTR, fbp: 'fb.1.1766300000000.999' });
    expect(await row()).toMatchObject({ fbp: FB_ATTR.fbp, ttp: 'ttp_abc' });
  });

  it('先没 token 上报、后来带 token 补报：来源记到账号上，事件不重复计', async () => {
    const a = { ...FB_ATTR, campaign: 'late_token' };
    await t.call('POST', '/track', { body: { attribution: a, events: [{ name: 'first_open' }] } });
    const g = await t.guest();
    await t.call('POST', '/track', { token: g.token, body: { attribution: a, events: [] } });
    await t.call('POST', '/auth/password/register', {
      token: g.token,
      body: { password: 'secret-pass-123' },
    });
    const rows = await t.db
      .prepare(`SELECT event, count FROM track_daily WHERE campaign = 'late_token' ORDER BY event`)
      .all();
    expect(rows.results).toEqual([
      { event: 'first_open', count: 1 },
      { event: 'sign_up', count: 1 },
    ]);
  });

  it('不认识的事件、前端伪造的 sign_up 都不计', async () => {
    const g = await t.guest();
    const r = await t.call('POST', '/track', {
      token: g.token,
      body: { events: [{ name: 'sign_up' }, { name: 'hack' }, { name: 'share' }] },
    });
    expect(r.json.counted).toBe(1);
  });

  it('注册、兑换由服务端记，兑换带金额', async () => {
    const g = await t.guest();
    await t.call('POST', '/track', {
      token: g.token,
      body: { attribution: { ...FB_ATTR, campaign: 'reg_test' }, events: [{ name: 'first_open' }] },
    });
    const reg = await t.call('POST', '/auth/password/register', {
      token: g.token,
      body: { password: 'secret-pass-123' },
    });
    expect(reg.json.upgraded).toBe(true);
    const { keys } = await t.mintKeys(1, 50_000);
    const red = await t.call('POST', '/keys/redeem', {
      token: reg.json.token ?? g.token,
      body: { code: keys[0] },
    });
    expect(red.json.redemptionId).toMatch(/^r_/);
    const rows = await t.db
      .prepare(
        `SELECT event, count, value FROM track_daily WHERE campaign = 'reg_test' ORDER BY event`,
      )
      .all();
    expect(rows.results).toEqual([
      { event: 'first_open', count: 1, value: 0 },
      { event: 'redeem', count: 1, value: 50_000 },
      { event: 'sign_up', count: 1, value: 0 },
    ]);
    const a = await t.db
      .prepare('SELECT signed_up_at FROM attribution WHERE user_id = ?')
      .bind(g.userId)
      .first<{ signed_up_at: number }>();
    expect(a?.signed_up_at).toBeGreaterThan(0);
  });

  it('没 token 也能计数（用请求里的来源）', async () => {
    const r = await t.call('POST', '/track', {
      body: {
        attribution: { source: 'tiktok', campaign: 'anon' },
        events: [{ name: 'first_open' }],
      },
    });
    expect(r.json.counted).toBe(1);
    const row = await t.db
      .prepare(`SELECT count FROM track_daily WHERE source = 'tiktok' AND campaign = 'anon'`)
      .first<{ count: number }>();
    expect(row?.count).toBe(1);
    expect(
      await t.db
        .prepare('SELECT COUNT(*) AS n FROM attribution WHERE source = ?')
        .bind('tiktok')
        .first(),
    ).toEqual({ n: 0 });
  });

  it('后台报表按广告系列汇总，含新用户消耗', async () => {
    const day = istDay(Date.now());
    const r = await t.call('GET', `/admin/tracking/report?from=${day}&to=${day}`, { token: ADMIN });
    const row = r.json.items.find((x: { campaign: string }) => x.campaign === 'reg_test');
    expect(row.events.sign_up.count).toBe(1);
    expect(row.events.cohort_users.count).toBe(1);
    const bySource = await t.call('GET', `/admin/tracking/report?from=${day}&to=${day}&by=source`, {
      token: ADMIN,
    });
    expect(
      bySource.json.items.some(
        (x: { source: string; campaign: string }) => x.source === 'facebook' && x.campaign === '',
      ),
    ).toBe(true);
  });
});

describe('服务端回传', () => {
  const input: ConversionInput = {
    userId: 'u_1',
    event: 'sign_up',
    eventId: 'signup-u_1',
    value: 0,
    ip: '1.2.3.4',
    userAgent: 'UA',
    url: 'https://sunqq.app/',
    now: 1_766_300_000_000,
  };
  const attr = {
    fbp: FB_ATTR.fbp,
    fbc: FB_ATTR.fbc,
    ga_cid: FB_ATTR.gaCid,
    ttp: 'ttp_abc',
    click_type: 'ttclid',
    click_id: 'tt123',
    landing: '',
  };
  const cfg = { ...DEFAULTS.tracking, ...tracking };
  const secrets = { META_CAPI_TOKEN: 'mt', TIKTOK_EVENTS_TOKEN: 'tt', GA4_API_SECRET: 'gs' };

  it('三家都配好时生成三条请求，event_id 一致', async () => {
    const reqs = await buildConversionRequests(secrets, cfg, input, attr);
    expect(reqs.map((r) => r.platform)).toEqual(['meta', 'tiktok', 'ga4']);
    const meta = reqs[0]!.body as { data: Array<Record<string, any>> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(meta.data[0]).toMatchObject({
      event_name: 'CompleteRegistration',
      event_id: 'signup-u_1',
      action_source: 'website',
      user_data: { fbp: attr.fbp, fbc: attr.fbc, client_ip_address: '1.2.3.4' },
    });
    expect(meta.data[0]!.user_data.external_id[0]).toMatch(/^[0-9a-f]{64}$/);
    const tk = reqs[1]!.body as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(tk).toMatchObject({ event_source: 'web', event_source_id: tracking.tiktokPixelId });
    expect(tk.data[0].user.ttclid).toBe('tt123');
    expect(reqs[2]!.body).toMatchObject({ client_id: attr.ga_cid, events: [{ name: 'sign_up' }] });
  });

  it('没密钥、没开服务端回传、非转化事件都不发', async () => {
    expect(await buildConversionRequests({}, cfg, input, attr)).toEqual([]);
    expect(
      await buildConversionRequests(secrets, { ...cfg, serverSide: false }, input, attr),
    ).toEqual([]);
    expect(
      await buildConversionRequests(secrets, cfg, { ...input, event: 'game_start' }, attr),
    ).toEqual([]);
    // GA4 没有 client_id 不发
    const r = await buildConversionRequests(secrets, cfg, input, { ...attr, ga_cid: '' });
    expect(r.map((x) => x.platform)).toEqual(['meta', 'tiktok']);
  });

  it('发送结果写进回传日志（TikTok 看 body 里的 code）', async () => {
    const g = await t.guest();
    await t.call('POST', '/track', { token: g.token, body: { attribution: FB_ATTR, events: [] } });
    const fake = (async (url: string) =>
      url.includes('tiktok')
        ? new Response(JSON.stringify({ code: 40001, message: 'bad token' }))
        : new Response('{}', { status: 200 })) as unknown as typeof fetch;
    await sendConversions({ ...t.env, ...secrets }, { ...input, userId: g.userId }, fake);
    const log = await t.call('GET', '/admin/tracking/conversions', { token: ADMIN });
    const mine = log.json.items.filter((x: { userId: string }) => x.userId === g.userId);
    expect(mine.map((x: { platform: string; ok: number }) => [x.platform, x.ok]).sort()).toEqual([
      ['ga4', 1],
      ['meta', 1],
      ['tiktok', 0],
    ]);
  });
});

describe('parseAttribution', () => {
  it('清洗不合法字段', () => {
    const a = parseAttribution(
      {
        source: 'FaceBook',
        clickType: 'evil',
        clickId: 'x',
        fbp: 'nope',
        gaCid: '1.2',
        firstSeen: 1,
      },
      1_766_300_000_000,
    )!;
    expect(a).toMatchObject({
      source: 'facebook',
      clickType: '',
      clickId: '',
      fbp: '',
      gaCid: '1.2',
    });
    expect(a.firstSeen).toBe(1_766_300_000_000);
    expect(parseAttribution('x', 1)).toBeNull();
    expect(parseAttribution({}, 1)!.source).toBe('direct');
  });
});
