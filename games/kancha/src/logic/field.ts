/**
 * Kancha Blast 的纯逻辑（不依赖 Phaser）：瞄准、一串弹珠弹来弹去敲砖、每回合砖墙下压一行。
 *
 * 场地 COLS 列 × ROWS 行，格子边长 1；第 r 行第 c 列的砖占 [c,c+1]×[r,r+1]。
 * 最下面一行是发射线：有砖/小怪压到这一行就输。坐标、速度都用“格”做单位，
 * 固定步长 DT 推进，同一关 + 同一串角度的结果永远一样（回合末小怪、Boss 的行动用场地自带的种子随机数）。
 * 弹珠只做轴对齐反弹（撞左右面翻 vx，撞上下面翻 vy），所以竖直速度的大小不变，
 * 不会出现永远横着弹的死循环。
 *
 * 格子里的东西分两类：
 *  - 实心（挡弹珠）：brick 普通砖、bomb 炸药砖、steel 钢砖（打不坏）、alarm 闹钟砖、mob 小怪、boss Boss 占的格子；
 *  - 不挡弹珠：道具 plus/rowz/colz/cross/fire/pierce/freeze/blast，陷阱 well（吞弹珠的井）。
 * fire / pierce / freeze / blast 捡到不会马上生效，而是存进 stock（可以攒），玩家瞄准时用 useItem 自己放；
 * 冷却时间由 UI 管，逻辑层只保证同一种效果一回合不叠两次。
 * 回合结束的顺序：结算道具 →（没被冻住的话）闹钟走字 → 墙下压 1 行（闹钟响了就 2 行）→ 小怪行动 → Boss 行动。
 */

export const COLS = 7;
export const ROWS = 10;
export const R = 0.17; // 弹珠半径
export const SPEED = 16; // 格/秒
export const DT = 1 / 120;
export const EMIT_STEPS = 7; // 每隔几步发一颗
export const TURN_MAX_STEPS = 30 * 120; // 一回合最长 30 秒，超时弹珠直接回收
/** 连续这么多步什么都没打到、没捡到（弹珠在钢砖和墙之间空转），自动收回。 */
export const IDLE_STEPS = 6 * 120;
export const MIN_ANGLE = (12 * Math.PI) / 180;
export const REVIVE_ROWS = 3;
/** 闹钟砖响过之后重新倒数几回合。 */
export const ALARM_TURNS = 3;
/** 小怪：治疗量占自身上限的比例、产卵砖血量占产卵怪上限的比例。 */
export const HEAL_RATE = 0.15;
export const SPAWN_RATE = 0.3;
/** 现场冒出来的小怪（Boss 召唤的）掉道具的概率。 */
export const SUMMON_DROP = 0.3;

export type Kind =
  | 'brick'
  /** 炸药砖：碎的时候给周围 8 格各造成等于它总血量的伤害。 */
  | 'bomb'
  /** 钢砖（陷阱）：打不坏、挡弹珠，不用清掉也算过关；被压到发射线上自己碎掉，不算输。 */
  | 'steel'
  /** 闹钟砖（陷阱）：有血量和倒数 timer；每回合 -1，到 0 就“响”：这回合墙多压一行，然后重新倒数。 */
  | 'alarm'
  /** 小怪：具体哪种看 mob 字段。 */
  | 'mob'
  /** Boss 占着的格子：伤害记到 field.boss.hp 上。 */
  | 'boss'
  /** 横向/纵向闪电：弹珠穿过时给整行/整列每块砖一次伤害，回合结束消失。 */
  | 'rowz'
  | 'colz'
  /** 十字闪电：整行 + 整列。 */
  | 'cross'
  /** +1 弹珠。 */
  | 'plus'
  /** 火焰（存起来用）：用了之后这一发弹珠威力 ×2。 */
  | 'fire'
  /** 穿透（存起来用）：用了之后这一发弹珠穿过砖不反弹，每穿过一块砖打它一次。 */
  | 'pierce'
  /** 冰冻（存起来用）：用了之后这一发打完，墙不下压，小怪和 Boss 也不动。 */
  | 'freeze'
  /** 爆破（存起来用）：对指定格子为中心的 3×3 立刻造成 威力 × 弹珠数 × 0.5 的伤害。 */
  | 'blast'
  /** 井（陷阱）：弹珠掉进去就被吞掉（这回合作废，不算落地）；hp = 还能吞几颗，吞满就合上。 */
  | 'well';

export type MobType =
  /** 每回合横着走一格，撞墙/撞东西掉头。 */
  | 'walker'
  /** 底面有盾：弹珠从下往上撞它的底面不掉血；侧面、顶面、闪电、爆炸照常。 */
  | 'shield'
  /** 死的时候裂成两只 splitlet。 */
  | 'splitter'
  /** 每回合给周围 8 格的砖/小怪回血。 */
  | 'healer'
  /** 每 2 回合在旁边的空格里下一块砖。 */
  | 'spawner'
  /** 每 2 回合往下多跳一行。 */
  | 'hopper'
  /** 每回合在“虚/实”之间切换；虚的时候弹珠直接穿过去，什么都伤不到它。 */
  | 'ghost'
  /** splitter 裂出来的小只，没有能力。 */
  | 'splitlet';

export type BossType = 'lattu' | 'matka' | 'dhaal' | 'chuha' | 'raddi' | 'jaadugar';
export type Face = 'bottom' | 'top' | 'left' | 'right';
/** Boss 的动作：扔砖、召唤小怪、转盾、瞬移、无敌、放井、扔破烂（钢砖+砖）、发怒。 */
export type BossAct =
  | 'throw'
  | 'summon'
  | 'rotate'
  | 'teleport'
  | 'shield'
  | 'wells'
  | 'junk'
  /** 发怒：拖太久了，从此墙每回合压两行。 */
  | 'rage';

export interface Brick {
  id: number;
  kind: Kind;
  hp: number;
  max: number;
  touched?: boolean;
  mob?: MobType;
  /** walker：下一步往哪边走。 */
  dir?: 1 | -1;
  /** alarm：还有几回合响；hopper / spawner：还有几回合行动。 */
  timer?: number;
  /** ghost：现在是不是虚的。 */
  phased?: boolean;
  /** 小怪死后掉的道具。 */
  drop?: Kind;
}
export type Cell = {
  kind: Kind;
  hp: number;
  mob?: MobType;
  dir?: 1 | -1;
  timer?: number;
  phased?: boolean;
  drop?: Kind;
} | null;

export interface BossDef {
  type: BossType;
  hp: number;
  /** 第二轮（60/70/80/90 关）：多一招。 */
  evolved?: boolean;
  /** 打到第几回合还没打死它就发怒（墙每回合压两行）；不写 = 不会发怒。 */
  rageAt?: number;
}

