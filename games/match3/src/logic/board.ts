/**
 * 三消棋盘逻辑（纯逻辑，可单测）。场景只负责把 TurnResult 里的每一步播成动画。
 *
 * 规则：
 * - 3 连消除；一条线 4 连 → 直线块（横连出横向直线块，竖连出竖向）；L/T 形 → 炸弹；5 连 → 彩虹块。
 * - 直线块清一整行/列；炸弹清周围 13 格；彩虹块和某种颜色交换，清掉全盘该颜色。
 * - 两个特殊块互换有组合效果（见 comboActivations）。
 * - 果冻：上面的图块被消除就清掉。木箱：旁边有消除或被爆炸波及时掉 1 血。
 * - 下落：竖直下落，空洞可以穿过；被木箱挡住的格子从斜上方补。
 */
export const TILE_NAMES = ['chili', 'marigold', 'mango', 'leaf', 'drop', 'brinjal'] as const;
export type TileName = (typeof TILE_NAMES)[number];
export type Special = 'none' | 'h' | 'v' | 'bomb' | 'rainbow';

export interface Pos {
  r: number;
  c: number;
}
export interface Tile {
  id: number;
  /** 0..5；彩虹块为 -1 */
  color: number;
  special: Special;
}
export interface Cell {
  hole: boolean;
  jelly: boolean;
  crate: number;
  tile: Tile | null;
}

export type Goal =
  | { type: 'score'; target: number }
  | { type: 'collect'; tile: TileName; count: number }
  | { type: 'jelly' }
  | { type: 'crate' };

export interface LevelData {
  id: number;
  board: { rows: number; cols: number; grid: string[] };
  colors: number;
  moves: number;
  goals: Goal[];
  stars: [number, number, number];
  tutorial?: string;
  difficulty?: string;
}

export interface Blast {
  kind: 'h' | 'v' | 'bomb' | 'big' | 'rainbow' | 'all';
  at: Pos;
  /** rainbow：被点名的颜色和所有目标格 */
  color?: number;
  targets?: Pos[];
}
export interface Fall {
  tile: Tile;
  from: Pos | null;
  to: Pos;
  /** 新生成的图块：在本列里是第几个入场（0 起），用来错开入场高度 */
  spawnIndex?: number;
}
export interface Step {
  depth: number;
  groups: Array<{ cells: Pos[]; color: number; score: number }>;
  blasts: Blast[];
  cleared: Array<{ at: Pos; tile: Tile }>;
  created: Array<{ at: Pos; tile: Tile }>;
  /** 就地变身成特殊块（彩虹 + 特殊块 组合） */
  converted: Array<{ at: Pos; tile: Tile }>;
  jelly: Pos[];
  crates: Array<{ at: Pos; hp: number }>;
  score: number;
  falls: Fall[];
}
export interface TurnResult {
  steps: Step[];
  shuffled: boolean;
}

export type Rng = () => number;

export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export const SCORE = { m3: 60, m4: 120, m5: 200, blastTile: 20, jelly: 40, crate: 50, finale: 80 };

const key = (r: number, c: number) => r * 16 + c;
const DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

interface Run {
  cells: Pos[];
  horizontal: boolean;
  color: number;
}

export class Board {
  readonly rows: number;
  readonly cols: number;
  readonly cells: Cell[][];
  readonly colors: number;
  readonly goals: Goal[];
  score = 0;
  movesLeft: number;
  collected: number[] = [0, 0, 0, 0, 0, 0];
  private nextId = 1;

  constructor(
    readonly level: LevelData,
    private rng: Rng,
  ) {
    this.rows = level.board.rows;
    this.cols = level.board.cols;
    this.colors = level.colors;
    this.goals = level.goals;
    this.movesLeft = level.moves;
    this.cells = level.board.grid.map((row) =>
      [...row].map((ch) => ({
        hole: ch === '#',
        jelly: ch === 'j',
        crate: ch === 'b' ? 1 : ch === 'B' ? 2 : 0,
        tile: null,
      })),
    );
    this.fillInitial();
  }

  // ───────────── 基础查询

