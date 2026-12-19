/**
 * Sadak Rush 的纯逻辑（不依赖 Phaser）：印度公路上的摩托车竞速。
 *
 * 坐标见 track.ts：z = 沿路距离（米），x = 横向位置（半路宽，±1 是路沿）。固定步长 DT = 1/60 秒，
 * 逻辑里不用 Math.random：同一关 + 同一串输入（每步的 steer、哪一步点了氮气）结果永远一样。
 * 速度一律是 米/秒；HUD 上显示 km/h 用 `race.kmh`（或 speed × KMH）。
 *
 * 两种模式共用这个类：
 * - 闯关（stage.endless = null）：玩家 + 5 个 AI 对手从起点跑到终点线，前三名算过关，第 1 / 2 / 3 名 = 3 / 2 / 1 星。
 * - 无尽（makeEndless）：没有对手，只有车流；倒计时走到 0 结束，过检查点加时间，路越往后车越多。
 *
 * 玩法要点：自动加速，玩家只管左右（steer -1…1）和点氮气。高速过弯会被甩向外侧，要往弯里压；
 * 开上路肩（|x| > 1）会掉速，在路肩上撞到路边的东西是重摔。撞车后有一小段硬直（转向变钝）和无敌（穿车）。
 * 氮气槽：随时间慢慢涨、贴着车流擦过（near miss）、跟在对手屁股后面吸尾流都会涨；满一格点一下加速 NITRO_TIME 秒。
 *
 * 分数很小、只和事件有关（方便服务端校验）：每 10 米 1 分 + 擦肩 15 + 用氮气 10 + 名次第一次升到更高每名 60
 * + 冲线奖励（1000 / 600 / 300）；无尽模式另加每个检查点 100。
 * 每秒上限：路程 ≤ 6.7、擦肩 ≤ 50（两次计分至少隔 0.3 秒）、氮气 ≤ 4，合计硬上限约 61 分/秒；
 * 实际（bot）闯关约 11 分/秒（最高 16）、无尽约 14 分/秒（最高 16）。一次性奖励：闯关最多 300 + 1000。
 *
 * 渲染层只需要：每帧调 step({ steer, nitro })，按 id 同步 riders / traffic，
 * 用 player.z / x / lean 和 track 画路，再把返回的事件拿去播音效和特效。
 */
import { makeRng, mixSeed, type Rng } from '../../../_kit/src/td';
import { SPRITES, Track, type SpriteKind, type TrackDef, type Zone } from './track';

export const DT = 1 / 60;
/** 米/秒 → km/h。 */
export const KMH = 3.6;
/** 玩家极速（米/秒）：180 km/h；氮气中 240 km/h。 */
export const VMAX = 50;
export const VMAX_NITRO = 240 / KMH;
/** 路肩上的极速（米/秒，约 80 km/h）。 */
export const V_OFFROAD = 22;
export const ACC = 14;
export const ACC_NITRO = 24;
/** 超过当前极速时每秒掉多少（氮气结束后、开上路肩时）。 */
export const DECEL_OVER = 6;
export const DECEL_OFFROAD = 20;
/** 打满方向时的横移速度（米/秒）。 */
export const STEER_RATE = 9;
/** 离心：横向被甩的速度 = curve × (速度 / VMAX)² × 这个系数（米/秒）。 */
export const CENTRIFUGAL = 1;
/** 坡度对加速度的影响（米/秒² 每 100% 坡度）。 */
export const HILL_K = 6;
/** 起跑线：玩家出发时的 z。对手排在前面，每人隔 GRID_GAP 米。 */
export const START_Z = 40;
export const GRID_GAP = 7;
/** 倒计时秒数：依次发 countdown 3 / 2 / 1，然后 go。 */
export const COUNTDOWN = 3;

export const MAX_CHARGES = 3;
export const NITRO_TIME = 2.5;
/** 氮气槽怎么涨（单位：格）。 */
export const NITRO_FILL = {
  perSec: 1 / 40,
  nearMiss: 0.34,
  draftPerSec: 0.15,
  overtake: 0.25,
} as const;
/** 撞车：硬直秒数（转向 × STUN_STEER、加速变慢）和无敌秒数（从撞的那一刻算）。 */
export const STUN = 1;
export const STUN_HARD = 1.2;
export const STUN_STEER = 0.3;
export const INVULN = 2.2;
/** 护盾挡掉一次之后的无敌秒数。 */
export const INVULN_SHIELD = 1.2;
/** 擦肩：超车那一刻两车边到边的间隙小于这么多米、车速够快才算。 */
export const NEAR_GAP = 1;
export const NEAR_SPEED = 100 / KMH;
/** 尾流：对手在正前方 DRAFT_MIN…DRAFT_MAX 米、横向差不到 DRAFT_W 米。 */
export const DRAFT_MIN = 3;
export const DRAFT_MAX = 22;
export const DRAFT_W = 1.3;
/** 车流变道：先打灯这么多秒再动，横移速度（米/秒）。 */
export const BLINK_TIME = 1;
export const LANE_CHANGE_RATE = 2.2;
/** 闯关：五个对手都到了之后再等这么多秒，玩家还没到就算没完成。 */
export const DNF_GRACE = 10;

export const SCORE = {
  /** 每多少米 1 分。 */
  metersPerPoint: 10,
  nearMiss: 15,
  /** 两次擦肩计分的最小间隔（秒）。 */
  nearMissGap: 0.3,
  nitro: 10,
  /** 名次第一次升到更高：每升一名。 */
  overtake: 60,
  /** 冲线奖励：第 1 / 2 / 3 名。 */
  finish: [1000, 600, 300],
  checkpoint: 100,
} as const;

export type VehicleKind = 'car' | 'auto' | 'tempo' | 'truck' | 'bus' | 'tractor';
/** 车的尺寸（米）和正常车速（km/h）。bike = 玩家和对手的摩托。slow = 喜欢靠左（慢车道）的程度 0–1。 */
export const KINDS: Record<
  VehicleKind | 'bike',
  { w: number; len: number; vLo: number; vHi: number; slow: number; desc: string }
