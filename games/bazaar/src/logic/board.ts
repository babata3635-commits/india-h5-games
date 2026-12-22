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
 * 所有操作都返回一串事件（Ev[]），画面照着播动画。同一关 + 同一个种子 + 同一串操作，结果永远一样；
 * 连击按“操作步数”算而不是真实时间，方便测试和好友对战对账。
 */
import { makeRng, mixSeed } from '../../../_kit/src/td';
import { deal, type DealTile } from './deal';
import {
  BOARD_H,
  BOARD_W,
  THELA_CAP,
  THELA_ROW,
  TRAY_CAP,
  buildLinks,
  overlap,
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
  where: Where;
  /** 在推车的第几格（不在推车上是 -1）。 */
  slot: number;
}

export type Ev =
  /** 冰被敲碎（牌还在原地）。 */
  | { t: 'crack'; id: number }
  /** 牌进了货槽的第 index 格（它后面的牌各往右挪一格）。 */
  | { t: 'move'; id: number; from: 'board' | 'tokri' | 'thela'; index: number }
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
  | { t: 'lose'; reason: 'full' | 'stuck' };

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
  /** 每块牌：[kind, x, y, z, basket, 标志位(1 盖布 2 冰 4 金), lock, where, slot] */
  tiles: number[][];
  history: UndoRec[];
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
    this.addTiles(stage.tiles);
    this.relink();
    // 一开始就露着的盖布牌直接翻开
    for (const t of this.tiles) if (t.where === 'board' && this.cover[t.id] === 0) t.hidden = false;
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
  /** 种类的字符串 id（画哪张图）。 */
  kindId(id: number) {
    return this.kinds[this.tiles[id]!.kind]!;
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
    return !!t && this.isFree(id) && t.lock === 0;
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
    return !t.hidden;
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
      return ev;
    }
    const from = t.where as 'board' | 'tokri' | 'thela';
    this.history.push({ id, from, slot: t.slot, since: this.sinceClear });
    this.sinceClear++;
    this.detach(t, ev);
    const index = this.insertAt(t.kind);
    this.tray.splice(index, 0, id);
    t.where = 'tray';
    ev.push({ t: 'move', id, from, index });
    const same = this.tray.filter((x) => this.tiles[x]!.kind === t.kind);
    if (same.length >= 3) this.clearGroup(same.slice(0, 3), ev, false);
    this.checkEnd(ev);
    return ev;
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
  }

  private checkEnd(ev: Ev[]) {
    if (this.state !== 'play') return;
    if (this.field === 0 && this.tray.length === 0) {
      if (this.refill) this.nextWave(ev);
      else {
        this.state = 'won';
        ev.push({ t: 'win' });
      }
    } else if (this.tray.length >= TRAY_CAP) {
      this.state = 'lost';
      ev.push({ t: 'lose', reason: 'full' });
    } else if (this.isStuck()) {
      this.state = 'lost';
      ev.push({ t: 'lose', reason: 'stuck' });
    }
  }

  /** 没有任何牌能点（剩下露着的全锁着）。 */
  private isStuck() {
    for (const t of this.tiles) if (this.isFree(t.id) && t.lock === 0) return false;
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
    }
    this.clearGroup([...trayIds, ...ids], ev, true);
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
    if (this.tray.length >= TRAY_CAP) {
      if (this.thelaRoom() >= THELA_ROW) this.pushOut(ev);
      else this.putBack(ev);
    } else {
      for (const t of this.tiles) {
        if (t.where !== 'board' || t.lock <= 0 || this.cover[t.id] !== 0) continue;
        t.lock = 0;
        ev.push({ t: 'unlock', id: t.id, left: 0 });
      }
    }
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
      placed.push({ id, x: t.x, y: t.y, z: t.z });
    });
    this.relink();
    ev.push({ t: 'back', placed });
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
      ]),
      history: this.history.map((h) => ({ ...h })),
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
      lock: r[6]!,
      where: WHERE[r[7]!]!,
      slot: r[8]!,
    }));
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
