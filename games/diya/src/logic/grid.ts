/**
 * Diya Glow 的纯逻辑（不依赖 Phaser）。
 *
 * 棋盘每格是一段灯串，用 4 位掩码表示朝哪几边开口：N=1 E=2 S=4 W=8，0 = 空格。
 * 点一格 = 顺时针转 90°（连体砖整组一起转）。从灯座出发、两边开口对上才算接通；
 * 所有格子都接通（全亮）即过关。
 */
export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;

export type PieceKind = 'end' | 'straight' | 'corner' | 'tee' | 'cross';

export interface Pos {
  r: number;
  c: number;
}

export interface LevelData {
  id: number;
  rows: number;
  cols: number;
  /** 开局摆法：每行一串十六进制掩码，'0' 为空格 */
  start: string[];
  /** 生成时的解（提示用；玩家找到别的全亮摆法同样算过关） */
  solution: string[];
  /** 灯座 [r, c] */
  source: [number, number];
  /** 钉死不能转的格子 */
  locked: Array<[number, number]>;
  /** 连体砖：每组里的格子一起转 */
  links: Array<Array<[number, number]>>;
  /** 步数上限 */
  taps: number;
  /** 按生成解算的最少步数 */
  par: number;
  /** [三星, 二星] 的步数上限（用的步数 ≤ 阈值） */
  stars: [number, number];
  tutorial?: string;
}

const DR = [-1, 0, 1, 0];
const DC = [0, 1, 0, -1];

/** 掩码顺时针转 n 次。 */
export function rotate(mask: number, n = 1): number {
  let m = mask & 15;
  for (let i = 0; i < (n & 3); i++) m = ((m << 1) | (m >> 3)) & 15;
  return m;
}

const BASE: Record<PieceKind, number> = {
  end: N,
  straight: N | S,
  corner: N | E,
  tee: N | E | W,
  cross: N | E | S | W,
};

/** 掩码 → 形状 + 相对基准朝向（BASE）顺时针转了几次。 */
export function describe(mask: number): { kind: PieceKind; rot: number } | null {
  if (!mask) return null;
  for (const kind of Object.keys(BASE) as PieceKind[])
    for (let rot = 0; rot < 4; rot++) if (rotate(BASE[kind], rot) === mask) return { kind, rot };
  return null;
}

export function parseRows(rows: string[]): number[][] {
  return rows.map((row) => [...row].map((ch) => parseInt(ch, 16) || 0));
}

export function formatRows(grid: number[][]): string[] {
  return grid.map((row) => row.map((m) => m.toString(16)).join(''));
}

export const key = (r: number, c: number) => r * 16 + c;

/** 从 from 把 grid 里接通的格子找出来，返回 key → 离灯座的步数。 */
export function litFrom(grid: number[][], from: Pos): Map<number, number> {
  const lit = new Map<number, number>();
  if (!grid[from.r]?.[from.c]) return lit;
  lit.set(key(from.r, from.c), 0);
  const queue: Pos[] = [from];
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i]!;
    const m = grid[p.r]![p.c]!;
    const d0 = lit.get(key(p.r, p.c))!;
    for (let d = 0; d < 4; d++) {
      if (!(m & (1 << d))) continue;
      const r = p.r + DR[d]!;
      const c = p.c + DC[d]!;
      const other = grid[r]?.[c];
      if (!other || !(other & (1 << ((d + 2) & 3)))) continue;
      if (lit.has(key(r, c))) continue;
      lit.set(key(r, c), d0 + 1);
      queue.push({ r, c });
    }
  }
  return lit;
}

export interface Group {
  cells: Pos[];
  locked: boolean;
}

export type TapResult =
  | { ok: false; reason: 'empty' | 'locked' | 'no_taps' | 'done' }
  | { ok: true; turned: Pos[]; solved: boolean; failed: boolean };

export class Grid {
  readonly rows: number;
  readonly cols: number;
  readonly source: Pos;
  readonly cells: number[][];
  readonly solution: number[][];
  readonly groups: Group[] = [];
  private readonly groupOf = new Map<number, Group>();
  private readonly pinned = new Set<number>();
  tapsLeft: number;
  used = 0;
  lit: Map<number, number>;

  constructor(readonly level: LevelData) {
    this.rows = level.rows;
    this.cols = level.cols;
    this.source = { r: level.source[0], c: level.source[1] };
    this.cells = parseRows(level.start);
    this.solution = parseRows(level.solution);
    this.tapsLeft = level.taps;
    const locked = new Set(level.locked.map(([r, c]) => key(r, c)));
    for (const link of level.links) {
      const g: Group = { cells: link.map(([r, c]) => ({ r, c })), locked: false };
      this.groups.push(g);
      for (const p of g.cells) this.groupOf.set(key(p.r, p.c), g);
    }
    this.each((r, c) => {
      if (this.groupOf.has(key(r, c))) return;
      const g: Group = { cells: [{ r, c }], locked: locked.has(key(r, c)) };
      this.groups.push(g);
      this.groupOf.set(key(r, c), g);
    });
    this.lit = litFrom(this.cells, this.source);
  }

