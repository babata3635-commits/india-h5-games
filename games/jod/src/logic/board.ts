/**
 * Laddu Jod 的纯逻辑（不依赖 Phaser）：滑动棋盘、合成、小怪、Boss、陷阱、掉落、目标、步数。
 *
 * 格子里的值（cells）：
 *   0 空；1..MAX_TIER 是第几级甜点；
 *   STONE 搬不动的石臼；ICE 冻住的格子 / Boss 扔下的碎石（旁边发生一次合成就碎）；
 *   WILD 金色百搭，能和任何甜点合成并让它升一级；
 *   MOB 不会跟着滑的小怪（具体是谁看 mobs 列表）；ANT 蚂蚁（跟着棋盘滑，但不合成）；
 *   BOSS Boss 占的格子（2×2 或 3×3）；
 *   CHILLI 辣椒（能滑、不能合成，倒数到 0 爆炸，旁边发生合成就拆掉）；
 *   CLOCK / STAR / BOMB 旧版“掉在棋盘上的道具”格子（代码还认，但已经不会再长出来）。
 * 道具现在攒在 stock 里：小怪被打跑时掉的闹钟 / 星星 / 炸弹直接进库存，
 *   玩家想用的时候调 useClock / useStar / useBomb（不花步数，小怪和 Boss 不行动）。
 *   冷却时间（秒）由界面管，逻辑层不管。
 * 地板（floor，和 cells 一样长）：0 普通；HONEY 蜂蜜（滑进来的东西停在这格）；
 *   PIT..PIT+2 坑（滑完停在这格的甜点掉一级；还能用 1..3 次，用完变回普通地板）。
 * 粘住（held，和 cells 一样长，按位）：HELD_WEB 被蜘蛛网缠住，HELD_GLUE 挨着壁虎被粘住。
 *   规则：被粘住的甜点自己滑不动、也挡路，但别的块可以滑过来并进它（并进去网就破）。
 *
 * 每滑一步的顺序：滑动合成 → 合成波及旁边（碎冰、打小怪、打 Boss、拆辣椒、破网）→ 道具生效
 *   → 死掉的小怪掉东西 → （还没过关的话）小怪行动 → 辣椒倒数 → Boss 行动 → 增援进场 → 长出新甜点。
 * 同一个种子 + 同一串操作，结果永远一样。
 */
import { makeRng, type Rng } from '../../../_kit/src/td';

export const MAX_TIER = 12;
export const EMPTY = 0;
export const STONE = -1;
export const WILD = -2;
export const ICE = -3;
export const MOB = -4;
export const BOSS = -5;
export const ANT = -6;
export const CHILLI = -7;
export const CLOCK = -8;
export const STAR = -9;
export const BOMB = -10;

export const HONEY = 1;
/** 坑：floor 值 PIT + (剩余次数 - 1)。 */
export const PIT = 2;
export const PIT_USES = 3;
/** 这格地板是坑的话还能用几次，不是坑返回 0。 */
export function pitLeft(f: number) {
  return f >= PIT ? f - PIT + 1 : 0;
}

export const HELD_WEB = 1;
export const HELD_GLUE = 2;

/** 辣椒从出现到爆炸的步数。 */
export const CHILLI_FUSE = 6;
/** 辣椒爆炸、炸弹对小怪的伤害。 */
export const BLAST_DMG = 2;
/** 炸弹对 Boss 的伤害。 */
export const BOMB_BOSS_DMG = 5;

export type Dir = 0 | 1 | 2 | 3; // 左 右 上 下
export const DIRS: readonly Dir[] = [0, 1, 2, 3];

export type MobType = 'chuha' | 'makkhi' | 'chipkali' | 'kawwa' | 'cheenti' | 'makdi';
export type BossType = 'billi' | 'chuharaja' | 'makdirani' | 'kawwakaptaan' | 'daku' | 'toofan';
export type BossActKind = 'eat' | 'summon' | 'web' | 'rubble' | 'rain' | 'wind' | 'bolt';
export type PickupKind = 'clock' | 'star' | 'bomb';

export const PICKUP_CODE: Record<PickupKind, number> = { clock: CLOCK, star: STAR, bomb: BOMB };
export function pickupKind(v: number): PickupKind | null {
  return v === CLOCK ? 'clock' : v === STAR ? 'star' : v === BOMB ? 'bomb' : null;
}

/** 小怪默认血量。 */
export const MOB_HP: Record<MobType, number> = {
  chuha: 3,
  makkhi: 2,
  chipkali: 4,
  kawwa: 4,
  cheenti: 3,
  makdi: 4,
};
/** 小怪每隔几步行动一次（0 = 没有倒数：壁虎一直粘着、蚂蚁跟着滑）。 */
export const MOB_EVERY: Record<MobType, number> = {
  chuha: 3,
  makkhi: 1,
  chipkali: 0,
  kawwa: 4,
  cheenti: 0,
  makdi: 4,
};
/** 蜘蛛网同时最多几张（小蜘蛛到这个数就不再结；Boss 可以多一张）。 */
export const WEB_CAP = 3;

export interface Mob {
  /** 这一局里不变的编号，界面拿它认精灵。 */
  id: number;
  type: MobType;
  at: number;
  hp: number;
  max: number;
  /** 再过几步行动（0 = 这种小怪没有倒数）。 */
  timer: number;
  every: number;
}

export interface Boss {
  type: BossType;
  /** 左上角格子。 */
  at: number;
  /** 边长（2 或 3）。 */
  w: number;
  hp: number;
  max: number;
  /** 再过几步出招。 */
  timer: number;
  every: number;
  /** 下一招是什么（提前告诉玩家）。 */
  intent: BossActKind;
  /** 第几阶段，从 0 开始；血量掉过阈值就加 1。 */
  phase: number;
  /** 已经出过几招。 */
  step: number;
  /** Boss 占的格子。 */
  cells: number[];
  /** 贴着 Boss 的格子（在这些格子里合成才打得到它）。 */
  adj: number[];
}

export interface Chilli {
  id: number;
  at: number;
  /** 再过几步爆炸。 */
  timer: number;
}

export type Goal =
  /** 累计合成出 count 块 tier 级甜点。 */
  | { kind: 'make'; tier: number; count: number }
  /** 把所有冰块敲碎。（tier 只是为了让旧界面代码 `goal.tier` 能编译，永远没有值。） */
  | { kind: 'ice'; tier?: undefined }
  /** 打跑 count 只小怪。 */
  | { kind: 'mobs'; count: number; tier?: undefined }
  /** 打败 Boss。 */
  | { kind: 'boss'; tier?: undefined };

