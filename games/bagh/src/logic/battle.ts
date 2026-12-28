/**
 * Bagh Bachao 的一局（纯逻辑，不依赖 Phaser）。
 *
 * 菜园 5 行 × 7 列。害虫从右边进来沿自己那一行往左爬，碰到作物就停下来啃；爬过最左边扣一条命。
 * 玩家用水从种子盘里拿种子种下（1 级），把两棵同种同级的作物拖到一起合成高一级。
 * 100 关版新增：每种害虫有自己的行为、Boss 技能、打虫掉落的道具（collect 捡）、陷阱（tapTrap 点 / 拖走躲）。
 * 固定步长推进，同一个种子 + 同样的操作，结果完全一样（掉落、陷阱、Boss 技能都用这一局自己的 rng）。
 */
import {
  ItemBag,
  DropMeter,
  bandOf,
  makeRng,
  starsFor,
  upMult,
  type Rng,
} from '../../../_kit/src/td';
import {
  AURA_REACH,
  AURA_SLOW,
  BOSSES,
  BOSS_PHASES,
  BREED_CAP,
  BREED_EVERY,
  BREED_HP,
  CELLS,
  COLS,
  COST,
  CRATE_WATER,
  DROP_FX,
  INSTANT,
  cooldownOf,
  DROP_MAX,
  DROP_MINION,
  DROP_RATE,
  DROP_TIME,
  FORMS,
  GAS_TIME,
  HEARTS,
  LEAK_X,
  MAX_LEVEL,
  MITE_EVERY,
  PECK_TIME,
  PEST,
  PEST_CAP,
  PLANTS,
  PREP_TIME,
  RAIN,
  RAIN_EVERY,
  REROLL_COST,
  ROWS,
  SLIME_SLOW,
  SLIME_TIME,
  SPAWN_X,
  SPLIT_INTO,
  START_WATER,
  TRAP_EVERY,
  TRAP_FX,
  TRAP_JITTER,
  TRAP_MAX,
  TRAY,
  UNLOCK,
  type DropId,
  type PestId,
  type PlantId,
  type TrapKind,
} from './defs';
import { dropsOf, endlessBase, endlessWave, trapsOf, type StageDef, type Wave } from './stage';

export const TICK = 0.05;
export const WAVE_REST = 3;
export const WAVE_PATIENCE = 14;
const SLOW_TIME = 3;
const FREEZE_TIME = 1;
const BURN_TIME = 2;
const VULN_TIME = 3;
const MIN_DAMAGE = 0.25;

export interface Plant {
  type: PlantId;
  level: number;
  hp: number;
  maxHp: number;
  cd: number;
  fired: number;
}

interface Dot {
  key: string;
  dps: number;
  until: number;
}

export interface Pest {
  id: number;
  type: PestId;
  row: number;
  /** 头（最左端）所在的横坐标，单位是格。 */
  x: number;
  hp: number;
  maxHp: number;
  armor: number;
  bite: number;
  hpUnit: number;
  biteUnit: number;
  slow: number;
  slowUntil: number;
  frozenUntil: number;
  vuln: number;
  vulnUntil: number;
  dots: Dot[];
  hopped: boolean;
  /** 正在啃哪一格（-1 = 没在啃）；鹦鹉啄的时候也是这一格。 */
  biting: number;
  /** 还在场上（死了或漏进屋 = false）。 */
  alive: boolean;
  /** 是 Boss。 */
  boss: boolean;
  /** Boss 的狂暴版（第二次出场）。 */
  enraged: boolean;
  /** Boss 阶段 1–3（血量到 66% → 2，到 33% → 3）；小怪恒为 1。 */
  phase: number;
  /** 在地下（鼹鼠 / 鼹鼠头领 / 白蚁女王钻地时）：不可被任何作物和道具打到，界面画成土包。 */
  under: boolean;
  /** Boss 钻地到几时（battle.time 比它小 = 还在地下）。 */
  underUntil: number;
  /** 切叶蚁的叶盾还能挡几下辣椒（0 = 没盾）。 */
  guard: number;
  /** 大锹甲冲锋的演出到几时（位置是瞬间变的，界面在这之前画冲刺）。 */
  dashUntil: number;
  /** 巨蜗牛缩壳无敌到几时（期间不动不啃、不受任何伤害）。 */
  shellUntil: number;
  /** 现在是不是在空中（moth 一直是；parrot 落下来啄的时候是 false）。空中的 parrot 椰子砸不到。 */
  flying: boolean;
  /** 鹦鹉正在啄哪一格（-1 = 没在啄）、啄到几时、是否已经啄过。 */
  peck: number;
  peckUntil: number;
  pecked: boolean;
  /** 是波次表里排好的虫（false = 繁殖 / 召唤出来的，不算进度）。 */
  sched: boolean;
  /** 技能计时器（倒数，秒）。 */
  t1: number;
  t2: number;
  /** 蜗牛上一次留黏液的格子。 */
  lastCell: number;
}

/** 场上的一个掉落道具。 */
export interface Drop {
  id: number;
  type: DropId;
  row: number;
  x: number;
  born: number;
  /** battle.time 到这个数还没捡就消失。 */
  until: number;
}

/** 场上的一个陷阱。 */
export interface Trap {
  id: number;
  kind: TrapKind;
  /** warn = 预警中还没生效；on = 生效中。 */
  state: 'warn' | 'on';
  /** weed / hole 所在的格子（别的 = -1）。 */
  cell: number;
  /** frost 标的格子（别的为空）。 */
  cells: number[];
  /** hail 标的行（别的 = -1）。 */
  row: number;
  /** warn 状态：几时生效。 */
  at: number;
  /** on 状态：几时自己结束。 */
  until: number;
  /** 还要点几下（weed / hole）。 */
  taps: number;
}

/**
 * 害虫和 Boss 的技能名（skill 事件的 skill 字段）。每种技能事件带的字段：
 * slime {cell, secs}：蜗牛 / 巨蜗牛进了一个新格子，这格有黏液
 * breed {ids:[新蚜虫]}｜peck {cell, secs}：鹦鹉落下来啄｜gas {cells, secs}：臭虫死时的臭气
 * spawn {ids, rows}：白蚁兵 / 白蚁女王放小白蚁（ids 和 rows 一一对应）
 * charge {x: 冲完的位置, cell: 咬到的格子，没咬到 = -1}｜summon {ids, rows}：大锹甲叫甲虫 / 鼹鼠头领带鼹鼠
 * shell {secs, heal: 回了多少血}｜shift {from, to: 行, x: 换行后的位置}｜swarm {ids, rows}
 * quake {cells, secs}｜frostWarn {cells, in: 几秒后落下}｜frost {cells, secs}｜hail {row, cells: 被砸到的格子}
 */
export type SkillName =
  | 'slime'
  | 'breed'
  | 'peck'
  | 'gas'
  | 'spawn'
  | 'charge'
  | 'summon'
  | 'shell'
  | 'shift'
  | 'swarm'
  | 'quake'
  | 'frostWarn'
  | 'frost'
  | 'hail';

