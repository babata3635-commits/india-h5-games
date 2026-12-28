import { describe, expect, it } from 'vitest';
import {
  MAX_STAGE,
  bandOf,
  bossKind,
  buyUpgrade,
  chapterOf,
  fmtBig,
  newSave,
  settleStage,
  stageGold,
  stageScale,
  upCost,
} from '../../_kit/src/td';
import { Battle, TICK, type BattleEvent, type Enemy } from '../src/logic/battle';
import { botAct, botCampaign, botFirstTry, botPlay } from '../src/logic/bot';
import {
  BAND_DROPS,
  BAND_TRAPS,
  BOSSES,
  BOSS_IDS,
  DROPS,
  DROP_FX,
  DROP_LIFE,
  INSTANT,
  cooldownOf,
  ENEMIES,
  ENEMY,
  TRAP_FX,
  bossAt,
  guardAt,
  type BossId,
  type DropId,
  type EnemyId,
  type TrapKind,
  FORMS,
  HEARTS,
  MAX_LEVEL,
  SLOTS,
  START_COINS,
  UNLOCK,
  WEAPONS,
  summonCost,
} from '../src/logic/defs';
import {
  ENDLESS_FROM,
  endlessWave,
  isBossStage,
  makeStage,
  tune,
  type StageDef,
} from '../src/logic/stage';

const zero = [0, 0, 0, 0, 0, 0];
const battle = (n = 1, seed = 1, unlockStage = 100) =>
  new Battle(makeStage(n), { levels: zero, seed, unlockStage });

/** 把棋盘清空后摆上指定武器（测试专用）。 */
function put(b: Battle, slot: number, type: (typeof WEAPONS)[number], level = 1) {
  b.slots[slot] = { type, level, cd: 0, stunUntil: 0, fired: 0 };
}

describe('weapon forms', () => {
  it('every weapon has 7 forms and each merge more than doubles its output', () => {
    for (const w of WEAPONS) {
      expect(FORMS[w]).toHaveLength(MAX_LEVEL);
      let prev = 0;
      for (const f of FORMS[w]) {
        // 一次出手的总伤害（多目标形态按目标数算）÷ 间隔
        const hits = w === 'bolt' ? f.chain : w === 'frost' ? Math.min(f.shots, 6) : f.shots;
        const out = (f.dmg * hits) / f.interval;
        if (prev) expect(out).toBeGreaterThan(prev * 2);
        prev = out;
      }
    }
  });

  it('forms change how the weapon attacks, not only the number', () => {
    expect(FORMS.archer.map((f) => f.shots)).toEqual([1, 1, 2, 2, 3, 3, 5]);
    expect(FORMS.archer[4]!.pierce).toBeGreaterThan(0);
    expect(FORMS.cannon[4]!.burn).toBeGreaterThan(0);
    expect(FORMS.cannon[6]!.shots).toBe(2);
    expect(FORMS.frost[4]!.freezeEvery).toBeGreaterThan(0);
    expect(FORMS.bolt[4]!.falloff).toBe(1);
    expect(FORMS.venom[2]!.spread).toBeGreaterThan(0);
    expect(FORMS.venom[4]!.vuln).toBeGreaterThan(0);
    expect(FORMS.drum.map((f) => f.aura)).toEqual([1, 1, 1, 1, 2, 2, 3]);
  });
});

describe('board actions', () => {
  it('summon costs more each time and lands on an empty slot', () => {
    const b = battle();
    expect(b.coins).toBe(START_COINS);
    const first = b.summon()!;
    expect(b.slots[first.slot]!.level).toBe(1);
    expect(b.coins).toBe(START_COINS - summonCost(0));
    expect(b.summonPrice).toBe(summonCost(1));
    b.coins = 0;
    expect(b.summon()).toBeNull();
  });

  it('only unlocked weapons are summoned', () => {
    const b = battle(1, 5, 1);
    b.coins = 1e9;
    for (let i = 0; i < SLOTS; i++) b.summon();
    for (const t of b.slots) expect(UNLOCK[t!.type]).toBe(1);
    expect(b.summon()).toBeNull(); // 满了
  });

  it('merges same type and level, swaps otherwise, moves to empty', () => {
    const b = battle();
    put(b, 0, 'archer', 2);
    put(b, 1, 'archer', 2);
    put(b, 2, 'cannon', 2);
    expect(b.drag(0, 1)).toBe('merge');
    expect(b.slots[0]).toBeNull();
    expect(b.slots[1]).toMatchObject({ type: 'archer', level: 3 });
    expect(b.drag(1, 2)).toBe('swap');
    expect(b.slots[2]!.type).toBe('archer');
    expect(b.drag(2, 7)).toBe('move');
    expect(b.slots[7]!.level).toBe(3);
    put(b, 3, 'drum', MAX_LEVEL);
    put(b, 4, 'drum', MAX_LEVEL);
    expect(b.canMerge(3, 4)).toBe(false);
  });

  it('drum speeds up neighbours; bigger drums reach further', () => {
    const b = battle();
    put(b, 6, 'drum', 1);
    put(b, 7, 'archer');
    put(b, 12, 'archer');
    put(b, 14, 'archer');
    b.drag(7, 8);
    b.drag(8, 7); // 触发重算
    expect(b.hasteOf(7)).toBeCloseTo(0.15);
    expect(b.hasteOf(12)).toBe(0); // 斜角
    b.slots[6]!.level = 5;
    b.drag(14, 13);
    expect(b.hasteOf(12)).toBeCloseTo(0.35);
    expect(b.hasteOf(13)).toBe(0);
    b.slots[6]!.level = 7;
    b.drag(13, 14);
    expect(b.hasteOf(14)).toBeCloseTo(0.25);
  });

  it('scrap frees the slot and refunds a little', () => {
    const b = battle();
    const s = b.summon()!;
    const before = b.coins;
    expect(b.scrap(s.slot)).toBeGreaterThan(0);
    expect(b.slots[s.slot]).toBeNull();
    expect(b.coins).toBeGreaterThan(before);
  });
});

/** 手写一关：只出指定的敌人（t 秒出场），不掉落、没陷阱，除非另外给。 */
function custom(
  spawns: [number, EnemyId][],
  extra: Partial<StageDef> = {},
  wave: { bossId?: BossId; enraged?: boolean } = {},
): StageDef {
  const boss = spawns.some(([, type]) => type === 'boss');
  return {
    ...makeStage(60),
    hpUnit: 100,
    waves: [{ boss, ...wave, spawns: spawns.map(([t, type]) => ({ t, type })) }],
    boss,
    drops: [],
    traps: [],
    ...extra,
  };
}
/** 开一局手写的关，跳过开场 1.5 秒的休息：第一次 step 就出 t=0 的敌人。 */
const fight = (stage: StageDef, seed = 1) => {
  const b = new Battle(stage, { levels: zero, seed });
  b.waveTime = -TICK;
  return b;
};
/** 推进 secs 秒，返回期间所有事件。 */
function run(b: Battle, secs: number, each?: (b: Battle) => void) {
  const out: BattleEvent[] = [];
  for (let t = 0; t < secs - 1e-9 && b.state === 'play'; t += TICK) {
    each?.(b);
    out.push(...b.step(TICK));
  }
  return out;
}
const skills = (events: BattleEvent[]) =>
  new Set(events.flatMap((e) => (e.k === 'skill' ? [e.skill] : [])));
const enemy = (b: Battle, type: EnemyId) => b.enemies.find((e) => e.type === type)!;