  inside(r: number, c: number) {
    return r >= 0 && r < this.rows && c >= 0 && c < this.cols;
  }
  cell(r: number, c: number): Cell | undefined {
    return this.cells[r]?.[c];
  }
  /** 能放图块的格子（不是空洞、没有木箱） */
  free(r: number, c: number) {
    const cl = this.cell(r, c);
    return !!cl && !cl.hole && cl.crate === 0;
  }
  tileAt(r: number, c: number): Tile | null {
    return this.cell(r, c)?.tile ?? null;
  }
  private newTile(color: number, special: Special = 'none'): Tile {
    return { id: this.nextId++, color, special };
  }
  private randColor() {
    return Math.floor(this.rng() * this.colors);
  }

  jellyLeft() {
    return this.cells.flat().filter((c) => c.jelly).length;
  }
  cratesLeft() {
    return this.cells.flat().filter((c) => c.crate > 0).length;
  }

  /** 每个目标还差多少（0 = 完成）。 */
  goalRemaining(g: Goal): number {
    switch (g.type) {
      case 'score':
        return Math.max(0, g.target - this.score);
      case 'collect':
        return Math.max(0, g.count - (this.collected[TILE_NAMES.indexOf(g.tile)] ?? 0));
      case 'jelly':
        return this.jellyLeft();
      case 'crate':
        return this.cratesLeft();
    }
  }
  isWon() {
    return this.goals.every((g) => this.goalRemaining(g) === 0);
  }
  stars(): number {
    const [, s2, s3] = this.level.stars;
    return this.score >= s3 ? 3 : this.score >= s2 ? 2 : 1;
  }

  // ───────────── 初始铺盘

