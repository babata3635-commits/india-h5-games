import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  E,
  Grid,
  N,
  S,
  W,
  describe as shape,
  litFrom,
  parseRows,
  rotate,
  type LevelData,
} from '../src/logic/grid';
import { generate } from '../src/logic/generate';

const dir = path.join(__dirname, '../levels');
const LEVELS: LevelData[] = readdirSync(dir)
  .filter((f) => /^level-\d+\.json$/.test(f))
  .sort()
  .map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as LevelData);

/** 照着生成解一组组转到位（不出错的玩家）。 */
function solve(g: Grid) {
  for (const grp of g.groups) {
    const n = g.need(grp);
    const p = grp.cells[0]!;
    for (let i = 0; i < n; i++) g.tap(p.r, p.c);
  }
}

describe('rotate / describe', () => {
  it('turns clockwise and wraps around', () => {
    expect(rotate(N)).toBe(E);
    expect(rotate(W)).toBe(N);
    expect(rotate(N | E, 2)).toBe(S | W);
    expect(rotate(N | S, 4)).toBe(N | S);
  });
  it('recognises every piece', () => {
    expect(shape(N)?.kind).toBe('end');
    expect(shape(E | W)).toEqual({ kind: 'straight', rot: 1 });
    expect(shape(S | W)).toEqual({ kind: 'corner', rot: 2 });
    expect(shape(N | E | S)?.kind).toBe('tee');
    expect(shape(15)?.kind).toBe('cross');
    expect(shape(0)).toBeNull();
  });
});

describe('litFrom', () => {
  it('only follows edges that are open on both sides', () => {
    const grid = parseRows(['2a8', '004']);
    expect([...litFrom(grid, { r: 0, c: 0 }).keys()]).toHaveLength(3);
    grid[0]![2] = S; // 不再朝西开口
    expect(litFrom(grid, { r: 0, c: 0 }).size).toBe(2);
  });
});

describe('Grid', () => {
  const lv: LevelData = {
    id: 99,
    rows: 2,
    cols: 2,
    start: ['36', '81'],
    solution: ['6c', '11'],
    source: [0, 0],
    locked: [[1, 1]],
    links: [],
    taps: 10,
    par: 3,
    stars: [3, 5],
  };

  it('taps rotate, cost a tap and refuse locked or empty cells', () => {
    const g = new Grid(lv);
    expect(g.tap(1, 1)).toEqual({ ok: false, reason: 'locked' });
    const r = g.tap(0, 0);
    expect(r.ok).toBe(true);
    expect(g.cells[0]![0]).toBe(rotate(N | E));
    expect(g.tapsLeft).toBe(9);
  });

  it('solves, scores and gives stars by taps used', () => {
    const g = new Grid(lv);
    solve(g);
    expect(g.solved).toBe(true);
    expect(g.used).toBe(g.level.par);
    expect(g.stars()).toBe(3);
    expect(g.tap(0, 0)).toEqual({ ok: false, reason: 'done' });
  });

  it('fails when taps run out', () => {
    const g = new Grid({ ...lv, taps: 1 });
    const r = g.tap(1, 0);
    expect(r.ok && r.failed).toBe(true);
    g.addTaps(5);
    expect(g.failed).toBe(false);
  });

  it('hint fixes one group for free and pins it', () => {
    const g = new Grid(lv);
    const before = g.remainingPar();
    const h = g.hint()!;
    expect(h.turns).toBeGreaterThan(0);
    expect(g.remainingPar()).toBe(before - h.turns);
    expect(g.tapsLeft).toBe(10);
    const p = h.cells[0]!;
    expect(g.tap(p.r, p.c)).toEqual({ ok: false, reason: 'locked' });
  });

  it('hints alone can finish the level', () => {
    const g = new Grid(LEVELS[9]!);
    while (g.hint());
    expect(g.solved).toBe(true);
  });
});

describe('generator', () => {
  it('is deterministic', () => {
    const spec = { id: 5, rows: 5, cols: 4, branchy: 0.5, slack: [1, 2] as [number, number] };
    expect(generate(spec)).toEqual(generate(spec));
  });
});

describe('levels/*.json', () => {
  it('has 30 numbered levels', () => {
    expect(LEVELS.map((l) => l.id)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
  });

  for (const lv of LEVELS) {
    it(`level ${lv.id} is a valid, winnable puzzle`, () => {
      const sol = parseRows(lv.solution);
      const start = parseRows(lv.start);
      // 解是一棵覆盖全部格子的树，空格两边一致
      const tiles = lv.solution.join('').replace(/0/g, '').length;
      expect(litFrom(sol, { r: lv.source[0], c: lv.source[1] }).size).toBe(tiles);
      start.forEach((row, r) => row.forEach((m, c) => expect(!!m).toBe(!!sol[r]![c])));
      // 钉死的格子开局就是对的
      for (const [r, c] of lv.locked) expect(start[r]![c]).toBe(sol[r]![c]);
      // 照解走正好 par 步，且步数上限留了余量
      const g = new Grid(lv);
      expect(g.solved).toBe(false);
      expect(g.remainingPar()).toBe(lv.par);
      solve(g);
      expect(g.solved).toBe(true);
      expect(lv.taps).toBeGreaterThan(lv.par);
      expect(lv.stars[0]).toBeGreaterThanOrEqual(lv.par);
      expect(lv.stars[1]).toBeGreaterThanOrEqual(lv.stars[0]);
      expect(lv.taps).toBeGreaterThanOrEqual(lv.stars[1]);
      // 有油灯（叶子）可点亮
      expect(sol.flat().filter((m) => shape(m)?.kind === 'end').length).toBeGreaterThanOrEqual(3);
    });
  }
});
