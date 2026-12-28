/**
 * Bazaar Jodi 的纯逻辑（不依赖 Phaser）：堆叠的牌、篮子、货槽、推车、道具。
 *
 * 玩法：点一块“拿得到”的牌（上面没有牌压着、没上锁），它飞进货槽（tray，7 格），
 * 和同类排在一起；同类凑满 3 张立刻消掉。牌全部清空就赢；货槽放满 7 张还消不掉就输。
 *
 *  - 篮子 tokri：一摞牌，只有最上面一张拿得到。
 *  - 推车 thela：“移出”道具把货槽最左边 3 张放到推车上（最多 6 张），推车上的牌随时可以拿回来。
 *  - 盖布 hidden：被压着时只显示背面，露出来才翻开。
 *  - 铜锁 lock：露出来以后还要再消 k 组才解开（每消一组，所有露着的锁各减 1）。
 *  - 冰块 ice：第一下敲碎，第二下才拿走。
 *  - 金牌 gold：照常配对，消掉时额外加分、加金币。
 *
 * 第 7 关起有小怪和陷阱，第 10、20… 关有 Boss（都在这个类里，见“小怪与 Boss”一节）：
 *  - 猴子 bandar 蹲在牌上，那块牌拿不了；点猴子它就跳到别的牌上，赶够次数才跑掉。
 *  - 乌鸦 kauwa 落在牌堆边上，隔几步往一块露着的牌上扔片叶子（看不见正面，照样能拿）。
 *  - 老鼠 chuha 隔一阵钻进货槽占一格，待几步自己走；点它也能赶走。
 *  - 山羊 bakri 趴在两块牌上，消够几组才起身。
 *  - 假货 fake 正面画的是别的货，进了货槽才露出真身；鞭炮 fuse 露出来几步内不拿就炸黑旁边的牌；
 *    铁链 chain 两块拴在一起，拿一块另一块也跟着进货槽。
 *  - Boss 站在牌堆上面，血量 = 剩下的牌；每隔几步出一招（叫小怪、扔叶子、贴锁……），
 *    血量掉到一定程度换下一阶段并掉道具。
 * 小怪和 Boss 都按“步数”行动（拿牌、敲冰、赶小怪各算一步），随机数只和关卡、步数有关。
 *
 * 所有操作都返回一串事件（Ev[]），画面照着播动画。同一关 + 同一个种子 + 同一串操作，结果永远一样；
 * 连击按“操作步数”算而不是真实时间，方便测试和好友对战对账。
 */
import { makeRng, mixSeed } from '../../../_kit/src/td';
import { deal, type DealTile } from './deal';
import {
  BAG_LOOT,
  BOARD_H,
  BOARD_W,
  THELA_CAP,
  THELA_ROW,
  TRAY_CAP,
  buildLinks,
  overlap,
  type BagLoot,
  type BossDef,
  type BossSkill,
  type FoeKind,
  type Loot,
  type StageDef,
  type TileDef,
} from './geo';
import { solve } from './solver';

export * from './geo';

/** 两次消除之间最多隔几次拿牌还算连击（连着拿 3 张同类正好是 3）。 */
export const COMBO_WINDOW = 4;
/** 连击封顶：分数最多 ×(1 + 0.1×COMBO_CAP)。 */
export const COMBO_CAP = 10;
/** 消一组的基础分。 */
export const BASE_SCORE = 30;
/** 组里每有一张金牌额外加的分。 */
export const GOLD_SCORE = 50;
/** 无尽模式清掉第 w 波的奖励分 = WAVE_BONUS × w。 */
export const WAVE_BONUS = 100;

export type Where = 'board' | 'tokri' | 'tray' | 'thela' | 'gone';
export type State = 'play' | 'won' | 'lost';

export interface Tile {
  id: number;
  kind: number;
  x: number;
  y: number;
  z: number;
  basket: number;
  /** 还盖着布（没翻开）。 */
  hidden: boolean;
  /** 锁还剩几下；0 = 没锁。 */
  lock: number;
  /** 冰还没敲。 */
  ice: boolean;
  gold: boolean;
  /** 叶子/煤灰盖住正面还剩几步（0 = 没有；风一吹就掉，照样能拿）。 */
  leaf: number;
  /** 假货：正面画成哪一种（-1 = 不是假货）。 */
  fake: number;
  /** 假货露出来以后再过几步就露馅。 */
  fakeT: number;
  /** 鞭炮还剩几步（0 = 没有）。 */
  fuse: number;
  /** 拴着的另一块（-1 = 没有）。 */
  chain: number;
  where: Where;
  /** 在推车的第几格（不在推车上是 -1）。 */
  slot: number;
}

export type Ev =
  /** 冰被敲碎（牌还在原地）。 */
  | { t: 'crack'; id: number }
  /** 牌进了货槽的第 index 格（它后面的牌各往右挪一格）。pulled = 被铁链拽过来的。 */
  | { t: 'move'; id: number; from: 'board' | 'tokri' | 'thela'; index: number; pulled?: boolean }
  /** 货槽里从第 index 格起的三张消掉了。magnet=true 时这组是吸铁石直接凑的。 */
  | {
      t: 'clear';
      ids: number[];
      kind: number;
      index: number;
      combo: number;
      gained: number;
      gold: number;
      magnet: boolean;
    }
  /** 压着它的牌都没了（现在露在最上面）。 */
  | { t: 'free'; id: number }
  /** 盖布掀开，看得见种类了。 */
  | { t: 'reveal'; id: number; kind: number }
  /** 锁减了一下；left=0 就是解开了。 */
  | { t: 'unlock'; id: number; left: number }
  /** 篮子变了：现在最上面是 top（空了是 -1），还剩 left 张。 */
  | { t: 'tokri'; basket: number; top: number; left: number }
  /** 货槽最左边几张挪到了推车的 slots 格。 */
  | { t: 'out'; ids: number[]; slots: number[] }
  /** 吸铁石：从场上直接取走 ids（可能是被压着的），和货槽里同类的 trayIds 凑成一组。 */
  | { t: 'magnet'; kind: number; ids: number[]; trayIds: number[] }
  /** 洗牌：这些牌换了种类。solvable=false 说明当前局面怎么洗都救不了（货槽已经堵死）。 */
  | { t: 'shuffle'; changes: { id: number; kind: number }[]; solvable: boolean }
  /** 撤回：牌从货槽回到原处；covered 是因此又被压住的牌。 */
  | { t: 'undo'; id: number; to: 'board' | 'tokri' | 'thela'; slot: number; covered: number[] }
  /** 复活时推车放不下：货槽里的牌放回了棋盘（新位置）。 */
  | { t: 'back'; placed: { id: number; x: number; y: number; z: number }[] }
  | { t: 'revive' }
  /** 无尽模式：清空了，补上第 wave 波（新牌 ids）。 */
  | { t: 'wave'; wave: number; ids: number[]; bonus: number }
  | { t: 'win' }
  | { t: 'lose'; reason: 'full' | 'stuck' }
  // ── 小怪与 Boss
  /** 小怪来了（by：开局就在 / Boss 叫来的 / 老鼠从洞里钻出来）。 */
  | { t: 'foeIn'; uid: number; kind: FoeKind; by: 'start' | 'boss' | 'hole' }
  /** 猴子从一块牌跳到另一块。 */
  | { t: 'hop'; uid: number; from: number; to: number }
  /** 小怪走了：shoo 被赶走、tired 自己走、cage 被笼子抓走、free 脚下的牌没了。 */
  | { t: 'foeOut'; uid: number; why: 'shoo' | 'tired' | 'cage' | 'free'; loot: Loot | null }
  /** 老鼠回洞里了（过一阵还会再来）。 */
  | { t: 'away'; uid: number }
  /** 这些牌被叶子（乌鸦、Boss）或煤灰（鞭炮）盖住了正面。 */
  | { t: 'leaf'; ids: number[]; by: 'kauwa' | 'boss' | 'boom'; uid: number }
  /** 叶子/煤灰掉了（时间到）。 */
  | { t: 'unleaf'; ids: number[] }
  /** 这些牌变成了假货（正面画成 shown）。 */
  | { t: 'nakli'; ids: number[]; shown: number[] }
  /** 假货露出真身（进货槽或灯笼照到）。 */
  | { t: 'unfake'; id: number; kind: number }
  /** Boss 给这些牌贴了锁。 */
  | { t: 'tagLock'; ids: number[]; n: number }
  | { t: 'chainOn'; a: number; b: number }
  | { t: 'fuseOn'; ids: number[]; n: number }
  /** 鞭炮炸了：id 是鞭炮，ids 是被熏黑的牌。 */
  | { t: 'boom'; id: number; ids: number[] }
  /** 天黑了 / 天亮了（Boss 的招：大部分牌看不见正面）。 */
  | { t: 'dark'; on: boolean }
  /** Boss 出招。 */
  | { t: 'skill'; skill: BossSkill; phase: number }
  /** Boss 掉血（hp = 还剩几组）。 */
  | { t: 'hit'; hp: number; max: number }
  /** Boss 进入第 phase 阶段（从 0 起），掉下 loot。 */
  | { t: 'phase'; phase: number; loot: Loot[] }
  /** 掉道具（uid = 哪个小怪掉的；-1 = Boss）。 */
  | { t: 'loot'; items: Loot[]; uid: number }
  /** 灯笼：照出所有盖布、叶子、假货，赶走黑夜（ids = 翻开的牌）。 */
  | { t: 'lantern'; ids: number[] }
  /** 笼子：抓走所有小怪，Boss 停 stun 步。 */
  | { t: 'cage'; uids: number[]; stun: number };

