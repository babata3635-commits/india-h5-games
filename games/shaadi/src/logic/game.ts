/**
 * ShaadiGame：把棋盘、订单、剧情装修、体力经验、每日内容组装成一局（纯逻辑，不依赖 Phaser）。
 *
 * - 画面层只调这里的方法；每个操作返回 { ok, events }（或 { ok:false, reason }），照事件播特效。
 * - 时间一律传 nowMs（毫秒时间戳），日期传 'YYYY-MM-DD'（玩家本地日期），这里不读系统时钟。
 * - 存档：toSave() 出一个可 JSON 序列化的对象（带 v 版本号），读写由场景层用 kit 的
 *   loadJSON / saveJSON 做；ShaadiGame.load(raw, …) 对坏档容错，坏了就回到新开局。
 * - Sun 道具：逻辑层不扣 Sun，只提供 canApplySun / applySun（扣费成功后调）。
 * - 随机数：种子 + 计数器（每次用 mixSeed(seed, n++) 起一个新的），所以存档能接着同一串随机。
 */
import { makeRng, mixSeed, type Rng } from '../../../_kit/src/td';
import {
  Board,
  CENTER,
  COLS,
  ROWS,
  STORY_RULES,
  fail,
  inBoard,
  item,
  lock,
  parseCell,
  wrap,
  type BoardEvent,
  type Cell,
  type GenCell,
  type Result,
  type SpawnSrc,
} from './board';
import {
  BAG_MAX,
  BAG_START,
  ENERGY_BOTTLE,
  ENERGY_HARD_CAP,
  ENERGY_MAX,
  QUEST_ALL_BONUS,
  QUESTS_PER_DAY,
  TOOL_PRICE,
  addEnergy,
  bagSlotPrice,
  canClaimDaily,
  claimDaily,
  dailyIndex,
  dailyQuests,
  isDay,
  levelGift,
  newQuests,
  nextEnergyIn,
  questTick,
  settleEnergy,
  xpNeed,
  type DailyState,
  type Gift,
  type QuestDef,
  type QuestKind,
  type QuestState,
  type ToolId,
} from './economy';
import {
  GEN_CHAINS,
  GEN_MAX_LEVEL,
  genCharges,
  isResource,
  maxTier,
  unlockedChains,
  type ChainId,
} from './items';
import {
  ORDER_SLOTS,
  REROLL_FREE_MS,
  makeOrder,
  matchOrder,
  orderReward,
  parseOrder,
  type Need,
  type Order,
  type OrderCtx,
} from './orders';
import {
  chapterNumber,
  completeTask,
  currentTask,
  newStory,
  parseStory,
  seasonTasksDone,
  setStyle,
  type ChapterReward,
  type DecorTask,
  type StoryState,
} from './story';

export const SAVE_VERSION = 1;
/** 建议的存档键（kit 的 saveJSON 会自动加账号前缀） */
export const SAVE_KEY = 'shaadi:save';

export type SunItem = 'extra_moves' | 'hint' | 'reroll' | 'skip_level';
export const SUN_ITEMS: SunItem[] = ['extra_moves', 'hint', 'reroll', 'skip_level'];

// ───────── 开局 ─────────

/** 开局金币、体力、工具 */
export const START_COINS = 50;
export const START_TOOLS: Record<ToolId, number> = { wand: 1, scissors: 1, clock: 1 };
/**
 * 开局棋盘：G 生成器（上 phool、下 mithai），. 空格，W 包装盒，L 锁格。
 * 中间一块空地，四周是包装盒 —— 在边上合成就一圈圈拆开。
 */
export const START_LAYOUT = [
  'WWWWWWW',
  'WWL.LWW',
  'W.....W',
  'L..G..L',
  '.......',
  'L..G..L',
  'W.....W',
  'WWL.LWW',
  'WWWWWWW',
];
/** 开局锁格里的物品级数（按出现顺序循环），链在 phool / mithai 间交替 */
export const START_LOCK_TIERS = [2, 3, 2, 3, 3, 2, 4, 4];
/** 包装盒内容权重：[chain 或 'start'（开局两条链随机）, tier, 权重] */
export const WRAP_TABLE: Array<[ChainId | 'any', number, number]> = [
  ['any', 1, 28],
  ['any', 2, 30],
  ['any', 3, 20],
  ['any', 4, 6],
  ['coin', 1, 7],
  ['coin', 2, 2],
  ['bolt', 1, 6],
  ['bolt', 2, 1],
];
/** 教学用的头三张订单（固定） */
export const FIRST_ORDERS: Array<{ person: Order['person']; needs: Need[] }> = [
  { person: 'dadi', needs: [{ chain: 'phool', tier: 2 }] },
  { person: 'pinky', needs: [{ chain: 'mithai', tier: 2 }] },
  { person: 'chintu', needs: [{ chain: 'phool', tier: 3 }] },
];

