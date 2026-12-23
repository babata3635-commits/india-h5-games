import { describe, expect, it } from 'vitest';
import { Bot, botEndless, botRun, botStage } from '../src/logic/bot';
import {
  GRASS,
  HILL,
  RIVER,
  TREE,
  checkMap,
  doorOf,
  floodZone,
  generateMap,
  inRect,
  isLand,
  rectAt,
  type GameMap,
  type Plot,
} from '../src/logic/map';
import {
  DAY_SECS,
  ENDLESS_FROM,
  MAX_STAGE,
  endlessParams,
  raceParams,
  stageParams,
  stageSeed,
  starsFor,
  type StageParams,
} from '../src/logic/stage';
import { DEMAND_CAP, HOME, SPEED, World, type GameEvent } from '../src/logic/world';

/**
 * 手画一张小图。字符：. 草 T 树 ^ 山坡 o 石头 ~ 河；
 * 小写 a–e = 人家（颜色 0–4），大写 A–E = 目的地；门的朝向写在 doors 里（默认朝下）。
 */
function make(
  rows: string[],
  over: Partial<StageParams> = {},
  doors: Record<string, number> = {},
): World {
  const h = rows.length;
  const w = rows[0]!.length;
  const terrain: number[] = [];
  const plots: Plot[] = [];
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const cell = y * w + x;
      terrain.push(
        ch === 'T' ? TREE : ch === '^' ? HILL : ch === 'o' ? 3 : ch === '~' ? RIVER : GRASS,
      );
      if (/[a-e]/.test(ch)) {
        plots.push({
          kind: 'house',
          color: ch.charCodeAt(0) - 97,
          cell,
          dir: doors[ch] ?? 2,
          day: 1,
        });
      } else if (/[A-E]/.test(ch)) {
        plots.push({
          kind: 'site',
          color: ch.charCodeAt(0) - 65,
          cell,
          dir: doors[ch] ?? 2,
          day: 1,
        });
      }
    });
  });
  const map: GameMap = {
    w,
    h,
    terrain,
    plots,
    phases: [{ day: 1, rect: { x0: 0, y0: 0, x1: w - 1, y1: h - 1 } }],
    bridgeGrants: [],
    flood: floodZone(w, h, terrain),
  };
  const params: StageParams = {
    ...stageParams(1),
    goal: { kind: 'endless' },
    palette: [0, 1],
    w,
    h,
    startW: w,
    startH: h,
    expandDays: [],
    river: terrain.includes(RIVER),
    monsoonFirst: 0,
    melaFirst: 0,
    startBricks: 50,
    dailyBricks: 10,
    rate0: 0.0001,
    rateGrow: 0,
    countdown: 5,
    plan: [],
    ...over,
  };
  return World.create(params, 7, { map });
}
const at = (w: World, x: number, y: number) => y * w.w + x;
function run(w: World, seconds: number): GameEvent[] {
  const out: GameEvent[] = [];
  for (let t = 0; t < seconds * 60; t++) out.push(...w.step(1 / 60));
  return out;
}
function line(w: World, x0: number, x1: number, y: number) {
  for (let x = x0; x <= x1; x++) expect(w.addRoad(at(w, x, y))).toEqual({ ok: true });
}

