/**
 * 模拟一个“会玩但不精”的玩家，用来调难度（pnpm --filter @khelo/game-gaon sim）。
 *
 * 策略（贪心）：
 *  1. 每户没接通的人家，找一条到最近同色目的地的最省路砖的路（尽量搭已有的路；要过河就用桥；
 *     有季风的关尽量不走河边）。路砖不够时先接便宜的。没人去的目的地同理。
 *  2. 有堤坝就护住正在用的河边路格；有石板就铺在最多人走的路上；牛车放在最长的那条路线上；
 *     歇脚亭放在最吃紧的目的地门口。
 *  3. 路砖有富余时，给绕路绕得最厉害的人家修近道。
 *  4. 每周选卡：缺什么选什么。
 * 它不会擦路重修、不会提前囤桥、不用 Sun 道具，所以人比它强。
 */
import { DX8, DY8, HILL } from './map';
import { MinHeap } from './rng';
import { DAY_SECS, endlessParams, stageParams, stageSeed, type StageParams } from './stage';
import { CART_MAX, SPEED, World, type Card, type CardId } from './world';

interface Plan {
  /** 依次经过的陆地格（桥跨过的河格不在里面）。 */
  cells: number[];
  /** 要新修的格。 */
  build: number[];
  /** 要新架的桥（两头的陆地格）。 */
  bridges: [number, number][];
  /** 走完要多少秒（新路按土路算）。 */
  time: number;
}

export class Bot {
  private nextImprove = 0;
  private heap = new MinHeap();
  constructor(readonly world: World) {}

  /** 每隔一小会儿调一次。 */
  act() {
    const w = this.world;
    if (w.state === 'reward') w.chooseReward(this.pickCard(w.s.reward!));
    if (w.state !== 'play') return;
    this.connect();
    this.protect();
    this.useItems();
    if (w.time >= this.nextImprove) {
      this.nextImprove = w.time + 4;
      this.improve();
    }
  }

  private newSpeed(cell: number) {
    return this.world.terrain(cell) === HILL ? SPEED.hill : SPEED.dirt;
  }

  /**
   * 从 from 出发，找一条到任意目标格的路。wBrick / wTime：一块新路砖、一秒路程各算多少代价。
   */
  plan(
    from: number,
    isTarget: (cell: number) => boolean,
    wBrick: number,
    wTime: number,
    allowBridge: boolean,
  ): Plan | null {
    const w = this.world;
    const W = w.w;
    const n = W * w.h;
    const monsoon = w.params.monsoonFirst > 0;
    const usable = (c: number) => w.roadAt(c) > 0 || w.buildable(c).ok;
    if (!usable(from)) return null;
    const speed = (c: number) => (w.roadAt(c) ? w.speedAt(c) : this.newSpeed(c));
    const enter = (c: number) => {
      const road = w.roadAt(c);
      let cost = road ? 0 : wBrick;
      if (w.flooded(c)) cost += 25 * wBrick;
      else if (monsoon && w.inFloodZone(c) && !w.s.dam[c]) cost += (road ? 0.3 : 1.5) * wBrick;
      return cost;
    };
    const dist = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const viaBridge = new Uint8Array(n);
    const heap = this.heap;
    heap.clear();
    dist[from] = enter(from);
    heap.push(dist[from]!, from);
    let hit = -1;
    while (heap.size) {
      const u = heap.pop();
      const du = heap.topKey;
      if (du > dist[u]!) continue;
      if (isTarget(u)) {
        hit = u;
        break;
      }
      const ux = u % W;
      const uy = (u - ux) / W;
      for (let d = 0; d < 8; d++) {
        const vx = ux + DX8[d]!;
        const vy = uy + DY8[d]!;
        if (vx < 0 || vy < 0 || vx >= W || vy >= w.h) continue;
        const v = vy * W + vx;
        if (!w.inBounds(v) || !usable(v) || !w.linkOk(u, v, d)) continue;
        const len = d & 1 ? Math.SQRT2 : 1;
        const nd = du + enter(v) + wTime * len * 0.5 * (1 / speed(u) + 1 / speed(v));
        if (nd < dist[v]!) {
          dist[v] = nd;
          prev[v] = u;
          viaBridge[v] = 0;
          heap.push(nd, v);
        }
      }
      if (allowBridge && !w.s.bridgeOf[u]) {
        for (let d = 0; d < 4; d++) {
          const span = w.bridgeFrom(u, d);
          if (!span || !usable(span.to)) continue;
          const v = span.to;
          const nd = du + enter(v) + 4 * wBrick + wTime * (span.cells.length + 1);
          if (nd < dist[v]!) {
            dist[v] = nd;
            prev[v] = u;
            viaBridge[v] = 1;
            heap.push(nd, v);
          }
        }
      }
    }
    if (hit < 0) return null;
    const cells: number[] = [];
    const bridges: [number, number][] = [];
    let time = 0;
    for (let c = hit; c >= 0; c = prev[c]!) {
      cells.push(c);
      const p = prev[c]!;
      if (p < 0) break;
      if (viaBridge[c]) {
        bridges.push([p, c]);
        time += Math.abs((p % W) - (c % W)) + Math.abs(Math.floor(p / W) - Math.floor(c / W));
      } else {
        const diag = p % W !== c % W && Math.floor(p / W) !== Math.floor(c / W);
        time += (diag ? Math.SQRT2 : 1) * 0.5 * (1 / speed(p) + 1 / speed(c));
      }
    }
    cells.reverse();
    return { cells, build: cells.filter((c) => !w.roadAt(c)), bridges, time };
  }

