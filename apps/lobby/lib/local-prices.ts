// 本地钱包（开发用）的价格表：直接读 content/economy/prices.json，和要导入 sun-api 的是同一份，
// 这样本地开发时看到的分档价和线上一致。查价规则同服务端：游戏自己的条目优先，没有的道具用全局默认价。
import type { PriceItem, SunItem } from "@khelo/sun-sdk";
import economy from "../../../content/economy/prices.json";

type Entry = { item: string; level?: number; price: number };
const data = economy as { global: { items: Entry[] }; games: Record<string, { items: Entry[] }> };
const toPrice = (e: Entry): PriceItem => ({ item: e.item as SunItem, price: e.price, ...(e.level !== undefined ? { level: e.level } : {}) });

export function localPrices(gameId: string): PriceItem[] {
  const own = (data.games[gameId]?.items ?? []).map(toPrice);
  const has = new Set(own.map((p) => p.item));
  return [...own, ...data.global.items.map(toPrice).filter((p) => !has.has(p.item))];
}