export type BattleEvent =
  /** x = 出生位置（从入口进来的是 SPAWN_X；繁殖 / 召唤的在场内）。 */
  | { k: 'spawn'; id: number; type: PestId; row: number; x: number; enraged?: boolean }
  | { k: 'shot'; cell: number; type: PlantId; level: number; targets: number[]; x?: number }
  | { k: 'water'; cell: number; amount: number; healed: number[] }
  | { k: 'die'; id: number; type: PestId; row: number; x: number; drop: number }
  | { k: 'eaten'; cell: number; type: PlantId; level: number; boom: boolean }
  | { k: 'hop'; id: number }
  | { k: 'leak'; id: number; type: PestId; hearts: number }
  | { k: 'wave'; index: number; boss: boolean }
  | { k: 'waveClear'; index: number }
  | { k: 'won'; stars: number }
  | { k: 'lost' }
  /** 掉了一个道具（位置 = 虫死的地方）。 */
  | { k: 'drop'; id: number; type: DropId; row: number; x: number }
  /** 道具进了道具包（点的或到时自己飞进去），count = 这种现在有几个；bucket 直接入账，紧跟一条 use。 */
  | { k: 'pick'; id: number; type: DropId; count: number }
  /**
   * 捡到并生效。各道具带的字段：
   * bucket {amount} ｜ khaad {cells, secs} ｜ spray {row, targets} ｜ scare {row, targets, secs} ｜
   * rain {amount, cells} ｜ thanda {targets, secs} ｜ dawa {hearts}（满心时 {amount}）｜
   * golden {cell, level}（没有能升的作物时 {amount}）。
   */
  | {
      k: 'use';
      id: number;
      type: DropId;
      targets?: number[];
      cells?: number[];
      cell?: number;
      row?: number;
      amount?: number;
      hearts?: number;
      level?: number;
      secs?: number;
    }
  /** 陷阱预警：hail {row}，frost {cells}。 */
  | { k: 'trapWarn'; id: number; kind: TrapKind; in: number; row?: number; cells?: number[] }
  /** 陷阱生效：weed/hole {cell, taps}，hail {row, cells=被砸到的格子}，wind {secs}，frost {cells=冻住的格子, secs}。 */
  | {
      k: 'trap';
      id: number;
      kind: TrapKind;
      cell?: number;
      cells?: number[];
      row?: number;
      taps?: number;
      secs?: number;
    }
  | { k: 'trapTap'; id: number; left: number }
  | { k: 'trapEnd'; id: number; kind: TrapKind }
  /** 害虫 / Boss 放技能，id = 放技能的那只。各技能带的字段见 SkillName 的注释。 */
  | {
      k: 'skill';
      id: number;
      skill: SkillName;
      cell?: number;
      cells?: number[];
      row?: number;
      rows?: number[];
      from?: number;
      to?: number;
      x?: number;
      ids?: number[];
      secs?: number;
      in?: number;
      heal?: number;
    }
  /** Boss 血量到 66% / 33%，进入第 2 / 3 阶段。 */
  | { k: 'phase'; id: number; phase: number }
  /** 叶盾挡下一发辣椒，guard = 还剩几下。 */
  | { k: 'block'; id: number; guard: number }
  | { k: 'guardBreak'; id: number }
  /** 钻地（under=true）/ 钻出来（under=false，这时 Pest.x 是钻出来的位置）。 */
  | { k: 'burrow'; id: number; under: boolean; row: number; x: number };

export interface BattleOptions {
  /** 每种作物的工坊等级，顺序同 PLANTS。 */
  levels: readonly number[];
  seed: number;
  unlockStage?: number;
  endlessAnchor?: number;
}

export type DragResult = 'move' | 'merge' | 'swap' | null;
export const cellOf = (row: number, col: number) => row * COLS + col;
export const rowOf = (cell: number) => Math.floor(cell / COLS);
export const colOf = (cell: number) => cell % COLS;

/** 以 cell 为中心的 3×3（出界的不算）。 */
export function around(cell: number): number[] {
  const out: number[] = [];
  const r0 = rowOf(cell);
  const c0 = colOf(cell);
  for (let r = r0 - 1; r <= r0 + 1; r++)
    for (let c = c0 - 1; c <= c0 + 1; c++)
      if (r >= 0 && r < ROWS && c >= 0 && c < COLS) out.push(cellOf(r, c));
  return out;
}

export class Battle {
  readonly grid: (Plant | null)[] = new Array(CELLS).fill(null);
  readonly pests: Pest[] = [];
  readonly tray: PlantId[] = [];
  /** 场上还没捡的道具（最多 DROP_MAX 个）。 */
  readonly drops: Drop[] = [];
  /** 场上的陷阱（预警中的 + 生效中的）。 */
  readonly traps: Trap[] = [];
  /** 每格的状态（下标 = cell，值 = battle.time 到几时为止）：黏液（出手慢）、被震晕/熏到（不能出手）、冻住（不能出手）。 */
  readonly slimeUntil: number[] = new Array(CELLS).fill(0);
  readonly stunUntil: number[] = new Array(CELLS).fill(0);
  readonly frostUntil: number[] = new Array(CELLS).fill(0);
  /** 每格现在是不是在霜虫的光环里（每 tick 更新）。 */
  readonly chilled: boolean[] = new Array(CELLS).fill(false);
  /** 肥料的加速到几时。 */
  boostUntil = 0;
  /** 大风把种子盘锁到几时（期间不能种、不能换盘）。 */
  trayLockUntil = 0;
  water = START_WATER;
  hearts = HEARTS;
  time = 0;
  state: 'play' | 'won' | 'lost' = 'play';
  waveIndex = 0;
  waveTime = -PREP_TIME;
  kills = 0;
  wavesCleared = 0;
  revives = 0;
  crates = 0;
  /** 捡了几个道具、点掉了几个陷阱（结算页可以显示）。 */
  collected = 0;
  itemsUsed = 0;
  /** 攒着的道具和冷却（界面读 bag.count / bag.share / bag.seen）。 */
  readonly bag = new ItemBag<DropId>();
  trapsCleared = 0;
  readonly endless: boolean;
  readonly pool: PlantId[];
  /** 这一局的段（无尽 = 基准关所在段）、掉落池、陷阱池。 */
  readonly band: number;
  readonly dropPool: readonly DropId[];
  readonly trapPool: readonly TrapKind[];

  private wave: Wave;
  private hpUnit: number;
  private biteUnit: number;
  private spawnIdx = 0;
  private acc = 0;
  private rainT = RAIN_EVERY;
  private nextId = 1;
  private nextThing = 1;
  private events: BattleEvent[] = [];
  private mult: number[];
  private rng: Rng;
  private readonly total: number;
  private schedKills = 0;
  private meter = new DropMeter(DROP_RATE);
  private trapT: number;
  /** 这一局第一波不出陷阱（第 1 关整关不出）。 */
  private readonly calmFirst: boolean;
  private readonly noTraps: boolean;
  /** Boss 预警过、还没落下的冰冻。 */
  private pendingFrost: { at: number; cells: number[]; secs: number; src: number }[] = [];

  constructor(
    readonly stage: StageDef,
    private readonly opts: BattleOptions,
  ) {
    this.rng = makeRng(opts.seed);
    this.endless = opts.endlessAnchor !== undefined;
    this.mult = PLANTS.map((_, i) => upMult(opts.levels[i] ?? 0));
    const at = opts.unlockStage ?? stage.n;
    this.pool = PLANTS.filter((p) => UNLOCK[p] <= at);
    if (this.endless) {
      const first = endlessWave(opts.endlessAnchor!, 0, opts.seed);
      this.wave = first.wave;
      this.hpUnit = first.hpUnit;
      this.biteUnit = first.biteUnit;
      this.total = Infinity;
      const base = endlessBase(opts.endlessAnchor!);
      this.band = bandOf(base);
      this.dropPool = dropsOf(base);
      this.trapPool = trapsOf(base);
      this.calmFirst = true;
      this.noTraps = false;
    } else {
      this.wave = stage.waves[0]!;
      this.hpUnit = stage.hpUnit;
      this.biteUnit = stage.biteUnit;
      this.total = stage.waves.reduce((s, w) => s + w.spawns.length, 0);
      this.band = stage.band ?? bandOf(stage.n);
      this.dropPool = stage.drops ?? dropsOf(stage.n);
      this.trapPool = stage.traps ?? trapsOf(stage.n);
      this.calmFirst = stage.n % 10 === 1;
      this.noTraps = stage.n === 1;
    }
    this.trapT = TRAP_EVERY * 0.6;
    // 开局的种子盘一定有水罐和辣椒，免得第一手就没法玩
    this.tray.push('mirchi', 'matka');
    while (this.tray.length < TRAY) this.tray.push(this.rng.pick(this.pool));
  }

  // ───────────── 玩家操作 ─────────────

  private multOf(type: PlantId) {
    return this.mult[PLANTS.indexOf(type)]!;
  }

  private make(type: PlantId, level: number): Plant {
    const form = FORMS[type][level - 1]!;
    const hp = form.hp * this.multOf(type);
    return {
      type,
      level,
      hp,
      maxHp: hp,
      cd: type === 'matka' ? form.interval * 0.6 : 0.4,
      fired: 0,
    };
  }

