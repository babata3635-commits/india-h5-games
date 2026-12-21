import { describe, expect, it } from 'vitest';
import { stageGold, upCost } from '../../_kit/src/td';
import { Bot, botEndless, botPlay } from '../src/logic/bot';
import {
  LINES,
  autoBuy,
  buyLine,
  fixSave,
  lineCost,
  lineLevel,
  loadoutOf,
  newBhootSave,
  parLevels,
  parLoadout,
  settle,
} from '../src/logic/karkhana';
import {
  ACTIVE_SLOTS,
  CARD_IDS,
  EVOS,
  EVO_IDS,
  MAX_LV,
  NUM,
  SKILLS,
  SKILL_IDS,
  activeCount,
  cardWeight,
  drawCards,
  newBuild,
  readyEvos,
  type Card,
  type SkillId,
} from '../src/logic/skills';
import {
  ENDLESS_FROM,
  INTRO,
  MAX_STAGE,
  bossAt,
  hpScaleAt,
  levelsAt,
  makeEndless,
  makeStage,
  scoreCap,
  waveCount,
  waveScore,
} from '../src/logic/stage';
import {
  BASE_DMG,
  BOMB_BOSS_FRAC,
  BOSS_ORDER,
  CART_MAX,
  CART_SPEED,
  DT,
  FIRE_EVERY,
  INVULN_REVIVE,
  KINDS,
  MAX_BOMBS,
  MINI,
  POT_TAKE,
  REVIVE_WALL,
  SALT_Y,
  SCORE,
  W,
  WALL_HP,
  WALL_Y,
  World,
  xpNeed,
  xpTotal,
  type BossArche,
  type BossDef,
  type Ev,
  type Ghost,
  type GroupDef,
  type MobKind,
  type StageDef,
  type WaveDef,
  type WorldOpts,
} from '../src/logic/world';
import { makeRng } from '../../_kit/src/td';

const stage = (over: Partial<StageDef> = {}): StageDef => ({
  n: 1,
  seed: 7,
  hpScale: 1,
  atkScale: 1,
  speed: 1,
  xpK: 1,
  levels: 4,
  waves: [],
  boss: null,
  ...over,
});
const grp = (kind: MobKind, over: Partial<GroupDef> = {}): GroupDef => ({
  t: 0,
  kind,
  form: 'line',
  count: 1,
  x: W / 2,
  gap: 0.5,
  spread: 100,
  ...over,
});
const wave = (groups: GroupDef[], dur = 20, hpMul = 1): WaveDef => ({ dur, hpMul, groups });

/** 测试里直接往场上放东西 / 加经验用的内部方法。 */
interface Priv {
  spawnMob(kind: MobKind, x: number, mul: number, y?: number, minion?: boolean): Ghost;
  spawnBoss(def: BossDef): void;
  gainXp(v: number): void;
  resting: boolean;
  gap: number;
}
const P = (w: World) => w as unknown as Priv;
/** 一个不会自己结束的空场：波次永远在“喘息”。 */
function arena(opts: WorldOpts = {}, over: Partial<StageDef> = {}) {
  const w = new World(stage({ waves: [wave([])], ...over }), opts);
  P(w).gap = 1e9;
  return w;
}
const put = (w: World, kind: MobKind, x: number, y: number, mul = 1) =>
  P(w).spawnMob(kind, x, mul, y);
const give = (w: World, lv: Partial<Record<SkillId, number>>) => Object.assign(w.build.lv, lv);
function run(w: World, secs: number, x: number | null = null): Ev[] {
  const out: Ev[] = [];
  for (let i = 0; i < Math.round(secs / DT) && w.state === 'play'; i++) out.push(...w.step(x));
  return out;
}
const of = <T extends Ev['t']>(evs: Ev[], t: T) =>
  evs.filter((e): e is Extract<Ev, { t: T }> => e.t === t);
/** 让玩家拿一张指定的卡（走正式的 choose 流程）。 */
function take(w: World, id: Card['id'], evo = false) {
  const before = w.level;
  w.state = 'pick';
  w.choices = [{ id, level: 1, rarity: evo ? 'evo' : 'common', evo, isNew: true }];
  w.xp += xpNeed(w.level);
  expect(w.choose(0)).toBe(true);
  expect(w.level).toBe(before + 1);
}

describe('确定性', () => {
  it('同一关 + 同样的输入，事件流一模一样', () => {
    const play = () => {
      const w = new World(makeStage(12));
      const bot = new Bot(3);
      let log = 0;
      let n = 0;
      while ((w.state === 'play' || w.state === 'pick') && n < 30000) {
        if (w.state === 'pick') bot.pick(w);
        else
          for (const e of w.step(bot.think(w))) {
            n++;
            const v = 'x' in e ? Math.round(e.x * 16) : e.t.length;
            log = (Math.imul(log, 31) + v + e.t.charCodeAt(0)) | 0;
          }
      }
      return { log, time: w.time, score: w.score, wall: w.wall, kills: w.kills, state: w.state };
    };
    expect(play()).toEqual(play());
  });
  it('bot 打同一关同一次尝试结果一样；换 cardSeed 只影响出卡', () => {
    const a = botPlay(7, 1);
    const b = botPlay(7, 1);
    expect(a.world.finalScore()).toBe(b.world.finalScore());
    expect(a.secs).toBe(b.secs);
    const w1 = new World(makeStage(7), { cardSeed: 1, loadout: { startPicks: 1 } });
    const w2 = new World(makeStage(7), { cardSeed: 1, loadout: { startPicks: 1 } });
    expect(w1.choices).toEqual(w2.choices);
    const seen = new Set<string>();
    for (let s = 1; s <= 12; s++)
      seen.add(
        new World(makeStage(7), { cardSeed: s, loadout: { startPicks: 1 } }).choices
          .map((c) => c.id)
          .join(','),
      );
    expect(seen.size).toBeGreaterThan(3);
  });
});

describe('关卡生成', () => {
  it('1–999 关都能生成，结构合理', () => {
    let prev = 0;
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      expect(s.waves.length).toBeGreaterThanOrEqual(3);
      expect(s.waves.length).toBeLessThanOrEqual(8);
      for (const w of s.waves) {
        expect(w.groups.length).toBeGreaterThan(0);
        expect(w.hpMul).toBeGreaterThanOrEqual(1);
        for (const g of w.groups) {
          expect(n).toBeGreaterThanOrEqual(INTRO[g.kind]);
          expect(g.count).toBeGreaterThan(0);
          expect(g.t).toBeLessThan(w.dur);
        }
      }
      expect(Number.isFinite(s.hpScale) && s.hpScale > 0).toBe(true);
      expect(Number.isFinite(s.atkScale) && s.atkScale > 0).toBe(true);
      expect(s.xpK).toBeGreaterThan(0);
      expect(s.levels).toBeGreaterThanOrEqual(4);
      expect(s.levels).toBeLessThanOrEqual(8);
      expect(!!s.boss).toBe(n % 5 === 0);
      if (s.boss) expect(s.boss.mini).toBe(n % 10 !== 0);
      // 每 10 关的循环里会回落，但隔 10 关一定更大
      if (n > 10 && n % 10 === 0) {
        expect(s.hpScale).toBeGreaterThan(prev);
        prev = s.hpScale;
      }
    }
    expect(hpScaleAt(999)).toBeGreaterThan(hpScaleAt(500) * 1000);
  });
  it('同一关永远一样', () => {
    for (const n of [1, 5, 10, 77, 500, 999]) expect(makeStage(n)).toEqual(makeStage(n));
    expect(makeEndless(4)(3)).toEqual(makeEndless(4)(3));
    expect(makeEndless(4)(3)).not.toEqual(makeEndless(5)(3));
  });
  it('第 1 关 3 波约 60 秒，后面 8 波约 3 分钟', () => {
    const total = (n: number) => {
      const s = makeStage(n);
      return s.waves.reduce((a, w) => a + w.dur, 0) + (s.waves.length - 1) * 1.5;
    };
    expect(makeStage(1).waves.length).toBe(3);
    expect(total(1)).toBeGreaterThan(45);
    expect(total(1)).toBeLessThan(65);
    expect(waveCount(24)).toBe(8);
    expect(makeStage(101).waves.length).toBe(8);
    expect(total(101)).toBeGreaterThan(160);
    expect(total(101)).toBeLessThan(200);
    expect(levelsAt(1)).toBe(4);
    expect(levelsAt(100)).toBe(8);
  });
  it('新敌人登场那关一定出现；Boss 5 个原型轮换', () => {
    for (const k of Object.keys(INTRO) as MobKind[]) {
      const s = makeStage(INTRO[k]);
      expect(s.waves.some((w) => w.groups.some((g) => g.kind === k))).toBe(true);
    }
    const order = [5, 10, 15, 20, 25, 30].map((n) => bossAt(n)!.arche);
    expect(order).toEqual([...BOSS_ORDER, BOSS_ORDER[0]]);
    expect(bossAt(7)).toBeNull();
  });
  it('经验系数让全清刚好升 levels 级', () => {
    for (const n of [1, 9, 33, 250]) {
      const s = makeStage(n);
      let raw = 0;
      for (const w of s.waves)
        for (const g of w.groups)
          raw += g.count * (KINDS[g.kind].xp + (g.kind === 'gubbara' ? 3 * MINI.xp : 0));
      expect(raw * s.xpK).toBeGreaterThanOrEqual(xpTotal(s.levels));
      expect(raw * s.xpK).toBeLessThan(xpTotal(s.levels + 1));
    }
  });
});