> = {
  bike: { w: 0.7, len: 2.1, vLo: 0, vHi: 240, slow: 0, desc: '摩托车（玩家 / 对手）' },
  car: { w: 1.8, len: 4.2, vLo: 70, vHi: 100, slow: 0, desc: '小轿车：车流里最快的' },
  auto: { w: 1.4, len: 2.8, vLo: 35, vHi: 50, slow: 0.8, desc: '三轮嘟嘟车：又小又慢' },
  tempo: { w: 1.9, len: 5, vLo: 50, vHi: 70, slow: 0.4, desc: '小货车' },
  truck: { w: 2.3, len: 9, vLo: 45, vHi: 65, slow: 0.5, desc: '彩绘大卡车' },
  bus: { w: 2.3, len: 11, vLo: 55, vHi: 80, slow: 0.2, desc: '长途大巴' },
  tractor: { w: 2.1, len: 6.5, vLo: 28, vHi: 40, slow: 1, desc: '拖拉机带拖斗：最慢' },
};
const BIKE = KINDS.bike;
/** 碰撞判定比画面略宽容（米）。 */
const HIT_SLACK = 0.15;

export interface TrafficDef {
  /** 每公里多少辆（所有车道合计）。 */
  density: number;
  /** 车速倍数。 */
  speed: number;
  /** 各车型的权重。 */
  kinds: Partial<Record<VehicleKind, number>>;
  /** 变道有多勤：0 = 从不变道，1 = 每辆车大约每 8 秒考虑一次。 */
  laneChange: number;
  /** 无尽模式：每过一个检查点密度加多少、封顶多少。 */
  grow?: number;
  cap?: number;
}
export interface RivalDef {
  name: string;
  /** 配色编号 1–7（0 留给玩家）。 */
  color: number;
  /** 极速（米/秒）。 */
  top: number;
  /** 过弯水平 0–1：越高弯里掉速越少、越不容易被甩出去。 */
  corner: number;
  /** 反应时间（秒）：越大看得越近。 */
  react: number;
  /** 每次做决定（一秒 10 次）走神的概率；走神时不看路，容易撞。 */
  mistake: number;
  /** 这一关的冠军对手（第 10、20… 关）。 */
  boss?: boolean;
}
export interface EndlessDef {
  /** 开局给多少秒。 */
  startTime: number;
  /** 第 i 个检查点加 max(bonusMin, bonus - bonusDecay × i) 秒。 */
  bonus: number;
  bonusDecay: number;
  bonusMin: number;
}
export interface StageDef {
  n: number;
  seed: number;
  track: TrackDef;
  traffic: TrafficDef;
  /** 闯关 5 个；无尽为空。 */
  rivals: RivalDef[];
  /** 橡皮筋强度 0–1：对手落后时最多快 5% × 它，领先时最多慢 7% × 它。 */
  rubber: number;
  /** 冠军对手的名字（没有就是 null）。 */
  boss: string | null;
  endless: EndlessDef | null;
}

export interface Rider {
  /** 0 = 玩家，1–5 = 对手。 */
  id: number;
  name: string;
  color: number;
  isPlayer: boolean;
  boss: boolean;
  z: number;
  x: number;
  /** 米/秒。 */
  speed: number;
  /** 车身倾斜 -1…1（负 = 往左压），给立绘用。 */
  lean: number;
  /** 撞车硬直还剩多少秒（> 0 = 正在晃）。 */
  crashed: number;
  /** 无敌还剩多少秒（渲染层可以闪烁）。 */
  invuln: number;
  /** 当前名次 1–6。 */
  rank: number;
  /** 冲线时的比赛用时（秒）；没到是 null。玩家冲线后，还没到的对手会填上估算值。 */
  finishTime: number | null;
  nitro: boolean;
  offroad: boolean;
}
export interface Vehicle {
  id: number;
  kind: VehicleKind;
  z: number;
  x: number;
  /** 米/秒。 */
  speed: number;
  /** 转向灯：-1 打左灯，1 打右灯，0 没打。打灯 BLINK_TIME 秒后才开始横移，移完才灭。 */
  blink: -1 | 0 | 1;
  /** 以下渲染层用不到。 */
  cruise: number;
  lane: number;
  toLane: number;
  lcT: number;
  lcCd: number;
  passed: boolean;
}
export interface Input {
  /** -1（左）… 1（右）。 */
  steer: number;
  /** 这一步点了氮气。 */
  nitro?: boolean;
}
export interface Result {
  /** 闯关 1–6；无尽是 0。 */
  rank: number;
  stars: number;
  cleared: boolean;
  /** 比赛用时（秒）。 */
  time: number;
  /** 跑了多少米。 */
  distance: number;
  score: number;
  /** 闯关：对手都到了很久玩家还没到。 */
  dnf: boolean;
}

export type Ev =
  | { t: 'countdown'; n: number }
  | { t: 'go' }
  /** 撞车。rider = 谁撞了（0 = 玩家）；what = 撞上的车型 / 路边物体；hard = 路边重摔。 */
  | {
      t: 'crash';
      rider: number;
      with: 'traffic' | 'roadside';
      what: VehicleKind | SpriteKind;
      otherId: number;
      hard: boolean;
    }
  /** 玩家的护盾挡掉了一次撞车。 */
  | { t: 'shieldPop'; with: 'traffic' | 'roadside'; what: VehicleKind | SpriteKind; left: number }
  /** 两个车手蹭了一下：后面那个（rear）掉一点速度、晃一下。 */
  | { t: 'bump'; rear: number; front: number }
  /** 玩家贴着一辆车超了过去。side = 那辆车在玩家哪一侧；scored = 这次有没有计分。 */
  | { t: 'nearMiss'; id: number; side: -1 | 1; combo: number; scored: boolean }
  /** 玩家超过了一个对手。 */
  | { t: 'overtake'; rider: number; rank: number }
  /** 玩家被一个对手超了。 */
  | { t: 'overtaken'; rider: number; rank: number }
  | { t: 'rankChange'; from: number; to: number }
  | { t: 'nitroOn'; left: number }
  | { t: 'nitroOff' }
  /** 氮气又攒满了一格。 */
  | { t: 'nitroReady'; charges: number }
  | { t: 'draft'; on: boolean; rider: number }
  | { t: 'offroad'; on: boolean }
  /** 前方一辆车开始打灯准备变道（只发玩家前方 300 米内的）。 */
  | { t: 'laneChange'; id: number; dir: -1 | 1 }
  /** 有车手冲线。 */
  | { t: 'finishLine'; rider: number; rank: number; time: number }
  /** 比赛结束（玩家冲线 / 没完成）。 */
  | { t: 'finished'; rank: number; stars: number; time: number; dnf: boolean }
  /** 无尽：过检查点。 */
  | { t: 'checkpoint'; index: number; bonus: number; timeLeft: number; zone: Zone }
  /** 无尽：只剩 10 秒。 */
  | { t: 'timeLow' }
  | { t: 'timeUp'; distance: number };

