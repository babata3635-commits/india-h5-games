/**
 * Laddu Jod 的纯逻辑（不依赖 Phaser）：滑动棋盘、合成、目标、步数。
 *
 * 格子里的值：0 空；1..MAX_TIER 是第几级甜点；STONE 是搬不动的石臼；
 * ICE 是冻住的格子（旁边发生一次合成就碎）；WILD 是金色百搭，能和任何甜点合成并让它升一级。
 * 每滑一步，所有甜点朝那个方向滑到底，相邻的同级甜点合成高一级（一步里每块只合成一次），
 * 然后在空格里长出一块新的。同一个种子 + 同一串操作，结果永远一样。
 */
import { makeRng, type Rng } from '../../../_kit/src/td';

export const MAX_TIER = 12;
export const EMPTY = 0;
export const STONE = -1;
export const WILD = -2;
export const ICE = -3;

export type Dir = 0 | 1 | 2 | 3; // 左 右 上 下
export const DIRS: readonly Dir[] = [0, 1, 2, 3];

export type Goal =
  /** 累计合成出 count 块 tier 级甜点。 */
  | { kind: 'make'; tier: number; count: number }
  /** 把所有冰块敲碎。 */
  | { kind: 'ice' };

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
}

export interface Slide {
  from: number;
  to: number;
  tier: number;
  /** 这块滑过去后并进了目标格。 */
  merged: boolean;
}
export interface MoveResult {
  moved: boolean;
  slides: Slide[];
  merges: { at: number; tier: number }[];
  iceBroken: number[];
  spawn: { at: number; tier: number } | null;
  gained: number;
}

export type State = 'play' | 'won' | 'stuck' | 'out';

/** 合成出 tier 级甜点的得分。 */
export function mergeScore(tier: number) {
  return 2 ** tier * 5;
}
/** 一块 tier 级甜点相当于多少块 1 级。 */
export function unitsOf(tier: number) {
  return tier > 0 ? 2 ** (tier - 1) : 0;
}

const isTile = (v: number) => v > 0 || v === WILD;
/** a 滑到 b 上能不能合成；能的话返回合成后的级数，不能返回 0。 */
export function mergeOf(a: number, b: number): number {
  if (a === WILD && b === WILD) return 0;
  if (a === WILD) return b > 0 && b < MAX_TIER ? b + 1 : 0;
  if (b === WILD) return a > 0 && a < MAX_TIER ? a + 1 : 0;
  return a > 0 && a === b && a < MAX_TIER ? a + 1 : 0;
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
function lines(size: number, dir: Dir) {
  const key = size * 4 + dir;
  let l = LINE_CACHE.get(key);
  if (!l) LINE_CACHE.set(key, (l = linesOf(size, dir)));
  return l;
}

/** 只算滑动和合成，不长新甜点。直接改 cells。 */
export function slide(cells: number[], size: number, dir: Dir): Omit<MoveResult, 'spawn'> {
  const slides: Slide[] = [];
  const merges: { at: number; tier: number }[] = [];
  let gained = 0;
  let moved = false;
  for (const line of lines(size, dir)) {
    let write = 0; // 下一块能落到 line 的第几格
    let last = -1; // 上一块落下的位置（还能被合成时）
    for (let j = 0; j < size; j++) {
      const at = line[j]!;
      const v = cells[at]!;
      if (v === STONE || v === ICE) {
        write = j + 1;
        last = -1;
        continue;
      }
      if (!isTile(v)) continue;
      const m = last >= 0 ? mergeOf(v, cells[line[last]!]!) : 0;
      if (m) {
        const to = line[last]!;
        cells[at] = EMPTY;
        cells[to] = m;
        slides.push({ from: at, to, tier: v, merged: true });
        merges.push({ at: to, tier: m });
        gained += mergeScore(m);
        last = -1;
        moved = true;
      } else {
        const to = line[write]!;
        if (to !== at) {
          cells[at] = EMPTY;
          cells[to] = v;
          slides.push({ from: at, to, tier: v, merged: false });
          moved = true;
        }
        last = write;
        write++;
      }
    }
  }
  // 合成发生在冰块旁边：冰碎掉
  const iceBroken: number[] = [];
  for (const m of merges) {
    const r = Math.floor(m.at / size);
    const c = m.at % size;
    for (const [dr, dc] of [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ] as const) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
      const k = rr * size + cc;
      if (cells[k] === ICE) {
        cells[k] = EMPTY;
        iceBroken.push(k);
      }
    }
  }
  return { moved, slides, merges, iceBroken, gained };
}

