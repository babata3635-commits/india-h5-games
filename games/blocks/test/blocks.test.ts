import { describe, expect, it } from 'vitest';
import { Game, SHAPES, SHAPE_BY_ID, SIZE, shapeSize } from '../src/logic/blocks';

const fill = (g: Game, rows: string[]) =>
  rows.forEach((row, r) => [...row].forEach((ch, c) => (g.grid[r]![c] = ch === '#' ? 1 : 0)));

describe('shapes', () => {
  it('have unique ids, start at the origin and fit the board', () => {
    expect(new Set(SHAPES.map((s) => s.id)).size).toBe(SHAPES.length);
    for (const s of SHAPES) {
      const { w, h } = shapeSize(s);
      expect(w).toBeLessThanOrEqual(5);
      expect(h).toBeLessThanOrEqual(5);
      expect(Math.min(...s.cells.map((p) => p[0]))).toBe(0);
      expect(Math.min(...s.cells.map((p) => p[1]))).toBe(0);
    }
  });
});

describe('Game', () => {
  it('deals three pieces', () => {
    const g = new Game(1);
    expect(g.tray.filter(Boolean)).toHaveLength(3);
  });

  it('refuses overlapping or out-of-bounds placement', () => {
    const g = new Game(1);
    g.tray[0] = { shape: SHAPE_BY_ID.i3h!, color: 1 };
    expect(g.place(0, 0, 6)).toBeNull();
    expect(g.place(0, 0, 0)).not.toBeNull();
    g.tray[1] = { shape: SHAPE_BY_ID.dot!, color: 2 };
    expect(g.place(1, 0, 1)).toBeNull();
  });

  it('clears full rows and columns at once and scores combos', () => {
    const g = new Game(2);
    fill(g, [
      '#######.',
      '.......#',
      '.......#',
      '.......#',
      '.......#',
      '.......#',
      '.......#',
      '........',
    ]);
    g.tray[0] = { shape: SHAPE_BY_ID.dot!, color: 3 };
    g.grid[7]![7] = 1;
    const r = g.place(0, 0, 7)!;
    expect(r.rows).toEqual([0]);
    expect(r.cols).toEqual([7]);
    expect(r.cleared).toHaveLength(15);
    expect(r.perfect).toBe(true);
    expect(g.filled).toBe(0);
    expect(r.gained).toBe(1 + 4 * 10 * 1 + 300);
  });

  it('deals a new batch after all three are placed', () => {
    const g = new Game(3);
    for (let i = 0; i < 3; i++) g.tray[i] = { shape: SHAPE_BY_ID.dot!, color: 1 };
    g.place(0, 0, 0);
    g.place(1, 0, 2);
    expect(g.tray.filter(Boolean)).toHaveLength(1);
    g.place(2, 0, 4);
    expect(g.tray.filter(Boolean)).toHaveLength(3);
  });

  it('detects game over and revive frees the centre', () => {
    const g = new Game(4);
    fill(
      g,
      Array.from({ length: SIZE }, (_, r) => (r % 2 ? '#.#.#.#.' : '.#.#.#.#')),
    );
    g.tray = [{ shape: SHAPE_BY_ID.o2!, color: 1 }, null, null];
    expect(g.over).toBe(true);
    const cleared = g.revive();
    expect(cleared.length).toBe(8);
    expect(g.over).toBe(false);
  });

  it('reroll keeps the number of pieces left and always leaves a playable one', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const g = new Game(seed);
      // 只剩零散单格的棋盘：大多数块放不下
      fill(
        g,
        Array.from({ length: SIZE }, (_, r) => (r % 2 ? '#.#.#.#.' : '.#.#.#.#')),
      );
      g.tray = [{ shape: SHAPE_BY_ID.o3!, color: 1 }, null, null];
      g.reroll();
      expect(g.tray.filter(Boolean)).toHaveLength(1);
      expect(g.over).toBe(false);
    }
  });

  it('previews the lines a placement would clear without changing the board', () => {
    const g = new Game(6);
    fill(g, [
      '######..',
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
    ]);
    expect(g.previewClears(SHAPE_BY_ID.i2h!, 0, 6)).toEqual({ rows: [0], cols: [] });
    expect(g.previewClears(SHAPE_BY_ID.i2h!, 1, 0)).toEqual({ rows: [], cols: [] });
    expect(g.previewClears(SHAPE_BY_ID.i2h!, 0, 5)).toBeNull();
    expect(g.filled).toBe(6);
  });

  it('a simple bot can play long games and always gets a fitting piece when space exists', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const g = new Game(seed);
      let moves = 0;
      while (!g.over && moves < 400) {
        // 机器人：第一块能放的，放在第一个能放的位置
        const slot = g.tray.findIndex((p) => p && g.fits(p.shape));
        const p = g.tray[slot]!;
        outer: for (let r = 0; r < SIZE; r++)
          for (let c = 0; c < SIZE; c++)
            if (g.canPlace(p.shape, r, c)) {
              g.place(slot, r, c);
              break outer;
            }
        moves++;
      }
      expect(moves).toBeGreaterThan(10);
    }
  });
});