describe('battle', () => {
  it('is deterministic for the same seed and actions (drops, traps, boss skills included)', () => {
    const run2 = (n: number) => {
      const b = new Battle(makeStage(n), {
        levels: zero.map(() => Math.floor(n / 6)),
        seed: 99,
        unlockStage: n,
      });
      const log: string[] = [];
      for (let i = 0; i < 1600 && b.state === 'play'; i++) {
        botAct(b);
        for (const e of b.step(0.25)) log.push(JSON.stringify(e));
      }
      return log.join('|') + b.coins + b.hearts + b.state;
    };
    for (const n of [12, 45, 50, 68, 90, 100]) {
      const a = run2(n);
      expect(a).toBe(run2(n));
      expect(a).toContain('"k":"drop"');
      expect(a).toContain('"k":"use"');
      expect(a).toContain('"k":"trap"');
    }
  });

  it('loses hearts when enemies reach the gate and can be revived', () => {
    const b = battle(1);
    const events: BattleEvent[] = [];
    for (let i = 0; i < 2000 && b.state === 'play'; i++) events.push(...b.step(0.25));
    expect(b.state).toBe('lost');
    expect(events.filter((e) => e.k === 'leak')).toHaveLength(HEARTS);
    expect(b.revive()).toBe(true);
    expect(b.hearts).toBe(HEARTS);
    expect(b.enemies).toHaveLength(0);
    expect(b.state).toBe('play');
  });

  it('armour blunts small hits but not poison', () => {
    const mk = (type: 'archer' | 'venom') => {
      const b = fight(custom([[0, 'boss']]));
      put(b, 0, type, 1);
      b.step(4);
      return b.enemies[0]!;
    };
    const a = mk('archer');
    const v = mk('venom');
    // 弓 1 级伤害 10，Boss 护甲 6：每箭只进 4 点
    expect(a.maxHp - a.hp).toBeLessThan(4 * 9 + 1);
    expect(a.maxHp - a.hp).toBeGreaterThan(4 * 5);
    expect(v.maxHp - v.hp).toBeGreaterThan(7 * 2);
  });

  it('wins a stage and reports stars', () => {
    const r = botPlay(1, zero, 3);
    expect(r.won).toBe(true);
    expect(r.stars).toBeGreaterThanOrEqual(1);
  });

  it('crate adds coins', () => {
    const b = battle();
    const before = b.coins;
    b.crate();
    expect(b.coins).toBeGreaterThan(before);
  });
});

describe('minions each behave in their own way', () => {
  it('runner dashes in bursts', () => {
    const b = fight(custom([[0, 'runner']]));
    const ev = run(b, 6);
    const dashes = ev.filter((e) => e.k === 'skill' && e.skill === 'dash');
    expect(dashes.length).toBeGreaterThanOrEqual(1);
    const e = enemy(b, 'runner');
    // 6 秒里至少冲了 1 秒：比匀速走得远
    expect(e.pos).toBeGreaterThan(ENEMY.runner.speed * 6 * 1.05);
    expect(e.dashUntil).toBeGreaterThan(0);
  });

  it('brute shrugs off half of slows and freezes', () => {
    const mk = (type: EnemyId) => {
      const b = fight(custom([[0, type]], { hpUnit: 1e6 }));
      put(b, 0, 'frost', 5);
      run(b, 3.2); // 第 4 次出手带冰冻
      return { e: enemy(b, type), now: b.time };
    };
    const g = mk('grunt');
    const br = mk('brute');
    expect(br.e.slow).toBeCloseTo(g.e.slow / 2);
    expect(g.e.frozenUntil - g.now).toBeGreaterThan(0.5);
    expect(br.e.frozenUntil - br.now).toBeCloseTo(g.e.frozenUntil - g.now - 0.4);
  });

  it('shield blocks single direct shots, then breaks; splash, bolt, poison and drum ignore it', () => {
    const b = fight(custom([[0, 'shield']], { band: 5, hpUnit: 1e5 }));
    put(b, 0, 'archer', 1);
    const sh = () => enemy(b, 'shield');
    const ev = run(b, 0.6);
    expect(sh().maxHp).toBe(sh().hp); // 两箭都被挡了
    expect(ev.filter((e) => e.k === 'block')).toHaveLength(2);
    expect(sh().guard).toBe(guardAt(5) - 2);
    const more = run(b, 2);
    expect(more.filter((e) => e.k === 'guardBreak')).toHaveLength(1);
    expect(sh().guard).toBe(0);
    expect(sh().hp).toBeLessThan(sh().maxHp);

    for (const w of ['bolt', 'venom', 'drum'] as const) {
      const c = fight(custom([[0, 'shield']], { hpUnit: 1e5 }));
      put(c, 0, w, 1);
      const evs = run(c, 3);
      expect(evs.some((e) => e.k === 'block')).toBe(false);
      expect(enemy(c, 'shield').hp).toBeLessThan(enemy(c, 'shield').maxHp);
    }
    // 炮：直接命中的那一发被挡，旁边的照样被溅到
    const c = fight(
      custom(
        [
          [0, 'shield'],
          [0.05, 'brute'],
        ],
        { hpUnit: 1e5 },
      ),
    );
    put(c, 0, 'cannon', 1);
    const evs = run(c, 2);
    expect(evs.filter((e) => e.k === 'block')).toHaveLength(2);
    expect(enemy(c, 'shield').hp).toBe(enemy(c, 'shield').maxHp);
    expect(enemy(c, 'brute').hp).toBeLessThan(enemy(c, 'brute').maxHp);
    // 冰片被挡下：不减速
    const f = fight(custom([[0, 'shield']], { hpUnit: 1e5 }));
    put(f, 0, 'frost', 1);
    run(f, 0.5);
    expect(enemy(f, 'shield').slowUntil).toBe(0);
  });

  it('splitter breaks into swarm', () => {
    const b = fight(custom([[0, 'splitter']], { hpUnit: 1 }));
    put(b, 0, 'archer', 3);
    const ev = run(b, 1);
    expect(ev.some((e) => e.k === 'die' && e.type === 'splitter')).toBe(true);
    const kids = ev.filter((e) => e.k === 'spawn' && e.type === 'swarm');
    expect(kids).toHaveLength(3);
    expect(kids.every((e) => e.k === 'spawn' && e.by !== undefined)).toBe(true);
  });

  it('healer heals nearby allies', () => {
    const b = fight(
      custom(
        [
          [0, 'healer'],
          [0, 'grunt'],
        ],
        { hpUnit: 1e4 },
      ),
    );
    run(b, 0.5);
    enemy(b, 'grunt').hp /= 2;
    const ev = run(b, 3);
    expect(ev.some((e) => e.k === 'heal')).toBe(true);
    expect(enemy(b, 'grunt').hp).toBeGreaterThan(enemy(b, 'grunt').maxHp / 2);
  });

  it('digger burrows: untouchable underground, comes back up, never leaks from below', () => {
    const b = fight(custom([[0, 'digger']], { hpUnit: 1e6 }));
    put(b, 0, 'archer', 1);
    put(b, 1, 'drum', 1);
    const seq: boolean[] = [];
    let hpDown = 0;
    let shotsUnder = 0;
    let surfacedBeforeGate = true;
    b.step(TICK);
    for (let i = 0; i < 400 && b.state === 'play' && b.enemies.length; i++) {
      const e = b.enemies[0]!;
      const before = e.hp;
      const wasUnder = e.under;
      for (const ev of b.step(TICK)) {
        if (ev.k === 'burrow') seq.push(ev.under);
        if (ev.k === 'shot' && wasUnder && e.under) shotsUnder++;
      }
      if (wasUnder && e.under && e.hp < before) hpDown++;
      if (e.pos > 0.9 && e.under) surfacedBeforeGate = false;
    }
    expect(seq.slice(0, 4)).toEqual([true, false, true, false]);
    expect(hpDown).toBe(0);
    expect(shotsUnder).toBe(0);
    expect(surfacedBeforeGate).toBe(true);
  });

  it('kite flies over cannon and venom; archers hit it harder; it slows but does not freeze', () => {
    for (const w of ['cannon', 'venom'] as const) {
      const b = fight(custom([[0, 'kite']], { hpUnit: 1e5 }));
      put(b, 0, w, 3);
      const ev = run(b, 4);
      expect(ev.some((e) => e.k === 'shot')).toBe(false);
      expect(enemy(b, 'kite').hp).toBe(enemy(b, 'kite').maxHp);
    }
    const dmgTo = (type: EnemyId) => {
      const b = fight(custom([[0, type]], { hpUnit: 1e5 }));
      put(b, 0, 'archer', 1);
      run(b, 0.2);
      return enemy(b, type).maxHp - enemy(b, type).hp;
    };
    expect(dmgTo('kite')).toBeCloseTo(dmgTo('grunt') * 1.5);
    const b = fight(custom([[0, 'kite']], { hpUnit: 1e6 }));
    put(b, 0, 'frost', 5);
    run(b, 6);
    expect(enemy(b, 'kite').frozenUntil).toBe(0);
    expect(enemy(b, 'kite').slowUntil).toBeGreaterThan(0);
  });

  it('bomber stuns a weapon when it dies', () => {
    const b = fight(custom([[0, 'bomber']], { hpUnit: 1 }));
    put(b, 0, 'archer', 3);
    const ev = run(b, 1);
    const bomb = ev.find((e) => e.k === 'skill' && e.skill === 'bomb');
    expect(bomb).toMatchObject({ slot: 0, time: 2 });
    expect(b.slots[0]!.stunUntil).toBeGreaterThan(b.time + 1);
  });

  it('thief takes coins instead of a heart', () => {
    const b = fight(
      custom([
        [0, 'thief'],
        [30, 'grunt'],
      ]),
    );
    b.coins = 200;
    const ev = run(b, 12);
    const steal = ev.find((e) => e.k === 'skill' && e.skill === 'steal');
    expect(steal).toMatchObject({ coins: 60 });
    expect(b.coins).toBe(140);
    expect(b.hearts).toBe(HEARTS);
    expect(ev.some((e) => e.k === 'leak')).toBe(false);
    expect(b.enemies.some((e) => e.type === 'thief')).toBe(false);
  });

  it('fogger veils its neighbours: archer, cannon and frost cannot aim, bolt still hits', () => {
    const b = fight(
      custom(
        [
          [0, 'fogger'],
          [0.2, 'grunt'],
        ],
        { hpUnit: 1e6 },
      ),
    );
    const ev = run(b, 3);
    const fog = ev.find((e) => e.k === 'skill' && e.skill === 'fog');
    expect(fog).toBeDefined();
    expect(b.enemies.every((e) => e.veiledUntil > b.time)).toBe(true);
    for (const w of ['archer', 'cannon', 'frost'] as const) put(b, WEAPONS.indexOf(w), w, 1);
    expect(run(b, 1).some((e) => e.k === 'shot')).toBe(false);
    put(b, 10, 'bolt', 1);
    expect(run(b, 1).some((e) => e.k === 'shot' && e.type === 'bolt')).toBe(true);
  });

  it('dholak speeds up allies near it, not itself', () => {
    const b = fight(
      custom(
        [
          [0, 'dholak'],
          [0, 'grunt'],
          [8, 'grunt'],
        ],
        { hpUnit: 1e6 },
      ),
    );
    run(b, 1);
    const near = enemy(b, 'grunt');
    expect(near.hasteUntil).toBeGreaterThan(b.time);
    expect(near.haste).toBeCloseTo(0.3);
    expect(enemy(b, 'dholak').hasteUntil).toBe(0);
    expect(near.pos).toBeCloseTo(ENEMY.grunt.speed * 1.3 * 1, 2);
    run(b, 8);
    const far = b.enemies[b.enemies.length - 1]!;
    expect(far.hasteUntil).toBeLessThanOrEqual(b.time);
  });
});

