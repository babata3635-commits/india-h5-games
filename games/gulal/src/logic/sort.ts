/**
 * Gulal Sort 的纯逻辑（不依赖 Phaser）：每个瓶子装 CAP 层彩粉（gulal），点一个瓶子再点另一个，
 * 把最上面连着的同色层倒过去（目标瓶空着，或顶层同色且有空位）。每个瓶子都是空的或装满同一种颜色就过关。
 */
export const CAP = 4;

export interface LevelData {
  id: number;
  /** 每个瓶子从底到顶的颜色（1..n），空瓶是 [] */
  tubes: number[][];
  /** 从第几层往下是“看不见”的（-1 = 全部可见）：每瓶只露出最上面一层，其余倒开后才揭开 */
  hidden: boolean;
  /** 求解器找到的步数（星级参考） */
  par: number;
  /** [三星, 二星] 的步数上限 */
  stars: [number, number];
  tutorial?: string;
}

export type Tube = number[];

export function topRun(t: Tube): { color: number; count: number } {
  if (!t.length) return { color: 0, count: 0 };
  const color = t[t.length - 1]!;
  let count = 0;
  for (let i = t.length - 1; i >= 0 && t[i] === color; i--) count++;
  return { color, count };
}

export function canPour(tubes: Tube[], from: number, to: number): boolean {
  if (from === to) return false;
  const a = tubes[from];
  const b = tubes[to];
  if (!a?.length || !b || b.length >= CAP) return false;
  if (!b.length) {
    // 已经是整瓶同色的，倒进空瓶没意义
    return !(a.length === CAP && topRun(a).count === CAP);
  }
  return b[b.length - 1] === a[a.length - 1];
}

/** 倒：返回倒了几层（0 = 不能倒）。会修改 tubes。 */
export function pour(tubes: Tube[], from: number, to: number): number {
  if (!canPour(tubes, from, to)) return 0;
  const { count } = topRun(tubes[from]!);
  const n = Math.min(count, CAP - tubes[to]!.length);
  for (let i = 0; i < n; i++) tubes[to]!.push(tubes[from]!.pop()!);
  return n;
}

export function isSolved(tubes: Tube[]): boolean {
  return tubes.every((t) => !t.length || (t.length === CAP && topRun(t).count === CAP));
}

const keyOf = (tubes: Tube[]) =>
  tubes
    .map((t) => t.join(','))
    .sort()
    .join('|');

const rawKey = (tubes: Tube[]) => tubes.map((t) => t.join(',')).join('|');

/** 是否完全整理好的瓶（不用再动） */
const done = (t: Tube) => t.length === CAP && topRun(t).count === CAP;

/**
 * 深度优先求解，返回一串 [from, to]；无解返回 null。
 * 剪枝：不从已完成的瓶倒；倒进空瓶时只试第一个空瓶；整段同色瓶不倒进空瓶。
 */
export function solve(start: Tube[], limit = 200_000): Array<[number, number]> | null {
  const tubes = start.map((t) => [...t]);
  const seen = new Set<string>();
  const path: Array<[number, number]> = [];
  let budget = limit;
  const dfs = (): boolean => {
    if (isSolved(tubes)) return true;
    if (--budget <= 0) return false;
    const k = keyOf(tubes);
    if (seen.has(k)) return false;
    seen.add(k);
    const moves: Array<[number, number, number]> = [];
    for (let i = 0; i < tubes.length; i++) {
      const a = tubes[i]!;
      if (!a.length || done(a)) continue;
      const run = topRun(a);
      let triedEmpty = false;
      for (let j = 0; j < tubes.length; j++) {
        if (!canPour(tubes, i, j)) continue;
        const b = tubes[j]!;
        if (!b.length) {
          if (triedEmpty || run.count === a.length) continue;
          triedEmpty = true;
        }
        // 优先：倒完能把目标凑满 / 让来源变空
        const fillsUp = b.length && b.length + run.count >= CAP ? 2 : 0;
        const empties = run.count === a.length ? 1 : 0;
        moves.push([i, j, fillsUp + empties - (b.length ? 0 : 1)]);
      }
    }
    moves.sort((x, y) => y[2] - x[2]);
    for (const [i, j] of moves) {
      const n = pour(tubes, i, j);
      path.push([i, j]);
      if (dfs()) return true;
      path.pop();
      for (let x = 0; x < n; x++) tubes[i]!.push(tubes[j]!.pop()!);
    }
    return false;
  };
  return dfs() ? path : null;
}

