/**
 * 一局比赛的状态机（生涯追分 / 无尽 Super Over 共用）。
 *
 * 每一球三步：
 *   1. nextDelivery()  → AI 选球，返回 Delivery（渲染拿去画来球）；
 *   2. playShot(input) → 判定击球 + 模拟飞行/守备，返回 BallPlay（渲染拿去画击球后的过程；
 *                        如果 play.options 有两项，场景要问玩家“稳拿 n 分”还是“多抢一分”）；
 *   3. commit(choice)  → 结算这一球（跑分/出局/气势条/回合推进），返回 BallResult。
 *
 * Sun 道具对应：rebowl()（reroll）、revive()、useHint()；skip_level 不经过这里（场景直接记过关）。
 */
import {
  maxExitSpeed,
  resolveContact,
  timingWindows,
  type ContactResult,
  type Judgement,
  type ShotInput,
} from './batting';
import type { BatterStats } from './batters';
import { chooseField, pickPlan, summarize, type FieldPlan, type ShotRecord } from './bowlerAI';
import { createDelivery, type BowlerSpec, type Delivery, type DeliveryKind } from './delivery';
import { VENUES, type Fielder, type Venue } from './field';
import {
  fieldSkill,
  resolveFlight,
  runnerSpeed,
  type FlightResult,
  type RunOption,
} from './flight';
import { superOverLevel, type LevelConfig } from './levels';
import { isHot, newMomentum, updateMomentum, type Momentum } from './momentum';
import { makeRng, type Rng } from './rng';

export type MatchMode = 'career' | 'super';
export type MatchStatus = 'playing' | 'won' | 'all_out' | 'out_of_balls';
export type Dismissal = 'bowled' | 'lbw' | 'caught' | 'run_out';
export type Phase = 'ready' | 'bowled' | 'played';

export const MAX_REVIVES = 2;
export const HINT_BALLS = 6;

export interface MatchOptions {
  mode: MatchMode;
  /** 生涯：这一关的配置。Super Over：可以不传（按 over 自动生成）。 */
  level?: LevelConfig;
  batter: BatterStats;
  seed: number;
}

export interface BallPlay {
  delivery: Delivery;
  contact: ContactResult;
  /** 碰到球才有 */
  flight?: FlightResult;
  /** 跑分方案；长度 2 = 需要玩家选择（[稳, 抢]） */
  options: RunOption[];
  /** 这一球是否处在 hot streak（渲染层放慢动作 + 特效） */
  hot: boolean;
}

export interface BallResult {
  runs: number;
  out: Dismissal | null;
  boundary: 0 | 4 | 6;
  judgement: Judgement;
  /** 这一球刚点燃 hot streak */
  ignitedHot: boolean;
  status: MatchStatus;
  /** 这一球打完后一个 over 结束 */
  overEnded: boolean;
}

interface Snapshot {
  runs: number;
  ballsBowled: number;
  wicketsLeft: number;
  wicketsLost: number;
  fours: number;
  sixes: number;
  momentum: Momentum;
  hintBalls: number;
  historyLen: number;
  recentLen: number;
  kindsLen: number;
  overSetup: number;
}

export class Match {
  readonly mode: MatchMode;
  readonly batter: BatterStats;
  /** 当前生效的关卡配置（Super Over 每个 over 换一次） */
  level: LevelConfig;
  venue: Venue;
  runs = 0;
  ballsBowled = 0;
  wicketsLeft: number;
  wicketsLost = 0;
  fours = 0;
  sixes = 0;
  revives = 0;
  momentum: Momentum = newMomentum();
  /** 还有几球处于“已读出”状态（hint） */
  hintBalls = 0;
  /** 每球的记录：得分数字或 'W' */
  history: Array<number | 'W'> = [];
  /** 玩家最近的击球记录（AI 读倾向用） */
  recent: ShotRecord[] = [];
  phase: Phase = 'ready';
  bowler: BowlerSpec;
  field: FieldPlan;
  /** 当前这一球 */
  delivery: Delivery | null = null;
  play: BallPlay | null = null;
  last: BallResult | null = null;

  private rng: Rng;
  private kinds: DeliveryKind[] = [];
  private overSetup = -1;
  private snap: Snapshot | null = null;
  /** 已经重投过的那一球的序号（同一球只能重投一次） */
  private rebowledBall = -1;

  constructor(opts: MatchOptions) {
    this.mode = opts.mode;
    this.batter = opts.batter;
    this.rng = makeRng(opts.seed);
    this.level = opts.level ?? superOverLevel(0);
    this.venue = VENUES[this.level.venue];
    this.wicketsLeft = this.level.wickets;
    this.bowler = this.level.bowlers[0]!;
    this.field = this.setupOver(0);
  }

