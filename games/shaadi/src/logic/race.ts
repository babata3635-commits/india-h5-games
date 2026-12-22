/**
 * 好友对战（Race）的确定性版本（纯逻辑，服务端 services/sun-api 也 import 这个文件重放校验）。
 *
 * 同一个种子 → 同一块棋盘（4 个生成器、几个包装盒和锁格）、同一串订单。无限体力；
 * 生成器次数用完后按“之后的操作步数”冷却（不看时间，所以重放结果只跟步骤序列有关）。
 * 分数 = 交付订单的得分。
 *
 * 一步（move）是小整数数组：
 *   [0, from, to]  拖动（移动 / 合成 / 互换）
 *   [1, cell]      点生成器
 *   [2, slot]      交第 slot 张订单（0–2）
 *   [3, cell]      卖掉（丢掉）一件物品
 */
import { makeRng, mixSeed } from '../../../_kit/src/td';
import {
  Board,
  CELLS,
  COLS,
  ROWS,
  inBoard,
  lock,
  wrap,
  type BoardEvent,
  type BoardRules,
  type GenCell,
} from './board';
import { type ChainId } from './items';
import { ORDER_SLOTS, PERSONS, matchOrder, orderReward, type Need, type Order } from './orders';

export const RACE_MOVE = { DRAG: 0, TAP: 1, DELIVER: 2, SELL: 3 } as const;

/** 一局最多几步（服务端 RaceRules.maxMoves 用同一个数） */
export const RACE_MAX_MOVES = 1500;
/** 对战里固定的 4 个生成器 */
export const RACE_CHAINS: ChainId[] = ['phool', 'mithai', 'roshni', 'kapda'];
export const RACE_GEN_LEVEL = 3;
/** 生成器点几次进入冷却、冷却几步 */
export const RACE_CHARGES = 10;
export const RACE_COOLDOWN_STEPS = 12;
/** 订单得分：星星数 × 这个系数 */
export const RACE_POINTS = 10;
/** 订单级数上限：第 i 张 = min(MAX, BASE + floor(i / STEP)) */
export const RACE_CAP_BASE = 2;
export const RACE_CAP_STEP = 3;
export const RACE_CAP_MAX = 6;
/** 第几张订单起可能要 2–3 件，以及 1/2/3 件的权重 */
export const RACE_MULTI_FROM = 3;
export const RACE_COUNT_WEIGHTS = [40, 45, 15];
/** 级数 = 上限 − 偏移（0..2）的权重 */
export const RACE_OFFSET_WEIGHTS = [40, 40, 20];
/** 额外随机包装盒个数 */
export const RACE_EXTRA_WRAPS = 6;

/** G 生成器（按 RACE_CHAINS 顺序）、W 包装盒、L 锁格、. 空格 */
export const RACE_LAYOUT = [
  'W.....W',
  '.......',
  '..L.L..',
  '..G.G..',
  '.......',
  '..G.G..',
  '..L.L..',
  '.......',
  'W.....W',
];

const RACE_RULES: BoardRules = {
  // +1：点空的那一步自己不算，之后再走满 RACE_COOLDOWN_STEPS 步才好
  cooldown: RACE_COOLDOWN_STEPS + 1,
  surprise: 0,
  charges: () => RACE_CHARGES,
};

export type RaceEvent =
  | BoardEvent
  | { t: 'take'; slot: number; cell: number; chain: ChainId; tier: number }
  | { t: 'orderDone'; slot: number; order: Order; points: number }
  | { t: 'orderNew'; slot: number; order: Order }
  | { t: 'score'; delta: number; score: number };

/** 第 i 张订单（从 0 数）。只跟种子和 i 有关，所有人看到的顺序一样。 */
export function raceOrder(seed: number, i: number): Order {
  const rng = makeRng(mixSeed(seed, 7919 + i));
  const cap = Math.min(RACE_CAP_MAX, RACE_CAP_BASE + Math.floor(i / RACE_CAP_STEP));
  const count = i < RACE_MULTI_FROM ? 1 : 1 + rng.weighted(RACE_COUNT_WEIGHTS);
  const pool = RACE_CHAINS.slice();
  const needs: Need[] = [];
  for (let k = 0; k < count; k++) {
    const chain = pool.splice(rng.int(pool.length), 1)[0]!;
    needs.push({ chain, tier: Math.max(1, cap - rng.weighted(RACE_OFFSET_WEIGHTS)) });
  }
  needs.sort((a, b) => b.tier - a.tier);
  return {
    id: i + 1,
    person: PERSONS[(i + (seed % PERSONS.length)) % PERSONS.length]!,
    needs,
    reward: orderReward(needs),
  };
}

export const racePoints = (order: Order) => order.reward.stars * RACE_POINTS;

export class RaceGame {
  readonly seed: number;
  readonly board = new Board(RACE_RULES);
  orders: Order[] = [];
  /** 已经走了几步（也是生成器冷却用的“时钟”） */
  step = 0;
  score = 0;
  delivered = 0;
  /** 下一张订单是序列里的第几张 */
  private nextIndex = 0;
  /** 最近一次成功操作的事件（画面播特效用） */
  lastEvents: RaceEvent[] = [];

