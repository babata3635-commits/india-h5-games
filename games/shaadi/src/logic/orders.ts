/**
 * 订单（纯逻辑）：最多 3 张，每张一个亲戚、要 1–3 件物品。
 *
 * 要求的级数由玩家等级、生成器等级、第几季决定（tierCap），只从已解锁的链里挑，
 * 所以一定做得出来。奖励按物品“价值”（≈ 花的体力）换算：星星 ≈ 价值，金币、经验按比例。
 * 挑链时给“别的订单已经在要的链”降权，避免同一条链霸屏。
 */
import type { Rng } from '../../../_kit/src/td';
import type { Cell } from './board';
import { CHAINS, isChain, itemValue, type ChainId } from './items';

export const PERSONS = ['dadi', 'bua', 'pinky', 'chintu', 'mamaji', 'priya', 'arjun'] as const;
export type PersonId = (typeof PERSONS)[number];
/** 头像图帧 */
export const personFrame = (p: PersonId) => `p_${p}`;

export const ORDER_SLOTS = 3;

export interface Need {
  chain: ChainId;
  tier: number;
}
/** 附加奖励：一件体力 / 金币物品，或一个包装盒（内容交付时再抽），落在棋盘上 */
export interface OrderBonus {
  kind: 'bolt' | 'coin' | 'wrap';
  tier: number;
}
export interface OrderReward {
  coins: number;
  stars: number;
  xp: number;
}
export interface Order {
  id: number;
  person: PersonId;
  needs: Need[];
  reward: OrderReward;
  bonus?: OrderBonus;
}

// ───────── 数值 ─────────

/** 每 1 点价值给多少星星 / 金币 / 经验 */
export const STAR_RATE = 1;
export const COIN_RATE = 0.6;
export const XP_RATE = 1;
/** 多件订单的额外系数：每多一件 +10% */
export const MULTI_BONUS = 0.1;
/** 订单要求的级数上限：基础 + 每 LEVELS_PER_TIER 级 +1 + 生成器 ≥ GEN_BONUS_LEVEL 级 +1 + 每季 +1 */
export const CAP_BASE = 4;
/** 订单最低要几级（1 级点一下就有，不当订单；教学的头三张除外） */
export const TIER_MIN = 2;
export const LEVELS_PER_TIER = 3;
export const GEN_BONUS_LEVEL = 3;
/** 级数 = 上限 − 偏移，偏移 0..3 的权重 */
export const TIER_OFFSET_WEIGHTS = [15, 35, 30, 20];
/** 一张订单的总价值预算（超了就把最高的那件降一级）：让一张订单大约一两次打开能做完 */
export const BUDGET_BASE = 10;
export const BUDGET_PER_LEVEL = 8;
export const BUDGET_MAX = 180;
/** 件数 1/2/3 的权重：新手（< 3 级）和之后 */
export const COUNT_WEIGHTS_NEW = [70, 30, 0];
export const COUNT_WEIGHTS = [30, 45, 25];
/** 附加奖励的概率和种类权重（体力 / 金币 / 包装盒） */
export const BONUS_CHANCE = 0.3;
export const BONUS_WEIGHTS = [40, 35, 25];
/** 价值到这个数的订单，附加奖励给 2 级 */
export const BONUS_BIG_VALUE = 40;
/** 免费换订单的间隔 */
export const REROLL_FREE_MS = 10 * 60 * 1000;

export interface OrderCtx {
  level: number;
  season: number;
  /** 已解锁（有生成器）的链 */
  chains: ChainId[];
  /** 各链生成器等级 */
  genLevel: Partial<Record<ChainId, number>>;
  /** 现在挂着的订单（用来错开链和人物） */
  active: ReadonlyArray<Order | null>;
}

export const orderValue = (needs: ReadonlyArray<Need>) =>
  needs.reduce((s, n) => s + itemValue(n.tier), 0);

export function orderReward(needs: ReadonlyArray<Need>): OrderReward {
  const v = orderValue(needs);
  const mult = 1 + MULTI_BONUS * (needs.length - 1);
  return {
    stars: Math.max(1, Math.round(v * STAR_RATE * mult)),
    coins: Math.round(v * COIN_RATE * mult) + 2,
    xp: Math.max(1, Math.round(v * XP_RATE * mult)),
  };
}

/** 这条链的订单最高要到几级 */
export function tierCap(ctx: Pick<OrderCtx, 'level' | 'season' | 'genLevel'>, chain: ChainId) {
  const gen = ctx.genLevel[chain] ?? 1;
  const cap =
    CAP_BASE +
    Math.floor((Math.max(1, ctx.level) - 1) / LEVELS_PER_TIER) +
    (gen >= GEN_BONUS_LEVEL ? 1 : 0) +
    Math.max(0, ctx.season - 1);
  return Math.min(CHAINS[chain].tiers, cap);
}
/** 最低几级（跟着上限走，后期不再出小单） */
export function tierFloor(ctx: Pick<OrderCtx, 'level' | 'season' | 'genLevel'>, chain: ChainId) {
  const cap = tierCap(ctx, chain);
  return Math.max(TIER_MIN, Math.min(cap, cap - (TIER_OFFSET_WEIGHTS.length - 1)));
}
export const orderBudget = (level: number, season: number) =>
  Math.min(BUDGET_MAX, BUDGET_BASE + BUDGET_PER_LEVEL * level) *
  (1 + 0.5 * Math.max(0, season - 1));