export interface DropTable {
  kinds: PickupKind[];
  weights: number[];
  /** 小怪死后掉东西的概率。 */
  rate: number;
  /** 闹钟加几步。 */
  clock: number;
}

export interface BossDef {
  type: BossType;
  at: number;
  w: number;
  hp: number;
  /** 出招顺序，循环。 */
  script: BossActKind[];
  /** 各阶段每隔几步出招。 */
  every: number[];
  /** 各阶段一招影响几个目标。 */
  power: number[];
  /** 血量比例掉到这些值以下进入下一阶段（从大到小）。 */
  phases: number[];
  /** summon 招来的小怪种类。 */
  summon: MobType[];
  /** 是不是 60–90 关的进化版（界面换皮用）。 */
  evolved: boolean;
}

export interface StageDef {
  n: number;
  size: number;
  stones: number[];
  ice: number[];
  start: { at: number; tier: number }[];
  /** 新长出来的甜点是 1、2、3 级的权重。 */
  spawn: number[];
  /** 新甜点是金色百搭的概率。 */
  wild: number;
  goals: Goal[];
  moves: number;
  /** 开局就在场的小怪。 */
  mobs?: { type: MobType; at: number; hp?: number }[];
  /** 增援：场上每死一只，下一只在这步结束时进场。 */
  queue?: { type: MobType; hp?: number }[];
  honey?: number[];
  pits?: number[];
  /** 新长出来的块是辣椒的概率（场上最多 2 个）。 */
  chilli?: number;
  /** 开局就在场的辣椒。 */
  chillis?: number[];
  boss?: BossDef | null;
  drops?: DropTable;
}

export interface Slide {
  from: number;
  to: number;
  /** 滑的是什么（格子值：甜点级数，或 WILD / ANT / CHILLI / CLOCK / STAR / BOMB）。 */
  tier: number;
  /** 这块滑过去后并进了目标格。 */
  merged: boolean;
  /** 滑的是蚂蚁时：它在 mobs 里的 id；是辣椒时：它在 chillis 里的 id。 */
  id?: number;
}

/** slide() 的结果：只有滑动和合成本身。 */
export interface SlideResult {
  moved: boolean;
  slides: Slide[];
  /** 真正的合成（同级相并、百搭、星星）：at 是合成后的格子，tier 是合成后的级数。 */
  merges: { at: number; tier: number }[];
  iceBroken: number[];
  gained: number;
  /** 这步用掉的道具：at 是并到一起的格子，tier 是那块甜点现在的级数。 */
  pickups: { at: number; kind: PickupKind; tier: number }[];
  /** 被蜂蜜粘停的格子。 */
  honey: number[];
  /** 掉进坑里的甜点：tier 是掉完之后的级数（0 = 没了）。 */
  pits: { at: number; tier: number }[];
}

export interface MobAct {
  id: number;
  type: MobType;
  /** eat 吃掉一块；lower 啄低一级；web 结网。 */
  kind: 'eat' | 'lower' | 'web';
  /** 小怪所在格。 */
  at: number;
  /** 受害的格子。 */
  target: number;
  /** 受害甜点现在的级数（eat 是被吃掉的那块的级数；lower 掉到 0 就是没了）。 */
  tier: number;
}

export interface BossAct {
  kind: BossActKind;
  /** 受影响的格子（eat 被吃的、web 被缠的、rubble 落石的、rain 被冻的、bolt 被劈的、summon 小怪落地的、wind 被吹的那一排）。 */
  cells: number[];
  /** wind 吹动的块。 */
  moves: Slide[];
  /** bolt 劈完之后各格的级数（和 cells 一一对应）。 */
  tiers: number[];
}

export interface MoveResult extends SlideResult {
  /** 新长出来的块（tier 可能是 WILD 或 CHILLI）。 */
  spawn: { at: number; tier: number } | null;
  /** 小怪挨打。at 是挨打时它在的格子，hp 是打完剩的血。 */
  mobHits: { id: number; at: number; dmg: number; hp: number }[];
  /**
   * 小怪被打跑。drop 是它掉的道具的代号（CLOCK / STAR / BOMB），没掉是 0。
   * 道具不留在棋盘上（那格变空），直接进 g.stock；at 是它掉出来的格子，界面从那里飞到道具栏。
   */
  mobDeaths: { id: number; type: MobType; at: number; drop: number }[];
  /** 这步进了库存的道具（和 mobDeaths 里 drop 非 0 的一一对应、顺序相同）；at 是小怪死的格子。 */
  drops: { at: number; kind: PickupKind }[];
  /** 小怪自己挪了地方（苍蝇飞、老鼠窜、乌鸦飞）。蚂蚁跟着滑的在 slides 里。 */
  mobMoves: { id: number; type: MobType; from: number; to: number }[];
  mobActs: MobAct[];
  /** 新进场的小怪（增援或 Boss 召来的），已经是进场后的状态。 */
  mobSpawns: Mob[];
  /** 这步新结的网（小蜘蛛或 Boss）。 */
  websAdded: number[];
  /** 这步破掉的网。 */
  websCleared: number[];
  /** 辣椒倒数：timer 是倒数后的值。 */
  chilliTicks: { id: number; at: number; timer: number }[];
  /** 辣椒爆炸：lowered 是被辣到的甜点（tier 是之后的级数，0 = 没了）。 */
  chilliBooms: { id: number; at: number; lowered: { at: number; tier: number }[] }[];
  /** 被拆掉的辣椒（旁边合成，或被炸弹炸到）。 */
  chilliDefused: { id: number; at: number }[];
  /** 炸弹：at 是炸弹格，cells 是 3×3 里被波及的格子，stones 是炸碎的石臼。碎掉的冰在 iceBroken 里。 */
  bombs: { at: number; cells: number[]; stones: number[] }[];
  /** 闹钟一共加了几步。 */
  movesAdded: number;
  /** 坑用完了、变回普通地板的格子。 */
  pitsGone: number[];
  /** Boss 这步一共挨了多少：from 是打到它的格子（合成格 / 炸弹格 / 辣椒格）。 */
  bossHit: { dmg: number; hp: number; from: number[] } | null;
  /** Boss 进入第几阶段（没变是 null）。 */
  bossPhase: number | null;
  bossAct: BossAct | null;
  bossDead: boolean;
}

