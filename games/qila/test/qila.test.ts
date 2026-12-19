import { describe, expect, it } from 'vitest';
import {
  MAX_STAGE,
  buyUpgrade,
  fmtBig,
  newSave,
  settleStage,
  stageGold,
  stageScale,
  upCost,
} from '../../_kit/src/td';
import { Battle, type BattleEvent } from '../src/logic/battle';
import { botAct, botCampaign, botPlay } from '../src/logic/bot';
import {
  ENEMY,
  FORMS,
  HEARTS,
  MAX_LEVEL,
  SLOTS,
  START_COINS,
  UNLOCK,
  WEAPONS,
  summonCost,
} from '../src/logic/defs';
import { endlessWave, isBossStage, makeStage } from '../src/logic/stage';

const zero = [0, 0, 0, 0, 0, 0];
const battle = (n = 1, seed = 1, unlockStage = 999) =>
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

describe('battle', () => {
  it('is deterministic for the same seed and actions', () => {
    const run = () => {
      const b = battle(12, 99);
      const log: string[] = [];
      for (let i = 0; i < 400 && b.state === 'play'; i++) {
        botAct(b);
        for (const e of b.step(0.25)) log.push(e.k + ('id' in e ? e.id : ''));
      }
      return log.join(',') + b.coins + b.hearts;
    };
    expect(run()).toBe(run());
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
    const stage = makeStage(14);
    const mk = (type: 'archer' | 'venom') => {
      const b = new Battle(
        { ...stage, waves: [{ boss: false, spawns: [{ t: 0, type: 'shield' }] }] },
        { levels: zero, seed: 1 },
      );
      put(b, 0, type, 1);
      b.step(4);
      return b.enemies[0]!;
    };
    const a = mk('archer');
    const v = mk('venom');
    // 弓 1 级伤害 10，大半被护甲挡掉，最少打出 25%
    expect(a.maxHp - a.hp).toBeLessThan(10 * 0.25 * 9 + 1);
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

describe('stages', () => {
  it('all 999 stages generate, with a boss every 10', () => {
    let prevScale = 0;
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      expect(s.waves.length).toBeGreaterThanOrEqual(3);
      expect(s.boss).toBe(isBossStage(n));
      const types = s.waves.flatMap((w) => w.spawns.map((x) => x.type));
      expect(types.length).toBeGreaterThan(8);
      expect(types.includes('boss')).toBe(s.boss);
      for (const t of types) expect(ENEMY[t].from).toBeLessThanOrEqual(n);
      expect(Number.isFinite(s.hpUnit)).toBe(true);
      // 10 关一个周期，周期之间整体变强
      if (n % 10 === 1 && n > 10) expect(stageScale(n)).toBeGreaterThan(prevScale);
      if (n % 10 === 1) prevScale = stageScale(n);
    }
  });

  it('same stage number gives the same stage; neighbours differ', () => {
    expect(makeStage(77)).toEqual(makeStage(77));
    const kinds = new Set<string>();
    for (let n = 30; n < 60; n++) kinds.add(makeStage(n).theme.join('+'));
    expect(kinds.size).toBeGreaterThan(10);
  });

  it('endless waves keep getting harder', () => {
    const a = endlessWave(50, 0, 1);
    const b = endlessWave(50, 20, 1);
    expect(b.hpUnit).toBeGreaterThan(a.hpUnit * 3);
    expect(endlessWave(50, 4, 1).wave.boss).toBe(true);
    const bt = new Battle(makeStage(1), {
      levels: zero,
      seed: 2,
      endlessAnchor: 10,
      unlockStage: 10,
    });
    for (let i = 0; i < 12000 && bt.state === 'play'; i++) {
      botAct(bt);
      bt.step(0.25);
    }
    expect(bt.state).toBe('lost');
    expect(bt.wavesCleared).toBeGreaterThan(2);
    expect(bt.score).toBeGreaterThanOrEqual(bt.wavesCleared * 100);
  });
});

describe('progression', () => {
  it('first clear pays for about one upgrade at the expected level', () => {
    for (const n of [1, 60, 300, 999]) {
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

  it('an average player (the bot) can get through the whole campaign without paying', () => {
    const { rows } = botCampaign(MAX_STAGE);
    expect(rows[rows.length - 1]!.stage).toBe(MAX_STAGE);
    const tries = rows.reduce((s, r) => s + r.attempts, 0) / rows.length;
    expect(tries).toBeLessThan(1.6);
    expect(Math.max(...rows.map((r) => r.attempts))).toBeLessThanOrEqual(20);
    // 也不能太简单：后半程 bot 不是每关都一次过
    const late = rows.slice(500);
    expect(late.filter((r) => r.attempts > 1).length).toBeGreaterThan(20);
  }, 60000);
});
