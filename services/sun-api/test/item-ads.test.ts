import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN, setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup();
  await t.call('PUT', '/admin/prices', {
    token: ADMIN,
    body: {
      gameId: 'jod',
      items: [
        { item: 'extra_moves', price: 2000 },
        { item: 'revive', price: 4000 },
        { item: 'skip_level', price: 10000 },
      ],
    },
  });
});
afterAll(() => t.dispose());

type G = { userId: string; token: string };
const VIDEOS = [
  { id: 'v1', url: 'https://video.example.com/a.mp4', title: 'A', sec: 60 },
  { id: 'v2', url: 'https://video.example.com/b.mp4', title: 'B', sec: 12 },
];
const putAds = (patch: Record<string, unknown>) =>
  t.call('PUT', '/admin/settings/itemAds', { token: ADMIN, body: patch });
const putVideos = (videos: unknown[]) =>
  t.call('PUT', '/admin/settings/tasks', { token: ADMIN, body: { videos } });
const info = (g: G, gameId = 'jod') =>
  t.call('GET', `/item-ads?gameId=${gameId}`, { token: g.token });
const start = (g: G, body: Record<string, unknown> = {}) =>
  t.call('POST', '/item-ads/start', {
    token: g.token,
    body: { gameId: 'jod', item: 'extra_moves', ...body },
  });
const claim = (g: G, adId: string, failed = false) =>
  t.call('POST', '/item-ads/claim', { token: g.token, body: { adId, failed } });
const age = (id: string, sec: number) =>
  t.db
    .prepare('UPDATE item_ads SET started_at = started_at - ? WHERE id = ?')
    .bind(sec * 1000, id)
    .run();
let n = 0;
const play = async (g: G) => {
  const r = await t.call('POST', '/play/start', {
    token: g.token,
    body: { gameId: 'jod', clientPlayId: `item-ad-play-${n++}-abcdef` },
  });
  expect(r.status).toBe(200);
  return r.json.playId as string;
};
/** 看完一条：开始 → 时间拨过去 → 领 */
async function watch(g: G, body: Record<string, unknown> = {}) {
  const s = await start(g, body);
  expect(s.status).toBe(200);
  await age(s.json.adId, s.json.minSec);
  return claim(g, s.json.adId);
}

beforeEach(async () => {
  await t.db.prepare(`DELETE FROM app_settings WHERE key IN ('tasks', 'itemAds')`).run();
  await t.db.prepare(`DELETE FROM item_ads`).run();
});

describe('开关', () => {
  it('默认开（有能放的视频时）；没有视频时照旧花 Sun', async () => {
    const g = await t.fundedGuest(10_000);
    await putVideos(VIDEOS);
    expect((await info(g)).json).toMatchObject({
      on: true,
      adOnly: ['skip_level'],
      sunPerRun: 1,
    });
    await putVideos([]);
    expect((await info(g)).json).toEqual({ on: false });
    expect((await start(g)).status).toBe(403);
    const r = await t.call('POST', '/spend', {
      token: g.token,
      body: { gameId: 'jod', item: 'extra_moves', clientOrderId: 'item-ads-off-0001' },
    });
    expect(r.status).toBe(200);
  });

  it('开了但没有能放的视频、或游戏不在名单里：仍然算关', async () => {
    const g = await t.guest();
    await putAds({ enabled: true, games: ['jod'] });
    expect((await info(g)).json.on).toBe(false);
    await putVideos(VIDEOS);
    expect((await info(g)).json.on).toBe(true);
    expect((await info(g, 'qila')).json.on).toBe(false);
  });

  it('每局每种道具只能花 Sun 买 1 次，换一局重新算；跳关只能看视频', async () => {
    await putVideos(VIDEOS);
    await putAds({ enabled: true, games: ['jod'] });
    const g = await t.fundedGuest(60_000);
    const i = (await info(g)).json;
    expect(i).toMatchObject({ on: true, perRun: 3, perDay: 30, dayLeft: 30, sunPerRun: 1 });
    expect(i.items).toEqual(expect.arrayContaining(['revive', 'extra_moves', 'skip_level']));
    const buy = (item: string, id: string) =>
      t.call('POST', '/spend', {
        token: g.token,
        body: { gameId: 'jod', item, clientOrderId: id },
      });
    await play(g);
    expect((await buy('extra_moves', 'item-ads-on-0001')).status).toBe(200);
    // 同一单重试照样返回原来的订单
    expect((await buy('extra_moves', 'item-ads-on-0001')).status).toBe(200);
    const over = await buy('extra_moves', 'item-ads-on-0002');
    expect(over.json).toMatchObject({ error: 'DAILY_LIMIT', scope: 'sun' });
    expect((await buy('revive', 'item-ads-on-0003')).status).toBe(200);
    expect((await buy('skip_level', 'item-ads-on-0004')).status).toBe(403);
    await t.db
      .prepare('UPDATE plays SET ended_at = started_at WHERE user_id = ?')
      .bind(g.userId)
      .run();
    await play(g);
    expect((await buy('extra_moves', 'item-ads-on-0005')).status).toBe(200);
  });

  it('sunPerRun = 0：只能看视频', async () => {
    await putVideos(VIDEOS);
    await putAds({ enabled: true, games: ['jod'], sunPerRun: 0 });
    const g = await t.fundedGuest(30_000);
    const r = await t.call('POST', '/spend', {
      token: g.token,
      body: { gameId: 'jod', item: 'extra_moves', clientOrderId: 'item-ads-zero-0001' },
    });
    expect(r.status).toBe(403);
  });

  it('跳关看视频：不占这一局的次数', async () => {
    await putVideos(VIDEOS);
    await putAds({ enabled: true, games: ['jod'], perRun: 1 });
    const g = await t.guest();
    const p = await play(g);
    expect((await watch(g, { playId: p })).json.granted).toBe(true);
    expect((await start(g, { playId: p })).status).toBe(429);
    expect((await watch(g, { item: 'skip_level', playId: p })).json.granted).toBe(true);
  });

  it('后台校验', async () => {
    expect((await putAds({ games: ['Bad Game'] })).status).toBe(400);
    expect((await putAds({ perRun: 0 })).status).toBe(400);
    expect((await putAds({ enabled: true, games: ['jod', 'jod'] })).json.games).toEqual(['jod']);
  });
});

