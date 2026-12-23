/**
 * Gaon Raste 的纯逻辑核心（不依赖 Phaser）。
 *
 * 坐标：格子 (x, y)，x 向右、y 向下，cell = y * w + x，格子中心 (x + 0.5, y + 0.5)；
 * 村民 / 牛车的连续坐标也是这个单位（1 = 一格）。朝向 (fx, fy) 是单位向量。
 * 时间：step(dt) 的 dt 是秒，内部按固定步长 tick（默认 1/60 秒）推进；同种子 + 同样的操作序列结果一致。
 *
 * 规则一览：
 *  - 路按格修，相邻的路格（8 向）自动相连；斜着连时，两个正交邻格不能都是障碍 / 建筑。
 *  - 人家 / 目的地各占一格，只通过门口格（门朝向那一格）接路。
 *  - 目的地按“同色户数”冒需求（最多 6 个）；满了开始倒计时，走完 = 失败（可 revive）。
 *  - 有需求时，沿路最近的同色空闲村民出门，到了消一个需求，再走回家。
 *  - 每天黎明补路砖、来新人家 / 目的地、地图变大；每 3 天三选一奖励卡（期间逻辑暂停）。
 *  - 季风：河两侧一格的路被淹（不通），堤坝格和桥不淹；节庆：一种颜色需求 ×3、得分 ×2。
 */
import {
  BRIDGE_MAX,
  DX4,
  DX8,
  DY4,
  DY8,
  GRASS,
  HILL,
  RIVER,
  TREE,
  bridgeSpan,
  components,
  doorOf,
  generateMap,
  inRect,
  isLand,
  rectAt,
  type GameMap,
  type Rect,
} from './map';
import { MinHeap, rngStep } from './rng';
import { DAY_SECS, MAX_SITES, rateAt, starsFor, type StageParams } from './stage';

export const TICK = 1 / 60;
export const DEMAND_CAP = 6;
export const VILLAGERS_PER_HOUSE = 2;
/** 速度（格 / 秒）：土路、山坡、石板路、牛车道。 */
export const SPEED = { dirt: 1, hill: 0.6, stone: 1.6, cart: 2.2 } as const;
/** 到了目的地办事多久。 */
export const SERVE_SECS = 0.6;
/** 回家的路断了以后，等多久抄小路回家。 */
export const STUCK_SECS = 6;
/** 几天一“周”（发奖励卡）。 */
export const WEEK_DAYS = 3;
/** 牛车道最长几格。 */
export const CART_MAX = 12;
/** 歇脚亭照顾周围几格内的目的地，倒计时变长多少倍。 */
export const CHAUPAL_RADIUS = 3;
export const CHAUPAL_BONUS = 1.5;
/** 季风期间需求冒得慢一些；节庆那种颜色快 3 倍。 */
export const MONSOON_DEMAND = 0.6;
export const MELA_DEMAND = 3;
export const MELA_POINTS = 2;
/** 季风提前多久预警（天）、节庆持续多久（天）。 */
export const MONSOON_WARN_DAYS = 0.5;
export const MELA_DAYS = 0.5;
export const EXTRA_ROADS = 25;
/** 对战（lenient）里一处倒计时走完扣几分。 */
export const RAGE_PENALTY = 3;
/** 单个目的地冒需求最快多少秒一个。 */
const MIN_INTERVAL = 1;
const SQRT2 = Math.SQRT2;

export type CardId = 'bricks' | 'bridge' | 'stone' | 'cart' | 'chaupal' | 'site' | 'axe' | 'dam';
export const CARD_AMOUNT: Record<CardId, number> = {
  bricks: 20,
  bridge: 1,
  stone: 8,
  cart: 1,
  chaupal: 1,
  site: 1,
  axe: 3,
  dam: 4,
};
export interface Card {
  id: CardId;
  amount: number;
  /** 只有 site 卡：哪种颜色、盖在哪、门朝哪。 */
  color?: number;
  cell?: number;
  dir?: number;
}

export type Reason =
  | 'state'
  | 'bounds'
  | 'terrain'
  | 'building'
  | 'reserved'
  | 'exists'
  | 'noBricks'
  | 'noItem'
  | 'notRoad'
  | 'shape'
  | 'noPath'
  | 'tooLong'
  | 'useless'
  | 'nothing';
export type Res = { ok: true } | { ok: false; reason: Reason };
const OK: Res = { ok: true };
const no = (reason: Reason): Res => ({ ok: false, reason });

export type GameEvent =
  | { type: 'dayStart'; day: number; bricks: number }
  | { type: 'mapExpand'; rect: Rect }
  | { type: 'houseAdded'; house: number }
  | { type: 'siteAdded'; site: number }
  | { type: 'itemGranted'; item: keyof Inventory; n: number }
  | { type: 'demandSpawned'; site: number; demand: number }
  | { type: 'villagerOut'; villager: number; site: number }
  | { type: 'villagerArrived'; villager: number; site: number }
  | { type: 'served'; site: number; villager: number; points: number; score: number }
  | { type: 'villagerHome'; villager: number; teleported: boolean }
  | { type: 'countdownStart'; site: number; seconds: number }
  | { type: 'countdownStop'; site: number }
  | { type: 'siteFailed'; site: number }
  | { type: 'siteAngry'; site: number; penalty: number; score: number }
  | { type: 'revived' }
  | { type: 'weekReward'; week: number; options: Card[] }
  | { type: 'rewardChosen'; card: Card }
  | { type: 'monsoonWarn'; cells: number[]; inSeconds: number; shielded: boolean }
  | { type: 'monsoonStart'; cells: number[]; shielded: boolean; seconds: number }
  | { type: 'monsoonEnd' }
  | { type: 'melaStart'; color: number; seconds: number }
  | { type: 'melaEnd'; color: number; served: number; bricks: number }
  | { type: 'won'; stars: number; score: number };

export interface Inventory {
  bricks: number;
  bridges: number;
  stones: number;
  dams: number;
  chaupals: number;
  carts: number;
  axes: number;
}
export interface House {
  id: number;
  color: number;
  cell: number;
  dir: number;
  door: number;
}
export interface Site {
  id: number;
  color: number;
  cell: number;
  dir: number;
  door: number;
  /** 等着的需求数（0..DEMAND_CAP）。 */
  demand: number;
  /** 正在路上的村民数。 */
  incoming: number;
  spawnT: number;
  /** 倒计时已经走了多少秒（到 params.countdown 就失败）。 */
  cd: number;
  full: boolean;
  served: number;
}
/** 村民状态：在家、去办事的路上、办事中、回家路上、路断了在原地等。 */
export const HOME = 0;
export const OUT = 1;
export const SERVING = 2;
export const BACK = 3;
export const STUCK = 4;
export interface Villager {
  id: number;
  house: number;
  color: number;
  st: number;
  /** 要去的目的地（没有是 -1）。 */
  site: number;
  /** 刚离开的格、正走向的格（-1 = 还没定）、这一段走了多少（0..1）。 */
  at: number;
  to: number;
  p: number;
  wait: number;
  /** 给画面用的连续坐标和朝向。 */
  x: number;
  y: number;
  fx: number;
  fy: number;
}
export interface Bridge {
  id: number;
  /** 两头的陆地格。 */
  a: number;
  b: number;
  /** 桥占的河格。 */
  cells: number[];
  horiz: boolean;
}
export interface Cart {
  id: number;
  a: number;
  b: number;
  /** 牛车在车道上走到第几格（连续）和方向。 */
  pos: number;
  dir: number;
}

