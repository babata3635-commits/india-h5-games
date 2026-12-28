import { describe, expect, it } from 'vitest';
import { Bot, botEndless, botPlay } from '../src/logic/bot';
import {
  BLINK_TIME,
  COUNTDOWN,
  DT,
  INVULN,
  KINDS,
  MAX_CHARGES,
  NITRO_TIME,
  Race,
  SCORE,
  START_Z,
  STUN,
  VMAX,
  VMAX_NITRO,
  V_OFFROAD,
  starsFor,
  type Ev,
  type Input,
  type RivalDef,
  type StageDef,
  type Vehicle,
  type VehicleKind,
} from '../src/logic/race';
import {
  BOSS_EVERY,
  ENDLESS_FROM,
  INTRO,
  MAX_STAGE,
  bossAt,
  lengthAt,
  makeEndless,
  makeStage,
  tension,
  zoneAt,
} from '../src/logic/stage';
import { RUNOFF, SEG_LEN, SPRITES, Track, straightDef, type TrackDef } from '../src/logic/track';

/** 一条平直、没车、没对手的路。 */
const stage = (over: Partial<StageDef> = {}): StageDef => ({
  n: 1,
  seed: 7,
  track: straightDef(3000),
  traffic: { density: 0, speed: 1, kinds: { car: 1 }, laneChange: 0 },
  rivals: [],
  rubber: 0,
  boss: null,
  endless: null,
  ...over,
});
const rival = (over: Partial<RivalDef> = {}): RivalDef => ({
  name: 'Raju',
  color: 1,
  top: 40,
  corner: 0.7,
  react: 0.3,
  mistake: 0,
  ...over,
});
/** 一整段都是同一个弯度 / 坡度的路。 */
const bend = (curve: number, hill = 0): TrackDef => ({
  seed: 1,
  lanes: 3,
  chunks: [{ zone: 'fields', pieces: [{ enter: 10, hold: 400, leave: 10, curve, hill }] }],
});
let vid = 9000;
/** 往路上放一辆车。x 默认是车道中心。 */
function put(r: Race, kind: VehicleKind, z: number, lane: number, speed: number): Vehicle {
  const v: Vehicle = {
    id: vid++,
    kind,
    z,
    x: r.track.laneX(lane),
    speed,
    blink: 0,
    cruise: speed,
    lane,
    toLane: lane,
    lcT: 0,
    lcCd: 1e9,
    passed: false,
  };
  r.traffic.push(v);
  r.traffic.sort((a, b) => a.z - b.z);
  return v;
}
/** 跳过倒计时。 */
function started(st: StageDef) {
  const r = new Race(st);
  while (r.state === 'countdown') r.step();
  return r;
}
/** 跑 secs 秒，收集事件。 */
function run(r: Race, secs: number, input: Input | ((r: Race) => Input) = { steer: 0 }) {
  const evs: Ev[] = [];
  for (let i = 0; i < Math.round(secs / DT); i++)
    evs.push(...r.step(typeof input === 'function' ? input(r) : input));
  return evs;
}
/** 简单的保持横向位置：朝目标 x 打方向。 */
const hold = (x: number) => (r: Race) => ({
  steer: Math.max(-1, Math.min(1, (x - r.player.x) * 8)),
});
const of = <T extends Ev['t']>(evs: Ev[], t: T) =>
  evs.filter((e): e is Extract<Ev, { t: T }> => e.t === t);

describe('开局', () => {
  it('倒计时 3 2 1 go，期间谁也不动', () => {
    const r = new Race(stage({ rivals: [rival()] }));
    const evs: Ev[] = [];
    let steps = 0;
    while (r.state === 'countdown') {
      evs.push(...r.step({ steer: 1, nitro: true }));
      steps++;
    }
    expect(evs.map((e) => (e.t === 'countdown' ? e.n : e.t))).toEqual([3, 2, 1, 'go']);
    expect(steps).toBe(COUNTDOWN * 60);
    expect(r.player.z).toBe(START_Z);
    expect(r.player.x).toBe(r.track.laneX(0));
    expect(r.riders[1]!.speed).toBe(0);
    expect(r.time).toBe(0);
    expect(r.nitro).toBe(1);
  });

  it('同一关 + 同样的输入，结果完全一样', () => {
    const play = () => {
      const r = new Race(makeStage(37));
      const bot = new Bot(5);
      const log: string[] = [];
      for (let i = 0; i < 60 * 40; i++)
        for (const e of r.step(bot.think(r))) log.push(JSON.stringify(e));
      return JSON.stringify([r.riders, r.traffic.slice(0, 30), r.score, r.nitro, log]);
    };
    expect(play()).toBe(play());
  });
});

