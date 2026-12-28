import { describe, expect, it } from 'vitest';
import {
  CH2_FROM,
  MAX_STAGE,
  bandOf,
  bossKind,
  chapterOf,
  newSave,
  settleStage,
} from '../../_kit/src/td';
import { Battle, around, cellOf, rowOf, type BattleEvent, type Pest } from '../src/logic/battle';
import { botAct, botCampaign, botPlay, botSpend } from '../src/logic/bot';
import {
  BAND_DROPS,
  BAND_TRAPS,
  BOSSES,
  BOSS_IDS,
  BREED_CAP,
  BREED_HP,
  COLS,
  COST,
  DROPS,
  DROP_FX,
  DROP_MAX,
  cooldownOf,
  DROP_TIME,
  FORMS,
  HEARTS,
  MAX_LEVEL,
  PEST,
  PESTS,
  PLANTS,
  REROLL_COST,
  ROWS,
  START_WATER,
  TRAP_FX,
  TRAPS,
  UNLOCK,
  bossAt,
  type DropId,
  type PestId,
  type PlantId,
  type TrapKind,
} from '../src/logic/defs';
import {
  ENDLESS_BOSSES,
  endlessWave,
  isBossStage,
  makeStage,
  type Spawn,
  type StageDef,
} from '../src/logic/stage';

const zero = [0, 0, 0, 0, 0, 0];
const battle = (n = 1, seed = 1, unlockStage = 999) =>
  new Battle(makeStage(n), { levels: zero, seed, unlockStage });

/** 只有指定害虫的一关（测试专用）：默认不掉道具、不出陷阱，免得干扰。 */
function custom(spawns: Spawn[], n = 30, extra: Partial<StageDef> = {}): StageDef {
  return { ...makeStage(n), waves: [{ boss: false, spawns }], drops: [], traps: [], ...extra };
}
const solo = (spawns: Spawn[], n = 30, extra: Partial<StageDef> = {}, levels = zero) =>
  new Battle(custom(spawns, n, extra), { levels, seed: 1 });
function put(b: Battle, row: number, col: number, type: PlantId, level = 1) {
  const f = FORMS[type][level - 1]!;
  b.grid[cellOf(row, col)] = { type, level, hp: f.hp, maxHp: f.hp, cd: 0, fired: 0 };
}
function run(b: Battle, seconds: number, dt = 0.5) {
  const events: BattleEvent[] = [];
  for (let t = 0; t < seconds && b.state === 'play'; t += dt) events.push(...b.step(dt));
  return events;
}
/** 一直跑到出现某个事件（最多 seconds 秒），返回这期间的全部事件。 */
function until(b: Battle, seconds: number, hit: (e: BattleEvent) => boolean) {
  const events: BattleEvent[] = [];
  for (let t = 0; t < seconds && b.state === 'play'; t += 0.05) {
    const got = b.step(0.05);
    events.push(...got);
    if (got.some(hit)) break;
  }
  return events;
}
const skills = (events: BattleEvent[], name: string) =>
  events.filter(
    (e): e is Extract<BattleEvent, { k: 'skill' }> => e.k === 'skill' && e.skill === name,
  );
const of = <K extends BattleEvent['k']>(events: BattleEvent[], k: K) =>
  events.filter((e): e is Extract<BattleEvent, { k: K }> => e.k === k);
/** 测试里直接往场上放一个道具 / 陷阱（走的还是 Battle 自己的逻辑）。 */
const inner = (b: Battle) =>
  b as unknown as {
    addDrop(row: number, x: number, forced: boolean): void;
    startTrap(kind: TrapKind): boolean;
  };
const boss = (b: Battle) => b.pests.find((p) => p.boss) as Pest;

describe('plant forms', () => {
  it('every plant has 5 forms; damage and health grow with each merge', () => {
    for (const p of PLANTS) {
      expect(FORMS[p]).toHaveLength(MAX_LEVEL);
      for (let l = 1; l < MAX_LEVEL; l++) {
        const a = FORMS[p][l - 1]!;
        const b = FORMS[p][l]!;
        expect(b.hp).toBeGreaterThan(a.hp * 1.8);
        if (a.dmg)
          expect((b.dmg * b.shots) / b.interval).toBeGreaterThan(
            ((a.dmg * a.shots) / a.interval) * 2,
          );
        if (a.water) expect(b.water).toBeGreaterThan(a.water * 2);
        if (a.thorns) expect(b.thorns).toBeGreaterThan(a.thorns * 2);
      }
    }
  });

  it('forms change how the plant attacks', () => {
    expect(FORMS.mirchi.map((f) => f.shots)).toEqual([1, 1, 2, 2, 3]);
    expect(FORMS.mirchi[3]!.burn).toBeGreaterThan(0);
    expect(FORMS.mirchi[4]!.pierce).toBeGreaterThan(0);
    expect(FORMS.pudina[2]!.lane).toBe(true);
    expect(FORMS.pudina[4]!.freezeEvery).toBeGreaterThan(0);
    expect(FORMS.nariyal[2]!.side).toBeGreaterThan(0);
    expect(FORMS.nariyal[4]!.shots).toBe(2);
    expect(FORMS.kaddu[2]!.regen).toBeGreaterThan(0);
    expect(FORMS.kaddu[4]!.boom).toBeGreaterThan(0);
    expect(FORMS.matka[2]!.heal).toBeGreaterThan(0);
    expect(FORMS.haldi[4]!.rows).toBe(2);
  });
});

describe('garden actions', () => {
  it('the first tray always offers a chilli and a water pot', () => {
    for (let seed = 1; seed < 20; seed++) {
      const b = battle(40, seed);
      expect(b.tray).toContain('mirchi');
      expect(b.tray).toContain('matka');
    }
  });

  it('planting costs water, refills the tray and merges onto a level 1 of the same kind', () => {
    const b = battle();
    const i = b.tray.indexOf('mirchi');
    expect(b.plant(i, cellOf(2, 1))).toBe('plant');
    expect(b.water).toBe(START_WATER - COST.mirchi);
    expect(b.tray).toHaveLength(3);
    b.tray[0] = 'mirchi';
    expect(b.plant(0, cellOf(2, 1))).toBe('merge');
    expect(b.grid[cellOf(2, 1)]).toMatchObject({ type: 'mirchi', level: 2 });
    b.tray[0] = 'mirchi';
    expect(b.canPlant(0, cellOf(2, 1))).toBe(false); // 2 级不能直接种上去
    b.water = 0;
    expect(b.plant(0, cellOf(0, 0))).toBeNull();
  });

  it('only unlocked plants show up in the tray', () => {
    const b = battle(1, 3, 1);
    b.water = 1e6;
    for (let i = 0; i < 30; i++) {
      b.reroll();
      for (const t of b.tray) expect(UNLOCK[t]).toBe(1);
    }
    expect(b.water).toBe(1e6 - 30 * REROLL_COST);
  });

  it('drag merges, moves and swaps', () => {
    const b = battle();
    put(b, 0, 0, 'mirchi', 2);
    put(b, 0, 1, 'mirchi', 2);
    put(b, 1, 0, 'kaddu', 1);
    expect(b.drag(cellOf(0, 1), cellOf(0, 0))).toBe('merge');
    expect(b.grid[cellOf(0, 0)]!.level).toBe(3);
    expect(b.grid[cellOf(0, 0)]!.hp).toBe(FORMS.mirchi[2]!.hp);
    expect(b.drag(cellOf(0, 0), cellOf(1, 0))).toBe('swap');
    expect(b.drag(cellOf(1, 0), cellOf(4, 6))).toBe('move');
    expect(b.dig(cellOf(4, 6))).toBe(true);
    expect(b.grid[cellOf(4, 6)]).toBeNull();
  });
});

