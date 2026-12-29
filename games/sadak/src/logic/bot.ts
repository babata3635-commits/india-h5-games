/**
 * 模拟玩家，用来调难度。只用免费资源：不买护盾、不买氮气，氮气只用自己攒的。
 *
 * 每隔几步看一次路：把“各车道中心、车道线（两车之间钻过去）、两边路肩”当候选位置，
 * 对每个候选估算前方 look 秒内会不会撞上车流 / 对手（按现在的车速把相遇时间算出来，打了灯的车按两条车道都占着算），
 * 挑代价最小的。然后用一个简单的比例控制把车开过去，弯道里按当前弯度预压方向。
 * 为了不像外挂：决定要过 react 秒才生效、目标位置带一点手抖、偶尔走神一小会儿、弯道的预压只估个八九成。
 * 氮气：前面一段路够直、够空就用。
 */
import { makeRng, type Rng } from '../../../_kit/src/td';
import { CENTRIFUGAL, DT, Race, STEER_RATE, VMAX, type Input, type Result } from './race';
import { MAX_STAGE, makeEndless, makeStage } from './stage';
import type { PickKind } from './things';

const ITEM_ORDER: PickKind[] = [
  'helmet',
  'bubble',
  'patakha',
  'bijli',
  'rocket',
  'mirchi',
  'battery',
  'chai',
];

const DECIDE_EVERY = 5;

export interface BotOpts {
  /** 反应时间（秒）：决定过这么久才生效。 */
  react?: number;
  /** 每次决定时走神的概率。 */
  lapse?: number;
  /** 目标位置的手抖（米）。 */
  noise?: number;
  /** 安全边距（米）：越大越保守。 */
  margin?: number;
  /** 往前看多少秒。 */
  look?: number;
  /** 用不用捡到的道具（默认用）。 */
  items?: boolean;
}

export class Bot {
  private rng: Rng;
  private tick = 0;
  /** 目标横向位置（米，相对路中心）。 */
  private goal = 0;
  private started = false;
  /** 还没生效的决定：[生效的 tick, 目标, 能不能开氮气]。 */
  private queue: [number, number, boolean][] = [];
  private canNitro = false;
  private sleep = 0;
  private out: Input = { steer: 0, nitro: false };
  private react: number;
  private lapse: number;
  private noise: number;
  private margin: number;
  private look: number;
  private items: boolean;

  constructor(seed: number, o: BotOpts = {}) {
    this.rng = makeRng(seed);
    this.react = o.react ?? 0.2;
    this.lapse = o.lapse ?? 0.03;
    this.noise = o.noise ?? 0.25;
    this.margin = o.margin ?? 0.35;
    this.look = o.look ?? 2.5;
    this.items = o.items ?? true;
  }

  /** 背包里的道具什么时候用（像个普通玩家：有就用，但不浪费）。 */
  private pickUse(r: Race): PickKind | undefined {
    if (!this.items || this.tick % 20 !== 0) return undefined;
    for (const k of ITEM_ORDER) {
      if (!r.canUse(k)) continue;
      if ((k === 'helmet' || k === 'bubble') && r.shield > 0) continue;
      if ((k === 'chai' || k === 'battery') && r.nitro > 1.6) continue;
      if ((k === 'mirchi' || k === 'rocket') && (r.nitroOn || r.player.crashed > 0)) continue;
      return k;
    }
    return undefined;
  }

  /** 每步调一次，返回这一步交给 Race.step 的输入。 */
  think(r: Race): Input {
    const p = r.player;
    const tr = r.track;
    if (!this.started) {
      this.started = true;
      this.goal = p.x * tr.halfW;
    }
    if (this.tick++ % DECIDE_EVERY === 0) {
      if (this.sleep > 0) this.sleep--;
      else if (this.rng.next() < this.lapse) this.sleep = 3 + this.rng.int(4);
      else this.decide(r);
    }
    while (this.queue.length && this.queue[0]![0] <= this.tick) {
      const q = this.queue.shift()!;
      this.goal = q[1];
      this.canNitro = q[2];
    }
    // 朝目标开；弯里预压（估得不太准）
    const k = p.speed / VMAX;
    const fling = tr.curveAt(p.z + p.speed * 0.1) * k * k * CENTRIFUGAL * 0.88;
    const want = (this.goal - p.x * tr.halfW) * 5 + fling;
    this.out.steer = Math.max(-1, Math.min(1, want / STEER_RATE));
    this.out.nitro = this.canNitro && r.charges >= 1 && !r.nitroOn && p.crashed <= 0 && !p.offroad;
    this.out.use = this.pickUse(r);
    return this.out;
  }