describe('bosses', () => {
  /** 只有 Boss 的一关；血很厚，用 hurt 手动把血压到某个比例（再挨一下就会过线）。 */
  const bossFight = (id: BossId, enraged = false, seed = 1) => {
    const b = fight(custom([[0, 'boss']], { hpUnit: 1e5 }, { bossId: id, enraged }), seed);
    for (let s = 0; s < 6; s++) put(b, s, 'archer', 1);
    return b;
  };
  /** 把 Boss 的血压到某个比例（再挨一下就过线），顺手清掉挡在前面的小怪。 */
  const hurt = (b: Battle, to: number) => {
    for (let i = b.enemies.length - 1; i >= 0; i--)
      if (b.enemies[i]!.type !== 'boss') b.enemies.splice(i, 1);
    const e = enemy(b, 'boss');
    e.hp = e.maxHp * to;
  };

  it('table covers stages 10–100 and matches bossKind', () => {
    const seen: string[] = [];
    for (let n = 1; n <= MAX_STAGE; n++) {
      const at = bossAt(n);
      expect(!!at).toBe(bossKind(n) !== null);
      if (!at) continue;
      expect(BOSSES[at.id].kind).toBe(bossKind(n));
      expect(BOSSES[at.id].chapter).toBe(chapterOf(n));
      seen.push(`${n}:${at.id}${at.enraged ? '*' : ''}`);
    }
    expect(seen).toEqual([
      '10:ret',
      '20:pathar',
      '30:ret*',
      '40:pathar*',
      '50:aandhi',
      '60:kohra',
      '70:garaj',
      '80:kohra*',
      '90:garaj*',
      '100:ghanghor',
    ]);
    expect(BOSSES.aandhi.hp).toBeGreaterThan(BOSSES.ret.hp * 1.5);
    expect(BOSSES.ghanghor.hp).toBeGreaterThan(BOSSES.garaj.hp * 1.5);
  });

  it('spawn and wave events say which boss it is', () => {
    const b = bossFight('garaj', true);
    const ev = run(b, 2);
    expect(ev.find((e) => e.k === 'wave')).toMatchObject({
      boss: true,
      bossId: 'garaj',
      enraged: true,
    });
    expect(ev.find((e) => e.k === 'spawn')).toMatchObject({
      type: 'boss',
      boss: 'garaj',
      enraged: true,
    });
    expect(enemy(b, 'boss')).toMatchObject({ boss: 'garaj', enraged: true, phase: 1 });
  });

  it('ret roars; enraged ret also summons swarm', () => {
    const calm = run(bossFight('ret'), 20);
    expect(skills(calm)).toEqual(new Set(['roar']));
    expect(calm.filter((e) => e.k === 'roar').length).toBe(2); // 老事件还在
    const b = bossFight('ret', true);
    const ev = run(b, 20);
    expect(skills(ev)).toEqual(new Set(['roar', 'summon']));
    const s = ev.find((e) => e.k === 'skill' && e.skill === 'summon');
    expect(s).toMatchObject({ type: 'swarm' });
    expect(s && s.k === 'skill' && s.ids).toHaveLength(4);
    expect(enemy(b, 'boss').maxHp).toBeCloseTo(20 * 1.2 * BOSSES.ret.hp * 1e5);
  });

  it('pathar stomps to haste everyone; enraged pathar hardens', () => {
    const b = fight(
      custom(
        [
          [0, 'boss'],
          [0, 'grunt'],
        ],
        { hpUnit: 1e5 },
        { bossId: 'pathar' },
      ),
    );
    const ev = run(b, 6.5);
    expect(skills(ev)).toEqual(new Set(['stomp']));
    expect(enemy(b, 'grunt').haste).toBeCloseTo(0.4);
    expect(enemy(b, 'grunt').hasteUntil).toBeGreaterThan(b.time);

    const h = bossFight('pathar', true);
    const evs = run(h, 6.2);
    expect(skills(evs)).toEqual(new Set(['stomp', 'harden']));
    const boss = enemy(h, 'boss');
    expect(boss.hardUntil).toBeGreaterThan(h.time);
    // 石化时只受 30% 伤害：1 级弓 10 点，被厚护甲压到 25% = 2.5 点，再 ×0.3
    const before = boss.hp;
    h.step(TICK * 10);
    const perArrow = (before - boss.hp) / 6;
    expect(perArrow).toBeCloseTo(2.5 * 0.3, 2);
  });

  it('aandhi: phases at 66% / 33% bring a sandstorm on a whole row and a pack of runners', () => {
    const b = bossFight('aandhi');
    for (let s = 5; s < 10; s++) put(b, s, 'archer', 1); // 第二排摆满
    run(b, 1);
    hurt(b, 0.66);
    const ev = run(b, 1);
    expect(ev.find((e) => e.k === 'phase')).toMatchObject({ phase: 2 });
    const storm = ev.find((e) => e.k === 'skill' && e.skill === 'sandstorm');
    expect(storm).toMatchObject({ row: 0, slots: [0, 1, 2, 3, 4], hit: [0, 1, 2, 3, 4] });
    for (let s = 0; s < 5; s++) expect(b.slots[s]!.stunUntil).toBeGreaterThan(b.time + 1.5);
    const sum = ev.find((e) => e.k === 'skill' && e.skill === 'summon');
    expect(sum).toMatchObject({ type: 'runner' });
    expect(b.enemies.filter((e) => e.type === 'runner')).toHaveLength(5);
    expect(ev.filter((e) => e.k === 'drop')).toHaveLength(0); // 这一关没有掉落池
    hurt(b, 0.33);
    const ev2 = run(b, 4);
    expect(ev2.find((e) => e.k === 'phase')).toMatchObject({ phase: 3 });
    expect(enemy(b, 'boss').phase).toBe(3);
    expect(skills(ev2).has('roar')).toBe(true); // 进阶段 2 秒后就吼
  });

  it('kohra blinks forward into fog; enraged kohra leaves decoys that cost a heart', () => {
    const b = bossFight('kohra');
    const ev = run(b, 9.5);
    const blink = ev.find((e) => e.k === 'skill' && e.skill === 'blink');
    expect(blink).toBeDefined();
    if (blink?.k !== 'skill') throw new Error('no blink');
    expect(blink.to! - blink.from!).toBeCloseTo(0.06);
    expect(blink.ids).toBeUndefined();
    expect(enemy(b, 'boss').veiledUntil).toBeGreaterThan(b.time);
    // 雾里弓选不中它
    expect(run(b, 1).some((e) => e.k === 'shot')).toBe(false);

    const d = bossFight('kohra', true);
    const evs = run(d, 9.5);
    const bl = evs.find((e) => e.k === 'skill' && e.skill === 'blink');
    expect(bl && bl.k === 'skill' && bl.ids).toHaveLength(2);
    const decoys = d.enemies.filter((e) => e.type === 'decoy');
    expect(decoys).toHaveLength(2);
    expect(decoys[0]!.maxHp).toBeCloseTo(enemy(d, 'boss').maxHp * 0.15);
    for (const x of d.enemies) if (x.type === 'boss') x.pos = 0;
    for (let s = 0; s < 6; s++) d.slots[s] = null;
    decoys[0]!.pos = 0.999;
    const leak = run(d, 0.3).find((e) => e.k === 'leak');
    expect(leak).toMatchObject({ type: 'decoy', hearts: HEARTS - 1 });
  });

  it('garaj marks two weapons, then strikes the cells: dragging away dodges; enraged garaj rains', () => {
    const b = bossFight('garaj');
    const ev = run(b, 7.1);
    const warn = ev.find((e) => e.k === 'skill' && e.skill === 'thunderWarn');
    if (warn?.k !== 'skill') throw new Error('no warn');
    expect(warn.slots).toHaveLength(2);
    expect(warn.in).toBeCloseTo(1.2);
    expect(b.strikes).toHaveLength(1);
    const [s1, s2] = warn.slots as [number, number];
    expect(b.drag(s1, 14)).toBe('move'); // 躲开一个
    const ev2 = run(b, 1.3);
    const hit = ev2.find((e) => e.k === 'skill' && e.skill === 'thunder');
    expect(hit).toMatchObject({ slots: [s1, s2], hit: [s2] });
    expect(b.slots[14]!.stunUntil).toBeLessThanOrEqual(b.time);
    expect(b.slots[s2]!.stunUntil).toBeGreaterThan(b.time + 1);
    expect(b.strikes).toHaveLength(0);

    const r = bossFight('garaj', true);
    run(r, 1);
    hurt(r, 0.9);
    const evs = run(r, 6);
    const rain = evs.find((e) => e.k === 'skill' && e.skill === 'rain');
    expect(rain).toMatchObject({ amount: 0.08 });
    expect(skills(evs).has('thunderWarn') || skills(run(r, 2)).has('thunderWarn')).toBe(true);
  });

  it('ghanghor goes through three phases with different skills', () => {
    const b = bossFight('ghanghor');
    const p1 = run(b, 11);
    expect(skills(p1)).toEqual(new Set(['roar', 'summon']));
    const types = p1.flatMap((e) => (e.k === 'skill' && e.skill === 'summon' ? [e.type] : []));
    expect(types).toEqual(['grunt', 'shield']);
    hurt(b, 0.66);
    const p2 = run(b, 12);
    expect(p2.find((e) => e.k === 'phase')).toMatchObject({ phase: 2 });
    expect(skills(p2).has('blink')).toBe(true);
    expect(skills(p2).has('roar')).toBe(false);
    hurt(b, 0.33);
    // 等雾散了才打得到
    const p3 = run(b, 14);
    expect(p3.find((e) => e.k === 'phase')).toMatchObject({ phase: 3 });
    expect(skills(p3).has('thunderWarn')).toBe(true);
    expect(skills(p3).has('thunder')).toBe(true);
    const boss = enemy(b, 'boss');
    expect(boss.haste).toBeCloseTo(0.3);
    expect(boss.hasteUntil).toBeGreaterThan(b.time);
  });

  it('a boss drops an item at 66%, 33% and on death; reaching the gate loses at once', () => {
    const b = fight(
      custom(
        [
          [0, 'boss'],
          [60, 'grunt'],
        ],
        { hpUnit: 1, drops: ['josh'] },
        { bossId: 'ret' },
      ),
    );
    put(b, 0, 'archer', 2);
    const ev = run(b, 20);
    expect(ev.some((e) => e.k === 'die' && e.type === 'boss')).toBe(true);
    expect(ev.filter((e) => e.k === 'drop')).toHaveLength(3);
    const l = fight(custom([[0, 'boss']], {}, { bossId: 'pathar' }));
    const evs = run(l, 60);
    expect(evs.find((e) => e.k === 'leak')).toMatchObject({ type: 'boss', hearts: 0 });
    expect(l.state).toBe('lost');
  });

  it('every boss stage shows its skills when the bot plays it', () => {
    const want: Record<number, string[]> = {
      10: ['roar'],
      20: ['stomp'],
      30: ['roar', 'summon'],
      40: ['stomp', 'harden'],
      50: ['roar', 'sandstorm', 'summon'],
      60: ['blink'],
      70: ['thunderWarn', 'thunder'],
      80: ['blink'],
      90: ['thunderWarn', 'thunder', 'rain'],
      100: ['roar', 'summon', 'blink', 'thunderWarn'],
    };
    const { rows } = botCampaign(MAX_STAGE);
    for (const [n, list] of Object.entries(want)) {
      const seen = new Set<string>();
      let phases = 0;
      for (let seed = 1; seed <= 3; seed++) {
        const b = new Battle(makeStage(+n), { levels: rows[+n - 1]!.levels, seed });
        for (let i = 0; i < 3600 && b.state === 'play'; i++) {
          botAct(b);
          for (const e of b.step(0.25)) {
            if (e.k === 'skill') seen.add(e.skill);
            if (e.k === 'phase') phases++;
          }
        }
      }
      for (const s of list) expect(seen.has(s), `stage ${n} ${s}`).toBe(true);
      if (+n === 50 || +n === 100) expect(phases).toBeGreaterThanOrEqual(2);
    }
  }, 60000);
});