export interface WorldState {
  v: 1;
  params: StageParams;
  map: GameMap;
  /** 固定步长（秒）。 */
  dt: number;
  rng: number;
  ticks: number;
  day: number;
  rect: Rect;
  /** 每格：0 没路，1 土路，2 石板路，3 桥。 */
  road: number[];
  /** 每格：桥的 id（没有是 0）。 */
  bridgeOf: number[];
  dam: number[];
  chaupals: number[];
  bridges: Bridge[];
  carts: Cart[];
  inv: Inventory;
  houses: House[];
  sites: Site[];
  villagers: Villager[];
  score: number;
  served: number;
  revives: number;
  state: 'play' | 'reward' | 'failed' | 'won';
  failedSite: number;
  reward: Card[] | null;
  monsoon: {
    /** 下一次季风在第几天（0 = 没有）。 */
    next: number;
    warned: boolean;
    active: boolean;
    /** 已经买了护堤，下一次季风不淹。 */
    shield: boolean;
    /** 这一次季风被护堤挡住了。 */
    shielded: boolean;
  };
  mela: { next: number; active: boolean; color: number; endTick: number; served: number };
  nextId: number;
}

interface Field {
  /** 每格到目标要多少秒（不通是 Infinity）。 */
  dist: Float64Array;
  /** 每格往目标走的下一格（没有是 -1）。 */
  next: Int16Array;
}

export interface Route {
  /** 秒。 */
  time: number;
  /** 从起点到终点依次经过的路格。 */
  cells: number[];
}

export class World {
  readonly s: WorldState;
  readonly w: number;
  readonly h: number;
  private ev: GameEvent[] = [];
  private acc = 0;
  private readonly tpd: number;
  /** 每格：>0 人家 id+1，<0 -(目的地 id+1)，0 没有。 */
  private buildingAt: Int16Array;
  /** 还没出现的地基格。 */
  private reserved: Uint8Array;
  private doorCells: Uint8Array;
  private lane: Uint8Array;
  private cartPaths: number[][] = [];
  private lanesDirty = true;
  private fields = new Map<number, Field>();
  private heap = new MinHeap();
  private undoStack: (() => void)[][] = [];
  private stroke: (() => void)[] | null = null;

  private constructor(s: WorldState) {
    this.s = s;
    this.w = s.map.w;
    this.h = s.map.h;
    this.tpd = Math.round(DAY_SECS / s.dt);
    const n = this.w * this.h;
    this.buildingAt = new Int16Array(n);
    this.reserved = new Uint8Array(n);
    this.doorCells = new Uint8Array(n);
    this.lane = new Uint8Array(n);
    for (const hs of s.houses) this.buildingAt[hs.cell] = hs.id + 1;
    for (const st of s.sites) this.buildingAt[st.cell] = -(st.id + 1);
    for (const p of s.map.plots) {
      if (!this.buildingAt[p.cell]) this.reserved[p.cell] = 1;
      this.doorCells[doorOf(this.w, p.cell, p.dir)] = 1;
    }
    for (const st of s.sites) this.doorCells[st.door] = 1;
  }

  /** 开一局。seed 决定需求抖动和奖励卡；地图只看 params。 */
  static create(params: StageParams, seed: number, opts: { tick?: number; map?: GameMap } = {}) {
    const map = opts.map ?? generateMap(params);
    const n = map.w * map.h;
    const s: WorldState = {
      v: 1,
      params: JSON.parse(JSON.stringify(params)) as StageParams,
      map: JSON.parse(JSON.stringify(map)) as GameMap,
      dt: opts.tick ?? TICK,
      rng: seed >>> 0 || 1,
      ticks: 0,
      day: 1,
      rect: { ...map.phases[0]!.rect },
      road: new Array<number>(n).fill(0),
      bridgeOf: new Array<number>(n).fill(0),
      dam: new Array<number>(n).fill(0),
      chaupals: [],
      bridges: [],
      carts: [],
      inv: {
        bricks: params.startBricks,
        bridges: 0,
        stones: 0,
        dams: 0,
        chaupals: 0,
        carts: 0,
        axes: 0,
      },
      houses: [],
      sites: [],
      villagers: [],
      score: 0,
      served: 0,
      revives: 0,
      state: 'play',
      failedSite: -1,
      reward: null,
      monsoon: {
        next: params.monsoonFirst,
        warned: false,
        active: false,
        shield: false,
        shielded: false,
      },
      mela: { next: params.melaFirst, active: false, color: -1, endTick: 0, served: 0 },
      nextId: 1,
    };
    const world = new World(s);
    world.grants(1);
    world.spawnPlots(1);
    world.ev.push({ type: 'dayStart', day: 1, bricks: 0 });
    return world;
  }

  toJSON(): WorldState {
    return JSON.parse(JSON.stringify(this.s)) as WorldState;
  }
  /** 从存档恢复（撤销记录不存）。 */
  static fromJSON(json: WorldState): World {
    if (!json || json.v !== 1) throw new Error('gaon: bad save');
    return new World(JSON.parse(JSON.stringify(json)) as WorldState);
  }

  // ───────────────────────── 读 ─────────────────────────

  get params() {
    return this.s.params;
  }
  get state() {
    return this.s.state;
  }
  get day() {
    return this.s.day;
  }
  get score() {
    return this.s.score;
  }
  get inv() {
    return this.s.inv;
  }
  get rect() {
    return this.s.rect;
  }
  /** 已经过去多少秒（游戏内）。 */
  get time() {
    return this.s.ticks * this.s.dt;
  }
  /** 这一天过了多少（0..1）。 */
  get dayProgress() {
    return (this.s.ticks % this.tpd) / this.tpd;
  }
  get stars() {
    return starsFor(this.s.revives);
  }
  cellOf(x: number, y: number) {
    return y * this.w + x;
  }
  inBounds(cell: number) {
    if (cell < 0 || cell >= this.w * this.h) return false;
    const x = cell % this.w;
    return inRect(this.s.rect, x, (cell - x) / this.w);
  }
  terrain(cell: number) {
    return this.s.map.terrain[cell]!;
  }
  roadAt(cell: number) {
    return this.s.road[cell]!;
  }
  /** 这一格上的建筑。 */
  houseAt(cell: number): House | null {
    const b = this.buildingAt[cell]!;
    return b > 0 ? this.s.houses[b - 1]! : null;
  }
  siteAt(cell: number): Site | null {
    const b = this.buildingAt[cell]!;
    return b < 0 ? this.s.sites[-b - 1]! : null;
  }
  /** 季风会淹到这一格（不管现在有没有季风、有没有堤坝）。 */
  inFloodZone(cell: number) {
    return this.s.map.flood[cell] === 1;
  }
  /** 现在这一格被淹着。 */
  flooded(cell: number) {
    const m = this.s.monsoon;
    return m.active && !m.shielded && this.s.map.flood[cell] === 1 && !this.s.dam[cell];
  }
  /** 村民现在能不能走这一格。 */
  passable(cell: number) {
    return this.s.road[cell]! > 0 && !this.flooded(cell);
  }
  /** 还没出现、但已经占了地基的人家 / 目的地（当前开放范围内）。 */
  lots() {
    return this.s.map.plots.filter((p) => this.reserved[p.cell] && this.inBounds(p.cell));
  }
  /** 当前范围内会被季风淹的陆地格（没有堤坝的）。 */
  floodCells(): number[] {
    const out: number[] = [];
    const { rect, map, dam } = this.s;
    for (let y = rect.y0; y <= rect.y1; y++) {
      for (let x = rect.x0; x <= rect.x1; x++) {
        const c = y * this.w + x;
        if (map.flood[c] && !dam[c]) out.push(c);
      }
    }
    return out;
  }
  /** 这一格的行走速度（格 / 秒）。 */
  speedAt(cell: number, useLanes = true): number {
    if (this.buildingAt[cell]) return 1;
    if (useLanes) {
      if (this.lanesDirty) this.refreshLanes();
      if (this.lane[cell]) return SPEED.cart;
    }
    const r = this.s.road[cell]!;
    if (r === 2) return SPEED.stone;
    if (r === 3) return SPEED.dirt;
    return this.s.map.terrain[cell] === HILL ? SPEED.hill : SPEED.dirt;
  }
  /** 这处目的地的倒计时一共多少秒（附近有歇脚亭会变长）。 */
  countdownOf(site: Site) {
    const sx = site.cell % this.w;
    const sy = (site.cell - sx) / this.w;
    for (const c of this.s.chaupals) {
      const x = c % this.w;
      const y = (c - x) / this.w;
      if (Math.max(Math.abs(x - sx), Math.abs(y - sy)) <= CHAUPAL_RADIUS) {
        return this.s.params.countdown * CHAUPAL_BONUS;
      }
    }
    return this.s.params.countdown;
  }

