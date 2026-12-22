import { describe, expect, it } from 'vitest';
import { makeRng } from '../../_kit/src/td';
import {
  Board,
  CELLS,
  STORY_RULES,
  cellAt,
  item,
  lock,
  wrap,
  type GenCell,
} from '../src/logic/board';
import { botStep, raceBotMove } from '../src/logic/bot';
import {
  DAILY_GIFTS,
  ENERGY_HARD_CAP,
  ENERGY_MAX,
  ENERGY_REGEN_MS,
  bagSlotPrice,
  dailyQuests,
  settleEnergy,
  xpNeed,
} from '../src/logic/economy';
import { SAVE_VERSION, ShaadiGame, newGen, type GameEvent } from '../src/logic/game';
import {
  ALL_CHAINS,
  CHAINS,
  GEN_CHAINS,
  GEN_COOLDOWN_MS,
  genCharges,
  itemValue,
  maxTier,
  unlockedChains,
} from '../src/logic/items';
import {
  ORDER_SLOTS,
  PERSONS,
  REROLL_FREE_MS,
  makeOrder,
  orderBudget,
  orderValue,
  tierCap,
  type OrderCtx,
} from '../src/logic/orders';
import {
  RACE_CHAINS,
  RACE_COOLDOWN_STEPS,
  RACE_CHARGES,
  RACE_MAX_MOVES,
  RACE_MOVE,
  RaceGame,
  raceOrder,
  replayRace,
} from '../src/logic/race';
import {
  CHAPTER_COUNT,
  chapterNumber,
  chapterStars,
  currentTask,
  newStory,
  completeTask,
  taskCost,
} from '../src/logic/story';

const T0 = Date.UTC(2026, 0, 1, 8);
const gen = (chain: GenCell['chain'], level = 1): GenCell => newGen(chain, level);
const types = (ev: GameEvent[]) => ev.map((e) => e.t);
/** 一块空棋盘 */
function emptyBoard() {
  const b = new Board(STORY_RULES);
  b.bagCap = 4;
  return b;
}
/** 一局新游戏，但棋盘清空（只留两个生成器），方便摆局 */
function cleanGame(seed = 7) {
  const g = ShaadiGame.create(seed, T0);
  for (let i = 0; i < CELLS; i++) {
    const c = g.board.cells[i];
    if (c && c.k !== 'gen') g.board.cells[i] = null;
  }
  return g;
}

describe('物品目录', () => {
  it('链和级数与美术约定一致（共 64 帧）', () => {
    const tiers = Object.fromEntries(ALL_CHAINS.map((c) => [c, CHAINS[c].tiers]));
    expect(tiers).toEqual({
      phool: 8,
      mithai: 8,
      roshni: 7,
      kapda: 7,
      mehendi: 6,
      baaja: 7,
      gehna: 7,
      rasoi: 7,
      coin: 4,
      bolt: 3,
    });
    expect(ALL_CHAINS.reduce((s, c) => s + CHAINS[c].tiers, 0)).toBe(64);
    expect(GEN_CHAINS.map((c) => CHAINS[c].gen)).toEqual(GEN_CHAINS.map((c) => `gen_${c}`));
  });
  it('解锁顺序：开局两条，第 1 章中 roshni，之后每章一条', () => {
    expect(unlockedChains(1, 0)).toEqual(['phool', 'mithai']);
    expect(unlockedChains(1, 4)).toEqual(['phool', 'mithai', 'roshni']);
    expect(unlockedChains(1, 8)).toContain('kapda');
    expect(unlockedChains(1, 39)).not.toContain('rasoi');
    expect(unlockedChains(1, 40)).toHaveLength(8);
    expect(unlockedChains(2, 0)).toHaveLength(8);
  });
});

describe('棋盘：拖动', () => {
  it('拖到空格 = 移动', () => {
    const b = emptyBoard();
    b.cells[0] = item('phool', 1);
    const r = b.drag(0, 5);
    expect(r.ok && r.events).toEqual([{ t: 'move', from: 0, to: 5 }]);
    expect(b.at(0)).toBeNull();
    expect(b.at(5)).toEqual(item('phool', 1));
  });
  it('同链同级 = 合成到目标格，升一级', () => {
    const b = emptyBoard();
    b.cells[0] = item('phool', 2);
    b.cells[8] = item('phool', 2);
    const r = b.drag(0, 8);
    expect(r.ok && r.events[0]).toEqual({
      t: 'merge',
      from: 0,
      to: 8,
      chain: 'phool',
      tier: 3,
      unlocked: false,
    });
    expect(b.at(0)).toBeNull();
    expect(b.at(8)).toEqual(item('phool', 3));
  });
  it('不同物品 = 互换；物品和生成器也能互换', () => {
    const b = emptyBoard();
    b.cells[0] = item('phool', 2);
    b.cells[1] = item('mithai', 2);
    b.cells[2] = gen('phool');
    expect(b.drag(0, 1).ok).toBe(true);
    expect(b.at(0)).toEqual(item('mithai', 2));
    expect(b.at(1)).toEqual(item('phool', 2));
    const r = b.drag(2, 0);
    expect(r.ok && r.events).toEqual([{ t: 'swap', a: 2, b: 0 }]);
    expect(b.at(0)?.k).toBe('gen');
  });
  it('最高级不能再合（变成互换）', () => {
    const b = emptyBoard();
    b.cells[0] = item('bolt', 3);
    b.cells[1] = item('bolt', 3);
    expect(b.canMerge(0, 1)).toBe(false);
    const r = b.drag(0, 1);
    expect(r.ok && r.events[0]!.t).toBe('swap');
    expect(b.mergeTargets(0)).toEqual([]);
  });
  it('非法拖动不改棋盘', () => {
    const b = emptyBoard();
    b.cells[0] = wrap('phool', 1);
    b.cells[1] = item('phool', 1);
    b.cells[2] = lock('mithai', 2);
    const snap = JSON.stringify(b.cells);
    expect(b.drag(0, 5)).toEqual({ ok: false, reason: 'not_movable' });
    expect(b.drag(1, 0)).toEqual({ ok: false, reason: 'blocked' });
    expect(b.drag(1, 2)).toEqual({ ok: false, reason: 'blocked' });
    expect(b.drag(9, 10)).toEqual({ ok: false, reason: 'empty' });
    expect(b.drag(1, 1).ok).toBe(false);
    expect(b.drag(1, 99).ok).toBe(false);
    expect(JSON.stringify(b.cells)).toBe(snap);
  });
});