/**
 * 最少步数（广度优先）。状态太多（超过 limit）时返回 null，调用方退回用 solve() 的步数。
 * 只在关卡生成时用，不进游戏运行路径。
 */
export function shortest(start: Tube[], limit = 400_000): number | null {
  let frontier: Tube[][] = [start.map((t) => [...t])];
  const seen = new Set<string>([keyOf(start)]);
  for (let depth = 0; frontier.length; depth++) {
    const next: Tube[][] = [];
    for (const tubes of frontier) {
      if (isSolved(tubes)) return depth;
      for (let i = 0; i < tubes.length; i++) {
        const a = tubes[i]!;
        if (!a.length || done(a)) continue;
        let triedEmpty = false;
        for (let j = 0; j < tubes.length; j++) {
          if (!canPour(tubes, i, j)) continue;
          if (!tubes[j]!.length) {
            if (triedEmpty || topRun(a).count === a.length) continue;
            triedEmpty = true;
          }
          const copy = tubes.map((t) => [...t]);
          pour(copy, i, j);
          const k = keyOf(copy);
          if (seen.has(k)) continue;
          if (seen.size >= limit) return null;
          seen.add(k);
          next.push(copy);
        }
      }
    }
    frontier = next;
  }
  return null;
}

export interface Move {
  from: number;
  to: number;
  count: number;
}

export class Board {
  tubes: Tube[];
  /** 每瓶已揭开的层数（从底往上第几层以上是可见的） */
  revealedFrom: number[];
  history: Move[] = [];
  private plan: Array<[number, number]> = [];
  private planKey = '';
  moves = 0;
  extraTubes = 0;

  constructor(readonly level: LevelData) {
    this.tubes = level.tubes.map((t) => [...t]);
    this.revealedFrom = this.tubes.map((t) => (level.hidden ? Math.max(0, t.length - 1) : 0));
  }

  /** 第 i 瓶第 k 层（从底数）是否可见 */
  visible(i: number, k: number) {
    return k >= this.revealedFrom[i]!;
  }

  canPour(from: number, to: number) {
    return canPour(this.tubes, from, to);
  }

  pour(from: number, to: number): Move | null {
    const count = pour(this.tubes, from, to);
    if (!count) return null;
    const m = { from, to, count };
    this.history.push(m);
    this.moves++;
    // 来源瓶露出新的顶层
    const t = this.tubes[from]!;
    if (t.length) this.revealedFrom[from] = Math.min(this.revealedFrom[from]!, t.length - 1);
    return m;
  }

  /** 撤销一步（免费）。不会把已揭开的层重新藏起来。 */
  undo(): Move | null {
    const m = this.history.pop();
    if (!m) return null;
    for (let i = 0; i < m.count; i++) this.tubes[m.from]!.push(this.tubes[m.to]!.pop()!);
    this.moves++;
    return m;
  }

  get solved() {
    return isSolved(this.tubes);
  }

  /** 还有没有可走的步（不算把整瓶倒进空瓶） */
  get stuck() {
    for (let i = 0; i < this.tubes.length; i++)
      for (let j = 0; j < this.tubes.length; j++) if (canPour(this.tubes, i, j)) return false;
    return true;
  }

  /** Sun 道具“+1 空瓶” */
  addTube() {
    this.tubes.push([]);
    this.revealedFrom.push(0);
    this.extraTubes++;
  }

  /** Sun 道具“提示”：从当前局面求解，返回第一步；当前局面无解时返回 null（应先撤销）。 */
  hint(): [number, number] | null {
    // 沿用上次算好的路线（每次重算可能来回绕圈）；玩家走了别的步就重算
    const now = rawKey(this.tubes);
    if (this.planKey !== now || !this.plan.length) {
      this.plan = solve(this.tubes) ?? [];
      this.planKey = now;
    }
    const step = this.plan[0];
    if (!step) return null;
    const next = this.tubes.map((t) => [...t]);
    pour(next, step[0], step[1]);
    this.plan = this.plan.slice(1);
    this.planKey = rawKey(next);
    return step;
  }

  stars(): number {
    if (!this.solved) return 0;
    const [three, two] = this.level.stars;
    return this.moves <= three ? 3 : this.moves <= two ? 2 : 1;
  }

  score(): number {
    return this.solved
      ? this.stars() * 1000 + Math.max(0, this.level.stars[1] - this.moves) * 20
      : 0;
  }
}
