/**
 * Rangoli Blocks 的纯逻辑（不依赖 Phaser）：8×8 棋盘，每轮给 3 块，拖进棋盘，整行或整列填满就消掉。
 * 三块都放完再发新的一批；剩下的块哪儿都放不下就结束。
 */
export const SIZE = 8;

/** 方块形状：格子坐标 [行, 列]，左上角对齐到 0。 */
export interface Shape {
  id: string;
  cells: Array<[number, number]>;
  /** 出现权重：小块多一点，大块少一点 */
  weight: number;
}

const S = (id: string, rows: string[], weight: number): Shape => {
  const cells: Array<[number, number]> = [];
  rows.forEach((row, r) => [...row].forEach((ch, c) => ch === '#' && cells.push([r, c])));
  return { id, cells, weight };
};

export const SHAPES: Shape[] = [
  S('dot', ['#'], 3),
  S('i2h', ['##'], 5),
  S('i2v', ['#', '#'], 5),
  S('i3h', ['###'], 6),
  S('i3v', ['#', '#', '#'], 6),
  S('i4h', ['####'], 4),
  S('i4v', ['#', '#', '#', '#'], 4),
  S('i5h', ['#####'], 2),
  S('i5v', ['#', '#', '#', '#', '#'], 2),
  S('o2', ['##', '##'], 6),
  S('o3', ['###', '###', '###'], 2),
  S('r23', ['###', '###'], 3),
  S('r32', ['##', '##', '##'], 3),
  S('l1', ['#.', '#.', '##'], 3),
  S('l2', ['###', '#..'], 3),
  S('l3', ['##', '.#', '.#'], 3),
  S('l4', ['..#', '###'], 3),
  S('j1', ['.#', '.#', '##'], 3),
  S('j2', ['#..', '###'], 3),
  S('j3', ['##', '#.', '#.'], 3),
  S('j4', ['###', '..#'], 3),
  S('c1', ['#.', '##'], 4),
  S('c2', ['##', '#.'], 4),
  S('c3', ['##', '.#'], 4),
  S('c4', ['.#', '##'], 4),
  S('t1', ['###', '.#.'], 3),
  S('t2', ['.#.', '###'], 3),
  S('t3', ['#.', '##', '#.'], 3),
  S('t4', ['.#', '##', '.#'], 3),
  S('s1', ['.##', '##.'], 2),
  S('s2', ['##.', '.##'], 2),
  S('s3', ['#.', '##', '.#'], 2),
  S('s4', ['.#', '##', '#.'], 2),
  S('big_l1', ['#..', '#..', '###'], 1),
  S('big_l2', ['###', '..#', '..#'], 1),
];

export const SHAPE_BY_ID = Object.fromEntries(SHAPES.map((s) => [s.id, s]));

export function shapeSize(s: Shape) {
  let h = 0;
  let w = 0;
  for (const [r, c] of s.cells) {
    h = Math.max(h, r + 1);
    w = Math.max(w, c + 1);
  }
  return { w, h };
}

/** 颜色 1..COLORS（0 = 空） */
export const COLORS = 7;

export interface Piece {
  shape: Shape;
  color: number;
}

export function makeRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PlaceResult {
  placed: number;
  rows: number[];
  cols: number[];
  /** 被消掉的格子（去重） */
  cleared: Array<[number, number]>;
  gained: number;
  combo: number;
  /** 棋盘被清空 */
  perfect: boolean;
}

export const SCORE = {
  perCell: 1,
  /** 一次消 n 条：n × 10 × n（多条一起消更划算） */
  line: 10,
  perfect: 300,
};

export class Game {
  grid: number[][];
  tray: Array<Piece | null> = [];
  score = 0;
  /** 连续几轮都有消行（断了归零） */
  combo = 0;
  linesCleared = 0;
  private sinceClear = 0;
  private rnd: () => number;

  constructor(seed = Date.now()) {
    this.rnd = makeRng(seed);
    this.grid = Array.from({ length: SIZE }, () => Array<number>(SIZE).fill(0));
    this.deal();
  }

