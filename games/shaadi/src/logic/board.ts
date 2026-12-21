/**
 * Shaadi Sajao 的棋盘（纯逻辑，不依赖 Phaser）：7 列 × 9 行。
 *
 * 格子：空 / 物品 / 生成器 / 包装盒 wrap（正交相邻格发生一次合成就拆开）/
 * 锁格 lock（里面物品可见，拖一个同 chain 同级的上去 = 解锁并合成）。
 *
 * 棋盘不管体力、金币、订单（那些在 game.ts），只管格子怎么变，并把每一步发生了什么
 * 作为事件列表返回，画面层照着播特效。时间一律由调用方传入（now），这里不调 Date.now：
 * 剧情模式传毫秒，好友对战传“第几步”（冷却按步数算），所以冷却长度是 rules.cooldown。
 */
import type { Rng } from '../../../_kit/src/td';
import {
  GEN_COOLDOWN_MS,
  GEN_MAX_LEVEL,
  SURPRISE_BOLT_SHARE,
  SURPRISE_CHANCE,
  genCharges,
  genOdds,
  isChain,
  isResource,
  maxTier,
  resourceYield,
  sellPrice,
  type ChainId,
} from './items';

export const COLS = 7;
export const ROWS = 9;
export const CELLS = COLS * ROWS;
/** 棋盘正中（新东西优先落在它附近） */
export const CENTER = Math.floor(ROWS / 2) * COLS + Math.floor(COLS / 2);

export interface ItemCell {
  k: 'item';
  chain: ChainId;
  tier: number;
}
export interface GenCell {
  k: 'gen';
  chain: ChainId;
  level: number;
  /** 还能点几次 */
  charges: number;
  /** 冷却到什么时候（0 = 没在冷却） */
  readyAt: number;
}
export interface WrapCell {
  k: 'wrap';
  chain: ChainId;
  tier: number;
}
export interface LockCell {
  k: 'lock';
  chain: ChainId;
  tier: number;
}
export type Cell = ItemCell | GenCell | WrapCell | LockCell | null;

export type FailReason =
  | 'bad_cell'
  | 'empty'
  | 'not_movable'
  | 'blocked'
  | 'board_full'
  | 'no_charges'
  | 'max_tier'
  | 'min_tier'
  | 'not_item'
  | 'not_gen'
  | 'not_resource'
  | 'not_sellable'
  | 'bag_full'
  | 'bag_empty'
  | 'gen_full'
  | 'no_energy'
  | 'no_tool'
  | 'no_stars'
  | 'no_coins'
  | 'no_order'
  | 'not_ready'
  | 'max_reached'
  | 'not_built'
  | 'claimed'
  | 'bad_arg';

export interface Fail {
  ok: false;
  reason: FailReason;
}
export interface Ok<E> {
  ok: true;
  events: E[];
}
export type Result<E> = Ok<E> | Fail;
export const fail = (reason: FailReason): Fail => ({ ok: false, reason });

/** 新东西出现在棋盘上的来源（画面决定从哪儿飞出来） */
export type SpawnSrc = 'gen' | 'scissors' | 'bag' | 'gift' | 'order' | 'unlock';

export type BoardEvent =
  /** 拖到空格 */
  | { t: 'move'; from: number; to: number }
  /** 两格互换 */
  | { t: 'swap'; a: number; b: number }
  /** from 合进 to，to 变成 chain 的 tier 级；unlocked = to 原来是锁格 */
  | { t: 'merge'; from: number; to: number; chain: ChainId; tier: number; unlocked: boolean }
  /** 包装盒拆开，露出物品 */
  | { t: 'unwrap'; cell: number; chain: ChainId; tier: number }
  /** 新东西落在 cell；from = 从哪格飞出来（-1 = 棋盘外） */
  | {
      t: 'spawn';
      cell: number;
      from: number;
      kind: 'item' | 'wrap' | 'gen';
      chain: ChainId;
      tier: number;
      src: SpawnSrc;
      /** 生成器掉的“惊喜”（金币 / 体力 1 级） */
      surprise?: boolean;
    }
  /** 生成器剩余次数变了 */
  | { t: 'genUse'; cell: number; charges: number }
  /** 生成器次数用完，进入冷却 */
  | { t: 'genEmpty'; cell: number; readyAt: number }
  /** 生成器冷却结束 / 被闹钟充满 */
  | { t: 'genReady'; cell: number; charges: number; byClock: boolean }
  | { t: 'sell'; cell: number; chain: ChainId; tier: number; coins: number }
  /** 点开资源物品 */
  | { t: 'collect'; cell: number; chain: ChainId; tier: number; coins: number; energy: number }
  | { t: 'bagIn'; cell: number; slot: number; chain: ChainId; tier: number }
  | { t: 'bagOut'; slot: number; cell: number; chain: ChainId; tier: number }
  /** 魔法棒：cell 上的物品升到 tier 级 */
  | { t: 'wand'; cell: number; chain: ChainId; tier: number }
  /** 剪刀：cell 上的物品降到 tier 级，另一件落在 to */
  | { t: 'split'; cell: number; to: number; chain: ChainId; tier: number };