describe('棋盘：包装盒和锁格', () => {
  it('相邻正交格发生合成就拆开；斜角的不拆', () => {
    const b = emptyBoard();
    const mid = cellAt(4, 3);
    b.cells[mid] = item('phool', 1);
    b.cells[0] = item('phool', 1);
    b.cells[mid - 1] = wrap('mithai', 2);
    b.cells[mid + 7] = wrap('coin', 1);
    b.cells[mid - 8] = wrap('bolt', 1); // 斜角
    const r = b.drag(0, mid);
    expect(r.ok).toBe(true);
    const un = r.ok ? r.events.filter((e) => e.t === 'unwrap') : [];
    expect(un).toHaveLength(2);
    expect(b.at(mid - 1)).toEqual(item('mithai', 2));
    expect(b.at(mid + 7)).toEqual(item('coin', 1));
    expect(b.at(mid - 8)?.k).toBe('wrap');
  });
  it('移动和互换不会拆包装盒', () => {
    const b = emptyBoard();
    b.cells[0] = item('phool', 1);
    b.cells[2] = wrap('mithai', 1);
    b.drag(0, 1);
    expect(b.at(2)?.k).toBe('wrap');
  });
  it('锁格：拖同链同级的上去 = 解锁并合成；别的不行', () => {
    const b = emptyBoard();
    b.cells[10] = lock('phool', 2);
    b.cells[0] = item('phool', 2);
    b.cells[1] = item('phool', 3);
    expect(b.drag(1, 10).ok).toBe(false);
    expect(b.drag(10, 20).ok).toBe(false);
    expect(b.mergeTargets(0)).toEqual([10]);
    const r = b.drag(0, 10);
    expect(r.ok && r.events[0]).toMatchObject({ t: 'merge', to: 10, tier: 3, unlocked: true });
    expect(b.at(10)).toEqual(item('phool', 3));
  });
});

describe('棋盘：生成器', () => {
  it('在最近的空格出 1–3 级物品，次数用完进入冷却，到点充满', () => {
    const b = emptyBoard();
    const g = cellAt(4, 3);
    b.cells[g] = gen('phool', 1);
    const rng = makeRng(5);
    const max = genCharges(1);
    for (let i = 0; i < max; i++) {
      const r = b.tapGenerator(g, 1000, rng);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const sp = r.events.find((e) => e.t === 'spawn');
      expect(sp && sp.t === 'spawn' && sp.from).toBe(g);
      if (i === 0 && sp && sp.t === 'spawn') {
        // 第一件一定落在紧挨着的格子
        expect(Math.abs(sp.cell - g) === 1 || Math.abs(sp.cell - g) === 7).toBe(true);
      }
      if (i === max - 1) expect(r.events.some((e) => e.t === 'genEmpty')).toBe(true);
    }
    expect(b.tapGenerator(g, 1000, rng)).toEqual({ ok: false, reason: 'no_charges' });
    expect(b.tapGenerator(g, 1000 + GEN_COOLDOWN_MS - 1, rng).ok).toBe(false);
    expect(b.chargesAt(g, 1000 + GEN_COOLDOWN_MS - 1)).toBe(0);
    expect(b.tick(1000 + GEN_COOLDOWN_MS)).toEqual([
      { t: 'genReady', cell: g, charges: max, byClock: false },
    ]);
    expect(b.tapGenerator(g, 1000 + GEN_COOLDOWN_MS, rng).ok).toBe(true);
    for (const c of b.cells) {
      if (c?.k === 'item' && c.chain === 'phool') expect(c.tier).toBeLessThanOrEqual(3);
    }
  });
  it('棋盘满了点不了，次数不扣', () => {
    const b = emptyBoard();
    for (let i = 0; i < CELLS; i++) b.cells[i] = item('mithai', 8);
    b.cells[0] = gen('phool');
    expect(b.tapGenerator(0, 0, makeRng(1))).toEqual({ ok: false, reason: 'board_full' });
    expect((b.at(0) as GenCell).charges).toBe(genCharges(1));
  });
  it('高等级生成器平均掉得更好；偶尔掉金币 / 体力', () => {
    const avg = (level: number) => {
      const rng = makeRng(99);
      let sum = 0;
      let surprise = 0;
      const n = 4000;
      for (let i = 0; i < n; i++) {
        const b = emptyBoard();
        b.cells[0] = gen('phool', level);
        const r = b.tapGenerator(0, 0, rng);
        const sp = r.ok ? r.events.find((e) => e.t === 'spawn') : undefined;
        if (!sp || sp.t !== 'spawn') throw new Error('no spawn');
        if (sp.surprise) surprise++;
        else sum += itemValue(sp.tier);
      }
      return { value: sum / n, surprise: surprise / n };
    };
    const lo = avg(1);
    const hi = avg(5);
    expect(hi.value).toBeGreaterThan(lo.value * 1.3);
    expect(lo.surprise).toBeGreaterThan(0.02);
    expect(lo.surprise).toBeLessThan(0.09);
  });
});