interface RivalAI {
  def: RivalDef;
  /** 想去的横向位置（米，相对路中心）。 */
  goal: number;
  pick: number;
  /** 走神还剩多少秒。 */
  blind: number;
  /** 被挡住时要降到的速度。 */
  brakeTo: number;
  /** 起跑反应：这个时间之后才给油。 */
  launch: number;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const NO_INPUT: Input = { steer: 0 };

/** 朝极速加速：越接近极速加得越慢。 */
function accel(v: number, cap: number, acc: number) {
  if (cap <= 0) return 0;
  const k = v / cap;
  return Math.min(cap, v + acc * (1 - 0.92 * k * k) * DT);
}

/** 第几名拿几颗星。 */
export function starsFor(rank: number) {
  return rank === 1 ? 3 : rank === 2 ? 2 : rank === 3 ? 1 : 0;
}

export class Race {
  readonly track: Track;
  readonly mode: 'race' | 'endless';
  state: 'countdown' | 'race' | 'finished' = 'countdown';
  /** 比赛用时（秒），go 之后才开始走。 */
  time = 0;
  /** 倒计时还剩多少秒。 */
  countdown = COUNTDOWN;
  tick = 0;
  /** 玩家 + 对手；riders[0] 永远是玩家，下标 = id。 */
  readonly riders: Rider[] = [];
  readonly player: Rider;
  /** 路上的车，按 z 从小到大排好。 */
  traffic: Vehicle[] = [];
  /** 氮气槽：0…MAX_CHARGES 格（带小数）。 */
  nitro = 1;
  /** 氮气还能烧多少秒。 */
  nitroTime = 0;
  shield = 0;
  drafting = false;
  /** 被离心力甩的程度 -1…1（正 = 正在被往右甩），可以拿来做侧滑特效。 */
  drift = 0;
  /** 连续擦肩次数（撞车清零）。 */
  combo = 0;
  /** 事件分（不含路程分）；总分看 score。 */
  points = 0;
  bestRank: number;
  stats = { crashes: 0, nearMisses: 0, overtakes: 0, nitroUses: 0, shields: 0, topSpeed: 0 };
  result: Result | null = null;
  /** 无尽：剩余时间、下一个检查点是第几个。 */
  timeLeft = 0;
  checkpoint = 0;

  /** scan / scanRiders 找到的那个障碍的车速（米/秒）。 */
  scanSpeed = 0;

  private rng: Rng;
  private ais: RivalAI[] = [];
  private nextId = 1;
  private lastNear = -1;
  private bumpCd = 0;
  /** 对手 i 现在是不是排在玩家前面。 */
  private ahead: boolean[] = [];
  /** 车流已经铺到哪儿了（无尽）。 */
  private spawnedTo = 0;
  private spawnChunk = 0;

  constructor(readonly stage: StageDef) {
    this.track = new Track(stage.track);
    this.mode = stage.endless ? 'endless' : 'race';
    this.rng = makeRng(mixSeed(stage.seed, 0xace));
    const tr = this.track;
    const rivals = this.mode === 'race' ? stage.rivals : [];
    this.player = this.makeRider(0, 'You', 0, false, START_Z, tr.laneX(0));
    rivals.forEach((d, i) => {
      // 发车格：对手排在玩家前面，一条车道一个，错开
      this.makeRider(
        i + 1,
        d.name,
        d.color,
        !!d.boss,
        START_Z + GRID_GAP * (i + 1),
        tr.laneX((i + 1) % tr.lanes),
      );
      this.ais.push({
        def: d,
        goal: tr.laneX((i + 1) % tr.lanes) * tr.halfW,
        pick: 0,
        blind: 0,
        brakeTo: Infinity,
        launch: 0.05 + d.react * 0.5,
      });
      this.ahead.push(true);
    });
    this.bestRank = this.riders.length;
    this.riders.forEach((r, i) => (r.rank = this.riders.length - i));
    if (stage.endless) {
      this.timeLeft = stage.endless.startTime;
      this.spawnedTo = START_Z + 90;
      this.streamTraffic();
    } else {
      this.spawnTraffic(START_Z + 90, tr.length - 30, stage.traffic.density, this.rng);
    }
  }

  // ———————————————————— 对外 ————————————————————

  /** 玩家车速（km/h，取整），HUD 用。 */
  get kmh() {
    return Math.round(this.player.speed * KMH);
  }
  /** 玩家当前名次（无尽模式恒为 1）。 */
  get rank() {
    return this.player.rank;
  }
  /** 玩家从起跑线跑了多少米。 */
  get distance() {
    return Math.max(0, this.player.z - START_Z);
  }
  /** 当前总分 = 事件分 + 路程分；结束后停在结算那一刻。 */
  get score() {
    if (this.result) return this.result.score;
    return this.points + Math.floor(this.distance / SCORE.metersPerPoint);
  }
  /** 闯关：赛程进度 0–1。 */
  get progress() {
    return this.mode === 'race' ? clamp(this.distance / (this.track.finishZ - START_Z), 0, 1) : 0;
  }
  /** 满了几格氮气。 */
  get charges() {
    return Math.floor(this.nitro + 1e-9);
  }
  get nitroOn() {
    return this.nitroTime > 0;
  }
  /** 已经有三个对手冲线了：这一局不可能过关了（渲染层可以提示，sim 用来提前结束）。 */
  get hopeless() {
    let n = 0;
    for (let i = 1; i < this.riders.length; i++) if (this.riders[i]!.finishTime !== null) n++;
    return this.mode === 'race' && n >= 3;
  }