export interface BoardRules {
  /** 生成器冷却长度（和 now 同单位） */
  cooldown: number;
  /** 惊喜掉落概率 */
  surprise: number;
  /** 生成器次数（按等级） */
  charges: (level: number) => number;
}

export const STORY_RULES: BoardRules = {
  cooldown: GEN_COOLDOWN_MS,
  surprise: SURPRISE_CHANCE,
  charges: genCharges,
};

export const rowOf = (i: number) => Math.floor(i / COLS);
export const colOf = (i: number) => i % COLS;
export const cellAt = (r: number, c: number) => r * COLS + c;
export const inBoard = (i: unknown): i is number =>
  typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < CELLS;

/** 正交相邻的格子 */
export function neighbors(i: number): number[] {
  const r = rowOf(i);
  const c = colOf(i);
  const out: number[] = [];
  if (r > 0) out.push(i - COLS);
  if (c > 0) out.push(i - 1);
  if (c < COLS - 1) out.push(i + 1);
  if (r < ROWS - 1) out.push(i + COLS);
  return out;
}

const dist2 = (a: number, b: number) => {
  const dr = rowOf(a) - rowOf(b);
  const dc = colOf(a) - colOf(b);
  return dr * dr + dc * dc;
};

export const item = (chain: ChainId, tier: number): ItemCell => ({ k: 'item', chain, tier });
export const wrap = (chain: ChainId, tier: number): WrapCell => ({ k: 'wrap', chain, tier });
export const lock = (chain: ChainId, tier: number): LockCell => ({ k: 'lock', chain, tier });

/** 读档用：检查一个格子是不是合法，不合法返回 undefined */
export function parseCell(x: unknown, charges: (level: number) => number): Cell | undefined {
  if (x === null) return null;
  if (typeof x !== 'object') return undefined;
  const o = x as Record<string, unknown>;
  if (!isChain(o.chain)) return undefined;
  const chain = o.chain;
  if (o.k === 'gen') {
    if (isResource(chain)) return undefined;
    const level = o.level;
    const ch = o.charges;
    const readyAt = o.readyAt;
    if (!Number.isInteger(level) || (level as number) < 1 || (level as number) > GEN_MAX_LEVEL)
      return undefined;
    if (!Number.isInteger(ch) || (ch as number) < 0) return undefined;
    if (typeof readyAt !== 'number' || !Number.isFinite(readyAt) || readyAt < 0) return undefined;
    return {
      k: 'gen',
      chain,
      level: level as number,
      charges: Math.min(ch as number, charges(level as number)),
      readyAt,
    };
  }
  if (o.k === 'item' || o.k === 'wrap' || o.k === 'lock') {
    const tier = o.tier;
    if (!Number.isInteger(tier) || (tier as number) < 1 || (tier as number) > maxTier(chain))
      return undefined;
    return { k: o.k, chain, tier: tier as number };
  }
  return undefined;
}

export interface BoardSave {
  cells: Cell[];
  bag: ItemCell[];
  bagCap: number;
}

export class Board {
  cells: Cell[] = new Array<Cell>(CELLS).fill(null);
  /** 布袋（Jhola）：只放物品 */
  bag: ItemCell[] = [];
  bagCap = 0;
  readonly rules: BoardRules;

  constructor(rules: BoardRules = STORY_RULES) {
    this.rules = rules;
  }

  // ───────── 查询 ─────────

  at(i: number): Cell {
    return this.cells[i] ?? null;
  }

  emptyCount(): number {
    let n = 0;
    for (const c of this.cells) if (c === null) n++;
    return n;
  }