describe('roads and pathfinding', () => {
  it('builds roads with bricks and refuses bad cells with a reason', () => {
    const w = make(['a.T~.', '.....', '.....'], { startBricks: 2 });
    expect(w.addRoad(at(w, 0, 0))).toEqual({ ok: false, reason: 'building' });
    expect(w.addRoad(at(w, 2, 0))).toEqual({ ok: false, reason: 'terrain' });
    expect(w.addRoad(at(w, 3, 0))).toEqual({ ok: false, reason: 'terrain' });
    expect(w.addRoad(99)).toEqual({ ok: false, reason: 'bounds' });
    expect(w.addRoad(at(w, 1, 1))).toEqual({ ok: true });
    expect(w.addRoad(at(w, 1, 1))).toEqual({ ok: false, reason: 'exists' });
    expect(w.addRoad(at(w, 2, 1))).toEqual({ ok: true });
    expect(w.addRoad(at(w, 3, 1))).toEqual({ ok: false, reason: 'noBricks' });
    expect(w.inv.bricks).toBe(0);
  });

  it('finds the shortest route and allows diagonals', () => {
    const w = make(['.....', '.....', '.....']);
    line(w, 0, 4, 0);
    const r = w.route(at(w, 0, 0), at(w, 4, 0))!;
    expect(r.cells).toEqual([0, 1, 2, 3, 4]);
    expect(r.time).toBeCloseTo(4);
    w.addRoad(at(w, 1, 1));
    w.addRoad(at(w, 2, 2));
    expect(w.route(at(w, 0, 0), at(w, 2, 2))!.time).toBeCloseTo(2 * Math.SQRT2);
  });

  it('does not cut a diagonal between two obstacles', () => {
    const w = make(['.T', 'T.']);
    w.addRoad(0);
    w.addRoad(3);
    expect(w.route(0, 3)).toBeNull();
    const open = make(['.T', '..']);
    open.addRoad(0);
    open.addRoad(3);
    expect(open.route(0, 3)).not.toBeNull();
  });

  it('weights: stone is faster, hills are slower, the route picks the quicker way', () => {
    // 上面一条直路要翻山坡，下面绕一格但是平地
    const w = make(['.^^^.', '.....'], { startBricks: 99 });
    line(w, 0, 4, 0);
    const hill = w.route(0, 4)!.time;
    expect(hill).toBeCloseTo(0.5 * (1 + 1 / 0.6) * 2 + 2 / 0.6);
    line(w, 1, 3, 1);
    const flat = w.route(0, 4)!;
    expect(flat.time).toBeLessThan(hill);
    expect(flat.cells).toEqual([0, 6, 7, 8, 4]);
    // 把山坡路铺成石板以后，直路又更快了
    w.inv.stones = 3;
    for (let x = 1; x <= 3; x++) expect(w.upgradeRoad(at(w, x, 0)).ok).toBe(true);
    expect(w.upgradeRoad(at(w, 1, 0))).toEqual({ ok: false, reason: 'exists' });
    expect(w.upgradeRoad(at(w, 0, 0))).toEqual({ ok: false, reason: 'noItem' });
    expect(w.speedAt(at(w, 2, 0))).toBe(SPEED.stone);
    expect(w.route(0, 4)!.cells).toEqual([0, 1, 2, 3, 4]);
  });

  it('bridges: straight over 1–3 river cells only, and they carry the route', () => {
    const w = make(['..~..', '..~..', '.~~~.', '~~~~~'.slice(0, 5)]);
    w.inv.bridges = 2;
    line(w, 0, 1, 0);
    line(w, 3, 4, 0);
    expect(w.route(at(w, 0, 0), at(w, 4, 0))).toBeNull();
    expect(w.addBridge(at(w, 1, 0), at(w, 3, 1))).toEqual({ ok: false, reason: 'shape' });
    expect(w.addBridge(at(w, 0, 0), at(w, 1, 0))).toEqual({ ok: false, reason: 'shape' });
    expect(w.addBridge(at(w, 1, 0), at(w, 3, 0))).toEqual({ ok: true });
    expect(w.inv.bridges).toBe(1);
    expect(w.roadAt(at(w, 2, 0))).toBe(3);
    expect(w.route(at(w, 0, 0), at(w, 4, 0))!.cells).toEqual([0, 1, 2, 3, 4]);
    // 三格宽能架，四格不行
    expect(w.addBridge(at(w, 0, 2), at(w, 4, 2))).toEqual({ ok: true });
    expect(w.s.bridges[1]!.cells).toHaveLength(3);
    expect(w.addBridge(at(w, 0, 2), at(w, 4, 2))).toEqual({ ok: false, reason: 'shape' });
    // 桥不能从侧面上：(2,1) 是河，(1,1) 的路不会和桥格 (2,0) 斜着连上
    w.addRoad(at(w, 1, 1));
    w.erase(at(w, 1, 0));
    expect(w.route(at(w, 1, 1), at(w, 4, 0))).toBeNull();
    // 拆桥：点任意一格，整座退回
    expect(w.erase(at(w, 2, 0))).toEqual({ ok: true });
    expect(w.inv.bridges).toBe(1);
    expect(w.roadAt(at(w, 2, 0))).toBe(0);
  });

  it('a 4-wide river cannot be bridged', () => {
    const w = make(['.~~~~.']);
    w.inv.bridges = 1;
    expect(w.addBridge(0, 5)).toEqual({ ok: false, reason: 'shape' });
  });

  it('ox cart lane makes its stretch the fastest; too long is refused', () => {
    const w = make(['...............', '...............'], { startBricks: 99 });
    line(w, 0, 14, 0);
    w.inv.carts = 1;
    expect(w.addCart(0, 14)).toEqual({ ok: false, reason: 'tooLong' });
    const before = w.route(0, 11)!.time;
    expect(w.addCart(0, 11)).toEqual({ ok: true });
    expect(w.cartLane(0)).toHaveLength(12);
    expect(w.route(0, 11)!.time).toBeCloseTo(before / SPEED.cart);
    run(w, 1);
    expect(w.cartView(0)!.x).toBeGreaterThan(1);
    const id = w.s.carts[0]!.id;
    expect(w.removeCart(id)).toEqual({ ok: true });
    expect(w.inv.carts).toBe(1);
    expect(w.route(0, 11)!.time).toBeCloseTo(before);
  });
});