export type State = 'play' | 'won' | 'stuck' | 'out';

/** useClock() 的结果。 */
export interface ClockResult {
  kind: 'clock';
  /** 加了几步。 */
  movesAdded: number;
}
/**
 * useStar() / useBomb() 的结果：和 MoveResult 同一套字段（moved 恒为 true；
 * slides / spawn / mobActs / mobMoves / mobSpawns / bossAct / chilliTicks / chilliBooms 恒为空），
 * 另外带上用的是什么、用在哪一格。
 */
export interface UseResult extends MoveResult {
  kind: 'star' | 'bomb';
  /** 用在哪一格（星星：升级的那块；炸弹：3×3 的中心）。 */
  at: number;
  /** 星星：那块甜点升完之后的级数；炸弹：0。 */
  tier: number;
}

/** 合成出 tier 级甜点的得分。 */
export function mergeScore(tier: number) {
  return 2 ** tier * 5;
}
/** 一块 tier 级甜点相当于多少块 1 级。 */
export function unitsOf(tier: number) {
  return tier > 0 ? 2 ** (tier - 1) : 0;
}
/** 在小怪旁边合成出 tier 级甜点，打它几点血。 */
export function mobDamage(tier: number) {
  return 1 + Math.floor(tier / 4);
}
/** 在 Boss 旁边合成出 tier 级甜点，打它几点血。 */
export function bossDamage(tier: number) {
  return tier;
}

export const isPickup = (v: number) => v === CLOCK || v === STAR || v === BOMB;
/** 会跟着滑的东西。 */
export const isMovable = (v: number) =>
  v > 0 || v === WILD || v === ANT || v === CHILLI || isPickup(v);

/**
 * a 滑到 b 上能不能并到一起；能的话返回并完那格的级数，不能返回 0。
 * 同级甜点、百搭、星星：升一级；闹钟、炸弹：甜点级数不变。
 */
export function mergeOf(a: number, b: number): number {
  if (a > 0 && b > 0) return a === b && a < MAX_TIER ? a + 1 : 0;
  const sweet = a > 0 ? a : b > 0 ? b : 0;
  if (!sweet) return 0;
  const other = a > 0 ? b : a;
  if (other === WILD || other === STAR) return sweet < MAX_TIER ? sweet + 1 : 0;
  if (other === CLOCK || other === BOMB) return sweet;
  return 0;
}

/** 每个方向上，每条线从“滑向的那一头”开始的格子下标。 */
function linesOf(size: number, dir: Dir): number[][] {
  const lines: number[][] = [];
  for (let i = 0; i < size; i++) {
    const line: number[] = [];
    for (let j = 0; j < size; j++) {
      const k = dir === 0 || dir === 2 ? j : size - 1 - j;
      line.push(dir < 2 ? i * size + k : k * size + i);
    }
    lines.push(line);
  }
  return lines;
}
const LINE_CACHE = new Map<number, number[][]>();
export function lines(size: number, dir: Dir) {
  const key = size * 4 + dir;
  let l = LINE_CACHE.get(key);
  if (!l) LINE_CACHE.set(key, (l = linesOf(size, dir)));
  return l;
}

const NB_CACHE = new Map<number, number[][]>();
/** 每个格子上下左右的邻格。 */
export function neighbours(size: number): number[][] {
  let nb = NB_CACHE.get(size);
  if (!nb) {
    nb = [];
    for (let i = 0; i < size * size; i++) {
      const r = Math.floor(i / size);
      const c = i % size;
      const out: number[] = [];
      if (c + 1 < size) out.push(i + 1);
      if (c > 0) out.push(i - 1);
      if (r + 1 < size) out.push(i + size);
      if (r > 0) out.push(i - size);
      nb.push(out);
    }
    NB_CACHE.set(size, nb);
  }
  return nb;
}

/** 滑动时要看的额外两层：地板和粘住标记。都不传就是最朴素的棋盘。 */
export interface SlideEnv {
  floor?: ArrayLike<number>;
  held?: ArrayLike<number>;
}

/** 把一条线滑到头。noMerge：只挪不合（Boss 的大风用）。 */
function slideLine(
  cells: number[],
  line: number[],
  env: SlideEnv | undefined,
  out: SlideResult,
  noMerge: boolean,
) {
  const floor = env?.floor;
  const held = env?.held;
  const size = line.length;
  let write = 0; // 下一块能落到 line 的第几格
  let last = -1; // 上一块落下的位置（还能被合成时）
  for (let j = 0; j < size; j++) {
    const at = line[j]!;
    const v = cells[at]!;
    if (v === EMPTY) continue;
    if (!isMovable(v)) {
      write = j + 1;
      last = -1;
      continue;
    }
    if (held && held[at]) {
      // 粘住的：自己不动，但后面的可以并进来
      write = j + 1;
      last = j;
      continue;
    }
    // 路上有蜂蜜：停在碰到的第一格蜂蜜上
    if (floor) {
      let stop = -1;
      for (let k = j - 1; k >= write; k--)
        if (floor[line[k]!] === HONEY) {
          stop = k;
          break;
        }
      if (stop >= 0) {
        const to = line[stop]!;
        cells[at] = EMPTY;
        cells[to] = v;
        out.slides.push({ from: at, to, tier: v, merged: false });
        out.honey.push(to);
        out.moved = true;
        write = stop + 1;
        last = stop;
        continue;
      }
    }
    const m = last >= 0 && !noMerge ? mergeOf(v, cells[line[last]!]!) : 0;
    if (m) {
      const to = line[last]!;
      const b = cells[to]!;
      const pk = pickupKind(v) ?? pickupKind(b);
      cells[at] = EMPTY;
      cells[to] = m;
      out.slides.push({ from: at, to, tier: v, merged: true });
      if (pk) out.pickups.push({ at: to, kind: pk, tier: m });
      if (!pk || pk === 'star') {
        out.merges.push({ at: to, tier: m });
        out.gained += mergeScore(m);
      } else out.gained += 20;
      last = -1;
      out.moved = true;
    } else {
      const to = line[write]!;
      if (to !== at) {
        cells[at] = EMPTY;
        cells[to] = v;
        out.slides.push({ from: at, to, tier: v, merged: false });
        out.moved = true;
      }
      last = write;
      write++;
    }
  }
}

