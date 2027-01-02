import { describe, expect, it, vi } from 'vitest';
import {
  HttpWallet,
  MockWallet,
  SunHost,
  SunSDKClient,
  WalletError,
  memoryChannelPair,
  type EndPlayRequest,
  type HostUI,
  type ItemAdOutcome,
  type ItemAdRequest,
  type ItemAdsInfo,
  type WalletBackend,
} from '../src';

/** 本地假钱包 + 「看广告换道具」开关 + 最简单的开局后端（只记局号和结束时报了什么）。 */
function setup(o: { ads?: ItemAdsInfo | null; watch?: ItemAdOutcome; noUi?: boolean } = {}) {
  const base = new MockWallet({ initialBalance: 50_000 });
  const ended: EndPlayRequest[] = [];
  let plays = 0;
  const wallet: WalletBackend = {
    login: () => base.login(),
    getWallet: async () => ({ ...(await base.getWallet()), play: { fee: 0, freeLeft: 0 } }),
    redeem: (c) => base.redeem(c),
    getPrices: (g) => base.getPrices(g),
    spend: vi.fn((r) => base.spend(r)),
    startSession: (g) => base.startSession(g),
    endSession: (r) => base.endSession(r),
    itemAds: vi.fn(async (): Promise<ItemAdsInfo | null> =>
      o.ads === undefined ? { items: ['extra_moves', 'revive'], perRun: 3 } : o.ads,
    ),
    async startPlay() {
      const { balance } = await base.getWallet();
      return {
        playId: `p_${++plays}`,
        fee: 0,
        free: true,
        fromBucket: 0,
        fromWallet: 0,
        balance,
        bucket: { amount: 0, cap: 0, perMin: 0, fullAt: null, serverNow: Date.now() },
        freeLeft: 0,
        refundUntil: 0,
        xp: { earned: 0, total: 0, level: 1, leveledUp: false },
      };
    },
    async endPlay(req) {
      ended.push(req);
      return {
        ok: true,
        best: { score: req.score, level: req.level, newBest: false },
        xp: { earned: 0, total: 0, level: 1, leveledUp: false },
      };
    },
  };
  const watched: ItemAdRequest[] = [];
  const ui: HostUI = {
    confirmSpend: vi.fn(async () => true),
    promptRedeem: vi.fn(async () => false),
    ...(o.noUi
      ? {}
      : {
          watchItemAd: async (req) => {
            watched.push(req);
            return o.watch ?? 'ok';
          },
        }),
  };
  const [a, b] = memoryChannelPair();
  const host = new SunHost({ gameId: 'jod', channel: a, wallet, ui });
  const sdk = new SunSDKClient({ channel: b });
  return { host, sdk, wallet, ui, watched, ended, base };
}

