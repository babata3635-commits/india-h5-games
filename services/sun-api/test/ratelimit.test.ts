import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { BURST_UNITS, burst, burstDelta } from '../src/ratelimit';
import { setup, type T } from './helpers';

let t: T;
beforeAll(async () => {
  t = await setup();
});
afterAll(() => t.dispose());

/** 假的限频器：记下每次调用，按给定的答案放行或拦下 */
function fake(answer: boolean | Error = true) {
  const calls: { key: string; delta?: number }[] = [];
  const BURST: RateLimit = {
    async limit(o) {
      calls.push(o);
      if (answer instanceof Error) throw answer;
      return { success: answer };
    },
  };
  return { BURST, calls };
}
const limitRows = async () =>
  (await t.db.prepare('SELECT bucket FROM rate_limits').all<{ bucket: string }>()).results.map(
    (r) => r.bucket,
  );
const visit = (env: object, n: number) =>
  t.call('POST', '/visit', {
    body: { id: `burst-test-0000-${n}`, game: 'jet', stayMs: 0 },
    env,
    ip: '10.9.9.9',
  });

describe('防刷限频（不写数据库）', () => {
  it('每个接口按自己的上限折算额度：一分钟内刚好放行这么多次', () => {
    // 60 秒窗口：上限就是每分钟的次数
    expect(burstDelta(20, 60)).toBe(BURST_UNITS / 20);
    expect(burstDelta(60, 60)).toBe(BURST_UNITS / 60);
    expect(burstDelta(120, 60)).toBe(BURST_UNITS / 120);
    // 10 分钟窗口：折成每分钟再留一倍余量（1200/10 分钟 → 每分钟 240）
    expect(burstDelta(1200, 600)).toBe(BURST_UNITS / 240);
    expect(burstDelta(600, 600)).toBe(BURST_UNITS / 120);
    expect(burstDelta(60, 600)).toBe(BURST_UNITS / 12);
    // 上限配得再大或再小，也是正整数
    expect(burstDelta(1_000_000, 60)).toBe(1);
    expect(burstDelta(0, 60)).toBe(BURST_UNITS);
  });

  it('放行、拦下、限频器出错、没绑定限频器', async () => {
    const ok = fake(true);
    await burst(ok, 'visit:ip:1.2.3.4', 1200, 600);
    expect(ok.calls).toEqual([{ key: 'visit:ip:1.2.3.4', delta: 15 }]);
    await expect(burst(fake(false), 'x', 20, 60)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      extra: { retryAfter: 60 },
    });
    await expect(burst(fake(new Error('down')), 'x', 20, 60)).resolves.toBeUndefined();
    await expect(burst({}, 'x', 20, 60)).resolves.toBeUndefined();
  });

  it('wrangler.jsonc 里的限频器和代码对得上：上限 20 次的接口，第 21 次被拦', async () => {
    const proxy = await getPlatformProxy<{ BURST: RateLimit }>({ persist: false });
    try {
      const env = { BURST: proxy.env.BURST };
      expect(env.BURST).toBeTruthy();
      for (let i = 0; i < 20; i++) await burst(env, 'daily:user:u1', 20, 60);
      await expect(burst(env, 'daily:user:u1', 20, 60)).rejects.toMatchObject({
        code: 'RATE_LIMITED',
      });
      // 各人各算
      await expect(burst(env, 'daily:user:u2', 20, 60)).resolves.toBeUndefined();
    } finally {
      await proxy.dispose();
    }
  });

  it('打开记录、埋点这些上报不再往 rate_limits 写；限频器说不行就回 429', async () => {
    const before = await limitRows();
    const on = fake(true);
    expect((await visit(on, 1)).status).toBe(200);
    const g = await t.guest('10.9.9.9');
    const tr = await t.call('POST', '/track', {
      token: g.token,
      body: { events: [{ name: 'first_open' }] },
      env: on,
      ip: '10.9.9.9',
    });
    expect(tr.status).toBeLessThan(300);
    expect(on.calls.map((c) => c.key)).toEqual(['visit:ip:10.9.9.9', 'track:ip:10.9.9.9']);
    // 新增的只有建游客账号那一条（登录类限频仍记在数据库）
    const added = (await limitRows()).filter((b) => !before.includes(b));
    expect(added).toEqual(['auth:ip:10.9.9.9']);

    const blocked = await visit(fake(false), 2);
    expect(blocked.status).toBe(429);
    expect(blocked.json.error).toBe('RATE_LIMITED');
    expect(Number(blocked.headers.get('retry-after'))).toBe(60);
    const n = await t.db
      .prepare(`SELECT COUNT(*) AS n FROM game_visits WHERE id = 'burst-test-0000-2'`)
      .first<{ n: number }>();
    expect(n!.n).toBe(0);
  });
});