describe('玩家的车', () => {
  it('自动加速到极速，不会超', () => {
    const r = started(stage());
    run(r, 2);
    expect(r.player.speed).toBeGreaterThan(20);
    expect(r.player.speed).toBeLessThan(VMAX);
    run(r, 8);
    expect(r.player.speed).toBeCloseTo(VMAX, 5);
    expect(r.kmh).toBe(180);
    expect(r.distance).toBeGreaterThan(300);
  });

  it('打方向会横移，输入越界 / NaN 不出事', () => {
    const r = started(stage());
    run(r, 2);
    const x0 = r.player.x;
    run(r, 0.3, { steer: 5 });
    expect(r.player.x).toBeGreaterThan(x0 + 0.2);
    expect(r.player.lean).toBeGreaterThan(0.8);
    expect(r.player.lean).toBeLessThanOrEqual(1);
    const x1 = r.player.x;
    run(r, 0.3, { steer: -1 });
    expect(r.player.x).toBeLessThan(x1);
    run(r, 0.5, { steer: NaN });
    expect(Number.isFinite(r.player.x)).toBe(true);
    expect(Math.abs(r.player.lean)).toBeLessThan(0.05);
  });

  it('高速过弯不压方向会被甩到外侧，压住就能守住车道', () => {
    const lazy = started(stage({ track: bend(5) }));
    run(lazy, 1, hold(0));
    run(lazy, 6);
    // 右弯：被甩向左边，冲出路面
    expect(lazy.player.x).toBeLessThan(-1);
    expect(lazy.drift).toBeGreaterThan(0);

    const good = started(stage({ track: bend(5) }));
    run(good, 8, hold(0));
    expect(Math.abs(good.player.x)).toBeLessThan(0.15);
    expect(good.player.speed).toBeGreaterThan(VMAX - 1);
    // 压弯：车身一直往右倾
    expect(good.player.lean).toBeGreaterThan(0.3);
  });

  it('开上路肩会掉速，回到路上恢复', () => {
    const r = started(stage());
    run(r, 6);
    const evs = run(r, 3, { steer: 1 });
    expect(of(evs, 'offroad')[0]).toMatchObject({ on: true });
    expect(r.player.offroad).toBe(true);
    expect(r.player.x).toBeCloseTo(r.track.xLimit, 5);
    expect(r.player.speed).toBeLessThanOrEqual(V_OFFROAD + 0.01);
    const back = run(r, 10, hold(0));
    expect(of(back, 'offroad')[0]).toMatchObject({ on: false });
    expect(r.player.speed).toBeGreaterThan(VMAX - 2);
  });

  it('上坡慢一点，下坡不会超过极速', () => {
    const up = started(stage({ track: bend(0, 200) }));
    const flat = started(stage());
    const down = started(stage({ track: bend(0, -200) }));
    for (const r of [up, flat, down]) run(r, 6);
    expect(up.player.z).toBeLessThan(flat.player.z);
    expect(down.player.z).toBeGreaterThanOrEqual(flat.player.z);
    expect(down.player.speed).toBeLessThanOrEqual(VMAX);
    expect(up.track.heightAt(up.player.z)).toBeGreaterThan(5);
  });
});

