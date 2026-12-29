import { describe, expect, it } from 'vitest';
import {
  ALARM_TURNS,
  COLS,
  Field,
  IDLE_STEPS,
  MIN_ANGLE,
  ROWS,
  clampAngle,
  isTarget,
  type BossDef,
  type BossType,
  type Cell,
  type Ev,
  type Face,
  type Kind,
  type MobType,
  type StageDef,
} from '../src/logic/field';
import { botPlay } from '../src/logic/bot';
import {
  CH2_FROM,
  ENDLESS_FROM,
  MAX_STAGE,
  MOB_FROM,
  TRAP_FROM,
  ballsAt,
  bossAt,
  bossTypeAt,
  chapterOf,
  dropsAt,
  introAt,
  makeEndless,
  makeStage,
  powerAt,
  rageAt,
  tension,
} from '../src/logic/stage';

const UP = Math.PI / 2;
const row = (cells: Record<number, Cell>): Cell[] =>
  Array.from({ length: COLS }, (_, c) => cells[c] ?? null);
const brick = (hp: number): Cell => ({ kind: 'brick', hp });
const item = (kind: Kind, hp = 1): Cell => ({ kind, hp });
const mob = (type: MobType, hp: number, over: Partial<NonNullable<Cell>> = {}): Cell => ({
  kind: 'mob',
  mob: type,
  hp,
  ...over,
});
function stage(rows: Cell[][], over: Partial<StageDef> = {}): StageDef {
  return { n: 1, balls: 1, power: 1, rows, visible: rows.length, par: 5, ...over };
}
function bossStage(
  type: BossType,
  hp: number,
  over: Partial<StageDef> = {},
  def: Partial<BossDef> = {},
): StageDef {
  return stage([], { boss: { type, hp, ...def }, ...over });
}
const of = <T extends Ev['t']>(ev: Ev[], t: T) =>
  ev.filter((e): e is Extract<Ev, { t: T }> => e.t === t);
/** 找到某个 id 现在在哪一格。 */
function where(f: Field, id: number): [number, number] | null {
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) if (f.grid[r]![c]?.id === id) return [r, c];
  return null;
}
const bossCells = (f: Field) => f.grid.flat().filter((b) => b?.kind === 'boss').length;
/** 直接给一格一次伤害（测某一面的盾）。 */
const poke = (f: Field, r: number, c: number, amount: number, face: Face | null) => {
  const ev: Ev[] = [];
  (
    f as unknown as { damage(r: number, c: number, a: number, ev: Ev[], face: Face | null): void }
  ).damage(r, c, amount, ev, face);
  return ev;
};

