import { describe, expect, it } from 'vitest';
import { HttpWallet, WalletError } from '../src';

function fakeApi(
  handlers: Array<(url: string, init: RequestInit) => { status: number; body: unknown }>,
) {
  const calls: Array<{ url: string; auth?: string; body?: string }> = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    calls.push({ url, auth: headers.authorization, body: init.body as string | undefined });
    const h = handlers.shift();
    if (!h) throw new Error('unexpected call ' + url);
    const r = h(url, init);
    return new Response(JSON.stringify(r.body), { status: r.status });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

const login = (token: string) => () => ({ status: 200, body: { token, userId: 'u1' } });

describe('HttpWallet', () => {
  it('logs in as guest, then calls with a Bearer token', async () => {
    const { calls, fetchImpl } = fakeApi([
      login('t1'),
      () => ({ status: 200, body: { balance: 7, stars: 0 } }),
    ]);
    const w = new HttpWallet({ baseUrl: 'https://api.test/', deviceId: 'dev-1', fetchImpl });
    expect(await w.getWallet()).toEqual({ balance: 7, stars: 0 });
    expect(calls[0]).toMatchObject({
      url: 'https://api.test/v1/auth/guest',
      body: '{"deviceId":"dev-1"}',
    });
    expect(calls[1]).toMatchObject({ url: 'https://api.test/v1/wallet', auth: 'Bearer t1' });
  });

  it('shares one guest login between requests sent at the same time', async () => {
    const { calls, fetchImpl } = fakeApi([
      login('t1'),
      () => ({ status: 200, body: { balance: 1, stars: 0 } }),
      () => ({ status: 200, body: { balance: 1, stars: 0 } }),
      () => ({ status: 200, body: { balance: 1, stars: 0 } }),
    ]);
    const w = new HttpWallet({ baseUrl: 'https://api.test', deviceId: 'dev-1', fetchImpl });
    await Promise.all([w.getWallet(), w.getWallet(), w.getWallet()]);
    expect(calls.filter((c) => c.url.endsWith('/auth/guest'))).toHaveLength(1);
    expect(calls.slice(1).every((c) => c.auth === 'Bearer t1')).toBe(true);
  });

  it('does not let a slow guest login overwrite an account token set meanwhile', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const fetchImpl = (async () => {
      await gate;
      return new Response(JSON.stringify({ token: 'v1.guest.x.y', userId: 'guest' }), {
        status: 200,
      });
    }) as unknown as typeof fetch;
    const w = new HttpWallet({ baseUrl: 'https://api.test', deviceId: 'dev-1', fetchImpl });
    const p = w.login();
    w.setToken('v2.acct.a.b.c');
    release();
    await p;
    expect(w.getUserId()).toBe('acct');
  });

  it('re-logs in and retries once on 401', async () => {
    const { calls, fetchImpl } = fakeApi([
      login('old'),
      () => ({ status: 401, body: {} }),
      login('new'),
      () => ({ status: 200, body: { balance: 1, stars: 0 } }),
    ]);
    const w = new HttpWallet({ baseUrl: 'https://api.test', deviceId: 'd', fetchImpl });
    expect((await w.getWallet()).balance).toBe(1);
    expect(calls.map((c) => c.auth)).toEqual([undefined, 'Bearer old', undefined, 'Bearer new']);
  });

  it('gives up after the second 401 and maps known error codes', async () => {
    const a = fakeApi([
      login('a'),
      () => ({ status: 401, body: {} }),
      login('b'),
      () => ({ status: 401, body: {} }),
    ]);
    const w1 = new HttpWallet({
      baseUrl: 'https://api.test',
      deviceId: 'd',
      fetchImpl: a.fetchImpl,
    });
    await expect(w1.getWallet()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });

    const b = fakeApi([login('a'), () => ({ status: 409, body: { error: 'KEY_USED' } })]);
    const w2 = new HttpWallet({
      baseUrl: 'https://api.test',
      deviceId: 'd',
      fetchImpl: b.fetchImpl,
    });
    const err = await w2.redeem('X').catch((e: WalletError) => e);
    expect(err).toBeInstanceOf(WalletError);
    expect((err as WalletError).code).toBe('KEY_USED');
  });

  it('login() reuses a stored account token instead of logging in as guest', async () => {
    const { calls, fetchImpl } = fakeApi([() => ({ status: 200, body: { balance: 9, stars: 0 } })]);
    const tok = 'v2.u_acct.9999999999.as_1.sig';
    const w = new HttpWallet({
      baseUrl: 'https://api.test',
      deviceId: 'd',
      fetchImpl,
      tokenStore: { get: () => tok, set: () => {} },
    });
    expect(await w.login()).toEqual({ userId: 'u_acct' });
    await w.getWallet();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.auth).toBe(`Bearer ${tok}`);
  });

  it('calls onUnauthorized with the rejected token before falling back to guest', async () => {
    const { fetchImpl } = fakeApi([
      () => ({ status: 401, body: {} }),
      login('g'),
      () => ({ status: 200, body: { balance: 0, stars: 0 } }),
    ]);
    const rejected: Array<string | null> = [];
    const w = new HttpWallet({
      baseUrl: 'https://api.test',
      deviceId: 'd',
      fetchImpl,
      tokenStore: { get: () => 'v2.u_a.1.as_1.s', set: () => {} },
      onUnauthorized: (t) => rejected.push(t),
    });
    await w.getWallet();
    expect(rejected).toEqual(['v2.u_a.1.as_1.s']);
    expect(w.getUserId()).toBe('u1');
  });
});

