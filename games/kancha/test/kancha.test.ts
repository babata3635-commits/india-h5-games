import { describe, expect, it } from 'vitest';
import {
  COLS,
  Field,
  MIN_ANGLE,
  ROWS,
  clampAngle,
  type Cell,
  type StageDef,
} from '../src/logic/field';
import { botPlay } from '../src/logic/bot';
import { MAX_STAGE, ballsAt, makeEndless, makeStage, powerAt, tension } from '../src/logic/stage';

const UP = Math.PI / 2;
const row = (cells: Record<number, Cell>): Cell[] =>
  Array.from({ length: COLS }, (_, c) => cells[c] ?? null);
const brick = (hp: number): Cell => ({ kind: 'brick', hp });
function stage(rows: Cell[][], over: Partial<StageDef> = {}): StageDef {
  return { n: 1, balls: 1, power: 1, rows, visible: rows.length, par: 5, ...over };
}

describe('Field', () => {
  it('places the first row nearest the player', () => {
    const f = new Field(stage([row({ 0: brick(1) }), row({ 1: brick(2) })]));
    expect(f.grid[2]![0]?.hp).toBe(1);
    expect(f.grid[1]![1]?.hp).toBe(2);
    expect(f.lowestRow()).toBe(2);
  });
  it('a ball shot straight up hits the brick above and comes back', () => {
    const f = new Field(stage([row({ 3: brick(3) })]));
    const ev = f.runTurn(UP);
    expect(ev.filter((e) => e.t === 'hit')).toHaveLength(1);
    expect(f.grid[2]![3]?.hp).toBe(2);
    expect(f.launchX).toBeCloseTo(3.5, 5);
    expect(f.turn).toBe(1);
  });
  it('breaks a brick and wins when nothing is left', () => {
    const f = new Field(stage([row({ 3: brick(1) })]));
    const ev = f.runTurn(UP);
    expect(ev.some((e) => e.t === 'break')).toBe(true);
    expect(f.state).toBe('won');
    expect(f.stars()).toBe(3);
    expect(f.finalScore()).toBe(10 + (5 + 6 - 1) * 25);
  });
  it('each ball deals its power per hit and many balls fire in a stream', () => {
    const f = new Field(stage([row({ 3: brick(100) })], { balls: 6, power: 4 }));
    f.runTurn(UP);
    expect(f.grid[2]![3]?.hp).toBe(100 - 6 * 4);
  });
  it('bounces off the side walls and keeps its vertical speed', () => {
    const f = new Field(stage([row({ 0: brick(50) })]));
    f.shoot(MIN_ANGLE);
    let maxX = 0;
    let speedOk = true;
    while (f.state === 'fly') {
      f.step();
      for (const b of f.balls) {
        maxX = Math.max(maxX, b.x);
        if (Math.abs(Math.abs(b.vy) - Math.sin(MIN_ANGLE) * 16) > 1e-9) speedOk = false;
        expect(b.x).toBeGreaterThan(0);
        expect(b.x).toBeLessThan(COLS);
      }
    }
    expect(maxX).toBeGreaterThan(COLS - 0.5);
    expect(speedOk).toBe(true);
  });
  it('clamps the aim so shots are never flat', () => {
    expect(clampAngle(0)).toBe(MIN_ANGLE);
    expect(clampAngle(Math.PI)).toBeCloseTo(Math.PI - MIN_ANGLE);
    expect(clampAngle(1)).toBe(1);
  });
  it('is deterministic', () => {
    const run = () => {
      const f = new Field(makeStage(57));
      for (let i = 0; i < 5 && f.state === 'aim'; i++) f.runTurn(0.6 + i * 0.4);
      return JSON.stringify(f.grid) + f.launchX + f.score;
    };
    expect(run()).toBe(run());
  });
  it('the first ball to land sets the next launch point', () => {
    const f = new Field(stage([row({ 0: brick(99) })], { balls: 3 }));
    const ev = f.runTurn(1.1);
    const lands = ev.filter((e) => e.t === 'land');
    expect(lands).toHaveLength(3);
    const first = lands.find((e) => e.t === 'land' && e.first)!;
    expect(f.launchX).toBeCloseTo(
      Math.max(0.5, Math.min(COLS - 0.5, (first as { x: number }).x)),
      9,
    );
  });
  it('a bomb brick damages its neighbours when it breaks, chaining through other bombs', () => {
    const f = new Field(
      stage([
        row({ 2: brick(5), 3: { kind: 'bomb', hp: 1 }, 4: { kind: 'bomb', hp: 1 }, 5: brick(9) }),
      ]),
    );
    const ev = f.runTurn(UP);
    expect(ev.filter((e) => e.t === 'boom')).toHaveLength(2);
    // 回合结束后整面墙下压了一行
    expect(f.grid[2]![2]?.hp).toBe(4);
    expect(f.grid[2]![5]?.hp).toBe(8);
    expect(f.grid[2]![3]).toBeNull();
    expect(f.grid[2]![4]).toBeNull();
  });
  it('a row bolt hits the whole row once per pass and vanishes after the turn', () => {
    const f = new Field(
      stage([row({ 0: brick(9), 3: { kind: 'rowz', hp: 1 }, 6: brick(9) }), row({ 3: brick(50) })]),
    );
    const ev = f.runTurn(UP);
    // 弹珠在闪电格里撞到上面的砖折回来，中途没离开过这一格，只算一次
    expect(ev.filter((e) => e.t === 'zap')).toHaveLength(1);
    expect(f.grid[3]![0]?.hp).toBe(8);
    expect(f.grid[3]![6]?.hp).toBe(8);
    expect(f.grid[3]![3]).toBeNull();
  });
  it('a column bolt hits everything in its column', () => {
    const f = new Field(stage([row({ 3: { kind: 'colz', hp: 1 } }), row({ 3: brick(50) })]));
    f.runTurn(UP);
    // 穿过闪电 1 点 + 直接撞 1 次
    expect(f.grid[2]![3]?.hp).toBe(48);
  });
  it('a +1 pickup adds a ball from the next turn', () => {
    const f = new Field(stage([row({ 3: { kind: 'plus', hp: 1 } }), row({ 3: brick(50) })]));
    const ev = f.runTurn(UP);
    expect(ev.filter((e) => e.t === 'plus')).toHaveLength(1);
    expect(f.ballCount).toBe(2);
  });
  it('the wall drops one row per turn, feeding queued rows in at the top', () => {
    const f = new Field(stage([row({ 0: brick(99) }), row({ 6: brick(77) })], { visible: 1 }));
    expect(f.rowsLeft()).toBe(1);
    f.runTurn(UP);
    expect(f.grid[2]![0]?.hp).toBe(99);
    expect(f.grid[0]![6]?.hp).toBe(77);
    expect(f.rowsLeft()).toBe(0);
  });
  it('loses when a brick reaches the launch row, and revive clears the bottom rows', () => {
    const f = new Field(stage([row({ 0: brick(9999) })]));
    let turns = 0;
    while (f.state === 'aim' && turns++ < 20) f.runTurn(UP);
    expect(f.state).toBe('lost');
    expect(f.turn).toBe(ROWS - 2);
    const cleared = f.revive();
    expect(cleared).toEqual([[ROWS - 1, 0]]);
    expect(f.state).toBe('aim');
    expect(f.revives).toBe(1);
  });
  it('extra balls can be added mid stage', () => {
    const f = new Field(stage([row({ 3: brick(100) })], { balls: 4 }));
    expect(f.addBalls(2)).toBe(true);
    f.runTurn(UP);
    expect(f.grid[2]![3]?.hp).toBe(94);
  });
  it('recall ends the turn early', () => {
    const f = new Field(stage([row({ 3: brick(100) })], { balls: 30 }));
    f.shoot(UP);
    for (let i = 0; i < 20; i++) f.step();
    f.recall();
    f.step();
    expect(f.state).toBe('aim');
    expect(f.grid[2]![3]?.hp).toBe(100);
  });
  it('aim path stops at the first brick', () => {
    const f = new Field(stage([row({ 3: brick(5) })]));
    const path = f.aimPath(UP);
    expect(path).toHaveLength(2);
    expect(path[1]![0]).toBeCloseTo(3.5);
    expect(path[1]![1]).toBeGreaterThan(2.0);
    expect(path[1]![1]).toBeLessThan(2.4);
    expect(f.aimPath(0.5, 1).length).toBeGreaterThanOrEqual(3);
  });
});

