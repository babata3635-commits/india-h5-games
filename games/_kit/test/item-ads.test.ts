import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ItemAdsInfo } from '@khelo/sun-sdk';

const mem = new Map<string, string>();

/** 每个用例一份新的 sdk.ts（里面有模块级状态），SunSDK 换成假的。 */
async function load(ads: ItemAdsInfo | undefined, outcome: 'ok' | 'cancelled' | 'error' = 'ok') {
  vi.resetModules();
  const sdkPkg = await import('@khelo/sun-sdk');
  const requestSpend = vi
    .spyOn(sdkPkg.SunSDK, 'requestSpend')
    .mockImplementation(async () =>
      outcome === 'ok'
        ? { ok: true, ticket: '', balance: 0, ad: true }
        : { ok: false, reason: outcome },
    );
  vi.spyOn(sdkPkg.SunSDK, 'init').mockResolvedValue({
    userId: 'u',
    balance: 0,
    prices: [],
    mock: false,
    ...(ads ? { ads } : {}),
  });
  vi.spyOn(sdkPkg.SunSDK, 'getItemAds').mockReturnValue(ads);
  vi.spyOn(sdkPkg.SunSDK, 'getPlayFee').mockReturnValue(undefined);
  const kit = await import('../src/sdk');
  await kit.initSdk('jod');
  return { kit, requestSpend };
}

const ADS: ItemAdsInfo = { items: ['extra_moves', 'revive'], perRun: 3 };

beforeEach(() => {
  mem.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  };
});