// ───────── 事件 ─────────

export type GameEvent =
  | BoardEvent
  | { t: 'energy'; delta: number; energy: number }
  | { t: 'coins'; delta: number; coins: number }
  | { t: 'stars'; delta: number; stars: number }
  | { t: 'xp'; delta: number; xp: number; need: number }
  | { t: 'levelUp'; level: number; gift: Gift }
  | { t: 'tool'; tool: ToolId; delta: number; count: number }
  /** 交订单：第 slot 张从 cell 拿走一件 */
  | { t: 'take'; slot: number; cell: number; chain: ChainId; tier: number }
  | { t: 'orderDone'; slot: number; order: Order }
  /** 新订单上架（交付后 / 换订单后） */
  | { t: 'orderNew'; slot: number; order: Order; rerolled: boolean }
  /** 摆好一件装修；free = 用 Sun 直接完成 */
  | { t: 'decor'; task: DecorTask; free: boolean }
  | { t: 'style'; id: string; style: number }
  | { t: 'chapterDone'; season: number; chapter: number; textKey: string; reward: ChapterReward }
  | { t: 'seasonStart'; season: number }
  /** 解锁新生成器（紧跟一个 spawn 事件，或进了礼物箱） */
  | { t: 'unlock'; chain: ChainId }
  /** 生成器升级（cell = -1：还在礼物箱里） */
  | { t: 'genLevel'; cell: number; chain: ChainId; level: number }
  /** 棋盘满了，东西进了礼物箱 */
  | { t: 'inbox'; count: number }
  | { t: 'bagCap'; cap: number }
  | { t: 'quest'; index: number; progress: number; target: number }
  | { t: 'daily'; index: number; gift: Gift };

export type GameResult = Result<GameEvent>;

export interface Stats {
  taps: number;
  merges: number;
  delivered: number;
  sold: number;
  decor: number;
  energySpent: number;
}

export interface ShaadiSave {
  v: number;
  seed: number;
  rngN: number;
  board: ReturnType<Board['toSave']>;
  inbox: Cell[];
  coins: number;
  stars: number;
  starsTotal: number;
  xp: number;
  level: number;
  energy: number;
  energyAt: number;
  tools: Record<ToolId, number>;
  orders: Array<Order | null>;
  orderSeq: number;
  rerollAt: number;
  story: StoryState;
  daily: DailyState;
  quests: QuestState;
  stats: Stats;
  flags: Record<string, number>;
}

export interface OrderStatus {
  order: Order;
  /** 每件要求对应棋盘上哪一格（-1 = 还没有） */
  cells: number[];
  ready: boolean;
  /** 还差的 */
  missing: Need[];
}

export interface GenInfo {
  chain: ChainId;
  level: number;
  charges: number;
  max: number;
  /** 冷却还剩多少毫秒（0 = 没在冷却） */
  readyIn: number;
}

export class ShaadiGame {
  seed = 1;
  private rngN = 0;
  board = new Board(STORY_RULES);
  /** 礼物箱：棋盘满时放不下的东西（物品 / 包装盒 / 生成器），claimInbox 取出 */
  inbox: Array<Exclude<Cell, null>> = [];
  coins = START_COINS;
  /** 手上的星星 */
  stars = 0;
  /** 累计得过的星星（上报分数用） */
  starsTotal = 0;
  xp = 0;
  level = 1;
  energy = ENERGY_MAX;
  energyAt = 0;
  tools: Record<ToolId, number> = { ...START_TOOLS };
  orders: Array<Order | null> = [];
  private orderSeq = 0;
  /** 上次免费换订单的时间 */
  private rerollAt = -REROLL_FREE_MS;
  story: StoryState = newStory();
  daily: DailyState = { lastDay: '', count: 0 };
  quests: QuestState = newQuests('');
  stats: Stats = { taps: 0, merges: 0, delivered: 0, sold: 0, decor: 0, energySpent: 0 };
  /** 场景层自己用的小标记（教程看到哪一步等），跟着存档走 */
  flags: Record<string, number> = {};

  private constructor() {}

  // ───────── 新开局 / 存档 ─────────