function emptySlide(): SlideResult {
  return {
    moved: false,
    slides: [],
    merges: [],
    iceBroken: [],
    gained: 0,
    pickups: [],
    honey: [],
    pits: [],
  };
}

/**
 * 只算滑动和合成（含蜂蜜、坑、粘住、道具并入、碎冰），不长新甜点、不动小怪。
 * 直接改 cells；不改 env；不用随机数。
 */
export function slide(cells: number[], size: number, dir: Dir, env?: SlideEnv): SlideResult {
  const out = emptySlide();
  for (const line of lines(size, dir)) slideLine(cells, line, env, out, false);
  // 坑：滑完停在坑上的甜点掉一级（并出来的不算）
  const floor = env?.floor;
  if (floor && out.moved) {
    const mergedAt = new Set(out.slides.filter((s) => s.merged).map((s) => s.to));
    for (const s of out.slides) {
      if (s.merged || floor[s.to]! < PIT || mergedAt.has(s.to)) continue;
      const v = cells[s.to]!;
      if (v <= 0) continue;
      cells[s.to] = v - 1;
      out.pits.push({ at: s.to, tier: v - 1 });
    }
  }
  // 合成发生在冰块旁边：冰碎掉
  const nb = neighbours(size);
  for (const m of out.merges)
    for (const k of nb[m.at]!)
      if (cells[k] === ICE) {
        cells[k] = EMPTY;
        out.iceBroken.push(k);
      }
  return out;
}

export function canMove(cells: number[], size: number, env?: SlideEnv) {
  for (const d of DIRS) if (slide(cells.slice(), size, d, env).moved) return true;
  return false;
}

function emptyMove(): MoveResult {
  return {
    ...emptySlide(),
    spawn: null,
    mobHits: [],
    mobDeaths: [],
    drops: [],
    mobMoves: [],
    mobActs: [],
    mobSpawns: [],
    websAdded: [],
    websCleared: [],
    chilliTicks: [],
    chilliBooms: [],
    chilliDefused: [],
    bombs: [],
    movesAdded: 0,
    pitsGone: [],
    bossHit: null,
    bossPhase: null,
    bossAct: null,
    bossDead: false,
  };
}

const NO_DROPS: DropTable = { kinds: [], weights: [], rate: 0, clock: 3 };

export class Jod {
  readonly size: number;
  readonly stage: StageDef | null;
  cells: number[];
  /** 地板陷阱层。 */
  floor: number[];
  /** 蜘蛛网层（0/1）。 */
  web: number[];
  /** 粘住层（HELD_WEB | HELD_GLUE），每步结束时重算。 */
  held: number[];
  mobs: Mob[] = [];
  boss: Boss | null = null;
  chillis: Chilli[] = [];
  /** 还没进场的增援。 */
  queue: { type: MobType; hp?: number }[] = [];
  /** 攒着没用的道具。小怪掉的直接进这里，用 useClock / useStar / useBomb 花掉。 */
  stock: Record<PickupKind, number> = { clock: 0, star: 0, bomb: 0 };
  /** 已经打跑几只小怪。 */
  kills = 0;
  movesLeft: number;
  movesUsed = 0;
  score = 0;
  best = 0; // 目前合成过的最高级
  /** 各级甜点累计合成了几块（下标是级数）。 */
  made: number[] = new Array(MAX_TIER + 1).fill(0);
  iceLeft = 0;
  revives = 0;
  state: State = 'play';
  private rng: Rng;
  private spawnW: number[];
  private wild: number;
  private nextId = 1;
  /** 欠着没进场的增援数（死了一只但当时没空格）。 */
  private owed = 0;

  /** stage 为 null 是无尽模式：5×5、不限步数，滑到动不了为止（没有小怪）。 */
  constructor(stage: StageDef | null, seed: number, size = 4) {
    this.stage = stage;
    this.size = stage ? stage.size : size;
    this.rng = makeRng(seed);
    const n = this.size * this.size;
    this.cells = new Array(n).fill(EMPTY);
    this.floor = new Array(n).fill(0);
    this.web = new Array(n).fill(0);
    this.held = new Array(n).fill(0);
    this.spawnW = stage ? stage.spawn : [9, 1];
    this.wild = stage ? stage.wild : 0.015;
    this.movesLeft = stage ? stage.moves : Infinity;
    if (stage) {
      for (const s of stage.stones) this.cells[s] = STONE;
      for (const s of stage.ice) this.cells[s] = ICE;
      this.iceLeft = stage.ice.length;
      for (const s of stage.honey ?? []) this.floor[s] = HONEY;
      for (const s of stage.pits ?? []) this.floor[s] = PIT + PIT_USES - 1;
      for (const s of stage.start) {
        this.cells[s.at] = s.tier;
        this.best = Math.max(this.best, s.tier);
      }
      for (const m of stage.mobs ?? []) this.addMob(m.type, m.at, m.hp);
      this.queue = (stage.queue ?? []).slice();
      for (const at of stage.chillis ?? []) this.addChilli(at);
      if (stage.boss) this.boss = makeBoss(stage.boss, this.size, this.cells);
      this.refreshHeld();
    } else {
      this.spawnTile();
      this.spawnTile();
    }
  }

  // ───────────────────────── 查询

  mobAt(at: number): Mob | undefined {
    return this.mobs.find((m) => m.at === at);
  }
  chilliAt(at: number): Chilli | undefined {
    return this.chillis.find((c) => c.at === at);
  }
  /** slide() / canMove() 要的地板和粘住层。 */
  env(): SlideEnv {
    return { floor: this.floor, held: this.held };
  }

  goalProgress(g: Goal): { have: number; need: number } {
    if (g.kind === 'ice') {
      const need = this.stage?.ice.length ?? 0;
      return { have: Math.max(0, need - this.iceLeft), need };
    }
    if (g.kind === 'mobs') return { have: Math.min(g.count, this.kills), need: g.count };
    if (g.kind === 'boss') {
      const b = this.boss;
      return b ? { have: b.max - Math.max(0, b.hp), need: b.max } : { have: 0, need: 1 };
    }
    return { have: Math.min(g.count, this.made[g.tier] ?? 0), need: g.count };
  }
  goalsDone() {
    if (!this.stage) return false;
    return this.stage.goals.every((g) => {
      const p = this.goalProgress(g);
      return p.have >= p.need;
    });
  }

  // ───────────────────────── 摆东西