describe('炮车和基础流程', () => {
  it('炮车跟着 targetX 走，速度有上限，不出界', () => {
    const w = arena();
    w.step(W);
    expect(w.cart.x - W / 2).toBeCloseTo(CART_SPEED * DT, 5);
    run(w, 1, 9999);
    expect(w.cart.x).toBe(CART_MAX);
    const x = w.cart.x;
    w.step(null);
    expect(w.cart.x).toBe(x);
  });
  it('自动开火打死小鬼 → 经验萤火虫飞回来 → 选卡 → 继续', () => {
    const w = arena({}, { xpK: 6 });
    const g = put(w, 'chhota', W / 2, 600);
    const evs = run(w, 4);
    expect(of(evs, 'shoot').length).toBeGreaterThan(0);
    expect(of(evs, 'hit').some((e) => e.id === g.id && e.src === 'bullet')).toBe(true);
    const kill = of(evs, 'kill')[0]!;
    expect(kill.id).toBe(g.id);
    expect(w.score).toBe(KINDS.chhota.score);
    expect(of(evs, 'orb').length).toBe(1);
    expect(of(evs, 'xp')[0]!.v).toBe(6);
    const up = of(evs, 'levelup')[0]!;
    expect(up.level).toBe(1);
    expect(w.state).toBe('pick');
    expect(w.choices.length).toBe(3);
    expect(new Set(w.choices.map((c) => c.id)).size).toBe(3);
    for (const c of w.choices) expect(CARD_IDS).toContain(c.id);
    // 选卡时世界不动
    const t = w.time;
    expect(w.step(100)).toEqual([]);
    expect(w.time).toBe(t);
    const c = w.choices[1]!;
    expect(w.choose(1)).toBe(true);
    expect(w.state).toBe('play');
    expect(w.level).toBe(1);
    const after = w.step(null);
    expect(of(after, 'card')[0]).toMatchObject({ id: c.id, level: c.level, evo: false });
    if (!c.evo && c.id !== 'chai') expect(w.lv(c.id as SkillId)).toBe(1);
    expect(w.choose(0)).toBe(false);
  });
  it('没有鬼的时候不开火；默认朝正上，锥内有鬼就微瞄，锥外不管', () => {
    const w = arena();
    expect(of(run(w, 1), 'shoot').length).toBe(0);
    put(w, 'lamboo', W / 2 + 80, 600, 1e6);
    run(w, 0.5);
    expect(w.aim).toBeGreaterThan(-Math.PI / 2);
    expect(w.aim).toBeLessThan(-Math.PI / 2 + 0.36);
    const w2 = arena();
    const far = put(w2, 'lamboo', W / 2 + 300, 600, 1e6);
    const evs = run(w2, 1);
    expect(w2.aim).toBe(-Math.PI / 2);
    expect(of(evs, 'hit').some((e) => e.id === far.id)).toBe(false);
  });
  it('一波波打完就过关；星级看墙血', () => {
    const w = new World(
      stage({
        waves: [wave([grp('chhota')], 6), wave([grp('chotli'), grp('chhota', { t: 1 })], 6)],
      }),
      { loadout: { dmg: 50 } },
    );
    const bot = new Bot(1);
    const evs: Ev[] = [];
    while (w.state === 'play' || w.state === 'pick') {
      if (w.state === 'pick') bot.pick(w);
      else evs.push(...w.step(bot.think(w)));
    }
    expect(of(evs, 'wave').map((e) => e.n)).toEqual([1, 2]);
    expect(of(evs, 'wave')[0]!.total).toBe(2);
    expect(w.state).toBe('won');
    expect(evs[evs.length - 1]!.t).toBe('won');
    expect(w.stars()).toBe(3);
    expect(w.progress()).toBe(1);
    expect(w.finalScore()).toBe(w.score + SCORE.clearWall + 3 * SCORE.clearStar);
    w.wall = w.wallMax * 0.5;
    expect(w.stars()).toBe(2);
    w.wall = w.wallMax * 0.2;
    expect(w.stars()).toBe(1);
    expect(w.finalScore()).toBe(w.score + 60 + 100);
  });
  it('鬼啃墙：墙血归零就输；没过关 0 星', () => {
    const w = arena();
    w.jam = 1e9;
    put(w, 'lamboo', 200, WALL_Y - 60);
    const evs = run(w, 30);
    expect(of(evs, 'bite').length).toBeGreaterThan(5);
    expect(of(evs, 'wallHit')[0]).toMatchObject({ src: 'bite', dmg: KINDS.lamboo.bite });
    expect(w.state).toBe('lost');
    expect(w.wall).toBe(0);
    expect(evs[evs.length - 1]!.t).toBe('lost');
    expect(w.stars()).toBe(0);
    expect(w.finalScore()).toBe(w.score);
    expect(w.progress()).toBeLessThan(1);
  });
  it('工坊加成：伤害、射速、墙血、经验、开局选卡', () => {
    const w = new World(stage({ waves: [wave([])] }), {
      loadout: { dmg: 3, rate: 1.5, wall: 2, xp: 2, startPicks: 2 },
    });
    expect(w.dmg).toBe(BASE_DMG * 3);
    expect(w.fireEvery).toBeCloseTo(FIRE_EVERY / 1.5, 6);
    expect(w.wallMax).toBe(WALL_HP * 2);
    expect(w.state).toBe('pick');
    expect(w.choose(0)).toBe(true);
    expect(w.state).toBe('pick');
    expect(w.choose(0)).toBe(true);
    expect(w.state).toBe('play');
    expect(w.level).toBe(0);
    const evs = w.step(null);
    expect(of(evs, 'levelup').every((e) => e.start)).toBe(true);
    expect(of(evs, 'card').length).toBe(2);
    P(w).gainXp(2);
    expect(w.xp).toBe(4);
  });
});