  private fillInitial() {
    for (let attempt = 0; attempt < 200; attempt++) {
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const cl = this.cells[r]![c]!;
          if (!this.free(r, c)) {
            cl.tile = null;
            continue;
          }
          let color = this.randColor();
          for (let k = 0; k < 20 && this.wouldMatchAt(r, c, color); k++) color = this.randColor();
          cl.tile = this.newTile(color);
        }
      }
      if (this.findRuns().length === 0 && this.findMove()) return;
    }
  }

  private wouldMatchAt(r: number, c: number, color: number) {
    const same = (rr: number, cc: number) => this.tileAt(rr, cc)?.color === color;
    return (same(r, c - 1) && same(r, c - 2)) || (same(r - 1, c) && same(r - 2, c));
  }

  // ───────────── 找连线

  private colorAt(r: number, c: number) {
    const t = this.tileAt(r, c);
    return t && t.color >= 0 ? t.color : -1;
  }

  findRuns(): Run[] {
    const runs: Run[] = [];
    for (let r = 0; r < this.rows; r++) {
      let c = 0;
      while (c < this.cols) {
        const col = this.colorAt(r, c);
        let e = c + 1;
        while (col >= 0 && e < this.cols && this.colorAt(r, e) === col) e++;
        if (col >= 0 && e - c >= 3) {
          runs.push({
            cells: Array.from({ length: e - c }, (_, i) => ({ r, c: c + i })),
            horizontal: true,
            color: col,
          });
        }
        c = e;
      }
    }
    for (let c = 0; c < this.cols; c++) {
      let r = 0;
      while (r < this.rows) {
        const col = this.colorAt(r, c);
        let e = r + 1;
        while (col >= 0 && e < this.rows && this.colorAt(e, c) === col) e++;
        if (col >= 0 && e - r >= 3) {
          runs.push({
            cells: Array.from({ length: e - r }, (_, i) => ({ r: r + i, c })),
            horizontal: false,
            color: col,
          });
        }
        r = e;
      }
    }
    return runs;
  }

  /** 把相交的横竖连线并成一组，并决定这组生成什么特殊块。 */
  private groupRuns(runs: Run[]) {
    const parent = runs.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
    const owner = new Map<number, number>();
    runs.forEach((run, i) => {
      for (const p of run.cells) {
        const k = key(p.r, p.c);
        const o = owner.get(k);
        if (o === undefined) owner.set(k, i);
        else parent[find(i)] = find(o);
      }
    });
    const groups = new Map<number, Run[]>();
    runs.forEach((run, i) => {
      const root = find(i);
      groups.set(root, [...(groups.get(root) ?? []), run]);
    });
    return [...groups.values()].map((rs) => {
      const seen = new Set<number>();
      const cells: Pos[] = [];
      for (const run of rs)
        for (const p of run.cells) {
          const k = key(p.r, p.c);
          if (!seen.has(k)) {
            seen.add(k);
            cells.push(p);
          }
        }
      const longest = Math.max(...rs.map((r) => r.cells.length));
      let special: Special = 'none';
      if (longest >= 5) special = 'rainbow';
      else if (rs.length >= 2) special = 'bomb';
      else if (longest === 4) special = rs[0]!.horizontal ? 'h' : 'v';
      const base = longest >= 5 ? SCORE.m5 : longest === 4 ? SCORE.m4 : SCORE.m3;
      return { cells, color: rs[0]!.color, special, base: base + (rs.length - 1) * SCORE.m3 };
    });
  }

  // ───────────── 交换

  adjacent(a: Pos, b: Pos) {
    return Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;
  }

  private swapTiles(a: Pos, b: Pos) {
    const ca = this.cells[a.r]![a.c]!;
    const cb = this.cells[b.r]![b.c]!;
    [ca.tile, cb.tile] = [cb.tile, ca.tile];
  }

  /** 这次交换是否有效（不改变棋盘）。 */
  canSwap(a: Pos, b: Pos): boolean {
    if (!this.adjacent(a, b)) return false;
    const ta = this.tileAt(a.r, a.c);
    const tb = this.tileAt(b.r, b.c);
    if (!ta || !tb) return false;
    if (ta.special === 'rainbow' || tb.special === 'rainbow') return true;
    if (ta.special !== 'none' && tb.special !== 'none') return true;
    this.swapTiles(a, b);
    const ok = this.findRuns().some((run) =>
      run.cells.some((p) => (p.r === a.r && p.c === a.c) || (p.r === b.r && p.c === b.c)),
    );
    this.swapTiles(a, b);
    return ok;
  }

  /** 执行一次交换。无效返回 null（棋盘不变，不扣步数）。 */
  swap(a: Pos, b: Pos): TurnResult | null {
    if (this.movesLeft <= 0 || !this.canSwap(a, b)) return null;
    const ta = this.tileAt(a.r, a.c)!;
    const tb = this.tileAt(b.r, b.c)!;
    this.movesLeft -= 1;
    this.swapTiles(a, b);
    // 交换后：ta 在 b，tb 在 a
    const combo = this.comboActivations(ta, b, tb, a);
    return this.resolve(combo, [b, a]);
  }

  /** 两个特殊块（或彩虹 + 任意块）互换时的开场效果。 */
  private comboActivations(
    ta: Tile,
    pa: Pos,
    tb: Tile,
    pb: Pos,
  ): { blasts: Blast[]; consume: Pos[]; convert?: { color: number; special: Special } } | null {
    const sa = ta.special;
    const sb = tb.special;
    if (sa === 'none' && sb === 'none') return null;
    if (sa === 'rainbow' && sb === 'rainbow')
      return { blasts: [{ kind: 'all', at: pa }], consume: [pa, pb] };
    if (sa === 'rainbow' || sb === 'rainbow') {
      const other = sa === 'rainbow' ? tb : ta;
      const rainbowAt = sa === 'rainbow' ? pa : pb;
      const blast: Blast = { kind: 'rainbow', at: rainbowAt, color: other.color };
      if (other.special !== 'none')
        return {
          blasts: [blast],
          consume: [rainbowAt],
          convert: { color: other.color, special: other.special },
        };
      return { blasts: [blast], consume: [rainbowAt] };
    }
    if (sa === 'none' || sb === 'none') return null; // 普通块 + 特殊块：按普通连线处理
    const line = (s: Special) => s === 'h' || s === 'v';
    if (line(sa) && line(sb))
      return {
        blasts: [
          { kind: 'h', at: pa },
          { kind: 'v', at: pa },
        ],
        consume: [pa, pb],
      };
    if (sa === 'bomb' && sb === 'bomb')
      return { blasts: [{ kind: 'big', at: pa }], consume: [pa, pb] };
    // 直线 + 炸弹：三行三列
    const blasts: Blast[] = [];
    for (const d of [-1, 0, 1]) {
      if (this.inside(pa.r + d, pa.c)) blasts.push({ kind: 'h', at: { r: pa.r + d, c: pa.c } });
      if (this.inside(pa.r, pa.c + d)) blasts.push({ kind: 'v', at: { r: pa.r, c: pa.c + d } });
    }
    return { blasts, consume: [pa, pb] };
  }

  // ───────────── 结算

  private blastCells(b: Blast): Pos[] {
    const out: Pos[] = [];
    const add = (r: number, c: number) => {
      const cl = this.cell(r, c);
      if (cl && !cl.hole) out.push({ r, c });
    };
    switch (b.kind) {
      case 'h':
        for (let c = 0; c < this.cols; c++) add(b.at.r, c);
        break;
      case 'v':
        for (let r = 0; r < this.rows; r++) add(r, b.at.c);
        break;
      case 'bomb':
        for (let dr = -2; dr <= 2; dr++)
          for (let dc = -2; dc <= 2; dc++)
            if (Math.abs(dr) + Math.abs(dc) <= 2) add(b.at.r + dr, b.at.c + dc);
        break;
      case 'big':
        for (let dr = -2; dr <= 2; dr++)
          for (let dc = -2; dc <= 2; dc++) add(b.at.r + dr, b.at.c + dc);
        break;
      case 'all':
        for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) add(r, c);
        break;
      case 'rainbow':
        for (let r = 0; r < this.rows; r++)
          for (let c = 0; c < this.cols; c++) if (this.tileAt(r, c)?.color === b.color) add(r, c);
        break;
    }
    return out;
  }

  /** 棋盘上数量最多的颜色（彩虹块被波及时用）。 */
  private commonColor(): number {
    const n = new Array<number>(6).fill(0);
    for (const cl of this.cells.flat()) if (cl.tile && cl.tile.color >= 0) n[cl.tile.color]!++;
    return n.indexOf(Math.max(...n));
  }

  private resolve(
    opening: ReturnType<Board['comboActivations']>,
    swapped: Pos[],
    finale = false,
  ): TurnResult {
    const steps: Step[] = [];
    let depth = 0;
    let pending: Blast[] = opening?.blasts ?? [];
    let consume: Pos[] = opening?.consume ?? [];
    let convert = opening?.convert;

    for (let guard = 0; guard < 60; guard++) {
      const groups = this.groupRuns(this.findRuns());
      if (groups.length === 0 && pending.length === 0) break;
      depth += 1;
      const step: Step = {
        depth,
        groups: [],
        blasts: [],
        cleared: [],
        created: [],
        converted: [],
        jelly: [],
        crates: [],
        score: 0,
        falls: [],
      };

      const clear = new Map<number, Pos>();
      const mark = (p: Pos) => clear.set(key(p.r, p.c), p);
      const crateHits = new Map<number, Pos>();
      const hitCrate = (r: number, c: number) => {
        if ((this.cell(r, c)?.crate ?? 0) > 0) crateHits.set(key(r, c), { r, c });
      };
      const queue: Blast[] = [];
      const fired = new Set<number>();

      // 彩虹 + 特殊块：先把该颜色全部变成特殊块，再一起引爆
      if (convert) {
        for (let r = 0; r < this.rows; r++)
          for (let c = 0; c < this.cols; c++) {
            const t = this.tileAt(r, c);
            if (t && t.color === convert.color && t.special === 'none') {
              t.special = convert.special === 'bomb' ? 'bomb' : this.rng() < 0.5 ? 'h' : 'v';
              step.converted.push({ at: { r, c }, tile: { ...t } });
            }
          }
        convert = undefined;
      }
      for (const p of consume) mark(p);
      consume = [];
      queue.push(...pending);
      pending = [];

      // 连线
      const spawn: Array<{ at: Pos; color: number; special: Special }> = [];
      for (const g of groups) {
        const score = g.base * depth;
        step.groups.push({ cells: g.cells, color: g.color, score });
        step.score += score;
        for (const p of g.cells) {
          mark(p);
          for (const [dr, dc] of DIRS) hitCrate(p.r + dr, p.c + dc);
        }
        if (g.special !== 'none' && !finale) {
          const at =
            swapped.find((s) => g.cells.some((p) => p.r === s.r && p.c === s.c)) ??
            g.cells[Math.floor(g.cells.length / 2)]!;
          spawn.push({ at, color: g.special === 'rainbow' ? -1 : g.color, special: g.special });
        }
      }

      // 连锁引爆：被清掉的特殊块触发各自的效果
      const fire = (p: Pos) => {
        const k = key(p.r, p.c);
        if (fired.has(k)) return;
        const t = this.tileAt(p.r, p.c);
        if (!t || t.special === 'none') return;
        fired.add(k);
        if (t.special === 'rainbow')
          queue.push({ kind: 'rainbow', at: p, color: this.commonColor() });
        else queue.push({ kind: t.special, at: p });
      };
      for (const p of [...clear.values()]) fire(p);
      while (queue.length) {
        const b = queue.shift()!;
        const cells = this.blastCells(b);
        step.blasts.push({ ...b, targets: cells });
        for (const p of cells) {
          hitCrate(p.r, p.c);
          if (!this.tileAt(p.r, p.c)) continue;
          const isNew = !clear.has(key(p.r, p.c));
          mark(p);
          if (isNew) step.score += SCORE.blastTile * depth;
          fire(p);
        }
      }

      // 落实清除
      for (const p of clear.values()) {
        const cl = this.cells[p.r]![p.c]!;
        if (cl.tile) {
          if (cl.tile.color >= 0) this.collected[cl.tile.color]!++;
          step.cleared.push({ at: p, tile: cl.tile });
          cl.tile = null;
        }
        if (cl.jelly) {
          cl.jelly = false;
          step.jelly.push(p);
          step.score += SCORE.jelly;
        }
      }
      for (const p of crateHits.values()) {
        const cl = this.cells[p.r]![p.c]!;
        cl.crate -= 1;
        step.crates.push({ at: p, hp: cl.crate });
        if (cl.crate === 0) step.score += SCORE.crate;
      }
      for (const s of spawn) {
        const cl = this.cells[s.at.r]![s.at.c]!;
        if (cl.tile || !this.free(s.at.r, s.at.c)) continue;
        cl.tile = this.newTile(s.color, s.special);
        step.created.push({ at: s.at, tile: cl.tile });
      }

      this.score += step.score;
      step.falls = this.gravity();
      steps.push(step);
      swapped = [];
    }

    let shuffled = false;
    if (!finale && !this.findMove()) shuffled = this.shuffle();
    return { steps, shuffled };
  }

  // ───────────── 下落

  /** 让悬空的图块落下并补满（正常流程里由 resolve 调用）。 */
  settle(): Fall[] {
    return this.gravity();
  }

  private gravity(): Fall[] {
    const falls = new Map<number, Fall>();
    const spawnCount = new Array<number>(this.cols).fill(0);
    const move = (tile: Tile, from: Pos | null, to: Pos, spawnIndex?: number) => {
      const prev = falls.get(tile.id);
      falls.set(tile.id, {
        tile,
        from: prev ? prev.from : from,
        to,
        spawnIndex: prev?.spawnIndex ?? spawnIndex,
      });
    };

    const straight = () => {
      for (let c = 0; c < this.cols; c++) {
        for (let r = this.rows - 1; r >= 0; r--) {
          const cl = this.cells[r]![c]!;
          if (!this.free(r, c) || cl.tile) continue;
          let src = r - 1;
          let blocked = false;
          while (src >= 0) {
            const s = this.cells[src]![c]!;
            if (s.crate > 0) {
              blocked = true;
              break;
            }
            if (!s.hole && s.tile) break;
            src--;
          }
          if (blocked) continue;
          if (src >= 0) {
            const s = this.cells[src]![c]!;
            cl.tile = s.tile;
            s.tile = null;
            move(cl.tile!, { r: src, c }, { r, c });
          } else {
            cl.tile = this.newTile(this.randColor());
            move(cl.tile, null, { r, c }, spawnCount[c]!++);
          }
        }
      }
    };

    /** 被木箱挡住的空格：从左上/右上滑一个下来。每次只滑一个，然后重新竖直下落。 */
    const diagonal = (): boolean => {
      for (let r = this.rows - 1; r >= 1; r--) {
        for (let c = 0; c < this.cols; c++) {
          const cl = this.cells[r]![c]!;
          if (!this.free(r, c) || cl.tile) continue;
          const order = (r + c) % 2 === 0 ? [-1, 1] : [1, -1];
          for (const dc of order) {
            const s = this.cell(r - 1, c + dc);
            if (s && !s.hole && s.crate === 0 && s.tile) {
              cl.tile = s.tile;
              s.tile = null;
              move(cl.tile, { r: r - 1, c: c + dc }, { r, c });
              return true;
            }
          }
        }
      }
      return false;
    };

    for (let guard = 0; guard < 400; guard++) {
      straight();
      if (!diagonal()) break;
    }
    return [...falls.values()];
  }

  // ───────────── 提示 / 洗牌 / 道具

  private allSwaps(): Array<[Pos, Pos]> {
    const out: Array<[Pos, Pos]> = [];
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++) {
        if (!this.tileAt(r, c)) continue;
        if (this.tileAt(r, c + 1))
          out.push([
            { r, c },
            { r, c: c + 1 },
          ]);
        if (this.tileAt(r + 1, c))
          out.push([
            { r, c },
            { r: r + 1, c },
          ]);
      }
    return out;
  }

  /** 任意一个可行的交换；没有则返回 null。 */
  findMove(): [Pos, Pos] | null {
    for (const [a, b] of this.allSwaps()) if (this.canSwap(a, b)) return [a, b];
    return null;
  }

  /** 给提示用：挑一个“看起来最好”的交换（特殊块组合 > 能连得多的）。 */
  bestMove(): [Pos, Pos] | null {
    let best: [Pos, Pos] | null = null;
    let bestScore = -1;
    for (const [a, b] of this.allSwaps()) {
      if (!this.canSwap(a, b)) continue;
      const ta = this.tileAt(a.r, a.c)!;
      const tb = this.tileAt(b.r, b.c)!;
      let s = 0;
      if (ta.special !== 'none' && tb.special !== 'none') s = 1000;
      else if (ta.special === 'rainbow' || tb.special === 'rainbow') s = 600;
      else {
        this.swapTiles(a, b);
        for (const g of this.groupRuns(this.findRuns())) {
          s += g.base;
          for (const p of g.cells) {
            const cl = this.cells[p.r]![p.c]!;
            if (cl.jelly) s += 50;
            if (cl.tile && cl.tile.special !== 'none') s += 150;
            for (const [dr, dc] of DIRS)
              if ((this.cell(p.r + dr, p.c + dc)?.crate ?? 0) > 0) s += 40;
          }
        }
        this.swapTiles(a, b);
        s += a.r; // 同分时偏向下方（更容易连锁）
      }
      if (s > bestScore) {
        bestScore = s;
        best = [a, b];
      }
    }
    return best;
  }

  /** 没有可走的步时洗牌：只打乱普通块的颜色，特殊块留在原地。返回是否洗过。 */
  shuffle(): boolean {
    const spots: Tile[] = [];
    for (const cl of this.cells.flat())
      if (cl.tile && cl.tile.special === 'none') spots.push(cl.tile);
    if (spots.length < 3) return false;
    for (let attempt = 0; attempt < 100; attempt++) {
      const colors = spots.map((t) => t.color);
      for (let i = colors.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [colors[i], colors[j]] = [colors[j]!, colors[i]!];
      }
      spots.forEach((t, i) => (t.color = colors[i]!));
      if (this.findRuns().length === 0 && this.findMove()) return true;
    }
    // 实在洗不出来（图块太少）：整盘换新颜色
    for (let attempt = 0; attempt < 100; attempt++) {
      spots.forEach((t) => (t.color = this.randColor()));
      if (this.findRuns().length === 0 && this.findMove()) return true;
    }
    return true;
  }

  addMoves(n: number) {
    this.movesLeft += n;
  }

  /**
   * 过关庆祝：每剩一步，把一个普通块变成直线块并引爆（最多 maxBlasts 个），其余步数直接折算分数。
   */
  finale(maxBlasts = 6): TurnResult {
    const left = this.movesLeft;
    this.movesLeft = 0;
    if (left <= 0) return { steps: [], shuffled: false };
    const normals: Pos[] = [];
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++)
        if (this.tileAt(r, c)?.special === 'none') normals.push({ r, c });
    const n = Math.min(left, maxBlasts, normals.length);
    const blasts: Blast[] = [];
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(this.rng() * normals.length);
      const p = normals.splice(idx, 1)[0]!;
      blasts.push({ kind: this.rng() < 0.5 ? 'h' : 'v', at: p });
    }
    this.score += left * SCORE.finale;
    // 已有的特殊块也一起引爆
    const consume: Pos[] = [];
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++) {
        const t = this.tileAt(r, c);
        if (t && t.special !== 'none') consume.push({ r, c });
      }
    return this.resolve({ blasts, consume }, [], true);
  }
}