describe('drops', () => {
  /** 手动往场上放一个道具（测试专用）。 */
  const give = (b: Battle, type: DropId, id = 900) => {
    b.drops.push({ id, type, pos: 0.5, born: b.time, until: b.time + 6 });
    return id;
  };
  const field = (
    band = 0,
    spawns: [number, EnemyId][] = [
      [0, 'grunt'],
      [0.3, 'grunt'],
      [0.6, 'kite'],
    ],
  ) => {
    const b = fight(custom(spawns, { band, hpUnit: 100 }));
    run(b, 2);
    return b;
  };
  const used = (b: Battle) => b.step(0).find((e) => e.k === 'use')!;
  /** 捡一个并马上用掉。 */
  const grab = (b: Battle, type: DropId) => b.collect(give(b, type)) && b.useItem(type);

  it('enemies drop items from the band pool, at most 3 on the field, then fly into the bag by themselves', () => {
    const spawns: [number, EnemyId][] = Array.from({ length: 80 }, (_, i) => [i * 0.15, 'grunt']);
    const b = fight(custom(spawns, { hpUnit: 1, drops: ['pouch', 'chill'] }));
    put(b, 0, 'archer', 4);
    const born = new Map<number, number>();
    let max = 0;
    const life: number[] = [];
    for (let i = 0; i < 600 && b.state === 'play'; i++) {
      for (const e of b.step(TICK)) {
        if (e.k === 'drop') {
          born.set(e.id, b.time);
          expect(['pouch', 'chill']).toContain(e.type);
          expect(e.pos).toBeGreaterThanOrEqual(0);
        }
        if (e.k === 'pick') life.push(b.time - born.get(e.id)!);
      }
      max = Math.max(max, b.drops.length);
    }
    expect(born.size).toBeGreaterThanOrEqual(3);
    expect(max).toBeLessThanOrEqual(3);
    expect(life.length).toBeGreaterThan(0);
    for (const t of life) expect(t).toBeLessThanOrEqual(DROP_LIFE + TICK * 2);
  });

  it('collect works once, and not for a missing id', () => {
    const b = field();
    const id = give(b, 'pouch');
    expect(b.collect(12345)).toBe(false);
    expect(b.collect(id)).toBe(true);
    expect(b.collect(id)).toBe(false);
    expect(b.drops).toHaveLength(0);
    expect(b.collected).toBe(1);
  });

  it('pouch gives about 1–1.5 summons worth of coins, more in later bands', () => {
    const a = field(0);
    const c0 = a.coins;
    a.collect(give(a, 'pouch'));
    expect(used(a)).toMatchObject({ type: 'pouch', amount: a.coins - c0 });
    expect(a.coins - c0).toBe(Math.round(a.summonPrice * DROP_FX.pouchMult(0)));
    const z = field(9);
    const c9 = z.coins;
    z.collect(give(z, 'pouch'));
    expect(z.coins - c9).toBeGreaterThan(a.coins - c0);
  });

  it('josh speeds every weapon up for 6 seconds', () => {
    const b = field(9);
    put(b, 3, 'archer', 1);
    expect(b.rateOf(3)).toBe(1);
    grab(b, 'josh');
    expect(used(b)).toMatchObject({ type: 'josh', amount: 0.8, time: 6 });
    expect(b.rateOf(3)).toBeCloseTo(1.8);
    run(b, 6.1);
    expect(b.rateOf(3)).toBe(1);
  });

  it('chill freezes the field (boss half as long, flyers only slowed)', () => {
    const b = fight(
      custom(
        [
          [0, 'grunt'],
          [0, 'kite'],
          [0, 'boss'],
        ],
        { band: 0, hpUnit: 1e5 },
      ),
    );
    run(b, 1);
    grab(b, 'chill');
    const ev = used(b);
    expect(ev).toMatchObject({ type: 'chill', time: 2 });
    expect(ev.k === 'use' && ev.targets).toHaveLength(3);
    expect(enemy(b, 'grunt').frozenUntil).toBeCloseTo(b.time + 2);
    expect(enemy(b, 'boss').frozenUntil).toBeCloseTo(b.time + 1);
    expect(enemy(b, 'kite').frozenUntil).toBe(0);
    expect(enemy(b, 'kite').slow).toBeCloseTo(DROP_FX.chillSlow);
  });

  it('patakha blasts the front cluster, bijli chains through the front eight', () => {
    const many: [number, EnemyId][] = Array.from({ length: 10 }, (_, i) => [i * 0.4, 'brute']);
    const b = fight(custom(many, { band: 2, hpUnit: 100 }));
    run(b, 5);
    grab(b, 'patakha');
    const p = used(b);
    if (p.k !== 'use') throw new Error();
    expect(p.amount).toBeCloseTo(100 * DROP_FX.patakhaDmg(2));
    expect(p.targets!.length).toBeGreaterThanOrEqual(2);
    expect(p.targets!.length).toBeLessThan(10);
    expect(p.pos).toBeCloseTo(b.enemies[0]!.pos);
    expect(b.enemies[0]!.hp).toBeCloseTo(b.enemies[0]!.maxHp - p.amount!);
    grab(b, 'bijli');
    const z = used(b);
    if (z.k !== 'use') throw new Error();
    expect(z.targets).toHaveLength(8);
    expect(z.amount).toBeCloseTo(100 * DROP_FX.bijliDmg(2));
  });

  it('dawa heals one heart, and is kept (not wasted) at full hearts', () => {
    const b = field();
    b.hearts = 1;
    expect(grab(b, 'dawa')).toBe(true);
    expect(used(b)).toMatchObject({ type: 'dawa', amount: 1, hearts: 2 });
    b.hearts = HEARTS;
    b.collect(give(b, 'dawa'));
    b.time += 30; // 跳过冷却
    expect(b.itemState('dawa')).toBe('wait');
    expect(b.useItem('dawa')).toBe(false);
    expect(b.bag.count('dawa')).toBe(1);
  });

  it('items stack in the bag; using one starts a cooldown, stronger items wait longer, never over 20 s', () => {
    const b = field();
    b.collect(give(b, 'josh'));
    b.collect(give(b, 'josh'));
    expect(b.step(0).filter((e) => e.k === 'pick')).toMatchObject([{ count: 1 }, { count: 2 }]);
    expect(b.useItem('chill')).toBe(false);
    expect(b.useItem('josh')).toBe(true);
    expect(b.bag.count('josh')).toBe(1);
    expect(b.itemState('josh')).toBe('cd');
    expect(b.useItem('josh')).toBe(false);
    expect(b.bag.share('josh', b.time)).toBeCloseTo(1);
    run(b, cooldownOf('josh', 0) + 0.1);
    expect(b.useItem('josh')).toBe(true);
    expect(b.itemState('josh')).toBe('none');
    for (const d of DROPS) {
      expect(cooldownOf(d, 9)).toBeLessThanOrEqual(20);
      expect(cooldownOf(d, 9)).toBeGreaterThanOrEqual(cooldownOf(d, 0));
    }
    expect(cooldownOf('scroll', 0)).toBeGreaterThan(cooldownOf('magnet', 0));
  });

  it('bori blocks the road just ahead of the leader for 4 seconds, boss included', () => {
    const b = fight(
      custom(
        [
          [0, 'grunt'],
          [0, 'boss'],
        ],
        { hpUnit: 1e5 },
      ),
    );
    run(b, 3);
    const lead = Math.max(...b.enemies.map((e) => e.pos));
    grab(b, 'bori');
    const ev = used(b);
    if (ev.k !== 'use') throw new Error();
    expect(ev.pos).toBeCloseTo(lead + DROP_FX.boriAhead);
    expect(b.barrier).toMatchObject({ pos: ev.pos });
    run(b, 3.9);
    for (const e of b.enemies) expect(e.pos).toBeLessThan(ev.pos!);
    expect(enemy(b, 'grunt').pos).toBeCloseTo(ev.pos!, 3);
    run(b, 1);
    expect(b.barrier).toBeNull();
    expect(enemy(b, 'grunt').pos).toBeGreaterThan(ev.pos!);
  });

  it('magnet doubles kill coins for 10 seconds', () => {
    const b = fight(
      custom(
        [
          [0, 'grunt'],
          [12, 'grunt'],
        ],
        { hpUnit: 1 },
      ),
    );
    grab(b, 'magnet');
    put(b, 0, 'archer', 3);
    const ev = run(b, 14).filter((e) => e.k === 'die');
    expect(ev.map((e) => e.k === 'die' && e.coin)).toEqual([
      ENEMY.grunt.coin * 2,
      ENEMY.grunt.coin,
    ]);
  });

  it('scroll upgrades one weapon that is not maxed, or stays in the bag', () => {
    const b = field();
    put(b, 2, 'archer', MAX_LEVEL);
    put(b, 5, 'cannon', 3);
    grab(b, 'scroll');
    expect(used(b)).toMatchObject({ type: 'scroll', slot: 5, level: 4 });
    expect(b.slots[5]!.level).toBe(4);
    b.slots[5] = null;
    b.time += 30;
    expect(grab(b, 'scroll')).toBe(false);
    expect(b.slots[2]!.level).toBe(MAX_LEVEL);
  });

  it('items never throw or get wasted on an empty field', () => {
    for (const type of DROPS) {
      const b = fight(custom([[50, 'grunt']], { band: 9 }));
      run(b, 1);
      expect(b.collect(give(b, type))).toBe(true);
      const done = INSTANT.has(type) || b.useItem(type);
      expect(b.step(0).some((e) => e.k === 'use')).toBe(done);
      if (!done) expect(b.bag.count(type)).toBe(1);
    }
  });
});