export interface Boss {
  type: BossType;
  evolved: boolean;
  /** 左上角格子和宽高。 */
  r: number;
  c: number;
  w: number;
  h: number;
  hp: number;
  max: number;
  /** 还有几个回合末做 intent（1 = 这回合打完就做）。 */
  timer: number;
  /** 下一个动作（提前亮给玩家看）。 */
  intent: BossAct | null;
  /** 现在哪一面有盾（打上去不掉血）；没有盾是 null。 */
  shieldFace: Face | null;
  /** dhaal：下次转盾转到哪一面。 */
  nextFace: Face | null;
  /** 阶段：raddi 半血进 2；jaadugar 66% 进 2、33% 进 3。 */
  phase: 1 | 2 | 3;
  /** 大于 0 = 这一回合无敌（jaadugar 的盾）。 */
  immune: number;
  /** lattu：往哪边滚。 */
  dir: 1 | -1;
  /** 已经做过几次动作（内部用来排招式）。 */
  acts: number;
  /** 已经发怒：墙每回合压两行。 */
  rage: boolean;
  /** 还有几回合发怒（0 = 已经发怒；-1 = 不会发怒）。 */
  rageIn: number;
}

export interface StageDef {
  n: number;
  balls: number;
  power: number;
  /** 从最靠近玩家的一行开始排；前 visible 行开局就在场上，其余每回合压下来一行。 */
  rows: Cell[][];
  visible: number;
  /** 几回合内过关拿三星。 */
  par: number;
  /** 1 = 第 1–50 关，2 = 第 51–100 关（换画风）。 */
  chapter?: 1 | 2;
  /** Boss 关：打死 Boss 立刻过关。 */
  boss?: BossDef;
  /** 队列压完了从头再来（Boss 关用，墙永远压不完）。 */
  loop?: boolean;
  /** 这一关小怪会掉哪些道具。 */
  drops?: Kind[];
  /** 一块标准砖的血量（Boss 扔的砖、召唤的小怪按它算）。 */
  unit?: number;
  /** 这一关第一次出现的东西（小怪/陷阱/道具的名字），给 UI 弹“新！”提示。 */
  intro?: string | null;
  /** 墙每几回合才压一行（不写 = 每回合）。头两关给 2：新手乱打几下也输不了。 */
  dropEvery?: number;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  live: boolean;
  zap: number; // 正在穿过的闪电砖 id，避免一次穿过算多次
  pc: number; // 穿透时正在穿的砖 id
}

export interface Fx {
  fire: boolean;
  pierce: boolean;
  freeze: boolean;
}

/** 捡到先存着、玩家自己决定什么时候用的道具。 */
export type ItemKind = 'fire' | 'pierce' | 'freeze' | 'blast';
export const ITEM_KINDS: readonly ItemKind[] = ['fire', 'pierce', 'freeze', 'blast'];
export type Stock = Record<ItemKind, number>;
/** 爆破的伤害 = 威力 × 弹珠数 × BLAST_K。 */
export const BLAST_K = 0.5;

export type Ev =
  | { t: 'hit'; r: number; c: number; hp: number }
  | { t: 'break'; r: number; c: number; kind: Kind; mob?: MobType; id?: number }
  | { t: 'boom'; r: number; c: number }
  | { t: 'zap'; r: number; c: number; kind: 'rowz' | 'colz' }
  | { t: 'plus'; r: number; c: number }
  | { t: 'land'; x: number; first: boolean }
  | { t: 'turnEnd' }
  | { t: 'won' }
  | { t: 'lost' }
  /** 这一下没掉血：打在盾怪底面 / 钢砖上。 */
  | { t: 'block'; r: number; c: number; kind: Kind }
  /** 捡到一个存着用的道具（fire / pierce / freeze / blast），stock 已经 +1。+1 仍然发 'plus'，闪电发 'zap'。 */
  | { t: 'pickup'; r: number; c: number; kind: Kind }
  /** useItem 用掉了一个 fire / pierce / freeze：效果挂在马上要打的这一发上（只从 useItem 返回，step 不会发）。 */
  | { t: 'armed'; kind: 'fire' | 'pierce' | 'freeze' }
  /** useItem('blast', r, c)：以 (r,c) 为中心的 3×3 炸了（只从 useItem 返回）。 */
  | { t: 'blast'; r: number; c: number }
  /** 小怪死后在原地掉了个道具。 */
  | { t: 'drop'; r: number; c: number; kind: Kind }
  | { t: 'swallow'; r: number; c: number; left: number }
  | { t: 'wellClose'; r: number; c: number }
  | { t: 'split'; r: number; c: number; cells: [number, number][] }
  /** 回合末：冰冻生效，墙和怪都不动。 */
  | { t: 'frozen' }
  | { t: 'alarmRing'; r: number; c: number }
  /** 墙下压了一行（闹钟响时一回合发两次）。之前的事件用下压前的坐标，之后的用下压后的。 */
  | { t: 'shift' }
  /** 钢砖压到发射线上碎了 / 被 Boss 挤掉的东西。 */
  | { t: 'crumble'; r: number; c: number; kind: Kind }
  | { t: 'mobMove'; id: number; mob: MobType; fr: number; fc: number; r: number; c: number }
  /** walker 走不动，掉头了。 */
  | { t: 'mobTurn'; id: number; r: number; c: number; dir: 1 | -1 }
  | { t: 'heal'; r: number; c: number; cells: [number, number, number][] }
  /** spawner 在 (tr,tc) 下了一块砖。 */
  | { t: 'spawn'; r: number; c: number; tr: number; tc: number }
  | { t: 'phase'; id: number; r: number; c: number; phased: boolean }
  | {
      t: 'bossHit';
      r: number;
      c: number;
      dmg: number;
      hp: number;
      blocked: boolean;
      face: Face | null;
    }
  | { t: 'bossPhase'; phase: 2 | 3 }
  | { t: 'bossAct'; act: BossAct | 'heal'; cells: [number, number][]; face?: Face | null }
  | { t: 'bossMove'; fr: number; fc: number; r: number; c: number; teleport: boolean }
  | {
      t: 'bossDie';
      type: BossType;
      r: number;
      c: number;
      w: number;
      h: number;
      cells: [number, number][];
    };

export type State = 'aim' | 'fly' | 'won' | 'lost';

/** 挡弹珠的。 */
export const isSolid = (b: Brick | null | undefined): b is Brick =>
  !!b &&
  (b.kind === 'brick' ||
    b.kind === 'bomb' ||
    b.kind === 'steel' ||
    b.kind === 'alarm' ||
    b.kind === 'boss' ||
    (b.kind === 'mob' && !b.phased));
/** 要打掉才算过关、压到发射线就输的（钢砖、Boss 不算）。 */
export const isTarget = (b: Brick | null | undefined): b is Brick =>
  !!b && (b.kind === 'brick' || b.kind === 'bomb' || b.kind === 'alarm' || b.kind === 'mob');
