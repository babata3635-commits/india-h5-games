import type { PriceItem } from './types';

/**
 * mock 模式下的默认价格（单位：Sun）。
 * 正式价格由玩法组在 content/economy 定、由 sun-api 的 GET /v1/prices 下发。
 */
export const DEFAULT_PRICES: PriceItem[] = [
  { item: 'revive', price: 5_000 },
  { item: 'skip_level', price: 10_000 },
  { item: 'extra_moves', price: 3_000 },
  { item: 'hint', price: 2_000 },
  { item: 'reroll', price: 2_000 },
  { item: 'shield', price: 2_000 },
];

export const MOCK_INITIAL_BALANCE = 100_000;
