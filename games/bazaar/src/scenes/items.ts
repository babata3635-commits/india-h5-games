/**
 * 道具：价格档、每局上限、免费库存（新手福利 + 星星奖励）。
 *
 * - 吸铁石 hint、洗牌 reroll、移出 extra_moves、复活 revive 花 Sun；撤回免费，每关 3 次。
 * - 免费库存优先消耗，没有再扣 Sun。库存存在本地（storage.ts 自动带账号前缀）。
 * - 新手福利：第一次进对局时，吸铁石、洗牌、移出、复活各送 1 次。
 * - 星星奖励：累计星星每满 30 颗，随机送 1 个（吸铁石 / 洗牌 / 移出）。
 * - 每局上限（和 content/economy/prices.json 的 limits.perRun 一致）：免费的也算次数。
 */
import { loadJSON, saveJSON } from '../../../_kit/src/storage';
import type { SunItem } from '../../../_kit/src/sdk';

export type Tool = 'magnet' | 'shuffle' | 'out' | 'undo';
export type PaidTool = Exclude<Tool, 'undo'>;
export type Stockable = PaidTool | 'revive';

/** 道具 → 服务端的 Sun item。 */
export const SUN_ITEM: Record<Stockable, SunItem> = {
  magnet: 'hint',
  shuffle: 'reroll',
  out: 'extra_moves',
  revive: 'revive',
};

/** 每局（每次尝试一关 / 一局无尽）最多用几次。 */
export const PER_RUN: Record<Stockable, number> = { magnet: 5, shuffle: 3, out: 3, revive: 2 };
/** 撤回：每关免费 3 次。 */
export const FREE_UNDOS = 3;
/** 每累计这么多星星送一个免费道具。 */
export const STARS_PER_GIFT = 30;
const GIFT_POOL: PaidTool[] = ['magnet', 'shuffle', 'out'];

interface Stock {
  v: 1;
  /** 新手福利发过没有 */
  welcomed: boolean;
  /** 星星奖励已经发到第几份 */
  starGifts: number;
  free: Record<Stockable, number>;
}

const KEY = 'bazaar:stock';

export function loadStock(): Stock {
  const s = loadJSON<Partial<Stock>>(KEY, {});
  const f = (s.free ?? {}) as Partial<Record<Stockable, number>>;
  const n = (v: unknown) => (Number.isFinite(v) ? Math.max(0, Math.floor(v as number)) : 0);
  return {
    v: 1,
    welcomed: !!s.welcomed,
    starGifts: n(s.starGifts),
    free: { magnet: n(f.magnet), shuffle: n(f.shuffle), out: n(f.out), revive: n(f.revive) },
  };
}

export function saveStock(s: Stock) {
  saveJSON(KEY, s);
}

/** 第一次进对局：每种付费道具各送 1 次。返回是否刚发了。 */
export function grantWelcome(): boolean {
  const s = loadStock();
  if (s.welcomed) return false;
  s.welcomed = true;
  for (const k of Object.keys(s.free) as Stockable[]) s.free[k] += 1;
  saveStock(s);
  return true;
}

/** 按累计星星补发奖励；返回这次新送的道具（可能 0 个或多个）。 */
export function grantStarGifts(totalStars: number, rnd = Math.random): PaidTool[] {
  const s = loadStock();
  const due = Math.floor(totalStars / STARS_PER_GIFT);
  const got: PaidTool[] = [];
  while (s.starGifts < due) {
    s.starGifts++;
    const pick = GIFT_POOL[Math.floor(rnd() * GIFT_POOL.length)]!;
    s.free[pick]++;
    got.push(pick);
  }
  if (got.length) saveStock(s);
  return got;
}

/** 用掉一个免费的；没有返回 false。 */
export function takeFree(k: Stockable): boolean {
  const s = loadStock();
  if (s.free[k] <= 0) return false;
  s.free[k]--;
  saveStock(s);
  return true;
}

export function freeCount(k: Stockable) {
  return loadStock().free[k];
}

/**
 * 星级：不用任何道具和复活 3 星；道具总共用 1–2 次（复活算 2 次）2 星；更多 1 星。
 * 撤回免费、不算道具（它只是改正手误，不帮你多拿牌）。
 */
export function starsFor(aids: number) {
  return aids <= 0 ? 3 : aids <= 2 ? 2 : 1;
}
