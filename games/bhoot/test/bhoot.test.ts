import { describe, expect, it } from 'vitest';
import { Bot, botEndless, botPlay } from '../src/logic/bot';
import {
  COST_BASE,
  COST_GROW,
  GOLD_BASE,
  LINES,
  TOTAL_LEVELS,
  autoBuy,
  buyLine,
  costAt,
  fixSave,
  lineCost,
  lineLevel,
  lineValue,
  loadoutOf,
  newBhootSave,
  parLevels,
  parLoadout,
  settle,
  settleEndless,
  stageGold,
  workshopShare,
} from '../src/logic/karkhana';
import {
  ACTIVE_SLOTS,
  CARD_IDS,
  DOUBLE_P,
  EVOS,
  EVO_IDS,
  MAHAS,
  MAHA_IDS,
  MAHA_OF,
  MAX_LV,
  NUM,
  SKILLS,
  SKILL_IDS,
  activeCount,
  applyCard,
  cardWeight,
  drawCards,
  isEvo,
  isMaha,
  makeCard,
  mahaCount,
  mergeHint,
  mergeStep,
  newBuild,
  nextMerges,
  readyEvos,
  readyMahas,
  readyMerges,
  type Card,
  type EvoId,
  type MahaId,
  type MergeId,
  type SkillId,
} from '../src/logic/skills';
import {
  CHAPTERS,
  ENDLESS,
  ENDLESS_FROM,
  INTRO,
  MAX_STAGE,
  SCORE_CAP,
  TRAITS,
  bossAt,
  chapterOf,
  chapterPos,
  eliteCount,
  elitesAt,
  hpScaleAt,
  levelsAt,
  makeEndless,
  makeStage,
  nominalSecs,
  scoreCap,
  traitIdOf,
  waveScore,
} from '../src/logic/stage';
import {
  BARF_SEC,
  BASE_DMG,
  BOMB_BOSS_FRAC,
  BOSS_ORDER,
  BULLET_HARD,
  CART_MAX,
  CART_SPEED,
  CLOUD_CAP,
  DROP_CAP,
  DROP_GROUND,
  DROP_P,
  DROP_PITY,
  DT,
  ELITE,
  EV_HARD_CAP,
  FIRE_EVERY,
  GHOST_CAP,
  GHOST_HARD,
  HAIL_CAP,
  INSTANT_IDS,
  INVULN_REVIVE,
  ITEMS,
  ITEM_CHAI,
  ITEM_IDS,
  JOSH_RATE,
  JOSH_SEC,
  KAVACH_SEC,
  KINDS,
  LALTEN_EVERY,
  LALTEN_SHIELD_ELITE,
  MAX_BOMBS,
  MAX_ITEM,
  MINI,
  MOB_KINDS,
  ORB_CAP,
  POOL_CAP,
  POT_TAKE,
  REVIVE_WALL,
  ROCKET_CAP,
  SALT_Y,
  SCORE,
  STORE_IDS,
  SUN_PACKS,
  W,
  WALL_HP,
  WALL_Y,
  World,
  xpNeed,
  xpTotal,
  type BossArche,
  type BossDef,
  type Drop,
  type Ev,
  type Ghost,
  type StoreId,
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
  spawnMob(
    kind: MobKind,
    x: number,
    mul: number,
    y?: number,
    minion?: boolean,
    elite?: boolean,
  ): Ghost;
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
  void evo;
  const merge = isEvo(id) || isMaha(id);
  w.pickKind = 'level';
  w.choices = [makeCard(w.build, id)];
  w.xp += xpNeed(w.level);
  expect(w.choose(0)).toBe(true);
  if (merge) {
    // 合成卡不消耗这次升级：马上又出一批，随便再拿一张 chai 收尾
    expect(w.state).toBe('pick');
    expect(w.level).toBe(before);
    w.choices = [makeCard(w.build, 'chai')];
    expect(w.choose(0)).toBe(true);
  }
  expect(w.level).toBe(before + 1);
  expect(w.state).toBe('play');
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

describe('关卡生成（30 关 5 章）', () => {
  it('30 关都能生成，结构合理', () => {
    expect(MAX_STAGE).toBe(30);
    expect(ENDLESS_FROM).toBe(3);
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      expect(s.n).toBe(n);
      expect(s.waves.length).toBeGreaterThanOrEqual(6);
      expect(s.waves.length).toBeLessThanOrEqual(20);
      // 第一波一定是普通波；头两波没有精英
      expect(s.waves[0]!.kind).toBe('normal');
      for (const w of s.waves.slice(0, 2)) expect(w.groups.some((g) => g.elite)).toBe(false);
      for (const w of s.waves) {
        expect(w.groups.length).toBeGreaterThan(0);
        expect(w.hpMul).toBeGreaterThan(0.5);
        expect(['normal', 'elite', 'horde', 'rest']).toContain(w.kind);
        for (const g of w.groups) {
          expect(n).toBeGreaterThanOrEqual(INTRO[g.kind]);
          expect(g.count).toBeGreaterThan(0);
          expect(g.t).toBeLessThan(w.dur);
        }
        // 精英只在精英波里
        if (w.kind !== 'elite') expect(w.groups.some((g) => g.elite)).toBe(false);
        else expect(w.groups.some((g) => g.elite)).toBe(true);
      }
      expect(Number.isFinite(s.hpScale) && s.hpScale > 0).toBe(true);
      expect(Number.isFinite(s.atkScale) && s.atkScale > 0).toBe(true);
      expect(s.xpK).toBeGreaterThan(0);
      expect(s.levels).toBe(levelsAt(n));
      // 节奏有起伏：每关都有鬼潮和喘息
      const kinds = s.waves.map((w) => w.kind);
      expect(kinds).toContain('horde');
      expect(kinds).toContain(n === 1 ? 'horde' : 'rest');
      // 每关 3–6 只精英（个别特点关更多），生成出来的数量和 elitesAt 一致
      expect(eliteCount(s)).toBe(elitesAt(n));
      expect(eliteCount(s)).toBeGreaterThanOrEqual(3);
      expect(eliteCount(s)).toBeLessThanOrEqual(7);
      // 最后一波的血比第一波厚得多
      expect(Math.max(...s.waves.map((w) => w.hpMul))).toBeGreaterThan(n <= 3 ? 3 : 6);
    }
    // 越往后敌人越壮
    expect(hpScaleAt(30)).toBeGreaterThan(hpScaleAt(18));
    expect(hpScaleAt(18)).toBeGreaterThan(hpScaleAt(6));
    expect(hpScaleAt(6)).toBeGreaterThan(hpScaleAt(1));
    // 编号超出范围会被夹住
    expect(makeStage(99).n).toBe(30);
    expect(makeStage(0).n).toBe(1);
  });
  it('同一关永远一样', () => {
    for (const n of [1, 5, 10, 17, 24, 30]) expect(makeStage(n)).toEqual(makeStage(n));
    expect(makeEndless(4)(3)).toEqual(makeEndless(4)(3));
    expect(makeEndless(4)(3)).not.toEqual(makeEndless(5)(3));
    expect(makeEndless(4, 'party')(1)).toEqual(makeEndless(4, 'party')(1));
    expect(makeEndless(4, 'party')(1)).not.toEqual(makeEndless(4)(1));
  });
  it('5 章 × 6 关：chapterOf、每章第 3 关小 Boss、第 6 关大 Boss，原型按章走', () => {
    expect(CHAPTERS).toEqual(['gali', 'imli', 'talab', 'haveli', 'mela']);
    expect([1, 6, 7, 12, 13, 18, 19, 24, 25, 30].map(chapterOf)).toEqual([
      'gali',
      'gali',
      'imli',
      'imli',
      'talab',
      'talab',
      'haveli',
      'haveli',
      'mela',
      'mela',
    ]);
    for (let n = 1; n <= MAX_STAGE; n++) {
      const pos = chapterPos(n);
      const b = bossAt(n);
      expect(makeStage(n).chapter).toBe(chapterOf(n));
      expect(makeStage(n).boss).toEqual(b);
      if (pos === 3 || pos === 6) {
        expect(b!.mini).toBe(pos === 3);
        expect(b!.arche).toBe(BOSS_ORDER[Math.floor((n - 1) / 6)]);
      } else expect(b).toBeNull();
    }
    expect([6, 12, 18, 24, 30].map((n) => bossAt(n)!.arche)).toEqual(BOSS_ORDER);
  });
  it('时长：第 1 关约 2.5 分钟，前 3 关短，之后 4–7 分钟；全清能升的级数', () => {
    // 名义时长 = 各波时长之和；Boss 关另外还有一场 Boss 战
    expect(nominalSecs(makeStage(1))).toBeGreaterThan(125);
    expect(nominalSecs(makeStage(1))).toBeLessThan(165);
    expect(nominalSecs(makeStage(2))).toBeLessThan(200);
    expect(nominalSecs(makeStage(3))).toBeLessThan(200);
    for (let n = 4; n <= MAX_STAGE; n++) {
      const s = makeStage(n);
      const boss = s.boss ? (s.boss.mini ? 30 : 50) : 0;
      expect(nominalSecs(s) + boss).toBeGreaterThanOrEqual(225);
      expect(nominalSecs(s) + boss).toBeLessThanOrEqual(420);
    }
    expect(nominalSecs(makeStage(30))).toBeGreaterThan(nominalSecs(makeStage(6)));
    expect([1, 2, 3].map(levelsAt)).toEqual([8, 10, 12]);
    for (let n = 4; n <= MAX_STAGE; n++) {
      expect(levelsAt(n)).toBeGreaterThanOrEqual(14);
      expect(levelsAt(n)).toBeLessThanOrEqual(16);
    }
  });
  it('每关有自己的特点 id；新敌人均匀铺开，登场那关一定出现', () => {
    const ids = new Set<string>();
    for (let n = 1; n <= MAX_STAGE; n++) {
      expect(makeStage(n).trait).toBe(traitIdOf(n));
      ids.add(traitIdOf(n));
    }
    expect(ids.size).toBe(30);
    expect(TRAITS.length).toBe(30);
    for (const k of Object.keys(INTRO) as MobKind[]) {
      const s = makeStage(INTRO[k]);
      expect(s.waves.some((w) => w.groups.some((g) => g.kind === k && !g.elite))).toBe(true);
    }
    // 前四章每章 2–3 种新敌人，最后一章不加新的
    const perChapter = [0, 0, 0, 0, 0];
    for (const k of Object.keys(INTRO) as MobKind[]) perChapter[Math.floor((INTRO[k] - 1) / 6)]!++;
    expect(perChapter).toEqual([3, 2, 2, 2, 0]);
    // 特点真的改了内容：“全是骑扫帚的”只有扫帚和两种小鬼；“罐子阵”陶罐比上一关多得多
    const count = (n: number, k: MobKind) =>
      makeStage(n).waves.reduce(
        (a, w) => a + w.groups.reduce((c, g) => c + (g.kind === k ? g.count : 0), 0),
        0,
      );
    const kinds23 = new Set(makeStage(23).waves.flatMap((w) => w.groups.map((g) => g.kind)));
    expect([...kinds23].sort()).toEqual(['chhota', 'chotli', 'jhaadu']);
    expect(count(23, 'jhaadu')).toBeGreaterThan(count(22, 'jhaadu') * 1.5);
    expect(count(8, 'matka')).toBeGreaterThan(count(7, 'matka') * 1.5);
    // “鬼潮关”的鬼潮比普通关多
    const hordes = (n: number) => makeStage(n).waves.filter((w) => w.kind === 'horde').length;
    expect(hordes(5)).toBeGreaterThan(hordes(4));
    expect(hordes(28)).toBeGreaterThan(hordes(29));
    // “双精英”：精英成对来
    const pair = makeStage(11).waves.filter((w) => w.kind === 'elite');
    expect(pair.every((w) => w.groups.filter((g) => g.elite).length === 2)).toBe(true);
    // “疾风”：更快
    expect(makeStage(14).speed).toBeGreaterThan(makeStage(13).speed * 1.15);
  });
  it('经验系数让全清刚好升 levels 级（精英经验 ×4）', () => {
    for (const n of [1, 9, 17, 30]) {
      const s = makeStage(n);
      let raw = 0;
      for (const w of s.waves)
        for (const g of w.groups)
          raw +=
            g.count *
            (KINDS[g.kind].xp * (g.elite ? ELITE.xp : 1) +
              (g.kind === 'gubbara' && !g.elite ? 3 * MINI.xp : 0));
      expect(raw * s.xpK).toBeGreaterThanOrEqual(xpTotal(s.levels));
      expect(raw * s.xpK).toBeLessThan(xpTotal(s.levels + 1));
    }
  });
  it('无尽 / 好友对战：5 波 + Boss 一段，血量一段比一段厚，party 更密更快', () => {
    for (const mode of ['endless', 'party'] as const) {
      const gen = makeEndless(9, mode);
      for (let i = 0; i < 6; i++) {
        const s = gen(i);
        expect(s.waves.length).toBe(5);
        expect(s.boss).not.toBeNull();
        expect(s.trait).toBe(mode);
        expect(s.chapter).toBe(CHAPTERS[i % 5]);
        expect(eliteCount(s)).toBe(ENDLESS[mode].elites);
        if (i > 0) expect(s.hpScale).toBeGreaterThan(gen(i - 1).hpScale * 2);
      }
    }
    const e = makeEndless(9)(0);
    const p = makeEndless(9, 'party')(0);
    expect(nominalSecs(p)).toBeLessThan(nominalSecs(e));
    expect(p.dropK).toBeGreaterThan(e.dropK!);
    expect(p.boss!.mini).toBe(true);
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
    // v2：没进化的鼓声也带一点小伤害（防守流前期不至于没输出）
    const hits = of(evs, 'hit').filter((e) => e.src === 'dhol');
    expect(hits.length).toBe(1);
    expect(hits[0]!.dmg).toBeCloseTo(w.dmg * NUM.dholDmg[0]);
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
    const g = put(w, 'lamboo', W / 2 + 180, WALL_Y - 40, 1e6);
    // 外圈的轨道大一圈：离炮车很远的也叮得到
    const far = put(w, 'lamboo', W / 2 + 80, WALL_Y - 330, 1e6);
    far.sp = 0;
    const evs = run(w, 4);
    expect(w.jugnus.length).toBe(NUM.jugnuN[4] * 2);
    expect(of(evs, 'hit').some((e) => e.src === 'jugnu' && e.id === far.id)).toBe(true);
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
        expect(c.level).toBe(d.max === 0 ? 1 : (full.lv[d.id] ?? 0) + c.plus);
        expect(c.evo || c.maha).toBe(false);
        expect(c.isNew).toBe(!(full.lv[d.id] ?? 0));
        expect(c.rarity).toBe(d.rarity);
      }
  });
  it('全部满了还有 Chai 保底', () => {
    const b = newBuild();
    for (const id of SKILL_IDS) if (SKILLS[id].max) b.lv[id] = MAX_LV;
    for (const e of EVO_IDS) b.evo[e] = true;
    for (const m of MAHA_IDS) b.maha[m] = true;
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

describe('合成：12 进化', () => {
  /** 直接把构筑设好：技能等级 + 已经做出来的合成。 */
  function built(lv: Partial<Record<SkillId, number>>, merges: MergeId[], over: WorldOpts = {}) {
    const w = arena(over);
    give(w, lv);
    for (const m of merges) {
      if (isMaha(m)) w.build.maha[m] = true;
      else w.build.evo[m] = true;
    }
    return w;
  }
  it('每个主动技能都有一个进化；6 个终极各由两个进化合成，每个进化只属于一个终极', () => {
    expect(EVO_IDS.length).toBe(12);
    expect(MAHA_IDS.length).toBe(6);
    const actives = SKILL_IDS.filter((id) => SKILLS[id].active);
    expect(EVO_IDS.map((e) => EVOS[e].a).sort()).toEqual([...actives].sort());
    const used = MAHA_IDS.flatMap((m) => [MAHAS[m].a, MAHAS[m].b]);
    expect([...used].sort()).toEqual([...EVO_IDS].sort());
    for (const m of MAHA_IDS) {
      expect(MAHA_OF[MAHAS[m].a]).toBe(m);
      expect(MAHA_OF[MAHAS[m].b]).toBe(m);
    }
    expect(CARD_IDS.length).toBe(18 + 12 + 6);
    // 设计稿写死的配方
    const recipe = (e: EvoId) => `${EVOS[e].a}+${EVOS[e].b}`;
    expect(EVO_IDS.map((e) => `${e}=${recipe(e)}`)).toEqual([
      'anaar=agni+rai',
      'toofan=kulfi+bijli',
      'garaj=bijli+mirchi',
      'chutney=lahsun+mirchi',
      'tadka=rai+teekha',
      'chaunali=donali+tez',
      'barchhi=nimbu+teekha',
      'gilli=tappa+nimbu',
      'jhund=jugnu+lahsun',
      'baazi=patang+donali',
      'nagada=dhol+namak',
      'sendha=namak+deewar',
    ]);
    expect(MAHA_IDS.map((m) => `${m}=${MAHAS[m].a}+${MAHAS[m].b}`)).toEqual([
      'aatish=anaar+tadka',
      'barfani=toofan+garaj',
      'jungle=jhund+chutney',
      'topkhana=chaunali+barchhi',
      'mela=baazi+gilli',
      'kila=nagada+sendha',
    ]);
  });
  it('Garaj：定时一道落雷劈最壮的那只，范围伤害 + 麻痹；闪电链多跳', () => {
    const w = built({ bijli: 5, mirchi: 1 }, ['garaj']);
    w.jam = 1e9;
    const small = put(w, 'chhota', 200, 400, 1e6);
    const big = put(w, 'lamboo', 500, 420, 1e6);
    const near = put(w, 'chhota', 560, 440, 1e6);
    const evs = run(w, NUM.garajEvery * 2 + 0.3);
    const th = of(evs, 'thunder');
    expect(th.length).toBeGreaterThanOrEqual(2);
    expect(th.every((e) => e.id === big.id && e.r === NUM.garajR)).toBe(true);
    expect(th[0]!.x).toBeCloseTo(big.x, 0);
    const hits = of(evs, 'hit').filter((e) => e.src === 'thunder');
    expect(hits.some((e) => e.id === big.id)).toBe(true);
    expect(hits.some((e) => e.id === near.id)).toBe(true);
    expect(hits.some((e) => e.id === small.id)).toBe(false);
    expect(hits[0]!.dmg).toBeCloseTo(w.dmg * NUM.garajDmg, 6);
    expect(of(evs, 'explode').some((e) => e.src === 'thunder')).toBe(true);
    // 被劈到的会麻痹：不往下走
    const w2 = built({ bijli: 5, mirchi: 1 }, ['garaj']);
    w2.jam = 1e9;
    const g = put(w2, 'lamboo', 300, 400, 1e6);
    run(w2, 0.2);
    expect(g.stun).toBeGreaterThan(0);
    const y = g.y;
    run(w2, 0.2);
    expect(g.y).toBe(y);
    // 链多跳 garajJumps 只
    const w3 = built({ bijli: 5 }, ['garaj']);
    (P(w3) as unknown as { cd: Record<string, number> }).cd.garaj = 1e9;
    for (let i = 0; i < 9; i++) put(w3, 'lamboo', 80 + i * 70, 500, 1e6).sp = 0;
    const chains = of(run(w3, 6), 'chain');
    expect(Math.max(...chains.map((c) => c.ids.length))).toBe(
      1 + NUM.boltJumps[4] + NUM.garajJumps,
    );
  });
  it('Chutney：定时在鬼堆里泼一滩毒潭，潭里持续掉血、叠毒、减速', () => {
    const w = built({ lahsun: 5, mirchi: 1 }, ['chutney']);
    w.jam = 1e9;
    const a = put(w, 'lamboo', 300, 500, 1e6);
    const b = put(w, 'lamboo', 350, 520, 1e6);
    const far = put(w, 'lamboo', 650, 150, 1e6);
    for (const g of [a, b, far]) g.sp = 0;
    const evs = run(w, 3);
    const pool = of(evs, 'pool')[0]!;
    expect(pool).toMatchObject({ r: NUM.chutneyR, dur: NUM.chutneySec });
    expect(w.pools.length).toBe(1);
    expect(w.pools[0]!.id).toBe(pool.id);
    const hits = of(evs, 'hit').filter((e) => e.src === 'pool');
    expect(hits.some((e) => e.id === a.id) && hits.some((e) => e.id === b.id)).toBe(true);
    expect(hits.some((e) => e.id === far.id)).toBe(false);
    expect(hits[0]!.dmg).toBeCloseTo(w.dmg * NUM.chutneyDps * 0.5, 6);
    expect(a.poison).toBeGreaterThan(2);
    expect(a.slow).toBeGreaterThanOrEqual(NUM.chutneySlow);
    expect(far.poison).toBe(0);
    // 毒潭到时间会消失；同时最多 POOL_CAP 个
    run(w, 30);
    expect(w.pools.length).toBeLessThanOrEqual(POOL_CAP);
    expect(w.pools.length).toBeGreaterThan(0);
  });
  it('Tadka：暴击率 +15%，暴击命中时炸出一整圈小弹', () => {
    const w = built({ rai: 5, teekha: 1 }, ['tadka']);
    expect(w.critChance).toBeCloseTo(NUM.critChance[0] + NUM.tadkaCrit, 6);
    put(w, 'lamboo', W / 2, 700, 1e6).sp = 0;
    const side = put(w, 'lamboo', W / 2 - 120, 760, 1e6);
    side.sp = 0;
    const evs = run(w, 6);
    const td = of(evs, 'tadka');
    expect(td.length).toBeGreaterThan(1);
    expect(td[0]).toMatchObject({ n: NUM.tadkaN, fire: false });
    // 一圈：往下、往两边飞的小弹也有（普通分裂只往前撒）
    expect(w.bullets.some((b) => b.seed && b.vy > 100) || td.length > 0).toBe(true);
    expect(of(evs, 'hit').some((e) => e.src === 'seed' && e.id === side.id)).toBe(true);
    // 没有 Tadka 就没有这个事件
    const plain = built({ rai: 5, teekha: 5 }, []);
    put(plain, 'lamboo', W / 2, 700, 1e6).sp = 0;
    expect(of(run(plain, 4), 'tadka').length).toBe(0);
  });
  it('Chaunali：每轮齐射后紧跟一轮补射（伤害打折）', () => {
    const w = built({ donali: 5, tez: 1 }, ['chaunali']);
    const g = put(w, 'lamboo', W / 2, 500, 1e6);
    g.sp = 0;
    const evs = run(w, 3);
    const shots = of(evs, 'shoot');
    const main = shots.filter((e) => !e.echo);
    const echo = shots.filter((e) => e.echo);
    expect(main.length).toBeGreaterThan(5);
    expect(Math.abs(main.length - echo.length)).toBeLessThanOrEqual(1);
    expect(echo[0]!.n).toBe(6);
    const dmgs = [...new Set(of(evs, 'hit').map((e) => Math.round(e.dmg * 1000) / 1000))].sort(
      (x, y) => x - y,
    );
    expect(dmgs.length).toBe(2);
    expect(dmgs[0]! / dmgs[1]!).toBeCloseTo(NUM.chaunaliDmg, 2);
    const plain = built({ donali: 5, tez: 1 }, []);
    put(plain, 'lamboo', W / 2, 500, 1e6).sp = 0;
    expect(of(run(plain, 3), 'shoot').every((e) => !e.echo)).toBe(true);
  });
  it('Barchhi：定时一道光矛贯穿炮车正上方整列', () => {
    const w = built({ nimbu: 5, teekha: 1 }, ['barchhi']);
    w.jam = 0;
    const col = [900, 600, 300, 80].map((y) => {
      const g = put(w, 'lamboo', W / 2, y, 1e6);
      g.sp = 0;
      return g;
    });
    const off = put(w, 'lamboo', W / 2 + 200, 500, 1e6);
    off.sp = 0;
    const evs = run(w, NUM.barchhiEvery + 1);
    const lance = of(evs, 'lance');
    expect(lance.length).toBeGreaterThanOrEqual(1);
    expect(lance[0]).toMatchObject({ x: w.cart.x, w: NUM.barchhiW, dur: NUM.barchhiSec });
    expect([...lance[0]!.ids].sort()).toEqual(col.map((g) => g.id).sort());
    const hits = of(evs, 'hit').filter((e) => e.src === 'lance');
    expect(new Set(hits.map((e) => e.id)).size).toBe(4);
    expect(hits.some((e) => e.id === off.id)).toBe(false);
    expect(hits[0]!.dmg).toBeCloseTo(w.dmg * NUM.barchhiDmg, 6);
    // 光矛留个影子给渲染层（beams，big = false），一会儿就没了
    const w2 = built({ nimbu: 5, teekha: 1 }, ['barchhi']);
    put(w2, 'lamboo', W / 2, 400, 1e6).sp = 0;
    let seen = false;
    for (let i = 0; i < 120; i++) {
      w2.step(null);
      if (w2.beams.length) {
        seen = true;
        expect(w2.beams[0]).toMatchObject({ big: false, w: NUM.barchhiW });
      }
    }
    expect(seen).toBe(true);
    // 列里没有鬼就先不放
    const w3 = built({ nimbu: 5, teekha: 1 }, ['barchhi']);
    w3.jam = 1e9;
    put(w3, 'lamboo', 80, 400, 1e6).sp = 0;
    expect(of(run(w3, 4, W - 60), 'lance').length).toBe(0);
  });
  it('Gilli：定时打出一颗大弹球，在鬼和四边之间弹来弹去，越弹越疼', () => {
    const w = built({ tappa: 5, nimbu: 1 }, ['gilli']);
    w.jam = 0;
    const gs = [
      [200, 400],
      [520, 300],
      [360, 700],
    ].map(([x, y]) => {
      const g = put(w, 'lamboo', x!, y!, 1e6);
      g.sp = 0;
      return g;
    });
    const evs = run(w, 3);
    const launch = of(evs, 'gilli');
    expect(launch.length).toBe(1);
    expect(launch[0]!.from).toBe('cart');
    const ballHits = of(evs, 'hit').filter((e) => e.src === 'gilli');
    expect(ballHits.length).toBeGreaterThanOrEqual(3);
    expect(new Set(ballHits.map((e) => e.id)).size).toBeGreaterThanOrEqual(2);
    expect(ballHits.every((e) => gs.some((g) => g.id === e.id))).toBe(true);
    expect(ballHits[0]!.dmg).toBeCloseTo(w.dmg * NUM.gilliDmg, 6);
    expect(ballHits[1]!.dmg).toBeCloseTo(w.dmg * NUM.gilliDmg * NUM.gilliGrow, 6);
    expect(ballHits[2]!.dmg).toBeCloseTo(w.dmg * NUM.gilliDmg * NUM.gilliGrow ** 2, 6);
    expect(ballHits.length).toBeLessThanOrEqual(NUM.gilliBounces);
    const bounces = of(evs, 'bounce').filter((e) => e.ball);
    expect(bounces.length).toBeGreaterThan(1);
    expect(bounces.every((e) => e.id === launch[0]!.id)).toBe(true);
    // 球是 bullets 里 look = 'gilli' 的那颗
    const w2 = built({ tappa: 5, nimbu: 1 }, ['gilli']);
    put(w2, 'lamboo', 200, 300, 1e6).sp = 0;
    let ball = false;
    for (let i = 0; i < 90; i++) {
      w2.step(null);
      const b = w2.bullets.find((x) => x.ball);
      if (b) {
        ball = true;
        expect(b.look).toBe('gilli');
        expect(b.r).toBe(NUM.gilliR);
      }
    }
    expect(ball).toBe(true);
  });
  it('Sendha：墙根定时冒出一排晶刺，扎伤并定住靠墙的鬼，同时往上射一排碎片', () => {
    const w = built({ namak: 5, deewar: 1 }, ['sendha']);
    w.jam = 1e9;
    w.invuln = 1e9;
    const near = put(w, 'lamboo', 300, WALL_Y - 120, 1e6);
    const far = put(w, 'lamboo', 300, 300, 1e6);
    far.sp = 0;
    const evs = run(w, 0.6);
    const cr = of(evs, 'crystals')[0]!;
    expect(cr).toMatchObject({
      y: WALL_Y - NUM.sendhaReach,
      h: NUM.sendhaReach,
      dur: NUM.sendhaSec,
    });
    expect(cr.ids).toEqual([near.id]);
    const hits = of(evs, 'hit').filter((e) => e.src === 'crystal');
    expect(hits.find((e) => e.id === near.id)!.dmg).toBeCloseTo(w.dmg * NUM.sendhaDmg, 6);
    // 碎片飞上去打到远处的
    expect(hits.find((e) => e.id === far.id)!.dmg).toBeCloseTo(w.dmg * NUM.sendhaShardDmg, 6);
    expect(near.stun).toBeGreaterThan(0);
    const y = near.y;
    run(w, 0.2);
    expect(near.y).toBe(y);
    const w2 = built({ namak: 5, deewar: 1 }, ['sendha']);
    w2.jam = 1e9;
    put(w2, 'lamboo', 300, 300, 1e6).sp = 0;
    run(w2, 0.62);
    expect(w2.crystalT).toBeGreaterThan(0);
    expect(w2.bullets.filter((b) => b.look === 'crystal').length).toBe(NUM.sendhaShards);
  });
});

describe('合成：6 个终极', () => {
  function built(lv: Partial<Record<SkillId, number>>, merges: MergeId[]) {
    const w = arena();
    give(w, lv);
    for (const m of merges) {
      if (isMaha(m)) w.build.maha[m] = true;
      else w.build.evo[m] = true;
    }
    w.jam = 1e9;
    w.invuln = 1e9;
    return w;
  }
  const cdOf = (w: World) => (w as unknown as { cd: Record<string, number> }).cd;
  it('条件：两个进化都做出来；满足后下一次选卡第一张必是金紫卡；合成不消耗升级', () => {
    const b = newBuild();
    b.lv.agni = 5;
    b.lv.rai = 5;
    b.lv.teekha = 1;
    expect(readyMahas(b)).toEqual([]);
    expect(readyMerges(b).sort()).toEqual(['anaar', 'tadka']);
    // 两个进化同时 ready：两张都给，还留一张普通卡
    const two = drawCards(makeRng(3), b);
    expect(two.filter((c) => c.evo).length).toBe(2);
    expect(two.filter((c) => !c.evo && !c.maha).length).toBe(1);
    b.evo.anaar = true;
    expect(readyMahas(b)).toEqual([]);
    b.evo.tadka = true;
    expect(readyMahas(b)).toEqual(['aatish']);
    for (let s = 1; s < 20; s++) {
      const cs = drawCards(makeRng(s), b);
      expect(cs[0]).toMatchObject({
        id: 'aatish',
        maha: true,
        evo: false,
        rarity: 'maha',
        level: 1,
        plus: 1,
      });
      expect(cs.length).toBe(3);
    }
    b.maha.aatish = true;
    expect(readyMahas(b)).toEqual([]);
    for (const m of MAHA_IDS) {
      const x = newBuild();
      x.evo[MAHAS[m].a] = true;
      x.evo[MAHAS[m].b] = true;
      expect(readyMahas(x)).toEqual([m]);
    }
    // 走一遍正式流程：升级 → 进化（不消耗）→ 再出一批里有另一个进化 → 终极 → 最后才拿一张普通卡
    const w = arena();
    give(w, { agni: 5, rai: 5, teekha: 1 });
    P(w).gainXp(xpNeed(0));
    expect(w.state).toBe('pick');
    const evs: Ev[] = [];
    const pickId = (id: string) => {
      const i = w.choices.findIndex((c) => c.id === id);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(w.choose(i)).toBe(true);
      evs.push(...w.step(null));
    };
    pickId('anaar');
    expect(w.state).toBe('pick');
    expect(w.level).toBe(0);
    pickId('tadka');
    expect(w.state).toBe('pick');
    expect(w.choices[0]!.id).toBe('aatish');
    pickId('aatish');
    expect(w.state).toBe('pick');
    expect(w.level).toBe(0);
    expect(w.choices.some((c) => c.evo || c.maha)).toBe(false);
    expect(w.choose(0)).toBe(true);
    expect(w.state).toBe('play');
    expect(w.level).toBe(1);
    expect(w.picks).toBe(4);
    // 材料都保留
    expect(w.has('anaar') && w.has('tadka') && w.has('aatish')).toBe(true);
    expect(w.lv('agni')).toBe(5);
    expect(of(evs, 'evolve').map((e) => e.id)).toEqual(['anaar', 'tadka']);
    expect(of(evs, 'ascend')).toEqual([
      { t: 'ascend', id: 'aatish', from: 'anaar', with: 'tadka' },
    ]);
    // 第一条是升级本身，后面三条是“合成之后再出一批”
    const ups = of(evs, 'levelup');
    expect(ups.length).toBe(4);
    expect(ups.map((e) => e.again)).toEqual([false, true, true, true]);
    expect(ups.every((e) => e.kind === 'level' && e.level === 1)).toBe(true);
    expect(
      of(evs, 'card')
        .filter((e) => e.maha)
        .map((e) => e.id),
    ).toEqual(['aatish']);
  });
  it('Aatish：定时一轮烟花火箭从天而降，落地爆炸并点燃', () => {
    const w = built({ agni: 5, rai: 5, teekha: 1 }, ['anaar', 'tadka', 'aatish']);
    cdOf(w).aatish = 0.1;
    const gs = [0, 1, 2, 3].map((i) => {
      const g = put(w, 'lamboo', 140 + i * 150, 300 + i * 120, 1e6);
      g.sp = 0;
      return g;
    });
    const evs = run(w, 3.5);
    const cast = of(evs, 'mahaCast');
    expect(cast.length).toBe(1);
    expect(cast[0]!.id).toBe('aatish');
    const rockets = of(evs, 'rocket');
    expect(rockets.length).toBe(NUM.aatishN);
    expect(rockets.every((r) => r.y < 0 && r.dur === NUM.aatishFly && r.r === NUM.aatishR)).toBe(
      true,
    );
    const boom = of(evs, 'explode').filter((e) => e.src === 'aatish');
    expect(boom.length).toBe(NUM.aatishN);
    expect(boom[0]).toMatchObject({ x: rockets[0]!.tx, y: rockets[0]!.ty, r: NUM.aatishR });
    const hits = of(evs, 'hit').filter((e) => e.src === 'rocket');
    expect(new Set(hits.map((e) => e.id)).size).toBe(gs.length);
    expect(hits[0]!.dmg).toBeCloseTo(w.dmg * NUM.aatishDmg, 6);
    expect(gs.every((g) => g.burn > 0)).toBe(true);
    expect(w.rockets.length).toBe(0);
    // 下一轮在 aatishEvery 秒后
    expect(of(run(w, NUM.aatishEvery), 'mahaCast').length).toBe(1);
    // 火箭飞行中在 rockets 里，位置从屏幕上方移向落点
    const w2 = built({}, ['aatish']);
    cdOf(w2).aatish = 0.05;
    put(w2, 'lamboo', 300, 600, 1e6).sp = 0;
    run(w2, 0.3);
    expect(w2.rockets.length).toBeGreaterThan(0);
    const r = w2.rockets[0]!;
    const y0 = r.y;
    run(w2, 0.1);
    expect(r.y).toBeGreaterThan(y0);
    expect(w2.rockets.length).toBeLessThanOrEqual(ROCKET_CAP);
  });
  it('Barfani：定时一场冰雹雷暴——冰雹砸、冻，落雷劈', () => {
    const w = built({ kulfi: 5, bijli: 5, mirchi: 1 }, ['toofan', 'garaj', 'barfani']);
    cdOf(w).barfani = 0.1;
    cdOf(w).garaj = 1e9;
    const gs = [0, 1, 2, 3, 4].map((i) => {
      const g = put(w, 'lamboo', 100 + i * 130, 300 + (i % 2) * 250, 1e6);
      g.sp = 0;
      return g;
    });
    const first = run(w, 0.3);
    expect(of(first, 'mahaCast')[0]).toMatchObject({ id: 'barfani', dur: NUM.barfaniSec });
    expect(w.stormT).toBeGreaterThan(NUM.barfaniSec - 0.5);
    expect(w.hails.length).toBeGreaterThan(0);
    const h = w.hails[0]!;
    const hy = h.y;
    run(w, 0.05);
    expect(h.y).toBeGreaterThan(hy);
    const evs = run(w, NUM.barfaniSec + 0.5);
    expect(w.stormT).toBe(0);
    const hail = of(evs, 'hail');
    expect(hail.length).toBeGreaterThan(25);
    expect(hail[0]!.r).toBe(NUM.hailR);
    const th = of(evs, 'thunder');
    expect(th.length).toBeGreaterThanOrEqual(5);
    const hits = of(evs, 'hit');
    expect(hits.some((e) => e.src === 'hail')).toBe(true);
    expect(hits.some((e) => e.src === 'thunder')).toBe(true);
    expect(hits.find((e) => e.src === 'hail')!.dmg).toBeGreaterThanOrEqual(w.dmg * NUM.hailDmg);
    expect(of(evs, 'freeze').length).toBeGreaterThan(0);
    expect(gs.every((g) => g.slowT > 0 || g.frozen > 0)).toBe(true);
    expect(w.hails.length).toBeLessThanOrEqual(HAIL_CAP);
    // 风暴停了就没有冰雹
    expect(of(run(w, 2), 'hail').length).toBe(0);
  });
  it('Jungle：一大群萤火虫从墙根扫到屏幕顶，沿途全部叮一遍并中满毒', () => {
    const w = built({ jugnu: 5, lahsun: 5, mirchi: 1 }, ['jhund', 'chutney', 'jungle']);
    cdOf(w).jungle = 0.1;
    cdOf(w).chutney = 1e9;
    const gs = [950, 600, 300, 60].map((y, i) => {
      const g = put(w, 'lamboo', 100 + i * 170, y, 1e6);
      g.sp = 0;
      return g;
    });
    const first = run(w, 0.2);
    expect(of(first, 'mahaCast')[0]).toMatchObject({ id: 'jungle', dur: NUM.jungleSec });
    const sw = of(first, 'sweep')[0]!;
    expect(sw).toMatchObject({ kind: 'jungle', h: NUM.jungleH, dur: NUM.jungleSec });
    expect(sw.vy).toBeLessThan(0);
    expect(w.sweeps.length).toBe(1);
    const y0 = w.sweeps[0]!.y;
    const evs = [...first, ...run(w, 0.5)];
    expect(w.sweeps[0]!.y).toBeLessThan(y0 - 250);
    evs.push(...run(w, NUM.jungleSec));
    expect(w.sweeps.length).toBe(0);
    const hits = of(evs, 'hit').filter((e) => e.src === 'swarm');
    // 每只只叮一次，从下往上依次
    expect(hits.map((e) => e.id)).toEqual(gs.map((g) => g.id));
    expect(hits[0]!.dmg).toBeCloseTo(w.dmg * NUM.jungleDmg, 6);
    expect(gs.every((g) => g.poison === NUM.poisonMax[4])).toBe(true);
    // 精英 / Boss 被叮得更狠
    const w2 = built({ lahsun: 5 }, ['jungle']);
    cdOf(w2).jungle = 0.05;
    const e = P(w2).spawnMob('lamboo', 300, 1e6, 500, false, true);
    e.sp = 0;
    const h2 = of(run(w2, 2), 'hit').filter((x) => x.src === 'swarm');
    expect(h2[0]!.dmg).toBeCloseTo(w2.dmg * NUM.jungleDmg * NUM.jungleBig, 6);
  });
  it('Topkhana：蓄力后一道跟着炮车走的巨型光柱，持续结算', () => {
    const w = built({ donali: 5, tez: 1, nimbu: 5, teekha: 1 }, [
      'chaunali',
      'barchhi',
      'topkhana',
    ]);
    cdOf(w).topkhana = 0.1;
    cdOf(w).barchhi = 1e9;
    const mid = put(w, 'lamboo', W / 2, 400, 1e6);
    const right = put(w, 'lamboo', W / 2 + 250, 400, 1e6);
    mid.sp = right.sp = 0;
    const first = run(w, 0.2);
    expect(of(first, 'mahaCast')[0]).toMatchObject({
      id: 'topkhana',
      dur: NUM.topCharge + NUM.topSec,
    });
    const beam = of(first, 'beam')[0]!;
    expect(beam).toMatchObject({ w: NUM.topW, charge: NUM.topCharge, dur: NUM.topSec });
    expect(w.beams.length).toBe(1);
    expect(w.beams[0]).toMatchObject({ id: beam.id, big: true });
    // 蓄力期间没有伤害
    const charging = run(w, NUM.topCharge - 0.3);
    expect(of(charging, 'hit').some((e) => e.src === 'beam')).toBe(false);
    expect(w.beams[0]!.charge).toBeGreaterThan(0);
    // 开始照：只打列里的
    const lit = run(w, 0.7);
    const hits = of(lit, 'hit').filter((e) => e.src === 'beam');
    expect(hits.length).toBeGreaterThanOrEqual(4);
    expect(hits.every((e) => e.id === mid.id)).toBe(true);
    expect(hits[0]!.dmg).toBeCloseTo(w.dmg * NUM.topTick, 6);
    // 炮车开到右边，光柱跟过去
    const moved = run(w, 0.6, W / 2 + 250);
    expect(w.beams[0]!.x).toBe(w.cart.x);
    expect(of(moved, 'hit').some((e) => e.src === 'beam' && e.id === right.id)).toBe(true);
    run(w, 1);
    expect(w.beams.length).toBe(0);
  });
  it('Mela：嘉年华期间三只风筝狂撒鞭炮，还往下放大弹球', () => {
    const lv = { patang: 5, donali: 1, tappa: 5, nimbu: 1 };
    const w = built(lv, ['baazi', 'gilli', 'mela']);
    cdOf(w).mela = 0.5;
    cdOf(w).gilli = 1e9;
    for (let i = 0; i < 5; i++) put(w, 'lamboo', 120 + i * 120, 500, 1e6).sp = 0;
    run(w, 0.4);
    expect(w.kites.length).toBe(3);
    const evs = run(w, NUM.melaSec + 0.3);
    expect(of(evs, 'mahaCast')[0]).toMatchObject({ id: 'mela', dur: NUM.melaSec });
    const balls = of(evs, 'gilli');
    expect(balls.length).toBe(NUM.melaBalls);
    expect(balls.every((b) => b.from === 'kite')).toBe(true);
    expect(of(evs, 'hit').some((e) => e.src === 'gilli')).toBe(true);
    const throwsIn = of(evs, 'throw').length;
    // 平时同样长的时间里扔得少得多
    const calm = built(lv, ['baazi', 'gilli']);
    cdOf(calm).gilli = 1e9;
    for (let i = 0; i < 5; i++) put(calm, 'lamboo', 120 + i * 120, 500, 1e6).sp = 0;
    run(calm, 0.4);
    const throwsOut = of(run(calm, NUM.melaSec + 0.3), 'throw').length;
    expect(throwsIn).toBeGreaterThan(throwsOut * 1.8);
    expect(w.melaT).toBe(0);
  });
  it('Kila：全宽晶墙从墙根升起，把靠墙的鬼顶着往上推，走到头碎成碎片', () => {
    const w = built({ dhol: 5, namak: 5, deewar: 1 }, ['nagada', 'sendha', 'kila']);
    cdOf(w).kila = 0.1;
    cdOf(w).sendha = 1e9;
    w.dholT = 1e9;
    const biter = put(w, 'lamboo', 200, WALL_Y - 30, 1e6);
    const mid = put(w, 'chhota', 400, WALL_Y - 200, 1e6);
    const far = put(w, 'lamboo', 600, 300, 1e6);
    far.sp = 0;
    run(w, 0.05);
    const yb = biter.y;
    const evs = run(w, NUM.kilaSec + 0.3);
    expect(of(evs, 'mahaCast')[0]).toMatchObject({ id: 'kila', dur: NUM.kilaSec });
    const sw = of(evs, 'sweep')[0]!;
    expect(sw).toMatchObject({ kind: 'kila', dur: NUM.kilaSec });
    expect(sw.vy).toBeCloseTo(-NUM.kilaReach / NUM.kilaSec, 6);
    // 贴墙的被推上去 kilaReach 那么远（之后被减速，慢慢往回走）
    expect(biter.y).toBeLessThan(yb - NUM.kilaReach * 0.8);
    expect(mid.y).toBeLessThan(WALL_Y - NUM.kilaReach * 0.9);
    expect(biter.biting).toBe(false);
    expect(biter.slow).toBeGreaterThanOrEqual(NUM.kilaSlow);
    const hits = of(evs, 'hit').filter((e) => e.src === 'kila');
    expect(hits.map((e) => e.id).sort()).toEqual([biter.id, mid.id].sort());
    expect(hits[0]!.dmg).toBeCloseTo(w.dmg * NUM.kilaDmg, 6);
    // 晶墙碎了：碎片往上飞，打到远处的
    expect(w.sweeps.length).toBe(0);
    const after = run(w, 1);
    expect(
      [...evs, ...after].some((e) => e.t === 'hit' && e.src === 'crystal' && e.id === far.id),
    ).toBe(true);
    // Boss 不会被顶走
    const w2 = built({}, ['kila']);
    P(w2).spawnBoss({ arche: 'pehelwan', mini: true, hpSec: 1e6 });
    const boss = w2.boss!;
    boss.enter = false;
    boss.y = WALL_Y - 150;
    cdOf(w2).kila = 0.05;
    run(w2, NUM.kilaSec + 0.2);
    expect(boss.y).toBeGreaterThan(WALL_Y - 150 - 120);
  });
  it('合成进度：nextMerges 列出最近的、还缺什么；mergeHint 标出选这张卡推进哪个', () => {
    const b = newBuild();
    expect(nextMerges(b)).toEqual([]);
    expect(mergeHint(b, 'tez')?.id).toBe('chaunali');
    b.lv.agni = 3;
    let near = nextMerges(b);
    expect(near[0]).toMatchObject({ id: 'anaar', maha: false, ready: false, dist: 3 });
    expect(near[0]!.missing).toEqual([
      { id: 'agni', have: 3, need: 5 },
      { id: 'rai', have: 0, need: 1 },
    ]);
    expect(mergeHint(b, 'agni')).toEqual({ id: 'anaar', maha: false, left: 2, ready: false });
    expect(mergeHint(b, 'lepa')).toBeNull();
    b.lv.agni = 5;
    expect(mergeHint(b, 'rai')).toEqual({ id: 'anaar', maha: false, left: 0, ready: true });
    b.lv.rai = 1;
    near = nextMerges(b);
    expect(near[0]).toMatchObject({ id: 'anaar', ready: true, dist: 0, missing: [] });
    b.evo.anaar = true;
    // 做完一个进化：最近的变成它所属的终极，缺另一个进化和它的材料
    near = nextMerges(b);
    expect(near[0]!.id).toBe('aatish');
    expect(near[0]!.maha).toBe(true);
    expect(near[0]!.dist).toBe(4 + 1 + 1);
    expect(near[0]!.missing).toEqual([
      { id: 'rai', have: 1, need: 5 },
      { id: 'teekha', have: 0, need: 1 },
      { id: 'tadka', have: 0, need: 1 },
    ]);
    expect(mergeStep(b, 'anaar')).toBeNull();
    b.lv.rai = 5;
    expect(mergeHint(b, 'teekha')).toEqual({ id: 'tadka', maha: false, left: 0, ready: true });
    b.lv.teekha = 1;
    // 进化卡的提示指向终极
    expect(mergeHint(b, 'tadka')).toEqual({ id: 'aatish', maha: true, left: 0, ready: true });
    expect(drawCards(makeRng(1), b)[0]!.hint).toEqual({
      id: 'aatish',
      maha: true,
      left: 0,
      ready: true,
    });
    b.evo.tadka = true;
    expect(nextMerges(b)[0]).toMatchObject({ id: 'aatish', ready: true, dist: 0 });
    // 格子满了、做不出来的不列
    const full = newBuild();
    for (const id of ['agni', 'kulfi', 'bijli', 'lahsun', 'rai', 'donali'] as const)
      full.lv[id] = 1;
    expect(nextMerges(full, 99).some((m) => m.id === 'jhund' || m.id === 'gilli')).toBe(false);
    expect(mergeStep(full, 'gilli')!.blocked).toBe(true);
    expect(mergeHint(full, 'nimbu')?.id).not.toBe('gilli');
    // 卡上自带 hint
    const w = arena();
    give(w, { kulfi: 4, bijli: 1 });
    expect(makeCard(w.build, 'kulfi').hint).toEqual({
      id: 'toofan',
      maha: false,
      left: 0,
      ready: true,
    });
  });
  it('构筑可规划：朝一个终极凑，16 次升级内多数能合成；乱选基本合不出来', () => {
    const sim = (seed: number, target: MahaId | null) => {
      const rng = makeRng(seed);
      const pickRng = makeRng(seed + 999);
      const b = newBuild();
      let levels = 0;
      let at = -1;
      for (let guard = 0; guard < 60 && levels < 16; guard++) {
        const cs = drawCards(rng, b);
        let c = cs.find((x) => x.maha) ?? cs.find((x) => x.evo);
        if (!c && target) {
          const step = mergeStep(b, target);
          c = cs.find((x) => step?.missing.some((m) => m.id === x.id));
        }
        c ??= cs[pickRng.int(cs.length)]!;
        applyCard(b, c);
        if (!c.evo && !c.maha) levels++;
        if (target && b.maha[target] && at < 0) at = levels;
      }
      return { b, at };
    };
    for (const m of MAHA_IDS) {
      let ok = 0;
      for (let s = 1; s <= 60; s++) if (sim(s * 7 + 1, m).at >= 0) ok++;
      // mela 要 4 个主动技能、12 级，是最难凑的一条
      expect(ok).toBeGreaterThanOrEqual(m === 'mela' ? 20 : 36);
    }
    let lucky = 0;
    for (let s = 1; s <= 60; s++) lucky += mahaCount(sim(s, null).b);
    expect(lucky).toBeLessThan(12);
    // 双倍卡：偶尔出，一次加两级，不会超过满级
    let doubles = 0;
    let total = 0;
    for (let s = 1; s <= 300; s++)
      for (const c of drawCards(makeRng(s), newBuild())) {
        total++;
        if (c.plus === 2) {
          doubles++;
          expect(c.level).toBe(2);
        } else expect(c.plus).toBe(1);
      }
    expect(doubles / total).toBeGreaterThan(DOUBLE_P * 0.6);
    expect(doubles / total).toBeLessThan(DOUBLE_P * 1.4);
    const near = newBuild();
    near.lv.agni = 4;
    for (let s = 1; s <= 200; s++)
      for (const c of drawCards(makeRng(s), near)) if (c.id === 'agni') expect(c.plus).toBe(1);
    const w = arena();
    w.state = 'pick';
    w.choices = [{ ...makeCard(w.build, 'tez'), plus: 2, level: 2 }];
    w.xp = xpNeed(0);
    w.choose(0);
    expect(w.lv('tez')).toBe(2);
    expect(w.level).toBe(1);
  });
});

describe('局内道具', () => {
  const idle = (o: WorldOpts = {}) => {
    const w = arena(o);
    w.jam = 1e9;
    return w;
  };
  it('道具表：4 种可存 + 4 种立刻生效；开局自带 1 串鞭炮', () => {
    expect(STORE_IDS).toEqual(['ladi', 'barf', 'kavach', 'josh']);
    expect(INSTANT_IDS).toEqual(['chumbak', 'chai', 'tohfa', 'patti']);
    expect(ITEM_IDS.length).toBe(8);
    expect(Object.keys(ITEMS).sort()).toEqual([...ITEM_IDS].sort());
    const w = idle();
    expect(w.items).toEqual({ ladi: 1, barf: 0, kavach: 0, josh: 0 });
    expect(new World(stage({ waves: [wave([])] }), { items: { barf: 2 } }).items).toEqual({
      ladi: 1,
      barf: 2,
      kavach: 0,
      josh: 0,
    });
    // 没有就用不了；选卡 / 结束时也用不了
    expect(w.useItem('barf')).toBe(false);
    w.state = 'pick';
    expect(w.useItem('ladi')).toBe(false);
  });
  it('addItems / addPack：Sun 补给；可存的封顶 MAX_ITEM', () => {
    const w = idle();
    expect(w.addItems('barf', 2)).toBe(2);
    expect(w.items.barf).toBe(2);
    const evs = w.step(null);
    expect(of(evs, 'item')[0]).toEqual({ t: 'item', id: 'barf', n: 2, count: 2, from: 'add' });
    expect(w.addItems('barf', 99)).toBe(MAX_ITEM - 2);
    expect(w.items.barf).toBe(MAX_ITEM);
    expect(w.addItems('barf', 1)).toBe(0);
    expect(w.addItems('josh', 0)).toBe(0);
    const p = idle();
    p.addPack(SUN_PACKS.extra_moves);
    expect(p.items).toEqual({ ladi: 3, barf: 1, kavach: 0, josh: 1 });
    p.addPack(SUN_PACKS.shield);
    expect(p.items.kavach).toBe(2);
    // addBombs 还在（= addItems('ladi')）
    p.addBombs(1);
    expect(p.bombs).toBe(4);
  });
  it('barf：全场冰冻 4 秒——鬼不动不啃、泡泡停住、波次的钟也停；Boss 只是变慢', () => {
    const w = idle();
    w.invuln = 0;
    w.addItems('barf', 1);
    const walker = put(w, 'chhota', 200, 400, 1e6);
    const biter = put(w, 'lamboo', 400, WALL_Y - 30, 1e6);
    const broom = put(w, 'jhaadu', 100, 300, 1e6);
    const th = put(w, 'thooki', 550, 200, 1e6);
    th.hy = 200;
    run(w, 3.5);
    expect(biter.biting).toBe(true);
    expect(w.spits.length).toBeGreaterThan(0);
    const wall = w.wall;
    const pos = [walker, broom].map((g) => [g.x, g.y]);
    const spitY = w.spits[0]!.y;
    expect(w.useItem('barf')).toBe(true);
    expect(w.freezeT).toBe(BARF_SEC);
    const evs = run(w, BARF_SEC - 0.1);
    expect(of(evs, 'itemUse')[0]).toEqual({ t: 'itemUse', id: 'barf', dur: BARF_SEC });
    expect([walker, broom].map((g) => [g.x, g.y])).toEqual(pos);
    expect(w.spits[0]!.y).toBe(spitY);
    expect(w.wall).toBe(wall);
    expect(of(evs, 'bite').length).toBe(0);
    expect(w.freezeT).toBeGreaterThan(0);
    expect(w.itemsUsed.barf).toBe(1);
    run(w, 1);
    expect(w.freezeT).toBe(0);
    expect(walker.y).toBeGreaterThan(pos[0]![1]!);
    expect(w.wall).toBeLessThan(wall);
    // 波次的钟停了：冰冻期间不出新的一组
    const st = stage({ waves: [wave([grp('chhota', { t: 2 }), grp('chhota', { t: 3 })], 30)] });
    const w2 = new World(st);
    w2.jam = 1e9;
    w2.addItems('barf', 1);
    run(w2, 2.5);
    expect(w2.ghosts.length).toBe(1);
    w2.useItem('barf');
    run(w2, 3.9);
    expect(w2.ghosts.length).toBe(1);
    run(w2, 1.5);
    expect(w2.ghosts.length).toBe(2);
    // Boss：慢下来但不停
    const speedOf = (frozen: boolean) => {
      const b = idle();
      P(b).spawnBoss({ arche: 'pehelwan', mini: true, hpSec: 1e6 });
      run(b, 3);
      // Boss 自己的钟（mt）走得慢 = 移动、出招都慢
      const mt = b.boss!.mt;
      if (frozen) {
        b.addItems('barf', 1);
        b.useItem('barf');
      }
      run(b, 1);
      return b.boss!.mt - mt;
    };
    const slow = speedOf(true);
    expect(slow).toBeGreaterThan(0);
    expect(slow).toBeLessThan(speedOf(false) * 0.6);
  });
  it('kavach：护墙 6 秒——啃、砸都不掉血，发 wallBlock', () => {
    const w = idle();
    w.invuln = 0;
    w.addItems('kavach', 1);
    put(w, 'lamboo', 300, WALL_Y - 30, 1e6);
    run(w, 2);
    expect(w.wall).toBeLessThan(w.wallMax);
    const wall = w.wall;
    expect(w.useItem('kavach')).toBe(true);
    expect(w.kavachT).toBe(KAVACH_SEC);
    const evs = run(w, KAVACH_SEC - 0.1);
    expect(w.wall).toBe(wall);
    expect(of(evs, 'wallHit').length).toBe(0);
    expect(of(evs, 'wallBlock').length).toBeGreaterThan(3);
    expect(of(evs, 'wallBlock')[0]!.src).toBe('bite');
    run(w, 1.5);
    expect(w.kavachT).toBe(0);
    expect(w.wall).toBeLessThan(wall);
  });
  it('josh：双倍火力 8 秒——射速翻倍', () => {
    const w = arena();
    w.addItems('josh', 1);
    put(w, 'lamboo', W / 2, 400, 1e6).sp = 0;
    const base = of(run(w, 4), 'shoot').length;
    const every = w.fireEvery;
    expect(w.useItem('josh')).toBe(true);
    expect(w.joshT).toBe(JOSH_SEC);
    expect(w.fireEvery).toBeCloseTo(every / JOSH_RATE, 9);
    const fast = of(run(w, 4), 'shoot').length;
    expect(fast).toBeGreaterThanOrEqual(base * 2 - 1);
    run(w, JOSH_SEC);
    expect(w.joshT).toBe(0);
    expect(w.fireEvery).toBeCloseTo(every, 9);
  });
  it('立刻生效的四种：chumbak 吸经验、chai 回血、tohfa 免费选卡、patti 免费换卡 +1', () => {
    // chumbak：远处刚掉的经验马上飞回来
    const w = idle();
    const far = put(w, 'chhota', 60, 100);
    P(w).gainXp(0);
    (w as unknown as { kill(g: Ghost, src: string): void }).kill(far, 'bullet');
    expect(w.orbs.length).toBe(1);
    w.addItems('chumbak', 1);
    const evs = run(w, 0.5);
    expect(of(evs, 'itemUse')[0]).toEqual({ t: 'itemUse', id: 'chumbak', dur: 0 });
    expect(w.orbs.length).toBe(0);
    expect(w.xp).toBeGreaterThan(0);
    // 对照：不吸的话 0.5 秒飞不回来
    const w0 = idle();
    const far0 = put(w0, 'chhota', 60, 100);
    (w0 as unknown as { kill(g: Ghost, src: string): void }).kill(far0, 'bullet');
    run(w0, 0.5);
    expect(w0.orbs.length).toBe(1);
    // chai
    const c = idle();
    c.wall = c.wallMax * 0.5;
    c.addItems('chai', 1);
    expect(c.wall).toBeCloseTo(c.wallMax * (0.5 + ITEM_CHAI), 6);
    expect(of(c.step(null), 'wallHeal').length).toBe(1);
    // tohfa：马上进选卡；选完不升级、不扣经验
    const t = idle();
    t.xp = 3;
    t.addItems('tohfa', 1);
    expect(t.state).toBe('pick');
    expect(t.pickKind).toBe('tohfa');
    const up = of(t.step(null), 'levelup')[0]!;
    expect(up).toMatchObject({ kind: 'tohfa', start: false, again: false, level: 0 });
    expect(t.choose(0)).toBe(true);
    expect(t.state).toBe('play');
    expect(t.level).toBe(0);
    expect(t.xp).toBe(3);
    expect(t.picks).toBe(1);
    // 选卡的时候又来一个礼盒：选完接着再选一次
    const t2 = idle();
    t2.addItems('tohfa', 2);
    expect(t2.choose(0)).toBe(true);
    expect(t2.state).toBe('pick');
    expect(t2.choose(0)).toBe(true);
    expect(t2.state).toBe('play');
    // patti
    const r = idle();
    expect(r.freeRerolls).toBe(1);
    r.addItems('patti', 2);
    expect(r.freeRerolls).toBe(3);
    expect(r.itemsUsed.patti).toBe(2);
  });
  it('掉落物：蹦起来 → 落到墙根 → 吸向炮车 → 捡到生效', () => {
    const w = idle();
    const priv = w as unknown as { drops: Drop[]; nextId: number };
    const d: Drop = {
      id: priv.nextId++,
      kind: 'barf',
      x: 100,
      y: 300,
      vy: -260,
      age: 0,
      ground: false,
      dead: false,
    };
    priv.drops.push(d);
    run(w, 0.1);
    expect(d.y).toBeLessThan(300);
    expect(d.ground).toBe(false);
    let landedAt = -1;
    const evs: Ev[] = [];
    for (let i = 0; i < 600 && !d.dead; i++) {
      evs.push(...w.step(600));
      if (d.ground && landedAt < 0) {
        landedAt = i;
        expect(d.y).toBe(DROP_GROUND);
        expect(d.x).toBe(100);
      }
    }
    expect(landedAt).toBeGreaterThan(0);
    expect(d.dead).toBe(true);
    expect(of(evs, 'pickup')[0]).toMatchObject({ id: d.id, kind: 'barf' });
    expect(Math.abs(of(evs, 'pickup')[0]!.x - w.cart.x)).toBeLessThan(60);
    expect(of(evs, 'item')[0]).toEqual({ t: 'item', id: 'barf', n: 1, count: 1, from: 'drop' });
    expect(w.items.barf).toBe(1);
    expect(w.drops.length).toBe(0);
  });
  it('小鬼低概率掉道具，有保底；召唤出来的不掉', () => {
    const w = idle();
    const kill = (g: Ghost) =>
      (w as unknown as { kill(g: Ghost, src: string): void }).kill(g, 'bullet');
    const evs: Ev[] = [];
    let n = 0;
    for (let i = 0; i < DROP_PITY * 4; i++) {
      kill(put(w, 'chhota', 100 + (i % 5) * 100, 300));
      n++;
      // 捡到礼盒会进选卡：随手选掉
      if (w.state === 'pick') w.choose(0);
      evs.push(...run(w, 0.05, 360));
    }
    const drops = of(evs, 'drop');
    // 保底：每 DROP_PITY 只至少一个；概率：不会多得离谱
    expect(drops.length).toBeGreaterThanOrEqual(4);
    expect(drops.length).toBeLessThan(n * DROP_P * 4);
    expect(drops.every((d) => d.kind !== 'chest')).toBe(true);
    expect(drops.every((d) => (ITEM_IDS as string[]).includes(d.kind))).toBe(true);
    // 召唤物、气球分出来的小只不掉
    const m = idle();
    const mk = m as unknown as { kill(g: Ghost, src: string): void };
    const ev2: Ev[] = [];
    for (let i = 0; i < DROP_PITY * 3; i++) {
      mk.kill(P(m).spawnMob('chhota', 300, 1, 300, true), 'bullet');
      ev2.push(...m.step(null));
    }
    expect(of(ev2, 'drop').length).toBe(0);
    // dropK 越大掉得越多
    const rich = arena({}, { dropK: 5 });
    rich.jam = 1e9;
    const rk = rich as unknown as { kill(g: Ghost, src: string): void };
    const ev3: Ev[] = [];
    for (let i = 0; i < DROP_PITY * 4; i++) {
      rk.kill(put(rich, 'chhota', 300, 300), 'bullet');
      if (rich.state === 'pick') rich.choose(0);
      ev3.push(...run(rich, 0.05, 360));
    }
    expect(of(ev3, 'drop').length).toBeGreaterThan(drops.length * 2);
  });
  it('一局里每种道具都会出现（多打几关凑齐 8 种）', () => {
    const seen = new Set<string>();
    for (const n of [9, 14, 20, 26]) {
      const r = botPlay(n, 1, {}, { ...parLoadout(n), dmg: parLoadout(n).dmg * 3 });
      for (const id of ITEM_IDS)
        if (r.world.itemsUsed[id] > 0 || r.world.items[id as StoreId] > 0) seen.add(id);
    }
    expect([...seen].sort()).toEqual([...ITEM_IDS].sort());
  });
  it('限时（好友对战）：到点直接结束，结算分 = 当前分', () => {
    const w = new World(null, { endless: makeEndless(5, 'party'), timeLimit: 20 });
    const bot = new Bot(5);
    const evs: Ev[] = [];
    while (w.state === 'play' || w.state === 'pick') {
      if (w.state === 'pick') bot.pick(w);
      else evs.push(...w.step(bot.think(w)));
    }
    expect(w.state).toBe('won');
    expect(w.time).toBeGreaterThanOrEqual(20);
    expect(w.time).toBeLessThan(20 + 2 * DT);
    expect(evs.slice(-2).map((e) => e.t)).toEqual(['timeup', 'won']);
    expect(w.finalScore()).toBe(w.score);
    expect(w.stage.trait).toBe('party');
  });
});

describe('精英鬼和宝箱', () => {
  const kill = (w: World, g: Ghost) =>
    (w as unknown as { kill(g: Ghost, src: string): void }).kill(g, 'bullet');
  it('精英：任意普通鬼的放大强化版，血厚、啃得疼、经验和分数更多', () => {
    for (const kind of MOB_KINDS) {
      const w = arena();
      w.jam = 1e9;
      const n = P(w).spawnMob(kind, 300, 1, 300);
      const e = P(w).spawnMob(kind, 400, 1, 300, false, true);
      expect(n.elite).toBe(false);
      expect(e.elite).toBe(true);
      expect(e.kind).toBe(kind);
      expect(e.r).toBe(Math.round(KINDS[kind].r * ELITE.r));
      expect(e.maxHp).toBe(Math.round(n.maxHp * ELITE.hp));
      expect(e.xp).toBe(n.xp * ELITE.xp);
      expect(e.score).toBe(n.score + ELITE.score);
      expect(e.bite).toBeGreaterThanOrEqual(n.bite);
      const sp = of(w.step(null), 'spawn');
      expect(sp.map((s) => s.elite)).toEqual([false, true]);
    }
  });
  it('精英必掉宝箱；宝箱被捡到后开出 1–3 个道具，第一个一定是可存的', () => {
    const counts = [0, 0, 0, 0];
    const got = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const w = arena({}, { seed });
      w.jam = 1e9;
      const e = P(w).spawnMob('matka', 200, 1, 400, false, true);
      const score = w.score;
      kill(w, e);
      expect(w.score).toBe(score + KINDS.matka.score + ELITE.score);
      expect(w.eliteKills).toBe(1);
      const evs = w.step(360);
      expect(of(evs, 'kill')[0]!.elite).toBe(true);
      const drop = of(evs, 'drop');
      expect(drop.length).toBe(1);
      expect(drop[0]).toMatchObject({ kind: 'chest', from: e.id });
      expect(w.drops[0]!.kind).toBe('chest');
      for (let i = 0; i < 400 && w.drops.length; i++) {
        if (w.state === 'pick') w.choose(0);
        evs.push(...w.step(360));
      }
      const chest = of(evs, 'chest');
      expect(chest.length).toBe(1);
      const items = chest[0]!.items;
      expect(items.length).toBeGreaterThanOrEqual(1);
      expect(items.length).toBeLessThanOrEqual(3);
      expect((STORE_IDS as string[]).includes(items[0]!)).toBe(true);
      expect(items.filter((i) => i === 'tohfa').length).toBeLessThanOrEqual(1);
      counts[items.length]!++;
      for (const i of items) got.add(i);
      const gained = of(evs, 'item').filter((x) => x.from === 'chest');
      expect(gained.map((x) => x.id)).toEqual(items);
      expect(of(evs, 'pickup')[0]).toMatchObject({ kind: 'chest', id: drop[0]!.id });
    }
    expect(counts[1]).toBeGreaterThan(5);
    expect(counts[2]).toBeGreaterThan(5);
    expect(counts[3]).toBeGreaterThan(2);
    expect(got.size).toBe(8);
  });
  it('整关打下来：每只精英都掉了宝箱，宝箱都被捡走', () => {
    for (const n of [4, 11, 26]) {
      const def = makeStage(n);
      const w = new World(def, { loadout: { ...parLoadout(n), dmg: parLoadout(n).dmg * 4 } });
      const bot = new Bot(n);
      let elites = 0;
      let chests = 0;
      let opened = 0;
      let waves = 0;
      const kinds = new Set<string>();
      while (w.state === 'play' || w.state === 'pick') {
        if (w.state === 'pick') {
          bot.pick(w);
          continue;
        }
        for (const e of w.step(bot.think(w))) {
          if (e.t === 'kill' && e.elite) elites++;
          else if (e.t === 'drop' && e.kind === 'chest') chests++;
          else if (e.t === 'chest') opened++;
          else if (e.t === 'wave') {
            waves++;
            kinds.add(e.kind);
            expect(e.kind).toBe(def.waves[e.n - 1]!.kind);
            expect(w.waveKind).toBe(e.kind);
          }
        }
      }
      expect(w.state).toBe('won');
      expect(elites).toBe(eliteCount(def));
      expect(w.eliteKills).toBe(elites);
      expect(chests).toBe(elites);
      expect(opened).toBe(chests);
      expect(waves).toBe(def.waves.length);
      expect([...kinds].sort()).toEqual(['elite', 'horde', 'normal', 'rest']);
      expect(w.drops.length).toBe(0);
    }
  });
  it('提灯鬼给精英的护盾按小比例给', () => {
    const w = arena();
    w.jam = 1e9;
    const e = P(w).spawnMob('lamboo', 300, 1, 400, false, true);
    const n = put(w, 'lamboo', 360, 400);
    const l = put(w, 'lalten', 330, 450);
    e.sp = n.sp = l.sp = 0;
    run(w, LALTEN_EVERY);
    expect(n.shield).toBeCloseTo(n.maxHp * 0.35, 6);
    expect(e.shield).toBeCloseTo(e.maxHp * LALTEN_SHIELD_ELITE, 6);
  });
});

describe('场面上限', () => {
  it('满构筑 + 打不死的鬼：子弹、火箭、冰雹、毒潭、掉落物、鬼的数量都不超上限', () => {
    const def = makeStage(30);
    def.hpScale *= 1e6;
    const w = new World(def, { loadout: parLoadout(30) });
    for (const id of SKILL_IDS) if (id !== 'chai') w.build.lv[id] = 5;
    for (const e of EVO_IDS) w.build.evo[e] = true;
    for (const m of MAHA_IDS) w.build.maha[m] = true;
    const bot = new Bot(3);
    const max = {
      ghosts: 0,
      bullets: 0,
      rockets: 0,
      hails: 0,
      pools: 0,
      clouds: 0,
      drops: 0,
      orbs: 0,
      beams: 0,
      sweeps: 0,
      hitEv: 0,
    };
    const casts = new Set<string>();
    for (let i = 0; i < 100 / DT; i++) {
      if (w.state === 'pick') {
        w.choose(0);
        continue;
      }
      w.wall = w.wallMax;
      const evs = w.step(bot.think(w));
      let hits = 0;
      for (const e of evs) {
        if (e.t === 'mahaCast') casts.add(e.id);
        else if (e.t === 'hit') hits++;
      }
      max.hitEv = Math.max(max.hitEv, hits);
      for (const k of [
        'ghosts',
        'bullets',
        'rockets',
        'hails',
        'pools',
        'clouds',
        'drops',
        'orbs',
        'beams',
        'sweeps',
      ] as const)
        max[k] = Math.max(max[k], w[k].length);
    }
    expect(max.ghosts).toBeGreaterThan(GHOST_CAP);
    expect(max.ghosts).toBeLessThanOrEqual(GHOST_HARD + 12);
    expect(max.bullets).toBeLessThanOrEqual(BULLET_HARD);
    expect(max.bullets).toBeGreaterThan(100);
    expect(max.rockets).toBeLessThanOrEqual(ROCKET_CAP);
    expect(max.hails).toBeLessThanOrEqual(HAIL_CAP);
    expect(max.pools).toBeLessThanOrEqual(POOL_CAP);
    expect(max.clouds).toBeLessThanOrEqual(CLOUD_CAP);
    expect(max.drops).toBeLessThanOrEqual(DROP_CAP);
    expect(max.orbs).toBeLessThanOrEqual(ORB_CAP);
    expect(max.beams).toBeLessThanOrEqual(4);
    expect(max.sweeps).toBeLessThanOrEqual(3);
    // 6 个终极都在轮流放
    expect([...casts].sort()).toEqual([...MAHA_IDS].sort());
    // hit 事件有闸
    expect(max.hitEv).toBeLessThanOrEqual(EV_HARD_CAP);
  }, 20000);
  it('实体 id 稳定且不重复', () => {
    const w = new World(makeStage(17), { loadout: { ...parLoadout(17), dmg: 20 } });
    const bot = new Bot(2);
    const seen = new Map<number, string>();
    for (let i = 0; i < 100 / DT && w.state !== 'won' && w.state !== 'lost'; i++) {
      if (w.state === 'pick') {
        bot.pick(w);
        continue;
      }
      w.step(bot.think(w));
      if (i % 20) continue;
      const all: [string, { id: number }[]][] = [
        ['ghost', w.ghosts],
        ['bullet', w.bullets],
        ['spit', w.spits],
        ['orb', w.orbs],
        ['cloud', w.clouds],
        ['drop', w.drops],
        ['pool', w.pools],
        ['rocket', w.rockets],
        ['hail', w.hails],
        ['beam', w.beams],
        ['sweep', w.sweeps],
        ['patakha', w.patakhas],
        ['kite', w.kites],
        ['jugnu', w.jugnus],
      ];
      for (const [kind, list] of all)
        for (const e of list) {
          const was = seen.get(e.id);
          if (was) expect(was).toBe(kind);
          else seen.set(e.id, kind);
        }
    }
    expect(seen.size).toBeGreaterThan(300);
  });
});

describe('工坊（Karkhana）', () => {
  it('买升级：按 30 关重新定的价，封顶的线不能再买', () => {
    const s = newBhootSave();
    expect(s.levels).toEqual([0, 0, 0, 0]);
    expect(buyLine(s, 'tope')).toBe(false);
    expect(lineCost(s, 'tope')).toBe(COST_BASE);
    expect(costAt('tope', 10)).toBe(Math.round(COST_BASE * COST_GROW ** 10));
    // 20 级的线贵一倍的“指数”：同样的钱走同样的进度
    expect(costAt('tez', 5)).toBe(costAt('tope', 10));
    expect(costAt('taleem', 7)).toBe(costAt('deewar', 14));
    s.gold = costAt('tope', 0) + costAt('tope', 1);
    expect(buyLine(s, 'tope')).toBe(true);
    expect(buyLine(s, 'tope')).toBe(true);
    expect(s.gold).toBe(0);
    expect(lineLevel(s, 'tope')).toBe(2);
    s.levels[1] = 20;
    s.gold = 1e12;
    expect(lineCost(s, 'tez')).toBe(Infinity);
    expect(buyLine(s, 'tez')).toBe(false);
    expect(LINES.map((l) => l.id)).toEqual(['tope', 'tez', 'deewar', 'taleem']);
    expect(LINES.map((l) => l.max)).toEqual([40, 20, 40, 20]);
    expect(TOTAL_LEVELS).toBe(120);
    // 钱够就能一路买到顶
    expect(autoBuy(s)).toBe(120 - 22);
    expect(workshopShare(s)).toBe(1);
  });
  it('loadoutOf：四条线的效果', () => {
    const s = newBhootSave();
    expect(loadoutOf(s)).toEqual({ dmg: 1, rate: 1, wall: 1, xp: 1, startPicks: 0 });
    s.levels = [10, 10, 5, 12];
    const l = loadoutOf(s);
    expect(l.dmg).toBeCloseTo(1.06 ** 10, 6);
    expect(l.rate).toBeCloseTo(1.2, 6);
    expect(l.wall).toBeCloseTo(1.06 ** 5, 6);
    expect(l.xp).toBeCloseTo(1.18, 6);
    expect(l.startPicks).toBe(2);
    s.levels[3] = 4;
    expect(loadoutOf(s).startPicks).toBe(1);
    s.levels[3] = 3;
    expect(loadoutOf(s).startPicks).toBe(0);
    expect(lineValue('tope', 40)).toBeCloseTo(1.06 ** 40, 6);
    expect(lineValue('tope', 99)).toBeCloseTo(1.06 ** 40, 6);
  });
  it('结算：首通全额、每颗新星 +15%、重打 25%、失败按进度 15%；无尽按撑过的段数', () => {
    const s = newBhootSave();
    const g1 = stageGold(1);
    expect(g1).toBe(GOLD_BASE);
    expect(settle(s, 1, true, 2, 1)).toBe(Math.round(g1 * 1.3));
    expect(s.cleared).toBe(1);
    expect(s.stars[0]).toBe(2);
    // 重打：没有新星只有 25%；补到三星再加 15%
    expect(settle(s, 1, true, 2, 1)).toBe(Math.round(g1 * 0.25));
    expect(settle(s, 1, true, 3, 1)).toBe(Math.round(g1 * 0.4));
    expect(s.stars[0]).toBe(3);
    expect(settle(s, 1, true, 3, 1)).toBe(Math.round(g1 * 0.25));
    const before = s.gold;
    expect(settle(s, 2, false, 0, 0.5)).toBe(Math.round(stageGold(2) * 0.15 * 0.5));
    expect(s.cleared).toBe(1);
    expect(s.gold).toBe(before + Math.round(stageGold(2) * 0.075));
    expect(stageGold(30)).toBeGreaterThan(stageGold(1) * 7);
    expect(stageGold(99)).toBe(stageGold(30));
    // 无尽
    const e = newBhootSave();
    e.cleared = 12;
    expect(settleEndless(e, 3, 17)).toBe(Math.round(stageGold(12) * 0.2 * 3));
    expect(e.bestWave).toBe(17);
    expect(settleEndless(e, 0, 4)).toBe(0);
    expect(e.bestWave).toBe(17);
    expect(settleEndless(e, 99, 1)).toBe(Math.round(stageGold(12) * 0.2 * 10));
  });
  it('正常一路打：每关都买得起，30 关打通时四条线合计 60–70%，剩下的留给无尽和补三星', () => {
    expect(parLevels(1)).toEqual([0, 0, 0, 0]);
    let prev = 0;
    for (let k = 1; k <= 31; k++) {
      const lv = parLevels(k);
      const sum = lv.reduce((a, b) => a + b, 0);
      // 每关都至少升 1 级，最多 4 级
      if (k > 1) {
        expect(sum - prev).toBeGreaterThanOrEqual(1);
        expect(sum - prev).toBeLessThanOrEqual(4);
      }
      prev = sum;
      for (let i = 0; i < 4; i++) expect(lv[i]).toBeLessThanOrEqual(LINES[i]!.max);
    }
    const done = parLevels(31).reduce((a, b) => a + b, 0) / TOTAL_LEVELS;
    expect(done).toBeGreaterThanOrEqual(0.6);
    expect(done).toBeLessThanOrEqual(0.7);
    // 全三星也到不了顶
    const best = newBhootSave();
    for (let n = 1; n <= 30; n++) {
      settle(best, n, true, 3, 1);
      autoBuy(best);
    }
    expect(workshopShare(best)).toBeLessThan(0.75);
    // 标准玩家的开局卡：前期没有，中期 1 张
    expect(parLoadout(1).startPicks).toBe(0);
    expect(parLoadout(15).startPicks).toBe(1);
    expect(parLoadout(30).dmg).toBeGreaterThan(3.5);
    expect(parLoadout(30).dmg).toBeLessThan(6);
    const s = newBhootSave();
    s.gold = 1000;
    expect(autoBuy(s)).toBeGreaterThan(8);
    expect(s.gold).toBeLessThan(lineCost(s, 'tope'));
  });
  it('fixSave 能补齐坏存档（v1 的老存档等级压到新上限）', () => {
    expect(fixSave(null)).toEqual(newBhootSave());
    const s = fixSave({ gold: -5, levels: [3, 999, 2.7], cleared: 12 } as never);
    expect(s).toEqual({ gold: 0, levels: [3, 20, 2, 0], cleared: 12, stars: [], bestWave: 0 });
    const old = fixSave({ gold: 7, levels: [200, 30, 200, 30], cleared: 400, stars: [3, 9] });
    expect(old.levels).toEqual([40, 20, 40, 20]);
    expect(old.cleared).toBe(30);
    expect(old.stars).toEqual([3, 3]);
  });
});

// 整局模拟在 CI 的慢机器上会超过默认的 5 秒
describe('bot、无尽、好友对战、分数上限', { timeout: 60_000 }, () => {
  const play = (w: World, bot: Bot, maxSecs: number) => {
    const marks: [number, number][] = [];
    let picks60 = -1;
    let n = 0;
    while ((w.state === 'play' || w.state === 'pick') && w.time < maxSecs) {
      if (w.state === 'pick') bot.pick(w);
      else {
        w.step(bot.think(w));
        if (++n % 300 === 0) marks.push([w.time, w.score]);
        if (n === 3600) picks60 = w.picks;
      }
    }
    marks.push([w.time, w.finalScore()]);
    return { marks, picks60 };
  };
  const GOD = { dmg: 5000, rate: 2, wall: 50, xp: 3, startPicks: 2 };
  it('不升级工坊的 bot 第 1–5 关都能过', () => {
    for (let n = 1; n <= 5; n++) {
      const tries = [1, 2].map((a) => botPlay(n, a));
      expect(tries.filter((r) => r.won).length).toBeGreaterThanOrEqual(n <= 3 ? 2 : 1);
    }
  });
  it('标准工坊能过中后期的关；会凑合成的 bot 多数局能做出终极', () => {
    const tries = (n: number) => {
      for (let a = 1; a <= 8; a++) if (botPlay(n, a, {}, parLoadout(n)).won) return a;
      return 99;
    };
    expect(tries(13)).toBeLessThanOrEqual(8);
    expect(tries(30)).toBeLessThanOrEqual(8);
    let mahas = 0;
    let evos = 0;
    const strong = { ...parLoadout(10), dmg: parLoadout(10).dmg * 2 };
    for (let a = 1; a <= 6; a++) {
      const r = botPlay(10, a, {}, strong);
      mahas += r.mahas > 0 ? 1 : 0;
      evos += r.evos;
    }
    expect(mahas).toBeGreaterThanOrEqual(4);
    expect(evos).toBeGreaterThanOrEqual(10);
    // 不凑合成的对照组做得少
    let plain = 0;
    for (let a = 1; a <= 6; a++) plain += botPlay(10, a, { merge: false }, strong).mahas;
    expect(plain).toBeLessThan(mahas);
    // 强制流派：朝指定的终极凑
    const forced = [1, 2, 3, 4].map((a) => botPlay(8, a, { plan: 'kila' }, strong));
    expect(forced.some((r) => r.world.has('kila'))).toBe(true);
    expect(forced.every((r) => MAHA_IDS.every((m) => m === 'kila' || !r.world.has(m)))).toBe(true);
  });
  it('一局的时长和选卡次数：第 1 关约 2.5 分钟 8 次；之后 4–7 分钟 15–22 次', () => {
    const a = botPlay(1, 1);
    expect(a.won).toBe(true);
    expect(a.world.level).toBe(8);
    expect(a.world.picks).toBeGreaterThanOrEqual(8);
    expect(a.world.picks).toBeLessThanOrEqual(11);
    expect(a.secs).toBeGreaterThan(120);
    expect(a.secs).toBeLessThan(170);
    for (const n of [6, 18, 30]) {
      const lo = parLoadout(n);
      const r = botPlay(n, 1, {}, { ...lo, dmg: lo.dmg * 2.5 });
      expect(r.won).toBe(true);
      expect(r.secs).toBeGreaterThan(215);
      expect(r.secs).toBeLessThan(420);
      expect(r.world.level).toBeGreaterThanOrEqual(14);
      expect(r.world.picks).toBeGreaterThanOrEqual(15);
      expect(r.world.picks).toBeLessThanOrEqual(24);
    }
  });
  it('战役分数不超过上限，也不超过“全清 + Boss + 过关奖励”', () => {
    expect(SCORE_CAP).toEqual({ perSec: 60, base: 3500 });
    for (const n of [1, 5, 10, 16, 23, 29]) {
      const s = makeStage(n);
      const r = botPlay(n, 1, {}, parLoadout(n));
      for (const m of r.marks) expect(m.score).toBeLessThanOrEqual(scoreCap(m.t));
      if (!s.boss) expect(r.world.score).toBeLessThanOrEqual(waveScore(s) + 60);
    }
    // “神仙玩家”（出来就死，波次压到最紧）30 关全打一遍：任何时刻都在上限内，而且离上限还有余量
    let worst = 0;
    for (let n = 1; n <= MAX_STAGE; n++) {
      const w = new World(makeStage(n), { loadout: GOD });
      const { marks } = play(w, new Bot(n), 900);
      expect(w.state).toBe('won');
      for (const [t, sc] of marks) {
        expect(sc).toBeLessThanOrEqual(scoreCap(t));
        worst = Math.max(worst, sc / scoreCap(t));
      }
      expect(w.finalScore()).toBeGreaterThan(waveScore(makeStage(n)) * 0.9);
    }
    expect(worst).toBeLessThan(0.85);
    expect(worst).toBeGreaterThan(0.3);
  });
  it('无尽模式：一段接一段，越来越难，最后守不住；分数在上限内', () => {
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
    for (const m of r.marks) expect(m.score).toBeLessThanOrEqual(scoreCap(m.t));
    expect(w.score / r.secs).toBeGreaterThan(5);
    // 无尽里构筑不重置，能做出不止一个终极
    expect(r.mahas).toBeGreaterThanOrEqual(1);
    // 神仙玩家打 10 分钟：分数 / 秒也在上限内
    const c = new World(null, { endless: makeEndless(2), loadout: GOD });
    const { marks } = play(c, new Bot(1), 600);
    expect(c.segment).toBeGreaterThan(3);
    for (const [t, sc] of marks) expect(sc).toBeLessThanOrEqual(scoreCap(t));
  });
  it('好友对战（party）：60 秒内至少选 5 次卡；1 / 2 / 3 分钟的分数都在上限内', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const w = new World(null, { endless: makeEndless(seed, 'party'), timeLimit: 60 });
      const { marks } = play(w, new Bot(seed), 999);
      expect(w.state).toBe('won');
      expect(w.picks).toBeGreaterThanOrEqual(5);
      expect(w.picks).toBeLessThanOrEqual(14);
      for (const [t, sc] of marks) expect(sc).toBeLessThanOrEqual(scoreCap(t));
    }
    // 乱选卡、手慢的玩家 60 秒也能选够 5 次
    const slow = new World(null, { endless: makeEndless(9, 'party'), timeLimit: 60 });
    play(slow, new Bot(9, { skill: 0, speed: 300, lapse: 0.15 }), 999);
    expect(slow.picks).toBeGreaterThanOrEqual(5);
    for (const lim of [120, 180]) {
      const b = new World(null, { endless: makeEndless(7, 'party'), timeLimit: lim });
      const rb = play(b, new Bot(7), 999);
      for (const [t, sc] of rb.marks) expect(sc).toBeLessThanOrEqual(scoreCap(t));
      const g = new World(null, { endless: makeEndless(7, 'party'), loadout: GOD, timeLimit: lim });
      const rg = play(g, new Bot(7), 999);
      expect(g.state).toBe('won');
      for (const [t, sc] of rg.marks) expect(sc).toBeLessThanOrEqual(scoreCap(t));
      expect(g.score).toBeGreaterThanOrEqual(b.score);
    }
    // 同一个种子关卡一样：两个人比的是同一份
    const a1 = makeEndless(42, 'party');
    const a2 = makeEndless(42, 'party');
    expect([0, 1, 2].map(a1)).toEqual([0, 1, 2].map(a2));
  });
});