/** 场上的一只小怪。 */
export interface Foe {
  uid: number;
  kind: FoeKind;
  /** 猴子/山羊脚下的牌（老鼠、乌鸦是 -1）。 */
  on: number;
  on2: number;
  /** 猴子还能跳几次 / 乌鸦还剩几片叶子 / 老鼠还来几趟 / 山羊还要消几组。 */
  life: number;
  /** 乌鸦、老鼠的周期（步）。 */
  every: number;
  /** 乌鸦：还有几步扔叶子；老鼠：在货槽里还待几步 / 在洞里还有几步出来。 */
  timer: number;
  stay: number;
  drop: Loot | null;
  /** here = 在场（老鼠：在货槽里）；away = 老鼠回洞了；gone = 走了。 */
  state: 'here' | 'away' | 'gone';
  by: 'start' | 'boss' | 'hole';
}

export interface BossState {
  def: BossDef;
  phase: number;
  /** 还有几步出招。 */
  timer: number;
  /** 下一招用本阶段的第几个。 */
  next: number;
  /** 被笼子关着还剩几步。 */
  stun: number;
  /** 开局一共几组（血量上限）。 */
  max: number;
}

/** 叶子盖几步、煤灰盖几步、Boss 变的假货装几步。 */
export const LEAF_STEPS = 9;
export const SOOT_STEPS = 12;
export const FAKE_STEPS = 10;

/** 黑夜里还看得见的牌：每三块大约一块（灯笼照着）。 */
export function litInDark(id: number, seed: number) {
  return ((Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(seed + 7, 0x85ebca6b)) >>> 0) % 3 === 0;
}

interface UndoRec {
  id: number;
  from: 'board' | 'tokri' | 'thela';
  slot: number;
  since: number;
}

export interface BazaarOpts {
  /** 洗牌、复活摆位用的随机种子（同种子同操作 → 同结果）。 */
  seed?: number;
  /** 无尽模式：清空后要第 wave 波的牌。 */
  refill?: (wave: number) => StageDef;
}

/** 存档：纯 JSON。 */
export interface BazaarSave {
  v: 1;
  stage: Omit<StageDef, 'tiles' | 'order'>;
  seed: number;
  ops: number;
  wave: number;
  state: State;
  score: number;
  combo: number;
  steps: number;
  sinceClear: number;
  groups: number;
  coins: number;
  tray: number[];
  thela: number[];
  /** 每块牌：[kind, x, y, z, basket, 标志位(1 盖布 2 冰 4 金), lock, where, slot, fake, fuse, chain, leaf, fakeT] */
  tiles: number[][];
  history: UndoRec[];
  foes?: Foe[];
  boss?: BossState | null;
  bag?: Record<BagLoot, number>;
  ticks?: number;
  dark?: number;
  darkSeed?: number;
  fseed?: number;
}

const WHERE: readonly Where[] = ['board', 'tokri', 'tray', 'thela', 'gone'];

export class Bazaar {
  stage: StageDef;
  /** 种类 id 表（tile.kind 是下标）。 */
  kinds: string[];
  seed: number;
  tiles: Tile[] = [];
  /** 货槽：从左到右的牌 id，同类相邻。 */
  tray: number[] = [];
  /** 推车 6 格：牌 id，空格是 -1。 */
  thela: number[] = Array<number>(THELA_CAP).fill(-1);
  state: State = 'play';
  score = 0;
  /** 当前连击数（0 = 没连上）。 */
  combo = 0;
  /** 一共点了多少次（拿牌 + 敲冰）。 */
  steps = 0;
  /** 上次消除之后又拿了几张。 */
  sinceClear = 0;
  /** 一共消了几组。 */
  groups = 0;
  /** 消掉的金牌数（画面换算成金币）。 */
  coins = 0;
  /** 无尽模式第几波（从 0 起）。 */
  wave = 0;
  /** 用过几次带随机的道具（洗牌、复活），用来派生种子。 */
  ops = 0;
  refill?: (wave: number) => StageDef;
  /** 场上的小怪（走了的也留着，state = gone）。 */
  foes: Foe[] = [];
  boss: BossState | null = null;
  /** 本局打怪掉的道具（免费用，不掉星）。 */
  bag: Record<BagLoot, number> = { magnet: 0, shuffle: 0, out: 0, undo: 0, lantern: 0, cage: 0 };
  /** 一共走了几步（拿牌、敲冰、赶小怪）：小怪和 Boss 按它行动。 */
  ticks = 0;
  /** 天黑还剩几步（0 = 白天）。 */
  dark = 0;
  darkSeed = 0;
  /** 小怪和 Boss 的随机种子（和关卡绑定）。 */
  fseed: number;

  private above: number[][] = [];
  private below: number[][] = [];
  private cover: number[] = [];
  /** 每个篮子从底到顶的牌 id。 */
  private stacks: number[][] = [];
  private field = 0;
  private history: UndoRec[] = [];

