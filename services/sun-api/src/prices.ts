import { bad } from './errors';

export const ITEMS = [
  'revive',
  'skip_level',
  'extra_moves',
  'hint',
  'reroll',
  'shield',
  'unlock',
] as const;
export type Item = (typeof ITEMS)[number];
export const isItem = (x: unknown): x is Item => ITEMS.includes(x as Item);

export interface PriceItem {
  item: Item;
  level?: number;
  price: number;
}

interface Row {
  game_id: string;
  item: Item;
  level: number;
  price: number;
}

/**
 * 某个游戏的完整价格表：全局默认（game_id='*'）被该游戏自己的价格覆盖。
 * 返回的条目里没有 level 的是该道具的默认价格。
 */
export async function listPrices(db: D1Database, gameId: string): Promise<PriceItem[]> {
  const { results } = await db
    .prepare(`SELECT game_id, item, level, price FROM prices WHERE game_id IN ('*', ?)`)
    .bind(gameId)
    .all<Row>();
  const merged = new Map<string, Row>();
  for (const r of results) {
    const k = `${r.item}|${r.level}`;
    const cur = merged.get(k);
    if (!cur || r.game_id !== '*') merged.set(k, r);
  }
  return [...merged.values()]
    .sort((a, b) => ITEMS.indexOf(a.item) - ITEMS.indexOf(b.item) || a.level - b.level)
    .map((r) =>
      r.level === 0 ? { item: r.item, price: r.price } : { ...pick(r), level: r.level },
    );
}

const pick = (r: Row) => ({ item: r.item, price: r.price });

/** 服务端定价：先找该关卡的价格，再找默认价格。没有价格返回 null。 */
export async function resolvePrice(
  db: D1Database,
  gameId: string,
  item: Item,
  level?: number,
): Promise<number | null> {
  const prices = await listPrices(db, gameId);
  if (level !== undefined) {
    const exact = prices.find((p) => p.item === item && p.level === level);
    if (exact) return exact.price;
  }
  return prices.find((p) => p.item === item && p.level === undefined)?.price ?? null;
}

export function parsePriceItems(input: unknown): PriceItem[] {
  if (!Array.isArray(input) || input.length > 500) throw bad('items must be an array (max 500)');
  const seen = new Set<string>();
  return input.map((raw) => {
    const o = raw as Record<string, unknown>;
    if (!isItem(o?.item)) throw bad(`unknown item: ${String(o?.item)}`);
    const price = o.price;
    if (!Number.isInteger(price) || (price as number) < 0 || (price as number) > 1e9)
      throw bad('price must be an integer between 0 and 1e9');
    const level = o.level ?? undefined;
    if (level !== undefined && (!Number.isInteger(level) || (level as number) < 1))
      throw bad('level must be a positive integer');
    const k = `${o.item}|${level ?? 0}`;
    if (seen.has(k)) throw bad(`duplicate price entry: ${k}`);
    seen.add(k);
    return { item: o.item, price: price as number, ...(level ? { level: level as number } : {}) };
  });
}

/** 整体替换某个 gameId（或 '*'）的价格表。 */
export async function replacePrices(
  db: D1Database,
  gameId: string,
  items: PriceItem[],
  now: number,
) {
  const stmts = [db.prepare('DELETE FROM prices WHERE game_id = ?').bind(gameId)];
  for (const p of items) {
    stmts.push(
      db
        .prepare(
          'INSERT INTO prices (game_id, item, level, price, updated_at) VALUES (?, ?, ?, ?, ?)',
        )
        .bind(gameId, p.item, p.level ?? 0, p.price, now),
    );
  }
  await db.batch(stmts);
}
