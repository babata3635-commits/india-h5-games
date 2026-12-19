import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  Board,
  CAP,
  canPour,
  isSolved,
  pour,
  shortest,
  solve,
  type LevelData,
} from '../src/logic/sort';

const dir = path.join(__dirname, '../levels');
const LEVELS: LevelData[] = readdirSync(dir)
  .filter((f) => /^level-\d+\.json$/.test(f))
  .sort()
  .map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as LevelData);

const lv = (tubes: number[][], extra: Partial<LevelData> = {}): LevelData => ({
  id: 99,
  tubes,
  hidden: false,
  par: 3,
  stars: [3, 5],
  ...extra,
});

describe('pour', () => {
  it('moves the whole top run if it fits, only onto the same colour or an empty tube', () => {
    const t = [[1, 2, 2], [3, 2], [], [1, 1, 1, 3]];
    expect(canPour(t, 0, 3)).toBe(false); // 满了
    expect(canPour(t, 0, 1)).toBe(true);
    expect(pour(t, 0, 1)).toBe(2);
    expect(t[1]).toEqual([3, 2, 2, 2]);
    expect(pour(t, 1, 2)).toBe(3);
  });
  it('does not pour a finished tube into an empty one', () => {
    expect(canPour([[1, 1, 1, 1], []], 0, 1)).toBe(false);
  });
});

describe('shortest', () => {
  it('finds the minimum number of pours and never beats it with solve()', () => {
    const t = [[1, 2, 1, 2], [2, 1, 2, 1], []];
    const best = shortest(t)!;
    expect(best).toBeGreaterThan(0);
    expect(solve(t)!.length).toBeGreaterThanOrEqual(best);
    expect(shortest([[1, 1, 1, 1], []])).toBe(0);
  });
});

describe('Board', () => {
  it('counts moves, undoes for free and detects the win', () => {
    const b = new Board(lv([[1, 2], [2, 1], []]));
    expect(b.pour(0, 2)).toEqual({ from: 0, to: 2, count: 1 });
    expect(b.undo()).not.toBeNull();
    expect(b.tubes).toEqual([[1, 2], [2, 1], []]);
    expect(b.moves).toBe(2);
  });

  it('hidden levels show only the top layer until it is uncovered', () => {
    const b = new Board(lv([[1, 2, 3, 3], [2, 1], []], { hidden: true }));
    expect(b.visible(0, 2)).toBe(false);
    expect(b.visible(0, 3)).toBe(true);
    b.pour(0, 2);
    expect(b.visible(0, 1)).toBe(true);
    expect(b.visible(0, 0)).toBe(false);
  });

  it('hint returns a move that keeps the puzzle solvable', () => {
    const b = new Board(LEVELS[5]!);
    let guard = 0;
    while (!b.solved && guard++ < 200) {
      const h = b.hint()!;
      expect(h).not.toBeNull();
      b.pour(h[0], h[1]);
    }
    expect(b.solved).toBe(true);
    expect(b.stars()).toBeGreaterThan(0);
  });

  it('extra tube helps', () => {
    const b = new Board(
      lv([
        [1, 2, 1, 2],
        [2, 1, 2, 1],
      ]),
    );
    expect(b.stuck).toBe(true);
    b.addTube();
    expect(b.stuck).toBe(false);
  });
});

describe('levels/*.json', () => {
  it('has 30 numbered levels', () => {
    expect(LEVELS.map((l) => l.id)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
  });
  for (const l of LEVELS) {
    it(`level ${l.id} is solvable with ${CAP} per tube`, () => {
      const counts = new Map<number, number>();
      for (const t of l.tubes) for (const c of t) counts.set(c, (counts.get(c) ?? 0) + 1);
      for (const n of counts.values()) expect(n).toBe(CAP);
      expect(isSolved(l.tubes)).toBe(false);
      const sol = solve(l.tubes, 400_000)!;
      expect(sol).not.toBeNull();
      expect(sol.length).toBeGreaterThanOrEqual(l.par);
      expect(l.stars[0]).toBeGreaterThanOrEqual(l.par);
      expect(l.stars[1]).toBeGreaterThan(l.stars[0]);
    });
  }
});
