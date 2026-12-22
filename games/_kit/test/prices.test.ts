import { describe, expect, it } from 'vitest';
import { SUN_ITEMS, findPrice, type PriceItem } from '@khelo/sun-sdk';
import prices from '../../../content/economy/prices.json';

type Block = { gameId?: string; items: PriceItem[] };
const games = prices.games as unknown as Record<string, Block>;

/** 每款游戏实际会请求的 (item, level 范围)。 */
const USED: Record<string, Array<{ item: PriceItem['item']; levels?: [number, number] }>> = {
  runner: [{ item: 'revive', levels: [1, 3] }, { item: 'shield' }],
  match3: [
    { item: 'extra_moves', levels: [1, 30] },
    { item: 'hint', levels: [1, 30] },
    { item: 'skip_level', levels: [1, 30] },
  ],
  cricket: [
    { item: 'reroll', levels: [1, 20] },
    { item: 'revive', levels: [1, 20] },
    { item: 'skip_level', levels: [1, 20] },
  ],
  blocks: [{ item: 'reroll' }, { item: 'revive', levels: [1, 2] }],
  rang: [
    { item: 'hint', levels: [1, 30] },
    { item: 'extra_moves', levels: [1, 30] },
    { item: 'skip_level', levels: [1, 30] },
  ],
  chakka: [
    { item: 'hint' },
    { item: 'reroll' },
    { item: 'revive', levels: [1, 2] },
    { item: 'skip_level', levels: [1, 60] },
  ],
  qila: [
    { item: 'revive', levels: [1, 2] },
    { item: 'extra_moves' },
    { item: 'skip_level', levels: [1, 999] },
  ],
  bagh: [
    { item: 'revive', levels: [1, 2] },
    { item: 'extra_moves' },
    { item: 'skip_level', levels: [1, 999] },
  ],
  jod: [
    { item: 'revive', levels: [1, 2] },
    { item: 'extra_moves' },
    { item: 'skip_level', levels: [1, 999] },
  ],
  goti: [{ item: 'reroll' }, { item: 'shield' }, { item: 'revive', levels: [1, 2] }],
  carrom: [{ item: 'hint' }, { item: 'reroll' }, { item: 'revive', levels: [1, 2] }],
  kancha: [
    { item: 'revive', levels: [1, 2] },
    { item: 'extra_moves' },
    { item: 'skip_level', levels: [1, 999] },
  ],
  gaon: [
    { item: 'extra_moves' },
    { item: 'shield' },
    { item: 'revive', levels: [1, 2] },
    { item: 'skip_level', levels: [1, 999] },
  ],
  sadak: [
    { item: 'shield' },
    { item: 'extra_moves' },
    { item: 'revive', levels: [1, 2] },
    { item: 'skip_level', levels: [1, 999] },
  ],
  jet: [
    { item: 'revive', levels: [1, 2] },
    { item: 'extra_moves' },
    { item: 'skip_level', levels: [1, 999] },
  ],
  bazaar: [
    { item: 'hint' },
    { item: 'reroll' },
    { item: 'extra_moves' },
    { item: 'revive', levels: [1, 2] },
    { item: 'skip_level', levels: [1, 999] },
  ],
  bhoot: [
    { item: 'extra_moves' },
    { item: 'shield' },
    { item: 'reroll', levels: [1, 3] },
    { item: 'revive', levels: [1, 2] },
    { item: 'skip_level', levels: [1, 30] },
  ],
  diya: [
    { item: 'hint', levels: [1, 30] },
    { item: 'extra_moves', levels: [1, 30] },
    { item: 'skip_level', levels: [1, 30] },
  ],
};

describe('content/economy/prices.json', () => {
  it('only uses known items, positive integer prices and no duplicate entries', () => {
    for (const block of [prices.global as unknown as Block, ...Object.values(games)]) {
      const seen = new Set<string>();
      for (const p of block.items) {
        expect(SUN_ITEMS).toContain(p.item);
        expect(Number.isInteger(p.price) && p.price > 0).toBe(true);
        const k = `${p.item}:${p.level ?? '*'}`;
        expect(seen.has(k)).toBe(false);
        seen.add(k);
      }
    }
  });

  it('has a global default for every item', () => {
    for (const item of SUN_ITEMS)
      expect(findPrice(prices.global.items as PriceItem[], item)).toBeGreaterThan(0);
  });

  it('prices every item a game can request, never getting cheaper at higher levels', () => {
    for (const [gameId, uses] of Object.entries(USED)) {
      const block = games[gameId]!;
      expect(block.gameId).toBe(gameId);
      for (const u of uses) {
        expect(findPrice(block.items, u.item)).toBeGreaterThan(0); // 默认价
        if (!u.levels) continue;
        let prev = 0;
        for (let lv = u.levels[0]; lv <= u.levels[1]; lv++) {
          const price = findPrice(block.items, u.item, lv)!;
          expect(price).toBeGreaterThanOrEqual(prev);
          prev = price;
        }
      }
    }
  });

  it('runner revive gets more expensive each time and a full run stays affordable', () => {
    const r = games.runner!.items;
    const ladder = [1, 2, 3].map((n) => findPrice(r, 'revive', n)!);
    expect(ladder[1]!).toBeGreaterThan(ladder[0]!);
    expect(ladder[2]!).toBeGreaterThan(ladder[1]!);
    expect(ladder.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(25_000);
  });

  it('a 100,000 Sun key buys at least 8 of the most expensive non-skip item', () => {
    for (const block of Object.values(games)) {
      const max = Math.max(
        ...block.items.filter((p) => p.item !== 'skip_level').map((p) => p.price),
      );
      expect(100_000 / max).toBeGreaterThanOrEqual(8);
    }
  });
});