  constructor(stage: StageDef, opts: BazaarOpts = {}) {
    this.stage = stage;
    this.kinds = stage.kinds.slice();
    this.seed = opts.seed ?? mixSeed(stage.n, 0xba2a);
    this.refill = opts.refill;
    this.wave = stage.endless?.wave ?? 0;
    this.fseed = stage.fseed ?? mixSeed(stage.n, 0xf0e5);
    this.addTiles(stage.tiles);
    this.relink();
    // 一开始就露着的盖布牌直接翻开
    for (const t of this.tiles) if (t.where === 'board' && this.cover[t.id] === 0) t.hidden = false;
    for (const f of stage.foes ?? []) {
      const life = f.life ?? (f.kind === 'bandar' ? 3 : f.kind === 'bakri' ? 2 : 3);
      const every = f.every ?? 8;
      this.foes.push({
        uid: this.foes.length,
        kind: f.kind,
        on: f.on ?? -1,
        on2: f.on2 ?? -1,
        life,
        every,
        timer: f.kind === 'chuha' ? Math.ceil(every * 0.6) : every,
        stay: f.stay ?? 6,
        drop: f.drop ?? null,
        state: f.kind === 'chuha' ? 'away' : 'here',
        by: 'start',
      });
    }
    for (const k of stage.gift ?? []) this.bag[k]++;
    if (stage.villain) {
      const v = stage.villain;
      this.boss = {
        def: v,
        phase: 0,
        timer: v.every,
        next: 0,
        stun: 0,
        max: Math.ceil(this.field / 3),
      };
    }
  }

  // ───────────────────────── 查询 ─────────────────────────

