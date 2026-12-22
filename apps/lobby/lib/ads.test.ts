import { beforeEach, describe, expect, it } from 'vitest';
import { pickCreative, recordAdShown, recordRoundDone, shouldShowAd } from './ads';
import type { AdsConfig } from './promo';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

const ad = (o: Partial<Extract<AdsConfig, { enabled: true }>> = {}): AdsConfig => ({
  enabled: true,
  onEnterGame: true,
  onGameOver: false,
  showToRegistered: false,
  minIntervalSec: 180,
  maxPerDay: 2,
  closeAfterSec: 5,
  source: 'images',
  creatives: [{ id: 'a', image: 'https://x/a.png', link: '', weight: 1, enabled: true }],
  code: '',
  ...o,
});

describe('弹窗广告频率', () => {
  const t0 = Date.UTC(2026, 11, 21, 6);
  it('关闭、时机不对、注册用户（没勾）都不弹', () => {
    recordRoundDone();
    expect(shouldShowAd({ enabled: false }, 'enter', false, t0)).toBe(false);
    expect(shouldShowAd(ad(), 'over', false, t0)).toBe(false);
    expect(shouldShowAd(ad(), 'enter', true, t0)).toBe(false);
    expect(shouldShowAd(ad({ showToRegistered: true }), 'enter', true, t0)).toBe(true);
    expect(shouldShowAd(ad({ creatives: [] }), 'enter', false, t0)).toBe(false);
    expect(shouldShowAd(ad({ source: 'code', code: ' ' }), 'enter', false, t0)).toBe(false);
  });

  it('间隔和每天上限', () => {
    recordRoundDone();
    expect(shouldShowAd(ad(), 'enter', false, t0)).toBe(true);
    recordAdShown(t0);
    expect(shouldShowAd(ad(), 'enter', false, t0 + 60_000)).toBe(false);
    expect(shouldShowAd(ad(), 'enter', false, t0 + 180_000)).toBe(true);
    recordAdShown(t0 + 180_000);
    expect(shouldShowAd(ad(), 'enter', false, t0 + 3600_000)).toBe(false); // 今天已 2 次
    expect(shouldShowAd(ad({ maxPerDay: 0 }), 'enter', false, t0 + 3600_000)).toBe(true);
    expect(shouldShowAd(ad(), 'enter', false, t0 + 24 * 3600_000)).toBe(true); // 第二天重新计
  });

  it('新玩家：第一局开始前和刚结束时不弹，之后才弹', () => {
    const both = ad({ onGameOver: true, showToRegistered: true });
    expect(shouldShowAd(both, 'enter', false, t0)).toBe(false);
    expect(shouldShowAd(both, 'enter', true, t0)).toBe(false);
    recordRoundDone(); // 第一局结束
    expect(shouldShowAd(both, 'over', false, t0)).toBe(false);
    expect(shouldShowAd(both, 'enter', false, t0)).toBe(true);
    recordRoundDone(); // 第二局结束
    expect(shouldShowAd(both, 'over', false, t0)).toBe(true);
  });

  it('按权重挑图', () => {
    const list = [
      { id: 'a', image: 'https://x/a', link: '', weight: 1, enabled: true },
      { id: 'b', image: 'https://x/b', link: '', weight: 3, enabled: true },
      { id: 'c', image: 'https://x/c', link: '', weight: 9, enabled: false },
    ];
    expect(pickCreative(list, 0)?.id).toBe('a');
    expect(pickCreative(list, 0.3)?.id).toBe('b');
    expect(pickCreative(list, 0.999)?.id).toBe('b');
    expect(pickCreative([], 0.5)).toBeNull();
  });
});