describe('battle', () => {
  it('is deterministic for the same seed and actions — drops, traps and boss skills included', () => {
    const play = (n: number, seed: number) => {
      const levels = zero.map(() => Math.round(n / 5.3));
      const b = new Battle(makeStage(n), { levels, seed, unlockStage: n });
      const log: string[] = [];
      for (let i = 0; i < 600 && b.state === 'play'; i++) {
        botAct(b);
        for (const e of b.step(0.5)) log.push(JSON.stringify(e));
      }
      return log.join('\n') + b.water + b.hearts + b.state;
    };
    let all = '';
    for (const n of [33, 50, 78, 100]) {
      const one = play(n, 7);
      expect(one).toBe(play(n, 7));
      expect(one).not.toBe(play(n, 8));
      all += one;
    }
    for (const k of ['drop', 'use', 'trapWarn', 'trap', 'trapTap', 'trapEnd', 'skill', 'phase'])
      expect(all.includes(`"k":"${k}"`), k).toBe(true);
  });

  it('a chilli only shoots along its own row', () => {
    const b = new Battle(custom([{ t: 0, type: 'beetle', row: 1 }]), { levels: zero, seed: 1 });
    put(b, 2, 0, 'mirchi', 5);
    const events = run(b, 60);
    expect(events.some((e) => e.k === 'shot')).toBe(false);
    expect(events.filter((e) => e.k === 'leak')).toHaveLength(1);
  });

  it('pests stop to chew, pumpkins hold them and prick back', () => {
    const b = new Battle(custom([{ t: 0, type: 'beetle', row: 2 }], 1), {
      levels: zero,
      seed: 1,
    });
    put(b, 2, 4, 'kaddu', 2);
    const events = run(b, 40);
    expect(events.some((e) => e.k === 'die')).toBe(true); // 被刺死
    expect(b.grid[cellOf(2, 4)]!.hp).toBeLessThan(FORMS.kaddu[1]!.hp);
    expect(b.hearts).toBe(HEARTS);
  });

  it('hoppers jump the first plant; moths fly over everything', () => {
    const b = new Battle(
      custom([
        { t: 0, type: 'hopper', row: 0 },
        { t: 0, type: 'moth', row: 4 },
      ]),
      { levels: zero, seed: 1 },
    );
    put(b, 0, 5, 'kaddu', 1);
    put(b, 0, 2, 'kaddu', 1);
    put(b, 4, 3, 'kaddu', 1);
    const events = run(b, 20); // 前 9 秒是准备时间
    expect(events.filter((e) => e.k === 'hop')).toHaveLength(1);
    const hopper = b.pests.find((p) => p.type === 'hopper')!;
    expect(hopper.biting).toBe(cellOf(0, 2)); // 跳过第一个南瓜，被第二个挡住
    events.push(...run(b, 12));
    expect(events.filter((e) => e.k === 'leak').map((e) => (e.k === 'leak' ? e.type : ''))).toEqual(
      ['moth'],
    );
  });

  it('caterpillars split into larvae', () => {
    const b = new Battle(custom([{ t: 0, type: 'cater', row: 2 }]), {
      levels: [60, 0, 0, 0, 0, 0],
      seed: 1,
    });
    put(b, 2, 1, 'mirchi', 3);
    const events = run(b, 30);
    expect(events.filter((e) => e.k === 'spawn' && e.type === 'larva')).toHaveLength(2);
  });

  it('water pots pay out and bigger ones heal neighbours', () => {
    const b = new Battle(custom([{ t: 200, type: 'beetle', row: 0 }]), { levels: zero, seed: 1 });
    put(b, 2, 0, 'matka', 3);
    put(b, 2, 1, 'mirchi', 1);
    b.grid[cellOf(2, 1)]!.hp = 1;
    const events = run(b, 9);
    const w = events.find((e) => e.k === 'water');
    expect(w).toMatchObject({ amount: FORMS.matka[2]!.water, healed: [cellOf(2, 1)] });
    expect(b.grid[cellOf(2, 1)]!.hp).toBeGreaterThan(1);
  });

  it('warns which rows are about to be attacked', () => {
    const b = battle(20);
    const first = b.stage.waves[0]!.spawns[0]!;
    expect(b.incoming(30)[0]).toMatchObject({ row: first.row, type: first.type });
    expect(b.incoming(1)).toHaveLength(0); // 准备时间里还早
  });

  it('can be lost, then revived', () => {
    const b = battle(5);
    run(b, 400);
    expect(b.state).toBe('lost');
    expect(b.revive()).toBe(true);
    expect(b.hearts).toBe(HEARTS);
    expect(b.pests).toHaveLength(0);
  });

  it('the bot wins stage 1', () => {
    expect(botPlay(1, zero, 1).won).toBe(true);
  });
});