describe('erase, refund, undo', () => {
  it('erasing refunds everything in full', () => {
    const w = make(['.....', '.....']);
    w.inv.stones = 1;
    w.inv.chaupals = 1;
    line(w, 0, 2, 0);
    w.upgradeRoad(1);
    w.addChaupal(1);
    expect(w.inv).toMatchObject({ bricks: 47, stones: 0, chaupals: 0 });
    expect(w.erase(1)).toEqual({ ok: true });
    expect(w.inv).toMatchObject({ bricks: 48, stones: 1, chaupals: 1 });
    expect(w.s.chaupals).toEqual([]);
    expect(w.erase(1)).toEqual({ ok: false, reason: 'nothing' });
    expect(w.route(0, 2)).toBeNull();
  });

  it('undo reverts the last action; a stroke undoes as one', () => {
    const w = make(['.....', '.....']);
    w.beginStroke();
    line(w, 0, 3, 0);
    w.endStroke();
    w.addRoad(at(w, 0, 1));
    expect(w.inv.bricks).toBe(45);
    expect(w.undo()).toBe(true);
    expect(w.roadAt(at(w, 0, 1))).toBe(0);
    expect(w.inv.bricks).toBe(46);
    // 撤销一次擦除：路回来
    w.erase(2);
    expect(w.route(0, 3)).toBeNull();
    expect(w.undo()).toBe(true);
    expect(w.route(0, 3)).not.toBeNull();
    expect(w.inv.bricks).toBe(46);
    // 撤销整笔
    expect(w.undo()).toBe(true);
    expect(w.inv.bricks).toBe(50);
    expect(w.s.road.every((r) => r === 0)).toBe(true);
    expect(w.canUndo).toBe(false);
    expect(w.undo()).toBe(false);
  });

  it('undo of bridge, dam, tree cutting', () => {
    const w = make(['.~.T']);
    w.inv.bridges = 1;
    w.inv.dams = 1;
    w.inv.axes = 1;
    w.addBridge(0, 2);
    expect(w.addDam(3)).toEqual({ ok: false, reason: 'terrain' });
    expect(w.addDam(0)).toEqual({ ok: true });
    expect(w.cutTree(3)).toEqual({ ok: true });
    expect(w.terrain(3)).toBe(GRASS);
    expect(w.addRoad(3)).toEqual({ ok: true });
    w.undo();
    w.undo();
    expect(w.terrain(3)).toBe(TREE);
    w.undo();
    w.undo();
    expect(w.inv).toMatchObject({ bridges: 1, dams: 1, axes: 1, bricks: 50 });
    expect(w.s.bridges).toEqual([]);
  });
});

