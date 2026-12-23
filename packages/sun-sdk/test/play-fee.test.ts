import { describe, expect, it, vi } from 'vitest';
import {
  MockWallet,
  SunHost,
  SunSDKClient,
  WalletError,
  memoryChannelPair,
  type EndPlayRequest,
  type HostUI,
  type StartPlayRequest,
  type StartPlayResult,
  type WalletBackend,
} from '../src';

/** 在本地假钱包上加一个最简单的开局费后端：桶 + 钱包，够就扣，不够抛 INSUFFICIENT。 */
function feeWallet(opts: { bucket: number; balance: number; fee?: number; freeLeft?: number }) {
  const base = new MockWallet({ initialBalance: opts.balance });
  const fee = opts.fee ?? 5000;
  const st = { bucket: opts.bucket, freeLeft: opts.freeLeft ?? 0, n: 0 };
  const started: StartPlayRequest[] = [];
  const ended: EndPlayRequest[] = [];
  const refunded: string[] = [];
  const bucket = () => ({
    amount: st.bucket,
    cap: 30_000,
    perMin: 100,
    fullAt: null,
    serverNow: Date.now(),
  });
  const wallet: WalletBackend = {
    login: () => base.login(),
    getWallet: async () => ({
      ...(await base.getWallet()),
      bucket: bucket(),
      play: { fee, freeLeft: st.freeLeft },
    }),
    redeem: (c) => base.redeem(c),
    getPrices: (g) => base.getPrices(g),
    spend: (r) => base.spend(r),
    startSession: (g) => base.startSession(g),
    endSession: (r) => base.endSession(r),
    async startPlay(req) {
      started.push(req);
      const { balance } = await base.getWallet();
      const free = !req.party && st.freeLeft > 0;
      const due = req.party || free ? 0 : fee;
      if (st.bucket + balance < due)
        throw new WalletError('INSUFFICIENT', 'not enough', {
          fee,
          bucket: st.bucket,
          balance,
          nextPlayAt: 123,
        });
      if (free) st.freeLeft--;
      const fromBucket = Math.min(st.bucket, due);
      st.bucket -= fromBucket;
      if (due > fromBucket) base.setBalance(balance - (due - fromBucket));
      const r: StartPlayResult = {
        playId: `p_${++st.n}`,
        fee: due,
        free,
        party: !!req.party,
        fromBucket,
        fromWallet: due - fromBucket,
        balance: (await base.getWallet()).balance,
        bucket: bucket(),
        freeLeft: st.freeLeft,
        refundUntil: Date.now() + 15_000,
        xp: { earned: due / 100, total: due / 100, level: 1, leveledUp: false },
      };
      return r;
    },
    async endPlay(req) {
      ended.push(req);
      return {
        ok: true,
        best: { score: req.score, level: req.level, newBest: true },
        xp: { earned: 50, total: 100, level: 1, leveledUp: false },
      };
    },
    async refundPlay(playId) {
      refunded.push(playId);
      return { refunded: true, balance: 0, bucket: bucket(), freeLeft: st.freeLeft };
    },
  };
  return { wallet, st, started, ended, refunded, base };
}

function setup(w: ReturnType<typeof feeWallet>, ui: Partial<HostUI> = {}) {
  const [gameCh, hostCh] = memoryChannelPair();
  const onPlayStart = vi.fn();
  const onPlayEnd = vi.fn();
  const onBalance = vi.fn();
  const host = new SunHost({
    gameId: 'demo',
    channel: hostCh,
    wallet: w.wallet,
    ui: { confirmSpend: async () => true, promptRedeem: async () => false, ...ui },
    onPlayStart,
    onPlayEnd,
    onBalance,
  });
  const sdk = new SunSDKClient({ channel: gameCh, timeouts: { init: 200, play: 500 } });
  return { sdk, host, onPlayStart, onPlayEnd, onBalance };
}
const tick = () => new Promise((r) => setTimeout(r, 5));