describe('技能卡', () => {
  it('Mirchi / Tez / Do-Nali / Nimbu 的面板数值', () => {
    const w = arena();
    give(w, { mirchi: 5 });
    expect(w.dmg).toBeCloseTo(BASE_DMG * (1 + NUM.mirchi[4]), 6);
    expect(w.barrel).toBe(3);
    give(w, { tez: 3 });
    expect(w.fireEvery).toBeCloseTo(FIRE_EVERY / (1 + NUM.tez[2]), 6);
    give(w, { donali: 2 });
    expect(w.shots).toBe(3);
    put(w, 'lamboo', W / 2, 500, 1e6);
    const evs = run(w, 1);
    expect(of(evs, 'shoot')[0]!.n).toBe(3);
    // 多管：总伤害按表走，平摊到每一发
    const dmg = of(evs, 'hit').find((e) => e.src === 'bullet')!.dmg;
    expect(dmg).toBeCloseTo((w.dmg * NUM.donaliTotal[1]) / 3, 6);
  });
  it('Teekha：出暴击，暴击伤害更高', () => {
    const w = arena();
    give(w, { teekha: 5 });
    put(w, 'lamboo', W / 2, 500, 1e6);
    const hits = of(run(w, 6), 'hit');
    const crit = hits.filter((e) => e.crit);
    expect(crit.length).toBeGreaterThan(2);
    expect(crit.length).toBeLessThan(hits.length);
    expect(crit[0]!.dmg).toBeCloseTo(BASE_DMG * NUM.critMult[4], 6);
    expect(w.bullets.every((b) => !b.crit || b.look === 'big')).toBe(true);
  });
  it('Nimbu Teer：一发穿过前面的打到后面的', () => {
    const play = (lv: number) => {
      const w = arena();
      give(w, { nimbu: lv });
      put(w, 'lamboo', W / 2, 800, 1e6);
      const back = put(w, 'lamboo', W / 2, 600, 1e6);
      return of(run(w, 1.5), 'hit').filter((e) => e.id === back.id).length;
    };
    expect(play(0)).toBe(0);
    expect(play(1)).toBeGreaterThan(2);
  });
  it('Tappa：打中后弹向锥外的另一只；碰到屏幕边也会反弹', () => {
    const play = (lv: number) => {
      const w = arena();
      give(w, { tappa: lv });
      put(w, 'lamboo', W / 2, 700, 1e6);
      const side = put(w, 'lamboo', W / 2 + 180, 700, 1e6);
      const evs = run(w, 2);
      return {
        n: of(evs, 'hit').filter((e) => e.id === side.id).length,
        b: of(evs, 'bounce').length,
      };
    };
    expect(play(0)).toEqual({ n: 0, b: 0 });
    const r = play(1);
    expect(r.n).toBeGreaterThan(2);
    expect(r.b).toBeGreaterThan(2);
    // 屏幕边：没鬼可打的子弹飞到顶会折回来
    const w = arena();
    give(w, { tappa: 1 });
    const g = put(w, 'thooki', 60, 300, 1e6);
    g.hy = 300;
    run(w, 0.5, 60);
    expect(w.bullets.length).toBeGreaterThan(0);
    w.bullets.push({
      ...w.bullets[0]!,
      id: 99999,
      x: 400,
      y: 30,
      vx: 0,
      vy: -1000,
      bounce: 1,
      pierce: 0,
      life: 3,
      dead: false,
      hit: [],
    });
    const evs = run(w, 0.2, 60);
    expect(of(evs, 'bounce').length).toBeGreaterThan(0);
  });
  it('Rai Split：命中后分裂出小弹，小弹不再分裂', () => {
    const w = arena();
    give(w, { rai: 3 });
    put(w, 'lamboo', W / 2, 700, 1e6);
    const side = put(w, 'lamboo', W / 2 + 70, 640, 1e6);
    const evs = run(w, 2);
    const sp = of(evs, 'split');
    expect(sp.length).toBeGreaterThan(2);
    expect(sp[0]).toMatchObject({ n: NUM.raiN[2], fire: false });
    expect(of(evs, 'hit').some((e) => e.src === 'seed' && e.id === side.id)).toBe(true);
    expect(of(evs, 'hit').find((e) => e.src === 'seed')!.dmg).toBeCloseTo(
      BASE_DMG * NUM.raiDmg[2],
      6,
    );
    expect(sp.length).toBe(of(evs, 'hit').filter((e) => e.src === 'bullet').length);
  });
  it('Agni：点燃持续掉血；5 级燃烧的鬼死时爆炸波及旁边的', () => {
    const w = arena();
    give(w, { agni: 1 });
    const g = put(w, 'lamboo', W / 2, 700, 1e6);
    const evs = run(w, 2);
    expect(of(evs, 'ignite').map((e) => e.id)).toEqual([g.id]);
    expect(g.burn).toBeGreaterThan(0);
    const burn = of(evs, 'hit').filter((e) => e.src === 'burn');
    expect(burn.length).toBeGreaterThan(3);
    expect(burn[0]!.dmg).toBeCloseTo(BASE_DMG * NUM.burnDps[0] * 0.25, 6);
    expect(of(evs, 'explode').length).toBe(0);

    const w5 = arena();
    give(w5, { agni: 5 });
    put(w5, 'chhota', W / 2, 700);
    const near = put(w5, 'lamboo', W / 2 + 70, 700, 1e6);
    const ev5 = run(w5, 1.5);
    expect(of(ev5, 'explode')[0]).toMatchObject({ src: 'agni', r: NUM.burnBlastR });
    expect(of(ev5, 'hit').some((e) => e.src === 'blast' && e.id === near.id)).toBe(true);
  });
  it('Kulfi：减速（带范围）、被减速的更怕打；5 级会冻住', () => {
    const w = arena();
    give(w, { kulfi: 2 });
    const g = put(w, 'lamboo', W / 2, 600, 1e6);
    const near = put(w, 'lamboo', W / 2 + 60, 590, 1e6);
    const far = put(w, 'lamboo', W / 2 + 300, 600, 1e6);
    const evs = run(w, 1);
    expect(
      of(evs, 'chill')
        .map((e) => e.id)
        .sort(),
    ).toEqual([g.id, near.id].sort());
    expect(g.slow).toBeCloseTo(NUM.chill[1], 6);
    expect(near.slow).toBeCloseTo(NUM.chill[1], 6);
    expect(far.slow).toBe(0);
    expect(Math.abs(g.vy)).toBeCloseTo(KINDS.lamboo.speed * (1 - NUM.chill[1]), 3);
    expect(Math.abs(far.vy)).toBeCloseTo(KINDS.lamboo.speed, 3);
    const hits = of(evs, 'hit').filter((e) => e.id === g.id);
    expect(hits[0]!.dmg).toBeCloseTo(BASE_DMG, 6);
    expect(hits[1]!.dmg).toBeCloseTo(BASE_DMG * (1 + NUM.frost[1]), 6);
    expect(of(evs, 'freeze').length).toBe(0);

    const w5 = arena();
    give(w5, { kulfi: 5 });
    const f = put(w5, 'lamboo', W / 2, 600, 1e6);
    const ev5 = run(w5, 8);
    const fr = of(ev5, 'freeze');
    expect(fr.length).toBeGreaterThan(0);
    expect(fr[0]).toMatchObject({ id: f.id, dur: NUM.freezeSec });
    // 冻住的时候不动
    const w6 = arena();
    const z = put(w6, 'chhota', 100, 300, 1e6);
    z.frozen = 1;
    const y = z.y;
    run(w6, 0.5);
    expect(z.y).toBe(y);
    run(w6, 1);
    expect(z.y).toBeGreaterThan(y);
  });
  it('Bijli：连锁闪电依次跳到附近的鬼', () => {
    const w = arena();
    give(w, { bijli: 5 });
    const a = put(w, 'lamboo', W / 2, 700, 1e6);
    const b = put(w, 'lamboo', W / 2 + 150, 650, 1e6);
    const c = put(w, 'lamboo', W / 2 + 300, 600, 1e6);
    const far = put(w, 'lamboo', 40, 200, 1e6);
    const evs = run(w, 4);
    const ch = of(evs, 'chain');
    expect(ch.length).toBeGreaterThan(1);
    expect(ch[0]!.ids).toEqual([a.id, b.id, c.id]);
    expect(ch[0]!.pts.length).toBe(3);
    expect(ch[0]!.pts[1]).toEqual({ x: b.x, y: expect.any(Number) });
    const zap = of(evs, 'hit').filter((e) => e.src === 'bijli');
    expect(zap.some((e) => e.id === c.id)).toBe(true);
    expect(zap.some((e) => e.id === far.id)).toBe(false);
    expect(zap[0]!.dmg).toBeCloseTo(BASE_DMG * NUM.boltDmg[4], 6);
  });
  it('Lahsun：留下毒雾，雾里的鬼叠层掉血，层数有上限', () => {
    const w = arena();
    give(w, { lahsun: 1 });
    const g = put(w, 'lamboo', W / 2, 700, 1e6);
    const near = put(w, 'lamboo', W / 2 + 50, 700, 1e6);
    const evs = run(w, 5);
    expect(of(evs, 'cloud').length).toBeGreaterThan(0);
    expect(w.clouds.length).toBeGreaterThan(0);
    expect(w.clouds[0]!.r).toBe(NUM.cloudR[0]);
    expect(g.poison).toBe(NUM.poisonMax[0]);
    expect(near.poison).toBeGreaterThan(0);
    const tick = of(evs, 'hit').filter((e) => e.src === 'poison' && e.id === g.id);
    expect(tick.length).toBeGreaterThan(5);
    expect(tick[tick.length - 1]!.dmg).toBeCloseTo(
      BASE_DMG * NUM.poisonDps[0] * NUM.poisonMax[0] * 0.25,
      6,
    );
    // 雾会散、毒会退
    w.jam = 1e9;
    run(w, 7);
    expect(w.clouds.length).toBe(0);
    expect(g.poison).toBe(0);
  });
  it('Jugnu：萤火虫绕着炮车转，撞到鬼造成伤害', () => {
    const w = arena();
    w.jam = 1e9;
    give(w, { jugnu: 1 });
    w.invuln = 1e9;
    // 贴墙啃的鬼：炮车两侧一百多像素的地方会被萤火虫扫到
    const g = put(w, 'lamboo', W / 2 + 150, WALL_Y - 40, 1e6);
    const evs = run(w, 6);
    expect(w.jugnus.length).toBe(NUM.jugnuN[0]);
    expect(new Set(w.jugnus.map((j) => j.id)).size).toBe(NUM.jugnuN[0]);
    const hits = of(evs, 'hit').filter((e) => e.src === 'jugnu' && e.id === g.id);
    expect(hits.length).toBeGreaterThan(2);
    expect(hits[0]!.dmg).toBeCloseTo(BASE_DMG * NUM.jugnuDmg[0], 6);
    give(w, { jugnu: 5 });
    run(w, 0.1);
    expect(w.jugnus.length).toBe(NUM.jugnuN[4]);
  });
  it('Patang：风筝往鬼堆扔鞭炮，落地范围爆炸', () => {
    const w = arena();
    w.jam = 1e9;
    give(w, { patang: 1 });
    const lone = put(w, 'thooki', 100, 300, 1e6);
    lone.hy = 300;
    const pack = [0, 1, 2].map((i) => {
      const g = put(w, 'thooki', 480 + i * 50, 500, 1e6);
      g.hy = 500;
      return g.id;
    });
    const evs = run(w, 6);
    expect(w.kites.length).toBe(1);
    const th = of(evs, 'throw');
    expect(th.length).toBeGreaterThan(0);
    expect(th[0]!.kite).toBe(w.kites[0]!.id);
    expect(th[0]!.tx).toBeGreaterThan(400);
    const ex = of(evs, 'explode').filter((e) => e.src === 'patakha');
    expect(ex.length).toBeGreaterThan(0);
    const hit = of(evs, 'hit').filter((e) => e.src === 'patakha');
    expect(pack.every((id) => hit.some((e) => e.id === id))).toBe(true);
    expect(hit.some((e) => e.id === lone.id)).toBe(false);
    expect(hit[0]!.dmg).toBeCloseTo(BASE_DMG * NUM.patangDmg[0], 6);
  });
  it('Namak Rekha：墙根的盐线让踩上去的鬼掉血、减速', () => {
    const w = arena();
    expect(w.salt).toBeNull();
    w.jam = 1e9;
    w.invuln = 1e9;
    give(w, { namak: 3 });
    expect(w.salt).toEqual({ y: SALT_Y, h: NUM.saltH[2] });
    const g = put(w, 'lamboo', 200, SALT_Y - 30, 1e6);
    const up = put(w, 'lamboo', 500, 300, 1e6);
    const evs = run(w, 3);
    const salt = of(evs, 'hit').filter((e) => e.src === 'salt');
    expect(salt.length).toBeGreaterThan(5);
    expect(salt.every((e) => e.id === g.id)).toBe(true);
    expect(salt[0]!.dmg).toBeCloseTo(BASE_DMG * NUM.saltDps[2] * 0.25, 6);
    expect(g.slow).toBeCloseTo(NUM.saltSlow[2], 6);
    expect(g.biting).toBe(true);
    expect(up.slow).toBe(0);
  });
  it('Dhol：定时冲击波把靠墙的鬼推回去', () => {
    const w = arena();
    w.jam = 1e9;
    w.invuln = 1e9;
    take(w, 'dhol');
    const g = put(w, 'lamboo', 200, WALL_Y - 40, 1e6);
    const far = put(w, 'thooki', 500, 300, 1e6);
    far.hy = 300;
    run(w, 1);
    expect(g.biting).toBe(true);
    const evs = run(w, 1.5);
    const sh = of(evs, 'shock');
    expect(sh.length).toBe(1);
    expect(sh[0]).toMatchObject({ salted: false, ids: [g.id] });
    expect(g.y).toBeLessThan(WALL_Y - 34 * 0.7 - NUM.dholPush[0] * 0.6);
    expect(g.biting).toBe(false);
    expect(of(evs, 'hit').filter((e) => e.src === 'dhol').length).toBe(0);
    // 冷却按表走
    const more = run(w, NUM.dholEvery[0] + 0.5);
    expect(of(more, 'shock').length).toBe(1);
  });
  it('Deewar / Lepa / Chai：墙加固、回血', () => {
    const w = arena();
    w.wall = 40;
    take(w, 'deewar');
    expect(w.wallMax).toBe(115);
    expect(w.wall).toBeCloseTo(40 + 15 + 115 * NUM.deewarHeal, 6);
    expect(of(w.step(null), 'wallHeal').length).toBe(1);
    w.wall = 40;
    take(w, 'chai');
    expect(w.wall).toBeCloseTo(40 + 115 * NUM.chaiHeal, 6);
    take(w, 'chai');
    expect(w.lv('chai')).toBe(2);
    w.wall = 40;
    take(w, 'lepa');
    run(w, 10);
    expect(w.wall).toBeCloseTo(40 + 115 * NUM.lepa[0] * 10, 1);
    w.wall = w.wallMax;
    run(w, 2);
    expect(w.wall).toBe(w.wallMax);
  });
});