/** 生成一张订单。ctx.chains 不能为空。 */
export function makeOrder(id: number, ctx: OrderCtx, rng: Rng): Order {
  const chains = ctx.chains.length ? ctx.chains : (['phool'] as ChainId[]);
  // 别的订单已经在要的链降权
  const used = new Map<ChainId, number>();
  const busyPeople = new Set<PersonId>();
  for (const o of ctx.active) {
    if (!o) continue;
    busyPeople.add(o.person);
    for (const n of o.needs) used.set(n.chain, (used.get(n.chain) ?? 0) + 1);
  }
  const count =
    1 +
    rng.weighted(
      (ctx.level < 3 ? COUNT_WEIGHTS_NEW : COUNT_WEIGHTS).slice(0, Math.max(1, chains.length)),
    );
  const n = Math.max(1, Math.min(3, count));
  const needs: Need[] = [];
  const mine = new Set<ChainId>();
  for (let i = 0; i < n; i++) {
    // 同一张订单里尽量不同链
    const pool = chains.filter((c) => !mine.has(c));
    const from = pool.length ? pool : chains;
    const weights = from.map((c) => 1 / (1 + 2 * (used.get(c) ?? 0)));
    const chain = from[rng.weighted(weights)]!;
    mine.add(chain);
    const cap = tierCap(ctx, chain);
    const floor = tierFloor(ctx, chain);
    const tier = Math.max(floor, cap - rng.weighted(TIER_OFFSET_WEIGHTS));
    needs.push({ chain, tier });
  }
  // 超预算：把最高的一件降一级，直到够
  const budget = orderBudget(ctx.level, ctx.season);
  for (let guard = 0; guard < 32 && orderValue(needs) > budget; guard++) {
    let hi = 0;
    for (let i = 1; i < needs.length; i++) if (needs[i]!.tier > needs[hi]!.tier) hi = i;
    if (needs[hi]!.tier <= TIER_MIN) break;
    needs[hi]!.tier--;
  }
  needs.sort((a, b) => b.tier - a.tier);

  const free = PERSONS.filter((p) => !busyPeople.has(p));
  const person = rng.pick(free.length ? free : PERSONS);
  const order: Order = { id, person, needs, reward: orderReward(needs) };
  if (rng.next() < BONUS_CHANCE) {
    const kind = (['bolt', 'coin', 'wrap'] as const)[rng.weighted(BONUS_WEIGHTS)]!;
    order.bonus = { kind, tier: orderValue(needs) >= BONUS_BIG_VALUE ? 2 : 1 };
  }
  return order;
}

/**
 * 棋盘上哪些格子能交这张订单：每件要求找一个不同的物品格。
 * 返回 cells[i] = 第 i 件要求用哪一格（没有 = -1）。
 */
export function matchOrder(order: Order, cells: ReadonlyArray<Cell>): number[] {
  const taken = new Set<number>();
  return order.needs.map((need) => {
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (!c || c.k !== 'item' || taken.has(i)) continue;
      if (c.chain === need.chain && c.tier === need.tier) {
        taken.add(i);
        return i;
      }
    }
    return -1;
  });
}

/** 读档用 */
export function parseOrder(x: unknown): Order | null | undefined {
  if (x === null) return null;
  if (!x || typeof x !== 'object') return undefined;
  const o = x as Record<string, unknown>;
  if (!Number.isInteger(o.id)) return undefined;
  if (!PERSONS.includes(o.person as PersonId)) return undefined;
  if (!Array.isArray(o.needs) || o.needs.length < 1 || o.needs.length > 3) return undefined;
  const needs: Need[] = [];
  for (const n of o.needs as Array<Record<string, unknown>>) {
    if (!n || typeof n !== 'object') return undefined;
    if (!isChain(n.chain) || CHAINS[n.chain].resource) return undefined;
    const chain = n.chain;
    if (!Number.isInteger(n.tier) || (n.tier as number) < 1) return undefined;
    if ((n.tier as number) > CHAINS[chain].tiers) return undefined;
    needs.push({ chain, tier: n.tier as number });
  }
  // 奖励不信存档，按要求重算
  const order: Order = {
    id: o.id as number,
    person: o.person as PersonId,
    needs,
    reward: orderReward(needs),
  };
  const b = o.bonus as Record<string, unknown> | undefined;
  if (b && (b.kind === 'bolt' || b.kind === 'coin' || b.kind === 'wrap')) {
    order.bonus = { kind: b.kind, tier: b.tier === 2 ? 2 : 1 };
  }
  return order;
}