describe('看广告换道具（kit）', () => {
  it('没开：都按花 Sun 回答，spend 直接问大厅', async () => {
    const { kit, requestSpend } = await load(undefined);
    kit.setFreeKit('jod', { extra_moves: 1 });
    expect(kit.adsOn()).toBe(false);
    expect(kit.isAdItem('extra_moves')).toBe(false);
    expect(kit.freeLeft('extra_moves')).toBe(0);
    expect(kit.canGet('extra_moves')).toBe(true);
    expect(await kit.spend('extra_moves')).toBe('ok');
    expect(requestSpend).toHaveBeenCalledTimes(1);
  });

  it('开了：先用送的（不问大厅），用完看广告，每局最多 perRun 次', async () => {
    const { kit, requestSpend } = await load(ADS);
    kit.setFreeKit('jod', { extra_moves: 1 });
    const seen: number[] = [];
    kit.onItemsChange(() => seen.push(kit.freeLeft('extra_moves')));
    expect(kit.adsOn()).toBe(true);
    expect(kit.freeLeft('extra_moves')).toBe(1);
    expect(kit.freeLeft('revive')).toBe(0); // 复活不送

    expect(await kit.spend('extra_moves')).toBe('ok');
    expect(requestSpend).not.toHaveBeenCalled();
    expect(kit.freeLeft('extra_moves')).toBe(0);
    expect(seen).toEqual([0]);

    expect(await kit.spend('extra_moves')).toBe('ok');
    expect(await kit.spend('revive', 1)).toBe('ok');
    expect(await kit.spend('revive', 2)).toBe('ok');
    expect(requestSpend).toHaveBeenCalledTimes(3);
    expect(kit.adsLeft()).toBe(0);
    expect(kit.canGet('revive')).toBe(false);
    expect(await kit.spend('revive', 2)).toBe('error');
    expect(requestSpend).toHaveBeenCalledTimes(3);
    // 跳关不走广告，一直能花 Sun
    expect(kit.isAdItem('skip_level')).toBe(false);
    expect(kit.canGet('skip_level')).toBe(true);
  });

  it('阳光买 1 次：用完送的标价格，买过后标视频；跳关只看视频、不占次数', async () => {
    const { kit, requestSpend } = await load({
      items: ['extra_moves', 'revive', 'skip_level'],
      perRun: 1,
      adOnly: ['skip_level'],
      sunPerRun: 1,
    });
    kit.setFreeKit('jod', { extra_moves: 1 });
    await kit.spend('extra_moves'); // 送的
    expect(kit.sunLeft('extra_moves')).toBe(1);
    requestSpend.mockResolvedValueOnce({ ok: true, ticket: 't', balance: 1 });
    expect(await kit.spend('extra_moves')).toBe('ok'); // 花 Sun
    expect(requestSpend).toHaveBeenLastCalledWith('extra_moves', {
      level: undefined,
      sunUsed: false,
      adUsed: false,
    });
    expect([kit.sunLeft('extra_moves'), kit.adsLeft()]).toEqual([0, 1]);
    expect(kit.sunLeft('revive')).toBe(1); // 每种道具分开算
    expect(await kit.spend('extra_moves')).toBe('ok'); // 看视频
    expect(requestSpend.mock.lastCall?.[1]).toMatchObject({ sunUsed: true, adUsed: false });
    expect(kit.canGet('extra_moves')).toBe(false);
    expect(kit.canGet('revive')).toBe(true); // 视频用完了，阳光那次还在

    expect(kit.sunLeft('skip_level')).toBe(0);
    expect(await kit.spend('skip_level', 3)).toBe('ok');
    expect(kit.adsLeft()).toBe(0);
    kit.newRun();
    expect([kit.sunLeft('extra_moves'), kit.adsLeft()]).toEqual([1, 1]);
  });

  it('spendVia：告诉游戏是送的、花 Sun 还是看视频；gives 原样交给大厅，不传就不带', async () => {
    const { kit, requestSpend } = await load({ ...ADS, sunPerRun: 1 });
    kit.setFreeKit('jod', { extra_moves: 1 });
    const gives = { sun: 1, ad: 2 };
    expect(await kit.spendVia('extra_moves', undefined, gives)).toEqual({ r: 'ok', via: 'free' });
    requestSpend.mockResolvedValueOnce({ ok: true, ticket: 't', balance: 1 });
    expect(await kit.spendVia('extra_moves', undefined, gives)).toEqual({ r: 'ok', via: 'sun' });
    expect(requestSpend.mock.lastCall?.[1]).toEqual({
      level: undefined,
      sunUsed: false,
      adUsed: false,
      gives,
    });
    expect(await kit.spendVia('extra_moves', undefined, gives)).toEqual({ r: 'ok', via: 'ad' });
    requestSpend.mockResolvedValueOnce({ ok: false, reason: 'cancelled' });
    expect(await kit.spendVia('revive')).toEqual({ r: 'cancelled' });
    expect(requestSpend.mock.lastCall?.[1]).not.toHaveProperty('gives');
  });

  it('进游戏时没查到广告设置、点道具时大厅才补查到：这次照样计数，按钮标签跟着换', async () => {
    const { kit, requestSpend } = await load(undefined);
    kit.setFreeKit('jod', {});
    let changes = 0;
    kit.onItemsChange(() => changes++);
    requestSpend.mockImplementationOnce(async () => {
      vi.mocked(kit.SunSDK.getItemAds).mockReturnValue(ADS);
      return { ok: true, ticket: '', balance: 0, ad: true };
    });
    expect(kit.isAdItem('revive')).toBe(false);
    expect(await kit.spendVia('revive')).toEqual({ r: 'ok', via: 'ad' });
    expect(kit.adsLeft()).toBe(2);
    expect(changes).toBe(1);
  });

  it('跳关：前一关至少一颗星；第 1 关可以跳', async () => {
    const { kit } = await load(undefined);
    const stars = [3, 0, 1];
    const can = (n: number) => kit.canSkip(n, (k) => stars[k - 1]);
    expect([1, 2, 3, 4, 5].map(can)).toEqual([true, true, false, true, false]);
  });

  it('广告没看完：不算次数，道具不生效', async () => {
    const { kit } = await load(ADS, 'cancelled');
    kit.setFreeKit('jod', {});
    expect(await kit.spend('revive')).toBe('cancelled');
    expect(kit.adsLeft()).toBe(3);
  });

  it('新开一局给满；刷新页面续玩（不开新局）不会重新送', async () => {
    const a = await load(ADS);
    a.kit.setFreeKit('jod', { extra_moves: 1 });
    await a.kit.spend('extra_moves');
    await a.kit.spend('extra_moves');
    expect([a.kit.freeLeft('extra_moves'), a.kit.adsLeft()]).toEqual([0, 2]);

    const b = await load(ADS); // 刷新
    b.kit.setFreeKit('jod', { extra_moves: 1 });
    expect([b.kit.freeLeft('extra_moves'), b.kit.adsLeft()]).toEqual([0, 2]);

    b.kit.newRun();
    expect([b.kit.freeLeft('extra_moves'), b.kit.adsLeft()]).toEqual([1, 3]);
  });
});