  // ───────────────────────── 路图 ─────────────────────────

  private open(cell: number) {
    return isLand(this.s.map.terrain[cell]!) && this.buildingAt[cell] === 0;
  }
  /** 相邻两格（方向 d 是 DX8 的下标）之间能不能连路：桥只能顺着桥走；斜着不能穿过两个障碍的夹角。 */
  linkOk(u: number, v: number, d: number) {
    const { bridgeOf, bridges } = this.s;
    const bu = bridgeOf[u]!;
    const bv = bridgeOf[v]!;
    if (bu || bv) {
      if (d & 1) return false;
      const horiz = d === 2 || d === 6;
      if (bu && bridges.find((b) => b.id === bu)!.horiz !== horiz) return false;
      if (bv && bridges.find((b) => b.id === bv)!.horiz !== horiz) return false;
      return true;
    }
    if (d & 1) {
      const ux = u % this.w;
      const vx = v % this.w;
      const uy = (u - ux) / this.w;
      const vy = (v - vx) / this.w;
      if (!this.open(uy * this.w + vx) && !this.open(vy * this.w + ux)) return false;
    }
    return true;
  }
  /** 从 a 走到相邻的 b 要多少秒。 */
  segCost(a: number, b: number, useLanes = true) {
    const diag = a % this.w !== b % this.w && Math.abs(a - b) !== 1 && Math.abs(a - b) !== this.w;
    return (
      (diag ? SQRT2 : 1) * 0.5 * (1 / this.speedAt(a, useLanes) + 1 / this.speedAt(b, useLanes))
    );
  }

  private dijkstra(target: number, useLanes: boolean): Field {
    const n = this.w * this.h;
    const dist = new Float64Array(n).fill(Infinity);
    const next = new Int16Array(n).fill(-1);
    if (!this.passable(target)) return { dist, next };
    const heap = this.heap;
    heap.clear();
    dist[target] = 0;
    heap.push(0, target);
    const w = this.w;
    const h = this.h;
    while (heap.size) {
      const u = heap.pop();
      const du = heap.topKey;
      if (du > dist[u]!) continue;
      const ux = u % w;
      const uy = (u - ux) / w;
      for (let d = 0; d < 8; d++) {
        const vx = ux + DX8[d]!;
        const vy = uy + DY8[d]!;
        if (vx < 0 || vy < 0 || vx >= w || vy >= h) continue;
        const v = vy * w + vx;
        if (!this.passable(v) || !this.linkOk(u, v, d)) continue;
        const nd = du + this.segCost(v, u, useLanes);
        if (nd < dist[v]!) {
          dist[v] = nd;
          next[v] = u;
          heap.push(nd, v);
        }
      }
    }
    return { dist, next };
  }

  /** 到 target 的最短路场（路变了会自动重算，没变就用缓存）。 */
  field(target: number): Field {
    let f = this.fields.get(target);
    if (f) return f;
    if (this.lanesDirty) this.refreshLanes();
    f = this.dijkstra(target, true);
    this.fields.set(target, f);
    return f;
  }

  private touch() {
    this.fields.clear();
    this.lanesDirty = true;
  }

  private refreshLanes() {
    this.lanesDirty = false;
    this.lane.fill(0);
    this.cartPaths = [];
    for (const cart of this.s.carts) {
      const path: number[] = [];
      if (this.passable(cart.a) && this.passable(cart.b)) {
        const f = this.dijkstra(cart.b, false);
        if (Number.isFinite(f.dist[cart.a]!)) {
          for (let c = cart.a; c >= 0; c = f.next[c]!) {
            path.push(c);
            if (c === cart.b) break;
          }
        }
      }
      this.cartPaths.push(path);
    }
    for (const path of this.cartPaths) for (const c of path) this.lane[c] = 1;
  }

  /** 沿路从 from 到 to 的最短路；不通返回 null。 */
  route(from: number, to: number): Route | null {
    const f = this.field(to);
    if (!Number.isFinite(f.dist[from]!)) return null;
    const cells: number[] = [];
    for (let c = from; c >= 0; c = f.next[c]!) {
      cells.push(c);
      if (c === to) break;
    }
    return { time: f.dist[from]!, cells };
  }
  /** 人家门口到目的地门口的路。 */
  houseRoute(house: number, site: number): Route | null {
    const hs = this.s.houses[house];
    const st = this.s.sites[site];
    if (!hs || !st) return null;
    return this.route(hs.door, st.door);
  }
  /** 点一下目的地：哪些人家会来、各要多久、走哪条路（近的在前）。 */
  siteInfo(site: number): { house: number; time: number; cells: number[] }[] {
    const st = this.s.sites[site];
    if (!st) return [];
    const out: { house: number; time: number; cells: number[] }[] = [];
    for (const hs of this.s.houses) {
      if (hs.color !== st.color) continue;
      const r = this.route(hs.door, st.door);
      if (r) out.push({ house: hs.id, time: r.time, cells: r.cells });
    }
    return out.sort((a, b) => a.time - b.time || a.house - b.house);
  }
  /** 牛车的位置和朝向（车道断了返回 null）。 */
  cartView(index: number): { x: number; y: number; fx: number; fy: number } | null {
    if (this.lanesDirty) this.refreshLanes();
    const path = this.cartPaths[index];
    const cart = this.s.carts[index];
    if (!cart || !path || path.length < 2) return null;
    const pos = Math.max(0, Math.min(path.length - 1, cart.pos));
    const i = Math.min(path.length - 2, Math.floor(pos));
    const t = pos - i;
    const a = path[i]!;
    const b = path[i + 1]!;
    const ax = (a % this.w) + 0.5;
    const ay = Math.floor(a / this.w) + 0.5;
    const bx = (b % this.w) + 0.5;
    const by = Math.floor(b / this.w) + 0.5;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    return {
      x: ax + (bx - ax) * t,
      y: ay + (by - ay) * t,
      fx: ((bx - ax) / len) * cart.dir,
      fy: ((by - ay) / len) * cart.dir,
    };
  }
  /** 牛车道经过的格。 */
  cartLane(index: number): number[] {
    if (this.lanesDirty) this.refreshLanes();
    return this.cartPaths[index] ?? [];
  }