  constructor(seed: number) {
    this.seed = seed >>> 0;
    const rng = makeRng(mixSeed(this.seed, 1));
    const roll = () => ({ chain: rng.pick(RACE_CHAINS), tier: 1 + rng.weighted([45, 40, 15]) });
    let gens = 0;
    let locks = 0;
    const free: number[] = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const ch = RACE_LAYOUT[r]![c];
        const i = r * COLS + c;
        if (ch === 'G') {
          const g: GenCell = {
            k: 'gen',
            chain: RACE_CHAINS[gens++ % RACE_CHAINS.length]!,
            level: RACE_GEN_LEVEL,
            charges: RACE_CHARGES,
            readyAt: 0,
          };
          this.board.cells[i] = g;
        } else if (ch === 'W') {
          const w = roll();
          this.board.cells[i] = wrap(w.chain, w.tier);
        } else if (ch === 'L') {
          this.board.cells[i] = lock(RACE_CHAINS[locks++ % RACE_CHAINS.length]!, 2 + rng.int(2));
        } else if (r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1) {
          free.push(i);
        }
      }
    }
    // 边上再随机放几个包装盒
    for (let k = 0; k < RACE_EXTRA_WRAPS && free.length; k++) {
      const i = free.splice(rng.int(free.length), 1)[0]!;
      const w = roll();
      this.board.cells[i] = wrap(w.chain, w.tier);
    }
    for (let s = 0; s < ORDER_SLOTS; s++) this.orders.push(raceOrder(this.seed, this.nextIndex++));
  }

  /** 走不下去：步数用完，或棋盘满了且没有任何物品可动 */
  get over(): boolean {
    return this.step >= RACE_MAX_MOVES || this.board.isStuck();
  }

  /** 这个生成器现在还能点几次；冷却中返回 0，stepsLeft = 还要等几步 */
  genInfo(cell: number): { charges: number; stepsLeft: number } | null {
    const g = this.board.at(cell);
    if (!g || g.k !== 'gen') return null;
    const charges = this.board.chargesAt(cell, this.step);
    return { charges, stepsLeft: g.readyAt > 0 ? Math.max(0, g.readyAt - this.step) : 0 };
  }

  canDeliver(slot: number): boolean {
    const o = this.orders[slot];
    return !!o && matchOrder(o, this.board.cells).every((c) => c >= 0);
  }

  /**
   * 走一步。不合法返回 false，棋盘不变。服务端和客户端用的是同一个函数，
   * 所以只要步骤序列一样，分数一定一样。
   */
  apply(move: number[]): boolean {
    if (!Array.isArray(move) || move.length < 2 || move.length > 3) return false;
    if (!move.every((x) => Number.isInteger(x))) return false;
    if (this.over) return false;
    const [kind, a, b] = move as [number, number, number | undefined];
    let events: RaceEvent[] | null = null;
    switch (kind) {
      case RACE_MOVE.DRAG: {
        if (move.length !== 3 || !inBoard(a) || !inBoard(b)) return false;
        const r = this.board.drag(a, b!);
        if (r.ok) events = r.events;
        break;
      }
      case RACE_MOVE.TAP: {
        if (move.length !== 2 || !inBoard(a)) return false;
        // 随机数只跟种子和第几步有关
        const r = this.board.tapGenerator(
          a,
          this.step,
          makeRng(mixSeed(this.seed, 100000 + this.step)),
        );
        if (r.ok) events = r.events;
        break;
      }
      case RACE_MOVE.DELIVER: {
        if (move.length !== 2 || a < 0 || a >= ORDER_SLOTS) return false;
        events = this.deliver(a);
        break;
      }
      case RACE_MOVE.SELL: {
        if (move.length !== 2 || !inBoard(a)) return false;
        const r = this.board.sell(a);
        if (r.ok) events = r.events;
        break;
      }
      default:
        return false;
    }
    if (!events) return false;
    this.step++;
    // 冷却到点的生成器充满（放在步数 +1 之后，画面能马上看到）
    events.push(...this.board.tick(this.step));
    this.lastEvents = events;
    return true;
  }

  private deliver(slot: number): RaceEvent[] | null {
    const order = this.orders[slot];
    if (!order) return null;
    const cells = matchOrder(order, this.board.cells);
    if (!cells.every((c) => c >= 0)) return null;
    const ev: RaceEvent[] = [];
    cells.forEach((cell, i) => {
      const need = order.needs[i]!;
      this.board.cells[cell] = null;
      ev.push({ t: 'take', slot, cell, chain: need.chain, tier: need.tier });
    });
    const points = racePoints(order);
    this.score += points;
    this.delivered++;
    ev.push({ t: 'orderDone', slot, order, points });
    ev.push({ t: 'score', delta: points, score: this.score });
    const next = raceOrder(this.seed, this.nextIndex++);
    this.orders[slot] = next;
    ev.push({ t: 'orderNew', slot, order: next });
    return ev;
  }
}

/** 按种子重放一串步骤（重连后按服务器给的 moves 重建棋盘用）。遇到不合法的步就停。 */
export function replayRace(seed: number, moves: ReadonlyArray<number[]>): RaceGame {
  const g = new RaceGame(seed);
  for (const m of moves) if (!g.apply(m)) break;
  return g;
}

export { CELLS as RACE_CELLS };