  /** 这一格被杂草占着（不能种、不能拖进来）。 */
  blocked(cell: number) {
    for (const t of this.traps) if (t.kind === 'weed' && t.cell === cell) return true;
    return false;
  }

  /** 种子盘现在是不是被大风锁着。 */
  get trayLocked() {
    return this.time < this.trayLockUntil;
  }

  /** 种子盘第 i 格能不能放到这一格（空地，或同种 1 级作物上直接合成）。 */
  canPlant(i: number, cell: number) {
    const type = this.tray[i];
    if (this.state !== 'play' || !type || cell < 0 || cell >= CELLS || this.water < COST[type])
      return false;
    if (this.trayLocked || this.blocked(cell)) return false;
    const there = this.grid[cell];
    return !there || (there.type === type && there.level === 1);
  }

  /** 把种子盘第 i 格的种子种到 cell。种在同种 1 级作物上 = 直接合成 2 级。 */
  plant(i: number, cell: number): 'plant' | 'merge' | null {
    if (!this.canPlant(i, cell)) return null;
    const type = this.tray[i]!;
    this.water -= COST[type];
    const there = this.grid[cell];
    this.grid[cell] = this.make(type, there ? 2 : 1);
    this.tray[i] = this.rng.pick(this.pool);
    return there ? 'merge' : 'plant';
  }

  /** 花一点水把种子盘全换掉。 */
  reroll() {
    if (this.state !== 'play' || this.water < REROLL_COST || this.trayLocked) return false;
    this.water -= REROLL_COST;
    for (let i = 0; i < TRAY; i++) this.tray[i] = this.rng.pick(this.pool);
    return true;
  }

  canMerge(from: number, to: number) {
    const a = this.grid[from];
    const b = this.grid[to];
    return (
      !!a && !!b && from !== to && a.type === b.type && a.level === b.level && a.level < MAX_LEVEL
    );
  }

  /** 把 from 的作物拖到 to：空地 = 移栽；同种同级 = 合成；否则交换。长了杂草的格子拖不进去。 */
  drag(from: number, to: number): DragResult {
    if (this.state !== 'play' || from === to || to < 0 || to >= CELLS) return null;
    const a = this.grid[from];
    if (!a || this.blocked(to)) return null;
    const b = this.grid[to];
    if (!b) {
      this.grid[to] = a;
      this.grid[from] = null;
      return 'move';
    }
    if (this.canMerge(from, to)) {
      this.grid[from] = null;
      this.grid[to] = this.make(b.type, b.level + 1);
      this.grid[to]!.cd = 0;
      return 'merge';
    }
    this.grid[to] = a;
    this.grid[from] = b;
    return 'swap';
  }

  /** 铲掉一棵（地满了腾位置用）。 */
  dig(cell: number) {
    if (this.state !== 'play' || !this.grid[cell]) return false;
    this.grid[cell] = null;
    return true;
  }

  /** 水桶（Sun 道具）。 */
  crate() {
    if (this.state !== 'play') return false;
    this.water += CRATE_WATER;
    this.crates++;
    return true;
  }

  /** 复活（Sun 道具）：回满生命，赶走地里的小虫，把 Boss 推回门口。 */
  revive() {
    if (this.state !== 'lost') return false;
    this.state = 'play';
    this.hearts = HEARTS;
    this.revives++;
    for (let i = this.pests.length - 1; i >= 0; i--) {
      const p = this.pests[i]!;
      if (p.boss) {
        p.x = SPAWN_X - 1;
        p.biting = -1;
        if (p.under) {
          p.under = false;
          this.events.push({ k: 'burrow', id: p.id, under: false, row: p.row, x: p.x });
        }
      } else {
        p.alive = false;
        this.pests.splice(i, 1);
      }
    }
    return true;
  }

  /** 马上捡起场上的一个道具（不点它也会到时自己飞进道具包）。不在了返回 false。 */
  collect(dropId: number): boolean {
    if (this.state !== 'play') return false;
    const at = this.drops.findIndex((d) => d.id === dropId);
    if (at < 0) return false;
    this.pickUp(this.drops.splice(at, 1)[0]!);
    return true;
  }

  private pickUp(d: Drop) {
    this.collected++;
    const instant = INSTANT.has(d.type);
    const count = instant ? 0 : this.bag.add(d.type);
    this.events.push({ k: 'pick', id: d.id, type: d.type, count });
    if (instant) this.applyDrop(d.id, d.type);
  }

  /**
   * 道具现在能不能用：none 没有｜cd 冷却中｜wait 用了也没效果（没害虫、满心、没有作物可升），不让浪费。
   */
  itemState(type: DropId): 'ok' | 'none' | 'cd' | 'wait' {
    if (!this.bag.count(type)) return 'none';
    if (this.bag.left(type, this.time) > 0) return 'cd';
    switch (type) {
      case 'spray':
      case 'scare':
      case 'thanda':
        return this.busiestRow() >= 0 ? 'ok' : 'wait';
      case 'khaad':
        return this.grid.some((p) => p) ? 'ok' : 'wait';
      case 'dawa':
        return this.hearts < HEARTS ? 'ok' : 'wait';
      case 'golden':
        return this.grid.some((p) => p && p.level < MAX_LEVEL) ? 'ok' : 'wait';
      default:
        return 'ok';
    }
  }

  /** 用掉道具包里的一个，立刻生效，然后这种道具进入冷却。 */
  useItem(type: DropId): boolean {
    if (this.state !== 'play' || this.itemState(type) !== 'ok') return false;
    this.bag.spend(type, this.time, cooldownOf(type, this.band));
    this.itemsUsed++;
    this.applyDrop(this.nextThing++, type);
    return true;
  }

  /** 点一下陷阱（杂草 / 地洞）。点够次数就清掉。别的陷阱点了没用，返回 false。 */
  tapTrap(trapId: number): boolean {
    if (this.state !== 'play') return false;
    const t = this.traps.find((x) => x.id === trapId);
    if (!t || t.state !== 'on' || t.taps <= 0) return false;
    t.taps--;
    this.events.push({ k: 'trapTap', id: t.id, left: t.taps });
    if (t.taps === 0) {
      this.trapsCleared++;
      this.endTrap(t);
    }
    return true;
  }

  // ───────────── 推进 ─────────────

  step(dt: number): BattleEvent[] {
    this.acc += dt;
    while (this.acc >= TICK - 1e-9 && this.state === 'play') {
      this.acc -= TICK;
      this.tick();
    }
    if (this.state !== 'play') this.acc = 0;
    const out = this.events;
    this.events = [];
    return out;
  }

  /** 这一关打了多少（只数波次表里排好的虫，繁殖 / 召唤出来的不算）。 */
  get progress() {
    if (this.endless) return 1;
    return this.total ? Math.min(1, this.schedKills / this.total) : 0;
  }

  get stars() {
    return starsFor(this.hearts, HEARTS);
  }

  get score() {
    if (this.endless) return this.wavesCleared * 100 + Math.min(99, this.kills % 100);
    return this.state === 'won' ? this.stars * 1000 + this.hearts * 100 : 0;
  }

  get wavesTotal() {
    return this.endless ? Infinity : this.stage.waves.length;
  }

  /**
   * 接下来 seconds 秒内会从哪几行进来什么虫（界面在行尾画预警，让玩家来得及补种）。
   * 休息时间里能看到下一波的开头。
   */
  incoming(seconds: number): { row: number; type: PestId; in: number }[] {
    const out: { row: number; type: PestId; in: number }[] = [];
    const spawns = this.wave.spawns;
    for (let i = this.spawnIdx; i < spawns.length; i++) {
      const wait = spawns[i]!.t - this.waveTime;
      if (wait > seconds) break;
      out.push({ row: spawns[i]!.row, type: spawns[i]!.type, in: Math.max(0, wait) });
    }
    return out;
  }

  /** 这棵作物当前单次命中的伤害（给界面显示）。 */
  damageOf(p: Plant) {
    return FORMS[p.type][p.level - 1]!.dmg * this.multOf(p.type);
  }

  /** Boss 预警过、还没落下的冰冻区域（at = 几时落下）。陷阱的预警看 traps 里 state='warn' 的。 */
  get frostWarnings(): readonly { at: number; cells: readonly number[] }[] {
    return this.pendingFrost;
  }