  // ───────────────────────── 修路 ─────────────────────────

  private canEdit() {
    return this.s.state === 'play' || this.s.state === 'reward';
  }
  private record(inverse: () => void) {
    if (this.stroke) this.stroke.push(inverse);
    else {
      this.undoStack.push([inverse]);
      if (this.undoStack.length > 200) this.undoStack.shift();
    }
  }
  /** 一次拖动算一步撤销：按下时 beginStroke，抬起时 endStroke。 */
  beginStroke() {
    this.endStroke();
    this.stroke = [];
  }
  endStroke() {
    if (this.stroke?.length) {
      this.undoStack.push(this.stroke);
      if (this.undoStack.length > 200) this.undoStack.shift();
    }
    this.stroke = null;
  }
  get canUndo() {
    return this.undoStack.length > 0 || !!this.stroke?.length;
  }
  /** 撤销上一步（修的退料，擦的修回来）。 */
  undo(): boolean {
    this.endStroke();
    if (!this.canEdit()) return false;
    const group = this.undoStack.pop();
    if (!group) return false;
    for (let i = group.length - 1; i >= 0; i--) group[i]!();
    this.touch();
    return true;
  }

  /** 这一格能不能修路（不看路砖够不够）。 */
  buildable(cell: number): Res {
    if (!this.inBounds(cell)) return no('bounds');
    if (this.buildingAt[cell]) return no('building');
    if (this.reserved[cell]) return no('reserved');
    if (!isLand(this.s.map.terrain[cell]!)) return no('terrain');
    return OK;
  }
  canRoad(cell: number): Res {
    if (!this.canEdit()) return no('state');
    const b = this.buildable(cell);
    if (!b.ok) return b;
    if (this.s.road[cell]) return no('exists');
    if (this.s.inv.bricks < 1) return no('noBricks');
    return OK;
  }
  /** 修一格土路，花 1 块路砖。 */
  addRoad(cell: number): Res {
    const r = this.canRoad(cell);
    if (!r.ok) return r;
    this.s.road[cell] = 1;
    this.s.inv.bricks--;
    this.touch();
    this.record(() => {
      if (this.s.road[cell] && !this.s.bridgeOf[cell]) this.eraseRoadRaw(cell);
    });
    return OK;
  }

  private eraseRoadRaw(cell: number) {
    const s = this.s;
    if (s.road[cell] === 2) s.inv.stones++;
    s.road[cell] = 0;
    s.inv.bricks++;
    const ci = s.chaupals.indexOf(cell);
    if (ci >= 0) {
      s.chaupals.splice(ci, 1);
      s.inv.chaupals++;
    }
  }
  private removeBridgeRaw(id: number) {
    const s = this.s;
    const i = s.bridges.findIndex((b) => b.id === id);
    if (i < 0) return;
    for (const c of s.bridges[i]!.cells) {
      s.road[c] = 0;
      s.bridgeOf[c] = 0;
    }
    s.bridges.splice(i, 1);
    s.inv.bridges++;
  }

  /**
   * 擦掉这一格上的东西：路（退路砖，石板也退）、歇脚亭、堤坝；点在桥上就拆整座桥（退桥）。全额退还。
   */
  erase(cell: number): Res {
    if (!this.canEdit()) return no('state');
    if (!this.inBounds(cell)) return no('bounds');
    const s = this.s;
    const bid = s.bridgeOf[cell]!;
    if (bid) {
      const br = { ...s.bridges.find((b) => b.id === bid)! };
      this.removeBridgeRaw(bid);
      this.touch();
      this.record(() => {
        if (s.inv.bridges < 1 || br.cells.some((c) => s.road[c])) return;
        s.inv.bridges--;
        s.bridges.push({ ...br, cells: br.cells.slice() });
        for (const c of br.cells) {
          s.road[c] = 3;
          s.bridgeOf[c] = br.id;
        }
      });
      return OK;
    }
    const road = s.road[cell]!;
    const dam = s.dam[cell]!;
    const chaupal = s.chaupals.includes(cell);
    if (!road && !dam) return no('nothing');
    if (road) this.eraseRoadRaw(cell);
    if (dam) {
      s.dam[cell] = 0;
      s.inv.dams++;
    }
    this.touch();
    this.record(() => {
      if (road && !s.road[cell] && s.inv.bricks >= 1 && this.buildable(cell).ok) {
        s.inv.bricks--;
        s.road[cell] = 1;
        if (road === 2 && s.inv.stones >= 1) {
          s.inv.stones--;
          s.road[cell] = 2;
        }
        if (chaupal && s.inv.chaupals >= 1) {
          s.inv.chaupals--;
          s.chaupals.push(cell);
        }
      }
      if (dam && !s.dam[cell] && s.inv.dams >= 1) {
        s.inv.dams--;
        s.dam[cell] = 1;
      }
    });
    return OK;
  }

  /** 从陆地格 from 朝 dir（DX4 下标）架桥会占哪些河格、落在哪；不成立返回 null。 */
  bridgeFrom(from: number, dir: number): { cells: number[]; to: number } | null {
    const { map, rect, road } = this.s;
    const span = bridgeSpan(this.w, this.h, map.terrain, rect, from, dir);
    if (!span) return null;
    if (!this.open(from) && !this.s.road[from]) return null;
    if (!this.open(span.to)) return null;
    if (this.reserved[from] || this.reserved[span.to]) return null;
    if (span.cells.some((c) => road[c])) return null;
    return span;
  }
  /** 在两个陆地格 a、b 之间架桥：必须同一行或同一列，中间是 1–3 格河。花 1 座桥。 */
  addBridge(a: number, b: number): Res {
    if (!this.canEdit()) return no('state');
    if (!this.inBounds(a) || !this.inBounds(b)) return no('bounds');
    const ax = a % this.w;
    const bx = b % this.w;
    const ay = (a - ax) / this.w;
    const by = (b - bx) / this.w;
    let dir = -1;
    if (ax === bx && ay !== by) dir = by > ay ? 2 : 0;
    else if (ay === by && ax !== bx) dir = bx > ax ? 1 : 3;
    if (dir < 0 || Math.abs(ax - bx) + Math.abs(ay - by) > BRIDGE_MAX + 1) return no('shape');
    const span = this.bridgeFrom(a, dir);
    if (!span || span.to !== b) return no('shape');
    if (this.s.inv.bridges < 1) return no('noItem');
    const s = this.s;
    const id = s.nextId++;
    s.inv.bridges--;
    s.bridges.push({ id, a, b, cells: span.cells.slice(), horiz: dir === 1 || dir === 3 });
    for (const c of span.cells) {
      s.road[c] = 3;
      s.bridgeOf[c] = id;
    }
    this.touch();
    this.record(() => this.removeBridgeRaw(id));
    return OK;
  }

