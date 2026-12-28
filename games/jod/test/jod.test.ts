import { describe, expect, it } from 'vitest';
import { makeRng } from '../../_kit/src/td';
import {
  ANT,
  BOMB,
  BOSS,
  CHILLI,
  CHILLI_FUSE,
  CLOCK,
  EMPTY,
  HELD_GLUE,
  HELD_WEB,
  HONEY,
  ICE,
  Jod,
  MAX_TIER,
  MOB,
  PIT,
  STAR,
  STONE,
  WILD,
  bossDamage,
  canMove,
  mergeOf,
  mobDamage,
  pitLeft,
  slide,
  type BossActKind,
  type BossDef,
  type Dir,
  type StageDef,
} from '../src/logic/board';
import {
  BOT_COOLDOWN,
  botItems,
  botMove,
  botPar,
  botPlay,
  botTurn,
  newCooldowns,
} from '../src/logic/bot';
import { PAR, PAR_Q, PAR_TRIES } from '../src/logic/par';
import {
  CH2_FROM,
  MAX_STAGE,
  MOB_FROM,
  bossAt,
  chapterOf,
  dropsAt,
  introAt,
  makeStage,
  passRate,
  stageSeed,
  tension,
  tune,
} from '../src/logic/stage';

const S = STONE;
const I = ICE;
const W = WILD;
const LEFT: Dir = 0;
const UP: Dir = 2;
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
    goals: [{ kind: 'make', tier: 9, count: 1 }],
    moves: 20,
    ...over,
  };
}
function bossDef(over: Partial<BossDef> = {}): BossDef {
  return {
    type: 'billi',
    at: 1,
    w: 2,
    hp: 99,
    script: ['eat'],
    every: [3],
    power: [2],
    phases: [],
    summon: [],
    evolved: false,
    ...over,
  };
}
/** 5×5，Boss 占 1、2、6、7 四格。 */
function bossStage(boss: Partial<BossDef>, over: Partial<StageDef> = {}): StageDef {
  return stage({ size: 5, goals: [{ kind: 'boss' }], boss: bossDef(boss), ...over });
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
    const r = g.move(0);
    // 过关那一步不再长新甜点、小怪也不再行动
    expect(r.spawn).toBeNull();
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

describe('slide with traps, held tiles and items', () => {
  it('pickups merge with sweets in either direction but never with each other', () => {
    expect(mergeOf(STAR, 4)).toBe(5);
    expect(mergeOf(4, STAR)).toBe(5);
    expect(mergeOf(STAR, MAX_TIER)).toBe(0);
    expect(mergeOf(CLOCK, 4)).toBe(4);
    expect(mergeOf(4, BOMB)).toBe(4);
    expect(mergeOf(CLOCK, BOMB)).toBe(0);
    expect(mergeOf(STAR, STAR)).toBe(0);
    expect(mergeOf(W, STAR)).toBe(0);
    expect(mergeOf(ANT, 1)).toBe(0);
    expect(mergeOf(CHILLI, 1)).toBe(0);
    const c = [3, 0, 0, STAR, CLOCK, 0, 2, 0, CLOCK, BOMB, 0, 0, 0, 0, 0, 0];
    const r = slide(c, 4, LEFT);
    expect(c.slice(0, 12)).toEqual([4, 0, 0, 0, 2, 0, 0, 0, CLOCK, BOMB, 0, 0]);
    // 星星算一次合成，闹钟不算
    expect(r.merges).toEqual([{ at: 0, tier: 4 }]);
    expect(r.pickups).toEqual([
      { at: 0, kind: 'star', tier: 4 },
      { at: 4, kind: 'clock', tier: 2 },
    ]);
  });
  it('mobs and bosses are walls; ants and chillies slide but never merge', () => {
    const c = grid([
      [1, MOB, 0, 1],
      [0, ANT, 1, 1],
      [0, BOSS, 0, 2],
      [0, CHILLI, CHILLI, 0],
    ]);
    const r = slide(c, 4, LEFT);
    expect(c).toEqual(
      grid([
        [1, MOB, 1, 0],
        [ANT, 2, 0, 0],
        [0, BOSS, 2, 0],
        [CHILLI, CHILLI, 0, 0],
      ]),
    );
    expect(r.merges).toEqual([{ at: 5, tier: 2 }]);
  });
  it('a held sweet does not move and blocks, but can be merged into', () => {
    const held = new Array(16).fill(0);
    held[2] = HELD_WEB;
    held[5] = HELD_GLUE;
    const c = grid([
      [0, 0, 2, 1],
      [0, 1, 0, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    const r = slide(c, 4, LEFT, { held });
    expect(c.slice(0, 8)).toEqual([0, 0, 2, 1, 0, 2, 0, 0]);
    expect(r.merges).toEqual([{ at: 5, tier: 2 }]);
    expect(canMove([0, 0, 2, 1], 2, { held: [0, 0, 1, 1] })).toBe(false);
  });
  it('honey stops whatever slides into it, and lets it go next move', () => {
    const floor = new Array(16).fill(0);
    floor[1] = HONEY;
    const c = [1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const r = slide(c, 4, LEFT, { floor });
    expect(c.slice(0, 4)).toEqual([1, 1, 0, 0]);
    expect(r.honey).toEqual([1]);
    expect(r.merges).toHaveLength(0);
    const r2 = slide(c, 4, LEFT, { floor });
    expect(c.slice(0, 4)).toEqual([2, 0, 0, 0]);
    expect(r2.honey).toHaveLength(0);
  });
  it('a sweet that comes to rest on a pit drops one tier; a merge on it does not', () => {
    const floor = new Array(16).fill(0);
    floor[0] = PIT + 2;
    floor[4] = PIT;
    floor[8] = PIT;
    const c = grid([
      [0, 0, 0, 3],
      [2, 0, 0, 2],
      [0, 0, 1, 0],
      [0, 0, 0, 0],
    ]);
    const r = slide(c, 4, LEFT, { floor });
    expect(c.slice(0, 9)).toEqual([2, 0, 0, 0, 3, 0, 0, 0, 0]);
    expect(r.pits).toEqual([
      { at: 0, tier: 2 },
      { at: 8, tier: 0 },
    ]);
    expect(floor[0]).toBe(PIT + 2); // slide 不改地板
    expect(pitLeft(PIT + 2)).toBe(3);
    expect(pitLeft(HONEY)).toBe(0);
  });
});

describe('mobs', () => {
  // 小怪在 5（第 1 行第 1 列）；上面 1、下面 9 各一块甜点；角上 15 那块负责“动一下”
  const around = (type: 'chuha' | 'kawwa', seed = 1) => {
    const g = new Jod(
      stage({
        mobs: [{ type, at: 5 }],
        start: [
          { at: 1, tier: 5 },
          { at: 9, tier: 2 },
          { at: 15, tier: 1 },
        ],
      }),
      seed,
    );
    return g;
  };
  it('a merge next to a mob hurts it by 1 + tier/4; at 0 hp it leaves and counts', () => {
    expect(mobDamage(2)).toBe(1);
    expect(mobDamage(4)).toBe(2);
    expect(mobDamage(8)).toBe(3);
    const g = new Jod(
      stage({
        mobs: [{ type: 'chuha', at: 1, hp: 3 }],
        goals: [{ kind: 'mobs', count: 1 }],
        start: [
          { at: 4, tier: 3 },
          { at: 8, tier: 3 },
          { at: 12, tier: 1 },
        ],
      }),
      1,
    );
    expect(g.cells[1]).toBe(MOB);
    const id = g.mobs[0]!.id;
    const r = g.move(UP); // 3+3 → 4 级，落在 0，挨着老鼠
    expect(r.merges).toEqual([{ at: 0, tier: 4 }]);
    expect(r.mobHits).toEqual([{ id, at: 1, dmg: 2, hp: 1 }]);
    expect(g.mobs[0]!.hp).toBe(1);
    expect(g.goalProgress({ kind: 'mobs', count: 1 })).toEqual({ have: 0, need: 1 });
    g.mobs[0]!.hp = 1;
    g.cells = [3, MOB, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const r2 = g.move(UP);
    expect(r2.mobDeaths).toEqual([{ id, type: 'chuha', at: 1, drop: 0 }]);
    expect(g.mobs).toHaveLength(0);
    expect(g.cells[1]).toBe(EMPTY);
    expect(g.kills).toBe(1);
    expect(g.state).toBe('won');
  });
  it('chuha eats the lowest sweet next to it every 3 moves', () => {
    const g = around('chuha');
    const m = g.mobs[0]!;
    expect(m.timer).toBe(3);
    const r1 = g.move(UP);
    expect(m.timer).toBe(2);
    expect(r1.mobActs).toHaveLength(0);
    m.timer = 1;
    g.cells = [0, 5, 0, 0, 0, MOB, 0, 0, 0, 2, 0, 0, 0, 0, 0, 1];
    const r = g.move(UP);
    expect(r.mobActs).toEqual([
      { id: m.id, type: 'chuha', kind: 'eat', at: 5, target: 9, tier: 2 },
    ]);
    expect(g.cells[1]).toBe(5);
    expect(m.timer).toBe(3);
  });
  it('chuha with nothing to eat scurries one cell', () => {
    const g = new Jod(stage({ mobs: [{ type: 'chuha', at: 5 }], start: [{ at: 15, tier: 1 }] }), 2);
    const m = g.mobs[0]!;
    m.timer = 1;
    const r = g.move(UP);
    expect(r.mobMoves).toHaveLength(1);
    expect(r.mobMoves[0]).toMatchObject({ id: m.id, from: 5 });
    expect([1, 4, 6, 9]).toContain(m.at);
    expect(g.cells[m.at]).toBe(MOB);
    expect(g.cells[5] === MOB).toBe(false);
  });
  it('makkhi flies to another empty cell after every move', () => {
    const g = new Jod(
      stage({ mobs: [{ type: 'makkhi', at: 5 }], start: [{ at: 15, tier: 1 }] }),
      3,
    );
    const m = g.mobs[0]!;
    for (let i = 0; i < 6; i++) {
      const from = m.at;
      const r = g.move((i % 4) as Dir);
      if (!r.moved) continue;
      expect(r.mobMoves).toEqual([{ id: m.id, type: 'makkhi', from, to: m.at }]);
      expect(m.at).not.toBe(from);
      expect(g.cells[m.at]).toBe(MOB);
      expect(g.cells.filter((v) => v === MOB)).toHaveLength(1);
      expect(m.timer).toBe(1);
    }
  });
  it('chipkali glues the sweets next to it until it is beaten', () => {
    const g = new Jod(
      stage({
        mobs: [{ type: 'chipkali', at: 5, hp: 2 }],
        start: [
          { at: 1, tier: 1 },
          { at: 3, tier: 1 },
        ],
      }),
      1,
    );
    expect(g.held[1]! & HELD_GLUE).toBeTruthy();
    expect(g.held[3]).toBe(0);
    // 往左滑：粘住的那块不动，右边那块并进它，合成挨着壁虎
    const r = g.move(LEFT);
    expect(g.cells[1]).toBe(2);
    expect(g.cells[0] === 2).toBe(false);
    expect(r.mobHits).toMatchObject([{ at: 5, dmg: 1, hp: 1 }]);
    expect(g.held[1]! & HELD_GLUE).toBeTruthy();
    g.cells = [0, 2, 0, 2, 0, MOB, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const r2 = g.move(LEFT);
    expect(r2.mobDeaths).toHaveLength(1);
    expect(g.cells[1]).toBe(3);
    expect(g.held[1]).toBe(0);
  });
  it('kawwa pecks the highest sweet next to it down a tier every 4 moves', () => {
    const g = around('kawwa');
    const m = g.mobs[0]!;
    expect(m.timer).toBe(4);
    m.timer = 1;
    const r = g.move(UP);
    expect(r.mobActs).toEqual([
      { id: m.id, type: 'kawwa', kind: 'lower', at: 5, target: 1, tier: 4 },
    ]);
    expect(g.cells[1]).toBe(4);
    expect(m.timer).toBe(4);
  });
  it('kawwa with nothing to peck flies next to the best sweet on the board', () => {
    const g = new Jod(stage({ mobs: [{ type: 'kawwa', at: 5 }], start: [{ at: 15, tier: 3 }] }), 4);
    const m = g.mobs[0]!;
    m.timer = 1;
    const r = g.move(UP); // 3 级那块滑到 3
    expect(r.mobMoves).toHaveLength(1);
    expect([2, 7]).toContain(m.at);
    expect(g.cells[m.at]).toBe(MOB);
  });
  it('cheenti slides with the board, never merges, and is hurt by merges next to it', () => {
    const g = new Jod(
      stage({
        mobs: [{ type: 'cheenti', at: 3, hp: 2 }],
        start: [
          { at: 5, tier: 1 },
          { at: 7, tier: 1 },
        ],
      }),
      1,
    );
    const m = g.mobs[0]!;
    expect(g.cells[3]).toBe(ANT);
    const r = g.move(LEFT);
    expect(m.at).toBe(0);
    expect(g.cells[0]).toBe(ANT);
    expect(r.slides).toContainEqual({ from: 3, to: 0, tier: ANT, merged: false, id: m.id });
    // 同一步里 1+1 在 4 合成，正好在蚂蚁下面
    expect(r.mobHits).toEqual([{ id: m.id, at: 0, dmg: 1, hp: 1 }]);
  });
  it('makdi webs a sweet every 4 moves; a web holds it until a merge next to it', () => {
    const g = new Jod(stage({ mobs: [{ type: 'makdi', at: 5 }], start: [{ at: 15, tier: 1 }] }), 1);
    const m = g.mobs[0]!;
    expect(m.timer).toBe(4);
    m.timer = 1;
    const r = g.move(UP);
    expect(r.mobActs).toMatchObject([{ id: m.id, kind: 'web', at: 5, target: 3 }]);
    expect(r.websAdded).toEqual([3]);
    expect(g.web[3]).toBe(1);
    expect(g.held[3]! & HELD_WEB).toBeTruthy();
    // 被缠住的滑不动
    m.timer = 9;
    g.cells = [0, 0, 0, 1, 0, MOB, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0];
    g.move(1);
    g.move(LEFT);
    expect(g.cells[3]).toBe(1);
    expect(g.web[3]).toBe(1);
    // 旁边发生合成：网破
    g.cells = [2, 0, 2, 1, 0, MOB, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const r2 = g.move(1); // 0 和 2 上的两块往右滑，被 3 上缠住的挡住，在 2 合成
    expect(r2.merges).toEqual([{ at: 2, tier: 3 }]);
    expect(r2.websCleared).toEqual([3]);
    expect(g.web[3]).toBe(0);
    expect(g.held[3]).toBe(0);
  });
  it('merging into a webbed sweet also breaks the web', () => {
    const g = new Jod(stage({ start: [{ at: 0, tier: 1 }] }), 1);
    g.cells = [0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    g.web[1] = 1;
    g.held[1] = HELD_WEB;
    const r = g.move(LEFT);
    expect(g.cells[1]).toBe(2);
    expect(r.websCleared).toEqual([1]);
  });
  it('beaten mobs drop pickups into the stock by the stage table, and reinforcements walk in', () => {
    const g = new Jod(
      stage({
        mobs: [{ type: 'chuha', at: 1, hp: 1 }],
        queue: [{ type: 'makkhi', hp: 2 }],
        goals: [{ kind: 'mobs', count: 2 }],
        drops: { kinds: ['clock'], weights: [1], rate: 1, clock: 3 },
        start: [
          { at: 4, tier: 1 },
          { at: 8, tier: 1 },
        ],
      }),
      1,
    );
    const r = g.move(UP);
    expect(r.mobDeaths).toMatchObject([{ type: 'chuha', at: 1, drop: CLOCK }]);
    expect(r.drops).toEqual([{ at: 1, kind: 'clock' }]);
    // 道具不留在棋盘上：直接进库存
    expect(g.cells.includes(CLOCK)).toBe(false);
    expect(g.stock).toEqual({ clock: 1, star: 0, bomb: 0 });
    expect(g.goalProgress({ kind: 'mobs', count: 2 })).toEqual({ have: 1, need: 2 });
    expect(r.mobSpawns).toHaveLength(1);
    expect(r.mobSpawns[0]).toMatchObject({ type: 'makkhi', hp: 2, max: 2 });
    expect(g.mobs).toHaveLength(1);
    expect(g.cells[g.mobs[0]!.at]).toBe(MOB);
    expect(g.queue).toHaveLength(0);
    expect(g.state).toBe('play');
  });
});

describe('traps and pickups in play', () => {
  it('honey and pits are laid from the stage; a pit wears out after 3 drops', () => {
    const g = new Jod(stage({ honey: [5], pits: [0], start: [{ at: 3, tier: 4 }] }), 1);
    expect(g.floor[5]).toBe(HONEY);
    expect(pitLeft(g.floor[0]!)).toBe(3);
    const r = g.move(LEFT);
    expect(r.pits).toEqual([{ at: 0, tier: 3 }]);
    expect(g.cells[0]).toBe(3);
    expect(pitLeft(g.floor[0]!)).toBe(2);
    for (let i = 0; i < 2; i++) {
      g.cells = [0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      const rr = g.move(LEFT);
      expect(rr.pitsGone).toEqual(i === 1 ? [0] : []);
    }
    expect(g.floor[0]).toBe(0);
  });
  it('a chilli counts down, then burns the sweets around it down a tier', () => {
    const g = new Jod(
      stage({
        chillis: [5],
        start: [
          { at: 1, tier: 3 },
          { at: 9, tier: 1 },
          { at: 15, tier: 2 },
        ],
      }),
      1,
    );
    const ch = g.chillis[0]!;
    expect(g.cells[5]).toBe(CHILLI);
    expect(ch.timer).toBe(CHILLI_FUSE);
    const r1 = g.move(UP);
    expect(r1.chilliTicks).toEqual([{ id: ch.id, at: 5, timer: CHILLI_FUSE - 1 }]);
    ch.timer = 1;
    g.cells = [0, 3, 0, 0, 0, CHILLI, 0, 0, 0, 1, 0, 0, 0, 0, 0, 2];
    const r = g.move(UP);
    expect(r.chilliBooms).toEqual([
      {
        id: ch.id,
        at: 5,
        lowered: [
          { at: 9, tier: 0 },
          { at: 1, tier: 2 },
        ],
      },
    ]);
    expect(g.cells[1]).toBe(2);
    expect(g.chillis).toHaveLength(0);
  });
  it('a chilli slides like a tile and is defused by a merge next to it', () => {
    const g = new Jod(
      stage({
        chillis: [3],
        start: [
          { at: 4, tier: 1 },
          { at: 8, tier: 1 },
        ],
      }),
      1,
    );
    const ch = g.chillis[0]!;
    const r = g.move(LEFT);
    expect(ch.at).toBe(0);
    expect(r.slides).toContainEqual({ from: 3, to: 0, tier: CHILLI, merged: false, id: ch.id });
    g.cells = [0, CHILLI, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0];
    ch.at = 1;
    const r2 = g.move(UP); // 1+1 在 0 合成，挨着辣椒
    expect(r2.chilliDefused).toEqual([{ id: ch.id, at: 1 }]);
    expect(g.chillis).toHaveLength(0);
    expect(g.cells[1] === CHILLI).toBe(false);
  });
  it('chillies only spawn on stages that have them, at most 2 at a time', () => {
    const g = new Jod(stage({ chilli: 1, moves: 99, start: [{ at: 0, tier: 1 }] }), 5);
    const r = g.move(1);
    expect(r.spawn!.tier).toBe(CHILLI);
    for (let i = 0; i < 12 && g.state === 'play'; i++) {
      g.move((i % 4) as Dir);
      expect(g.chillis.length).toBeLessThanOrEqual(2);
      expect(g.cells.filter((v) => v === CHILLI)).toHaveLength(g.chillis.length);
    }
  });
  it('clock adds moves, star lifts the sweet a tier', () => {
    const g = new Jod(
      stage({
        drops: { kinds: ['clock'], weights: [1], rate: 1, clock: 5 },
        start: [
          { at: 0, tier: 3 },
          { at: 3, tier: CLOCK },
          { at: 4, tier: STAR },
          { at: 7, tier: 3 },
        ],
      }),
      1,
    );
    const r = g.move(LEFT);
    expect(r.movesAdded).toBe(5);
    expect(g.movesLeft).toBe(20 - 1 + 5);
    expect(g.cells[0]).toBe(3);
    expect(g.cells[4]).toBe(4);
    expect(g.made[4]).toBe(1);
    expect(g.made[3]).toBe(0);
    expect(r.pickups.map((p) => p.kind).sort()).toEqual(['clock', 'star']);
  });
  it('bomb hits everything in the 3×3 around it', () => {
    const g = new Jod(
      stage({
        stones: [0],
        ice: [8],
        mobs: [{ type: 'chuha', at: 9, hp: 3 }],
        chillis: [1],
        start: [
          { at: 5, tier: 3 },
          { at: 7, tier: BOMB },
        ],
        goals: [{ kind: 'make', tier: 9, count: 1 }, { kind: 'ice' }],
      }),
      1,
    );
    const r = g.move(LEFT); // 甜点滑到 4，炸弹并进去
    expect(r.pickups).toEqual([{ at: 4, kind: 'bomb', tier: 3 }]);
    expect(r.merges).toHaveLength(0);
    expect(r.bombs).toHaveLength(1);
    expect(r.bombs[0]!.at).toBe(4);
    expect(r.bombs[0]!.stones).toEqual([0]);
    expect(r.bombs[0]!.cells.slice().sort((a, b) => a - b)).toEqual([0, 1, 8, 9]);
    expect(r.iceBroken).toEqual([8]);
    expect(r.chilliDefused).toHaveLength(1);
    expect(r.mobHits).toMatchObject([{ at: 9, dmg: 2, hp: 1 }]);
    expect(g.cells[4]).toBe(3);
    expect(g.cells[0] === STONE).toBe(false);
    expect(g.goalProgress({ kind: 'ice' })).toEqual({ have: 1, need: 1 });
  });
  it('revive also clears webs and chillies', () => {
    const g = new Jod(stage({ chillis: [5] }), 3);
    g.cells = grid([
      [1, 2, 1, 2],
      [2, CHILLI, 2, 1],
      [1, 2, 1, 2],
      [2, 1, 2, 3],
    ]);
    g.web[0] = 1;
    g.state = 'stuck';
    const cleared = g.revive();
    expect(cleared).toContain(5);
    expect(g.chillis).toHaveLength(0);
    expect(g.web[0]).toBe(0);
    expect(g.state).toBe('play');
  });
});

describe('boss', () => {
  it('occupies its square as walls and exposes the cells around it', () => {
    const g = new Jod(bossStage({ at: 1, w: 2 }), 1);
    const b = g.boss!;
    expect(b.cells).toEqual([1, 2, 6, 7]);
    for (const k of b.cells) expect(g.cells[k]).toBe(BOSS);
    expect(b.adj.slice().sort((x, y) => x - y)).toEqual([0, 3, 5, 8, 11, 12]);
    expect(b).toMatchObject({ type: 'billi', hp: 99, max: 99, timer: 3, intent: 'eat', phase: 0 });
    const big = new Jod(bossStage({ at: 1, w: 3 }, { size: 6 }), 1);
    expect(big.boss!.cells).toHaveLength(9);
    expect(big.boss!.adj).toHaveLength(9);
  });
  it('takes the merged tier as damage from merges next to it, and the stage is won at 0', () => {
    expect(bossDamage(3)).toBe(3);
    const g = new Jod(
      bossStage(
        { hp: 5 },
        {
          start: [
            { at: 10, tier: 2 },
            { at: 20, tier: 2 },
            { at: 24, tier: 1 },
          ],
        },
      ),
      1,
    );
    const r = g.move(UP); // 2+2 → 3 级，落在 0，挨着 Boss
    expect(r.bossHit).toEqual({ dmg: 3, hp: 2, from: [0] });
    expect(g.boss!.hp).toBe(2);
    expect(g.goalProgress({ kind: 'boss' })).toEqual({ have: 3, need: 5 });
    expect(g.state).toBe('play');
    g.cells[10] = 3;
    g.cells[0] = 3;
    g.cells[5] = 0;
    const r2 = g.move(UP);
    expect(r2.bossDead).toBe(true);
    expect(r2.bossAct).toBeNull();
    expect(g.boss!.hp).toBe(0);
    expect(g.cells[1]).toBe(EMPTY);
    expect(g.cells.includes(BOSS)).toBe(false);
    expect(g.state).toBe('won');
  });
  it('a merge away from the boss does nothing to it', () => {
    const g = new Jod(
      bossStage(
        {},
        {
          start: [
            { at: 20, tier: 1 },
            { at: 24, tier: 1 },
          ],
        },
      ),
      1,
    );
    const r = g.move(LEFT);
    expect(r.merges).toHaveLength(1);
    expect(r.bossHit).toBeNull();
  });
  it('telegraphs: counts down, acts, then shows the next move in its script', () => {
    const g = new Jod(
      bossStage(
        { script: ['eat', 'rubble'], every: [2] },
        { moves: 99, start: [{ at: 24, tier: 1 }] },
      ),
      1,
    );
    const b = g.boss!;
    expect([b.intent, b.timer]).toEqual(['eat', 2]);
    expect(g.move(LEFT).bossAct).toBeNull();
    expect(b.timer).toBe(1);
    const r = g.move(1);
    expect(r.bossAct!.kind).toBe('eat');
    expect([b.intent, b.timer, b.step]).toEqual(['rubble', 2, 1]);
    g.move(LEFT);
    const r2 = g.move(1);
    expect(r2.bossAct!.kind).toBe('rubble');
    expect(b.intent).toBe('eat');
  });
  it('enters the next phase below its hp thresholds and speeds up', () => {
    const g = new Jod(
      bossStage(
        { hp: 10, phases: [0.5], every: [4, 2], power: [1, 2] },
        {
          start: [
            { at: 10, tier: 4 },
            { at: 20, tier: 4 },
          ],
        },
      ),
      1,
    );
    const r = g.move(UP); // 打 5 点：正好一半
    expect(r.bossHit!.dmg).toBe(5);
    expect(r.bossPhase).toBe(1);
    expect(g.boss!.phase).toBe(1);
    expect(g.boss!.every).toBe(2);
    expect(g.boss!.timer).toBeLessThanOrEqual(2);
  });

  /** Boss 第一步就出指定的招；开局：5（挨着 Boss）一块 4 级，20、24 各一块 1 级。往左滑一步。 */
  const act = (kind: BossActKind, def: Partial<BossDef> = {}) => {
    const g = new Jod(
      bossStage(
        { script: [kind], every: [1], ...def },
        {
          moves: 99,
          start: [
            { at: 5, tier: 4 },
            { at: 21, tier: 1 },
            { at: 24, tier: 2 },
          ],
        },
      ),
      11,
    );
    const r = g.move(LEFT);
    expect(r.bossAct!.kind).toBe(kind);
    return { g, r, a: r.bossAct! };
  };
  it('eat: swallows sweets touching the boss', () => {
    const { r, a } = act('eat');
    expect(a.cells).toEqual([5]);
    expect(r.bossHit).toBeNull();
  });
  it('summon: puts its minions on empty cells', () => {
    const { g, r, a } = act('summon', { summon: ['chuha'], power: [2] });
    expect(g.mobs).toHaveLength(2);
    expect(r.mobSpawns.map((m) => m.type)).toEqual(['chuha', 'chuha']);
    expect(a.cells.slice().sort()).toEqual(g.mobs.map((m) => m.at).sort());
    for (const m of g.mobs) expect(g.cells[m.at]).toBe(MOB);
  });
  it('web: wraps sweets', () => {
    const { g, r, a } = act('web');
    expect(a.cells).toHaveLength(2);
    expect(r.websAdded).toEqual(a.cells);
    for (const k of a.cells) expect(g.held[k]! & HELD_WEB).toBeTruthy();
  });
  it('rubble: drops breakable blocks on empty cells', () => {
    const { g, a } = act('rubble');
    expect(a.cells).toHaveLength(2);
    for (const k of a.cells) expect(g.cells[k]).toBe(ICE);
  });
  it('rain: freezes the lowest sweets solid', () => {
    const { g, a } = act('rain');
    expect(a.cells.slice().sort((x, y) => x - y)).toEqual([20, 21]);
    for (const k of a.cells) expect(g.cells[k]).toBe(ICE);
    expect(g.cells[5]).toBe(4);
  });
  it('bolt: knocks the highest sweets down a tier', () => {
    const { g, a } = act('bolt');
    expect(a.cells).toEqual([5, 21]);
    expect(a.tiers).toEqual([3, 1]);
    expect(g.cells[5]).toBe(3);
  });
  it('wind: blows one line to the side without merging', () => {
    const { g, a } = act('wind', { power: [1] });
    expect(a.moves.length).toBeGreaterThan(0);
    expect(a.cells).toHaveLength(5);
    for (const m of a.moves) {
      expect(m.merged).toBe(false);
      expect(a.cells).toContain(m.from);
      expect(a.cells).toContain(m.to);
    }
    expect(g.cells.filter((v) => v > 0).length).toBe(4); // 三块 + 新长的一块，一块没少
  });
  it('bomb and chilli blasts hurt the boss too', () => {
    const g = new Jod(
      bossStage(
        { hp: 50 },
        {
          start: [
            { at: 5, tier: 2 },
            { at: 15, tier: BOMB },
          ],
        },
      ),
      1,
    );
    const r = g.move(UP); // 甜点滑到 0，炸弹跟上去并进它；3×3 里有 Boss
    expect(r.bombs).toHaveLength(1);
    expect(r.bossHit).toEqual({ dmg: 5, hp: 45, from: [0] });
    const g2 = new Jod(bossStage({ hp: 50 }, { chillis: [0], start: [{ at: 24, tier: 1 }] }), 1);
    g2.chillis[0]!.timer = 1;
    const r2 = g2.move(LEFT);
    expect(r2.chilliBooms).toHaveLength(1);
    expect(r2.bossHit).toEqual({ dmg: 2, hp: 48, from: [0] });
  });
});

describe('stockpiled items', () => {
  it('stock starts empty, is cloned, and nothing is usable without stock', () => {
    const g = new Jod(stage({ start: [{ at: 0, tier: 3 }], stones: [5] }), 1);
    expect(g.stock).toEqual({ clock: 0, star: 0, bomb: 0 });
    expect(g.canUse('clock')).toBe(false);
    expect(g.canUse('star', 0)).toBe(false);
    expect(g.canUse('bomb', 0)).toBe(false);
    expect(g.useClock()).toBeNull();
    expect(g.useStar(0)).toBeNull();
    expect(g.useBomb(0)).toBeNull();
    g.stock.star = 2;
    const c = g.clone();
    c.stock.star--;
    expect(g.stock.star).toBe(2);
    expect(c.stock.star).toBe(1);
  });
  it('drops accumulate in the stock over several kills', () => {
    const g = new Jod(
      stage({
        mobs: [
          { type: 'chuha', at: 1, hp: 1 },
          { type: 'chuha', at: 2, hp: 1 },
        ],
        drops: { kinds: ['bomb'], weights: [1], rate: 1, clock: 3 },
        start: [
          { at: 4, tier: 1 },
          { at: 8, tier: 1 },
          { at: 7, tier: 1 },
          { at: 11, tier: 1 },
        ],
      }),
      1,
    );
    const r = g.move(UP); // 0 和 3 各合出一块，分别打到 1 和 2 上的老鼠
    expect(r.mobDeaths.map((d) => d.drop)).toEqual([BOMB, BOMB]);
    expect(r.drops).toEqual([
      { at: 1, kind: 'bomb' },
      { at: 2, kind: 'bomb' },
    ]);
    expect(g.stock.bomb).toBe(2);
    expect(g.cells.includes(BOMB)).toBe(false);
  });
  it('useClock adds the stage clock value and resumes an out game', () => {
    const g = new Jod(
      stage({
        moves: 1,
        drops: { kinds: ['clock'], weights: [1], rate: 1, clock: 5 },
        start: [
          { at: 1, tier: 1 },
          { at: 6, tier: 2 },
        ],
      }),
      1,
    );
    g.stock.clock = 2;
    expect(g.useClock()).toEqual({ kind: 'clock', movesAdded: 5 });
    expect(g.movesLeft).toBe(6);
    expect(g.stock.clock).toBe(1);
    g.movesLeft = 1;
    g.move(LEFT);
    expect(g.state).toBe('out');
    expect(g.canUse('star', 0)).toBe(false);
    expect(g.canUse('clock')).toBe(true);
    expect(g.useClock()).toEqual({ kind: 'clock', movesAdded: 5 });
    expect(g.state).toBe('play');
    expect(g.movesLeft).toBe(5);
    expect(g.useClock()).toBeNull();
  });
  it('useStar lifts a sweet one tier as a real merge, without spending a move', () => {
    const g = new Jod(
      stage({
        ice: [1],
        mobs: [{ type: 'chuha', at: 4, hp: 5 }],
        chillis: [8],
        start: [
          { at: 0, tier: 3 },
          { at: 15, tier: MAX_TIER },
        ],
        goals: [{ kind: 'make', tier: 4, count: 2 }],
      }),
      1,
    );
    g.stock.star = 3;
    expect(g.canUse('star', 15)).toBe(false); // 已经最高级
    expect(g.canUse('star', 2)).toBe(false); // 空格
    expect(g.canUse('star', 4)).toBe(false); // 小怪
    expect(g.canUse('star', 99)).toBe(false);
    const timer = g.mobs[0]!.timer;
    const r = g.useStar(0)!;
    expect(r).toMatchObject({ kind: 'star', at: 0, tier: 4, moved: true, spawn: null });
    expect(r.merges).toEqual([{ at: 0, tier: 4 }]);
    expect(r.pickups).toEqual([{ at: 0, kind: 'star', tier: 4 }]);
    expect(r.iceBroken).toEqual([1]);
    expect(r.mobHits).toMatchObject([{ at: 4, dmg: 2, hp: 3 }]);
    expect(r.slides).toEqual([]);
    expect(r.mobActs).toEqual([]);
    expect(g.cells[0]).toBe(4);
    expect(g.cells[1]).toBe(0);
    expect(g.made[4]).toBe(1);
    expect(g.score).toBe(r.gained);
    expect(g.movesLeft).toBe(20);
    expect(g.movesUsed).toBe(0);
    expect(g.mobs[0]!.timer).toBe(timer); // 小怪没行动
    expect(g.chillis[0]!.timer).toBe(6); // 辣椒没倒数
    expect(g.stock.star).toBe(2);
    expect(g.cells.filter((v) => v > 0)).toHaveLength(2); // 没长新的
  });
  it('useStar next to a mob kills it, defuses chillies, breaks webs and can win the stage', () => {
    const g = new Jod(
      stage({
        mobs: [{ type: 'chuha', at: 1, hp: 1 }],
        chillis: [4],
        drops: { kinds: ['clock'], weights: [1], rate: 1, clock: 3 },
        start: [{ at: 0, tier: 2 }],
        goals: [{ kind: 'mobs', count: 1 }],
      }),
      1,
    );
    g.web[0] = 1;
    g.stock.star = 1;
    const r = g.useStar(0)!;
    expect(r.websCleared).toEqual([0]);
    expect(r.chilliDefused).toHaveLength(1);
    expect(r.mobDeaths).toMatchObject([{ type: 'chuha', at: 1, drop: CLOCK }]);
    expect(r.drops).toEqual([{ at: 1, kind: 'clock' }]);
    expect(g.stock).toEqual({ clock: 1, star: 0, bomb: 0 });
    expect(g.cells[1]).toBe(0);
    expect(g.state).toBe('won');
    expect(g.canUse('clock')).toBe(false); // 已经过关
  });
  it('useStar hits the boss for the new tier and works on glued sweets', () => {
    const g = new Jod(bossStage({ hp: 5 }, { start: [{ at: 0, tier: 4 }] }), 1);
    g.stock.star = 1;
    const step = g.boss!.timer;
    const r = g.useStar(0)!;
    expect(r.bossHit).toEqual({ dmg: 5, hp: 0, from: [0] });
    expect(r.bossDead).toBe(true);
    expect(r.bossAct).toBeNull();
    expect(g.boss!.timer).toBe(step);
    expect(g.state).toBe('won');
    const g2 = new Jod(
      stage({ mobs: [{ type: 'chipkali', at: 1, hp: 9 }], start: [{ at: 0, tier: 2 }] }),
      1,
    );
    g2.stock.star = 1;
    expect(g2.held[0]).toBeTruthy();
    expect(g2.useStar(0)).not.toBeNull();
    expect(g2.cells[0]).toBe(3);
  });
  it('useBomb blasts the 3×3 around the chosen cell (centre included) and spares sweets', () => {
    const g = new Jod(
      stage({
        stones: [0],
        ice: [8],
        mobs: [
          { type: 'chuha', at: 9, hp: 3 },
          { type: 'chuha', at: 5, hp: 2 },
        ],
        chillis: [1],
        drops: { kinds: ['star'], weights: [1], rate: 1, clock: 3 },
        start: [
          { at: 4, tier: 3 },
          { at: 6, tier: 2 },
          { at: 15, tier: 1 },
        ],
        goals: [{ kind: 'make', tier: 9, count: 1 }, { kind: 'ice' }],
      }),
      1,
    );
    g.web[6] = 1;
    expect(g.canUse('bomb', 5)).toBe(false);
    g.stock.bomb = 2;
    expect(g.bombTargets(15)).toEqual([]);
    expect(g.canUse('bomb', 15)).toBe(false); // 3×3 里没东西可炸
    expect(g.useBomb(15)).toBeNull();
    expect(g.stock.bomb).toBe(2);
    expect(
      g
        .bombTargets(5)
        .slice()
        .sort((a, b) => a - b),
    ).toEqual([0, 1, 5, 6, 8, 9]);
    const r = g.useBomb(5)!;
    expect(r).toMatchObject({ kind: 'bomb', at: 5, moved: true, spawn: null });
    expect(r.bombs).toHaveLength(1);
    expect(r.bombs[0]!.at).toBe(5);
    expect(r.bombs[0]!.stones).toEqual([0]);
    expect(r.bombs[0]!.cells.slice().sort((a, b) => a - b)).toEqual([0, 1, 5, 6, 8, 9]);
    expect(r.merges).toEqual([]);
    expect(r.iceBroken).toEqual([8]);
    expect(r.chilliDefused).toHaveLength(1);
    expect(r.websCleared).toEqual([6]);
    expect(r.mobHits).toHaveLength(2);
    expect(r.mobDeaths).toMatchObject([{ type: 'chuha', at: 5, drop: STAR }]);
    expect(r.drops).toEqual([{ at: 5, kind: 'star' }]);
    expect(g.stock).toEqual({ clock: 0, star: 1, bomb: 1 });
    expect(g.mobs).toHaveLength(1);
    expect(g.mobs[0]!.hp).toBe(1);
    // 甜点一块没少、级数没变
    expect([g.cells[4], g.cells[6], g.cells[15]]).toEqual([3, 2, 1]);
    expect(g.cells[0]).toBe(0);
    expect(g.cells[5]).toBe(0);
    expect(g.movesLeft).toBe(20);
    expect(g.goalProgress({ kind: 'ice' })).toEqual({ have: 1, need: 1 });
  });
  it('useBomb hits the boss for 5 once, wherever it overlaps', () => {
    const g = new Jod(bossStage({ hp: 50 }, { start: [{ at: 20, tier: 1 }] }), 1);
    g.stock.bomb = 2;
    const r = g.useBomb(g.boss!.cells[0]!)!;
    expect(r.bossHit).toEqual({ dmg: 5, hp: 45, from: [g.boss!.cells[0]!] });
    expect(r.bossAct).toBeNull();
    g.boss!.hp = 3;
    const r2 = g.useBomb(g.boss!.adj[0]!)!;
    expect(r2.bossDead).toBe(true);
    expect(g.state).toBe('won');
  });
  it('same stage + seed + same swipes and item uses ⇒ same game', () => {
    const run = () => {
      const g = new Jod(makeStage(45), stageSeed(45, 1));
      const slip = makeRng(7).next;
      const cd = newCooldowns();
      const log: string[] = [];
      for (let i = 0; i < 60 && g.state === 'play'; i++) {
        botTurn(g, slip, cd);
        log.push(
          `${g.cells.join(',')}|${g.stock.clock}${g.stock.star}${g.stock.bomb}|${g.movesLeft}`,
        );
      }
      return log;
    };
    expect(run()).toEqual(run());
  });
  it('the bot respects its move cooldowns and never leaves pickup tiles on real stages', () => {
    let used = 0;
    for (const n of [45, 58, 77, 90]) {
      const g = new Jod(makeStage(n), stageSeed(n, 1));
      const slip = makeRng(n).next;
      const cd = newCooldowns();
      const last: Record<string, number> = {};
      for (let i = 0; i < 400 && g.state === 'play'; i++) {
        const before = { ...g.stock };
        botItems(g, cd);
        for (const k of ['star', 'bomb'] as const)
          if (g.stock[k] < before[k]) {
            expect(g.stock[k]).toBe(before[k] - 1);
            if (last[k] !== undefined)
              expect(g.movesUsed - last[k]!).toBeGreaterThanOrEqual(BOT_COOLDOWN[k]);
            last[k] = g.movesUsed;
            used++;
          }
        if (g.state !== 'play') break;
        const d = botMove(g, slip);
        if (d === null) break;
        g.move(d);
        for (const k of ['clock', 'star', 'bomb'] as const) if (cd[k] > 0) cd[k]--;
        expect(g.cells.some((v) => v === CLOCK || v === STAR || v === BOMB)).toBe(false);
      }
    }
    expect(used).toBeGreaterThan(0);
  });
});

describe('stages', () => {
  it('has 100 stages in two chapters with bosses every ten', () => {
    expect(MAX_STAGE).toBe(100);
    expect(CH2_FROM).toBe(51);
    expect([chapterOf(1), chapterOf(50), chapterOf(51), chapterOf(100)]).toEqual([1, 1, 2, 2]);
    const minis = [];
    for (let n = 1; n <= MAX_STAGE; n++) if (bossAt(n) === 'mini') minis.push(n);
    expect(minis).toEqual([10, 20, 30, 40, 60, 70, 80, 90]);
    expect(bossAt(50)).toBe('big');
    expect(bossAt(100)).toBe('final');
    expect(bossAt(7)).toBeNull();
    expect([10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((n) => makeStage(n).boss!.type)).toEqual([
      'billi',
      'chuharaja',
      'makdirani',
      'kawwakaptaan',
      'daku',
      'billi',
      'chuharaja',
      'makdirani',
      'kawwakaptaan',
      'toofan',
    ]);
    for (const n of [60, 70, 80, 90]) {
      const evo = makeStage(n).boss!;
      const base = makeStage(n - 50).boss!;
      expect(evo.evolved).toBe(true);
      expect(evo.hp).toBeGreaterThan(base.hp * 0.9);
      expect(evo.every[0]).toBeLessThan(base.every[0]!);
      expect(evo.script.length).toBeGreaterThan(base.script.length);
    }
  });
  it('every stage is well formed: nothing overlaps, the boss fits, the board can move', () => {
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      expect(makeStage(n), `stage ${n}`).toEqual(s);
      const cellsN = s.size * s.size;
      const bossCells: number[] = [];
      const kind = bossAt(n);
      if (kind) {
        const b = s.boss!;
        expect(s.size).toBe(kind === 'mini' ? 5 : 6);
        expect(b.w).toBe(kind === 'mini' ? 2 : 3);
        const r0 = Math.floor(b.at / s.size);
        const c0 = b.at % s.size;
        expect(r0 + b.w).toBeLessThanOrEqual(s.size);
        expect(c0 + b.w).toBeLessThanOrEqual(s.size);
        for (let r = r0; r < r0 + b.w; r++)
          for (let c = c0; c < c0 + b.w; c++) bossCells.push(r * s.size + c);
        expect(s.goals).toEqual([{ kind: 'boss' }]);
        expect(b.hp).toBeGreaterThan(0);
        expect(b.every.length).toBe(b.phases.length + 1);
        expect(b.power.length).toBe(b.phases.length + 1);
        if (b.script.includes('summon')) expect(b.summon.length).toBeGreaterThan(0);
      } else {
        expect(s.boss ?? null).toBeNull();
        expect(s.goals.some((g) => g.kind === 'boss')).toBe(false);
      }
      const used = [
        ...s.stones,
        ...s.ice,
        ...s.start.map((t) => t.at),
        ...s.mobs!.map((m) => m.at),
        ...s.chillis!,
        ...bossCells,
        ...s.honey!,
        ...s.pits!,
      ];
      expect(new Set(used).size, `stage ${n} overlap`).toBe(used.length);
      for (const at of used) {
        expect(at).toBeGreaterThanOrEqual(0);
        expect(at).toBeLessThan(cellsN);
      }
      expect(s.goals.length).toBeGreaterThan(0);
      expect(s.moves).toBeGreaterThan(3);
      for (const g of s.goals) {
        if (g.kind === 'make') {
          expect(g.tier).toBeGreaterThanOrEqual(2);
          expect(g.tier).toBeLessThan(MAX_TIER);
          expect(g.count).toBeGreaterThan(0);
        } else if (g.kind === 'mobs') {
          expect(g.count).toBeGreaterThan(0);
          expect(g.count).toBe(s.mobs!.length + s.queue!.length);
        }
      }
      expect(s.ice.length > 0).toBe(s.goals.some((g) => g.kind === 'ice'));
      // 每样东西都不早于它出场的那一关
      for (const m of [...s.mobs!, ...s.queue!])
        expect(MOB_FROM[m.type], `stage ${n}`).toBeLessThanOrEqual(n);
      if (!kind) {
        if (s.stones.length) expect(n).toBeGreaterThanOrEqual(8);
        if (s.ice.length) expect(n).toBeGreaterThanOrEqual(14);
        if (s.honey!.length) expect(n).toBeGreaterThanOrEqual(16);
        if (s.chilli) expect(n).toBeGreaterThanOrEqual(28);
        if (s.pits!.length) expect(n).toBeGreaterThanOrEqual(52);
      }
      if (s.wild) expect(n).toBeGreaterThanOrEqual(23);
      expect(s.drops).toEqual(dropsAt(n));
      const g = new Jod(s, stageSeed(n, 1));
      expect(g.state, `stage ${n} start`).toBe('play');
      expect(canMove(g.cells, g.size, g.env()), `stage ${n} stuck at start`).toBe(true);
      expect(g.mobs).toHaveLength(s.mobs!.length);
    }
  });
  it('introduces one new thing at a time, gently, and says so', () => {
    const mobIntro: Record<string, number> = { ...MOB_FROM };
    for (const [type, n] of Object.entries(mobIntro)) {
      expect(introAt(n)).toBe(type);
      const s = makeStage(n);
      expect(s.mobs!.map((m) => m.type)).toEqual([type]);
      expect(s.queue).toHaveLength(0);
      for (let k = 1; k < n; k++)
        expect([...makeStage(k).mobs!, ...makeStage(k).queue!].some((m) => m.type === type)).toBe(
          false,
        );
    }
    expect(introAt(8)).toBe('stone');
    expect(makeStage(8).stones).toHaveLength(1);
    expect(introAt(14)).toBe('ice');
    expect(makeStage(14).ice.length).toBeGreaterThan(0);
    expect(introAt(16)).toBe('honey');
    expect(makeStage(16).honey!.length).toBeGreaterThan(0);
    expect(introAt(23)).toBe('wild');
    expect(makeStage(23).start.some((t) => t.tier === WILD)).toBe(true);
    expect(introAt(28)).toBe('chilli');
    expect(makeStage(28).chillis).toHaveLength(1);
    expect(introAt(52)).toBe('pit');
    expect(makeStage(52).pits).toHaveLength(1);
    // 新道具出场那关：有小怪可打，而且必掉这样
    for (const [n, kind] of [
      [7, 'clock'],
      [21, 'star'],
      [41, 'bomb'],
    ] as const) {
      expect(introAt(n)).toBe(kind);
      expect(makeStage(n).mobs!.length).toBeGreaterThan(0);
      expect(dropsAt(n)).toMatchObject({ kinds: [kind], rate: 1 });
    }
    expect(introAt(1)).toBeNull();
    expect(introAt(10)).toBeNull();
    expect(introAt(99)).toBeNull();
  });
  it('drops change by band and get stronger', () => {
    expect(dropsAt(3).kinds).toEqual([]);
    expect(dropsAt(15).kinds).toEqual(['clock']);
    expect(dropsAt(30).kinds).toEqual(['clock', 'star']);
    expect(dropsAt(45).kinds).toEqual(['clock', 'star', 'bomb']);
    expect(dropsAt(60).kinds).toEqual(['star', 'bomb']);
    expect(dropsAt(85).kinds).toEqual(['clock', 'star', 'bomb']);
    expect(dropsAt(85).clock).toBe(5);
    expect(dropsAt(15).clock).toBe(3);
    for (let n = 1; n <= MAX_STAGE; n++)
      expect(dropsAt(n).kinds.length).toBe(dropsAt(n).weights.length);
  });
  it('monsters show up in most later stages and often are the goal', () => {
    let withMobs = 0;
    let mobGoals = 0;
    let hunts = 0;
    for (let n = 11; n <= MAX_STAGE; n++) {
      if (bossAt(n)) continue;
      const s = makeStage(n);
      if (s.mobs!.length) withMobs++;
      if (s.goals.some((g) => g.kind === 'mobs')) mobGoals++;
      if (s.goals.every((g) => g.kind !== 'make')) hunts++;
    }
    expect(withMobs).toBeGreaterThan(50);
    expect(mobGoals).toBeGreaterThan(35);
    expect(hunts).toBeGreaterThan(5);
  });
  it('starts gently and tightens inside each block of ten', () => {
    expect(makeStage(1).goals).toEqual([{ kind: 'make', tier: 4, count: 1 }]);
    expect(makeStage(1).stones).toHaveLength(0);
    expect(makeStage(1).mobs).toHaveLength(0);
    expect(tension(3)).toBe(0);
    expect(tension(49)).toBeGreaterThan(tension(45));
    expect(tension(51)).toBeLessThan(tension(49));
    expect(passRate(5)).toBe(1);
    expect(passRate(49)).toBeLessThan(passRate(42));
    expect(passRate(50)).toBeLessThan(passRate(40));
  });
  it('tune.pad below 1 tightens the move budget but never below the tight end', () => {
    for (const n of [12, 37, 50, 64, 88, 100]) {
      tune.pad = 1;
      const full = makeStage(n).moves;
      tune.pad = 0.6;
      const tight = makeStage(n).moves;
      tune.pad = 0;
      const least = makeStage(n).moves;
      tune.pad = 1;
      expect(tight, `stage ${n}`).toBeLessThanOrEqual(full);
      expect(least).toBeLessThanOrEqual(tight);
      expect(least).toBeGreaterThan(full * 0.5);
    }
  });
  it('retries use a different but repeatable spawn seed', () => {
    expect(stageSeed(12, 1)).toBe(stageSeed(12, 1));
    expect(stageSeed(12, 1)).not.toBe(stageSeed(12, 2));
  });
});

describe('whole games', () => {
  it('is deterministic for the same seed and moves, down to every reported event', () => {
    const run = (n: number) => {
      const g = new Jod(makeStage(n), 1234);
      const log: string[] = [];
      for (let i = 0; i < 80 && g.state === 'play'; i++)
        log.push(JSON.stringify(g.move((i % 4) as Dir)));
      return (
        log.join('|') +
        g.cells.join(',') +
        g.score +
        JSON.stringify(g.mobs) +
        JSON.stringify(g.boss)
      );
    };
    for (const n of [9, 27, 40, 50, 56, 74, 80, 100]) expect(run(n), `stage ${n}`).toBe(run(n));
  });
  // 每关走 150 步、每步查整盘：expect 太慢（CI 上会超时），这里用普通判断，按 10 关一段跑
  const must = (ok: boolean, where: string, what: string) => {
    if (!ok) throw new Error(`${where}: ${what}`);
  };
  const blocks = Array.from({ length: MAX_STAGE / 10 }, (_, k) => k * 10 + 1);
  it.each(blocks)(
    'keeps the board and the mob / chilli / boss lists in step, from stage %i',
    (from) => {
      for (let n = from; n < from + 10; n++) {
        const s = makeStage(n);
        s.moves = 150;
        const g = new Jod(s, stageSeed(n, 3));
        const rng = makeRng(n);
        const ids = new Set<number>();
        const count = (...kinds: number[]) => g.cells.filter((v) => kinds.includes(v)).length;
        for (let i = 0; i < 150 && g.state === 'play'; i++) {
          const r = g.move(rng.int(4) as Dir);
          const where = `stage ${n} move ${i}`;
          for (const m of g.mobs) {
            must(g.cells[m.at] === (m.type === 'cheenti' ? ANT : MOB), where, 'mob cell');
            must(m.hp > 0, where, 'mob hp');
            ids.add(m.id);
          }
          must(count(MOB, ANT) === g.mobs.length, where, 'mob count');
          must(new Set(g.mobs.map((m) => m.at)).size === g.mobs.length, where, 'mobs overlap');
          for (const c of g.chillis) {
            must(g.cells[c.at] === CHILLI, where, 'chilli cell');
            must(c.timer > 0, where, 'chilli timer');
          }
          must(count(CHILLI) === g.chillis.length, where, 'chilli count');
          const b = g.boss;
          if (b && b.hp > 0) {
            must(
              b.cells.every((k) => g.cells[k] === BOSS),
              where,
              'boss cells',
            );
            must(count(BOSS) === b.w * b.w, where, 'boss size');
            must(b.timer > 0, where, 'boss timer');
          } else must(count(BOSS) === 0, where, 'boss left behind');
          for (let k = 0; k < g.cells.length; k++) {
            const v = g.cells[k]!;
            must(!g.web[k] || v > 0, where, 'web on empty cell');
            must(!g.held[k] || v > 0 || v === WILD, where, 'held empty cell');
            must(g.floor[k]! >= 0, where, 'floor');
          }
          for (const d of r.mobDeaths) must(ids.has(d.id), where, 'unknown mob died');
        }
        expect(g.state, `stage ${n}`).toMatch(/play|won|out|stuck/);
      }
    },
  );
  it('the par table has every stage', () => expect(Object.keys(PAR)).toHaveLength(MAX_STAGE));
  it.each([4, 12, 20, 28, 36, 44, 52, 60, 68, 76, 84, 92, 100])(
    'the par of stage %i matches what the bot measures now (re-run tools/calibrate.ts if this fails)',
    (n) => expect(botPar(n, PAR_Q, PAR_TRIES)).toEqual(PAR[n]),
  );
  it('the bot clears every stage within a few tries, the first ten at once', () => {
    for (let n = 1; n <= MAX_STAGE; n++) {
      let tries = 0;
      let won = false;
      while (!won && tries < 12) won = botPlay(n, ++tries).state === 'won';
      expect(won, `stage ${n}`).toBe(true);
      if (n < 10) expect(tries, `stage ${n}`).toBe(1);
    }
  });
});