describe('开局费：SunSDK.startPlay <-> SunHost', () => {
  it('init 带开局费信息；开局先扣桶再扣钱包；gameOver 自动结束这一局', async () => {
    const w = feeWallet({ bucket: 7000, balance: 4000 });
    const { sdk, onPlayStart, onPlayEnd } = setup(w);
    const info = await sdk.init({ gameId: 'demo' });
    expect(info.play).toEqual({ fee: 5000, freeLeft: 0 });
    expect(info.balance).toBe(4000);

    expect(await sdk.startPlay({ level: 3 })).toEqual({ ok: true, fee: 5000, free: false });
    expect(w.started[0]).toMatchObject({ gameId: 'demo', level: 3 });
    expect(w.started[0]!.clientPlayId).toMatch(/^demo-play-/);
    expect(w.st.bucket).toBe(2000);
    expect(onPlayStart).toHaveBeenCalledWith(expect.objectContaining({ fromBucket: 5000 }));

    const balances: number[] = [];
    sdk.onBalance((b) => balances.push(b));
    sdk.gameOver({ level: 3, score: 1200 });
    await tick();
    expect(w.ended).toEqual([{ playId: 'p_1', score: 1200, level: 3 }]);
    expect(onPlayEnd).toHaveBeenCalledTimes(1);

    // 第二局：桶 2000 + 钱包 3000，游戏收到新的钱包余额
    expect(await sdk.startPlay()).toMatchObject({ ok: true, fee: 5000 });
    expect(balances).toEqual([1000]);
    // 第三局不够了，大厅没有「阳光不够」面板 → insufficient
    sdk.gameOver({ level: 1, score: 0, timeMs: 245_300.4 });
    await tick();
    // 比最快用时的游戏：获胜用时一起报给服务端（取整）
    expect(w.ended[1]).toEqual({ playId: 'p_2', score: 0, level: 1, timeMs: 245_300 });
    expect(await sdk.startPlay()).toEqual({ ok: false, reason: 'insufficient' });
  });

  it('免费局和好友对战不收费；好友对战带上房间码', async () => {
    const w = feeWallet({ bucket: 0, balance: 0, freeLeft: 1 });
    const { sdk } = setup(w);
    await sdk.init({ gameId: 'demo' });
    expect(await sdk.startPlay()).toEqual({ ok: true, fee: 0, free: true });
    expect(sdk.getPlayFee()).toEqual({ fee: 5000, freeLeft: 0 });
    sdk.endPlay({ level: 1, score: 10, cleared: true });
    await tick();
    expect(w.ended[0]).toEqual({ playId: 'p_1', score: 10, level: 1, cleared: true });
    expect(await sdk.startPlay({ party: 'ABCDEF' })).toEqual({ ok: true, fee: 0, free: false });
    expect(w.started[1]).toMatchObject({ party: 'ABCDEF' });
  });

  it('不够时大厅弹「阳光不够」面板（游戏暂停）；玩家补上后自动重试', async () => {
    const w = feeWallet({ bucket: 1000, balance: 0 });
    const outOfSun = vi.fn(async () => {
      w.st.bucket = 30_000; // 玩家做了任务 / 等桶恢复
      return true;
    });
    const { sdk } = setup(w, { outOfSun });
    await sdk.init({ gameId: 'demo' });
    const events: string[] = [];
    sdk.onPause(() => events.push('pause'));
    sdk.onResume(() => events.push('resume'));
    expect(await sdk.startPlay()).toMatchObject({ ok: true, fee: 5000 });
    expect(outOfSun).toHaveBeenCalledWith({
      gameId: 'demo',
      fee: 5000,
      bucket: 1000,
      balance: 0,
      nextPlayAt: 123,
    });
    await tick();
    expect(events).toEqual(['pause', 'resume']);

    // 玩家关掉面板 → insufficient
    const w2 = feeWallet({ bucket: 0, balance: 0 });
    const s2 = setup(w2, { outOfSun: async () => false });
    await s2.sdk.init({ gameId: 'demo' });
    expect(await s2.sdk.startPlay()).toEqual({ ok: false, reason: 'insufficient' });
  });

  it('上一局没报结束就开新局：按最后报的进度结束上一局', async () => {
    const w = feeWallet({ bucket: 30_000, balance: 0 });
    const { sdk } = setup(w);
    await sdk.init({ gameId: 'demo' });
    await sdk.startPlay({ level: 2 });
    sdk.reportProgress({ level: 2, score: 700 });
    await tick();
    await sdk.startPlay({ level: 2 });
    expect(w.ended).toEqual([{ playId: 'p_1', score: 700, level: 2 }]);
  });

  it('刚开局就离开页面：自动退开局费；玩了一会儿再离开：结束这一局', async () => {
    const w = feeWallet({ bucket: 30_000, balance: 0 });
    const { sdk, host } = setup(w);
    await sdk.init({ gameId: 'demo' });
    await sdk.startPlay();
    host.destroy();
    await tick();
    expect(w.refunded).toEqual(['p_1']);
    expect(w.ended).toEqual([]);

    const w2 = feeWallet({ bucket: 30_000, balance: 0 });
    const s2 = setup(w2);
    await s2.sdk.init({ gameId: 'demo' });
    await s2.sdk.startPlay();
    s2.sdk.reportProgress({ level: 1, score: 55 });
    await tick();
    vi.useFakeTimers({ now: Date.now() + 20_000 });
    s2.host.destroy();
    vi.useRealTimers();
    await tick();
    expect(w2.refunded).toEqual([]);
    expect(w2.ended).toEqual([{ playId: 'p_1', score: 55, level: 1 }]);
  });

  it('后端不收开局费（本地钱包）或没有大厅：startPlay 直接放行', async () => {
    const [gameCh, hostCh] = memoryChannelPair();
    new SunHost({
      gameId: 'demo',
      channel: hostCh,
      wallet: new MockWallet({ initialBalance: 0 }),
      ui: { confirmSpend: async () => true, promptRedeem: async () => false },
    });
    const sdk = new SunSDKClient({ channel: gameCh, timeouts: { init: 200 } });
    const info = await sdk.init({ gameId: 'demo' });
    expect(info.play).toBeUndefined();
    expect(await sdk.startPlay()).toEqual({ ok: true, fee: 0, free: true });
    // 还没 init
    expect(await new SunSDKClient().startPlay()).toEqual({ ok: true, fee: 0, free: true });
  });
});