describe('进化', () => {
  it('条件：一张满级 + 另一张至少 1 级；满足时第一张必是金卡', () => {
    const b = newBuild();
    expect(readyEvos(b)).toEqual([]);
    b.lv.agni = 5;
    expect(readyEvos(b)).toEqual([]);
    b.lv.rai = 1;
    expect(readyEvos(b)).toEqual(['anaar']);
    for (let s = 1; s < 20; s++) {
      const cs = drawCards(makeRng(s), b);
      expect(cs[0]).toMatchObject({ id: 'anaar', evo: true, rarity: 'evo', level: 1 });
      expect(cs.length).toBe(3);
      expect(cs.slice(1).every((c) => !c.evo)).toBe(true);
    }
    b.evo.anaar = true;
    expect(readyEvos(b)).toEqual([]);
    expect(drawCards(makeRng(1), b).some((c) => c.evo)).toBe(false);
    for (const e of EVO_IDS) {
      const x = newBuild();
      x.lv[EVOS[e].a] = MAX_LV;
      x.lv[EVOS[e].b] = 1;
      expect(readyEvos(x)).toEqual([e]);
    }
  });
  it('选了进化卡会发 evolve 事件，不占等级格子', () => {
    const w = arena();
    give(w, { agni: 5, rai: 1 });
    take(w, 'anaar', true);
    expect(w.has('anaar')).toBe(true);
    const evs = w.step(null);
    expect(of(evs, 'evolve')[0]).toEqual({ t: 'evolve', id: 'anaar', from: 'agni', with: 'rai' });
    expect(of(evs, 'card')[0]).toMatchObject({ id: 'anaar', evo: true });
  });
  it('Anaar：小弹更多且带火，爆炸更大', () => {
    const w = arena();
    give(w, { agni: 5, rai: 1 });
    w.build.evo.anaar = true;
    put(w, 'chhota', W / 2, 700);
    const side = put(w, 'lamboo', W / 2 + 60, 640, 1e6);
    const evs = run(w, 2);
    expect(of(evs, 'split')[0]).toMatchObject({ n: NUM.raiN[0] + NUM.anaarSeeds, fire: true });
    expect(of(evs, 'explode')[0]).toMatchObject({ src: 'anaar', r: NUM.anaarBlastR });
    expect(of(evs, 'ignite').some((e) => e.id === side.id)).toBe(true);
    expect(w.bullets.filter((b) => b.seed).every((b) => b.look === 'fire' && b.fx)).toBe(true);
  });
  it('Toofan：冻住的鬼被闪电打中会碎裂溅射', () => {
    const w = arena();
    give(w, { kulfi: 5, bijli: 5 });
    w.build.evo.toofan = true;
    const g = put(w, 'lamboo', W / 2, 700, 1e6);
    const near = put(w, 'lamboo', W / 2 + 90, 700, 1e6);
    const evs = run(w, 10);
    const sh = of(evs, 'shatter');
    expect(sh.length).toBeGreaterThan(0);
    expect(sh[0]!.r).toBe(NUM.shatterR);
    expect(of(evs, 'explode').some((e) => e.src === 'shatter')).toBe(true);
    const splash = of(evs, 'hit').filter((e) => e.src === 'shatter');
    expect(splash.some((e) => e.id === near.id) && splash.some((e) => e.id === g.id)).toBe(true);
    // 没进化就不会碎
    const w2 = arena();
    give(w2, { kulfi: 5, bijli: 5 });
    put(w2, 'lamboo', W / 2, 700, 1e6);
    expect(of(run(w2, 10), 'shatter').length).toBe(0);
  });
  it('Jugnu Jhund：萤火虫翻倍并带毒', () => {
    const w = arena();
    w.jam = 1e9;
    give(w, { jugnu: 5, lahsun: 1 });
    w.build.evo.jhund = true;
    w.invuln = 1e9;
    const g = put(w, 'lamboo', W / 2 + 150, WALL_Y - 40, 1e6);
    const evs = run(w, 3);
    expect(w.jugnus.length).toBe(NUM.jugnuN[4] * 2);
    expect(g.poison).toBeGreaterThan(0);
    expect(of(evs, 'hit').some((e) => e.src === 'poison')).toBe(true);
  });
  it('Patang Baazi：三只风筝', () => {
    const w = arena();
    give(w, { patang: 5, donali: 1 });
    run(w, 0.1);
    expect(w.kites.length).toBe(1);
    w.build.evo.baazi = true;
    w.jam = 1e9;
    const g = put(w, 'thooki', 300, 400, 1e6);
    g.hy = 400;
    const evs = run(w, 4);
    expect(w.kites.length).toBe(3);
    expect(new Set(of(evs, 'throw').map((e) => e.kite)).size).toBe(3);
  });
  it('Dhol Nagada：冲击波带伤害和减速', () => {
    const w = arena();
    w.jam = 1e9;
    w.invuln = 1e9;
    give(w, { dhol: 5, namak: 1 });
    w.build.evo.nagada = true;
    const g = put(w, 'lamboo', 200, WALL_Y - 300, 1e6);
    const evs = run(w, 1);
    expect(of(evs, 'shock')[0]).toMatchObject({ salted: true });
    const hit = of(evs, 'hit').filter((e) => e.src === 'dhol');
    expect(hit.length).toBe(1);
    expect(hit[0]!.dmg).toBeCloseTo(BASE_DMG * NUM.nagadaDmg, 6);
    expect(g.slow).toBe(NUM.nagadaSlow);
  });
});