describe('pests each behave in their own way', () => {
  it('snail: leaves slime that slows whatever grows on it', () => {
    const b = solo([{ t: 0, type: 'snail', row: 2 }]);
    put(b, 2, 5, 'kaddu', 1);
    const events = run(b, 24);
    expect(skills(events, 'slime').map((e) => e.cell)).toEqual([cellOf(2, 6), cellOf(2, 5)]);
    expect(b.rateOf(cellOf(2, 5))).toBeCloseTo(0.6);
    expect(b.rateOf(cellOf(2, 4))).toBe(1);
    expect(b.slimeUntil[cellOf(2, 5)]).toBeCloseTo(b.time + 5, 1);
    // 它离开的格子，黏液 5 秒后干掉
    expect(b.slimeUntil[cellOf(2, 6)]).toBeLessThan(b.time);
    expect(b.rateOf(cellOf(2, 6))).toBe(1);
  });

  it('aphid: breeds behind itself every 4 s, at most 6 in a row, children are weaker', () => {
    const b = solo([{ t: 0, type: 'aphid', row: 2 }]);
    const events: BattleEvent[] = [];
    let most = 0;
    let childHp = 0;
    for (let t = 0; t < 29; t += 0.5) {
      events.push(...b.step(0.5));
      most = Math.max(most, b.pests.filter((p) => p.type === 'aphid' && p.row === 2).length);
      if (!childHp && b.pests.length === 2) childHp = b.pests[1]!.maxHp / b.pests[0]!.hp;
    }
    expect(childHp).toBeCloseTo(BREED_HP);
    expect(most).toBe(BREED_CAP);
    const breeds = skills(events, 'breed');
    expect(breeds.length).toBe(BREED_CAP - 1);
    const born = of(events, 'spawn');
    expect(born.every((e) => e.type === 'aphid' && e.row === 2)).toBe(true);
    expect(born[1]!.x).toBeLessThan(born[0]!.x); // 生在场内（母体身后一点）
    expect(breeds[0]!.ids).toEqual([born[1]!.id]);
  });

  it('parrot: flies to the best plant in its row, pecks once, then leaves; coconuts miss it in the air', () => {
    const b = solo([{ t: 0, type: 'parrot', row: 1 }], 60);
    put(b, 1, 5, 'kaddu', 1);
    put(b, 1, 2, 'kaddu', 3);
    put(b, 1, 0, 'nariyal', 1);
    const before = until(b, 40, (e) => e.k === 'skill');
    // 飞着的时候椰子砸不到（落下来啄的那一拍起才砸得到）
    const landed = before.findIndex((e) => e.k === 'skill');
    expect(of(before.slice(0, landed), 'shot')).toHaveLength(0);
    expect(skills(before, 'peck')[0]).toMatchObject({ cell: cellOf(1, 2) });
    const bird = b.pests[0]!;
    expect(bird.flying).toBe(false);
    expect(bird.biting).toBe(cellOf(1, 2));
    b.grid[cellOf(1, 0)] = null;
    run(b, 3);
    expect(bird.flying).toBe(true);
    expect(bird.pecked).toBe(true);
    expect(b.grid[cellOf(1, 2)]!.hp).toBeLessThan(FORMS.kaddu[2]!.hp);
    expect(b.grid[cellOf(1, 5)]!.hp).toBe(FORMS.kaddu[0]!.hp);
    const after = run(b, 15);
    expect(skills(after, 'peck')).toHaveLength(0);
    expect(of(after, 'leak').map((e) => e.type)).toEqual(['parrot']);

    // 辣椒打得到飞着的鹦鹉
    const c = solo([{ t: 0, type: 'parrot', row: 3 }], 60);
    put(c, 3, 0, 'mirchi', 1);
    const flying = until(c, 40, (e) => e.k === 'skill' || e.k === 'die');
    expect(of(flying, 'shot').length).toBeGreaterThan(0);
  });

  it('mole: tunnels past the front plant untouchable, and comes up behind it', () => {
    const b = solo([{ t: 0, type: 'mole', row: 2 }], 60);
    put(b, 2, 4, 'kaddu', 3);
    put(b, 2, 1, 'mirchi', 1);
    const events = until(b, 60, (e) => e.k === 'burrow' && !e.under);
    const [down, up] = of(events, 'burrow');
    expect(down).toMatchObject({ under: true, row: 2 });
    // 钻出来之前辣椒一发都打不了
    expect(of(events.slice(0, events.indexOf(up!)), 'shot')).toHaveLength(0);
    expect(up!.x).toBeCloseTo(3.5, 1);
    expect(b.pests[0]!.under).toBe(false);
    expect(b.grid[cellOf(2, 4)]!.hp).toBe(FORMS.kaddu[2]!.hp);
    expect(of(run(b, 3), 'shot').length).toBeGreaterThan(0);

    // 这一行只有一棵：它从这棵背后钻出来，辣椒够不着
    const c = solo([{ t: 0, type: 'mole', row: 2 }], 60);
    put(c, 2, 1, 'mirchi', 5);
    const all = run(c, 60);
    expect(of(all, 'shot')).toHaveLength(0);
    expect(of(all, 'leak').map((e) => e.type)).toEqual(['mole']);

    // 它还在地下时往前面补一棵，它就在那棵后面钻出来
    const d = solo([{ t: 0, type: 'mole', row: 2 }], 60);
    put(d, 2, 1, 'mirchi', 5);
    run(d, 12);
    expect(d.pests[0]!.under).toBe(true);
    put(d, 2, 6, 'kaddu', 1);
    const fixed = run(d, 20);
    expect(of(fixed, 'burrow')[0]!.x).toBeGreaterThan(5);
    expect(of(fixed, 'shot').length).toBeGreaterThan(0);
  });

  it('stink bug: its dying gas stops the 3×3 around it from acting for 2 s', () => {
    const b = solo(
      [
        { t: 0, type: 'stink', row: 2 },
        { t: 100, type: 'beetle', row: 0 },
      ],
      60,
      {},
      [90, 0, 0, 0, 0, 0],
    );
    put(b, 2, 1, 'mirchi', 5);
    const events = until(b, 40, (e) => e.k === 'die');
    const die = of(events, 'die')[0]!;
    const gas = skills(events, 'gas')[0]!;
    expect(gas.id).toBe(die.id);
    expect(gas.cells).toEqual(around(cellOf(2, Math.min(COLS - 1, Math.floor(die.x)))));
    for (const c of gas.cells!) expect(b.canAct(c)).toBe(false);
    expect(b.canAct(cellOf(2, 1))).toBe(true);
    run(b, 2.2);
    for (const c of gas.cells!) expect(b.canAct(c)).toBe(true);
  });

  it('termite: drops a mite into a neighbouring row every 3 s', () => {
    const b = solo([{ t: 0, type: 'termite', row: 0 }], 70);
    const events = run(b, 20);
    const drops = skills(events, 'spawn');
    expect(drops.length).toBe(3);
    for (const e of drops) expect(e.rows).toEqual([1]);
    const mites = of(events, 'spawn').filter((e) => e.type === 'mite');
    expect(mites.map((e) => e.id)).toEqual(drops.flatMap((e) => e.ids));
    expect(mites.every((e) => e.row === 1 && e.x < 7)).toBe(true);
    expect(PEST.mite.minion).toBe(true);
  });

  it('frost bug: chills the two plants in front of it and shrugs off mint', () => {
    const b = solo([{ t: 0, type: 'frostbug', row: 2 }], 70);
    put(b, 2, 3, 'kaddu', 2);
    put(b, 2, 0, 'pudina', 1);
    let chilled = false;
    const events: BattleEvent[] = [];
    for (let t = 0; t < 40 && !chilled; t += 0.5) {
      events.push(...b.step(0.5));
      chilled = b.chilled[cellOf(2, 1)]!;
    }
    expect(chilled).toBe(true);
    expect(b.chilled[cellOf(2, 2)]).toBe(true);
    expect(b.chilled[cellOf(2, 0)]).toBe(false);
    expect(b.chilled[cellOf(1, 2)]).toBe(false);
    expect(b.rateOf(cellOf(2, 1))).toBeCloseTo(0.65);
    const bug = b.pests[0]!;
    expect(of(events, 'shot').some((e) => e.type === 'pudina' && e.targets.includes(bug.id))).toBe(
      true,
    );
    expect(bug.slowUntil).toBe(0);
    expect(bug.hp).toBeLessThan(bug.maxHp);
  });

  it('leafcutter: its leaf blocks 3 chilli shots, but not coconuts', () => {
    const b = solo([{ t: 0, type: 'leafcut', row: 2 }], 80);
    put(b, 2, 0, 'mirchi', 1);
    const events = until(b, 40, (e) => e.k === 'guardBreak');
    const ant = b.pests[0]!;
    expect(of(events, 'block').map((e) => e.guard)).toEqual([2, 1, 0]);
    expect(of(events, 'guardBreak')[0]!.id).toBe(ant.id);
    expect(ant.hp).toBe(ant.maxHp);
    expect(ant.guard).toBe(0);
    run(b, 2);
    expect(ant.hp).toBeLessThan(ant.maxHp);

    const c = solo([{ t: 0, type: 'leafcut', row: 2 }], 80);
    put(c, 2, 0, 'nariyal', 1);
    const other = c.pests;
    const got = until(c, 40, (e) => e.k === 'shot');
    expect(of(got, 'block')).toHaveLength(0);
    expect(other[0] ? other[0].hp < other[0].maxHp : true).toBe(true);
    expect(PEST.leafcut.guard).toBe(3);
  });
});