  /** 买氮气（Sun）：直接加 n 格，最多 MAX_CHARGES。返回实际加了多少格。 */
  addNitro(n = 1) {
    const before = this.nitro;
    this.nitro = Math.min(MAX_CHARGES, this.nitro + n);
    return this.nitro - before;
  }
  /** 买护盾（Sun）：挡掉接下来的 n 次撞车（车流 / 路边；对手之间的蹭不算）。 */
  addShield(n = 1) {
    this.shield += n;
  }

  /** 无尽模式时间到之后续命（Sun 复活）：加 sec 秒，比赛接着跑。只在无尽且已结束时有效。 */
  addTime(sec: number) {
    if (this.mode !== 'endless' || this.state !== 'finished') return false;
    this.timeLeft = sec;
    this.state = 'race';
    this.result = null;
    this.player.invuln = INVULN;
    return true;
  }

  /** 推进一步（1/60 秒）。返回这一步发生的事件。 */
  step(input: Input = NO_INPUT): Ev[] {
    const ev: Ev[] = [];
    this.tick++;
    if (this.state === 'countdown') {
      if (this.tick === 1) ev.push({ t: 'countdown', n: COUNTDOWN });
      const before = Math.ceil(this.countdown - 1e-9);
      this.countdown -= DT;
      const now = Math.ceil(this.countdown - 1e-9);
      if (now <= 0) {
        this.countdown = 0;
        this.state = 'race';
        ev.push({ t: 'go' });
      } else if (now !== before) ev.push({ t: 'countdown', n: now });
      return ev;
    }
    if (this.state === 'finished') {
      this.coast();
      return ev;
    }
    this.time += DT;
    if (this.mode === 'endless') this.streamTraffic();
    const steer = Number.isFinite(input.steer) ? clamp(input.steer, -1, 1) : 0;
    this.stepPlayer(steer, !!input.nitro, ev);
    for (let i = 0; i < this.ais.length; i++) this.stepRival(this.riders[i + 1]!, this.ais[i]!);
    this.stepTraffic(ev);
    this.collide(ev);
    this.passing(ev);
    this.fillNitro(ev);
    this.ranking(ev);
    if (this.mode === 'endless') this.stepEndless(ev);
    else this.finishing(ev);
    return ev;
  }

  // ———————————————————— 玩家 ————————————————————

  private makeRider(
    id: number,
    name: string,
    color: number,
    boss: boolean,
    z: number,
    x: number,
  ): Rider {
    const r: Rider = {
      id,
      name,
      color,
      isPlayer: id === 0,
      boss,
      z,
      x,
      speed: 0,
      lean: 0,
      crashed: 0,
      invuln: 0,
      rank: 1,
      finishTime: null,
      nitro: false,
      offroad: false,
    };
    this.riders.push(r);
    return r;
  }

  private stepPlayer(steer: number, tap: boolean, ev: Ev[]) {
    const p = this.player;
    const tr = this.track;
    if (p.crashed > 0) p.crashed = Math.max(0, p.crashed - DT);
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - DT);
    // 氮气
    if (tap && this.nitroTime <= 0 && this.nitro >= 1 - 1e-9 && p.crashed <= 0) {
      this.nitro = Math.max(0, this.nitro - 1);
      this.nitroTime = NITRO_TIME;
      this.points += SCORE.nitro;
      this.stats.nitroUses++;
      p.nitro = true;
      ev.push({ t: 'nitroOn', left: this.charges });
    } else if (this.nitroTime > 0) {
      this.nitroTime -= DT;
      if (this.nitroTime <= 0) {
        this.nitroTime = 0;
        p.nitro = false;
        ev.push({ t: 'nitroOff' });
      }
    }
    // 速度
    const off = Math.abs(p.x) > 1;
    if (off !== p.offroad) {
      p.offroad = off;
      ev.push({ t: 'offroad', on: off });
    }
    const boost = this.nitroTime > 0;
    let cap = off ? V_OFFROAD : VMAX;
    if (boost) cap = off ? V_OFFROAD * 1.35 : VMAX_NITRO;
    else if (this.drafting) cap *= 1.04;
    if (p.speed <= cap) {
      const a = (boost ? ACC_NITRO : ACC) * (p.crashed > 0 ? 0.3 : 1) * (this.drafting ? 1.15 : 1);
      p.speed = accel(p.speed, cap, a);
    } else p.speed = Math.max(cap, p.speed - (off ? DECEL_OFFROAD : DECEL_OVER) * DT);
    if (p.speed > 5) p.speed = Math.max(5, p.speed - tr.slopeAt(p.z) * HILL_K * DT);
    if (p.speed > this.stats.topSpeed) this.stats.topSpeed = p.speed;
    // 横向：车身倾斜跟着手走（有一点惯性），再减去离心
    const want = steer * (p.crashed > 0 ? STUN_STEER : 1);
    p.lean += (want - p.lean) * Math.min(1, DT * 12);
    const k = p.speed / VMAX;
    const fling = tr.curveAt(p.z) * k * k * CENTRIFUGAL;
    this.drift = clamp(fling / STEER_RATE, -1, 1);
    const lat = p.lean * STEER_RATE * Math.min(1, p.speed / 12) - fling;
    p.x = clamp(p.x + (lat / tr.halfW) * DT, -tr.xLimit, tr.xLimit);
    p.z += p.speed * DT;
  }

  private fillNitro(ev: Ev[]) {
    const before = this.charges;
    this.nitro = Math.min(
      MAX_CHARGES,
      this.nitro + (NITRO_FILL.perSec + (this.drafting ? NITRO_FILL.draftPerSec : 0)) * DT,
    );
    if (this.charges > before) ev.push({ t: 'nitroReady', charges: this.charges });
  }

  /** 一次性加氮气（擦肩、超车），满格时发 nitroReady。 */
  private gainNitro(n: number, ev: Ev[]) {
    const before = this.charges;
    this.nitro = Math.min(MAX_CHARGES, this.nitro + n);
    if (this.charges > before) ev.push({ t: 'nitroReady', charges: this.charges });
  }

  // ———————————————————— 对手 ————————————————————

