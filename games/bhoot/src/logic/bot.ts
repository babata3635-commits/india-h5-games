/**
 * 模拟玩家，用来调难度。只用免费资源：不复活、不买鞭炮、不付费换卡；
 * 开局送的那串鞭炮只在墙快塌、墙边挤满鬼的时候放。
 *
 * 走位：每隔几步挑一个“最该打的”目标（贴墙啃的 > 快到墙的 > 远的；提灯鬼、吐泡泡鬼加权；
 * 离炮车太远的打折），把炮车开到它正下方。为了不像外挂：手速封顶、目标点带手抖、偶尔走神。
 * 选卡：按一张固定的喜好表打分（已有的卡、能凑进化的卡加分），再掺一点随机。
 */
import { makeRng, mixSeed, type Rng } from '../../../_kit/src/td';
import { autoBuy, loadoutOf, newBhootSave, settle, type BhootSave } from './karkhana';
import { EVOS, EVO_IDS, lvOf, type Card, type SkillId } from './skills';
import { MAX_STAGE, makeEndless, makeStage } from './stage';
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
  /** 墙血低于这个比例、墙边又挤着鬼时放鞭炮；0 = 从不放。 */
  bombAt?: number;
}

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

  constructor(seed: number, o: BotOpts = {}) {
    this.rng = makeRng(seed);
    this.speed = o.speed ?? BOT_SPEED;
    this.lapse = o.lapse ?? 0.04;
    this.skill = o.skill ?? 0.75;
    this.bombAt = o.bombAt ?? 0.4;
  }

  /** 每步调一次，返回这一步交给 World.step 的 targetX。必要时会自己放鞭炮。 */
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
    for (const g of w.ghosts) {
      if (g.dead || g.enter || g.y < -10) continue;
      if (g.biting) biting++;
      // 离墙越近越急；贴墙啃的最急，啃得疼的更急
      let v = g.y + (g.biting ? 500 + g.bite * 25 : 0);
      if (g.kind === 'lalten') v += 220;
      else if (g.kind === 'thooki') v += 260;
      else if (g.kind === 'boss') v += 150;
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
    // 鞭炮：墙快塌了，墙边还挤着鬼
    if (w.bombs > 0 && this.bombAt > 0) {
      const f = w.wall / w.wallMax;
      let near = 0;
      for (const g of w.ghosts) if (g.y > WALL_Y - 260) near++;
      if ((f < this.bombAt && (biting >= 3 || near >= 6)) || (f < this.bombAt * 0.6 && near >= 2))
        w.useBomb();
    }
  }

  /** 给一张卡打分。 */
  rate(w: World, c: Card): number {
    if (c.evo) return 100;
    const id = c.id as SkillId;
    let v = LIKE[id];
    const b = w.build;
    if (lvOf(b, id) > 0) v += 2.5;
    for (const e of EVO_IDS) {
      if (b.evo[e]) continue;
      const { a, b: other } = EVOS[e];
      if (id === a && lvOf(b, a) >= 2) v += 2;
      if (id === other && lvOf(b, other) === 0 && lvOf(b, a) >= 3) v += 4;
    }
    // 墙血低的时候想回血
    const f = w.wall / w.wallMax;
    if (id === 'chai') v += f < 0.5 ? 9 : f < 0.8 ? 3 : 0;
    if (id === 'deewar') v += f < 0.5 ? 6 : f < 0.75 ? 2 : 0;
    if (id === 'lepa' && f < 0.75) v += 2;
    return v;
  }

  /** state === 'pick' 时调：选一张。 */
  pick(w: World) {
    const cs = w.choices;
    let bi = 0;
    if (this.rng.next() > this.skill) bi = this.rng.int(cs.length);
    else {
      let bv = -Infinity;
      for (let i = 0; i < cs.length; i++) {
        const v = this.rate(w, cs[i]!) + this.rng.next() * 2;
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
}

function run(w: World, bot: Bot, maxSecs: number): BotRun {
  const maxTicks = maxSecs / DT;
  let ticks = 0;
  while (ticks < maxTicks) {
    if (w.state === 'pick') bot.pick(w);
    else if (w.state === 'play') {
      w.step(bot.think(w));
      ticks++;
    } else break;
  }
  return { world: w, secs: w.time, won: w.state === 'won' };
}

/** 让 bot 打第 n 关的第 attempt 次尝试。 */
export function botPlay(
  n: number,
  attempt: number,
  opts: BotOpts = {},
  loadout: Partial<Loadout> = {},
  maxSecs = 420,
): BotRun {
  const w = new World(makeStage(n), { loadout, cardSeed: mixSeed(n, attempt) });
  return run(w, new Bot(n * 131 + attempt, opts), maxSecs);
}

/** 让 bot 打无尽模式，直到墙塌或超时。 */
export function botEndless(seed: number, opts: BotOpts = {}, maxSecs = 3600): BotRun {
  const w = new World(null, { endless: makeEndless(seed), cardSeed: seed });
  return { ...run(w, new Bot(seed, opts), maxSecs), won: false };
}

export interface CampaignRow {
  stage: number;
  attempts: number;
  stars: number;
  secs: number;
  score: number;
  won: boolean;
  level: number;
}

/**
 * 让 bot 从 from 打到 to。upgrade = true 时带一份存档：每局结算金币、全花在工坊上
 * （抽样打的时候中间跳过的关按首通一次算金币）。打不过最多重试 maxTries 次。
 */
export function botCampaign(
  from = 1,
  to = MAX_STAGE,
  every = 1,
  maxTries = 12,
  opts: BotOpts = {},
  upgrade = true,
) {
  const rows: CampaignRow[] = [];
  const save: BhootSave = newBhootSave();
  for (let n = from; n <= to; n += every) {
    if (upgrade) {
      for (let k = save.cleared + 1; k < n; k++) settle(save, k, true, 1, 1);
      autoBuy(save);
    }
    let attempts = 0;
    let r: BotRun;
    do {
      attempts++;
      r = botPlay(n, attempts, opts, upgrade ? loadoutOf(save) : {});
      if (upgrade) {
        settle(save, n, r.won, r.world.stars(), r.world.progress());
        autoBuy(save);
      }
    } while (!r.won && attempts < maxTries);
    rows.push({
      stage: n,
      attempts,
      stars: r.world.stars(),
      secs: r.secs,
      score: r.world.finalScore(),
      won: r.won,
      level: r.world.level,
    });
  }
  return rows;
}