  static create(seed: number, nowMs: number): ShaadiGame {
    const g = new ShaadiGame();
    g.seed = seed >>> 0;
    g.energyAt = nowMs;
    g.board.bagCap = BAG_START;
    const rng = g.rng();
    let locks = 0;
    let gens = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const ch = START_LAYOUT[r]![c];
        const i = r * COLS + c;
        if (ch === 'G') {
          const chain = GEN_CHAINS[gens++ % 2]!;
          g.board.cells[i] = newGen(chain, 1);
        } else if (ch === 'W') {
          const w = rollWrap(rng, ['phool', 'mithai']);
          g.board.cells[i] = wrap(w.chain, w.tier);
        } else if (ch === 'L') {
          const tier = START_LOCK_TIERS[locks % START_LOCK_TIERS.length]!;
          g.board.cells[i] = lock(locks % 2 === 0 ? 'phool' : 'mithai', tier);
          locks++;
        }
      }
    }
    for (let s = 0; s < ORDER_SLOTS; s++) g.orders.push(g.nextOrder());
    return g;
  }

  toSave(): ShaadiSave {
    return {
      v: SAVE_VERSION,
      seed: this.seed,
      rngN: this.rngN,
      board: this.board.toSave(),
      inbox: this.inbox.map((c) => ({ ...c })),
      coins: this.coins,
      stars: this.stars,
      starsTotal: this.starsTotal,
      xp: this.xp,
      level: this.level,
      energy: this.energy,
      energyAt: this.energyAt,
      tools: { ...this.tools },
      orders: this.orders.map((o) => (o ? { ...o, needs: o.needs.map((n) => ({ ...n })) } : null)),
      orderSeq: this.orderSeq,
      rerollAt: this.rerollAt,
      story: { ...this.story, styles: { ...this.story.styles } },
      daily: { ...this.daily },
      quests: {
        ...this.quests,
        progress: this.quests.progress.slice(),
        claimed: this.quests.claimed.slice(),
      },
      stats: { ...this.stats },
      flags: { ...this.flags },
    };
  }

  /**
   * 从存档恢复并结算离线体力 / 生成器冷却。存档缺失、版本不认识或任何字段不合法 → 新开局
   * （用 seedIfNew 当种子），fresh = true。
   */
  static load(
    raw: unknown,
    nowMs: number,
    seedIfNew: number,
  ): { game: ShaadiGame; fresh: boolean } {
    const g = ShaadiGame.parse(raw);
    if (!g) return { game: ShaadiGame.create(seedIfNew, nowMs), fresh: true };
    g.tick(nowMs);
    return { game: g, fresh: false };
  }

  private static parse(raw: unknown): ShaadiGame | null {
    try {
      if (!raw || typeof raw !== 'object') return null;
      const o = raw as Record<string, unknown>;
      if (o.v !== SAVE_VERSION) return null;
      const g = new ShaadiGame();
      g.seed = int(o.seed, 0, 0xffffffff);
      g.rngN = int(o.rngN, 0, Number.MAX_SAFE_INTEGER);
      const board = Board.fromSave(o.board, STORY_RULES);
      if (!board || board.bagCap < BAG_START || board.bagCap > BAG_MAX) return null;
      g.board = board;
      if (!Array.isArray(o.inbox) || o.inbox.length > 200) return null;
      for (const x of o.inbox) {
        const c = parseCell(x, genCharges);
        if (!c || c.k === 'lock') return null;
        g.inbox.push(c);
      }
      g.coins = int(o.coins, 0, 1e12);
      g.stars = int(o.stars, 0, 1e12);
      g.starsTotal = Math.max(g.stars, int(o.starsTotal, 0, 1e12));
      g.level = int(o.level, 1, 1e6);
      g.xp = Math.min(int(o.xp, 0, 1e9), xpNeed(g.level) - 1);
      g.energy = int(o.energy, 0, ENERGY_HARD_CAP);
      g.energyAt = num(o.energyAt, 0, 1e15);
      const tools = obj(o.tools);
      g.tools = {
        wand: int(tools.wand, 0, 1e6),
        scissors: int(tools.scissors, 0, 1e6),
        clock: int(tools.clock, 0, 1e6),
      };
      const story = parseStory(o.story);
      if (!story) return null;
      g.story = story;
      if (!Array.isArray(o.orders) || o.orders.length !== ORDER_SLOTS) return null;
      g.orderSeq = int(o.orderSeq, 0, Number.MAX_SAFE_INTEGER);
      for (const x of o.orders) {
        const ord = parseOrder(x);
        if (ord === undefined) return null;
        g.orders.push(ord);
      }
      g.rerollAt = num(o.rerollAt, -1e15, 1e15);
      const daily = obj(o.daily);
      g.daily = {
        lastDay: isDay(daily.lastDay) ? daily.lastDay : '',
        count: int(daily.count, 0, 1e6),
      };
      const q = obj(o.quests);
      g.quests = newQuests(isDay(q.day) ? q.day : '');
      if (Array.isArray(q.progress) && Array.isArray(q.claimed)) {
        for (let i = 0; i < QUESTS_PER_DAY; i++) {
          g.quests.progress[i] = int(q.progress[i] ?? 0, 0, 1e6);
          g.quests.claimed[i] = q.claimed[i] === true;
        }
      }
      g.quests.bonus = q.bonus === true;
      const st = obj(o.stats ?? {});
      for (const k of Object.keys(g.stats) as Array<keyof Stats>) {
        g.stats[k] = int(st[k] ?? 0, 0, Number.MAX_SAFE_INTEGER);
      }
      if (o.flags && typeof o.flags === 'object') {
        for (const [k, v] of Object.entries(o.flags as Record<string, unknown>)) {
          if (typeof v === 'number' && Number.isFinite(v) && k.length <= 40) g.flags[k] = v;
        }
      }
      g.repair();
      return g;
    } catch {
      return null;
    }
  }

  /** 读档后的自检：已解锁的链都要有生成器；订单要的链必须已解锁；空订单位补上 */
  private repair() {
    const have = new Set<ChainId>();
    for (const { gen } of this.board.generators()) have.add(gen.chain);
    for (const c of this.inbox) if (c.k === 'gen') have.add(c.chain);
    const open = unlockedChains(this.story.season, seasonTasksDone(this.story));
    for (const chain of open) if (!have.has(chain)) this.inbox.push(newGen(chain, 1));
    for (let s = 0; s < ORDER_SLOTS; s++) {
      const o = this.orders[s];
      if (o && o.needs.some((n) => !open.includes(n.chain))) this.orders[s] = null;
    }
    for (let s = 0; s < ORDER_SLOTS; s++) if (!this.orders[s]) this.orders[s] = this.nextOrder();
  }

  private rng(): Rng {
    return makeRng(mixSeed(this.seed, this.rngN++));
  }

  // ───────── 时间 ─────────

  /** 结算体力自然回复和生成器冷却。场景每秒调一次、回到前台时调一次。 */
  tick(nowMs: number): GameEvent[] {
    const ev: GameEvent[] = [];
    const gain = settleEnergy(this, nowMs);
    if (gain > 0) ev.push({ t: 'energy', delta: gain, energy: this.energy });
    ev.push(...this.board.tick(nowMs));
    return ev;
  }

  /** 还要多少毫秒回下一点体力（满了 = 0） */
  nextEnergyIn(nowMs: number) {
    return nextEnergyIn(this, nowMs);
  }

  // ───────── 棋盘操作 ─────────

  /** 拖动：移动 / 合成 / 互换（见 Board.drag） */
  drag(from: number, to: number): GameResult {
    const r = this.board.drag(from, to);
    if (!r.ok) return r;
    const ev: GameEvent[] = r.events;
    for (const e of r.events) {
      if (e.t !== 'merge') continue;
      this.stats.merges++;
      this.quest('merge', 1, ev);
      if (e.tier >= 4 && !isResource(e.chain)) this.quest('craft', 1, ev);
    }
    return { ok: true, events: ev };
  }

  /** 点生成器：耗 1 体力 */
  tapGenerator(cell: number, nowMs: number): GameResult {
    const ev: GameEvent[] = this.tick(nowMs);
    if (this.energy < 1) return fail('no_energy');
    const r = this.board.tapGenerator(cell, nowMs, this.rng());
    if (!r.ok) return r;
    this.spendEnergy(1, nowMs, ev);
    ev.push(...r.events);
    this.stats.taps++;
    this.quest('tap', 1, ev);
    return { ok: true, events: ev };
  }

  sell(cell: number): GameResult {
    const r = this.board.sell(cell);
    if (!r.ok) return r;
    const ev: GameEvent[] = r.events;
    this.addCoins(r.coins ?? 0, ev);
    this.stats.sold++;
    return { ok: true, events: ev };
  }

  /** 点开资源物品：金币 / 体力（体力可以超过上限） */
  collect(cell: number): GameResult {
    const c = this.board.at(cell);
    if (c && c.k === 'item' && c.chain === 'bolt' && this.energy >= ENERGY_HARD_CAP)
      return fail('max_reached');
    const r = this.board.collect(cell);
    if (!r.ok) return r;
    const ev: GameEvent[] = r.events;
    if (r.coins) this.addCoins(r.coins, ev);
    if (r.energy) this.gainEnergy(r.energy, ev);
    this.quest('collect', 1, ev);
    return { ok: true, events: ev };
  }

  bagPut(cell: number): GameResult {
    return this.board.bagPut(cell);
  }

  bagTake(slot: number, near: number = CENTER): GameResult {
    return this.board.bagTake(slot, near);
  }

  /** 布袋再扩一格要多少金币（满了 = Infinity） */
  bagPrice() {
    return bagSlotPrice(this.board.bagCap);
  }

  buyBagSlot(): GameResult {
    const price = this.bagPrice();
    if (!Number.isFinite(price)) return fail('max_reached');
    if (this.coins < price) return fail('no_coins');
    const ev: GameEvent[] = [];
    this.addCoins(-price, ev);
    this.board.bagCap++;
    ev.push({ t: 'bagCap', cap: this.board.bagCap });
    return { ok: true, events: ev };
  }

  /** 礼物箱里取一件到棋盘（最近的空格，默认靠中间） */
  claimInbox(near: number = CENTER): GameResult {
    const c = this.inbox[0];
    if (!c) return fail('empty');
    const to = this.board.place(c, inBoard(near) ? near : CENTER);
    if (to < 0) return fail('board_full');
    this.inbox.shift();
    return {
      ok: true,
      events: [spawnEvent(to, c, 'gift'), { t: 'inbox', count: this.inbox.length }],
    };
  }

  // ───────── 工具 ─────────

  /** 魔法棒：物品 +1 级 */
  useWand(cell: number): GameResult {
    if (this.tools.wand < 1) return fail('no_tool');
    const r = this.board.wand(cell);
    if (!r.ok) return r;
    const ev: GameEvent[] = r.events;
    this.addTool('wand', -1, ev);
    return { ok: true, events: ev };
  }

  /** 剪刀：拆成两件低一级 */
  useScissors(cell: number): GameResult {
    if (this.tools.scissors < 1) return fail('no_tool');
    const r = this.board.scissors(cell);
    if (!r.ok) return r;
    const ev: GameEvent[] = r.events;
    this.addTool('scissors', -1, ev);
    return { ok: true, events: ev };
  }

  /** 闹钟：一个生成器立刻充满 */
  useClock(cell: number, nowMs: number): GameResult {
    if (this.tools.clock < 1) return fail('no_tool');
    this.board.chargesAt(cell, nowMs);
    const r = this.board.chargeGenerator(cell);
    if (!r.ok) return r;
    const ev: GameEvent[] = r.events;
    this.addTool('clock', -1, ev);
    return { ok: true, events: ev };
  }

  /** 金币买剪刀 / 闹钟 */
  buyTool(tool: 'scissors' | 'clock'): GameResult {
    const price = TOOL_PRICE[tool];
    if (price === undefined) return fail('bad_arg');
    if (this.coins < price) return fail('no_coins');
    const ev: GameEvent[] = [];
    this.addCoins(-price, ev);
    this.addTool(tool, 1, ev);
    return { ok: true, events: ev };
  }

  // ───────── 订单 ─────────

  /** 第 slot 张订单凑得怎么样了 */
  orderStatus(slot: number): OrderStatus | null {
    const order = this.orders[slot];
    if (!order) return null;
    const cells = matchOrder(order, this.board.cells);
    return {
      order,
      cells,
      ready: cells.every((c) => c >= 0),
      missing: order.needs.filter((_, i) => cells[i]! < 0),
    };
  }

  canDeliver(slot: number): boolean {
    return this.orderStatus(slot)?.ready === true;
  }

  /** 交付：拿走物品，发金币 + 星星 + 经验（可能升级），附加奖励落到棋盘，上一张新订单 */
  deliver(slot: number): GameResult {
    const st = this.orderStatus(slot);
    if (!st) return fail('no_order');
    if (!st.ready) return fail('not_ready');
    const { order } = st;
    const ev: GameEvent[] = [];
    st.cells.forEach((cell, i) => {
      const need = order.needs[i]!;
      this.board.cells[cell] = null;
      ev.push({ t: 'take', slot, cell, chain: need.chain, tier: need.tier });
    });
    ev.push({ t: 'orderDone', slot, order });
    this.stats.delivered++;
    this.addCoins(order.reward.coins, ev);
    this.addStars(order.reward.stars, ev);
    this.addXp(order.reward.xp, ev);
    if (order.bonus) {
      const near = st.cells[0] ?? CENTER;
      if (order.bonus.kind === 'wrap') {
        const w = rollWrap(this.rng(), this.chains());
        this.drop(wrap(w.chain, w.tier), near, 'order', ev);
      } else {
        this.drop(item(order.bonus.kind, order.bonus.tier), near, 'order', ev);
      }
    }
    this.quest('deliver', 1, ev);
    this.orders[slot] = null;
    const next = this.nextOrder();
    this.orders[slot] = next;
    ev.push({ t: 'orderNew', slot, order: next, rerolled: false });
    return { ok: true, events: ev };
  }

  /** 免费换订单还要等多少毫秒（0 = 现在能换） */
  freeRerollIn(nowMs: number): number {
    return Math.max(0, Math.min(REROLL_FREE_MS, this.rerollAt + REROLL_FREE_MS - nowMs));
  }

  /** 免费换一张订单（10 分钟一次）。要用 Sun 换走 applySun('reroll')。 */
  rerollOrder(slot: number, nowMs: number): GameResult {
    if (!this.orders[slot]) return fail('no_order');
    if (this.freeRerollIn(nowMs) > 0) return fail('not_ready');
    this.rerollAt = nowMs;
    return { ok: true, events: [this.swapOrder(slot)] };
  }

  private swapOrder(slot: number): GameEvent {
    const old = this.orders[slot]!;
    this.orders[slot] = null;
    // 换出来的不能和原来的一模一样
    let next = this.nextOrder();
    for (let i = 0; i < 8 && sameNeeds(next, old); i++) next = this.nextOrder();
    this.orders[slot] = next;
    return { t: 'orderNew', slot, order: next, rerolled: true };
  }

  private nextOrder(): Order {
    const id = ++this.orderSeq;
    const first = FIRST_ORDERS[id - 1];
    if (first && this.story.season === 1 && this.level === 1) {
      const needs = first.needs.map((n) => ({ ...n }));
      return { id, person: first.person, needs, reward: orderReward(needs) };
    }
    return makeOrder(id, this.orderCtx(), this.rng());
  }

  private orderCtx(): OrderCtx {
    return {
      level: this.level,
      season: this.story.season,
      chains: this.chains(),
      genLevel: this.genLevels(),
      active: this.orders,
    };
  }

  // ───────── 剧情 / 装修 ─────────

  /** 当前要做的装修任务 */
  currentTask(): DecorTask {
    return currentTask(this.story);
  }

  canDecorate(): boolean {
    return this.stars >= this.currentTask().cost;
  }

  /** 花星星完成当前装修任务，style = 选的风格（0–2） */
  decorate(style = 0): GameResult {
    const task = this.currentTask();
    if (this.stars < task.cost) return fail('no_stars');
    const ev: GameEvent[] = [];
    this.stars -= task.cost;
    ev.push({ t: 'stars', delta: -task.cost, stars: this.stars });
    this.finishTask(style, false, ev);
    return { ok: true, events: ev };
  }

  /** 换一件已摆好的装修的风格（免费，随时） */
  setStyle(id: string, style: number): GameResult {
    if (!setStyle(this.story, id, style)) return fail('not_built');
    return { ok: true, events: [{ t: 'style', id, style }] };
  }

  private finishTask(style: number, free: boolean, ev: GameEvent[]) {
    const season = this.story.season;
    const chapter = this.story.chapter;
    const done = completeTask(this.story, style);
    this.stats.decor++;
    ev.push({ t: 'decor', task: done.task, free });
    this.quest('decor', 1, ev);
    if (done.chapterDone && done.reward && done.endKey) {
      ev.push({ t: 'chapterDone', season, chapter, textKey: done.endKey, reward: done.reward });
      // 章末：所有生成器 +1 级并充满
      this.board.generators().forEach(({ cell, gen }) => levelUpGen(gen, cell, ev));
      for (const c of this.inbox) if (c.k === 'gen') levelUpGen(c, -1, ev);
      this.give(done.reward, ev);
      if (done.newSeason) ev.push({ t: 'seasonStart', season: done.newSeason });
    }
    for (const chain of done.unlocked) {
      ev.push({ t: 'unlock', chain });
      this.drop(newGen(chain, 1), CENTER, 'unlock', ev);
    }
  }

  // ───────── 每日 ─────────

  /** 进游戏 / 跨天时调：换成 day 这一天的小任务。返回是否换了新的一组。 */
  syncDay(day: string): boolean {
    if (!isDay(day) || this.quests.day === day) return false;
    this.quests = newQuests(day);
    return true;
  }

  /** 今天的登录礼物领了没、是 7 天里的第几个（0–6） */
  dailyStatus(day: string) {
    return { canClaim: canClaimDaily(this.daily, day), index: dailyIndex(this.daily) };
  }

  claimDaily(day: string): GameResult {
    const index = dailyIndex(this.daily);
    const gift = claimDaily(this.daily, day);
    if (!gift) return fail('claimed');
    const ev: GameEvent[] = [{ t: 'daily', index, gift }];
    this.give(gift, ev);
    return { ok: true, events: ev };
  }

  /** 今天的 3 个小任务和进度 */
  questList(): Array<QuestDef & { progress: number; done: boolean; claimed: boolean }> {
    if (!isDay(this.quests.day)) return [];
    return dailyQuests(this.quests.day).map((d, i) => ({
      ...d,
      progress: this.quests.progress[i] ?? 0,
      done: (this.quests.progress[i] ?? 0) >= d.target,
      claimed: this.quests.claimed[i] === true,
    }));
  }

  claimQuest(index: number): GameResult {
    const q = this.questList()[index];
    if (!q) return fail('bad_arg');
    if (!q.done) return fail('not_ready');
    if (q.claimed) return fail('claimed');
    this.quests.claimed[index] = true;
    const ev: GameEvent[] = [];
    this.give(q.reward, ev);
    return { ok: true, events: ev };
  }

  /** 三个小任务都领完后的额外奖励 */
  canClaimQuestBonus(): boolean {
    const list = this.questList();
    return list.length > 0 && !this.quests.bonus && list.every((q) => q.claimed);
  }

  claimQuestBonus(): GameResult {
    if (this.quests.bonus) return fail('claimed');
    if (!this.canClaimQuestBonus()) return fail('not_ready');
    this.quests.bonus = true;
    const ev: GameEvent[] = [];
    this.give(QUEST_ALL_BONUS, ev);
    return { ok: true, events: ev };
  }

  // ───────── Sun 道具（逻辑层不扣 Sun；扣费成功后调 applySun） ─────────

  /** 现在用这个道具有没有意义（没意义就别让玩家付钱） */
  canApplySun(id: SunItem, arg: { slot?: number } = {}): boolean {
    switch (id) {
      case 'extra_moves':
        return this.energy < ENERGY_HARD_CAP;
      case 'hint':
      case 'skip_level':
        return true;
      case 'reroll':
        return arg.slot !== undefined && !!this.orders[arg.slot];
      default:
        return false;
    }
  }

  /**
   * - extra_moves：+100 体力（可超上限，封顶 999）
   * - hint：魔法棒 +1
   * - reroll：换掉第 arg.slot 张订单（不占免费次数）
   * - skip_level：直接完成当前装修任务，不花星星（arg.style = 风格）
   */
  applySun(id: SunItem, arg: { slot?: number; style?: number } = {}): GameResult {
    if (!this.canApplySun(id, arg)) return fail('bad_arg');
    const ev: GameEvent[] = [];
    switch (id) {
      case 'extra_moves':
        this.gainEnergy(ENERGY_BOTTLE, ev);
        break;
      case 'hint':
        this.addTool('wand', 1, ev);
        break;
      case 'reroll':
        ev.push(this.swapOrder(arg.slot!));
        break;
      case 'skip_level':
        this.finishTask(arg.style ?? 0, true, ev);
        break;
    }
    return { ok: true, events: ev };
  }

  // ───────── 查询 ─────────

  /** 已解锁、玩家手上有生成器的链 */
  chains(): ChainId[] {
    const have = this.genLevels();
    const open = unlockedChains(this.story.season, seasonTasksDone(this.story));
    const out = open.filter((c) => have[c] !== undefined);
    return out.length ? out : open;
  }

  /** 各链生成器等级（棋盘上 + 礼物箱里） */
  genLevels(): Partial<Record<ChainId, number>> {
    const out: Partial<Record<ChainId, number>> = {};
    for (const { gen } of this.board.generators())
      out[gen.chain] = Math.max(out[gen.chain] ?? 0, gen.level);
    for (const c of this.inbox)
      if (c.k === 'gen') out[c.chain] = Math.max(out[c.chain] ?? 0, c.level);
    return out;
  }

  /** 生成器现在的次数 / 冷却（画面画进度圈用） */
  genInfo(cell: number, nowMs: number): GenInfo | null {
    const g = this.board.at(cell);
    if (!g || g.k !== 'gen') return null;
    const charges = this.board.chargesAt(cell, nowMs);
    return {
      chain: g.chain,
      level: g.level,
      charges,
      max: genCharges(g.level),
      readyIn: g.readyAt > 0 ? Math.max(0, g.readyAt - nowMs) : 0,
    };
  }

  /** 拖起 cell 时可以合成的格子（高亮 `cell_hi`） */
  mergeTargets(cell: number): number[] {
    return this.board.mergeTargets(cell);
  }

  /** 发呆提示：棋盘上一对能合的 [from, to]，没有 = null */
  hintPair(): [number, number] | null {
    return this.board.mergePairs()[0] ?? null;
  }

  /** 订单正要的格子（物品上打勾用）：cell → 第几张订单 */
  neededCells(): Map<number, number> {
    const out = new Map<number, number>();
    for (let s = 0; s < ORDER_SLOTS; s++) {
      const o = this.orders[s];
      if (!o) continue;
      // 一格只算给一张订单
      const cells = this.board.cells.map((c, i) => (out.has(i) ? null : c));
      matchOrder(o, cells).forEach((c) => c >= 0 && out.set(c, s));
    }
    return out;
  }

  /** 某个物品是不是有订单在要（不管棋盘上有没有） */
  isWanted(chain: ChainId, tier: number): boolean {
    return this.orders.some((o) => o?.needs.some((n) => n.chain === chain && n.tier === tier));
  }

  /** 卡死：棋盘满了、没有可合的、没有能卖 / 能收的物品。正常玩不会发生（物品随时能卖）。 */
  isStuck(): boolean {
    return this.board.isStuck();
  }

  xpNeed() {
    return xpNeed(this.level);
  }

  /** 上报进度用：level = 当前章节（第二季接着编号），score = 累计星星 */
  progress(): { level: number; score: number } {
    return { level: chapterNumber(this.story), score: this.starsTotal };
  }

  // ───────── 内部：加资源 ─────────

  private addCoins(n: number, ev: GameEvent[]) {
    if (!n) return;
    this.coins = Math.max(0, this.coins + n);
    ev.push({ t: 'coins', delta: n, coins: this.coins });
  }

  private addStars(n: number, ev: GameEvent[]) {
    if (n <= 0) return;
    this.stars += n;
    this.starsTotal += n;
    ev.push({ t: 'stars', delta: n, stars: this.stars });
  }

  private addTool(tool: ToolId, n: number, ev: GameEvent[]) {
    if (!n) return;
    this.tools[tool] = Math.max(0, this.tools[tool] + n);
    ev.push({ t: 'tool', tool, delta: n, count: this.tools[tool] });
  }

  private gainEnergy(n: number, ev: GameEvent[]) {
    const d = addEnergy(this, n);
    if (d) ev.push({ t: 'energy', delta: d, energy: this.energy });
  }

  private spendEnergy(n: number, nowMs: number, ev: GameEvent[]) {
    // 从满体力往下掉的那一刻开始计回复
    if (this.energy >= ENERGY_MAX && this.energy - n < ENERGY_MAX) this.energyAt = nowMs;
    this.energy -= n;
    this.stats.energySpent += n;
    ev.push({ t: 'energy', delta: -n, energy: this.energy });
  }

  private addXp(n: number, ev: GameEvent[]) {
    if (n <= 0) return;
    this.xp += n;
    ev.push({ t: 'xp', delta: n, xp: this.xp, need: xpNeed(this.level) });
    while (this.xp >= xpNeed(this.level)) {
      this.xp -= xpNeed(this.level);
      this.level++;
      const gift = levelGift(this.level);
      ev.push({ t: 'levelUp', level: this.level, gift });
      this.give(gift, ev);
    }
  }

  /** 发礼包 */
  private give(g: Gift, ev: GameEvent[]) {
    if (g.refill && this.energy < ENERGY_MAX) this.gainEnergy(ENERGY_MAX - this.energy, ev);
    if (g.energy) this.gainEnergy(g.energy, ev);
    if (g.coins) this.addCoins(g.coins, ev);
    if (g.wand) this.addTool('wand', g.wand, ev);
    if (g.scissors) this.addTool('scissors', g.scissors, ev);
    if (g.clock) this.addTool('clock', g.clock, ev);
    if (g.bolt) this.drop(item('bolt', Math.min(maxTier('bolt'), g.bolt)), CENTER, 'gift', ev);
  }

  /** 往棋盘上放一件东西；满了进礼物箱 */
  private drop(c: Exclude<Cell, null>, near: number, src: SpawnSrc, ev: GameEvent[]) {
    const to = this.board.place(c, near);
    if (to >= 0) {
      ev.push(spawnEvent(to, c, src));
    } else {
      this.inbox.push(c);
      ev.push({ t: 'inbox', count: this.inbox.length });
    }
  }

  private quest(kind: QuestKind, n: number, ev: GameEvent[]) {
    const changed = questTick(this.quests, kind, n);
    if (!changed.length) return;
    const defs = dailyQuests(this.quests.day);
    for (const i of changed) {
      ev.push({
        t: 'quest',
        index: i,
        progress: this.quests.progress[i]!,
        target: defs[i]!.target,
      });
    }
  }
}