describe('demand and dispatch', () => {
  // a 的门朝下 (0,1)，A 的门朝下 (4,1)，另一户 a 更远
  const village = () => {
    const w = make(['a...A...a', '.........', '.........']);
    line(w, 0, 8, 1);
    return w;
  };

  it('sends the nearest idle villager of the right colour, serves, and walks home', () => {
    const w = village();
    w.s.sites[0]!.demand = 1;
    const ev = run(w, 0.5);
    const out = ev.find((e) => e.type === 'villagerOut');
    expect(out).toMatchObject({ site: 0 });
    // 两户一样远（4 格），并列时取先来的那户
    const v = w.s.villagers[(out as { villager: number }).villager]!;
    expect(v.house).toBe(0);
    expect(w.s.sites[0]!.incoming).toBe(1);
    const rest = run(w, 14);
    expect(rest.some((e) => e.type === 'served')).toBe(true);
    expect(rest.filter((e) => e.type === 'villagerHome')).toHaveLength(1);
    expect(w.score).toBe(1);
    expect(w.s.sites[0]!).toMatchObject({ demand: 0, incoming: 0, served: 1 });
    expect(w.s.villagers.every((x) => x.st === HOME)).toBe(true);
  });

  it('moves smoothly along the road', () => {
    const w = village();
    w.s.sites[0]!.demand = 1;
    run(w, 0.25);
    const v = w.s.villagers.find((x) => x.st !== HOME)!;
    let last = { x: v.x, y: v.y };
    let moved = 0;
    for (let i = 0; i < 200; i++) {
      w.step(1 / 60);
      const d = Math.hypot(v.x - last.x, v.y - last.y);
      expect(d).toBeLessThan(0.05);
      moved += d;
      last = { x: v.x, y: v.y };
    }
    expect(moved).toBeGreaterThan(2);
    expect(Math.hypot(v.fx, v.fy)).toBeCloseTo(1);
  });

  it('does not send villagers of another colour, or when there is no road', () => {
    const w = make(['b...A', '.....']);
    line(w, 0, 4, 1);
    w.s.sites[0]!.demand = 3;
    expect(run(w, 3).some((e) => e.type === 'villagerOut')).toBe(false);
    const cut = make(['a...A', '.....']);
    line(cut, 0, 2, 1);
    cut.s.sites[0]!.demand = 3;
    expect(run(cut, 3).some((e) => e.type === 'villagerOut')).toBe(false);
  });

  it('demand appears faster with more houses and stops at the cap', () => {
    const w = make(['aaaaA', '.....'], { rate0: 0.25 });
    const ev = run(w, 20);
    expect(ev.filter((e) => e.type === 'demandSpawned')).toHaveLength(DEMAND_CAP);
    expect(w.s.sites[0]!.demand).toBe(DEMAND_CAP);
    expect(w.interval(w.s.sites[0]!)).toBeCloseTo(1);
  });

  it('a villager whose road is erased gives up and gets home', () => {
    const w = village();
    w.s.sites[0]!.demand = 1;
    run(w, 2);
    for (let x = 0; x <= 8; x++) w.erase(at(w, x, 1));
    const ev = run(w, 10);
    expect(ev.some((e) => e.type === 'villagerHome')).toBe(true);
    expect(w.s.villagers.every((x) => x.st === HOME)).toBe(true);
    expect(w.s.sites[0]!.incoming).toBe(0);
    expect(w.score).toBe(0);
  });
});

describe('countdown, failure, revive', () => {
  it('a full site counts down and fails; revive halves demand and resets', () => {
    const w = make(['a.A.B', '.....'], { countdown: 5 });
    w.s.sites[0]!.demand = DEMAND_CAP;
    w.s.sites[0]!.full = true;
    w.s.sites[1]!.demand = 5;
    const ev = run(w, 4.5);
    expect(w.state).toBe('play');
    expect(w.s.sites[0]!.cd).toBeGreaterThan(4);
    ev.push(...run(w, 1));
    expect(w.state).toBe('failed');
    expect(ev.filter((e) => e.type === 'siteFailed')).toEqual([{ type: 'siteFailed', site: 0 }]);
    const t = w.time;
    run(w, 1);
    expect(w.time).toBe(t);
    expect(w.revive()).toBe(true);
    expect(w.state).toBe('play');
    expect(w.s.sites.map((s) => [s.demand, s.cd])).toEqual([
      [3, 0],
      [2, 0],
    ]);
    expect(w.s.revives).toBe(1);
    expect(w.stars).toBe(2);
    expect(w.drainEvents().some((e) => e.type === 'revived')).toBe(true);
    run(w, 1);
    expect(w.time).toBeGreaterThan(t);
  });

  it('serving in time stops the countdown, which then winds back', () => {
    const w = make(['a.A', '...'], { countdown: 30 });
    line(w, 0, 2, 1);
    w.s.sites[0]!.demand = DEMAND_CAP;
    w.s.sites[0]!.full = true;
    const ev = run(w, 8);
    expect(ev.some((e) => e.type === 'countdownStop')).toBe(true);
    expect(w.state).toBe('play');
    expect(w.s.sites[0]!.cd).toBe(0);
  });

  it('a rest pavilion nearby stretches the countdown by half', () => {
    const w = make(['a.A', '...'], { countdown: 10 });
    w.inv.chaupals = 1;
    line(w, 0, 2, 1);
    expect(w.addChaupal(at(w, 0, 0))).toEqual({ ok: false, reason: 'notRoad' });
    expect(w.addChaupal(at(w, 1, 1))).toEqual({ ok: true });
    expect(w.countdownOf(w.s.sites[0]!)).toBe(15);
  });

  it('lenient (friends battle): an expired countdown costs points instead of ending the game', () => {
    const w = make(['a.A'], { countdown: 2, lenient: true });
    w.s.score = 5;
    w.s.sites[0]!.demand = DEMAND_CAP;
    const ev = run(w, 3);
    expect(w.state).toBe('play');
    expect(ev.find((e) => e.type === 'siteAngry')).toEqual({
      type: 'siteAngry',
      site: 0,
      penalty: 3,
      score: 2,
    });
    expect(w.s.sites[0]!).toMatchObject({ demand: 0, cd: 0 });
    expect(raceParams(9).lenient).toBe(true);
    expect(botRun(raceParams(9), 9, { maxDays: 3 }).failed).toBe(false);
  });

  it('stars follow revives', () => {
    expect([starsFor(0), starsFor(1), starsFor(2), starsFor(5)]).toEqual([3, 2, 1, 1]);
  });
});

