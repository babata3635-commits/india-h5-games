/**
 * 模拟玩家，用来调难度。只用免费资源：不复活、不买补给、不付费换卡；捡到的道具会用。
 *
 * 走位：每隔几步挑一个“最该打的”目标（贴墙啃的 > 快到墙的 > 远的；精英、提灯鬼、吐泡泡鬼加权；
 * 离炮车太远的打折），把炮车开到它正下方。为了不像外挂：手速封顶、目标点带手抖、偶尔走神。
 * 选卡：会凑合成——开局几张之后认准一个终极（opts.plan 可以强制流派），它还缺的卡优先拿，
 * 合成卡必拿；其余按一张固定的喜好表打分，再掺一点随机。做完一个终极就接着凑下一个最近的。
 * 道具：鞭炮 / 冰冻在墙边挤满鬼时用，护墙在墙血低又被啃时用，双倍火力留给 Boss、精英和大群。
 */
import { makeRng, mixSeed, type Rng } from '../../../_kit/src/td';
import { autoBuy, loadoutOf, newBhootSave, settle, type BhootSave } from './karkhana';
import {
  ACTIVE_SLOTS,
  MAHA_IDS,
  SKILLS,
  activeCount,
  evoCount,
  lvOf,
  mahaCount,
  mergeStep,
  type Card,
  type MahaId,
  type SkillId,
} from './skills';
import { MAX_STAGE, makeEndless, makeStage, type EndlessMode } from './stage';
import { DT, W, WALL_Y, World, type Loadout } from './world';

/** bot 的手速（px/秒）；真人拖动可以更快，但没这么稳。 */
const BOT_SPEED = 620;
const DECIDE_EVERY = 8;

export interface BotOpts {
  /** 手速，px/秒。 */
  speed?: number;
  /** 每次决定时走神的概率。 */
  lapse?: number;
  /** 选卡水平：1 = 总挑分最高的，0 = 乱选。 */
  skill?: number;
  /** 墙血低于这个比例、墙边又挤着鬼时放鞭炮；0 = 从不用道具。 */
  bombAt?: number;
  /** 强制流派：只朝这个终极凑。不传 = 看开局拿到什么自己定。 */
  plan?: MahaId;
  /** false = 不凑合成，只按喜好表拿（对照用）。 */
  merge?: boolean;
}

/** 流派名 → 终极（sim 的流派对比用）。 */
export const ARCHETYPES: Record<string, MahaId> = {
  fire: 'aatish',
  storm: 'barfani',
  swarm: 'jungle',
  guns: 'topkhana',
  kite: 'mela',
  guard: 'kila',
};

/** 选卡喜好：越大越想要。 */
const LIKE: Record<SkillId, number> = {
  mirchi: 8,
  tez: 8,
  donali: 9,
  agni: 7,
  bijli: 7,
  nimbu: 6,
  teekha: 6,
  rai: 6,
  lahsun: 5,
  kulfi: 5,
  patang: 6,
  tappa: 5,
  dhol: 4,
  namak: 4,
  jugnu: 4,
  deewar: 3,
  lepa: 3,
  chai: 0,
};

export class Bot {
  private rng: Rng;
  private tick = 0;
  private goal = W / 2;
  private sleep = 0;
  private speed: number;
  private lapse: number;
  private skill: number;
  private bombAt: number;
  private fixed: MahaId | null;
  private merge: boolean;
  /** 现在在凑哪个终极。 */
  target: MahaId | null = null;

  constructor(seed: number, o: BotOpts = {}) {
    this.rng = makeRng(seed);
    this.speed = o.speed ?? BOT_SPEED;
    this.lapse = o.lapse ?? 0.04;
    this.skill = o.skill ?? 0.8;
    this.bombAt = o.bombAt ?? 0.4;
    this.fixed = o.plan ?? null;
    this.merge = o.merge ?? true;
  }

  /** 每步调一次，返回这一步交给 World.step 的 targetX。必要时会自己用道具。 */
  think(w: World): number {
    if (this.tick++ % DECIDE_EVERY === 0) {
      if (this.sleep > 0) this.sleep--;
      else if (this.rng.next() < this.lapse) this.sleep = 2 + this.rng.int(3);
      else this.decide(w);
    }
    const dx = this.goal - w.cart.x;
    const max = this.speed * DT;
    return w.cart.x + Math.max(-max, Math.min(max, dx));
  }