describe('traps', () => {
  /** 一关只出一种陷阱，敌人源源不断；返回第一个陷阱出现时的战斗。 */
  const withTrap = (kind: TrapKind, seed = 3, setup?: (b: Battle) => void) => {
    const spawns: [number, EnemyId][] = Array.from({ length: 60 }, (_, i) => [i * 1.2, 'grunt']);
    const b = fight(custom(spawns, { n: 35, hpUnit: 1e5, traps: [kind] }), seed);
    put(b, 6, 'archer', 2);
    put(b, 7, 'cannon', 2);
    setup?.(b);
    const events: BattleEvent[] = [];
    for (let i = 0; i < 800; i++) {
      const ev = b.step(TICK);
      events.push(...ev);
      if (ev.some((e) => e.k === 'trap' || e.k === 'trapWarn')) break;
    }
    return { b, events };
  };

  it('net locks one weapon: no fire, no drag, no scrap; two taps free it', () => {
    const { b, events } = withTrap('net');
    const t = events.find((e) => e.k === 'trap');
    if (t?.k !== 'trap') throw new Error('no trap');
    expect(t).toMatchObject({ kind: 'net', taps: 2, time: TRAP_FX.netTime });
    const slot = t.slot!;
    const other = slot === 6 ? 7 : 6;
    expect(b.isNetted(slot)).toBe(true);
    expect(b.traps).toHaveLength(1);
    expect(b.drag(slot, 0)).toBeNull();
    expect(b.drag(other, slot)).toBeNull();
    expect(b.scrap(slot)).toBe(0);
    const shots = run(b, 2).filter((e) => e.k === 'shot');
    expect(shots.length).toBeGreaterThan(0);
    expect(shots.every((e) => e.k === 'shot' && e.slot === other)).toBe(true);
    expect(b.tapTrap(999)).toBe(false);
    expect(b.tapTrap(t.id)).toBe(true);
    expect(b.tapTrap(t.id)).toBe(true);
    expect(b.tapTrap(t.id)).toBe(false);
    const ev = b.step(0);
    expect(ev.filter((e) => e.k === 'trapTap').map((e) => e.k === 'trapTap' && e.left)).toEqual([
      1, 0,
    ]);
    expect(ev.find((e) => e.k === 'trapEnd')).toMatchObject({ id: t.id, kind: 'net' });
    expect(b.isNetted(slot)).toBe(false);
    expect(b.drag(slot, 0)).toBe('move');
  });

  it('net wears off by itself after 6 seconds', () => {
    const { b, events } = withTrap('net');
    const t = events.find((e) => e.k === 'trap')!;
    const ev = run(b, TRAP_FX.netTime + 0.1);
    expect(ev.some((e) => e.k === 'trapEnd' && t.k === 'trap' && e.id === t.id)).toBe(true);
  });

  it('rock takes an empty cell: no summon there, no drag in; three taps clear it', () => {
    const { b, events } = withTrap('rock');
    const t = events.find((e) => e.k === 'trap');
    if (t?.k !== 'trap') throw new Error('no trap');
    expect(t).toMatchObject({ kind: 'rock', taps: 3 });
    const slot = t.slot!;
    expect(b.slots[slot]).toBeNull();
    expect(b.isRocked(slot)).toBe(true);
    expect(b.emptySlots).not.toContain(slot);
    expect(b.drag(6, slot)).toBeNull();
    b.coins = 1e9;
    while (b.summon());
    expect(b.slots[slot]).toBeNull();
    expect(b.slots.filter(Boolean)).toHaveLength(SLOTS - 1);
    for (let i = 0; i < 3; i++) expect(b.tapTrap(t.id)).toBe(true);
    expect(b.isRocked(slot)).toBe(false);
    expect(b.emptySlots).toContain(slot);
    expect(b.trapsCleared).toBe(1);
  });

  it('rock on a full board just stuns a weapon', () => {
    const { b, events } = withTrap('rock', 3, (x) => {
      for (let s = 0; s < SLOTS; s++) put(x, s, 'archer', 1);
    });
    const t = events.find((e) => e.k === 'trap');
    expect(t).toMatchObject({ kind: 'rock', taps: 0, stun: TRAP_FX.rockStun });
    expect(events.some((e) => e.k === 'trapEnd')).toBe(true);
    expect(b.traps).toHaveLength(0);
    expect(t?.k === 'trap' && b.slots[t.slot!]!.stunUntil).toBeGreaterThan(b.time);
  });

  it('storm warns a row, then halves its fire rate for 5 seconds; moving out dodges', () => {
    const { b, events } = withTrap('storm');
    const w = events.find((e) => e.k === 'trapWarn');
    if (w?.k !== 'trapWarn') throw new Error('no warn');
    expect(w).toMatchObject({ kind: 'storm', row: 1, slots: [5, 6, 7, 8, 9], in: 1.5 });
    expect(b.traps[0]).toMatchObject({ state: 'warn' });
    expect(b.tapTrap(w.id)).toBe(false);
    expect(b.drag(6, 0)).toBe('move'); // 弓躲到第一排
    const ev = run(b, 1.6);
    expect(ev.find((e) => e.k === 'trap')).toMatchObject({ id: w.id, kind: 'storm', row: 1 });
    expect(b.rateOf(7)).toBeCloseTo(0.5);
    expect(b.rateOf(0)).toBe(1);
    expect(b.isStormed(7)).toBe(true);
    const end = run(b, 5.1);
    expect(end.find((e) => e.k === 'trapEnd')).toMatchObject({ id: w.id, kind: 'storm' });
    expect(b.rateOf(7)).toBe(1);
  });

  it('bolt warns one armed cell, then stuns whatever stands there', () => {
    const { b, events } = withTrap('bolt');
    const w = events.find((e) => e.k === 'trapWarn');
    if (w?.k !== 'trapWarn') throw new Error('no warn');
    expect(w).toMatchObject({ kind: 'bolt', in: 1.5 });
    const slot = w.slot!;
    const ev = run(b, 1.6);
    expect(ev.find((e) => e.k === 'trap')).toMatchObject({ id: w.id, slot, hit: true, stun: 3 });
    expect(ev.some((e) => e.k === 'trapEnd' && e.id === w.id)).toBe(true);
    expect(b.slots[slot]!.stunUntil).toBeGreaterThan(b.time + 2);

    const d = withTrap('bolt');
    const w2 = d.events.find((e) => e.k === 'trapWarn');
    if (w2?.k !== 'trapWarn') throw new Error('no warn');
    expect(d.b.drag(w2.slot!, 14)).toBe('move');
    const ev2 = run(d.b, 1.6);
    expect(ev2.find((e) => e.k === 'trap')).toMatchObject({ hit: false });
    expect(d.b.slots[14]!.stunUntil).toBe(0);
  });

  it('fog hides a stretch of road, mud makes one slippery', () => {
    const f = withTrap('fog');
    const t = f.events.find((e) => e.k === 'trap');
    if (t?.k !== 'trap') throw new Error('no trap');
    expect(t.b! - t.a!).toBeCloseTo(TRAP_FX.fogLen);
    expect(t.time).toBe(TRAP_FX.fogTime);
    run(f.b, 1);
    const inside = (e: Enemy) => e.pos >= t.a! && e.pos <= t.b!;
    expect(f.b.enemies.some(inside)).toBe(true);
    for (const e of f.b.enemies) if (inside(e)) expect(e.veiledUntil).toBeGreaterThan(f.b.time);
    for (const e of f.b.enemies)
      if (e.pos < t.a! - 0.01) expect(e.veiledUntil).toBeLessThanOrEqual(f.b.time);
    expect(run(f.b, 8).some((e) => e.k === 'trapEnd' && e.id === t.id)).toBe(true);

    const m = withTrap('mud');
    const u = m.events.find((e) => e.k === 'trap');
    if (u?.k !== 'trap') throw new Error('no trap');
    run(m.b, 1);
    const wet = m.b.enemies.filter((e) => e.pos >= u.a! && e.pos <= u.b!);
    expect(wet.length).toBeGreaterThan(0);
    for (const e of wet) expect(e.haste).toBeCloseTo(TRAP_FX.mudHaste);
  });

  it('at most two traps at once; none in the first wave of stage 1 / 11 / 21… or of any stage up to 30', () => {
    const spawns: [number, EnemyId][] = Array.from({ length: 150 }, (_, i) => [i * 0.8, 'grunt']);
    const b = fight(custom(spawns, { n: 35, hpUnit: 1e6, traps: ['rock'] }));
    put(b, 0, 'archer', 1);
    let max = 0;
    let count = 0;
    for (let i = 0; i < 2000 && b.state === 'play'; i++) {
      count += b.step(TICK).filter((e) => e.k === 'trap').length;
      max = Math.max(max, b.traps.length);
      b.hearts = HEARTS;
    }
    expect(count).toBeGreaterThan(3);
    expect(max).toBe(2); // 落石 12 秒才消失，会叠到两个，但不会更多
    for (const n of [11, 21, 25, 31, 51, 91]) {
      const q = fight(custom(spawns, { n, hpUnit: 1e6, traps: ['fog'] }));
      let traps = 0;
      for (let i = 0; i < 1200 && q.state === 'play'; i++) {
        traps += q.step(TICK).filter((e) => e.k === 'trap').length;
        q.hearts = HEARTS;
      }
      expect(traps, `stage ${n}`).toBe(0);
    }
  });
});