  /** 把一格土路升级成石板路（花 1 块石板）。 */
  upgradeRoad(cell: number): Res {
    if (!this.canEdit()) return no('state');
    if (!this.inBounds(cell)) return no('bounds');
    const s = this.s;
    if (s.road[cell] === 2) return no('exists');
    if (s.road[cell] !== 1) return no('notRoad');
    if (s.inv.stones < 1) return no('noItem');
    s.inv.stones--;
    s.road[cell] = 2;
    this.touch();
    this.record(() => {
      if (s.road[cell] === 2) {
        s.road[cell] = 1;
        s.inv.stones++;
      }
    });
    return OK;
  }

  /** 在会被淹的格上筑堤坝（有没有路都行），这一格季风不淹。 */
  addDam(cell: number): Res {
    if (!this.canEdit()) return no('state');
    const b = this.buildable(cell);
    if (!b.ok) return b;
    const s = this.s;
    if (s.dam[cell]) return no('exists');
    if (!s.map.flood[cell]) return no('useless');
    if (s.inv.dams < 1) return no('noItem');
    s.inv.dams--;
    s.dam[cell] = 1;
    this.touch();
    this.record(() => {
      if (s.dam[cell]) {
        s.dam[cell] = 0;
        s.inv.dams++;
      }
    });
    return OK;
  }

  /** 在一格路上盖歇脚亭：周围 3 格内的目的地倒计时变长 50%。 */
  addChaupal(cell: number): Res {
    if (!this.canEdit()) return no('state');
    if (!this.inBounds(cell)) return no('bounds');
    const s = this.s;
    if (s.road[cell] !== 1 && s.road[cell] !== 2) return no('notRoad');
    if (s.chaupals.includes(cell)) return no('exists');
    if (s.inv.chaupals < 1) return no('noItem');
    s.inv.chaupals--;
    s.chaupals.push(cell);
    this.record(() => {
      const i = s.chaupals.indexOf(cell);
      if (i >= 0) {
        s.chaupals.splice(i, 1);
        s.inv.chaupals++;
      }
    });
    return OK;
  }

  /** 放一辆牛车：在路格 a、b 之间的最短路上来回跑，这一段变成牛车道（村民走得最快）。最长 12 格。 */
  addCart(a: number, b: number): Res {
    if (!this.canEdit()) return no('state');
    if (!this.inBounds(a) || !this.inBounds(b)) return no('bounds');
    const s = this.s;
    if (!s.road[a] || !s.road[b] || a === b) return no('notRoad');
    if (s.inv.carts < 1) return no('noItem');
    if (!this.passable(a) || !this.passable(b)) return no('noPath');
    const f = this.dijkstra(b, false);
    if (!Number.isFinite(f.dist[a]!)) return no('noPath');
    let len = 0;
    for (let c = a; c !== b; c = f.next[c]!) len++;
    if (len + 1 > CART_MAX) return no('tooLong');
    const id = s.nextId++;
    s.inv.carts--;
    s.carts.push({ id, a, b, pos: 0, dir: 1 });
    this.touch();
    this.record(() => this.removeCartRaw(id));
    return OK;
  }
  private removeCartRaw(id: number) {
    const i = this.s.carts.findIndex((c) => c.id === id);
    if (i < 0) return false;
    this.s.carts.splice(i, 1);
    this.s.inv.carts++;
    return true;
  }
  /** 收回一辆牛车（退回库存）。 */
  removeCart(id: number): Res {
    if (!this.canEdit()) return no('state');
    const cart = this.s.carts.find((c) => c.id === id);
    if (!cart) return no('nothing');
    const copy = { ...cart };
    this.removeCartRaw(id);
    this.touch();
    this.record(() => {
      if (this.s.inv.carts < 1) return;
      this.s.inv.carts--;
      this.s.carts.push(copy);
    });
    return OK;
  }

  /** 砍掉一格树林，变成能修路的草地。 */
  cutTree(cell: number): Res {
    if (!this.canEdit()) return no('state');
    if (!this.inBounds(cell)) return no('bounds');
    const s = this.s;
    if (s.map.terrain[cell] !== TREE) return no('terrain');
    if (s.inv.axes < 1) return no('noItem');
    s.inv.axes--;
    s.map.terrain[cell] = GRASS;
    this.touch();
    this.record(() => {
      if (s.map.terrain[cell] === GRASS && !s.road[cell] && !s.dam[cell]) {
        s.map.terrain[cell] = TREE;
        s.inv.axes++;
      }
    });
    return OK;
  }

  // ───────────────────────── Sun 道具 ─────────────────────────

  /** 请村长调解：所有目的地的需求减半、倒计时清零，继续。 */
  revive(): boolean {
    const s = this.s;
    if (s.state !== 'failed' && s.state !== 'play') return false;
    for (const st of s.sites) {
      st.demand = Math.floor(st.demand / 2);
      st.cd = 0;
      if (st.full) {
        st.full = false;
        this.ev.push({ type: 'countdownStop', site: st.id });
      }
    }
    s.revives++;
    s.state = 'play';
    s.failedSite = -1;
    this.ev.push({ type: 'revived' });
    return true;
  }
  /** +25 块路砖。 */
  extraRoads(n = EXTRA_ROADS): boolean {
    if (this.s.state === 'won') return false;
    this.s.inv.bricks += n;
    return true;
  }
  /** 季风护堤：下一次季风（正在预警的那次也算）整张图不淹。已经有一份没用掉时返回 false。 */
  monsoonShield(): boolean {
    const m = this.s.monsoon;
    if (this.s.state === 'won' || m.shield || !m.next) return false;
    m.shield = true;
    return true;
  }

  // ───────────────────────── 奖励卡 ─────────────────────────

  private rnd() {
    const [st, v] = rngStep(this.s.rng);
    this.s.rng = st;
    return v;
  }

