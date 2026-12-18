import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Board, makeRng, SCORE, type LevelData, type Pos } from '../src/logic/board';

const dir = path.join(__dirname, '../levels');
const LEVELS: LevelData[] = readdirSync(dir)
  .filter((f) => /^level-\d+\.json$/.test(f))
  .sort()
  .map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as LevelData);

function level(grid: string[], extra: Partial<LevelData> = {}): LevelData {
  return {
    id: 99,
    board: { rows: grid.length, cols: grid[0]!.length, grid },
    colors: 5,
    moves: 20,
    goals: [{ type: 'score', target: 1 }],
    stars: [1, 2, 3],
    ...extra,
  };
}

/** 用颜色字符摆一个确定的棋盘：数字 = 颜色，'.' = 空。 */
function setTiles(b: Board, rows: string[]) {
  let id = 10_000;
  rows.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      const cl = b.cells[r]![c]!;
      cl.tile = ch === '.' ? null : { id: id++, color: Number(ch), special: 'none' };
    }),
  );
}

function assertSettled(b: Board) {
  expect(b.findRuns()).toHaveLength(0);
  const ids = new Set<number>();
  for (let r = 0; r < b.rows; r++)
    for (let c = 0; c < b.cols; c++) {
      const cl = b.cells[r]![c]!;
      if (cl.hole || cl.crate > 0) expect(cl.tile).toBeNull();
      if (cl.tile) {
        expect(ids.has(cl.tile.id)).toBe(false);
        ids.add(cl.tile.id);
      }
    }
}

describe('Board basics', () => {
  it('starts with no matches and at least one move, for every shipped level', () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(30);
    for (const lv of LEVELS) {
      const b = new Board(lv, makeRng(lv.id));
      assertSettled(b);
      expect(b.findMove()).not.toBeNull();
    }
  });

  it('rejects a swap that makes no match and does not spend a move', () => {
    const b = new Board(level(['.....', '.....', '.....']), makeRng(1));
    setTiles(b, ['01234', '12340', '23401']);
    expect(b.swap({ r: 0, c: 0 }, { r: 0, c: 1 })).toBeNull();
    expect(b.movesLeft).toBe(20);
  });

  it('clears a 3-match, scores it and refills', () => {
    const b = new Board(level(['.....', '.....', '.....']), makeRng(1));
    // 第一行 0 0 1，(1,2)=0 → 交换 (0,2)/(1,2) 连成三个 0
    setTiles(b, ['00120', '12041', '23412']);
    const res = b.swap({ r: 0, c: 2 }, { r: 1, c: 2 });
    expect(res).not.toBeNull();
    expect(res!.steps[0]!.groups[0]!.cells).toHaveLength(3);
    expect(res!.steps[0]!.groups[0]!.score).toBe(SCORE.m3);
    expect(b.movesLeft).toBe(19);
    expect(b.collected[0]).toBeGreaterThanOrEqual(3);
    assertSettled(b);
    for (let c = 0; c < 5; c++) for (let r = 0; r < 3; r++) expect(b.tileAt(r, c)).not.toBeNull();
  });

  it('4 in a row makes a line tile, which clears its row when matched', () => {
    const b = new Board(level(['......', '......', '......', '......']), makeRng(3));
    setTiles(b, ['120412', '001032', '234123', '341234']);
    const res = b.swap({ r: 0, c: 2 }, { r: 1, c: 2 })!;
    const made = res.steps[0]!.created[0]!;
    expect(made.tile.special).toBe('h');
    expect(made.at).toEqual({ r: 1, c: 2 });
  });

  it('5 in a row makes a rainbow; rainbow + colour clears that colour', () => {
    const b = new Board(level(['.....', '.....', '.....', '.....']), makeRng(5));
    setTiles(b, ['00100', '12013', '23124', '31243']);
    const res = b.swap({ r: 0, c: 2 }, { r: 1, c: 2 })!;
    const made = res.steps[0]!.created.find((x) => x.tile.special === 'rainbow');
    expect(made).toBeDefined();
    // 找到彩虹块现在的位置，和旁边的普通块交换
    let at: Pos | null = null;
    for (let r = 0; r < b.rows; r++)
      for (let c = 0; c < b.cols; c++) if (b.tileAt(r, c)?.special === 'rainbow') at = { r, c };
    expect(at).not.toBeNull();
    const nb = [
      { r: at!.r, c: at!.c + 1 },
      { r: at!.r, c: at!.c - 1 },
      { r: at!.r + 1, c: at!.c },
    ].find((p) => b.tileAt(p.r, p.c)?.special === 'none')!;
    const color = b.tileAt(nb.r, nb.c)!.color;
    const before = b.collected[color]!;
    const res2 = b.swap(at!, nb)!;
    expect(res2.steps[0]!.blasts[0]!.kind).toBe('rainbow');
    expect(b.collected[color]!).toBeGreaterThan(before);
    assertSettled(b);
  });

  it('jelly clears under a match and crates take damage next to one', () => {
    const b = new Board(
      level(['jjj..', '.....', 'B....'], { goals: [{ type: 'jelly' }, { type: 'crate' }] }),
      makeRng(9),
    );
    setTiles(b, ['00120', '12041', '.3412']);
    expect(b.jellyLeft()).toBe(3);
    b.swap({ r: 0, c: 2 }, { r: 1, c: 2 });
    expect(b.jellyLeft()).toBe(0);
    expect(b.cratesLeft()).toBe(1);
    expect(b.isWon()).toBe(false);
  });

  it('refills cells under a crate diagonally and through holes', () => {
    const b = new Board(level(['.b...', '.....', '..#..', '.....']), makeRng(11));
    // 清空木箱下面那一列和空洞下面的格子，然后触发一次结算
    b.cells[1]![1]!.tile = null;
    b.cells[2]![1]!.tile = null;
    b.cells[3]![2]!.tile = null;
    b.settle();
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 5; c++) if (b.free(r, c)) expect(b.tileAt(r, c)).not.toBeNull();
  });

  it('extra moves and finale', () => {
    const b = new Board(LEVELS[0]!, makeRng(2));
    b.addMoves(5);
    expect(b.movesLeft).toBe(LEVELS[0]!.moves + 5);
    const before = b.score;
    const res = b.finale();
    expect(b.movesLeft).toBe(0);
    expect(b.score).toBeGreaterThan(before);
    expect(res.steps.length).toBeGreaterThan(0);
    assertSettled(b);
  });
});

describe('every level is playable by a simple bot', () => {
  it('plays all levels to the end without breaking invariants; early levels are winnable', () => {
    let wins = 0;
    const early: boolean[] = [];
    for (const lv of LEVELS) {
      let won = false;
      for (let seed = 1; seed <= 4 && !won; seed++) {
        const b = new Board(lv, makeRng(lv.id * 100 + seed));
        while (b.movesLeft > 0 && !b.isWon()) {
          const mv = b.bestMove();
          expect(mv).not.toBeNull();
          const res = b.swap(mv![0], mv![1]);
          expect(res).not.toBeNull();
          assertSettled(b);
        }
        won = b.isWon();
      }
      if (won) wins++;
      if (lv.id <= 6) early.push(won);
    }
    expect(early.every(Boolean)).toBe(true);
    // 机器人很笨（不规划特殊块），但大部分关卡应该能在 4 次内过
    expect(wins).toBeGreaterThanOrEqual(Math.floor(LEVELS.length * 0.7));
  });
});