describe('出卡', () => {
  it('满级的不出；主动类满 6 种后不出新的主动卡', () => {
    const b = newBuild();
    b.lv.mirchi = MAX_LV;
    expect(cardWeight(b, 'mirchi')).toBe(0);
    for (let s = 1; s < 60; s++)
      expect(drawCards(makeRng(s), b).some((c) => c.id === 'mirchi')).toBe(false);
    const full = newBuild();
    for (const id of ['agni', 'kulfi', 'bijli', 'lahsun', 'rai', 'donali'] as const)
      full.lv[id] = 1;
    expect(activeCount(full)).toBe(ACTIVE_SLOTS);
    expect(cardWeight(full, 'jugnu')).toBe(0);
    expect(cardWeight(full, 'tappa')).toBe(0);
    expect(cardWeight(full, 'agni')).toBeGreaterThan(0);
    expect(cardWeight(full, 'tez')).toBeGreaterThan(0);
    for (let s = 1; s < 60; s++)
      for (const c of drawCards(makeRng(s), full)) {
        const d = SKILLS[c.id as SkillId];
        expect(!d.active || (full.lv[d.id] ?? 0) > 0).toBe(true);
        expect(c.level).toBe(d.max === 0 ? 1 : (full.lv[d.id] ?? 0) + 1);
        expect(c.isNew).toBe(!(full.lv[d.id] ?? 0));
        expect(c.rarity).toBe(d.rarity);
      }
  });
  it('全部满了还有 Chai 保底', () => {
    const b = newBuild();
    for (const id of SKILL_IDS) if (SKILLS[id].max) b.lv[id] = MAX_LV;
    for (const e of EVO_IDS) b.evo[e] = true;
    const cs = drawCards(makeRng(1), b);
    expect(cs.map((c) => c.id)).toEqual(['chai']);
  });
  it('越专精相关的卡越容易出', () => {
    const fresh = newBuild();
    const deep = newBuild();
    deep.lv.agni = 4;
    expect(cardWeight(deep, 'agni')).toBeGreaterThan(cardWeight(fresh, 'agni') * 1.5);
    expect(cardWeight(deep, 'rai')).toBeGreaterThan(cardWeight(fresh, 'rai') * 2);
    expect(cardWeight(deep, 'kulfi')).toBe(cardWeight(fresh, 'kulfi'));
    const count = (b: typeof fresh) => {
      let n = 0;
      for (let s = 1; s <= 400; s++) n += +drawCards(makeRng(s), b).some((c) => c.id === 'rai');
      return n;
    };
    expect(count(deep)).toBeGreaterThan(count(fresh) * 1.5);
  });
  it('换一批：先用免费的，之后要 paid；尽量不出刚才那几张', () => {
    const w = arena();
    expect(w.reroll()).toBe(false);
    P(w).gainXp(xpNeed(0) + xpNeed(1));
    expect(w.state).toBe('pick');
    const first = w.choices.map((c) => c.id);
    expect(w.freeRerolls).toBe(1);
    expect(w.reroll()).toBe(true);
    expect(w.freeRerolls).toBe(0);
    expect(w.choices.length).toBe(3);
    expect(w.choices.some((c) => first.includes(c.id))).toBe(false);
    expect(w.reroll()).toBe(false);
    expect(w.reroll(true)).toBe(true);
    expect(w.rerolls).toBe(2);
    const evs = w.step(null);
    expect(of(evs, 'reroll').map((e) => e.free)).toEqual([true, false]);
    expect(of(evs, 'reroll')[1]!.choices).toEqual(w.choices);
    // 经验够升两级：选完一张马上再来一次
    expect(w.choose(0)).toBe(true);
    expect(w.state).toBe('pick');
    expect(w.level).toBe(1);
    expect(w.choose(2)).toBe(true);
    expect(w.state).toBe('play');
    expect(w.level).toBe(2);
    expect(w.xp).toBeCloseTo(0, 6);
  });
});