  // ───────── 只读信息 ─────────

  get over(): number {
    return Math.floor(this.ballsBowled / 6);
  }
  get ballInOver(): number {
    return this.ballsBowled % 6;
  }
  get ballsLeft(): number {
    return this.mode === 'super' ? Infinity : this.level.balls - this.ballsBowled;
  }
  get target(): number {
    return this.mode === 'super' ? Infinity : this.level.target;
  }
  get need(): number {
    return Math.max(0, this.target - this.runs);
  }
  /** 每 over 得分率 */
  get runRate(): number {
    return this.ballsBowled ? (this.runs * 6) / this.ballsBowled : 0;
  }
  get requiredRate(): number {
    return this.mode === 'career' && this.ballsLeft > 0 ? (this.need * 6) / this.ballsLeft : 0;
  }
  get hot(): boolean {
    return isHot(this.momentum);
  }
  get fielders(): readonly Fielder[] {
    return this.field.fielders;
  }
  /** 下一球/当前球是否已被 hint 读出 */
  get revealed(): boolean {
    return this.hintBalls > 0;
  }

  get status(): MatchStatus {
    if (this.mode === 'career' && this.runs >= this.level.target) return 'won';
    if (this.wicketsLeft <= 0) return 'all_out';
    if (this.mode === 'career' && this.ballsBowled >= this.level.balls) return 'out_of_balls';
    return 'playing';
  }

  // ───────── 每球流程 ─────────

  private setupOver(over: number): FieldPlan {
    if (this.mode === 'super' && over > 0) {
      this.level = superOverLevel(over, this.level.venue);
    }
    this.bowler = this.level.bowlers[over % this.level.bowlers.length]!;
    this.kinds = [];
    this.overSetup = over;
    const death =
      this.mode === 'career' && this.level.balls - over * 6 <= 6 && this.level.balls > 6;
    return chooseField(
      this.bowler,
      summarize(this.recent),
      { maxDeep: this.level.maxDeep, adapt: this.level.adapt, over, death },
      this.venue,
      this.rng,
    );
  }

  /** 这一球开始前阵型是否刚换过（UI 提示用） */
  get newOver(): boolean {
    return this.ballInOver === 0;
  }

  nextDelivery(): Delivery {
    if (this.phase !== 'ready') throw new Error(`nextDelivery in phase ${this.phase}`);
    if (this.status !== 'playing') throw new Error('match is over');
    this.snap = {
      runs: this.runs,
      ballsBowled: this.ballsBowled,
      wicketsLeft: this.wicketsLeft,
      wicketsLost: this.wicketsLost,
      fours: this.fours,
      sixes: this.sixes,
      momentum: { ...this.momentum },
      hintBalls: this.hintBalls,
      historyLen: this.history.length,
      recentLen: this.recent.length,
      kindsLen: this.kinds.length,
      overSetup: this.overSetup,
    };
    if (this.over !== this.overSetup) this.field = this.setupOver(this.over);
    const plan = pickPlan(
      this.bowler,
      summarize(this.recent),
      { adapt: this.level.adapt, lastKinds: this.kinds },
      this.rng,
    );
    const d = createDelivery(
      plan,
      this.bowler,
      this.venue,
      { timeScale: this.level.timeScale, speedFactor: this.level.speedFactor },
      this.rng,
    );
    this.kinds.push(d.kind);
    this.delivery = d;
    this.play = null;
    this.phase = 'bowled';
    return d;
  }

  /** input = null 表示不出手（leave）。 */
  playShot(input: ShotInput | null): BallPlay {
    if (this.phase !== 'bowled' || !this.delivery)
      throw new Error(`playShot in phase ${this.phase}`);
    const hot = this.hot;
    const contact = resolveContact(
      input,
      this.delivery,
      {
        windows: timingWindows(this.level.timing, this.batter.timing, hot),
        maxExit: maxExitSpeed(this.batter.power, hot),
        revealed: this.revealed,
      },
      this.rng,
    );
    let flight: FlightResult | undefined;
    if (contact.hit) {
      flight = resolveFlight(
        contact.hit,
        this.venue,
        this.field.fielders,
        fieldSkill(this.level.fieldSkill),
        { speed: runnerSpeed(this.batter.running) },
        this.rng,
      );
    }
    const options = flight && flight.kind !== 'caught' ? flight.runOptions : [];
    this.play = { delivery: this.delivery, contact, flight, options, hot };
    this.phase = 'played';
    return this.play;
  }