  private decide(r: Race) {
    const p = r.player;
    const tr = r.track;
    const hw = tr.halfW;
    const px = p.x * hw;
    const look = this.look;
    const lat = STEER_RATE * 0.75;
    const k = p.speed / VMAX;
    const fling = tr.curveAt(p.z + p.speed * 0.3) * k * k * CENTRIFUGAL;
    let best = Infinity;
    let bestX = px;
    // 候选：车道中心、车道线、两边路肩
    const total = tr.lanes * 2 + 1;
    for (let c = 0; c < total; c++) {
      let cx: number;
      if (c === total - 2) cx = -hw - 1;
      else if (c === total - 1) cx = hw + 1;
      else cx = -hw + ((c + 1) * hw) / tr.lanes;
      const shoulder = Math.abs(cx) > hw;
      const line = !shoulder && c % 2 === 1;
      let cost = Math.abs(cx - px) * 1.2 + (shoulder ? 70 : line ? 3 : 0) + Math.abs(cx / hw) * 2;
      // 往弯里靠比往外甩慢得多
      const inward = (cx - px) * fling < 0;
      const rate = Math.max(1.5, inward ? lat - Math.abs(fling) : lat + Math.abs(fling) * 0.5);
      const t = Math.min(
        r.scan(p, cx, look, rate, this.margin),
        r.scanRiders(p, cx, look, rate) * 1.5,
      );
      const near = 1 - Math.min(t, look) / look;
      cost += 500 * near * near;
      if (!shoulder && this.items && r.scanPickup(p, cx, look)) cost -= 8;
      if (cost < best) {
        best = cost;
        bestX = cx;
      }
    }
    // 氮气：前面 250 米够直、选中的路线是空的
    let straight = true;
    for (let d = 0; d <= 250 && straight; d += 25) straight = Math.abs(tr.curveAt(p.z + d)) < 2.6;
    const nitro = straight && best < 30;
    const goal = bestX + (this.rng.next() - 0.5) * 2 * this.noise;
    this.queue.push([this.tick + Math.round(this.react / DT), goal, nitro]);
  }
}

export interface BotRun {
  race: Race;
  result: Result | null;
  won: boolean;
}

function run(r: Race, bot: Bot, maxSecs: number, quitWhenHopeless: boolean): BotRun {
  const maxTicks = maxSecs / DT;
  let ticks = 0;
  while (r.state !== 'finished' && ticks++ < maxTicks) {
    r.step(bot.think(r));
    if (quitWhenHopeless && r.hopeless) break;
  }
  return { race: r, result: r.result, won: !!r.result?.cleared };
}

/** 让 bot 跑第 n 关的第 attempt 次尝试。已经有三个对手冲线（没戏了）就提前结束。 */
export function botPlay(n: number, attempt: number, opts: BotOpts = {}, maxSecs = 400): BotRun {
  return run(new Race(makeStage(n)), new Bot(n * 131 + attempt, opts), maxSecs, true);
}

/** 让 bot 跑无尽模式，直到时间用完或超时。 */
export function botEndless(seed: number, opts: BotOpts = {}, maxSecs = 1800): BotRun {
  return run(new Race(makeEndless(seed)), new Bot(seed, opts), maxSecs, false);
}

export interface CampaignRow {
  stage: number;
  attempts: number;
  stars: number;
  rank: number;
  secs: number;
  score: number;
  crashes: number;
  won: boolean;
}

export function botCampaign(
  from = 1,
  to = MAX_STAGE,
  every = 1,
  maxTries = 12,
  opts: BotOpts = {},
) {
  const rows: CampaignRow[] = [];
  for (let n = from; n <= to; n += every) {
    let attempts = 0;
    let r: BotRun;
    do {
      attempts++;
      r = botPlay(n, attempts, opts);
    } while (!r.won && attempts < maxTries);
    rows.push({
      stage: n,
      attempts,
      stars: r.result?.stars ?? 0,
      rank: r.result?.rank ?? 6,
      secs: r.race.time,
      score: r.race.score,
      crashes: r.race.stats.crashes,
      won: r.won,
    });
  }
  return rows;
}