describe('stages', () => {
  it('all 100 stages generate; bosses, bands, chapters, drops and traps line up', () => {
    let prevScale = 0;
    const freshSeen: EnemyId[] = [];
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      expect(s.n).toBe(n);
      expect(s.waves.length).toBeGreaterThanOrEqual(3);
      expect(s.boss).toBe(isBossStage(n));
      expect(s.boss).toBe(bossKind(n) !== null);
      expect(s.chapter).toBe(chapterOf(n));
      expect(s.band).toBe(bandOf(n));
      expect(s.drops).toEqual([...BAND_DROPS[s.band]!]);
      expect(s.traps).toEqual([...BAND_TRAPS[s.band]!]);
      if (s.boss) {
        expect(s.bossId).toBe(bossAt(n)!.id);
        expect(s.enraged).toBe(bossAt(n)!.enraged);
        const last = s.waves[s.waves.length - 1]!;
        expect(last).toMatchObject({ boss: true, bossId: s.bossId, enraged: s.enraged });
        expect(last.spawns.filter((x) => x.type === 'boss')).toHaveLength(1);
        // Boss 波有护卫
        expect(last.spawns.length).toBeGreaterThan(3);
      } else expect(s.bossId).toBeUndefined();
      const types = s.waves.flatMap((w) => w.spawns.map((x) => x.type));
      expect(types.length).toBeGreaterThan(8);
      expect(types.includes('boss')).toBe(s.boss);
      for (const t of types) {
        expect(ENEMY[t].from).toBeLessThanOrEqual(n);
        expect(ENEMY[t].summoned).toBeUndefined();
      }
      // 第二章每关主题至少带一种第二章的怪
      if (n >= 51) expect(s.theme.some((t) => ENEMY[t].chapter === 2)).toBe(true);
      else for (const t of s.theme) expect(ENEMY[t].chapter).toBe(1);
      if (s.fresh) {
        freshSeen.push(s.fresh);
        expect(ENEMY[s.fresh].from).toBe(n);
        expect(types).toContain(s.fresh);
      }
      expect(Number.isFinite(s.hpUnit)).toBe(true);
      // 10 关一个周期，周期之间整体变强
      if (n % 10 === 1 && n > 10) expect(stageScale(n)).toBeGreaterThan(prevScale);
      if (n % 10 === 1) prevScale = stageScale(n);
    }
    // 每种小怪都有“首次出现”的那一关
    expect(freshSeen).toEqual(ENEMIES.filter((e) => !ENEMY[e].boss && !ENEMY[e].summoned));
    expect(BOSS_IDS.every((id) => makeStage(BOSSES[id].stage).bossId === id)).toBe(true);
  });

  it('every band brings something new: an enemy, a boss, a drop or a trap', () => {
    const from = (e: EnemyId) => bandOf(ENEMY[e].from);
    const bands = new Set(ENEMIES.filter((e) => !ENEMY[e].boss && !ENEMY[e].summoned).map(from));
    for (const b of [0, 1, 2, 3, 5, 6, 7]) expect(bands.has(b), `band ${b}`).toBe(true);
    // 最后一段不出新东西：全部道具 + 最终 Boss
    expect(BAND_DROPS[9]).toEqual(DROPS);
    for (let b = 1; b < 9; b++) {
      const news =
        BAND_DROPS[b]!.some((d) => !BAND_DROPS.slice(0, b).flat().includes(d)) ||
        BAND_TRAPS[b]!.some((t) => !BAND_TRAPS.slice(0, b).flat().includes(t)) ||
        bands.has(b);
      expect(news, `band ${b}`).toBe(true);
    }
    expect(new Set(BAND_DROPS.flat()).size).toBe(DROPS.length);
    expect(BAND_TRAPS.slice(0, 5).flat()).not.toContain('bolt');
  });

  it('same stage number gives the same stage; neighbours differ', () => {
    expect(makeStage(77)).toEqual(makeStage(77));
    const kinds = new Set<string>();
    for (let n = 30; n < 60; n++) kinds.add(makeStage(n).theme.join('+'));
    expect(kinds.size).toBeGreaterThan(10);
  });

  it('old saves beyond stage 100 still load: stages clamp, endless and settle work', () => {
    const save = { ...newSave(), cleared: 300, levels: [40, 40, 40, 40, 40, 40], gold: 5 };
    expect(makeStage(save.cleared + 1)).toEqual(makeStage(MAX_STAGE));
    expect(makeStage(999).n).toBe(MAX_STAGE);
    expect(makeStage(0).n).toBe(1);
    expect(endlessWave(save.cleared, 3, 9)).toEqual(endlessWave(MAX_STAGE, 3, 9));
    const b = new Battle(makeStage(save.cleared), {
      levels: save.levels,
      seed: 4,
      unlockStage: save.cleared + 1,
      endlessAnchor: save.cleared,
    });
    for (let i = 0; i < 400 && b.state === 'play'; i++) {
      botAct(b);
      b.step(0.25);
    }
    expect(b.wavesCleared).toBeGreaterThan(0);
    expect(b.pool).toHaveLength(WEAPONS.length);
    expect(() => settleStage(save, 100, true, 3, 1)).not.toThrow();
    expect(botPlay(300, save.levels, 1, 301).won).toBe(true);
  });

  it('the ad difficulty knob (tune.hp) scales minions fully but the boss only partly', () => {
    const hpOf = (n: number, type: EnemyId) => {
      const b = new Battle(makeStage(n), { levels: zero, seed: 1 });
      for (let i = 0; i < 4000 && b.state === 'play'; i++) {
        const e = b.enemies.find((x) => x.type === type);
        if (e) return e.maxHp;
        b.hearts = HEARTS;
        b.step(0.25);
      }
      throw new Error('never spawned');
    };
    const grunt = hpOf(50, 'grunt');
    const boss = hpOf(50, 'boss');
    tune.hp = 1.5;
    try {
      expect(makeStage(50).tuneHp).toBe(1.5);
      expect(hpOf(50, 'grunt')).toBeCloseTo(grunt * 1.5);
      expect(hpOf(50, 'boss')).toBeCloseTo(boss * 1.5 ** 0.25);
    } finally {
      tune.hp = 1;
    }
  });

  it('endless waves keep getting harder, rotate the chapter bosses, and stay deterministic', () => {
    const a = endlessWave(50, 0, 1);
    const b = endlessWave(50, 20, 1);
    expect(b.hpUnit).toBeGreaterThan(a.hpUnit * 3);
    expect(endlessWave(50, 4, 1).wave).toMatchObject({ boss: true, bossId: 'ret', enraged: false });
    expect(endlessWave(50, 9, 1).wave).toMatchObject({ bossId: 'pathar', enraged: false });
    expect(endlessWave(50, 14, 1).wave).toMatchObject({ bossId: 'ret', enraged: true });
    expect(endlessWave(80, 4, 1).wave).toMatchObject({ bossId: 'kohra', enraged: false });
    expect(endlessWave(80, 9, 1).wave).toMatchObject({ bossId: 'garaj' });
    // 第一章基准的无尽里不出第二章的怪
    for (let w = 0; w < 60; w++)
      for (const s of endlessWave(30, w, 7).wave.spawns) expect(ENEMY[s.type].chapter).toBe(1);
    expect(
      Array.from({ length: 30 }, (_, w) => endlessWave(80, w, 7).wave.spawns)
        .flat()
        .some((s) => ENEMY[s.type].chapter === 2),
    ).toBe(true);

    // 好友比分的配置：工坊等级全 0、基准关 = ENDLESS_FROM
    const party = (seed: number) => {
      const bt = new Battle(makeStage(ENDLESS_FROM), {
        levels: [],
        seed,
        endlessAnchor: ENDLESS_FROM,
        unlockStage: ENDLESS_FROM + 1,
      });
      const log: string[] = [];
      for (let i = 0; i < 12000 && bt.state === 'play'; i++) {
        botAct(bt);
        for (const e of bt.step(0.25)) log.push(JSON.stringify(e));
      }
      return { bt, log: log.join('|') };
    };
    const p = party(2);
    expect(p.bt.state).toBe('lost');
    expect(p.bt.wavesCleared).toBeGreaterThan(2);
    expect(p.bt.score).toBeGreaterThanOrEqual(p.bt.wavesCleared * 100);
    expect(p.bt.wavesTotal).toBe(Infinity);
    expect(p.log).toBe(party(2).log);
    expect(p.log).not.toBe(party(3).log);
    expect(p.log).toContain('"k":"drop"');
    expect(p.log).not.toContain('"k":"trap"'); // 第 1 段没有陷阱
    // 第二章基准的无尽：有陷阱
    const late = new Battle(makeStage(80), { levels: zero, seed: 5, endlessAnchor: 80 });
    const kinds = new Set<string>();
    for (let i = 0; i < 2000 && late.state === 'play'; i++) {
      botAct(late);
      for (const e of late.step(0.25)) kinds.add(e.k);
    }
    expect(kinds.has('trap')).toBe(true);
  });
});