  /** 这一格的作物现在能不能出手（没被震晕 / 熏到 / 冻住）。 */
  canAct(cell: number) {
    return this.time >= this.stunUntil[cell]! && this.time >= this.frostUntil[cell]!;
  }

  /** 这一格的作物现在的出手速度倍率（1 = 正常；肥料 ×1.5，黏液 ×0.6，霜虫光环 ×0.65）。 */
  rateOf(cell: number) {
    let r = 1;
    if (this.time < this.boostUntil) r *= 1 + DROP_FX.khaadBoost;
    if (this.time < this.slimeUntil[cell]!) r *= 1 - SLIME_SLOW;
    if (this.chilled[cell]) r *= 1 - AURA_SLOW;
    return r;
  }

  private tick() {
    this.time += TICK;
    this.rainT -= TICK;
    if (this.rainT <= 0) {
      this.rainT += RAIN_EVERY;
      this.water += RAIN;
    }
    this.runWave();
    this.tickDrops();
    this.tickTraps();
    this.movePests();
    if (this.state !== 'play') return;
    this.actPlants();
    this.tickDots();
    this.checkWaveEnd();
  }

  private runWave() {
    this.waveTime += TICK;
    if (this.waveTime < 0) return;
    if (this.spawnIdx === 0 && this.waveTime < TICK * 1.5) {
      this.events.push({ k: 'wave', index: this.waveIndex, boss: this.wave.boss });
    }
    const spawns = this.wave.spawns;
    while (this.spawnIdx < spawns.length && spawns[this.spawnIdx]!.t <= this.waveTime) {
      const s = spawns[this.spawnIdx]!;
      const p = this.spawn(s.type, s.row, SPAWN_X, this.hpUnit, this.biteUnit, !!s.enraged);
      p.sched = true;
      this.spawnIdx++;
    }
  }

  private spawn(
    type: PestId,
    row: number,
    x: number,
    hpUnit: number,
    biteUnit: number,
    enraged = false,
  ) {
    const def = PEST[type];
    const boss = def.boss === true;
    const hp =
      def.hp * hpUnit * (boss && enraged ? BOSSES[type as keyof typeof BOSSES].enrageHp : 1);
    const p: Pest = {
      id: this.nextId++,
      type,
      row,
      x,
      hp,
      maxHp: hp,
      armor: def.armor * hpUnit,
      bite: def.bite * biteUnit,
      hpUnit,
      biteUnit,
      slow: 0,
      slowUntil: 0,
      frozenUntil: 0,
      vuln: 0,
      vulnUntil: 0,
      dots: [],
      hopped: type !== 'hopper',
      biting: -1,
      alive: true,
      boss,
      enraged: boss && enraged,
      phase: 1,
      under: type === 'mole',
      underUntil: 0,
      guard: def.guard ?? 0,
      dashUntil: 0,
      shellUntil: 0,
      flying: !!def.fly,
      peck: -1,
      peckUntil: 0,
      pecked: false,
      sched: false,
      t1: 0,
      t2: 0,
      lastCell: -1,
    };
    this.initTimers(p);
    this.pests.push(p);
    const ev: BattleEvent = { k: 'spawn', id: p.id, type, row, x };
    if (p.enraged) ev.enraged = true;
    this.events.push(ev);
    if (p.under) this.events.push({ k: 'burrow', id: p.id, under: true, row, x });
    return p;
  }

  private initTimers(p: Pest) {
    switch (p.type) {
      case 'aphid':
        p.t1 = BREED_EVERY;
        break;
      case 'termite':
        p.t1 = MITE_EVERY;
        break;
      case 'stag':
        p.t1 = BOSSES.stag.chargeEvery;
        p.t2 = BOSSES.stag.summonEvery * 0.6;
        break;
      case 'ghonga':
        p.t1 = BOSSES.ghonga.shellEvery;
        break;
      case 'tiddi':
        p.t1 = BOSSES.tiddi.shiftEvery;
        p.t2 = BOSSES.tiddi.swarmEvery * 0.5;
        break;
      case 'surang':
        p.t1 = BOSSES.surang.burrowEvery;
        break;
      case 'pala':
        p.t1 = BOSSES.pala.frostEvery * 0.7;
        p.t2 = BOSSES.pala.hailEvery;
        break;
      case 'deemak':
        p.t1 = BOSSES.deemak.miteEvery * 0.5;
        break;
      default:
        break;
    }
  }

  /** 场上还能不能再生小虫。 */
  private room() {
    return this.pests.length < PEST_CAP;
  }

  private skill(
    p: Pest,
    skill: SkillName,
    data: Partial<Extract<BattleEvent, { k: 'skill' }>> = {},
  ) {
    this.events.push({ ...data, k: 'skill', id: p.id, skill });
  }

  // ───────────── 害虫 ─────────────

  private movePests() {
    for (const p of [...this.pests]) {
      if (!p.alive) continue;
      this.tickPest(p);
      if (this.state !== 'play') return;
    }
    this.landFrost();
  }

  private speedOf(p: Pest) {
    const slow = this.time < p.slowUntil ? p.slow : 0;
    const haste = p.type === 'deemak' && p.phase >= 3 ? 1 + BOSSES.deemak.haste : 1;
    return PEST[p.type].speed * (1 - slow) * haste;
  }

  private tickPest(p: Pest) {
    const def = PEST[p.type];
    p.biting = -1;
    if (this.time < p.frozenUntil) return;
    if (p.boss) this.bossTick(p);
    else this.critterTick(p);
    if (!p.alive || this.time < p.shellUntil) return;
    if (p.under) {
      this.underTick(p);
      return;
    }
    const col = Math.floor(p.x);
    const cell = col >= 0 && col < COLS ? cellOf(p.row, col) : -1;
    if ((p.type === 'snail' || p.type === 'ghonga') && cell >= 0) {
      // 黏液：踩着的格子一直续 5 秒；每进一个新格子发一次 skill 事件
      this.slimeUntil[cell] = this.time + SLIME_TIME;
      if (cell !== p.lastCell) {
        p.lastCell = cell;
        this.skill(p, 'slime', { cell, secs: SLIME_TIME });
      }
    }
    if (p.type === 'parrot' && this.parrotTick(p, col)) return;
    const plant = cell >= 0 && !def.fly ? this.grid[cell] : null;
    if (plant) {
      if (!p.hopped) {
        // 蚱蜢：第一次碰到作物直接跳过去
        p.hopped = true;
        p.x = col - 0.02;
        this.events.push({ k: 'hop', id: p.id });
        return;
      }
      p.biting = cell;
      plant.hp -= p.bite * TICK;
      const form = FORMS[plant.type][plant.level - 1]!;
      if (form.thorns) {
        // 反伤不吃护甲
        p.hp -= form.thorns * this.multOf(plant.type) * TICK;
        if (p.hp <= 0) this.kill(p);
      }
      if (plant.hp <= 0) this.eaten(cell, plant);
      return;
    }
    p.x -= this.speedOf(p) * TICK;
    if (p.x <= LEAK_X) this.leak(p);
  }

  private leak(p: Pest) {
    this.pests.splice(this.pests.indexOf(p), 1);
    p.alive = false;
    this.hearts = p.boss ? 0 : this.hearts - 1;
    this.events.push({ k: 'leak', id: p.id, type: p.type, hearts: Math.max(0, this.hearts) });
    if (this.hearts <= 0) {
      this.hearts = 0;
      this.state = 'lost';
      this.events.push({ k: 'lost' });
    }
  }

  /** 鹦鹉：飞到本行（它左边）等级最高的作物上啄 PECK_TIME 秒，然后一路飞走。返回 true = 这一拍不往前飞。 */
  private parrotTick(p: Pest, col: number) {
    if (p.peck >= 0) {
      const pl = this.grid[p.peck];
      if (!pl || this.time >= p.peckUntil) {
        p.peck = -1;
        p.pecked = true;
        p.flying = true;
        return false;
      }
      p.biting = p.peck;
      pl.hp -= p.bite * TICK;
      if (pl.hp <= 0) this.eaten(p.peck, pl);
      return true;
    }
    if (p.pecked || col < 0 || col >= COLS) return false;
    let best = -1;
    let lv = 0;
    for (let c = col; c >= 0; c--) {
      const pl = this.grid[cellOf(p.row, c)];
      if (pl && pl.level > lv) {
        lv = pl.level;
        best = c;
      }
    }
    if (best !== col) return false;
    p.peck = cellOf(p.row, col);
    p.peckUntil = this.time + PECK_TIME;
    p.flying = false;
    p.biting = p.peck;
    this.skill(p, 'peck', { cell: p.peck, secs: PECK_TIME });
    return true;
  }

