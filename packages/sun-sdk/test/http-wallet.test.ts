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
