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
});