  /**
   * 结算。choice = play.options 的下标（默认 0 = 稳拿）。选了带风险的方案会掷一次 run out：
   * 被杀则只算已经跑完的分（少 1 分）并丢一个门。
   */
  commit(choice = 0): BallResult {
    if (this.phase !== 'played' || !this.play) throw new Error(`commit in phase ${this.phase}`);
    const { contact, flight, options } = this.play;
    let runs = 0;
    let out: Dismissal | null = null;
    let boundary: 0 | 4 | 6 = 0;
    if (contact.dismissal) out = contact.dismissal;
    else if (flight?.kind === 'caught') out = 'caught';
    else if (flight) {
      const opt = options[Math.min(Math.max(0, choice), options.length - 1)] ?? {
        runs: 0,
        risk: 0,
      };
      runs = opt.runs;
      if (flight.kind === 'six') boundary = 6;
      else if (flight.kind === 'four') boundary = 4;
      else if (opt.risk > 0 && this.rng() < opt.risk) {
        out = 'run_out';
        runs = Math.max(0, opt.runs - 1);
      }
    }

    this.runs += runs;
    this.ballsBowled += 1;
    if (boundary === 4) this.fours += 1;
    if (boundary === 6) this.sixes += 1;
    if (out) {
      this.wicketsLeft -= 1;
      this.wicketsLost += 1;
    }
    this.history.push(out ? 'W' : runs);
    if (contact.shot) {
      this.recent.push({
        shot: contact.shot,
        lofted: contact.lofted,
        dirDeg: contact.hit && contact.contact === 'middle' ? contact.hit.dirDeg : null,
        runs,
      });
    }
    const mo = updateMomentum(this.momentum, {
      judgement: contact.judgement,
      contact: contact.contact,
      runs,
      out: !!out,
    });
    this.momentum = mo.m;
    if (this.hintBalls > 0) this.hintBalls -= 1;
    this.phase = 'ready';
    this.last = {
      runs,
      out,
      boundary,
      judgement: contact.judgement,
      ignitedHot: mo.ignited,
      status: this.status,
      overEnded: this.ballsBowled % 6 === 0,
    };
    return this.last;
  }

  // ───────── Sun 道具 ─────────

  /** reroll：撤销刚打完的这一球（同一球只能撤销一次），之后重新投一颗新球。 */
  canRebowl(): boolean {
    return (
      this.phase === 'ready' &&
      this.snap !== null &&
      this.last !== null &&
      this.snap.ballsBowled !== this.rebowledBall &&
      this.status !== 'won'
    );
  }
  rebowl(): boolean {
    if (!this.canRebowl() || !this.snap) return false;
    const s = this.snap;
    this.runs = s.runs;
    this.ballsBowled = s.ballsBowled;
    this.wicketsLeft = s.wicketsLeft;
    this.wicketsLost = s.wicketsLost;
    this.fours = s.fours;
    this.sixes = s.sixes;
    this.momentum = { ...s.momentum };
    this.hintBalls = s.hintBalls;
    this.history.length = s.historyLen;
    this.recent.length = s.recentLen;
    this.kinds.length = Math.min(this.kinds.length, s.kindsLen);
    this.rebowledBall = s.ballsBowled;
    this.snap = null;
    this.last = null;
    this.play = null;
    this.delivery = null;
    return true;
  }

  /** revive：全部出局后多给 1 个门，每局最多 MAX_REVIVES 次。 */
  canRevive(): boolean {
    return this.status === 'all_out' && this.revives < MAX_REVIVES && this.ballsLeft > 0;
  }
  revive(): boolean {
    if (!this.canRevive()) return false;
    this.revives += 1;
    this.wicketsLeft = 1;
    this.snap = null;
    return true;
  }

  /** hint：接下来 HINT_BALLS 球提前显示球种和落点，并减轻横向变化对时机窗口的惩罚。 */
  useHint(): void {
    this.hintBalls += HINT_BALLS;
  }

  // ───────── 结算 ─────────

  /** 星级：过关 1 星；剩余球数达标 2 星；再加上不丢门 3 星。没过关 0。 */
  stars(): number {
    if (this.mode !== 'career' || this.status !== 'won') return 0;
    const fast = this.ballsLeft >= this.level.starBalls;
    if (fast && this.wicketsLost === 0) return 3;
    if (fast || this.wicketsLost === 0) return 2;
    return 1;
  }

  /** 上报给 SDK 的分数：生涯 level = 关卡号；Super Over level = 复活次数 + 1。 */
  sdkScore(): { score: number; level: number } {
    return {
      score: this.runs,
      level: this.mode === 'career' ? this.level.id : this.revives + 1,
    };
  }
}
