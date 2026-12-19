import { describe, expect, it } from 'vitest';
import {
  EMPTY,
  ICE,
  Jod,
  MAX_TIER,
  STONE,
  WILD,
  canMove,
  mergeOf,
  slide,
  unitsOf,
  type StageDef,
} from '../src/logic/board';
import { botPlay } from '../src/logic/bot';
import { MAX_STAGE, makeStage, stageSeed, tension } from '../src/logic/stage';

const S = STONE;
const I = ICE;
const W = WILD;
function grid(rows: number[][]) {
  return rows.flat();
}
function stage(over: Partial<StageDef> = {}): StageDef {
  return {
    n: 1,
    size: 4,
    stones: [],
    ice: [],
    start: [],
    spawn: [1],
    wild: 0,
    goals: [{ kind: 'make', tier: 3, count: 1 }],
    moves: 20,
    ...over,
  };
}

describe('slide', () => {
  it('slides tiles to the edge and merges equal neighbours once', () => {
    const c = grid([
      [1, 1, 1, 1],
      [2, 0, 2, 0],
      [0, 0, 0, 3],
      [1, 2, 1, 2],
    ]);
    const r = slide(c, 4, 0);
    expect(c).toEqual(
      grid([
        [2, 2, 0, 0],
        [3, 0, 0, 0],
        [3, 0, 0, 0],
        [1, 2, 1, 2],
      ]),
    );
    expect(r.merges.map((m) => m.tier).sort()).toEqual([2, 2, 3]);
    expect(r.gained).toBe(20 + 20 + 40);
  });
  it('a freshly merged tile does not merge again in the same move', () => {
    const c = grid([
      [2, 1, 1, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    slide(c, 4, 0);
    expect(c.slice(0, 4)).toEqual([2, 2, 0, 0]);
  });
  it('works in all four directions', () => {
    const base = grid([
      [1, 0, 0, 0],
      [1, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 2],
    ]);
    const down = base.slice();
    slide(down, 4, 3);
    expect(down).toEqual(
      grid([
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [2, 0, 0, 2],
      ]),
    );
    const right = base.slice();
    slide(right, 4, 1);
    expect(right).toEqual(
      grid([
        [0, 0, 0, 1],
        [0, 0, 0, 1],
        [0, 0, 0, 0],
        [0, 0, 0, 2],
      ]),
    );
    const up = base.slice();
    slide(up, 4, 2);
    expect(up).toEqual(
      grid([
        [2, 0, 0, 2],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ]),
    );
  });
  it('stones block sliding and merging', () => {
    const c = grid([
      [1, S, 0, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    const r = slide(c, 4, 0);
    expect(c.slice(0, 4)).toEqual([1, S, 1, 0]);
    expect(r.merges).toHaveLength(0);
  });
  it('reports no move when nothing changes', () => {
    const c = grid([
      [1, 2, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    expect(slide(c, 4, 0).moved).toBe(false);
  });
  it('ice blocks tiles until a merge happens next to it', () => {
    const c = grid([
      [I, 1, 1, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    const r = slide(c, 4, 0);
    expect(r.iceBroken).toEqual([0]);
    expect(c.slice(0, 4)).toEqual([EMPTY, 2, 0, 0]);
  });
  it('wild merges with anything and lifts it one tier', () => {
    expect(mergeOf(W, 4)).toBe(5);
    expect(mergeOf(4, W)).toBe(5);
    expect(mergeOf(W, W)).toBe(0);
    expect(mergeOf(MAX_TIER, MAX_TIER)).toBe(0);
    expect(mergeOf(3, 4)).toBe(0);
    const c = grid([
      [5, 0, 0, W],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    slide(c, 4, 0);
    expect(c[0]).toBe(6);
  });
  it('canMove sees a full board with no pairs as stuck', () => {
    expect(
      canMove(
        grid([
          [1, 2, 1, 2],
          [2, 1, 2, 1],
          [1, 2, 1, 2],
          [2, 1, 2, 1],
        ]),
        4,
      ),
    ).toBe(false);
    expect(
      canMove(
        grid([
          [1, 2, 1, 2],
          [2, 1, 2, 1],
          [1, 2, 1, 2],
          [2, 1, 2, 2],
        ]),
        4,
      ),
    ).toBe(true);
  });
});

describe('Jod', () => {
  it('is deterministic for the same seed and moves', () => {
    const run = () => {
      const g = new Jod(makeStage(40), 1234);
      for (let i = 0; i < 60 && g.state === 'play'; i++) g.move((i % 4) as 0);
      return g.cells.join(',') + g.score;
    };
    expect(run()).toBe(run());
  });
  it('spends a move and spawns one tile only when the board changed', () => {
    const g = new Jod(stage({ start: [{ at: 0, tier: 1 }] }), 7);
    expect(g.move(0).moved).toBe(false);
    expect(g.movesLeft).toBe(20);
    const r = g.move(1);
    expect(r.moved).toBe(true);
    expect(r.spawn).not.toBeNull();
    expect(g.movesLeft).toBe(19);
    expect(g.cells.filter((v) => v > 0)).toHaveLength(2);
  });
  it('wins when every goal is met, counting merges not tiles on board', () => {
    const g = new Jod(
      stage({
        start: [
          { at: 0, tier: 2 },
          { at: 1, tier: 2 },
        ],
        goals: [{ kind: 'make', tier: 3, count: 1 }],
      }),
      1,
    );
    g.move(0);
    expect(g.made[3]).toBe(1);
    expect(g.state).toBe('won');
    expect(g.stars()).toBe(3);
    expect(g.finalScore()).toBe(40 + 19 * 20);
  });
  it('needs ice broken too when the stage has an ice goal', () => {
    const g = new Jod(
      stage({
        ice: [15],
        start: [
          { at: 0, tier: 2 },
          { at: 1, tier: 2 },
        ],
        goals: [{ kind: 'make', tier: 3, count: 1 }, { kind: 'ice' }],
      }),
      1,
    );
    g.move(0);
    expect(g.state).toBe('play');
    expect(g.goalProgress({ kind: 'ice' })).toEqual({ have: 0, need: 1 });
  });
  it('runs out of moves, then extra moves or a revive carry on', () => {
    const g = new Jod(
      stage({
        moves: 1,
        start: [{ at: 0, tier: 1 }],
        goals: [{ kind: 'make', tier: 9, count: 1 }],
      }),
      3,
    );
    g.move(1);
    expect(g.state).toBe('out');
    expect(g.move(0).moved).toBe(false);
    expect(g.addMoves(10)).toBe(true);
    expect(g.state).toBe('play');
    expect(g.movesLeft).toBe(10);
  });
  it('revive sweeps the lowest tiers off a stuck board', () => {
    const g = new Jod(stage({ goals: [{ kind: 'make', tier: 9, count: 1 }] }), 3);
    g.cells = grid([
      [1, 2, 1, 2],
      [2, 1, 2, 1],
      [1, 2, 1, 2],
      [2, 1, 2, 3],
    ]);
    g.state = 'stuck';
    const cleared = g.revive();
    expect(cleared.length).toBe(15);
    expect(g.state).toBe('play');
    expect(g.cells[15]).toBe(3);
    expect(g.revives).toBe(1);
  });
  it('endless mode has no move limit and ends only when stuck', () => {
    const g = new Jod(null, 5, 5);
    expect(g.cells.filter((v) => v !== 0)).toHaveLength(2);
    let i = 0;
    while (g.state === 'play' && i < 5000) g.move((i++ % 4) as 0);
    expect(g.state).toBe('stuck');
    expect(g.score).toBeGreaterThan(0);
  });
});

describe('stages', () => {
  it('every stage 1–999 is well formed and reachable in its move budget', () => {
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      expect(makeStage(n)).toEqual(s);
      const used = [...s.stones, ...s.ice, ...s.start.map((t) => t.at)];
      expect(new Set(used).size).toBe(used.length);
      expect(s.goals.length).toBeGreaterThan(0);
      const perMove =
        s.spawn.reduce((a, w, i) => a + w * unitsOf(i + 1), 0) / s.spawn.reduce((a, w) => a + w, 0);
      for (const g of s.goals) {
        if (g.kind !== 'make') continue;
        expect(g.tier).toBeGreaterThanOrEqual(2);
        expect(g.tier).toBeLessThan(MAX_TIER);
        expect(g.count).toBeGreaterThan(0);
        expect(s.moves * perMove + 4).toBeGreaterThan(g.count * unitsOf(g.tier));
      }
      expect(s.ice.length > 0).toBe(s.goals.some((g) => g.kind === 'ice'));
    }
  });
  it('starts gently and tightens inside each block of ten', () => {
    expect(makeStage(1).goals).toEqual([{ kind: 'make', tier: 4, count: 1 }]);
    expect(makeStage(1).stones).toHaveLength(0);
    expect(tension(3)).toBe(0);
    expect(tension(50)).toBeGreaterThan(tension(45));
    expect(tension(51)).toBeLessThan(tension(50));
    expect(tension(990)).toBeGreaterThan(tension(10));
  });
  it('retries use a different but repeatable spawn seed', () => {
    expect(stageSeed(12, 1)).toBe(stageSeed(12, 1));
    expect(stageSeed(12, 1)).not.toBe(stageSeed(12, 2));
  });
  it('a careless bot clears sampled stages within a few tries', () => {
    for (let n = 1; n <= MAX_STAGE; n += 23) {
      let won = false;
      for (let a = 1; a <= 15 && !won; a++) won = botPlay(n, a).state === 'won';
      expect(won, `stage ${n}`).toBe(true);
    }
  });
});