describe('Field basics', () => {
  it('places the first row nearest the player', () => {
    const f = new Field(stage([row({ 0: brick(1) }), row({ 1: brick(2) })]));
    expect(f.grid[2]![0]?.hp).toBe(1);
    expect(f.grid[1]![1]?.hp).toBe(2);
    expect(f.lowestRow()).toBe(2);
  });
  it('a ball shot straight up hits the brick above and comes back', () => {
    const f = new Field(stage([row({ 3: brick(3) })]));
    const ev = f.runTurn(UP);
    expect(of(ev, 'hit')).toHaveLength(1);
    expect(f.grid[2]![3]?.hp).toBe(2);
    expect(f.launchX).toBeCloseTo(3.5, 5);
    expect(f.turn).toBe(1);
  });
  it('breaks a brick and wins when nothing is left', () => {
    const f = new Field(stage([row({ 3: brick(1) })]));
    const ev = f.runTurn(UP);
    expect(ev.some((e) => e.t === 'break')).toBe(true);
    expect(ev.at(-1)?.t).toBe('won');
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
  it('is deterministic, including mobs, drops and boss actions', () => {
    for (const n of [37, 50, 57, 100]) {
      const run = () => {
        const f = new Field(makeStage(n));
        const log: Ev[] = [];
        for (let i = 0; i < 6 && f.state === 'aim'; i++) log.push(...f.runTurn(0.6 + i * 0.4));
        return JSON.stringify([f.grid, f.boss, log.length, f.launchX, f.score, f.fx, f.stock]);
      };
      expect(run()).toBe(run());
    }
  });
  it('a clone plays out exactly like the original', () => {
    const f = new Field(makeStage(60));
    f.runTurn(1.1);
    const g = f.clone();
    for (const a of [0.7, 1.9, 1.3]) {
      f.runTurn(a);
      g.runTurn(a);
    }
    expect(JSON.stringify([g.grid, g.boss, g.score])).toBe(
      JSON.stringify([f.grid, f.boss, f.score]),
    );
  });
  it('the first ball to land sets the next launch point', () => {
    const f = new Field(stage([row({ 0: brick(99) })], { balls: 3 }));
    const ev = f.runTurn(1.1);
    const lands = of(ev, 'land');
    expect(lands).toHaveLength(3);
    const first = lands.find((e) => e.first)!;
    expect(f.launchX).toBeCloseTo(Math.max(0.5, Math.min(COLS - 0.5, first.x)), 9);
  });
  it('a bomb brick damages its neighbours when it breaks, chaining through other bombs', () => {
    const f = new Field(
      stage([row({ 2: brick(5), 3: item('bomb'), 4: item('bomb'), 5: brick(9) })]),
    );
    const ev = f.runTurn(UP);
    expect(of(ev, 'boom')).toHaveLength(2);
    // 回合结束后整面墙下压了一行
    expect(f.grid[2]![2]?.hp).toBe(4);
    expect(f.grid[2]![5]?.hp).toBe(8);
    expect(f.grid[2]![3]).toBeNull();
    expect(f.grid[2]![4]).toBeNull();
  });
  it('the wall drops one row per turn, feeding queued rows in at the top', () => {
    const f = new Field(stage([row({ 0: brick(99) }), row({ 6: brick(77) })], { visible: 1 }));
    expect(f.rowsLeft()).toBe(1);
    const ev = f.runTurn(UP);
    expect(of(ev, 'shift')).toHaveLength(1);
    expect(f.grid[2]![0]?.hp).toBe(99);
    expect(f.grid[0]![6]?.hp).toBe(77);
    expect(f.rowsLeft()).toBe(0);
  });
  it('every object keeps its id while the wall moves', () => {
    const f = new Field(stage([row({ 0: brick(99) })]));
    const id = f.grid[1]![0]!.id;
    f.runTurn(UP);
    f.runTurn(UP);
    expect(where(f, id)).toEqual([3, 0]);
  });
  it('loses when a brick reaches the launch row, and revive clears the bottom rows', () => {
    const f = new Field(stage([row({ 0: brick(9999) })]));
    let turns = 0;
    let last: Ev[] = [];
    while (f.state === 'aim' && turns++ < 20) last = f.runTurn(UP);
    expect(f.state).toBe('lost');
    expect(last.slice(-2).map((e) => e.t)).toEqual(['turnEnd', 'lost']);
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

describe('pickups', () => {
  it('a row bolt hits the whole row once per pass and vanishes after the turn', () => {
    const f = new Field(
      stage([row({ 0: brick(9), 3: item('rowz'), 6: brick(9) }), row({ 3: brick(50) })]),
    );
    const ev = f.runTurn(UP);
    // 弹珠在闪电格里撞到上面的砖折回来，中途没离开过这一格，只算一次
    expect(of(ev, 'zap')).toHaveLength(1);
    expect(f.grid[3]![0]?.hp).toBe(8);
    expect(f.grid[3]![6]?.hp).toBe(8);
    expect(f.grid[3]![3]).toBeNull();
  });
  it('a column bolt hits everything in its column', () => {
    const f = new Field(stage([row({ 3: item('colz') }), row({ 3: brick(50) })]));
    f.runTurn(UP);
    // 穿过闪电 1 点 + 直接撞 1 次
    expect(f.grid[2]![3]?.hp).toBe(48);
  });
  it('a cross bolt hits its row and its column', () => {
    const f = new Field(stage([row({ 0: brick(9), 3: item('cross') }), row({ 3: brick(50) })]));
    const ev = f.runTurn(UP);
    expect(of(ev, 'zap').map((e) => e.kind)).toEqual(['rowz', 'colz']);
    expect(f.grid[3]![0]?.hp).toBe(8);
    expect(f.grid[2]![3]?.hp).toBe(48);
    expect(f.grid[3]![3]).toBeNull();
  });
  it('a +1 pickup adds a ball from the next turn', () => {
    const f = new Field(stage([row({ 3: item('plus') }), row({ 3: brick(50) })]));
    const ev = f.runTurn(UP);
    expect(of(ev, 'plus')).toHaveLength(1);
    expect(f.ballCount).toBe(2);
  });
  it('fire / pierce / freeze / blast are stockpiled, not triggered, when a ball touches them', () => {
    const f = new Field(
      stage(
        [
          row({ 3: item('fire') }),
          row({ 3: item('blast') }),
          row({ 3: item('fire') }),
          row({ 2: brick(50), 3: brick(50), 4: brick(50) }),
        ],
        { balls: 4, power: 2 },
      ),
    );
    expect(f.stock).toEqual({ fire: 0, pierce: 0, freeze: 0, blast: 0 });
    const ev = f.runTurn(UP);
    expect(of(ev, 'pickup').map((e) => e.kind)).toEqual(['fire', 'blast', 'fire']);
    expect(of(ev, 'armed')).toHaveLength(0);
    expect(of(ev, 'blast')).toHaveLength(0);
    expect(f.stock).toEqual({ fire: 2, pierce: 0, freeze: 0, blast: 1 });
    // 没炸、没翻倍：只有正上方那块被 4 颗弹珠各撞一下
    expect(f.fx).toEqual({ fire: false, pierce: false, freeze: false });
    expect(f.grid[2]![2]?.hp).toBe(50);
    expect(f.grid[2]![3]?.hp).toBe(50 - 4 * 2);
    // 不用就一直留着
    f.runTurn(UP);
    expect(f.stock.fire).toBe(2);
    expect(f.hitPower()).toBe(2);
  });
  it('useItem needs the aim state and stock; canUse says the same', () => {
    const f = new Field(stage([row({ 3: brick(50) })]));
    for (const k of ['fire', 'pierce', 'freeze', 'blast'] as const) {
      expect(f.canUse(k)).toBe(false);
      expect(f.useItem(k, 1, 3)).toBeNull();
    }
    f.stock.fire = 1;
    expect(f.canUse('fire')).toBe(true);
    f.shoot(UP);
    expect(f.canUse('fire')).toBe(false);
    expect(f.useItem('fire')).toBeNull();
    expect(f.stock.fire).toBe(1);
  });
  it('fire doubles the power of exactly the coming shot; twice in a turn is a no-op', () => {
    const f = new Field(stage([row({ 3: brick(50) })], { power: 2 }));
    f.stock.fire = 3;
    expect(f.useItem('fire')).toEqual([{ t: 'armed', kind: 'fire' }]);
    expect(f.stock.fire).toBe(2);
    expect(f.fx.fire).toBe(true);
    expect(f.hitPower()).toBe(4);
    expect(f.canUse('fire')).toBe(false);
    expect(f.useItem('fire')).toBeNull();
    expect(f.stock.fire).toBe(2);
    f.runTurn(UP);
    expect(f.grid[2]![3]?.hp).toBe(46);
    expect(f.fx.fire).toBe(false);
    expect(f.canUse('fire')).toBe(true);
    f.runTurn(UP);
    expect(f.grid[3]![3]?.hp).toBe(44);
    expect(f.stock.fire).toBe(2);
  });
  it('pierce lets the coming shot fly through bricks, hitting each once per pass', () => {
    const f = new Field(stage([row({ 3: brick(50) }), row({ 3: mob('shield', 50) })]));
    f.stock.pierce = 1;
    expect(f.useItem('pierce')).toEqual([{ t: 'armed', kind: 'pierce' }]);
    expect(f.fx.pierce).toBe(true);
    // 穿透回合：上去穿一次、撞到天花板折回来再穿一次；盾也挡不住
    const ev = f.runTurn(UP);
    expect(f.grid[3]![3]?.hp).toBe(48);
    expect(f.grid[2]![3]?.hp).toBe(48);
    expect(of(ev, 'block')).toHaveLength(0);
    expect(f.launchX).toBeCloseTo(3.5, 5);
    expect(f.fx.pierce).toBe(false);
    expect(f.stock.pierce).toBe(0);
    expect(f.useItem('pierce')).toBeNull();
  });
  it('fire and pierce can be used together in the same turn', () => {
    const f = new Field(stage([row({ 3: brick(50) })], { power: 2 }));
    f.stock.fire = 1;
    f.stock.pierce = 1;
    expect(f.useItem('fire')).not.toBeNull();
    expect(f.useItem('pierce')).not.toBeNull();
    expect(f.fx).toEqual({ fire: true, pierce: true, freeze: false });
    f.runTurn(UP);
    expect(f.grid[2]![3]?.hp).toBe(50 - 2 * 4);
  });
  it('piercing balls still bounce off steel', () => {
    const f = new Field(stage([row({ 3: item('steel') }), row({ 3: brick(50) })]));
    f.stock.pierce = 1;
    f.useItem('pierce');
    f.runTurn(UP);
    expect(f.grid[3]![3]?.kind).toBe('steel');
    expect(f.grid[2]![3]?.hp).toBe(50);
  });
  it('freeze stops the wall, the mobs and the alarms at the end of the coming turn', () => {
    const f = new Field(
      stage([row({ 0: mob('walker', 9, { dir: 1 }), 3: brick(50), 6: item('alarm', 9) })]),
    );
    f.stock.freeze = 1;
    expect(f.useItem('freeze')).toEqual([{ t: 'armed', kind: 'freeze' }]);
    expect(f.useItem('freeze')).toBeNull();
    const ev = f.runTurn(UP);
    expect(of(ev, 'frozen')).toHaveLength(1);
    expect(of(ev, 'shift')).toHaveLength(0);
    expect(f.grid[1]![3]?.hp).toBe(49);
    expect(f.grid[1]![0]?.mob).toBe('walker');
    expect(f.grid[1]![6]?.timer).toBe(ALARM_TURNS);
    expect(f.fx.freeze).toBe(false);
    f.runTurn(UP);
    expect(f.grid[2]![3]?.hp).toBe(48);
    expect(f.grid[2]![1]?.mob).toBe('walker');
  });
  it('blast damages the 3×3 around the chosen cell by power × balls × 0.5, at once', () => {
    const f = new Field(
      stage(
        [
          row({ 2: brick(50), 3: brick(50), 4: brick(50), 6: brick(50) }),
          row({ 3: mob('walker', 3, { drop: 'plus' }) }),
        ],
        { balls: 4, power: 2 },
      ),
    );
    f.stock.blast = 2;
    expect(f.useItem('blast')).toBeNull();
    expect(f.useItem('blast', ROWS - 1, 3)).toBeNull();
    expect(f.useItem('blast', 2, COLS)).toBeNull();
    expect(f.stock.blast).toBe(2);
    const ev = f.useItem('blast', 2, 3)!;
    expect(ev[0]).toEqual({ t: 'blast', r: 2, c: 3 });
    expect(f.stock.blast).toBe(1);
    expect(f.state).toBe('aim');
    expect(f.turn).toBe(0);
    expect(f.grid[2]![2]?.hp).toBe(46);
    expect(f.grid[2]![3]?.hp).toBe(46);
    expect(f.grid[2]![4]?.hp).toBe(46);
    expect(f.grid[2]![6]?.hp).toBe(50);
    expect(of(ev, 'hit')).toHaveLength(3);
    expect(of(ev, 'break').map((e) => e.mob)).toEqual(['walker']);
    expect(of(ev, 'drop').map((e) => e.kind)).toEqual(['plus']);
    expect(f.grid[1]![3]?.kind).toBe('plus');
    expect(of(ev, 'turnEnd')).toHaveLength(0);
    // 同一回合可以再炸一次（冷却归 UI 管）
    expect(f.useItem('blast', 2, 3)).not.toBeNull();
    expect(f.grid[2]![3]?.hp).toBe(42);
  });
  it('a blast that clears a finished stage wins it on the spot', () => {
    const f = new Field(stage([row({ 3: brick(2) })], { balls: 4, power: 1 }));
    f.stock.blast = 1;
    const ev = f.useItem('blast', 1, 2)!;
    expect(ev.map((e) => e.t)).toEqual(['blast', 'break', 'turnEnd', 'won']);
    expect(f.state).toBe('won');
    expect(f.turn).toBe(0);
    expect(f.useItem('blast', 1, 2)).toBeNull();
  });
  it('a blast counts a boss once and can kill it', () => {
    const f = new Field(bossStage('lattu', 10, { balls: 4, power: 2 }));
    f.stock.blast = 3;
    const B = f.boss!;
    const ev = f.useItem('blast', B.r + 1, B.c)!;
    expect(of(ev, 'bossHit')).toHaveLength(1);
    expect(B.hp).toBe(6);
    f.useItem('blast', B.r + 2, B.c + 2);
    expect(B.hp).toBe(2);
    const end = f.useItem('blast', B.r, B.c)!;
    expect(end.slice(-3).map((e) => e.t)).toEqual(['bossDie', 'turnEnd', 'won']);
    expect(f.state).toBe('won');
    expect(f.turn).toBe(0);
  });
  it('clone copies the stock and the pending effects', () => {
    const f = new Field(stage([row({ 3: brick(50) })]));
    f.stock.fire = 2;
    f.stock.blast = 1;
    f.useItem('fire');
    const c = f.clone();
    expect(c.stock).toEqual(f.stock);
    expect(c.fx.fire).toBe(true);
    c.useItem('blast', 1, 3);
    c.stock.fire = 0;
    expect(f.stock).toEqual({ fire: 1, pierce: 0, freeze: 0, blast: 1 });
    expect(f.grid[1]![3]?.hp).toBe(50);
  });
  it('a mob with a drop leaves that pickup in its cell, and it can be collected', () => {
    const f = new Field(
      stage([row({ 0: brick(999), 3: mob('walker', 1, { drop: 'plus' }) })], { balls: 2 }),
    );
    const ev = f.runTurn(UP);
    expect(of(ev, 'break')[0]).toMatchObject({ kind: 'mob', mob: 'walker' });
    expect(of(ev, 'drop')).toEqual([{ t: 'drop', r: 1, c: 3, kind: 'plus' }]);
    expect(of(ev, 'plus')).toHaveLength(1);
    expect(f.ballCount).toBe(3);
    expect(f.score).toBe(20);
  });
});

describe('turn length', () => {
  it('the stage is won the moment the last target breaks, without waiting for the balls', () => {
    const f = new Field(stage([row({ 3: brick(1) })], { balls: 30 }));
    f.shoot(UP);
    let steps = 0;
    while (f.state === 'fly') {
      f.step();
      steps++;
    }
    expect(f.state).toBe('won');
    expect(steps).toBeLessThan(120);
  });
  it('balls that hit nothing but steel for 6 seconds are recalled', () => {
    const f = new Field(stage([row({ 0: brick(99999) })]));
    // 第 3 行整行钢砖，把弹珠关在它上面：只能在钢砖和天花板之间空转
    for (let c = 0; c < COLS; c++) f.grid[3]![c] = { id: 900 + c, kind: 'steel', hp: 1, max: 1 };
    f.grid[1]![0] = null;
    f.grid[5]![0] = { id: 800, kind: 'brick', hp: 9, max: 9 };
    f.shoot(1);
    f.step();
    f.balls[0]!.y = 1.5;
    let steps = 0;
    while (f.state === 'fly' && steps < 30 * 120) {
      f.step();
      steps++;
    }
    expect(f.state).toBe('aim');
    expect(steps).toBeGreaterThan(IDLE_STEPS - 5);
    expect(steps).toBeLessThan(IDLE_STEPS + 5);
    expect(f.launchX).toBe(COLS / 2); // 没有弹珠落地，发射点不动
  });
});

describe('mobs', () => {
  it('a walker steps sideways each turn and turns round at the wall', () => {
    const f = new Field(stage([row({ 4: mob('walker', 999, { dir: 1 }) })]));
    const id = f.grid[1]![4]!.id;
    const ev = f.runTurn(UP);
    expect(of(ev, 'mobMove')[0]).toMatchObject({ id, fr: 2, fc: 4, r: 2, c: 5 });
    f.runTurn(UP);
    expect(where(f, id)).toEqual([3, 6]);
    expect(f.grid[3]![6]?.dir).toBe(-1); // 到墙边就把箭头掉过来
    f.runTurn(UP);
    expect(where(f, id)).toEqual([4, 5]);
  });
  it('a walker blocked by a brick turns round instead of moving', () => {
    const f = new Field(stage([row({ 0: mob('walker', 99, { dir: 1 }), 1: brick(99) })]));
    const ev = f.runTurn(UP);
    expect(of(ev, 'mobTurn')[0]).toMatchObject({ r: 2, c: 0, dir: -1 });
    expect(f.grid[2]![0]?.mob).toBe('walker');
  });
  it('a shield mob ignores hits on its bottom face but not sides, top, bolts or blasts', () => {
    const f = new Field(stage([row({ 3: item('colz') }), row({ 3: mob('shield', 50) })]));
    const ev = f.runTurn(UP);
    expect(of(ev, 'block')).toEqual([{ t: 'block', r: 1, c: 3, kind: 'mob' }]);
    expect(f.grid[2]![3]?.hp).toBe(49); // 只有闪电那一下
    expect(poke(f, 2, 3, 5, 'bottom')).toEqual([{ t: 'block', r: 2, c: 3, kind: 'mob' }]);
    poke(f, 2, 3, 5, 'left');
    poke(f, 2, 3, 5, 'right');
    poke(f, 2, 3, 5, 'top');
    poke(f, 2, 3, 5, null);
    expect(f.grid[2]![3]?.hp).toBe(29);
  });
  it('a splitter splits into two splitlets with a third of its health', () => {
    const f = new Field(stage([row({ 3: mob('splitter', 9) })], { power: 9 }));
    const ev = f.runTurn(UP);
    expect(of(ev, 'split')[0]?.cells).toEqual([
      [1, 2],
      [1, 4],
    ]);
    expect(f.state).toBe('aim');
    for (const c of [2, 4]) expect(f.grid[2]![c]).toMatchObject({ mob: 'splitlet', hp: 3, max: 3 });
    expect(f.solidCount()).toBe(2);
  });
  it('a healer heals its neighbours by 15% of their max, capped', () => {
    const f = new Field(
      stage([row({ 2: mob('healer', 100), 3: brick(100), 6: brick(100) })], { balls: 20 }),
    );
    poke(f, 1, 6, 30, null); // 不挨着治疗怪的不回血
    const ev = f.runTurn(UP);
    expect(of(ev, 'heal')[0]).toMatchObject({ r: 2, c: 2, cells: [[2, 3, 95]] });
    expect(f.grid[2]![3]?.hp).toBe(95);
    expect(f.grid[2]![6]?.hp).toBe(70);
    const g = new Field(stage([row({ 2: mob('healer', 100), 3: brick(100) })], { balls: 5 }));
    g.runTurn(UP);
    expect(g.grid[2]![3]?.hp).toBe(100);
  });
  it('a spawner lays a brick beside it every 2 turns', () => {
    const f = new Field(stage([row({ 3: mob('spawner', 100) })]));
    expect(f.grid[1]![3]?.timer).toBe(2);
    expect(of(f.runTurn(1.2), 'spawn')).toHaveLength(0);
    expect(f.grid[2]![3]?.timer).toBe(1);
    const ev = f.runTurn(1.2);
    expect(of(ev, 'spawn')[0]).toMatchObject({ r: 3, c: 3, tr: 3, tc: 2 });
    expect(f.grid[3]![2]).toMatchObject({ kind: 'brick', hp: 30 });
    expect(f.grid[3]![3]?.timer).toBe(2);
  });
  it('a hopper jumps an extra row down every 2 turns, but never onto the launch line', () => {
    const f = new Field(stage([row({ 0: mob('hopper', 999) })]));
    const id = f.grid[1]![0]!.id;
    f.runTurn(UP);
    expect(where(f, id)).toEqual([2, 0]);
    const ev = f.runTurn(UP);
    expect(of(ev, 'mobMove')[0]).toMatchObject({ mob: 'hopper', fr: 3, r: 4 });
    expect(where(f, id)).toEqual([4, 0]);
    f.runTurn(UP);
    f.runTurn(UP);
    expect(where(f, id)).toEqual([7, 0]);
    f.runTurn(UP); // 到第 8 行：下一格是发射线，不跳
    expect(where(f, id)).toEqual([8, 0]);
    expect(f.state).toBe('aim');
    f.runTurn(UP);
    expect(f.state).toBe('lost');
  });
  it('a hopper does not jump onto another brick', () => {
    const f = new Field(stage([row({ 0: brick(999) }), row({ 0: mob('hopper', 999) })]));
    f.runTurn(UP);
    f.runTurn(UP);
    expect(f.grid[3]![0]?.mob).toBe('hopper');
    expect(f.grid[4]![0]?.kind).toBe('brick');
  });
  it('a ghost flips between phased (balls pass through, immune) and solid every turn', () => {
    const f = new Field(
      stage([row({ 3: item('colz') }), row({ 3: mob('ghost', 5, { phased: true }) })]),
    );
    const id = f.grid[1]![3]!.id;
    let ev = f.runTurn(UP);
    expect(of(ev, 'hit')).toHaveLength(0);
    expect(of(ev, 'phase')[0]).toMatchObject({ id, phased: false });
    expect(f.grid[2]![3]).toMatchObject({ hp: 5, phased: false });
    expect(f.state).toBe('aim'); // 虚的时候也算没清完
    ev = f.runTurn(UP);
    expect(of(ev, 'hit')).toHaveLength(1);
    expect(f.grid[3]![3]).toMatchObject({ hp: 4, phased: true });
  });
  it('a phased ghost still loses the stage when it reaches the launch line', () => {
    const f = new Field(stage([row({ 0: mob('ghost', 9) })]));
    let n = 0;
    while (f.state === 'aim' && n++ < 20) f.runTurn(UP);
    expect(f.state).toBe('lost');
  });
});

describe('traps', () => {
  it('steel cannot be damaged and is not needed to win', () => {
    const f = new Field(stage([row({ 3: item('steel') })]));
    const ev = f.runTurn(UP);
    expect(of(ev, 'block')).toEqual([{ t: 'block', r: 1, c: 3, kind: 'steel' }]);
    expect(f.state).toBe('won');
    expect(poke(f, 1, 3, 1e9, null)).toEqual([]);
    expect(f.grid[1]![3]?.kind).toBe('steel');
  });
  it('steel crumbles on the launch line instead of losing the stage', () => {
    const f = new Field(stage([row({ 3: item('steel') }), row({ 0: brick(9999) })]));
    expect(f.lowestRow()).toBe(1);
    let crumbled: Ev[] = [];
    for (let i = 0; i < 7; i++) crumbled = f.runTurn(UP);
    expect(of(crumbled, 'crumble')).toEqual([{ t: 'crumble', r: ROWS - 1, c: 3, kind: 'steel' }]);
    expect(f.state).toBe('aim');
    expect(f.grid[ROWS - 1]![3]).toBeNull();
    f.runTurn(UP);
    expect(f.state).toBe('lost');
  });
  it('an alarm brick counts down and makes the wall drop an extra row when it rings', () => {
    const f = new Field(
      stage([row({ 6: item('alarm', 999) }), row({ 0: brick(5) }), row({ 1: brick(6) })], {
        visible: 1,
      }),
    );
    const id = f.grid[1]![6]!.id;
    f.grid[1]![6]!.timer = 2;
    let ev = f.runTurn(UP);
    expect(of(ev, 'alarmRing')).toHaveLength(0);
    expect(f.grid[2]![6]?.timer).toBe(1);
    ev = f.runTurn(UP);
    expect(of(ev, 'alarmRing')).toEqual([{ t: 'alarmRing', r: 2, c: 6 }]);
    expect(of(ev, 'shift')).toHaveLength(2);
    expect(where(f, id)).toEqual([4, 6]);
    expect(f.grid[4]![6]?.timer).toBe(ALARM_TURNS);
    expect(f.grid[2]![0]?.hp).toBe(5);
    expect(f.grid[1]![1]?.hp).toBe(6); // 多压的那一行也是从队列里来的
  });
  it('breaking the alarm stops it', () => {
    const f = new Field(stage([row({ 0: brick(999), 3: item('alarm', 1) })]));
    f.grid[1]![3]!.timer = 1;
    const ev = f.runTurn(UP);
    expect(of(ev, 'alarmRing')).toHaveLength(0);
    expect(of(ev, 'shift')).toHaveLength(1);
    expect(f.grid[2]![0]?.hp).toBe(999);
  });
  it('a well swallows balls (they do not land) and closes when full; it sinks with the wall', () => {
    const f = new Field(stage([row({ 3: item('well', 2) }), row({ 3: brick(50) })], { balls: 3 }));
    const ev = f.runTurn(UP);
    expect(of(ev, 'swallow').map((e) => e.left)).toEqual([1, 0]);
    expect(of(ev, 'wellClose')).toEqual([{ t: 'wellClose', r: 2, c: 3 }]);
    expect(of(ev, 'land')).toHaveLength(1);
    expect(f.grid[2]![3]?.hp).toBe(49);
    expect(f.ballCount).toBe(3);

    const g = new Field(stage([row({ 3: item('well', 9) }), row({ 0: brick(50) })], { balls: 2 }));
    g.launchX = 3.2;
    const ev2 = g.runTurn(UP);
    expect(of(ev2, 'land')).toHaveLength(0);
    expect(g.launchX).toBe(3.2);
    expect(g.grid[3]![3]).toMatchObject({ kind: 'well', hp: 7 });
    expect(g.solidCount()).toBe(1);
  });
});

describe('bosses', () => {
  it('a boss sits on the top rows; killing it wins the stage at once and crumbles the rest', () => {
    const f = new Field(
      bossStage('lattu', 3, { balls: 5, rows: [row({ 0: brick(999) })], visible: 1, loop: true }),
    );
    expect(f.boss).toMatchObject({ type: 'lattu', r: 0, c: 2, w: 2, h: 2, hp: 3, max: 3 });
    expect(bossCells(f)).toBe(4);
    const ev = f.runTurn(UP);
    const hits = of(ev, 'bossHit');
    expect(hits).toHaveLength(3);
    expect(hits[0]).toMatchObject({ dmg: 1, hp: 2, blocked: false, face: 'bottom' });
    expect(of(ev, 'bossDie')[0]).toMatchObject({ type: 'lattu', cells: [[1, 0]] });
    expect(ev.slice(-2).map((e) => e.t)).toEqual(['turnEnd', 'won']);
    expect(f.state).toBe('won');
    expect(f.turn).toBe(1);
    expect(f.grid.flat().every((b) => b === null)).toBe(true);
    expect(f.stars()).toBe(3);
  });
  it('clearing every brick does not win a boss stage, and the row queue loops', () => {
    const f = new Field(
      bossStage('dhaal', 999, {
        rows: [row({}), row({ 0: brick(1) }), row({ 6: brick(1) })],
        visible: 1,
        loop: true,
      }),
    );
    for (let i = 0; i < 5; i++) f.runTurn(UP);
    expect(f.state).toBe('aim');
    expect(f.grid.flat().filter((b) => b?.kind === 'brick')).toHaveLength(5);
  });
  it('the boss never descends: the wall slides in beside it', () => {
    const full = row(Object.fromEntries(Array.from({ length: COLS }, (_, c) => [c, brick(9999)])));
    const f = new Field(
      bossStage('dhaal', 999, { rows: [row({}), full, row({}), row({})], visible: 1, loop: true }),
    );
    f.runTurn(UP);
    expect(f.boss).toMatchObject({ r: 0, c: 2 });
    expect(f.grid[0]!.map((b) => b?.kind)).toEqual([
      'brick',
      'brick',
      'boss',
      'boss',
      'brick',
      'brick',
      'brick',
    ]);
    f.runTurn(UP);
    f.runTurn(UP);
    expect(bossCells(f)).toBe(4);
    expect(f.grid[0]![2]?.kind).toBe('boss');
    expect(f.grid[1]![3]?.kind).toBe('boss');
    expect(f.grid[2]![0]?.kind).toBe('brick');
  });
  it('things above a boss slip out underneath it when the wall drops', () => {
    const f = new Field(bossStage('chuha', 999, { rows: [row({})], visible: 1 }));
    // 把 Boss 挪到第 1–2 行，头顶放一块砖
    (f as unknown as { moveBoss(r: number, c: number, t: boolean, ev: Ev[]): void }).moveBoss(
      1,
      2,
      true,
      [],
    );
    f.grid[0]![2] = { id: 999, kind: 'brick', hp: 7, max: 7 };
    f.boss!.timer = 99;
    f.runTurn(MIN_ANGLE);
    expect(f.boss).toMatchObject({ r: 1, c: 2 });
    expect(where(f, 999)).toEqual([3, 2]);
    expect(bossCells(f)).toBe(4);
  });
  it('revive never removes the boss', () => {
    const f = new Field(
      bossStage('dhaal', 99999, { rows: [row({ 0: brick(99999) })], visible: 1 }),
    );
    let n = 0;
    while (f.state === 'aim' && n++ < 20) f.runTurn(UP);
    expect(f.state).toBe('lost');
    // 就算 Boss 在最下面几行也清不掉
    const cleared = f.revive();
    expect(cleared).toEqual([[ROWS - 1, 0]]);
    expect(bossCells(f)).toBe(4);
    expect(f.boss?.hp).toBeGreaterThan(0);
    expect(f.state).toBe('aim');
  });
  it('lattu rolls one column per turn, bouncing, and throws 2 bricks every 3 turns', () => {
    const f = new Field(bossStage('lattu', 99999));
    expect(f.boss).toMatchObject({ intent: 'throw', timer: 3 });
    const cols: number[] = [];
    let ev: Ev[] = [];
    for (let i = 0; i < 3; i++) {
      ev = f.runTurn(UP);
      cols.push(f.boss!.c);
      expect(of(ev, 'bossMove')[0]).toMatchObject({ teleport: false, r: 0 });
    }
    expect(cols).toEqual([3, 4, 5]);
    expect(f.boss!.dir).toBe(-1);
    const thrown = of(ev, 'bossAct').find((e) => e.act === 'throw')!;
    expect(thrown.cells).toHaveLength(2);
    for (const [r, c] of thrown.cells) {
      expect(f.grid[r]![c]?.kind).toBe('brick');
      expect(r).toBeGreaterThanOrEqual(2);
    }
    f.runTurn(UP);
    expect(f.boss!.c).toBe(4);
    expect(bossCells(f)).toBe(4);
  });
  it('lattu swaps places with whatever is in its way', () => {
    const g = new Field(bossStage('lattu', 99999));
    g.grid[0]![4] = { id: 500, kind: 'brick', hp: 7, max: 7 };
    g.boss!.timer = 99;
    g.runTurn(MIN_ANGLE);
    // 砖先被墙压到第 1 行，再被滚过来的 Boss 换到左边腾出来的那一列
    expect(g.boss!.c).toBe(3);
    expect(where(g, 500)).toEqual([1, 2]);
  });
  it('evolved lattu alternates throwing bricks and summoning walkers', () => {
    const f = new Field(bossStage('lattu', 99999, {}, { evolved: true }));
    expect(f.boss).toMatchObject({ evolved: true, intent: 'throw', timer: 2 });
    f.runTurn(UP);
    f.runTurn(UP);
    expect(f.boss!.intent).toBe('summon');
    f.runTurn(UP);
    const ev = f.runTurn(UP);
    const s = of(ev, 'bossAct').find((e) => e.act === 'summon')!;
    for (const [r, c] of s.cells) expect(f.grid[r]![c]?.mob).toBe('walker');
  });
  it('matka summons mobs every turn (walker / hopper in chapter 1)', () => {
    const f = new Field(bossStage('matka', 99999, { unit: 40 }));
    expect(f.boss).toMatchObject({ intent: 'summon', timer: 1 });
    const seen = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const ev = f.runTurn(UP);
      const acts = of(ev, 'bossAct').filter((e) => e.act === 'summon');
      expect(acts).toHaveLength(1);
      expect(acts[0]!.cells).toHaveLength(1 + (i % 2));
      for (const [r, c] of acts[0]!.cells) {
        const b = f.grid[r]![c]!;
        expect(b.kind).toBe('mob');
        expect(b.hp).toBeGreaterThan(0);
        seen.add(b.mob!);
      }
    }
    for (const m of seen) expect(['walker', 'hopper']).toContain(m);
  });
  it('matka in chapter 2 also summons shield mobs and ghosts', () => {
    const f = new Field(bossStage('matka', 99999, { chapter: 2, unit: 40 }, { evolved: true }));
    const seen = new Set<string>();
    for (let i = 0; i < 6 && f.state === 'aim'; i++)
      for (const b of (f.runTurn(UP), f.grid.flat())) if (b?.mob) seen.add(b.mob);
    expect([...seen].some((m) => m === 'shield' || m === 'ghost')).toBe(true);
  });
  it('dhaal blocks hits on its shielded face and rotates it every 2 turns', () => {
    const f = new Field(bossStage('dhaal', 1000));
    expect(f.boss).toMatchObject({ shieldFace: 'bottom', nextFace: 'left', intent: 'rotate' });
    let ev = f.runTurn(UP);
    expect(of(ev, 'bossHit')[0]).toMatchObject({ blocked: true, dmg: 0, face: 'bottom' });
    expect(f.boss!.hp).toBe(1000);
    // 闪电、爆炸不看盾
    poke(f, 1, 2, 10, null);
    expect(f.boss!.hp).toBe(990);
    expect(f.grid[0]![3]?.hp).toBe(990);
    ev = f.runTurn(UP);
    expect(of(ev, 'bossAct')[0]).toMatchObject({ act: 'rotate', face: 'left' });
    expect(f.boss).toMatchObject({ shieldFace: 'left', nextFace: 'right' });
    f.runTurn(UP);
    expect(f.boss!.hp).toBe(989);
    expect(poke(f, 1, 2, 10, 'left')[0]).toMatchObject({ blocked: true });
    expect(poke(f, 1, 3, 10, 'right')[0]).toMatchObject({ blocked: false });
  });
  it('evolved dhaal heals when it rotates', () => {
    const f = new Field(bossStage('dhaal', 1000, {}, { evolved: true }));
    poke(f, 1, 2, 500, null);
    f.runTurn(UP);
    const ev = f.runTurn(UP);
    expect(of(ev, 'bossAct').map((e) => e.act)).toEqual(['rotate', 'heal']);
    expect(f.boss!.hp).toBe(540);
  });
  it('chuha teleports every 2 turns and leaves wells behind', () => {
    const f = new Field(bossStage('chuha', 99999, { balls: 20 }));
    expect(f.boss).toMatchObject({ intent: 'teleport', timer: 2 });
    f.runTurn(UP);
    expect(f.boss).toMatchObject({ r: 0, c: 2, timer: 1 });
    const ev = f.runTurn(UP);
    const mv = of(ev, 'bossMove')[0]!;
    expect(mv).toMatchObject({ fr: 0, fc: 2, teleport: true });
    expect([mv.r, mv.c]).not.toEqual([0, 2]);
    expect(f.boss).toMatchObject({ r: mv.r, c: mv.c });
    expect(bossCells(f)).toBe(4);
    for (let r = mv.r; r < mv.r + 2; r++)
      for (let c = mv.c; c < mv.c + 2; c++) expect(f.grid[r]![c]?.kind).toBe('boss');
    const wells = of(ev, 'bossAct').find((e) => e.act === 'wells')!;
    expect(wells.cells).toHaveLength(1);
    for (const [r, c] of wells.cells) {
      expect(f.grid[r]![c]).toMatchObject({ kind: 'well', hp: 3 });
      expect(r).toBeLessThan(2);
      expect(c === 2 || c === 3).toBe(true);
    }
  });
  it('raddi throws junk (1 steel + 2 bricks) every 2 turns and summons in phase 2', () => {
    const f = new Field(bossStage('raddi', 1000, { unit: 40 }));
    expect(f.boss).toMatchObject({ w: 3, h: 3, c: 2, r: 0, intent: 'junk', timer: 2 });
    expect(bossCells(f)).toBe(9);
    f.runTurn(MIN_ANGLE);
    const ev = f.runTurn(MIN_ANGLE);
    const junk = of(ev, 'bossAct').find((e) => e.act === 'junk')!;
    expect(junk.cells.map(([r, c]) => f.grid[r]![c]!.kind).sort()).toEqual([
      'brick',
      'brick',
      'steel',
    ]);
    expect(of(ev, 'bossAct').some((e) => e.act === 'summon')).toBe(false);
    const hp = f.boss!.hp;
    const ph = poke(f, 2, 3, hp - 499, null);
    expect(of(ph, 'bossPhase')).toEqual([{ t: 'bossPhase', phase: 2 }]);
    expect(f.boss!.phase).toBe(2);
    f.boss!.hp = 1e9; // 别在测试里把它打死
    const ev2 = f.runTurn(MIN_ANGLE);
    expect(of(ev2, 'bossAct').filter((e) => e.act === 'summon')).toHaveLength(1);
  });
  it('jaadugar cycles summon → teleport → shield → wells, faster in later phases', () => {
    const f = new Field(bossStage('jaadugar', 900, { unit: 4, balls: 10 }));
    const B = f.boss!;
    expect(B).toMatchObject({ w: 3, h: 3, intent: 'summon', timer: 3, phase: 1 });
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      B.timer = 1; // 不等了，直接看招式顺序
      order.push(B.intent!);
      const ev = f.runTurn(MIN_ANGLE);
      if (order.at(-1) === 'teleport') expect(of(ev, 'bossMove')[0]?.teleport).toBe(true);
      if (order.at(-1) === 'shield') {
        expect(B.immune).toBe(1);
        expect(poke(f, B.r + 2, B.c, 50, null)[0]).toMatchObject({ blocked: true, dmg: 0 });
      }
      if (order.at(-1) === 'wells') {
        expect(B.immune).toBe(0);
        const w = of(ev, 'bossAct').find((e) => e.act === 'wells')!;
        for (const [r, c] of w.cells) expect(f.grid[r]![c]?.kind).toBe('well');
      }
    }
    expect(order).toEqual(['summon', 'teleport', 'shield', 'wells']);
    expect(B.intent).toBe('summon');
    expect(B.timer).toBe(3);
    expect(bossCells(f)).toBe(9);
    expect(of(poke(f, B.r + 2, B.c, 301, null), 'bossPhase')).toEqual([
      { t: 'bossPhase', phase: 2 },
    ]);
    expect(B.timer).toBe(1);
    expect(of(poke(f, B.r + 2, B.c, 300, null), 'bossPhase')).toEqual([
      { t: 'bossPhase', phase: 3 },
    ]);
    f.runTurn(MIN_ANGLE);
    expect(B.timer).toBe(1); // 第三阶段每回合出一招
  });
  it('a bolt or bomb next to a boss only counts once however many of its cells it covers', () => {
    const f = new Field(bossStage('raddi', 1000, { rows: [row({ 0: item('rowz') })], visible: 1 }));
    f.launchX = 0.5;
    const ev = f.runTurn(UP);
    // 上去一次、下来一次，各穿过一回闪电；每回 Boss 只挨一下（它在这一行占 3 格）
    expect(of(ev, 'zap')).toHaveLength(2);
    expect(f.boss!.hp).toBe(998);
  });
  it('a boss that is not killed in time rages: the wall drops two rows a turn', () => {
    const f = new Field(
      bossStage(
        'dhaal',
        99999,
        { rows: [row({}), row({ 0: brick(5) })], visible: 1, loop: true },
        {
          rageAt: 2,
        },
      ),
    );
    expect(f.boss).toMatchObject({ rage: false, rageIn: 2 });
    expect(of(f.runTurn(UP), 'shift')).toHaveLength(1);
    const ev = f.runTurn(UP);
    expect(of(ev, 'bossAct').some((e) => e.act === 'rage')).toBe(true);
    expect(f.boss).toMatchObject({ rage: true, rageIn: 0 });
    expect(of(f.runTurn(UP), 'shift')).toHaveLength(2);
  });
});

describe('stages', () => {
  it('there are 100 stages in two chapters with bosses every 10', () => {
    expect(MAX_STAGE).toBe(100);
    expect(CH2_FROM).toBe(51);
    expect(ENDLESS_FROM).toBe(10);
    expect([1, 50, 51, 100].map(chapterOf)).toEqual([1, 1, 2, 2]);
    for (let n = 1; n <= MAX_STAGE; n++) {
      const want = n === 100 ? 'final' : n === 50 ? 'big' : n % 10 === 0 ? 'mini' : null;
      expect(bossAt(n)).toBe(want);
      expect(bossTypeAt(n) === null).toBe(want === null);
    }
    expect([10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map(bossTypeAt)).toEqual([
      'lattu',
      'matka',
      'dhaal',
      'chuha',
      'raddi',
      'lattu',
      'matka',
      'dhaal',
      'chuha',
      'jaadugar',
    ]);
    expect(bossAt(0)).toBeNull();
    expect(bossAt(110)).toBeNull();
    expect(rageAt(10)).toBeLessThan(rageAt(50));
    expect(rageAt(50)).toBeLessThan(rageAt(100));
  });
  it('the drop table changes every 10 stages and chapter 2 has its own', () => {
    expect(dropsAt(1)).toEqual(['plus', 'rowz', 'colz']);
    expect(dropsAt(15)).toContain('cross');
    expect(dropsAt(25)).toContain('fire');
    expect(dropsAt(35)).toContain('freeze');
    expect(dropsAt(45)).toContain('blast');
    expect(dropsAt(55)).toEqual(['plus', 'cross', 'pierce']);
    expect(dropsAt(65)).toContain('fire');
    expect(dropsAt(75)).toContain('freeze');
    expect(dropsAt(85)).toContain('blast');
    expect(dropsAt(100)).toEqual(dropsAt(81));
    // 第 21、41 关让给新小怪登场，新道具晚一关出
    expect(dropsAt(21)).not.toContain('fire');
    expect(dropsAt(22)).toContain('fire');
    expect(dropsAt(41)).not.toContain('blast');
    expect(dropsAt(42)).toContain('blast');
    for (let n = 1; n <= 50; n++) expect(dropsAt(n)).not.toContain('pierce');
    for (let n = 51; n <= 100; n++) expect(dropsAt(n)).not.toContain('rowz');
  });
  it('every stage 1–100 is well formed and repeatable', () => {
    const firstSeen: Record<string, number> = {};
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      expect(makeStage(n)).toEqual(s);
      expect(s.balls).toBe(ballsAt(n));
      expect(s.power).toBe(powerAt(n));
      expect(s.chapter).toBe(chapterOf(n));
      expect(s.drops).toEqual(dropsAt(n));
      expect(s.intro ?? null).toBe(bossAt(n) ? null : introAt(n));
      expect(s.rows.length).toBeGreaterThanOrEqual(3);
      expect(s.visible).toBeLessThanOrEqual(5);
      expect(s.unit).toBeGreaterThan(0);
      let targets = 0;
      for (const r of s.rows) {
        expect(r).toHaveLength(COLS);
        // 每行至少有一个不挡弹珠的缝
        expect(
          r.some((x) => !x || !['brick', 'bomb', 'steel', 'alarm', 'mob'].includes(x.kind)),
        ).toBe(true);
        expect(r.filter((x) => x?.kind === 'steel').length).toBeLessThanOrEqual(1);
        for (const x of r) {
          if (!x) continue;
          expect(x.hp).toBeGreaterThan(0);
          expect(x.kind).not.toBe('boss');
          if (['brick', 'bomb', 'alarm', 'mob'].includes(x.kind)) targets++;
          const key = x.kind === 'mob' ? x.mob! : x.kind;
          firstSeen[key] ??= n;
          if (x.kind === 'mob') {
            expect(x.mob).not.toBe('splitlet');
            expect(n).toBeGreaterThanOrEqual(MOB_FROM[x.mob as keyof typeof MOB_FROM]);
            if (x.drop) expect(dropsAt(n)).toContain(x.drop);
          } else expect(x.drop).toBeUndefined();
          if (x.kind === 'steel' || x.kind === 'well' || x.kind === 'alarm')
            expect(n).toBeGreaterThanOrEqual(TRAP_FROM[x.kind]);
          if (!['brick', 'bomb', 'steel', 'alarm', 'mob', 'well', 'plus'].includes(x.kind))
            expect(dropsAt(n)).toContain(x.kind);
        }
      }
      expect(targets).toBeGreaterThan(0);
      if (bossAt(n)) {
        expect(s.boss?.type).toBe(bossTypeAt(n));
        expect(s.boss?.hp).toBeGreaterThan(s.balls * s.power * 5);
        expect(s.boss?.rageAt).toBe(rageAt(n));
        expect(!!s.boss?.evolved).toBe(n > 50 && n < 100);
        expect(s.loop).toBe(true);
        const f = new Field(s);
        expect(f.boss?.w).toBe(bossAt(n) === 'mini' ? 2 : 3);
      } else {
        expect(s.boss).toBeUndefined();
        expect(s.loop).toBeUndefined();
      }
      // 开局摆出来的东西不能已经压在发射线上
      expect(new Field(s).lowestRow()).toBeLessThan(ROWS - 3);
    }
    // 每样东西都在说好的那一关第一次出现
    for (const [key, from] of Object.entries({ ...MOB_FROM, ...TRAP_FROM }))
      expect(firstSeen[key], key).toBe(from);
    expect(firstSeen.bomb).toBe(12);
    expect(firstSeen.cross).toBe(11);
    expect(firstSeen.fire).toBe(22);
    expect(firstSeen.freeze).toBe(31);
    expect(firstSeen.blast).toBe(42);
    expect(firstSeen.pierce).toBe(51);
  });
  it('introAt names what a stage introduces, and that thing is on screen at the start', () => {
    const intros: Record<number, string> = {};
    for (let n = 1; n <= MAX_STAGE; n++) {
      const k = introAt(n);
      if (k) intros[n] = k;
    }
    expect(intros).toEqual({
      2: 'plus',
      4: 'rowz',
      6: 'walker',
      8: 'steel',
      11: 'cross',
      12: 'bomb',
      13: 'shield',
      16: 'well',
      21: 'splitter',
      22: 'fire',
      24: 'alarm',
      27: 'healer',
      31: 'freeze',
      33: 'hopper',
      41: 'spawner',
      42: 'blast',
      51: 'pierce',
      55: 'ghost',
    });
    for (const [n, key] of Object.entries(intros)) {
      const f = new Field(makeStage(Number(n)));
      const onScreen = f.grid.flat().filter((b) => b && (b.mob ?? b.kind) === key).length;
      expect(onScreen, `stage ${n} ${key}`).toBeGreaterThanOrEqual(1);
      // 新小怪登场那一关很温和：全关只有两只新的
      if (key in MOB_FROM) {
        const all = makeStage(Number(n))
          .rows.flat()
          .filter((x) => x?.kind === 'mob');
        expect(all.filter((x) => x!.mob === key)).toHaveLength(2);
        expect(all.length).toBeLessThanOrEqual(3);
      }
    }
  });
  it('balls, power and brick health all grow with the stage number', () => {
    expect(ballsAt(1)).toBe(8);
    expect(ballsAt(100)).toBe(40);
    expect(powerAt(1)).toBe(1);
    expect(powerAt(100)).toBeGreaterThanOrEqual(5);
    for (let n = 2; n <= MAX_STAGE; n++) {
      expect(ballsAt(n)).toBeGreaterThanOrEqual(ballsAt(n - 1));
      expect(powerAt(n)).toBeGreaterThanOrEqual(powerAt(n - 1));
    }
    const hp = (n: number) =>
      makeStage(n)
        .rows.flat()
        .reduce((s, x) => s + (x && x.kind === 'brick' ? x.hp : 0), 0);
    expect(hp(95)).toBeGreaterThan(hp(15) * 5);
    expect(tension(49)).toBeGreaterThan(tension(48));
    expect(tension(51)).toBeLessThan(tension(49));
  });
  it('chapter 2 has more mobs per stage than chapter 1', () => {
    const mobs = (from: number, to: number) => {
      let m = 0;
      for (let n = from; n <= to; n++)
        if (!bossAt(n))
          m += makeStage(n)
            .rows.flat()
            .filter((x) => x?.kind === 'mob').length;
      return m;
    };
    expect(mobs(51, 100)).toBeGreaterThan(mobs(1, 50) * 1.5);
  });
  it('endless rows always carry a +1 and scale with the turn', () => {
    const next = makeEndless(42);
    for (let t = 1; t < 60; t++) {
      const r = next(t);
      expect(r.filter((x) => x?.kind === 'plus')).toHaveLength(1);
      for (const x of r) {
        if (x && x.kind === 'brick') expect([t, t * 2]).toContain(x.hp);
        if (x && x.kind === 'mob') expect(t).toBeGreaterThan(10);
      }
    }
    const f = new Field(null, makeEndless(7));
    let turns = 0;
    while (f.state === 'aim' && turns++ < 400) f.runTurn(1.2);
    expect(f.state).toBe('lost');
    expect(f.score).toBeGreaterThan(0);
  });
  it('a bot clears sampled stages, and every boss, within its retry cap', () => {
    for (const n of [1, 5, 9, 16, 27, 33, 41, 49, 55, 68, 77, 89, 99]) {
      let won = false;
      for (let a = 1; a <= 6 && !won; a++) won = botPlay(n, a).state === 'won';
      expect(won, `stage ${n}`).toBe(true);
    }
    for (let n = 10; n <= MAX_STAGE; n += 10) {
      let won = false;
      let f = botPlay(n, 1);
      for (let a = 1; a <= 12 && !won; a++) {
        f = botPlay(n, a);
        won = f.state === 'won';
      }
      expect(won, `boss ${n}`).toBe(true);
      expect(f.boss?.hp).toBe(0);
      expect(f.grid.flat().some(isTarget)).toBe(false);
    }
  }, 120000);
});

describe('first two stages are forgiving', () => {
  it('the wall only comes down every second turn on stages 1 and 2', () => {
    expect(makeStage(1).dropEvery).toBe(2);
    expect(makeStage(2).dropEvery).toBe(2);
    expect(makeStage(3).dropEvery).toBeUndefined();
    const lowest = (f: Field) => Math.max(...f.grid.map((row, r) => (row.some(isTarget) ? r : -1)));
    // 砖换成打不掉的，只看墙往下走了几行
    const def = makeStage(1);
    const rows = def.rows.map((row) => row.map((c) => (c ? { ...c, hp: 9999 } : c)));
    const f = new Field({ ...def, rows });
    const start = lowest(f);
    f.runTurn(MIN_ANGLE);
    expect(lowest(f)).toBe(start);
    f.runTurn(MIN_ANGLE);
    expect(lowest(f)).toBe(start + 1);
  });
  it('a player who fires in random directions still clears them', () => {
    for (const n of [1, 2]) {
      let won = 0;
      for (let seed = 1; seed <= 40; seed++) {
        let s = seed * 7919 + n;
        const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
        const f = new Field(makeStage(n));
        while (f.state === 'aim' && f.turn < 80) f.runTurn(Math.PI / 2 + (rnd() * 2 - 1));
        if (f.state === 'won') won++;
      }
      if (won < 36) throw new Error(`stage ${n}: random player won only ${won}/40`);
    }
  });
});