  /** 小怪的定时技能：蚜虫繁殖、白蚁兵放小白蚁。 */
  private critterTick(p: Pest) {
    if (p.type === 'aphid') {
      p.t1 -= TICK;
      if (p.t1 > 0) return;
      p.t1 += BREED_EVERY;
      let same = 0;
      for (const o of this.pests) if (o.type === 'aphid' && o.row === p.row) same++;
      if (same >= BREED_CAP || !this.room() || p.hp < 0.12 * p.hpUnit || p.x > COLS) return;
      const child = this.spawn('aphid', p.row, Math.min(SPAWN_X, p.x + 0.45), p.hpUnit, p.biteUnit);
      child.hp = child.maxHp = p.hp * BREED_HP;
      this.skill(p, 'breed', { ids: [child.id] });
    } else if (p.type === 'termite') {
      p.t1 -= TICK;
      if (p.t1 > 0) return;
      p.t1 += MITE_EVERY;
      if (!this.room() || p.x > COLS) return;
      const up = p.row > 0;
      const down = p.row < ROWS - 1;
      const row =
        up && down ? p.row + (this.rng.next() < 0.5 ? -1 : 1) : up ? p.row - 1 : p.row + 1;
      const child = this.spawn('mite', row, p.x, p.hpUnit, p.biteUnit);
      this.skill(p, 'spawn', { ids: [child.id], rows: [row] });
    }
  }

  /** 地下：鼹鼠钻过本行最右边那棵作物再往左半格钻出来；Boss 钻地按时间。 */
  private underTick(p: Pest) {
    if (p.boss) {
      const cfg = p.type === 'deemak' ? BOSSES.deemak : BOSSES.surang;
      // 地下最多钻到离屋子 0.3 格（已经更近了就原地不动，不会被拉回来）
      if (p.x > 0.3) p.x = Math.max(0.3, p.x - (cfg.burrowDist / cfg.burrowTime) * TICK);
      if (this.time < p.underUntil) return;
      this.emerge(p);
      const cells = around(cellOf(p.row, Math.max(0, Math.min(COLS - 1, Math.floor(p.x)))));
      for (const c of cells)
        this.stunUntil[c] = Math.max(this.stunUntil[c]!, this.time + cfg.quakeStun);
      this.skill(p, 'quake', { cells, secs: cfg.quakeStun });
      if (p.type === 'surang' && p.enraged) {
        const ids: number[] = [];
        const rows: number[] = [];
        for (let i = 0; i < BOSSES.surang.moles && this.room(); i++) {
          let row = p.row + (i % 2 === 0 ? -1 : 1);
          if (row < 0 || row >= ROWS) row = p.row + (i % 2 === 0 ? 1 : -1);
          const m = this.spawn('mole', row, Math.min(SPAWN_X, p.x + 0.4), p.hpUnit, p.biteUnit);
          ids.push(m.id);
          rows.push(row);
        }
        if (ids.length) this.skill(p, 'summon', { ids, rows });
      }
      return;
    }
    p.x -= PEST[p.type].speed * TICK;
    // 本行最右边那棵作物（每拍重新看：它在地下时玩家往前面补一棵，它就提前钻出来）
    let col = -1;
    for (let c = COLS - 1; c >= 0; c--)
      if (this.grid[cellOf(p.row, c)]) {
        col = c;
        break;
      }
    // 这一行没有作物：一进地就钻出来；否则钻到最右边那棵的左边半格（已经过了就立刻出来）
    if (col < 0 ? p.x <= COLS - 0.6 : p.x <= Math.max(0.2, col - 0.5)) this.emerge(p);
  }

  private emerge(p: Pest) {
    p.under = false;
    p.hopped = true;
    this.events.push({ k: 'burrow', id: p.id, under: false, row: p.row, x: p.x });
  }

  // ───────────── Boss ─────────────

  private bossTick(p: Pest) {
    // 血量到 66% / 33%：进阶段，各掉一个道具
    while (p.phase <= BOSS_PHASES.length && p.hp <= p.maxHp * BOSS_PHASES[p.phase - 1]!) {
      p.phase++;
      this.events.push({ k: 'phase', id: p.id, phase: p.phase });
      this.addDrop(p.row, p.x, true);
      if (p.type === 'tiddi') this.swarm(p, [0, 1, 2, 3, 4], BOSSES.tiddi.phasePerRow);
      if (p.type === 'deemak') p.t1 = 2;
    }
    if (p.under || this.time < p.shellUntil) return;
    p.t1 -= TICK;
    p.t2 -= TICK;
    switch (p.type) {
      case 'stag': {
        const cfg = BOSSES.stag;
        if (p.t1 <= 0) {
          p.t1 += cfg.chargeEvery;
          this.charge(p);
        }
        if (p.enraged && p.t2 <= 0) {
          p.t2 += cfg.summonEvery;
          const ids: number[] = [];
          const rows: number[] = [];
          for (let i = 0; i < cfg.summonCount && this.room(); i++) {
            let row = p.row + (i % 2 === 0 ? -1 : 1);
            if (row < 0 || row >= ROWS) row = p.row + (i % 2 === 0 ? 1 : -1);
            const x = Math.min(SPAWN_X, p.x + 1 + 0.35 * i);
            ids.push(this.spawn('beetle', row, x, p.hpUnit, p.biteUnit).id);
            rows.push(row);
          }
          if (ids.length) this.skill(p, 'summon', { ids, rows });
        }
        break;
      }
      case 'ghonga': {
        const cfg = BOSSES.ghonga;
        if (p.t1 <= 0 && p.x <= COLS) {
          p.t1 += cfg.shellEvery;
          p.shellUntil = this.time + cfg.shellTime;
          let heal = 0;
          if (p.enraged) {
            heal = Math.min(p.maxHp - p.hp, p.maxHp * cfg.shellHeal);
            p.hp += heal;
          }
          this.skill(p, 'shell', { secs: cfg.shellTime, heal });
        }
        break;
      }
      case 'tiddi': {
        const cfg = BOSSES.tiddi;
        if (p.t1 <= 0) {
          p.t1 += cfg.shiftEvery;
          const from = p.row;
          const others: number[] = [];
          for (let r = 0; r < ROWS; r++) if (r !== from && Math.abs(r - from) <= 2) others.push(r);
          p.row = this.rng.pick(others);
          // 换行是飞过去的：顺势往前扑一小段（挡在面前的作物拦不住它）
          if (p.x <= COLS && p.x > 0.5) p.x = Math.max(0.5, p.x - cfg.shiftHop);
          this.skill(p, 'shift', { from, to: p.row, x: p.x });
        }
        if (p.t2 <= 0) {
          p.t2 += cfg.swarmEvery;
          const rows = [0, 1, 2, 3, 4];
          while (rows.length > cfg.swarmRows) rows.splice(this.rng.int(rows.length), 1);
          this.swarm(p, rows, cfg.swarmPerRow);
        }
        break;
      }
      case 'surang':
        if (p.t1 <= 0) {
          p.t1 += BOSSES.surang.burrowEvery;
          this.burrow(p, BOSSES.surang.burrowTime);
        }
        break;
      case 'pala': {
        const cfg = BOSSES.pala;
        if (p.t1 <= 0) {
          p.t1 += cfg.frostEvery;
          this.frostWarn(p, cfg.frostWarn, cfg.frostTime);
        }
        if (p.enraged && p.t2 <= 0) {
          p.t2 += cfg.hailEvery;
          const row = this.plantedRow();
          if (row >= 0) this.skill(p, 'hail', { row, cells: this.hailRow(row, cfg.hailDmg) });
        }
        break;
      }
      case 'deemak': {
        const cfg = BOSSES.deemak;
        if (p.t1 > 0) break;
        if (p.phase === 1) {
          p.t1 += cfg.miteEvery;
          const ids: number[] = [];
          const rows: number[] = [];
          for (let r = 0; r < ROWS && this.room(); r++) {
            ids.push(this.spawn('mite', r, Math.min(SPAWN_X, p.x), p.hpUnit, p.biteUnit).id);
            rows.push(r);
          }
          if (ids.length) this.skill(p, 'spawn', { ids, rows });
        } else if (p.phase === 2) {
          p.t1 += cfg.burrowEvery;
          this.burrow(p, cfg.burrowTime);
        } else {
          p.t1 += cfg.frostEvery;
          this.frostWarn(p, cfg.frostWarn, cfg.frostTime);
        }
        break;
      }
      default:
        break;
    }
  }

