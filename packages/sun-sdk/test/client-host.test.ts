import { describe, expect, it, vi } from 'vitest';
import {
  MockWallet,
  SunHost,
  SunSDKClient,
  isEnvelope,
  makeEnvelope,
  memoryChannelPair,
  type HostUI,
  type WalletBackend,
} from '../src';

function setup(opts: { balance?: number; ui?: Partial<HostUI>; wallet?: WalletBackend } = {}) {
  const [gameCh, hostCh] = memoryChannelPair();
  const wallet = opts.wallet ?? new MockWallet({ initialBalance: opts.balance ?? 100_000 });
  const ui: HostUI = {
    confirmSpend: vi.fn(async () => true),
    promptRedeem: vi.fn(async () => false),
    ...opts.ui,
  };
  const onBalance = vi.fn();
  const host = new SunHost({ gameId: 'demo', channel: hostCh, wallet, ui, onBalance });
  const sdk = new SunSDKClient({ channel: gameCh, timeouts: { init: 200, spend: 500 } });
  return { sdk, host, wallet, ui, onBalance, gameCh, hostCh };
}

describe('SunSDK <-> SunHost', () => {
  it('init returns user, balance and prices', async () => {
    const { sdk } = setup();
    const info = await sdk.init({ gameId: 'demo' });
    expect(info.mock).toBe(false);
    expect(info.balance).toBe(100_000);
    expect(info.userId).toMatch(/^mock-/);
    expect(sdk.getPrice('revive')).toBe(5_000);
  });

  it('init fails on gameId mismatch', async () => {
    const { sdk } = setup();
    await expect(sdk.init({ gameId: 'other' })).rejects.toThrow(/game_id_mismatch/);
  });

  it('spend: confirm -> ticket, pause/resume around the dialog', async () => {
    const { sdk, ui } = setup();
    await sdk.init({ gameId: 'demo' });
    const events: string[] = [];
    sdk.onPause(() => events.push('pause'));
    sdk.onResume(() => events.push('resume'));
    const balances: number[] = [];
    sdk.onBalance((b) => balances.push(b));

    const r = await sdk.requestSpend('revive', { level: 3 });
    expect(r).toMatchObject({ ok: true, balance: 95_000 });
    expect(r.ok && r.ticket).toBeTruthy();
    expect(ui.confirmSpend).toHaveBeenCalledWith(
      expect.objectContaining({ item: 'revive', level: 3, price: 5_000, balance: 100_000 }),
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(events).toEqual(['pause', 'resume']);
    expect(balances).toEqual([95_000]);
  });

  it('spend: cancel', async () => {
    const { sdk, wallet } = setup({ ui: { confirmSpend: async () => false } });
    await sdk.init({ gameId: 'demo' });
    expect(await sdk.requestSpend('revive')).toEqual({ ok: false, reason: 'cancelled' });
    expect((await wallet.getWallet()).balance).toBe(100_000);
  });

  it('spend: insufficient when player does not redeem', async () => {
    const { sdk, ui } = setup({ balance: 10 });
    await sdk.init({ gameId: 'demo' });
    expect(await sdk.requestSpend('revive')).toEqual({ ok: false, reason: 'insufficient' });
    expect(ui.promptRedeem).toHaveBeenCalledTimes(1);
    expect(ui.confirmSpend).not.toHaveBeenCalled();
  });

  it('spend: insufficient -> redeem key -> confirm -> ok', async () => {
    const wallet = new MockWallet({ initialBalance: 0 });
    const { sdk } = setup({
      wallet,
      ui: {
        promptRedeem: async () => {
          await wallet.redeem('DEMO-100K');
          return true;
        },
      },
    });
    await sdk.init({ gameId: 'demo' });
    expect(await sdk.requestSpend('revive')).toMatchObject({ ok: true, balance: 95_000 });
  });

  it('spend: wallet failure maps to error, never throws', async () => {
    const wallet = new MockWallet();
    wallet.spend = async () => {
      throw new Error('boom');
    };
    const { sdk } = setup({ wallet });
    await sdk.init({ gameId: 'demo' });
    expect(await sdk.requestSpend('revive')).toEqual({ ok: false, reason: 'error' });
  });

  it('spend: times out as error when host never answers', async () => {
    const [gameCh, hostCh] = memoryChannelPair();
    hostCh.onMessage((m) => {
      if (m.type === 'khelo24:init') {
        hostCh.send(
          makeEnvelope(
            'response',
            { ok: true, result: { userId: 'u', balance: 1, prices: [], sessionId: '' } },
            m.id,
          ),
        );
      }
    });
    const sdk = new SunSDKClient({ channel: gameCh, timeouts: { init: 200, spend: 30 } });
    await sdk.init({ gameId: 'demo' });
    expect(await sdk.requestSpend('revive')).toEqual({ ok: false, reason: 'error' });
  });

  it('gameOver ends the session with the tickets of that run', async () => {
    const wallet = new MockWallet();
    const end = vi.spyOn(wallet, 'endSession');
    const { sdk } = setup({ wallet });
    await sdk.init({ gameId: 'demo' });
    const r = await sdk.requestSpend('revive');
    sdk.gameOver({ level: 2, score: 900 });
    await new Promise((r) => setTimeout(r, 5));
    expect(end).toHaveBeenCalledWith(
      expect.objectContaining({ level: 2, score: 900, tickets: [r.ok ? r.ticket : ''] }),
    );
  });

  it('host can push balance and pause/resume', async () => {
    const { sdk, host } = setup();
    await sdk.init({ gameId: 'demo' });
    const seen: unknown[] = [];
    sdk.onBalance((b) => seen.push(b));
    sdk.onPause(() => seen.push('pause'));
    sdk.onResume(() => seen.push('resume'));
    sdk.onLang((l) => seen.push(l));
    host.pause();
    host.pushBalance(123);
    host.resume();
    host.pushLang('hi');
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toEqual(['pause', 123, 'resume', 'hi']);
    expect(sdk.getBalance()).toBe(123);
  });

  it('host rejects malformed spend requests', async () => {
    const { gameCh, wallet } = setup();
    const send = (payload: unknown, id: string) =>
      new Promise((resolve) => {
        const off = gameCh.onMessage((m) => {
          if (m.id === id) {
            off();
            resolve(m.payload);
          }
        });
        gameCh.send(makeEnvelope('spend', payload, id));
      });
    gameCh.send(makeEnvelope('init', { gameId: 'demo', sdkVersion: 't' }, 'i1'));
    const bad = { ok: false, error: { code: 'error', message: 'bad_request' } };
    expect(await send({ item: 'revive', clientOrderId: 'short' }, 'a')).toEqual(bad);
    expect(await send({ item: 'revive', clientOrderId: 'has space 123' }, 'b')).toEqual(bad);
    expect(await send({ item: 'revive', level: 0, clientOrderId: 'order-12345' }, 'c')).toEqual(
      bad,
    );
    expect(await send({ item: 'gold', clientOrderId: 'order-12345' }, 'd')).toEqual(bad);
    expect((await wallet.getWallet()).balance).toBe(100_000);
  });

  it('host rejects unsupported protocol versions', async () => {
    const { gameCh } = setup();
    const got = new Promise((resolve) => gameCh.onMessage(resolve));
    gameCh.send({ ...makeEnvelope('init', { gameId: 'demo' }, 'x1'), v: 2 as unknown as 1 });
    expect(await got).toMatchObject({
      id: 'x1',
      payload: { ok: false, error: { code: 'error', message: 'unsupported_version' } },
    });
  });
});

describe('wire format', () => {
  it('uses the khelo24: prefix and ignores legacy bridge messages without a version', () => {
    expect(makeEnvelope('spend', { item: 'revive' }, 'a')).toEqual({
      type: 'khelo24:spend',
      v: 1,
      id: 'a',
      payload: { item: 'revive' },
    });
    expect(isEnvelope({ type: 'khelo24:spend', sun: 5000 })).toBe(false);
    expect(isEnvelope({ type: 'other:spend', v: 1 })).toBe(false);
  });
});

describe('SunSDK mock mode', () => {
  it('spends from the local wallet with its own confirm', async () => {
    const mockConfirm = vi.fn(async () => true);
    const sdk = new SunSDKClient({ mode: 'mock', mockWallet: new MockWallet(), mockConfirm });
    const info = await sdk.init({ gameId: 'demo' });
    expect(info).toMatchObject({ mock: true, balance: 100_000 });
    expect(await sdk.requestSpend('revive')).toMatchObject({ ok: true, balance: 95_000 });
    expect(mockConfirm).toHaveBeenCalledTimes(1);
  });

  it('is off unless allowMock is set: no fake Sun in production builds', async () => {
    // 没有大厅（不在 iframe 里）且没开 allowMock：init 直接失败
    await expect(new SunSDKClient().init({ gameId: 'demo' })).rejects.toThrow(/no_host/);
    const dev = new SunSDKClient({ mockWallet: new MockWallet() });
    expect((await dev.init({ gameId: 'demo', allowMock: true })).mock).toBe(true);
  });

  it('reports cancelled and insufficient', async () => {
    const sdk = new SunSDKClient({
      mode: 'mock',
      mockWallet: new MockWallet({ initialBalance: 6_000 }),
      mockConfirm: async ({ title }) => !title.startsWith('Use'),
    });
    await sdk.init({ gameId: 'demo' });
    expect(await sdk.requestSpend('revive')).toEqual({ ok: false, reason: 'cancelled' });
    expect(await sdk.requestSpend('skip_level')).toEqual({ ok: false, reason: 'insufficient' });
  });
});