describe('棋盘：卖、收、布袋、工具', () => {
  it('卖物品得金币；资源物品不能卖只能收', () => {
    const g = cleanGame();
    g.board.cells[0] = item('phool', 4);
    g.board.cells[1] = item('coin', 2);
    g.board.cells[2] = item('bolt', 1);
    const coins = g.coins;
    expect(g.sell(0).ok).toBe(true);
    expect(g.coins).toBeGreaterThan(coins);
    expect(g.sell(1)).toEqual({ ok: false, reason: 'not_sellable' });
    const c2 = g.coins;
    expect(g.collect(1).ok).toBe(true);
    expect(g.coins).toBe(c2 + 12);
    g.energy = ENERGY_MAX;
    expect(g.collect(2).ok).toBe(true);
    expect(g.energy).toBe(ENERGY_MAX + 5); // 可以超过上限
    expect(g.collect(0)).toEqual({ ok: false, reason: 'empty' });
  });
  it('布袋存取、容量、扩容', () => {
    const g = cleanGame();
    for (let i = 0; i < 5; i++) g.board.cells[i] = item('phool', i + 1);
    for (let i = 0; i < 4; i++) expect(g.bagPut(i).ok).toBe(true);
    expect(g.bagPut(4)).toEqual({ ok: false, reason: 'bag_full' });
    const gcell = g.board.generators()[0]!.cell;
    expect(g.bagPut(gcell)).toEqual({ ok: false, reason: 'not_item' });
    expect(g.buyBagSlot()).toEqual({ ok: false, reason: 'no_coins' });
    g.coins = 1000;
    const price = bagSlotPrice(4);
    expect(g.buyBagSlot().ok).toBe(true);
    expect(g.coins).toBe(1000 - price);
    expect(g.bagPut(4).ok).toBe(true);
    const r = g.bagTake(1, 0);
    expect(r.ok && r.events[0]).toMatchObject({ t: 'bagOut', cell: 0, chain: 'phool', tier: 2 });
    expect(g.board.bag.map((x) => x.tier)).toEqual([1, 3, 4, 5]);
    expect(g.bagTake(9).ok).toBe(false);
  });
  it('魔法棒 +1 级（满级不可用）', () => {
    const g = cleanGame();
    g.board.cells[0] = item('mehendi', 5);
    g.tools.wand = 2;
    expect(g.useWand(0).ok).toBe(true);
    expect(g.board.at(0)).toEqual(item('mehendi', 6));
    expect(g.useWand(0)).toEqual({ ok: false, reason: 'max_tier' });
    expect(g.tools.wand).toBe(1);
    g.tools.wand = 0;
    g.board.cells[1] = item('phool', 1);
    expect(g.useWand(1)).toEqual({ ok: false, reason: 'no_tool' });
  });
  it('剪刀拆成两件低一级（1 级不可用，要有空格）', () => {
    const g = cleanGame();
    g.tools.scissors = 3;
    g.board.cells[0] = item('phool', 3);
    g.board.cells[1] = item('phool', 1);
    expect(g.useScissors(1)).toEqual({ ok: false, reason: 'min_tier' });
    const r = g.useScissors(0);
    expect(r.ok && r.events[0]).toMatchObject({ t: 'split', cell: 0, tier: 2 });
    expect(g.board.cells.filter((c) => c?.k === 'item' && c.tier === 2)).toHaveLength(2);
    expect(g.tools.scissors).toBe(2);
    for (let i = 0; i < CELLS; i++) if (!g.board.cells[i]) g.board.cells[i] = item('mithai', 8);
    expect(g.useScissors(0)).toEqual({ ok: false, reason: 'board_full' });
    expect(g.tools.scissors).toBe(2);
  });
  it('闹钟让冷却中的生成器立刻充满；满的不能用', () => {
    const g = cleanGame();
    const cell = g.board.generators()[0]!.cell;
    g.tools.clock = 1;
    expect(g.useClock(cell, T0)).toEqual({ ok: false, reason: 'gen_full' });
    const max = genCharges(1);
    for (let i = 0; i < max; i++) expect(g.tapGenerator(cell, T0).ok).toBe(true);
    expect(g.tapGenerator(cell, T0 + 1000)).toEqual({ ok: false, reason: 'no_charges' });
    expect(g.genInfo(cell, T0 + 1000)).toMatchObject({ charges: 0, max });
    expect(g.genInfo(cell, T0 + 1000)!.readyIn).toBe(GEN_COOLDOWN_MS - 1000);
    expect(g.useClock(cell, T0 + 1000).ok).toBe(true);
    expect(g.tools.clock).toBe(0);
    expect(g.tapGenerator(cell, T0 + 1000).ok).toBe(true);
    expect(g.buyTool('clock')).toEqual({ ok: false, reason: 'no_coins' });
    g.coins = 500;
    expect(g.buyTool('scissors').ok).toBe(true);
  });
});

