/**
 * 简单机器人（纯逻辑）：数值模拟（tools/sim.ts）和单测用，对战里也能当陪练。
 * 策略：交订单 → 合成最高的可合对（订单正要的那件留着不合）→ 点订单需要的生成器 →
 * 棋盘满了卖掉没用的低级物品。会玩但不精：不用布袋、不提前规划摆位。
 */
import { Board, CELLS, neighbors } from './board';
import { ENERGY_MAX } from './economy';
import type { ShaadiGame } from './game';
import { isResource, itemValue, maxTier, type ChainId } from './items';
import { ORDER_SLOTS, matchOrder, type Order } from './orders';
import { RACE_MOVE, type RaceGame } from './race';

export type BotMove =
  | { a: 'deliver'; slot: number }
  | { a: 'merge'; from: number; to: number }
  | { a: 'tap'; cell: number }
  | { a: 'sell'; cell: number }
  | { a: 'collect'; cell: number }
  /** 想点的生成器都在冷却：等到 until */
  | { a: 'wait'; until: number };

export interface PlanCtx {
  board: Board;
  orders: ReadonlyArray<Order | null>;
  /** 棋盘时钟（毫秒或步数） */
  now: number;
  /** 还有体力点生成器 */
  canTap: boolean;
  /** 现在想收体力物品 */
  wantEnergy: boolean;
  /** 订单要的生成器都在冷却时，空格不少于这个数就先点别的（Infinity = 只点需要的） */
  spareTapMinEmpty: number;
}

const key = (chain: ChainId, tier: number) => `${chain}:${tier}`;

/** 看一眼棋盘，决定下一步做什么；没事可做返回 null。 */
export function planMove(ctx: PlanCtx): BotMove | null {
  const { board, orders } = ctx;
  // 1. 能交就交
  for (let s = 0; s < ORDER_SLOTS; s++) {
    const o = orders[s];
    if (o && matchOrder(o, board.cells).every((c) => c >= 0)) return { a: 'deliver', slot: s };
  }

  // 订单各要几件
  const need = new Map<string, number>();
  for (const o of orders) {
    if (!o) continue;
    for (const n of o.needs)
      need.set(key(n.chain, n.tier), (need.get(key(n.chain, n.tier)) ?? 0) + 1);
  }

  // 2. 合成：订单正要的那几件留着，多出来的才合；先合级数高的
  interface Group {
    chain: ChainId;
    tier: number;
    items: number[];
    locks: number[];
  }
  const groups = new Map<string, Group>();
  let empties = 0;
  for (let i = 0; i < CELLS; i++) {
    const c = board.cells[i];
    if (!c) {
      empties++;
      continue;
    }
    if (c.k !== 'item' && c.k !== 'lock') continue;
    const k = key(c.chain, c.tier);
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { chain: c.chain, tier: c.tier, items: [], locks: [] }));
    (c.k === 'item' ? g.items : g.locks).push(i);
  }
  const wraps = (i: number) => neighbors(i).filter((n) => board.cells[n]?.k === 'wrap').length;
  let best: { from: number; to: number; tier: number } | null = null;
  for (const [k, g] of groups) {
    if (g.tier >= maxTier(g.chain)) continue;
    if (best && g.tier <= best.tier) continue;
    const keep = need.get(k) ?? 0;
    if (g.locks.length && g.items.length - 1 >= keep) {
      best = { from: g.items[g.items.length - 1]!, to: g.locks[0]!, tier: g.tier };
    } else if (g.items.length - 2 >= keep) {
      // 结果放在包装盒多的那一格旁边，顺手拆盒子
      const sorted = g.items.slice().sort((x, y) => wraps(y) - wraps(x) || x - y);
      best = { from: sorted[1]!, to: sorted[0]!, tier: g.tier };
    }
  }
  if (best) return { a: 'merge', from: best.from, to: best.to };

  // 3. 资源物品：缺体力时收体力；格子紧或金币到顶级时收金币
  for (let i = 0; i < CELLS; i++) {
    const c = board.cells[i];
    if (!c || c.k !== 'item' || !isResource(c.chain)) continue;
    if (c.chain === 'bolt' && (ctx.wantEnergy || empties <= 2)) return { a: 'collect', cell: i };
    if (c.chain === 'coin' && (c.tier >= maxTier('coin') || empties <= 4))
      return { a: 'collect', cell: i };
  }

  // 4. 点生成器：先做离完成最近的订单缺的那条链
  const gens = board.generators();
  let waitUntil = Infinity;
  if (ctx.canTap && empties > 0) {
    const wanted: Array<{ chain: ChainId; left: number }> = [];
    for (const o of orders) {
      if (!o) continue;
      const cells = matchOrder(o, board.cells);
      const missing = o.needs.filter((_, i) => cells[i]! < 0);
      const left = missing.reduce((s, n) => s + itemValue(n.tier), 0);
      for (const n of missing) wanted.push({ chain: n.chain, left });
    }
    wanted.sort((x, y) => x.left - y.left);
    for (const w of wanted) {
      for (const { cell, gen } of gens) {
        if (gen.chain !== w.chain) continue;
        if (board.chargesAt(cell, ctx.now) > 0) return { a: 'tap', cell };
        if (gen.readyAt > 0) waitUntil = Math.min(waitUntil, gen.readyAt);
      }
    }
    if (empties >= ctx.spareTapMinEmpty || wanted.length === 0) {
      for (const { cell, gen } of gens) {
        if (board.chargesAt(cell, ctx.now) > 0) return { a: 'tap', cell };
        if (gen.readyAt > 0) waitUntil = Math.min(waitUntil, gen.readyAt);
      }
    }
  }

  // 5. 棋盘满了：卖掉最没用的（订单不要的、级数最低的）；资源物品直接收
  if (empties === 0) {
    let sell = -1;
    let score = Infinity;
    for (let i = 0; i < CELLS; i++) {
      const c = board.cells[i];
      if (!c || c.k !== 'item') continue;
      if (isResource(c.chain)) return { a: 'collect', cell: i };
      const s = itemValue(c.tier) + (need.has(key(c.chain, c.tier)) ? 1000 : 0);
      if (s < score) {
        score = s;
        sell = i;
      }
    }
    if (sell >= 0) return { a: 'sell', cell: sell };
  }

  if (Number.isFinite(waitUntil)) return { a: 'wait', until: waitUntil };
  return null;
}