describe('stages', () => {
  it('every stage 1–999 is well formed and repeatable', () => {
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      expect(makeStage(n)).toEqual(s);
      expect(s.balls).toBe(ballsAt(n));
      expect(s.power).toBe(powerAt(n));
      expect(s.rows.length).toBeGreaterThanOrEqual(3);
      expect(s.visible).toBeLessThanOrEqual(5);
      let bricks = 0;
      for (const r of s.rows) {
        expect(r).toHaveLength(COLS);
        expect(r.some((x) => !x || (x.kind !== 'brick' && x.kind !== 'bomb'))).toBe(true);
        for (const x of r)
          if (x) {
            expect(x.hp).toBeGreaterThan(0);
            if (x.kind === 'brick' || x.kind === 'bomb') bricks++;
          }
      }
      expect(bricks).toBeGreaterThan(0);
    }
  });
  it('balls, power and brick health all grow with the stage number', () => {
    expect(ballsAt(1)).toBe(8);
    expect(ballsAt(999)).toBe(40);
    expect(powerAt(999)).toBeGreaterThan(powerAt(100));
    const hp = (n: number) =>
      makeStage(n)
        .rows.flat()
        .reduce((s, x) => s + (x && x.kind === 'brick' ? x.hp : 0), 0);
    expect(hp(500)).toBeGreaterThan(hp(100) * 3);
    expect(tension(50)).toBeGreaterThan(tension(49));
    expect(tension(51)).toBeLessThan(tension(50));
  });
  it('endless rows always carry a +1 and scale with the turn', () => {
    const next = makeEndless(42);
    for (let t = 1; t < 60; t++) {
      const r = next(t);
      expect(r.filter((x) => x?.kind === 'plus')).toHaveLength(1);
      for (const x of r) if (x && x.kind === 'brick') expect([t, t * 2]).toContain(x.hp);
    }
    const f = new Field(null, makeEndless(7));
    let turns = 0;
    while (f.state === 'aim' && turns++ < 400) f.runTurn(1.2);
    expect(f.state).toBe('lost');
    expect(f.score).toBeGreaterThan(0);
  });
  it('a bot clears sampled stages within a few tries', () => {
    for (let n = 1; n <= MAX_STAGE; n += 83) {
      let won = false;
      for (let a = 1; a <= 6 && !won; a++) won = botPlay(n, a).state === 'won';
      expect(won, `stage ${n}`).toBe(true);
    }
  });
});