describe('敌人特性', () => {
  it('matka：罐子碎之前只吃 30% 伤害，碎了之后变快', () => {
    const w = arena();
    const g = put(w, 'matka', W / 2, 500, 1);
    expect(g.armored).toBe(true);
    const evs = run(w, 1);
    expect(of(evs, 'hit')[0]!.dmg).toBeCloseTo(BASE_DMG * POT_TAKE, 6);
    expect(Math.abs(g.vy)).toBeCloseTo(KINDS.matka.speed, 3);
    const more = run(w, 3);
    const brk = of(more, 'potBreak');
    expect(brk.length).toBe(1);
    expect(brk[0]!.id).toBe(g.id);
    const i = more.indexOf(brk[0]!);
    const next = more.slice(i).find((e) => e.t === 'hit');
    if (next && next.t === 'hit') expect(next.dmg).toBeCloseTo(BASE_DMG, 6);
    expect(of(more, 'kill').length).toBe(1);
  });
  it('gubbara：死了分裂成 3 只小鬼', () => {
    const w = arena({ loadout: { dmg: 100 } });
    const g = put(w, 'gubbara', W / 2, 500);
    const evs: Ev[] = [];
    let kids: Ghost[] = [];
    for (let i = 0; i < 300 && !kids.length; i++) {
      evs.push(...w.step(null));
      const b = of(evs, 'burst')[0];
      if (b) kids = w.ghosts.filter((x) => b.ids.includes(x.id));
    }
    const b = of(evs, 'burst')[0]!;
    expect(b.id).toBe(g.id);
    expect(b.ids.length).toBe(3);
    expect(kids.length).toBe(3);
    for (const k of kids) expect(k).toMatchObject({ kind: 'chhota', mini: true, r: MINI.r });
    expect(of(evs, 'spawn').filter((e) => b.ids.includes(e.id)).length).toBe(3);
    expect(w.score).toBe(KINDS.gubbara.score);
    const rest = run(w, 3);
    const dead = of(rest, 'kill').filter((e) => b.ids.includes(e.id));
    expect(dead.length).toBe(3);
    expect(dead.every((e) => e.mini && e.score === MINI.score)).toBe(true);
  });
  it('lalten：定时给附近的鬼加护盾，护盾先吸收伤害', () => {
    const w = arena();
    w.jam = 1e9;
    const l = put(w, 'lalten', 300, 400, 1e3);
    const near = put(w, 'lamboo', 360, 450, 1);
    const far = put(w, 'lamboo', 650, 900, 1);
    const evs = run(w, 2.5);
    const sh = of(evs, 'shield')[0]!;
    expect(sh.id).toBe(l.id);
    expect(sh.ids).toEqual([near.id]);
    expect(near.shield).toBeCloseTo(near.maxHp * 0.35, 6);
    expect(far.shield).toBe(0);
    expect(l.shield).toBe(0);
    w.jam = 0;
    const hp = near.hp;
    const fight = run(w, 1.2, near.x);
    expect(of(fight, 'hit').some((e) => e.id === near.id)).toBe(true);
    expect(near.hp).toBe(hp);
    expect(near.shield).toBeLessThan(near.maxHp * 0.35);
    const rest = run(w, 3, near.x);
    expect([...fight, ...rest].some((e) => e.t === 'shieldBreak' && e.id === near.id)).toBe(true);
  });
  it('thooki：停在半屏吐泡泡，泡泡砸墙；可以被子弹打掉', () => {
    const w = arena();
    w.jam = 1e9;
    const g = put(w, 'thooki', 200, -30, 1e6);
    const evs = run(w, 20);
    expect(g.y).toBe(g.hy);
    expect(g.hy).toBeLessThan(600);
    expect(g.biting).toBe(false);
    const sp = of(evs, 'spit');
    expect(sp.length).toBeGreaterThan(2);
    expect(sp[0]).toMatchObject({ kind: 'bubble', from: g.id });
    const wh = of(evs, 'wallHit');
    expect(wh.length).toBeGreaterThan(0);
    expect(wh[0]).toMatchObject({ src: 'spit', dmg: 4 });
    expect(w.wall).toBeLessThan(WALL_HP);
    // 站到下面去：泡泡被打掉，墙不再掉血
    const w2 = arena();
    put(w2, 'thooki', 200, -30, 1e6);
    const ev2 = run(w2, 20, 200);
    expect(of(ev2, 'spit').length).toBeGreaterThan(2);
    expect(of(ev2, 'spitPop').length).toBeGreaterThan(2);
    expect(of(ev2, 'wallHit').length).toBe(0);
    expect(w2.score).toBe(of(ev2, 'spitPop').length * SCORE.spit);
  });
  it('jhaadu：横着一道道扫下来，免疫减速和冻结', () => {
    const w = arena();
    give(w, { kulfi: 5, namak: 5 });
    const g = put(w, 'jhaadu', 100, 0, 1e6);
    expect(g.x).toBeLessThan(0);
    run(w, 1);
    expect(Math.abs(g.vx)).toBeCloseTo(KINDS.jhaadu.speed, 0);
    const y0 = g.y;
    const bot = new Bot(2);
    const evs: Ev[] = [];
    let turned = 0;
    let dir = Math.sign(g.vx);
    for (let i = 0; i < 20 / DT && !g.biting; i++) {
      evs.push(...w.step(bot.think(w)));
      expect(g.slow).toBe(0);
      expect(g.frozen).toBe(0);
      if (g.vx !== 0 && Math.sign(g.vx) !== dir) {
        dir = Math.sign(g.vx);
        turned++;
      }
    }
    expect(of(evs, 'hit').some((e) => e.id === g.id)).toBe(true);
    expect(of(evs, 'chill').length).toBe(0);
    expect(turned).toBeGreaterThanOrEqual(2);
    expect(g.y).toBeGreaterThan(y0 + 300);
  });
  it('chotli 走之字、ullu 小而快；所有种类都能刷出来并走到墙', () => {
    for (const k of Object.keys(KINDS) as MobKind[]) {
      const w = arena();
      w.jam = 1e9;
      w.invuln = 1e9;
      const g = put(w, k, 360, -20);
      expect(g.r).toBe(KINDS[k].r);
      let minX = g.x;
      let maxX = g.x;
      for (let i = 0; i < 60 / DT && !g.biting; i++) {
        w.step(null);
        minX = Math.min(minX, g.x);
        maxX = Math.max(maxX, g.x);
      }
      if (k === 'thooki') expect(g.biting).toBe(false);
      else expect(g.biting).toBe(true);
      if (k === 'chotli') expect(maxX - minX).toBeGreaterThan(120);
      if (k === 'lamboo') expect(maxX - minX).toBe(0);
    }
    expect(KINDS.ullu.speed).toBeGreaterThan(KINDS.chhota.speed * 2);
  });
});