  private addMob(type: MobType, at: number, hp?: number): Mob {
    const max = hp ?? MOB_HP[type];
    const every = MOB_EVERY[type];
    const mob: Mob = { id: this.nextId++, type, at, hp: max, max, timer: every, every };
    this.mobs.push(mob);
    this.cells[at] = type === 'cheenti' ? ANT : MOB;
    return mob;
  }
  private addChilli(at: number): Chilli {
    const c: Chilli = { id: this.nextId++, at, timer: CHILLI_FUSE };
    this.chillis.push(c);
    this.cells[at] = CHILLI;
    return c;
  }
  private empties(): number[] {
    const free: number[] = [];
    for (let i = 0; i < this.cells.length; i++) if (this.cells[i] === EMPTY) free.push(i);
    return free;
  }

  private spawnTile(): { at: number; tier: number } | null {
    const free = this.empties();
    if (!free.length) return null;
    const at = this.rng.pick(free);
    // 顺序固定：先抽位置，（有辣椒的关）再抽是不是辣椒，再抽是不是百搭，再抽级数
    const chilli = this.stage?.chilli ?? 0;
    if (chilli > 0 && this.rng.next() < chilli && this.chillis.length < 2) {
      this.addChilli(at);
      return { at, tier: CHILLI };
    }
    const wild = this.rng.next() < this.wild;
    const tier = wild ? WILD : this.rng.weighted(this.spawnW) + 1;
    this.cells[at] = tier;
    return { at, tier };
  }

  /** 重算粘住层：网 + 壁虎旁边的甜点和百搭。顺手把已经没有甜点的网收掉。 */
  private refreshHeld() {
    const nb = neighbours(this.size);
    for (let i = 0; i < this.cells.length; i++) {
      if (this.web[i] && this.cells[i]! <= 0) this.web[i] = 0;
      this.held[i] = this.web[i] ? HELD_WEB : 0;
    }
    for (const m of this.mobs) {
      if (m.type !== 'chipkali') continue;
      for (const k of nb[m.at]!) {
        const v = this.cells[k]!;
        if (v > 0 || v === WILD) this.held[k]! |= HELD_GLUE;
      }
    }
  }

  /** 滑动之后，把蚂蚁和辣椒的位置跟上，并在 slides 里标上 id。 */
  private track(slides: Slide[]) {
    if (!this.mobs.length && !this.chillis.length) return;
    const ants = new Map<number, Mob>();
    for (const m of this.mobs) if (m.type === 'cheenti') ants.set(m.at, m);
    const chs = new Map<number, Chilli>();
    for (const c of this.chillis) chs.set(c.at, c);
    for (const s of slides) {
      if (s.tier === ANT) {
        const m = ants.get(s.from);
        if (m) {
          m.at = s.to;
          s.id = m.id;
        }
      } else if (s.tier === CHILLI) {
        const c = chs.get(s.from);
        if (c) {
          c.at = s.to;
          s.id = c.id;
        }
      }
    }
  }

  // ───────────────────────── 伤害

  private hurtMob(at: number, dmg: number, r: MoveResult) {
    const m = this.mobAt(at);
    if (!m || m.hp <= 0) return;
    m.hp -= dmg;
    r.mobHits.push({ id: m.id, at, dmg, hp: Math.max(0, m.hp) });
  }
  private hurtBoss(dmg: number, from: number, r: MoveResult) {
    const b = this.boss;
    if (!b || b.hp <= 0) return;
    b.hp = Math.max(0, b.hp - dmg);
    if (!r.bossHit) r.bossHit = { dmg: 0, hp: b.hp, from: [] };
    r.bossHit.dmg += dmg;
    r.bossHit.hp = b.hp;
    r.bossHit.from.push(from);
    if (b.hp <= 0) {
      for (const k of b.cells) this.cells[k] = EMPTY;
      r.bossDead = true;
      this.score += 500 * b.w * b.w;
      return;
    }
    const def = this.stage!.boss!;
    let phase = 0;
    for (const t of def.phases) if (b.hp <= b.max * t) phase++;
    if (phase > b.phase) {
      b.phase = phase;
      b.every = def.every[Math.min(phase, def.every.length - 1)]!;
      b.timer = Math.min(b.timer, b.every);
      r.bossPhase = phase;
    }
  }
  private clearWeb(at: number, r: MoveResult) {
    if (!this.web[at]) return;
    this.web[at] = 0;
    r.websCleared.push(at);
  }
  private defuse(at: number, r: MoveResult) {
    const i = this.chillis.findIndex((c) => c.at === at);
    if (i < 0) return;
    const c = this.chillis[i]!;
    this.chillis.splice(i, 1);
    this.cells[at] = EMPTY;
    this.score += 30;
    r.chilliDefused.push({ id: c.id, at });
  }
  /** 把一块甜点降一级（1 级就没了），返回之后的级数。 */
  private lower(at: number): number {
    const v = this.cells[at]!;
    if (v <= 0) return 0;
    this.cells[at] = v - 1;
    if (v === 1) this.web[at] = 0;
    return v - 1;
  }

  /** 收走血量归零的小怪：掉的道具进库存、记数、安排增援。 */
  private reap(r: MoveResult) {
    for (let i = 0; i < this.mobs.length; i++) {
      const m = this.mobs[i]!;
      if (m.hp > 0) continue;
      this.mobs.splice(i--, 1);
      const table = this.stage?.drops ?? NO_DROPS;
      let drop = 0;
      if (table.kinds.length && this.rng.next() < table.rate) {
        const kind = table.kinds[this.rng.weighted(table.weights)]!;
        drop = PICKUP_CODE[kind];
        this.stock[kind]++;
        r.drops.push({ at: m.at, kind });
      }
      this.cells[m.at] = EMPTY;
      this.kills++;
      this.score += 40 * m.max;
      if (this.queue.length > this.owed) this.owed++;
      r.mobDeaths.push({ id: m.id, type: m.type, at: m.at, drop });
    }
  }

  // ───────────────────────── 小怪行动

  private moveMob(m: Mob, to: number, r: MoveResult) {
    this.cells[m.at] = EMPTY;
    this.cells[to] = MOB;
    r.mobMoves.push({ id: m.id, type: m.type, from: m.at, to });
    m.at = to;
  }