describe('bosses', () => {
  const lone = (type: PestId, enraged = false, n = 30) =>
    solo([{ t: 0, type, row: 2, enraged }], n, { drops: ['bucket'] });

  it('stag charges 1.5 cells and bites hard; the enraged one also calls beetles', () => {
    const b = lone('stag');
    put(b, 2, 5, 'kaddu', 5);
    const events = until(b, 30, (e) => e.k === 'skill');
    const stag = boss(b);
    const hit = skills(events, 'charge')[0]!;
    expect(hit).toMatchObject({ id: stag.id, cell: cellOf(2, 5) });
    expect(stag.x).toBeCloseTo(5.9);
    expect(hit.x).toBe(stag.x);
    expect(stag.dashUntil).toBeGreaterThan(b.time);
    const lost = FORMS.kaddu[4]!.hp - b.grid[cellOf(2, 5)]!.hp;
    expect(lost).toBeGreaterThanOrEqual(stag.bite * BOSSES.stag.chargeBite - 1e-6);
    expect(skills(run(b, 12), 'summon')).toHaveLength(0);
    expect(stag.enraged).toBe(false);

    // 路上没作物：整整冲 1.5 格
    const open = lone('stag');
    const x0: number[] = [];
    const ev = until(open, 30, (e) => {
      if (e.k !== 'skill') x0.push(boss(open)?.x ?? 0);
      return e.k === 'skill';
    });
    expect(skills(ev, 'charge')[0]!.cell).toBe(-1);

    const mad = lone('stag', true);
    const all = run(mad, 30);
    expect(of(all, 'spawn')[0]).toMatchObject({ type: 'stag', enraged: true });
    expect(boss(mad).maxHp).toBeCloseTo(boss(b).maxHp * BOSSES.stag.enrageHp);
    const call = skills(all, 'summon')[0]!;
    expect(call.ids).toHaveLength(BOSSES.stag.summonCount);
    for (const r of call.rows!) expect(Math.abs(r - 2)).toBe(1);
    const beetles = of(all, 'spawn').filter((e) => e.type === 'beetle');
    expect(beetles.map((e) => e.id).slice(0, 3)).toEqual(call.ids);
    expect(skills(all, 'charge').length).toBeGreaterThanOrEqual(2);
  });

  it('a boss that gets into the house ends the run; reviving pushes it back to the gate', () => {
    const b = lone('stag');
    const events = run(b, 120);
    expect(of(events, 'leak')[0]).toMatchObject({ type: 'stag', hearts: 0 });
    expect(b.state).toBe('lost');
    const c = lone('surang');
    until(c, 40, (e) => e.k === 'burrow');
    c.hearts = 0;
    c.state = 'lost';
    expect(c.revive()).toBe(true);
    expect(boss(c).x).toBeGreaterThan(6);
    expect(boss(c).under).toBe(false);
    expect(c.hearts).toBe(HEARTS);
  });

  it('ghonga hides in its shell: 2 s of no damage, a slime trail, and the enraged one heals', () => {
    const b = solo([{ t: 0, type: 'ghonga', row: 2 }], 30, {}, [8, 0, 0, 0, 0, 0]);
    put(b, 2, 1, 'mirchi', 3);
    const events = until(b, 30, (e) => e.k === 'skill' && e.skill === 'shell');
    const snail = boss(b);
    expect(skills(events, 'slime').length).toBeGreaterThan(0);
    expect(skills(events, 'shell')[0]).toMatchObject({ id: snail.id, secs: 2, heal: 0 });
    expect(snail.shellUntil).toBeCloseTo(b.time + 2);
    const hp = snail.hp;
    const x = snail.x;
    expect(hp).toBeLessThan(snail.maxHp);
    const during = run(b, 1.9, 0.05);
    expect(of(during, 'shot').length).toBeGreaterThan(0);
    expect(snail.hp).toBe(hp);
    expect(snail.x).toBe(x);
    run(b, 1.5);
    expect(snail.hp).toBeLessThan(hp);

    const mad = solo([{ t: 0, type: 'ghonga', row: 2, enraged: true }], 40, {}, [8, 0, 0, 0, 0, 0]);
    put(mad, 2, 1, 'mirchi', 3);
    let before = 0;
    const ev = until(mad, 30, (e) => {
      const hit = e.k === 'skill' && e.skill === 'shell';
      if (!hit) before = boss(mad)?.hp ?? before;
      return hit;
    });
    const heal = skills(ev, 'shell')[0]!.heal!;
    expect(heal).toBeGreaterThan(0);
    expect(heal).toBeLessThanOrEqual(boss(mad).maxHp * BOSSES.ghonga.shellHeal + 1e-6);
    expect(boss(mad).hp).toBeGreaterThan(before - 1e-6);
  });

  it('tiddi hops rows, calls locust swarms, and floods all five rows at 66% and 33%', () => {
    const b = lone('tiddi', false, 50);
    const events = run(b, 22);
    const queen = boss(b);
    const shifts = skills(events, 'shift');
    expect(shifts.length).toBeGreaterThanOrEqual(2);
    for (const s of shifts) expect(s.from).not.toBe(s.to);
    expect(queen.row).toBe(shifts[shifts.length - 1]!.to);
    const swarm = skills(events, 'swarm')[0]!;
    expect(swarm.ids).toHaveLength(BOSSES.tiddi.swarmRows * BOSSES.tiddi.swarmPerRow);
    expect(new Set(swarm.rows).size).toBe(BOSSES.tiddi.swarmRows);
    expect(of(events, 'phase')).toHaveLength(0);

    queen.hp = queen.maxHp * 0.6;
    const two = b.step(0.05);
    expect(of(two, 'phase')).toEqual([{ k: 'phase', id: queen.id, phase: 2 }]);
    expect(queen.phase).toBe(2);
    const flood = skills(two, 'swarm')[0]!;
    expect(new Set(flood.rows).size).toBe(ROWS);
    expect(flood.ids).toHaveLength(ROWS * BOSSES.tiddi.phasePerRow);
    expect(of(two, 'drop')).toHaveLength(1);
    queen.hp = queen.maxHp * 0.3;
    const three = b.step(0.05);
    expect(of(three, 'phase')[0]).toMatchObject({ phase: 3 });
    expect(of(three, 'drop')).toHaveLength(1);
    expect(skills(three, 'swarm')).toHaveLength(1);
  });

  it('surang burrows forward untouchable, quakes on the way out, and the enraged one brings moles', () => {
    const b = solo([{ t: 0, type: 'surang', row: 2, enraged: true }], 80, {}, [15, 0, 0, 0, 0, 0]);
    put(b, 2, 0, 'mirchi', 3);
    const down = until(b, 30, (e) => e.k === 'burrow');
    const chief = boss(b);
    expect(of(down, 'burrow')[0]).toMatchObject({ id: chief.id, under: true });
    expect(chief.under).toBe(true);
    const hp = chief.hp;
    const x = chief.x;
    expect(hp).toBeLessThan(chief.maxHp);
    const up = until(b, 5, (e) => e.k === 'burrow');
    const out = up.findIndex((e) => e.k === 'burrow');
    expect(of(up.slice(0, out), 'shot')).toHaveLength(0);
    expect(up[out]).toMatchObject({ id: chief.id, under: false });
    expect(chief.under).toBe(false);
    expect(x - chief.x).toBeCloseTo(BOSSES.surang.burrowDist, 1);
    const quake = skills(up, 'quake')[0]!;
    expect(quake.cells).toEqual(around(cellOf(2, Math.floor(chief.x))));
    for (const c of quake.cells!) expect(b.canAct(c)).toBe(false);
    const moles = skills(up, 'summon')[0]!;
    expect(moles.ids).toHaveLength(BOSSES.surang.moles);
    expect(moles.rows).toEqual([1, 3]);
    expect(b.pests.filter((p) => p.type === 'mole')).toHaveLength(2);
    run(b, 1.6);
    for (const c of quake.cells!) expect(b.canAct(c)).toBe(true);

    const calm = lone('surang', false, 60);
    const ev = run(calm, 25);
    expect(skills(ev, 'quake').length).toBeGreaterThan(0);
    expect(skills(ev, 'summon')).toHaveLength(0);
  });

  it('pala marks a 3×3, then freezes those cells — dragging out in time dodges it; enraged adds hail', () => {
    const b = lone('pala', true, 90);
    put(b, 0, 0, 'kaddu', 2);
    const warn = until(b, 30, (e) => e.k === 'skill' && e.skill === 'frostWarn');
    const mark = skills(warn, 'frostWarn')[0]!;
    expect(mark.cells).toEqual(around(cellOf(0, 0)));
    expect(mark.in).toBe(BOSSES.pala.frostWarn);
    expect(b.frostWarnings).toHaveLength(1);
    expect(b.canAct(cellOf(0, 0))).toBe(true);
    // 预警时拖走
    expect(b.drag(cellOf(0, 0), cellOf(3, 0))).toBe('move');
    const land = until(b, 3, (e) => e.k === 'skill' && e.skill === 'frost');
    const frost = skills(land, 'frost')[0]!;
    expect(frost.cells).toEqual(mark.cells);
    expect(frost.secs).toBe(BOSSES.pala.frostTime);
    expect(b.canAct(cellOf(0, 0))).toBe(false);
    expect(b.canAct(cellOf(3, 0))).toBe(true);
    expect(b.frostWarnings).toHaveLength(0);
    run(b, 3.1);
    expect(b.canAct(cellOf(0, 0))).toBe(true);

    const hp = b.grid[cellOf(3, 0)]!.hp;
    const hail = skills(
      until(b, 20, (e) => e.k === 'skill' && e.skill === 'hail'),
      'hail',
    )[0]!;
    expect(hail).toMatchObject({ row: 3, cells: [cellOf(3, 0)] });
    expect(hp - b.grid[cellOf(3, 0)]!.hp).toBeCloseTo(FORMS.kaddu[1]!.hp * BOSSES.pala.hailDmg, 0);

    const calm = lone('pala', false, 70);
    put(calm, 2, 2, 'kaddu', 5);
    const ev = run(calm, 30);
    expect(skills(ev, 'frost').length).toBeGreaterThan(0);
    expect(skills(ev, 'hail')).toHaveLength(0);
  });

  it('deemak has three phases: mites in every row → burrow and quake → frost and haste', () => {
    const b = lone('deemak', false, 100);
    put(b, 0, 0, 'kaddu', 5);
    const one = run(b, 14);
    const queen = boss(b);
    const mites = skills(one, 'spawn')[0]!;
    expect(mites.rows).toEqual([0, 1, 2, 3, 4]);
    expect(mites.ids).toHaveLength(ROWS);
    expect(skills(one, 'quake')).toHaveLength(0);
    b.pests.splice(0, b.pests.length, queen);
    const slowX = queen.x;
    run(b, 1);
    const pace = slowX - queen.x;

    queen.hp = queen.maxHp * 0.6;
    const two = until(b, 12, (e) => e.k === 'skill' && e.skill === 'quake');
    expect(of(two, 'phase')[0]).toMatchObject({ id: queen.id, phase: 2 });
    expect(of(two, 'burrow').map((e) => e.under)).toEqual([true, false]);
    expect(skills(two, 'quake')).toHaveLength(1);
    expect(skills(two, 'spawn')).toHaveLength(0);

    queen.hp = queen.maxHp * 0.3;
    const three = until(b, 12, (e) => e.k === 'skill' && e.skill === 'frost');
    expect(of(three, 'phase')[0]).toMatchObject({ phase: 3 });
    expect(skills(three, 'frostWarn')).toHaveLength(1);
    expect(skills(three, 'frost')[0]!.cells).toEqual(around(cellOf(0, 0)));
    const fastX = queen.x;
    run(b, 1);
    expect((fastX - queen.x) / pace).toBeCloseTo(1 + BOSSES.deemak.haste, 1);
    expect(of([...two, ...three], 'drop')).toHaveLength(2);

    // 打死再掉一个
    put(b, queen.row, 0, 'mirchi', 1);
    queen.hp = 1e-6;
    const end = run(b, 3);
    expect(of(end, 'die')[0]).toMatchObject({ type: 'deemak' });
    expect(of(end, 'drop')).toHaveLength(1);
    expect(b.state).toBe('won');
  });

  it('a burrowing or charging boss next to the house is never pulled back (no stalemate)', () => {
    for (const type of ['deemak', 'surang', 'stag'] as const) {
      const b = lone(type, false, 100);
      run(b, 10);
      const it = boss(b);
      it.x = 0.1;
      if (type === 'deemak') it.hp = it.maxHp * 0.5;
      let far = it.x;
      for (let t = 0; t < 30 && b.state === 'play'; t += 0.05) {
        b.step(0.05);
        far = Math.max(far, it.x);
      }
      expect(far).toBe(0.1);
      expect(b.state).toBe('lost');
    }
  });

  it('every boss stage really uses its skills when the bot plays it', () => {
    const levelsAt = botCampaign(MAX_STAGE).rows.map((r) => r.levels);
    for (let n = 10; n <= MAX_STAGE; n += 10) {
      const at = bossAt(n)!;
      const info = BOSSES[at.id];
      const want = new Set<string>([...info.skills, ...(at.enraged ? info.enragedSkills : [])]);
      const seen = new Set<string>();
      for (let seed = 1; seed <= 6 && [...want].some((s) => !seen.has(s)); seed++) {
        const b = new Battle(makeStage(n), { levels: levelsAt[n - 1]!, seed });
        let id = -1;
        for (let i = 0; i < 1800 && b.state === 'play'; i++) {
          botAct(b);
          for (const e of b.step(0.5)) {
            if (e.k === 'spawn' && e.type === at.id) {
              id = e.id;
              expect(!!e.enraged).toBe(at.enraged);
            }
            if (e.k === 'skill' && e.id === id) seen.add(e.skill);
          }
        }
      }
      for (const s of want) expect(seen.has(s), `${n} ${at.id} ${s}`).toBe(true);
    }
  }, 120000);
});