describe('progression', () => {
  it('first clear pays for about one upgrade at the expected level', () => {
    for (const n of [1, 30, 60, MAX_STAGE]) {
      const ratio = stageGold(n) / upCost(Math.floor((n - 1) / 6));
      expect(ratio).toBeGreaterThan(1);
      expect(ratio).toBeLessThan(1.6);
    }
  });

  it('settles gold, stars and upgrades', () => {
    const save = newSave();
    const g = settleStage(save, 1, true, 3, 1);
    expect(g).toBe(stageGold(1));
    expect(save.cleared).toBe(1);
    expect(settleStage(save, 1, true, 2, 1)).toBeLessThan(g);
    expect(save.stars[0]).toBe(3);
    expect(settleStage(save, 2, false, 0, 0.5)).toBeGreaterThan(0);
    expect(save.cleared).toBe(1);
    const gold = save.gold;
    expect(buyUpgrade(save, 0)).toBe(true);
    expect(save.gold).toBe(gold - upCost(0));
    save.gold = 0;
    expect(buyUpgrade(save, 0)).toBe(false);
  });

  it('formats big numbers', () => {
    expect(fmtBig(950)).toBe('950');
    expect(fmtBig(12345)).toBe('12.3K');
    expect(fmtBig(1.2e9)).toBe('1.20B');
    expect(fmtBig(3.4e16)).toBe('34.0aa');
  });

  it('the bot plays every stage 1–100 to an end without throwing or hanging', () => {
    for (let n = 1; n <= MAX_STAGE; n++) {
      for (const lazy of [false, true]) {
        const b = new Battle(makeStage(n), {
          levels: zero.map(() => Math.floor(n / 6)),
          seed: n * 31,
        });
        let steps = 0;
        while (b.state === 'play' && steps++ < 4000) {
          botAct(b, { lazy });
          b.step(0.25);
        }
        expect(b.state, `stage ${n}`).not.toBe('play');
        expect(b.progress).toBeGreaterThanOrEqual(0);
        expect(b.progress).toBeLessThanOrEqual(1);
        expect(Number.isFinite(b.coins)).toBe(true);
      }
    }
  }, 60000);

  it('an average player (the bot) gets through all 100 stages without paying', () => {
    const { rows } = botCampaign(MAX_STAGE);
    expect(rows[rows.length - 1]!.stage).toBe(MAX_STAGE);
    const normal = rows.filter((r) => !bossKind(r.stage));
    const tries = normal.reduce((s, r) => s + r.attempts, 0) / normal.length;
    expect(tries).toBeLessThanOrEqual(1.25);
    expect(Math.max(...rows.map((r) => r.attempts))).toBeLessThanOrEqual(6);
    for (let i = 0; i < 100; i += 10) {
      const band = rows.slice(i, i + 9);
      // 没有哪一段明显断崖
      expect(band.reduce((s, r) => s + r.attempts, 0) / band.length, `band ${i / 10}`).toBeLessThan(
        1.6,
      );
    }
    // 第 50 关、第 100 关：有挑战但不卡死
    for (const n of [50, 100]) {
      const rate = botFirstTry(n, rows[n - 1]!.levels, 120);
      expect(rate, `stage ${n}`).toBeGreaterThan(0.42);
      expect(rate, `stage ${n}`).toBeLessThan(0.75);
    }
    // 小 Boss：一次通过率不低于一半（平均不超过 2 次）
    for (let n = 10; n <= 90; n += 10) {
      if (n === 50) continue;
      expect(botFirstTry(n, rows[n - 1]!.levels, 60), `stage ${n}`).toBeGreaterThan(0.5);
    }
  }, 120000);

  it('the first 20 stages stay easy: a lazy bot with no upgrades (no pickups, no taps) clears them', () => {
    let wins = 0;
    for (let n = 1; n <= 20; n++) {
      let w = 0;
      for (let a = 1; a <= 10; a++)
        if (botPlay(n, zero, a * 7919 + n, n, { lazy: true, step: 0.2 }).won) w++;
      expect(w, `stage ${n}`).toBeGreaterThanOrEqual(7);
      wins += w;
    }
    expect(wins).toBeGreaterThanOrEqual(190);
  }, 60000);

  it('the bot picks drops up, taps traps and dodges; the lazy bot does none of it', () => {
    const play = (lazy: boolean, seed = 11) => {
      const b = new Battle(makeStage(100), { levels: zero.map(() => 15), seed });
      for (let i = 0; i < 4000 && b.state === 'play'; i++) {
        botAct(b, { lazy });
        b.step(0.25);
      }
      return b;
    };
    const used = [11, 12, 13, 14].reduce((sum, seed) => sum + play(false, seed).itemsUsed, 0);
    expect(used).toBeGreaterThan(2);
    const lazy = play(true);
    expect(lazy.itemsUsed).toBe(0);
    expect(lazy.trapsCleared).toBe(0);
  });
});