describe('看广告换道具', () => {
  it('没开时 init 不带 ads，道具照旧花 Sun', async () => {
    const t = setup({ ads: null });
    const info = await t.sdk.init({ gameId: 'jod' });
    expect(info.ads).toBeUndefined();
    expect(t.sdk.getItemAds()).toBeUndefined();
    const r = await t.sdk.requestSpend('extra_moves');
    expect(r.ok).toBe(true);
    expect(t.wallet.spend).toHaveBeenCalledTimes(1);
    expect(t.watched).toEqual([]);
  });

  it('大厅不会放广告（没实现 watchItemAd）时不问后端，也算没开', async () => {
    const t = setup({ noUi: true });
    expect((await t.sdk.init({ gameId: 'jod' })).ads).toBeUndefined();
    expect(t.wallet.itemAds).not.toHaveBeenCalled();
  });

  it('开了：走广告的道具放视频、不扣 Sun；跳关照旧花 Sun', async () => {
    const t = setup();
    const info = await t.sdk.init({ gameId: 'jod' });
    expect(info.ads).toEqual({ items: ['extra_moves', 'revive'], perRun: 3 });
    const before = (await t.base.getWallet()).balance;

    const r = await t.sdk.requestSpend('revive', { level: 2 });
    expect(r).toEqual({ ok: true, ticket: '', balance: before, ad: true });
    expect(t.watched).toEqual([{ gameId: 'jod', item: 'revive', level: 2 }]);
    expect(t.wallet.spend).not.toHaveBeenCalled();
    expect(t.ui.confirmSpend).not.toHaveBeenCalled();
    expect((await t.base.getWallet()).balance).toBe(before);

    const s = await t.sdk.requestSpend('skip_level');
    expect(s.ok).toBe(true);
    expect(t.wallet.spend).toHaveBeenCalledTimes(1);
    expect((await t.base.getWallet()).balance).toBeLessThan(before);
  });

  it('带上正在进行的这一局，服务端按它限每局次数', async () => {
    const t = setup();
    await t.sdk.init({ gameId: 'jod' });
    await t.sdk.startPlay({ level: 3 });
    await t.sdk.requestSpend('extra_moves');
    expect(t.watched[0]).toEqual({ gameId: 'jod', item: 'extra_moves', playId: 'p_1' });
  });

  it.each([
    ['cancelled', 'cancelled'],
    ['limit', 'error'],
    ['error', 'error'],
  ] as const)('没看完（%s）→ 游戏收到 %s，道具不生效', async (watch, reason) => {
    const t = setup({ watch });
    await t.sdk.init({ gameId: 'jod' });
    expect(await t.sdk.requestSpend('extra_moves')).toEqual({ ok: false, reason });
  });
});

describe('进游戏时没查到「看广告换道具」的设置', () => {
  const ads: ItemAdsInfo = { items: ['extra_moves', 'revive'], perRun: 3, sunPerRun: 1 };
  const down = new WalletError('NETWORK', 'down');

  it('不卡住 init；后台补查到了就告诉游戏', async () => {
    const t = setup({ ads });
    vi.mocked(t.wallet.itemAds!).mockRejectedValueOnce(down);
    expect((await t.sdk.init({ gameId: 'jod' })).ads).toBeUndefined();
    const late = vi.fn();
    t.sdk.onItemAds(late);
    await vi.waitFor(() => expect(t.sdk.getItemAds()).toEqual(ads), { timeout: 3_000 });
    expect(late).toHaveBeenCalledTimes(1);
    expect(t.wallet.itemAds).toHaveBeenCalledTimes(2);
    t.host.destroy();
  });

  it('还没补查到就点了道具：当场查，弹窗里照样有看视频', async () => {
    const t = setup({ ads });
    vi.mocked(t.wallet.itemAds!).mockRejectedValueOnce(down).mockRejectedValueOnce(down);
    await t.sdk.init({ gameId: 'jod' });
    vi.mocked(t.ui.confirmSpend).mockResolvedValueOnce('ad');
    expect(await t.sdk.requestSpend('extra_moves')).toMatchObject({ ok: true, ad: true });
    expect(t.ui.confirmSpend).toHaveBeenCalledWith(
      expect.objectContaining({ ad: { sunUsed: false, adUsed: false } }),
    );
    expect(t.sdk.getItemAds()).toEqual(ads);
    expect(t.wallet.spend).not.toHaveBeenCalled();
    t.host.destroy();
  });

  it('一直查不到：不弹只能花 Sun 的窗（游客会变成注册提示），告诉游戏出错、不扣 Sun；之后还能再点', async () => {
    const t = setup({ ads });
    vi.mocked(t.wallet.itemAds!).mockRejectedValue(down);
    await t.sdk.init({ gameId: 'jod' });
    let paused = 0;
    t.sdk.onPause(() => paused++);
    t.sdk.onResume(() => paused--);
    expect(await t.sdk.requestSpend('extra_moves')).toEqual({ ok: false, reason: 'error' });
    await vi.waitFor(() => expect(paused).toBe(0));
    expect(t.ui.confirmSpend).not.toHaveBeenCalled();
    expect(t.wallet.spend).not.toHaveBeenCalled();
    vi.mocked(t.wallet.itemAds!).mockResolvedValue(ads);
    expect((await t.sdk.requestSpend('extra_moves')).ok).toBe(true);
    t.host.destroy();
  });

  it('补查结果是没开：照旧花 Sun，弹窗里没有看视频', async () => {
    const t = setup({ ads: null });
    vi.mocked(t.wallet.itemAds!).mockRejectedValueOnce(down);
    await t.sdk.init({ gameId: 'jod' });
    expect((await t.sdk.requestSpend('extra_moves')).ok).toBe(true);
    expect(vi.mocked(t.ui.confirmSpend).mock.lastCall?.[0]).not.toHaveProperty('ad');
    expect(t.wallet.spend).toHaveBeenCalledTimes(1);
    expect(t.sdk.getItemAds()).toBeUndefined();
    t.host.destroy();
  });

  it('HttpWallet：没有这个接口（404）才算没开，服务器出错要抛出来', async () => {
    const wallet = (status: number, body: unknown) =>
      new HttpWallet({
        baseUrl: 'https://api.test',
        deviceId: 'dev-1',
        tokenStore: { get: () => 'v1.u.1.sig', set: () => {} },
        fetchImpl: (async () =>
          new Response(JSON.stringify(body), { status })) as unknown as typeof fetch,
      });
    expect(await wallet(200, { on: false }).itemAds('jod')).toBeNull();
    expect(await wallet(404, { error: 'NOT_FOUND' }).itemAds('jod')).toBeNull();
    await expect(wallet(500, { error: 'INTERNAL' }).itemAds('jod')).rejects.toThrow();
  });
});