  private stepRival(r: Rider, ai: RivalAI) {
    const tr = this.track;
    const d = ai.def;
    if (r.crashed > 0) r.crashed = Math.max(0, r.crashed - DT);
    if (r.invuln > 0) r.invuln = Math.max(0, r.invuln - DT);
    if (ai.blind > 0) ai.blind -= DT;
    else if ((this.tick + r.id * 2) % 6 === 0) this.decideRival(r, ai);
    const curve = tr.curveAt(r.z + r.speed * 0.4);
    // 橡皮筋：落后玩家时稍快，领先很多时稍慢，都是慢慢变的
    const gap = this.player.z - r.z;
    const rb =
      gap > 0
        ? 1 + 0.05 * this.stage.rubber * clamp((gap - 40) / 200, 0, 1)
        : 1 - 0.07 * this.stage.rubber * clamp((-gap - 60) / 250, 0, 1);
    const cf = 1 - (1 - d.corner) * 0.3 * Math.min(1, Math.abs(curve) / 6);
    let target = Math.min(d.top * rb * cf, ai.brakeTo);
    if (r.z >= tr.finishZ || this.time < ai.launch) target = 0;
    if (r.speed > target) r.speed = Math.max(target, r.speed - 12 * DT);
    else r.speed = accel(r.speed, target, 12 * (r.crashed > 0 ? 0.3 : 1));
    if (r.speed > 5) r.speed = Math.max(5, r.speed - tr.slopeAt(r.z) * HILL_K * DT);
    // 横向：朝目标车道靠，弯里被甩一点（过弯水平越高甩得越少）
    const latMax = 6.5 * (0.7 + 0.3 * d.corner) * Math.min(1, r.speed / 12);
    const want = clamp((ai.goal - r.x * tr.halfW) * 3.5, -latMax, latMax);
    const k = r.speed / VMAX;
    const fling = tr.curveAt(r.z) * k * k * CENTRIFUGAL * (1 - d.corner) * 0.5;
    const edge = 1 - 0.6 / tr.halfW;
    r.x = clamp(r.x + ((want - fling) / tr.halfW) * DT, -edge, edge);
    r.lean += (want / 6.5 - r.lean) * Math.min(1, DT * 8);
    r.z = Math.min(r.z + r.speed * DT, tr.length - 5);
  }

  /** 对手每 0.1 秒看一次路：和 bot 一样在“车道中心 / 车道线”里挑一条最不容易撞的线，实在躲不开就减速。 */
  private decideRival(r: Rider, ai: RivalAI) {
    const tr = this.track;
    const d = ai.def;
    if (this.rng.next() < d.mistake) {
      ai.blind = this.rng.range(0.5, 1.1);
      return;
    }
    const hw = tr.halfW;
    const look = 1.7 - d.react;
    const lat = 6.5 * (0.7 + 0.3 * d.corner) * 0.8;
    let best = Infinity;
    let bestT = Infinity;
    let bestV = 0;
    const total = tr.lanes * 2 - 1;
    for (let c = 0; c < total; c++) {
      const cx = -hw + ((c + 1) * hw) / tr.lanes;
      const t = Math.min(this.scan(r, cx, look, lat, 0.3), this.scanRiders(r, cx, look, lat));
      const v = this.scanSpeed;
      const near = 1 - Math.min(t, look) / look;
      // 稍微偏好不动、偏好车道中心
      const cost = Math.abs(cx - ai.goal) * 1.5 + (c % 2 ? 4 : 0) + 500 * near * near;
      if (cost < best) {
        best = cost;
        bestT = t;
        bestV = v;
        ai.pick = cx;
      }
    }
    ai.goal = ai.pick;
    // 躲不开：来得及的话刹到和前车一样快
    ai.brakeTo = bestV < r.speed && bestT < (r.speed - bestV) / 12 + 0.4 ? bestV * 0.95 : Infinity;
  }

  /**
   * AI / bot 看路用：车手 r 从现在的位置朝横向 cx（米，相对路中心）靠过去，按现在的车速，
   * 最早多少秒后会撞上车流里的车（看 look 秒以内；撞不上返回 Infinity）。
   * lat = 横移速度（米/秒），margin = 额外留的边距（米）。打了灯 / 正在变道的车按两条车道都占着算。
   * 撞上的那辆车的车速记在 scanSpeed 里。
   */
  scan(r: Rider, cx: number, look: number, lat: number, margin: number): number {
    const tr = this.track;
    const hw = tr.halfW;
    const list = this.traffic;
    const px = r.x * hw;
    const horizon = Math.max(45, r.speed * look);
    let first = Infinity;
    this.scanSpeed = 0;
    for (let i = this.lowerBound(r.z - 8); i < list.length; i++) {
      const v = list[i]!;
      const K = KINDS[v.kind];
      const half = (K.len + BIKE.len) / 2;
      const dz = v.z - r.z;
      if (dz < -half) continue;
      if (dz > horizon) break;
      const closing = r.speed - v.speed;
      const gap = dz - half;
      let tA = 0;
      if (gap > 0) {
        if (closing < 0.5) continue;
        tA = gap / closing;
        if (tA > look || tA >= first) continue;
      }
      const tE = closing > 0.5 ? (dz + half + 1) / closing : tA + 0.5;
      const need = (K.w + BIKE.w) / 2 - HIT_SLACK + margin;
      const vx = v.x * hw;
      const tx = v.toLane !== v.lane ? tr.laneX(v.toLane) * hw : vx;
      const lo = Math.min(vx, tx) - need;
      const hi = Math.max(vx, tx) + need;
      const mA = px + clamp(cx - px, -lat * tA, lat * tA);
      const mE = px + clamp(cx - px, -lat * tE, lat * tE);
      if (
        (mA > lo && mA < hi) ||
        (mE > lo && mE < hi) ||
        (mA <= lo && mE >= hi) ||
        (mE <= lo && mA >= hi)
      ) {
        first = tA;
        this.scanSpeed = v.speed;
      }
    }
    return first;
  }