describe('drops', () => {
  /** 三只甲虫在第 2 行、一只在第 0 行，已经爬进场；场上放一个指定道具。 */
  function scene(type: DropId, n = 45) {
    const b = solo(
      [
        { t: 0, type: 'beetle', row: 2 },
        { t: 0.5, type: 'beetle', row: 2 },
        { t: 1, type: 'beetle', row: 2 },
        { t: 1, type: 'beetle', row: 0 },
      ],
      n,
      { drops: [type] },
    );
    run(b, 17);
    inner(b).addDrop(2, 3, false);
    const shown = b.step(0.05);
    return { b, id: b.drops[0]!.id, shown };
  }
  /** 捡起来并马上用掉。 */
  const grab = (b: Battle, id: number) => {
    const type = b.drops.find((d) => d.id === id)!.type;
    return b.collect(id) && b.useItem(type);
  };
  const used = (b: Battle) => of(b.step(0.05), 'use')[0]!;

  it('a drop lies where the pest died for a moment, at most 3 at a time, then flies into the bag', () => {
    const { b, id, shown } = scene('bucket');
    expect(of(shown, 'drop')).toEqual([{ k: 'drop', id, type: 'bucket', row: 2, x: 3 }]);
    expect(b.drops[0]).toMatchObject({ id, type: 'bucket', row: 2, x: 3 });
    expect(b.drops[0]!.until - b.drops[0]!.born).toBe(DROP_TIME);
    for (let i = 0; i < 5; i++) inner(b).addDrop(1, 2, false);
    expect(b.drops).toHaveLength(DROP_MAX);
    // Boss 的掉落一定出：最早的先收进包里
    inner(b).addDrop(1, 2, true);
    expect(b.drops).toHaveLength(DROP_MAX);
    expect(of(b.step(0.05), 'pick')[0]).toMatchObject({ k: 'pick', id });
    expect(b.collect(id)).toBe(false);
    const gone = of(run(b, DROP_TIME + 0.2, 0.05), 'pick');
    expect(gone).toHaveLength(DROP_MAX);
    expect(b.drops).toHaveLength(0);
  });

  it('bucket gives water, more in later bands; a drop can only be collected once', () => {
    const { b, id } = scene('bucket');
    const water = b.water;
    expect(b.collect(id)).toBe(true);
    expect(b.collect(id)).toBe(false);
    expect(b.collect(999)).toBe(false);
    expect(b.water).toBe(water + DROP_FX.bucket(4));
    expect(used(b)).toEqual({ k: 'use', id, type: 'bucket', amount: DROP_FX.bucket(4) });
    expect(b.collected).toBe(1);
    expect(DROP_FX.bucket(0)).toBe(60);
    expect(DROP_FX.bucket(9)).toBe(150);
  });

  it('items stack; using one starts a cooldown that is longer for stronger items, never over 20 s', () => {
    const { b, id } = scene('khaad');
    put(b, 4, 0, 'mirchi', 2);
    b.collect(id);
    inner(b).addDrop(1, 2, false);
    b.collect(b.drops[0]!.id);
    expect(of(b.step(0.05), 'pick').map((e) => e.count)).toEqual([1, 2]);
    expect(b.useItem('khaad')).toBe(true);
    expect(b.itemState('khaad')).toBe('cd');
    expect(b.useItem('khaad')).toBe(false);
    expect(b.bag.count('khaad')).toBe(1);
    expect(b.bag.left('khaad', b.time)).toBeCloseTo(cooldownOf('khaad', 4));
    for (const d of DROPS) expect(cooldownOf(d, 9)).toBeLessThanOrEqual(20);
    expect(cooldownOf('golden', 0)).toBeGreaterThan(cooldownOf('rain', 0));
  });

  it('khaad heals everything and speeds plants up for 6 s', () => {
    const { b, id } = scene('khaad');
    put(b, 4, 0, 'mirchi', 2);
    b.grid[cellOf(4, 0)]!.hp = 1;
    grab(b, id);
    expect(b.grid[cellOf(4, 0)]!.hp).toBe(FORMS.mirchi[1]!.hp);
    expect(b.rateOf(cellOf(4, 0))).toBeCloseTo(1.5);
    expect(used(b)).toMatchObject({ type: 'khaad', cells: [cellOf(4, 0)], secs: 6 });
    run(b, 6.1);
    expect(b.rateOf(cellOf(4, 0))).toBe(1);
  });

  it('spray hits the whole busiest row', () => {
    const { b, id } = scene('spray');
    const row2 = b.pests.filter((p) => p.row === 2).map((p) => p.id);
    expect(b.busiestRow()).toBe(2);
    grab(b, id);
    expect(used(b)).toMatchObject({ type: 'spray', row: 2, targets: row2 });
    expect(b.pests.map((p) => p.row)).toEqual([0]); // 伤害 > 一只甲虫的血
    expect(b.pests[0]!.hp).toBe(b.pests[0]!.maxHp);
    expect(DROP_FX.spray(9)).toBeGreaterThan(DROP_FX.spray(2));
  });

  it('scare pushes the busiest row back 1.5 cells and slows it', () => {
    const { b, id } = scene('scare');
    const xs = b.pests.map((p) => p.x);
    grab(b, id);
    const e = used(b);
    expect(e).toMatchObject({ type: 'scare', row: 2, secs: 3 });
    expect(e.targets).toHaveLength(3);
    b.pests.forEach((p, i) => {
      // collect 之后又走了一拍，所以只比到 1 位小数
      if (p.row === 2) {
        expect(p.x - xs[i]!).toBeCloseTo(DROP_FX.scarePush, 1);
        expect(p.slow).toBe(DROP_FX.scareSlow);
        expect(p.slowUntil).toBeGreaterThan(b.time + 2.5);
      } else expect(p.x).toBeLessThanOrEqual(xs[i]!);
    });
  });

  it('rain gives water and heals 30%', () => {
    const { b, id } = scene('rain', 55);
    put(b, 4, 0, 'kaddu', 1);
    b.grid[cellOf(4, 0)]!.hp = 32;
    const water = b.water;
    grab(b, id);
    expect(b.water).toBe(water + DROP_FX.rain(5));
    expect(b.grid[cellOf(4, 0)]!.hp).toBeCloseTo(32 + 320 * 0.3);
    expect(used(b)).toMatchObject({ type: 'rain', amount: DROP_FX.rain(5), cells: [cellOf(4, 0)] });
  });

  it('thanda freezes every pest (bosses for half as long)', () => {
    const { b, id } = scene('thanda', 25);
    const stag = solo([{ t: 0, type: 'stag', row: 2 }], 25, { drops: ['thanda'] });
    run(stag, 12);
    inner(stag).addDrop(2, 3, false);
    grab(stag, stag.drops[0]!.id);
    const secs = DROP_FX.thanda(2);
    expect(boss(stag).frozenUntil).toBeCloseTo(stag.time + secs / 2);
    const xs = b.pests.map((p) => p.x);
    grab(b, id);
    const e = used(b);
    expect(e.secs).toBe(secs);
    expect(e.targets).toEqual(b.pests.map((p) => p.id));
    run(b, 1.5);
    expect(b.pests.map((p) => p.x)).toEqual(xs);
    run(b, 1.5);
    expect(b.pests[0]!.x).toBeLessThan(xs[0]!);
    expect(DROP_FX.thanda(0)).toBe(2);
    expect(DROP_FX.thanda(9)).toBe(3);
  });

  it('dawa gives a heart back, and is kept when hearts are full', () => {
    const { b, id } = scene('dawa');
    b.hearts = 1;
    grab(b, id);
    expect(b.hearts).toBe(2);
    expect(used(b)).toMatchObject({ k: 'use', type: 'dawa', hearts: 2 });
    b.hearts = HEARTS;
    inner(b).addDrop(0, 1, false);
    b.collect(b.drops[0]!.id);
    b.time += 30; // 跳过冷却
    expect(b.bag.count('dawa')).toBeGreaterThan(0);
    expect(b.itemState('dawa')).toBe('wait');
    expect(b.useItem('dawa')).toBe(false);
  });

  it('golden seed levels up one plant that is not maxed', () => {
    const { b, id } = scene('golden', 85);
    put(b, 4, 0, 'mirchi', MAX_LEVEL);
    put(b, 4, 1, 'pudina', 2);
    grab(b, id);
    expect(b.grid[cellOf(4, 1)]).toMatchObject({ type: 'pudina', level: 3 });
    expect(b.grid[cellOf(4, 0)]!.level).toBe(MAX_LEVEL);
    expect(used(b)).toMatchObject({ k: 'use', type: 'golden', cell: cellOf(4, 1), level: 3 });
    b.grid[cellOf(4, 1)] = null;
    inner(b).addDrop(0, 1, false);
    b.collect(b.drops[0]!.id);
    b.grid.fill(null);
    put(b, 4, 0, 'mirchi', MAX_LEVEL);
    expect(b.bag.count('golden')).toBe(1);
    expect(b.useItem('golden')).toBe(false);
  });

  it('pests drop items from the band pool while the bot plays, and it picks them up', () => {
    expect(BAND_DROPS).toHaveLength(10);
    expect(BAND_DROPS[9]).toEqual(DROPS);
    for (const n of [5, 15, 25, 35, 45, 55, 65, 75, 85, 95]) {
      const pool = makeStage(n).drops;
      let drops = 0;
      let uses = 0;
      // 一关只有二三十只虫，掉率约 6%：打三局一定见得到
      for (let seed = 1; seed <= 3; seed++) {
        const levels = zero.map(() => Math.round(n / 5.3));
        const b = new Battle(makeStage(n), { levels, seed: n * 10 + seed });
        for (let i = 0; i < 1800 && b.state === 'play'; i++) {
          botAct(b);
          for (const e of b.step(0.5)) {
            if (e.k === 'drop') {
              drops++;
              expect(pool).toContain(e.type);
              expect(e.row).toBeGreaterThanOrEqual(0);
              expect(e.x).toBeGreaterThan(0);
              expect(e.x).toBeLessThan(COLS);
            }
            if (e.k === 'use') uses++;
          }
          expect(b.drops.length).toBeLessThanOrEqual(DROP_MAX);
        }
      }
      expect(drops, `stage ${n}`).toBeGreaterThan(0);
      expect(uses, `stage ${n}`).toBeGreaterThan(0);
    }
  });
});