  private mobsAct(r: MoveResult) {
    const nb = neighbours(this.size);
    for (const m of this.mobs.slice()) {
      if (m.hp <= 0 || !m.every) continue;
      if (--m.timer > 0) continue;
      m.timer = m.every;
      if (m.type === 'makkhi') {
        // 苍蝇：每步都换个空格
        const free = this.empties();
        if (free.length) this.moveMob(m, this.rng.pick(free), r);
      } else if (m.type === 'chuha') {
        // 老鼠：吃掉旁边最低级的一块；旁边没吃的就窜一格
        const food = nb[m.at]!.filter((k) => this.cells[k]! > 0);
        if (food.length) {
          const low = Math.min(...food.map((k) => this.cells[k]!));
          const target = this.rng.pick(food.filter((k) => this.cells[k] === low));
          this.cells[target] = EMPTY;
          this.clearWeb(target, r);
          r.mobActs.push({ id: m.id, type: m.type, kind: 'eat', at: m.at, target, tier: low });
        } else {
          const free = nb[m.at]!.filter((k) => this.cells[k] === EMPTY);
          if (free.length) this.moveMob(m, this.rng.pick(free), r);
        }
      } else if (m.type === 'kawwa') {
        // 乌鸦：把旁边最高级的一块啄低一级；旁边没有就飞到全场最高那块旁边
        const food = nb[m.at]!.filter((k) => this.cells[k]! > 0);
        if (food.length) {
          const high = Math.max(...food.map((k) => this.cells[k]!));
          const target = this.rng.pick(food.filter((k) => this.cells[k] === high));
          const tier = this.lower(target);
          if (!tier) this.clearWeb(target, r);
          r.mobActs.push({ id: m.id, type: m.type, kind: 'lower', at: m.at, target, tier });
        } else {
          let top = 0;
          for (const v of this.cells) if (v > top) top = v;
          const spots: number[] = [];
          for (let i = 0; i < this.cells.length; i++)
            if (this.cells[i] === top && top > 0)
              for (const k of nb[i]!)
                if (this.cells[k] === EMPTY && !spots.includes(k)) spots.push(k);
          if (spots.length) this.moveMob(m, this.rng.pick(spots), r);
        }
      } else if (m.type === 'makdi') {
        // 蜘蛛：给随便一块甜点结网
        let webs = 0;
        const free: number[] = [];
        for (let i = 0; i < this.cells.length; i++) {
          if (this.web[i]) webs++;
          else if (this.cells[i]! > 0) free.push(i);
        }
        if (free.length && webs < WEB_CAP) {
          const target = this.rng.pick(free);
          this.web[target] = 1;
          r.websAdded.push(target);
          r.mobActs.push({
            id: m.id,
            type: m.type,
            kind: 'web',
            at: m.at,
            target,
            tier: this.cells[target]!,
          });
        }
      }
    }
  }

  private chillisTick(r: MoveResult) {
    const nb = neighbours(this.size);
    for (const c of this.chillis.slice()) {
      c.timer--;
      if (c.timer > 0) {
        r.chilliTicks.push({ id: c.id, at: c.at, timer: c.timer });
        continue;
      }
      this.chillis.splice(this.chillis.indexOf(c), 1);
      this.cells[c.at] = EMPTY;
      const lowered: { at: number; tier: number }[] = [];
      for (const k of nb[c.at]!) {
        const v = this.cells[k]!;
        if (v > 0) {
          const tier = this.lower(k);
          if (!tier) this.clearWeb(k, r);
          lowered.push({ at: k, tier });
        } else if (v === MOB || v === ANT) this.hurtMob(k, BLAST_DMG, r);
        else if (v === BOSS) this.hurtBoss(BLAST_DMG, c.at, r);
      }
      r.chilliBooms.push({ id: c.id, at: c.at, lowered });
    }
  }

  // ───────────────────────── Boss 行动

  private pickSome<T>(list: T[], n: number): T[] {
    const pool = list.slice();
    const out: T[] = [];
    while (out.length < n && pool.length) out.push(pool.splice(this.rng.int(pool.length), 1)[0]!);
    return out;
  }

  private bossActs(r: MoveResult) {
    const b = this.boss;
    if (!b || b.hp <= 0) return;
    if (--b.timer > 0) return;
    const def = this.stage!.boss!;
    const power = def.power[Math.min(b.phase, def.power.length - 1)]!;
    const act: BossAct = { kind: b.intent, cells: [], moves: [], tiers: [] };
    const sweets = () => {
      const out: number[] = [];
      for (let i = 0; i < this.cells.length; i++) if (this.cells[i]! > 0) out.push(i);
      return out;
    };
    const eat = () => {
      // 一爪子：吃掉贴着它的甜点
      for (const k of this.pickSome(
        b.adj.filter((k) => this.cells[k]! > 0),
        power,
      )) {
        this.cells[k] = EMPTY;
        this.clearWeb(k, r);
        act.cells.push(k);
      }
    };
    switch (b.intent) {
      case 'eat':
        eat();
        break;
      case 'summon': {
        // 招小弟：场上小怪有上限，也至少留几个空格；一只也招不来就改成吃（kind 也改成 eat）
        const cap = this.size >= 6 ? 4 : 3;
        for (let i = 0; i < power && this.mobs.length < cap; i++) {
          const free = this.empties();
          if (free.length <= 3 || !def.summon.length) break;
          const mob = this.addMob(this.rng.pick(def.summon), this.rng.pick(free));
          act.cells.push(mob.at);
          r.mobSpawns.push({ ...mob });
        }
        if (!act.cells.length) {
          act.kind = 'eat';
          eat();
        }
        break;
      }
      case 'web': {
        // 全场的网有上限，免得把棋盘缠死
        const webs = this.web.reduce((a, b) => a + b, 0);
        for (const k of this.pickSome(
          sweets().filter((k) => !this.web[k]),
          Math.min(power, Math.max(0, WEB_CAP + 1 - webs)),
        )) {
          this.web[k] = 1;
          act.cells.push(k);
          r.websAdded.push(k);
        }
        break;
      }
      case 'rubble': {
        // 落石：只往空格里扔，至少留 5 个空格
        const free = this.empties();
        for (const k of this.pickSome(free, Math.min(power, Math.max(0, free.length - 5)))) {
          this.cells[k] = ICE;
          act.cells.push(k);
        }
        break;
      }
      case 'rain': {
        // 冻雨：把最低级的几块冻成冰
        const low = sweets().sort((x, y) => this.cells[x]! - this.cells[y]! || x - y);
        for (const k of low.slice(0, power)) {
          if (this.cells[k]! > 3) break;
          this.cells[k] = ICE;
          this.clearWeb(k, r);
          act.cells.push(k);
        }
        break;
      }
      case 'bolt': {
        // 闪电：把最高级的几块劈低一级
        const high = sweets().sort((x, y) => this.cells[y]! - this.cells[x]! || x - y);
        for (const k of high.slice(0, power)) {
          const tier = this.lower(k);
          if (!tier) this.clearWeb(k, r);
          act.cells.push(k);
          act.tiers.push(tier);
        }
        break;
      }
      case 'wind': {
        // 大风：把一整排吹到一头（只挪不合）
        const tries: { dir: Dir; i: number }[] = [];
        for (const dir of DIRS) for (let i = 0; i < this.size; i++) tries.push({ dir, i });
        for (const t of this.pickSome(tries, tries.length)) {
          const line = lines(this.size, t.dir)[t.i]!;
          const out = emptySlide();
          slideLine(this.cells, line, this.env(), out, true);
          if (!out.moved) continue;
          this.track(out.slides);
          act.cells.push(...line);
          act.moves.push(...out.slides);
          if (act.cells.length >= power * this.size) break;
        }
        break;
      }
    }
    r.bossAct = act;
    b.step++;
    b.intent = def.script[b.step % def.script.length]!;
    b.timer = b.every;
  }