describe('撞车', () => {
  it('追尾：掉速、硬直（转向变钝）、无敌，过后恢复', () => {
    const r = started(stage());
    run(r, 5, hold(r.track.laneX(1)));
    const v = put(r, 'truck', r.player.z + 60, 1, 15);
    const evs = run(r, 2.5, hold(r.track.laneX(1)));
    const c = of(evs, 'crash');
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({
      rider: 0,
      with: 'traffic',
      what: 'truck',
      otherId: v.id,
      hard: false,
    });
    expect(r.stats.crashes).toBe(1);
    // 再撞一次看细节
    const r2 = started(stage());
    run(r2, 5, hold(r2.track.laneX(1)));
    put(r2, 'truck', r2.player.z + 20, 1, 15);
    let hit = false;
    while (!hit) hit = r2.step().some((e) => e.t === 'crash');
    expect(r2.player.speed).toBeLessThanOrEqual(15 * 0.6 + 0.01);
    expect(r2.player.crashed).toBeCloseTo(STUN, 5);
    expect(r2.player.invuln).toBeCloseTo(INVULN, 5);
    // 硬直中打满方向，横移比平时慢得多
    const x0 = r2.player.x;
    run(r2, 0.5, { steer: 1 });
    const stunned = r2.player.x - x0;
    run(r2, STUN + INVULN);
    expect(r2.player.crashed).toBe(0);
    const x1 = r2.player.x;
    run(r2, 0.5, { steer: -1 });
    expect(x1 - r2.player.x).toBeGreaterThan(stunned * 2);
  });

  it('无敌时可以穿车；无敌到点时还和车叠着就顺延，不会原地连撞', () => {
    const r = started(stage());
    run(r, 8, hold(r.track.laneX(1)));
    // 一辆和玩家一样快的车，正好叠在玩家身上
    put(r, 'bus', r.player.z, 1, VMAX);
    r.player.invuln = 0.3;
    const evs = run(r, 5, hold(r.track.laneX(1)));
    expect(of(evs, 'crash')).toHaveLength(0);
    expect(r.player.invuln).toBeGreaterThan(0);
    // 让开之后无敌结束
    run(r, 2, hold(r.track.laneX(2)));
    expect(r.player.invuln).toBe(0);
    // 追尾之后不躲：趁无敌从车里穿过去，只撞一次
    const v = put(r, 'truck', r.player.z + 40, 2, 15);
    const again = run(r, 6, hold(r.track.laneX(2)));
    expect(of(again, 'crash')).toHaveLength(1);
    expect(r.player.z).toBeGreaterThan(v.z + 20);
  });

  it('护盾挡掉一次撞车，不掉速', () => {
    const r = started(stage());
    r.addShield();
    expect(r.shield).toBe(1);
    run(r, 5, hold(r.track.laneX(1)));
    put(r, 'car', r.player.z + 40, 1, 20);
    put(r, 'car', r.player.z + 260, 1, 20);
    const evs = run(r, 1.5, hold(r.track.laneX(1)));
    expect(of(evs, 'shieldPop')).toHaveLength(1);
    expect(of(evs, 'shieldPop')[0]).toMatchObject({ with: 'traffic', what: 'car', left: 0 });
    expect(of(evs, 'crash')).toHaveLength(0);
    expect(r.shield).toBe(0);
    expect(r.stats.crashes).toBe(0);
    expect(r.player.speed).toBeGreaterThan(VMAX - 1);
    // 第二辆没有护盾了
    const more = run(r, 8, hold(r.track.laneX(1)));
    expect(of(more, 'crash')).toHaveLength(1);
  });

  it('路肩上撞到路边的东西是重摔；灌木没事；在路上不会撞到', () => {
    const mk = (kind: 'tree' | 'bush', x: number) => {
      const r = started(stage());
      run(r, 4, hold(x));
      const seg = r.track.segmentAt(r.player.z + 40);
      seg.sprites.push({ kind, x: 1.3 }, { kind, x: 1.3 });
      return { r, evs: run(r, 3, hold(x)), seg };
    };
    const a = mk('tree', 1.3);
    const c = of(a.evs, 'crash');
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ with: 'roadside', what: 'tree', hard: true, otherId: a.seg.i });
    expect(a.r.stats.crashes).toBe(1);
    expect(of(mk('bush', 1.3).evs, 'crash')).toHaveLength(0);
    expect(of(mk('tree', 0.9).evs, 'crash')).toHaveLength(0);
    expect(SPRITES.bush.solid).toBe(false);
  });
});