describe('HttpWallet: requests sent early by the page', () => {
  const G = 'v1.guest1.x.y';
  const early = (token: string | null, responses: Record<string, unknown>, at = Date.now()) => ({
    token: Promise.resolve(token),
    at,
    responses: Object.fromEntries(
      Object.entries(responses).map(([k, v]) => [k, Promise.resolve(v)]),
    ),
  });

  it('uses the early guest login and early answers without calling the API again', async () => {
    const { calls, fetchImpl } = fakeApi([]);
    const stored: string[] = [];
    const w = new HttpWallet({
      baseUrl: 'https://api.test',
      deviceId: 'dev-1',
      fetchImpl,
      tokenStore: { get: () => null, set: (t) => stored.push(t) },
      early: early(G, {
        'GET /wallet': { balance: 9, stars: 0 },
        'GET /prices?gameId=jet': { items: [{ item: 'revive', price: 100 }] },
        'POST /sessions/start {"gameId":"jet"}': { sessionId: 's1' },
      }),
    });
    expect(await w.login()).toEqual({ userId: 'guest1' });
    const [a, b] = await Promise.all([w.getWallet(), w.getWallet()]);
    expect(a).toEqual({ balance: 9, stars: 0 });
    expect(b).toEqual({ balance: 9, stars: 0 });
    expect(await w.getPrices('jet')).toEqual([{ item: 'revive', price: 100 }]);
    expect(await w.startSession('jet')).toMatchObject({ sessionId: 's1' });
    expect(calls).toHaveLength(0);
    expect(stored).toEqual([G]);
  });

  it('gives an early write answer to the first caller only', async () => {
    const { calls, fetchImpl } = fakeApi([() => ({ status: 200, body: { sessionId: 's2' } })]);
    const w = new HttpWallet({
      baseUrl: 'https://api.test',
      deviceId: 'dev-1',
      fetchImpl,
      early: early(G, { 'POST /sessions/start {"gameId":"jet"}': { sessionId: 's1' } }),
    });
    expect(await w.startSession('jet')).toMatchObject({ sessionId: 's1' });
    expect(await w.startSession('jet')).toMatchObject({ sessionId: 's2' });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ auth: `Bearer ${G}` });
  });

  it('asks the API itself when the early request failed', async () => {
    const { calls, fetchImpl } = fakeApi([
      login('v1.guest2.x.y'),
      () => ({ status: 200, body: { balance: 3, stars: 0 } }),
    ]);
    const w = new HttpWallet({
      baseUrl: 'https://api.test',
      deviceId: 'dev-1',
      fetchImpl,
      early: early(null, { 'GET /wallet': null }),
    });
    expect(await w.getWallet()).toEqual({ balance: 3, stars: 0 });
    expect(calls.map((c) => c.url.replace('https://api.test/v1', ''))).toEqual([
      '/auth/guest',
      '/wallet',
    ]);
  });

  it('asks the API itself when one early answer is missing but keeps the early login', async () => {
    const { calls, fetchImpl } = fakeApi([() => ({ status: 200, body: { balance: 4, stars: 0 } })]);
    const w = new HttpWallet({
      baseUrl: 'https://api.test',
      deviceId: 'dev-1',
      fetchImpl,
      early: early(G, { 'GET /wallet': null }),
    });
    expect(await w.getWallet()).toEqual({ balance: 4, stars: 0 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: 'https://api.test/v1/wallet', auth: `Bearer ${G}` });
  });

  it('ignores early answers after the account changed', async () => {
    const { calls, fetchImpl } = fakeApi([
      () => ({ status: 200, body: { balance: 50, stars: 0 } }),
    ]);
    const w = new HttpWallet({
      baseUrl: 'https://api.test',
      deviceId: 'dev-1',
      fetchImpl,
      early: early(G, { 'GET /wallet': { balance: 9, stars: 0 } }),
    });
    w.setToken('v2.acct.a.b.c');
    expect(await w.getWallet()).toEqual({ balance: 50, stars: 0 });
    expect(calls[0]).toMatchObject({ auth: 'Bearer v2.acct.a.b.c' });
  });

  it('ignores an early balance made with another token', async () => {
    const { calls, fetchImpl } = fakeApi([
      () => ({ status: 200, body: { balance: 50, stars: 0 } }),
    ]);
    const w = new HttpWallet({
      baseUrl: 'https://api.test',
      deviceId: 'dev-1',
      fetchImpl,
      tokenStore: { get: () => 'v2.acct.a.b.c', set: () => undefined },
      early: early(G, { 'GET /wallet': { balance: 9, stars: 0 } }),
    });
    await w.login();
    expect(await w.getWallet()).toEqual({ balance: 50, stars: 0 });
    expect(calls[0]).toMatchObject({ auth: 'Bearer v2.acct.a.b.c' });
  });

  it('stops using the early balance after a write, after dropEarly, and when it is old', async () => {
    const live = () => ({ status: 200, body: { balance: 1, stars: 0 } });
    const mk = (
      at = Date.now(),
      handlers: Array<() => { status: number; body: unknown }> = [live],
    ) => {
      const api = fakeApi(handlers);
      const w = new HttpWallet({
        baseUrl: 'https://api.test',
        deviceId: 'dev-1',
        fetchImpl: api.fetchImpl,
        early: early(G, { 'GET /wallet': { balance: 9, stars: 0 } }, at),
      });
      return { w, calls: api.calls };
    };
    // 写请求之后
    const a = mk(Date.now(), [() => ({ status: 200, body: { ok: true, balance: 1 } }), live]);
    expect((await a.w.getWallet()).balance).toBe(9);
    await a.w.spend({ gameId: 'jet', item: 'revive', clientOrderId: 'o1' });
    expect((await a.w.getWallet()).balance).toBe(1);
    // 价格不受余额影响：写请求之后照样用抢跑的
    const d = fakeApi([() => ({ status: 200, body: { ok: true, balance: 1 } })]);
    const dw = new HttpWallet({
      baseUrl: 'https://api.test',
      deviceId: 'dev-1',
      fetchImpl: d.fetchImpl,
      early: early(G, { 'GET /prices?gameId=jet': { items: [] } }),
    });
    await dw.spend({ gameId: 'jet', item: 'revive', clientOrderId: 'o2' });
    expect(await dw.getPrices('jet')).toEqual([]);
    expect(d.calls).toHaveLength(1);
    // 宿主说不要了
    const b = mk();
    b.w.dropEarly();
    expect((await b.w.getWallet()).balance).toBe(1);
    // 页面打开太久了
    const c = mk(Date.now() - 60_000);
    expect((await c.w.getWallet()).balance).toBe(1);
  });
});