// ───────── 小工具 ─────────

export const newGen = (chain: ChainId, level: number): GenCell => ({
  k: 'gen',
  chain,
  level,
  charges: genCharges(level),
  readyAt: 0,
});

function levelUpGen(g: GenCell, cell: number, ev: GameEvent[]) {
  if (g.level < GEN_MAX_LEVEL) g.level++;
  g.charges = genCharges(g.level);
  g.readyAt = 0;
  ev.push({ t: 'genLevel', cell, chain: g.chain, level: g.level });
}

function spawnEvent(cell: number, c: Exclude<Cell, null>, src: SpawnSrc): GameEvent {
  return {
    t: 'spawn',
    cell,
    from: -1,
    kind: c.k === 'gen' ? 'gen' : c.k === 'wrap' ? 'wrap' : 'item',
    chain: c.chain,
    tier: c.k === 'gen' ? c.level : c.tier,
    src,
  };
}

/** 抽一个包装盒的内容：'any' 从 chains 里随机一条 */
export function rollWrap(
  rng: Rng,
  chains: ReadonlyArray<ChainId>,
): { chain: ChainId; tier: number } {
  const row = WRAP_TABLE[rng.weighted(WRAP_TABLE.map((w) => w[2]))]!;
  const chain =
    row[0] === 'any' ? rng.pick(chains.length ? chains : (['phool'] as ChainId[])) : row[0];
  return { chain, tier: Math.min(row[1], maxTier(chain)) };
}

const sameNeeds = (a: Order, b: Order) =>
  a.needs.length === b.needs.length &&
  a.needs.every((n, i) => n.chain === b.needs[i]!.chain && n.tier === b.needs[i]!.tier);

function num(v: unknown, lo: number, hi: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) throw new Error('bad save');
  return v;
}
function int(v: unknown, lo: number, hi: number): number {
  if (!Number.isInteger(v)) throw new Error('bad save');
  return num(v, lo, hi);
}
function obj(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== 'object') throw new Error('bad save');
  return v as Record<string, unknown>;
}
