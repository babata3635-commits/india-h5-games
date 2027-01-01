import { describe, expect, it, vi } from 'vitest';
import {
  HttpWallet,
  MockWallet,
  SunHost,
  earlyInitResult,
  earlyKeys,
  itemAdsOf,
  kindOf,
  makeEnvelope,
  memoryChannelPair,
  tokenUserId,
  type HostUI,
  type InitResult,
  type ResponsePayload,
} from '../src';

const TOKEN = 'v1.u-42.1799999999.sig';

/** sun-api 的原始返回：按路径给 */
type Replies = { wallet: unknown; prices: unknown; itemAds: unknown; session: unknown };

/** 大厅照常的路：HttpWallet（假的 fetch）+ SunHost，游戏发 init，看它回什么 */
async function viaHost(replies: Replies, watchItemAd = true): Promise<InitResult> {
  const fetchImpl = (async (url: string) => {
    const path = new URL(url).pathname;
    const body =
      path === '/v1/wallet'
        ? replies.wallet
        : path === '/v1/prices'
          ? replies.prices
          : path === '/v1/item-ads'
            ? replies.itemAds
            : path === '/v1/sessions/start'
              ? replies.session
              : null;
    return new Response(JSON.stringify(body ?? { error: 'INTERNAL' }), {
      status: body === null ? 500 : 200,
    });
  }) as unknown as typeof fetch;
  const wallet = new HttpWallet({
    baseUrl: 'https://api.test',
    deviceId: 'dev-1',
    fetchImpl,
    tokenStore: { get: () => TOKEN, set: () => {} },
  });
  const [gameCh, hostCh] = memoryChannelPair();
  const ui: HostUI = {
    confirmSpend: vi.fn(async () => true),
    promptRedeem: vi.fn(async () => false),
    ...(watchItemAd ? { watchItemAd: vi.fn(async () => 'ok' as const) } : {}),
  };
  const host = new SunHost({ gameId: 'jet', channel: hostCh, wallet, ui, onError: () => {} });
  const got = new Promise<InitResult>((resolve, reject) => {
    gameCh.onMessage((m) => {
      if (kindOf(m) !== 'response') return;
      const p = m.payload as ResponsePayload;
      if (p.ok) resolve(p.result as InitResult);
      else reject(new Error(p.error.code));
    });
  });
  gameCh.send(makeEnvelope('init', { gameId: 'jet', sdkVersion: '1.0.0' }, 'i1'));
  const r = await got;
  host.destroy();
  return r;
}

const early = (r: Replies) => earlyInitResult(TOKEN, r.wallet, r.prices, r.itemAds, r.session);

const PLAY = { fee: 5000, freeLeft: 2 };
const PRICES = { items: [{ gameId: '*', item: 'revive', price: 5000 }] };

describe('earlyInitResult answers init exactly like the lobby would', () => {
  const cases: Record<string, Replies> = {
    'wallet with play fee, item ads on': {
      wallet: { balance: 12_000, stars: 3, play: PLAY },
      prices: PRICES,
      itemAds: { on: true, items: ['revive', 'skip'], perRun: 2, adOnly: ['skip'], sunPerRun: 1 },
      session: { sessionId: 's-1' },
    },
    'item ads off': {
      wallet: { balance: 0, stars: 0, play: PLAY },
      prices: PRICES,
      itemAds: { on: false },
      session: { sessionId: 's-2' },
    },
    'item ads on but no items, defaults': {
      wallet: { balance: 5, stars: 0 },
      prices: { items: [] },
      itemAds: { on: true, items: [] },
      session: { sessionId: 's-3' },
    },
    'item ads with default perRun': {
      wallet: { balance: 5, stars: 0, play: PLAY },
      prices: PRICES,
      itemAds: { on: true, items: ['revive'] },
      session: { sessionId: 's-4' },
    },
  };
  for (const [name, replies] of Object.entries(cases))
    it(name, async () => {
      const a = early(replies);
      expect(a).not.toBeNull();
      expect(a).toEqual(await viaHost(replies));
    });

  it('a failed item-ads or session request does not block the game, same as the lobby', async () => {
    const replies: Replies = {
      wallet: { balance: 7, stars: 0, play: PLAY },
      prices: PRICES,
      itemAds: null,
      session: null,
    };
    const a = early(replies);
    expect(a).toEqual({
      userId: 'u-42',
      balance: 7,
      prices: PRICES.items,
      sessionId: '',
      play: PLAY,
    });
    expect(a).toEqual(await viaHost(replies));
  });

  it('gives nothing when login, balance or prices are missing, so the caller waits for the lobby', () => {
    const ok: Replies = {
      wallet: { balance: 1, stars: 0 },
      prices: PRICES,
      itemAds: null,
      session: null,
    };
    expect(earlyInitResult(null, ok.wallet, ok.prices, null, null)).toBeNull();
    expect(earlyInitResult('garbage', ok.wallet, ok.prices, null, null)).toBeNull();
    expect(earlyInitResult(TOKEN, null, ok.prices, null, null)).toBeNull();
    expect(earlyInitResult(TOKEN, { stars: 0 }, ok.prices, null, null)).toBeNull();
    expect(earlyInitResult(TOKEN, ok.wallet, null, null, null)).toBeNull();
    expect(earlyInitResult(TOKEN, ok.wallet, { items: 'x' }, null, null)).toBeNull();
  });
});

