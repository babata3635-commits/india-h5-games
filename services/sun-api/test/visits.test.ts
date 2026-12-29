import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, setup, type T } from './helpers';
import { istDay } from '../src/tracking';
import { cleanupVisits, summarize } from '../src/visits';

let t: T;
beforeAll(async () => {
  t = await setup();
});
afterAll(() => t.dispose());

const id = (n: number) => `visit-test-0000-${n}`;
const base = {
  game: 'jet',
  source: 'Facebook',
  campaign: 'jet_hl',
  adId: '1202531',
  landing: true,
};
const post = (n: number, extra: object = {}, token?: string) =>
  t.call('POST', '/visit', { token, body: { ...base, id: id(n), ...extra } });
const row = (n: number) =>
  t.env.DB.prepare('SELECT * FROM game_visits WHERE id = ?')
    .bind(id(n))
    .first<Record<string, unknown>>();

describe('每次打开的记录', () => {
  it('同一次打开多次上报合并成一行：各步只记第一次，停留取最大，账号可以后补', async () => {
    const g = await t.guest();
    expect((await post(1, { stayMs: 0 })).status).toBe(200);
    expect(await row(1)).toMatchObject({ user_id: null, load_ms: null, source: 'facebook' });
    await post(1, { loadMs: 2100.4, readyMs: 5200, stayMs: 6000 }, g.token);
    await post(1, { loadMs: 9999, playMs: 8000, stayMs: 30_000 });
    await post(1, { stayMs: 12_000 }); // 晚到的旧上报
    expect(await row(1)).toMatchObject({
      user_id: g.userId,
      load_ms: 2100,
      ready_ms: 5200,
      play_ms: 8000,
      stay_ms: 30_000,
      landing: 1,
      ad_id: '1202531',
    });
  });

  it('格式不对拒绝，离谱的时间不记或封顶', async () => {
    expect((await post(2, { id: 'x' })).status).toBe(400);
    expect((await post(2, { game: '../x' })).status).toBe(400);
    await post(2, { loadMs: -5, readyMs: 'soon', stayMs: 9e12, adId: '<b>' });
    expect(await row(2)).toMatchObject({ load_ms: null, ready_ms: null, ad_id: '' });
    expect((await row(2))!.stay_ms).toBe(6 * 3_600_000);
    await t.env.DB.prepare('DELETE FROM game_visits WHERE id = ?').bind(id(2)).run();
  });

  it('报表：站内跳转不算进打开秒数，可以只看广告点击；要管理员', async () => {
    await post(3, { loadMs: 4100, stayMs: 10_000 });
    await post(4, { loadMs: 100, readyMs: 200, stayMs: 20_000, landing: false });
    await post(5, { stayMs: 1000, adId: '' });
    const day = istDay(Date.now());
    const path = `/admin/tracking/visits?from=${day}&to=${day}`;
    expect((await t.call('GET', path)).status).toBe(401);
    const all = await t.call('GET', path, { token: ADMIN });
    expect(all.json.items).toHaveLength(1);
    expect(all.json.items[0]).toMatchObject({
      visits: 4,
      load: { n: 2, median: 3.1, avg: 3.1 },
      ready: { n: 1, median: 5.2 },
      readyCount: 2,
      playCount: 1,
      stay: { n: 4, median: 15 },
    });
    const ads = await t.call('GET', `${path}&ads=1`, { token: ADMIN });
    expect(ads.json.items[0].visits).toBe(3);
  });

  it('90 天前的清掉', async () => {
    await cleanupVisits(t.env.DB, Date.now() + 91 * 86_400_000);
    expect(await row(1)).toBeNull();
  });

  it('summarize：没有样本时是 null', () => {
    expect(summarize([null])).toEqual({ n: 0, median: null, avg: null });
    expect(summarize([1000, 3000, 8000])).toEqual({ n: 3, median: 3, avg: 4 });
  });
});