  /** 大锹甲冲锋：瞬间往前 chargeDist 格，路上第一棵作物挡住它并挨一口重咬。 */
  private charge(p: Pest) {
    const cfg = BOSSES.stag;
    const to = Math.min(p.x, Math.max(0.3, p.x - cfg.chargeDist));
    let hit = -1;
    for (let c = Math.min(COLS - 1, Math.floor(p.x)); c >= Math.max(0, Math.floor(to)); c--) {
      if (!this.grid[cellOf(p.row, c)]) continue;
      hit = cellOf(p.row, c);
      p.x = Math.min(p.x, c + 0.9);
      break;
    }
    if (hit < 0) p.x = to;
    p.dashUntil = this.time + 0.35;
    this.skill(p, 'charge', { x: p.x, cell: hit });
    const pl = hit >= 0 ? this.grid[hit] : null;
    if (pl) {
      pl.hp -= p.bite * cfg.chargeBite;
      if (pl.hp <= 0) this.eaten(hit, pl);
    }
  }

  private swarm(p: Pest, rows: number[], perRow: number) {
    const ids: number[] = [];
    const out: number[] = [];
    for (const r of rows)
      for (let i = 0; i < perRow && this.room(); i++) {
        ids.push(this.spawn('locust', r, SPAWN_X + 0.4 * i, p.hpUnit, p.biteUnit).id);
        out.push(r);
      }
    if (ids.length) this.skill(p, 'swarm', { ids, rows: out });
  }

  private burrow(p: Pest, secs: number) {
    p.under = true;
    p.underUntil = this.time + secs;
    this.events.push({ k: 'burrow', id: p.id, under: true, row: p.row, x: p.x });
  }

  /** 预警一块 3×3（以随机一棵作物为中心），warn 秒后把这些格子冻 secs 秒。冻的是格子，拖走能躲。 */
  private frostWarn(p: Pest, warn: number, secs: number) {
    const planted: number[] = [];
    for (let c = 0; c < CELLS; c++) if (this.grid[c]) planted.push(c);
    if (!planted.length) return;
    const cells = around(this.rng.pick(planted));
    this.pendingFrost.push({ at: this.time + warn, cells, secs, src: p.id });
    this.skill(p, 'frostWarn', { cells, in: warn });
  }

  private landFrost() {
    for (let i = this.pendingFrost.length - 1; i >= 0; i--) {
      const f = this.pendingFrost[i]!;
      if (this.time < f.at) continue;
      this.pendingFrost.splice(i, 1);
      for (const c of f.cells)
        this.frostUntil[c] = Math.max(this.frostUntil[c]!, this.time + f.secs);
      this.events.push({ k: 'skill', id: f.src, skill: 'frost', cells: f.cells, secs: f.secs });
    }
  }