describe('traps', () => {
  /** 没有害虫的空场，手动放一个陷阱。 */
  function field(kind: TrapKind, n = 95) {
    const b = solo([{ t: 300, type: 'beetle', row: 0 }], n, { traps: [kind] });
    return b;
  }
  const start = (b: Battle, kind: TrapKind) => {
    expect(inner(b).startTrap(kind)).toBe(true);
    return b.step(0.05);
  };

  it('weed takes an empty cell until tapped twice (or 15 s)', () => {
    const b = field('weed');
    put(b, 2, 2, 'mirchi', 1);
    const ev = start(b, 'weed');
    const weed = of(ev, 'trap')[0]!;
    expect(weed).toMatchObject({ kind: 'weed', taps: TRAP_FX.weedTaps });
    const cell = weed.cell!;
    expect(b.grid[cell]).toBeNull();
    expect(b.traps[0]).toMatchObject({ id: weed.id, kind: 'weed', state: 'on', cell, taps: 2 });
    expect(b.blocked(cell)).toBe(true);
    b.water = 1000;
    expect(b.canPlant(0, cell)).toBe(false);
    expect(b.plant(0, cell)).toBeNull();
    expect(b.drag(cellOf(2, 2), cell)).toBeNull();
    expect(b.tapTrap(weed.id)).toBe(true);
    expect(of(b.step(0.05), 'trapTap')).toEqual([{ k: 'trapTap', id: weed.id, left: 1 }]);
    expect(b.tapTrap(weed.id)).toBe(true);
    const done = b.step(0.05);
    expect(of(done, 'trapTap')[0]!.left).toBe(0);
    expect(of(done, 'trapEnd')).toEqual([{ k: 'trapEnd', id: weed.id, kind: 'weed' }]);
    expect(b.tapTrap(weed.id)).toBe(false);
    expect(b.blocked(cell)).toBe(false);
    expect(b.plant(0, cell)).toBe('plant');
    expect(b.trapsCleared).toBe(1);

    const other = of(start(b, 'weed'), 'trap')[0]!;
    const waited = run(b, TRAP_FX.weedTime + 0.2);
    expect(of(waited, 'trapEnd')[0]).toMatchObject({ id: other.id });
    expect(b.traps).toHaveLength(0);

    // 没有空格就不出
    const full = field('weed');
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) put(full, r, c, 'kaddu', 1);
    expect(inner(full).startTrap('weed')).toBe(false);
  });

  it('hail warns a row for 1.5 s, then takes 25% off every plant still in it', () => {
    const b = field('hail', 25);
    put(b, 1, 1, 'kaddu', 2);
    put(b, 1, 3, 'kaddu', 2);
    const warn = of(start(b, 'hail'), 'trapWarn')[0]!;
    expect(warn).toMatchObject({ kind: 'hail', row: 1, in: TRAP_FX.hailWarn });
    expect(b.traps[0]).toMatchObject({ state: 'warn', row: 1 });
    expect(b.tapTrap(warn.id)).toBe(false);
    // 把一棵拖到别的行躲开
    expect(b.drag(cellOf(1, 3), cellOf(3, 3))).toBe('move');
    const ev = run(b, 1.6, 0.05);
    expect(of(ev, 'trap')[0]).toMatchObject({
      id: warn.id,
      kind: 'hail',
      row: 1,
      cells: [cellOf(1, 1)],
    });
    expect(of(ev, 'trapEnd')[0]).toMatchObject({ id: warn.id, kind: 'hail' });
    const max = FORMS.kaddu[1]!.hp;
    expect(b.grid[cellOf(1, 1)]!.hp).toBeCloseTo(max * (1 - TRAP_FX.hailDmg));
    expect(b.grid[cellOf(3, 3)]!.hp).toBe(max);
    expect(b.traps).toHaveLength(0);
    expect(inner(field('hail', 25)).startTrap('hail')).toBe(false); // 没作物不出
  });

  it('wind shuffles the tray for free and locks it for 3 s', () => {
    const b = field('wind', 35);
    put(b, 2, 2, 'mirchi', 1);
    b.water = 1000;
    const ev = start(b, 'wind');
    expect(of(ev, 'trap')[0]).toMatchObject({ kind: 'wind', secs: TRAP_FX.windLock });
    expect(b.water).toBeGreaterThanOrEqual(1000);
    expect(b.trayLocked).toBe(true);
    expect(b.canPlant(0, cellOf(0, 0))).toBe(false);
    expect(b.reroll()).toBe(false);
    expect(b.drag(cellOf(2, 2), cellOf(2, 3))).toBe('move'); // 拖动不受影响
    const after = run(b, 3.1);
    expect(of(after, 'trapEnd')[0]).toMatchObject({ kind: 'wind' });
    expect(b.trayLocked).toBe(false);
    expect(b.plant(0, cellOf(0, 0))).toBe('plant');
  });

  it('frost marks two planted cells, then freezes those cells for 4 s', () => {
    const b = field('frost', 55);
    put(b, 0, 0, 'mirchi', 1);
    put(b, 4, 4, 'mirchi', 1);
    put(b, 2, 2, 'mirchi', 1);
    const warn = of(start(b, 'frost'), 'trapWarn')[0]!;
    expect(warn.kind).toBe('frost');
    expect(warn.cells).toHaveLength(TRAP_FX.frostCells);
    for (const c of warn.cells!) expect(b.grid[c]).not.toBeNull();
    const [a, c] = warn.cells as [number, number];
    // 一棵拖走躲开，另一棵留着
    const safe = cellOf(rowOf(a), 6);
    expect(b.drag(a, safe)).toBe('move');
    const ev = run(b, 1.6, 0.05);
    expect(of(ev, 'trap')[0]).toMatchObject({
      id: warn.id,
      cells: [a, c],
      secs: TRAP_FX.frostTime,
    });
    expect(b.canAct(a)).toBe(false);
    expect(b.canAct(c)).toBe(false);
    expect(b.canAct(safe)).toBe(true);
    expect(b.frostUntil[c]).toBeGreaterThan(b.time + 3.5);
    const end = run(b, 4.1);
    expect(of(end, 'trapEnd')[0]).toMatchObject({ id: warn.id, kind: 'frost' });
    expect(b.canAct(c)).toBe(true);
  });

  it('a hole drains the plant above it 4% a second until tapped 3 times (or it is moved)', () => {
    const b = field('hole', 65);
    put(b, 2, 2, 'kaddu', 1);
    const hole = of(start(b, 'hole'), 'trap')[0]!;
    expect(hole).toMatchObject({ kind: 'hole', cell: cellOf(2, 2), taps: TRAP_FX.holeTaps });
    run(b, 5, 0.05);
    const max = FORMS.kaddu[0]!.hp;
    expect(b.grid[cellOf(2, 2)]!.hp).toBeCloseTo(max * (1 - 5.05 * TRAP_FX.holeDps), -1);
    // 拖走就不掉了
    b.drag(cellOf(2, 2), cellOf(2, 3));
    const hp = b.grid[cellOf(2, 3)]!.hp;
    run(b, 1);
    expect(b.grid[cellOf(2, 3)]!.hp).toBe(hp);
    expect(b.tapTrap(hole.id)).toBe(true);
    expect(b.tapTrap(hole.id)).toBe(true);
    expect(b.traps).toHaveLength(1);
    expect(b.tapTrap(hole.id)).toBe(true);
    const ev = b.step(0.05);
    expect(of(ev, 'trapTap').map((e) => e.left)).toEqual([2, 1, 0]);
    expect(of(ev, 'trapEnd')[0]).toMatchObject({ id: hole.id, kind: 'hole' });

    // 不管它：12 秒后自己合上；作物会被吃空
    const c = field('hole', 65);
    put(c, 2, 2, 'kaddu', 1);
    c.grid[cellOf(2, 2)]!.hp = 20;
    start(c, 'hole');
    const all = run(c, TRAP_FX.holeTime + 0.2);
    expect(of(all, 'eaten')[0]).toMatchObject({ cell: cellOf(2, 2) });
    expect(of(all, 'trapEnd')).toHaveLength(1);
  });

  it('traps come from the band table during waves: none on stage 1, none in a band’s opening wave, 2 at most', () => {
    expect(BAND_TRAPS[0]).toEqual([]);
    expect(new Set(BAND_TRAPS.flat())).toEqual(new Set(TRAPS));
    const watch = (n: number, lazy = false) => {
      const b = new Battle(makeStage(n), { levels: zero.map(() => Math.round(n / 5.3)), seed: n });
      const kinds: TrapKind[] = [];
      let wave = -1;
      let firstWave = -1;
      let taps = 0;
      for (let i = 0; i < 1800 && b.state === 'play'; i++) {
        botAct(b, { lazy });
        for (const e of b.step(0.5)) {
          if (e.k === 'wave') wave = e.index;
          if (e.k === 'trapTap') taps++;
          if (e.k === 'trap' || e.k === 'trapWarn') {
            if (firstWave < 0) firstWave = wave;
            kinds.push(e.kind);
          }
        }
        expect(b.traps.length).toBeLessThanOrEqual(2);
      }
      return { kinds, firstWave, taps, b };
    };
    for (const n of [1, 2, 9]) expect(watch(n).kinds).toHaveLength(0);
    for (const n of [15, 25, 35, 45, 55, 65, 75, 85, 95]) {
      const got = watch(n);
      expect(got.kinds.length, `stage ${n}`).toBeGreaterThan(0);
      for (const k of got.kinds) expect(makeStage(n).traps).toContain(k);
    }
    for (const n of [11, 21, 51, 91]) {
      const got = watch(n);
      expect(got.kinds.length).toBeGreaterThan(0);
      expect(got.firstWave).toBeGreaterThanOrEqual(1);
    }
    // 会点的 bot 点陷阱，懒 bot 不点
    expect(watch(15).taps).toBeGreaterThan(0);
    expect(watch(15, true).taps).toBe(0);
    expect(watch(15, true).b.itemsUsed).toBe(0);
  });
});