describe('days, weekly cards, goals', () => {
  it('each dawn brings bricks; day 4 pauses for three cards', () => {
    const w = make(['a.A..', '.....', '..~..'], { startBricks: 0, dailyBricks: 9 });
    expect(w.drainEvents().map((e) => e.type)).toContain('dayStart');
    const ev = run(w, DAY_SECS * 3 + 1);
    expect(ev.filter((e) => e.type === 'dayStart').map((e) => (e as { day: number }).day)).toEqual([
      2, 3, 4,
    ]);
    expect(w.inv.bricks).toBe(27);
    expect(w.state).toBe('reward');
    const offer = ev.find((e) => e.type === 'weekReward') as {
      options: { id: string }[];
      week: number;
    };
    expect(offer.week).toBe(1);
    expect(offer.options).toHaveLength(3);
    expect(new Set(offer.options.map((o) => o.id)).size).toBe(3);
    const t = w.time;
    run(w, 2);
    expect(w.time).toBe(t);
    // 暂停时也能修路
    expect(w.addRoad(at(w, 0, 1))).toEqual({ ok: true });
    const before = { ...w.inv };
    const card = w.s.reward![1]!;
    expect(w.chooseReward(5)).toBe(false);
    expect(w.chooseReward(1)).toBe(true);
    expect(w.chooseReward(1)).toBe(false);
    expect(w.state).toBe('play');
    const key = (
      {
        bricks: 'bricks',
        bridge: 'bridges',
        stone: 'stones',
        cart: 'carts',
        chaupal: 'chaupals',
        axe: 'axes',
        dam: 'dams',
      } as const
    )[card.id as 'bricks'];
    if (key) expect(w.inv[key]).toBe(before[key] + card.amount);
    else expect(w.s.sites).toHaveLength(2);
    run(w, 1);
    expect(w.time).toBeGreaterThan(t);
  });

  it('the new-site card puts a second site of the busiest colour on the map', () => {
    const w = make(['aaa.A....', '.........', '.........', '.........', '.........', 'b.B......']);
    const spot = w.findSiteSpot(0)!;
    expect(spot).not.toBeNull();
    w.s.state = 'reward';
    w.s.reward = [{ id: 'site', amount: 1, color: 0, cell: spot.cell, dir: spot.dir }];
    const one = w.interval(w.s.sites[0]!);
    expect(w.chooseReward(0)).toBe(true);
    expect(w.s.sites).toHaveLength(3);
    expect(w.siteAt(spot.cell)!.color).toBe(0);
    expect(w.addRoad(spot.cell)).toEqual({ ok: false, reason: 'building' });
    // 需求两处平分
    expect(w.interval(w.s.sites[0]!)).toBeCloseTo(one * 2);
  });

  it('days goal: surviving the last day wins', () => {
    const w = make(['a.A'], { goal: { kind: 'days', days: 2 } });
    const ev = run(w, DAY_SECS * 2 + 1);
    expect(w.state).toBe('won');
    expect(ev[ev.length - 1]).toEqual({ type: 'won', stars: 3, score: 0 });
  });

  it('serve goal: wins on the last served demand', () => {
    const w = make(['a.A', '...'], { goal: { kind: 'serve', count: 2 } });
    line(w, 0, 2, 1);
    w.s.sites[0]!.demand = 3;
    run(w, 12);
    expect(w.state).toBe('won');
    expect(w.s.served).toBe(2);
  });

  it('new houses, sites and map growth arrive on schedule', () => {
    const p = stageParams(9);
    const w = World.create(p, 1);
    const day1 = w.s.houses.length;
    expect(day1).toBe(p.plan.filter((x) => x.kind === 'house' && x.day === 1).length);
    expect(w.lots().length).toBeGreaterThan(0);
    const lot = w.lots()[0]!;
    expect(w.addRoad(lot.cell)).toEqual({ ok: false, reason: 'reserved' });
    const seen: GameEvent[] = [];
    const bot = new Bot(w);
    while (w.day < 4 && w.state !== 'failed') {
      bot.act();
      seen.push(...w.step(0.5));
    }
    expect(w.state).not.toBe('failed');
    expect(seen.some((e) => e.type === 'mapExpand')).toBe(true);
    expect(seen.filter((e) => e.type === 'houseAdded').length).toBe(w.s.houses.length);
    expect(w.s.houses.length).toBeGreaterThan(day1);
    expect(w.s.villagers).toHaveLength(w.s.houses.length * 2);
  });
});