  /** 随机一行有作物的（没有 = -1）。 */
  private plantedRow() {
    const rows: number[] = [];
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++)
        if (this.grid[cellOf(r, c)]) {
          rows.push(r);
          break;
        }
    return rows.length ? this.rng.pick(rows) : -1;
  }

  /** 冰雹砸一整行：每棵掉 share × 最大血量。返回被砸到的格子。 */
  private hailRow(row: number, share: number) {
    const cells: number[] = [];
    for (let c = 0; c < COLS; c++) {
      const cell = cellOf(row, c);
      const pl = this.grid[cell];
      if (!pl) continue;
      cells.push(cell);
      pl.hp -= pl.maxHp * share;
      if (pl.hp <= 0) this.eaten(cell, pl);
    }
    return cells;
  }

  // ───────────── 作物 ─────────────

  private eaten(cell: number, plant: Plant) {
    this.grid[cell] = null;
    const form = FORMS[plant.type][plant.level - 1]!;
    this.events.push({
      k: 'eaten',
      cell,
      type: plant.type,
      level: plant.level,
      boom: form.boom > 0,
    });
    if (form.boom) {
      const dmg = form.boom * this.multOf(plant.type);
      const r = rowOf(cell);
      const cx = colOf(cell) + 0.5;
      for (const p of [...this.pests]) {
        if (Math.abs(p.row - r) <= 1 && Math.abs(p.x - cx) <= 1.6) this.hit(p, dmg);
      }
    }
  }

  /** 这一行里在作物前方（含正在啃它的）的害虫，近的在前。地下的选不中。 */
  private ahead(row: number, col: number): Pest[] {
    const out: Pest[] = [];
    for (const p of this.pests)
      if (p.row === row && !p.under && p.x >= col - 0.1 && p.x <= COLS + 0.2) out.push(p);
    return out.sort((a, b) => a.x - b.x || a.id - b.id);
  }

  private markChill() {
    this.chilled.fill(false);
    for (const p of this.pests) {
      if (p.type !== 'frostbug') continue;
      const col = Math.floor(p.x);
      for (let k = 1; k <= AURA_REACH; k++) {
        const c = col - k;
        if (c >= 0 && c < COLS) this.chilled[cellOf(p.row, c)] = true;
      }
    }
  }

  private actPlants() {
    this.markChill();
    for (let cell = 0; cell < CELLS; cell++) {
      const pl = this.grid[cell];
      if (!pl) continue;
      const form = FORMS[pl.type][pl.level - 1]!;
      if (form.regen && pl.hp < pl.maxHp)
        pl.hp = Math.min(pl.maxHp, pl.hp + pl.maxHp * form.regen * TICK);
      if (pl.type === 'kaddu') continue;
      if (!this.canAct(cell)) continue;
      if (pl.cd > 0) pl.cd -= TICK * this.rateOf(cell);
      if (pl.cd > 0) continue;
      const row = rowOf(cell);
      const col = colOf(cell);
      if (pl.type === 'matka') {
        pl.cd += form.interval;
        this.water += form.water;
        const healed: number[] = [];
        if (form.heal) {
          for (const [dr, dc] of [
            [0, 1],
            [0, -1],
            [1, 0],
            [-1, 0],
          ] as const) {
            const r = row + dr;
            const c = col + dc;
            if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
            const o = this.grid[cellOf(r, c)];
            if (!o || o.hp >= o.maxHp) continue;
            o.hp = Math.min(o.maxHp, o.hp + o.maxHp * form.heal);
            healed.push(cellOf(r, c));
          }
        }
        this.events.push({ k: 'water', cell, amount: form.water, healed });
        continue;
      }
      const dmg = form.dmg * this.multOf(pl.type);
      const targets: number[] = [];
      let at: number | undefined;
      if (pl.type === 'haldi') {
        const cx = col + 0.5;
        const near = this.pests.filter(
          (p) =>
            !p.under && Math.abs(p.row - row) <= form.rows && Math.abs(p.x - cx) <= form.radius,
        );
        if (!near.length) {
          pl.cd = 0;
          continue;
        }
        for (const p of near) {
          targets.push(p.id);
          if (form.vuln) {
            p.vuln = Math.max(this.time < p.vulnUntil ? p.vuln : 0, form.vuln);
            p.vulnUntil = this.time + VULN_TIME;
          }
          this.hit(p, dmg);
        }
      } else {
        let lane = this.ahead(row, col);
        // 椰子砸不到飞着的鹦鹉
        if (pl.type === 'nariyal') lane = lane.filter((p) => !(p.type === 'parrot' && p.flying));
        if (!lane.length) {
          pl.cd = 0;
          continue;
        }
        if (pl.type === 'mirchi') {
          for (let i = 0; i < form.shots; i++) {
            const alive = lane.filter((p) => p.alive && !p.under);
            const p = alive[0];
            if (!p) break;
            targets.push(p.id);
            const behind = alive[1];
            if (p.guard > 0) {
              // 叶盾挡下这一发（穿透也被挡住）
              p.guard--;
              this.events.push({ k: 'block', id: p.id, guard: p.guard });
              if (p.guard === 0) this.events.push({ k: 'guardBreak', id: p.id });
              continue;
            }
            this.hit(p, dmg);
            if (form.burn && p.alive) this.addDot(p, `m${cell}`, dmg * form.burn, BURN_TIME);
            if (form.pierce && behind) this.hit(behind, dmg * form.pierce);
          }
        } else if (pl.type === 'pudina') {
          const fresh = lane.filter((p) => this.time >= p.slowUntil);
          const picks = form.lane ? lane : [fresh[0] ?? lane[0]!];
          const freeze = form.freezeEvery > 0 && (pl.fired + 1) % form.freezeEvery === 0;
          for (const p of picks) {
            targets.push(p.id);
            // 霜虫不怕凉：减速无效（冻结照常）
            if (p.type !== 'frostbug') {
              p.slow = Math.max(
                this.time < p.slowUntil ? p.slow : 0,
                p.boss ? form.slow / 2 : form.slow,
              );
              p.slowUntil = this.time + SLOW_TIME;
            }
            if (freeze)
              p.frozenUntil = Math.max(
                p.frozenUntil,
                this.time + (p.boss ? FREEZE_TIME / 2 : FREEZE_TIME),
              );
            this.hit(p, dmg);
          }
        } else {
          // nariyal：第一个砸最近的，第二个砸这一行血最多的
          for (let i = 0; i < form.shots; i++) {
            const alive = lane.filter((p) => p.alive && !p.under);
            let aim = alive[0];
            if (!aim) break;
            if (i > 0) for (const p of alive) if (p.hp > aim.hp) aim = p;
            targets.push(aim.id);
            at = aim.x;
            const ax = aim.x;
            for (const p of [...this.pests]) {
              const dr = Math.abs(p.row - row);
              if (dr > 1 || (dr === 1 && !form.side) || Math.abs(p.x - ax) > form.splash) continue;
              if (p.under || (p.type === 'parrot' && p.flying)) continue;
              if (form.stun && !p.boss)
                p.frozenUntil = Math.max(p.frozenUntil, this.time + form.stun);
              this.hit(p, dr === 0 ? dmg : dmg * form.side);
            }
          }
        }
      }
      pl.cd += form.interval;
      pl.fired++;
      this.events.push({ k: 'shot', cell, type: pl.type, level: pl.level, targets, x: at });
    }
  }

  private addDot(p: Pest, key: string, dps: number, time: number) {
    const old = p.dots.find((d) => d.key === key);
    if (old) {
      old.dps = Math.max(old.dps, dps);
      old.until = this.time + time;
    } else p.dots.push({ key, dps, until: this.time + time });
  }

  /** 打一下。地下的、缩壳的打不动。 */
  private hit(p: Pest, raw: number) {
    if (!p.alive || p.under || this.time < p.shellUntil) return;
    let dmg = Math.max(raw * MIN_DAMAGE, raw - p.armor);
    if (this.time < p.vulnUntil) dmg *= 1 + p.vuln;
    p.hp -= dmg;
    if (p.hp <= 0) this.kill(p);
  }

  private tickDots() {
    for (const p of [...this.pests]) {
      if (!p.alive || !p.dots.length) continue;
      let dps = 0;
      for (let j = p.dots.length - 1; j >= 0; j--) {
        if (p.dots[j]!.until <= this.time) p.dots.splice(j, 1);
        else dps += p.dots[j]!.dps;
      }
      if (!dps || p.under || this.time < p.shellUntil) continue;
      p.hp -= dps * TICK * (this.time < p.vulnUntil ? 1 + p.vuln : 1);
      if (p.hp <= 0) this.kill(p);
    }
  }

  private kill(p: Pest) {
    const at = this.pests.indexOf(p);
    if (at < 0) return;
    this.pests.splice(at, 1);
    p.hp = 0;
    p.alive = false;
    const def = PEST[p.type];
    this.water += def.drop;
    this.kills++;
    if (p.sched) this.schedKills++;
    this.events.push({ k: 'die', id: p.id, type: p.type, row: p.row, x: p.x, drop: def.drop });
    if (p.type === 'cater') {
      for (let i = 0; i < SPLIT_INTO; i++) {
        const larva = this.spawn('larva', p.row, p.x + 0.25 * i, p.hpUnit, p.biteUnit);
        larva.hopped = true;
      }
    }
    if (p.type === 'stink') {
      // 臭气：周围 3×3 的作物 GAS_TIME 秒不能出手
      const cells = around(cellOf(p.row, Math.max(0, Math.min(COLS - 1, Math.floor(p.x)))));
      for (const c of cells) this.stunUntil[c] = Math.max(this.stunUntil[c]!, this.time + GAS_TIME);
      this.skill(p, 'gas', { cells, secs: GAS_TIME });
    }
    // 掉落：Boss 必掉；小怪按保底概率（场上满了就不掉）
    if (p.boss) this.addDrop(p.row, p.x, true);
    else if (this.dropPool.length && this.drops.length < DROP_MAX) {
      const weight = def.minion || !p.sched ? DROP_MINION : 1;
      if (this.meter.roll(this.rng.next(), weight)) this.addDrop(p.row, p.x, false);
    }
  }

  // ───────────── 掉落道具 ─────────────

  private addDrop(row: number, x: number, forced: boolean) {
    if (!this.dropPool.length) return;
    if (this.drops.length >= DROP_MAX) {
      if (!forced) return;
      // Boss 的掉落一定要出：最早的那个先收进道具包
      this.pickUp(this.drops.shift()!);
    }
    const d: Drop = {
      id: this.nextThing++,
      type: this.rng.pick(this.dropPool),
      row,
      x: Math.max(0.3, Math.min(COLS - 0.3, x)),
      born: this.time,
      until: this.time + DROP_TIME,
    };
    this.drops.push(d);
    this.events.push({ k: 'drop', id: d.id, type: d.type, row: d.row, x: d.x });
  }

  private tickDrops() {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!;
      if (this.time < d.until) continue;
      this.drops.splice(i, 1);
      this.pickUp(d);
    }
  }

  /** 害虫最多的那一行（地下的不算；一样多取靠上的；一只都没有 = -1）。 */
  busiestRow() {
    const n = new Array<number>(ROWS).fill(0);
    for (const p of this.pests) if (!p.under) n[p.row]!++;
    let best = -1;
    for (let r = 0; r < ROWS; r++) if (n[r]! > 0 && (best < 0 || n[r]! > n[best]!)) best = r;
    return best;
  }

  private plantCells() {
    const cells: number[] = [];
    for (let c = 0; c < CELLS; c++) if (this.grid[c]) cells.push(c);
    return cells;
  }

  private applyDrop(id: number, type: DropId) {
    const band = this.band;
    const bucket = () => {
      const amount = DROP_FX.bucket(band);
      this.water += amount;
      this.events.push({ k: 'use', id, type, amount });
    };
    switch (type) {
      case 'bucket':
        bucket();
        break;
      case 'khaad': {
        const cells = this.plantCells();
        for (const c of cells) this.grid[c]!.hp = this.grid[c]!.maxHp;
        this.boostUntil = this.time + DROP_FX.khaadTime;
        this.events.push({ k: 'use', id, type, cells, secs: DROP_FX.khaadTime });
        break;
      }
      case 'spray': {
        const row = this.busiestRow();
        const targets: number[] = [];
        const dmg = DROP_FX.spray(band) * this.hpUnit;
        for (const p of [...this.pests]) {
          if (p.row !== row || p.under) continue;
          targets.push(p.id);
          this.hit(p, dmg);
        }
        this.events.push({ k: 'use', id, type, row, targets });
        break;
      }
      case 'scare': {
        const row = this.busiestRow();
        const targets: number[] = [];
        for (const p of this.pests) {
          if (p.row !== row || p.under) continue;
          targets.push(p.id);
          // Boss 吓不退，只是慢一点
          if (!p.boss) p.x = Math.min(SPAWN_X, p.x + DROP_FX.scarePush);
          if (p.peck >= 0) {
            p.peck = -1;
            p.pecked = true;
            p.flying = true;
          }
          p.slow = Math.max(
            this.time < p.slowUntil ? p.slow : 0,
            DROP_FX.scareSlow * (p.boss ? 0.5 : 1),
          );
          p.slowUntil = this.time + DROP_FX.scareTime;
        }
        this.events.push({ k: 'use', id, type, row, targets, secs: DROP_FX.scareTime });
        break;
      }
      case 'rain': {
        const amount = DROP_FX.rain(band);
        this.water += amount;
        const cells = this.plantCells();
        for (const c of cells) {
          const pl = this.grid[c]!;
          pl.hp = Math.min(pl.maxHp, pl.hp + pl.maxHp * DROP_FX.rainHeal);
        }
        this.events.push({ k: 'use', id, type, amount, cells });
        break;
      }
      case 'thanda': {
        const secs = DROP_FX.thanda(band);
        const targets: number[] = [];
        for (const p of this.pests) {
          targets.push(p.id);
          p.frozenUntil = Math.max(p.frozenUntil, this.time + (p.boss ? secs / 2 : secs));
        }
        this.events.push({ k: 'use', id, type, targets, secs });
        break;
      }
      case 'dawa':
        if (this.hearts < HEARTS) {
          this.hearts++;
          this.events.push({ k: 'use', id, type, hearts: this.hearts });
        } else bucket();
        break;
      case 'golden': {
        const cells = this.plantCells().filter((c) => this.grid[c]!.level < MAX_LEVEL);
        if (!cells.length) {
          bucket();
          break;
        }
        const cell = this.rng.pick(cells);
        const old = this.grid[cell]!;
        this.grid[cell] = this.make(old.type, old.level + 1);
        this.grid[cell]!.cd = 0;
        this.events.push({ k: 'use', id, type, cell, level: old.level + 1 });
        break;
      }
    }
  }

  // ───────────── 陷阱 ─────────────

  private tickTraps() {
    for (const t of [...this.traps]) {
      if (t.state === 'warn') {
        if (this.time >= t.at) this.fireTrap(t);
        continue;
      }
      if (t.kind === 'hole') {
        const pl = this.grid[t.cell];
        if (pl) {
          pl.hp -= pl.maxHp * TRAP_FX.holeDps * TICK;
          if (pl.hp <= 0) this.eaten(t.cell, pl);
        }
      }
      if (this.time >= t.until) this.endTrap(t);
    }
    if (this.noTraps || !this.trapPool.length) return;
    // 只在波次进行中计时；每段第一关（和无尽）的第一波不出
    if (this.waveTime < 0 || (this.calmFirst && this.waveIndex === 0)) return;
    if (this.spawnIdx >= this.wave.spawns.length && !this.pests.length) return;
    this.trapT -= TICK;
    if (this.trapT > 0) return;
    if (this.traps.length < TRAP_MAX && this.startTrap(this.rng.pick(this.trapPool)))
      this.trapT = TRAP_EVERY + this.rng.range(-TRAP_JITTER, TRAP_JITTER);
    else this.trapT = 3;
  }

  /** 出一个陷阱；这种陷阱现在没地方出（没空格 / 没作物）就返回 false。 */
  private startTrap(kind: TrapKind) {
    const t: Trap = {
      id: this.nextThing++,
      kind,
      state: 'on',
      cell: -1,
      cells: [],
      row: -1,
      at: this.time,
      until: this.time,
      taps: 0,
    };
    const taken = (c: number) => this.traps.some((x) => x.cell === c || x.cells.includes(c));
    switch (kind) {
      case 'weed': {
        // 长在玩家会用到的空格上（最右一列是害虫入口，不长）
        const free: number[] = [];
        for (let c = 0; c < CELLS; c++)
          if (!this.grid[c] && colOf(c) < COLS - 1 && !taken(c)) free.push(c);
        if (!free.length) return false;
        t.cell = this.rng.pick(free);
        t.taps = TRAP_FX.weedTaps;
        t.until = this.time + TRAP_FX.weedTime;
        this.events.push({ k: 'trap', id: t.id, kind, cell: t.cell, taps: t.taps });
        break;
      }
      case 'hole': {
        const cells = this.plantCells().filter((c) => !taken(c));
        if (!cells.length) return false;
        t.cell = this.rng.pick(cells);
        t.taps = TRAP_FX.holeTaps;
        t.until = this.time + TRAP_FX.holeTime;
        this.events.push({ k: 'trap', id: t.id, kind, cell: t.cell, taps: t.taps });
        break;
      }
      case 'wind': {
        for (let i = 0; i < TRAY; i++) this.tray[i] = this.rng.pick(this.pool);
        this.trayLockUntil = this.time + TRAP_FX.windLock;
        t.until = this.trayLockUntil;
        this.events.push({ k: 'trap', id: t.id, kind, secs: TRAP_FX.windLock });
        break;
      }
      case 'hail': {
        const row = this.plantedRow();
        if (row < 0) return false;
        t.state = 'warn';
        t.row = row;
        t.at = this.time + TRAP_FX.hailWarn;
        this.events.push({ k: 'trapWarn', id: t.id, kind, in: TRAP_FX.hailWarn, row });
        break;
      }
      case 'frost': {
        const cells = this.plantCells().filter((c) => !taken(c));
        if (!cells.length) return false;
        for (let i = 0; i < TRAP_FX.frostCells && cells.length; i++)
          t.cells.push(cells.splice(this.rng.int(cells.length), 1)[0]!);
        t.state = 'warn';
        t.at = this.time + TRAP_FX.frostWarn;
        this.events.push({
          k: 'trapWarn',
          id: t.id,
          kind,
          in: TRAP_FX.frostWarn,
          cells: [...t.cells],
        });
        break;
      }
    }
    this.traps.push(t);
    return true;
  }

  /** 预警到时间：陷阱落下。 */
  private fireTrap(t: Trap) {
    t.state = 'on';
    if (t.kind === 'hail') {
      const cells = this.hailRow(t.row, TRAP_FX.hailDmg);
      this.events.push({ k: 'trap', id: t.id, kind: t.kind, row: t.row, cells });
      this.endTrap(t);
    } else {
      // frost：冻的是格子，到时间上面有谁冻谁
      t.until = this.time + TRAP_FX.frostTime;
      for (const c of t.cells) this.frostUntil[c] = Math.max(this.frostUntil[c]!, t.until);
      this.events.push({
        k: 'trap',
        id: t.id,
        kind: t.kind,
        cells: [...t.cells],
        secs: TRAP_FX.frostTime,
      });
    }
  }

  private endTrap(t: Trap) {
    const at = this.traps.indexOf(t);
    if (at < 0) return;
    this.traps.splice(at, 1);
    this.events.push({ k: 'trapEnd', id: t.id, kind: t.kind });
  }

  // ───────────── 波次 ─────────────

  private checkWaveEnd() {
    if (this.spawnIdx < this.wave.spawns.length) return;
    const cleared = this.pests.length === 0;
    const last = !this.endless && this.waveIndex === this.stage.waves.length - 1;
    const lastSpawn = this.wave.spawns.length
      ? this.wave.spawns[this.wave.spawns.length - 1]!.t
      : 0;
    if (!cleared && (last || this.waveTime < lastSpawn + WAVE_PATIENCE)) return;
    this.wavesCleared++;
    this.events.push({ k: 'waveClear', index: this.waveIndex });
    if (last) {
      this.state = 'won';
      this.events.push({ k: 'won', stars: this.stars });
      return;
    }
    this.waveIndex++;
    this.spawnIdx = 0;
    this.waveTime = cleared ? -WAVE_REST : -0.5;
    if (this.endless) {
      const next = endlessWave(this.opts.endlessAnchor!, this.waveIndex, this.opts.seed);
      this.wave = next.wave;
      this.hpUnit = next.hpUnit;
      this.biteUnit = next.biteUnit;
    } else this.wave = this.stage.waves[this.waveIndex]!;
  }
}