describe('Boss', () => {
  const bossWorld = (arche: BossArche, mini: boolean, dmg: number, hpSec = 300) =>
    new World(stage({ boss: { arche, mini, hpSec } }), { loadout: { dmg, wall: 1000 } });
  const fight = (w: World, secs: number) => {
    const bot = new Bot(4, { bombAt: 0 });
    const evs: Ev[] = [];
    for (let i = 0; i < secs / DT && (w.state === 'play' || w.state === 'pick'); i++) {
      if (w.state === 'pick') bot.pick(w);
      else evs.push(...w.step(bot.think(w)));
    }
    return evs;
  };
  it('预警 → 进场（进场时无敌）→ 换阶段 → 倒下 → 过关', () => {
    const w = bossWorld('imli', false, 40);
    const evs = fight(w, 240);
    const order = evs.filter((e) =>
      ['bossWarn', 'bossIn', 'bossPhase', 'bossDown', 'won'].includes(e.t),
    );
    expect(order.map((e) => e.t)).toEqual([
      'bossWarn',
      'bossIn',
      'bossPhase',
      'bossPhase',
      'bossDown',
      'won',
    ]);
    expect(of(evs, 'bossIn')[0]).toMatchObject({ arche: 'imli', mini: false });
    expect(of(evs, 'bossPhase').map((e) => e.phase)).toEqual([1, 2]);
    expect(w.state).toBe('won');
    expect(w.boss).toBeNull();
    expect(w.ghosts.length).toBe(0);
    expect(w.score).toBeGreaterThanOrEqual(SCORE.boss);
    // 小 Boss 只有两个阶段
    const m = bossWorld('raja', true, 40);
    const em = fight(m, 240);
    expect(of(em, 'bossPhase').map((e) => e.phase)).toEqual([1]);
    expect(of(em, 'bossDown')[0]).toMatchObject({ arche: 'raja', mini: true });
    expect(m.score).toBeGreaterThanOrEqual(SCORE.miniBoss);
    expect(m.score).toBeLessThan(SCORE.boss);
  });
  it('进场中的 Boss 不吃伤害', () => {
    const w = bossWorld('nani', true, 1);
    let b = w.boss;
    for (let i = 0; i < 600 && !b; i++) {
      w.step(null);
      b = w.boss;
    }
    expect(b!.enter).toBe(true);
    const evs: Ev[] = [];
    while (b!.enter) evs.push(...w.step(b!.x));
    expect(of(evs, 'hit').length).toBe(0);
    expect(b!.hp).toBe(b!.maxHp);
    expect(of(run(w, 1, b!.x), 'hit').length).toBeGreaterThan(0);
  });
  it('imli：扔荚，落地变小鬼（可打掉）；召唤猫头鹰', () => {
    const w = bossWorld('imli', false, 0.01);
    w.jam = 1e9;
    const evs = fight(w, 25);
    const pods = of(evs, 'spit').filter((e) => e.kind === 'pod');
    expect(pods.length).toBeGreaterThan(3);
    expect(of(evs, 'podLand').length).toBeGreaterThan(2);
    const spawned = of(evs, 'spawn').filter((e) => e.minion);
    expect(spawned.some((e) => e.kind === 'chhota')).toBe(true);
    expect(spawned.some((e) => e.kind === 'ullu')).toBe(true);
    expect(w.ghosts.filter((g) => g.minion).every((g) => g.xp === 0)).toBe(true);
  });
  it('nani：蓄力 → 冲锋 → 砸地震墙 → 回去', () => {
    const w = bossWorld('nani', false, 0.01);
    const evs = fight(w, 25);
    const cast = of(evs, 'bossCast');
    expect(cast.length).toBeGreaterThan(0);
    expect(cast[0]).toMatchObject({ kind: 'charge' });
    const q = of(evs, 'quake');
    expect(q.length).toBeGreaterThan(0);
    expect(q[0]!.kind).toBe('slam');
    expect(evs.indexOf(q[0]!)).toBeGreaterThan(evs.indexOf(cast[0]!));
    expect(of(evs, 'wallHit').some((e) => e.src === 'slam')).toBe(true);
    expect(w.boss!.y).toBeLessThan(WALL_Y - 200);
  });
  it('pehelwan：捶地让炮停火，自己一步步走向墙', () => {
    const w = bossWorld('pehelwan', false, 0.01);
    const evs = fight(w, 25);
    expect(of(evs, 'bossCast')[0]).toMatchObject({ kind: 'pound' });
    const jam = of(evs, 'jam');
    expect(jam.length).toBeGreaterThan(1);
    expect(jam[0]!.dur).toBe(1);
    expect(of(evs, 'wallHit').some((e) => e.src === 'pound')).toBe(true);
    expect(w.boss!.y).toBeGreaterThan(300);
    // 停火期间真的不打
    const w2 = arena();
    put(w2, 'lamboo', W / 2, 500, 1e6);
    w2.jam = 1;
    expect(of(run(w2, 0.95), 'shoot').length).toBe(0);
    expect(of(run(w2, 0.5), 'shoot').length).toBeGreaterThan(0);
  });
  it('raja：瞬移，召唤一排带盾护卫，打王冠弹', () => {
    const w = bossWorld('raja', false, 0.01);
    w.jam = 1e9;
    const evs = fight(w, 20);
    const tp = of(evs, 'teleport');
    expect(tp.length).toBeGreaterThan(1);
    expect(tp[0]!.id).toBe(w.boss!.id);
    expect(Math.hypot(tp[1]!.tx - tp[1]!.fx, tp[1]!.ty - tp[1]!.fy)).toBeGreaterThan(0);
    const guards = w.ghosts.filter((g) => g.minion);
    expect(guards.length).toBeGreaterThan(3);
    expect(guards.some((g) => g.shield > 0)).toBe(true);
    expect(of(evs, 'spit').some((e) => e.kind === 'bolt')).toBe(true);
  });
  it('dhundh：放雾，雾里的鬼不会被自动瞄准', () => {
    const w = bossWorld('dhundh', false, 0.01);
    w.jam = 1e9;
    const evs = fight(w, 20);
    expect(of(evs, 'fog').length).toBeGreaterThan(1);
    expect(w.fogs.length).toBeGreaterThan(0);
    expect(w.fogs.length).toBeLessThanOrEqual(3);
    expect(of(evs, 'spawn').some((e) => e.minion && e.kind === 'chotli')).toBe(true);
    const a = arena();
    const g = put(a, 'lamboo', W / 2 + 80, 600, 1e6);
    a.fogs.push({ id: 9999, x: g.x, y: 620, r: 150, life: 2, dead: false });
    run(a, 1);
    expect(g.hidden).toBe(true);
    expect(a.aim).toBe(-Math.PI / 2);
    run(a, 2);
    expect(a.fogs.length).toBe(0);
    expect(g.hidden).toBe(false);
    expect(a.aim).not.toBe(-Math.PI / 2);
  });
  it('Boss 倒下时小弟一起散掉，不给分', () => {
    const w = bossWorld('raja', true, 0.01);
    w.jam = 1e9;
    fight(w, 22);
    expect(w.ghosts.filter((g) => g.minion).length).toBeGreaterThan(2);
    const before = w.score;
    // 鞭炮先炸到 Boss（它排在最前面）：Boss 一倒，小弟跟着散
    w.boss!.hp = 1;
    w.addBombs(1);
    w.useBomb();
    const evs = fight(w, 5);
    const i = evs.findIndex((e) => e.t === 'bossDown');
    const quiet = of(evs.slice(i), 'kill');
    expect(quiet.length).toBeGreaterThan(0);
    expect(quiet.every((e) => e.src === 'end' && e.score === 0)).toBe(true);
    expect(w.state).toBe('won');
    expect(w.score - before).toBeLessThan(SCORE.miniBoss + 100);
  });
});

describe('鞭炮串 / 复活', () => {
  it('鞭炮：全屏伤害 + 击退 + 清泡泡；每关免费 1 个', () => {
    const w = arena();
    w.jam = 1e9;
    w.invuln = 0;
    const weak = put(w, 'chhota', 100, 300);
    const tank = put(w, 'lamboo', 300, WALL_Y - 40, 50);
    const th = put(w, 'thooki', 500, 200, 1e6);
    th.hy = 200;
    run(w, 3);
    expect(w.spits.length).toBeGreaterThan(0);
    expect(tank.biting).toBe(true);
    expect(w.bombs).toBe(1);
    const y = tank.y;
    expect(w.useBomb()).toBe(true);
    const evs = run(w, 0.5);
    expect(evs[0]!.t).toBe('bomb');
    expect(weak.dead).toBe(true);
    expect(tank.dead).toBe(false);
    expect(tank.hp).toBeLessThan(tank.maxHp);
    expect(tank.y).toBeLessThan(y - 200);
    expect(of(evs, 'spitPop').length).toBeGreaterThan(0);
    expect(of(evs, 'hit').every((e) => e.src === 'bomb')).toBe(true);
    expect(w.bombs).toBe(0);
    expect(w.bombsUsed).toBe(1);
    expect(w.useBomb()).toBe(false);
    w.addBombs(2);
    expect(w.bombs).toBe(2);
    w.addBombs(99);
    expect(w.bombs).toBe(MAX_BOMBS);
  });
  it('鞭炮对 Boss 只打固定比例', () => {
    const w = new World(stage({ boss: { arche: 'pehelwan', mini: false, hpSec: 1000 } }));
    w.jam = 1e9;
    run(w, 8);
    const b = w.boss!;
    expect(b.enter).toBe(false);
    w.useBomb();
    expect(b.hp).toBeCloseTo(b.maxHp * (1 - BOMB_BOSS_FRAC), 3);
  });
  it('复活：墙回 60%，清掉靠墙的鬼，短暂无敌', () => {
    const w = arena({}, { xpK: 0 });
    expect(w.revive()).toBe(false);
    w.jam = 1e9;
    const a = put(w, 'lamboo', 200, WALL_Y - 40, 1e6);
    const b = put(w, 'lamboo', 400, WALL_Y - 150, 1e6);
    const far = put(w, 'thooki', 500, 250, 1e6);
    far.hy = 250;
    w.wall = 5;
    run(w, 5);
    expect(w.state).toBe('lost');
    const score = w.score;
    expect(w.revive()).toBe(true);
    expect(w.state).toBe('play');
    expect(w.wall).toBe(WALL_HP * REVIVE_WALL);
    expect(w.invuln).toBe(INVULN_REVIVE);
    expect(a.dead && b.dead).toBe(true);
    expect(far.dead).toBe(false);
    expect(w.spits.every((s) => s.dead)).toBe(true);
    expect(w.revives).toBe(1);
    expect(w.score).toBeGreaterThan(score);
    const evs = run(w, 1);
    expect(of(evs, 'revive')[0]).toEqual({ t: 'revive', cleared: 2 });
    // 无敌期间墙不掉血
    put(w, 'lamboo', 200, WALL_Y - 40, 1e6);
    run(w, 1.5);
    expect(w.wall).toBe(WALL_HP * REVIVE_WALL);
    run(w, 3);
    expect(w.wall).toBeLessThan(WALL_HP * REVIVE_WALL);
  });
});