describe('monsoon and mela', () => {
  // 河在第 2 行；路沿第 0 行走是干的，沿第 1 行走会被淹
  const wet = (over: Partial<StageParams> = {}) => {
    const w = make(
      ['a...A', '.....', '~~~~~'],
      { monsoonFirst: 2, monsoonEvery: 6, ...over },
      { a: 1, A: 3 },
    );
    line(w, 1, 3, 1);
    return w;
  };

  it('warns half a day ahead, floods riverside roads for a day, then recedes', () => {
    const w = wet();
    expect(w.inFloodZone(at(w, 2, 1))).toBe(true);
    expect(w.inFloodZone(at(w, 2, 0))).toBe(false);
    const ev = run(w, DAY_SECS * 0.5 + 0.1);
    const warn = ev.find((e) => e.type === 'monsoonWarn') as { cells: number[]; inSeconds: number };
    expect(warn.cells).toContain(at(w, 2, 1));
    expect(warn.inSeconds).toBeCloseTo(DAY_SECS * 0.5, 0);
    expect(w.route(at(w, 1, 1), at(w, 3, 1))).not.toBeNull();
    const start = run(w, DAY_SECS * 0.5).find((e) => e.type === 'monsoonStart') as {
      cells: number[];
    };
    expect(start.cells).toContain(at(w, 2, 1));
    expect(w.flooded(at(w, 2, 1))).toBe(true);
    expect(w.route(at(w, 1, 1), at(w, 3, 1))).toBeNull();
    // 淹着的时候没人出门
    w.s.sites[0]!.demand = 2;
    expect(run(w, 5).some((e) => e.type === 'villagerOut')).toBe(false);
    const end = run(w, DAY_SECS);
    expect(end.some((e) => e.type === 'monsoonEnd')).toBe(true);
    expect(w.flooded(at(w, 2, 1))).toBe(false);
    expect(w.route(at(w, 1, 1), at(w, 3, 1))).not.toBeNull();
    expect(w.s.monsoon.next).toBe(8);
  });

  it('dammed cells stay dry', () => {
    const w = wet();
    w.inv.dams = 3;
    expect(w.addDam(at(w, 2, 0))).toEqual({ ok: false, reason: 'useless' });
    for (let x = 1; x <= 3; x++) expect(w.addDam(at(w, x, 1))).toEqual({ ok: true });
    const ev = run(w, DAY_SECS + 1);
    const start = ev.find((e) => e.type === 'monsoonStart') as { cells: number[] };
    expect(start.cells).not.toContain(at(w, 2, 1));
    expect(start.cells).toContain(at(w, 0, 1));
    expect(w.s.monsoon.active).toBe(true);
    expect(w.route(at(w, 1, 1), at(w, 3, 1))).not.toBeNull();
    // 拆了一格堤坝，那一格马上被淹
    w.erase(at(w, 2, 1));
    w.addRoad(at(w, 2, 1));
    expect(w.route(at(w, 1, 1), at(w, 3, 1))).toBeNull();
  });

  it('the Sun shield cancels exactly one monsoon', () => {
    const w = wet();
    expect(w.monsoonShield()).toBe(true);
    expect(w.monsoonShield()).toBe(false);
    const ev = run(w, DAY_SECS + 1);
    expect(ev.find((e) => e.type === 'monsoonStart')).toMatchObject({ shielded: true, cells: [] });
    expect(w.flooded(at(w, 2, 1))).toBe(false);
    expect(w.route(at(w, 1, 1), at(w, 3, 1))).not.toBeNull();
    expect(w.s.monsoon.shield).toBe(false);
    // 下一次照常淹
    while (w.day < 8) {
      w.step(1);
      if (w.state === 'reward') w.chooseReward(0);
    }
    expect(w.flooded(at(w, 2, 1))).toBe(true);
    expect(make(['a.A']).monsoonShield()).toBe(false);
  });

  it('bridges do not flood, their approaches do', () => {
    const w = make(['...', '~~~', '...'], { monsoonFirst: 2 });
    w.inv.bridges = 1;
    w.addRoad(1);
    w.addRoad(7);
    w.addBridge(1, 7);
    run(w, DAY_SECS + 1);
    expect(w.flooded(4)).toBe(false);
    expect(w.passable(4)).toBe(true);
    expect(w.passable(1)).toBe(false);
  });

  it('mela triples one colour, doubles its points and pays bricks at the end', () => {
    const w = make(['a.A', '...'], { melaFirst: 1, melaEvery: 7, startBricks: 10, rate0: 0.05 });
    line(w, 0, 2, 1);
    const ev = run(w, DAY_SECS * 0.7);
    const start = ev.find((e) => e.type === 'melaStart');
    expect(start).toEqual({ type: 'melaStart', color: 0, seconds: DAY_SECS / 2 });
    const served = ev.filter((e) => e.type === 'served') as { points: number }[];
    expect(served.some((e) => e.points === 2)).toBe(true);
    const end = ev.find((e) => e.type === 'melaEnd') as { served: number; bricks: number };
    expect(end.bricks).toBe(Math.min(12, 2 + Math.floor(end.served / 2)));
    expect(w.inv.bricks).toBe(10 - 3 + end.bricks);
    expect(w.s.mela.next).toBe(8);
  });
});

