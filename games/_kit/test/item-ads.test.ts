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