  /** 给某种颜色再开一处目的地，放哪最好；没地方返回 null。 */
  findSiteSpot(color: number): { cell: number; dir: number } | null {
    const s = this.s;
    const { w, h } = this;
    const houses = s.houses.filter((x) => x.color === color);
    const sites = s.sites.filter((x) => x.color === color);
    if (!houses.length) return null;
    const open = new Uint8Array(w * h);
    for (let c = 0; c < w * h; c++) {
      open[c] = isLand(s.map.terrain[c]!) && !this.buildingAt[c] && !this.reserved[c] ? 1 : 0;
    }
    const before = components(w, h, s.rect, open).count;
    // 从同色人家门口出发，沿能修路的格（和已有的桥）能到哪
    const reach = new Uint8Array(w * h);
    const stack: number[] = [];
    for (const hs of houses) {
      if (!reach[hs.door]) {
        reach[hs.door] = 1;
        stack.push(hs.door);
      }
    }
    while (stack.length) {
      const c = stack.pop()!;
      const cx = c % w;
      const cy = (c - cx) / w;
      for (let d = 0; d < 8; d++) {
        const nx = cx + DX8[d]!;
        const ny = cy + DY8[d]!;
        if (!inRect(s.rect, nx, ny)) continue;
        const nc = ny * w + nx;
        if (reach[nc] || (!open[nc] && !s.bridgeOf[nc])) continue;
        if ((s.bridgeOf[nc] || s.bridgeOf[c]) && d & 1) continue;
        reach[nc] = 1;
        stack.push(nc);
      }
    }
    const cheb = (a: number, b: number) =>
      Math.max(Math.abs((a % w) - (b % w)), Math.abs(Math.floor(a / w) - Math.floor(b / w)));
    let best: { cell: number; dir: number } | null = null;
    let bestScore = Infinity;
    for (let y = s.rect.y0; y <= s.rect.y1; y++) {
      for (let x = s.rect.x0; x <= s.rect.x1; x++) {
        const c = y * w + x;
        if (!open[c] || s.road[c] || s.dam[c] || this.doorCells[c]) continue;
        if (s.map.terrain[c] !== GRASS) continue;
        if (sites.some((st) => cheb(st.cell, c) < 4)) continue;
        if (s.map.plots.some((p) => cheb(p.cell, c) < 2)) continue;
        if (s.sites.some((st) => cheb(st.cell, c) < 2)) continue;
        if (s.params.monsoonFirst > 0 && s.map.flood[c]) continue;
        let dir = -1;
        for (let d = 0; d < 4; d++) {
          const nx = x + DX4[d]!;
          const ny = y + DY4[d]!;
          if (!inRect(s.rect, nx, ny)) continue;
          const nc = ny * w + nx;
          if (!open[nc] || !reach[nc]) continue;
          if (s.params.monsoonFirst > 0 && s.map.flood[nc]) continue;
          if (dir < 0 || (s.road[nc] && !s.road[doorOf(w, c, dir)])) dir = d;
        }
        if (dir < 0) continue;
        // 离同色人家越近越好；离同色老目的地近的人家不那么需要它
        let score = 0;
        for (const hs of houses) {
          const old = sites.reduce((m, st) => Math.min(m, cheb(st.cell, hs.cell)), 99);
          score += Math.min(old, cheb(c, hs.cell));
        }
        if (score >= bestScore) continue;
        open[c] = 0;
        const ok = components(w, h, s.rect, open).count <= before;
        open[c] = 1;
        if (!ok) continue;
        bestScore = score;
        best = { cell: c, dir };
      }
    }
    return best;
  }

  private makeCards(): Card[] {
    const s = this.s;
    const pool: { card: Card; weight: number }[] = [];
    const add = (id: CardId, weight: number, extra: Partial<Card> = {}) =>
      pool.push({ card: { id, amount: CARD_AMOUNT[id], ...extra }, weight });
    add('bricks', 3);
    add('stone', 2);
    add('cart', 1.5);
    add('chaupal', 1.5);
    let river = false;
    let trees = 0;
    for (let y = s.rect.y0; y <= s.rect.y1; y++) {
      for (let x = s.rect.x0; x <= s.rect.x1; x++) {
        const t = s.map.terrain[y * this.w + x];
        if (t === RIVER) river = true;
        if (t === TREE) trees++;
      }
    }
    if (river) add('bridge', 2.5);
    if (river && s.params.monsoonFirst > 0) add('dam', 2);
    if (trees >= 3) add('axe', 1);
    if (s.sites.length < MAX_SITES + 3) {
      // 最挤的那种颜色
      let color = -1;
      let worst = 0;
      for (const col of s.params.palette) {
        const hs = s.houses.filter((x) => x.color === col).length;
        const st = s.sites.filter((x) => x.color === col).length;
        if (st && hs / st > worst) {
          worst = hs / st;
          color = col;
        }
      }
      const spot = color >= 0 && worst >= 2 ? this.findSiteSpot(color) : null;
      if (spot) add('site', 2.5, { color, cell: spot.cell, dir: spot.dir });
    }
    const out: Card[] = [];
    while (out.length < 3 && pool.length) {
      let total = 0;
      for (const p of pool) total += p.weight;
      let r = this.rnd() * total;
      let pick = pool.length - 1;
      for (let i = 0; i < pool.length; i++) {
        r -= pool[i]!.weight;
        if (r < 0) {
          pick = i;
          break;
        }
      }
      out.push(pool.splice(pick, 1)[0]!.card);
    }
    return out;
  }

  /** 每周三选一：选第 index 张（0–2）。选完逻辑继续走。 */
  chooseReward(index: number): boolean {
    const s = this.s;
    if (s.state !== 'reward' || !s.reward) return false;
    const card = s.reward[index];
    if (!card) return false;
    const inv = s.inv;
    switch (card.id) {
      case 'bricks':
        inv.bricks += card.amount;
        break;
      case 'bridge':
        inv.bridges += card.amount;
        break;
      case 'stone':
        inv.stones += card.amount;
        break;
      case 'cart':
        inv.carts += card.amount;
        break;
      case 'chaupal':
        inv.chaupals += card.amount;
        break;
      case 'axe':
        inv.axes += card.amount;
        break;
      case 'dam':
        inv.dams += card.amount;
        break;
      case 'site': {
        const cell = card.cell!;
        // 选卡前玩家可能在那格修了路：路退掉，目的地照盖
        if (s.road[cell] && !s.bridgeOf[cell]) this.eraseRoadRaw(cell);
        if (s.dam[cell]) {
          s.dam[cell] = 0;
          inv.dams++;
        }
        this.addSite(card.color!, cell, card.dir!);
        this.undoStack = [];
        this.stroke = null;
        break;
      }
    }
    s.reward = null;
    s.state = 'play';
    this.touch();
    this.ev.push({ type: 'rewardChosen', card });
    return true;
  }

  // ───────────────────────── 推进 ─────────────────────────

  /** 取走还没读的事件（修路、选卡、道具这些不经过 step 的操作产生的事件也在这）。 */
  drainEvents(): GameEvent[] {
    const out = this.ev;
    this.ev = [];
    return out;
  }

  /** 推进 dt 秒（暂停、选卡、失败、通关时不动），返回这段时间里发生的事件。 */
  step(dt: number): GameEvent[] {
    const s = this.s;
    if (s.state === 'play') {
      this.acc += Math.max(0, Math.min(dt, 1));
      while (this.acc >= s.dt - 1e-9 && s.state === 'play') {
        this.acc -= s.dt;
        this.tickOnce();
      }
      if (this.acc < 0) this.acc = 0;
    }
    return this.drainEvents();
  }

  private tickOnce() {
    const s = this.s;
    const dt = s.dt;
    s.ticks++;
    const day = Math.floor(s.ticks / this.tpd) + 1;
    if (day > s.day) {
      this.newDay(day);
      if (s.state !== 'play') return;
    }
    this.timed();
    this.spawnDemand(dt);
    if (s.ticks % Math.max(1, Math.round(0.2 / dt)) === 0) this.dispatch();
    for (const v of s.villagers) if (v.st !== HOME) this.moveVillager(v, dt);
    this.countdowns(dt);
    if (s.carts.length) this.moveCarts(dt);
  }

  private grants(day: number) {
    const s = this.s;
    for (const g of s.map.bridgeGrants) {
      if (g.day !== day) continue;
      s.inv.bridges += g.n;
      this.ev.push({ type: 'itemGranted', item: 'bridges', n: g.n });
      if (s.params.monsoonFirst > 0) {
        s.inv.dams += g.n * 2;
        this.ev.push({ type: 'itemGranted', item: 'dams', n: g.n * 2 });
      }
    }
  }