  /** 离 from 最近的空格（距离相同取下标小的，保证确定性）；没有返回 -1 */
  nearestEmpty(from: number): number {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < CELLS; i++) {
      if (this.cells[i] !== null) continue;
      const d = dist2(from, i);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  /** 两格能不能合成（a 是被拖的物品，b 是物品或锁格） */
  canMerge(a: number, b: number): boolean {
    if (a === b) return false;
    const x = this.at(a);
    const y = this.at(b);
    if (!x || !y || x.k !== 'item') return false;
    if (y.k !== 'item' && y.k !== 'lock') return false;
    return x.chain === y.chain && x.tier === y.tier && x.tier < maxTier(x.chain);
  }

  /** 拖起 cell 上的物品时，哪些格子可以合成（提示高亮用 `cell_hi`） */
  mergeTargets(cell: number): number[] {
    const out: number[] = [];
    if (!inBoard(cell)) return out;
    for (let i = 0; i < CELLS; i++) if (this.canMerge(cell, i)) out.push(i);
    return out;
  }

  /** 棋盘上所有能合的一对 [from, to]（to 可能是锁格）。按级数从高到低。 */
  mergePairs(): Array<[number, number]> {
    const groups = new Map<string, { items: number[]; locks: number[]; tier: number }>();
    for (let i = 0; i < CELLS; i++) {
      const c = this.cells[i];
      if (!c || (c.k !== 'item' && c.k !== 'lock')) continue;
      if (c.tier >= maxTier(c.chain)) continue;
      const key = `${c.chain}:${c.tier}`;
      let g = groups.get(key);
      if (!g) groups.set(key, (g = { items: [], locks: [], tier: c.tier }));
      (c.k === 'item' ? g.items : g.locks).push(i);
    }
    const out: Array<[number, number, number]> = [];
    for (const g of groups.values()) {
      if (g.items.length >= 1 && g.locks.length >= 1) out.push([g.items[0]!, g.locks[0]!, g.tier]);
      else if (g.items.length >= 2) out.push([g.items[0]!, g.items[1]!, g.tier]);
    }
    out.sort((a, b) => b[2] - a[2] || a[0] - b[0]);
    return out.map(([a, b]) => [a, b]);
  }

  /** 棋盘上的生成器 */
  generators(): Array<{ cell: number; gen: GenCell }> {
    const out: Array<{ cell: number; gen: GenCell }> = [];
    for (let i = 0; i < CELLS; i++) {
      const c = this.cells[i];
      if (c && c.k === 'gen') out.push({ cell: i, gen: c });
    }
    return out;
  }

  /** 没有空格、没有可合的一对、也没有任何可卖 / 可收的物品 = 走不下去 */
  isStuck(): boolean {
    for (const c of this.cells) if (c === null || c.k === 'item') return false;
    return true;
  }

  // ───────── 生成器 ─────────

  /** 冷却到点的生成器充满。返回这次充满了哪些。 */
  tick(now: number): BoardEvent[] {
    const ev: BoardEvent[] = [];
    for (let i = 0; i < CELLS; i++) {
      const c = this.cells[i];
      if (c && c.k === 'gen' && this.refresh(c, now)) {
        ev.push({ t: 'genReady', cell: i, charges: c.charges, byClock: false });
      }
    }
    return ev;
  }

  private refresh(g: GenCell, now: number): boolean {
    if (g.readyAt <= 0) return false;
    // 时钟被往回拨：冷却最多再等一个完整周期
    if (g.readyAt - now > this.rules.cooldown) g.readyAt = now + this.rules.cooldown;
    if (now < g.readyAt) return false;
    g.charges = this.rules.charges(g.level);
    g.readyAt = 0;
    return true;
  }

  /** 这个生成器现在还能点几次（先结算冷却） */
  chargesAt(cell: number, now: number): number {
    const g = this.at(cell);
    if (!g || g.k !== 'gen') return 0;
    this.refresh(g, now);
    return g.charges;
  }

  /**
   * 点生成器：在最近的空格出一件物品（1/2/3 级按生成器等级的概率；偶尔是金币 / 体力 1 级）。
   * 体力由调用方扣。
   */
  tapGenerator(cell: number, now: number, rng: Rng): Result<BoardEvent> {
    if (!inBoard(cell)) return fail('bad_cell');
    const g = this.at(cell);
    if (!g || g.k !== 'gen') return fail('not_gen');
    const ev: BoardEvent[] = [];
    if (this.refresh(g, now)) ev.push({ t: 'genReady', cell, charges: g.charges, byClock: false });
    if (g.charges <= 0) return fail('no_charges');
    const to = this.nearestEmpty(cell);
    if (to < 0) return fail('board_full');

    let chain: ChainId = g.chain;
    let tier = 1;
    let surprise = false;
    // 固定抽两次随机数，保证同一个种子下结果只跟“第几次点”有关
    const r1 = rng.next();
    const r2 = rng.next();
    if (r1 < this.rules.surprise) {
      surprise = true;
      chain = r2 < SURPRISE_BOLT_SHARE ? 'bolt' : 'coin';
    } else {
      const odds = genOdds(g.level);
      tier = r2 < odds[0] ? 1 : r2 < odds[0] + odds[1] ? 2 : 3;
    }
    this.cells[to] = item(chain, tier);
    g.charges--;
    ev.push({ t: 'spawn', cell: to, from: cell, kind: 'item', chain, tier, src: 'gen', surprise });
    ev.push({ t: 'genUse', cell, charges: g.charges });
    if (g.charges <= 0) {
      g.readyAt = now + this.rules.cooldown;
      ev.push({ t: 'genEmpty', cell, readyAt: g.readyAt });
    }
    return { ok: true, events: ev };
  }

  /** 闹钟：一个生成器立刻充满 */
  chargeGenerator(cell: number): Result<BoardEvent> {
    if (!inBoard(cell)) return fail('bad_cell');
    const g = this.at(cell);
    if (!g || g.k !== 'gen') return fail('not_gen');
    const full = this.rules.charges(g.level);
    if (g.charges >= full && g.readyAt <= 0) return fail('gen_full');
    g.charges = full;
    g.readyAt = 0;
    return { ok: true, events: [{ t: 'genReady', cell, charges: full, byClock: true }] };
  }

  // ───────── 拖动 ─────────

  /**
   * 把 from 拖到 to：
   * - to 是空格 → 移动；
   * - 同 chain 同级的物品 / 锁格（且没到最高级）→ 合成，结果放在 to，to 四周的包装盒拆开；
   * - 别的物品 / 生成器 → 互换位置；
   * - 包装盒、对不上的锁格 → 不行。
   * 生成器也能拖（移动 / 互换），包装盒和锁格拖不动。
   */
  drag(from: number, to: number): Result<BoardEvent> {
    if (!inBoard(from) || !inBoard(to) || from === to) return fail('bad_cell');
    const a = this.at(from);
    const b = this.at(to);
    if (!a) return fail('empty');
    if (a.k !== 'item' && a.k !== 'gen') return fail('not_movable');
    if (!b) {
      this.cells[to] = a;
      this.cells[from] = null;
      return { ok: true, events: [{ t: 'move', from, to }] };
    }
    if (a.k === 'item' && this.canMerge(from, to)) {
      const tier = a.tier + 1;
      const unlocked = b.k === 'lock';
      this.cells[from] = null;
      this.cells[to] = item(a.chain, tier);
      const ev: BoardEvent[] = [{ t: 'merge', from, to, chain: a.chain, tier, unlocked }];
      for (const n of neighbors(to)) {
        const w = this.cells[n];
        if (w && w.k === 'wrap') {
          this.cells[n] = item(w.chain, w.tier);
          ev.push({ t: 'unwrap', cell: n, chain: w.chain, tier: w.tier });
        }
      }
      return { ok: true, events: ev };
    }
    if (b.k === 'wrap' || b.k === 'lock') return fail('blocked');
    this.cells[from] = b;
    this.cells[to] = a;
    return { ok: true, events: [{ t: 'swap', a: from, b: to }] };
  }

  // ───────── 卖 / 收 / 布袋 ─────────

  /** 卖掉一件物品（资源物品不能卖，用 collect） */
  sell(cell: number): Result<BoardEvent> & { coins?: number } {
    if (!inBoard(cell)) return fail('bad_cell');
    const c = this.at(cell);
    if (!c) return fail('empty');
    if (c.k !== 'item' || isResource(c.chain)) return fail('not_sellable');
    const coins = sellPrice(c.chain, c.tier);
    this.cells[cell] = null;
    return { ok: true, coins, events: [{ t: 'sell', cell, chain: c.chain, tier: c.tier, coins }] };
  }

  /** 点开资源物品（金币 / 体力）。数值由调用方加。 */
  collect(cell: number): Result<BoardEvent> & { coins?: number; energy?: number } {
    if (!inBoard(cell)) return fail('bad_cell');
    const c = this.at(cell);
    if (!c) return fail('empty');
    if (c.k !== 'item' || !isResource(c.chain)) return fail('not_resource');
    const y = resourceYield(c.chain, c.tier);
    this.cells[cell] = null;
    return {
      ok: true,
      ...y,
      events: [{ t: 'collect', cell, chain: c.chain, tier: c.tier, ...y }],
    };
  }

  bagPut(cell: number): Result<BoardEvent> {
    if (!inBoard(cell)) return fail('bad_cell');
    const c = this.at(cell);
    if (!c) return fail('empty');
    if (c.k !== 'item') return fail('not_item');
    if (this.bag.length >= this.bagCap) return fail('bag_full');
    this.cells[cell] = null;
    this.bag.push(c);
    return {
      ok: true,
      events: [{ t: 'bagIn', cell, slot: this.bag.length - 1, chain: c.chain, tier: c.tier }],
    };
  }

  /** 从布袋取出第 slot 件，落在离 near 最近的空格 */
  bagTake(slot: number, near: number = CENTER): Result<BoardEvent> {
    const it = Number.isInteger(slot) ? this.bag[slot] : undefined;
    if (!it) return fail('bag_empty');
    const to = this.nearestEmpty(inBoard(near) ? near : CENTER);
    if (to < 0) return fail('board_full');
    this.bag.splice(slot, 1);
    this.cells[to] = it;
    return { ok: true, events: [{ t: 'bagOut', slot, cell: to, chain: it.chain, tier: it.tier }] };
  }

  // ───────── 工具 ─────────

  /** 魔法棒：物品 +1 级（满级不可用） */
  wand(cell: number): Result<BoardEvent> {
    if (!inBoard(cell)) return fail('bad_cell');
    const c = this.at(cell);
    if (!c) return fail('empty');
    if (c.k !== 'item') return fail('not_item');
    if (c.tier >= maxTier(c.chain)) return fail('max_tier');
    c.tier++;
    return { ok: true, events: [{ t: 'wand', cell, chain: c.chain, tier: c.tier }] };
  }

  /** 剪刀：拆成两件低一级（1 级不可用，需要一个空格） */
  scissors(cell: number): Result<BoardEvent> {
    if (!inBoard(cell)) return fail('bad_cell');
    const c = this.at(cell);
    if (!c) return fail('empty');
    if (c.k !== 'item') return fail('not_item');
    if (c.tier <= 1) return fail('min_tier');
    const to = this.nearestEmpty(cell);
    if (to < 0) return fail('board_full');
    c.tier--;
    this.cells[to] = item(c.chain, c.tier);
    return { ok: true, events: [{ t: 'split', cell, to, chain: c.chain, tier: c.tier }] };
  }

  // ───────── 放东西 ─────────

  /** 把一个格子内容放到离 near 最近的空格；满了返回 -1 */
  place(content: Exclude<Cell, null>, near: number = CENTER): number {
    const to = this.nearestEmpty(near);
    if (to >= 0) this.cells[to] = content;
    return to;
  }

  // ───────── 存档 ─────────

  toSave(): BoardSave {
    return {
      cells: this.cells.map((c) => (c ? { ...c } : null)),
      bag: this.bag.map((c) => ({ ...c })),
      bagCap: this.bagCap,
    };
  }

  /** 从存档恢复；任何一格不合法就返回 null（调用方回到新开局） */
  static fromSave(raw: unknown, rules: BoardRules = STORY_RULES): Board | null {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    if (!Array.isArray(o.cells) || o.cells.length !== CELLS) return null;
    if (!Array.isArray(o.bag)) return null;
    if (!Number.isInteger(o.bagCap) || (o.bagCap as number) < 0 || (o.bagCap as number) > 64)
      return null;
    const b = new Board(rules);
    for (let i = 0; i < CELLS; i++) {
      const c = parseCell(o.cells[i], rules.charges);
      if (c === undefined) return null;
      b.cells[i] = c;
    }
    b.bagCap = o.bagCap as number;
    for (const x of o.bag) {
      const c = parseCell(x, rules.charges);
      if (!c || c.k !== 'item') return null;
      b.bag.push(c);
    }
    if (b.bag.length > b.bagCap) return null;
    return b;
  }
}