  // ───────────────────────── 一步

  move(dir: Dir): MoveResult {
    if (this.state !== 'play') return emptyMove();
    const s = slide(this.cells, this.size, dir, this.env());
    if (!s.moved) return emptyMove();
    const r: MoveResult = { ...emptyMove(), ...s };
    this.movesUsed++;
    this.movesLeft--;
    this.score += r.gained;
    this.track(r.slides);
    for (const p of r.pits) {
      if (this.floor[p.at] === PIT) {
        this.floor[p.at] = 0;
        r.pitsGone.push(p.at);
      } else this.floor[p.at]!--;
    }
    // 并进被网缠住的格子：网破（不管并的是甜点还是道具）
    for (const sl of r.slides) if (sl.merged) this.clearWeb(sl.to, r);
    this.applyMerges(r);
    for (const p of r.pickups) {
      if (p.kind === 'clock') {
        const add = this.stage?.drops?.clock ?? 3;
        this.movesLeft += add;
        r.movesAdded += add;
      } else if (p.kind === 'bomb') this.explode(p.at, r);
    }
    this.reap(r);
    if (!this.goalsDone()) {
      this.mobsAct(r);
      this.chillisTick(r);
      this.reap(r);
      this.bossActs(r);
      // 增援进场
      while (this.owed > 0 && this.queue.length) {
        const free = this.empties();
        if (free.length <= 1) break;
        const q = this.queue.shift()!;
        this.owed--;
        r.mobSpawns.push({ ...this.addMob(q.type, this.rng.pick(free), q.hp) });
      }
      r.spawn = this.spawnTile();
    }
    this.afterChange();
    return r;
  }

  /** 合成波及旁边：记目标进度、破网、打小怪、打 Boss、拆辣椒。（碎冰在 slide() / useStar() 里。） */
  private applyMerges(r: MoveResult) {
    const nb = neighbours(this.size);
    for (const m of r.merges) {
      this.made[m.tier] = (this.made[m.tier] ?? 0) + 1;
      this.best = Math.max(this.best, m.tier);
      for (const k of nb[m.at]!) {
        const v = this.cells[k]!;
        this.clearWeb(k, r);
        if (v === MOB || v === ANT) this.hurtMob(k, mobDamage(m.tier), r);
        else if (v === BOSS) this.hurtBoss(bossDamage(m.tier), m.at, r);
        else if (v === CHILLI) this.defuse(k, r);
      }
    }
  }

  // ───────────────────────── 用道具（不花步数，小怪和 Boss 不行动）