// ───────── 剧情模式 ─────────

export type BotStep =
  | {
      kind:
        'deliver' | 'merge' | 'tap' | 'sell' | 'collect' | 'decorate' | 'inbox' | 'wand' | 'clock';
    }
  | { kind: 'wait'; until: number }
  /** 没体力也没别的可做：这次打开结束 */
  | { kind: 'idle' };

export interface BotOpts {
  /** 用不用手上的魔法棒 / 闹钟 */
  useTools?: boolean;
  spareTapMinEmpty?: number;
}

/** 在剧情模式里走一步（直接改 game），返回做了什么。 */
export function botStep(game: ShaadiGame, nowMs: number, opts: BotOpts = {}): BotStep {
  const useTools = opts.useTools ?? true;
  // 星星够就装修（风格轮着选）
  if (game.canDecorate()) {
    game.decorate(game.currentTask().piece % 3);
    return { kind: 'decorate' };
  }
  if (game.inbox.length && game.board.emptyCount() > 0 && game.claimInbox().ok) {
    return { kind: 'inbox' };
  }
  // 魔法棒：差一级就能交的那件直接点上去（只用在 3 级以上，别浪费）
  if (useTools && game.tools.wand > 0) {
    let pick = -1;
    let tier = 2;
    for (let i = 0; i < CELLS; i++) {
      const c = game.board.cells[i];
      if (!c || c.k !== 'item' || c.tier <= tier) continue;
      if (game.isWanted(c.chain, c.tier + 1) && !game.isWanted(c.chain, c.tier)) {
        const have = game.board.cells.some(
          (x) => x?.k === 'item' && x.chain === c.chain && x.tier === c.tier + 1,
        );
        if (!have) {
          pick = i;
          tier = c.tier;
        }
      }
    }
    if (pick >= 0 && game.useWand(pick).ok) return { kind: 'wand' };
  }
  const move = planMove({
    board: game.board,
    orders: game.orders,
    now: nowMs,
    canTap: game.energy >= 1,
    wantEnergy: game.energy < Math.min(5, ENERGY_MAX),
    spareTapMinEmpty: opts.spareTapMinEmpty ?? 16,
  });
  if (!move) return { kind: 'idle' };
  switch (move.a) {
    case 'deliver':
      return game.deliver(move.slot).ok ? { kind: 'deliver' } : { kind: 'idle' };
    case 'merge':
      return game.drag(move.from, move.to).ok ? { kind: 'merge' } : { kind: 'idle' };
    case 'tap':
      return game.tapGenerator(move.cell, nowMs).ok ? { kind: 'tap' } : { kind: 'idle' };
    case 'sell':
      return game.sell(move.cell).ok ? { kind: 'sell' } : { kind: 'idle' };
    case 'collect':
      return game.collect(move.cell).ok ? { kind: 'collect' } : { kind: 'idle' };
    case 'wait': {
      // 有闹钟、体力还多：把正在冷却的生成器充满
      if (useTools && game.tools.clock > 0 && game.energy >= 20) {
        const g = game.board.generators().find((x) => x.gen.readyAt === move.until);
        if (g && game.useClock(g.cell, nowMs).ok) return { kind: 'clock' };
      }
      return { kind: 'wait', until: move.until };
    }
  }
}

// ───────── 好友对战 ─────────

/** 对战里的下一步（race move 编码）；走不动返回 null。 */
export function raceBotMove(race: RaceGame): number[] | null {
  if (race.over) return null;
  const move = planMove({
    board: race.board,
    orders: race.orders,
    now: race.step,
    canTap: true,
    wantEnergy: false,
    spareTapMinEmpty: 0,
  });
  if (move) {
    switch (move.a) {
      case 'deliver':
        return [RACE_MOVE.DELIVER, move.slot];
      case 'merge':
        return [RACE_MOVE.DRAG, move.from, move.to];
      case 'tap':
        return [RACE_MOVE.TAP, move.cell];
      case 'sell':
        return [RACE_MOVE.SELL, move.cell];
      default:
        break;
    }
  }
  // 生成器都在冷却：随便挪一件东西过一步（冷却按步数走）
  const empty = race.board.cells.indexOf(null);
  for (let i = 0; i < CELLS; i++) {
    const c = race.board.cells[i];
    if (!c || (c.k !== 'item' && c.k !== 'gen')) continue;
    if (empty >= 0) return [RACE_MOVE.DRAG, i, empty];
    if (c.k === 'item') return [RACE_MOVE.SELL, i];
  }
  return null;
}