describe('氮气', () => {
  it('点一下用掉一格，加速 NITRO_TIME 秒', () => {
    const r = started(stage());
    run(r, 8);
    const on = r.step({ steer: 0, nitro: true });
    expect(of(on, 'nitroOn')).toHaveLength(1);
    expect(r.nitro).toBeLessThan(1);
    expect(r.nitroOn).toBe(true);
    expect(r.player.nitro).toBe(true);
    expect(r.points).toBe(SCORE.nitro);
    const evs = run(r, NITRO_TIME - 0.1, { steer: 0, nitro: true });
    expect(of(evs, 'nitroOn')).toHaveLength(0);
    expect(r.player.speed).toBeGreaterThan(VMAX + 10);
    expect(r.player.speed).toBeLessThanOrEqual(VMAX_NITRO);
    const off = run(r, 0.2);
    expect(of(off, 'nitroOff')).toHaveLength(1);
    // 没气了点不出来；速度慢慢落回极速
    expect(of(run(r, 4, { steer: 0, nitro: true }), 'nitroOn')).toHaveLength(0);
    expect(r.player.speed).toBeCloseTo(VMAX, 5);
    expect(r.stats.nitroUses).toBe(1);
  });

  it('随时间慢慢涨，满一格发 nitroReady；addNitro 直接加、封顶', () => {
    const r = started(stage({ track: straightDef(8000) }));
    r.nitro = 0;
    const evs = run(r, 41);
    expect(of(evs, 'nitroReady')).toEqual([{ t: 'nitroReady', charges: 1 }]);
    expect(r.charges).toBe(1);
    expect(r.addNitro(1)).toBeCloseTo(1, 5);
    expect(r.charges).toBe(2);
    expect(r.addNitro(5)).toBeLessThan(1);
    expect(r.nitro).toBe(MAX_CHARGES);
    expect(r.addNitro()).toBe(0);
  });

  it('贴着车超过去算擦肩：加分、涨氮气；离得远不算', () => {
    const r = started(stage());
    r.nitro = 0;
    const lane = r.track.laneX(1);
    // 贴着车的左边过：横向间隙 0.4 米
    const side = (KINDS.car.w + KINDS.bike.w) / 2 + 0.4;
    run(r, 6, hold(lane - side / r.track.halfW));
    const v = put(r, 'car', r.player.z + 50, 1, 20);
    put(r, 'car', r.player.z + 250, 2, 20);
    const evs = run(r, 8, hold(lane - side / r.track.halfW));
    const nm = of(evs, 'nearMiss');
    expect(nm).toEqual([{ t: 'nearMiss', id: v.id, side: 1, combo: 1, scored: true }]);
    expect(of(evs, 'crash')).toHaveLength(0);
    expect(r.stats.nearMisses).toBe(1);
    expect(r.points).toBe(SCORE.nearMiss);
    expect(r.nitro).toBeGreaterThan(0.34);
  });

  it('跟在对手后面吸尾流，氮气涨得快', () => {
    const r = started(stage({ rivals: [rival({ top: 48 })] }));
    r.nitro = 0;
    const o = r.riders[1]!;
    const evs = run(r, 10, (q) => hold(o.x)(q));
    const d = of(evs, 'draft');
    expect(d[0]).toMatchObject({ on: true, rider: 1 });
    // 10 秒：自然涨 0.25，尾流再加一截
    expect(r.nitro).toBeGreaterThan(0.5);
  });
});