describe('阳光买 1 次，再要看视频', () => {
  const ads: ItemAdsInfo = {
    items: ['extra_moves', 'revive', 'skip_level'],
    perRun: 3,
    adOnly: ['skip_level'],
    sunPerRun: 1,
  };

  it('第一次弹窗两个都能选：选阳光照常扣，选视频不扣', async () => {
    const t = setup({ ads });
    await t.sdk.init({ gameId: 'jod' });
    const a = await t.sdk.requestSpend('extra_moves');
    expect(a).toMatchObject({ ok: true });
    expect(a).not.toHaveProperty('ad');
    expect(t.ui.confirmSpend).toHaveBeenLastCalledWith(
      expect.objectContaining({ ad: { sunUsed: false, adUsed: false } }),
    );
    expect(t.wallet.spend).toHaveBeenCalledTimes(1);

    vi.mocked(t.ui.confirmSpend).mockResolvedValueOnce('ad');
    expect(await t.sdk.requestSpend('extra_moves', { sunUsed: true })).toMatchObject({ ad: true });
    expect(t.ui.confirmSpend).toHaveBeenLastCalledWith(
      expect.objectContaining({ ad: { sunUsed: true, adUsed: false } }),
    );
    expect(t.wallet.spend).toHaveBeenCalledTimes(1);
    expect(t.watched).toHaveLength(1);
  });

  it('游戏报了花 Sun 和看视频各给几个：原样给弹窗；没报、数字不对就不带', async () => {
    const t = setup({ ads });
    await t.sdk.init({ gameId: 'jod' });
    const last = () => vi.mocked(t.ui.confirmSpend).mock.lastCall?.[0];
    await t.sdk.requestSpend('extra_moves', { gives: { sun: 1, ad: 2 } });
    expect(last()).toMatchObject({ gives: { sun: 1, ad: 2 } });
    await t.sdk.requestSpend('extra_moves');
    expect(last()).not.toHaveProperty('gives');
    await t.sdk.requestSpend('extra_moves', { gives: { sun: 0, ad: 2.5 } });
    expect(last()).not.toHaveProperty('gives');
  });

  it('阳光次数用完后，就算弹窗回答花阳光也不扣', async () => {
    const t = setup({ ads });
    await t.sdk.init({ gameId: 'jod' });
    expect((await t.sdk.requestSpend('revive', { sunUsed: true })).ok).toBe(false);
    expect(t.wallet.spend).not.toHaveBeenCalled();
  });

  it('服务端说这一局买过了：重新弹窗，只留看视频', async () => {
    const t = setup({ ads });
    await t.sdk.init({ gameId: 'jod' });
    vi.mocked(t.wallet.spend).mockRejectedValueOnce(
      new WalletError('DAILY_LIMIT', 'x', { scope: 'sun' }),
    );
    vi.mocked(t.ui.confirmSpend).mockResolvedValueOnce(true).mockResolvedValueOnce('ad');
    expect(await t.sdk.requestSpend('revive')).toMatchObject({ ok: true, ad: true });
    expect(t.ui.confirmSpend).toHaveBeenCalledTimes(2);
  });

  it('阳光不够：先弹窗（可以改看视频），选了花阳光才去兑换', async () => {
    const t = setup({ ads });
    t.base.setBalance(10);
    await t.sdk.init({ gameId: 'jod' });
    vi.mocked(t.ui.confirmSpend).mockResolvedValueOnce('ad');
    expect(await t.sdk.requestSpend('revive')).toMatchObject({ ok: true, ad: true });
    expect(t.ui.promptRedeem).not.toHaveBeenCalled();
    expect(await t.sdk.requestSpend('revive')).toEqual({ ok: false, reason: 'insufficient' });
    expect(t.ui.promptRedeem).toHaveBeenCalledTimes(1);
  });

  it('跳关直接放视频，不弹花阳光的窗', async () => {
    const t = setup({ ads });
    await t.sdk.init({ gameId: 'jod' });
    expect(await t.sdk.requestSpend('skip_level', { level: 5 })).toMatchObject({ ad: true });
    expect(t.ui.confirmSpend).not.toHaveBeenCalled();
    expect(t.wallet.spend).not.toHaveBeenCalled();
  });
});