export function canMove(cells: number[], size: number) {
  for (const d of DIRS) if (slide(cells.slice(), size, d).moved) return true;
  return false;
}

export class Jod {
  readonly size: number;
  readonly stage: StageDef | null;
  cells: number[];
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

  /** stage 为 null 是无尽模式：5×5、不限步数，滑到动不了为止。 */
  constructor(stage: StageDef | null, seed: number, size = 4) {
    this.stage = stage;
    this.size = stage ? stage.size : size;
    this.rng = makeRng(seed);
    this.cells = new Array(this.size * this.size).fill(EMPTY);
    this.spawnW = stage ? stage.spawn : [9, 1];
    this.wild = stage ? stage.wild : 0.015;
    this.movesLeft = stage ? stage.moves : Infinity;
    if (stage) {
      for (const s of stage.stones) this.cells[s] = STONE;
      for (const s of stage.ice) this.cells[s] = ICE;
      this.iceLeft = stage.ice.length;
      for (const s of stage.start) {
        this.cells[s.at] = s.tier;
        this.best = Math.max(this.best, s.tier);
      }
    } else {
      this.spawnTile();
      this.spawnTile();
    }
  }

  private spawnTile(): { at: number; tier: number } | null {
    const free: number[] = [];
    for (let i = 0; i < this.cells.length; i++) if (this.cells[i] === EMPTY) free.push(i);
    if (!free.length) return null;
    const at = this.rng.pick(free);
    // 顺序固定：先抽位置，再抽是不是百搭，再抽级数
    const wild = this.rng.next() < this.wild;
    const tier = wild ? WILD : this.rng.weighted(this.spawnW) + 1;
    this.cells[at] = tier;
    return { at, tier };
  }

  goalProgress(g: Goal): { have: number; need: number } {
    if (g.kind === 'ice') {
      const need = this.stage?.ice.length ?? 0;
      return { have: need - this.iceLeft, need };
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

  move(dir: Dir): MoveResult {
    const none: MoveResult = {
      moved: false,
      slides: [],
      merges: [],
      iceBroken: [],
      spawn: null,
      gained: 0,
    };
    if (this.state !== 'play') return none;
    const r = slide(this.cells, this.size, dir);
    if (!r.moved) return none;
    this.movesUsed++;
    this.movesLeft--;
    this.score += r.gained;
    for (const m of r.merges) {
      this.made[m.tier] = (this.made[m.tier] ?? 0) + 1;
      this.best = Math.max(this.best, m.tier);
    }
    this.iceLeft -= r.iceBroken.length;
    const spawn = this.spawnTile();
    this.settle();
    return { ...r, spawn };
  }

  private settle() {
    if (this.goalsDone()) this.state = 'won';
    else if (!canMove(this.cells, this.size)) this.state = 'stuck';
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

  /** 复活：扫掉棋盘上最低的两级甜点（卡死或步数用完时用；步数用完时另送 bonusMoves 步）。 */
  revive(bonusMoves = 0): number[] {
    if (this.state !== 'stuck' && this.state !== 'out') return [];
    const tiers = [...new Set(this.cells.filter((v) => v > 0))].sort((a, b) => a - b);
    const kill = new Set(tiers.slice(0, Math.max(1, Math.min(2, tiers.length - 1))));
    const cleared: number[] = [];
    for (let i = 0; i < this.cells.length; i++) {
      const v = this.cells[i]!;
      if (kill.has(v) || v === WILD) {
        this.cells[i] = EMPTY;
        cleared.push(i);
      }
    }
    this.revives++;
    if (this.movesLeft < bonusMoves) this.movesLeft = bonusMoves;
    this.state = 'play';
    this.settle();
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

  clone(): Jod {
    const c = Object.create(Jod.prototype) as Jod;
    Object.assign(c, this, { cells: this.cells.slice(), made: this.made.slice() });
    return c;
  }
}