  /** 遍历非空格子 */
  each(fn: (r: number, c: number, mask: number) => void) {
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++) {
        const m = this.cells[r]![c]!;
        if (m) fn(r, c, m);
      }
  }

  get total() {
    let n = 0;
    this.each(() => n++);
    return n;
  }

  group(r: number, c: number) {
    return this.groupOf.get(key(r, c));
  }

  /** 钉死的（关卡自带或被提示锁住） */
  isFixed(r: number, c: number) {
    return !!this.group(r, c)?.locked || this.pinned.has(key(r, c));
  }

  isPinned(r: number, c: number) {
    return this.pinned.has(key(r, c));
  }

  isLit(r: number, c: number) {
    return this.lit.has(key(r, c));
  }

  isLeaf(r: number, c: number) {
    return describe(this.cells[r]?.[c] ?? 0)?.kind === 'end';
  }

  get solved() {
    return this.lit.size === this.total;
  }

  get failed() {
    return !this.solved && this.tapsLeft <= 0;
  }

  /** 这一组还要转几次才和生成解一致（-1 = 转不到，不会出现在合法关卡里）。 */
  need(g: Group): number {
    for (let n = 0; n < 4; n++)
      if (g.cells.every((p) => rotate(this.cells[p.r]![p.c]!, n) === this.solution[p.r]![p.c]))
        return n;
    return -1;
  }

  /** 按生成解，从当前局面出发还要多少步。 */
  remainingPar(): number {
    return this.groups.reduce((a, g) => a + Math.max(0, this.need(g)), 0);
  }

  private turn(g: Group, n: number) {
    for (const p of g.cells) this.cells[p.r]![p.c] = rotate(this.cells[p.r]![p.c]!, n);
    this.lit = litFrom(this.cells, this.source);
  }

  tap(r: number, c: number): TapResult {
    const g = this.group(r, c);
    if (!g) return { ok: false, reason: 'empty' };
    if (this.solved) return { ok: false, reason: 'done' };
    if (g.locked || g.cells.some((p) => this.pinned.has(key(p.r, p.c))))
      return { ok: false, reason: 'locked' };
    if (this.tapsLeft <= 0) return { ok: false, reason: 'no_taps' };
    this.turn(g, 1);
    this.tapsLeft--;
    this.used++;
    return { ok: true, turned: g.cells, solved: this.solved, failed: this.failed };
  }

  addTaps(n: number) {
    this.tapsLeft += n;
  }

  /** 下一步最值得摆对的一组：没摆对的里面，优先紧挨着已亮区域的。全都对了返回 null。 */
  suggest(): Group | null {
    let best: Group | null = null;
    let bestScore = Infinity;
    for (const g of this.groups) {
      const n = this.need(g);
      if (n <= 0 || g.locked || g.cells.some((p) => this.pinned.has(key(p.r, p.c)))) continue;
      let score = 100;
      for (const p of g.cells) {
        // 已经亮着却摆错的格子会挡住后面的一大片，最优先
        const own = this.lit.get(key(p.r, p.c));
        if (own !== undefined) score = Math.min(score, own - 0.5);
        for (let d = 0; d < 4; d++) {
          const dist = this.lit.get(key(p.r + DR[d]!, p.c + DC[d]!));
          if (dist !== undefined) score = Math.min(score, dist);
        }
      }
      // 需要转得多的更值得提示
      score -= n * 0.1;
      if (score < bestScore) {
        bestScore = score;
        best = g;
      }
    }
    return best;
  }

  /** 提示：把 suggest() 那组直接转对并锁住，不花步数。返回转了哪些格子、各转了几次。 */
  hint(): { cells: Pos[]; turns: number } | null {
    const g = this.suggest();
    if (!g) return null;
    const turns = this.need(g);
    this.turn(g, turns);
    for (const p of g.cells) this.pinned.add(key(p.r, p.c));
    return { cells: g.cells, turns };
  }

  stars(): number {
    if (!this.solved) return 0;
    const [three, two] = this.level.stars;
    return this.used <= three ? 3 : this.used <= two ? 2 : 1;
  }

  score(): number {
    if (!this.solved) return 0;
    return this.stars() * 1000 + Math.max(0, this.tapsLeft) * 100;
  }
}