describe('early-init helpers', () => {
  it('tokenUserId reads guest (v1) and account (v2) tokens only', () => {
    expect(tokenUserId('v1.abc.123.sig')).toBe('abc');
    expect(tokenUserId('v2.abc.sess.123.sig')).toBe('abc');
    expect(tokenUserId('v1.abc.123')).toBeNull();
    expect(tokenUserId('v3.abc.123.sig')).toBeNull();
    expect(HttpWallet.userIdOf('v1.abc.123.sig')).toBe('abc');
  });
  it('itemAdsOf keeps only what the server sent', () => {
    expect(itemAdsOf({ on: false, items: ['revive'] })).toBeNull();
    expect(itemAdsOf({ on: true })).toBeNull();
    expect(itemAdsOf({ on: true, items: ['revive'] })).toEqual({ items: ['revive'], perRun: 3 });
    expect(itemAdsOf({ on: true, items: ['revive'], sunPerRun: 0 })).toEqual({
      items: ['revive'],
      perRun: 3,
      sunPerRun: 0,
    });
  });
  it('earlyKeys match the keys HttpWallet looks up', async () => {
    const k = earlyKeys('jet');
    const responses: Record<string, Promise<unknown>> = {
      [k.wallet]: Promise.resolve({ balance: 9, stars: 0 }),
      [k.prices]: Promise.resolve(PRICES),
      [k.itemAds]: Promise.resolve({ on: false }),
      [k.session]: Promise.resolve({ sessionId: 's-9' }),
    };
    const fetchImpl = (async (url: string) => {
      throw new Error('unexpected call ' + url);
    }) as unknown as typeof fetch;
    const w = new HttpWallet({
      baseUrl: 'https://api.test',
      deviceId: 'dev-1',
      fetchImpl,
      early: { token: Promise.resolve(TOKEN), at: Date.now(), responses },
    });
    expect((await w.getWallet()).balance).toBe(9);
    expect(await w.getPrices('jet')).toEqual(PRICES.items);
    expect(await w.itemAds('jet')).toBeNull();
    expect(await w.startSession('jet')).toEqual({ sessionId: 's-9' });
  });
});

describe('a lobby that arrives late gets the missed messages in one go', () => {
  it('handles a spend that comes right behind init only after its own init is done', async () => {
    const [gameCh, hostCh] = memoryChannelPair();
    const wallet = new MockWallet({ initialBalance: 100_000 });
    const ui: HostUI = {
      confirmSpend: vi.fn(async () => true),
      promptRedeem: vi.fn(async () => false),
    };
    const host = new SunHost({ gameId: 'demo', channel: hostCh, wallet, ui, prewarm: false });
    const answers = new Map<string, ResponsePayload>();
    gameCh.onMessage((m) => {
      if (kindOf(m) === 'response' && m.id) answers.set(m.id, m.payload as ResponsePayload);
    });
    // 小脚本已经回答过 init，游戏接着发了扣费请求；大厅接手时两条一起补交
    gameCh.send(makeEnvelope('init', { gameId: 'demo', sdkVersion: '1.0.0' }, 'i1'));
    gameCh.send(makeEnvelope('spend', { item: 'revive', clientOrderId: 'order-12345' }, 's1'));
    await vi.waitFor(() => expect(answers.has('s1')).toBe(true));
    expect(answers.get('i1')).toMatchObject({ ok: true });
    expect(answers.get('s1')).toMatchObject({ ok: true, result: { balance: 95_000 } });
    host.destroy();
  });
});