  /** 炸弹放在 at 会波及到的格子（3×3 里的小怪、Boss、冰、石臼、辣椒、网）；空 = 炸了也白炸。 */
  bombTargets(at: number): number[] {
    const n = this.size;
    const out: number[] = [];
    if (!Number.isInteger(at) || at < 0 || at >= n * n) return out;
    const r0 = Math.floor(at / n);
    const c0 = at % n;
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        const rr = r0 + dr;
        const cc = c0 + dc;
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        const k = rr * n + cc;
        const v = this.cells[k]!;
        if (v === MOB || v === ANT || v === BOSS || v === ICE || v === STONE || v === CHILLI)
          out.push(k);
        else if (this.web[k]) out.push(k);
      }
    return out;
  }

  /**
   * 现在能不能用这个道具。
   * clock：库存有、状态是 play 或 out。
   * star：库存有、play 或 stuck、at 是 1..MAX_TIER-1 级的甜点（被网缠住 / 被壁虎粘住的也行）。
   * bomb：库存有、play 或 stuck、at 周围 3×3（含 at）里有能炸的东西（见 bombTargets）。
   */
  canUse(kind: PickupKind, at?: number): boolean {
    if (!this.stage || !(this.stock[kind] > 0)) return false;
    if (kind === 'clock') return this.state === 'play' || this.state === 'out';
    // 卡死时也能用星星/炸弹自救
    if ((this.state !== 'play' && this.state !== 'stuck') || at === undefined) return false;
    if (!Number.isInteger(at) || at < 0 || at >= this.cells.length) return false;
    if (kind === 'star') {
      const v = this.cells[at]!;
      return v > 0 && v < MAX_TIER;
    }
    return this.bombTargets(at).length > 0;
  }

  /** 闹钟：加 stage.drops.clock 步；步数用完（out）时用了就接着玩。用不了返回 null。 */
  useClock(): ClockResult | null {
    if (!this.canUse('clock')) return null;
    const add = this.stage?.drops?.clock ?? 3;
    this.stock.clock--;
    this.movesLeft += add;
    this.settle();
    return { kind: 'clock', movesAdded: add };
  }

  /**
   * 星星：at 那块甜点升一级，算一次真正的合成（记进 merges / 目标进度 / 得分，
   * 旁边的冰碎、小怪和 Boss 挨打、辣椒拆掉、网破；它自己身上的网也破）。用不了返回 null。
   */
  useStar(at: number): UseResult | null {
    if (!this.canUse('star', at)) return null;
    this.stock.star--;
    const tier = this.cells[at]! + 1;
    const r: UseResult = { ...emptyMove(), moved: true, kind: 'star', at, tier };
    this.cells[at] = tier;
    r.merges.push({ at, tier });
    r.pickups.push({ at, kind: 'star', tier });
    r.gained = mergeScore(tier);
    this.score += r.gained;
    this.clearWeb(at, r);
    for (const k of neighbours(this.size)[at]!)
      if (this.cells[k] === ICE) {
        this.cells[k] = EMPTY;
        r.iceBroken.push(k);
      }
    this.applyMerges(r);
    this.reap(r);
    this.afterChange();
    return r;
  }

  /**
   * 炸弹：以 at 为中心的 3×3（含 at）。小怪 −2、Boss −5（只算一次）、冰和辣椒清掉、网破、石臼炸碎；
   * 甜点不受影响。用不了（没库存 / 3×3 里没东西可炸）返回 null。
   */
  useBomb(at: number): UseResult | null {
    if (!this.canUse('bomb', at)) return null;
    this.stock.bomb--;
    const r: UseResult = { ...emptyMove(), moved: true, kind: 'bomb', at, tier: 0 };
    r.pickups.push({ at, kind: 'bomb', tier: Math.max(0, this.cells[at]!) });
    this.explode(at, r, true);
    this.reap(r);
    this.afterChange();
    return r;
  }

  /** 炸弹：周围 3×3。centre：中心那格也算（道具栏里的炸弹）；旧的棋盘炸弹中心是甜点，不算。 */
  private explode(at: number, r: MoveResult, centre = false) {
    const n = this.size;
    const r0 = Math.floor(at / n);
    const c0 = at % n;
    const hit: number[] = [];
    const stones: number[] = [];
    let boss = false;
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        const rr = r0 + dr;
        const cc = c0 + dc;
        if ((!dr && !dc && !centre) || rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        const k = rr * n + cc;
        const v = this.cells[k]!;
        let touched = true;
        if (v === MOB || v === ANT) this.hurtMob(k, BLAST_DMG, r);
        else if (v === BOSS) boss = true;
        else if (v === ICE) {
          this.cells[k] = EMPTY;
          r.iceBroken.push(k);
        } else if (v === STONE) {
          this.cells[k] = EMPTY;
          stones.push(k);
        } else if (v === CHILLI) this.defuse(k, r);
        else if (this.web[k]) this.clearWeb(k, r);
        else touched = false;
        if (touched) hit.push(k);
      }
    if (boss) this.hurtBoss(BOMB_BOSS_DMG, at, r);
    this.score += 50;
    r.bombs.push({ at, cells: hit, stones });
  }

  /** 棋盘变过之后：重算粘住层、数冰、定胜负。 */
  private afterChange() {
    this.refreshHeld();
    if (this.stage?.ice.length) {
      let ice = 0;
      for (const v of this.cells) if (v === ICE) ice++;
      this.iceLeft = ice;
    }
    this.settle();
  }

  private settle() {
    if (this.goalsDone()) this.state = 'won';
    else if (!canMove(this.cells, this.size, this.env())) this.state = 'stuck';
    else if (this.movesLeft <= 0) this.state = 'out';
    else this.state = 'play';
  }

  /** 补给：加步数（步数用完后也能接着玩）。 */
  addMoves(n: number) {
    if (this.state === 'won' || this.state === 'stuck') return false;
    this.movesLeft += n;
    this.settle();
    return true;
  }

  /**
   * 复活：扫掉棋盘上最低的两级甜点和百搭，顺手清掉所有蜘蛛网和辣椒
   * （卡死或步数用完时用；步数用完时另送 bonusMoves 步）。返回被清空的格子。
   */
  revive(bonusMoves = 0): number[] {
    if (this.state !== 'stuck' && this.state !== 'out') return [];
    const tiers = [...new Set(this.cells.filter((v) => v > 0))].sort((a, b) => a - b);
    const kill = new Set(tiers.slice(0, Math.max(1, Math.min(2, tiers.length - 1))));
    const cleared: number[] = [];
    for (let i = 0; i < this.cells.length; i++) {
      const v = this.cells[i]!;
      if (kill.has(v) || v === WILD || v === CHILLI) {
        this.cells[i] = EMPTY;
        cleared.push(i);
      }
      this.web[i] = 0;
    }
    this.chillis = [];
    this.revives++;
    if (this.movesLeft < bonusMoves) this.movesLeft = bonusMoves;
    this.state = 'play';
    this.afterChange();
    return cleared;
  }

  /** 过关星数：剩的步数越多越高。 */
  stars(): number {
    if (!this.stage || this.state !== 'won') return 0;
    const left = this.movesLeft / this.stage.moves;
    return left >= 0.25 ? 3 : left >= 0.1 ? 2 : 1;
  }
  /** 过关总分：合成分 + 每剩一步的奖励。 */
  finalScore(): number {
    if (!this.stage) return this.score;
    const bonus = this.state === 'won' ? Math.max(0, this.movesLeft) * 20 : 0;
    return this.score + bonus;
  }

  /** 复制一份（随机数发生器是共用的：只适合拿来看棋盘，不适合两份各走各的）。 */
  clone(): Jod {
    const c = Object.create(Jod.prototype) as Jod;
    Object.assign(c, this, {
      cells: this.cells.slice(),
      made: this.made.slice(),
      floor: this.floor.slice(),
      web: this.web.slice(),
      held: this.held.slice(),
      mobs: this.mobs.map((m) => ({ ...m })),
      chillis: this.chillis.map((x) => ({ ...x })),
      queue: this.queue.slice(),
      stock: { ...this.stock },
      boss: this.boss ? { ...this.boss } : null,
    });
    return c;
  }
}

/** 按关卡定义把 Boss 摆上棋盘。 */
function makeBoss(def: BossDef, size: number, cells: number[]): Boss {
  const own: number[] = [];
  const r0 = Math.floor(def.at / size);
  const c0 = def.at % size;
  for (let r = r0; r < r0 + def.w; r++)
    for (let c = c0; c < c0 + def.w; c++) own.push(r * size + c);
  for (const k of own) cells[k] = BOSS;
  const nb = neighbours(size);
  const adj: number[] = [];
  for (const k of own)
    for (const j of nb[k]!) if (!own.includes(j) && !adj.includes(j)) adj.push(j);
  return {
    type: def.type,
    at: def.at,
    w: def.w,
    hp: def.hp,
    max: def.hp,
    timer: def.every[0]!,
    every: def.every[0]!,
    intent: def.script[0]!,
    phase: 0,
    step: 0,
    cells: own,
    adj,
  };
}
