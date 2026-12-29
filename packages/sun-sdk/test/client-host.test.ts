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

  it('openGames asks the lobby to show the game list; hosts without it ignore the message', async () => {
    const openGames = vi.fn();
    const { sdk } = setup({ ui: { openGames } });
    await sdk.init({ gameId: 'demo' });
    sdk.openGames();
    await vi.waitFor(() => expect(openGames).toHaveBeenCalledTimes(1));

    const old = setup();
    await old.sdk.init({ gameId: 'demo' });
    expect(() => old.sdk.openGames()).not.toThrow();
  });

  it('reportPanelCorner tells the lobby where the result panel corner is; bad numbers become null', async () => {
    const panelCorner = vi.fn();
    const { sdk } = setup({ ui: { panelCorner } });
    await sdk.init({ gameId: 'demo' });
    sdk.reportPanelCorner({ x: 0.8, y: 0.3, size: 0.1 });
    await vi.waitFor(() =>
      expect(panelCorner).toHaveBeenLastCalledWith({ x: 0.8, y: 0.3, size: 0.1 }),
    );
    const under = { x: 0.5, y: 0.7 };
    sdk.reportPanelCorner({ x: 0.8, y: 0.3, size: 0.1, under });
    await vi.waitFor(() =>
      expect(panelCorner).toHaveBeenLastCalledWith({ x: 0.8, y: 0.3, size: 0.1, under }),
    );
    sdk.reportPanelCorner(null);
    await vi.waitFor(() => expect(panelCorner).toHaveBeenLastCalledWith(null));
    sdk.reportPanelCorner({ x: 3, y: 0.3, size: 0.1 });
    await vi.waitFor(() => expect(panelCorner).toHaveBeenCalledTimes(4));
    expect(panelCorner).toHaveBeenLastCalledWith(null);

    const old = setup();
    await old.sdk.init({ gameId: 'demo' });
    expect(() => old.sdk.reportPanelCorner({ x: 0.5, y: 0.5, size: 0.1 })).not.toThrow();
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

  it('reports play steps to the host and drops unknown ones', async () => {
    const [hostCh, gameCh] = memoryChannelPair();
    const onStep = vi.fn();
    const host = new SunHost({
      gameId: 'demo',
      channel: hostCh,
      wallet: new MockWallet(),
      ui: { confirmSpend: async () => true, promptRedeem: async () => false },
      onStep,
    });
    const sdk = new SunSDKClient({ channel: gameCh });
    await sdk.init({ gameId: 'demo' });
    sdk.reportStep('play');
    sdk.reportStep('nope' as never);
    sdk.reportStep('move1');
    sdk.reportStep('real');
    await new Promise((r) => setTimeout(r, 5));
    expect(onStep.mock.calls).toEqual([['play'], ['move1'], ['real']]);
    host.destroy();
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

describe('SunHost 减少等待', () => {
  it('建好就预取 init 数据：游戏 init 时不再重新请求', async () => {
    const wallet = new MockWallet({ initialBalance: 100_000 });
    const login = vi.spyOn(wallet, 'login');
    const getWallet = vi.spyOn(wallet, 'getWallet');
    const getPrices = vi.spyOn(wallet, 'getPrices');
    const startSession = vi.spyOn(wallet, 'startSession');
    const { sdk } = setup({ wallet });
    // 游戏还没 init，请求已经发出
    await new Promise((r) => setTimeout(r, 0));
    expect(login).toHaveBeenCalledTimes(1);
    expect(getPrices).toHaveBeenCalledTimes(1);
    const info = await sdk.init({ gameId: 'demo' });
    expect(info.balance).toBe(100_000);
    expect(login).toHaveBeenCalledTimes(1);
    expect(getWallet).toHaveBeenCalledTimes(1);
    expect(getPrices).toHaveBeenCalledTimes(1);
    expect(startSession).toHaveBeenCalledTimes(1);
  });

  it('预取失败时 init 会重试一次', async () => {
    const wallet = new MockWallet({ initialBalance: 100_000 });
    const getWallet = vi.spyOn(wallet, 'getWallet').mockRejectedValueOnce(new Error('offline'));
    const { sdk } = setup({ wallet });
    const info = await sdk.init({ gameId: 'demo' });
    expect(info.balance).toBe(100_000);
    expect(getWallet).toHaveBeenCalledTimes(2);
  });

  it('已知余额够付：确认前不再查余额', async () => {
    const wallet = new MockWallet({ initialBalance: 100_000 });
    const { sdk, ui } = setup({ wallet });
    await sdk.init({ gameId: 'demo' });
    const getWallet = vi.spyOn(wallet, 'getWallet');
    expect(await sdk.requestSpend('revive')).toMatchObject({ ok: true, balance: 95_000 });
    expect(await sdk.requestSpend('revive')).toMatchObject({ ok: true, balance: 90_000 });
    expect(getWallet).not.toHaveBeenCalled();
    expect(ui.confirmSpend).toHaveBeenLastCalledWith(expect.objectContaining({ balance: 95_000 }));
  });

  it('记的余额过时（别处花掉了）：服务器说不够就重新查，再引导兑换', async () => {
    const wallet = new MockWallet({ initialBalance: 6_000 });
    const promptRedeem = vi.fn(async () => false);
    const { sdk } = setup({ wallet, ui: { promptRedeem } });
    await sdk.init({ gameId: 'demo' });
    // 另一个标签页花掉了 5,000，这边还以为有 6,000
    await wallet.spend({ gameId: 'demo', item: 'revive', clientOrderId: 'other-tab-0001' });
    expect(await sdk.requestSpend('revive')).toEqual({ ok: false, reason: 'insufficient' });
    expect(promptRedeem).toHaveBeenCalledWith(expect.objectContaining({ balance: 1_000 }));
  });

  it('大厅推送新余额后按新余额判断', async () => {
    const wallet = new MockWallet({ initialBalance: 0 });
    const { sdk, host, ui } = setup({ wallet });
    await sdk.init({ gameId: 'demo' });
    await wallet.redeem('DEMO-100K');
    host.pushBalance(100_000);
    expect(await sdk.requestSpend('revive')).toMatchObject({ ok: true, balance: 95_000 });
    expect(ui.promptRedeem).not.toHaveBeenCalled();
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

describe('竞猜对局 round', () => {
  it('variant: max 走 <gameId>-max（押注翻倍）；不认识的 variant 被拒', async () => {
    const [gameCh, hostCh] = memoryChannelPair();
    const wallet = new MockWallet({ initialBalance: 50_000 });
    new SunHost({
      gameId: 'hilo',
      channel: hostCh,
      wallet,
      ui: { confirmSpend: async () => true, promptRedeem: async () => false },
    });
    const sdk = new SunSDKClient({ channel: gameCh, timeouts: { init: 200, round: 500 } });
    await sdk.init({ gameId: 'hilo' });

    const cfg = await sdk.requestRound({ op: 'config', variant: 'max' });
    if (!cfg.ok || cfg.result.op !== 'config') throw new Error('config failed');
    expect(cfg.result.info.gameId).toBe('hilo-max');
    expect(cfg.result.info.minStake).toBe(1000);
    expect(cfg.result.info.stakes).toEqual([1000, 2000, 4000, 10_000, 20_000]);

    const low = await sdk.requestRound({
      op: 'start',
      clientRoundId: 'hilo-max-test-1',
      params: { stake: 500 },
      variant: 'max',
    });
    expect(low.ok).toBe(false);

    const r = await sdk.requestRound({
      op: 'start',
      clientRoundId: 'hilo-max-test-2',
      params: { stake: 2000 },
      variant: 'max',
    });
    if (!r.ok || r.result.op !== 'start') throw new Error('start failed');
    expect(r.result.round.gameId).toBe('hilo-max');
    expect(r.result.round.balance).toBe(48_000);

    const bad = await sdk.requestRound({ op: 'config', variant: 'mega' } as never);
    expect(bad.ok).toBe(false);
  });

  it('gameId 由大厅填（游戏不能冒充别的游戏）；defer 时等 reveal 再更新余额', async () => {
    const [gameCh, hostCh] = memoryChannelPair();
    const wallet = new MockWallet({ initialBalance: 10_000 });
    const onBalance = vi.fn();
    new SunHost({
      gameId: 'hilo',
      channel: hostCh,
      wallet,
      ui: { confirmSpend: async () => true, promptRedeem: async () => false },
      onBalance,
    });
    const sdk = new SunSDKClient({ channel: gameCh, timeouts: { init: 200, round: 500 } });
    await sdk.init({ gameId: 'hilo' });

    const cfg = await sdk.requestRound({ op: 'config' });
    expect(cfg.ok && cfg.result.op === 'config' && cfg.result.info.gameId).toBe('hilo');

    const r = await sdk.requestRound({
      op: 'start',
      clientRoundId: 'hilo-test-0001',
      params: { stake: 1000 },
      gameId: 'rally',
    } as never);
    expect(r.ok).toBe(true);
    if (!r.ok || r.result.op !== 'start') throw new Error('start failed');
    expect(r.result.round.gameId).toBe('hilo');
    expect(r.result.round.balance).toBe(9_000);
    expect(onBalance).toHaveBeenLastCalledWith(9_000);
    expect(sdk.getBalance()).toBe(9_000);

    // defer：先不更新显示，reveal 后才更新
    onBalance.mockClear();
    const round = r.result.round;
    const skip = await sdk.requestRound({
      op: 'act',
      roundId: round.roundId,
      actionId: 'hilo-act-0001',
      seq: 0,
      action: { type: 'skip' },
      defer: true,
    });
    expect(skip.ok).toBe(true);
    expect(onBalance).not.toHaveBeenCalled();
    sdk.reveal();
    await new Promise((res) => setTimeout(res, 0));
    expect(onBalance).toHaveBeenCalledWith(9_000);
  });

  it('余额不足返回 insufficient；不支持竞猜的钱包返回 error', async () => {
    const { sdk } = setup({ balance: 100 });
    await sdk.init({ gameId: 'demo' });
    const r = await sdk.requestRound({ op: 'config' });
    // demo 不是竞猜游戏
    expect(r.ok).toBe(false);

    const [gameCh, hostCh] = memoryChannelPair();
    const w = new MockWallet({ initialBalance: 100 });
    new SunHost({
      gameId: 'hilo',
      channel: hostCh,
      wallet: w,
      ui: { confirmSpend: async () => true, promptRedeem: async () => false },
    });
    const s2 = new SunSDKClient({ channel: gameCh, timeouts: { init: 200, round: 500 } });
    await s2.init({ gameId: 'hilo' });
    const poor = await s2.requestRound({
      op: 'start',
      clientRoundId: 'hilo-poor-0001',
      params: { stake: 500 },
    });
    expect(poor).toMatchObject({ ok: false, reason: 'insufficient' });

    const [g3, h3] = memoryChannelPair();
    const bare: WalletBackend = {
      login: () => w.login(),
      getWallet: () => w.getWallet(),
      redeem: (c) => w.redeem(c),
      getPrices: (g) => w.getPrices(g),
      spend: (q) => w.spend(q),
      startSession: (g) => w.startSession(g),
      endSession: (q) => w.endSession(q),
    };
    new SunHost({
      gameId: 'hilo',
      channel: h3,
      wallet: bare,
      ui: { confirmSpend: async () => true, promptRedeem: async () => false },
    });
    const s3 = new SunSDKClient({ channel: g3, timeouts: { init: 200, round: 500 } });
    await s3.init({ gameId: 'hilo' });
    expect(await s3.requestRound({ op: 'config' })).toMatchObject({
      ok: false,
      message: 'unsupported',
    });
  });
});