  private execute(plan: Plan): boolean {
    const w = this.world;
    if (w.inv.bricks < plan.build.length || w.inv.bridges < plan.bridges.length) return false;
    w.beginStroke();
    for (const [a, b] of plan.bridges) w.addBridge(a, b);
    for (const c of plan.build) w.addRoad(c);
    w.endStroke();
    return true;
  }

  /** 这户人家现在沿路最近的同色目的地（秒）；一处都到不了是 Infinity。 */
  private nearest(house: number): { site: number; time: number } {
    const w = this.world;
    const hs = w.s.houses[house]!;
    let best = -1;
    let time = Infinity;
    for (const st of w.s.sites) {
      if (st.color !== hs.color) continue;
      const t = w.field(st.door).dist[hs.door]!;
      if (t < time) {
        time = t;
        best = st.id;
      }
    }
    return { site: best, time };
  }

  private connect() {
    const w = this.world;
    const s = w.s;
    for (let round = 0; round < 12; round++) {
      const plans: Plan[] = [];
      const allowBridge = s.inv.bridges > 0;
      for (const hs of s.houses) {
        if (Number.isFinite(this.nearest(hs.id).time)) continue;
        const doors = new Set(s.sites.filter((x) => x.color === hs.color).map((x) => x.door));
        const p = this.plan(hs.door, (c) => doors.has(c), 1, 0.12, allowBridge);
        if (p) plans.push(p);
      }
      for (const st of s.sites) {
        const mine = s.houses.filter((x) => x.color === st.color);
        if (!mine.length) continue;
        const f = w.field(st.door);
        if (mine.some((x) => Number.isFinite(f.dist[x.door]!))) continue;
        const doors = new Set(mine.map((x) => x.door));
        const p = this.plan(st.door, (c) => doors.has(c), 1, 0.12, allowBridge);
        if (p) plans.push(p);
      }
      plans.sort((a, b) => a.build.length - b.build.length);
      const todo = plans.find(
        (p) => p.build.length + p.bridges.length > 0 && p.build.length <= s.inv.bricks,
      );
      if (!todo || !this.execute(todo)) return;
    }
  }

  /** 每格路有多少户人家要走（各走各最近的目的地）。 */
  private usage(): Map<number, number> {
    const w = this.world;
    const use = new Map<number, number>();
    for (const hs of w.s.houses) {
      const near = this.nearest(hs.id);
      if (near.site < 0) continue;
      const r = w.houseRoute(hs.id, near.site);
      if (!r) continue;
      for (const c of r.cells) use.set(c, (use.get(c) ?? 0) + 1);
    }
    // 每处目的地也要保住一条有人来的路
    for (const st of w.s.sites) {
      const first = w.siteInfo(st.id)[0];
      if (first) for (const c of first.cells) use.set(c, (use.get(c) ?? 0) + 1);
    }
    return use;
  }

  private protect() {
    const w = this.world;
    if (w.inv.dams < 1 || !w.params.monsoonFirst) return;
    const use = this.usage();
    // 桥头总是要护的（季风来了以后路断了，usage 里就看不到它们了）
    for (const br of w.s.bridges) {
      for (const c of [br.a, br.b]) if (w.roadAt(c)) use.set(c, (use.get(c) ?? 0) + 1);
    }
    const cells = [...use]
      .filter(([c]) => w.inFloodZone(c) && !w.s.dam[c])
      .sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    for (const [c] of cells) {
      if (w.inv.dams < 1) break;
      w.addDam(c);
    }
  }

  private useItems() {
    const w = this.world;
    const s = w.s;
    if (s.inv.stones > 0) {
      const cells = [...this.usage()]
        .filter(([c]) => w.roadAt(c) === 1)
        .map(([c, n]) => [c, n * (w.terrain(c) === HILL ? 2 : 1)] as const)
        .sort((a, b) => b[1] - a[1] || a[0] - b[0]);
      for (const [c] of cells) {
        if (s.inv.stones < 1) break;
        w.upgradeRoad(c);
      }
    }
    if (s.inv.carts > 0) {
      const routes = s.houses
        .map((hs) => {
          const near = this.nearest(hs.id);
          return near.site >= 0 ? w.houseRoute(hs.id, near.site) : null;
        })
        .filter((r): r is NonNullable<typeof r> => !!r && r.cells.length >= 4)
        .sort((a, b) => b.time - a.time);
      for (const r of routes) {
        if (s.inv.carts < 1) break;
        // 靠目的地那一头（更多人家共用）
        const part = r.cells.slice(-CART_MAX);
        const lanes = new Set(s.carts.flatMap((_, i) => w.cartLane(i)));
        if (part.filter((c) => lanes.has(c)).length * 2 > part.length) continue;
        w.addCart(part[0]!, part[part.length - 1]!);
      }
    }
    if (s.inv.chaupals > 0) {
      const sites = [...s.sites].sort((a, b) => b.cd - a.cd || b.demand - a.demand || a.id - b.id);
      for (const st of sites) {
        if (s.inv.chaupals < 1) break;
        if (w.countdownOf(st) > w.params.countdown) continue;
        w.addChaupal(st.door);
      }
    }
  }

