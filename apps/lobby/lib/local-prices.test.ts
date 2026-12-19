import { describe, expect, it } from 'vitest';
import { findPrice } from '@khelo/sun-sdk';
import { localPrices } from './local-prices';
import { allGames } from '../data/games';

describe('localPrices', () => {
  it('uses the tiered prices of the game', () => {
    const p = localPrices('runner');
    expect(findPrice(p, 'revive', 1)).toBe(3000);
    expect(findPrice(p, 'revive', 2)).toBe(6000);
    expect(findPrice(p, 'revive', 9)).toBe(12000);
  });

  it('falls back to global defaults for unknown games and items', () => {
    expect(findPrice(localPrices('sun-runner-demo'), 'revive', 1)).toBe(5000);
    expect(findPrice(localPrices('runner'), 'hint')).toBe(2000);
  });

  it('every item a first-party game lists on its page has a price', () => {
    for (const g of allGames.filter((g) => g.sdkGameId && g.sunItems)) {
      const items = new Set(localPrices(g.sdkGameId!).map((p) => p.item as string));
      for (const item of g.sunItems!) expect(items.has(item), `${g.slug}: ${item}`).toBe(true);
    }
  });
});