  private addSite(color: number, cell: number, dir: number) {
    const s = this.s;
    const id = s.sites.length;
    const site: Site = {
      id,
      color,
      cell,
      dir,
      door: doorOf(this.w, cell, dir),
      demand: 0,
      incoming: 0,
      spawnT: 0,
      cd: 0,
      full: false,
      served: 0,
    };
    s.sites.push(site);
    this.buildingAt[cell] = -(id + 1);
    this.reserved[cell] = 0;
    this.doorCells[site.door] = 1;
    site.spawnT = this.interval(site) * (0.6 + this.rnd() * 0.6);
    this.ev.push({ type: 'siteAdded', site: id });
  }

  private spawnPlots(day: number) {
    const s = this.s;
    // 先人家后目的地：同一天来的新颜色，目的地的间隔按“已经有人家”算
    const todays = s.map.plots.filter((p) => p.day === day);
    for (const p of todays) {
      if (p.kind !== 'house') continue;
      const id = s.houses.length;
      const house: House = {
        id,
        color: p.color,
        cell: p.cell,
        dir: p.dir,
        door: doorOf(this.w, p.cell, p.dir),
      };
      s.houses.push(house);
      this.buildingAt[p.cell] = id + 1;
      this.reserved[p.cell] = 0;
      const x = (p.cell % this.w) + 0.5;
      const y = Math.floor(p.cell / this.w) + 0.5;
      for (let i = 0; i < VILLAGERS_PER_HOUSE; i++) {
        s.villagers.push({
          id: s.villagers.length,
          house: id,
          color: p.color,
          st: HOME,
          site: -1,
          at: p.cell,
          to: -1,
          p: 0,
          wait: 0,
          x,
          y,
          fx: DX4[p.dir]!,
          fy: DY4[p.dir]!,
        });
      }
      this.ev.push({ type: 'houseAdded', house: id });
    }
    for (const p of todays) if (p.kind === 'site') this.addSite(p.color, p.cell, p.dir);
    if (todays.length) this.touch();
  }

  private newDay(day: number) {
    const s = this.s;
    s.day = day;
    const m = s.monsoon;
    if (m.active) {
      m.active = false;
      m.shielded = false;
      this.touch();
      this.ev.push({ type: 'monsoonEnd' });
    }
    if (s.params.goal.kind === 'days' && day > s.params.goal.days) {
      this.win();
      return;
    }
    s.inv.bricks += s.params.dailyBricks;
    const rect = rectAt(s.map.phases, day);
    if (
      rect.x0 !== s.rect.x0 ||
      rect.y0 !== s.rect.y0 ||
      rect.x1 !== s.rect.x1 ||
      rect.y1 !== s.rect.y1
    ) {
      s.rect = { ...rect };
      this.ev.push({ type: 'mapExpand', rect: { ...rect } });
    }
    this.grants(day);
    this.spawnPlots(day);
    this.ev.push({ type: 'dayStart', day, bricks: s.params.dailyBricks });
    if (m.next && day === m.next) {
      m.active = true;
      m.shielded = m.shield;
      m.shield = false;
      m.warned = false;
      m.next += s.params.monsoonEvery;
      this.touch();
      this.ev.push({
        type: 'monsoonStart',
        cells: m.shielded ? [] : this.floodCells(),
        shielded: m.shielded,
        seconds: DAY_SECS,
      });
    }
    if ((day - 1) % WEEK_DAYS === 0) {
      s.reward = this.makeCards();
      s.state = 'reward';
      this.ev.push({ type: 'weekReward', week: (day - 1) / WEEK_DAYS, options: s.reward });
    }
  }

  private win() {
    const s = this.s;
    s.state = 'won';
    this.ev.push({ type: 'won', stars: starsFor(s.revives), score: s.score });
  }

  /** 一天当中按时刻触发的事：季风预警、节庆开始 / 结束。 */
  private timed() {
    const s = this.s;
    const m = s.monsoon;
    const prog = (s.ticks % this.tpd) / this.tpd;
    if (m.next && !m.warned && !m.active && s.day + prog >= m.next - MONSOON_WARN_DAYS) {
      m.warned = true;
      this.ev.push({
        type: 'monsoonWarn',
        cells: this.floodCells(),
        inSeconds: (m.next - s.day - prog) * DAY_SECS,
        shielded: m.shield,
      });
    }
    const mela = s.mela;
    if (mela.active) {
      if (s.ticks >= mela.endTick) {
        mela.active = false;
        const bricks = Math.min(12, 2 + Math.floor(mela.served / 2));
        s.inv.bricks += bricks;
        this.ev.push({ type: 'melaEnd', color: mela.color, served: mela.served, bricks });
        mela.color = -1;
      }
    } else if (mela.next && s.day >= mela.next && prog >= 0.1) {
      mela.next += s.params.melaEvery;
      // 季风天不办节庆
      if (!m.active && s.sites.length) {
        const colors = [...new Set(s.sites.map((x) => x.color))].sort((a, b) => a - b);
        mela.color = colors[Math.floor(this.rnd() * colors.length)]!;
        mela.active = true;
        mela.served = 0;
        mela.endTick = s.ticks + Math.round(this.tpd * MELA_DAYS);
        this.ev.push({ type: 'melaStart', color: mela.color, seconds: MELA_DAYS * DAY_SECS });
      }
    }
  }

  /** 这处目的地现在平均多少秒冒一个需求（不含季风 / 节庆的倍率）。 */
  interval(site: Site) {
    const s = this.s;
    let houses = 0;
    let sites = 0;
    for (const hs of s.houses) if (hs.color === site.color) houses++;
    for (const st of s.sites) if (st.color === site.color) sites++;
    const rate = (Math.max(1, houses) * rateAt(s.params, s.day)) / Math.max(1, sites);
    return Math.max(MIN_INTERVAL, 1 / rate);
  }

  private spawnDemand(dt: number) {
    const s = this.s;
    const rain = s.monsoon.active ? MONSOON_DEMAND : 1;
    for (const site of s.sites) {
      const mult = rain * (s.mela.active && s.mela.color === site.color ? MELA_DEMAND : 1);
      site.spawnT -= dt * mult;
      if (site.spawnT > 0) continue;
      site.spawnT += this.interval(site) * (0.7 + this.rnd() * 0.6);
      if (site.demand >= DEMAND_CAP) continue;
      site.demand++;
      this.ev.push({ type: 'demandSpawned', site: site.id, demand: site.demand });
      if (site.demand >= DEMAND_CAP && !site.full) {
        site.full = true;
        this.ev.push({
          type: 'countdownStart',
          site: site.id,
          seconds: this.countdownOf(site) - site.cd,
        });
      }
    }
  }

  private countdowns(dt: number) {
    const s = this.s;
    for (const site of s.sites) {
      if (site.demand >= DEMAND_CAP) {
        site.cd += dt;
        if (site.cd >= this.countdownOf(site) && s.params.lenient) {
          const penalty = Math.min(s.score, RAGE_PENALTY);
          s.score -= penalty;
          site.demand = 0;
          site.cd = 0;
          site.full = false;
          this.ev.push({ type: 'siteAngry', site: site.id, penalty, score: s.score });
        } else if (site.cd >= this.countdownOf(site)) {
          s.state = 'failed';
          s.failedSite = site.id;
          this.ev.push({ type: 'siteFailed', site: site.id });
          return;
        }
      } else if (site.cd > 0) {
        // 缓过来以后，倒计时以两倍速度退回去
        site.cd = Math.max(0, site.cd - dt * 2);
      }
    }
  }