describe('stages', () => {
  it('all 100 stages generate; bosses, chapters, bands, drops and traps line up', () => {
    expect(MAX_STAGE).toBe(100);
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      expect(s.n).toBe(n);
      expect(s.boss).toBe(isBossStage(n));
      expect(s.boss).toBe(bossKind(n) !== null);
      expect(s.chapter).toBe(chapterOf(n));
      expect(s.band).toBe(bandOf(n));
      expect(s.drops).toEqual([...BAND_DROPS[s.band]!]);
      expect(s.traps).toEqual([...BAND_TRAPS[s.band]!]);
      const at = bossAt(n);
      expect(s.bossId).toBe(at?.id);
      expect(!!s.enraged).toBe(!!at?.enraged);
      if (at) expect(BOSSES[at.id].kind).toBe(bossKind(n));
      const all = s.waves.flatMap((w) => w.spawns);
      expect(all.length).toBeGreaterThan(5);
      // Boss 只在最后一波出一只，别的波没有 Boss
      const bosses = all.filter((x) => PEST[x.type].boss);
      expect(bosses.map((x) => x.type)).toEqual(s.bossId ? [s.bossId] : []);
      if (s.bossId) {
        expect(s.waves[s.waves.length - 1]!.spawns.some((x) => x.type === s.bossId)).toBe(true);
        expect(!!bosses[0]!.enraged).toBe(!!s.enraged);
      }
      for (const x of all) {
        expect(x.row).toBeGreaterThanOrEqual(0);
        expect(x.row).toBeLessThan(ROWS);
        expect(PEST[x.type].minion).toBeUndefined();
        if (!PEST[x.type].boss) expect(PEST[x.type].from).toBeLessThanOrEqual(n);
      }
      // 第二章每关主题里至少一种第二章害虫；第一章不会出第二章的
      const ch2 = s.theme.filter((p) => PEST[p].chapter === 2).length;
      if (n >= CH2_FROM) expect(ch2).toBeGreaterThan(0);
      else expect(ch2).toBe(0);
    }
    // 前两关只打中间三行
    for (const x of makeStage(1).waves.flatMap((w) => w.spawns))
      expect(x.row >= 1 && x.row <= 3).toBe(true);
    expect(COLS).toBe(7);
  }, 30_000);

  it('the boss table covers 10…100: mini bosses come back enraged, 50 is big, 100 is final', () => {
    const seen: string[] = [];
    for (let n = 10; n <= 100; n += 10) {
      const at = bossAt(n)!;
      seen.push(`${n}:${at.id}${at.enraged ? '!' : ''}`);
    }
    expect(seen).toEqual([
      '10:stag',
      '20:ghonga',
      '30:stag!',
      '40:ghonga!',
      '50:tiddi',
      '60:surang',
      '70:pala',
      '80:surang!',
      '90:pala!',
      '100:deemak',
    ]);
    for (const id of BOSS_IDS) {
      expect(PEST[id].boss).toBe(true);
      expect(BOSSES[id].hp).toBe(PEST[id].hp);
      expect(PEST[id].chapter).toBe(chapterOf(BOSSES[id].stage));
    }
    expect(bossAt(55)).toBeNull();
  });

  it('every new pest is introduced on its own stage and leads that stage', () => {
    const fresh = PESTS.filter((p) => !PEST[p].boss && !PEST[p].minion && PEST[p].from > 1);
    expect(fresh).toEqual([
      'locust',
      'hopper',
      'snail',
      'cater',
      'moth',
      'aphid',
      'parrot',
      'mole',
      'stink',
      'termite',
      'frostbug',
      'leafcut',
    ]);
    for (const p of fresh) {
      const s = makeStage(PEST[p].from);
      expect(s.fresh).toBe(p);
      expect(s.theme).toContain(p);
      expect(s.waves.flatMap((w) => w.spawns).some((x) => x.type === p)).toBe(true);
      expect(makeStage(PEST[p].from - 1).theme).not.toContain(p);
      expect(PEST[p].chapter).toBe(chapterOf(PEST[p].from));
    }
    expect(makeStage(2).fresh).toBeUndefined();
  });

  it('is repeatable and varied', () => {
    expect(makeStage(73)).toEqual(makeStage(73));
    const kinds = new Set<string>();
    for (let n = 30; n < 60; n++) kinds.add(makeStage(n).theme.join('+'));
    expect(kinds.size).toBeGreaterThan(10);
  });

  it('old saves from the 999-stage days still load: stage 300 plays as stage 100', () => {
    expect(makeStage(300)).toEqual(makeStage(100));
    expect(makeStage(0).n).toBe(1);
    const save = { ...newSave(), cleared: 300, gold: 5000, levels: [40, 40, 40, 40, 40, 40] };
    botSpend(save, save.cleared);
    expect(() => settleStage(save, 100, true, 3, 1)).not.toThrow();
    const b = new Battle(makeStage(save.cleared), {
      levels: save.levels,
      seed: 3,
      unlockStage: save.cleared,
    });
    expect(b.stage.bossId).toBe('deemak');
    for (let i = 0; i < 60; i++) {
      botAct(b);
      b.step(0.5);
    }
    const e = new Battle(makeStage(save.cleared), {
      levels: save.levels,
      seed: 3,
      unlockStage: save.cleared,
      endlessAnchor: save.cleared,
    });
    expect(e.band).toBe(9);
    expect(endlessWave(300, 2, 5)).toEqual(endlessWave(100, 2, 5));
    for (let i = 0; i < 200 && e.state === 'play'; i++) {
      botAct(e);
      e.step(0.5);
    }
    expect(e.time).toBeGreaterThan(50);
  });

  it('endless: harder every wave, a boss every 5 waves from the right chapter, same seed same run', () => {
    expect(endlessWave(50, 20, 1).hpUnit).toBeGreaterThan(endlessWave(50, 0, 1).hpUnit * 3);
    for (const [anchor, chapter] of [
      [10, 1],
      [45, 1],
      [51, 2],
      [100, 2],
    ] as const) {
      const got: string[] = [];
      for (let w = 0; w < 20; w++) {
        const { wave } = endlessWave(anchor, w, 9);
        const b = wave.spawns.filter((x) => PEST[x.type].boss);
        expect(wave.boss).toBe(w % 5 === 4);
        expect(b).toHaveLength(w % 5 === 4 ? 1 : 0);
        if (b[0]) got.push(b[0].type + (b[0].enraged ? '!' : ''));
        for (const x of wave.spawns) if (chapter === 1) expect(PEST[x.type].chapter).toBe(1);
      }
      const [a, c] = ENDLESS_BOSSES[chapter];
      expect(got).toEqual([a, c, `${a}!`, `${c}!`]);
    }
    const play = (anchor: number) => {
      const b = new Battle(makeStage(anchor), {
        levels: zero,
        seed: 2,
        endlessAnchor: anchor,
        unlockStage: anchor,
      });
      const log: string[] = [];
      for (let i = 0; i < 8000 && b.state === 'play'; i++) {
        botAct(b);
        for (const e of b.step(0.5)) log.push(JSON.stringify(e));
      }
      return { b, log };
    };
    const one = play(10);
    expect(one.b.state).toBe('lost');
    expect(one.b.wavesCleared).toBeGreaterThan(1);
    // 无尽用基准关所在段的掉落和陷阱
    const two = play(65);
    expect(two.b.band).toBe(6);
    expect(two.b.dropPool).toEqual(BAND_DROPS[6]);
    expect(two.b.trapPool).toEqual(BAND_TRAPS[6]);
    expect(two.log.join()).toBe(play(65).log.join());
    expect(two.log.some((l) => l.includes('"k":"drop"'))).toBe(true);
  }, 30_000);
});