describe('工坊（Karkhana）', () => {
  it('买升级：价格按 td 曲线，封顶的线不能再买', () => {
    const s = newBhootSave();
    expect(s.levels).toEqual([0, 0, 0, 0]);
    expect(buyLine(s, 'tope')).toBe(false);
    s.gold = upCost(0) + upCost(1);
    expect(lineCost(s, 'tope')).toBe(upCost(0));
    expect(buyLine(s, 'tope')).toBe(true);
    expect(buyLine(s, 'tope')).toBe(true);
    expect(s.gold).toBe(0);
    expect(lineLevel(s, 'tope')).toBe(2);
    s.levels[1] = 30;
    s.gold = 1e12;
    expect(lineCost(s, 'tez')).toBe(Infinity);
    expect(buyLine(s, 'tez')).toBe(false);
    expect(LINES.map((l) => l.id)).toEqual(['tope', 'tez', 'deewar', 'taleem']);
  });
  it('loadoutOf：四条线的效果', () => {
    const s = newBhootSave();
    expect(loadoutOf(s)).toEqual({ dmg: 1, rate: 1, wall: 1, xp: 1, startPicks: 0 });
    s.levels = [10, 10, 5, 25];
    const l = loadoutOf(s);
    expect(l.dmg).toBeCloseTo(1.1 ** 10, 6);
    expect(l.rate).toBeCloseTo(1.15, 6);
    expect(l.wall).toBeCloseTo(1.1 ** 5, 6);
    expect(l.xp).toBeCloseTo(1.5, 6);
    expect(l.startPicks).toBe(2);
    s.levels[3] = 5;
    expect(loadoutOf(s).startPicks).toBe(1);
  });
  it('结算：首通全额、重打 30%、失败按进度 15%', () => {
    const s = newBhootSave();
    expect(settle(s, 1, true, 3, 1)).toBe(stageGold(1));
    expect(s.cleared).toBe(1);
    expect(s.stars[0]).toBe(3);
    expect(settle(s, 1, true, 2, 1)).toBe(Math.round(stageGold(1) * 0.3));
    expect(s.stars[0]).toBe(3);
    expect(settle(s, 2, false, 0, 0.5)).toBe(Math.round(stageGold(2) * 0.15 * 0.5));
    expect(s.cleared).toBe(1);
    expect(s.gold).toBe(stageGold(1) + Math.round(stageGold(1) * 0.3) + 4);
  });
  it('autoBuy 把钱花在最便宜的线上；标准等级随关卡涨', () => {
    const s = newBhootSave();
    s.gold = 1000;
    const n = autoBuy(s);
    expect(n).toBeGreaterThan(8);
    expect(Math.max(...s.levels) - Math.min(...s.levels)).toBeLessThanOrEqual(1);
    expect(s.gold).toBeLessThan(lineCost(s, 'tope'));
    expect(parLevels(1)).toEqual([0, 0, 0, 0]);
    let prev = 0;
    for (const k of [1, 20, 100, 400, 999]) {
      const sum = parLevels(k).reduce((a, b) => a + b, 0);
      expect(sum).toBeGreaterThanOrEqual(prev);
      prev = sum;
      for (let i = 0; i < 4; i++) expect(parLevels(k)[i]).toBeLessThanOrEqual(LINES[i]!.max);
    }
    expect(parLevels(999)[1]).toBe(30);
    expect(parLoadout(999).dmg).toBeGreaterThan(1e6);
  });
  it('fixSave 能补齐坏存档', () => {
    expect(fixSave(null)).toEqual(newBhootSave());
    const s = fixSave({ gold: -5, levels: [3, 999, 2.7], cleared: 12 } as never);
    expect(s).toEqual({ gold: 0, levels: [3, 30, 2, 0], cleared: 12, stars: [], bestWave: 0 });
  });
});

describe('bot、无尽、分数上限', () => {
  it('不升级工坊的 bot 能过前几关；标准工坊能过中后期的关', () => {
    for (const n of [1, 2, 3, 6]) expect(botPlay(n, 1).won).toBe(true);
    const tries = (n: number) => {
      for (let a = 1; a <= 6; a++) if (botPlay(n, a, {}, parLoadout(n)).won) return a;
      return 99;
    };
    expect(tries(44)).toBeLessThanOrEqual(6);
    expect(tries(303)).toBeLessThanOrEqual(6);
  });
  it('每关能升 4–8 级左右', () => {
    const a = botPlay(1, 1);
    expect(a.world.level).toBe(4);
    const b = botPlay(33, 1, {}, { ...parLoadout(33), xp: 1 });
    if (b.won) expect(b.world.level).toBe(8);
  });
  it('战役分数不超过上限，也不超过“全清 + Boss + 过关奖励”', () => {
    for (const n of [1, 5, 10, 23, 60, 150, 999]) {
      const s = makeStage(n);
      const r = botPlay(n, 1, {}, parLoadout(n));
      const w = r.world;
      expect(w.finalScore()).toBeLessThanOrEqual(scoreCap(r.secs));
      if (!s.boss) expect(w.score).toBeLessThanOrEqual(waveScore(s) + 30);
    }
    // 秒杀一切的作弊火力也超不过上限
    for (const n of [1, 10, 60, 999]) {
      const w = new World(makeStage(n), { loadout: { dmg: 1e12, rate: 4 } });
      const bot = new Bot(1);
      while (w.state === 'play' || w.state === 'pick') {
        if (w.state === 'pick') bot.pick(w);
        else w.step(bot.think(w));
      }
      expect(w.state).toBe('won');
      expect(w.finalScore()).toBeLessThanOrEqual(scoreCap(w.time));
      expect(w.finalScore()).toBeGreaterThan(waveScore(makeStage(n)) * 0.9);
    }
  });
  it('无尽模式：一段接一段，越来越难，最后守不住；分数在上限内', () => {
    expect(ENDLESS_FROM).toBe(10);
    const gen = makeEndless(1);
    expect(gen(3).hpScale).toBeGreaterThan(gen(2).hpScale);
    expect(gen(0).boss!.mini).toBe(true);
    expect(gen(1).boss!.mini).toBe(false);
    const r = botEndless(3);
    const w = r.world;
    expect(w.isEndless).toBe(true);
    expect(w.state).toBe('lost');
    expect(w.segment).toBeGreaterThanOrEqual(1);
    expect(w.score).toBeGreaterThan(1500);
    expect(w.finalScore()).toBe(w.score);
    expect(w.score).toBeLessThanOrEqual(scoreCap(r.secs));
    expect(w.score / r.secs).toBeGreaterThan(5);
    // 作弊火力：分数 / 秒也在上限内
    const c = new World(null, { endless: makeEndless(2), loadout: { dmg: 1e15, rate: 4 } });
    const bot = new Bot(1);
    const evs: Ev[] = [];
    while (c.time < 600 && c.state !== 'lost') {
      if (c.state === 'pick') bot.pick(c);
      else evs.push(...c.step(bot.think(c)));
    }
    expect(of(evs, 'segment').length).toBeGreaterThan(2);
    expect(c.score).toBeLessThanOrEqual(scoreCap(c.time));
  });
});