  /** 派人：越急的目的地越先挑，每轮每处挑一个沿路最近的同色空闲村民。 */
  private dispatch() {
    const s = this.s;
    const needy = s.sites.filter((x) => x.demand > x.incoming && this.passable(x.door));
    if (!needy.length) return;
    needy.sort(
      (a, b) => b.cd - a.cd || b.demand - b.incoming - (a.demand - a.incoming) || a.id - b.id,
    );
    let idle = 0;
    for (const v of s.villagers) if (v.st === HOME) idle++;
    let progress = true;
    while (progress && idle > 0) {
      progress = false;
      for (const site of needy) {
        if (site.demand <= site.incoming) continue;
        const f = this.field(site.door);
        let best: Villager | null = null;
        let bestD = Infinity;
        for (const v of s.villagers) {
          if (v.st !== HOME || v.color !== site.color) continue;
          const d = f.dist[s.houses[v.house]!.door]!;
          if (d < bestD) {
            bestD = d;
            best = v;
          }
        }
        if (!best) continue;
        best.st = OUT;
        best.site = site.id;
        best.at = s.houses[best.house]!.cell;
        best.to = -1;
        best.p = 0;
        site.incoming++;
        idle--;
        progress = true;
        this.ev.push({ type: 'villagerOut', villager: best.id, site: site.id });
      }
    }
  }

  /** 回家路上，下一格往哪走：≥0 是格子，-1 是没路。 */
  private backNext(v: Villager): number {
    const hs = this.s.houses[v.house]!;
    if (v.at === hs.door) return hs.cell;
    const b = this.buildingAt[v.at]!;
    if (b < 0) {
      const door = this.s.sites[-b - 1]!.door;
      if (door === hs.door) return door;
      return this.passable(door) && Number.isFinite(this.field(hs.door).dist[door]!) ? door : -1;
    }
    return this.field(hs.door).next[v.at]!;
  }

  private goHome(v: Villager, teleported: boolean) {
    const hs = this.s.houses[v.house]!;
    v.st = HOME;
    v.site = -1;
    v.at = hs.cell;
    v.to = -1;
    v.p = 0;
    v.x = (hs.cell % this.w) + 0.5;
    v.y = Math.floor(hs.cell / this.w) + 0.5;
    this.ev.push({ type: 'villagerHome', villager: v.id, teleported });
  }

  /** 站在一格上，决定接下来干什么。 */
  private decide(v: Villager) {
    const s = this.s;
    const hs = s.houses[v.house]!;
    if (v.st === OUT) {
      const site = s.sites[v.site]!;
      if (v.at === site.cell) {
        site.incoming = Math.max(0, site.incoming - 1);
        this.ev.push({ type: 'villagerArrived', villager: v.id, site: site.id });
        if (site.demand > 0) {
          site.demand--;
          site.served++;
          s.served++;
          const mela = s.mela.active && s.mela.color === site.color;
          const points = mela ? MELA_POINTS : 1;
          if (mela) s.mela.served++;
          s.score += points;
          this.ev.push({ type: 'served', site: site.id, villager: v.id, points, score: s.score });
          if (site.full && site.demand < DEMAND_CAP) {
            site.full = false;
            this.ev.push({ type: 'countdownStop', site: site.id });
          }
          if (s.params.goal.kind === 'serve' && s.served >= s.params.goal.count) this.win();
        }
        v.st = SERVING;
        v.wait = SERVE_SECS;
        return;
      }
      let next = -1;
      if (v.at === site.door) next = site.cell;
      else if (v.at === hs.cell) {
        if (this.passable(hs.door) && Number.isFinite(this.field(site.door).dist[hs.door]!)) {
          next = hs.door;
        }
      } else next = this.field(site.door).next[v.at]!;
      if (next >= 0) {
        v.to = next;
        return;
      }
      // 去不了了：放弃这一趟
      site.incoming = Math.max(0, site.incoming - 1);
      v.site = -1;
      if (v.at === hs.cell) {
        this.goHome(v, false);
        return;
      }
      v.st = BACK;
    }
    if (v.st === BACK) {
      if (v.at === hs.cell) {
        this.goHome(v, false);
        return;
      }
      const next = this.backNext(v);
      if (next >= 0) v.to = next;
      else {
        v.st = STUCK;
        v.wait = STUCK_SECS;
      }
    }
  }

  private moveVillager(v: Villager, dt: number) {
    let budget = dt;
    for (let guard = 0; guard < 8 && budget > 0; guard++) {
      if (v.st === HOME) return;
      if (v.st === SERVING) {
        v.wait -= budget;
        if (v.wait > 0) return;
        budget = -v.wait;
        v.wait = 0;
        v.st = BACK;
        v.site = -1;
        continue;
      }
      if (v.st === STUCK) {
        const next = this.backNext(v);
        if (next >= 0) {
          v.st = BACK;
          v.to = next;
          continue;
        }
        v.wait -= budget;
        if (v.wait <= 0) this.goHome(v, true);
        return;
      }
      if (v.to < 0) {
        this.decide(v);
        if (v.to < 0) continue;
      }
      const cost = this.segCost(v.at, v.to);
      const remain = (1 - v.p) * cost;
      if (budget < remain) {
        v.p += budget / cost;
        budget = 0;
      } else {
        budget -= remain;
        const from = v.at;
        v.at = v.to;
        v.to = -1;
        v.p = 0;
        this.face(v, from, v.at);
        this.decide(v);
        if (this.s.state !== 'play' && this.s.state !== 'failed') break;
      }
    }
    if (v.st === HOME) return;
    const ax = (v.at % this.w) + 0.5;
    const ay = Math.floor(v.at / this.w) + 0.5;
    if (v.to >= 0) {
      const bx = (v.to % this.w) + 0.5;
      const by = Math.floor(v.to / this.w) + 0.5;
      v.x = ax + (bx - ax) * v.p;
      v.y = ay + (by - ay) * v.p;
      this.face(v, v.at, v.to);
    } else {
      v.x = ax;
      v.y = ay;
    }
  }
  private face(v: Villager, from: number, to: number) {
    const dx = (to % this.w) - (from % this.w);
    const dy = Math.floor(to / this.w) - Math.floor(from / this.w);
    const len = Math.hypot(dx, dy);
    if (len > 0) {
      v.fx = dx / len;
      v.fy = dy / len;
    }
  }

  private moveCarts(dt: number) {
    if (this.lanesDirty) this.refreshLanes();
    const carts = this.s.carts;
    for (let i = 0; i < carts.length; i++) {
      const cart = carts[i]!;
      const last = (this.cartPaths[i]?.length ?? 0) - 1;
      if (last < 1) {
        cart.pos = 0;
        cart.dir = 1;
        continue;
      }
      cart.pos += cart.dir * SPEED.cart * dt;
      if (cart.pos >= last) {
        cart.pos = last;
        cart.dir = -1;
      } else if (cart.pos <= 0) {
        cart.pos = 0;
        cart.dir = 1;
      }
    }
  }
}