  /** 同 scan，但看的是别的车手（追上去会蹭到的）。撞不上时不改 scanSpeed。 */
  scanRiders(r: Rider, cx: number, look: number, lat: number): number {
    const hw = this.track.halfW;
    const px = r.x * hw;
    let first = Infinity;
    for (const o of this.riders) {
      if (o === r) continue;
      const dz = o.z - r.z;
      const closing = r.speed - o.speed;
      if (dz < -2 || closing < 1) continue;
      const tA = Math.max(0, dz - 2.5) / closing;
      if (tA > look || tA >= first) continue;
      const m = px + clamp(cx - px, -lat * tA, lat * tA);
      if (Math.abs(m - o.x * hw) < 1.1) {
        first = tA;
        this.scanSpeed = o.speed;
      }
    }
    return first;
  }

  // ———————————————————— 车流 ————————————————————

  /** traffic 里第一个 z ≥ 给定值的下标。 */
  private lowerBound(z: number) {
    const list = this.traffic;
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid]!.z < z) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** 在 [z0, z1) 铺车：间距随机，慢车靠左，旁边车道刚铺过的地方不铺（免得并排堵死）。 */
  private spawnTraffic(z0: number, z1: number, density: number, rng: Rng) {
    const def = this.stage.traffic;
    const tr = this.track;
    if (density <= 0) return;
    const kinds = Object.keys(def.kinds) as VehicleKind[];
    const weights = kinds.map((k) => def.kinds[k] ?? 0);
    if (!kinds.length) return;
    const gap = 1000 / density;
    const last: number[] = new Array<number>(tr.lanes).fill(-Infinity);
    // 无尽：前一块开过来的车可能已经在这儿了
    for (let i = this.lowerBound(z0 - 30); i < this.traffic.length; i++) {
      const o = this.traffic[i]!;
      if (o.z > last[o.lane]!) last[o.lane] = o.z;
    }
    for (let z = z0 + rng.next() * gap; z < z1; z += gap * rng.range(0.4, 1.6)) {
      const kind = kinds[rng.weighted(weights)]!;
      const K = KINDS[kind];
      const u = rng.next();
      const pos = clamp(u * (1 - K.slow) + u * u * K.slow, 0, 0.999);
      let lane = Math.floor(pos * tr.lanes);
      const jitter = rng.next();
      let ok = false;
      for (let t = 0; t < tr.lanes && !ok; t++) {
        const L = (lane + t) % tr.lanes;
        ok =
          z - last[L]! >= 28 &&
          (L === 0 || z - last[L - 1]! >= 14) &&
          (L === tr.lanes - 1 || z - last[L + 1]! >= 14);
        if (ok) lane = L;
      }
      if (!ok) continue;
      last[lane] = z;
      const lanePos = tr.lanes > 1 ? lane / (tr.lanes - 1) : 0.5;
      const speed = ((K.vLo + (K.vHi - K.vLo) * (0.5 * jitter + 0.5 * lanePos)) / KMH) * def.speed;
      this.traffic.push({
        id: this.nextId++,
        kind,
        z,
        x: tr.laneX(lane),
        speed,
        blink: 0,
        cruise: speed,
        lane,
        toLane: lane,
        lcT: 0,
        lcCd: rng.range(2, 10),
        passed: false,
      });
    }
    this.sortTraffic();
  }

  /** 无尽：玩家前方 900 米内的路和车都要准备好；甩在身后很远的车删掉。 */
  private streamTraffic() {
    const tr = this.track;
    const def = this.stage.traffic;
    const p = this.player;
    tr.ensure(p.z + 900);
    while (this.spawnChunk < tr.checkpoints.length) {
      const end = tr.checkpoints[this.spawnChunk]!;
      const dens = Math.min(def.cap ?? Infinity, def.density + (def.grow ?? 0) * this.spawnChunk);
      this.spawnTraffic(
        this.spawnedTo,
        end,
        dens,
        makeRng(mixSeed(this.stage.seed, 0x7a00 + this.spawnChunk)),
      );
      this.spawnedTo = end;
      this.spawnChunk++;
    }
    let drop = 0;
    while (drop < this.traffic.length && this.traffic[drop]!.z < p.z - 80) drop++;
    if (drop) this.traffic.splice(0, drop);
  }

  private sortTraffic() {
    const list = this.traffic;
    for (let i = 1; i < list.length; i++) {
      const v = list[i]!;
      let j = i - 1;
      while (j >= 0 && list[j]!.z > v.z) {
        list[j + 1] = list[j]!;
        j--;
      }
      list[j + 1] = v;
    }
  }

  private stepTraffic(ev: Ev[]) {
    const list = this.traffic;
    const tr = this.track;
    const rate = this.stage.traffic.laneChange;
    const pz = this.player.z;
    for (let i = 0; i < list.length; i++) {
      const v = list[i]!;
      const K = KINDS[v.kind];
      // 跟车：同车道前面有慢车就压着速度
      let target = v.cruise;
      let blocked = false;
      for (let j = i + 1; j < list.length; j++) {
        const o = list[j]!;
        if (o.z - v.z > 60) break;
        if (o.lane !== v.lane && o.lane !== v.toLane && o.toLane !== v.lane) continue;
        const gap = o.z - v.z - (K.len + KINDS[o.kind].len) / 2;
        if (gap < 6 + v.speed * 0.8) {
          target = Math.min(target, gap < 4 ? o.speed * 0.8 : o.speed);
          blocked = true;
        }
        break;
      }
      if (v.speed > target) v.speed = Math.max(target, v.speed - 6 * DT);
      else v.speed = Math.min(target, v.speed + 3 * DT);
      v.z += v.speed * DT;
      // 变道：先打灯，再横移
      if (v.toLane !== v.lane) {
        if (v.lcT > 0) v.lcT -= DT;
        else {
          const tx = tr.laneX(v.toLane);
          const step = (LANE_CHANGE_RATE / tr.halfW) * DT;
          if (Math.abs(tx - v.x) <= step) {
            v.x = tx;
            v.lane = v.toLane;
            v.blink = 0;
          } else v.x += tx > v.x ? step : -step;
        }
      } else if (rate > 0) {
        v.lcCd -= DT;
        if (v.lcCd <= 0) {
          v.lcCd = this.rng.range(5, 11) / rate;
          if (blocked || this.rng.next() < 0.45) this.tryLaneChange(v, i, ev, pz);
        }
      }
    }
    // 位置变了，重新排好；开出赛道尽头的删掉
    this.sortTraffic();
    if (!tr.endless) while (list.length && list[list.length - 1]!.z > tr.length - 15) list.pop();
  }

  private tryLaneChange(v: Vehicle, i: number, ev: Ev[], pz: number) {
    const tr = this.track;
    const list = this.traffic;
    let dir: -1 | 1 = this.rng.next() < 0.5 ? -1 : 1;
    if (v.lane + dir < 0 || v.lane + dir >= tr.lanes) dir = -dir as -1 | 1;
    const to = v.lane + dir;
    if (to < 0 || to >= tr.lanes) return;
    // 目标车道前后有车就不变
    for (let j = i - 1; j >= 0 && v.z - list[j]!.z < 24; j--) {
      const o = list[j]!;
      if (o.lane === to || o.toLane === to) return;
    }
    for (let j = i + 1; j < list.length && list[j]!.z - v.z < 30; j++) {
      const o = list[j]!;
      if (o.lane === to || o.toLane === to) return;
    }
    // 司机看后视镜：目标车道后方不远有摩托就不变（不坑人）
    const tx = tr.laneX(to) * tr.halfW;
    for (const r of this.riders) {
      const dz = r.z - v.z;
      if (dz > -45 && dz < 12 && Math.abs(r.x * tr.halfW - tx) < 2.4) return;
    }
    v.toLane = to;
    v.blink = dir;
    v.lcT = BLINK_TIME;
    if (v.z > pz - 20 && v.z < pz + 300) ev.push({ t: 'laneChange', id: v.id, dir });
  }

  // ———————————————————— 碰撞 ————————————————————

  private collide(ev: Ev[]) {
    const tr = this.track;
    const list = this.traffic;
    const p = this.player;
    for (const r of this.riders) {
      // 无敌快结束时如果还和车叠着，就顺延到分开为止（不然会原地连撞）
      if (r.invuln > 0.1 || r.z >= tr.finishZ) continue;
      for (let i = this.lowerBound(r.z - 8); i < list.length; i++) {
        const v = list[i]!;
        const K = KINDS[v.kind];
        const dz = v.z - r.z;
        if (dz > 8) break;
        if (Math.abs(dz) >= (K.len + BIKE.len) / 2) continue;
        if (Math.abs(v.x - r.x) * tr.halfW >= (K.w + BIKE.w) / 2 - HIT_SLACK) continue;
        if (r.invuln > 0) r.invuln = 0.1 + DT;
        else this.crash(r, 'traffic', v.kind, v.id, v.speed, ev);
        break;
      }
    }
    // 路肩上撞到路边的东西：重摔
    if (p.offroad && p.invuln <= 0) {
      for (const s of tr.segmentAt(p.z).sprites) {
        const S = SPRITES[s.kind];
        if (!S.solid || Math.abs(s.x - p.x) * tr.halfW >= (S.w + BIKE.w) / 2) continue;
        this.crash(p, 'roadside', s.kind, tr.segmentAt(p.z).i, 0, ev);
        break;
      }
    }
    // 车手之间：蹭一下，后面那个吃亏
    if (this.bumpCd > 0) this.bumpCd -= DT;
    else
      for (let i = 1; i < this.riders.length; i++) {
        const o = this.riders[i]!;
        if (o.z >= tr.finishZ) continue;
        if (Math.abs(o.z - p.z) >= BIKE.len || Math.abs(o.x - p.x) * tr.halfW >= BIKE.w) continue;
        const rear = o.z > p.z ? p : o;
        const front = rear === p ? o : p;
        rear.speed = Math.min(rear.speed, front.speed * 0.9);
        front.speed += 1;
        if (rear === p) p.crashed = Math.max(p.crashed, 0.35);
        // 横向弹开一点
        const push = (0.5 / tr.halfW) * (rear.x >= front.x ? 1 : -1);
        rear.x = clamp(rear.x + push, -tr.xLimit, tr.xLimit);
        this.bumpCd = 0.8;
        ev.push({ t: 'bump', rear: rear.id, front: front.id });
        break;
      }
  }

  private crash(
    r: Rider,
    how: 'traffic' | 'roadside',
    what: VehicleKind | SpriteKind,
    otherId: number,
    otherSpeed: number,
    ev: Ev[],
  ) {
    const hard = how === 'roadside';
    if (r.isPlayer && this.shield > 0) {
      this.shield--;
      this.stats.shields++;
      r.invuln = INVULN_SHIELD;
      ev.push({ t: 'shieldPop', with: how, what, left: this.shield });
      return;
    }
    r.speed = hard ? 4 : Math.min(r.speed, Math.max(6, otherSpeed * 0.6));
    r.crashed = hard ? STUN_HARD : STUN;
    r.invuln = INVULN;
    if (r.isPlayer) {
      this.stats.crashes++;
      this.combo = 0;
      if (this.nitroTime > 0) {
        this.nitroTime = 0;
        r.nitro = false;
        ev.push({ t: 'nitroOff' });
      }
    }
    ev.push({ t: 'crash', rider: r.id, with: how, what, otherId, hard });
  }

  /** 玩家超过车流里的车（擦肩判定）、吸对手尾流。 */
  private passing(ev: Ev[]) {
    const tr = this.track;
    const p = this.player;
    const list = this.traffic;
    for (let i = this.lowerBound(p.z - 4); i < list.length; i++) {
      const v = list[i]!;
      if (v.z > p.z) break;
      if (v.passed) continue;
      v.passed = true;
      if (p.invuln > 0 || p.offroad || p.speed < NEAR_SPEED || p.speed - v.speed < 8) continue;
      const gap = Math.abs(v.x - p.x) * tr.halfW - (KINDS[v.kind].w + BIKE.w) / 2;
      if (gap >= NEAR_GAP) continue;
      this.combo++;
      this.stats.nearMisses++;
      const scored = this.time - this.lastNear >= SCORE.nearMissGap;
      if (scored) {
        this.lastNear = this.time;
        this.points += SCORE.nearMiss;
      }
      ev.push({ t: 'nearMiss', id: v.id, side: v.x > p.x ? 1 : -1, combo: this.combo, scored });
      this.gainNitro(NITRO_FILL.nearMiss, ev);
    }
    let draft = 0;
    if (p.speed > 30 && !p.offroad)
      for (let i = 1; i < this.riders.length; i++) {
        const o = this.riders[i]!;
        const dz = o.z - p.z;
        if (dz >= DRAFT_MIN && dz <= DRAFT_MAX && Math.abs(o.x - p.x) * tr.halfW < DRAFT_W) {
          draft = o.id;
          break;
        }
      }
    if (!!draft !== this.drafting) {
      this.drafting = !!draft;
      ev.push({ t: 'draft', on: this.drafting, rider: draft });
    }
  }

  // ———————————————————— 名次、终点 ————————————————————

  private ranking(ev: Ev[]) {
    const rs = this.riders;
    if (rs.length < 2) return;
    const p = this.player;
    const isAhead = (a: Rider, b: Rider) =>
      a.finishTime !== null
        ? b.finishTime === null || a.finishTime < b.finishTime
        : b.finishTime === null && (a.z > b.z || (a.z === b.z && a.id > b.id));
    for (const r of rs) {
      let rank = 1;
      for (const o of rs) if (o !== r && isAhead(o, r)) rank++;
      if (r === p && rank !== r.rank) ev.push({ t: 'rankChange', from: r.rank, to: rank });
      r.rank = rank;
    }
    for (let i = 1; i < rs.length; i++) {
      const a = isAhead(rs[i]!, p);
      if (a === this.ahead[i - 1]) continue;
      this.ahead[i - 1] = a;
      if (a) ev.push({ t: 'overtaken', rider: i, rank: p.rank });
      else {
        this.stats.overtakes++;
        ev.push({ t: 'overtake', rider: i, rank: p.rank });
        this.gainNitro(NITRO_FILL.overtake, ev);
      }
    }
    if (p.rank < this.bestRank) {
      this.points += SCORE.overtake * (this.bestRank - p.rank);
      this.bestRank = p.rank;
    }
  }

  private finishing(ev: Ev[]) {
    const fz = this.track.finishZ;
    const p = this.player;
    const crossed: Rider[] = [];
    for (const r of this.riders)
      if (r.finishTime === null && r.z >= fz) {
        r.finishTime = this.time - (r.z - fz) / Math.max(1, r.speed);
        crossed.push(r);
      }
    for (const r of crossed) {
      let place = 1;
      for (const o of this.riders)
        if (o !== r && o.finishTime !== null && o.finishTime < r.finishTime!) place++;
      r.rank = place;
      ev.push({ t: 'finishLine', rider: r.id, rank: place, time: r.finishTime! });
    }
    let last = 0;
    let done = 0;
    for (let i = 1; i < this.riders.length; i++) {
      const t = this.riders[i]!.finishTime;
      if (t === null) continue;
      done++;
      last = Math.max(last, t);
    }
    if (p.finishTime !== null) this.end(p.rank, false, ev);
    else if (done === this.riders.length - 1 && done > 0 && this.time > last + DNF_GRACE)
      this.end(this.riders.length, true, ev);
  }

  private end(rank: number, dnf: boolean, ev: Ev[]) {
    const p = this.player;
    this.state = 'finished';
    p.rank = rank;
    p.invuln = Infinity;
    if (this.nitroTime > 0) {
      this.nitroTime = 0;
      p.nitro = false;
      ev.push({ t: 'nitroOff' });
    }
    // 还没到的对手：按各自的极速估一个到达时间，名次按现在的前后顺序排
    const rest = this.riders
      .filter((r) => r.finishTime === null && !r.isPlayer)
      .sort((a, b) => b.z - a.z);
    let prev = dnf ? this.time : (p.finishTime ?? this.time);
    let place = this.riders.filter((r) => r.finishTime !== null).length;
    for (const r of rest) {
      const eta = this.time + (this.track.finishZ - r.z) / (this.ais[r.id - 1]!.def.top * 0.9);
      prev = Math.max(prev + 0.01, eta);
      r.finishTime = Math.round(prev * 1000) / 1000;
      r.rank = ++place;
    }
    const stars = dnf ? 0 : starsFor(rank);
    if (!dnf) this.points += SCORE.finish[rank - 1] ?? 0;
    const time = dnf ? this.time : p.finishTime!;
    this.result = {
      rank,
      stars,
      cleared: stars > 0,
      time,
      distance: this.distance,
      score: this.score,
      dnf,
    };
    ev.push({ t: 'finished', rank, stars, time, dnf });
  }

  private stepEndless(ev: Ev[]) {
    const e = this.stage.endless!;
    const p = this.player;
    const cps = this.track.checkpoints;
    while (this.checkpoint < cps.length && p.z >= cps[this.checkpoint]!) {
      const bonus = Math.max(e.bonusMin, e.bonus - e.bonusDecay * this.checkpoint);
      this.timeLeft += bonus;
      this.points += SCORE.checkpoint;
      this.checkpoint++;
      const zone = this.track.segmentAt(p.z).zone;
      ev.push({ t: 'checkpoint', index: this.checkpoint, bonus, timeLeft: this.timeLeft, zone });
    }
    const before = this.timeLeft;
    this.timeLeft -= DT;
    if (before > 10 && this.timeLeft <= 10) ev.push({ t: 'timeLow' });
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.state = 'finished';
      p.invuln = Infinity;
      if (this.nitroTime > 0) {
        this.nitroTime = 0;
        p.nitro = false;
        ev.push({ t: 'nitroOff' });
      }
      this.result = {
        rank: 0,
        stars: 0,
        cleared: false,
        time: this.time,
        distance: this.distance,
        score: this.score,
        dnf: false,
      };
      ev.push({ t: 'timeUp', distance: this.distance });
    }
  }

  /** 结束之后：玩家松油门滑行停下，对手和车流照常走（只为了画面，不再有事件和计分）。 */
  private coast() {
    const p = this.player;
    const tr = this.track;
    p.speed = Math.max(0, p.speed - 14 * DT);
    p.lean += (0 - p.lean) * Math.min(1, DT * 6);
    this.drift = 0;
    const end = tr.endless ? Infinity : tr.length - 20;
    p.z = Math.min(end, p.z + p.speed * DT);
    for (let i = 0; i < this.ais.length; i++) this.stepRival(this.riders[i + 1]!, this.ais[i]!);
    this.stepTraffic([]);
  }
}