describe('体力和等级', () => {
  it('点生成器耗 1 体力，没体力点不了', () => {
    const g = cleanGame();
    const cell = g.board.generators()[0]!.cell;
    const r = g.tapGenerator(cell, T0);
    expect(r.ok).toBe(true);
    expect(g.energy).toBe(ENERGY_MAX - 1);
    g.energy = 0;
    expect(g.tapGenerator(cell, T0)).toEqual({ ok: false, reason: 'no_energy' });
  });
  it('每 2 分钟回 1，离线也算，到上限为止', () => {
    const s = { energy: 10, energyAt: T0 };
    expect(settleEnergy(s, T0 + ENERGY_REGEN_MS - 1)).toBe(0);
    expect(settleEnergy(s, T0 + ENERGY_REGEN_MS * 3 + 5000)).toBe(3);
    expect(s.energy).toBe(13);
    // 零头不丢
    expect(settleEnergy(s, T0 + ENERGY_REGEN_MS * 4)).toBe(1);
    expect(settleEnergy(s, T0 + ENERGY_REGEN_MS * 4000)).toBe(ENERGY_MAX - 14);
    expect(s.energy).toBe(ENERGY_MAX);
    // 超过上限的不动；时钟往回拨不出事
    s.energy = 250;
    expect(settleEnergy(s, T0 + ENERGY_REGEN_MS * 9000)).toBe(0);
    expect(s.energy).toBe(250);
    s.energy = 5;
    expect(settleEnergy(s, T0 - 1e9)).toBe(0);
    expect(s.energy).toBe(5);
  });
  it('存档离线 1 小时后读档回 30 点', () => {
    const g = ShaadiGame.create(3, T0);
    g.energy = 20;
    g.energyAt = T0;
    const { game, fresh } = ShaadiGame.load(
      JSON.parse(JSON.stringify(g.toSave())),
      T0 + 3600_000,
      1,
    );
    expect(fresh).toBe(false);
    expect(game.energy).toBe(50);
    expect(game.nextEnergyIn(T0 + 3600_000)).toBe(ENERGY_REGEN_MS);
  });
  it('经验曲线递增；升级回满体力并发礼包', () => {
    for (let l = 1; l < 80; l++) expect(xpNeed(l + 1)).toBeGreaterThanOrEqual(xpNeed(l));
    const g = cleanGame();
    g.energy = 3;
    g.xp = xpNeed(1) - 1;
    g.board.cells[0] = item('phool', 2);
    g.board.cells[1] = item('mithai', 2);
    g.board.cells[2] = item('phool', 3);
    const ev: GameEvent[] = [];
    for (let s = 0; s < ORDER_SLOTS; s++) {
      const r = g.deliver(s);
      expect(r.ok).toBe(true);
      if (r.ok) ev.push(...r.events);
    }
    expect(g.level).toBeGreaterThanOrEqual(2);
    expect(types(ev)).toContain('levelUp');
    expect(g.energy).toBeGreaterThanOrEqual(ENERGY_MAX);
  });
});