describe('Sun helpers', () => {
  it('extraRoads adds 25 bricks', () => {
    const w = make(['a.A'], { startBricks: 3 });
    expect(w.extraRoads()).toBe(true);
    expect(w.inv.bricks).toBe(28);
  });
});

describe('save and restore', () => {
  it('round-trips mid-game and then plays on identically', () => {
    const a = World.create(stageParams(27), stageSeed(27, 1));
    const bot = new Bot(a);
    for (let i = 0; i < 60 * 130; i++) {
      if (i % 60 === 0) bot.act();
      a.step(1 / 60);
    }
    expect(a.s.villagers.some((v) => v.st !== HOME)).toBe(true);
    const save = JSON.stringify(a.toJSON());
    const b = World.fromJSON(JSON.parse(save));
    expect(JSON.stringify(b.toJSON())).toBe(save);
    // 之后两边给一样的操作：擦同一格路、选同一张卡
    const road = a.s.road.findIndex((r) => r === 1);
    expect(b.erase(road)).toEqual(a.erase(road));
    for (let i = 0; i < 60 * 90; i++) {
      const ea = a.step(1 / 60);
      const eb = b.step(1 / 60);
      expect(eb).toEqual(ea);
      if (a.state === 'reward') {
        a.chooseReward(2);
        b.chooseReward(2);
      }
    }
    expect(a.time).toBeGreaterThan(200);
    expect(JSON.stringify(b.toJSON())).toBe(JSON.stringify(a.toJSON()));
    expect(() => World.fromJSON({ v: 2 } as never)).toThrow();
  });
});

describe('determinism', () => {
  it('same seed and same inputs give the same game', () => {
    const a = botStage(33, 2);
    const b = botStage(33, 2);
    expect(JSON.stringify(a.world.toJSON())).toBe(JSON.stringify(b.world.toJSON()));
    const c = botStage(33, 3);
    expect(JSON.stringify(c.world.toJSON())).not.toBe(JSON.stringify(a.world.toJSON()));
    // 地图只看关卡号
    expect(c.world.s.map.terrain).toEqual(a.world.s.map.terrain);
    expect(generateMap(endlessParams(5))).toEqual(generateMap(endlessParams(5)));
  });
});