describe('对手与名次', () => {
  const slow = (n = 5) =>
    Array.from({ length: n }, (_, i) => rival({ name: `R${i}`, color: i + 1, top: 30 }));

  it('从最后一名起步，一路超到第一：overtake / rankChange 事件和分数', () => {
    const r = new Race(stage({ rivals: slow() }));
    expect(r.rank).toBe(6);
    expect(r.riders.map((x) => x.rank)).toEqual([6, 5, 4, 3, 2, 1]);
    while (r.state === 'countdown') r.step();
    // 走路肩边上那条线，不和对手抢道
    const evs = run(r, 20, hold(-0.95));
    const ot = of(evs, 'overtake');
    expect(ot).toHaveLength(5);
    expect(ot.map((e) => e.rank)).toEqual([5, 4, 3, 2, 1]);
    expect(of(evs, 'rankChange').map((e) => e.to)).toEqual([5, 4, 3, 2, 1]);
    expect(r.rank).toBe(1);
    expect(r.bestRank).toBe(1);
    expect(r.stats.overtakes).toBe(5);
    expect(r.points).toBe(SCORE.overtake * 5);
    expect(new Set(r.riders.map((x) => x.rank)).size).toBe(6);
  });

  it('被超会收到 overtaken，再超回来不重复给分', () => {
    const r = started(stage({ rivals: [rival({ top: 49 })] }));
    // 玩家开上路肩慢下来，让对手跑远，再回来追
    const evs = run(r, 6, hold(-0.9));
    expect(of(evs, 'overtake')).toHaveLength(1);
    const pts = r.points;
    const lost = run(r, 6, { steer: 1 });
    expect(of(lost, 'overtaken')).toEqual([{ t: 'overtaken', rider: 1, rank: 2 }]);
    expect(r.rank).toBe(2);
    r.addNitro(3);
    const again = run(r, 25, (q) => ({ ...hold(-0.9)(q), nitro: true }));
    expect(of(again, 'overtake')).toHaveLength(1);
    expect(r.points - pts).toBe(SCORE.nitro * r.stats.nitroUses);
  });

  it('对手不会瞬移，车速不超过自己的极速（含橡皮筋）', () => {
    const st = makeStage(45);
    const r = started(st);
    const bot = new Bot(3);
    const last = r.riders.map((x) => x.z);
    for (let i = 0; i < 60 * 30; i++) {
      r.step(bot.think(r));
      r.riders.forEach((x, k) => {
        const d = x.z - last[k]!;
        expect(d).toBeGreaterThanOrEqual(0);
        expect(d).toBeLessThanOrEqual(VMAX_NITRO * DT * 1.03);
        if (k > 0)
          expect(x.speed).toBeLessThanOrEqual(
            st.rivals[k - 1]!.top * (st.rivals[k - 1]!.boss ? 1.3 : 1.05) + 0.01,
          );
        expect(Math.abs(x.x)).toBeLessThanOrEqual(k ? 1 : r.track.xLimit);
        last[k] = x.z;
      });
    }
  });

  it('对手会绕开慢车', () => {
    const r = started(stage({ rivals: [rival({ top: 45 })] }));
    const o = r.riders[1]!;
    put(r, 'truck', o.z + 250, r.track.laneAt(o.x), 12);
    const evs = run(r, 12, { steer: -1 });
    expect(of(evs, 'crash').filter((e) => e.rider === 1)).toHaveLength(0);
    expect(o.z).toBeGreaterThan(START_Z + 400);
  });
});

describe('终点', () => {
  it('冲线：名次、星星、冲线奖励，之后分数不再变', () => {
    const r = started(
      stage({ track: straightDef(800), rivals: [rival({ top: 30 }), rival({ top: 28 })] }),
    );
    expect(r.track.finishZ).toBe(800);
    expect(r.track.length).toBe(800 + RUNOFF);
    const evs: Ev[] = [];
    while (r.state === 'race') evs.push(...r.step(hold(-0.95)(r)));
    expect(of(evs, 'finishLine')).toHaveLength(1);
    const f = of(evs, 'finished')[0]!;
    expect(f).toMatchObject({ rank: 1, stars: 3, dnf: false });
    expect(r.result).toMatchObject({ rank: 1, stars: 3, cleared: true, dnf: false });
    expect(r.result!.time).toBeLessThanOrEqual(r.time);
    expect(r.result!.time).toBeGreaterThan(r.time - DT);
    expect(r.progress).toBe(1);
    expect(r.result!.score).toBe(
      SCORE.finish[0] + SCORE.overtake * 2 + Math.floor((r.player.z - START_Z) / 10),
    );
    // 没到的对手有估算时间，名次排好
    expect(r.riders.every((x) => x.finishTime !== null)).toBe(true);
    expect(r.riders.map((x) => x.rank).sort()).toEqual([1, 2, 3]);
    expect(r.riders[1]!.finishTime!).toBeGreaterThan(r.result!.time);
    // 结束后继续 step：滑行停下，没有事件，分数不变
    const score = r.score;
    const z = r.player.z;
    expect(run(r, 6)).toEqual([]);
    expect(r.player.speed).toBe(0);
    expect(r.player.z).toBeGreaterThan(z);
    expect(r.score).toBe(score);
  });

  it('第几名几颗星：1 → 3，2 → 2，3 → 1，其余 0', () => {
    expect([1, 2, 3, 4, 5, 6].map(starsFor)).toEqual([3, 2, 1, 0, 0, 0]);
    // 一个更快的对手：玩家第二
    const r = started(stage({ track: straightDef(1500), rivals: [rival({ top: 49 })] }));
    const evs: Ev[] = [];
    // 玩家起步时在路肩上耽误几秒
    evs.push(...run(r, 5, { steer: -1 }));
    while (r.state === 'race') evs.push(...r.step(hold(-0.9)(r)));
    expect(of(evs, 'finishLine').map((e) => [e.rider, e.rank])).toEqual([
      [1, 1],
      [0, 2],
    ]);
    expect(r.result).toMatchObject({ rank: 2, stars: 2, cleared: true });
    expect(r.result!.score).toBe(SCORE.finish[1] + Math.floor(r.result!.distance / 10));
  });

  it('对手都到了很久玩家还没到：没完成，0 星', () => {
    const rivals = Array.from({ length: 5 }, (_, i) => rival({ name: `R${i}`, top: 46 }));
    const r = started(stage({ track: straightDef(900), rivals }));
    const evs: Ev[] = [];
    let hopelessAt = -1;
    while (r.state === 'race' && r.time < 120) {
      evs.push(...r.step({ steer: -1 }));
      if (hopelessAt < 0 && r.hopeless) hopelessAt = r.time;
    }
    expect(hopelessAt).toBeGreaterThan(0);
    expect(of(evs, 'finishLine')).toHaveLength(5);
    expect(of(evs, 'finished')[0]).toMatchObject({ rank: 6, stars: 0, dnf: true });
    expect(r.result).toMatchObject({ rank: 6, stars: 0, cleared: false, dnf: true });
    expect(r.result!.score).toBeLessThan(200);
  });
});