describe('progression', () => {
  it('every stage 1–100 runs to an end with both bots: no exception, no endless loop', () => {
    const levelsAt = botCampaign(MAX_STAGE).rows.map((r) => r.levels);
    for (let n = 1; n <= MAX_STAGE; n++) {
      const levels = levelsAt[n - 1] ?? levelsAt[levelsAt.length - 1]!;
      for (const lazy of [false, true]) {
        const r = botPlay(n, levels, n * 7 + 1, n, { lazy });
        expect(r.time).toBeLessThan(900);
        expect(r.won || r.hearts === 0).toBe(true);
        expect(r.progress).toBeGreaterThanOrEqual(0);
        expect(r.progress).toBeLessThanOrEqual(1);
      }
    }
  }, 120000);

  it('an average player (the bot) can get through the whole campaign without paying', () => {
    const { rows } = botCampaign(MAX_STAGE);
    expect(rows[rows.length - 1]!.stage).toBe(MAX_STAGE);
    expect(rows[rows.length - 1]!.hearts).toBeGreaterThan(0);
    const tries = rows.reduce((s, r) => s + r.attempts, 0) / rows.length;
    expect(tries).toBeLessThan(1.6);
    expect(Math.max(...rows.map((r) => r.attempts))).toBeLessThanOrEqual(12);
    // 前 10 关是教学，不能卡人
    expect(Math.max(...rows.slice(0, 10).map((r) => r.attempts))).toBeLessThanOrEqual(2);
  }, 120000);

  it('beginners are not worse off: a lazy bot with no upgrades still clears most of 1–20', () => {
    let wins = 0;
    for (let n = 1; n <= 20; n++)
      for (let i = 0; i < 5; i++)
        if (botPlay(n, zero, n * 100 + i, n, { lazy: true, dt: 0.2 }).won) wins++;
    expect(wins).toBeGreaterThanOrEqual(85);
  }, 120000);
});