  canPlace(shape: Shape, r: number, c: number): boolean {
    for (const [dr, dc] of shape.cells) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= SIZE || cc >= SIZE || this.grid[rr]![cc]) return false;
    }
    return true;
  }

  fits(shape: Shape): boolean {
    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++) if (this.canPlace(shape, r, c)) return true;
    return false;
  }

  /** 剩下的块里有没有能放的 */
  get over(): boolean {
    return this.tray.every((p) => !p || !this.fits(p.shape));
  }

  get filled(): number {
    return this.grid.flat().filter(Boolean).length;
  }

  private pickShape(pool: Shape[]): Shape {
    const total = pool.reduce((a, s) => a + s.weight, 0);
    let x = this.rnd() * total;
    for (const s of pool) {
      x -= s.weight;
      if (x <= 0) return s;
    }
    return pool[pool.length - 1]!;
  }

  /**
   * 发一批新块。公平规则：只要棋盘上还放得下东西，这批里至少有一块放得下；
   * 棋盘越满，越偏向小块。
   */
  deal() {
    const crowded = this.filled / (SIZE * SIZE);
    const pool = SHAPES.map((s) => ({
      ...s,
      weight: crowded > 0.5 && s.cells.length >= 5 ? s.weight * 0.4 : s.weight,
    }));
    const next: Piece[] = [];
    for (let i = 0; i < 3; i++) {
      next.push({ shape: this.pickShape(pool), color: 1 + Math.floor(this.rnd() * COLORS) });
    }
    if (!next.some((p) => this.fits(p.shape))) {
      const fitting = pool.filter((s) => this.fits(s));
      if (fitting.length) next[Math.floor(this.rnd() * 3)]!.shape = this.pickShape(fitting);
    }
    this.tray = next;
  }

  place(slot: number, r: number, c: number): PlaceResult | null {
    const piece = this.tray[slot];
    if (!piece || !this.canPlace(piece.shape, r, c)) return null;
    for (const [dr, dc] of piece.shape.cells) this.grid[r + dr]![c + dc] = piece.color;
    this.tray[slot] = null;

    const rows: number[] = [];
    const cols: number[] = [];
    for (let i = 0; i < SIZE; i++) {
      if (this.grid[i]!.every(Boolean)) rows.push(i);
      if (this.grid.every((row) => row[i])) cols.push(i);
    }
    const seen = new Set<number>();
    const cleared: Array<[number, number]> = [];
    const mark = (rr: number, cc: number) => {
      if (seen.has(rr * SIZE + cc)) return;
      seen.add(rr * SIZE + cc);
      cleared.push([rr, cc]);
    };
    for (const rr of rows) for (let cc = 0; cc < SIZE; cc++) mark(rr, cc);
    for (const cc of cols) for (let rr = 0; rr < SIZE; rr++) mark(rr, cc);
    for (const [rr, cc] of cleared) this.grid[rr]![cc] = 0;

    const lines = rows.length + cols.length;
    let gained = piece.shape.cells.length * SCORE.perCell;
    if (lines) {
      this.combo++;
      this.sinceClear = 0;
      gained += lines * lines * SCORE.line * this.combo;
      this.linesCleared += lines;
    } else if (++this.sinceClear >= 3) {
      // 连续 3 块都没消行，连击断掉
      this.combo = 0;
    }
    const perfect = lines > 0 && this.filled === 0;
    if (perfect) gained += SCORE.perfect;
    this.score += gained;
    if (this.tray.every((p) => !p)) this.deal();
    return {
      placed: piece.shape.cells.length,
      rows,
      cols,
      cleared,
      gained,
      combo: this.combo,
      perfect,
    };
  }

  /** 把 shape 放在 (r, c) 会消掉哪些行列（拖动时预览用）。放不下返回 null。 */
  previewClears(shape: Shape, r: number, c: number): { rows: number[]; cols: number[] } | null {
    if (!this.canPlace(shape, r, c)) return null;
    const add = new Set(shape.cells.map(([dr, dc]) => (r + dr) * SIZE + c + dc));
    const full = (rr: number, cc: number) => !!this.grid[rr]![cc] || add.has(rr * SIZE + cc);
    const rows: number[] = [];
    const cols: number[] = [];
    for (let i = 0; i < SIZE; i++) {
      let row = true;
      let col = true;
      for (let j = 0; j < SIZE; j++) {
        if (!full(i, j)) row = false;
        if (!full(j, i)) col = false;
      }
      if (row) rows.push(i);
      if (col) cols.push(i);
    }
    return { rows, cols };
  }

  /**
   * Sun 道具“换一批”：把剩下的块换成新的，块数不变（原来剩 1–2 块的不白送一整批）。
   * 只要棋盘上放得下东西，留下的块里至少有一块放得下。
   */
  reroll() {
    const left = Math.max(1, this.tray.filter(Boolean).length);
    this.deal();
    const fresh = this.tray.filter((p): p is Piece => !!p);
    // 放得下的排前面，再截到原来的块数
    fresh.sort((a, b) => Number(this.fits(b.shape)) - Number(this.fits(a.shape)));
    this.tray = [0, 1, 2].map((i) => (i < left ? fresh[i]! : null));
  }

  /**
   * Sun 道具“复活”：清掉棋盘中间 4×4，再换一批保证能放的块。返回被清掉的格子。
   */
  revive(): Array<[number, number]> {
    const cleared: Array<[number, number]> = [];
    for (let r = 2; r < 6; r++)
      for (let c = 2; c < 6; c++)
        if (this.grid[r]![c]) {
          this.grid[r]![c] = 0;
          cleared.push([r, c]);
        }
    this.deal();
    return cleared;
  }
}