  /** 场上（棋盘 + 篮子 + 推车）还剩几张。 */
  get remaining() {
    return this.field;
  }
  /** 还没消掉的总数（场上 + 货槽）。 */
  get left() {
    return this.field + this.tray.length;
  }
  tile(id: number) {
    return this.tiles[id]!;
  }
  /** 种类的字符串 id（真身）。 */
  kindId(id: number) {
    return this.kinds[this.tiles[id]!.kind]!;
  }
  /** 正面画哪张图：假货画它冒充的那种。 */
  faceKindId(id: number) {
    const t = this.tiles[id]!;
    return this.kinds[t.fake >= 0 ? t.fake : t.kind]!;
  }
  /** 货槽里每张牌的种类。 */
  trayKinds() {
    return this.tray.map((id) => this.tiles[id]!.kind);
  }
  /** 这块牌上面还压着几块。 */
  coverOf(id: number) {
    return this.cover[id] ?? 0;
  }
  /** 露在最上面：棋盘上没被压、篮子最上面一张、或在推车上。（可能还锁着/冻着。） */
  isFree(id: number) {
    const t = this.tiles[id];
    if (!t) return false;
    if (t.where === 'board') return this.cover[id] === 0;
    if (t.where === 'tokri') return this.basketTop(t.basket) === id;
    return t.where === 'thela';
  }
  /** 现在点它有用（拿走或敲冰）。 */
  canTake(id: number) {
    if (this.state !== 'play') return false;
    const t = this.tiles[id];
    return !!t && this.isFree(id) && t.lock === 0 && !this.sitter(id);
  }
  /** 蹲在这块牌上的小怪（猴子、山羊）。 */
  sitter(id: number): Foe | null {
    for (const f of this.foes)
      if (f.state === 'here' && (f.on === id || f.on2 === id) && f.kind !== 'chuha') return f;
    return null;
  }
  /** 在货槽里占格的老鼠数。 */
  mice() {
    let n = 0;
    for (const f of this.foes) if (f.kind === 'chuha' && f.state === 'here') n++;
    return n;
  }
  /** 货槽一共占了几格（牌 + 老鼠）。 */
  get trayUsed() {
    return this.tray.length + this.mice();
  }
  /** 这只小怪现在能点（赶）。山羊赶不走。 */
  canShoo(uid: number) {
    const f = this.foes[uid];
    return this.state === 'play' && !!f && f.state === 'here' && f.kind !== 'bakri';
  }
  /** 在场的小怪。 */
  liveFoes() {
    return this.foes.filter((f) => f.state === 'here');
  }
  /** 所有现在能点的牌。 */
  freeTiles() {
    const out: number[] = [];
    for (const t of this.tiles) if (this.canTake(t.id)) out.push(t.id);
    return out;
  }
  /** 画面该不该画正面：盖布没掀开、或在篮子里不是最上面一张，都只画背面。 */
  faceUp(id: number) {
    const t = this.tiles[id]!;
    if (t.where === 'tokri') return this.basketTop(t.basket) === id;
    if (t.where === 'board') {
      if (t.leaf) return false;
      if (this.dark > 0 && !litInDark(id, this.darkSeed)) return false;
    }
    return !t.hidden;
  }
  /** 玩家能确定它是什么：看得见，而且不是一眼能看出破绽的假货。（机器人用） */
  known(id: number) {
    return this.seen(id) && this.tiles[id]!.fake < 0;
  }
  /** 玩家实际看得见它是什么：正面朝上，而且没有被正上方的牌完全盖住。 */
  seen(id: number) {
    const t = this.tiles[id]!;
    if (!this.faceUp(id)) return false;
    if (t.where !== 'board') return true;
    for (const a of this.above[id]!) {
      const u = this.tiles[a]!;
      if (u.where === 'board' && u.x === t.x && u.y === t.y) return false;
    }
    return true;
  }
  /** 拿走这块以后会露出来的牌。 */
  wouldFree(id: number) {
    const t = this.tiles[id]!;
    if (t.where === 'tokri') {
      const s = this.stacks[t.basket]!;
      return s.length >= 2 && s[s.length - 1] === id ? [s[s.length - 2]!] : [];
    }
    if (t.where !== 'board') return [];
    return this.below[id]!.filter((b) => this.tiles[b]!.where === 'board' && this.cover[b] === 1);
  }
  basketTop(b: number) {
    const s = this.stacks[b];
    return s && s.length ? s[s.length - 1]! : -1;
  }
  basketLeft(b: number) {
    return this.stacks[b]?.length ?? 0;
  }
  /** 篮子 b 从底到顶的牌 id。 */
  basketTiles(b: number) {
    return (this.stacks[b] ?? []).slice();
  }
  /** 推车上的牌 id。 */
  thelaTiles() {
    return this.thela.filter((id) => id >= 0);
  }
  /** 棋盘上（没被拿走）的牌 id，按层从低到高——画面按这个顺序叠。 */
  boardTiles() {
    return this.tiles
      .filter((t) => t.where === 'board')
      .sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x)
      .map((t) => t.id);
  }

  // ───────────────────────── 拿牌 ─────────────────────────

  /** 点一块牌：冰块第一下只敲碎；否则拿进货槽，凑满三张就消。点不了返回空数组。 */
  take(id: number): Ev[] {
    if (!this.canTake(id)) return [];
    const t = this.tiles[id]!;
    const ev: Ev[] = [];
    this.steps++;
    if (t.ice) {
      // 敲冰算一次操作，但不算进连击的间隔（不然冰块等于白白断连击）
      t.ice = false;
      ev.push({ t: 'crack', id });
      this.tick(ev);
      this.fixFoes(ev);
      this.checkEnd(ev);
      return ev;
    }
    this.pick(t, ev, false);
    // 铁链：另一块也跟着进货槽
    const mate = t.chain >= 0 ? this.tiles[t.chain] : undefined;
    t.chain = -1;
    if (mate) {
      mate.chain = -1;
      if (mate.where === 'board' || mate.where === 'tokri' || mate.where === 'thela') {
        mate.ice = false;
        mate.lock = 0;
        this.pick(mate, ev, true);
      }
    }
    if (this.field > 0 || this.tray.length > 0) this.tick(ev);
    this.fixFoes(ev);
    this.checkEnd(ev);
    return ev;
  }

  /** 一块牌进货槽（凑满三张就消）。 */
  private pick(t: Tile, ev: Ev[], pulled: boolean) {
    const id = t.id;
    const from = t.where as 'board' | 'tokri' | 'thela';
    this.history.push({ id, from, slot: t.slot, since: this.sinceClear });
    this.sinceClear++;
    this.detach(t, ev);
    if (t.fake >= 0) {
      t.fake = -1;
      ev.push({ t: 'unfake', id, kind: t.kind });
    }
    t.leaf = 0;
    t.fuse = 0;
    t.fakeT = 0;
    const index = this.insertAt(t.kind);
    this.tray.splice(index, 0, id);
    t.where = 'tray';
    ev.push(pulled ? { t: 'move', id, from, index, pulled } : { t: 'move', id, from, index });
    const same = this.tray.filter((x) => this.tiles[x]!.kind === t.kind);
    if (same.length >= 3) this.clearGroup(same.slice(0, 3), ev, false);
  }

  /** 同类最后一张的后面；没有同类就放末尾。 */
  private insertAt(kind: number) {
    for (let i = this.tray.length - 1; i >= 0; i--)
      if (this.tiles[this.tray[i]!]!.kind === kind) return i + 1;
    return this.tray.length;
  }

  /** 把牌从棋盘/篮子/推车上摘下来，并处理它下面露出来的牌。 */
  private detach(t: Tile, ev: Ev[]) {
    if (t.where === 'board') {
      t.where = 'gone';
      for (const b of this.below[t.id]!) {
        const u = this.tiles[b]!;
        if (u.where !== 'board') continue;
        this.cover[b] = this.cover[b]! - 1;
        if (this.cover[b] === 0) {
          ev.push({ t: 'free', id: b });
          if (u.hidden) {
            u.hidden = false;
            ev.push({ t: 'reveal', id: b, kind: u.kind });
          }
        }
      }
    } else if (t.where === 'tokri') {
      const s = this.stacks[t.basket]!;
      s.splice(s.indexOf(t.id), 1);
      ev.push({ t: 'tokri', basket: t.basket, top: this.basketTop(t.basket), left: s.length });
    } else if (t.where === 'thela') {
      this.thela[t.slot] = -1;
      t.slot = -1;
    }
    this.field--;
  }

  private clearGroup(ids: number[], ev: Ev[], magnet: boolean) {
    const kind = this.tiles[ids[0]!]!.kind;
    let index = this.tray.length;
    let gold = 0;
    for (const id of ids) {
      const at = this.tray.indexOf(id);
      if (at >= 0) {
        index = Math.min(index, at);
        this.tray.splice(at, 1);
      }
      const t = this.tiles[id]!;
      t.where = 'gone';
      if (t.gold) gold++;
    }
    this.combo =
      this.groups > 0 && this.sinceClear <= COMBO_WINDOW ? Math.min(COMBO_CAP, this.combo + 1) : 0;
    const gained = Math.round(BASE_SCORE * (1 + 0.1 * this.combo)) + gold * GOLD_SCORE;
    this.groups++;
    this.sinceClear = 0;
    this.score += gained;
    this.coins += gold;
    this.history = [];
    ev.push({ t: 'clear', ids: ids.slice(), kind, index, combo: this.combo, gained, gold, magnet });
    // 露着的锁各松一下
    for (const u of this.tiles) {
      if (u.where !== 'board' || u.lock <= 0 || this.cover[u.id] !== 0) continue;
      u.lock--;
      ev.push({ t: 'unlock', id: u.id, left: u.lock });
    }
    // 山羊：消够几组就起身
    for (const f of this.foes) {
      if (f.kind !== 'bakri' || f.state !== 'here') continue;
      f.life--;
      if (f.life <= 0) this.foeLeave(f, 'tired', ev);
    }
    this.bossHit(ev);
  }

  private checkEnd(ev: Ev[]) {
    if (this.state !== 'play') return;
    if (this.field === 0 && this.tray.length === 0) {
      if (this.refill) this.nextWave(ev);
      else {
        this.state = 'won';
        ev.push({ t: 'win' });
      }
    } else if (this.trayUsed >= TRAY_CAP) {
      this.state = 'lost';
      ev.push({ t: 'lose', reason: 'full' });
    } else if (this.isStuck()) {
      // 只是被山羊挡死了：山羊起身让开，不算输
      const goat = this.foes.find((f) => f.kind === 'bakri' && f.state === 'here');
      if (goat) {
        this.foeLeave(goat, 'free', ev);
        if (!this.isStuck()) return;
      }
      this.state = 'lost';
      ev.push({ t: 'lose', reason: 'stuck' });
    }
  }

  /** 没有任何牌能点（剩下露着的全锁着、被挡着），也没有能赶的小怪。 */
  private isStuck() {
    for (const t of this.tiles) if (this.canTake(t.id)) return false;
    for (const f of this.foes) if (this.canShoo(f.uid)) return false;
    return true;
  }

  private nextWave(ev: Ev[]) {
    const def = this.refill!(this.wave + 1);
    this.wave++;
    const bonus = WAVE_BONUS * this.wave;
    this.score += bonus;
    const base = this.tiles.length;
    this.stage = def;
    this.addTiles(def.tiles);
    this.relink();
    for (let id = base; id < this.tiles.length; id++)
      if (this.tiles[id]!.where === 'board' && this.cover[id] === 0) this.tiles[id]!.hidden = false;
    this.history = [];
    const ids: number[] = [];
    for (let id = base; id < this.tiles.length; id++) ids.push(id);
    ev.push({ t: 'wave', wave: this.wave, ids, bonus });
  }

  /** 把一批牌加进来（id 接着现有的往后排）。 */
  private addTiles(defs: readonly TileDef[]) {
    const base = this.tiles.length;
    // 篮子里的旧牌肯定已经空了（清空才会补下一波）
    this.stacks = [];
    const sorted = defs.slice().sort((a, b) => a.id - b.id);
    sorted.forEach((d, i) => {
      this.tiles.push({
        id: base + i,
        kind: d.kind,
        x: d.x,
        y: d.y,
        z: d.z,
        basket: d.basket,
        hidden: !!d.hidden && d.basket < 0,
        lock: d.basket < 0 ? (d.lock ?? 0) : 0,
        ice: !!d.ice && d.basket < 0,
        gold: !!d.gold,
        leaf: 0,
        fakeT: d.basket < 0 && d.fake !== undefined ? FAKE_STEPS : 0,
        fake: d.basket < 0 && d.fake !== undefined ? d.fake : -1,
        fuse: d.basket < 0 ? (d.fuse ?? 0) : 0,
        chain: d.chain !== undefined && d.basket < 0 ? base + d.chain : -1,
        where: d.basket >= 0 ? 'tokri' : 'board',
        slot: -1,
      });
    });
    this.field += defs.length;
  }

  /** 重新算压盖关系和篮子（开局、读档、补波、复活把牌放回棋盘之后）。 */
  private relink() {
    const T = this.tiles;
    const links = buildLinks(T, (i) => T[i]!.basket >= 0 || T[i]!.where === 'gone');
    this.above = links.above;
    this.below = links.below;
    this.cover = T.map((t) => this.above[t.id]!.filter((a) => T[a]!.where === 'board').length);
    this.stacks = [];
    for (const t of T) if (t.where === 'tokri') (this.stacks[t.basket] ??= []).push(t.id);
    for (let b = 0; b < this.stacks.length; b++)
      (this.stacks[b] ??= []).sort((p, q) => T[p]!.z - T[q]!.z);
    this.field = T.filter(
      (t) => t.where === 'board' || t.where === 'tokri' || t.where === 'thela',
    ).length;
  }

  // ───────────────────────── 道具 ─────────────────────────

  canUndo() {
    return this.state === 'play' && this.history.length > 0;
  }

  /** 撤回上一次拿牌（那张牌还在货槽里才行；消掉的组撤不回来）。 */
  undo(): Ev[] {
    if (!this.canUndo()) return [];
    const rec = this.history.pop()!;
    const t = this.tiles[rec.id]!;
    this.tray.splice(this.tray.indexOf(rec.id), 1);
    const covered: number[] = [];
    if (rec.from === 'board') {
      t.where = 'board';
      for (const b of this.below[t.id]!) {
        if (this.tiles[b]!.where !== 'board') continue;
        this.cover[b] = this.cover[b]! + 1;
        if (this.cover[b] === 1) covered.push(b);
      }
    } else if (rec.from === 'tokri') {
      t.where = 'tokri';
      this.stacks[t.basket]!.push(t.id);
    } else {
      t.where = 'thela';
      t.slot = rec.slot;
      this.thela[rec.slot] = t.id;
    }
    this.field++;
    this.sinceClear = rec.since;
    return [{ t: 'undo', id: t.id, to: rec.from, slot: rec.slot, covered }];
  }

  /** 推车上还有几个空格。 */
  thelaRoom() {
    return this.thela.filter((id) => id < 0).length;
  }

  canMoveOut() {
    return (
      this.state === 'play' &&
      this.tray.length > 0 &&
      this.thelaRoom() >= Math.min(THELA_ROW, this.tray.length)
    );
  }

  /** 移出：货槽最左边 3 张（不足 3 张就全部）挪到推车上。 */
  moveOut(): Ev[] {
    if (!this.canMoveOut()) return [];
    const ev: Ev[] = [];
    this.pushOut(ev);
    this.history = [];
    return ev;
  }

  private pushOut(ev: Ev[]) {
    const ids = this.tray.splice(0, Math.min(THELA_ROW, this.tray.length));
    const slots: number[] = [];
    for (const id of ids) {
      const slot = this.thela.indexOf(-1);
      this.thela[slot] = id;
      const t = this.tiles[id]!;
      t.where = 'thela';
      t.slot = slot;
      slots.push(slot);
      this.field++;
    }
    ev.push({ t: 'out', ids, slots });
  }

  /** 吸铁石会凑哪一种：货槽里最多的那种（并列取靠左的）；货槽空就取场上剩得最多的。-1 = 用不了。 */
  magnetKind() {
    if (this.state !== 'play') return -1;
    let best = -1;
    let bestN = 0;
    if (this.tray.length) {
      const cnt = new Map<number, number>();
      for (const id of this.tray) {
        const k = this.tiles[id]!.kind;
        const c = (cnt.get(k) ?? 0) + 1;
        cnt.set(k, c);
        if (c > bestN) {
          bestN = c;
          best = k;
        }
      }
      // 并列时取靠左的：按货槽顺序找第一个达到最大数的种类
      for (const id of this.tray) {
        const k = this.tiles[id]!.kind;
        if (cnt.get(k) === bestN) {
          best = k;
          break;
        }
      }
    } else {
      const cnt: number[] = [];
      for (const t of this.tiles)
        if (t.where === 'board' || t.where === 'tokri' || t.where === 'thela')
          cnt[t.kind] = (cnt[t.kind] ?? 0) + 1;
      cnt.forEach((c, k) => {
        if (c > bestN) {
          bestN = c;
          best = k;
        }
      });
    }
    if (best < 0) return -1;
    const have = this.tray.filter((id) => this.tiles[id]!.kind === best).length;
    const onField = this.tiles.filter(
      (t) => t.kind === best && t.where !== 'tray' && t.where !== 'gone',
    ).length;
    return onField >= 3 - have ? best : -1;
  }

  canMagnet() {
    return this.magnetKind() >= 0;
  }

  /**
   * 吸铁石：自动凑一组。缺的牌从场上任何地方直接取（优先取压得最深的——那是玩家自己最难拿到的），
   * 不经过货槽，所以货槽满 6 张也能用。被取走的牌上面的牌不动，下面的牌该露出来就露出来。
   */
  magnet(): Ev[] {
    const kind = this.magnetKind();
    if (kind < 0) return [];
    const ev: Ev[] = [];
    const trayIds = this.tray.filter((id) => this.tiles[id]!.kind === kind);
    const depth = (t: Tile) => {
      if (t.where === 'board')
        return this.cover[t.id]! * 10 + (t.lock > 0 ? 5 : 0) + (t.ice ? 2 : 0);
      if (t.where === 'tokri') {
        const s = this.stacks[t.basket]!;
        return (s.length - 1 - s.indexOf(t.id)) * 10;
      }
      return -1; // 推车上的最后才取
    };
    const pool = this.tiles
      .filter(
        (t) =>
          t.kind === kind && (t.where === 'board' || t.where === 'tokri' || t.where === 'thela'),
      )
      .sort((a, b) => depth(b) - depth(a) || a.id - b.id)
      .slice(0, 3 - trayIds.length);
    const ids = pool.map((t) => t.id);
    ev.push({ t: 'magnet', kind, ids, trayIds });
    for (const t of pool) {
      this.detach(t, ev);
      t.where = 'gone';
      t.chain = -1;
    }
    for (const t of this.tiles) if (t.chain >= 0 && this.tiles[t.chain]!.where === 'gone') t.chain = -1;
    this.clearGroup([...trayIds, ...ids], ev, true);
    this.fixFoes(ev);
    this.checkEnd(ev);
    return ev;
  }

  canShuffle() {
    return (
      this.state === 'play' &&
      this.tiles.filter((t) => t.where === 'board' || t.where === 'tokri').length >= 2
    );
  }

  /**
   * 洗牌：棋盘和篮子里的牌位置不变、种类重新分配（推车和货槽里的不动），并保证洗完还能解。
   * 先随机洗几次、用求解器验证；都不行就用“发牌”的办法直接构造一条有解的分配。
   */
  shuffle(): Ev[] {
    if (!this.canShuffle()) return [];
    const rng = makeRng(mixSeed(this.seed, 0x5f00 + this.ops++));
    const pool = this.tiles.filter((t) => t.where === 'board' || t.where === 'tokri');
    const before = pool.map((t) => t.kind);
    const kinds = before.slice();
    let solvable = false;
    for (let attempt = 0; attempt < 3 && !solvable; attempt++) {
      for (let i = kinds.length - 1; i > 0; i--) {
        const j = rng.int(i + 1);
        [kinds[i], kinds[j]] = [kinds[j]!, kinds[i]!];
      }
      pool.forEach((t, i) => (t.kind = kinds[i]!));
      solvable = solve(this, 4000).solved;
    }
    if (!solvable) {
      // 直接构造：沿一条合法的拿牌顺序发牌
      const K = this.kinds.length;
      const need = Array<number>(K).fill(0);
      for (const k of before) need[k] = need[k]! + 1;
      const trayCnt = Array<number>(K).fill(0);
      for (const id of this.tray)
        trayCnt[this.tiles[id]!.kind] = trayCnt[this.tiles[id]!.kind]! + 1;
      const input: DealTile[] = [
        ...pool.map((t) => ({
          id: t.id,
          x: t.x,
          y: t.y,
          z: t.z,
          basket: t.basket,
          lock: t.lock,
          fixed: -1,
        })),
        ...this.thelaTiles().map((id) => {
          const t = this.tiles[id]!;
          return { id, x: 0, y: 0, z: 0, basket: -1, lock: 0, fixed: t.kind };
        }),
      ];
      for (let attempt = 0; attempt < 6 && !solvable; attempt++) {
        const res = deal(input, {
          need,
          tray: trayCnt,
          cap: TRAY_CAP - 1,
          open: 0.45,
          rng,
        });
        if (!res) continue;
        for (const t of pool) t.kind = res.kind.get(t.id)!;
        solvable = true;
      }
    }
    this.history = [];
    const changes = pool.map((t) => ({ id: t.id, kind: t.kind }));
    return [{ t: 'shuffle', changes, solvable }];
  }

  canRevive() {
    return this.state === 'lost';
  }

  /**
   * 复活：把货槽最左边 3 张移到推车；推车放不下，就把它们放回棋盘（先找没牌的空位，没有就在最上面加一层）。
   * 如果是“露着的全锁着”卡死的，顺手把露着的锁都打开。
   */
  revive(): Ev[] {
    if (!this.canRevive()) return [];
    const ev: Ev[] = [];
    this.state = 'play';
    this.history = [];
    // 老鼠都轰回洞里，天也亮了
    for (const f of this.foes)
      if (f.kind === 'chuha' && f.state === 'here') {
        f.state = f.life > 0 ? 'away' : 'gone';
        f.timer = f.every;
        ev.push({ t: 'away', uid: f.uid });
      }
    if (this.dark > 0) {
      this.dark = 0;
      ev.push({ t: 'dark', on: false });
    }
    if (this.tray.length >= TRAY_CAP) {
      if (this.thelaRoom() >= THELA_ROW) this.pushOut(ev);
      else this.putBack(ev);
    } else if (this.tray.length >= TRAY_CAP - 1) {
      // 被老鼠挤满的：货槽也腾一腾
      if (this.thelaRoom() >= THELA_ROW) this.pushOut(ev);
      else this.putBack(ev);
    } else {
      for (const t of this.tiles) {
        if (t.where !== 'board' || t.lock <= 0 || this.cover[t.id] !== 0) continue;
        t.lock = 0;
        ev.push({ t: 'unlock', id: t.id, left: 0 });
      }
      for (const f of this.foes) if (f.kind === 'bakri' && f.state === 'here') this.foeLeave(f, 'free', ev);
    }
    if (this.boss) this.boss.timer = Math.max(this.boss.timer, this.boss.def.every);
    ev.push({ t: 'revive' });
    return ev;
  }

  private putBack(ev: Ev[]) {
    const rng = makeRng(mixSeed(this.seed, 0x7e00 + this.ops++));
    const ids = this.tray.splice(0, Math.min(THELA_ROW, this.tray.length));
    const board = this.tiles.filter((t) => t.where === 'board');
    const empty: { x: number; y: number }[] = [];
    for (let y = 0; y <= BOARD_H - 2; y += 2)
      for (let x = 0; x <= BOARD_W - 2; x += 2)
        if (!board.some((t) => overlap(t, { x, y }))) empty.push({ x, y });
    const top = board.reduce((m, t) => Math.max(m, t.z), -1) + 1;
    // 加一层时的固定位置：底边一排，左中右
    const extra = [
      { x: 2, y: BOARD_H - 2 },
      { x: 6, y: BOARD_H - 2 },
      { x: 10, y: BOARD_H - 2 },
    ];
    const placed: { id: number; x: number; y: number; z: number }[] = [];
    const useEmpty = empty.length >= ids.length;
    ids.forEach((id, i) => {
      const t = this.tiles[id]!;
      const p = useEmpty ? empty.splice(rng.int(empty.length), 1)[0]! : extra[i]!;
      t.x = p.x;
      t.y = p.y;
      t.z = useEmpty ? 0 : top;
      t.basket = -1;
      t.where = 'board';
      t.hidden = false;
      t.lock = 0;
      t.ice = false;
      t.leaf = 0;
      t.fake = -1;
      t.fakeT = 0;
      t.fuse = 0;
      t.chain = -1;
      placed.push({ id, x: t.x, y: t.y, z: t.z });
    });
    this.relink();
    ev.push({ t: 'back', placed });
    this.fixFoes(ev);
  }

  // ───────────────────────── 小怪与 Boss

  /** 和关卡、步数绑定的随机数（同一关同一步永远一样）。 */
  private frng(salt: number) {
    return makeRng(mixSeed(this.fseed, this.ticks * 97 + salt));
  }

  /** 露在最上面、没被小怪占着、能拿的棋盘牌。 */
  private openBoard() {
    const out: Tile[] = [];
    for (const t of this.tiles)
      if (t.where === 'board' && this.cover[t.id] === 0 && !this.sitter(t.id)) out.push(t);
    return out;
  }

  /**
   * 从候选里挑 n 块“最烦人”的：和货槽里的牌同类的优先（玩家正想要的那块），其余随机。
   */
  private nasty(cands: Tile[], n: number, salt: number) {
    const rng = this.frng(salt);
    const want = new Set(this.trayKinds());
    return cands
      .map((t) => ({ t, r: rng.next() + (want.has(t.kind) ? 1 : 0) }))
      .sort((a, b) => b.r - a.r || a.t.id - b.t.id)
      .slice(0, n)
      .map((x) => x.t);
  }

  /** 每走一步：鞭炮、乌鸦、老鼠、黑夜、Boss 各动一下。 */
  private tick(ev: Ev[]) {
    if (this.state !== 'play') return;
    this.ticks++;
    // 叶子被风吹掉、Boss 变的假货露馅
    const blown: number[] = [];
    for (const t of this.tiles) {
      if (t.where !== 'board') continue;
      if (t.leaf > 0 && --t.leaf === 0) blown.push(t.id);
      if (t.fakeT > 0 && this.cover[t.id] === 0 && --t.fakeT === 0 && t.fake >= 0) {
        t.fake = -1;
        ev.push({ t: 'unfake', id: t.id, kind: t.kind });
      }
    }
    if (blown.length) ev.push({ t: 'unleaf', ids: blown });
    // 鞭炮：露出来以后才开始数
    for (const t of this.tiles) {
      if (t.fuse <= 0 || t.where !== 'board' || this.cover[t.id] !== 0) continue;
      t.fuse--;
      if (t.fuse === 0) this.boom(t, ev);
    }
    for (const f of this.foes) {
      if (f.kind === 'kauwa' && f.state === 'here') {
        if (--f.timer > 0) continue;
        f.timer = f.every;
        const pick = this.nasty(
          this.openBoard().filter((t) => !t.leaf && this.faceUp(t.id)),
          1,
          0x11 + f.uid,
        );
        if (pick.length) {
          for (const t of pick) t.leaf = LEAF_STEPS;
          ev.push({ t: 'leaf', ids: pick.map((t) => t.id), by: 'kauwa', uid: f.uid });
        }
        if (--f.life <= 0) this.foeLeave(f, 'tired', ev);
      } else if (f.kind === 'chuha') {
        if (f.state === 'here') {
          if (--f.timer > 0) continue;
          f.state = f.life > 0 ? 'away' : 'gone';
          f.timer = f.every;
          ev.push(
            f.state === 'gone'
              ? { t: 'foeOut', uid: f.uid, why: 'tired', loot: null }
              : { t: 'away', uid: f.uid },
          );
        } else if (f.state === 'away') {
          if (f.timer > 1) {
            f.timer--;
            continue;
          }
          // 货槽要留得出两格才钻进来（老鼠不会直接把人挤输）
          if (this.trayUsed + 1 > TRAY_CAP - 2) continue;
          f.timer = f.stay;
          f.life--;
          f.state = 'here';
          ev.push({ t: 'foeIn', uid: f.uid, kind: 'chuha', by: f.by });
        }
      }
    }
    if (this.dark > 0 && --this.dark === 0) ev.push({ t: 'dark', on: false });
    const b = this.boss;
    if (b && this.field > 0) {
      if (b.stun > 0) b.stun--;
      else if (--b.timer <= 0) {
        b.timer = b.def.every;
        this.bossAct(ev);
      }
    }
  }

  /** 点小怪：猴子跳走（赶够次数才走），乌鸦、老鼠直接赶走。算一步。 */
  shoo(uid: number): Ev[] {
    if (!this.canShoo(uid)) return [];
    const f = this.foes[uid]!;
    const ev: Ev[] = [];
    this.steps++;
    if (f.kind === 'bandar') {
      f.life--;
      if (f.life <= 0 || !this.hop(f, ev)) this.foeLeave(f, 'shoo', ev);
    } else if (f.kind === 'chuha') {
      f.state = f.life > 0 ? 'away' : 'gone';
      // 这一步本身还要走一下钟，多给一步，免得刚赶走又钻回来
      f.timer = f.every + 1;
      const loot = f.drop;
      f.drop = null;
      ev.push(
        f.state === 'gone' ? { t: 'foeOut', uid, why: 'shoo', loot } : { t: 'away', uid },
      );
      if (loot) this.giveLoot([loot], uid, ev);
    } else this.foeLeave(f, 'shoo', ev);
    this.tick(ev);
    this.fixFoes(ev);
    this.checkEnd(ev);
    return ev;
  }

  /** 猴子跳到另一块露着的牌上；没地方跳返回 false。 */
  private hop(f: Foe, ev: Ev[]) {
    const from = f.on;
    const to = this.nasty(
      this.openBoard().filter((t) => t.id !== from),
      1,
      0x33 + f.uid,
    )[0];
    if (!to) return false;
    f.on = to.id;
    ev.push({ t: 'hop', uid: f.uid, from, to: to.id });
    return true;
  }

  private foeLeave(f: Foe, why: 'shoo' | 'tired' | 'cage' | 'free', ev: Ev[]) {
    if (f.state === 'gone') return;
    f.state = 'gone';
    const loot = why === 'cage' || why === 'free' ? null : f.drop;
    f.drop = null;
    ev.push({ t: 'foeOut', uid: f.uid, why, loot });
    if (loot) this.giveLoot([loot], f.uid, ev);
  }

  /** 脚下的牌没了 / 被压住了：猴子换一块蹲（不算赶），山羊干脆走开。 */
  private fixFoes(ev: Ev[]) {
    for (const f of this.foes) {
      if (f.state !== 'here') continue;
      const ok = (id: number) => {
        const t = this.tiles[id];
        return !!t && t.where === 'board' && this.cover[id] === 0;
      };
      if (f.kind === 'bandar' && !ok(f.on)) {
        if (!this.hop(f, ev)) this.foeLeave(f, 'free', ev);
      } else if (f.kind === 'bakri' && (!ok(f.on) || !ok(f.on2))) this.foeLeave(f, 'free', ev);
    }
  }

  private spawn(kind: FoeKind, ev: Ev[], by: 'boss' | 'start' = 'boss'): boolean {
    const here = this.foes.filter((f) => f.kind === kind && f.state === 'here').length;
    const p = this.boss?.def.power ?? 2;
    const f: Foe = {
      uid: this.foes.length,
      kind,
      on: -1,
      on2: -1,
      life: 2,
      every: 4,
      timer: 4,
      stay: 6,
      drop: null,
      state: 'here',
      by,
    };
    if (kind === 'bandar') {
      if (here >= (p >= 3 ? 3 : 2)) return false;
      const t = this.nasty(this.openBoard(), 1, 0x55)[0];
      if (!t) return false;
      f.on = t.id;
    } else if (kind === 'kauwa') {
      if (here >= 1) return false;
      f.life = 3;
      f.timer = 2;
    } else if (kind === 'chuha') {
      if (here >= 1 || this.trayUsed + 1 > TRAY_CAP - 2) return false;
      f.life = 0;
      f.timer = f.stay;
    } else {
      if (here >= 1) return false;
      const open = this.openBoard();
      const rng = this.frng(0x77);
      const pairs: [Tile, Tile][] = [];
      for (const a of open)
        for (const b of open)
          if (a.id < b.id && a.z === b.z && Math.abs(a.y - b.y) <= 1 && Math.abs(a.x - b.x) === 2)
            pairs.push([a, b]);
      // 至少留三块别的能拿
      if (!pairs.length || open.length < 5) return false;
      const [a, b] = rng.pick(pairs);
      f.on = a.id;
      f.on2 = b.id;
      f.life = 2;
    }
    this.foes.push(f);
    ev.push({ t: 'foeIn', uid: f.uid, kind, by });
    return true;
  }

  /** Boss 出一招：本阶段的招式轮着用，用不了的跳过。 */
  private bossAct(ev: Ev[]) {
    const b = this.boss!;
    const list = b.def.phases[b.phase] ?? b.def.phases[0]!;
    for (let k = 0; k < list.length; k++) {
      const skill = list[(b.next + k) % list.length]!;
      const at = ev.length;
      ev.push({ t: 'skill', skill, phase: b.phase });
      if (this.useSkill(skill, ev)) {
        b.next = (b.next + k + 1) % list.length;
        return;
      }
      ev.splice(at);
    }
  }

  private useSkill(skill: BossSkill, ev: Ev[]): boolean {
    const p = this.boss?.def.power ?? 2;
    const open = this.openBoard();
    switch (skill) {
      case 'bandar':
      case 'kauwa':
      case 'chuha':
      case 'bakri':
        return this.spawn(skill, ev);
      case 'leaves': {
        const ids = this.nasty(
          open.filter((t) => !t.leaf && this.faceUp(t.id)),
          p,
          0x91,
        ).map((t) => t.id);
        if (!ids.length) return false;
        for (const id of ids) this.tiles[id]!.leaf = LEAF_STEPS;
        ev.push({ t: 'leaf', ids, by: 'boss', uid: -1 });
        return true;
      }
      case 'nakli': {
        const alive = new Set<number>();
        for (const t of this.tiles) if (t.where === 'board' || t.where === 'tokri') alive.add(t.kind);
        if (alive.size < 2) return false;
        const rng = this.frng(0x93);
        const tk = this.trayKinds();
        const pool = [...alive];
        const picks = this.nasty(
          open.filter((t) => t.fake < 0 && !t.leaf && this.faceUp(t.id)),
          p,
          0x94,
        );
        const ids: number[] = [];
        const shown: number[] = [];
        for (const t of picks) {
          // 冒充货槽里有的那种（最骗人），没有就随便冒充一种别的
          const lure = tk.filter((k) => k !== t.kind);
          const opts = lure.length ? lure : pool.filter((k) => k !== t.kind);
          if (!opts.length) continue;
          t.fake = rng.pick(opts);
          t.fakeT = FAKE_STEPS;
          ids.push(t.id);
          shown.push(t.fake);
        }
        if (!ids.length) return false;
        ev.push({ t: 'nakli', ids, shown });
        return true;
      }
      case 'lock': {
        const free = open.filter((t) => t.lock === 0 && !t.ice);
        const n = Math.min(p, free.length - 3);
        if (n <= 0) return false;
        const ids = this.nasty(free, n, 0x95).map((t) => t.id);
        const lv = p >= 3 ? 2 : 1;
        for (const id of ids) this.tiles[id]!.lock = lv;
        ev.push({ t: 'tagLock', ids, n: lv });
        return true;
      }
      case 'chain': {
        if (this.trayUsed > TRAY_CAP - 4) return false;
        const free = open.filter((t) => t.chain < 0 && t.lock === 0 && !t.ice);
        const [a] = this.nasty(free, 1, 0x96);
        if (!a) return false;
        const rng = this.frng(0x97);
        const others = free.filter((t) => t.id !== a.id && t.kind !== a.kind);
        if (!others.length) return false;
        const b = rng.pick(others);
        a.chain = b.id;
        b.chain = a.id;
        ev.push({ t: 'chainOn', a: a.id, b: b.id });
        return true;
      }
      case 'fuse': {
        const ids = this.nasty(
          open.filter((t) => t.fuse <= 0),
          Math.max(1, p - 1),
          0x98,
        ).map((t) => t.id);
        if (!ids.length) return false;
        const n = 6;
        for (const id of ids) this.tiles[id]!.fuse = n;
        ev.push({ t: 'fuseOn', ids, n });
        return true;
      }
      case 'dark': {
        if (this.dark > 0) return false;
        this.dark = 4 + p;
        this.darkSeed = this.ticks;
        ev.push({ t: 'dark', on: true });
        return true;
      }
    }
  }

  /** 鞭炮炸了：周围一圈的牌熏黑（看不见正面）。 */
  private boom(t: Tile, ev: Ev[]) {
    const ids: number[] = [];
    for (const u of this.tiles) {
      if (u.where !== 'board' || u.id === t.id) continue;
      if (Math.abs(u.x - t.x) <= 2 && Math.abs(u.y - t.y) <= 2 && !u.leaf) {
        u.leaf = SOOT_STEPS;
        ids.push(u.id);
      }
    }
    ev.push({ t: 'boom', id: t.id, ids });
  }

  /** 消了一组：Boss 掉血，掉到下一阶段就换招并掉道具。 */
  private bossHit(ev: Ev[]) {
    const b = this.boss;
    if (!b) return;
    const hp = Math.ceil(this.left / 3);
    ev.push({ t: 'hit', hp, max: b.max });
    const P = b.def.phases.length;
    const want = Math.min(P - 1, Math.floor(((b.max - hp) / Math.max(1, b.max)) * P));
    if (hp > 0 && want > b.phase) {
      const loot = b.def.drops[b.phase] ?? [];
      b.phase = want;
      b.next = 0;
      b.timer = b.def.every + 2;
      ev.push({ t: 'phase', phase: b.phase, loot });
      if (loot.length) this.giveLoot(loot, -1, ev);
    }
  }

  private giveLoot(items: Loot[], uid: number, ev: Ev[]) {
    ev.push({ t: 'loot', items: items.slice(), uid });
    for (const k of items) this.bag[k]++;
  }

  canLantern() {
    return (
      this.state === 'play' &&
      (this.dark > 0 ||
        this.tiles.some((t) => t.where === 'board' && (t.fake >= 0 || t.hidden || t.leaf)))
    );
  }

  /** 灯笼：照出棋盘上所有盖布、叶子、假货，黑夜结束。 */
  lantern(): Ev[] {
    if (!this.canLantern()) return [];
    const ev: Ev[] = [];
    const ids: number[] = [];
    for (const t of this.tiles) {
      if (t.where !== 'board') continue;
      if (t.fake >= 0) {
        t.fake = -1;
        ev.push({ t: 'unfake', id: t.id, kind: t.kind });
      }
      if (t.hidden || t.leaf) {
        t.hidden = false;
        t.leaf = 0;
        ids.push(t.id);
      }
    }
    if (this.dark > 0) {
      this.dark = 0;
      ev.push({ t: 'dark', on: false });
    }
    ev.push({ t: 'lantern', ids });
    return ev;
  }

  canCage() {
    return this.state === 'play' && (this.foes.some((f) => f.state === 'here') || !!this.boss);
  }

  /** 笼子：所有小怪关走，Boss 停 10 步。 */
  cage(): Ev[] {
    if (!this.canCage()) return [];
    const ev: Ev[] = [];
    const uids: number[] = [];
    for (const f of this.foes)
      if (f.state === 'here' || f.state === 'away') {
        f.state = 'gone';
        f.drop = null;
        uids.push(f.uid);
      }
    const stun = this.boss ? 10 : 0;
    if (this.boss) this.boss.stun = Math.max(this.boss.stun, stun);
    ev.push({ t: 'cage', uids, stun });
    return ev;
  }

  /** 用一个战利品袋里的道具（不算星级）。没有返回 false。 */
  useBag(k: BagLoot) {
    if (this.bag[k] <= 0) return false;
    this.bag[k]--;
    return true;
  }

  // ───────────────────────── 存档 ─────────────────────────

  serialize(): BazaarSave {
    const { tiles: _tiles, order: _order, ...stage } = this.stage;
    void _tiles;
    void _order;
    return {
      v: 1,
      stage: { ...stage, kinds: this.kinds.slice() },
      seed: this.seed,
      ops: this.ops,
      wave: this.wave,
      state: this.state,
      score: this.score,
      combo: this.combo,
      steps: this.steps,
      sinceClear: this.sinceClear,
      groups: this.groups,
      coins: this.coins,
      tray: this.tray.slice(),
      thela: this.thela.slice(),
      tiles: this.tiles.map((t) => [
        t.kind,
        t.x,
        t.y,
        t.z,
        t.basket,
        (t.hidden ? 1 : 0) | (t.ice ? 2 : 0) | (t.gold ? 4 : 0),
        t.lock,
        WHERE.indexOf(t.where),
        t.slot,
        t.fake,
        t.fuse,
        t.chain,
        t.leaf,
        t.fakeT,
      ]),
      history: this.history.map((h) => ({ ...h })),
      foes: this.foes.map((f) => ({ ...f })),
      boss: this.boss ? { ...this.boss } : null,
      bag: { ...this.bag },
      ticks: this.ticks,
      dark: this.dark,
      darkSeed: this.darkSeed,
      fseed: this.fseed,
    };
  }

  /** 读档。无尽模式要把 refill 再传一次。 */
  static restore(save: BazaarSave, opts: BazaarOpts = {}): Bazaar {
    const g = new Bazaar({ ...save.stage, tiles: [], order: [] }, { ...opts, seed: save.seed });
    g.tiles = save.tiles.map((r, id) => ({
      id,
      kind: r[0]!,
      x: r[1]!,
      y: r[2]!,
      z: r[3]!,
      basket: r[4]!,
      hidden: !!(r[5]! & 1),
      ice: !!(r[5]! & 2),
      gold: !!(r[5]! & 4),
      leaf: r[12] ?? 0,
      fakeT: r[13] ?? 0,
      lock: r[6]!,
      where: WHERE[r[7]!]!,
      slot: r[8]!,
      fake: r[9] ?? -1,
      fuse: r[10] ?? 0,
      chain: r[11] ?? -1,
    }));
    g.foes = (save.foes ?? []).map((f) => ({ ...f }));
    g.boss = save.boss ? { ...save.boss } : null;
    g.bag = { magnet: 0, shuffle: 0, out: 0, undo: 0, lantern: 0, cage: 0, ...(save.bag ?? {}) };
    g.ticks = save.ticks ?? 0;
    g.dark = save.dark ?? 0;
    g.darkSeed = save.darkSeed ?? 0;
    if (save.fseed !== undefined) g.fseed = save.fseed;
    g.tray = save.tray.slice();
    g.thela = save.thela.slice();
    g.ops = save.ops;
    g.wave = save.wave;
    g.state = save.state;
    g.score = save.score;
    g.combo = save.combo;
    g.steps = save.steps;
    g.sinceClear = save.sinceClear;
    g.groups = save.groups;
    g.coins = save.coins;
    g.history = save.history.map((h) => ({ ...h }));
    g.relink();
    return g;
  }
}