  private decide(w: World) {
    const cx = w.cart.x;
    let best = -Infinity;
    let bx = W / 2;
    let biting = 0;
    let near = 0;
    let big = false;
    for (const g of w.ghosts) {
      if (g.dead || g.enter || g.y < -10) continue;
      if (g.biting) biting++;
      if (g.y > WALL_Y - 260) near++;
      if ((g.elite || g.kind === 'boss') && g.y > 60) big = true;
      // 离墙越近越急；贴墙啃的最急，啃得疼的更急
      let v = g.y + (g.biting ? 500 + g.bite * 25 : 0);
      if (g.kind === 'lalten') v += 220;
      else if (g.kind === 'thooki') v += 260;
      else if (g.kind === 'boss') v += 150;
      if (g.elite) v += 120;
      if (g.hidden) v -= 150;
      v -= Math.abs(g.x - cx) * 0.55;
      if (v > best) {
        best = v;
        bx = g.x + g.vx * 0.25;
      }
    }
    for (const s of w.spits) {
      if (s.dead || s.kind === 'pod') continue;
      const v = s.y + 120 - Math.abs(s.x - cx) * 0.7;
      if (v > best) {
        best = v;
        bx = s.x + s.vx * 0.3;
      }
    }
    this.goal = Math.max(44, Math.min(W - 44, bx + (this.rng.next() - 0.5) * 26));
    if (this.bombAt <= 0) return;
    const f = w.wall / w.wallMax;
    const it = w.items;
    // 冰冻：墙边挤了一堆
    if (it.barf > 0 && w.freezeT <= 0 && (biting >= 3 || near >= 7)) w.useItem('barf');
    // 护墙：墙血不多了还在被啃
    else if (it.kavach > 0 && w.kavachT <= 0 && biting >= 1 && (f < 0.6 || biting >= 4))
      w.useItem('kavach');
    // 双倍火力：Boss、精英、大群
    if (it.josh > 0 && w.joshT <= 0 && (big || near >= 6)) w.useItem('josh');
    // 鞭炮：墙快塌了，墙边还挤着鬼；存多了就大方点
    if (it.ladi > 0) {
      const at = this.bombAt + (it.ladi > 1 ? 0.25 : 0);
      if ((f < at && (biting >= 3 || near >= 6)) || (f < at * 0.6 && near >= 2)) w.useItem('ladi');
    }
  }

  /** 现在该凑哪个终极：强制的 > 已经认准且还做得出来的 > 投入最多、离得最近的。 */
  private plan(w: World): MahaId | null {
    if (!this.merge) return null;
    const b = w.build;
    if (this.fixed && !b.maha[this.fixed]) return this.fixed;
    if (this.target) {
      const s = mergeStep(b, this.target);
      if (s && !s.blocked) return this.target;
      this.target = null;
    }
    // 先随便拿三张，再看手里的牌定方向
    if (w.picks < 3 && !this.fixed) return null;
    let best: MahaId | null = null;
    let bv = -Infinity;
    for (const m of MAHA_IDS) {
      const s = mergeStep(b, m);
      if (!s || s.blocked) continue;
      const v = s.invested * 1.5 - s.dist + this.rng.next();
      if (v > bv) {
        bv = v;
        best = m;
      }
    }
    this.target = best;
    return best;
  }

  /** 给一张卡打分。 */
  rate(w: World, c: Card, plan: MahaId | null = this.plan(w)): number {
    if (c.maha) return 1000;
    if (c.evo) return 500;
    const id = c.id as SkillId;
    let v = LIKE[id];
    const b = w.build;
    const have = lvOf(b, id);
    if (have > 0) v += 2.5;
    // 双倍卡：一张顶两张
    if (c.plus > 1) v += 3;
    const step = plan ? mergeStep(b, plan) : null;
    if (step) {
      const miss = step.missing.find((m) => m.id === id);
      if (miss) v += 14 + (miss.need - miss.have === 1 ? 4 : c.plus > 1 ? 5 : 0);
      else if (SKILLS[id].active && have === 0) {
        // 不在计划里的新主动技能：别把计划要用的格子占了
        const fresh = step.missing.filter(
          (m) => m.id in SKILLS && SKILLS[m.id as SkillId].active && m.have === 0,
        ).length;
        if (ACTIVE_SLOTS - activeCount(b) <= fresh) v -= 100;
        else v -= 3;
      }
    } else if (c.hint) v += c.hint.left <= 2 ? 4 : 1.5;
    // 墙血低的时候想回血
    const f = w.wall / w.wallMax;
    if (id === 'chai') v += f < 0.5 ? 12 : f < 0.8 ? 3 : 0;
    if (id === 'deewar') v += f < 0.5 ? 8 : f < 0.75 ? 2 : 0;
    if (id === 'lepa' && f < 0.75) v += 2;
    return v;
  }