describe('看广告拿道具', () => {
  beforeEach(async () => {
    await putVideos(VIDEOS);
    await putAds({ enabled: true, games: ['jod'] });
  });

  it('要看够秒数：长视频看 maxSec 秒，短视频看完整条；视频轮着放', async () => {
    const g = await t.guest();
    const a = await start(g);
    expect(a.json).toMatchObject({ video: { id: 'v1' }, minSec: 30, dayLeft: 30, runLeft: 3 });
    expect((await claim(g, a.json.adId)).json).toMatchObject({
      granted: false,
      reason: 'too_soon',
    });
    await age(a.json.adId, 30);
    expect((await claim(g, a.json.adId)).json).toMatchObject({ granted: true, dayLeft: 29 });
    expect((await claim(g, a.json.adId)).json).toMatchObject({ granted: false, reason: 'already' });
    const b = await start(g);
    expect(b.json).toMatchObject({ video: { id: 'v2' }, minSec: 12, dayLeft: 29 });
  });

  it('每局最多 perRun 次，换一局重新算', async () => {
    const g = await t.guest();
    const p1 = await play(g);
    for (let i = 0; i < 3; i++) expect((await watch(g, { playId: p1 })).json.granted).toBe(true);
    const over = await start(g, { playId: p1 });
    expect(over.status).toBe(429);
    expect(over.json).toMatchObject({ error: 'DAILY_LIMIT', scope: 'run' });
    const p2 = await play(g);
    expect((await watch(g, { playId: p2 })).json.granted).toBe(true);
  });

  it('每天最多 perDay 次', async () => {
    await putAds({ enabled: true, games: ['jod'], perDay: 2 });
    const g = await t.guest();
    expect((await watch(g)).json.granted).toBe(true);
    expect((await watch(g)).json).toMatchObject({ granted: true, dayLeft: 0 });
    expect((await start(g)).status).toBe(429);
    expect((await info(g)).json.dayLeft).toBe(0);
  });

  it('放不出来的视频跳过；都放不出来时每局白送 fallbackFree 个，不占次数', async () => {
    const g = await t.guest();
    const p = await play(g);
    const a = await start(g, { playId: p, skip: ['v1'] });
    expect(a.json.video.id).toBe('v2');
    expect((await start(g, { playId: p, skip: ['v1', 'v2'] })).status).toBe(404);
    // 上一条 start 没成，之前那条还在
    expect((await claim(g, a.json.adId, true)).json).toMatchObject({
      granted: true,
      fallback: true,
    });
    const b = await start(g, { playId: p });
    expect(b.json).toMatchObject({ dayLeft: 30, runLeft: 3 });
    expect((await claim(g, b.json.adId, true)).json).toMatchObject({
      granted: false,
      reason: 'unavailable',
    });
  });

  it('别人的广告领不了；同时只留一条没领的', async () => {
    const g = await t.guest();
    const h = await t.guest();
    const a = await start(g);
    expect((await claim(h, a.json.adId)).status).toBe(404);
    const b = await start(g);
    await age(b.json.adId, 60);
    expect((await claim(g, a.json.adId)).status).toBe(404);
    expect((await claim(g, b.json.adId)).json.granted).toBe(true);
  });

  it('后台能看每天每款的次数', async () => {
    const g = await t.guest();
    await watch(g);
    await watch(g, { item: 'revive' });
    const r = await t.call('GET', '/admin/item-ads/stats?days=3', { token: ADMIN });
    expect(r.status).toBe(200);
    expect(r.json.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ gameId: 'jod', item: 'extra_moves', watched: 1, fallback: 0 }),
        expect.objectContaining({ gameId: 'jod', item: 'revive', watched: 1, users: 1 }),
      ]),
    );
  });
});