describe('车流', () => {
  it('变道先打灯 BLINK_TIME 秒再横移，移完灯灭', () => {
    const r = started(
      stage({ traffic: { density: 20, speed: 1, kinds: { car: 1, truck: 1 }, laneChange: 1.5 } }),
    );
    let seen: Vehicle | undefined;
    let t0 = 0;
    let x0 = 0;
    let moved = -1;
    let dir = 0;
    for (let i = 0; i < 60 * 40 && !(seen && seen.blink === 0); i++) {
      const evs = r.step({ steer: 1 });
      const lc = of(evs, 'laneChange')[0];
      if (!seen && lc) {
        seen = r.traffic.find((v) => v.id === lc.id)!;
        t0 = r.time;
        x0 = seen.x;
        dir = lc.dir;
        expect(seen.blink).toBe(lc.dir);
      } else if (seen && moved < 0 && seen.x !== x0) moved = r.time - t0;
    }
    expect(seen).toBeDefined();
    expect(moved).toBeGreaterThanOrEqual(BLINK_TIME - 2 * DT);
    expect(seen!.blink).toBe(0);
    expect(seen!.x).toBeCloseTo(x0 + (dir * 2) / r.track.lanes, 5);
  });

  it('车流按 z 排好、id 不重复、同车道不叠在一起、不出路面', () => {
    const r = started(makeStage(95));
    const bot = new Bot(1);
    expect(r.traffic.length).toBeGreaterThan(40);
    for (let i = 0; i < 60 * 40; i++) {
      r.step(bot.think(r));
      if (i % 30) continue;
      const list = r.traffic;
      expect(new Set(list.map((v) => v.id)).size).toBe(list.length);
      for (let k = 0; k < list.length; k++) {
        const v = list[k]!;
        expect(Math.abs(v.x)).toBeLessThan(1);
        const next = list[k + 1];
        if (!next) continue;
        expect(next.z).toBeGreaterThanOrEqual(v.z);
        if (next.lane === v.lane && next.toLane === v.toLane)
          expect(next.z - v.z).toBeGreaterThan((KINDS[v.kind].len + KINDS[next.kind].len) / 2);
      }
    }
  });
});

describe('赛道', () => {
  it('弯度、海拔的插值是连续的；车道位置', () => {
    const tr = new Track(makeStage(80).track);
    expect(tr.segments[0]!.i).toBe(0);
    expect(tr.segmentAt(-5).i).toBe(0);
    expect(tr.segmentAt(1e9).i).toBe(tr.segments.length - 1);
    expect(tr.segmentAt(SEG_LEN * 10 + 1).i).toBe(10);
    let maxCurve = 0;
    let hilly = false;
    for (let i = 0; i < tr.segments.length - 1; i++) {
      const a = tr.segments[i]!;
      const b = tr.segments[i + 1]!;
      expect(b.y1).toBe(a.y2);
      expect(Math.abs(b.curve - a.curve)).toBeLessThan(1.5);
      expect(tr.heightAt(i * SEG_LEN + 2.5)).toBeCloseTo((a.y1 + a.y2) / 2, 6);
      expect(tr.curveAt(i * SEG_LEN + 2.5)).toBeCloseTo((a.curve + b.curve) / 2, 6);
      // 坡度有上限
      expect(Math.abs(tr.slopeAt(i * SEG_LEN))).toBeLessThan(0.25);
      maxCurve = Math.max(maxCurve, Math.abs(a.curve));
      hilly ||= a.y1 !== a.y2;
      for (const s of a.sprites) expect(Math.abs(s.x)).toBeGreaterThan(1.2);
    }
    expect(maxCurve).toBeGreaterThan(2);
    expect(maxCurve).toBeLessThanOrEqual(6);
    expect(hilly).toBe(true);
    expect(tr.halfW).toBe((tr.lanes * 3.5) / 2);
    expect(tr.laneX(0)).toBeCloseTo(-1 + 1 / tr.lanes, 9);
    expect(tr.laneAt(tr.laneX(tr.lanes - 1))).toBe(tr.lanes - 1);
    expect(tr.laneAt(-2)).toBe(0);
    // 每公里一块里程碑
    expect(tr.segments[200]!.sprites.some((s) => s.kind === 'milestone')).toBe(true);
  });
});