const hard = (b: Brick | null | undefined): b is Brick =>
  !!b && (b.kind === 'steel' || b.kind === 'boss');

export function clampAngle(a: number) {
  return Math.max(MIN_ANGLE, Math.min(Math.PI - MIN_ANGLE, a));
}

const NEAR: [number, number][] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [-1, -1],
  [-1, 1],
  [1, 0],
  [1, -1],
  [1, 1],
];
const DHAAL_FACES: Face[] = ['bottom', 'left', 'right'];
const JAADU_CYCLE: BossAct[] = ['summon', 'teleport', 'shield', 'wells'];

export class Field {
  readonly stage: StageDef | null;
  grid: (Brick | null)[][] = [];
  balls: Ball[] = [];
  ballCount: number;
  power: number;
  launchX = COLS / 2;
  state: State = 'aim';
  turn = 0;
  score = 0;
  broken = 0;
  revives = 0;
  /** 还没压下来的行（stage 模式）。 */
  queue: Cell[][] = [];
  boss: Boss | null = null;
  /** 这一发（瞄准中 = 马上要打的这一发）生效的效果，useItem 挂上，回合结束清掉。 */
  fx: Fx = { fire: false, pierce: false, freeze: false };
  /** 攒着的道具：捡到 +1，useItem 用掉 -1。每关从 0 开始。 */
  stock: Stock = { fire: 0, pierce: 0, freeze: 0, blast: 0 };
  private nextId = 1;
  private toEmit = 0;
  private emitWait = 0;
  private steps = 0;
  private angle = Math.PI / 2;
  private landed = false;
  private nextX = COLS / 2;
  private gained = 0;
  private rs: number;
  private bossDown = false;
  private killed = false;
  private idle = 0;
  /** 无尽模式：每回合新的一行由它给。 */
  private endlessRow: ((turn: number) => Cell[]) | null;

  constructor(stage: StageDef | null, endlessRow: ((turn: number) => Cell[]) | null = null) {
    this.stage = stage;
    this.endlessRow = endlessRow;
    this.rs = (Math.imul((stage?.n ?? 0) + 1, 0x9e3779b1) ^ 0x5bd1e995) >>> 0;
    for (let r = 0; r < ROWS; r++) this.grid.push(new Array<Brick | null>(COLS).fill(null));
    if (stage) {
      this.ballCount = stage.balls;
      this.power = stage.power;
      const vis = Math.min(stage.visible, stage.rows.length);
      // rows[0] 离玩家最近：放在第 vis 行，往上依次排
      for (let i = 0; i < vis; i++) this.setRow(vis - i, stage.rows[i]!);
      this.queue = stage.rows.slice(vis);
      if (stage.boss) this.initBoss(stage.boss);
    } else {
      this.ballCount = 1;
      this.power = 1;
      if (endlessRow) this.setRow(1, endlessRow(1));
    }
  }