describe('stage curve', () => {
  it('follows the design milestones', () => {
    for (let n = 1; n <= 3; n++) {
      const p = stageParams(n);
      expect(p.palette).toHaveLength(2);
      expect(p.river).toBe(false);
    }
    expect(stageParams(4).river).toBe(true);
    expect(stageParams(5).monsoonFirst).toBe(0);
    expect(stageParams(6).monsoonFirst).toBeGreaterThan(0);
    expect(stageParams(7).melaFirst).toBe(0);
    expect(stageParams(8).melaFirst).toBeGreaterThan(0);
    expect(stageParams(11).palette).toHaveLength(3);
    expect(stageParams(12).palette).toHaveLength(4);
    expect(stageParams(24).palette.length).toBeLessThan(5);
    expect(stageParams(30).palette).toHaveLength(5);
    expect(stageParams(1).goal.kind).toBe('days');
    expect(stageParams(2).goal.kind).toBe('serve');
    expect(ENDLESS_FROM).toBe(10);
    expect(MAX_STAGE).toBe(999);
    for (const n of [1, 2, 9, 10, 50, 333, 999]) {
      const p = stageParams(n);
      expect(stageParams(n)).toEqual(p);
      expect(p.w).toBeLessThanOrEqual(15);
      expect(p.h).toBeLessThanOrEqual(22);
      if (p.goal.kind === 'days') {
        expect(p.goal.days).toBeGreaterThanOrEqual(3);
        expect(p.goal.days).toBeLessThanOrEqual(10);
      }
      // 季风和节庆都赶得上
      const days = p.goal.kind === 'days' ? p.goal.days : 10;
      expect(p.monsoonFirst).toBeLessThanOrEqual(days);
      expect(p.melaFirst).toBeLessThanOrEqual(days);
    }
    expect(endlessParams(3).goal.kind).toBe('endless');
  });
});

describe('generated maps are solvable', () => {
  const check = (p: StageParams) => {
    const map = generateMap(p);
    const res = checkMap(map);
    expect(res.ok).toBe(true);
    const taken = new Set(map.plots.map((q) => q.cell));
    expect(taken.size).toBe(map.plots.length);
    for (const q of map.plots) {
      const rect = rectAt(map.phases, q.day);
      const door = doorOf(map.w, q.cell, q.dir);
      expect(inRect(rect, q.cell % map.w, Math.floor(q.cell / map.w))).toBe(true);
      expect(inRect(rect, door % map.w, Math.floor(door / map.w))).toBe(true);
      expect(isLand(map.terrain[door]!)).toBe(true);
      expect(taken.has(door)).toBe(false);
      expect(map.terrain[q.cell]).toBe(GRASS);
    }
    // 开局每种颜色都有目的地和人家
    for (const color of new Set(map.plots.filter((q) => q.day === 1).map((q) => q.color))) {
      for (const kind of ['house', 'site']) {
        expect(map.plots.some((q) => q.day === 1 && q.color === color && q.kind === kind)).toBe(
          true,
        );
      }
    }
    // 桥发得够
    let given = 0;
    map.phases.forEach((ph, i) => {
      for (const g of map.bridgeGrants) if (g.day === ph.day) given += g.n;
      expect(given).toBeGreaterThanOrEqual(res.bridges[i]!);
    });
    expect(p.river ? map.terrain.includes(RIVER) : true).toBe(true);
    return map;
  };

  it('a sample of stages', () => {
    for (let n = 1; n <= 999; n += n < 60 ? 1 : 17) check(stageParams(n));
  });
  it('a sample of endless seeds', () => {
    for (let seed = 1; seed <= 40; seed++) check(endlessParams(seed * 977));
    for (let seed = 1; seed <= 20; seed++) check(raceParams(seed * 131));
  });

  it('the bot can actually wire up every opening house with the opening kit', () => {
    for (let n = 1; n <= 40; n++) {
      const w = World.create(stageParams(n), 1);
      w.inv.bricks = 500;
      new Bot(w).act();
      for (const hs of w.s.houses) {
        const ok = w.s.sites.some((st) => st.color === hs.color && w.houseRoute(hs.id, st.id));
        expect(ok, `stage ${n} house ${hs.id}`).toBe(true);
      }
    }
  });
});

describe('bot', () => {
  it('clears the early stages without Sun items', () => {
    for (const n of [1, 2, 4, 6, 8]) {
      const r = botStage(n, 1);
      expect(r.won, `stage ${n}`).toBe(true);
      expect(r.world.s.revives).toBe(0);
    }
  });
  it('endless always ends, with a positive score', () => {
    const r = botEndless(4242, 80);
    expect(r.failed).toBe(true);
    expect(r.score).toBeGreaterThan(50);
  });
});