describe('关卡生成', () => {
  it('1–100 关都合法，同一关永远一样', () => {
    const zones = new Set<string>();
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      expect(s.n).toBe(n);
      expect(s.endless).toBeNull();
      expect(s.track.lanes).toBeGreaterThanOrEqual(2);
      expect(s.track.lanes).toBeLessThanOrEqual(4);
      const c = s.track.chunks[0]!;
      expect(c.zone).toBe(zoneAt(n));
      zones.add(c.zone);
      const segs = c.pieces.reduce((t, p) => t + p.enter + p.hold + p.leave, 0);
      expect(Math.abs(segs * SEG_LEN - lengthAt(n))).toBeLessThanOrEqual(700);
      for (const p of c.pieces) expect(Math.abs(p.curve)).toBeLessThanOrEqual(6);
      // 头尾是直路
      expect(c.pieces[0]!.curve).toBe(0);
      expect(c.pieces[c.pieces.length - 1]!.curve).toBe(0);
      expect(s.rivals).toHaveLength(5);
      expect(new Set(s.rivals.map((r) => r.name)).size).toBe(5);
      for (const r of s.rivals) {
        expect(r.top).toBeGreaterThan(VMAX * 0.78);
        expect(r.top).toBeLessThan(VMAX * 1.1);
        expect(r.corner).toBeGreaterThanOrEqual(0.4);
        expect(r.corner).toBeLessThanOrEqual(1);
        expect(r.mistake).toBeGreaterThan(0);
      }
      const boss = s.rivals.filter((r) => r.boss);
      expect(boss).toHaveLength(n % BOSS_EVERY === 0 ? 1 : 0);
      expect(s.boss).toBe(bossAt(n));
      if (boss.length) expect(boss[0]!.name).toBe(s.boss);
      expect(s.traffic.density).toBeGreaterThan(5);
      expect(s.traffic.density).toBeLessThan(60);
      const kinds = Object.keys(s.traffic.kinds) as VehicleKind[];
      expect(kinds.length).toBeGreaterThan(0);
      for (const k of kinds) expect(n).toBeGreaterThanOrEqual(INTRO[k]);
      expect(tension(n)).toBeGreaterThan(0);
      expect(tension(n)).toBeLessThanOrEqual(1);
    }
    expect(zones.size).toBe(10);
    expect(JSON.stringify(makeStage(73))).toBe(JSON.stringify(makeStage(73)));
    expect(JSON.stringify(makeStage(73))).not.toBe(JSON.stringify(makeStage(74)));
  });

  it('难度曲线：开头短而简单，越往后越长越快；每 10 关一个冠军', () => {
    expect(lengthAt(1)).toBe(3000);
    expect(lengthAt(90)).toBeGreaterThan(5000);
    expect(lengthAt(100)).toBeLessThan(7000);
    expect(makeStage(1).traffic.laneChange).toBe(0);
    expect(makeStage(1).traffic.density).toBeLessThan(makeStage(90).traffic.density);
    const top = (n: number) => Math.max(...makeStage(n).rivals.map((r) => r.top));
    expect(top(1)).toBeLessThan(VMAX * 0.9);
    expect(top(89)).toBeGreaterThan(top(31));
    // 锯齿：第 10 关比第 11 关紧
    expect(tension(10)).toBeGreaterThan(tension(11));
    expect(tension(95)).toBeGreaterThan(tension(15));
    expect(bossAt(10)).toBe('Toofan Singh');
    expect(bossAt(50)).toBe('Dhoom Dev');
    expect(bossAt(100)).toBe('Sultan Speed');
    expect(bossAt(11)).toBeNull();
    expect(ENDLESS_FROM).toBe(10);
  });
});

