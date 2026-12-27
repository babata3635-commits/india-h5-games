import { describe, expect, it } from 'vitest';
import { MAX_STAGE } from '../../_kit/src/td';
import { Battle, cellOf, type BattleEvent } from '../src/logic/battle';
import { botAct, botCampaign, botPlay } from '../src/logic/bot';
import {
  COLS,
  COST,
  FORMS,
  HEARTS,
  MAX_LEVEL,
  PEST,
  PLANTS,
  REROLL_COST,
  ROWS,
  START_WATER,
  UNLOCK,
  type PestId,
  type PlantId,
} from '../src/logic/defs';
import { endlessWave, isBossStage, makeStage, type StageDef } from '../src/logic/stage';

const zero = [0, 0, 0, 0, 0, 0];
const battle = (n = 1, seed = 1, unlockStage = 999) =>
  new Battle(makeStage(n), { levels: zero, seed, unlockStage });

/** 只有指定害虫的一关（测试专用）。 */
function custom(spawns: Array<{ t: number; type: PestId; row: number }>, n = 30): StageDef {
  return { ...makeStage(n), waves: [{ boss: false, spawns }] };
}
function put(b: Battle, row: number, col: number, type: PlantId, level = 1) {
  const f = FORMS[type][level - 1]!;
  b.grid[cellOf(row, col)] = { type, level, hp: f.hp, maxHp: f.hp, cd: 0, fired: 0 };
}
function run(b: Battle, seconds: number) {
  const events: BattleEvent[] = [];
  for (let t = 0; t < seconds && b.state === 'play'; t += 0.5) events.push(...b.step(0.5));
  return events;
}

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
  it('is deterministic for the same seed and actions', () => {
    const play = () => {
      const b = battle(33, 7);
      const log: string[] = [];
      for (let i = 0; i < 300 && b.state === 'play'; i++) {
        botAct(b);
        for (const e of b.step(0.5)) log.push(e.k + ('id' in e ? e.id : ''));
      }
      return log.join(',') + b.water + b.hearts;
    };
    expect(play()).toBe(play());
  });

  it('a chilli only shoots along its own row', () => {
    const b = new Battle(custom([{ t: 0, type: 'beetle', row: 1 }]), { levels: zero, seed: 1 });
    put(b, 2, 0, 'mirchi', 5);
    const events = run(b, 60);
    expect(events.some((e) => e.k === 'shot')).toBe(false);
    expect(events.filter((e) => e.k === 'leak')).toHaveLength(1);
  });

  it('pests stop to chew, pumpkins hold them and prick back', () => {
    const b = new Battle(custom([{ t: 0, type: 'beetle', row: 2 }], 1), { levels: zero, seed: 1 });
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

describe('stages', () => {
  it('all 999 stages generate, rows are valid, boss every 10', () => {
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      expect(s.boss).toBe(isBossStage(n));
      const all = s.waves.flatMap((w) => w.spawns);
      expect(all.length).toBeGreaterThan(5);
      expect(all.some((x) => x.type === 'stag')).toBe(s.boss);
      for (const x of all) {
        expect(x.row).toBeGreaterThanOrEqual(0);
        expect(x.row).toBeLessThan(ROWS);
        if (x.type !== 'stag') expect(PEST[x.type].from).toBeLessThanOrEqual(n);
      }
    }
    // 前两关只打中间三行
    for (const x of makeStage(1).waves.flatMap((w) => w.spawns))
      expect(x.row >= 1 && x.row <= 3).toBe(true);
    expect(COLS).toBe(7);
    // 999 关上万次断言，CI 上和其他包一起跑时会超过默认的 5 秒
  }, 30_000);

  it('is repeatable and varied', () => {
    expect(makeStage(123)).toEqual(makeStage(123));
    const kinds = new Set<string>();
    for (let n = 30; n < 60; n++) kinds.add(makeStage(n).theme.join('+'));
    expect(kinds.size).toBeGreaterThan(10);
  });

  it('endless waves keep getting harder until the garden falls', () => {
    expect(endlessWave(50, 20, 1).hpUnit).toBeGreaterThan(endlessWave(50, 0, 1).hpUnit * 3);
    const b = new Battle(makeStage(1), {
      levels: zero,
      seed: 2,
      endlessAnchor: 10,
      unlockStage: 10,
    });
    for (let i = 0; i < 8000 && b.state === 'play'; i++) {
      botAct(b);
      b.step(0.5);
    }
    expect(b.state).toBe('lost');
    expect(b.wavesCleared).toBeGreaterThan(1);
  });
});

describe('progression', () => {
  it('an average player (the bot) can get through the whole campaign without paying', () => {
    const { rows } = botCampaign(MAX_STAGE);
    expect(rows[rows.length - 1]!.stage).toBe(MAX_STAGE);
    const tries = rows.reduce((s, r) => s + r.attempts, 0) / rows.length;
    expect(tries).toBeLessThan(2);
    expect(Math.max(...rows.map((r) => r.attempts))).toBeLessThanOrEqual(30);
    // 前 10 关是教学，不能卡人
    expect(Math.max(...rows.slice(0, 10).map((r) => r.attempts))).toBeLessThanOrEqual(2);
  }, 120000);
});