  /** 路砖有富余时，给绕得最远的人家修条近道。 */
  private improve() {
    const w = this.world;
    const s = w.s;
    const spare = s.inv.bricks - 6;
    if (spare < 2) return;
    let best: Plan | null = null;
    let bestGain = 0;
    for (const hs of s.houses) {
      const cur = this.nearest(hs.id).time;
      if (!Number.isFinite(cur)) continue;
      const doors = new Set(s.sites.filter((x) => x.color === hs.color).map((x) => x.door));
      const p = this.plan(hs.door, (c) => doors.has(c), 0.25, 1, s.inv.bridges > 0);
      if (!p || p.build.length > spare || p.bridges.length > s.inv.bridges) continue;
      const price = p.build.length + p.bridges.length * 4;
      if (!price || p.time > cur * 0.75) continue;
      const gain = (cur - p.time) / price;
      if (gain > bestGain) {
        bestGain = gain;
        best = p;
      }
    }
    if (best) this.execute(best);
  }

  /** 三选一：缺什么选什么。 */
  pickCard(cards: Card[]): number {
    const w = this.world;
    const s = w.s;
    const unconnected = s.houses.filter((hs) => !Number.isFinite(this.nearest(hs.id).time)).length;
    const wet =
      w.params.monsoonFirst > 0
        ? [...this.usage().keys()].filter((c) => w.inFloodZone(c) && !s.dam[c]).length
        : 0;
    const value: Record<CardId, number> = {
      site: 60,
      bridge: unconnected && s.inv.bridges < 1 ? 100 : s.inv.bridges < 1 ? 30 : 5,
      dam: wet > s.inv.dams ? 70 : 3,
      bricks: unconnected && s.inv.bricks < 8 ? 90 : s.inv.bricks < 10 ? 50 : 32,
      cart: 45,
      stone: 40,
      chaupal: 25,
      axe: 2,
    };
    let best = 0;
    for (let i = 1; i < cards.length; i++) {
      if (value[cards[i]!.id] > value[cards[best]!.id]) best = i;
    }
    return best;
  }
}

export interface RunResult {
  world: World;
  won: boolean;
  failed: boolean;
  /** 打到第几天（含小数）。 */
  days: number;
  seconds: number;
  score: number;
  /** 整局平均每秒得分、最好的一分钟里每秒得分。 */
  perSec: number;
  peakPerSec: number;
  /** 对战（lenient）里有几次倒计时走完。 */
  angry: number;
}

/** 让 bot 打一局。maxDays：打到第几天结束还没分出胜负就停（无尽用）。 */
export function botRun(
  params: StageParams,
  seed: number,
  opts: { maxDays?: number; tick?: number; every?: number } = {},
): RunResult {
  const tick = opts.tick ?? 1 / 20;
  const world = World.create(params, seed, { tick });
  const bot = new Bot(world);
  const every = Math.max(1, Math.round((opts.every ?? 1) / tick));
  const maxTicks = Math.round(((opts.maxDays ?? 60) * DAY_SECS) / tick);
  const marks: number[] = [];
  let peak = 0;
  let angry = 0;
  bot.act();
  for (let i = 0; i < maxTicks; i++) {
    if (i % every === 0 || world.state === 'reward') bot.act();
    if (world.state !== 'play') break;
    for (const e of world.step(tick)) if (e.type === 'siteAngry') angry++;
    if (world.s.ticks % Math.round(1 / tick) === 0) {
      marks.push(world.score);
      const back = marks.length - 1 - 60;
      if (back >= 0) peak = Math.max(peak, (world.score - marks[back]!) / 60);
    }
  }
  const seconds = world.time;
  return {
    world,
    won: world.state === 'won',
    failed: world.state === 'failed',
    days: seconds / DAY_SECS,
    seconds,
    score: world.score,
    perSec: seconds > 0 ? world.score / seconds : 0,
    peakPerSec: peak || (seconds > 0 ? world.score / seconds : 0),
    angry,
  };
}

export function botStage(n: number, attempt: number, opts: { tick?: number } = {}) {
  return botRun(stageParams(n), stageSeed(n, attempt), opts);
}
export function botEndless(seed: number, maxDays = 60, opts: { tick?: number } = {}) {
  return botRun(endlessParams(seed), seed, { ...opts, maxDays });
}