describe('无尽 / 计时赛', () => {
  it('倒计时走到 0 结束；过检查点加时间；路一直往后接', () => {
    const st = makeEndless(3);
    expect(st.rivals).toHaveLength(0);
    const r = started(st);
    expect(r.mode).toBe('endless');
    expect(r.track.finishZ).toBe(Infinity);
    expect(r.timeLeft).toBe(st.endless!.startTime);
    const bot = new Bot(1);
    const evs: Ev[] = [];
    for (let i = 0; i < 60 * 60 && r.state === 'race'; i++) evs.push(...r.step(bot.think(r)));
    const cps = of(evs, 'checkpoint');
    expect(cps.length).toBeGreaterThanOrEqual(2);
    expect(cps[0]).toMatchObject({ index: 1, bonus: st.endless!.bonus });
    expect(cps[1]!.bonus).toBeLessThan(cps[0]!.bonus);
    expect(r.checkpoint).toBe(cps.length);
    const bonus = cps.reduce((t, c) => t + c.bonus, 0);
    expect(r.timeLeft).toBeCloseTo(st.endless!.startTime + bonus - r.time, 6);
    expect(r.track.length).toBeGreaterThan(r.player.z + 800);
    expect(r.track.checkpoints.length).toBeGreaterThan(cps.length);
    // 身后的车会被清掉
    expect(r.traffic.length).toBeLessThan(80);
    expect(r.traffic[0]!.z).toBeGreaterThan(r.player.z - 100);
    expect(r.rank).toBe(1);
  });

  it('不动也会结束：timeLow、timeUp，分数 = 路程 + 事件', () => {
    const r = started(makeEndless(9));
    const evs: Ev[] = [];
    // 一直蹭在路肩上：很慢，到不了第一个检查点
    while (r.state === 'race') evs.push(...r.step({ steer: -1 }));
    expect(of(evs, 'timeLow')).toHaveLength(1);
    expect(of(evs, 'timeUp')).toHaveLength(1);
    expect(r.time).toBeCloseTo(40, 1);
    expect(r.timeLeft).toBe(0);
    expect(r.result).toMatchObject({ rank: 0, stars: 0, cleared: false });
    expect(r.result!.score).toBe(r.points + Math.floor(r.result!.distance / 10));
    expect(run(r, 1)).toEqual([]);
  });

  it('同一个种子一样，不同种子不一样', () => {
    const a = botEndless(4, {}, 60);
    const b = botEndless(4, {}, 60);
    const c = botEndless(5, {}, 60);
    expect(a.race.player.z).toBe(b.race.player.z);
    expect(a.race.score).toBe(b.race.score);
    expect(a.race.player.z).not.toBe(c.race.player.z);
  });
});

describe('bot', () => {
  it('前三关都能进前三', () => {
    for (let n = 1; n <= 3; n++) {
      const r = botPlay(n, 1);
      expect(r.won).toBe(true);
      expect(r.result!.rank).toBeLessThanOrEqual(3);
      expect(r.result!.time).toBeGreaterThan(50);
      expect(r.result!.time).toBeLessThan(80);
    }
  });

  it('分数很小：每秒的事件分远低于上限', () => {
    const r = botPlay(300, 1).race;
    const perSec = r.score / r.time;
    expect(perSec).toBeLessThan(40);
    const e = botEndless(2).race;
    expect(e.score / e.time).toBeLessThan(30);
    expect(e.time).toBeGreaterThan(60);
  });
});

describe('endless revive', () => {
  it('addTime resumes a timed-out endless run', () => {
    const r = new Race(makeEndless(5));
    expect(r.addTime(20)).toBe(false);
    for (let i = 0; i < 60 * 120 && r.state !== 'finished'; i++) r.step({ steer: -1 });
    expect(r.state).toBe('finished');
    expect(r.addTime(20)).toBe(true);
    expect(r.state).toBe('race');
    expect(r.timeLeft).toBe(20);
    const z = r.player.z;
    for (let i = 0; i < 120; i++) r.step({ steer: 0 });
    expect(r.player.z).toBeGreaterThan(z);
  });
});