describe('订单', () => {
  const ctx = (over: Partial<OrderCtx> = {}): OrderCtx => ({
    level: 1,
    season: 1,
    chains: ['phool', 'mithai'],
    genLevel: { phool: 1, mithai: 1 },
    active: [null, null, null],
    ...over,
  });
  it('只要已解锁的链，级数在上限内、总价值在预算内，奖励跟价值挂钩', () => {
    const rng = makeRng(11);
    for (let level = 1; level <= 40; level += 3) {
      for (let season = 1; season <= 3; season++) {
        const chains = GEN_CHAINS.slice(0, Math.min(8, 2 + Math.floor(level / 3)));
        const genLevel = Object.fromEntries(chains.map((c, i) => [c, 1 + (i % 5)]));
        const c = ctx({ level, season, chains, genLevel });
        for (let i = 0; i < 60; i++) {
          const o = makeOrder(i + 1, c, rng);
          expect(o.needs.length).toBeGreaterThanOrEqual(1);
          expect(o.needs.length).toBeLessThanOrEqual(3);
          expect(PERSONS).toContain(o.person);
          for (const n of o.needs) {
            expect(chains).toContain(n.chain);
            expect(n.tier).toBeGreaterThanOrEqual(1);
            expect(n.tier).toBeLessThanOrEqual(tierCap(c, n.chain));
            expect(n.tier).toBeLessThanOrEqual(maxTier(n.chain));
          }
          expect(new Set(o.needs.map((n) => n.chain)).size).toBe(o.needs.length);
          const v = orderValue(o.needs);
          // 降到最低级还超预算的情况不存在（最低 2 级 × 3 件 = 6）
          expect(v).toBeLessThanOrEqual(Math.max(orderBudget(level, season), 6));
          expect(o.reward.stars).toBeGreaterThanOrEqual(v);
          expect(o.reward.stars).toBeLessThanOrEqual(Math.ceil(v * 1.25));
          expect(o.reward.coins).toBeGreaterThan(0);
          expect(o.reward.xp).toBeGreaterThan(0);
        }
      }
    }
  });
  it('同一条链不霸屏：别的订单在要的链明显少出', () => {
    const rng = makeRng(3);
    const busy = makeOrder(1, ctx({ level: 10, chains: ['phool'], genLevel: { phool: 1 } }), rng);
    const c = ctx({
      level: 10,
      chains: ['phool', 'mithai', 'roshni'],
      genLevel: {},
      active: [busy, busy, null],
    });
    let phool = 0;
    let total = 0;
    for (let i = 0; i < 500; i++) {
      for (const n of makeOrder(i, c, rng).needs) {
        total++;
        if (n.chain === 'phool') phool++;
      }
    }
    expect(phool / total).toBeLessThan(0.25);
  });
  it('交付：拿走物品、发奖励、上新订单；没凑齐不能交', () => {
    const g = cleanGame();
    expect(g.orders).toHaveLength(3);
    expect(g.canDeliver(0)).toBe(false);
    expect(g.deliver(0)).toEqual({ ok: false, reason: 'not_ready' });
    expect(g.orderStatus(0)!.missing).toEqual([{ chain: 'phool', tier: 2 }]);
    g.board.cells[5] = item('phool', 2);
    expect(g.neededCells().get(5)).toBe(0);
    expect(g.isWanted('phool', 2)).toBe(true);
    const old = g.orders[0]!;
    const before = { coins: g.coins, stars: g.stars };
    const r = g.deliver(0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(types(r.events)).toEqual(
      expect.arrayContaining(['take', 'orderDone', 'stars', 'orderNew']),
    );
    expect(g.board.at(5)).toBeNull();
    expect(g.stars).toBe(before.stars + old.reward.stars);
    expect(g.coins).toBe(before.coins + old.reward.coins);
    expect(g.orders[0]!.id).not.toBe(old.id);
    expect(g.progress().score).toBe(g.starsTotal);
  });
  it('锁格和包装盒里的不算数', () => {
    const g = cleanGame();
    g.board.cells[5] = lock('phool', 2);
    g.board.cells[6] = wrap('phool', 2);
    expect(g.canDeliver(0)).toBe(false);
  });
  it('订单一定做得出来：机器人能一直交下去', () => {
    const g = ShaadiGame.create(42, T0);
    let now = T0;
    for (let i = 0; i < 6000 && g.stats.delivered < 40; i++) {
      g.energy = 100; // 不考体力，只考“做得出来”
      const s = botStep(g, now);
      if (s.kind === 'wait') now = s.until;
      else now += 500;
      expect(g.isStuck()).toBe(false);
    }
    expect(g.stats.delivered).toBeGreaterThanOrEqual(40);
  });
  it('换订单：10 分钟免费一次；Sun 的不占免费次数', () => {
    const g = cleanGame();
    const first = g.orders[1]!;
    expect(g.freeRerollIn(T0)).toBe(0);
    const r = g.rerollOrder(1, T0);
    expect(r.ok && r.events[0]).toMatchObject({ t: 'orderNew', slot: 1, rerolled: true });
    expect(g.orders[1]!.id).not.toBe(first.id);
    expect(g.rerollOrder(1, T0 + 60_000)).toEqual({ ok: false, reason: 'not_ready' });
    expect(g.freeRerollIn(T0 + 60_000)).toBe(REROLL_FREE_MS - 60_000);
    const second = g.orders[2]!;
    expect(g.applySun('reroll', { slot: 2 }).ok).toBe(true);
    expect(g.orders[2]!.id).not.toBe(second.id);
    expect(g.rerollOrder(0, T0 + REROLL_FREE_MS).ok).toBe(true);
  });
});

describe('剧情与装修', () => {
  it('7 章 × 8 件，星价逐步上涨，id 和文本 key 按约定', () => {
    const s = newStory();
    expect(currentTask(s)).toMatchObject({ id: 'c1_1', textKey: 'story.c1_1', style: 0 });
    for (let ch = 1; ch <= CHAPTER_COUNT; ch++) {
      for (let p = 2; p <= 8; p++) {
        expect(taskCost(1, ch, p)).toBeGreaterThan(taskCost(1, ch, p - 1));
      }
      let sum = 0;
      for (let p = 1; p <= 8; p++) sum += taskCost(1, ch, p);
      expect(Math.abs(sum - chapterStars(1, ch))).toBeLessThan(chapterStars(1, ch) * 0.03);
    }
    expect(chapterStars(2, 1)).toBeGreaterThan(chapterStars(1, 7));
    expect(chapterStars(3, 1)).toBeGreaterThan(chapterStars(2, 1));
    expect(chapterStars(99, 7)).toBe(chapterStars(50, 7)); // 封顶
  });
  it('星星不够不能装修；够了扣星星并前进', () => {
    const g = cleanGame();
    expect(g.canDecorate()).toBe(false);
    expect(g.decorate(1)).toEqual({ ok: false, reason: 'no_stars' });
    const cost = g.currentTask().cost;
    g.stars = cost + 3;
    const r = g.decorate(2);
    expect(r.ok && r.events.find((e) => e.t === 'decor')).toMatchObject({
      t: 'decor',
      free: false,
      task: { id: 'c1_1', style: 2 },
    });
    expect(g.stars).toBe(3);
    expect(g.currentTask().id).toBe('c1_2');
    expect(g.story.styles.c1_1).toBe(2);
    // 风格随时可换，没摆的不能换
    expect(g.setStyle('c1_1', 0).ok).toBe(true);
    expect(g.story.styles.c1_1).toBe(0);
    expect(g.setStyle('c1_2', 1).ok).toBe(false);
    expect(g.setStyle('c1_1', 3).ok).toBe(false);
    expect(g.setStyle('zzz', 1).ok).toBe(false);
  });
  it('章节解锁：第 1 章中给 roshni，之后每章一个生成器，章末生成器升级 + 奖励', () => {
    const g = cleanGame();
    const seen: string[] = [];
    const chapterEnds: number[] = [];
    for (let i = 0; i < 56; i++) {
      const r = g.applySun('skip_level', { style: i % 3 });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      for (const e of r.events) {
        if (e.t === 'unlock') seen.push(`${i + 1}:${e.chain}`);
        if (e.t === 'chapterDone') chapterEnds.push(e.chapter);
        if (e.t === 'decor') expect(e.free).toBe(true);
      }
      if (i === 7) {
        expect(g.story.chapter).toBe(2);
        expect(g.genLevels().phool).toBe(2);
        expect(g.genLevels().kapda).toBe(1);
        expect(g.tools.scissors).toBeGreaterThan(1);
      }
    }
    expect(seen).toEqual(['4:roshni', '8:kapda', '16:mehendi', '24:baaja', '32:gehna', '40:rasoi']);
    expect(chapterEnds).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(
      g.board
        .generators()
        .map((x) => x.gen.chain)
        .sort(),
    ).toEqual(GEN_CHAINS.slice().sort());
    expect(g.stars).toBe(0); // skip 不花星
  });
  it('7 章做完进入第二季：id 循环、season +1、星价和订单级数上调，可以无限玩', () => {
    const s = newStory();
    for (let i = 0; i < 56; i++) completeTask(s, 0);
    expect(s).toMatchObject({ season: 2, chapter: 1, task: 0, chaptersDone: 7 });
    expect(chapterNumber(s)).toBe(8);
    expect(currentTask(s)).toMatchObject({ id: 'c1_1', textKey: 'story.s2.c1_1' });
    expect(currentTask(s).cost).toBeGreaterThan(taskCost(1, 1, 1));
    for (let i = 0; i < 56 * 30; i++) completeTask(s, 1);
    expect(s.season).toBe(32);
    expect(Number.isFinite(currentTask(s).cost)).toBe(true);
    const c1 = { level: 10, season: 1, genLevel: {} };
    expect(tierCap({ ...c1, season: 2 }, 'phool')).toBe(tierCap(c1, 'phool') + 1);
    const g = cleanGame();
    for (let i = 0; i < 56; i++) g.applySun('skip_level');
    expect(g.progress().level).toBe(8);
  });
  it('棋盘满时解锁的生成器进礼物箱，腾出格子后能领', () => {
    const g = cleanGame();
    for (let i = 0; i < CELLS; i++) if (!g.board.cells[i]) g.board.cells[i] = item('phool', 8);
    for (let i = 0; i < 4; i++) g.applySun('skip_level');
    expect(g.inbox).toHaveLength(1);
    expect(g.inbox[0]).toMatchObject({ k: 'gen', chain: 'roshni' });
    expect(g.chains()).toContain('roshni');
    expect(g.claimInbox()).toEqual({ ok: false, reason: 'board_full' });
    g.sell(0);
    const r = g.claimInbox();
    expect(r.ok && r.events[0]).toMatchObject({
      t: 'spawn',
      cell: 0,
      kind: 'gen',
      chain: 'roshni',
    });
    expect(g.inbox).toHaveLength(0);
  });
});

describe('每日', () => {
  it('登录礼物 7 天循环，一天只能领一次', () => {
    const g = cleanGame();
    expect(g.dailyStatus('2026-01-01')).toEqual({ canClaim: true, index: 0 });
    g.energy = 0;
    expect(g.claimDaily('2026-01-01').ok).toBe(true);
    expect(g.energy).toBe(DAILY_GIFTS[0]!.energy);
    expect(g.claimDaily('2026-01-01')).toEqual({ ok: false, reason: 'claimed' });
    expect(g.claimDaily('bad').ok).toBe(false);
    for (let d = 2; d <= 8; d++) expect(g.claimDaily(`2026-01-0${d}`).ok).toBe(true);
    expect(g.dailyStatus('2026-01-09').index).toBe(1);
  });
  it('每日 3 个小任务按日期确定，进度、领奖、全清奖励', () => {
    const a = dailyQuests('2026-03-05');
    expect(a).toEqual(dailyQuests('2026-03-05'));
    expect(a).toHaveLength(3);
    expect(new Set(a.map((q) => q.kind)).size).toBe(3);
    const kinds = new Set<string>();
    for (let d = 1; d <= 28; d++) {
      for (const q of dailyQuests(`2026-02-${String(d).padStart(2, '0')}`)) kinds.add(q.kind);
    }
    expect(kinds.size).toBe(6);

    const g = cleanGame();
    expect(g.questList()).toEqual([]);
    expect(g.syncDay('2026-03-05')).toBe(true);
    expect(g.syncDay('2026-03-05')).toBe(false);
    expect(g.claimQuest(0)).toEqual({ ok: false, reason: 'not_ready' });
    // 直接把进度推满
    g.questList().forEach((q, i) => (g.quests.progress[i] = q.target));
    expect(g.canClaimQuestBonus()).toBe(false);
    for (let i = 0; i < 3; i++) expect(g.claimQuest(i).ok).toBe(true);
    expect(g.claimQuest(0)).toEqual({ ok: false, reason: 'claimed' });
    expect(g.claimQuestBonus().ok).toBe(true);
    expect(g.claimQuestBonus().ok).toBe(false);
    expect(g.syncDay('2026-03-06')).toBe(true);
    expect(g.questList().every((q) => q.progress === 0 && !q.claimed)).toBe(true);
  });
  it('操作会推进对应的小任务', () => {
    const g = cleanGame();
    // 找一天有 merge 任务的
    let day = '';
    for (let d = 1; d <= 28 && !day; d++) {
      const s = `2026-02-${String(d).padStart(2, '0')}`;
      if (dailyQuests(s).some((q) => q.kind === 'merge')) day = s;
    }
    g.syncDay(day);
    g.board.cells[0] = item('phool', 1);
    g.board.cells[1] = item('phool', 1);
    const r = g.drag(0, 1);
    expect(r.ok && types(r.events)).toContain('quest');
    expect(g.questList().find((q) => q.kind === 'merge')!.progress).toBe(1);
  });
});

describe('Sun 道具入口', () => {
  it('extra_moves +100 体力可超上限到 999；hint = 魔法棒 +1', () => {
    const g = cleanGame();
    g.energy = 40;
    expect(g.applySun('extra_moves').ok).toBe(true);
    expect(g.energy).toBe(140);
    g.energy = 950;
    g.applySun('extra_moves');
    expect(g.energy).toBe(ENERGY_HARD_CAP);
    expect(g.canApplySun('extra_moves')).toBe(false);
    expect(g.applySun('extra_moves').ok).toBe(false);
    const w = g.tools.wand;
    expect(g.applySun('hint').ok).toBe(true);
    expect(g.tools.wand).toBe(w + 1);
    expect(g.canApplySun('reroll')).toBe(false);
    expect(g.canApplySun('reroll', { slot: 7 })).toBe(false);
    expect(g.canApplySun('reroll', { slot: 0 })).toBe(true);
  });
});

describe('存档', () => {
  /** 玩一阵子，状态丰富一点 */
  function played() {
    const g = ShaadiGame.create(2024, T0);
    g.syncDay('2026-01-01');
    g.claimDaily('2026-01-01');
    let now = T0;
    for (let i = 0; i < 1500; i++) {
      if (g.energy < 1) g.applySun('extra_moves');
      const s = botStep(g, now);
      now = s.kind === 'wait' ? s.until : now + 500;
    }
    g.board.cells.forEach((c, i) => c?.k === 'item' && g.board.bag.length < 2 && g.bagPut(i));
    g.flags.tutorial = 3;
    return { g, now };
  }
  it('往返：存了再读，状态一样，之后的随机也一样', () => {
    const { g, now } = played();
    expect(g.story.chapter).toBeGreaterThan(1);
    const save = g.toSave();
    expect(save.v).toBe(SAVE_VERSION);
    const json = JSON.parse(JSON.stringify(save));
    const { game: h, fresh } = ShaadiGame.load(json, now, 1);
    expect(fresh).toBe(false);
    g.tick(now);
    expect(h.toSave()).toEqual(g.toSave());
    // 接着玩同样的步骤，结果一样
    let t = now;
    for (let i = 0; i < 300; i++) {
      const a = botStep(g, t);
      const b = botStep(h, t);
      expect(b).toEqual(a);
      t = a.kind === 'wait' ? a.until : t + 500;
    }
    expect(h.toSave()).toEqual(g.toSave());
  });
  it('坏档回到新开局', () => {
    const { g, now } = played();
    const good = () => JSON.parse(JSON.stringify(g.toSave())) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const bad: unknown[] = [
      null,
      undefined,
      'x',
      42,
      [],
      {},
      { v: 999 },
      { ...good(), v: 0 },
      { ...good(), coins: -5 },
      { ...good(), coins: 'lots' },
      { ...good(), energy: NaN },
      { ...good(), level: 0 },
      { ...good(), orders: [] },
      { ...good(), story: { season: 1, chapter: 9, task: 0 } },
      { ...good(), tools: null },
      (() => {
        const s = good();
        s.board.cells.pop();
        return s;
      })(),
      (() => {
        const s = good();
        s.board.cells[0] = { k: 'item', chain: 'pizza', tier: 1 };
        return s;
      })(),
      (() => {
        const s = good();
        s.board.cells[0] = { k: 'item', chain: 'bolt', tier: 9 };
        return s;
      })(),
      (() => {
        const s = good();
        s.board.cells[0] = { k: 'gen', chain: 'constructor', level: 1, charges: 1, readyAt: 0 };
        return s;
      })(),
      (() => {
        const s = good();
        s.orders[0] = { id: 1, person: 'nobody', needs: [{ chain: 'phool', tier: 2 }] };
        return s;
      })(),
    ];
    for (const raw of bad) {
      const { game, fresh } = ShaadiGame.load(raw, now, 77);
      expect(fresh).toBe(true);
      expect(game.level).toBe(1);
      expect(game.story).toMatchObject({ season: 1, chapter: 1, task: 0 });
      expect(game.orders.filter(Boolean)).toHaveLength(3);
      expect(game.board.generators()).toHaveLength(2);
    }
    // 好档对照
    expect(ShaadiGame.load(good(), now, 77).fresh).toBe(false);
  });
  it('小毛病自动修：丢了的生成器补进礼物箱，订单奖励按要求重算', () => {
    const g = ShaadiGame.create(5, T0);
    const s = JSON.parse(JSON.stringify(g.toSave()));
    const cell = g.board.generators()[0]!.cell;
    s.board.cells[cell] = null;
    s.orders[0].reward = { coins: 1e9, stars: 1e9, xp: 1e9 };
    const { game, fresh } = ShaadiGame.load(s, T0, 1);
    expect(fresh).toBe(false);
    expect(game.inbox).toHaveLength(1);
    expect(game.inbox[0]!.k).toBe('gen');
    expect(game.orders[0]!.reward.stars).toBeLessThan(100);
  });
});

describe('新开局', () => {
  it('同种子同棋盘；有空地、两个生成器、三张教学订单', () => {
    const a = ShaadiGame.create(9, T0);
    const b = ShaadiGame.create(9, T0);
    expect(a.toSave()).toEqual(b.toSave());
    expect(ShaadiGame.create(10, T0).toSave().board).not.toEqual(a.toSave().board);
    expect(a.board.emptyCount()).toBe(27);
    expect(a.board.generators().map((x) => x.gen.chain)).toEqual(['phool', 'mithai']);
    expect(a.orders.map((o) => o!.needs)).toEqual([
      [{ chain: 'phool', tier: 2 }],
      [{ chain: 'mithai', tier: 2 }],
      [{ chain: 'phool', tier: 3 }],
    ]);
    expect(a.hintPair()).toBeNull();
    expect(a.isStuck()).toBe(false);
  });
});

describe('好友对战（race）', () => {
  it('同种子同棋盘同订单序列；不同种子不同', () => {
    const a = new RaceGame(123);
    const b = new RaceGame(123);
    expect(a.board.cells).toEqual(b.board.cells);
    expect(a.orders).toEqual(b.orders);
    expect(a.board.generators().map((x) => x.gen.chain)).toEqual(RACE_CHAINS);
    expect(new RaceGame(124).board.cells).not.toEqual(a.board.cells);
    for (let i = 0; i < 200; i++) {
      const o = raceOrder(123, i);
      expect(o).toEqual(raceOrder(123, i));
      for (const n of o.needs) {
        expect(RACE_CHAINS).toContain(n.chain);
        expect(n.tier).toBeGreaterThanOrEqual(1);
        expect(n.tier).toBeLessThanOrEqual(6);
      }
    }
  });
  it('同种子同步骤同分（重放一致），机器人能一直得分', () => {
    for (const seed of [1, 2, 99, 0xdeadbeef]) {
      const g = new RaceGame(seed);
      const moves: number[][] = [];
      for (let i = 0; i < RACE_MAX_MOVES; i++) {
        const m = raceBotMove(g);
        if (!m) break;
        expect(g.apply(m)).toBe(true);
        moves.push(m);
      }
      expect(g.step).toBe(moves.length);
      expect(g.score).toBeGreaterThan(500);
      expect(g.delivered).toBeGreaterThan(8);
      const h = replayRace(seed, moves);
      expect(h.score).toBe(g.score);
      expect(h.board.cells).toEqual(g.board.cells);
      expect(h.orders).toEqual(g.orders);
      // 重放一半再接着走，也一样
      const half = replayRace(seed, moves.slice(0, moves.length >> 1));
      for (const m of moves.slice(moves.length >> 1)) expect(half.apply(m)).toBe(true);
      expect(half.score).toBe(g.score);
    }
  });
  it('非法步骤返回 false 且棋盘不变', () => {
    const g = new RaceGame(5);
    const snap = JSON.stringify([g.board.cells, g.orders, g.step, g.score]);
    const genCell = g.board.generators()[0]!.cell;
    const bad: unknown[] = [
      [],
      [0],
      [0, 1],
      [0, -1, 2],
      [0, 0, 63],
      [0, 1.5, 2],
      [1, 0], // 不是生成器
      [1, genCell, 0],
      [2, 0], // 订单没凑齐
      [2, 3],
      [3, genCell], // 生成器不能卖
      [3, 1], // 空格
      [9, 0],
      [1, 'x'],
      'nope',
      [1, genCell, 2, 3],
    ];
    for (const m of bad) expect(g.apply(m as number[])).toBe(false);
    expect(JSON.stringify([g.board.cells, g.orders, g.step, g.score])).toBe(snap);
    expect(g.apply([RACE_MOVE.TAP, genCell])).toBe(true);
    expect(g.step).toBe(1);
  });
  it('生成器按步数冷却', () => {
    const g = new RaceGame(8);
    const genCell = g.board.generators()[0]!.cell;
    for (let i = 0; i < RACE_CHARGES; i++) expect(g.apply([RACE_MOVE.TAP, genCell])).toBe(true);
    expect(g.apply([RACE_MOVE.TAP, genCell])).toBe(false);
    expect(g.genInfo(genCell)).toEqual({ charges: 0, stepsLeft: RACE_COOLDOWN_STEPS });
    // 用别的操作走够步数
    const other = g.board.generators()[1]!.cell;
    let passed = 0;
    while (passed < RACE_COOLDOWN_STEPS - 1) {
      const item1 = g.board.cells.findIndex((c) => c?.k === 'item');
      const ok =
        g.apply([RACE_MOVE.TAP, other]) ||
        g.apply([RACE_MOVE.DRAG, item1, g.board.cells.indexOf(null)]);
      expect(ok).toBe(true);
      passed++;
      if (passed < RACE_COOLDOWN_STEPS) expect(g.genInfo(genCell)!.charges).toBe(0);
    }
    expect(
      g.apply([
        RACE_MOVE.DRAG,
        g.board.cells.findIndex((c) => c?.k === 'item'),
        g.board.cells.indexOf(null),
      ]),
    ).toBe(true);
    expect(g.genInfo(genCell)).toEqual({ charges: RACE_CHARGES, stepsLeft: 0 });
    expect(g.apply([RACE_MOVE.TAP, genCell])).toBe(true);
  });
  it('步数用完就结束', () => {
    const g = new RaceGame(3);
    const a = g.board.generators()[0]!.cell;
    const empty = g.board.cells.indexOf(null);
    let at = a;
    for (let i = 0; i < RACE_MAX_MOVES; i++) {
      const to = at === a ? empty : a;
      expect(g.apply([RACE_MOVE.DRAG, at, to])).toBe(true);
      at = to;
    }
    expect(g.over).toBe(true);
    expect(g.apply([RACE_MOVE.DRAG, at, at === a ? empty : a])).toBe(false);
  });
});

describe('长线', () => {
  it('机器人不付费能打通第一季，全程不卡死', () => {
    const g = ShaadiGame.create(31337, T0);
    let now = T0;
    let guard = 0;
    while (g.story.season === 1 && guard++ < 400000) {
      const s = botStep(g, now);
      expect(g.isStuck()).toBe(false);
      if (s.kind === 'wait') now = Math.max(now + 1000, s.until);
      else if (s.kind === 'idle')
        now += 8 * 3600_000; // 体力花完，下次再来
      else now += 600;
      g.tick(now);
    }
    expect(g.story.season).toBe(2);
    expect(g.board.generators()).toHaveLength(8);
    expect(g.level).toBeGreaterThan(10);
  });
});