  /** state === 'pick' 时调：选一张（必要时先用掉免费换卡）。 */
  pick(w: World) {
    const plan = this.plan(w);
    if (w.freeRerolls > 0 && plan && this.rng.next() < this.skill) {
      const step = mergeStep(w.build, plan);
      const useful = w.choices.some(
        (c) => c.evo || c.maha || step?.missing.some((m) => m.id === c.id),
      );
      if (!useful && step && step.dist > 0) w.reroll();
    }
    const cs = w.choices;
    let bi = 0;
    const merge = cs.findIndex((c) => c.evo || c.maha);
    if (merge >= 0) bi = cs.findIndex((c) => c.maha) >= 0 ? cs.findIndex((c) => c.maha) : merge;
    else if (this.rng.next() > this.skill) bi = this.rng.int(cs.length);
    else {
      let bv = -Infinity;
      for (let i = 0; i < cs.length; i++) {
        const v = this.rate(w, cs[i]!, plan) + this.rng.next() * 2;
        if (v > bv) {
          bv = v;
          bi = i;
        }
      }
    }
    w.choose(bi);
  }
}

export interface BotRun {
  world: World;
  /** 对局时间（秒，不含选卡）。 */
  secs: number;
  won: boolean;
  /** 合成了几个进化 / 终极。 */
  evos: number;
  mahas: number;
  /** 60 秒时已经选了几次卡（没打到 60 秒 = 结束时的次数）。 */
  picks60: number;
  /** 每 30 秒记一次分数（验证分数上限用）。 */
  marks: { t: number; score: number }[];
}

function run(w: World, bot: Bot, maxSecs: number): BotRun {
  const maxTicks = maxSecs / DT;
  let ticks = 0;
  let picks60 = -1;
  const marks: BotRun['marks'] = [];
  while (ticks < maxTicks) {
    if (w.state === 'pick') bot.pick(w);
    else if (w.state === 'play') {
      w.step(bot.think(w));
      ticks++;
      if (ticks === 3600) picks60 = w.picks;
      if (ticks % 1800 === 0) marks.push({ t: w.time, score: w.score });
    } else break;
  }
  marks.push({ t: w.time, score: w.finalScore() });
  return {
    world: w,
    secs: w.time,
    won: w.state === 'won',
    evos: evoCount(w.build),
    mahas: mahaCount(w.build),
    picks60: picks60 < 0 ? w.picks : picks60,
    marks,
  };
}

/** 让 bot 打第 n 关的第 attempt 次尝试。 */
export function botPlay(
  n: number,
  attempt: number,
  opts: BotOpts = {},
  loadout: Partial<Loadout> = {},
  maxSecs = 720,
): BotRun {
  const w = new World(makeStage(n), { loadout, cardSeed: mixSeed(n, attempt) });
  return run(w, new Bot(n * 131 + attempt, opts), maxSecs);
}

/** 让 bot 打无尽 / 好友对战，直到墙塌、限时到或超时。 */
export function botEndless(
  seed: number,
  opts: BotOpts = {},
  maxSecs = 3600,
  mode: EndlessMode = 'endless',
  timeLimit = 0,
): BotRun {
  const w = new World(null, { endless: makeEndless(seed, mode), cardSeed: seed, timeLimit });
  return { ...run(w, new Bot(seed, opts), maxSecs), won: false };
}

export interface CampaignRow {
  stage: number;
  attempts: number;
  stars: number;
  secs: number;
  score: number;
  won: boolean;
  /** 升了几级 / 一共选了几次卡（含合成、礼盒、开局）。 */
  level: number;
  picks: number;
  evos: number;
  mahas: number;
  /** 捡到并生效 / 用掉的道具总数。 */
  items: number;
  /** 打这一关时工坊一共多少级。 */
  shop: number;
}

/**
 * 让 bot 从 from 打到 to。upgrade = true 时带一份存档：每局结算金币、全花在工坊上
 * （抽样打的时候中间跳过的关按首通两星算金币）。打不过最多重试 maxTries 次。
 * run：第几遍（换一批种子）。每行记的是通过的那一次（或最后一次）。
 */
export function botCampaign(
  from = 1,
  to = MAX_STAGE,
  every = 1,
  maxTries = 12,
  opts: BotOpts = {},
  upgrade = true,
  run = 0,
) {
  const rows: CampaignRow[] = [];
  const save: BhootSave = newBhootSave();
  for (let n = from; n <= to; n += every) {
    if (upgrade) {
      for (let k = save.cleared + 1; k < n; k++) settle(save, k, true, 2, 1);
      autoBuy(save);
    }
    let attempts = 0;
    let r: BotRun;
    let shop = 0;
    do {
      attempts++;
      shop = save.levels.reduce((s, v) => s + v, 0);
      r = botPlay(n, attempts + run * 100, opts, upgrade ? loadoutOf(save) : {});
      if (upgrade) {
        settle(save, n, r.won, r.world.stars(), r.world.progress());
        autoBuy(save);
      }
    } while (!r.won && attempts < maxTries);
    const w = r.world;
    rows.push({
      stage: n,
      attempts,
      stars: w.stars(),
      secs: r.secs,
      score: w.finalScore(),
      won: r.won,
      level: w.level,
      picks: w.picks,
      evos: r.evos,
      mahas: r.mahas,
      items: Object.values(w.itemsUsed).reduce((s, v) => s + v, 0),
      shop,
    });
  }
  return rows;
}