  /** 场地自带的随机数（mulberry32），状态只是一个整数，clone 时跟着抄。 */
  private rnd() {
    this.rs = (this.rs + 0x6d2b79f5) >>> 0;
    let t = this.rs;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  private rint(n: number) {
    return Math.floor(this.rnd() * n);
  }
  private shuffle<T>(list: T[]): T[] {
    for (let i = list.length - 1; i > 0; i--) {
      const j = this.rint(i + 1);
      [list[i], list[j]] = [list[j]!, list[i]!];
    }
    return list;
  }

  private make(cell: NonNullable<Cell>): Brick {
    const b: Brick = { id: this.nextId++, kind: cell.kind, hp: cell.hp, max: cell.hp };
    if (cell.mob) b.mob = cell.mob;
    if (cell.dir) b.dir = cell.dir;
    if (cell.timer !== undefined) b.timer = cell.timer;
    if (cell.phased) b.phased = true;
    if (cell.drop) b.drop = cell.drop;
    if (b.kind === 'alarm' && b.timer === undefined) b.timer = ALARM_TURNS;
    if (b.kind === 'mob') {
      if (b.mob === undefined) b.mob = 'splitlet';
      if (b.mob === 'walker' && !b.dir) b.dir = 1;
      if ((b.mob === 'hopper' || b.mob === 'spawner') && b.timer === undefined) b.timer = 2;
    }
    return b;
  }

  private setRow(r: number, cells: Cell[]) {
    for (let c = 0; c < COLS; c++) {
      if (this.grid[r]![c]?.kind === 'boss') continue; // Boss 占着的格子进不来
      const cell = cells[c];
      this.grid[r]![c] = cell ? this.make(cell) : null;
    }
  }

  private initBoss(def: BossDef) {
    const big = def.type === 'raddi' || def.type === 'jaadugar';
    const w = big ? 3 : 2;
    const B: Boss = {
      type: def.type,
      evolved: !!def.evolved,
      r: 0,
      c: Math.floor((COLS - w) / 2),
      w,
      h: w,
      hp: def.hp,
      max: def.hp,
      timer: 1,
      intent: null,
      shieldFace: null,
      nextFace: null,
      phase: 1,
      immune: 0,
      dir: 1,
      acts: 0,
      rage: false,
      rageIn: def.rageAt ?? -1,
    };
    this.boss = B;
    for (let r = B.r; r < B.r + B.h; r++)
      for (let c = B.c; c < B.c + B.w; c++)
        this.grid[r]![c] = { id: this.nextId++, kind: 'boss', hp: B.hp, max: B.max };
    if (B.type === 'dhaal') {
      B.shieldFace = 'bottom';
      B.nextFace = 'left';
    }
    this.planBoss();
  }

  /** 还要打掉多少块（砖、炸药、闹钟、小怪；钢砖和 Boss 不算）。 */
  solidCount() {
    let n = 0;
    for (const row of this.grid) for (const b of row) if (isTarget(b)) n++;
    return n;
  }
  /** 最低的一块会压到发射线的东西在第几行（没有返回 -1）。 */
  lowestRow() {
    for (let r = ROWS - 1; r >= 0; r--) if (this.grid[r]!.some(isTarget)) return r;
    return -1;
  }
  /** 还剩多少行没压下来（Boss 关队列会循环，这个数没有意义，看 boss.hp）。 */
  rowsLeft() {
    return this.queue.length;
  }
  /** 这一回合每颗弹珠撞一下的伤害。 */
  hitPower() {
    return this.power * (this.fx.fire ? 2 : 1);
  }

  shoot(angle: number): boolean {
    if (this.state !== 'aim') return false;
    this.angle = clampAngle(angle);
    this.state = 'fly';
    this.toEmit = this.ballCount;
    this.emitWait = 0;
    this.steps = 0;
    this.idle = 0;
    this.landed = false;
    this.gained = 0;
    this.balls = [];
    return true;
  }

  /** 提前收回还在飞的弹珠（回合照常结束）。 */
  recall() {
    if (this.state !== 'fly') return;
    this.toEmit = 0;
    for (const b of this.balls) b.live = false;
  }

  // ───────────────────────── 伤害

  /**
   * 给 (r,c) 的东西一次伤害。face = 弹珠撞的是它的哪一面；闪电、爆炸、穿透传 null（盾挡不住）。
   */
  private damage(r: number, c: number, amount: number, ev: Ev[], face: Face | null = null) {
    const b = this.grid[r]?.[c];
    if (!b) return;
    if (b.kind === 'boss') {
      this.hitBoss(r, c, amount, ev, face);
      return;
    }
    if (b.kind === 'steel') {
      if (face) ev.push({ t: 'block', r, c, kind: 'steel' });
      return;
    }
    if (!isTarget(b) || b.phased) return;
    if (b.mob === 'shield' && face === 'bottom') {
      ev.push({ t: 'block', r, c, kind: 'mob' });
      return;
    }
    b.hp -= amount;
    this.idle = 0;
    if (b.hp > 0) {
      ev.push({ t: 'hit', r, c, hp: b.hp });
      return;
    }
    this.grid[r]![c] = null;
    this.killed = true;
    this.broken++;
    this.score += b.kind === 'mob' ? 20 : 10;
    ev.push(
      b.mob
        ? { t: 'break', r, c, kind: b.kind, mob: b.mob, id: b.id }
        : { t: 'break', r, c, kind: b.kind, id: b.id },
    );
    if (b.drop) {
      this.grid[r]![c] = { id: this.nextId++, kind: b.drop, hp: 1, max: 1 };
      ev.push({ t: 'drop', r, c, kind: b.drop });
    }
    if (b.mob === 'splitter') this.split(b, r, c, ev);
    if (b.kind === 'bomb') {
      ev.push({ t: 'boom', r, c });
      this.area(r, c, b.max, ev);
    }
  }

  /** 周围 8 格（centre = true 时连中间一共 9 格）各吃一次伤害；Boss 占好几格也只算一次。 */
  private area(r: number, c: number, amount: number, ev: Ev[], centre = false) {
    let bossDone = false;
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc && !centre) continue;
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) continue;
        if (this.grid[rr]![cc]?.kind === 'boss') {
          if (bossDone) continue;
          bossDone = true;
        }
        this.damage(rr, cc, amount, ev);
      }
  }

  private line(cells: [number, number][], ev: Ev[]) {
    let bossDone = false;
    const p = this.hitPower();
    for (const [r, c] of cells) {
      if (this.grid[r]![c]?.kind === 'boss') {
        if (bossDone) continue;
        bossDone = true;
      }
      this.damage(r, c, p, ev);
    }
  }

  private split(b: Brick, r: number, c: number, ev: Ev[]) {
    const hp = Math.max(1, Math.ceil(b.max / 3));
    const cells: [number, number][] = [];
    const cand: [number, number][] = [
      [r, c - 1],
      [r, c + 1],
      [r - 1, c],
      [r - 1, c - 1],
      [r - 1, c + 1],
      [r, c],
    ];
    for (const [rr, cc] of cand) {
      if (cells.length >= 2) break;
      if (rr < 0 || rr >= ROWS - 1 || cc < 0 || cc >= COLS) continue;
      if (this.grid[rr]![cc] || this.ballNear(rr, cc)) continue;
      this.grid[rr]![cc] = this.make({ kind: 'mob', mob: 'splitlet', hp });
      cells.push([rr, cc]);
    }
    ev.push({ t: 'split', r, c, cells });
  }

  /** 有没有正在飞的弹珠压在这一格上（不能凭空在弹珠身上长出砖）。 */
  private ballNear(r: number, c: number) {
    for (const b of this.balls) {
      if (!b.live) continue;
      const dx = b.x - Math.max(c, Math.min(c + 1, b.x));
      const dy = b.y - Math.max(r, Math.min(r + 1, b.y));
      if (dx * dx + dy * dy < (R + 0.05) * (R + 0.05)) return true;
    }
    return false;
  }

  private hitBoss(r: number, c: number, amount: number, ev: Ev[], face: Face | null) {
    const B = this.boss;
    if (!B || B.hp <= 0) return;
    if (B.immune > 0 || (face !== null && face === B.shieldFace)) {
      ev.push({ t: 'bossHit', r, c, dmg: 0, hp: B.hp, blocked: true, face });
      return;
    }
    B.hp = Math.max(0, B.hp - amount);
    this.idle = 0;
    ev.push({ t: 'bossHit', r, c, dmg: amount, hp: B.hp, blocked: false, face });
    for (let rr = B.r; rr < B.r + B.h; rr++)
      for (let cc = B.c; cc < B.c + B.w; cc++) {
        const cell = this.grid[rr]![cc];
        if (cell?.kind === 'boss') cell.hp = B.hp;
      }
    if (B.hp <= 0) {
      this.bossDown = true;
      return;
    }
    const ratio = B.hp / B.max;
    let phase: 1 | 2 | 3 = 1;
    if (B.type === 'raddi') phase = ratio < 0.5 ? 2 : 1;
    else if (B.type === 'jaadugar') phase = ratio < 1 / 3 ? 3 : ratio < 2 / 3 ? 2 : 1;
    if (phase > B.phase) {
      B.phase = phase;
      // 进入新阶段：手上的招提前到这回合末就放
      if (B.type === 'jaadugar') B.timer = 1;
      ev.push({ t: 'bossPhase', phase: phase as 2 | 3 });
    }
  }

  // ───────────────────────── 弹珠

  /** 圆心在 (x,y) 的弹珠压到了哪块实心砖。hardOnly：穿透时只有钢砖和 Boss 挡得住。 */
  private overlap(x: number, y: number, hardOnly = false): [number, number] | null {
    const r0 = Math.max(0, Math.floor(y - R));
    const r1 = Math.min(ROWS - 1, Math.floor(y + R));
    const c0 = Math.max(0, Math.floor(x - R));
    const c1 = Math.min(COLS - 1, Math.floor(x + R));
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const b = this.grid[r]![c];
        if (hardOnly ? !hard(b) : !isSolid(b)) continue;
        const dx = x - Math.max(c, Math.min(c + 1, x));
        const dy = y - Math.max(r, Math.min(r + 1, y));
        if (dx * dx + dy * dy < R * R) return [r, c];
      }
    return null;
  }

  private touch(ball: Ball, ev: Ev[]) {
    const r = Math.floor(ball.y);
    const c = Math.floor(ball.x);
    const b = this.grid[r]?.[c];
    if (!b) {
      ball.zap = 0;
      ball.pc = 0;
      return;
    }
    const blocks: boolean = isSolid(b);
    if (blocks || b.kind === 'mob') {
      ball.zap = 0;
      // 穿透：圆心进到一块砖里，打它一次
      if (this.fx.pierce && isTarget(b) && !b.phased && ball.pc !== b.id) {
        ball.pc = b.id;
        this.damage(r, c, this.hitPower(), ev, null);
      }
      return;
    }
    ball.pc = 0;
    if (ball.zap !== b.id) this.idle = 0;
    switch (b.kind) {
      case 'plus':
        this.grid[r]![c] = null;
        this.gained++;
        ev.push({ t: 'plus', r, c });
        return;
      case 'well':
        ball.live = false;
        b.hp--;
        ev.push({ t: 'swallow', r, c, left: b.hp });
        if (b.hp <= 0) {
          this.grid[r]![c] = null;
          ev.push({ t: 'wellClose', r, c });
        }
        return;
      case 'fire':
      case 'pierce':
      case 'freeze':
      case 'blast':
        // 先存着，玩家自己挑时候用（useItem）
        this.grid[r]![c] = null;
        this.stock[b.kind]++;
        ev.push({ t: 'pickup', r, c, kind: b.kind });
        return;
      default:
        break;
    }
    if (ball.zap === b.id) return;
    ball.zap = b.id;
    b.touched = true;
    if (b.kind === 'rowz' || b.kind === 'cross') {
      ev.push({ t: 'zap', r, c, kind: 'rowz' });
      const cells: [number, number][] = [];
      for (let cc = 0; cc < COLS; cc++) cells.push([r, cc]);
      this.line(cells, ev);
    }
    if (b.kind === 'colz' || b.kind === 'cross') {
      ev.push({ t: 'zap', r, c, kind: 'colz' });
      const cells: [number, number][] = [];
      for (let rr = 0; rr < ROWS; rr++) cells.push([rr, c]);
      this.line(cells, ev);
    }
  }

  /** 推进一步（DT 秒）。只在 'fly' 状态下有事发生。 */
  step(): Ev[] {
    const ev: Ev[] = [];
    if (this.state !== 'fly') return ev;
    this.steps++;
    if (this.toEmit > 0 && --this.emitWait <= 0) {
      this.toEmit--;
      this.emitWait = EMIT_STEPS;
      this.balls.push({
        x: this.launchX,
        y: ROWS - R - 0.01,
        vx: Math.cos(this.angle) * SPEED,
        vy: -Math.sin(this.angle) * SPEED,
        live: true,
        zap: 0,
        pc: 0,
      });
    }
    if (this.steps > TURN_MAX_STEPS || ++this.idle > IDLE_STEPS) this.recall();

    const pierce = this.fx.pierce;
    const power = this.hitPower();
    let flying = 0;
    for (const b of this.balls) {
      if (!b.live) continue;
      let nx = b.x + b.vx * DT;
      if (nx < R) {
        nx = R;
        b.vx = Math.abs(b.vx);
      } else if (nx > COLS - R) {
        nx = COLS - R;
        b.vx = -Math.abs(b.vx);
      }
      const hx = this.overlap(nx, b.y, pierce);
      if (hx) {
        this.damage(hx[0], hx[1], power, ev, b.vx > 0 ? 'left' : 'right');
        b.vx = -b.vx;
        nx = b.x;
      }
      let ny = b.y + b.vy * DT;
      if (ny < R) {
        ny = R;
        b.vy = Math.abs(b.vy);
      }
      const hy = this.overlap(nx, ny, pierce);
      if (hy) {
        this.damage(hy[0], hy[1], power, ev, b.vy < 0 ? 'bottom' : 'top');
        b.vy = -b.vy;
        ny = b.y;
      }
      b.x = nx;
      b.y = ny;
      if (b.y >= ROWS - R && b.vy > 0) {
        b.live = false;
        const first = !this.landed;
        if (first) {
          this.landed = true;
          this.nextX = Math.max(0.5, Math.min(COLS - 0.5, b.x));
        }
        ev.push({ t: 'land', x: b.x, first });
        continue;
      }
      this.touch(b, ev);
      if (b.live) flying++;
      if (this.bossDown) break;
    }
    if (this.bossDown) this.bossDie(ev);
    else if ((flying === 0 && this.toEmit === 0) || this.allClear()) this.endTurn(ev);
    return ev;
  }

  // ───────────────────────── 回合结束

  /** 最后一块刚被打掉（普通关、队列也空了）：不用等弹珠落地，这回合直接结束、过关。 */
  private allClear() {
    if (!this.killed) return false;
    this.killed = false;
    return !!this.stage && !this.boss && this.queue.length === 0 && this.solidCount() === 0;
  }

  private endTurn(ev: Ev[]) {
    this.balls = [];
    this.turn++;
    this.ballCount += this.gained;
    this.gained = 0;
    if (this.landed) this.launchX = this.nextX;
    for (const row of this.grid) for (let c = 0; c < COLS; c++) if (row[c]?.touched) row[c] = null;
    const frozen = this.fx.freeze;
    this.fx = { fire: false, pierce: false, freeze: false };

    if (this.stage && !this.boss && this.queue.length === 0 && this.solidCount() === 0) {
      this.state = 'won';
      ev.push({ t: 'turnEnd' }, { t: 'won' });
      return;
    }
    if (frozen) {
      ev.push({ t: 'frozen' }, { t: 'turnEnd' });
      this.state = 'aim';
      return;
    }
    // 闹钟走字
    let drops = this.boss?.rage ? 2 : 1;
    const every = this.stage?.dropEvery ?? 1;
    if (every > 1 && this.turn % every !== 0) drops = 0;
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const b = this.grid[r]![c];
        if (b?.kind !== 'alarm') continue;
        b.timer = (b.timer ?? ALARM_TURNS) - 1;
        if (b.timer <= 0) {
          b.timer = ALARM_TURNS;
          drops = 2;
          ev.push({ t: 'alarmRing', r, c });
        }
      }
    for (let i = 0; i < drops; i++) {
      if (!this.shift(ev)) {
        this.state = 'lost';
        ev.push({ t: 'turnEnd' }, { t: 'lost' });
        return;
      }
    }
    if (!this.stage) this.score += 5;
    this.mobsAct(ev);
    if (this.boss) this.bossTurn(ev);
    ev.push({ t: 'turnEnd' });
    this.state = 'aim';
  }

  /** 砖墙下压一行，顶上补新的一行；Boss 不动，被它挡住的东西从它身下钻出来。压到发射线返回 false。 */
  private shift(ev: Ev[]): boolean {
    const out: (Brick | null)[][] = [];
    for (let r = 0; r < ROWS; r++) {
      const row = new Array<Brick | null>(COLS).fill(null);
      for (let c = 0; c < COLS; c++)
        if (this.grid[r]![c]?.kind === 'boss') row[c] = this.grid[r]![c]!;
      out.push(row);
    }
    for (let c = 0; c < COLS; c++)
      for (let r = ROWS - 2; r >= 0; r--) {
        const b = this.grid[r]![c];
        if (!b || b.kind === 'boss') continue;
        let t = r + 1;
        while (t < ROWS && out[t]![c]) t++;
        if (t < ROWS) out[t]![c] = b;
      }
    this.grid = out;
    if (this.stage && this.queue.length === 0 && this.stage.loop)
      this.queue = this.stage.rows.slice(Math.min(this.stage.visible, this.stage.rows.length));
    const next = this.stage ? this.queue.shift() : this.endlessRow?.(this.turn + 1);
    if (next) this.setRow(this.stage ? 0 : 1, next);
    ev.push({ t: 'shift' });
    const last = this.grid[ROWS - 1]!;
    if (last.some(isTarget)) return false;
    // 掉到发射线上的道具、井直接没了；钢砖碎掉
    for (let c = 0; c < COLS; c++) {
      const b = last[c];
      if (!b || b.kind === 'boss') continue;
      if (b.kind === 'steel') ev.push({ t: 'crumble', r: ROWS - 1, c, kind: 'steel' });
      last[c] = null;
    }
    return true;
  }

  private mobsAct(ev: Ev[]) {
    const list: [Brick, number, number][] = [];
    for (let r = ROWS - 1; r >= 0; r--)
      for (let c = 0; c < COLS; c++) {
        const b = this.grid[r]![c];
        if (b?.kind === 'mob') list.push([b, r, c]);
      }
    for (const [b, r, c] of list) {
      if (this.grid[r]![c] !== b) continue;
      switch (b.mob) {
        case 'walker': {
          const dir = b.dir ?? 1;
          const tc = c + dir;
          if (tc >= 0 && tc < COLS && !this.grid[r]![tc]) {
            this.grid[r]![c] = null;
            this.grid[r]![tc] = b;
            ev.push({ t: 'mobMove', id: b.id, mob: 'walker', fr: r, fc: c, r, c: tc });
            // 前面没路了就提前掉头，箭头永远指着下一步
            const nc = tc + dir;
            if (nc < 0 || nc >= COLS) b.dir = -dir as 1 | -1;
          } else {
            b.dir = -dir as 1 | -1;
            ev.push({ t: 'mobTurn', id: b.id, r, c, dir: b.dir });
          }
          break;
        }
        case 'healer': {
          const cells: [number, number, number][] = [];
          for (const [dr, dc] of NEAR) {
            const o = this.grid[r + dr]?.[c + dc];
            if (!isTarget(o) || o.hp >= o.max) continue;
            o.hp = Math.min(o.max, o.hp + Math.max(1, Math.ceil(o.max * HEAL_RATE)));
            cells.push([r + dr, c + dc, o.hp]);
          }
          if (cells.length) ev.push({ t: 'heal', r, c, cells });
          break;
        }
        case 'spawner': {
          b.timer = (b.timer ?? 2) - 1;
          if (b.timer > 0) break;
          b.timer = 2;
          for (const [dr, dc] of NEAR) {
            const tr = r + dr;
            const tc = c + dc;
            if (tr < 0 || tr >= ROWS - 1 || tc < 0 || tc >= COLS || this.grid[tr]![tc]) continue;
            this.grid[tr]![tc] = this.make({
              kind: 'brick',
              hp: Math.max(1, Math.round(b.max * SPAWN_RATE)),
            });
            ev.push({ t: 'spawn', r, c, tr, tc });
            break;
          }
          break;
        }
        case 'hopper': {
          b.timer = (b.timer ?? 2) - 1;
          if (b.timer > 0) break;
          b.timer = 2;
          // 不会直接跳到发射线上
          if (r + 1 < ROWS - 1 && !this.grid[r + 1]![c]) {
            this.grid[r]![c] = null;
            this.grid[r + 1]![c] = b;
            ev.push({ t: 'mobMove', id: b.id, mob: 'hopper', fr: r, fc: c, r: r + 1, c });
          }
          break;
        }
        case 'ghost':
          b.phased = !b.phased;
          ev.push({ t: 'phase', id: b.id, r, c, phased: b.phased });
          break;
        default:
          break;
      }
    }
  }

  // ───────────────────────── Boss

  private unit() {
    return Math.max(1, this.stage?.unit ?? this.ballCount * this.power * 0.5);
  }

  /** 找 n 个空格：rows [r0,r1]，离 Boss 近的优先。 */
  private freeCells(r0: number, r1: number, n: number, nearBoss = true): [number, number][] {
    const B = this.boss!;
    const cx = B.c + B.w / 2 - 0.5;
    const cand: [number, number, number][] = [];
    for (let r = Math.max(0, r0); r <= Math.min(ROWS - 3, r1); r++)
      for (let c = 0; c < COLS; c++)
        if (!this.grid[r]![c])
          cand.push([r, c, (nearBoss ? Math.abs(c - cx) + (r - B.r) * 0.5 : 0) + this.rnd() * 1.5]);
    cand.sort((a, b) => a[2] - b[2]);
    return cand.slice(0, n).map(([r, c]) => [r, c]);
  }

  private summon(n: number, ev: Ev[], types?: MobType[]): [number, number][] {
    const B = this.boss!;
    const ch2 = (this.stage?.chapter ?? 1) === 2;
    const pool: MobType[] =
      types ?? (ch2 ? ['walker', 'hopper', 'shield', 'ghost'] : ['walker', 'hopper']);
    const cells = this.freeCells(B.r, B.r + B.h + 1, n);
    const drops = this.stage?.drops ?? ['plus'];
    for (const [r, c] of cells) {
      const mob = pool[this.rint(pool.length)]!;
      const k = mob === 'walker' ? 0.55 : 0.4;
      const cell: NonNullable<Cell> = {
        kind: 'mob',
        mob,
        hp: Math.max(1, Math.round(this.unit() * k)),
      };
      if (mob === 'walker') cell.dir = this.rnd() < 0.5 ? 1 : -1;
      if (this.rnd() < SUMMON_DROP) cell.drop = drops[this.rint(drops.length)]!;
      this.grid[r]![c] = this.make(cell);
    }
    if (cells.length) ev.push({ t: 'bossAct', act: 'summon', cells });
    return cells;
  }

  private throwBricks(n: number, steel: number, ev: Ev[], act: 'throw' | 'junk') {
    const B = this.boss!;
    const cells = this.freeCells(B.r + B.h, B.r + B.h + (act === 'junk' ? 3 : 2), n + steel, false);
    cells.forEach(([r, c], i) => {
      this.grid[r]![c] =
        i < steel
          ? this.make({ kind: 'steel', hp: 1 })
          : this.make({
              kind: 'brick',
              hp: Math.max(1, Math.round(this.unit() * (0.5 + this.rnd() * 0.4))),
            });
    });
    if (cells.length) ev.push({ t: 'bossAct', act, cells });
  }

  private wellHp() {
    return Math.max(2, Math.round(this.ballCount * 0.15));
  }

  private placeWells(cells: [number, number][], ev: Ev[]) {
    const put: [number, number][] = [];
    for (const [r, c] of cells) {
      if (this.grid[r]![c] || r >= ROWS - 2) continue;
      this.grid[r]![c] = this.make({ kind: 'well', hp: this.wellHp() });
      put.push([r, c]);
    }
    if (put.length) ev.push({ t: 'bossAct', act: 'wells', cells: put });
  }

  /** Boss 挪到 (nr,nc)：新位置上原有的东西换到它腾出来的格子里，放不下的碎掉。 */
  private moveBoss(nr: number, nc: number, teleport: boolean, ev: Ev[]): [number, number][] {
    const B = this.boss!;
    const bricks: Brick[] = [];
    const oldCells: [number, number][] = [];
    for (let r = B.r; r < B.r + B.h; r++)
      for (let c = B.c; c < B.c + B.w; c++) {
        bricks.push(this.grid[r]![c]!);
        oldCells.push([r, c]);
        this.grid[r]![c] = null;
      }
    const moved: [Brick, number, number][] = [];
    let i = 0;
    for (let r = nr; r < nr + B.h; r++)
      for (let c = nc; c < nc + B.w; c++) {
        const o = this.grid[r]![c];
        if (o) moved.push([o, r, c]);
        this.grid[r]![c] = bricks[i++]!;
      }
    const vacated = oldCells.filter(
      ([r, c]) => !(r >= nr && r < nr + B.h && c >= nc && c < nc + B.w),
    );
    // 尽量换到同一行的空位上（横着滚的时候就是左右对调）
    const spare = vacated.slice();
    for (const [o, r, c] of moved) {
      let k = spare.findIndex((v) => v[0] === r);
      if (k < 0) k = spare.length ? 0 : -1;
      if (k < 0) {
        ev.push({ t: 'crumble', r, c, kind: o.kind });
        continue;
      }
      const to = spare.splice(k, 1)[0]!;
      this.grid[to[0]]![to[1]] = o;
    }
    ev.push({ t: 'bossMove', fr: B.r, fc: B.c, r: nr, c: nc, teleport });
    B.r = nr;
    B.c = nc;
    return vacated.filter(([r, c]) => !this.grid[r]![c]);
  }

  private teleport(ev: Ev[]): [number, number][] {
    const B = this.boss!;
    const maxR = B.w === 3 ? 1 : 2;
    let best: [number, number][] = [];
    let bestV = Infinity;
    for (let r = 0; r <= maxR; r++)
      for (let c = 0; c <= COLS - B.w; c++) {
        if (Math.abs(c - B.c) < 2 && Math.abs(r - B.r) < 2) continue;
        let v = 0;
        for (let rr = r; rr < r + B.h; rr++)
          for (let cc = c; cc < c + B.w; cc++) {
            const o = this.grid[rr]![cc];
            if (o && o.kind !== 'boss') v += o.kind === 'steel' || o.kind === 'mob' ? 2 : 1;
          }
        if (v < bestV) {
          bestV = v;
          best = [];
        }
        if (v === bestV) best.push([r, c]);
      }
    if (!best.length) return [];
    const [nr, nc] = best[this.rint(best.length)]!;
    return this.moveBoss(nr, nc, true, ev);
  }

  /** 定下一招和倒数。 */
  private planBoss() {
    const B = this.boss!;
    switch (B.type) {
      case 'lattu':
        B.intent = B.evolved && B.acts % 2 === 1 ? 'summon' : 'throw';
        B.timer = B.evolved ? 2 : 3;
        break;
      case 'matka':
        B.intent = B.evolved && B.acts % 4 === 3 ? 'wells' : 'summon';
        B.timer = 1;
        break;
      case 'dhaal':
        B.intent = 'rotate';
        B.timer = 2;
        break;
      case 'chuha':
        B.intent = 'teleport';
        B.timer = 2;
        break;
      case 'raddi':
        B.intent = 'junk';
        B.timer = 2;
        break;
      case 'jaadugar':
        B.intent = JAADU_CYCLE[B.acts % JAADU_CYCLE.length]!;
        B.timer = 4 - B.phase;
        break;
    }
  }

  private bossTurn(ev: Ev[]) {
    const B = this.boss!;
    if (B.immune > 0) B.immune--;
    if (B.rageIn > 0 && --B.rageIn === 0) {
      B.rage = true;
      ev.push({ t: 'bossAct', act: 'rage', cells: [] });
    }
    // 每回合都做的事
    if (B.type === 'lattu') {
      let nc = B.c + B.dir;
      if (nc < 0 || nc > COLS - B.w) {
        B.dir = -B.dir as 1 | -1;
        nc = B.c + B.dir;
      }
      this.moveBoss(B.r, nc, false, ev);
      if (nc + B.dir < 0 || nc + B.dir > COLS - B.w) B.dir = -B.dir as 1 | -1;
    }
    if (B.type === 'raddi' && B.phase >= 2) this.summon(1, ev);
    if (--B.timer > 0) return;
    const act = B.intent;
    switch (act) {
      case 'throw':
        this.throwBricks(2, 0, ev, 'throw');
        break;
      case 'junk':
        this.throwBricks(2, 1, ev, 'junk');
        break;
      case 'summon':
        if (B.type === 'lattu') this.summon(2, ev, ['walker']);
        else if (B.type === 'jaadugar') this.summon(B.phase >= 2 ? 3 : 2, ev);
        else this.summon(B.evolved ? 2 : 1 + (B.acts % 2), ev);
        break;
      case 'rotate': {
        B.shieldFace = B.nextFace;
        const i = DHAAL_FACES.indexOf(B.shieldFace ?? 'bottom');
        B.nextFace = DHAAL_FACES[(i + 1) % DHAAL_FACES.length]!;
        ev.push({ t: 'bossAct', act: 'rotate', cells: [], face: B.shieldFace });
        if (B.evolved && B.hp < B.max) {
          B.hp = Math.min(B.max, B.hp + Math.ceil(B.max * 0.04));
          ev.push({ t: 'bossAct', act: 'heal', cells: [] });
        }
        break;
      }
      case 'teleport': {
        const left = this.teleport(ev);
        if (B.type === 'chuha') {
          this.shuffle(left);
          this.placeWells(left.slice(0, B.evolved ? 2 : 1 + (B.acts % 2)), ev);
          if (B.evolved) this.throwBricks(1, 0, ev, 'throw');
        }
        break;
      }
      case 'shield':
        B.immune = 1;
        ev.push({ t: 'bossAct', act: 'shield', cells: [] });
        break;
      case 'wells':
        this.placeWells(this.freeCells(3, 6, B.type === 'jaadugar' ? 2 : 1, false), ev);
        break;
      default:
        break;
    }
    B.acts++;
    this.planBoss();
  }

  /** Boss 死了：场上剩下的全碎，立刻过关。 */
  private bossDie(ev: Ev[], shot = true) {
    const B = this.boss!;
    this.bossDown = false;
    const cells: [number, number][] = [];
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const b = this.grid[r]![c];
        if (!b) continue;
        if (b.kind !== 'boss') cells.push([r, c]);
        this.grid[r]![c] = null;
      }
    this.queue = [];
    this.balls = [];
    this.toEmit = 0;
    if (shot) this.turn++;
    this.ballCount += this.gained;
    this.gained = 0;
    this.fx = { fire: false, pierce: false, freeze: false };
    this.score += B.w === 3 ? (B.type === 'jaadugar' ? 2000 : 1000) : 300;
    this.state = 'won';
    ev.push({ t: 'bossDie', type: B.type, r: B.r, c: B.c, w: B.w, h: B.h, cells });
    ev.push({ t: 'turnEnd' }, { t: 'won' });
  }

  // ───────────────────────── 道具、结算

  /** 现在能不能用这个道具：瞄准中、手里有、这一发还没挂过同一种效果。 */
  canUse(kind: ItemKind): boolean {
    if (this.state !== 'aim' || !(this.stock[kind] > 0)) return false;
    return kind === 'blast' || !this.fx[kind];
  }

  /** 爆破一下打多少血（跟着 hitPower 走：先用了火焰的话也翻倍）。 */
  blastPower() {
    return this.hitPower() * this.ballCount * BLAST_K;
  }

  /**
   * 用掉一个攒着的道具（只能在瞄准时）。用不了（不在瞄准、没存货、这一发已经挂过同一种、
   * 爆破没给格子或格子出界）返回 null，什么都不变。
   *  - fire：马上要打的这一发威力 ×2；pierce：这一发穿透；freeze：这一发打完墙和怪都不动。
   *    返回 [{ t: 'armed', kind }]，效果记在 fx 上，回合结束清掉。fire 和 pierce 可以同一发一起用。
   *  - blast：立刻对 (r,c) 为中心的 3×3 各造成 blastPower() 的伤害（Boss 只算一次），
   *    返回 blast + hit/break/drop/split/boom/bossHit/bossPhase… 不算一回合（turn 不加）。
   *    如果这一炸直接过关（普通关清空且队列空 / Boss 死了），state 变 'won'，事件以 turnEnd、won 结尾。
   * 冷却时间逻辑层不管，UI 自己计时。
   */
  useItem(kind: ItemKind, r?: number, c?: number): Ev[] | null {
    if (!this.canUse(kind)) return null;
    if (kind !== 'blast') {
      this.stock[kind]--;
      this.fx[kind] = true;
      return [{ t: 'armed', kind }];
    }
    if (r === undefined || c === undefined) return null;
    if (!Number.isInteger(r) || !Number.isInteger(c)) return null;
    if (r < 0 || r >= ROWS - 1 || c < 0 || c >= COLS) return null;
    this.stock.blast--;
    const ev: Ev[] = [{ t: 'blast', r, c }];
    this.area(r, c, this.blastPower(), ev, true);
    this.killed = false;
    this.idle = 0;
    if (this.bossDown) this.bossDie(ev, false);
    else if (this.stage && !this.boss && this.queue.length === 0 && this.solidCount() === 0) {
      this.state = 'won';
      ev.push({ t: 'turnEnd' }, { t: 'won' });
    }
    return ev;
  }

  /** 复活：清掉最下面 REVIVE_ROWS 行的砖，接着打。Boss 不会被清掉。 */
  revive(): [number, number][] {
    if (this.state !== 'lost') return [];
    const cleared: [number, number][] = [];
    for (let r = ROWS - 1; r >= ROWS - 1 - REVIVE_ROWS; r--)
      for (let c = 0; c < COLS; c++) {
        const b = this.grid[r]![c];
        if (b && b.kind !== 'boss') {
          this.grid[r]![c] = null;
          cleared.push([r, c]);
        }
      }
    this.revives++;
    this.state = 'aim';
    return cleared;
  }

  /** 补给：这一局多带几颗弹珠。 */
  addBalls(n: number) {
    if (this.state === 'won' || this.state === 'lost') return false;
    this.ballCount += n;
    return true;
  }

  stars(): number {
    if (!this.stage || this.state !== 'won') return 0;
    return this.turn <= this.stage.par ? 3 : this.turn <= this.stage.par + 3 ? 2 : 1;
  }
  finalScore(): number {
    if (!this.stage || this.state !== 'won') return this.score;
    return this.score + Math.max(0, this.stage.par + 6 - this.turn) * 25;
  }

  /** 瞄准线：从发射点出发，画到第一次撞砖（或撞墙 bounces 次）为止的折线。 */
  aimPath(angle: number, bounces = 1): [number, number][] {
    const a = clampAngle(angle);
    const hardOnly = this.fx.pierce;
    let x = this.launchX;
    let y = ROWS - R - 0.01;
    let vx = Math.cos(a) * SPEED;
    let vy = -Math.sin(a) * SPEED;
    const pts: [number, number][] = [[x, y]];
    let left = bounces;
    for (let i = 0; i < 2400; i++) {
      let nx = x + vx * DT;
      let wall = false;
      if (nx < R || nx > COLS - R) {
        nx = Math.max(R, Math.min(COLS - R, nx));
        vx = -vx;
        wall = true;
      }
      let ny = y + vy * DT;
      if (ny < R) {
        ny = R;
        vy = -vy;
        wall = true;
      }
      if (this.overlap(nx, ny, hardOnly) || ny >= ROWS - R) {
        pts.push([nx, ny]);
        return pts;
      }
      x = nx;
      y = ny;
      if (wall) {
        pts.push([x, y]);
        if (left-- <= 0) return pts;
      }
    }
    pts.push([x, y]);
    return pts;
  }

  /** 把这一回合跑完（测试、bot 用）。 */
  runTurn(angle: number): Ev[] {
    const all: Ev[] = [];
    if (!this.shoot(angle)) return all;
    while (this.state === 'fly') for (const e of this.step()) all.push(e);
    return all;
  }

  clone(): Field {
    const c = Object.create(Field.prototype) as Field;
    Object.assign(c, this, {
      grid: this.grid.map((row) => row.map((b) => (b ? { ...b } : null))),
      balls: this.balls.map((b) => ({ ...b })),
      queue: this.queue.slice(),
      boss: this.boss ? { ...this.boss } : null,
      fx: { ...this.fx },
      stock: { ...this.stock },
    });
    return c;
  }
}