describe('gameOver 报输赢', () => {
  it('won 记进这一局的 cleared；不报就不带', async () => {
    const t = setup();
    await t.sdk.init({ gameId: 'jod' });
    await t.sdk.startPlay({ level: 3 });
    t.sdk.gameOver({ level: 3, score: 120, won: true });
    await vi.waitFor(() => expect(t.ended).toHaveLength(1));
    expect(t.ended[0]).toMatchObject({ playId: 'p_1', score: 120, level: 3, cleared: true });

    await t.sdk.startPlay({ level: 4 });
    t.sdk.gameOver({ level: 4, score: 10 });
    await vi.waitFor(() => expect(t.ended).toHaveLength(2));
    expect(t.ended[1]).not.toHaveProperty('cleared');
  });

  it('放广告时让游戏安静：pause 带 quiet；花 Sun 的确认弹窗不带', async () => {
    const t = setup();
    await t.sdk.init({ gameId: 'jod' });
    const pauses: boolean[] = [];
    let resumes = 0;
    t.sdk.onPause(({ quiet }) => pauses.push(quiet));
    t.sdk.onResume(() => resumes++);
    await t.sdk.requestSpend('extra_moves');
    expect(pauses).toEqual([true]);
    expect(resumes).toBe(1);
    await t.sdk.requestSpend('skip_level', { level: 1 });
    expect(pauses).toEqual([true, false]);
    t.host.pause();
    await Promise.resolve();
    expect(pauses[pauses.length - 1]).toBe(false);
  });

  it('刚开局、开局费还没收完就点了道具：等收完再放广告，带上这一局的局号', async () => {
    const t = setup();
    await t.sdk.init({ gameId: 'jod' });
    const starting = t.sdk.startPlay({ level: 1 }); // 不等它
    const r = await t.sdk.requestSpend('extra_moves');
    await starting;
    expect(r.ok).toBe(true);
    expect(t.watched[0]).toEqual({ gameId: 'jod', item: 'extra_moves', playId: 'p_1' });
  });
});
